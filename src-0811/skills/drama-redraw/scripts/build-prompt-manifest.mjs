#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TARGET_SHOTS_SUFFIX = path.join("分镜", "target_shots.json");
const GENERATION_UNITS_SUFFIX = path.join("分段", "generation_units.json");
const PROMPT_MANIFEST_SUFFIX = path.join("提示词", "prompt_manifest.json");
const ASSET_CONFIRMATION = path.join("转绘方案", "全剧", "asset_confirmation.json");
const CHARACTER_REGISTRY = path.join("转绘方案", "全剧", "series_character_registry.json");
const SCENE_REGISTRY = path.join("转绘方案", "全剧", "series_scene_registry.json");
const PROP_REGISTRY = path.join("转绘方案", "全剧", "series_prop_registry.json");

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.h) {
    printUsage();
    return;
  }
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const episodeIds = resolveEpisodeIds(projectRoot, args);
  const outputs = [];
  for (const episodeId of episodeIds) {
    const manifest = buildPromptManifest({ projectRoot, episodeId });
    const outputPath = path.join("转绘方案", episodeId, PROMPT_MANIFEST_SUFFIX);
    writeJson(projectRoot, outputPath, manifest);
    outputs.push(outputPath);
  }
  console.log(JSON.stringify({ ok: true, outputs }, null, 2));
}

function printUsage() {
  console.log([
    "Build lightweight prompt_manifest.json from target_shots and generation_units.",
    "",
    "Usage:",
    "  node agent-skills/shotfun-drama-localization-pipeline/scripts/build-prompt-manifest.mjs --project-root <project-root> --episode-id EP01",
    "  node agent-skills/shotfun-drama-localization-pipeline/scripts/build-prompt-manifest.mjs --project-root <project-root> --scope all",
  ].join("\n"));
}

export function buildPromptManifest({ projectRoot, episodeId }) {
  const targetShotsPath = path.join("转绘方案", episodeId, TARGET_SHOTS_SUFFIX);
  const generationUnitsPath = path.join("转绘方案", episodeId, GENERATION_UNITS_SUFFIX);
  const targetShots = readJson(projectRoot, targetShotsPath);
  const generationUnits = readJson(projectRoot, generationUnitsPath);
  const assetIndex = buildAssetIndex(projectRoot);
  const targetShotById = new Map(
    shotRows(targetShots).map((shot, index) => [targetShotId(shot, index), shot]),
  );
  const units = generationUnitRows(generationUnits).map((unit, index) => {
    const unitId = generationUnitId(unit, index);
    const targetIds = unitTargetShotIds(unit);
    const shots = targetIds.map((id) => targetShotById.get(id)).filter(Boolean);
    const bindings = buildBindingsForShots(shots, assetIndex);
    return {
      unitId,
      targetShotIds: targetIds,
      promptTextPath: path.join("转绘方案", episodeId, "提示词", "final", `${unitId}.prompt.txt`),
      bindings,
    };
  });
  return {
    schemaVersion: "prompt_manifest.v1",
    episodeId,
    targetShotsPath,
    generationUnitsPath,
    units,
  };
}

