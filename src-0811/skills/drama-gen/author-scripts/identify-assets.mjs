#!/usr/bin/env node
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

import { runChatTask as defaultRunChatTask } from "../../shotfun-core/scripts/services/chat-task-service.js";
import {
  atomicWriteJson,
  modelJsonErrorDetails,
  parseModelJsonResult,
} from "../../shotfun-core/scripts/core/model-json-result.js";
import {
  canonicalJson,
  hashPromptJsonPayload,
} from "./validate-prompt-json-contracts.mjs";

export const ASSET_IDENTIFY_TASK_CODES = {
  zh: {
    character: "character_design_new",
    scene: "set_design",
    prop: "prop_design",
  },
  en: {
    character: "llm_character_design_new_en",
    scene: "llm_set_design_en",
    prop: "llm_prop_design_en",
  },
};

export const ASSET_IDENTIFICATION_RUN_DIR =
  ".shotfun/runs/asset_identification";

const KINDS = ["character", "scene", "prop"];
const SOURCE_SCRIPT_DIR = "剧本/原剧本";
const SCRIPT_DIR = "剧本";
const LEGACY_SOURCE_SCRIPT_DIR = "assets/source_scripts";
const LEGACY_PRE_CLIPPED_DIR = "assets/pre_clipped";
const STORYBOARD_DIR = "分镜";
const LEGACY_STORYBOARD_DIR = "assets/script";

