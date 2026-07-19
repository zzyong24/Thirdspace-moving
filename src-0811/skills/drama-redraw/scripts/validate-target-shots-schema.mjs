#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join(
  "原片分析",
  "全剧",
  "source_episode_index.json",
);
const SOURCE_SHOTS_SUFFIX = path.join("剧情", "source_shots.json");
const TARGET_SHOTS_SUFFIX = path.join("分镜", "target_shots.json");

const TOP_LEVEL_KEYS = new Set([
  "schemaVersion",
  "promptVersion",
  "episodeId",
  "sourceShotsPath",
  "targetLocalizationContractPath",
  "assetConfirmationPath",
  "targetLanguage",
  "targetMarket",
  "durationSeconds",
  "overallSummary",
  "targetCharacters",
  "targetScenes",
  "targetProps",
  "visibleText",
  "shots",
]);
const REQUIRED_TOP_LEVEL_KEYS = [
  "schemaVersion",
  "episodeId",
  "sourceShotsPath",
  "targetLocalizationContractPath",
  "assetConfirmationPath",
  "targetLanguage",
  "targetMarket",
  "durationSeconds",
  "overallSummary",
  "targetCharacters",
  "targetScenes",
  "targetProps",
  "visibleText",
  "shots",
];

const TIME_RANGE_KEYS = new Set([
  "startSeconds",
  "endSeconds",
  "durationSeconds",
  "display",
]);
const REQUIRED_TIME_RANGE_KEYS = [
  "startSeconds",
  "endSeconds",
  "durationSeconds",
  "display",
];

const SHOT_KEYS = new Set([
  "targetShotId",
  "sourceShotId",
  "shotNumber",
  "timeRange",
  "scene",
  "characters",
  "props",
  "blockingSpatialRelation",
  "visualAction",
  "framingComposition",
  "cameraMovement",
  "lightingColor",
  "dialogueEvents",
  "audioObservation",
  "visibleTextRefs",
  "postProductionTransitions",
  "storyFunction",
  "timingAdaptation",
  "uncertainty",
]);
const REQUIRED_SHOT_KEYS = [...SHOT_KEYS];

const DIALOGUE_EVENT_KEYS = new Set([
  "dialogueEventId",
  "sourceDialogueEventId",
  "speakerTargetCharacterId",
  "listenerTargetCharacterIds",
  "dialogueMode",
  "targetText",
  "language",
  "certainty",
  "uncertainty",
]);
const REQUIRED_DIALOGUE_EVENT_KEYS = [...DIALOGUE_EVENT_KEYS];
const DIALOGUE_MODES = new Set([
  "onscreen_dialogue",
  "offscreen_dialogue",
  "voiceover",
  "inner_monologue",
  "no_dialogue",
  "offscreen_continuation_no_new_dialogue",
]);

const AUDIO_OBSERVATION_KEYS = new Set(["soundEffects", "bgm"]);
const TIMING_ADAPTATION_KEYS = new Set(["policy", "reason"]);
const TIMING_ADAPTATION_POLICIES = new Set([
  "match_source",
  "expand_for_target_dialogue",
  "compress_action",
  "merge_adjacent_source_shots",
  "split_source_shot",
]);

const FORBIDDEN_FIELD_NAMES = new Set([
  "source_shots",
  "sourceShots",
  "sourceShotIds",
  "sourceTimeRange",
  "targetTimeRange",
  "targetCharactersInShot",
  "targetScene",
  "targetPropsInShot",
  "targetDialogue",
  "targetBlocking",
  "targetBlockingSpatialRelation",
  "targetVisualAction",
  "localizedVisualAction",
  "promptAction",
  "promptText",
  "prompt",
  "generationUnit",
  "generation_unit",
  "Asset://",
  "@image",
  "dialogue_timing",
  "dialogueTiming",
  "observedText",
  "speakerSourceCharacterId",
  "listenerSourceCharacterIds",
  "sourceText",
  "source_text",
]);

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateTargetShotsSchemaProject(projectRoot, {
    episodeId: args["episode-id"] ? String(args["episode-id"]) : "",
    file: args.file ? String(args.file) : "",
  });
  const output = JSON.stringify(result, null, 2);
  if (result.ok) console.log(output);
  else {
    console.error(output);
    process.exitCode = 1;
  }
}

export function validateTargetShotsSchemaProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = { projectRoot: root, checked: [], errors: [] };
  const files = targetShotFiles(root, options);

  if (files.length === 0) {
    ctx.errors.push({
      error:
        "missing target_shots.json; expected 转绘方案/{episode_id}/分镜/target_shots.json",
    });
  }

  for (const file of files) {
    const payload = readJson(ctx, file);
    if (!payload) continue;
    const sourceShotIds = sourceShotIdSet(ctx, payload, file);
    validateTargetShotsPayload(payload, {
      file,
      errors: ctx.errors,
      sourceShotIds,
    });
  }

  return {
    ok: ctx.errors.length === 0,
    checked: ctx.checked,
    summary: {
      files: files.length,
      errors: ctx.errors.length,
    },
    errors: ctx.errors,
  };
}

export function validateTargetShotsPayload(payload, options = {}) {
  const errors = options.errors ?? [];
  const file = options.file ?? "target_shots.json";
  validateRecord(errors, file, "root", payload);
  if (!isRecord(payload)) return errors;

  reportForbiddenFields(errors, file, payload);
  validateAllowedKeys(errors, file, "root", payload, TOP_LEVEL_KEYS);
  validateRequiredKeys(errors, file, "root", payload, REQUIRED_TOP_LEVEL_KEYS);

  if (payload.schemaVersion !== "target_shots.v1") {
    errors.push({
      file,
      path: "schemaVersion",
      error: 'target_shots.json must use schemaVersion "target_shots.v1"',
      actual: payload.schemaVersion,
    });
  }
  if (
    payload.promptVersion &&
    payload.promptVersion !== "target_shots.v1.prompt"
  ) {
    errors.push({
      file,
      path: "promptVersion",
      error: 'promptVersion must be "target_shots.v1.prompt"',
      actual: payload.promptVersion,
    });
  }

  validateString(errors, file, "episodeId", payload.episodeId, {
    nonEmpty: true,
  });
  validateString(errors, file, "sourceShotsPath", payload.sourceShotsPath, {
    nonEmpty: true,
  });
  validateString(
    errors,
    file,
    "targetLocalizationContractPath",
    payload.targetLocalizationContractPath,
    { nonEmpty: true },
  );
  validateString(
    errors,
    file,
    "assetConfirmationPath",
    payload.assetConfirmationPath,
    { nonEmpty: true },
  );
  validateString(errors, file, "targetLanguage", payload.targetLanguage, {
    nonEmpty: true,
  });
  validateString(errors, file, "targetMarket", payload.targetMarket, {
    nonEmpty: true,
  });
  validateNumber(errors, file, "durationSeconds", payload.durationSeconds, {
    positive: true,
  });
  validateString(errors, file, "overallSummary", payload.overallSummary, {
    nonEmpty: true,
  });
  for (const key of [
    "targetCharacters",
    "targetScenes",
    "targetProps",
    "visibleText",
    "shots",
  ]) {
    validateArray(errors, file, key, payload[key]);
  }
  if (Array.isArray(payload.shots) && payload.shots.length === 0) {
    errors.push({
      file,
      path: "shots",
      error: "shots[] must contain at least one target shot",
    });
  }

  for (const [index, shot] of arrayEntries(payload.shots)) {
    validateShot(errors, file, `shots[${index}]`, shot, options.sourceShotIds);
  }
  validateTimelineCoverage(errors, file, payload);

  return errors;
}

