#!/usr/bin/env node
// 媒措Moving运行适配副本：业务骨架保持作者原文，只替换网络与运行依赖。
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runChatTask as defaultRunChatTask } from "../../../engine/lib/relay-chat-task.mjs";
import {
  modelJsonErrorDetails,
  parseModelJsonResult,
} from "../../../engine/lib/xiaofan-model-json-result.js";
import { writePromptOwnedJson } from "./write-prompt-owned-json.mjs";

export const DEFAULT_CONCURRENCY = 15;
export const DEFAULT_GROUPING_TASK_CODE = "scene_breakdown_cn_ref2v";
export const GROUPING_PROMPT_FILE = "prompts/分镜分组提示词.txt";

const SKILL_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(error?.stack || error?.message || String(error));
    process.exitCode = 1;
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const result = await generateStoryboardGroups({
    projectRoot: requiredArg(args, "project-root"),
    projectCode: firstArg(args, "project-code"),
    taskCode: firstArg(args, "task-code"),
    episode: positiveInteger(firstArg(args, "episode"), 0),
    episodes: parseEpisodeList(firstArg(args, "episodes")),
    allExisting: booleanArg(args, "all-existing"),
    concurrency: positiveInteger(firstArg(args, "concurrency"), DEFAULT_CONCURRENCY),
    force: booleanArg(args, "force"),
    dryRun: booleanArg(args, "dry-run"),
    writeLegacy: !booleanArg(args, "no-legacy"),
    progress: !isExplicitFalse(args.progress),
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.failures?.length) process.exitCode = 1;
}

export async function generateStoryboardGroups(options = {}, deps = {}) {
  const projectRoot = path.resolve(requiredValue(options.projectRoot, "projectRoot"));
  const episodes = resolveRequestedEpisodes({
    projectRoot,
    episode: options.episode,
    episodes: options.episodes,
    allExisting: options.allExisting,
  });
  const limit = Math.max(1, positiveInteger(options.concurrency, DEFAULT_CONCURRENCY));
  const now = deps.now || options.now || new Date();
  const runChatTask = deps.runChatTask || defaultRunChatTask;
  const projectCode = options.projectCode || projectRoot;
  const taskCode = options.taskCode || DEFAULT_GROUPING_TASK_CODE;

  if (episodes.length === 0) {
    return {
      ok: false,
      mode: "storyboard-grouping",
      projectRoot,
      requestedEpisodes: [],
      actualConcurrency: 0,
      successes: [],
      skipped: [],
      failures: [{ ok: false, error: "没有找到可用于分组的分镜文件" }],
    };
  }

  if (options.progress !== false) {
    console.error(
      `Generating storyboard groups concurrently: ${episodes.length} episodes, max concurrency ${Math.min(
        limit,
        episodes.length,
      )}.`,
    );
  }

  const results = await mapLimit(episodes, limit, async (episode) => {
    try {
      const result = await generateStoryboardGroupForEpisode({
        projectRoot,
        projectCode,
        taskCode,
        episode,
        force: Boolean(options.force),
        dryRun: Boolean(options.dryRun),
        writeLegacy: options.writeLegacy !== false,
        runChatTask,
        now,
      });
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        episode: episodeLabel(episode),
        error: error?.message || String(error),
        ...modelJsonErrorDetails(error),
      };
    }
  });

  const successes = results.filter((result) => result.ok && !result.skipped);
  const skipped = results.filter((result) => result.ok && result.skipped);
  const failures = results.filter((result) => !result.ok);
  return {
    ok: failures.length === 0,
    mode: "storyboard-grouping",
    projectRoot,
    projectCode,
    taskCode,
    requestedEpisodes: episodes.map(episodeLabel),
    requestedConcurrency: limit,
    actualConcurrency: Math.min(limit, episodes.length),
    successes,
    skipped,
    failures,
  };
}

