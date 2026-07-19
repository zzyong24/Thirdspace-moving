#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join("原片分析", "全剧", "source_episode_index.json");
const GENERATION_UNITS_SUFFIX = path.join("分段", "generation_units.json");
const TARGET_SHOTS_SUFFIX = path.join("分镜", "target_shots.json");
const PROMPT_MANIFEST_SUFFIX = path.join("提示词", "prompt_manifest.json");
const FORBIDDEN_LONG_TEXT_FIELDS = new Set(["prompt", "promptText", "prompt_text", "targetShotText", "target_shot_text"]);
const TOKEN_RE = /^@image[1-9]\d*$/;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validatePromptManifestProject(projectRoot, {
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

export function validatePromptManifestProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = { projectRoot: root, checked: [], errors: [] };
  const episodes = expectedEpisodeIds(root, options);
  if (episodes.length === 0) {
    ctx.errors.push({ error: "no expected episodes found for prompt manifest validation" });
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
  const manifestPath = path.join("转绘方案", episodeId, PROMPT_MANIFEST_SUFFIX);
  const generationUnitsPath = path.join("转绘方案", episodeId, GENERATION_UNITS_SUFFIX);
  const targetShotsPath = path.join("转绘方案", episodeId, TARGET_SHOTS_SUFFIX);
  const manifest = readOptionalJson(ctx, manifestPath);
  const generationUnits = readOptionalJson(ctx, generationUnitsPath);
  const targetShots = readOptionalJson(ctx, targetShotsPath);

  if (!targetShots) {
    ctx.errors.push({
      episodeId,
      file: targetShotsPath,
      error: "missing target_shots.json; prompt_manifest must bind assets for target shots",
    });
  }
  if (!generationUnits) {
    ctx.errors.push({
      episodeId,
      file: generationUnitsPath,
      error: "missing generation_units.json; prompt_manifest must map one unit per generation unit",
    });
  }
  if (!manifest) {
    ctx.errors.push({
      episodeId,
      file: manifestPath,
      error: "missing prompt_manifest.json",
    });
    return;
  }

  if (manifest.schemaVersion !== "prompt_manifest.v1") {
    ctx.errors.push({
      episodeId,
      file: manifestPath,
      path: "schemaVersion",
      actual: manifest.schemaVersion,
      error: 'prompt_manifest.json must use schemaVersion "prompt_manifest.v1"',
    });
  }
  if (normalizeEpisodeId(manifest.episodeId) !== episodeId) {
    ctx.errors.push({
      episodeId,
      file: manifestPath,
      path: "episodeId",
      actual: manifest.episodeId,
      error: "prompt_manifest episodeId must match its episode directory",
    });
  }
  reportForbiddenFields(ctx, manifestPath, manifest, "root", episodeId);

  const units = manifestUnits(manifest);
  if (units.length === 0) {
    ctx.errors.push({ episodeId, file: manifestPath, error: "prompt_manifest.json has no units" });
  }
  const unitIds = new Set(generationUnitRows(generationUnits).map(generationUnitId).filter(Boolean));
  const manifestUnitIds = new Set();
  for (const [index, unit] of units.entries()) {
    const unitId = stringValue(unit.unitId ?? unit.unit_id ?? unit.id) || `unit-${index + 1}`;
    manifestUnitIds.add(unitId);
    if (unitIds.size > 0 && !unitIds.has(unitId)) {
      ctx.errors.push({
        episodeId,
        file: manifestPath,
        unitId,
        error: "prompt_manifest unit does not match any generation unit",
      });
    }
    validateManifestUnit(ctx, { episodeId, manifestPath, unit, unitId });
    reportForbiddenFields(ctx, manifestPath, unit, `units[${index}]`, episodeId);
  }
  for (const unitId of unitIds) {
    if (!manifestUnitIds.has(unitId)) {
      ctx.errors.push({
        episodeId,
        file: manifestPath,
        unitId,
        error: "prompt_manifest is missing a unit for this generation unit",
      });
    }
  }
}

function validateManifestUnit(ctx, { episodeId, manifestPath, unit, unitId }) {
  const promptTextPath = stringValue(unit.promptTextPath ?? unit.prompt_text_path);
  if (!promptTextPath) {
    ctx.errors.push({
      episodeId,
      file: manifestPath,
      unitId,
      error: "prompt_manifest unit is missing promptTextPath",
    });
  } else if (!existsSync(resolveProjectPath(ctx.projectRoot, promptTextPath))) {
    ctx.errors.push({
      episodeId,
      file: promptTextPath,
      unitId,
      error: "promptTextPath file does not exist",
    });
  }

  const bindings = Array.isArray(unit.bindings) ? unit.bindings : [];
  const tokens = new Set();
  for (const [bindingIndex, binding] of bindings.entries()) {
    reportForbiddenFields(ctx, manifestPath, binding, `units.${unitId}.bindings[${bindingIndex}]`, episodeId);
    const token = stringValue(binding?.token);
    if (!TOKEN_RE.test(token)) {
      ctx.errors.push({
        episodeId,
        file: manifestPath,
        unitId,
        bindingIndex,
        token,
        error: "binding token must look like @image1, @image2, ...",
      });
    }
    if (tokens.has(token)) {
      ctx.errors.push({
        episodeId,
        file: manifestPath,
        unitId,
        bindingIndex,
        token,
        error: "duplicate binding token in prompt_manifest unit",
      });
    }
    tokens.add(token);
    if (!stringValue(binding?.targetName ?? binding?.target_name ?? binding?.assetName ?? binding?.asset_name)) {
      ctx.errors.push({
        episodeId,
        file: manifestPath,
        unitId,
        bindingIndex,
        error: "binding must include targetName or assetName",
      });
    }
    if (!stringValue(binding?.assetPath ?? binding?.asset_path ?? binding?.assetRef ?? binding?.asset_ref)) {
      ctx.errors.push({
        episodeId,
        file: manifestPath,
        unitId,
        bindingIndex,
        error: "binding must include assetPath or assetRef",
      });
    }
  }
}

function reportForbiddenFields(ctx, file, value, basePath, episodeId) {
  if (!value || typeof value !== "object") return;
  for (const [key, childValue] of Object.entries(value)) {
    const childPath = `${basePath}.${key}`;
    if (FORBIDDEN_LONG_TEXT_FIELDS.has(key)) {
      ctx.errors.push({
        episodeId,
        file,
        path: childPath,
        error: "prompt_manifest must stay lightweight; do not store prompt text or target-shot prose here",
      });
    }
    if (childValue && typeof childValue === "object") {
      reportForbiddenFields(ctx, file, childValue, childPath, episodeId);
    }
  }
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

function manifestUnits(payload) {
  if (Array.isArray(payload?.units)) return payload.units;
  if (Array.isArray(payload?.prompt_units)) return payload.prompt_units;
  return [];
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
