#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join("原片分析", "全剧", "source_episode_index.json");
const GENERATION_UNITS_SUFFIX = path.join("分段", "generation_units.json");
const PROMPT_MANIFEST_SUFFIX = path.join("提示词", "prompt_manifest.json");
const TIME_BLOCK_RE = /(^|\n)\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)s\s*:/g;
const IMAGE_TOKEN_RE = /@image[1-9]\d*/g;
const BAD_LITERAL_RE = /\b(?:NaN|undefined|null-null)\b/i;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateFinalPromptsProject(projectRoot, {
    episodeId: args["episode-id"] ? String(args["episode-id"]) : "",
    scope: args.scope ? String(args.scope) : "",
  });
  const output = JSON.stringify(result, null, 2);
  if (result.ok) console.log(output);
  else {
    console.error(output);
    process.exitCode = 1;
  }
}

export function validateFinalPromptsProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = { projectRoot: root, checked: [], errors: [] };
  const episodes = expectedEpisodeIds(root, options);
  if (episodes.length === 0) {
    ctx.errors.push({ error: "no expected episodes found for final prompt validation" });
  }
  for (const episodeId of episodes) validateEpisode(ctx, episodeId);
  return {
    ok: ctx.errors.length === 0,
    checked: ctx.checked,
    summary: { episodes: episodes.length, errors: ctx.errors.length },
    errors: ctx.errors,
  };
}

function validateEpisode(ctx, episodeId) {
  const generationUnitsPath = path.join("转绘方案", episodeId, GENERATION_UNITS_SUFFIX);
  const promptManifestPath = path.join("转绘方案", episodeId, PROMPT_MANIFEST_SUFFIX);
  const generationUnitsPayload = readOptionalJson(ctx, generationUnitsPath);
  const promptManifestPayload = readOptionalJson(ctx, promptManifestPath);
  if (!generationUnitsPayload) {
    ctx.errors.push({ episodeId, file: generationUnitsPath, error: "missing generation_units.json" });
    return;
  }
  if (!promptManifestPayload) {
    ctx.errors.push({ episodeId, file: promptManifestPath, error: "missing prompt_manifest.json" });
    return;
  }
  const manifestByUnit = new Map(
    manifestUnits(promptManifestPayload).map((unit, index) => [
      stringValue(unit.unitId ?? unit.unit_id ?? unit.id) || `unit-${index + 1}`,
      unit,
    ]),
  );
  for (const [index, unit] of generationUnitRows(generationUnitsPayload).entries()) {
    const unitId = generationUnitId(unit, index);
    const manifestUnit = manifestByUnit.get(unitId);
    if (!manifestUnit) {
      ctx.errors.push({
        episodeId,
        file: promptManifestPath,
        unitId,
        error: "prompt_manifest is missing this generation unit",
      });
      continue;
    }
    validatePromptForUnit(ctx, { episodeId, unit, unitId, manifestUnit });
  }
}

function validatePromptForUnit(ctx, { episodeId, unit, unitId, manifestUnit }) {
  const promptTextPath = stringValue(manifestUnit.promptTextPath ?? manifestUnit.prompt_text_path);
  const durationSeconds = generationUnitDurationSeconds(unit);
  const subShots = unitSubShots(unit);
  if (!promptTextPath) {
    ctx.errors.push({ episodeId, unitId, error: "manifest unit is missing promptTextPath" });
    return;
  }
  const absolutePromptPath = resolveProjectPath(ctx.projectRoot, promptTextPath);
  if (!existsSync(absolutePromptPath)) {
    ctx.errors.push({ episodeId, file: promptTextPath, unitId, error: "final prompt file does not exist" });
    return;
  }
  ctx.checked.push(promptTextPath);
  const content = readFileSync(absolutePromptPath, "utf8");
  if (BAD_LITERAL_RE.test(content)) {
    ctx.errors.push({ episodeId, file: promptTextPath, unitId, error: "final prompt contains NaN/undefined/null-null" });
  }
  if (!/Reference bindings\s*:/i.test(content)) {
    ctx.errors.push({ episodeId, file: promptTextPath, unitId, error: "final prompt must include a Reference bindings block" });
  }
  if (!/no subtitles/i.test(content) || !/no captions/i.test(content) || !/no text overlays/i.test(content)) {
    ctx.errors.push({ episodeId, file: promptTextPath, unitId, error: "final prompt must hard-ban subtitles/captions/text overlays" });
  }
  if (!/no background music/i.test(content) || !/no BGM/i.test(content) || !/no music bed/i.test(content)) {
    ctx.errors.push({ episodeId, file: promptTextPath, unitId, error: "final prompt must hard-ban background music/BGM/music bed" });
  }
  const blocks = extractTimeBlocks(content);
  if (blocks.length === 0) {
    ctx.errors.push({ episodeId, file: promptTextPath, unitId, error: "final prompt has no executable local time blocks" });
    return;
  }
  if (Math.abs(blocks[0].startSeconds) > 0.05) {
    ctx.errors.push({
      episodeId,
      file: promptTextPath,
      unitId,
      startSeconds: blocks[0].startSeconds,
      error: "final prompt must start at 0.00s inside its generation unit",
    });
  }
  if (subShots.length > 1 && blocks.length < subShots.length) {
    ctx.errors.push({
      episodeId,
      file: promptTextPath,
      unitId,
      timeBlocks: blocks.length,
      subShots: subShots.length,
      error: "final prompt is summary-only or under-segmented; render one local time block per subShot",
    });
  }
  let cursor = 0;
  for (const [index, block] of blocks.entries()) {
    if (block.startSeconds - cursor > 0.35) {
      ctx.errors.push({
        episodeId,
        file: promptTextPath,
        unitId,
        blockIndex: index,
        gapSeconds: round(block.startSeconds - cursor),
        error: "final prompt time blocks leave a local timing gap",
      });
    }
    if (block.endSeconds <= block.startSeconds) {
      ctx.errors.push({
        episodeId,
        file: promptTextPath,
        unitId,
        blockIndex: index,
        error: "final prompt time block end must be greater than start",
      });
    }
    if (Number.isFinite(durationSeconds) && block.endSeconds > durationSeconds + 0.15) {
      ctx.errors.push({
        episodeId,
        file: promptTextPath,
        unitId,
        blockIndex: index,
        endSeconds: block.endSeconds,
        durationSeconds,
        error: "final prompt uses time beyond the generation unit duration; use unit-local time only",
      });
    }
    if (block.endSeconds > cursor) cursor = block.endSeconds;
  }
  if (Number.isFinite(durationSeconds) && durationSeconds - cursor > 0.35) {
    ctx.errors.push({
      episodeId,
      file: promptTextPath,
      unitId,
      promptEndSeconds: round(cursor),
      durationSeconds: round(durationSeconds),
      error: "final prompt time blocks do not cover the full generation unit duration",
    });
  }

  const manifestTokens = new Set(
    manifestBindings(manifestUnit)
      .map((binding) => stringValue(binding.token))
      .filter(Boolean),
  );
  const promptTokens = new Set(content.match(IMAGE_TOKEN_RE) ?? []);
  for (const token of promptTokens) {
    if (!manifestTokens.has(token)) {
      ctx.errors.push({
        episodeId,
        file: promptTextPath,
        unitId,
        token,
        error: "final prompt uses an @image token not declared in prompt_manifest.json",
      });
    }
  }
  for (const token of manifestTokens) {
    if (!promptTokens.has(token)) {
      ctx.errors.push({
        episodeId,
        file: promptTextPath,
        unitId,
        token,
        error: "prompt_manifest binding is missing from the final prompt Reference bindings block",
      });
    }
  }
}

