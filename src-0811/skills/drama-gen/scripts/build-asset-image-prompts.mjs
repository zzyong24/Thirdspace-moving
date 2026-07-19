#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildCharacterMainImagePrompt } from "./build-character-main-image-prompts.mjs";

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

const CHARACTER_HUMAN_TURNAROUND_PROMPT =
  "请为图中的人物生成一张四栏横向排列的角色三视图参考图，必须包含且只包含以下四个画面：第1栏，正面全身站立视图；第2栏，背面全身站立视图；第3栏，从左侧拍摄的严格侧面全身视图，人物面向右边；第4栏，人物正面大特写肖像，只显示头部和肩部或上半身特写，用来清晰呈现五官、发型和面部配饰。第四栏正面大特写肖像是必需项，不能省略，不能用全身图替代。四个画面要横向并列展示，分布均匀。生成16:9横向构图，最终图片宽高比必须在0.4到2.5之间。光影自然，画面柔和不要有明显的阴影和反光。背面视图的发型长度要严格符合角色外貌描述。人头和身体的比例要协调。图的背景是白色。不同视图中发型、配饰、上下装的长短、鞋子等一切细节都要一致。";
const CHARACTER_NON_HUMAN_TURNAROUND_PROMPT =
  "请为以下角色生成正面，背面和侧面，以及正面大特写，四个视图要横向均匀排列。生成16:9横向构图，最终图片宽高比必须在0.4到2.5之间。这个角色是非人形态，四个视图中的细节要统一。图的背景是白色。";
const SCENE_IMAGE_PROMPT_SUFFIX =
  "请你为场景画出全景图片。场景中不要出现任何人物，只画空间。需要四个视角：正面大远景，左视图(正面向左看)和右视图(正面向右看),180度转头后的背景。每个视角用英文标注视角，不要用中文。不同视角内的物品、门、墙、家具等等陈设必须保持完全一致。图片不要增加任何边框。";
const PROP_IMAGE_PROMPT_SUFFIX =
  "请你用合理的透视关系，画出道具的全貌，注意景别和机位，只画全景视角，不要出现特写和中景，不要出现背面。不要把道具的规格参数画到图里。画面里不要出现任何人，背景是白色底。";
const WARDROBE_IMAGE_PROMPT_SUFFIX =
  "要求：保持角色身份、发型和五官一致，只改变服装；输出正面、背面、侧面和正面特写，白色背景，避免文字、水印、多人同框。";

const ASSET_TYPE_CONFIG = {
  "character-main": {
    outputDir: "资产/角色",
    outputSuffix: "",
    sourcePaths: [
      "资产/角色/角色定义.json",
      "assets/script/step1_out.json",
      "assets/characters/character_definitions.json",
    ],
    listKeys: [
      "characters",
      "character_definitions",
      "characterDefinitions",
      "roles",
      "items",
    ],
    sourceKind: "character",
  },
  "character-turnaround": {
    outputDir: "资产/角色/多视图",
    outputSuffix: "_多视图",
    promptSourcePath: "agent-skills/drama-gen/prompts/角色三视图生成提示词.txt",
    referenceRequired: true,
    sourcePaths: [
      "资产/角色/角色定义.json",
      "assets/script/step1_out.json",
      "assets/characters/character_definitions.json",
    ],
    listKeys: [
      "characters",
      "character_definitions",
      "characterDefinitions",
      "roles",
      "items",
    ],
    sourceKind: "character",
  },
  "scene-image": {
    outputDir: "资产/场景",
    outputSuffix: "",
    sourcePaths: [
      "资产/场景/场景定义.json",
      "assets/script/sets.json",
      "assets/scenes/scene_definitions.json",
    ],
    listKeys: [
      "scenes",
      "sets",
      "scene_definitions",
      "sceneDefinitions",
      "items",
    ],
    sourceKind: "scene",
  },
  "prop-image": {
    outputDir: "资产/道具",
    outputSuffix: "",
    sourcePaths: [
      "资产/道具/道具定义.json",
      "assets/script/props.json",
      "assets/props/prop_definitions.json",
    ],
    listKeys: [
      "props",
      "prop_assets",
      "prop_definitions",
      "propDefinitions",
      "items",
    ],
    sourceKind: "prop",
  },
  "wardrobe-image": {
    outputDir: "资产/换装",
    outputSuffix: "",
    promptSourcePath: "agent-skills/drama-gen/scripts/build-asset-image-prompts.mjs",
    referenceRequired: true,
    sourceKind: "wardrobe",
  },
};

