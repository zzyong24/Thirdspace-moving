#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join(
  "原片分析",
  "全剧",
  "source_episode_index.json",
);
const VIDEO_UNDERSTANDING_SUFFIX = path.join(
  "视频理解",
  "video_understanding.json",
);
const SOURCE_SHOTS_SUFFIX = path.join("剧情", "source_shots.json");
const PROMPT_DRAFTS_SUFFIX = path.join("提示词", "prompt_drafts.json");
const FINAL_PROMPT_DIR_SUFFIX = path.join("提示词", "final");
const RAW_SOURCE_ID_RE = /\bchar_\d{2,}\b/i;

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateCharacterBindingsProject(projectRoot, {
    episodeId: args["episode-id"] ? String(args["episode-id"]) : "",
  });
  const output = JSON.stringify(result, null, 2);
  if (result.ok) {
    console.log(output);
  } else {
    console.error(output);
    process.exitCode = 1;
  }
}

export function validateCharacterBindingsProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = {
    projectRoot: root,
    episodeId: options.episodeId ? normalizeEpisodeId(options.episodeId) : "",
    checked: [],
    errors: [],
  };
  const episodes = discoverEpisodes(root).filter(
    (episode) => !ctx.episodeId || episode.episodeId === ctx.episodeId,
  );

  if (episodes.length === 0) {
    ctx.errors.push({
      error: "no redraw episodes found for character binding validation",
      episodeId: ctx.episodeId || null,
    });
  }

  for (const episodeId of episodes.map((episode) => episode.episodeId)) {
    validateEpisode(ctx, episodeId);
  }

  return {
    ok: ctx.errors.length === 0,
    checked: ctx.checked,
    summary: {
      episodes: episodes.length,
      errors: ctx.errors.length,
    },
    errors: ctx.errors,
  };
}

function validateEpisode(ctx, episodeId) {
  const analysisDir = path.join("原片分析", episodeId);
  const planDir = path.join("转绘方案", episodeId);
  const videoUnderstandingPath = path.join(
    analysisDir,
    VIDEO_UNDERSTANDING_SUFFIX,
  );
  const sourceShotsPath = findSourceShotsPath(ctx.projectRoot, episodeId);
  const promptDraftsPath = path.join(planDir, PROMPT_DRAFTS_SUFFIX);
  const finalPromptDir = path.join(planDir, FINAL_PROMPT_DIR_SUFFIX);

  const vu = readOptionalJson(ctx, videoUnderstandingPath);
  const sourceShotsPayload = sourceShotsPath
    ? readOptionalJson(ctx, sourceShotsPath)
    : null;
  const promptDraftsPayload = readOptionalJson(ctx, promptDraftsPath);
  if (!vu || !sourceShotsPayload) return;

  const vuShotMap = new Map(
    (Array.isArray(vu.shots) ? vu.shots : []).map((shot, index) => [
      sourceShotId(shot, index),
      sourceCharacterIds(shot),
    ]),
  );
  const sourceShots = shotRows(sourceShotsPayload);
  if (!sourceShots) {
    ctx.errors.push({
      episodeId,
      file:
        sourceShotsPath ||
        path.join("原片分析", episodeId, SOURCE_SHOTS_SUFFIX),
      error:
        "source_shots.json must contain top-level shots[]; legacy source_shots[]/sourceShots[] is read only for compatibility",
    });
    return;
  }

  for (const [index, shot] of sourceShots.entries()) {
    validateSourceShot(ctx, {
      episodeId,
      sourceShotsPath,
      shot,
      shotId: sourceShotId(shot, index),
      expectedSourceIds: vuShotMap.get(sourceShotId(shot, index)) ?? [],
    });
  }

  if (promptDraftsPayload) {
    validatePromptDrafts(ctx, {
      episodeId,
      promptDraftsPath,
      promptDraftsPayload,
    });
  }
  validateFinalPromptFiles(ctx, { episodeId, finalPromptDir });
}

