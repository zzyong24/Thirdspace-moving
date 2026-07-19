#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_SERIES_OUTPUT = "原片分析/全剧/source_asset_candidates.json";

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
    process.exitCode = 1;
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.h) {
    printUsage();
    return;
  }
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const episodeId = args["episode-id"];
  const inputPath = args["video-understanding"] ??
    (episodeId ? `原片分析/${episodeId}/视频理解/video_understanding.json` : undefined);
  if (!inputPath) {
    throw new Error("Missing --episode-id or --video-understanding.");
  }

  const outputPath = args.output ?? DEFAULT_SERIES_OUTPUT;
  const payload = buildSourceAssetCandidates({
    projectRoot,
    videoUnderstandingPath: inputPath,
    episodeId,
  });
  writeJson(projectRoot, outputPath, payload);

  if (episodeId && args["episode-output"] !== "false") {
    writeJson(projectRoot, `原片分析/${episodeId}/资产/source_asset_candidates.json`, payload);
  }

  console.log(JSON.stringify({
    ok: true,
    outputPath,
    counts: {
      characters: payload.characters.length,
      scenes: payload.scenes.length,
      props: payload.props.length,
    },
  }, null, 2));
}

function printUsage() {
  console.log([
    "Build source asset candidates from video_understanding.v2.",
    "",
    "Usage:",
    "  node agent-skills/shotfun-drama-localization-pipeline/scripts/build-source-asset-candidates.mjs \\",
    "    --project-root <project-root> \\",
    "    --episode-id EP01",
    "",
    "Options:",
    "  --project-root <path>           Project root. Defaults to cwd.",
    "  --episode-id <id>               Episode id; defaults input to 原片分析/{episode_id}/视频理解/video_understanding.json.",
    "  --video-understanding <path>    Explicit video_understanding.json path relative to project root.",
    "  --output <path>                 Series output path. Defaults to 原片分析/全剧/source_asset_candidates.json.",
    "  --episode-output false          Disable per-episode mirror output.",
    "  --help, -h                      Show this help.",
  ].join("\n"));
}

export function buildSourceAssetCandidates({ projectRoot, videoUnderstandingPath, episodeId }) {
  const relativeInput = normalizeRelativePath(videoUnderstandingPath);
  const videoUnderstanding = readJson(projectRoot, relativeInput);
  const resolvedEpisodeId = episodeId || videoUnderstanding.episodeId || inferEpisodeId(relativeInput);
  const inputRef = {
    path: relativeInput,
    schemaVersion: videoUnderstanding.schemaVersion,
    promptVersion: videoUnderstanding.promptVersion,
    model: videoUnderstanding.model,
  };

  return {
    schemaVersion: "source_asset_candidates.v1",
    source: "video_understanding.v2",
    generatedFrom: [inputRef],
    characters: normalizeCharacters(videoUnderstanding, resolvedEpisodeId, relativeInput),
    scenes: normalizeScenes(videoUnderstanding, resolvedEpisodeId, relativeInput),
    props: normalizeProps(videoUnderstanding, resolvedEpisodeId, relativeInput),
  };
}

export function validateSourceAssetCandidatesPayload(payload) {
  const errors = [];
  if (!isObject(payload) || Array.isArray(payload)) {
    return [{ error: "source_asset_candidates.json must be a top-level object" }];
  }
  if (payload.schemaVersion !== "source_asset_candidates.v1") {
    errors.push({ error: "schemaVersion must be source_asset_candidates.v1" });
  }
  for (const field of ["characters", "scenes", "props"]) {
    if (!Array.isArray(payload[field])) {
      errors.push({ field, error: `${field} must be an array` });
      continue;
    }
    for (const [index, row] of payload[field].entries()) {
      validateCandidateRow(field, index, row, errors);
    }
  }
  return errors;
}

export function collectSourceCandidateIds(payload) {
  const ids = new Set();
  for (const field of ["characters", "scenes", "props"]) {
    for (const row of Array.isArray(payload?.[field]) ? payload[field] : []) {
      if (row?.sourceCandidateId) ids.add(row.sourceCandidateId);
    }
  }
  return ids;
}

function normalizeCharacters(videoUnderstanding, episodeId, inputPath) {
  return toArray(videoUnderstanding.sourceCharacters).map((character, index) => {
    const id = character.sourceCharacterId || `SC${String(index + 1).padStart(3, "0")}`;
    return cleanObject({
      sourceCandidateId: `source_character:${id}`,
      assetType: "character",
      sourceEntityId: id,
      sourceNameOrLabel: character.sourceNameOrLabel || character.sourceName || character.name || id,
      aliasesObserved: toArray(character.aliasesObserved),
      sourceEpisodeIds: [episodeId].filter(Boolean),
      sourceEvidenceTimestamps: unique([
        displayTime(character.firstSeenTimeRange),
        displayTime(character.lastSeenTimeRange),
        ...shotTimesForEntity(videoUnderstanding, id, "characters"),
      ].filter(Boolean)),
      sourcePositioning: character.sourceRole || character.storyFunction || "源片人物",
      storyFunction: character.storyFunction || character.sourceRole || "",
      recurrenceLevel: recurrenceLevel(shotCountForEntity(videoUnderstanding, id, "characters")),
      productionAssetRequired: true,
      evidenceRefs: [{ kind: "video_understanding", path: inputPath, entityId: id }],
      confidence: confidenceFromUncertainty(character.uncertainty),
      notes: character.uncertainty?.length ? character.uncertainty.join("; ") : "",
    });
  });
}

