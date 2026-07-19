#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join("原片分析", "全剧", "source_episode_index.json");
const SOURCE_SHOTS_SUFFIX = path.join("剧情", "source_shots.json");

const TOP_LEVEL_KEYS = new Set([
  "schemaVersion",
  "promptVersion",
  "episodeId",
  "sourceFileId",
  "analysisUnitId",
  "model",
  "analysisVideo",
  "durationSeconds",
  "aspectRatio",
  "sourceLanguage",
  "unitTimeRange",
  "overallSummary",
  "sourceCharacters",
  "sourceScenes",
  "coreProps",
  "visibleText",
  "shots",
]);

const REQUIRED_TOP_LEVEL_KEYS = [
  "schemaVersion",
  "episodeId",
  "durationSeconds",
  "sourceLanguage",
  "overallSummary",
  "sourceCharacters",
  "sourceScenes",
  "coreProps",
  "visibleText",
  "shots",
];

const TIME_RANGE_KEYS = new Set(["startSeconds", "endSeconds", "durationSeconds", "display"]);
const REQUIRED_TIME_RANGE_KEYS = ["startSeconds", "endSeconds", "durationSeconds", "display"];

const CHARACTER_KEYS = new Set([
  "sourceCharacterId",
  "sourceNameOrLabel",
  "aliasesObserved",
  "firstSeenTimeRange",
  "lastSeenTimeRange",
  "sourceRole",
  "appearance",
  "wardrobe",
  "relationships",
  "storyFunction",
  "uncertainty",
]);
const REQUIRED_CHARACTER_KEYS = [
  "sourceCharacterId",
  "sourceNameOrLabel",
  "aliasesObserved",
  "firstSeenTimeRange",
  "lastSeenTimeRange",
  "sourceRole",
  "appearance",
  "wardrobe",
  "relationships",
  "storyFunction",
  "uncertainty",
];

const RELATIONSHIP_KEYS = new Set(["relatedSourceCharacterId", "relation"]);
const SCENE_KEYS = new Set([
  "sourceSceneId",
  "sourceNameOrLabel",
  "timeRanges",
  "description",
  "visualStyle",
  "storyFunction",
  "uncertainty",
]);
const REQUIRED_SCENE_KEYS = [...SCENE_KEYS];

const PROP_KEYS = new Set([
  "sourcePropId",
  "sourceNameOrLabel",
  "timeRanges",
  "description",
  "usage",
  "storyFunction",
  "visibleTextRefs",
  "uncertainty",
]);
const REQUIRED_PROP_KEYS = [...PROP_KEYS];

const VISIBLE_TEXT_KEYS = new Set([
  "visibleTextId",
  "timeRange",
  "text",
  "language",
  "textType",
  "locationInFrame",
  "associatedCharacterIds",
  "associatedPropIds",
  "certainty",
  "uncertainty",
]);
const REQUIRED_VISIBLE_TEXT_KEYS = [...VISIBLE_TEXT_KEYS];

const SHOT_KEYS = new Set([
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
  "uncertainty",
]);
const REQUIRED_SHOT_KEYS = [...SHOT_KEYS];

const DIALOGUE_EVENT_KEYS = new Set([
  "dialogueEventId",
  "speakerSourceCharacterId",
  "listenerSourceCharacterIds",
  "dialogueMode",
  "observedText",
  "evidence",
  "certainty",
  "uncertainty",
]);
const REQUIRED_DIALOGUE_EVENT_KEYS = [...DIALOGUE_EVENT_KEYS];

const AUDIO_OBSERVATION_KEYS = new Set(["soundEffects", "bgm"]);

