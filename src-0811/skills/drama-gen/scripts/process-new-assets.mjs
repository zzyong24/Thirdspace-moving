#!/usr/bin/env node
// 媒措Moving运行适配副本：业务骨架保持作者原文，只替换网络与运行依赖。
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runChatTask as defaultRunChatTask } from "../../../engine/lib/relay-chat-task.mjs";
import {
  modelJsonErrorDetails,
  parseModelJsonResult,
} from "../../../engine/lib/xiaofan-model-json-result.js";
import {
  canonicalJson,
  validateProjectPromptJsonContracts,
} from "./validate-prompt-json-contracts.mjs";
import { writePromptOwnedJson } from "./write-prompt-owned-json.mjs";

export const PROCESS_NEW_ASSET_RUN_DIR = ".shotfun/runs/process_new_assets";
export const DEFAULT_CONCURRENCY = 4;

const SKILL_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const STORYBOARD_DIRS = ["分镜", "assets/script"];
const IGNORE_PATHS = [
  ".shotfun/runs/storyboard_missing_reference_ignores.json",
  "assets/script/storyboard_missing_reference_ignores.json",
];

export const KIND_CONFIG = {
  character: {
    label: "角色",
    outputKey: "characters",
    outputPath: "资产/角色/角色定义.json",
    legacyPaths: ["assets/script/step1_out.json"],
    promptFile: "prompts/添加角色提示词.txt",
    zhTaskCode: "character_design_new",
    enTaskCode: "llm_character_design_new_en",
    ignoreKeys: ["character", "characters"],
    storyboardValue: (shot) => nameList(shot.characters ?? shot.character_list),
  },
  scene: {
    label: "场景",
    outputKey: "scenes",
    outputPath: "资产/场景/场景定义.json",
    legacyPaths: ["assets/script/sets.json"],
    promptFile: "prompts/添加场景提示词.txt",
    zhTaskCode: "set_design",
    enTaskCode: "llm_set_design_en",
    ignoreKeys: ["scene", "scenes", "set", "sets"],
    storyboardValue: (shot) =>
      nameList([
        shot.set,
        shot.scene,
        shot.location,
        shot.scene_name,
        shot.set_name,
      ]),
  },
  prop: {
    label: "道具",
    outputKey: "props",
    outputPath: "资产/道具/道具定义.json",
    legacyPaths: ["assets/script/props.json"],
    promptFile: "prompts/添加道具提示词.txt",
    zhTaskCode: "prop_design",
    enTaskCode: "llm_prop_design_en",
    ignoreKeys: ["prop", "props"],
    storyboardValue: (shot) => nameList(shot.props ?? shot.prop_assets),
  },
};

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
  const result = await processNewAssets({
    projectRoot: requiredArg(args, "project-root"),
    projectCode: firstArg(args, "project-code"),
    kinds: firstArg(args, "kinds"),
    kind: firstArg(args, "kind"),
    episodes: firstArg(args, "episodes"),
    episode: firstArg(args, "episode"),
    names: valuesArg(args, "name"),
    userIntent: firstArg(args, "intent") || firstArg(args, "user-intent"),
    sourceFile: firstArg(args, "source-file"),
    scriptLanguage: firstArg(args, "script-language"),
    design: booleanArg(args, "design"),
    addOnly: booleanArg(args, "add-only"),
    force: booleanArg(args, "force"),
    allowRename: booleanArg(args, "allow-rename"),
    dryRun: booleanArg(args, "dry-run"),
    concurrency: positiveInteger(
      firstArg(args, "concurrency"),
      DEFAULT_CONCURRENCY,
    ),
    progress: !isExplicitFalse(args.progress),
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

export async function processNewAssets(options = {}, deps = {}) {
  const projectRoot = path.resolve(
    requiredValue(options.projectRoot, "projectRoot"),
  );
  const kinds = normalizeKinds(options.kinds || options.kind || "all");
  const names = normalizeNames(options.names || options.name);
  const episodes = normalizeEpisodes(options);
  const mode = resolveMode(options);
  const now = deps.now || options.now || new Date();
  const projectCode = options.projectCode || projectRoot;
  const runChatTask = deps.runChatTask || defaultRunChatTask;
  const scriptLanguage = normalizeScriptLanguage(
    options.scriptLanguage || readProjectScriptLanguage(projectRoot),
  );
  const projectConfig = readProjectConfig(projectRoot);
  const sourceFile = text(options.sourceFile);

  const candidates = scanNewAssetCandidates({
    projectRoot,
    kinds,
    episodes,
    names,
    sourceFile,
    includeIgnored: Boolean(options.includeIgnored),
  });

  if (mode === "scan") {
    return {
      ok: true,
      mode: "process-new-assets",
      action: "scan",
      projectRoot,
      requestedKinds: kinds,
      requestedEpisodes: episodes.map(episodeLabel),
      requestedNames: names,
      candidates,
    };
  }

  if (!candidates.length) {
    return {
      ok: true,
      mode: "process-new-assets",
      action: mode,
      projectRoot,
      requestedKinds: kinds,
      requestedEpisodes: episodes.map(episodeLabel),
      requestedNames: names,
      successes: [],
      skipped: [],
      failures: [],
      validation: null,
    };
  }

  const grouped = groupCandidatesByKind(candidates);
  const results = [];
  for (const kind of kinds.filter((item) => grouped[item]?.length)) {
    const config = KIND_CONFIG[kind];
    const result =
      mode === "add-only"
        ? addOnlyNewAssets({
            projectRoot,
            kind,
            candidates: grouped[kind],
            force: Boolean(options.force),
            now,
          })
        : await designNewAssets({
            projectRoot,
            projectCode,
            kind,
            candidates: grouped[kind],
            force: Boolean(options.force),
            allowRename: Boolean(options.allowRename),
            dryRun: Boolean(options.dryRun),
            concurrency: positiveInteger(
              options.concurrency,
              DEFAULT_CONCURRENCY,
            ),
            scriptLanguage,
            projectConfig,
            userIntent: text(options.userIntent),
            runChatTask,
            now,
          });
    results.push({ kind, label: config.label, ...result });
  }

  const failures = results.flatMap((item) =>
    (item.failures || []).map((failure) => ({ kind: item.kind, ...failure })),
  );
  let validation = null;
  if (!options.dryRun && failures.length === 0) {
    validation = validateProjectPromptJsonContracts(projectRoot, {
      requirePromptTrace: true,
    });
  }

  return {
    ok: failures.length === 0 && (!validation || validation.ok),
    mode: "process-new-assets",
    action: mode,
    projectRoot,
    projectCode,
    scriptLanguage,
    requestedKinds: kinds,
    requestedEpisodes: episodes.map(episodeLabel),
    requestedNames: names,
    candidates,
    successes: results.flatMap((item) =>
      (item.successes || []).map((success) => ({
        kind: item.kind,
        ...success,
      })),
    ),
    skipped: results.flatMap((item) =>
      (item.skipped || []).map((skipped) => ({ kind: item.kind, ...skipped })),
    ),
    failures,
    validation,
  };
}

export function scanNewAssetCandidates({
  projectRoot,
  kinds = ["character", "scene", "prop"],
  episodes = [],
  names = [],
  sourceFile = "",
  includeIgnored = false,
}) {
  const root = path.resolve(projectRoot);
  const normalizedKinds = normalizeKinds(kinds);
  const requestedNames = new Set(normalizeNames(names).map(normalizeKey));
  const ignoreMap = readMissingReferenceIgnoreMap(root);
  const storyboardFiles = discoverStoryboardFiles(root, episodes);
  const definitions = Object.fromEntries(
    normalizedKinds.map((kind) => [kind, readDefinitionIndex(root, kind)]),
  );
  const candidates = new Map();

  for (const storyboard of storyboardFiles) {
    const payload = readJson(path.join(root, storyboard.path));
    const shots = storyboardSceneRecords(payload);
    for (const shot of shots) {
      for (const kind of normalizedKinds) {
        const config = KIND_CONFIG[kind];
        for (const rawName of config.storyboardValue(shot)) {
          const name = text(rawName);
          if (!name) continue;
          if (requestedNames.size && !requestedNames.has(normalizeKey(name))) {
            continue;
          }
          const ignored = isIgnored(ignoreMap, kind, name);
          if (ignored && !includeIgnored) continue;
          const existing = definitions[kind].has(normalizeKey(name));
          if (existing) continue;
          const key = `${kind}:${normalizeKey(name)}`;
          const item =
            candidates.get(key) ||
            newCandidate({
              kind,
              name,
              ignored,
            });
          addCandidateOccurrence(item, {
            episode: storyboard.episode,
            storyboardPath: storyboard.path,
            shot,
          });
          candidates.set(key, item);
        }
      }
    }
  }

  if (sourceFile && requestedNames.size) {
    for (const kind of normalizedKinds) {
      const definitionIndex = definitions[kind];
      for (const name of names) {
        if (definitionIndex.has(normalizeKey(name)) && !includeIgnored)
          continue;
        const key = `${kind}:${normalizeKey(name)}`;
        if (!candidates.has(key)) {
          candidates.set(
            key,
            newCandidate({
              kind,
              name,
              ignored: isIgnored(ignoreMap, kind, name),
              sourcePaths: [normalizeProjectPath(root, sourceFile)],
            }),
          );
        }
      }
    }
  }

  return [...candidates.values()].sort(candidateSort);
}

async function designNewAssets({
  projectRoot,
  projectCode,
  kind,
  candidates,
  force,
  allowRename,
  dryRun,
  concurrency,
  scriptLanguage,
  projectConfig,
  userIntent,
  runChatTask,
  now,
}) {
  const config = KIND_CONFIG[kind];
  const existingPayload = readDefinitionPayload(projectRoot, kind);
  const existingRecords = assetRecords(existingPayload, config.outputKey);
  const prompt = readSkillPrompt(config.promptFile);
  const taskCode = resolveProcessNewAssetTaskCode({ kind, scriptLanguage });
  const limit = Math.max(1, positiveInteger(concurrency, DEFAULT_CONCURRENCY));

  const results = await mapLimit(candidates, limit, async (candidate) => {
    try {
      const content = buildAddAssetPrompt({
        promptText: prompt.text,
        kind,
        candidate,
        projectRoot,
        projectConfig,
        existingRecords,
        userIntent,
      });
      const response = await runChatTask({
        projectCode,
        taskCode,
        content,
        wait: true,
        dryRun,
        operation: `drama-process-new-${kind}`,
      });
      if (dryRun) {
        return {
          ok: true,
          candidate,
          dryRun: true,
          taskCode,
          request: response.request,
        };
      }
      const parsed = parseModelJsonResult(response.text, {
        projectRoot,
        operation: `process-new-asset-${kind}`,
        artifactKind: `${kind}-definition`,
        taskNo: response.taskNo || "",
        taskCode,
        sourcePath: candidate.sourcePaths.join(","),
        outputPath: config.outputPath,
        promptFile: config.promptFile,
        label: `${config.label}生成结果`,
        normalize: (payload) =>
          normalizeGeneratedAssetRecord({
            kind,
            assetName: candidate.name,
            payload,
            allowRename,
          }),
        validate: (record) => ({
          ok: Boolean(recordName(record)),
          errors: recordName(record)
            ? []
            : [`后端未返回有效${config.label}对象: ${candidate.name}`],
        }),
      });
      return {
        ok: true,
        candidate,
        record: parsed.payload,
        taskCode,
        taskNo: response.taskNo || "",
        jsonRecovery: parsed.jsonRecovery,
      };
    } catch (error) {
      return {
        ok: false,
        candidate,
        error: error?.message || String(error),
        ...modelJsonErrorDetails(error),
      };
    }
  });

  const failures = results.filter((item) => !item.ok).map(resultFailure);
  if (failures.length || dryRun) {
    return {
      successes: results.filter((item) => item.ok),
      skipped: [],
      failures,
    };
  }

  const merge = mergeGeneratedRecords({
    existingRecords,
    generated: results.map((item) => ({
      candidate: item.candidate,
      record: item.record,
      taskCode: item.taskCode,
      taskNo: item.taskNo,
    })),
    force,
  });

  if (merge.appended.length || merge.replaced.length) {
    const payload = { [config.outputKey]: merge.records };
    const writeResult = writePromptOwnedJson({
      projectRoot,
      outputPath: config.outputPath,
      promptFile: config.promptFile,
      payload,
      note: `Processed storyboard new ${kind} assets with process-new-assets.mjs`,
      now,
    });
    writeRunTrace(
      projectRoot,
      {
        schemaVersion: 1,
        kind,
        outputPath: config.outputPath,
        promptFile: config.promptFile,
        taskCode,
        generated: results.map((item) => ({
          name: item.candidate.name,
          taskNo: item.taskNo || "",
          storyboardShots: item.candidate.shots,
          jsonRecovery: item.jsonRecovery,
        })),
        appended: merge.appended.map((item) => item.name),
        replaced: merge.replaced.map((item) => item.name),
        skipped: merge.skipped,
        payloadSha256: sha256(canonicalJson(payload)),
        tracePath: writeResult.tracePath,
        wroteAt: now.toISOString(),
        writer: "agent-skills/drama-gen/scripts/process-new-assets.mjs",
      },
      now,
    );
  }

  const recoveryByName = new Map(
    results.flatMap((item) =>
      [item.candidate.name, recordName(item.record)]
        .map(normalizeKey)
        .filter(Boolean)
        .map((name) => [name, item.jsonRecovery]),
    ),
  );
  return {
    successes: merge.appended.map((item) => ({
      name: item.name,
      outputPath: config.outputPath,
      jsonRecovery: recoveryByName.get(normalizeKey(item.name)),
    })),
    skipped: merge.skipped,
    failures: [],
  };
}

function addOnlyNewAssets({ projectRoot, kind, candidates, force, now }) {
  const config = KIND_CONFIG[kind];
  const existingPayload = readDefinitionPayload(projectRoot, kind);
  const existingRecords = assetRecords(existingPayload, config.outputKey);
  const generated = candidates.map((candidate) => ({
    candidate,
    record: { name: candidate.name },
    taskCode: "",
    taskNo: "",
  }));
  const merge = mergeGeneratedRecords({ existingRecords, generated, force });

  if (merge.appended.length || merge.replaced.length) {
    const payload = { [config.outputKey]: merge.records };
    const writeResult = writePromptOwnedJson({
      projectRoot,
      outputPath: config.outputPath,
      promptFile: config.promptFile,
      payload,
      note: `Added storyboard new ${kind} assets without AI design by process-new-assets.mjs`,
      now,
    });
    writeRunTrace(
      projectRoot,
      {
        schemaVersion: 1,
        kind,
        outputPath: config.outputPath,
        promptFile: config.promptFile,
        action: "add-only",
        appended: merge.appended.map((item) => item.name),
        replaced: merge.replaced.map((item) => item.name),
        skipped: merge.skipped,
        payloadSha256: sha256(canonicalJson(payload)),
        tracePath: writeResult.tracePath,
        wroteAt: now.toISOString(),
        writer: "agent-skills/drama-gen/scripts/process-new-assets.mjs",
      },
      now,
    );
  }

  return {
    successes: merge.appended.map((item) => ({
      name: item.name,
      outputPath: config.outputPath,
    })),
    skipped: merge.skipped,
    failures: [],
  };
}

export function buildAddAssetPrompt({
  promptText,
  kind,
  candidate,
  projectRoot,
  projectConfig = {},
  existingRecords = [],
  userIntent = "",
}) {
  const config = KIND_CONFIG[kind];
  const scriptContexts = readCandidateScriptContexts(projectRoot, candidate);
  const storyboardRecords = candidate.occurrences.map((item) => ({
    episode: episodeLabel(item.episode),
    storyboardPath: item.storyboardPath,
    sceneNumber: item.sceneNumber,
    title: item.title,
    characters: item.characters,
    scene: item.scene,
    props: item.props,
    narrator: item.narrator,
    voiceContent: item.voiceContent,
    description: item.description,
  }));

  return [
    promptText.trim(),
    "",
    "【当前任务】",
    `请只为这个新增${config.label}生成一个符合提示词输出格式的 JSON 对象。`,
    "",
    "【新增资产类型】",
    config.label,
    "",
    "【新增资产名称】",
    candidate.name,
    "",
    "【用户意图】",
    userIntent || "处理分镜中已确认需要加入资产库的新资产。",
    "",
    "【项目视觉风格】",
    JSON.stringify(projectConfig.projectConfig || projectConfig || {}, null, 2),
    "",
    "【相关剧本原文】",
    scriptContexts.length
      ? scriptContexts
          .map((item) => `--- ${item.path} ---\n${item.text}`)
          .join("\n\n")
      : "未找到对应剧本分片，请仅根据分镜上下文和已有定义设计。",
    "",
    "【相关分镜记录】",
    JSON.stringify(storyboardRecords, null, 2),
    "",
    `【已有${config.label}定义】`,
    JSON.stringify(existingRecords, null, 2),
    "",
    "【输出要求】",
    `只返回新增${config.label}的 JSON 对象，不要返回数组、Markdown、解释文字或外层包装字段。`,
    `name 必须使用：${candidate.name}`,
  ].join("\n");
}

function normalizeGeneratedAssetRecord({
  kind,
  assetName,
  payload,
  allowRename,
}) {
  const config = KIND_CONFIG[kind];
  let record = null;
  if (isObject(payload) && Array.isArray(payload[config.outputKey])) {
    record =
      payload[config.outputKey].find(
        (item) => normalizeKey(recordName(item)) === normalizeKey(assetName),
      ) || payload[config.outputKey][0];
  } else if (Array.isArray(payload)) {
    record =
      payload.find(
        (item) => normalizeKey(recordName(item)) === normalizeKey(assetName),
      ) || payload[0];
  } else if (isObject(payload)) {
    record = payload;
  }
  if (!isObject(record)) {
    throw new Error(`后端未返回有效${config.label}对象: ${assetName}`);
  }
  const normalized = { ...record };
  if (!text(recordName(normalized)) || !allowRename) {
    normalized.name = assetName;
  }
  return normalized;
}

function mergeGeneratedRecords({ existingRecords, generated, force }) {
  const records = existingRecords.map((item) => ({ ...item }));
  const keyToIndex = new Map();
  records.forEach((record, index) => {
    for (const key of recordNameKeys(record)) {
      if (!keyToIndex.has(key)) keyToIndex.set(key, index);
    }
  });
  const appended = [];
  const replaced = [];
  const skipped = [];

  for (const item of generated) {
    const name = recordName(item.record) || item.candidate.name;
    const key = normalizeKey(name);
    const existingIndex = keyToIndex.get(key);
    if (existingIndex !== undefined && !force) {
      skipped.push({ name, reason: "already_exists" });
      continue;
    }
    if (existingIndex !== undefined && force) {
      records[existingIndex] = item.record;
      replaced.push({ name });
      continue;
    }
    records.push(item.record);
    const index = records.length - 1;
    for (const recordKey of recordNameKeys(item.record)) {
      keyToIndex.set(recordKey, index);
    }
    appended.push({ name });
  }

  return { records, appended, replaced, skipped };
}

function readDefinitionPayload(projectRoot, kind) {
  const config = KIND_CONFIG[kind];
  const candidates = [config.outputPath, ...config.legacyPaths];
  for (const relativePath of candidates) {
    const absolutePath = path.join(projectRoot, relativePath);
    if (existsSync(absolutePath))
      return normalizeDefinitionPayload(readJson(absolutePath), kind);
  }
  return { [config.outputKey]: [] };
}

function normalizeDefinitionPayload(payload, kind) {
  const config = KIND_CONFIG[kind];
  return { [config.outputKey]: assetRecords(payload, config.outputKey) };
}

function readDefinitionIndex(projectRoot, kind) {
  const payload = readDefinitionPayload(projectRoot, kind);
  const config = KIND_CONFIG[kind];
  const keys = new Set();
  for (const record of assetRecords(payload, config.outputKey)) {
    for (const key of recordNameKeys(record)) keys.add(key);
  }
  return keys;
}

function assetRecords(payload, outputKey) {
  if (Array.isArray(payload)) return payload.filter(isObject);
  if (!isObject(payload)) return [];
  for (const key of [
    outputKey,
    "items",
    "characters",
    "character_definitions",
    "characterDefinitions",
    "roles",
    "scenes",
    "sets",
    "props",
    "prop_assets",
  ]) {
    if (Array.isArray(payload[key])) return payload[key].filter(isObject);
  }
  return recordName(payload) ? [payload] : [];
}

function discoverStoryboardFiles(projectRoot, episodes = []) {
  const requested = new Set(episodes.map(Number).filter(Boolean));
  const files = [];
  for (const directory of STORYBOARD_DIRS) {
    const absoluteDir = path.join(projectRoot, directory);
    let entries = [];
    try {
      entries = readdirSync(absoluteDir);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      const episode = parseEpisodeNumber(entry);
      if (!episode) continue;
      if (requested.size && !requested.has(episode)) continue;
      const relativePath = normalizePath(path.join(directory, entry));
      files.push({
        episode,
        path: relativePath,
        canonical: directory === "分镜",
      });
    }
  }
  const seen = new Set();
  return files
    .sort((left, right) => {
      if (left.episode !== right.episode) return left.episode - right.episode;
      if (left.canonical !== right.canonical) return left.canonical ? -1 : 1;
      return left.path.localeCompare(right.path);
    })
    .filter((item) => {
      const key = episodeLabel(item.episode);
      if (seen.has(key) && !item.path.includes("storyboard-")) return false;
      seen.add(key);
      return true;
    });
}

function storyboardSceneRecords(payload) {
  if (Array.isArray(payload)) return payload.filter(isObject);
  if (!isObject(payload)) return [];
  if (Array.isArray(payload.scenes)) return payload.scenes.filter(isObject);
  if (Array.isArray(payload.shots)) return payload.shots.filter(isObject);
  if (Array.isArray(payload.chapters)) {
    return payload.chapters.flatMap((chapter) => {
      if (!isObject(chapter)) return [];
      return arrayValue(chapter.scenes ?? chapter.shots).filter(isObject);
    });
  }
  return [];
}

function newCandidate({ kind, name, ignored = false, sourcePaths = [] }) {
  return {
    kind,
    label: KIND_CONFIG[kind].label,
    name: text(name),
    status: ignored ? "ignored" : "missing",
    episodes: [],
    shots: [],
    occurrences: [],
    sourcePaths,
    shotCount: 0,
  };
}

function addCandidateOccurrence(candidate, { episode, storyboardPath, shot }) {
  const sceneNumber = shotId(shot);
  if (episode && !candidate.episodes.includes(episodeLabel(episode))) {
    candidate.episodes.push(episodeLabel(episode));
  }
  if (sceneNumber && !candidate.shots.includes(sceneNumber)) {
    candidate.shots.push(sceneNumber);
  }
  const sourcePath = normalizePath(storyboardPath);
  if (!candidate.sourcePaths.includes(sourcePath)) {
    candidate.sourcePaths.push(sourcePath);
  }
  candidate.occurrences.push({
    episode,
    storyboardPath,
    sceneNumber,
    title: text(shot.scene_title ?? shot.title),
    characters: nameList(shot.characters ?? shot.character_list),
    scene: text(
      shot.set ??
        shot.scene ??
        shot.location ??
        shot.scene_name ??
        shot.set_name,
    ),
    props: nameList(shot.props ?? shot.prop_assets),
    narrator: text(shot.narrator_instructions ?? shot.narrator ?? shot.speaker),
    voiceContent: text(shot.voice_content ?? shot.voiceContent),
    description: text(
      shot.scene_description ?? shot.description ?? shot.video_description,
    ),
  });
  candidate.shotCount = candidate.shots.length || candidate.occurrences.length;
}

function readCandidateScriptContexts(projectRoot, candidate) {
  const paths = new Set(
    candidate.sourcePaths.filter((item) => /^剧本\//.test(item)),
  );
  for (const episode of candidate.episodes) {
    const number = parseEpisodeNumber(episode);
    if (number) paths.add(`剧本/${episodeLabel(number)}.txt`);
  }
  const contexts = [];
  for (const relativePath of paths) {
    const absolutePath = path.join(projectRoot, relativePath);
    if (!existsSync(absolutePath)) continue;
    contexts.push({
      path: relativePath,
      text: readFileSync(absolutePath, "utf8"),
    });
  }
  return contexts;
}

function readMissingReferenceIgnoreMap(projectRoot) {
  const result = { character: new Set(), scene: new Set(), prop: new Set() };
  for (const relativePath of IGNORE_PATHS) {
    const absolutePath = path.join(projectRoot, relativePath);
    if (!existsSync(absolutePath)) continue;
    try {
      const payload = readJson(absolutePath);
      for (const [kind, config] of Object.entries(KIND_CONFIG)) {
        for (const key of config.ignoreKeys) {
          for (const name of arrayValue(payload?.[key])) {
            if (text(name)) result[kind].add(normalizeKey(name));
          }
        }
      }
    } catch {
      // Ignore malformed legacy ignore files; current definitions still decide missing status.
    }
  }
  return result;
}

function isIgnored(ignoreMap, kind, name) {
  return Boolean(ignoreMap[kind]?.has(normalizeKey(name)));
}

function readProjectConfig(projectRoot) {
  const configPath = path.join(projectRoot, ".shotfun/project.json");
  if (!existsSync(configPath)) return {};
  try {
    const payload = readJson(configPath);
    return isObject(payload) ? payload : {};
  } catch {
    return {};
  }
}

function readProjectScriptLanguage(projectRoot) {
  const config = readProjectConfig(projectRoot);
  return (
    text(config.projectConfig?.scriptLanguage) ||
    text(config.scriptLanguage) ||
    text(config.language) ||
    "zh"
  );
}

export function resolveProcessNewAssetTaskCode({ kind, scriptLanguage }) {
  const config = KIND_CONFIG[kind];
  if (!config) throw new Error(`Unsupported asset kind: ${kind}`);
  return normalizeScriptLanguage(scriptLanguage) === "en"
    ? config.enTaskCode
    : config.zhTaskCode;
}

function normalizeScriptLanguage(value) {
  const raw = text(value).toLowerCase();
  if (/英|english|en\b/.test(raw)) return "en";
  return "zh";
}

function resolveMode(options) {
  const design = Boolean(options.design);
  const addOnly = Boolean(options.addOnly);
  if (design && addOnly)
    throw new Error("Use only one of --design or --add-only");
  if (design) return "design";
  if (addOnly) return "add-only";
  return "scan";
}

function normalizeKinds(value) {
  const raw = Array.isArray(value) ? value : String(value || "all").split(",");
  const values = raw.map((item) => text(item)).filter(Boolean);
  const expanded = values.length ? values : ["all"];
  if (expanded.includes("all")) return ["character", "scene", "prop"];
  return expanded.map((item) => {
    const normalized = item.toLowerCase();
    if (
      ["character", "characters", "role", "roles", "角色"].includes(normalized)
    )
      return "character";
    if (["scene", "scenes", "set", "sets", "场景"].includes(normalized))
      return "scene";
    if (["prop", "props", "道具"].includes(normalized)) return "prop";
    throw new Error(`Unsupported asset kind: ${item}`);
  });
}

function normalizeNames(value) {
  const values = Array.isArray(value) ? value : [value];
  return values
    .flatMap((item) => String(item || "").split(","))
    .map((item) => text(item))
    .filter(Boolean);
}

function normalizeEpisodes(options = {}) {
  const values = [];
  if (options.episodes) values.push(...String(options.episodes).split(","));
  if (options.episode) values.push(options.episode);
  return values.map(parseEpisodeNumber).filter(Boolean);
}

function groupCandidatesByKind(candidates) {
  const grouped = {};
  for (const candidate of candidates) {
    grouped[candidate.kind] ||= [];
    grouped[candidate.kind].push(candidate);
  }
  return grouped;
}

function resultFailure(result) {
  return {
    name: result.candidate?.name || "",
    error: result.error || "unknown error",
    ...(result.errorCode ? { errorCode: result.errorCode } : {}),
    ...(result.jsonRecovery ? { jsonRecovery: result.jsonRecovery } : {}),
  };
}

function candidateSort(left, right) {
  if (left.kind !== right.kind) return left.kind.localeCompare(right.kind);
  const leftEpisode = parseEpisodeNumber(left.episodes[0]) || 9999;
  const rightEpisode = parseEpisodeNumber(right.episodes[0]) || 9999;
  if (leftEpisode !== rightEpisode) return leftEpisode - rightEpisode;
  return left.name.localeCompare(right.name);
}

function recordNameKeys(record) {
  return nameList([
    record?.name,
    record?.canonical_name,
    record?.character_name,
    record?.characterName,
    record?.role_name,
    record?.roleName,
    record?.prop_id,
    record?.id,
    ...(Array.isArray(record?.aliases) ? record.aliases : []),
  ]).map(normalizeKey);
}

function recordName(record) {
  return text(
    record?.name ??
      record?.canonical_name ??
      record?.character_name ??
      record?.characterName ??
      record?.role_name ??
      record?.roleName ??
      record?.prop_id ??
      record?.id,
  );
}

function shotId(shot) {
  return text(
    shot.scene_number ??
      shot.scene_id ??
      shot.shot_id ??
      shot.id ??
      shot.shotNumber ??
      shot.sceneNumber,
  );
}

function readSkillPrompt(promptFile) {
  const relativePath = normalizePath(promptFile);
  const absolutePath = path.join(SKILL_ROOT, relativePath);
  if (!existsSync(absolutePath))
    throw new Error(`Prompt file does not exist: ${relativePath}`);
  return {
    relativePath,
    text: readFileSync(absolutePath, "utf8"),
  };
}

function writeRunTrace(projectRoot, payload, now) {
  const tracePath = path.join(
    projectRoot,
    PROCESS_NEW_ASSET_RUN_DIR,
    `${compactTimestamp(now)}-${payload.kind}.json`,
  );
  mkdirSync(path.dirname(tracePath), { recursive: true });
  writeFileSync(tracePath, canonicalJson(payload), "utf8");
  return normalizePath(path.relative(projectRoot, tracePath));
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let index = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (index < items.length) {
        const current = index++;
        results[current] = await mapper(items[current], current);
      }
    },
  );
  await Promise.all(workers);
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
      pushArg(args, key, "true");
    } else {
      pushArg(args, key, next);
      index += 1;
    }
  }
  return args;
}