const ALL_ASSET_TYPES = Object.keys(ASSET_TYPE_CONFIG).filter(
  (type) => type !== "wardrobe-image",
);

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
  const result = buildAssetImagePrompts({
    projectRoot,
    assetTypes: requestedAssetTypes(args),
    names: requestedNames(args),
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

export function buildAssetImagePrompts({
  projectRoot,
  assetTypes = ["all"],
  names = [],
}) {
  const root = path.resolve(requiredOption({ projectRoot }, "projectRoot"));
  const projectConfig = readProjectConfig(root);
  const requestedTypes = normalizeAssetTypes(assetTypes);
  const requestedKeys = normalizeRequestedNameKeys(names);
  const prompts = [];
  const blocked = [];

  for (const assetType of requestedTypes) {
    const config = ASSET_TYPE_CONFIG[assetType];
    let definitions;
    try {
      definitions =
        assetType === "wardrobe-image"
          ? readWardrobeDefinitionRecords(root)
          : readDefinitionRecords(root, config);
    } catch (error) {
      blocked.push({
        assetType,
        asset: "",
        reason: error?.message || String(error),
      });
      continue;
    }

    for (const requested of requestedKeys) {
      if (
        !definitions.records.some((record) =>
          recordMatchesRequestedName(record, requested),
        )
      ) {
        blocked.push({
          assetType,
          asset: requested.name,
          reason: "资产定义中没有找到这个名称",
        });
      }
    }

    const selected = definitions.records.filter((record) => {
      if (!requestedKeys.length) return true;
      return requestedKeys.some((item) =>
        recordMatchesRequestedName(record, item),
      );
    });

    prompts.push(
      ...selected.map((record) =>
        buildAssetImagePromptRecord({
          assetType,
          config,
          projectConfig,
          projectRoot: root,
          record,
          sourcePath: definitions.sourcePath,
        }),
      ),
    );
  }

  return {
    ok: prompts.length > 0 && blocked.length === 0,
    mode: "asset-image-prompts",
    imageModel: selectedImageModel(),
    model: selectedImageModel(),
    modelPolicy: selectedModelPolicy(),
    aspectRatio: DEFAULT_ASPECT_RATIO,
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    requestParams: { ...DEFAULT_REQUEST_PARAMS },
    requestedTypes,
    requestedCount: requestedKeys.length,
    promptCount: prompts.length,
    prompts,
    blocked,
  };
}

function buildAssetImagePromptRecord({
  assetType,
  config,
  projectConfig,
  projectRoot,
  record,
  sourcePath,
}) {
  const prompt = buildAssetImagePrompt({ assetType, projectConfig, record });
  const outputPath = outputPathForRecord(config, record);
  const referencePath =
    assetType === "character-turnaround"
      ? findCharacterMainImagePath(projectRoot, record.name)
      : assetType === "wardrobe-image"
        ? findCharacterAssetReferenceImagePath(projectRoot, record.name)
      : "";
  return {
    name: record.name,
    assetType,
    imageModel: selectedImageModel(),
    model: selectedImageModel(),
    modelPolicy: selectedModelPolicy(),
    aspectRatio: DEFAULT_ASPECT_RATIO,
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    requestParams: { ...DEFAULT_REQUEST_PARAMS },
    outputPath,
    sourcePath: record.sourcePath ?? sourcePath,
    promptSourcePath:
      config.promptSourcePath ??
      "agent-skills/drama-gen/scripts/build-asset-image-prompts.mjs",
    referenceRequired: Boolean(config.referenceRequired),
    ...(referencePath ? { referencePath } : {}),
    prompt,
  };
}

export function buildAssetImagePrompt({
  assetType,
  projectConfig = {},
  record,
}) {
  if (assetType === "character-main") {
    return buildCharacterMainImagePrompt({
      character: record,
      projectConfig,
    });
  }
  if (assetType === "character-turnaround") {
    return buildCharacterTurnaroundPrompt({ projectConfig, record });
  }
  if (assetType === "scene-image") {
    return buildSceneImagePrompt({ projectConfig, record });
  }
  if (assetType === "prop-image") {
    return buildPropImagePrompt({ projectConfig, record });
  }
  if (assetType === "wardrobe-image") {
    return buildWardrobeImagePrompt({ projectConfig, record });
  }
  throw new Error(`Unsupported asset image prompt type: ${assetType}`);
}

function buildCharacterTurnaroundPrompt({ projectConfig, record }) {
  const styleText = visualStylePromptText(projectConfig);
  if (isNonHumanShape(record)) {
    const description = normalizeText(record.description);
    return joinChinesePromptParts(
      CHARACTER_NON_HUMAN_TURNAROUND_PROMPT,
      description ? `角色描述：${description}` : "",
      styleText,
    );
  }
  return joinChinesePromptParts(CHARACTER_HUMAN_TURNAROUND_PROMPT, styleText);
}

function buildSceneImagePrompt({ projectConfig, record }) {
  return promptLines(
    "场景图生成提示词",
    visualStylePromptLine(projectConfig),
    promptFieldLine("场景", record.name),
    promptFieldLine("类型", recordText(record, ["type"])),
    promptFieldLine("状态", recordText(record, ["status"])),
    promptFieldLine(
      "描述",
      recordText(record, [
        "description",
        "detail_description",
        "detailDescription",
        "targetDescription",
        "target_description",
        "assetTraits",
        "asset_traits",
        "sourcePositioning",
        "source_positioning",
      ]),
    ),
    SCENE_IMAGE_PROMPT_SUFFIX,
  );
}

function buildPropImagePrompt({ projectConfig, record }) {
  return promptLines(
    "道具图生成提示词",
    visualStylePromptLine(projectConfig),
    promptFieldLine("道具", record.name),
    promptFieldLine("状态/背景", recordText(record, ["background", "status"])),
    promptFieldLine(
      "描述",
      recordText(record, [
        "description",
        "visual_description",
        "visualDescription",
        "targetDescription",
        "target_description",
        "assetTraits",
        "asset_traits",
        "plot_function",
        "plotFunction",
        "sourcePositioning",
        "source_positioning",
      ]),
    ),
    PROP_IMAGE_PROMPT_SUFFIX,
  );
}

function buildWardrobeImagePrompt({ projectConfig, record }) {
  const character = record.characterRecord ?? {};
  return promptLines(
    `请基于角色三视图为“${record.name}”生成换装后的三视图参考图。`,
    visualStylePromptLine(projectConfig),
    promptFieldLine(
      "角色基础外观",
      recordText(character, [
        "description",
        "appearance",
        "portrait_long",
        "portraitLong",
      ]),
    ),
    promptFieldLine("换装区间", `${record.fromSc}-${record.toSc}`),
    promptFieldLine("换装原因", record.redesign_reason),
    promptFieldLine("服装", record.clothing),
    promptFieldLine("正面", record.full_body_front),
    promptFieldLine("背面", record.full_body_back),
    promptFieldLine("侧面", record.full_body_side),
    WARDROBE_IMAGE_PROMPT_SUFFIX,
  );
}

function readDefinitionRecords(projectRoot, config) {
  for (const relativePath of config.sourcePaths) {
    const absolutePath = path.join(projectRoot, relativePath);
    if (!existsSync(absolutePath)) continue;
    const payload = readJson(absolutePath);
    const records = normalizeDefinitionRecords(payload, config)
      .map((record) => normalizeDefinitionRecord(record, config.sourceKind))
      .filter((record) => record.name);
    if (records.length) {
      return {
        sourcePath: relativePath,
        records: records.map((record) => ({
          key: normalizeNameKey(record.name),
          name: record.name,
          ...record,
        })),
      };
    }
  }
  throw new Error(
    `No ${config.sourceKind} definitions found under ${config.sourcePaths.join(", ")}`,
  );
}

function readWardrobeDefinitionRecords(projectRoot) {
  const wardrobeDir = path.join(projectRoot, "资产/换装");
  if (!existsSync(wardrobeDir)) {
    throw new Error("No wardrobe definitions found under 资产/换装");
  }

  const characterRecords = readCharacterRecordMap(projectRoot);
  const records = [];
  const files = readdirSync(wardrobeDir)
    .filter((fileName) => /^EP\d{1,3}_换装\.json$/u.test(fileName))
    .sort();

  for (const fileName of files) {
    const sourcePath = `资产/换装/${fileName}`;
    const episodeCode = fileName.replace(/_换装\.json$/u, "");
    const payload = readJson(path.join(projectRoot, sourcePath));
    for (const [index, entry] of wardrobePayloadEntries(payload).entries()) {
      if (isTrueLike(entry.reuse_existing ?? entry.reuseExisting)) continue;
      const normalized = normalizeWardrobeRecord({
        entry,
        episodeCode,
        index,
        sourcePath,
        characterRecords,
      });
      if (normalized.name) records.push(normalized);
    }
  }

  if (records.length) {
    return {
      sourcePath: "资产/换装",
      records,
    };
  }
  throw new Error("No wardrobe definitions found under 资产/换装/EP*_换装.json");
}

function wardrobePayloadEntries(payload) {
  if (Array.isArray(payload)) return payload.filter(isPlainRecord);
  if (!isPlainRecord(payload)) return [];
  for (const key of [
    "character_wardrobe",
    "wardrobeStates",
    "wardrobes",
    "items",
  ]) {
    if (Array.isArray(payload[key])) return payload[key].filter(isPlainRecord);
  }
  return [];
}

function normalizeWardrobeRecord({
  entry,
  episodeCode,
  index,
  sourcePath,
  characterRecords,
}) {
  const name = recordName(entry, "wardrobe");
  const fromSc = normalizeSceneToken(
    firstText(entry, ["from_sc", "fromSc", "start_sc", "startScene"]),
  );
  const toSc =
    normalizeSceneToken(
      firstText(entry, ["to_sc", "toSc", "end_sc", "endScene"]),
    ) || fromSc;
  const rangeName =
    name && fromSc && toSc
      ? `${name}_${fromSc}_${toSc}`
      : `${name}_${episodeCode}_${String(index + 1).padStart(2, "0")}`;

  return {
    ...entry,
    key: normalizeNameKey(rangeName),
    lookupKeys: [
      name,
      rangeName,
      `${name}_${episodeCode}`,
      `${name}_${episodeCode}_${String(index + 1).padStart(2, "0")}`,
    ]
      .map(normalizeNameKey)
      .filter(Boolean),
    name,
    fromSc,
    toSc,
    sourcePath,
    characterRecord: characterRecords.get(normalizeNameKey(name)),
    outputPath:
      name && fromSc && toSc
        ? `资产/换装/${episodeCode}/${safeFileName(name)}_${safeFileName(
            fromSc,
          )}_${safeFileName(toSc)}.png`
        : `资产/换装/${episodeCode}/${safeFileName(rangeName)}.png`,
  };
}

function normalizeDefinitionRecords(payload, config) {
  if (Array.isArray(payload)) return payload.filter(isPlainRecord);
  if (!isPlainRecord(payload)) return [];
  for (const key of config.listKeys) {
    if (Array.isArray(payload[key])) return payload[key].filter(isPlainRecord);
  }
  if (recordName(payload, config.sourceKind)) return [payload];
  return [];
}

function normalizeDefinitionRecord(record, sourceKind) {
  return {
    ...record,
    name: recordName(record, sourceKind),
  };
}

function readProjectConfig(projectRoot) {
  const candidates = [
    ".shotfun/project.json",
    ".shotfun/project_config.json",
    "project_config.json",
  ];
  for (const relativePath of candidates) {
    const absolutePath = path.join(projectRoot, relativePath);
    if (!existsSync(absolutePath)) continue;
    const payload = readJson(absolutePath);
    if (!isPlainRecord(payload)) continue;
    if (isPlainRecord(payload.projectConfig)) {
      return { ...payload, ...payload.projectConfig };
    }
    return payload;
  }
  return {};
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function recordName(record, sourceKind) {
  const commonKeys = ["name", "displayName", "title", "id", "名称", "名字"];
  const kindKeys = {
    character: [
      "character_name",
      "characterName",
      "role_name",
      "roleName",
      "角色",
    ],
    prop: [
      "canonical_name",
      "canonicalName",
      "prop_name",
      "propName",
      "prop_id",
      "propId",
      "道具",
    ],
    scene: [
      "scene_name",
      "sceneName",
      "set_name",
      "setName",
      "scene_id",
      "sceneId",
      "场景",
    ],
    wardrobe: [
      "character_name",
      "characterName",
      "role_name",
      "roleName",
      "角色",
    ],
  };
  return firstText(record, [...commonKeys, ...(kindKeys[sourceKind] ?? [])]);
}

function readCharacterRecordMap(projectRoot) {
  try {
    const definitions = readDefinitionRecords(
      projectRoot,
      ASSET_TYPE_CONFIG["character-main"],
    );
    return new Map(
      definitions.records.map((record) => [normalizeNameKey(record.name), record]),
    );
  } catch {
    return new Map();
  }
}

function visualStylePromptText(projectConfig) {
  const visualStyle =
    projectConfig.style ??
    projectConfig.visualStyle ??
    projectConfig.visual_style;
  if (isPlainRecord(visualStyle)) {
    return (
      recordText(visualStyle, ["description", "prompt"]) ||
      recordText(visualStyle, ["name", "title", "styleName"])
    );
  }
  return promptValueText(visualStyle);
}

function visualStylePromptLine(projectConfig) {
  const visualStyle =
    projectConfig.style ??
    projectConfig.visualStyle ??
    projectConfig.visual_style;
  if (isPlainRecord(visualStyle)) {
    const description =
      recordText(visualStyle, ["description", "prompt"]) ||
      recordText(visualStyle, ["name", "title", "styleName"]);
    return promptFieldLine("画面风格", description);
  }
  return promptFieldLine("画面风格", promptValueText(visualStyle));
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
    normalized === "非人形" ||
    normalized === "non-human" ||
    normalized === "nonhuman"
  );
}

function isTrueLike(value) {
  const normalized = normalizeText(value).toLowerCase();
  return (
    value === true ||
    normalized === "true" ||
    normalized === "1" ||
    normalized === "是" ||
    normalized === "复用"
  );
}

function outputPathForRecord(config, record) {
  if (record.outputPath) return record.outputPath;
  const fileName = `${safeFileName(record.name)}${config.outputSuffix}.png`;
  return `${config.outputDir}/${fileName}`;
}

function findCharacterMainImagePath(projectRoot, name) {
  const safeName = safeFileName(name);
  const candidates = [
    `资产/角色/${safeName}.png`,
    `资产/角色/${name}.png`,
    `资产/角色/${safeName}/${safeName}_主参考.png`,
    `资产/角色/${safeName}/${safeName}_主图.png`,
    `资产/角色/${name}/${name}_主参考.png`,
    `资产/角色/${name}/${name}_主图.png`,
  ];
  return (
    candidates.find((relativePath) =>
      existsSync(path.join(projectRoot, relativePath)),
    ) ?? ""
  );
}

function findCharacterAssetReferenceImagePath(projectRoot, name) {
  const safeName = safeFileName(name);
  const candidates = [
    `资产/角色/多视图/${safeName}_多视图.png`,
    `资产/角色/多视图/${name}_多视图.png`,
    `资产/角色/多视图/${safeName}.png`,
    `资产/角色/多视图/${name}.png`,
    findCharacterMainImagePath(projectRoot, name),
  ].filter(Boolean);
  return (
    candidates.find((relativePath) =>
      existsSync(path.join(projectRoot, relativePath)),
    ) ?? ""
  );
}

function promptFieldLine(label, value) {
  const normalized = normalizeText(value).replace(/[。.\s]+$/gu, "");
  return normalized ? `${label}：${normalized}。` : "";
}

function promptLines(...lines) {
  return lines
    .map((line) => normalizeText(line))
    .filter(Boolean)
    .join("\n");
}

function joinChinesePromptParts(...parts) {
  const normalizedParts = parts
    .map((part) => normalizeText(part).replace(/^。+|。+$/g, ""))
    .filter(Boolean);
  return normalizedParts.length ? `${normalizedParts.join("。")}。` : "";
}

function recordText(record, fields) {
  if (!isPlainRecord(record)) return "";
  for (const field of fields) {
    const value = promptValueText(record[field]);
    if (value) return value;
  }
  return "";
}

function firstText(record, fields) {
  return recordText(record, fields);
}

function promptValueText(value) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(promptValueText).filter(Boolean).join("、");
  }
  return "";
}

