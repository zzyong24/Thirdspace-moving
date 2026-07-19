import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ShotFunOpenApiError } from '../core/api-client.js';
import { normalizeInputs } from '../core/schema-runtime.js';
import { applyTaskInputRules } from '../core/task-registry.js';
import {
  VIDEO_ANALYSIS_MODELS,
  createClient,
  runTask,
  uploadFiles,
} from '../core/shotfun-service.js';
import { buildInputParams } from './input-params.js';
import {
  DEFAULT_ANALYSIS_UNIT_DURATION_SECONDS,
  DEFAULT_ANALYSIS_UNIT_OVERLAP_SECONDS,
  generateAnalysisProxy,
  planAnalysisProxy,
  planAnalysisUnits,
  probeVideoFacts,
} from './video-analysis-proxy.js';

export const SERVICE_VERSION = '2026.06.27';
export const VIDEO_UNDERSTANDING_SCHEMA_VERSION = 'video_understanding.v2';
export const VIDEO_UNDERSTANDING_PROMPT_VERSION = 'video_understanding.v2.prompt';

const SERVICE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_VIDEO_UNDERSTANDING_PROMPT_PATH = path.resolve(
  SERVICE_DIR,
  '../../../shotfun-drama-localization-pipeline/prompts/video_understanding.v2.prompt.md',
);

export async function analyzeVideo(options, deps = {}) {
  const normalized = normalizeInputs('video-analysis', options);
  const preset = VIDEO_ANALYSIS_MODELS[normalized.model];
  if (!preset) throw new ShotFunOpenApiError(`Unknown video analysis model: ${normalized.model}`);

  if (shouldAnalyzeInParts(normalized)) {
    const sourceFacts = await resolveSourceVideoFacts(normalized, deps);
    const unitDuration = normalized.analysisUnitDurationSec || DEFAULT_ANALYSIS_UNIT_DURATION_SECONDS;
    if (sourceFacts.durationSeconds > unitDuration) {
      return await analyzeVideoInParts({ ...normalized, sourceDurationSeconds: sourceFacts.durationSeconds, sourceAspectRatio: normalized.sourceAspectRatio || sourceFacts.aspectRatio }, deps);
    }
  }

  return await analyzeSingleVideo(normalized, deps);
}

async function analyzeSingleVideo(normalized, deps = {}) {
  const preset = VIDEO_ANALYSIS_MODELS[normalized.model];
  const client = normalized.dryRun ? undefined : deps.client || createClient();
  const analysisVideo = await resolveAnalysisVideo(normalized, { ...deps, client });
  const prompt = await resolveAnalysisPrompt(normalized, analysisVideo.metadata, deps);
  const videoUrls = [analysisVideo.videoUrl];
  const inputParams = applyTaskInputRules(
    preset,
    buildInputParams('video-analysis', {
      prompt: prompt.text,
      videoUrls,
      input: normalized.input,
    }),
  );

  inputParams.videoUrls = cleanList(inputParams.videoUrls);
  assertSingleVideoUrl(inputParams.videoUrls);

  return await runTask({
    client,
    projectCode: normalized.projectCode,
    taskCode: normalized.taskCode || preset.taskCode,
    inputParams,
    wait: normalized.wait,
    dryRun: normalized.dryRun,
    meta: {
      category: 'video-analysis',
      model: normalized.model,
      schemaVersion: VIDEO_UNDERSTANDING_SCHEMA_VERSION,
      promptVersion: prompt.metadata.promptVersion,
      promptSource: prompt.metadata.promptSource,
      promptFile: prompt.metadata.promptFile,
      promptHash: prompt.metadata.promptHash,
      sourceFileId: normalized.sourceFileId || normalized.videoFile || analysisVideo.videoUrl,
      analysisVideo: analysisVideo.metadata,
    },
  });
}

