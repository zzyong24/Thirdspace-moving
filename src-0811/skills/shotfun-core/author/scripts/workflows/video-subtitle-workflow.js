import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ShotFunOpenApiError, extractTaskNo } from '../core/api-client.js';
import { buildOutputPaths, ensureRunDirectories, writeProjectRunSummary } from '../core/output-paths.js';
import { createClient, makeStructuredFailureError, resolveProjectCode, runTask, uploadFiles } from '../core/shotfun-service.js';
import { getTaskDefinition, REGISTRY_VERSION } from '../core/task-registry.js';
import {
  estimateCost,
  buildUserArtifacts,
  hashInputs,
  jsonlLogger,
  persistText,
  writeManifest,
  writeStep,
} from '../core/workflow-runtime.js';

/**
 * 视频字幕工作流。
 *
 * 1. 用 agent_asr_bailian_transcription 对单个视频做中文语音识别，输入为 videoUrls: [url]。
 * 2. 下载 ASR JSON，并和分镜内容一起打包成 base64 userMessage，提交 agent_llm_srt。
 * 3. 将返回的 SRT content 写入本地，默认用 ffmpeg 烧录回视频。
 */
export const WORKFLOW_ID = 'video-subtitle';
export const WORKFLOW_VERSION = '2026.06.12';

const ASR_STEP_ID = '01-asr';
const SRT_STEP_ID = '02-srt';
const BURN_STEP_ID = '03-burn';
const ASR_REGISTRY_ID = 'subtitle.agent_asr_bailian_transcription';
const SRT_REGISTRY_ID = 'subtitle.agent_llm_srt';