function validateShot(errors, file, base, shot, sourceShotIds) {
  validateRecord(errors, file, base, shot);
  if (!isRecord(shot)) return;
  validateAllowedKeys(errors, file, base, shot, SHOT_KEYS);
  validateRequiredKeys(errors, file, base, shot, REQUIRED_SHOT_KEYS);
  validateString(errors, file, `${base}.targetShotId`, shot.targetShotId, {
    nonEmpty: true,
  });
  validateString(errors, file, `${base}.sourceShotId`, shot.sourceShotId, {
    nonEmpty: true,
  });
  if (
    sourceShotIds?.size > 0 &&
    typeof shot.sourceShotId === "string" &&
    !sourceShotIds.has(shot.sourceShotId)
  ) {
    errors.push({
      file,
      path: `${base}.sourceShotId`,
      error: "sourceShotId is not present in source_shots.json",
      sourceShotId: shot.sourceShotId,
    });
  }
  validateNumber(errors, file, `${base}.shotNumber`, shot.shotNumber, {
    positive: true,
  });
  validateTimeRange(errors, file, `${base}.timeRange`, shot.timeRange);
  for (const key of [
    "scene",
    "characters",
    "props",
    "visibleTextRefs",
    "dialogueEvents",
    "uncertainty",
  ]) {
    validateArray(errors, file, `${base}.${key}`, shot[key]);
  }
  validateTargetAssetIds(errors, file, `${base}.scene`, shot.scene, "scene:");
  validateTargetAssetIds(
    errors,
    file,
    `${base}.characters`,
    shot.characters,
    "character:",
  );
  validateTargetAssetIds(errors, file, `${base}.props`, shot.props, "prop:");
  for (const key of [
    "blockingSpatialRelation",
    "visualAction",
    "framingComposition",
    "cameraMovement",
    "lightingColor",
    "postProductionTransitions",
    "storyFunction",
  ]) {
    validateString(errors, file, `${base}.${key}`, shot[key], {
      nonEmpty: true,
    });
  }

  validateRecord(
    errors,
    file,
    `${base}.audioObservation`,
    shot.audioObservation,
  );
  if (isRecord(shot.audioObservation)) {
    validateAllowedKeys(
      errors,
      file,
      `${base}.audioObservation`,
      shot.audioObservation,
      AUDIO_OBSERVATION_KEYS,
    );
    validateRequiredKeys(
      errors,
      file,
      `${base}.audioObservation`,
      shot.audioObservation,
      [...AUDIO_OBSERVATION_KEYS],
    );
  }

  validateRecord(
    errors,
    file,
    `${base}.timingAdaptation`,
    shot.timingAdaptation,
  );
  if (isRecord(shot.timingAdaptation)) {
    validateAllowedKeys(
      errors,
      file,
      `${base}.timingAdaptation`,
      shot.timingAdaptation,
      TIMING_ADAPTATION_KEYS,
    );
    validateRequiredKeys(
      errors,
      file,
      `${base}.timingAdaptation`,
      shot.timingAdaptation,
      [...TIMING_ADAPTATION_KEYS],
    );
    validateString(
      errors,
      file,
      `${base}.timingAdaptation.policy`,
      shot.timingAdaptation.policy,
      { nonEmpty: true },
    );
    validateString(
      errors,
      file,
      `${base}.timingAdaptation.reason`,
      shot.timingAdaptation.reason,
      { nonEmpty: true },
    );
    if (
      typeof shot.timingAdaptation.policy === "string" &&
      !TIMING_ADAPTATION_POLICIES.has(shot.timingAdaptation.policy)
    ) {
      errors.push({
        file,
        path: `${base}.timingAdaptation.policy`,
        error: "invalid timingAdaptation policy",
        allowed: [...TIMING_ADAPTATION_POLICIES],
      });
    }
  }

  for (const [index, dialogue] of arrayEntries(shot.dialogueEvents)) {
    validateDialogueEvent(
      errors,
      file,
      `${base}.dialogueEvents[${index}]`,
      dialogue,
    );
  }
}

