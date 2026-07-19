#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runBatchAssetImageGeneration } from "./batch-generate-asset-images.mjs";
import { generateCharacterReferenceVideos } from "./generate-character-reference-videos.mjs";

const CONFIRMATION_RELATIVE_PATH = "资产/角色/角色主图确认记录.json";
const PROJECT_MANIFEST_RELATIVE_PATH = ".shotfun/project_manifest.json";
const RUNS_RELATIVE_DIR = ".shotfun/runs/character_production_assets";
const SCRIPT_REGISTRY_ID = "continue-character-production-assets";
const SCRIPT_RELATIVE_PATH =
  "agent-skills/drama-gen/scripts/continue-character-production-assets.mjs";
const DEFAULT_TURNAROUND_CONCURRENCY = 30;
const DEFAULT_REFERENCE_VIDEO_CONCURRENCY = 50;
const CHARACTER_DEFINITION_PATHS = [
  "资产/角色/角色定义.json",
  "assets/script/step1_out.json",
  "assets/characters/character_definitions.json",
];
const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"];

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
  const result = await continueCharacterProductionAssets({
    projectRoot: requiredArg(args, "project-root"),
    confirmCharacters: parseList(args.confirm || args["confirm-character"]),
    confirmAllExistingMainImages: booleanArg(
      args,
      "confirm-all-existing-main-images",
    ),
    skipCharacters: parseList(args.skip),
    needsRegenerationCharacters: parseList(args["needs-regeneration"]),
    processCharacters: parseList(args.process),
    run: !booleanArg(args, "no-run"),
    dryRun: booleanArg(args, "dry-run"),
    turnaroundConcurrency: positiveInteger(
      firstArg(args, "turnaround-concurrency") || firstArg(args, "concurrency"),
      DEFAULT_TURNAROUND_CONCURRENCY,
    ),
    referenceVideoConcurrency: positiveInteger(
      firstArg(args, "reference-video-concurrency") ||
        firstArg(args, "concurrency"),
      DEFAULT_REFERENCE_VIDEO_CONCURRENCY,
    ),
    imageModel: firstArg(args, "model") || firstArg(args, "image-model"),
    confirmedModel: booleanArg(args, "confirmed-model"),
    referenceVideoModel:
      firstArg(args, "reference-video-model") || firstArg(args, "video-model"),
    taskCode: firstArg(args, "task-code"),
    scriptLanguage:
      firstArg(args, "script-language") || firstArg(args, "scriptLanguage"),
    forceReferenceVideo: booleanArg(args, "force-reference-video"),
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

export async function continueCharacterProductionAssets(
  options = {},
  deps = {},
) {
  const projectRoot = path.resolve(requiredOption(options, "projectRoot"));
  const now = deps.now?.() ?? new Date();
  const dryRun = Boolean(options.dryRun);
  const runEnabled = options.run !== false;
  const characters = readCharacterDefinitions(projectRoot);
  const characterByKey = new Map(characters.map((item) => [item.key, item]));
  const confirmationPath = path.join(projectRoot, CONFIRMATION_RELATIVE_PATH);
  const confirmation = readConfirmation(projectRoot);
  const blocked = [];

  const markConfirmed = (character, source) => {
    const mainImagePath = findCharacterMainImage(projectRoot, character);
    if (!mainImagePath) {
      blocked.push({
        character: character.name,
        reason: "角色主图不存在，不能确认并继续生成三视图/角色参考视频",
      });
      setConfirmationEntry(confirmation, character, {
        status: "missing_main_image",
        source,
        updated_at: now.toISOString(),
      });
      return;
    }
    setConfirmationEntry(confirmation, character, {
      status: "confirmed",
      image_path: toProjectRelative(projectRoot, mainImagePath),
      confirmed_at: now.toISOString(),
      source,
      updated_at: now.toISOString(),
    });
  };

  if (options.confirmAllExistingMainImages) {
    for (const character of characters) {
      if (findCharacterMainImage(projectRoot, character)) {
        markConfirmed(character, "confirm-all-existing-main-images");
      }
    }
  }

  for (const name of options.confirmCharacters || []) {
    const character = resolveCharacter(characterByKey, name);
    if (!character) {
      blocked.push({
        character: name,
        reason: "角色定义中没有找到这个角色",
      });
      continue;
    }
    markConfirmed(character, "user-confirmed");
  }

  for (const name of options.skipCharacters || []) {
    const character = resolveCharacter(characterByKey, name);
    if (!character) {
      blocked.push({
        character: name,
        reason: "角色定义中没有找到这个角色",
      });
      continue;
    }
    setConfirmationEntry(confirmation, character, {
      status: "skipped",
      skipped_at: now.toISOString(),
      updated_at: now.toISOString(),
    });
  }

  for (const name of options.needsRegenerationCharacters || []) {
    const character = resolveCharacter(characterByKey, name);
    if (!character) {
      blocked.push({
        character: name,
        reason: "角色定义中没有找到这个角色",
      });
      continue;
    }
    setConfirmationEntry(confirmation, character, {
      status: "needs_regeneration",
      updated_at: now.toISOString(),
    });
  }

  const processKeys = new Set(
    (options.processCharacters || [])
      .map((name) => normalizeKey(name))
      .filter(Boolean),
  );
  const confirmedCharacters = characters.filter((character) => {
    if (processKeys.size && !processKeys.has(character.key)) return false;
    const entry = confirmation.characters?.[character.name];
    return (
      entry?.status === "confirmed" &&
      findCharacterMainImage(projectRoot, character)
    );
  });

  let turnaroundResult = null;
  let referenceVideoResult = null;
  if (runEnabled && confirmedCharacters.length) {
    turnaroundResult = await runBatchAssetImageGeneration(
      {
        projectRoot,
        assetTypes: ["character-turnaround"],
        typedNames: {
          "character-turnaround": confirmedCharacters.map((item) => item.name),
        },
        concurrency: positiveInteger(
          options.turnaroundConcurrency,
          DEFAULT_TURNAROUND_CONCURRENCY,
        ),
        model: options.imageModel,
        confirmedModel: Boolean(options.confirmedModel),
        dryRun,
        writeRun: false,
      },
      deps.assetImage || {},
    );
    updateTurnaroundStatuses({
      confirmation,
      characters: confirmedCharacters,
      result: turnaroundResult,
      now,
    });

    referenceVideoResult = await generateCharacterReferenceVideos(
      {
        projectRoot,
        characters: confirmedCharacters.map((item) => item.name),
        concurrency: positiveInteger(
          options.referenceVideoConcurrency,
          DEFAULT_REFERENCE_VIDEO_CONCURRENCY,
        ),
        model: options.referenceVideoModel,
        taskCode: options.taskCode,
        scriptLanguage: options.scriptLanguage,
        force: Boolean(options.forceReferenceVideo),
        dryRun,
        progress: false,
      },
      deps.referenceVideo || {},
    );
    updateReferenceVideoStatuses({
      confirmation,
      result: referenceVideoResult,
      now,
    });
  }

  const result = {
    ok:
      blocked.length === 0 &&
      (!turnaroundResult || turnaroundResult.ok) &&
      (!referenceVideoResult || referenceVideoResult.ok),
    mode: "continue-character-production-assets",
    projectRoot,
    dryRun,
    run: runEnabled,
    confirmationPath: CONFIRMATION_RELATIVE_PATH,
    projectManifestPath: PROJECT_MANIFEST_RELATIVE_PATH,
    confirmedCount: confirmedCharacters.length,
    confirmedCharacters: confirmedCharacters.map((item) => item.name),
    blocked,
    turnaroundResult,
    referenceVideoResult,
  };

  if (!dryRun) {
    await writeJsonFile(confirmationPath, confirmation);
    await ensureProjectManifestScriptRegistration(projectRoot);
    result.runDir = await writeRunResult(projectRoot, now, result);
  }

  return result;
}

function readCharacterDefinitions(projectRoot) {
  for (const relativePath of CHARACTER_DEFINITION_PATHS) {
    const absolutePath = path.join(projectRoot, relativePath);
    if (!existsSync(absolutePath)) continue;
    const payload = readJson(absolutePath);
    const records = characterRecords(payload);
    if (records.length) {
      return records
        .map((record) => {
          const name = characterName(record);
          return {
            name,
            key: normalizeKey(name),
            record,
            definitionPath: relativePath,
          };
        })
        .filter((item) => item.name && item.key);
    }
  }
  throw new Error("没有找到角色定义文件：资产/角色/角色定义.json");
}

function characterRecords(payload) {
  if (Array.isArray(payload)) return payload.filter(isObject);
  if (!isObject(payload)) return [];
  for (const key of [
    "characters",
    "character_list",
    "character_definitions",
    "characterDefinitions",
    "roles",
    "items",
  ]) {
    if (Array.isArray(payload[key])) return payload[key].filter(isObject);
  }
  if (isObject(payload.characters))
    return Object.values(payload.characters).filter(isObject);
  if (characterName(payload)) return [payload];
  return [];
}

function readConfirmation(projectRoot) {
  const payload = readJsonIfExists(
    path.join(projectRoot, CONFIRMATION_RELATIVE_PATH),
  );
  if (isObject(payload) && isObject(payload.characters)) return payload;
  return {
    version: 1,
    characters: {},
  };
}

function setConfirmationEntry(confirmation, character, patch) {
  confirmation.version = 1;
  confirmation.updated_at = patch.updated_at || new Date().toISOString();
  confirmation.characters ||= {};
  confirmation.characters[character.name] = {
    character: character.name,
    ...(confirmation.characters[character.name] || {}),
    ...patch,
  };
}

function findCharacterMainImage(projectRoot, character) {
  const recordCandidates = pathFields(character.record, [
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
  ]);
  const nameCandidates = characterNameCandidates(character.name);
  const candidates = [
    ...recordCandidates,
    ...nameCandidates.flatMap((name) =>
      IMAGE_EXTENSIONS.map((extension) =>
        path.join("资产/角色", `${name}${extension}`),
      ),
    ),
    ...nameCandidates.flatMap((name) =>
      IMAGE_EXTENSIONS.map((extension) =>
        path.join("assets/characters", `${name}${extension}`),
      ),
    ),
  ];
  return firstExistingProjectPath(projectRoot, candidates);
}

function updateTurnaroundStatuses({ confirmation, characters, result, now }) {
  const byName = resultItemsByName(result);
  for (const character of characters) {
    const entry = confirmation.characters?.[character.name];
    if (!entry) continue;
    const item = byName.get(normalizeKey(character.name));
    if (!item) {
      entry.turnaround_status = "not_run";
    } else {
      entry.turnaround_status = item.status || "unknown";
      if (item.outputPath) entry.turnaround_path = item.outputPath;
      if (item.reason) entry.turnaround_error = item.reason;
    }
    entry.updated_at = now.toISOString();
  }
}

function updateReferenceVideoStatuses({ confirmation, result, now }) {
  for (const item of result?.successes || []) {
    const entry = confirmation.characters?.[item.character];
    if (!entry) continue;
    entry.reference_video_status =
      item.mode === "repair-existing" ? "repaired" : "completed";
    entry.reference_video_path = item.videoPath || entry.reference_video_path;
    entry.voice_audio_path = item.audioPath || entry.voice_audio_path;
    entry.updated_at = now.toISOString();
  }
  for (const item of result?.skipped || []) {
    const entry = confirmation.characters?.[item.character];
    if (!entry) continue;
    entry.reference_video_status = "skipped-existing";
    entry.reference_video_path = item.videoPath || entry.reference_video_path;
    entry.voice_audio_path = item.audioPath || entry.voice_audio_path;
    entry.updated_at = now.toISOString();
  }
  for (const item of [
    ...(result?.failures || []),
    ...(result?.blocked || []),
  ]) {
    const entry = confirmation.characters?.[item.character];
    if (!entry) continue;
    entry.reference_video_status = "failed";
    entry.reference_video_error = item.error || item.reason || "";
    entry.updated_at = now.toISOString();
  }
}

function resultItemsByName(result) {
  const map = new Map();
  for (const item of [
    ...(result?.completed || []),
    ...(result?.skippedExisting || []),
    ...(result?.pending || []),
    ...(result?.failed || []),
    ...(result?.blocked || []),
  ]) {
    if (item?.name) map.set(normalizeKey(item.name), item);
  }
  return map;
}

async function ensureProjectManifestScriptRegistration(projectRoot) {
  const manifestPath = path.join(projectRoot, PROJECT_MANIFEST_RELATIVE_PATH);
  const current = readJsonIfExists(manifestPath) || {};
  const scripts = isObject(current.scripts) ? current.scripts : {};
  scripts[SCRIPT_REGISTRY_ID] = {
    path: SCRIPT_RELATIVE_PATH,
    purpose:
      "After user confirmation of character main images, continue confirmed characters into turnaround images and character reference videos.",
    usage:
      "node agent-skills/drama-gen/scripts/continue-character-production-assets.mjs --project-root <project> --confirm-all-existing-main-images",
    confirmationStatePath: CONFIRMATION_RELATIVE_PATH,
    runStateDir: RUNS_RELATIVE_DIR,
  };
  await writeJsonFile(manifestPath, {
    ...current,
    workflow: {
      id: "drama-gen",
      contractId: "drama-project-structure/v1",
      skillPath: "agent-skills/drama-gen/SKILL.md",
      ...(isObject(current.workflow) ? current.workflow : {}),
    },
    scripts,
    updated_at: new Date().toISOString(),
  });
}

async function writeRunResult(projectRoot, now, result) {
  const runDir = path.join(
    projectRoot,
    RUNS_RELATIVE_DIR,
    timestampForPath(now),
  );
  await mkdir(runDir, { recursive: true });
  await writeJsonFile(path.join(runDir, "result.json"), {
    ...result,
    runDir: toProjectRelative(projectRoot, runDir),
  });
  return toProjectRelative(projectRoot, runDir);
}

function resolveCharacter(characterByKey, name) {
  return characterByKey.get(normalizeKey(name)) || null;
}

function characterName(record) {
  return firstText(record, [
    "name",
    "character_name",
    "characterName",
    "role_name",
    "roleName",
    "displayName",
    "id",
  ]);
}

function characterNameCandidates(name) {
  const raw = text(name);
  const safe = safeFileName(raw);
  return uniqueStrings([raw, safe]);
}

function pathFields(record, keys) {
  return keys.map((key) => text(record?.[key])).filter(Boolean);
}

function firstExistingProjectPath(projectRoot, candidates) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const absolute = path.isAbsolute(candidate)
      ? candidate
      : path.resolve(projectRoot, candidate);
    if (existsSync(absolute)) return absolute;
  }
  return "";
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
      continue;
    }
    if (
      [
        "--confirm-all-existing-main-images",
        "--no-run",
        "--dry-run",
        "--confirmed-model",
        "--force-reference-video",
      ].includes(arg)
    ) {
      args[arg.slice(2)] = true;
      continue;
    }
    const match = /^--([^=]+)=(.*)$/u.exec(arg);
    if (match) {
      appendArg(args, match[1], match[2]);
      continue;
    }
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      throw new Error(`${arg} requires a value.`);
    }
    appendArg(args, key, next);
    index += 1;
  }
  return args;
}

