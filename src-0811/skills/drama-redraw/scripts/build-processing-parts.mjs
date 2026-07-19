#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join("原片分析", "全剧", "source_episode_index.json");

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
    outputs.push(buildProcessingParts({ projectRoot, episodeId }));
  }
  console.log(JSON.stringify({ ok: true, outputs }, null, 2));
}

function printUsage() {
  console.log([
    "Build source_shots.parts, target_shots.parts, and lightweight continuity_context parts from analysis_units.json.",
    "",
    "Usage:",
    "  node agent-skills/shotfun-drama-localization-pipeline/scripts/build-processing-parts.mjs --project-root <project-root> --episode-id EP01",
  ].join("\n"));
}

export function buildProcessingParts({ projectRoot, episodeId }) {
  const unitsPath = path.join("原片分析", episodeId, "视频理解", "analysis_units.json");
  const unitsPayload = readJson(projectRoot, unitsPath);
  const units = normalizeUnits(unitsPayload);
  if (units.length === 0) {
    throw new Error(`No analysis units found: ${unitsPath}`);
  }

  const sourceShotsPath = path.join("原片分析", episodeId, "剧情", "source_shots.json");
  const targetShotsPath = path.join("转绘方案", episodeId, "分镜", "target_shots.json");
  const sourceShots = readJsonIfExists(projectRoot, sourceShotsPath);
  const targetShots = readJsonIfExists(projectRoot, targetShotsPath);

  const sourceParts = sourceShots
    ? writeShotParts({
      projectRoot,
      episodeId,
      payload: sourceShots,
      units,
      outputDir: path.join("原片分析", episodeId, "剧情", "source_shots.parts"),
      filePrefix: "source_shots",
      mode: "source",
    })
    : [];

  const sourceShotIdsByPart = new Map(
    sourceParts.map((part) => [
      part.partId,
      new Set(part.shots.map((shot) => stringValue(shot.sourceShotId ?? shot.shotId ?? shot.id)).filter(Boolean)),
    ]),
  );

  const targetParts = targetShots
    ? writeShotParts({
      projectRoot,
      episodeId,
      payload: targetShots,
      units,
      outputDir: path.join("转绘方案", episodeId, "分镜", "target_shots.parts"),
      filePrefix: "target_shots",
      mode: "target",
      sourceShotIdsByPart,
    })
    : [];

  const continuity = writeContinuityContext({ projectRoot, episodeId, units, sourceParts, targetParts });

  return {
    episodeId,
    analysisUnitsPath: unitsPath,
    sourceParts: sourceParts.map((part) => part.path),
    targetParts: targetParts.map((part) => part.path),
    continuity,
  };
}

function writeShotParts({ projectRoot, episodeId, payload, units, outputDir, filePrefix, mode, sourceShotIdsByPart }) {
  mkdirSync(path.join(projectRoot, outputDir), { recursive: true });
  const shots = Array.isArray(payload.shots) ? payload.shots : [];
  const outputs = [];
  for (const unit of units) {
    const partShots = shots.filter((shot) => shotBelongsToUnit(shot, unit, mode, sourceShotIdsByPart));
    const partPayload = {
      ...payload,
      episodeId: payload.episodeId || episodeId,
      analysisUnitId: unit.analysisUnitId,
      partId: unit.partId,
      sourceRange: {
        startSeconds: unit.ownerStartSeconds,
        endSeconds: unit.ownerEndSeconds,
        durationSeconds: roundSeconds(unit.ownerEndSeconds - unit.ownerStartSeconds),
      },
      shots: partShots,
    };
    const relativePath = portablePath(path.join(outputDir, `${filePrefix}.${unit.partId}.json`));
    writeJson(projectRoot, relativePath, partPayload);
    outputs.push({ partId: unit.partId, path: relativePath, shots: partShots });
  }
  return outputs;
}

function shotBelongsToUnit(shot, unit, mode, sourceShotIdsByPart) {
  if (mode === "target" && sourceShotIdsByPart) {
    const sourceShotId = stringValue(shot.sourceShotId ?? shot.source_shot_id);
    const ids = sourceShotIdsByPart.get(unit.partId);
    if (sourceShotId && ids?.has(sourceShotId)) return true;
  }
  const range = normalizeTimeRange(shot.timeRange ?? shot.time_range ?? shot);
  if (!range) return false;
  const midpoint = (range.startSeconds + range.endSeconds) / 2;
  return midpoint >= unit.ownerStartSeconds && midpoint < unit.ownerEndSeconds;
}