function validateDialogueEvent(errors, file, base, dialogue) {
  validateRecord(errors, file, base, dialogue);
  if (!isRecord(dialogue)) return;
  validateAllowedKeys(errors, file, base, dialogue, DIALOGUE_EVENT_KEYS);
  validateRequiredKeys(
    errors,
    file,
    base,
    dialogue,
    REQUIRED_DIALOGUE_EVENT_KEYS,
  );
  validateString(
    errors,
    file,
    `${base}.dialogueEventId`,
    dialogue.dialogueEventId,
    { nonEmpty: true },
  );
  validateString(
    errors,
    file,
    `${base}.sourceDialogueEventId`,
    dialogue.sourceDialogueEventId,
  );
  validateString(
    errors,
    file,
    `${base}.speakerTargetCharacterId`,
    dialogue.speakerTargetCharacterId,
  );
  validateArray(
    errors,
    file,
    `${base}.listenerTargetCharacterIds`,
    dialogue.listenerTargetCharacterIds,
  );
  validateTargetAssetIds(
    errors,
    file,
    `${base}.listenerTargetCharacterIds`,
    dialogue.listenerTargetCharacterIds,
    "character:",
  );
  validateString(errors, file, `${base}.dialogueMode`, dialogue.dialogueMode, {
    nonEmpty: true,
  });
  validateString(errors, file, `${base}.targetText`, dialogue.targetText);
  validateString(errors, file, `${base}.language`, dialogue.language, {
    nonEmpty: true,
  });
  validateString(errors, file, `${base}.certainty`, dialogue.certainty, {
    nonEmpty: true,
  });
  validateArray(errors, file, `${base}.uncertainty`, dialogue.uncertainty);
  if (
    dialogue.dialogueMode !== "no_dialogue" &&
    dialogue.dialogueMode !== "offscreen_continuation_no_new_dialogue"
  ) {
    validateString(
      errors,
      file,
      `${base}.speakerTargetCharacterId`,
      dialogue.speakerTargetCharacterId,
      { nonEmpty: true },
    );
    validateString(errors, file, `${base}.targetText`, dialogue.targetText, {
      nonEmpty: true,
    });
  }
  if (
    typeof dialogue.speakerTargetCharacterId === "string" &&
    dialogue.speakerTargetCharacterId
  ) {
    validateTargetAssetIds(
      errors,
      file,
      `${base}.speakerTargetCharacterId`,
      [dialogue.speakerTargetCharacterId],
      "character:",
    );
  }
  if (
    typeof dialogue.dialogueMode === "string" &&
    !DIALOGUE_MODES.has(dialogue.dialogueMode)
  ) {
    errors.push({
      file,
      path: `${base}.dialogueMode`,
      error: "invalid dialogueMode",
      allowed: [...DIALOGUE_MODES],
    });
  }
}

function validateTimelineCoverage(errors, file, payload) {
  if (!Array.isArray(payload.shots) || payload.shots.length === 0) return;
  const rows = payload.shots
    .map((shot, index) => ({
      index,
      start: Number(shot?.timeRange?.startSeconds),
      end: Number(shot?.timeRange?.endSeconds),
    }))
    .filter((row) => Number.isFinite(row.start) && Number.isFinite(row.end))
    .sort((a, b) => a.start - b.start);
  if (rows.length !== payload.shots.length) return;
  const first = rows[0];
  if (Math.abs(first.start) > 0.05) {
    errors.push({
      file,
      path: `shots[${first.index}].timeRange.startSeconds`,
      error: "target shots timeline must start at 0",
      actual: first.start,
    });
  }
  let cursor = first.end;
  for (const row of rows.slice(1)) {
    const gap = row.start - cursor;
    if (Math.abs(gap) > 0.05) {
      errors.push({
        file,
        path: `shots[${row.index}].timeRange.startSeconds`,
        error:
          gap > 0
            ? "target shots timeline has a gap"
            : "target shots timeline overlaps",
        previousEndSeconds: round(cursor),
        actualStartSeconds: round(row.start),
      });
    }
    cursor = Math.max(cursor, row.end);
  }
  if (
    Number.isFinite(payload.durationSeconds) &&
    Math.abs(cursor - payload.durationSeconds) > 0.05
  ) {
    errors.push({
      file,
      path: "durationSeconds",
      error: "durationSeconds must equal the end of the final target shot",
      expected: round(cursor),
      actual: payload.durationSeconds,
    });
  }
}

