#!/usr/bin/env node
// 媒措Moving运行适配副本：业务骨架保持作者原文，只替换网络与运行依赖。
import { spawn } from "node:child_process";
import {
  copyFile,
  mkdir,
  writeFile,
} from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runtimeBinary } from "../../../engine/lib/runtime-binaries.mjs";

import { generateVideo as defaultGenerateVideo } from "../../../engine/lib/image-to-video-adapter.mjs";

const DEFAULT_CONCURRENCY = 50;
const DEFAULT_MODEL = "sd2.0-fast-720p";
const DEFAULT_TASK_CODE = "sd_reference_fast_transcode_role_id";
const ROLE_REFERENCE_VIDEO_DURATION_SECONDS = 4.5;
const VIDEO_SOURCE = "参考视频音色";
const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"];
const VIDEO_EXTENSION = ".mp4";
const AUDIO_EXTENSION = ".wav";
const CHARACTER_DEFINITION_PATHS = [
  "资产/角色/角色定义.json",
  "assets/script/step1_out.json",
  "assets/characters/character_definitions.json",
];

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
  if (args.help) {
    printUsage();
    return;
  }
  const projectRoot = path.resolve(requiredArg(args, "project-root"));
  const result = await generateCharacterReferenceVideos({
    projectRoot,
    characters: requestedCharacters(args),
    concurrency: positiveInteger(firstArg(args, "concurrency"), DEFAULT_CONCURRENCY),
    model: firstArg(args, "model") || DEFAULT_MODEL,
    taskCode: firstArg(args, "task-code") || DEFAULT_TASK_CODE,
    scriptLanguage: firstArg(args, "script-language") || firstArg(args, "scriptLanguage"),
    force: booleanArg(args, "force"),
    dryRun: booleanArg(args, "dry-run"),
    progress: true,
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

export async function generateCharacterReferenceVideos(options, deps = {}) {
  const projectRoot = path.resolve(requiredOption(options, "projectRoot"));
  const concurrency = positiveInteger(options.concurrency, DEFAULT_CONCURRENCY);
  const force = Boolean(options.force);
  const dryRun = Boolean(options.dryRun);
  const model = process.env.SHOTFUN_VIDEO_MODEL || options.model || DEFAULT_MODEL;
  const taskCode = options.taskCode || DEFAULT_TASK_CODE;
  const scriptLanguage = text(options.scriptLanguage) || readProjectScriptLanguage(projectRoot);
  const discovery = discoverCharacterReferenceVideoJobs({
    projectRoot,
    characters: options.characters,
    force,
    scriptLanguage,
  });
  const jobs = discovery.jobs;
  const actualConcurrency = Math.min(concurrency, jobs.length);

  if (options.progress && jobs.length > 1) {
    console.error(
      `Generating character reference videos concurrently: ${jobs.length} characters queued, concurrency cap ${concurrency}, starting ${actualConcurrency} workers.`,
    );
  }

  const results = await mapLimit(jobs, concurrency, async (job) => {
    try {
      const result = await runCharacterReferenceVideoJob(
        {
          projectRoot,
          job,
          model,
          taskCode,
          force,
          dryRun,
        },
        deps,
      );
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        character: job.character.name,
        mode: job.mode,
        error: error?.message || String(error),
      };
    }
  });

  const successes = results.filter((result) => result.ok);
  const failures = results.filter((result) => !result.ok);
  const mappingUpdates = successes
    .map((result) => result.voiceMapping)
    .filter(Boolean);
  let mappingPath = "";
  if (!dryRun && mappingUpdates.length) {
    mappingPath = await writeCharacterVoiceMapping(projectRoot, mappingUpdates);
  }

  return {
    ok: failures.length === 0 && discovery.blocked.length === 0,
    mode: "batch",
    characterCount: discovery.characters.length,
    queuedCount: jobs.length,
    requestedConcurrency: concurrency,
    actualConcurrency,
    dryRun,
    successes,
    failures,
    skipped: discovery.skipped,
    blocked: discovery.blocked,
    ...(mappingPath ? { mappingPath: toProjectRelative(projectRoot, mappingPath) } : {}),
  };
}

export function discoverCharacterReferenceVideoJobs({
  projectRoot,
  characters = [],
  force = false,
  scriptLanguage = "",
}) {
  const definitionResult = readCharacterDefinitions(projectRoot);
  const resolvedScriptLanguage = text(scriptLanguage) || readProjectScriptLanguage(projectRoot);
  const requestedKeys = normalizeRequestedCharacterKeys(characters);
  const skipped = [];
  const blocked = [];
  const jobs = [];
  const selectedCharacters = [];

  for (const requested of requestedKeys) {
    if (!definitionResult.characters.some((character) => character.key === requested.key)) {
      blocked.push({
        character: requested.name,
        reason: "角色定义中没有找到这个角色",
      });
    }
  }

  for (const character of definitionResult.characters) {
    if (requestedKeys.length && !requestedKeys.some((item) => item.key === character.key)) {
      continue;
    }
    selectedCharacters.push(character);
    const paths = characterReferencePaths(projectRoot, character.name);
    const existingVideo = existingFile(paths.videoPath);
    const existingAudio = existingFile(paths.audioPath);
    const hasVoiceMapping = characterHasReferenceVideoMapping(projectRoot, character.name);

    if (existingVideo && !force) {
      if (existingAudio && hasVoiceMapping) {
        skipped.push({
          character: character.name,
          reason: "角色参考视频、抽取音频和音色映射已存在",
          videoPath: toProjectRelative(projectRoot, paths.videoPath),
          audioPath: toProjectRelative(projectRoot, paths.audioPath),
        });
        continue;
      }
      jobs.push({
        mode: "repair-existing",
        character,
        videoPath: paths.videoPath,
        audioPath: paths.audioPath,
        prompt: buildCharacterReferenceVideoPrompt(character, 0, resolvedScriptLanguage),
        imageFiles: [],
        needsAudioExtraction: !existingAudio,
        needsMappingUpdate: !hasVoiceMapping,
      });
      continue;
    }

    if (!existingVideo && existingAudio && !force) {
      blocked.push({
        character: character.name,
        reason: "抽取音频已存在但参考视频缺失；为避免绑定到不匹配的视频，请先确认替换或使用 --force",
        audioPath: toProjectRelative(projectRoot, paths.audioPath),
      });
      continue;
    }

    const imageFiles = findCharacterReferenceImages(projectRoot, character.record, character.name);
    if (!imageFiles.length) {
      blocked.push({
        character: character.name,
        reason: "缺少角色主图/参考图或三视图，不能从纯文本生成角色参考视频",
      });
      continue;
    }

    jobs.push({
      mode: "generate",
      character,
      videoPath: paths.videoPath,
      audioPath: paths.audioPath,
      prompt: buildCharacterReferenceVideoPrompt(character, imageFiles.length, resolvedScriptLanguage),
      imageFiles,
      needsAudioExtraction: true,
      needsMappingUpdate: true,
    });
  }

  return {
    definitionPath: definitionResult.definitionPath,
    characters: selectedCharacters,
    jobs,
    skipped,
    blocked,
  };
}

async function runCharacterReferenceVideoJob(
  { projectRoot, job, model, taskCode, force, dryRun },
  deps,
) {
  const generateVideo = deps.generateVideo || defaultGenerateVideo;
  const extractAudio = deps.extractAudio || extractAudioWithFfmpeg;
  const videoRelativePath = toProjectRelative(projectRoot, job.videoPath);
  const audioRelativePath = toProjectRelative(projectRoot, job.audioPath);

  if (dryRun) {
    return {
      character: job.character.name,
      mode: job.mode,
      videoPath: videoRelativePath,
      audioPath: audioRelativePath,
      imageFiles: job.imageFiles.map((file) => toProjectRelative(projectRoot, file)),
      prompt: job.prompt,
      videoOptions:
        job.mode === "generate"
          ? buildVideoOptions({ projectRoot, job, model, taskCode, dryRun: true })
          : undefined,
      voiceMapping: {
        character: job.character.name,
        videoPath: videoRelativePath,
        audioPath: audioRelativePath,
      },
    };
  }

  await mkdir(path.dirname(job.videoPath), { recursive: true });
  await mkdir(path.dirname(job.audioPath), { recursive: true });

  let taskNo = "";
  if (job.mode === "generate") {
    const result = await generateVideo(
      buildVideoOptions({ projectRoot, job, model, taskCode, dryRun: false }),
    );
    taskNo = result?.taskNo || "";
    await saveGeneratedVideoArtifact({
      result,
      targetPath: job.videoPath,
      force,
    });
  }

  if (job.needsAudioExtraction || !existsSync(job.audioPath) || force) {
    await extractAudio(job.videoPath, job.audioPath, { force });
  }

  return {
    character: job.character.name,
    mode: job.mode,
    taskNo,
    videoPath: videoRelativePath,
    audioPath: audioRelativePath,
    imageFiles: job.imageFiles.map((file) => toProjectRelative(projectRoot, file)),
    voiceMapping: {
      character: job.character.name,
      videoPath: videoRelativePath,
      audioPath: audioRelativePath,
    },
  };
}

function buildVideoOptions({ projectRoot, job, model, taskCode, dryRun }) {
  return {
    projectCode: projectRoot,
    model,
    taskCode,
    assetMode: "asset",
    assetCacheDir: projectRoot,
    durationSeconds: ROLE_REFERENCE_VIDEO_DURATION_SECONDS,
    aspectRatio: "16:9",
    generateAudio: true,
    wait: true,
    dryRun,
    prompt: job.prompt,
    imageFiles: job.imageFiles,
  };
}

async function saveGeneratedVideoArtifact({ result, targetPath, force }) {
  const source = firstVideoArtifact(result);
  if (!source.localPath && !source.url) {
    throw new Error("视频生成结果中没有找到可下载的 video artifact");
  }
  if (existsSync(targetPath) && !force) {
    throw new Error(`目标参考视频已存在，避免覆盖：${targetPath}`);
  }
  if (source.localPath) {
    const sourcePath = path.resolve(source.localPath);
    if (sourcePath !== path.resolve(targetPath)) {
      await copyFile(sourcePath, targetPath);
    }
    return;
  }
  await downloadFile(source.url, targetPath);
}

function firstVideoArtifact(result = {}) {
  const artifacts = [
    ...(Array.isArray(result.artifacts) ? result.artifacts : []),
    ...(Array.isArray(result.userArtifacts) ? result.userArtifacts : []),
  ];
  for (const artifact of artifacts) {
    const kind = String(artifact?.kind || "").toLowerCase();
    const localPath = artifact?.localPath || artifact?.path;
    const url = artifact?.url;
    if (kind === "video" && (localPath || url)) return { localPath, url };
  }
  const localFiles = Array.isArray(result.localFiles) ? result.localFiles : [];
  for (const file of localFiles) {
    const kind = String(file?.kind || "").toLowerCase();
    const localPath = file?.path || file?.localPath;
    if (kind === "video" && localPath) return { localPath };
  }
  const resultUrls = Array.isArray(result.resultUrls) ? result.resultUrls : [];
  if (resultUrls.length) return { url: resultUrls[0] };
  return {};
}

async function extractAudioWithFfmpeg(videoPath, audioPath, { force = false } = {}) {
  if (existsSync(audioPath) && !force) {
    return { audioPath, skipped: true };
  }
  await mkdir(path.dirname(audioPath), { recursive: true });
  const args = [
    "-y",
    "-i",
    videoPath,
    "-vn",
    "-acodec",
    "pcm_s16le",
    "-ar",
    "48000",
    "-ac",
    "1",
    audioPath,
  ];
  await runProcess(runtimeBinary("ffmpeg"), args);
  return { audioPath };
}

async function writeCharacterVoiceMapping(projectRoot, updates) {
  const mappingPath = path.join(
    projectRoot,
    "资产",
    "角色",
    "音色",
    "character_voice_mapping.json",
  );
  await mkdir(path.dirname(mappingPath), { recursive: true });
  const current = readJsonIfExists(mappingPath) || {};
  const mapping =
    current.character_voice_mapping && typeof current.character_voice_mapping === "object"
      ? current.character_voice_mapping
      : {};

  for (const update of updates) {
    mapping[update.character] = {
      ...(mapping[update.character] || {}),
      voice_source: VIDEO_SOURCE,
      video_path: update.videoPath,
      audio_path: update.audioPath,
      updated_at: new Date().toISOString(),
    };
  }

  await writeJson(mappingPath, {
    ...current,
    character_voice_mapping: mapping,
  });
  return mappingPath;
}

function readCharacterDefinitions(projectRoot) {
  const definitionPath = firstExistingPath(
    CHARACTER_DEFINITION_PATHS.map((file) => path.join(projectRoot, file)),
  );
  if (!definitionPath) {
    throw new Error("没有找到角色定义文件：资产/角色/角色定义.json");
  }
  const data = readJson(definitionPath);
  const records = extractCharacterRecords(data);
  const characters = [];
  const seen = new Set();
  for (const record of records) {
    const name = characterName(record);
    if (!name) continue;
    const key = normalizeKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    characters.push({
      name,
      key,
      record,
      description: characterDescription(record),
    });
  }
  return { definitionPath, characters };
}

function extractCharacterRecords(data) {
  if (Array.isArray(data)) return data.filter(isObject);
  if (!isObject(data)) return [];
  const arrayKeys = [
    "characters",
    "character_list",
    "roles",
    "role_list",
    "main_characters",
    "supporting_characters",
  ];
  for (const key of arrayKeys) {
    if (Array.isArray(data[key])) return data[key].filter(isObject);
  }
  if (isObject(data.characters)) return Object.values(data.characters).filter(isObject);
  const objectValues = Object.values(data).filter(isObject);
  if (objectValues.length && objectValues.some((value) => characterName(value))) {
    return objectValues;
  }
  return [];
}

function findCharacterReferenceImages(projectRoot, record, name) {
  const mainCandidates = [
    ...recordPathCandidates(projectRoot, record, [
      "imagePath",
      "image_path",
      "assetPath",
      "asset_path",
      "mainImagePath",
      "main_image_path",
      "referenceImagePath",
      "reference_image_path",
      "portraitPath",
      "portrait_path",
    ]),
    ...imageNameCandidates(projectRoot, "资产/角色", name, [
      "",
      "_主参考",
      "_参考图",
      "_main",
      "_portrait",
    ]),
    ...imageNameCandidates(projectRoot, path.join("资产/角色", safeFileName(name)), name, [
      "",
      "_主参考",
      "_参考图",
      "_main",
      "_portrait",
    ]),
    ...imageNameCandidates(projectRoot, "assets/characters", name, [
      "",
      "_main",
      "_portrait",
    ]),
  ];
  const multiviewCandidates = [
    ...recordPathCandidates(projectRoot, record, [
      "threeViewPath",
      "three_view_path",
      "turnaroundPath",
      "turnaround_path",
      "multiViewPath",
      "multi_view_path",
    ]),
    ...imageNameCandidates(projectRoot, "资产/角色/多视图", name, [
      "",
      "_多视图",
      "_三视图",
      "_turnaround",
      "_three_view",
    ]),
    ...imageNameCandidates(
      projectRoot,
      path.join("资产/角色", safeFileName(name), "多视图"),
      name,
      ["", "_多视图", "_三视图", "_turnaround", "_three_view"],
    ),
    ...imageNameCandidates(projectRoot, "assets/characters/multi-view", name, [
      "",
      "_three_view",
      "_turnaround",
    ]),
  ];
  return uniquePaths([
    firstExistingPath(multiviewCandidates),
    firstExistingPath(mainCandidates),
  ].filter(Boolean));
}

function imageNameCandidates(projectRoot, relativeDir, name, suffixes) {
  const bases = unique([name, safeFileName(name)]).filter(Boolean);
  const candidates = [];
  for (const base of bases) {
    for (const suffix of suffixes) {
      for (const extension of IMAGE_EXTENSIONS) {
        candidates.push(path.join(projectRoot, relativeDir, `${base}${suffix}${extension}`));
      }
    }
  }
  return candidates;
}

function recordPathCandidates(projectRoot, record, fields) {
  return fields
    .flatMap((field) => {
      const value = record?.[field];
      if (Array.isArray(value)) return value;
      return value ? [value] : [];
    })
    .map((value) => resolveProjectFile(projectRoot, value))
    .filter(Boolean);
}

function characterReferencePaths(projectRoot, name) {
  const baseName = safeFileName(name);
  return {
    videoPath: path.join(
      projectRoot,
      "资产",
      "角色",
      "视频参考",
      `${baseName}${VIDEO_EXTENSION}`,
    ),
    audioPath: path.join(
      projectRoot,
      "资产",
      "角色",
      "音色",
      `${baseName}_from_ref_video${AUDIO_EXTENSION}`,
    ),
  };
}

function characterHasReferenceVideoMapping(projectRoot, name) {
  const mappingPath = path.join(
    projectRoot,
    "资产",
    "角色",
    "音色",
    "character_voice_mapping.json",
  );
  const data = readJsonIfExists(mappingPath);
  const mapping = data?.character_voice_mapping || data;
  const entry = mapping?.[name];
  return entry?.voice_source === VIDEO_SOURCE && Boolean(entry?.audio_path || entry?.audioPath);
}

function buildRoleReferenceVoiceLine(roleName, scriptLanguage, fallbackText) {
  const normalizedRoleName = text(roleName) || "这个角色";
  const normalizedLanguage = text(scriptLanguage).toLowerCase();
  if (!normalizedLanguage && !inferChinese(fallbackText)) {
    return `I am ${normalizedRoleName}.`;
  }
  if (
    text(scriptLanguage).includes("英文") ||
    text(scriptLanguage).includes("英语") ||
    normalizedLanguage.includes("english") ||
    ["en", "en-us", "en_us", "en-gb", "en_gb"].includes(normalizedLanguage)
  ) {
    return `I am ${normalizedRoleName}.`;
  }
  return `我是${normalizedRoleName}。`;
}

function buildCharacterReferenceVideoPrompt(character, imageCount = 1, scriptLanguage = "") {
  const voiceLine = buildRoleReferenceVoiceLine(
    character.name,
    scriptLanguage,
    character.description,
  );
  const description = text(character.record?.description) || text(character.description);
  const descriptionClause = description
    ? `角色描述参考 step1_out 中该角色的 description：${description}。`
    : "";
  if (isNonHumanShape(character.record)) {
    return (
      "不要生成字幕，不要增加背景音乐，不要生成音效。" +
      "保持全景镜头开场，完整展现图片1描述的非人形角色的全貌。" +
      descriptionClause +
      `让这个非人形角色一开始就持续、清晰、反复念着台词“${voiceLine}”，` +
      "如果它有嘴，张嘴说话，口型符合台词内容。如果没有嘴就只出声音即可。" +
      "这个非人形角色开场时面向画左，随后转为正对画面；当这个非人角色正对画面时，镜头缓慢推进，对准并突出细节，形成特写；之后非人角色在原地继续转，面向画右；再从特写平滑拉远到全景，完整展现非人角色的背影，最后转到背对镜头。整体动作要自然连贯，镜头运动平稳。"
    );
  }
  const imageText =
    imageCount >= 2
      ? "完整展现图片1和图片2中同一人物的五官和全身，人物身份保持一致。"
      : "完整展现图片1中人物的五官和全身。";
  return (
    "不要生成字幕，不要增加背景音乐，不要生成音效。" +
    `保持全景镜头开场，${imageText}` +
    descriptionClause +
    `人物从一开始就持续、清晰、反复念着台词“${voiceLine}”，张嘴说话，口型符合台词内容。` +
    "人物在原匀速踏步，开场时人物面向画左，随后转为正对画面；当人物正对画面时，镜头缓慢推进，对准并突出五官细节，形成五官特写；之后人物继续保持匀速踏步，在原地继续转向面向画右；再从五官特写平滑拉远到全景，完整展现人物的全身背影，最后转到背对镜头。整体动作要自然连贯，镜头运动平稳。"
  );
}

function characterDescription(record) {
  const fields = [
    "description",
    "appearance",
    "background",
    "personality",
    "full_body_front",
    "full_body_back",
    "full_body_side",
    "clothing",
    "costume",
  ];
  return fields
    .map((field) => text(record?.[field]))
    .filter(Boolean)
    .join("\n");
}

function characterName(record) {
  return text(
    record?.name ??
      record?.character_name ??
      record?.characterName ??
      record?.role_name ??
      record?.roleName ??
      record?.["角色名"] ??
      record?.id,
  );
}

function normalizeRequestedCharacterKeys(characters = []) {
  return unique(
    characters
      .flatMap((value) => splitList(value))
      .map((name) => text(name))
      .filter(Boolean),
  ).map((name) => ({ name, key: normalizeKey(name) }));
}

async function downloadFile(url, destination) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`下载生成视频失败：${response.status} ${response.statusText}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(destination, bytes);
}

async function runProcess(command, args) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${command} exited with ${code}: ${stderr.trim()}`));
    });
  });
}