export async function generateStoryboardGroupForEpisode({
  projectRoot,
  projectCode,
  taskCode = DEFAULT_GROUPING_TASK_CODE,
  episode,
  force = false,
  dryRun = false,
  writeLegacy = true,
  runChatTask = defaultRunChatTask,
  now = new Date(),
}) {
  const normalizedEpisode = positiveInteger(episode, 0);
  if (!normalizedEpisode) throw new Error(`Invalid episode: ${episode}`);
  const outputPath = visibleGroupingPath(normalizedEpisode);
  if (!force && existsSync(path.join(projectRoot, outputPath))) {
    return {
      episode: episodeLabel(normalizedEpisode),
      outputPath,
      skipped: true,
      reason: "grouping_exists",
    };
  }

  const prompt = readSkillPrompt(GROUPING_PROMPT_FILE);
  const storyboardPath = resolveStoryboardPath(projectRoot, normalizedEpisode);
  const storyboard = readJson(path.join(projectRoot, storyboardPath));
  const shots = storyboardSceneRecords(storyboard);
  const shotSummaries = summarizeStoryboardShots(shots);
  if (!shotSummaries.length) {
    throw new Error(`${storyboardPath} 没有可用于分组的分镜`);
  }

  const content = buildStoryboardGroupingPrompt({
    promptText: prompt.text,
    episode: normalizedEpisode,
    storyboardPath,
    shots: shotSummaries,
  });
  const response = await runChatTask({
    projectCode,
    taskCode,
    content,
    wait: true,
    dryRun,
    operation: "drama-generate-storyboard-groups",
  });

  if (dryRun) {
    return {
      episode: episodeLabel(normalizedEpisode),
      storyboardPath,
      outputPath,
      dryRun: true,
      request: response.request,
    };
  }

  const parsed = parseModelJsonResult(response.text, {
    projectRoot,
    operation: "storyboard-grouping",
    artifactKind: "grouping",
    taskNo: response.taskNo || "",
    taskCode,
    sourcePath: storyboardPath,
    outputPath,
    promptFile: GROUPING_PROMPT_FILE,
    label: `${episodeLabel(normalizedEpisode)} 分组任务返回`,
    normalize: normalizeGroupingPayload,
    validate: (grouping) =>
      validateGroupingAgainstStoryboard(grouping, shotSummaries),
  });
  const grouping = parsed.payload;
  const validation = validateGroupingAgainstStoryboard(grouping, shotSummaries);
  if (validation.errors.length) {
    throw new Error(
      `${episodeLabel(normalizedEpisode)} 分组结果未通过校验: ${validation.errors
        .slice(0, 8)
        .join("; ")}`,
    );
  }

  const writeResult = writePromptOwnedJson({
    projectRoot,
    outputPath,
    promptFile: GROUPING_PROMPT_FILE,
    payload: grouping,
    note: `Generated from ${storyboardPath} by generate-storyboard-groups.mjs`,
    now,
  });
  const legacyPath = writeLegacy
    ? writeLegacyGroupingMirror(projectRoot, normalizedEpisode, grouping)
    : "";
  const confirmationPath = writeGroupingConfirmation(projectRoot, {
    episode: normalizedEpisode,
    groupingPath: outputPath,
    storyboardPath,
    groupCount: Object.keys(grouping).length,
    totalDurationSeconds: validation.totalDurationSeconds,
    now,
    writeLegacy,
  });

  return {
    episode: episodeLabel(normalizedEpisode),
    storyboardPath,
    outputPath: writeResult.outputPath,
    tracePath: writeResult.tracePath,
    legacyPath,
    confirmationPath,
    groupCount: Object.keys(grouping).length,
    totalDurationSeconds: validation.totalDurationSeconds,
    taskNo: response.taskNo || "",
    jsonRecovery: parsed.jsonRecovery,
  };
}