async function analyzeVideoInParts(normalized, deps = {}) {
  const sourceDurationSeconds = Number(normalized.sourceDurationSeconds);
  const analysisUnits = planAnalysisUnits({
    ...normalized,
    sourceDurationSeconds,
    analysisUnitDurationSec: normalized.analysisUnitDurationSec || DEFAULT_ANALYSIS_UNIT_DURATION_SECONDS,
    analysisUnitOverlapSec: normalized.analysisUnitOverlapSec || DEFAULT_ANALYSIS_UNIT_OVERLAP_SECONDS,
  });
  if (analysisUnits.length <= 1) return await analyzeSingleVideo(normalized, deps);

  const concurrency = Math.max(1, Math.floor(Number(normalized.analysisConcurrency || 10)));
  const partResults = await runWithConcurrency(analysisUnits, concurrency, async (unit) => {
    const unitOptions = {
      ...normalized,
      analysisUnitId: unit.analysisUnitId,
      unitStartOffsetSec: unit.startSeconds,
      unitEndOffsetSec: unit.endSeconds,
      sourceDurationSeconds,
      analysisProxyPath: undefined,
    };
    const result = await analyzeSingleVideo(unitOptions, deps);
    return {
      partId: unit.partId,
      analysisUnitId: unit.analysisUnitId,
      unit,
      output: result,
      videoUnderstanding: parseVideoUnderstandingFromResult(result),
    };
  });
  partResults.sort((left, right) => left.unit.index - right.unit.index);
  const materializedAnalysisUnits = enrichAnalysisUnits(analysisUnits, partResults);

  const mergedVideoUnderstanding = mergeVideoUnderstandingParts({
    normalized,
    sourceDurationSeconds,
    analysisUnits: materializedAnalysisUnits,
    partResults,
  });
  const outputPaths = normalized.analysisOutputDir
    ? await writeAnalysisOutputs(normalized.analysisOutputDir, {
      analysisUnits: materializedAnalysisUnits,
      partResults,
      mergedVideoUnderstanding,
    })
    : undefined;

  const firstPart = partResults[0]?.output || {};
  const text = JSON.stringify(mergedVideoUnderstanding, null, 2);
  return cleanObject({
    ok: true,
    category: 'video-analysis',
    kind: 'split-video-analysis',
    model: normalized.model,
    schemaVersion: VIDEO_UNDERSTANDING_SCHEMA_VERSION,
    promptVersion: firstPart.promptVersion || VIDEO_UNDERSTANDING_PROMPT_VERSION,
    promptSource: firstPart.promptSource,
    promptFile: firstPart.promptFile,
    promptHash: firstPart.promptHash,
    sourceFileId: normalized.sourceFileId || normalized.videoFile,
    analysisUnits: materializedAnalysisUnits,
    partResults: partResults.map((part) => cleanObject({
      partId: part.partId,
      analysisUnitId: part.analysisUnitId,
      unit: part.unit,
      taskNo: part.output?.taskNo,
      status: part.output?.status,
      analysisVideo: part.output?.analysisVideo,
      promptHash: part.output?.promptHash,
      parsed: Boolean(part.videoUnderstanding),
    })),
    mergedVideoUnderstanding,
    outputPaths,
    result: {
      type: 'json',
      content: mergedVideoUnderstanding,
    },
    textArtifacts: [{ name: 'video_understanding.json', text }],
    dryRun: normalized.dryRun ? true : undefined,
    request: normalized.dryRun
      ? {
        split: true,
        analysisUnits,
        requests: partResults.map((part) => part.output?.request).filter(Boolean),
      }
      : undefined,
  });
}

function enrichAnalysisUnits(analysisUnits, partResults) {
  const partById = new Map(partResults.map((part) => [part.partId, part]));
  return analysisUnits.map((unit) => {
    const part = partById.get(unit.partId);
    const analysisVideo = part?.output?.analysisVideo || {};
    return cleanObject({
      ...unit,
      proxyLocalPath: analysisVideo.localPath,
      proxyRemoteUrl: analysisVideo.remoteUrl,
      remoteUrlSource: analysisVideo.remoteUrlSource,
      uploadPath: analysisVideo.uploadPath,
      taskNo: part?.output?.taskNo,
      status: part?.output?.status || (part?.output?.dryRun ? 'DRY_RUN' : undefined),
      parsed: Boolean(part?.videoUnderstanding),
      partPath: `parts/video_understanding.${unit.partId}.json`,
    });
  });
}