function validateTimeRange(errors, file, base, value) {
  validateRecord(errors, file, base, value);
  if (!isRecord(value)) return;
  validateAllowedKeys(errors, file, base, value, TIME_RANGE_KEYS);
  validateRequiredKeys(errors, file, base, value, REQUIRED_TIME_RANGE_KEYS);
  validateNumber(errors, file, `${base}.startSeconds`, value.startSeconds);
  validateNumber(errors, file, `${base}.endSeconds`, value.endSeconds);
  validateNumber(
    errors,
    file,
    `${base}.durationSeconds`,
    value.durationSeconds,
  );
  validateString(errors, file, `${base}.display`, value.display, {
    nonEmpty: true,
  });
  if (
    Number.isFinite(value.startSeconds) &&
    Number.isFinite(value.endSeconds) &&
    value.endSeconds <= value.startSeconds
  ) {
    errors.push({
      file,
      path: base,
      error: "timeRange.endSeconds must be greater than timeRange.startSeconds",
    });
  }
  if (
    Number.isFinite(value.startSeconds) &&
    Number.isFinite(value.endSeconds) &&
    Number.isFinite(value.durationSeconds)
  ) {
    const expected = value.endSeconds - value.startSeconds;
    if (Math.abs(expected - value.durationSeconds) > 0.05) {
      errors.push({
        file,
        path: `${base}.durationSeconds`,
        error: "timeRange.durationSeconds must equal endSeconds - startSeconds",
        expected: round(expected),
        actual: value.durationSeconds,
      });
    }
  }
}

function sourceShotIdSet(ctx, targetPayload, targetFile) {
  const relativePath =
    typeof targetPayload.sourceShotsPath === "string"
      ? targetPayload.sourceShotsPath
      : "";
  const fallbackEpisodeId = targetPayload.episodeId
    ? normalizeEpisodeId(targetPayload.episodeId)
    : "";
  const candidates = [
    relativePath,
    fallbackEpisodeId
      ? path.join("原片分析", fallbackEpisodeId, SOURCE_SHOTS_SUFFIX)
      : "",
  ].filter(Boolean);
  const sourcePath = candidates.find((candidate) =>
    existsSync(path.join(ctx.projectRoot, candidate)),
  );
  if (!sourcePath) return new Set();
  const payload = readJson(ctx, sourcePath);
  if (!payload) return new Set();
  const ids = new Set(
    (Array.isArray(payload.shots) ? payload.shots : [])
      .map((shot) => shot?.sourceShotId)
      .filter(Boolean),
  );
  if (ids.size === 0) {
    ctx.errors.push({
      file: targetFile,
      error:
        "source_shots.json has no sourceShotId values for target shot trace validation",
      sourceShotsPath: sourcePath,
    });
  }
  return ids;
}

function targetShotFiles(root, options) {
  if (options.file) {
    const file = path.isAbsolute(options.file)
      ? path.relative(root, options.file)
      : options.file;
    return [file];
  }
  const episodeId = options.episodeId
    ? normalizeEpisodeId(options.episodeId)
    : "";
  const candidates = new Set();
  for (const episode of expectedEpisodes(root)) {
    if (episodeId && episode.episodeId !== episodeId) continue;
    candidates.add(
      path.join("转绘方案", episode.episodeId, TARGET_SHOTS_SUFFIX),
    );
  }
  for (const file of discoverFiles(
    path.join(root, "转绘方案"),
    "target_shots.json",
  )) {
    const relative = path.relative(root, file);
    if (!episodeId || relative.includes(`${path.sep}${episodeId}${path.sep}`))
      candidates.add(relative);
  }
  return [...candidates]
    .filter((relativePath) => existsSync(path.join(root, relativePath)))
    .sort();
}

function expectedEpisodes(root) {
  const index = readJsonIfExists(path.join(root, SOURCE_EPISODE_INDEX));
  if (!Array.isArray(index?.episodes)) return [];
  return index.episodes
    .map((episode) => ({
      episodeId: normalizeEpisodeId(
        episode.episodeId ?? episode.id ?? episode.sourceNumber,
      ),
    }))
    .filter((episode) => episode.episodeId);
}