function writeContinuityContext({ projectRoot, episodeId, units, sourceParts, targetParts }) {
  const rootDir = path.join("转绘方案", episodeId, "连续性");
  const partsDir = path.join(rootDir, "continuity_context.parts");
  mkdirSync(path.join(projectRoot, partsDir), { recursive: true });

  const sourceByPart = new Map(sourceParts.map((part) => [part.partId, part]));
  const targetByPart = new Map(targetParts.map((part) => [part.partId, part]));
  const summaries = [];
  for (const unit of units) {
    const sourcePart = sourceByPart.get(unit.partId);
    const targetPart = targetByPart.get(unit.partId);
    const summary = {
      schemaVersion: "continuity_context.part.v1",
      episodeId,
      partId: unit.partId,
      analysisUnitId: unit.analysisUnitId,
      sourceRange: {
        startSeconds: unit.ownerStartSeconds,
        endSeconds: unit.ownerEndSeconds,
      },
      previousPartId: previousPartId(units, unit),
      nextPartId: nextPartId(units, unit),
      sourceStartState: summarizeShot(first(sourcePart?.shots)),
      sourceEndState: summarizeShot(last(sourcePart?.shots)),
      targetStartState: summarizeShot(first(targetPart?.shots)),
      targetEndState: summarizeShot(last(targetPart?.shots)),
    };
    const relativePath = portablePath(path.join(partsDir, `${unit.partId}.json`));
    writeJson(projectRoot, relativePath, summary);
    summaries.push({ ...summary, path: relativePath });
  }

  const global = {
    schemaVersion: "continuity_context.v1",
    episodeId,
    parts: summaries,
  };
  const globalPath = portablePath(path.join(rootDir, "continuity_context.json"));
  writeJson(projectRoot, globalPath, global);
  return {
    globalPath,
    partPaths: summaries.map((summary) => summary.path),
  };
}

function summarizeShot(shot) {
  if (!shot) return null;
  return {
    shotId: stringValue(shot.sourceShotId ?? shot.targetShotId ?? shot.shotId ?? shot.id),
    timeRange: shot.timeRange,
    scene: shot.scene,
    characters: shot.characters,
    visualAction: shot.visualAction,
    blockingSpatialRelation: shot.blockingSpatialRelation,
    dialogueEvents: shot.dialogueEvents,
  };
}

function normalizeUnits(payload) {
  const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.units) ? payload.units : [];
  return rows.map((unit, index) => {
    const startSeconds = numberValue(unit.startSeconds ?? unit.sourceStartSeconds ?? unit.unitStartOffsetSec);
    const endSeconds = numberValue(unit.endSeconds ?? unit.sourceEndSeconds ?? unit.unitEndOffsetSec);
    const ownerStartSeconds = numberValue(unit.ownerStartSeconds ?? startSeconds);
    const ownerEndSeconds = numberValue(unit.ownerEndSeconds ?? endSeconds);
    return {
      partId: stringValue(unit.partId) || `part-${String(index + 1).padStart(3, "0")}`,
      analysisUnitId: stringValue(unit.analysisUnitId) || `unit-${String(index + 1).padStart(3, "0")}`,
      startSeconds,
      endSeconds,
      ownerStartSeconds,
      ownerEndSeconds,
    };
  }).filter((unit) => Number.isFinite(unit.ownerStartSeconds) && Number.isFinite(unit.ownerEndSeconds) && unit.ownerEndSeconds > unit.ownerStartSeconds);
}

function normalizeTimeRange(value) {
  if (!value || typeof value !== "object") return undefined;
  const startSeconds = numberValue(value.startSeconds ?? value.start_seconds ?? value.timestamp_start ?? value.start);
  const endSeconds = numberValue(value.endSeconds ?? value.end_seconds ?? value.timestamp_end ?? value.end);
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds) return undefined;
  return { startSeconds, endSeconds };
}

function resolveEpisodeIds(projectRoot, args) {
  if (args["episode-id"]) return [String(args["episode-id"])];
  const index = readJsonIfExists(projectRoot, SOURCE_EPISODE_INDEX);
  const episodes = Array.isArray(index?.episodes) ? index.episodes : [];
  const ids = episodes.map((episode) => stringValue(episode.episodeId ?? episode.id)).filter(Boolean);
  if (ids.length) return ids;
  const analysisRoot = path.join(projectRoot, "原片分析");
  if (!existsSync(analysisRoot)) return [];
  return readdirSync(analysisRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== "全剧")
    .map((entry) => entry.name)
    .sort();
}

function readJson(projectRoot, relativePath) {
  const fullPath = path.join(projectRoot, relativePath);
  return JSON.parse(readFileSync(fullPath, "utf8"));
}

function readJsonIfExists(projectRoot, relativePath) {
  const fullPath = path.join(projectRoot, relativePath);
  if (!existsSync(fullPath)) return undefined;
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
    if (arg === "--help" || arg === "-h") {
      args.help = true;
      continue;
    }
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

function first(values) {
  return Array.isArray(values) && values.length ? values[0] : undefined;
}

function last(values) {
  return Array.isArray(values) && values.length ? values[values.length - 1] : undefined;
}

function previousPartId(units, unit) {
  const index = units.findIndex((candidate) => candidate.partId === unit.partId);
  return index > 0 ? units[index - 1].partId : null;
}

function nextPartId(units, unit) {
  const index = units.findIndex((candidate) => candidate.partId === unit.partId);
  return index >= 0 && index < units.length - 1 ? units[index + 1].partId : null;
}

function portablePath(value) {
  return String(value ?? "").replace(/\\/g, "/");
}

function stringValue(value) {
  return String(value ?? "").trim();
}

function numberValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function roundSeconds(value) {
  return Math.round(Number(value) * 1000) / 1000;
}