function normalizeText(value) {
  return String(value ?? "").trim();
}

function normalizeNameKey(value) {
  return normalizeText(value).replace(/\s+/g, "").toLowerCase();
}

function recordMatchesRequestedName(record, requested) {
  const keys = record.lookupKeys ?? [record.key];
  return keys.includes(requested.key);
}

function normalizeSceneToken(value) {
  const textValue = normalizeText(value).toUpperCase();
  const match = /EP\s*0*(\d{1,3})\s*[_-]?\s*SC\s*0*(\d{1,3})/iu.exec(
    textValue,
  );
  if (!match) return textValue;
  return `EP${match[1].padStart(2, "0")}_SC${match[2].padStart(2, "0")}`;
}

function normalizeRequestedNameKeys(names) {
  return names
    .map((name) => promptValueText(name))
    .filter(Boolean)
    .map((name) => ({ name, key: normalizeNameKey(name) }));
}

function normalizeAssetTypes(assetTypes) {
  const rawValues = Array.isArray(assetTypes) ? assetTypes : [assetTypes];
  const normalized = rawValues
    .flatMap((value) => String(value || "all").split(/[,\s]+/u))
    .map((value) => value.trim())
    .filter(Boolean)
    .flatMap((value) => {
      if (value === "all" || value === "全部") return ALL_ASSET_TYPES;
      if (value === "character" || value === "角色")
        return ["character-main", "character-turnaround"];
      if (
        value === "character-main-image" ||
        value === "main" ||
        value === "角色主图"
      )
        return ["character-main"];
      if (
        value === "character-turnaround-image" ||
        value === "turnaround" ||
        value === "three-view" ||
        value === "multi-view" ||
        value === "三视图" ||
        value === "多视图"
      )
        return ["character-turnaround"];
      if (value === "scene" || value === "scenes" || value === "场景")
        return ["scene-image"];
      if (value === "prop" || value === "props" || value === "道具")
        return ["prop-image"];
      if (
        value === "wardrobe" ||
        value === "wardrobes" ||
        value === "wardrobe-state" ||
        value === "wardrobe-image" ||
        value === "换装" ||
        value === "换装图"
      )
        return ["wardrobe-image"];
      return [value];
    });
  const unique = [...new Set(normalized)];
  const invalid = unique.filter((type) => !ASSET_TYPE_CONFIG[type]);
  if (invalid.length) {
    throw new Error(
      `Unsupported asset image prompt type: ${invalid.join(", ")}`,
    );
  }
  return unique.length ? unique : ALL_ASSET_TYPES;
}

function requestedAssetTypes(args) {
  return [
    ...arrayArg(args, "asset-type"),
    ...arrayArg(args, "type"),
    ...arrayArg(args, "kind"),
  ];
}

function requestedNames(args) {
  return [
    ...arrayArg(args, "name"),
    ...arrayArg(args, "asset-name"),
    ...arrayArg(args, "character"),
    ...arrayArg(args, "scene"),
    ...arrayArg(args, "prop"),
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

function safeFileName(value) {
  return String(value || "资产")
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

function printUsage() {
  console.log(`Usage:
  node agent-skills/drama-gen/scripts/build-asset-image-prompts.mjs \\
    --project-root <project> \\
    --asset-type character-turnaround|scene-image|prop-image|character-main|wardrobe-image \\
    [--name <asset-name> ...]

Build deterministic ShotFun short-drama asset image prompts for character main images,
character turnarounds, scene images, prop images, and wardrobe images. The JSON includes
request-level 16:9 landscape parameters for image generation.`);
}