function normalizeScenes(videoUnderstanding, episodeId, inputPath) {
  return toArray(videoUnderstanding.sourceScenes).map((scene, index) => {
    const id = scene.sourceSceneId || `SS${String(index + 1).padStart(3, "0")}`;
    return cleanObject({
      sourceCandidateId: `source_scene:${id}`,
      assetType: "scene",
      sourceEntityId: id,
      sourceNameOrLabel: scene.sourceNameOrLabel || scene.sourceName || scene.name || id,
      sourceEpisodeIds: [episodeId].filter(Boolean),
      sourceEvidenceTimestamps: unique([
        ...toArray(scene.timeRanges).map(displayTime),
        ...shotTimesForEntity(videoUnderstanding, id, "scene"),
      ].filter(Boolean)),
      sourcePositioning: scene.storyFunction || "源片场景",
      storyFunction: scene.storyFunction || "",
      recurrenceLevel: recurrenceLevel(shotCountForEntity(videoUnderstanding, id, "scene")),
      productionAssetRequired: true,
      evidenceRefs: [{ kind: "video_understanding", path: inputPath, entityId: id }],
      confidence: confidenceFromUncertainty(scene.uncertainty),
      notes: scene.description || "",
    });
  });
}

function normalizeProps(videoUnderstanding, episodeId, inputPath) {
  return toArray(videoUnderstanding.coreProps).map((prop, index) => {
    const id = prop.sourcePropId || `SP${String(index + 1).padStart(3, "0")}`;
    return cleanObject({
      sourceCandidateId: `source_prop:${id}`,
      assetType: "prop",
      sourceEntityId: id,
      sourceNameOrLabel: prop.sourceNameOrLabel || prop.sourceName || prop.name || id,
      sourceEpisodeIds: [episodeId].filter(Boolean),
      sourceEvidenceTimestamps: unique([
        ...toArray(prop.timeRanges).map(displayTime),
        ...shotTimesForEntity(videoUnderstanding, id, "props"),
      ].filter(Boolean)),
      sourcePositioning: prop.storyFunction || prop.usage || "源片核心道具",
      storyFunction: prop.storyFunction || "",
      recurrenceLevel: recurrenceLevel(shotCountForEntity(videoUnderstanding, id, "props")),
      productionAssetRequired: true,
      evidenceRefs: [{ kind: "video_understanding", path: inputPath, entityId: id }],
      confidence: confidenceFromUncertainty(prop.uncertainty),
      notes: prop.description || "",
    });
  });
}

function validateCandidateRow(field, index, row, errors) {
  if (!isObject(row) || Array.isArray(row)) {
    errors.push({ field, index, error: "candidate row must be an object" });
    return;
  }
  for (const requiredField of [
    "sourceCandidateId",
    "assetType",
    "sourceNameOrLabel",
    "sourceEpisodeIds",
    "sourceEvidenceTimestamps",
    "sourcePositioning",
    "storyFunction",
    "recurrenceLevel",
    "productionAssetRequired",
    "evidenceRefs",
    "confidence",
  ]) {
    if (!(requiredField in row)) {
      errors.push({ field, index, error: `missing required field: ${requiredField}` });
    }
  }
  const expectedType = field === "characters" ? "character" : field === "scenes" ? "scene" : "prop";
  if (row.assetType !== expectedType) {
    errors.push({ field, index, error: `assetType must be ${expectedType}` });
  }
  for (const arrayField of ["sourceEpisodeIds", "sourceEvidenceTimestamps", "evidenceRefs"]) {
    if (arrayField in row && !Array.isArray(row[arrayField])) {
      errors.push({ field, index, error: `${arrayField} must be an array` });
    }
  }
}

function shotTimesForEntity(videoUnderstanding, entityId, field) {
  return toArray(videoUnderstanding.shots)
    .filter((shot) => toArray(shot[field]).includes(entityId))
    .map((shot) => displayTime(shot.timeRange));
}

function shotCountForEntity(videoUnderstanding, entityId, field) {
  return shotTimesForEntity(videoUnderstanding, entityId, field).length;
}

function recurrenceLevel(count) {
  if (count >= 3) return "recurring";
  if (count >= 1) return "single_episode";
  return "candidate";
}

function confidenceFromUncertainty(uncertainty) {
  return toArray(uncertainty).length ? "medium" : "high";
}

function displayTime(timeRange) {
  if (!timeRange) return "";
  if (typeof timeRange === "string") return timeRange;
  if (typeof timeRange.display === "string" && timeRange.display.trim()) return timeRange.display.trim();
  if (Number.isFinite(timeRange.startSeconds)) return `${Number(timeRange.startSeconds).toFixed(3)}s`;
  return "";
}

function readJson(projectRoot, relativePath) {
  const fullPath = path.join(projectRoot, relativePath);
  if (!existsSync(fullPath)) throw new Error(`Missing required file: ${relativePath}`);
  try {
    return JSON.parse(readFileSync(fullPath, "utf8"));
  } catch (error) {
    throw new Error(`Invalid JSON in ${relativePath}: ${error.message}`);
  }
}

function writeJson(projectRoot, relativePath, payload) {
  const fullPath = path.join(projectRoot, relativePath);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, `${JSON.stringify(payload, null, 2)}\n`);
}

function normalizeRelativePath(value) {
  return String(value || "").replace(/\\/g, "/").replace(/^\.\//, "");
}

function inferEpisodeId(relativePath) {
  const match = relativePath.match(/原片分析\/([^/]+)\//);
  return match?.[1] || "";
}

function unique(values) {
  return Array.from(new Set(values));
}

function toArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function cleanObject(value) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));
}

function isObject(value) {
  return value !== null && typeof value === "object";
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "-h") {
      args.h = "true";
      continue;
    }
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = "true";
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}