function validateSourceShot(
  ctx,
  { episodeId, sourceShotsPath, shot, shotId, expectedSourceIds },
) {
  const characters = characterRows(shot);
  const expectedCount = expectedSourceIds.length;
  if (expectedCount > 0 && characters.length === 0) {
    ctx.errors.push({
      episodeId,
      file: sourceShotsPath,
      sourceShotId: shotId,
      error:
        "video_understanding has visible source characters but source_shots has no character bindings",
      expectedSourceIds,
    });
    return;
  }

  const sourceIdsInRows = new Set(
    characters.map(characterSourceId).filter(Boolean),
  );
  if (expectedCount > 0 && sourceIdsInRows.size === 0) {
    ctx.errors.push({
      episodeId,
      file: sourceShotsPath,
      sourceShotId: shotId,
      error:
        "source_shots character rows must preserve source_character_id/sourceCharacterId before mapping to target assets",
      expectedSourceIds,
    });
  }

  for (const sourceId of expectedSourceIds) {
    if (sourceIdsInRows.size > 0 && !sourceIdsInRows.has(sourceId)) {
      ctx.errors.push({
        episodeId,
        file: sourceShotsPath,
        sourceShotId: shotId,
        error:
          "source_shots missing expected source character binding from video_understanding",
        missingSourceCharacterId: sourceId,
      });
    }
  }

  const targetNames = characters.map(characterTargetName).filter(Boolean);
  if (
    targetNames.length > 0 &&
    expectedCount > 1 &&
    new Set(targetNames).size < expectedCount
  ) {
    ctx.errors.push({
      episodeId,
      file: sourceShotsPath,
      sourceShotId: shotId,
      error:
        "multiple source characters in one shot collapsed to the same target character; this causes identity drift",
      expectedSourceIds,
      targetNames,
    });
  }

  for (const fieldName of ["localizedVisualAction", "blocking"]) {
    const value = stringValue(shot?.[fieldName]);
    if (RAW_SOURCE_ID_RE.test(value)) {
      ctx.errors.push({
        episodeId,
        file: sourceShotsPath,
        sourceShotId: shotId,
        field: fieldName,
        error:
          "localized source_shots field still contains raw char_XX ids instead of target names",
      });
    }
  }
}

function validatePromptDrafts(
  ctx,
  { episodeId, promptDraftsPath, promptDraftsPayload },
) {
  for (const [index, unit] of getPromptUnits(promptDraftsPayload).entries()) {
    const unitId =
      stringValue(unit.unit_id) ||
      stringValue(unit.unitId) ||
      `unit-${index + 1}`;
    const promptText = stringValue(unit.promptText);
    if (RAW_SOURCE_ID_RE.test(promptText)) {
      ctx.errors.push({
        episodeId,
        file: promptDraftsPath,
        unitId,
        error:
          "promptText contains raw char_XX ids; render target character names before generation",
      });
    }
  }
}

function validateFinalPromptFiles(ctx, { episodeId, finalPromptDir }) {
  const absoluteDir = path.join(ctx.projectRoot, finalPromptDir);
  if (!existsSync(absoluteDir)) return;
  const files = readdirSync(absoluteDir).filter((name) =>
    name.endsWith(".prompt.txt"),
  );
  for (const fileName of files) {
    const relativePath = path.join(finalPromptDir, fileName);
    const content = readFile(ctx, relativePath);
    if (!content || !RAW_SOURCE_ID_RE.test(content)) continue;
    ctx.errors.push({
      episodeId,
      file: relativePath,
      error:
        "final prompt contains raw char_XX ids; render target character names before generation",
    });
  }
}