function extractTimeBlocks(content) {
  const blocks = [];
  TIME_BLOCK_RE.lastIndex = 0;
  let match;
  while ((match = TIME_BLOCK_RE.exec(content))) {
    blocks.push({
      startSeconds: Number(match[2]),
      endSeconds: Number(match[3]),
    });
  }
  return blocks;
}

function expectedEpisodeIds(root, options) {
  if (options.episodeId) return [normalizeEpisodeId(options.episodeId)].filter(Boolean);
  const scope = stringValue(options.scope).toLowerCase();
  if (scope && !["all", "series", "full-series"].includes(scope)) {
    return scope.split(",").map(normalizeEpisodeId).filter(Boolean);
  }
  const index = readJsonIfExists(path.join(root, SOURCE_EPISODE_INDEX));
  if (Array.isArray(index?.episodes)) {
    return index.episodes.map((episode) => normalizeEpisodeId(episode.episodeId ?? episode.id)).filter(Boolean);
  }
  const planRoot = path.join(root, "转绘方案");
  if (!existsSync(planRoot)) return [];
  return readdirSync(planRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => normalizeEpisodeId(entry.name))
    .filter(Boolean)
    .sort();
}

function generationUnitRows(payload) {
  if (Array.isArray(payload?.generation_units)) return payload.generation_units;
  if (Array.isArray(payload?.generationUnits)) return payload.generationUnits;
  if (Array.isArray(payload?.units)) return payload.units;
  if (Array.isArray(payload)) return payload;
  return [];
}

function generationUnitId(unit, index) {
  return stringValue(unit?.unitId ?? unit?.unit_id ?? unit?.id) || (Number.isFinite(index) ? `unit-${index + 1}` : "");
}

function generationUnitDurationSeconds(unit) {
  const direct = numberValue(unit?.durationSeconds ?? unit?.duration_seconds ?? unit?.duration);
  if (Number.isFinite(direct)) return direct;
  const start = numberValue(unit?.timeRange?.startSeconds ?? unit?.startSeconds ?? unit?.start_seconds);
  const end = numberValue(unit?.timeRange?.endSeconds ?? unit?.endSeconds ?? unit?.end_seconds);
  if (Number.isFinite(start) && Number.isFinite(end)) return end - start;
  return Number.NaN;
}

function unitSubShots(unit) {
  if (Array.isArray(unit?.subShots)) return unit.subShots;
  if (Array.isArray(unit?.sub_shots)) return unit.sub_shots;
  return [];
}

function manifestUnits(payload) {
  if (Array.isArray(payload?.units)) return payload.units;
  if (Array.isArray(payload?.prompt_units)) return payload.prompt_units;
  return [];
}

function manifestBindings(unit) {
  return Array.isArray(unit?.bindings) ? unit.bindings : [];
}

function readOptionalJson(ctx, relativePath) {
  const absolutePath = path.join(ctx.projectRoot, relativePath);
  if (!existsSync(absolutePath)) return null;
  ctx.checked.push(relativePath);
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

function resolveProjectPath(root, candidate) {
  const normalized = path.normalize(candidate);
  return path.isAbsolute(normalized) ? normalized : path.join(root, normalized);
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
  const text = stringValue(value);
  if (!text) return "";
  const match = text.match(/(\d+)/);
  if (!match) return text.toUpperCase();
  return `EP${String(Number(match[1])).padStart(2, "0")}`;
}

function stringValue(value) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function numberValue(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Number(value);
  return Number.NaN;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