function pushArg(args, key, value) {
  if (args[key] === undefined) {
    args[key] = value;
  } else if (Array.isArray(args[key])) {
    args[key].push(value);
  } else {
    args[key] = [args[key], value];
  }
}

function valuesArg(args, key) {
  const value = args[key];
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function firstArg(args, key) {
  const value = args[key];
  return Array.isArray(value) ? value[0] : value;
}

function booleanArg(args, key) {
  const value = firstArg(args, key);
  return value === true || value === "true" || value === "1" || value === "";
}

function isExplicitFalse(value) {
  const actual = Array.isArray(value) ? value[0] : value;
  return actual === false || actual === "false" || actual === "0";
}

function requiredArg(args, key) {
  const value = firstArg(args, key);
  if (!value) throw new Error(`Missing required --${key}`);
  return value;
}

function requiredValue(value, label) {
  if (!value) throw new Error(`Missing required ${label}`);
  return value;
}

function positiveInteger(value, fallback) {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function parseEpisodeNumber(value) {
  const match = String(value || "").match(
    /EP\s*0*(\d{1,3})|(?:^|[^\d])0*(\d{1,3})(?:[^\d]|$)/i,
  );
  const number = Number.parseInt(match?.[1] || match?.[2] || "", 10);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function episodeLabel(value) {
  return `EP${String(Number(value) || 0).padStart(2, "0")}`;
}

function normalizeProjectPath(projectRoot, filePath) {
  return path.isAbsolute(filePath)
    ? normalizePath(path.relative(projectRoot, filePath))
    : normalizePath(filePath);
}

function normalizePath(value) {
  return String(value || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
}

function normalizeKey(value) {
  return text(value).replace(/\s+/g, "").toLowerCase();
}

function nameList(value) {
  return arrayValue(value)
    .flatMap((item) => {
      if (typeof item === "string") return item.split(/[、,，]/);
      if (isObject(item)) return [recordName(item)];
      return [];
    })
    .map((item) => text(item))
    .filter(Boolean);
}

function arrayValue(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null || value === "") return [];
  return [value];
}

function text(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sha256(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

function compactTimestamp(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}