export function buildStoryboardGroupingPrompt({ promptText, episode, storyboardPath, shots }) {
  return [
    promptText.trim(),
    "",
    "【当前任务】",
    `请为 ${episodeLabel(episode)} 的标准分镜生成视频分组。`,
    "",
    "【当前分镜文件】",
    storyboardPath,
    "",
    "【当前分镜清单 JSON】",
    JSON.stringify(
      {
        episode: episodeLabel(episode),
        shotCount: shots.length,
        shots,
      },
      null,
      2,
    ),
    "",
    "【输出硬约束】",
    "只输出一个纯 JSON 对象，不要输出 Markdown，不要输出解释文字。",
    "每个分组对象只能包含 group 和 reason；group 必须引用上方真实存在的 scene_number。",
    "必须覆盖全部分镜且每个分镜只能出现一次；每组总时长必须在 4 到 15 秒之间。",
  ].join("\n");
}

export function validateGroupingAgainstStoryboard(grouping, shots) {
  const shotMap = new Map(shots.map((shot) => [shot.scene_number, shot]));
  const seen = new Set();
  const errors = [];
  let totalDurationSeconds = 0;

  if (!isObject(grouping) || Array.isArray(grouping)) {
    return {
      ok: false,
      errors: ["分组结果必须是以组名为 key 的纯 JSON 对象"],
      totalDurationSeconds,
    };
  }

  for (const [groupKey, groupValue] of Object.entries(grouping)) {
    if (!isObject(groupValue)) {
      errors.push(`${groupKey} 必须是对象`);
      continue;
    }
    if (!Array.isArray(groupValue.group) || groupValue.group.length === 0) {
      errors.push(`${groupKey}.group 必须是非空数组`);
      continue;
    }
    if (typeof groupValue.reason !== "string" || !groupValue.reason.trim()) {
      errors.push(`${groupKey}.reason 必须是非空字符串`);
    }
    let groupDuration = 0;
    for (const shotId of groupValue.group) {
      const normalizedShotId = normalizeText(shotId);
      if (!shotMap.has(normalizedShotId)) {
        errors.push(`${groupKey} 引用了不存在的分镜: ${normalizedShotId}`);
        continue;
      }
      if (seen.has(normalizedShotId)) {
        errors.push(`${normalizedShotId} 被重复分组`);
        continue;
      }
      seen.add(normalizedShotId);
      groupDuration += shotMap.get(normalizedShotId).durationSeconds;
    }
    if (groupDuration < 4 || groupDuration > 15) {
      errors.push(
        `${groupKey} 总时长 ${formatDuration(groupDuration)} 秒，不在 4-15 秒范围内`,
      );
    }
    totalDurationSeconds += groupDuration;
  }

  for (const shot of shots) {
    if (!seen.has(shot.scene_number)) {
      errors.push(`${shot.scene_number} 未被纳入任何分组`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    totalDurationSeconds,
  };
}

function normalizeGroupingPayload(payload) {
  if (!isObject(payload) || Array.isArray(payload)) {
    throw new Error("分组任务没有返回 JSON 对象");
  }
  const grouping = {};
  for (const [key, value] of Object.entries(payload)) {
    if (!isObject(value)) {
      grouping[key] = value;
      continue;
    }
    grouping[key] = {
      group: Array.isArray(value.group)
        ? value.group.map((item) => normalizeText(item)).filter(Boolean)
        : value.group,
      reason: normalizeText(value.reason),
    };
  }
  return grouping;
}

function summarizeStoryboardShots(shots) {
  return shots.map((shot, index) => {
    const sceneNumber = sceneId(shot) || `SC${pad2(index + 1)}`;
    const durationSeconds = shotDurationSeconds(shot);
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new Error(`${sceneNumber} 缺少可用 duration/时长，不能可靠分组`);
    }
    return {
      scene_number: sceneNumber,
      durationSeconds,
      title: firstText(shot.scene_title, shot.title, shot.标题),
      category: firstText(shot.scene_type, shot.type, shot.镜头类型, shot.category),
      scene: firstText(shot.set, shot.scene, shot.scenes, shot.场景),
      characters: nameList(shot.characters ?? shot.character_list ?? shot.角色),
      props: nameList(shot.props ?? shot.prop_list ?? shot.道具),
      description: firstText(
        shot.scene_description,
        shot.video_description,
        shot.description,
        shot.画面描述,
      ),
      dialogue: firstText(shot.voice_content, shot.dialogue, shot.台词),
    };
  });
}

function storyboardSceneRecords(payload) {
  if (Array.isArray(payload)) return payload.flatMap(storyboardSceneRecords);
  if (!isObject(payload)) return [];
  if (Array.isArray(payload.scenes)) return payload.scenes;
  if (Array.isArray(payload.shots)) return payload.shots;
  if (Array.isArray(payload.chapters)) {
    return payload.chapters.flatMap(storyboardSceneRecords);
  }
  return [];
}

function sceneId(shot) {
  return firstText(
    shot?.scene_number,
    shot?.sceneNumber,
    shot?.shot_id,
    shot?.shotId,
    shot?.id,
    shot?.分镜编号,
  );
}

function shotDurationSeconds(shot) {
  return numberOrNull(
    shot?.duration ?? shot?.durationSeconds ?? shot?.duration_seconds ?? shot?.时长,
  );
}

function resolveRequestedEpisodes({ projectRoot, episode, episodes = [], allExisting = false }) {
  const requested = [];
  if (Number(episode) > 0) requested.push(Number(episode));
  if (Array.isArray(episodes)) requested.push(...episodes);
  if (requested.length) return uniqueEpisodeNumbers(requested);
  if (allExisting) return discoverStoryboardEpisodes(projectRoot);
  return [];
}

function resolveStoryboardPath(projectRoot, episode) {
  const candidates = [
    `分镜/storyboard-EP${pad2(episode)}.json`,
    `分镜/EP${pad2(episode)}.json`,
    `assets/script/voice_scenes_out_part${pad2(episode)}.json`,
    `assets/script/storyboard_part${pad2(episode)}.json`,
  ];
  const found = candidates.find((relativePath) =>
    existsSync(path.join(projectRoot, relativePath)),
  );
  if (!found) throw new Error(`未找到 ${episodeLabel(episode)} 的分镜 JSON`);
  return found;
}

function discoverStoryboardEpisodes(projectRoot) {
  const episodes = new Set([
    ...discoverEpisodesInDir(projectRoot, "分镜", [
      /^storyboard-EP0*(\d+)\.json$/i,
      /^EP0*(\d+)\.json$/i,
    ]),
    ...discoverEpisodesInDir(projectRoot, "assets/script", [
      /^voice_scenes_out_part0*(\d+)\.json$/i,
      /^storyboard_part0*(\d+)\.json$/i,
    ]),
  ]);
  return [...episodes].sort((left, right) => left - right);
}

function discoverEpisodesInDir(projectRoot, relativeDir, patterns) {
  const absoluteDir = path.join(projectRoot, relativeDir);
  if (!existsSync(absoluteDir)) return [];
  return readdirSync(absoluteDir).flatMap((fileName) => {
    for (const pattern of patterns) {
      const match = pattern.exec(fileName);
      if (match) return [Number.parseInt(match[1], 10)];
    }
    return [];
  });
}

function writeLegacyGroupingMirror(projectRoot, episode, grouping) {
  const relativePath = `.shotfun/runs/scene_groups/video_group_part${pad2(episode)}.json`;
  writeJson(projectRoot, relativePath, grouping);
  return relativePath;
}

function writeGroupingConfirmation(
  projectRoot,
  { episode, groupingPath, storyboardPath, groupCount, totalDurationSeconds, now, writeLegacy },
) {
  const relativePath = "视频片段/分组方案/分组确认记录.json";
  const payload = readJsonIfExists(path.join(projectRoot, relativePath)) || {
    schemaVersion: 1,
    episodes: {},
  };
  if (!isObject(payload.episodes)) payload.episodes = {};
  const label = episodeLabel(episode);
  payload.schemaVersion = payload.schemaVersion || 1;
  payload.updatedAt = now.toISOString();
  payload.episodes[label] = {
    status: "needs_confirmation",
    groupingPath,
    storyboardPath,
    groupCount,
    totalDurationSeconds,
    updatedAt: now.toISOString(),
    writer: "agent-skills/drama-gen/scripts/generate-storyboard-groups.mjs",
  };
  writeJson(projectRoot, relativePath, payload);
  if (writeLegacy) {
    writeJson(projectRoot, ".shotfun/runs/video_group_confirmation.json", payload);
  }
  return relativePath;
}

function readSkillPrompt(relativePath) {
  const absolutePath = path.join(SKILL_ROOT, relativePath);
  if (!existsSync(absolutePath)) {
    throw new Error(`Prompt file does not exist: ${relativePath}`);
  }
  return {
    relativePath,
    text: readFileSync(absolutePath, "utf8"),
  };
}

function writeJson(projectRoot, relativePath, payload) {
  const absolutePath = path.join(projectRoot, relativePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function readJsonIfExists(file) {
  if (!existsSync(file)) return null;
  try {
    return readJson(file);
  } catch {
    return null;
  }
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapper(items[index], index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return results;
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = "true";
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function parseEpisodeList(value) {
  return normalizeText(value)
    .split(/[,\s，、]+/)
    .flatMap((token) => episodeValuesFromToken(token))
    .filter((episode) => episode > 0);
}

function episodeValuesFromToken(value) {
  const token = normalizeText(value);
  if (!token) return [];
  const range = /^(?:EP)?0*(\d+)\s*[-~至]\s*(?:EP)?0*(\d+)$/i.exec(token);
  if (range) {
    const start = Number.parseInt(range[1], 10);
    const end = Number.parseInt(range[2], 10);
    const step = start <= end ? 1 : -1;
    const result = [];
    for (let episode = start; episode !== end + step; episode += step) {
      result.push(episode);
    }
    return result;
  }
  const match = /^(?:EP)?0*(\d+)$/i.exec(token);
  if (!match) throw new Error(`Invalid episode value: ${token}`);
  return [Number.parseInt(match[1], 10)];
}

function uniqueEpisodeNumbers(values) {
  const episodes = [];
  const seen = new Set();
  for (const value of values) {
    const episode = positiveInteger(value, 0);
    if (!episode) throw new Error(`Episode must be a positive number: ${value}`);
    if (seen.has(episode)) continue;
    seen.add(episode);
    episodes.push(episode);
  }
  return episodes;
}

function visibleGroupingPath(episode) {
  return `视频片段/分组方案/${episodeLabel(episode)} 视频分组方案.json`;
}

function episodeLabel(episode) {
  return `EP${pad2(episode)}`;
}

function pad2(value) {
  return String(Number.parseInt(value, 10)).padStart(2, "0");
}

function nameList(value) {
  if (Array.isArray(value)) return value.map(normalizeText).filter(Boolean);
  const textValue = normalizeText(value);
  if (!textValue || isNone(textValue)) return [];
  return textValue
    .split(/[、,，/；;]+/)
    .map(normalizeText)
    .filter(Boolean);
}

function firstText(...values) {
  for (const value of values) {
    if (Array.isArray(value)) {
      const joined = value.map(normalizeText).filter(Boolean).join("、");
      if (joined) return joined;
      continue;
    }
    const textValue = normalizeText(value);
    if (textValue && !isNone(textValue)) return textValue;
  }
  return "";
}

function numberOrNull(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const textValue = normalizeText(value);
  if (!textValue) return null;
  const match = /-?\d+(?:\.\d+)?/.exec(textValue);
  if (!match) return null;
  const parsed = Number.parseFloat(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function booleanArg(args, key) {
  const value = args[key];
  return value === true || value === "true" || value === "1" || value === "";
}

function isExplicitFalse(value) {
  return value === false || value === "false" || value === "0" || value === "no";
}

function requiredArg(args, key) {
  const value = args[key];
  if (!value) throw new Error(`Missing required --${key}`);
  return value;
}

function requiredValue(value, label) {
  if (!value) throw new Error(`Missing required ${label}`);
  return value;
}

function normalizeText(value) {
  return String(value ?? "").trim();
}

function isNone(value) {
  return ["无", "none", "null", "n/a", "na"].includes(
    normalizeText(value).toLowerCase(),
  );
}

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function formatDuration(value) {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function firstArg(args, key) {
  return args[key];
}