function shouldAnalyzeInParts(normalized) {
  if (normalized.splitAnalysis === false) return false;
  if (cleanList(normalized.videoUrls).length > 0) return false;
  if (!String(normalized.videoFile || '').trim()) return false;
  return true;
}

async function resolveSourceVideoFacts(normalized, deps = {}) {
  const explicitDuration = Number(normalized.sourceDurationSeconds);
  if (Number.isFinite(explicitDuration) && explicitDuration > 0) {
    return {
      durationSeconds: explicitDuration,
      aspectRatio: normalized.sourceAspectRatio,
    };
  }
  const probe = deps.probeVideoFacts || probeVideoFacts;
  try {
    return await probe(normalized.videoFile);
  } catch (error) {
    if (deps.probeVideoFacts) throw error;
    return {
      durationSeconds: explicitDuration,
      aspectRatio: normalized.sourceAspectRatio,
    };
  }
}

async function resolveAnalysisPrompt(normalized, analysisVideo, deps = {}) {
  const inlinePrompt = String(normalized.prompt || '').trim();
  if (inlinePrompt) {
    return {
      text: normalized.prompt,
      metadata: {
        promptVersion: 'custom.inline',
        promptSource: 'inline',
        promptHash: sha256(normalized.prompt),
      },
    };
  }

  const promptFile = path.resolve(normalized.promptFile || DEFAULT_VIDEO_UNDERSTANDING_PROMPT_PATH);
  const readPromptFile = deps.readPromptFile || readFile;
  let promptText;
  try {
    promptText = await readPromptFile(promptFile, 'utf8');
  } catch (error) {
    throw new ShotFunOpenApiError(`Unable to read video analysis prompt file: ${promptFile}`, {
      cause: error.message,
      promptFile,
    });
  }
  if (!String(promptText || '').trim()) {
    throw new ShotFunOpenApiError(`Video analysis prompt file is empty: ${promptFile}`);
  }

  const renderedPrompt = appendRuntimeContext(promptText, normalized, analysisVideo);
  return {
    text: renderedPrompt,
    metadata: {
      promptVersion: promptFile === DEFAULT_VIDEO_UNDERSTANDING_PROMPT_PATH
        ? VIDEO_UNDERSTANDING_PROMPT_VERSION
        : 'custom.file',
      promptSource: 'file',
      promptFile,
      promptHash: sha256(renderedPrompt),
    },
  };
}

function appendRuntimeContext(promptText, normalized, analysisVideo) {
  const runtimeContext = cleanObject({
    schemaVersion: VIDEO_UNDERSTANDING_SCHEMA_VERSION,
    promptVersion: VIDEO_UNDERSTANDING_PROMPT_VERSION,
    episodeId: normalized.episodeId,
    sourceFileId: normalized.sourceFileId || normalized.videoFile || analysisVideo?.remoteUrl,
    analysisUnitId: normalized.analysisUnitId,
    model: normalized.model,
    durationSeconds: normalized.sourceDurationSeconds,
    aspectRatio: normalized.sourceAspectRatio,
    unitTimeRange: cleanObject({
      unitStartOffsetSec: normalized.unitStartOffsetSec,
      unitEndOffsetSec: normalized.unitEndOffsetSec,
      sourceStartSeconds: normalized.unitStartOffsetSec,
      sourceEndSeconds: normalized.unitEndOffsetSec,
    }),
    analysisVideo,
  });
  return [
    closeDanglingCodeFence(String(promptText || '').trimEnd()),
    '',
    '## Runtime Context',
    'Use these runtime values exactly for matching top-level JSON fields when present. Do not copy placeholder values from the schema example over these values.',
    '',
    '```json',
    JSON.stringify(runtimeContext, null, 2),
    '```',
    '',
  ].join('\n');
}