function discoverEpisodes(root) {
  const index = readJsonIfExists(path.join(root, SOURCE_EPISODE_INDEX));
  if (Array.isArray(index?.episodes)) {
    return index.episodes
      .map((episode) => ({
        episodeId: normalizeEpisodeId(
          episode.episodeId ?? episode.id ?? episode.sourceNumber,
        ),
      }))
      .filter((episode) => episode.episodeId);
  }

  const analysisRoot = path.join(root, "原片分析");
  if (!existsSync(analysisRoot)) return [];
  return readdirSync(analysisRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => normalizeEpisodeId(entry.name))
    .filter(Boolean)
    .map((episodeId) => ({ episodeId }));
}

function sourceCharacterIds(shot) {
  const values = Array.isArray(shot?.characters) ? shot.characters : [];
  return values
    .map((value) =>
      typeof value === "string" ? value.trim() : characterSourceId(value),
    )
    .filter(Boolean);
}

function characterRows(shot) {
  if (Array.isArray(shot?.source_characters)) return shot.source_characters;
  if (Array.isArray(shot?.sourceCharacters)) return shot.sourceCharacters;
  if (Array.isArray(shot?.characters)) {
    return shot.characters
      .map((character) =>
        typeof character === "string"
          ? { sourceCharacterId: character.trim() }
          : character,
      )
      .filter(isRecord);
  }
  return [];
}

function characterSourceId(character) {
  if (typeof character === "string") return character.trim();
  return stringValue(
    character?.source_character_id ??
      character?.sourceCharacterId ??
      character?.sourceId ??
      character?.source_id ??
      character?.id,
  );
}

function characterTargetName(character) {
  return stringValue(
    character?.targetName ??
      character?.target_name ??
      character?.localizedName ??
      character?.targetLocalizedName,
  );
}

function sourceShotId(shot, index) {
  return (
    stringValue(shot?.source_shot_id) ||
    stringValue(shot?.sourceShotId) ||
    stringValue(shot?.sourceShotID) ||
    (Number.isFinite(Number(shot?.shot_number))
      ? `shot_${String(Number(shot.shot_number)).padStart(4, "0")}`
      : Number.isFinite(Number(shot?.shotNumber))
        ? `shot_${String(Number(shot.shotNumber)).padStart(4, "0")}`
        : `shot_${String(index + 1).padStart(4, "0")}`)
  );
}

function findSourceShotsPath(root, episodeId) {
  const candidates = [
    path.join("原片分析", episodeId, SOURCE_SHOTS_SUFFIX),
    path.join("转绘方案", episodeId, SOURCE_SHOTS_SUFFIX),
  ];
  return (
    candidates.find((relativePath) =>
      existsSync(path.join(root, relativePath)),
    ) || ""
  );
}

function shotRows(payload) {
  return arrayField(payload, ["shots", "source_shots", "sourceShots"]);
}

function getPromptUnits(payload) {
  if (Array.isArray(payload?.prompt_units)) return payload.prompt_units;
  if (Array.isArray(payload?.promptUnits)) return payload.promptUnits;
  if (Array.isArray(payload?.units)) return payload.units;
  if (Array.isArray(payload)) return payload;
  return [];
}

function portablePath(value) {
  return String(value ?? "").replace(/\\/g, "/");
}

function readOptionalJson(ctx, relativePath) {
  const absolutePath = path.join(ctx.projectRoot, relativePath);
  if (!existsSync(absolutePath)) return null;
  ctx.checked.push(portablePath(relativePath));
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

function readFile(ctx, relativePath) {
  try {
    ctx.checked.push(portablePath(relativePath));
    return readFileSync(path.join(ctx.projectRoot, relativePath), "utf8");
  } catch {
    return "";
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

function arrayField(payload, keys) {
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return null;
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function normalizeEpisodeId(value) {
  const text = stringValue(value);
  if (!text) return "";
  const match = text.match(/(\d+)/);
  if (!match) return text.toUpperCase();
  return `EP${String(Number(match[1])).padStart(2, "0")}`;
}

function stringValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
