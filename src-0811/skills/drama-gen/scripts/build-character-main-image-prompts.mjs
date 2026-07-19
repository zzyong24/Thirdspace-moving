#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ASPECT_RATIO = "16:9";
const DEFAULT_WIDTH = 2560;
const DEFAULT_HEIGHT = 1440;
const DEFAULT_IMAGE_MODEL = "gpt-image2";
const DEFAULT_MODEL_POLICY = "drama-gen-default";
const selectedImageModel = () => String(process.env.SHOTFUN_IMAGE_MODEL || DEFAULT_IMAGE_MODEL).trim() || DEFAULT_IMAGE_MODEL;
const selectedModelPolicy = () => process.env.SHOTFUN_IMAGE_MODEL ? "xiaofan-software-settings" : DEFAULT_MODEL_POLICY;
const DEFAULT_REQUEST_PARAMS = {
  aspect_ratio: DEFAULT_ASPECT_RATIO,
  width: DEFAULT_WIDTH,
  height: DEFAULT_HEIGHT,
};
const CHARACTER_DEFINITION_PATHS = [
  "资产/角色/角色定义.json",
  "assets/script/step1_out.json",
  "assets/characters/character_definitions.json",
];
const HUMAN_MAIN_IMAGE_REQUIREMENT =
  "单人全身正面，人物面部和身体必须正对镜头，正面站立展示，完整身体入画；生成16:9横向构图，最终图片宽高比必须在0.4到2.5之间；干净浅色背景，无文字，无水印，无遮挡，服装、发型、五官和道具清晰。";