export async function runVideoSubtitleWorkflow(options = {}, deps = {}) {
  const normalized = await normalizeOptions(options, deps);
  if (!normalized.wait && !normalized.dryRun) {
    throw new ShotFunOpenApiError('video-subtitle workflow requires --wait so the ASR JSON and SRT content are available.');
  }

  const paths = await ensureRunDirectories(buildOutputPaths({
    runId: normalized.runId,
    cwd: normalized.cwd,
    outputDir: normalized.outputDir,
    projectName: normalized.projectName,
    projectSlug: normalized.projectSlug,
  }), { fetchRemote: true });
  const logger = jsonlLogger(paths.runDir);
  const plan = buildPlan(normalized, paths);
  const startedAt = new Date().toISOString();
  const manifest = {
    ok: true,
    runId: paths.runId,
    projectCode: normalized.projectCode,
    projectName: paths.projectName,
    projectSlug: paths.projectSlug,
    workflow: WORKFLOW_ID,
    workflowVersion: WORKFLOW_VERSION,
    registryVersion: REGISTRY_VERSION,
    createdAt: startedAt,
    startedAt,
    goal: '从视频语音识别生成中文字幕并烧录回视频',
    runSpecHash: plan.runSpecHash,
    cost: plan.cost,
    outputDir: paths.runDir,
    status: normalized.dryRun ? 'dry-run' : 'running',
    userArtifacts: [],
  };

  await writeManifest(paths.runDir, manifest);
  await logger.write({ event: 'workflow_start', workflow: WORKFLOW_ID, dryRun: normalized.dryRun });

  if (normalized.dryRun) {
    const sidecars = [
      stepSidecar(plan.asrStep, { ok: true, status: 'planned', request: plan.asrStep.request }),
      stepSidecar(plan.srtStep, { ok: true, status: 'planned', request: plan.srtStep.request }),
      stepSidecar(plan.burnStep, { ok: true, status: normalized.burnSubtitles ? 'planned' : 'skipped' }),
    ];
    for (const sidecar of sidecars) await writeStep(paths.runDir, sidecar.stepId, sidecar);
    const finalManifest = {
      ...manifest,
      status: 'dry-run',
      finishedAt: new Date().toISOString(),
      steps: sidecars.map(summaryFromSidecar),
    };
    await writeManifest(paths.runDir, finalManifest);
    await writeProjectRunSummary(paths, finalManifest);
    return finalOutput({ paths, manifest: finalManifest, dryRun: true, plan });
  }

  const taskRunner = deps.runTask || runTask;
  const client = deps.client || createClient();
  const sidecars = [];
  let activeStep;

  try {
    await logger.write({ event: 'step_start', stepId: ASR_STEP_ID });
    activeStep = plan.asrStep;
    const asrOutput = await taskRunner({
      client,
      projectCode: normalized.projectCode,
      taskCode: plan.asrStep.taskCode,
      inputParams: plan.asrStep.inputParams,
      wait: normalized.wait,
      dryRun: false,
      meta: { category: 'subtitle', operation: 'asr-cn' },
    });
    const asrJsonUrl = extractAsrJsonUrl(asrOutput);
    const asrJsonText = await (deps.fetchText || fetchText)(asrJsonUrl);
    const asrJsonPath = await persistText({
      runDir: paths.runDir,
      stepId: ASR_STEP_ID,
      name: 'asr-json',
      content: prettyJsonText(asrJsonText),
      ext: 'json',
    });
    const asrSidecar = stepSidecar(plan.asrStep, {
      ...asrOutput,
      ok: true,
      status: 'success',
      asrJsonUrl,
      textArtifacts: [{ name: 'asr-json', path: asrJsonPath }],
    });
    sidecars.push(asrSidecar);
    await writeStep(paths.runDir, ASR_STEP_ID, asrSidecar);

    await logger.write({ event: 'step_start', stepId: SRT_STEP_ID });
    const srtInputParams = buildSrtInputParams({
      videoUrl: normalized.videoUrl,
      storyboardText: normalized.storyboardText,
      asrJsonUrl,
      asrJsonText,
    });
    const srtStep = {
      ...plan.srtStep,
      inputParams: srtInputParams,
      inputHash: hashInputs(srtInputParams),
      request: {
        projectCode: normalized.projectCode,
        taskCode: plan.srtStep.taskCode,
        inputParams: srtInputParams,
      },
    };
    activeStep = srtStep;
    const srtOutput = await taskRunner({
      client,
      projectCode: normalized.projectCode,
      taskCode: srtStep.taskCode,
      inputParams: srtInputParams,
      wait: normalized.wait,
      dryRun: false,
      meta: { category: 'subtitle', operation: 'srt-cn' },
    });
    const srtContent = extractSrtContent(srtOutput);
    const srtPath = await persistText({
      runDir: paths.runDir,
      stepId: SRT_STEP_ID,
      name: 'subtitles-zh',
      content: srtContent,
      ext: 'srt',
    });
    const srtSidecar = stepSidecar(srtStep, {
      ...srtOutput,
      ok: true,
      status: 'success',
      textArtifacts: [{ name: 'subtitles-zh', path: srtPath }],
    });
    sidecars.push(srtSidecar);
    await writeStep(paths.runDir, SRT_STEP_ID, srtSidecar);

    let videoPath;
    let burnSidecar = stepSidecar(plan.burnStep, { ok: true, status: 'skipped' });
    if (normalized.burnSubtitles) {
      await logger.write({ event: 'step_start', stepId: BURN_STEP_ID });
      activeStep = plan.burnStep;
      videoPath = path.join(paths.videosDir, 'video-with-zh-subtitles.mp4');
      await (deps.burnSubtitles || burnSubtitles)({
        inputVideo: normalized.videoUrl,
        srtPath,
        outputPath: videoPath,
        fontName: normalized.fontName,
        fontSize: normalized.fontSize,
        marginV: normalized.marginV,
      });
      burnSidecar = stepSidecar(plan.burnStep, {
        ok: true,
        status: 'success',
        localFiles: [{ kind: 'video', name: 'video-with-zh-subtitles', path: videoPath }],
      });
    }
    sidecars.push(burnSidecar);
    await writeStep(paths.runDir, BURN_STEP_ID, burnSidecar);

    const userArtifacts = [
      { kind: 'text', name: 'asr-json', url: asrJsonUrl, localPath: asrJsonPath },
      { kind: 'text', name: 'subtitles-zh-srt', localPath: srtPath },
      ...(videoPath ? [{ kind: 'video', name: 'video-with-zh-subtitles', localPath: videoPath }] : []),
    ];
    const finalManifest = {
      ...manifest,
      status: 'success',
      finishedAt: new Date().toISOString(),
      steps: sidecars.map(summaryFromSidecar),
      userArtifacts,
    };
    await writeManifest(paths.runDir, finalManifest);
    await writeProjectRunSummary(paths, finalManifest);
    return finalOutput({ paths, manifest: finalManifest, userArtifacts });
  } catch (error) {
    if (activeStep && !sidecars.some((sidecar) => sidecar.stepId === activeStep.stepId && sidecar.status === 'failed')) {
      const failedSidecar = stepSidecar(activeStep, {
        ok: false,
        status: 'failed',
        message: error.message,
        details: error.details,
        taskNo: extractTaskNo(error.details),
        recoverable: true,
      });
      sidecars.push(failedSidecar);
      await writeStep(paths.runDir, failedSidecar.stepId, failedSidecar);
    }
    const failureOutput = await finishFailedRun({
      paths,
      manifest,
      sidecars,
      plan,
      error,
    });
    throw makeStructuredFailureError(failureOutput);
  }
}