function appendArg(args, key, value) {
  if (args[key] === undefined) {
    args[key] = value;
  } else if (Array.isArray(args[key])) {
    args[key].push(value);
  } else {
    args[key] = [args[key], value];
  }
}

function firstArg(args, key) {
  const value = args[key];
  return Array.isArray(value) ? value[0] : value;
}

function requiredArg(args, key) {
  return requiredOption({ [key]: firstArg(args, key) }, key);
}

function requiredOption(options, key) {
  const value = text(options[key]);
  if (!value) throw new Error(`${key} is required.`);
  return value;
}

function booleanArg(args, key) {
  return Boolean(args[key]);
}

function parseList(value) {
  const values = Array.isArray(value) ? value : [value];
  return values
    .filter((item) => item !== undefined && item !== null)
    .flatMap((item) => String(item).split(/[,\n]/u))
    .map((item) => item.trim())
    .filter(Boolean);
}

function positiveInteger(value, fallback) {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function readJsonIfExists(filePath) {
  if (!existsSync(filePath)) return null;
  return readJson(filePath);
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

async function writeJsonFile(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function firstText(record, keys) {
  for (const key of keys) {
    const value = text(record?.[key]);
    if (value) return value;
  }
  return "";
}

function normalizeKey(value) {
  return text(value).toLowerCase().replace(/\s+/g, "");
}

function safeFileName(value) {
  return text(value).replace(/[\\/:*?"<>|]/g, "_");
}

function uniqueStrings(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const item = text(value);
    const key = normalizeKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toProjectRelative(projectRoot, value) {
  const relative = path.relative(projectRoot, value);
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative)
    ? relative.split(path.sep).join("/")
    : value;
}

function timestampForPath(date) {
  return date.toISOString().replace(/[:.]/g, "-");
}

function printUsage() {
  console.log(`Usage:
  node agent-skills/drama-gen/scripts/continue-character-production-assets.mjs \\
    --project-root <project> \\
    [--confirm-all-existing-main-images | --confirm <角色A,角色B>] \\
    [--skip <角色>] [--needs-regeneration <角色>] [--process <角色>] \\
    [--no-run] [--dry-run] [--concurrency 50]

Behavior:
  Writes 资产/角色/角色主图确认记录.json.
  Registers this script and usage in .shotfun/project_manifest.json.
  For confirmed characters, generates missing character turnarounds, then character reference videos/audio.
  Use --no-run to only write confirmation state without starting dependent generation.`);
}