const NON_HUMAN_MAIN_IMAGE_REQUIREMENT =
  "角色设定参考图，单个非人形主体正面朝向镜头，主体完整入画；生成16:9横向构图，最终图片宽高比必须在0.4到2.5之间；干净浅色背景，无文字，无水印，无遮挡，主体造型、材质和关键道具清晰，不要用人的形态。";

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
  const result = buildCharacterMainImagePrompts({
    projectRoot,
    characters: requestedCharacters(args),
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

export function buildCharacterMainImagePrompts({
  projectRoot,
  characters = [],
}) {
  const root = path.resolve(requiredOption({ projectRoot }, "projectRoot"));
  const definitionResult = readCharacterDefinitions(root);
  const projectConfig = readProjectConfig(root);
  const requestedKeys = normalizeRequestedCharacterKeys(characters);
  const blocked = [];

  for (const requested of requestedKeys) {
    if (
      !definitionResult.characters.some(
        (character) => character.key === requested.key,
      )
    ) {
      blocked.push({
        character: requested.name,
        reason: "角色定义中没有找到这个角色",
      });
    }
  }

  const selected = definitionResult.characters.filter((character) => {
    if (!requestedKeys.length) return true;
    return requestedKeys.some((item) => item.key === character.key);
  });
  const prompts = selected.map((character) => ({
    name: character.name,
    assetType: "character-main-image",
    imageModel: selectedImageModel(),
    model: selectedImageModel(),
    modelPolicy: selectedModelPolicy(),
    aspectRatio: DEFAULT_ASPECT_RATIO,
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    requestParams: { ...DEFAULT_REQUEST_PARAMS },
    outputPath: `资产/角色/${safeFileName(character.name)}.png`,
    sourcePath: definitionResult.sourcePath,
    prompt: buildCharacterMainImagePrompt({
      character: character.record,
      projectConfig,
    }),
  }));

  return {
    ok: prompts.length > 0 && blocked.length === 0,
    mode: "character-main-image-prompts",
    imageModel: selectedImageModel(),
    model: selectedImageModel(),
    modelPolicy: selectedModelPolicy(),
    aspectRatio: DEFAULT_ASPECT_RATIO,
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    requestParams: { ...DEFAULT_REQUEST_PARAMS },
    sourcePath: definitionResult.sourcePath,
    requestedCount: requestedKeys.length,
    promptCount: prompts.length,
    prompts,
    blocked,
  };
}

export function buildCharacterMainImagePrompt({
  character,
  projectConfig = {},
}) {
  const name = characterName(character);
  if (!name) throw new Error("Character definition is missing name.");

  const style = visualStyleParts(projectConfig);
  const nonHuman = isNonHumanShape(character);
  const description = normalizeText(character.description);
  const background = firstText(character, [
    "background",
    "role",
    "narrativeRole",
    "identity",
    "personality",
  ]);
  const frontDesign =
    normalizeText(character.full_body_front) ||
    normalizeText(character.clothing) ||
    normalizeText(character.landscape_long) ||
    normalizeText(character.portrait_long);

  return promptLines(
    nonHuman ? NON_HUMAN_MAIN_IMAGE_REQUIREMENT : HUMAN_MAIN_IMAGE_REQUIREMENT,
    promptFieldLine("角色名", name),
    promptFieldLine(nonHuman ? "主体描述" : "人物描述", description),
    promptFieldLine("剧情身份", background),
    promptFieldLine(nonHuman ? "主体正面设定" : "正面服装设定", frontDesign),
    characterAssetStyleLine({
      character,
      nonHuman,
      styleDetails: style.details,
      styleLabel: style.label,
    }),
    promptFieldLine("项目视觉风格", style.label),
    promptFieldLine("风格细节", style.details),
  );
}

function readCharacterDefinitions(projectRoot) {
  for (const relativePath of CHARACTER_DEFINITION_PATHS) {
    const absolutePath = path.join(projectRoot, relativePath);
    if (!existsSync(absolutePath)) continue;
    const payload = readJson(absolutePath);
    const records = normalizeCharacterRecords(payload);
    if (records.length) {
      return {
        sourcePath: relativePath,
        characters: records.map((record) => {
          const name = characterName(record);
          return {
            key: normalizeNameKey(name),
            name,
            record,
          };
        }),
      };
    }
  }
  throw new Error(
    `No character definitions found under ${CHARACTER_DEFINITION_PATHS.join(", ")}`,
  );
}

function normalizeCharacterRecords(payload) {
  if (Array.isArray(payload)) return payload.filter(isPlainRecord);
  if (!isPlainRecord(payload)) return [];
  for (const key of [
    "characters",
    "character_definitions",
    "characterDefinitions",
    "roles",
    "items",
  ]) {
    if (Array.isArray(payload[key])) return payload[key].filter(isPlainRecord);
  }
  if (characterName(payload)) return [payload];
  return [];
}

function readProjectConfig(projectRoot) {
  const projectPath = path.join(projectRoot, ".shotfun/project.json");
  if (!existsSync(projectPath)) return {};
  const payload = readJson(projectPath);
  if (!isPlainRecord(payload)) return {};
  if (!isPlainRecord(payload.projectConfig)) return payload;
  return { ...payload, ...payload.projectConfig };
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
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

function visualStyleParts(projectConfig) {
  const style =
    projectConfig.style ??
    projectConfig.visualStyle ??
    projectConfig.visual_style;
  if (typeof style === "string") return { label: style.trim(), details: "" };
  if (!isPlainRecord(style)) return { label: "", details: "" };
  const label =
    firstText(style, ["name", "title", "styleName"]) ||
    firstText(style, ["description"]);
  const detail = uniqueTexts(style, [
    "prompt",
    "stylePrompt",
    "details",
    "detail",
    "positivePrompt",
    "positive_prompt",
    "description",
  ])
    .filter((value) => normalizeTextKey(value) !== normalizeTextKey(label))
    .join("，")
    .trim();
  return { label, details: detail };
}

function isNonHumanShape(record) {
  return isFalseLike(record.is_human_shape) || isFalseLike(record.isHumanShape);
}

function isFalseLike(value) {
  const normalized = normalizeText(value).toLowerCase();
  return (
    value === false ||
    normalized === "false" ||
    normalized === "0" ||
    normalized === "否" ||
    normalized === "非人形"
  );
}

function characterAssetStyleLine({
  character,
  nonHuman,
  styleDetails,
  styleLabel,
}) {
  const style = normalizeText(styleLabel);
  if (!style) return "";
  const styleCues = characterStyleCueText(styleDetails);
  const prefix =
    !nonHuman &&
    /古代|古装|宫廷|江湖|朝服|长袍|汉族|中式/.test(
      [
        character.description,
        character.background,
        character.full_body_front,
        character.clothing,
      ]
        .map(normalizeText)
        .join(" "),
    )
      ? "古装精品短剧角色资产"
      : "精品短剧角色资产";
  return `${prefix}，${style} 质感${styleCues ? `，${styleCues}` : ""}，stable character design。`;
}

function characterStyleCueText(styleDetails) {
  const parts = normalizeText(styleDetails)
    .split(/[，,;；]/u)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return "";
  return parts
    .filter((part) =>
      /cel|toon|cartoon|outline|cinematic\s+soft\s+lighting|soft\s+lighting|lighting|国漫|水彩|油画|写实|轮廓/u.test(
        part,
      ),
    )
    .slice(0, 4)
    .join("，");
}

function promptFieldLine(label, value) {
  const normalized = normalizeText(value).replace(/[。.\s]+$/gu, "");
  return normalized ? `${label}：${normalized}。` : "";
}

function promptLines(...parts) {
  return parts
    .map((part) => normalizeText(part))
    .filter(Boolean)
    .join("\n");
}

function normalizeText(value) {
  return String(value ?? "").trim();
}

function firstText(record, keys) {
  for (const key of keys) {
    const value = text(record[key]);
    if (value) return value;
  }
  return "";
}

function uniqueTexts(record, keys) {
  const seen = new Set();
  return keys.flatMap((key) => {
    const value = text(record[key]);
    const normalized = normalizeTextKey(value);
    if (!value || seen.has(normalized)) return [];
    seen.add(normalized);
    return [value];
  });
}

function text(value) {
  if (typeof value === "string") return stripTerminalPunctuation(value.trim());
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(text).filter(Boolean).join("；");
  }
  return "";
}

function stripTerminalPunctuation(value) {
  return value.replace(/[。.!！；;，,\s]+$/u, "");
}

function normalizeTextKey(value) {
  return value.replace(/\s+/g, "").toLowerCase();
}

function normalizeNameKey(value) {
  return normalizeTextKey(String(value || ""));
}

function normalizeRequestedCharacterKeys(characters) {
  return characters
    .map((name) => text(name))
    .filter(Boolean)
    .map((name) => ({ name, key: normalizeNameKey(name) }));
}

function safeFileName(value) {
  return String(value || "角色")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_");
}

function isPlainRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseArgs(args) {
  const parsed = { _: [] };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      parsed._.push(arg);
      continue;
    }
    const key = arg.slice(2);
    const value = args[index + 1];
    if (!value || value.startsWith("--")) {
      parsed[key] = true;
      continue;
    }
    index += 1;
    const current = parsed[key];
    if (current === undefined) parsed[key] = value;
    else if (Array.isArray(current)) current.push(value);
    else parsed[key] = [current, value];
  }
  return parsed;
}

function requestedCharacters(args) {
  return [
    ...arrayArg(args, "character"),
    ...arrayArg(args, "asset-name"),
    ...arrayArg(args, "name"),
    ...args._,
  ];
}

function arrayArg(args, name) {
  const value = args[name];
  if (value === undefined || value === true) return [];
  return Array.isArray(value) ? value : [value];
}

function requiredArg(args, name) {
  const value = arrayArg(args, name)[0];
  if (!value) throw new Error(`Missing required --${name}.`);
  return value;
}

function requiredOption(options, name) {
  const value = options[name];
  if (!value) throw new Error(`Missing required option: ${name}.`);
  return value;
}

function printUsage() {
  console.log(`Usage:
  node agent-skills/drama-gen/scripts/build-character-main-image-prompts.mjs --project-root <project> [--character <name> ...]

Build deterministic character main-image prompts for ShotFun short-drama asset images.
The JSON includes request-level 16:9 landscape parameters for image generation.`);
}