const KIND_CONFIG = {
  character: {
    label: "角色",
    outputPath: "资产/角色/角色定义.json",
    legacyPaths: ["assets/script/step1_out.json"],
    outputKey: "characters",
    responseKeys: ["characters"],
    fallbackKeys: ["角色", "roles"],
  },
  scene: {
    label: "场景",
    outputPath: "资产/场景/场景定义.json",
    legacyPaths: ["assets/script/sets.json"],
    outputKey: "scenes",
    responseKeys: ["scenes", "sets"],
    fallbackKeys: ["场景", "sets"],
  },
  prop: {
    label: "道具",
    outputPath: "资产/道具/道具定义.json",
    legacyPaths: ["assets/script/props.json"],
    outputKey: "props",
    responseKeys: ["props", "prop_assets"],
    fallbackKeys: ["道具", "prop_assets"],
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
  const result = await identifyDramaAssets({
    projectRoot: requiredArg(args, "project-root"),
    projectCode: firstArg(args, "project-code"),
    kind: firstArg(args, "kind") || firstArg(args, "asset-kind") || "all",
    kinds: firstArg(args, "kinds"),
    sourceFile: firstArg(args, "source-file"),
    scriptLanguage: firstArg(args, "script-language"),
    preserveExisting:
      booleanArg(args, "replace") || booleanArg(args, "no-preserve")
        ? false
        : !isExplicitFalse(args["preserve-existing"]),
    dryRun: booleanArg(args, "dry-run"),
    progress: !isExplicitFalse(args.progress),
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.failures?.length) process.exitCode = 1;
}

export async function identifyDramaAssets(options = {}, deps = {}) {
  const projectRoot = path.resolve(
    requiredValue(options.projectRoot, "projectRoot"),
  );
  const kinds = normalizeKinds(options.kinds || options.kind || "all");
  const source = discoverAssetIdentificationSource({
    projectRoot,
    sourceFile: options.sourceFile,
  });
  const scriptLanguage = normalizeScriptLanguage(
    options.scriptLanguage || readProjectScriptLanguage(projectRoot),
  );
  const projectCode = options.projectCode || projectRoot;
  const preserveExisting = options.preserveExisting !== false;
  const runChatTask = deps.runChatTask || defaultRunChatTask;

  if (options.progress !== false) {
    console.error(
      `Identifying ${kinds.join(", ")} assets with backend task codes from ${source.sourcePaths.length} source file(s).`,
    );
  }

  const results = await Promise.all(
    kinds.map(async (kind) => {
      try {
        const result = await runAssetIdentificationJob({
          projectRoot,
          projectCode,
          kind,
          source,
          scriptLanguage,
          preserveExisting,
          dryRun: Boolean(options.dryRun),
          runChatTask,
          now: deps.now || options.now || new Date(),
        });
        return { ok: true, ...result };
      } catch (error) {
        return {
          ok: false,
          kind,
          taskCode: resolveAssetIdentifyTaskCode({ kind, scriptLanguage }),
          error: error?.message || String(error),
          ...modelJsonErrorDetails(error),
        };
      }
    }),
  );

  return {
    ok: results.every((result) => result.ok),
    mode: "asset-identification",
    projectRoot,
    projectCode,
    scriptLanguage,
    preserveExisting,
    sourceKind: source.sourceKind,
    sourcePaths: source.sourcePaths,
    sourceSha256: source.sourceSha256,
    requestedKinds: kinds,
    successes: results.filter((result) => result.ok),
    failures: results.filter((result) => !result.ok),
  };
}

async function runAssetIdentificationJob({
  projectRoot,
  projectCode,
  kind,
  source,
  scriptLanguage,
  preserveExisting,
  dryRun,
  runChatTask,
  now,
}) {
  const config = KIND_CONFIG[kind];
  const taskCode = resolveAssetIdentifyTaskCode({ kind, scriptLanguage });
  const response = await runChatTask({
    projectCode,
    taskCode,
    content: source.content,
    wait: true,
    dryRun,
    operation: `drama-identify-${kind}`,
  });

  if (dryRun) {
    return {
      kind,
      taskCode,
      outputPath: config.outputPath,
      sourcePaths: source.sourcePaths,
      sourceSha256: source.sourceSha256,
      request: response.request,
    };
  }

  const responseText = normalizeText(response.text);
  if (!responseText) {
    throw new Error(`${config.label}识别任务成功但未返回有效文本`);
  }

  const existing = readCurrentAssetRecords(projectRoot, kind);
  const parsed = parseModelJsonResult(responseText, {
    projectRoot,
    operation: `asset-identification-${kind}`,
    artifactKind: `${kind}-definitions`,
    taskNo: response.taskNo || "",
    taskCode,
    sourcePath: source.sourcePaths.join(","),
    outputPath: config.outputPath,
    label: `${config.label}识别任务返回`,
    normalize: (payload) => normalizeGeneratedRecords(kind, payload),
    validate: (records) => ({
      ok:
        records.length > 0 || (preserveExisting && existing.records.length > 0),
      errors:
        records.length > 0 || (preserveExisting && existing.records.length > 0)
          ? []
          : [`后端未返回有效${config.label}列表`],
    }),
  });
  const generatedRecords = parsed.payload;

  const merge = mergeAssetRecords({
    kind,
    existingRecords: existing.records,
    generatedRecords,
    preserveExisting,
  });
  const payload = { [config.outputKey]: merge.records };

  const outputAbsolutePath = path.join(projectRoot, config.outputPath);
  atomicWriteJson(outputAbsolutePath, payload);

  const tracePath = writeAssetIdentificationSidecar(projectRoot, {
    schemaVersion: 1,
    kind,
    outputPath: config.outputPath,
    taskCode,
    taskNo: response.taskNo || "",
    sourceKind: source.sourceKind,
    sourcePaths: source.sourcePaths,
    sourceSha256: source.sourceSha256,
    responseSha256: sha256(responseText),
    payloadSha256: hashPromptJsonPayload(payload),
    preserveExisting,
    existingSourcePath: existing.sourcePath,
    generatedCount: generatedRecords.length,
    preservedCount: merge.preservedCount,
    appendedCount: merge.appended.length,
    skippedCount: merge.skipped.length,
    jsonRecovery: parsed.jsonRecovery,
    wroteAt: now.toISOString(),
    writer: "agent-skills/drama-gen/scripts/identify-assets.mjs",
  });

  return {
    kind,
    taskCode,
    taskNo: response.taskNo || "",
    outputPath: config.outputPath,
    tracePath,
    sourcePaths: source.sourcePaths,
    generatedCount: generatedRecords.length,
    preservedCount: merge.preservedCount,
    appendedCount: merge.appended.length,
    skippedCount: merge.skipped.length,
    appended: merge.appended,
    skipped: merge.skipped,
    totalCount: merge.records.length,
    jsonRecovery: parsed.jsonRecovery,
  };
}

export function discoverAssetIdentificationSource({
  projectRoot,
  sourceFile = "",
}) {
  const root = path.resolve(projectRoot);
  if (normalizeText(sourceFile)) {
    const sourcePath = path.isAbsolute(sourceFile)
      ? path.resolve(sourceFile)
      : path.join(root, sourceFile);
    return buildSource({
      projectRoot: root,
      sourceKind: "explicit",
      relativePaths: [toProjectRelativeIfPossible(root, sourcePath)],
    });
  }

  const sourceGroups = [
    {
      sourceKind: "source-screenplay",
      relativePaths: listTextFiles(root, SOURCE_SCRIPT_DIR, () => true),
    },
    {
      sourceKind: "root-source-screenplay",
      relativePaths: listTextFiles(
        root,
        SCRIPT_DIR,
        (fileName) => !isVisibleScriptPartName(fileName),
      ),
    },
    {
      sourceKind: "legacy-source-screenplay",
      relativePaths: listTextFiles(root, LEGACY_SOURCE_SCRIPT_DIR, () => true),
    },
    {
      sourceKind: "legacy-origin-screenplay",
      relativePaths: listTextFiles(root, LEGACY_PRE_CLIPPED_DIR, (fileName) =>
        /origin\.txt$/i.test(fileName),
      ),
    },
    {
      sourceKind: "visible-episode-scripts",
      relativePaths: listTextFiles(root, SCRIPT_DIR, (fileName) =>
        /^EP0*\d+\.txt$/i.test(fileName),
      ),
    },
    {
      sourceKind: "visible-script-parts",
      relativePaths: listTextFiles(root, SCRIPT_DIR, (fileName) =>
        /(?:^|[_\-\s])part0*\d+\.txt$/i.test(fileName),
      ),
    },
    {
      sourceKind: "legacy-script-parts",
      relativePaths: listTextFiles(root, LEGACY_PRE_CLIPPED_DIR, (fileName) =>
        /(?:^|[_\-\s])part0*\d+\.txt$/i.test(fileName),
      ),
    },
    {
      sourceKind: "visible-storyboard-json",
      relativePaths: listJsonFiles(root, STORYBOARD_DIR, (fileName) =>
        /^storyboard-?EP0*\d+.*\.json$/i.test(fileName),
      ),
    },
    {
      sourceKind: "legacy-storyboard-json",
      relativePaths: listJsonFiles(root, LEGACY_STORYBOARD_DIR, (fileName) =>
        /^voice_scenes_out_part0*\d+\.json$/i.test(fileName),
      ),
    },
  ];

  for (const group of sourceGroups) {
    if (!group.relativePaths.length) continue;
    try {
      const source = buildSource({ projectRoot: root, ...group });
      if (source.content) return source;
    } catch {
      // Continue to later compatibility sources when this source group is present but empty.
    }
  }
  throw new Error("未找到可用的整剧本文本，请先完成剧本导入或分片");
}

function buildSource({ projectRoot, sourceKind, relativePaths }) {
  const files = relativePaths
    .map((relativePath) => {
      const absolutePath = path.isAbsolute(relativePath)
        ? relativePath
        : path.join(projectRoot, relativePath);
      const text = safeReadText(absolutePath).trim();
      return {
        absolutePath,
        relativePath: toProjectRelativeIfPossible(projectRoot, absolutePath),
        text,
      };
    })
    .filter((file) => file.text);
  const content = files
    .map((file) => file.text)
    .join("\n\n")
    .trim();
  if (!content) {
    throw new Error("剧本文本为空，无法识别资产");
  }
  return {
    sourceKind,
    content,
    sourcePaths: files.map((file) => file.relativePath),
    sourceSha256: sha256(content),
  };
}

export function resolveAssetIdentifyTaskCode({ kind, scriptLanguage = "zh" }) {
  const taskCodes =
    ASSET_IDENTIFY_TASK_CODES[normalizeScriptLanguage(scriptLanguage)];
  const taskCode = taskCodes?.[kind];
  if (!taskCode) throw new Error(`Unsupported asset kind: ${kind}`);
  return taskCode;
}

function readCurrentAssetRecords(projectRoot, kind) {
  const config = KIND_CONFIG[kind];
  const paths = [config.outputPath, ...config.legacyPaths];
  for (const relativePath of paths) {
    const absolutePath = path.join(projectRoot, relativePath);
    const payload = readJsonOptional(absolutePath);
    if (!payload) continue;
    const primaryRecords = listFromPayload(payload, config.outputKey);
    if (
      primaryRecords.length ||
      config.outputKey in Object(payload) ||
      Array.isArray(payload)
    ) {
      return {
        sourcePath: relativePath,
        records: primaryRecords.filter(isObject).map(cloneJson),
      };
    }
    for (const fallbackKey of config.fallbackKeys) {
      const fallbackRecords = listFromPayload(payload, fallbackKey);
      if (fallbackRecords.length || fallbackKey in Object(payload)) {
        return {
          sourcePath: relativePath,
          records: fallbackRecords
            .filter(isObject)
            .map((record) => normalizeAssetRecordForWrite(record))
            .filter((record) => normalizeText(record.name)),
        };
      }
    }
  }
  return { sourcePath: "", records: [] };
}

function normalizeGeneratedRecords(kind, payload) {
  const config = KIND_CONFIG[kind];
  let records = [];
  for (const key of config.responseKeys) {
    records = normalizeGeneratedList(payload, key);
    if (records.length) break;
  }
  if (!records.length && isObject(payload) && normalizeAssetName(payload)) {
    records = [payload];
  }
  return records
    .filter(isObject)
    .map((record) => normalizeAssetRecordForWrite(record))
    .filter((record) => normalizeText(record.name));
}

function normalizeGeneratedList(payload, listKey) {
  if (Array.isArray(payload)) return payload.filter(isObject);
  if (isObject(payload)) {
    const directList = payload[listKey];
    if (Array.isArray(directList)) return directList.filter(isObject);
    for (const key of ["data", "result", "output", "items"]) {
      const nested = payload[key];
      if (!nested) continue;
      const nestedList = normalizeGeneratedList(nested, listKey);
      if (nestedList.length) return nestedList;
    }
  }
  return [];
}

function normalizeAssetRecordForWrite(record) {
  const normalized = compactRecord(cloneJson(record));
  const name = normalizeAssetName(record);
  if (name && !normalizeText(normalized.name)) normalized.name = name;
  return normalized;
}

function compactRecord(record) {
  const next = {};
  for (const [key, value] of Object.entries(record)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string") {
      next[key] = value.trim();
    } else {
      next[key] = value;
    }
  }
  return next;
}

function mergeAssetRecords({
  kind,
  existingRecords,
  generatedRecords,
  preserveExisting,
}) {
  if (!preserveExisting) {
    return {
      records: generatedRecords,
      preservedCount: 0,
      appended: generatedRecords
        .map((record) => normalizeText(record.name))
        .filter(Boolean),
      skipped: [],
    };
  }

  const records = existingRecords.map(cloneJson);
  const existingKeys = new Set();
  existingRecords.forEach((record) => {
    assetIdentityKeys(record).forEach((key) => existingKeys.add(key));
  });

  const appended = [];
  const skipped = [];
  for (const record of generatedRecords) {
    const name = normalizeText(record.name);
    const keys = assetIdentityKeys(record);
    const alreadyExists = keys.some((key) => existingKeys.has(key));
    if (!name || alreadyExists) {
      skipped.push(name || "(unnamed)");
      continue;
    }
    records.push(record);
    appended.push(name);
    keys.forEach((key) => existingKeys.add(key));
  }

  return {
    records,
    preservedCount: existingRecords.length,
    appended,
    skipped,
  };
}

function assetIdentityKeys(record) {
  const values = [];
  for (const key of [
    "name",
    "名称",
    "名字",
    "title",
    "角色",
    "role_name",
    "roleName",
    "canonical_name",
    "canonicalName",
    "prop_id",
    "propId",
    "scene_id",
    "sceneId",
    "id",
  ]) {
    if (key in Object(record)) values.push(record[key]);
  }
  if (Array.isArray(record?.aliases)) values.push(...record.aliases);
  if (Array.isArray(record?.alias)) values.push(...record.alias);
  return values.map(normalizeIdentityKey).filter(Boolean);
}

function normalizeAssetName(record) {
  if (!isObject(record)) return "";
  for (const key of [
    "name",
    "名称",
    "名字",
    "title",
    "角色",
    "role_name",
    "roleName",
    "canonical_name",
    "canonicalName",
    "prop_name",
    "propName",
    "scene_name",
    "sceneName",
  ]) {
    const value = normalizeText(record[key]);
    if (value) return value;
  }
  return "";
}

function writeAssetIdentificationSidecar(projectRoot, payload) {
  const traceDir = path.join(projectRoot, ASSET_IDENTIFICATION_RUN_DIR);
  mkdirSync(traceDir, { recursive: true });
  const tracePath = path.join(
    traceDir,
    `${compactTimestamp(new Date(payload.wroteAt))}-${payload.kind}-${safeName(payload.outputPath)}.json`,
  );
  writeFileSync(tracePath, canonicalJson(payload), "utf8");
  return toProjectRelative(projectRoot, tracePath);
}

function listTextFiles(projectRoot, relativeDir, filter) {
  return listFiles(
    projectRoot,
    relativeDir,
    (fileName) => /\.txt$/i.test(fileName) && filter(fileName),
  );
}

function listJsonFiles(projectRoot, relativeDir, filter) {
  return listFiles(
    projectRoot,
    relativeDir,
    (fileName) => /\.json$/i.test(fileName) && filter(fileName),
  );
}

function listFiles(projectRoot, relativeDir, filter) {
  const absoluteDir = path.join(projectRoot, relativeDir);
  let entries = [];
  try {
    entries = readdirSync(absoluteDir);
  } catch {
    return [];
  }
  return entries
    .filter((entry) => {
      const absolutePath = path.join(absoluteDir, entry);
      let stats;
      try {
        stats = statSync(absolutePath);
      } catch {
        return false;
      }
      return stats.isFile() && filter(entry);
    })
    .sort((left, right) =>
      left.localeCompare(right, "zh-Hans-CN", {
        numeric: true,
        sensitivity: "base",
      }),
    )
    .map((entry) => `${relativeDir}/${entry}`);
}

function isVisibleScriptPartName(fileName) {
  return (
    /^EP0*\d+\.txt$/i.test(fileName) ||
    /^EP0*\d+_part0*\d+\.txt$/i.test(fileName) ||
    /(?:^|[_\-\s])part0*\d+\.txt$/i.test(fileName)
  );
}

function readProjectScriptLanguage(projectRoot) {
  const candidates = [
    ".shotfun/project.json",
    ".shotfun/project_config.json",
    "project.json",
  ];
  for (const relativePath of candidates) {
    const payload = readJsonOptional(path.join(projectRoot, relativePath));
    const language =
      payload?.projectConfig?.scriptLanguage ??
      payload?.projectConfig?.script_language ??
      payload?.scriptLanguage ??
      payload?.script_language;
    if (normalizeText(language)) return language;
  }
  return "zh";
}

function normalizeScriptLanguage(value) {
  const normalized = normalizeText(value).toLowerCase();
  if (
    normalized === "en" ||
    normalized.includes("english") ||
    normalized.includes("英文") ||
    normalized.includes("en-us")
  ) {
    return "en";
  }
  return "zh";
}

function normalizeKinds(value) {
  const tokens = Array.isArray(value)
    ? value
    : String(value || "all").split(/[,\s]+/);
  const normalized = tokens
    .map((token) => normalizeText(token))
    .filter(Boolean)
    .flatMap((token) => {
      if (token === "all" || token === "全部") return KINDS;
      if (token === "characters" || token === "角色") return ["character"];
      if (token === "scenes" || token === "sets" || token === "场景")
        return ["scene"];
      if (token === "props" || token === "prop_assets" || token === "道具")
        return ["prop"];
      return [token];
    });
  const unique = [...new Set(normalized)];
  const invalid = unique.filter((kind) => !KINDS.includes(kind));
  if (invalid.length)
    throw new Error(`Unsupported asset kind: ${invalid.join(", ")}`);
  return unique.length ? unique : KINDS;
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) throw new Error(`Unknown argument: ${item}`);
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

function firstArg(args, key) {
  return args?.[key] ?? "";
}

function requiredArg(args, key) {
  const value = firstArg(args, key);
  if (!normalizeText(value)) throw new Error(`Missing required --${key}`);
  return value;
}

function requiredValue(value, label) {
  if (!normalizeText(value)) throw new Error(`Missing required ${label}`);
  return value;
}

function booleanArg(args, key) {
  return args?.[key] === true || args?.[key] === "true" || args?.[key] === "1";
}

function isExplicitFalse(value) {
  return value === false || value === "false" || value === "0";
}

function readJsonOptional(absolutePath) {
  if (!existsSync(absolutePath)) return null;
  try {
    return JSON.parse(readFileSync(absolutePath, "utf8"));
  } catch {
    return null;
  }
}

function listFromPayload(payload, key) {
  if (Array.isArray(payload)) return payload;
  if (isObject(payload) && Array.isArray(payload[key])) return payload[key];
  return [];
}

function safeReadText(absolutePath) {
  try {
    return readFileSync(absolutePath, "utf8");
  } catch {
    return "";
  }
}

function normalizeIdentityKey(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[\s"'`“”‘’、，,。.;；:：()[\]{}<>《》【】]+/g, "");
}

function normalizeText(value) {
  return String(value ?? "").trim();
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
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

function safeName(value) {
  return String(value || "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 120);
}

function toProjectRelative(projectRoot, absolutePath) {
  return path.relative(projectRoot, absolutePath).split(path.sep).join("/");
}

function toProjectRelativeIfPossible(projectRoot, absolutePath) {
  const relativePath = toProjectRelative(projectRoot, absolutePath);
  return relativePath.startsWith("..") ? absolutePath : relativePath;
}
