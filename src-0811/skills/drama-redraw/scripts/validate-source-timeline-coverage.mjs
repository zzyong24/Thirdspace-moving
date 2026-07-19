#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runtimeBinary } from "../../../engine/lib/runtime-binaries.mjs";

const SOURCE_EPISODE_INDEX = path.join("原片分析", "全剧", "source_episode_index.json");
const VIDEO_UNDERSTANDING_SUFFIX = path.join("视频理解", "video_understanding.json");
const MAX_ALLOWED_GAP_SECONDS = 0.35;
const END_TOLERANCE_SECONDS = 0.75;
const VU_TIMELINE_TOLERANCE_RATIO = 1.08;
const VU_TIMELINE_TOLERANCE_SECONDS = 3;
const SUSPICIOUS_CLAMP_SECONDS = 15;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateSourceTimelineCoverageProject(projectRoot, {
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

export function validateSourceTimelineCoverageProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = { projectRoot: root, checked: [], errors: [] };
  const episodes = expectedEpisodes(root, options);

  if (episodes.length === 0) {
    ctx.errors.push({ error: "no episodes found for source timeline coverage validation" });
  }

  for (const episode of episodes) {
    validateEpisode(ctx, episode);
  }

  return {
    ok: ctx.errors.length === 0,
    checked: ctx.checked,
    summary: {
      expectedEpisodes: episodes.length,
      errors: ctx.errors.length,
    },
    expectedEpisodes: episodes.map((episode) => episode.episodeId),
    errors: ctx.errors,
  };
}

function validateEpisode(ctx, episode) {
  const episodeId = episode.episodeId;
  const durationSeconds = episodeDurationSeconds(ctx.projectRoot, episode);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    ctx.errors.push({
      episodeId,
      file: SOURCE_EPISODE_INDEX,
      error: "cannot determine source episode duration; probe source video or record durationSeconds before continuing",
    });
    return;
  }

  const videoUnderstandingPath = path.join("原片分析", episodeId, VIDEO_UNDERSTANDING_SUFFIX);
  const vuPayload = readOptionalJson(ctx, videoUnderstandingPath);
  if (vuPayload) {
    validateVideoUnderstandingTimeline(ctx, {
      episodeId,
      file: videoUnderstandingPath,
      rows: timelineRows(vuPayload, ["shots", "source_shots", "sourceShots"]),
      durationSeconds,
    });
  }

  const sourceShotsPath = findSourceShotsPath(ctx.projectRoot, episodeId);
  if (!sourceShotsPath) {
    ctx.errors.push({
      episodeId,
      error: "missing source_shots.json; rebuild source_shots from video understanding, ASR, and sampled frames before continuing",
    });
    return;
  }
  const sourceShotsPayload = readOptionalJson(ctx, sourceShotsPath);
  if (!sourceShotsPayload) return;
  const sourceShots = timelineRows(sourceShotsPayload, ["source_shots", "sourceShots", "shots"]);
  if (sourceShots.length === 0) {
    ctx.errors.push({
      episodeId,
      file: sourceShotsPath,
      error: "source_shots.json has no source shots",
    });
    return;
  }
  validateTimelineCoverage(ctx, {
    episodeId,
    file: sourceShotsPath,
    rows: sourceShots,
    durationSeconds,
    label: "source_shots",
  });
  validateSuspiciousClamping(ctx, {
    episodeId,
    file: sourceShotsPath,
    sourceShots,
    videoUnderstandingRows: vuPayload ? timelineRows(vuPayload, ["shots", "source_shots", "sourceShots"]) : [],
  });
}

function validateVideoUnderstandingTimeline(ctx, { episodeId, file, rows, durationSeconds }) {
  if (rows.length === 0) return;
  const maxEnd = Math.max(...rows.map((row) => row.endSeconds).filter(Number.isFinite));
  if (!Number.isFinite(maxEnd)) return;
  const allowedEnd = Math.max(durationSeconds + VU_TIMELINE_TOLERANCE_SECONDS, durationSeconds * VU_TIMELINE_TOLERANCE_RATIO);
  if (maxEnd > allowedEnd) {
    ctx.errors.push({
      episodeId,
      file,
      videoUnderstandingEndSeconds: round(maxEnd),
      sourceDurationSeconds: round(durationSeconds),
      error:
        "video_understanding timeline exceeds the real source duration; rebuild or rescale source_shots from ffprobe, sampled frames, and ASR before continuing",
    });
  }
}