function buildPlan(options, paths) {
  const asrTask = getTaskDefinition(ASR_REGISTRY_ID);
  const srtTask = getTaskDefinition(SRT_REGISTRY_ID);
  const asrInputParams = { videoUrls: [options.videoUrl] };
  const plannedSrtInputParams = buildSrtInputParams({
    videoUrl: options.videoUrl,
    storyboardText: options.storyboardText,
    asrJsonUrl: '<asr-json-url from step 01>',
    asrJsonText: '{"planned":true}',
  });
  const runSpec = {
    workflow: WORKFLOW_ID,
    videoUrl: options.videoUrl,
    storyboardText: options.storyboardText,
    burnSubtitles: options.burnSubtitles,
    fontName: options.fontName,
    fontSize: options.fontSize,
    marginV: options.marginV,
  };
  const asrStep = {
    stepId: ASR_STEP_ID,
    name: 'asr-json',
    registryId: ASR_REGISTRY_ID,
    taskCode: asrTask.taskCode,
    inputParams: asrInputParams,
    inputHash: hashInputs(asrInputParams),
    request: { projectCode: options.projectCode, taskCode: asrTask.taskCode, inputParams: asrInputParams },
  };
  const srtStep = {
    stepId: SRT_STEP_ID,
    name: 'srt',
    registryId: SRT_REGISTRY_ID,
    taskCode: srtTask.taskCode,
    inputParams: plannedSrtInputParams,
    inputHash: hashInputs(plannedSrtInputParams),
    request: { projectCode: options.projectCode, taskCode: srtTask.taskCode, inputParams: plannedSrtInputParams },
    upstream: [ASR_STEP_ID],
  };
  const burnStep = {
    stepId: BURN_STEP_ID,
    name: 'burn-subtitles',
    registryId: undefined,
    taskCode: 'local-ffmpeg',
    inputParams: {
      inputVideo: options.videoUrl,
      outputPath: path.join(paths.videosDir, 'video-with-zh-subtitles.mp4'),
      fontName: options.fontName,
      fontSize: options.fontSize,
      marginV: options.marginV,
    },
    inputHash: hashInputs({ videoUrl: options.videoUrl, fontName: options.fontName, fontSize: options.fontSize, marginV: options.marginV }),
    upstream: [SRT_STEP_ID],
  };
  return {
    runSpecHash: hashInputs(runSpec),
    cost: estimateCost([
      { registryId: ASR_REGISTRY_ID },
      { registryId: SRT_REGISTRY_ID },
    ]),
    asrStep,
    srtStep,
    burnStep,
  };
}