async function resolveAnalysisVideo(normalized, deps = {}) {
  const videoUrls = cleanList(normalized.videoUrls);
  const hasUrl = videoUrls.length > 0;
  const hasFile = Boolean(String(normalized.videoFile || '').trim());
  if (hasUrl && hasFile) {
    throw new ShotFunOpenApiError('video-analysis requires either exactly one --video-url or one --video-file, not both.');
  }
  if (hasUrl) {
    assertSingleVideoUrl(videoUrls);
    return {
      videoUrl: videoUrls[0],
      metadata: {
        kind: 'remote_url',
        remoteUrl: videoUrls[0],
        remoteUrlSource: 'provided',
      },
    };
  }
  if (!hasFile) {
    throw new ShotFunOpenApiError('video-analysis requires exactly one --video-url or one --video-file.');
  }

  if (normalized.dryRun) {
    const proxy = planAnalysisProxy(normalized);
    const remoteUrl = `https://<uploaded-analysis-proxy:${proxy.localPath}>`;
    return {
      videoUrl: remoteUrl,
      metadata: {
        ...proxy,
        remoteUrl,
        remoteUrlSource: 'shotfun-file-service',
        uploadPath: normalized.uploadPath || 'video-analysis',
      },
    };
  }

  const createProxy = deps.generateAnalysisProxy || generateAnalysisProxy;
  const uploader = deps.uploadFiles || uploadFiles;
  const proxy = await createProxy(normalized);
  const upload = await uploader(deps.client, [proxy.localPath], normalized.uploadPath || 'video-analysis');
  const remoteUrl = upload.urls?.[0];
  if (!remoteUrl) throw new ShotFunOpenApiError('Analysis proxy upload response did not include a video URL.', upload);
  return {
    videoUrl: remoteUrl,
    metadata: {
      ...proxy,
      remoteUrl,
      remoteUrlSource: 'shotfun-file-service',
      uploadPath: normalized.uploadPath || 'video-analysis',
      uploads: upload.uploads,
    },
  };
}

function assertSingleVideoUrl(videoUrls) {
  if (videoUrls.length !== 1) {
    throw new ShotFunOpenApiError('video-analysis requires exactly one --video-url or one --video-file.');
  }
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function parseVideoUnderstandingFromResult(result) {
  const candidates = [];
  if (result?.result?.content !== undefined) candidates.push(result.result.content);
  for (const artifact of result?.textArtifacts || []) {
    if (artifact?.text !== undefined) candidates.push(artifact.text);
  }
  for (const candidate of candidates) {
    const parsed = parseMaybeJson(candidate);
    if (parsed) return parsed;
  }
  return undefined;
}

function parseMaybeJson(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  const text = String(value || '').trim();
  if (!text) return undefined;
  const direct = tryParseJson(text);
  if (direct) return direct;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const parsed = tryParseJson(fenced[1].trim());
    if (parsed) return parsed;
  }
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) return tryParseJson(text.slice(firstBrace, lastBrace + 1));
  return undefined;
}