function reportForbiddenFields(errors, file, payload) {
  const visit = (value, currentPath) => {
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries())
        visit(item, `${currentPath}[${index}]`);
      return;
    }
    if (typeof value === "string") {
      if (value.includes("Asset://") || value.includes("@image")) {
        errors.push({
          file,
          path: currentPath,
          error:
            "Asset:// and @image bindings are forbidden in target_shots.json; keep asset binding in prompt_manifest.json",
        });
      }
      return;
    }
    if (!isRecord(value)) return;
    for (const [key, child] of Object.entries(value)) {
      const childPath = currentPath === "root" ? key : `${currentPath}.${key}`;
      if (FORBIDDEN_FIELD_NAMES.has(key)) {
        errors.push({
          file,
          path: childPath,
          error:
            "field is forbidden in target_shots.json; keep target shots aligned with source_shots.v2 and put prompt/assets/generation data in separate files",
        });
      }
      visit(child, childPath);
    }
  };
  visit(payload, "root");
}

function validateTargetAssetIds(errors, file, base, values, prefix) {
  if (!Array.isArray(values)) return;
  for (const [index, value] of values.entries()) {
    if (typeof value !== "string" || !value.trim()) continue;
    if (!value.startsWith(prefix)) {
      errors.push({
        file,
        path: `${base}[${index}]`,
        error: `target asset id must start with ${prefix}`,
        actual: value,
      });
    }
  }
}

function validateAllowedKeys(errors, file, base, value, allowed) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      errors.push({
        file,
        path: base === "root" ? key : `${base}.${key}`,
        error:
          "unexpected field for target_shots.v1 source_shots-aligned schema",
      });
    }
  }
}

function validateRequiredKeys(errors, file, base, value, required) {
  for (const key of required) {
    if (!Object.hasOwn(value, key)) {
      errors.push({
        file,
        path: base === "root" ? key : `${base}.${key}`,
        error: "missing required field",
      });
    }
  }
}

function validateRecord(errors, file, pathLabel, value) {
  if (!isRecord(value))
    errors.push({ file, path: pathLabel, error: "expected JSON object" });
}

function validateArray(errors, file, pathLabel, value) {
  if (!Array.isArray(value))
    errors.push({ file, path: pathLabel, error: "expected JSON array" });
}

function validateString(errors, file, pathLabel, value, options = {}) {
  if (typeof value !== "string")
    errors.push({ file, path: pathLabel, error: "expected string" });
  else if (options.nonEmpty && !value.trim())
    errors.push({ file, path: pathLabel, error: "expected non-empty string" });
}

function validateNumber(errors, file, pathLabel, value, options = {}) {
  if (!Number.isFinite(value))
    errors.push({ file, path: pathLabel, error: "expected finite number" });
  else if (options.positive && value <= 0)
    errors.push({ file, path: pathLabel, error: "expected positive number" });
}

function arrayEntries(value) {
  return Array.isArray(value) ? value.entries() : [];
}

function discoverFiles(root, fileName) {
  if (!existsSync(root)) return [];
  const output = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(fullPath);
      else if (entry.isFile() && entry.name === fileName) output.push(fullPath);
    }
  };
  visit(root);
  return output;
}

function readJson(ctx, relativePath) {
  const absolutePath = path.join(ctx.projectRoot, relativePath);
  ctx.checked.push(relativePath);
  if (!existsSync(absolutePath)) {
    ctx.errors.push({ file: relativePath, error: "missing required file" });
    return null;
  }
  try {
    return JSON.parse(readFileSync(absolutePath, "utf8"));
  } catch (error) {
    ctx.errors.push({
      file: relativePath,
      error: "invalid JSON",
      detail: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

function readJsonIfExists(absolutePath) {
  if (!existsSync(absolutePath)) return null;
  try {
    return JSON.parse(readFileSync(absolutePath, "utf8"));
  } catch {
    return null;
  }
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) args[key] = true;
    else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function normalizeEpisodeId(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const match = text.match(/(\d+)/);
  if (!match) return text.toUpperCase();
  return `EP${String(Number(match[1])).padStart(2, "0")}`;
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