function buildSrtInputParams({ videoUrl, storyboardText, asrJsonUrl, asrJsonText }) {
  const payload = {
    video: {
      url: videoUrl,
      asrJsonUrl,
      asrJson: parseJsonOrText(asrJsonText),
    },
    storyboard: {
      content: storyboardText || '',
    },
    output: {
      format: 'srt',
      language: 'zh-CN',
    },
    rules: [
      '根据 ASR 时间轴生成标准 SRT。',
      '结合分镜内容修正错字、角色台词和断句。',
      '只输出可直接保存为 .srt 的字幕内容。',
      '不要添加说话人标签、解释文字、Markdown 或代码块。',
    ],
  };
  return {
    userMessage: Buffer.from(JSON.stringify(payload), 'utf8').toString('base64'),
    imageUrls: null,
  };
}

async function normalizeOptions(options = {}, deps = {}) {
  const storyboardText = options.storyboardText || (options.storyboardFile ? await readFile(options.storyboardFile, 'utf8') : '');
  if (!options.videoUrl && !options.videoFile) {
    throw new ShotFunOpenApiError('video-subtitle workflow requires --video-url or --video-file.');
  }
  const upload = await resolveVideoUrl(options, deps);
  return {
    projectCode: resolveProjectCode(options.projectCode),
    projectName: options.projectName,
    projectSlug: options.projectSlug,
    runId: options.runId,
    outputDir: options.outputDir,
    cwd: options.cwd,
    videoUrl: upload.videoUrl,
    sourceVideoFile: options.videoFile,
    upload,
    storyboardText,
    burnSubtitles: options.burnSubtitles !== false,
    fontName: options.fontName || 'Microsoft YaHei',
    fontSize: Number(options.fontSize || 18),
    marginV: Number(options.marginV || 48),
    wait: options.wait !== false,
    dryRun: Boolean(options.dryRun),
  };
}

async function resolveVideoUrl(options, deps = {}) {
  if (options.videoUrl) {
    return { videoUrl: options.videoUrl, source: 'remote' };
  }
  if (options.dryRun) {
    return {
      videoUrl: `https://<uploaded-from:${options.videoFile}>`,
      source: 'local-file',
      file: options.videoFile,
      dryRun: true,
    };
  }

  const uploader = deps.uploadFiles || uploadFiles;
  const client = deps.client || createClient();
  const uploaded = await uploader(client, [options.videoFile], options.uploadPath || 'video-subtitle');
  const videoUrl = uploaded.urls?.[0];
  if (!videoUrl) throw new ShotFunOpenApiError('Upload response did not include a video URL.', uploaded);
  return {
    videoUrl,
    source: 'local-file',
    file: options.videoFile,
    uploads: uploaded.uploads,
  };
}

function stepSidecar(step, payload) {
  return {
    stepId: step.stepId,
    name: step.name,
    registryId: step.registryId,
    taskCode: step.taskCode,
    inputParams: step.inputParams,
    inputHash: step.inputHash,
    registryVersion: REGISTRY_VERSION,
    workflowVersion: WORKFLOW_VERSION,
    upstream: step.upstream || [],
    ...payload,
  };
}

function summaryFromSidecar(sidecar) {
  return {
    stepId: sidecar.stepId,
    name: sidecar.name,
    status: sidecar.status,
    registryId: sidecar.registryId,
    taskCode: sidecar.taskCode,
    taskNo: sidecar.taskNo,
    resultUrls: sidecar.resultUrls,
    asrJsonUrl: sidecar.asrJsonUrl,
    textArtifacts: sidecar.textArtifacts,
    localFiles: sidecar.localFiles,
    error: sidecar.message,
    details: sidecar.details,
    recoverable: sidecar.recoverable,
  };
}

function finalOutput({ paths, manifest, userArtifacts = [], dryRun = false, plan = undefined }) {
  return {
    ok: manifest.status !== 'partial_failed' && manifest.status !== 'failed',
    status: normalizeOutputStatus(manifest.status),
    ...(dryRun ? { dryRun: true, plan: publicPlan(plan) } : {}),
    runId: paths.runId,
    projectName: paths.projectName,
    projectSlug: paths.projectSlug,
    outputDir: paths.runDir,
    manifest: paths.manifestPath,
    summary: summarizeSteps(manifest.steps || []),
    steps: manifest.steps,
    userArtifacts,
    failures: manifest.failures,
    cost: manifest.cost,
  };
}

