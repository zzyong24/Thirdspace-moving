#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join("原片分析", "全剧", "source_episode_index.json");

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateAnalysisUnitsProject(projectRoot, {
    episodeId: args["episode-id"] ? String(args["episode-id"]) : "",
  });
  const output = JSON.stringify(result, null, 2);
  if (result.ok) console.log(output);
  else {
    console.error(output);
    process.exitCode = 1;
  }
}

export function validateAnalysisUnitsProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = { projectRoot: root, checked: [], errors: [] };
  const episodeIds = resolveEpisodeIds(root, options);
  if (episodeIds.length === 0) {
    ctx.errors.push({ error: "no episodes found for analysis unit validation" });
  }
  for (const episodeId of episodeIds) validateEpisode(ctx, episodeId);
  return {
    ok: ctx.errors.length === 0,
    checked: ctx.checked,
    summary: {
      episodes: episodeIds.length,
      errors: ctx.errors.length,
    },
    errors: ctx.errors,
  };
}

function validateEpisode(ctx, episodeId) {
  const base = path.join("原片分析", episodeId, "视频理解");
  const unitsPath = path.join(base, "analysis_units.json");
  const mergedPath = path.join(base, "video_understanding.json");
  const unitsPayload = readJsonIfExists(ctx, unitsPath);
  const merged = readJsonIfExists(ctx, mergedPath);
  if (!unitsPayload) {
    ctx.errors.push({ episodeId, file: unitsPath, error: "missing analysis_units.json" });
    return;
  }
  if (!merged) {
    ctx.errors.push({ episodeId, file: mergedPath, error: "missing merged video_understanding.json" });
  }
  const units = normalizeUnits(unitsPayload);
  if (units.length === 0) {
    ctx.errors.push({ episodeId, file: unitsPath, error: "analysis_units.json has no units" });
    return;
  }
  validateCoverage(ctx, episodeId, unitsPath, units, numberValue(merged?.durationSeconds ?? merged?.duration_seconds));
  for (const unit of units) {
    const partPath = path.join(base, "parts", `video_understanding.${unit.partId}.json`);
    if (!readJsonIfExists(ctx, partPath)) {
      ctx.errors.push({ episodeId, file: partPath, error: "missing video_understanding part file" });
    }
    if (unit.ownerDurationSeconds > 45.001) {
      ctx.errors.push({
        episodeId,
        file: unitsPath,
        partId: unit.partId,
        error: "analysis unit owner range exceeds 45 seconds",
        durationSeconds: unit.ownerDurationSeconds,
      });
    }
    if (unit.durationSeconds > 47.001) {
      ctx.errors.push({
        episodeId,
        file: unitsPath,
        partId: unit.partId,
        error: "analysis unit uploaded slice exceeds 45 seconds plus expected overlap",
        durationSeconds: unit.durationSeconds,
      });
    }
  }
}

function validateCoverage(ctx, episodeId, file, units, durationSeconds) {
  const sorted = [...units].sort((left, right) => left.ownerStartSeconds - right.ownerStartSeconds);
  let cursor = 0;
  for (const unit of sorted) {
    if (Math.abs(unit.ownerStartSeconds - cursor) > 0.01) {
      ctx.errors.push({
        episodeId,
        file,
        partId: unit.partId,
        error: "analysis unit owner ranges leave a gap or overlap",
        expectedStartSeconds: cursor,
        actualStartSeconds: unit.ownerStartSeconds,
      });
    }
    cursor = unit.ownerEndSeconds;
  }
  if (Number.isFinite(durationSeconds) && Math.abs(cursor - durationSeconds) > 0.05) {
    ctx.errors.push({
      episodeId,
      file,
      error: "analysis unit owner ranges do not cover merged video duration",
      expectedEndSeconds: durationSeconds,
      actualEndSeconds: cursor,
    });
  }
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
      startSeconds,
      endSeconds,
      durationSeconds: numberValue(unit.durationSeconds) ?? (endSeconds - startSeconds),
      ownerStartSeconds,
      ownerEndSeconds,
      ownerDurationSeconds: numberValue(unit.ownerDurationSeconds) ?? (ownerEndSeconds - ownerStartSeconds),
    };
  }).filter((unit) => Number.isFinite(unit.startSeconds) && Number.isFinite(unit.endSeconds) && Number.isFinite(unit.ownerStartSeconds) && Number.isFinite(unit.ownerEndSeconds));
}

function resolveEpisodeIds(root, options) {
  if (options.episodeId) return [options.episodeId];
  const index = readJsonFile(path.join(root, SOURCE_EPISODE_INDEX));
  const episodes = Array.isArray(index?.episodes) ? index.episodes : [];
  const ids = episodes.map((episode) => stringValue(episode.episodeId ?? episode.id)).filter(Boolean);
  if (ids.length) return ids;
  const analysisRoot = path.join(root, "原片分析");
  if (!existsSync(analysisRoot)) return [];
  return readdirSync(analysisRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== "全剧")
    .map((entry) => entry.name)
    .sort();
}

function readJsonIfExists(ctx, relativePath) {
  const fullPath = path.join(ctx.projectRoot, relativePath);
  const payload = readJsonFile(fullPath);
  if (payload !== undefined) ctx.checked.push(relativePath);
  return payload;
}

function readJsonFile(fullPath) {
  if (!existsSync(fullPath)) return undefined;
  return JSON.parse(readFileSync(fullPath, "utf8"));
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

function stringValue(value) {
  return String(value ?? "").trim();
}

function numberValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}