function buildBindingsForShots(shots, assetIndex) {
  const wanted = [];
  for (const shot of shots) {
    for (const id of arrayValue(shot.scene)) wanted.push({ assetType: "scene", id });
    for (const id of arrayValue(shot.characters)) wanted.push({ assetType: "character", id });
    for (const id of arrayValue(shot.props)) wanted.push({ assetType: "prop", id });
  }
  const seen = new Set();
  const bindings = [];
  for (const item of wanted) {
    const key = `${item.assetType}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const asset = assetIndex.get(key) ?? assetIndex.get(item.id) ?? {};
    bindings.push({
      token: `@image${bindings.length + 1}`,
      assetType: item.assetType,
      targetId: item.id,
      targetName: asset.targetName || labelFromId(item.id),
      assetPath: asset.assetPath || "",
      assetRef: asset.assetRef || "",
      faceStatus: asset.faceStatus || "unknown",
      whitelistStatus: asset.whitelistStatus || "unknown",
    });
  }
  return bindings;
}

function buildAssetIndex(projectRoot) {
  const index = new Map();
  for (const row of readArrayOrRows(projectRoot, ASSET_CONFIRMATION)) {
    addAssetIndexRow(index, {
      assetType: stringValue(row.assetType ?? row.asset_type),
      ids: [
        row.assetId,
        row.targetAssetId,
        row.target_asset_id,
        row.characterId,
        row.sceneId,
        row.propId,
      ],
      targetName: row.targetName ?? row.target_name ?? row.targetLocalizedName,
      assetPath: row.canonicalAssetPath ?? row.assetPath ?? row.generatedAssetPath,
      assetRef: row.assetRef ?? row.asset_ref,
      faceStatus: row.faceStatus ?? row.face_status,
      whitelistStatus: row.whitelistStatus ?? row.whitelist_status,
    });
  }
  for (const row of registryRows(readJsonIfExists(projectRoot, CHARACTER_REGISTRY))) {
    addAssetIndexRow(index, {
      assetType: "character",
      ids: [row.characterId, row.character_id, row.id, `character:${row.characterId ?? row.id ?? ""}`],
      targetName: row.targetLocalizedName ?? row.localizedName ?? row.targetName ?? row.name,
      assetPath: row.canonicalAssetPath ?? row.assetPath ?? row.referenceImagePath,
      assetRef: row.assetRef ?? row.asset_ref,
      faceStatus: "face_present",
    });
  }
  for (const row of registryRows(readJsonIfExists(projectRoot, SCENE_REGISTRY))) {
    addAssetIndexRow(index, {
      assetType: "scene",
      ids: [row.sceneId, row.scene_id, row.id, `scene:${row.sceneId ?? row.id ?? ""}`],
      targetName: row.targetName ?? row.localizedName ?? row.name,
      assetPath: row.canonicalAssetPath ?? row.assetPath ?? row.keyframePath,
      assetRef: row.assetRef ?? row.asset_ref,
      faceStatus: row.faceStatus ?? "face_free",
    });
  }
  for (const row of registryRows(readJsonIfExists(projectRoot, PROP_REGISTRY))) {
    addAssetIndexRow(index, {
      assetType: "prop",
      ids: [row.propId, row.prop_id, row.id, `prop:${row.propId ?? row.id ?? ""}`],
      targetName: row.targetName ?? row.localizedName ?? row.name,
      assetPath: row.canonicalAssetPath ?? row.assetPath ?? row.referenceImagePath,
      assetRef: row.assetRef ?? row.asset_ref,
      faceStatus: row.faceStatus ?? "face_free",
    });
  }
  return index;
}

function addAssetIndexRow(index, row) {
  const assetType = stringValue(row.assetType);
  const targetName = stringValue(row.targetName);
  const normalized = {
    targetName,
    assetPath: stringValue(row.assetPath),
    assetRef: stringValue(row.assetRef),
    faceStatus: stringValue(row.faceStatus),
    whitelistStatus: stringValue(row.whitelistStatus),
  };
  for (const rawId of row.ids ?? []) {
    const id = stringValue(rawId);
    if (!id) continue;
    index.set(id, normalized);
    if (assetType && !id.includes(":")) index.set(`${assetType}:${id}`, normalized);
  }
  if (assetType && targetName) index.set(`${assetType}:${targetName}`, normalized);
}

function resolveEpisodeIds(projectRoot, args) {
  if (args["episode-id"]) return [normalizeEpisodeId(args["episode-id"])].filter(Boolean);
  const index = readJsonIfExists(projectRoot, path.join("原片分析", "全剧", "source_episode_index.json"));
  if (Array.isArray(index?.episodes)) {
    return index.episodes.map((episode) => normalizeEpisodeId(episode.episodeId ?? episode.id)).filter(Boolean);
  }
  throw new Error("Missing --episode-id and no source_episode_index.json was found.");
}

function readArrayOrRows(projectRoot, relativePath) {
  const payload = readJsonIfExists(projectRoot, relativePath);
  if (Array.isArray(payload)) return payload;
  for (const key of ["assets", "rows", "items"]) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

function registryRows(payload) {
  if (Array.isArray(payload)) return payload;
  for (const key of ["characters", "scenes", "props", "items", "rows"]) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

function generationUnitRows(payload) {
  return payload.generation_units ?? payload.generationUnits ?? payload.units ?? (Array.isArray(payload) ? payload : []);
}

function generationUnitId(unit, index) {
  return stringValue(unit.unitId ?? unit.unit_id ?? unit.id) || `unit-${index + 1}`;
}

function unitTargetShotIds(unit) {
  return arrayValue(unit.targetShotIds ?? unit.target_shot_ids ?? unit.targetShots ?? unit.target_shots)
    .map((value) => (typeof value === "object" ? targetShotId(value, 0) : stringValue(value)))
    .filter(Boolean);
}

function shotRows(payload) {
  return payload.shots ?? (Array.isArray(payload) ? payload : []);
}

function targetShotId(shot, index) {
  return stringValue(shot?.targetShotId ?? shot?.target_shot_id ?? shot?.id) || `target-shot-${index + 1}`;
}

function arrayValue(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function labelFromId(value) {
  return stringValue(value).replace(/^(character|scene|prop):/i, "");
}

function readJson(projectRoot, relativePath) {
  const payload = readJsonIfExists(projectRoot, relativePath);
  if (!payload) throw new Error(`Missing or invalid JSON: ${relativePath}`);
  return payload;
}

function readJsonIfExists(projectRoot, relativePath) {
  const fullPath = path.join(projectRoot, relativePath);
  if (!existsSync(fullPath)) return null;
  return JSON.parse(readFileSync(fullPath, "utf8"));
}

function writeJson(projectRoot, relativePath, payload) {
  const fullPath = path.join(projectRoot, relativePath);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, `${JSON.stringify(payload, null, 2)}\n`);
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