const FORBIDDEN_FIELD_NAMES = new Set([
  "source_shots",
  "sourceShots",
  "shotContent",
  "timestamp_start",
  "timestamp_end",
  "duration_seconds",
  "foreground_count",
  "foregroundCount",
  "source_characters",
  "sourceCharactersInShot",
  "character_tracking",
  "characterTracking",
  "dialogue_timing",
  "dialogueTiming",
  "story_relations",
  "storyRelations",
  "target_localization",
  "targetLocalization",
  "target_character_map",
  "targetCharacterMap",
  "target_action",
  "targetAction",
  "target_text",
  "targetText",
  "production_constraints",
  "productionConstraints",
  "mustPreserve",
  "mustNotChange",
  "asrText",
  "subtitleText",
  "rawText",
]);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateSourceShotsSchemaProject(projectRoot, {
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

export function validateSourceShotsSchemaProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = { projectRoot: root, checked: [], errors: [] };
  const files = sourceShotFiles(root, options);

  if (files.length === 0) {
    ctx.errors.push({
      error: "missing source_shots.json; expected 原片分析/{episode_id}/剧情/source_shots.json",
    });
  }

  for (const file of files) {
    const payload = readJson(ctx, file);
    if (payload) validateSourceShotsPayload(payload, { file, errors: ctx.errors });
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

export function validateSourceShotsPayload(payload, options = {}) {
  const errors = options.errors ?? [];
  const file = options.file ?? "source_shots.json";
  validateRecord(errors, file, "root", payload);
  if (!isRecord(payload)) return errors;

  reportForbiddenFields(errors, file, payload);
  validateAllowedKeys(errors, file, "root", payload, TOP_LEVEL_KEYS);
  validateRequiredKeys(errors, file, "root", payload, REQUIRED_TOP_LEVEL_KEYS);

  if (payload.schemaVersion !== "source_shots.v2") {
    errors.push({
      file,
      path: "schemaVersion",
      error: 'source_shots.json must use schemaVersion "source_shots.v2"',
      actual: payload.schemaVersion,
    });
  }

  validateString(errors, file, "episodeId", payload.episodeId, { nonEmpty: true });
  validateNumber(errors, file, "durationSeconds", payload.durationSeconds, { positive: true });
  validateString(errors, file, "sourceLanguage", payload.sourceLanguage, { nonEmpty: true });
  validateString(errors, file, "overallSummary", payload.overallSummary, { nonEmpty: true });

  validateEntityArrays(errors, file, payload);

  validateArray(errors, file, "shots", payload.shots);
  if (Array.isArray(payload.shots) && payload.shots.length === 0) {
    errors.push({ file, path: "shots", error: "shots[] must contain at least one source shot" });
  }
  for (const [index, shot] of arrayEntries(payload.shots)) {
    validateShot(errors, file, `shots[${index}]`, shot);
  }

  return errors;
}

function validateEntityArrays(errors, file, payload) {
  validateArray(errors, file, "sourceCharacters", payload.sourceCharacters);
  for (const [index, character] of arrayEntries(payload.sourceCharacters)) {
    const base = `sourceCharacters[${index}]`;
    validateRecord(errors, file, base, character);
    if (!isRecord(character)) continue;
    validateAllowedKeys(errors, file, base, character, CHARACTER_KEYS);
    validateRequiredKeys(errors, file, base, character, REQUIRED_CHARACTER_KEYS);
    validateString(errors, file, `${base}.sourceCharacterId`, character.sourceCharacterId, { nonEmpty: true });
    validateArray(errors, file, `${base}.aliasesObserved`, character.aliasesObserved);
    validateTimeRange(errors, file, `${base}.firstSeenTimeRange`, character.firstSeenTimeRange);
    validateTimeRange(errors, file, `${base}.lastSeenTimeRange`, character.lastSeenTimeRange);
    validateArray(errors, file, `${base}.relationships`, character.relationships);
    for (const [relIndex, relationship] of arrayEntries(character.relationships)) {
      const relBase = `${base}.relationships[${relIndex}]`;
      validateRecord(errors, file, relBase, relationship);
      if (!isRecord(relationship)) continue;
      validateAllowedKeys(errors, file, relBase, relationship, RELATIONSHIP_KEYS);
      validateRequiredKeys(errors, file, relBase, relationship, [...RELATIONSHIP_KEYS]);
    }
    validateArray(errors, file, `${base}.uncertainty`, character.uncertainty);
  }

  validateArray(errors, file, "sourceScenes", payload.sourceScenes);
  for (const [index, scene] of arrayEntries(payload.sourceScenes)) {
    const base = `sourceScenes[${index}]`;
    validateRecord(errors, file, base, scene);
    if (!isRecord(scene)) continue;
    validateAllowedKeys(errors, file, base, scene, SCENE_KEYS);
    validateRequiredKeys(errors, file, base, scene, REQUIRED_SCENE_KEYS);
    validateString(errors, file, `${base}.sourceSceneId`, scene.sourceSceneId, { nonEmpty: true });
    validateArray(errors, file, `${base}.timeRanges`, scene.timeRanges);
    for (const [rangeIndex, timeRange] of arrayEntries(scene.timeRanges)) {
      validateTimeRange(errors, file, `${base}.timeRanges[${rangeIndex}]`, timeRange);
    }
    validateArray(errors, file, `${base}.uncertainty`, scene.uncertainty);
  }

  validateArray(errors, file, "coreProps", payload.coreProps);
  for (const [index, prop] of arrayEntries(payload.coreProps)) {
    const base = `coreProps[${index}]`;
    validateRecord(errors, file, base, prop);
    if (!isRecord(prop)) continue;
    validateAllowedKeys(errors, file, base, prop, PROP_KEYS);
    validateRequiredKeys(errors, file, base, prop, REQUIRED_PROP_KEYS);
    validateString(errors, file, `${base}.sourcePropId`, prop.sourcePropId, { nonEmpty: true });
    validateArray(errors, file, `${base}.timeRanges`, prop.timeRanges);
    for (const [rangeIndex, timeRange] of arrayEntries(prop.timeRanges)) {
      validateTimeRange(errors, file, `${base}.timeRanges[${rangeIndex}]`, timeRange);
    }
    validateArray(errors, file, `${base}.visibleTextRefs`, prop.visibleTextRefs);
    validateArray(errors, file, `${base}.uncertainty`, prop.uncertainty);
  }

  validateArray(errors, file, "visibleText", payload.visibleText);
  for (const [index, visibleText] of arrayEntries(payload.visibleText)) {
    const base = `visibleText[${index}]`;
    validateRecord(errors, file, base, visibleText);
    if (!isRecord(visibleText)) continue;
    validateAllowedKeys(errors, file, base, visibleText, VISIBLE_TEXT_KEYS);
    validateRequiredKeys(errors, file, base, visibleText, REQUIRED_VISIBLE_TEXT_KEYS);
    validateString(errors, file, `${base}.visibleTextId`, visibleText.visibleTextId, { nonEmpty: true });
    validateTimeRange(errors, file, `${base}.timeRange`, visibleText.timeRange);
    validateArray(errors, file, `${base}.associatedCharacterIds`, visibleText.associatedCharacterIds);
    validateArray(errors, file, `${base}.associatedPropIds`, visibleText.associatedPropIds);
    validateArray(errors, file, `${base}.uncertainty`, visibleText.uncertainty);
  }
}

function validateShot(errors, file, base, shot) {
  validateRecord(errors, file, base, shot);
  if (!isRecord(shot)) return;
  validateAllowedKeys(errors, file, base, shot, SHOT_KEYS);
  validateRequiredKeys(errors, file, base, shot, REQUIRED_SHOT_KEYS);
  validateString(errors, file, `${base}.sourceShotId`, shot.sourceShotId, { nonEmpty: true });
  validateNumber(errors, file, `${base}.shotNumber`, shot.shotNumber, { positive: true });
  validateTimeRange(errors, file, `${base}.timeRange`, shot.timeRange);
  for (const key of ["scene", "characters", "props", "visibleTextRefs", "dialogueEvents", "uncertainty"]) {
    validateArray(errors, file, `${base}.${key}`, shot[key]);
  }
  for (const key of [
    "blockingSpatialRelation",
    "visualAction",
    "framingComposition",
    "cameraMovement",
    "lightingColor",
    "postProductionTransitions",
    "storyFunction",
  ]) {
    validateString(errors, file, `${base}.${key}`, shot[key], { nonEmpty: true });
  }

  validateRecord(errors, file, `${base}.audioObservation`, shot.audioObservation);
  if (isRecord(shot.audioObservation)) {
    validateAllowedKeys(errors, file, `${base}.audioObservation`, shot.audioObservation, AUDIO_OBSERVATION_KEYS);
    validateRequiredKeys(errors, file, `${base}.audioObservation`, shot.audioObservation, [...AUDIO_OBSERVATION_KEYS]);
  }

  for (const [index, dialogue] of arrayEntries(shot.dialogueEvents)) {
    validateDialogueEvent(errors, file, `${base}.dialogueEvents[${index}]`, dialogue);
  }
}

function validateDialogueEvent(errors, file, base, dialogue) {
  validateRecord(errors, file, base, dialogue);
  if (!isRecord(dialogue)) return;
  validateAllowedKeys(errors, file, base, dialogue, DIALOGUE_EVENT_KEYS);
  validateRequiredKeys(errors, file, base, dialogue, REQUIRED_DIALOGUE_EVENT_KEYS);
  validateString(errors, file, `${base}.dialogueEventId`, dialogue.dialogueEventId, { nonEmpty: true });
  validateString(errors, file, `${base}.speakerSourceCharacterId`, dialogue.speakerSourceCharacterId, {
    nonEmpty: true,
  });
  validateArray(errors, file, `${base}.listenerSourceCharacterIds`, dialogue.listenerSourceCharacterIds);
  validateString(errors, file, `${base}.dialogueMode`, dialogue.dialogueMode, { nonEmpty: true });
  validateString(errors, file, `${base}.evidence`, dialogue.evidence, { nonEmpty: true });
  validateString(errors, file, `${base}.certainty`, dialogue.certainty, { nonEmpty: true });
  validateArray(errors, file, `${base}.uncertainty`, dialogue.uncertainty);
}

function validateTimeRange(errors, file, base, value) {
  validateRecord(errors, file, base, value);
  if (!isRecord(value)) return;
  validateAllowedKeys(errors, file, base, value, TIME_RANGE_KEYS);
  validateRequiredKeys(errors, file, base, value, REQUIRED_TIME_RANGE_KEYS);
  validateNumber(errors, file, `${base}.startSeconds`, value.startSeconds);
  validateNumber(errors, file, `${base}.endSeconds`, value.endSeconds);
  validateNumber(errors, file, `${base}.durationSeconds`, value.durationSeconds);
  validateString(errors, file, `${base}.display`, value.display, { nonEmpty: true });
  if (Number.isFinite(value.startSeconds) && Number.isFinite(value.endSeconds) && value.endSeconds <= value.startSeconds) {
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

function reportForbiddenFields(errors, file, payload) {
  const visit = (value, currentPath) => {
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) visit(item, `${currentPath}[${index}]`);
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
            "field is forbidden in source_shots.json; keep source_shots aligned with video_understanding.v2 and put audit/process/target data in separate files",
        });
      }
      visit(child, childPath);
    }
  };
  visit(payload, "root");
}