function tryParseJson(text) {
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function mergeVideoUnderstandingParts({ normalized, sourceDurationSeconds, analysisUnits, partResults }) {
  const parsedParts = partResults.filter((part) => part.videoUnderstanding);
  const first = parsedParts[0]?.videoUnderstanding || {};
  const merged = {
    schemaVersion: VIDEO_UNDERSTANDING_SCHEMA_VERSION,
    promptVersion: VIDEO_UNDERSTANDING_PROMPT_VERSION,
    episodeId: normalized.episodeId || first.episodeId,
    sourceFileId: normalized.sourceFileId || first.sourceFileId || normalized.videoFile,
    analysisUnitId: `${normalized.episodeId || 'EP'}_MERGED`,
    model: normalized.model,
    durationSeconds: roundSeconds(sourceDurationSeconds),
    aspectRatio: normalized.sourceAspectRatio || first.aspectRatio || first.aspect_ratio,
    sourceLanguage: first.sourceLanguage || first.source_language,
    unitTimeRange: {
      unitStartOffsetSec: 0,
      unitEndOffsetSec: roundSeconds(sourceDurationSeconds),
      sourceStartSeconds: 0,
      sourceEndSeconds: roundSeconds(sourceDurationSeconds),
    },
    analysisUnits: analysisUnits.map((unit) => cleanObject({
      partId: unit.partId,
      analysisUnitId: unit.analysisUnitId,
      startSeconds: unit.startSeconds,
      endSeconds: unit.endSeconds,
      durationSeconds: unit.durationSeconds,
      ownerStartSeconds: unit.ownerStartSeconds,
      ownerEndSeconds: unit.ownerEndSeconds,
      overlapBeforeSeconds: unit.overlapBeforeSeconds,
      partPath: `parts/video_understanding.${unit.partId}.json`,
    })),
    overallSummary: mergeText(parsedParts.map((part) => part.videoUnderstanding.overallSummary || part.videoUnderstanding.overall_summary)),
    sourceCharacters: mergeEntityArrays(parsedParts.map((part) => part.videoUnderstanding.sourceCharacters || part.videoUnderstanding.source_characters), ['sourceCharacterId', 'source_character_id', 'id', 'sourceNameOrLabel']),
    sourceScenes: mergeEntityArrays(parsedParts.map((part) => part.videoUnderstanding.sourceScenes || part.videoUnderstanding.source_scenes), ['sourceSceneId', 'source_scene_id', 'id', 'sourceNameOrLabel']),
    coreProps: mergeEntityArrays(parsedParts.map((part) => part.videoUnderstanding.coreProps || part.videoUnderstanding.core_props), ['sourcePropId', 'source_prop_id', 'id', 'sourceNameOrLabel']),
    visibleText: mergeEntityArrays(parsedParts.map((part) => part.videoUnderstanding.visibleText || part.videoUnderstanding.visible_text), ['visibleTextId', 'visible_text_id', 'id', 'text']),
    dialogueObservations: mergeEntityArrays(parsedParts.map((part) => part.videoUnderstanding.dialogueObservations || part.videoUnderstanding.dialogue_observations), ['dialogueObservationId', 'dialogue_observation_id', 'id']),
    shots: mergeShotArrays(partResults),
  };
  return cleanObject(merged);
}

function mergeShotArrays(partResults) {
  const rows = [];
  const seen = new Set();
  for (const part of partResults) {
    const unit = part.unit;
    const shots = asArray(part.videoUnderstanding?.shots);
    for (const shot of shots) {
      if (!shot || typeof shot !== 'object') continue;
      const range = normalizeTimeRange(shot.timeRange || shot.time_range || shot);
      if (!range) continue;
      const midpoint = (range.startSeconds + range.endSeconds) / 2;
      const isLast = unit.index === partResults.length;
      const inOwner = midpoint >= unit.ownerStartSeconds && (isLast ? midpoint <= unit.ownerEndSeconds : midpoint < unit.ownerEndSeconds);
      if (!inOwner) continue;
      const key = `${roundSeconds(range.startSeconds)}-${roundSeconds(range.endSeconds)}-${shot.sourceShotId || shot.shotId || shot.id || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        ...shot,
        timeRange: {
          ...shot.timeRange,
          ...range,
          display: range.display || formatDisplayRange(range.startSeconds, range.endSeconds),
        },
        analysisUnitId: part.analysisUnitId,
      });
    }
  }
  rows.sort((left, right) => {
    const leftRange = normalizeTimeRange(left.timeRange) || { startSeconds: 0 };
    const rightRange = normalizeTimeRange(right.timeRange) || { startSeconds: 0 };
    return leftRange.startSeconds - rightRange.startSeconds;
  });
  return rows.map((shot, index) => ({
    ...shot,
    shotNumber: shot.shotNumber || index + 1,
  }));
}

function mergeEntityArrays(groups, keyCandidates) {
  const result = [];
  const seen = new Set();
  for (const group of groups) {
    for (const item of asArray(group)) {
      if (!item || typeof item !== 'object') continue;
      const key = keyCandidates.map((candidate) => item[candidate]).find((value) => String(value || '').trim()) ||
        JSON.stringify(item).slice(0, 200);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

function normalizeTimeRange(value) {
  if (!value || typeof value !== 'object') return undefined;
  const startSeconds = numberValue(value.startSeconds ?? value.start_seconds ?? value.timestamp_start ?? value.start);
  const endSeconds = numberValue(value.endSeconds ?? value.end_seconds ?? value.timestamp_end ?? value.end);
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds) return undefined;
  return {
    startSeconds: roundSeconds(startSeconds),
    endSeconds: roundSeconds(endSeconds),
    durationSeconds: roundSeconds(numberValue(value.durationSeconds ?? value.duration_seconds) || (endSeconds - startSeconds)),
    display: typeof value.display === 'string' ? value.display : undefined,
  };
}

async function writeAnalysisOutputs(outputDir, { analysisUnits, partResults, mergedVideoUnderstanding }) {
  const root = path.resolve(outputDir);
  const partsDir = path.join(root, 'parts');
  await mkdir(partsDir, { recursive: true });
  const analysisUnitsPath = path.join(root, 'analysis_units.json');
  const mergedPath = path.join(root, 'video_understanding.json');
  await writeFile(analysisUnitsPath, `${JSON.stringify({ schemaVersion: 'analysis_units.v1', units: analysisUnits }, null, 2)}\n`);
  const partPaths = [];
  for (const part of partResults) {
    const partPath = path.join(partsDir, `video_understanding.${part.partId}.json`);
    const payload = part.videoUnderstanding || {
      schemaVersion: VIDEO_UNDERSTANDING_SCHEMA_VERSION,
      analysisUnitId: part.analysisUnitId,
      rawText: part.output?.result?.content || part.output?.textArtifacts?.[0]?.text || '',
      parseError: 'Unable to parse part output as JSON.',
    };
    await writeFile(partPath, `${JSON.stringify(payload, null, 2)}\n`);
    partPaths.push(partPath);
  }
  await writeFile(mergedPath, `${JSON.stringify(mergedVideoUnderstanding, null, 2)}\n`);
  return {
    analysisUnitsPath,
    partsDir,
    partPaths,
    videoUnderstandingPath: mergedPath,
  };
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function numberValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function roundSeconds(value) {
  return Math.round(Number(value) * 1000) / 1000;
}

function formatDisplayRange(startSeconds, endSeconds) {
  return `${formatTimestamp(startSeconds)}-${formatTimestamp(endSeconds)}`;
}

function formatTimestamp(value) {
  const totalMs = Math.max(0, Math.round(Number(value) * 1000));
  const ms = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function mergeText(values) {
  return values.map((value) => String(value || '').trim()).filter(Boolean).join('\n');
}

function cleanList(value) {
  return Array.isArray(value)
    ? value.map((item) => String(item || '').trim()).filter(Boolean)
    : [];
}

function cleanObject(value = {}) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => {
    if (entry === undefined || entry === null) return false;
    if (typeof entry === 'string' && entry.length === 0) return false;
    if (Array.isArray(entry) && entry.length === 0) return false;
    if (entry && typeof entry === 'object' && !Array.isArray(entry) && Object.keys(entry).length === 0) return false;
    return true;
  }));
}

function closeDanglingCodeFence(value) {
  const fenceCount = (value.match(/^```/gm) || []).length;
  return fenceCount % 2 === 1 ? `${value}\n\`\`\`` : value;
}

function sha256(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}