function validateTimelineCoverage(ctx, { episodeId, file, rows, durationSeconds, label }) {
  const ordered = rows.filter((row) => Number.isFinite(row.startSeconds) && Number.isFinite(row.endSeconds)).sort((a, b) => a.startSeconds - b.startSeconds);
  if (ordered.length !== rows.length) {
    ctx.errors.push({
      episodeId,
      file,
      error: `${label} contains rows without numeric startSeconds/endSeconds`,
    });
  }
  let cursor = 0;
  for (const row of ordered) {
    if (row.startSeconds - cursor > MAX_ALLOWED_GAP_SECONDS) {
      ctx.errors.push({
        episodeId,
        file,
        startSeconds: round(cursor),
        endSeconds: round(row.startSeconds),
        gapSeconds: round(row.startSeconds - cursor),
        error: `${label} has a timeline gap; rebuild coverage before continuing`,
      });
    }
    if (row.endSeconds > cursor) cursor = row.endSeconds;
  }
  if (durationSeconds - cursor > END_TOLERANCE_SECONDS) {
    ctx.errors.push({
      episodeId,
      file,
      startSeconds: round(cursor),
      endSeconds: round(durationSeconds),
      gapSeconds: round(durationSeconds - cursor),
      error: `${label} does not cover the end of the source video; rebuild coverage before continuing`,
    });
  }
}

function validateSuspiciousClamping(ctx, { episodeId, file, sourceShots, videoUnderstandingRows }) {
  if (videoUnderstandingRows.length === 0) return;
  const sourceById = new Map(sourceShots.map((row) => [row.id, row]));
  for (const vu of videoUnderstandingRows) {
    const source = sourceById.get(vu.id);
    if (!source) continue;
    const vuDuration = vu.endSeconds - vu.startSeconds;
    const sourceDuration = source.endSeconds - source.startSeconds;
    if (vuDuration > SUSPICIOUS_CLAMP_SECONDS + 1 && Math.abs(sourceDuration - SUSPICIOUS_CLAMP_SECONDS) <= 0.1) {
      ctx.errors.push({
        episodeId,
        file,
        sourceShotId: source.id,
        videoUnderstandingDurationSeconds: round(vuDuration),
        sourceShotDurationSeconds: round(sourceDuration),
        error:
          "source_shots appears clamped to 15 seconds from a longer video_understanding shot; source_shots must preserve the full source timeline and only generation_units may be 4-15 seconds",
      });
    }
  }
}

function findSourceShotsPath(root, episodeId) {
  const candidates = [
    path.join("原片分析", episodeId, "剧情", "source_shots.json"),
    path.join("转绘方案", episodeId, "剧情", "source_shots.json"),
  ];
  return candidates.find((relativePath) => existsSync(path.join(root, relativePath))) || "";
}

function expectedEpisodes(root, options) {
  const index = readJsonIfExists(path.join(root, SOURCE_EPISODE_INDEX));
  const allEpisodes = Array.isArray(index?.episodes)
    ? index.episodes
        .map((episode) => ({
          ...episode,
          episodeId: normalizeEpisodeId(episode.episodeId ?? episode.id ?? episode.sourceNumber),
        }))
        .filter((episode) => episode.episodeId)
    : [];
  if (options.episodeId) {
    const episodeId = normalizeEpisodeId(options.episodeId);
    return allEpisodes.filter((episode) => episode.episodeId === episodeId).length > 0
      ? allEpisodes.filter((episode) => episode.episodeId === episodeId)
      : [{ episodeId }];
  }
  return allEpisodes;
}

function episodeDurationSeconds(root, episode) {
  const explicit = numberValue(episode.durationSeconds ?? episode.duration_seconds ?? episode.sourceDurationSeconds ?? episode.source_duration_seconds);
  if (Number.isFinite(explicit)) return explicit;
  for (const key of ["externalPath", "sourcePath", "path"]) {
    const value = stringValue(episode[key]);
    if (!value) continue;
    const candidate = path.isAbsolute(value) ? value : path.join(root, value);
    const probed = probeDurationSeconds(candidate);
    if (Number.isFinite(probed)) return probed;
  }
  return Number.NaN;
}

function probeDurationSeconds(filePath) {
  if (!existsSync(filePath)) return Number.NaN;
  try {
    const output = execFileSync(
      runtimeBinary("ffprobe"),
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", filePath],
      { encoding: "utf8" },
    ).trim();
    return Number(output);
  } catch {
    return Number.NaN;
  }
}

function timelineRows(payload, keys) {
  const rows = arrayField(payload, keys) || (Array.isArray(payload) ? payload : []);
  return rows.map((row, index) => ({
    id: stringValue(row.source_shot_id ?? row.sourceShotId ?? row.shot_id ?? row.id) || `row-${index + 1}`,
    startSeconds: timelineStartSeconds(row),
    endSeconds: timelineEndSeconds(row),
  }));
}

function timelineStartSeconds(row) {
  return numberValue(
    row.timeRange?.startSeconds ??
      row.startSeconds ??
      row.sourceStartSeconds ??
      row.start_seconds ??
      row.source_start_seconds ??
      row.timestamp_start_seconds ??
      row.start ??
      parseTimestamp(row.timestamp_start),
  );
}

function timelineEndSeconds(row) {
  return numberValue(
    row.timeRange?.endSeconds ??
      row.endSeconds ??
      row.sourceEndSeconds ??
      row.end_seconds ??
      row.source_end_seconds ??
      row.timestamp_end_seconds ??
      row.end ??
      parseTimestamp(row.timestamp_end),
  );
}

function parseTimestamp(value) {
  const text = stringValue(value);
  if (!text) return Number.NaN;
  const parts = text.split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return Number(text);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0];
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