async function finishFailedRun({ paths, manifest, sidecars, plan, error }) {
  const steps = sidecars.map(summaryFromSidecar);
  const userArtifacts = buildUserArtifacts(sidecars.filter((sidecar) => sidecar.ok === true));
  const succeededCount = sidecars.filter((sidecar) => sidecar.status === 'success').length;
  const status = succeededCount > 0 ? 'partial_failed' : 'failed';
  const failures = sidecars
    .filter((sidecar) => sidecar.status === 'failed')
    .map((sidecar) => ({
      stepId: sidecar.stepId,
      name: sidecar.name,
      taskNo: sidecar.taskNo,
      error: sidecar.message || error.message,
      details: sidecar.details,
      recoverable: sidecar.recoverable,
    }));
  const finalManifest = {
    ...manifest,
    ok: false,
    status,
    failedAt: new Date().toISOString(),
    error: error.message,
    steps,
    userArtifacts,
    failures,
  };
  await writeManifest(paths.runDir, finalManifest);
  await writeProjectRunSummary(paths, finalManifest);
  return finalOutput({ paths, manifest: finalManifest, userArtifacts, plan });
}

function normalizeOutputStatus(status) {
  if (status === 'success') return 'succeeded';
  return status;
}

function summarizeSteps(steps = []) {
  return {
    total: steps.length,
    succeeded: steps.filter((step) => step.status === 'success').length,
    failed: steps.filter((step) => step.status === 'failed').length,
  };
}

function publicPlan(plan) {
  return {
    workflow: WORKFLOW_ID,
    workflowVersion: WORKFLOW_VERSION,
    registryVersion: REGISTRY_VERSION,
    runSpecHash: plan.runSpecHash,
    cost: plan.cost,
    steps: [plan.asrStep, plan.srtStep, plan.burnStep].map((step) => ({
      stepId: step.stepId,
      name: step.name,
      registryId: step.registryId,
      taskCode: step.taskCode,
      upstream: step.upstream || [],
      inputParams: step.inputParams,
    })),
  };
}

function extractAsrJsonUrl(output) {
  const url = output?.resultPayload?.videoUrl || output?.resultPayload?.resultUrl || output?.resultUrls?.[0];
  if (!url) throw new ShotFunOpenApiError('ASR task did not return videoUrl/resultUrl for the transcription JSON.', output);
  return url;
}

function extractSrtContent(output) {
  const content = output?.resultPayload?.content || output?.result?.content || output?.textArtifacts?.find((item) => item.name === 'content')?.text;
  if (!content || !String(content).trim()) throw new ShotFunOpenApiError('SRT task did not return non-empty content.', output);
  return String(content).trimEnd() + '\n';
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new ShotFunOpenApiError(`Failed to download ASR JSON: ${response.status} ${response.statusText}`, { url });
  return await response.text();
}

function prettyJsonText(value) {
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function parseJsonOrText(value) {
  try {
    return JSON.parse(value);
  } catch {
    return { rawText: value };
  }
}

async function burnSubtitles({ inputVideo, srtPath, outputPath, fontName, fontSize, marginV }) {
  const filter = [
    `subtitles='${escapeSubtitlePath(srtPath)}'`,
    `force_style='FontName=${escapeStyleValue(fontName)},FontSize=${Number(fontSize)},Outline=2,Shadow=0,MarginV=${Number(marginV)},Alignment=2'`,
  ].join(':');
  await runProcess('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    inputVideo,
    '-vf',
    filter,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'copy',
    '-movflags',
    '+faststart',
    outputPath,
  ]);
}

function runProcess(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new ShotFunOpenApiError(`${command} failed with exit code ${code}: ${stderr.trim()}`));
    });
  });
}

function escapeSubtitlePath(filePath) {
  return path.resolve(filePath)
    .replaceAll('\\', '/')
    .replace(/^([A-Za-z]):/, '$1\\:')
    .replaceAll("'", "\\'")
    .replaceAll(',', '\\,');
}

function escapeStyleValue(value) {
  return String(value).replaceAll(',', ' ').replaceAll("'", '');
}
