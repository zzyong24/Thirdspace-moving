#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TARGET_SHOTS_SUFFIX = path.join("分镜", "target_shots.json");
const TARGET_SHOTS_PARTS_SUFFIX = path.join("分镜", "target_shots.parts");
const GENERATION_UNITS_SUFFIX = path.join("分段", "generation_units.json");
const PROMPT_MANIFEST_SUFFIX = path.join("提示词", "prompt_manifest.json");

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
    outputs.push(...renderFinalPrompts({ projectRoot, episodeId }));
  }
  console.log(JSON.stringify({ ok: true, outputs }, null, 2));
}

function printUsage() {
  console.log([
    "Render final unit-local .prompt.txt files from target_shots, generation_units, and prompt_manifest.",
    "",
    "Usage:",
    "  node agent-skills/shotfun-drama-localization-pipeline/scripts/render-final-prompts.mjs --project-root <project-root> --episode-id EP01",
  ].join("\n"));
}

export function renderFinalPrompts({ projectRoot, episodeId }) {
  const targetShotsPath = path.join("转绘方案", episodeId, TARGET_SHOTS_SUFFIX);
  const targetShotsPartsDir = path.join("转绘方案", episodeId, TARGET_SHOTS_PARTS_SUFFIX);
  const generationUnitsPath = path.join("转绘方案", episodeId, GENERATION_UNITS_SUFFIX);
  const promptManifestPath = path.join("转绘方案", episodeId, PROMPT_MANIFEST_SUFFIX);
  const generationUnits = readJson(projectRoot, generationUnitsPath);
  const promptManifest = readJson(projectRoot, promptManifestPath);
  const requiredTargetShotIds = new Set(
    generationUnitRows(generationUnits).flatMap((unit) =>
      unitSubShots(unit).map((subShot) => stringValue(subShot.targetShotId ?? subShot.target_shot_id ?? subShot.id)).filter(Boolean),
    ),
  );
  const targetShotRows = readTargetShotRows(projectRoot, {
    targetShotsPath,
    targetShotsPartsDir,
    requiredTargetShotIds,
  });
  const shotById = new Map(targetShotRows.map((shot, index) => [targetShotId(shot, index), shot]));
  const manifestByUnit = new Map(
    manifestUnits(promptManifest).map((unit, index) => [
      stringValue(unit.unitId ?? unit.unit_id ?? unit.id) || `unit-${index + 1}`,
      unit,
    ]),
  );

  const outputs = [];
  for (const [index, unit] of generationUnitRows(generationUnits).entries()) {
    const unitId = generationUnitId(unit, index);
    const manifestUnit = manifestByUnit.get(unitId);
    if (!manifestUnit) throw new Error(`Missing prompt_manifest unit: ${unitId}`);
    const promptTextPath = stringValue(manifestUnit.promptTextPath ?? manifestUnit.prompt_text_path) ||
      path.join("转绘方案", episodeId, "提示词", "final", `${unitId}.prompt.txt`);
    const content = renderPromptText({ unit, unitId, manifestUnit, shotById });
    writeText(projectRoot, promptTextPath, content);
    outputs.push(promptTextPath);
  }
  return outputs;
}

function readTargetShotRows(projectRoot, { targetShotsPath, targetShotsPartsDir, requiredTargetShotIds }) {
  const partsFullPath = path.join(projectRoot, targetShotsPartsDir);
  if (existsSync(partsFullPath)) {
    const rows = [];
    for (const entry of readdirSync(partsFullPath).sort()) {
      if (!entry.endsWith(".json")) continue;
      const partPayload = readJson(projectRoot, path.join(targetShotsPartsDir, entry));
      for (const shot of shotRows(partPayload)) {
        const id = stringValue(shot.targetShotId ?? shot.target_shot_id ?? shot.id);
        if (!requiredTargetShotIds.size || requiredTargetShotIds.has(id)) rows.push(shot);
      }
    }
    if (rows.length) return rows;
  }
  return shotRows(readJson(projectRoot, targetShotsPath));
}

export function renderPromptText({ unit, unitId, manifestUnit, shotById }) {
  const bindings = manifestBindings(manifestUnit);
  const lines = [];
  lines.push("Reference bindings:");
  if (bindings.length === 0) {
    lines.push("No image references are submitted for this unit.");
  } else {
    for (const binding of bindings) {
      const token = stringValue(binding.token);
      const targetName = stringValue(binding.targetName ?? binding.target_name ?? binding.assetName ?? binding.asset_name);
      const assetType = stringValue(binding.assetType ?? binding.asset_type);
      lines.push(`${token} is ${targetName || "the bound asset"}${assetType ? ` (${assetType})` : ""}.`);
    }
  }
  lines.push("");

  for (const [index, subShot] of unitSubShots(unit).entries()) {
    const targetShotIdValue = stringValue(subShot.targetShotId ?? subShot.target_shot_id ?? subShot.id);
    const shot = shotById.get(targetShotIdValue) ?? {};
    const local = subShot.localTimeRange ?? subShot.local_time_range ?? {};
    const startSeconds = numberValue(local.startSeconds ?? local.start_seconds);
    const endSeconds = numberValue(local.endSeconds ?? local.end_seconds);
    if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds)) {
      throw new Error(`Missing localTimeRange for ${unitId} subShot ${index + 1}`);
    }
    lines.push(`${formatSeconds(startSeconds)}-${formatSeconds(endSeconds)}s: ${renderShotBlock(shot, subShot)}`);
  }

  lines.push("");
  lines.push("Hard constraints: no subtitles, no captions, no text overlays, no readable source-language text, no background music, no BGM, no music bed. Keep target character identities consistent with the bound references and preserve continuity from the previous unit when described.");
  lines.push("");
  return lines.join("\n");
}