async function mapLimit(items, limit, mapper) {
  const normalizedLimit = Math.max(1, positiveInteger(limit, DEFAULT_CONCURRENCY));
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const current = next;
      next += 1;
      results[current] = await mapper(items[current], current);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(normalizedLimit, items.length) || 1 }, worker),
  );
  return results;
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg === "--force") args.force = ["1"];
    else if (arg === "--dry-run") args["dry-run"] = ["1"];
    else if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`${arg} requires a value`);
      }
      index += 1;
      args[key] ||= [];
      args[key].push(value);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

function requestedCharacters(args) {
  return [
    ...allArgs(args, "character"),
    ...allArgs(args, "characters").flatMap((value) => splitList(value)),
  ];
}

function splitList(value) {
  return String(value || "")
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function printUsage() {
  console.log(`Generate drama character reference videos concurrently.

Usage:
  node agent-skills/drama-gen/scripts/generate-character-reference-videos.mjs --project-root <project> [options]

Options:
  --character <name>      Queue one character; repeatable.
  --characters <list>     Comma/newline separated character names.
  --concurrency <n>       Maximum concurrent video tasks. Default: 50.
  --model <model>         Video model key. Default: sd2.0-fast-720p.
  --task-code <task>      ShotFun task code. Default: sd_reference_fast_transcode_role_id.
  --script-language <lang> Project script language override, e.g. 中文 or English.
  --force                 Replace existing character reference video/audio.
  --dry-run               Print planned jobs without submitting ShotFun tasks.
`);
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function readJsonIfExists(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return readJson(filePath);
  } catch {
    return null;
  }
}

function readProjectScriptLanguage(projectRoot) {
  const candidates = [
    path.join(projectRoot, ".shotfun", "project.json"),
    path.join(projectRoot, ".shotfun", "project_config.json"),
    path.join(projectRoot, "project_config.json"),
  ];
  for (const candidate of candidates) {
    const payload = readJsonIfExists(candidate);
    const config = isObject(payload?.projectConfig)
      ? payload.projectConfig
      : isObject(payload?.project_config)
        ? payload.project_config
        : payload;
    const scriptLanguage = text(config?.scriptLanguage ?? config?.script_language);
    if (scriptLanguage) return scriptLanguage;
  }
  return "";
}

async function writeJson(filePath, value) {
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function firstExistingPath(candidates) {
  return candidates.find((candidate) => candidate && existsSync(candidate)) || "";
}

function existingFile(filePath) {
  return filePath && existsSync(filePath) ? filePath : "";
}

function resolveProjectFile(projectRoot, value) {
  const input = text(value);
  if (!input || /^https?:\/\//i.test(input) || input.startsWith("Asset://")) return "";
  return path.isAbsolute(input) ? path.resolve(input) : path.resolve(projectRoot, input);
}

function toProjectRelative(projectRoot, filePath) {
  return normalizePath(path.relative(projectRoot, filePath));
}

function normalizePath(value) {
  return String(value || "").replaceAll(path.sep, "/");
}

function uniquePaths(paths) {
  return unique(paths.map((item) => path.resolve(item)));
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function safeFileName(value) {
  return text(value)
    .normalize("NFKC")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeKey(value) {
  return text(value).normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

function isFalseLike(value) {
  const normalized = text(value).toLowerCase();
  return (
    value === false ||
    normalized === "false" ||
    normalized === "0" ||
    normalized === "否" ||
    normalized === "非人形"
  );
}

function isNonHumanShape(item) {
  return isFalseLike(item?.is_human_shape) || isFalseLike(item?.isHumanShape);
}

function inferChinese(value) {
  return /[\u4e00-\u9fff]/.test(String(value || ""));
}

function text(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function allArgs(args, key) {
  return Array.isArray(args[key]) ? args[key] : [];
}

function firstArg(args, key) {
  return allArgs(args, key)[0];
}

function booleanArg(args, key) {
  const value = firstArg(args, key);
  return value === "1" || value === "true" || value === true;
}

function requiredArg(args, key) {
  const value = firstArg(args, key);
  if (!value) throw new Error(`Missing --${key}`);
  return value;
}

function requiredOption(options, key) {
  const value = options?.[key];
  if (!value) throw new Error(`Missing option ${key}`);
  return value;
}

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