function validateAllowedKeys(errors, file, base, value, allowed) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) {
      errors.push({
        file,
        path: base === "root" ? key : `${base}.${key}`,
        error: "unexpected field for source_shots.v2 video_understanding-aligned schema",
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
  if (!isRecord(value)) {
    errors.push({ file, path: pathLabel, error: "expected JSON object" });
  }
}

function validateArray(errors, file, pathLabel, value) {
  if (!Array.isArray(value)) {
    errors.push({ file, path: pathLabel, error: "expected JSON array" });
  }
}

function validateString(errors, file, pathLabel, value, options = {}) {
  if (typeof value !== "string") {
    errors.push({ file, path: pathLabel, error: "expected string" });
  } else if (options.nonEmpty && !value.trim()) {
    errors.push({ file, path: pathLabel, error: "expected non-empty string" });
  }
}

function validateNumber(errors, file, pathLabel, value, options = {}) {
  if (!Number.isFinite(value)) {
    errors.push({ file, path: pathLabel, error: "expected finite number" });
  } else if (options.positive && value <= 0) {
    errors.push({ file, path: pathLabel, error: "expected positive number" });
  }
}

function arrayEntries(value) {
  return Array.isArray(value) ? value.entries() : [];
}

function sourceShotFiles(root, options) {
  if (options.file) {
    const file = path.isAbsolute(options.file) ? path.relative(root, options.file) : options.file;
    return [file];
  }

  const episodeId = options.episodeId ? normalizeEpisodeId(options.episodeId) : "";
  const candidates = new Set();
  for (const episode of expectedEpisodes(root)) {
    if (episodeId && episode.episodeId !== episodeId) continue;
    candidates.add(path.join("原片分析", episode.episodeId, SOURCE_SHOTS_SUFFIX));
  }

  for (const base of ["原片分析", "转绘方案"]) {
    for (const file of discoverFiles(path.join(root, base), "source_shots.json")) {
      const relative = path.relative(root, file);
      if (!episodeId || relative.includes(`${path.sep}${episodeId}${path.sep}`)) candidates.add(relative);
    }
  }

  return [...candidates].filter((relativePath) => existsSync(path.join(root, relativePath))).sort();
}

function expectedEpisodes(root) {
  const index = readJsonIfExists(path.join(root, SOURCE_EPISODE_INDEX));
  if (!Array.isArray(index?.episodes)) return [];
  return index.episodes
    .map((episode) => ({
      episodeId: normalizeEpisodeId(episode.episodeId ?? episode.id ?? episode.sourceNumber),
    }))
    .filter((episode) => episode.episodeId);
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