function renderShotBlock(shot, subShot) {
  const targetCharacters = arrayValue(shot.characters).join(", ") || "no visible character";
  const targetScene = arrayValue(shot.scene).join(", ") || "the established target scene";
  const targetProps = arrayValue(shot.props).join(", ") || "no required prop";
  const dialogue = renderDialogue(shot.dialogueEvents);
  return [
    `Target shot ${stringValue(shot.targetShotId ?? shot.target_shot_id ?? subShot.targetShotId ?? subShot.target_shot_id)}.`,
    `Scene: ${targetScene}.`,
    `Characters: ${targetCharacters}.`,
    `Action: ${sentence(shot.visualAction)}`,
    `Blocking/eyeline: ${sentence(shot.blockingSpatialRelation)}`,
    `Performance/dialogue: ${dialogue}`,
    `Framing/composition: ${sentence(shot.framingComposition)}`,
    `Camera movement: ${sentence(shot.cameraMovement)}`,
    `Lighting/color: ${sentence(shot.lightingColor)}`,
    `Props/visible text: ${targetProps}; ${visibleTextDecision(shot)}.`,
    `Cut/transition: ${sentence(shot.postProductionTransitions)}`,
    `Audio/Foley/SFX: ${audioObservation(shot.audioObservation)}`,
    `Story function: ${sentence(shot.storyFunction)}`,
  ].join(" ");
}

function renderDialogue(events) {
  const rows = Array.isArray(events) ? events : [];
  if (rows.length === 0) return "no-dialogue/no-lip-sync.";
  const rendered = rows.map((event) => {
    const mode = stringValue(event.dialogueMode ?? event.dialogue_mode);
    const text = stringValue(event.targetText ?? event.target_text);
    const speaker = stringValue(event.speakerTargetCharacterId ?? event.speaker_target_character_id);
    if (!text || mode === "no_dialogue") return "no-dialogue/no-lip-sync";
    return `${speaker || "Speaker"} says "${text}"`;
  });
  return `${rendered.join("; ")}.`;
}

function visibleTextDecision(shot) {
  const refs = arrayValue(shot.visibleTextRefs ?? shot.visible_text_refs);
  return refs.length ? `use approved localized visible text refs ${refs.join(", ")}` : "no subtitles/captions/text overlays";
}

function audioObservation(value) {
  if (!value || typeof value !== "object") return "natural ambience and Foley only";
  const sound = stringValue(value.soundEffects ?? value.sound_effects) || "natural ambience and Foley";
  return `${sound}; no background music unless explicitly approved`;
}

function resolveEpisodeIds(projectRoot, args) {
  if (args["episode-id"]) return [normalizeEpisodeId(args["episode-id"])].filter(Boolean);
  const index = readJsonIfExists(projectRoot, path.join("原片分析", "全剧", "source_episode_index.json"));
  if (Array.isArray(index?.episodes)) {
    return index.episodes.map((episode) => normalizeEpisodeId(episode.episodeId ?? episode.id)).filter(Boolean);
  }
  throw new Error("Missing --episode-id and no source_episode_index.json was found.");
}

function generationUnitRows(payload) {
  return payload.generation_units ?? payload.generationUnits ?? payload.units ?? (Array.isArray(payload) ? payload : []);
}

function generationUnitId(unit, index) {
  return stringValue(unit.unitId ?? unit.unit_id ?? unit.id) || `unit-${index + 1}`;
}

function unitSubShots(unit) {
  return unit.subShots ?? unit.sub_shots ?? [];
}

function shotRows(payload) {
  return payload.shots ?? (Array.isArray(payload) ? payload : []);
}

function targetShotId(shot, index) {
  return stringValue(shot.targetShotId ?? shot.target_shot_id ?? shot.id) || `target-shot-${index + 1}`;
}

function manifestUnits(payload) {
  return payload.units ?? payload.prompt_units ?? [];
}

function manifestBindings(unit) {
  return Array.isArray(unit?.bindings) ? unit.bindings : [];
}

function arrayValue(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function sentence(value) {
  const text = stringValue(value);
  return text ? (/[.!?。！？]$/.test(text) ? text : `${text}.`) : "No additional detail.";
}

function formatSeconds(value) {
  return Number(value).toFixed(2);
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

function writeText(projectRoot, relativePath, content) {
  const fullPath = path.join(projectRoot, relativePath);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content);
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
