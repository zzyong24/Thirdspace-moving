#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validateAssetConfirmationProject } from "./validate-asset-confirmation.mjs";

const SOURCE_ASSET_CANDIDATES_JSON =
  "原片分析/全剧/source_asset_candidates.json";
const TARGET_LOCALIZATION_CONTRACT_JSON =
  "转绘方案/全剧/target_localization_contract.json";
const TARGET_ASSET_CONVERSION_JSON =
  "转绘方案/全剧/target_asset_conversion.json";
const SERIES_CHARACTER_REGISTRY_JSON =
  "转绘方案/全剧/series_character_registry.json";
const SERIES_SCENE_REGISTRY_JSON = "转绘方案/全剧/series_scene_registry.json";
const SERIES_PROP_REGISTRY_JSON = "转绘方案/全剧/series_prop_registry.json";
const ASSET_CONFIRMATION_JSON = "转绘方案/全剧/asset_confirmation.json";
const CHARACTER_CONFIRMATION_JSON = "转绘方案/全剧/character_confirmation.json";
const ASSET_CONFIRMATION_MD = "转绘方案/全剧/资产确认表.md";
const CHARACTER_CONFIRMATION_MD = "转绘方案/全剧/角色确认表.md";

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = renderAssetConfirmationProject(projectRoot);
  if (!result.ok) {
    console.error(JSON.stringify(result, null, 2));
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify(result, null, 2));
}

export function renderAssetConfirmationProject(projectRoot) {
  const root = path.resolve(projectRoot);
  const sourceCandidates = readJson(root, SOURCE_ASSET_CANDIDATES_JSON);
  const targetContract = readJson(root, TARGET_LOCALIZATION_CONTRACT_JSON);
  const conversion = readJson(root, TARGET_ASSET_CONVERSION_JSON);
  const sourceById = sourceCandidateMap(sourceCandidates);
  const rendered = renderAssetConfirmation({
    conversion,
    sourceById,
    targetContract,
  });

  const written = [
    [SERIES_CHARACTER_REGISTRY_JSON, rendered.characterRegistry],
    [SERIES_SCENE_REGISTRY_JSON, rendered.sceneRegistry],
    [SERIES_PROP_REGISTRY_JSON, rendered.propRegistry],
    [ASSET_CONFIRMATION_JSON, rendered.assetConfirmation],
    [CHARACTER_CONFIRMATION_JSON, rendered.characterConfirmation],
  ];
  for (const [relativePath, payload] of written)
    writeJson(root, relativePath, payload);
  writeText(root, ASSET_CONFIRMATION_MD, rendered.assetMarkdown);
  writeText(root, CHARACTER_CONFIRMATION_MD, rendered.characterMarkdown);

  const validation = validateAssetConfirmationProject(root);
  return {
    ok: validation.ok,
    written: [
      ...written.map(([relativePath]) => relativePath),
      ASSET_CONFIRMATION_MD,
      CHARACTER_CONFIRMATION_MD,
    ],
    summary: {
      characters: rendered.characterRows.length,
      scenes: rendered.sceneRows.length,
      props: rendered.propRows.length,
      validationErrors: validation.errors.length,
    },
    validation,
  };
}

export function renderAssetConfirmation({
  conversion,
  sourceById,
  targetContract,
}) {
  const characterRows = normalizeTargetRows(
    conversion.targetCharacters,
    "character",
  );
  const sceneRows = normalizeTargetRows(conversion.targetScenes, "scene");
  const propRows = normalizeTargetRows(conversion.targetProps, "prop");
  const allRows = [...characterRows, ...sceneRows, ...propRows];
  const generatedFrom = {
    targetAssetConversionPath: TARGET_ASSET_CONVERSION_JSON,
    sourceAssetCandidatesPath: SOURCE_ASSET_CANDIDATES_JSON,
    targetLocalizationContractPath: TARGET_LOCALIZATION_CONTRACT_JSON,
    promptVersion:
      conversion.inputs?.promptVersion ?? "asset_conversion.v1.prompt",
  };

  const assetRows = allRows.map((row) =>
    toAssetConfirmationRow(row, sourceById, targetContract),
  );
  const characterConfirmationRows = characterRows.map((row) =>
    toCharacterConfirmationRow(row, sourceById, targetContract),
  );

  return {
    characterRows,
    sceneRows,
    propRows,
    characterRegistry: {
      schemaVersion: "series_character_registry.v1",
      generatedFrom,
      targetCharacters: characterRows.map((row) =>
        toCharacterRegistryRow(row, sourceById, targetContract),
      ),
    },
    sceneRegistry: {
      schemaVersion: "series_scene_registry.v1",
      generatedFrom,
      targetScenes: sceneRows.map((row) =>
        toSceneRegistryRow(row, sourceById, targetContract),
      ),
    },
    propRegistry: {
      schemaVersion: "series_prop_registry.v1",
      generatedFrom,
      targetProps: propRows.map((row) => toPropRegistryRow(row, sourceById)),
    },
    assetConfirmation: {
      schemaVersion: "asset_confirmation.v1",
      generatedFrom,
      assets: assetRows,
    },
    characterConfirmation: {
      schemaVersion: "character_confirmation.v1",
      generatedFrom,
      characters: characterConfirmationRows,
    },
    assetMarkdown: renderMarkdown("资产确认表", assetRows),
    characterMarkdown: renderMarkdown(
      "角色确认表",
      assetRows.filter((row) => row.assetType === "character"),
    ),
  };
}

function normalizeTargetRows(rows, assetType) {
  return (Array.isArray(rows) ? rows : []).filter(isRecord).map((row) => ({
    ...row,
    assetType,
    sourceAssetCandidateIds: arrayOfStrings(row.sourceAssetCandidateIds),
  }));
}

function toAssetConfirmationRow(row, sourceById, targetContract) {
  const sourceRows = sourceRowsFor(row, sourceById);
  return {
    assetId: safeAssetId(row.targetAssetId, row.assetType),
    targetAssetConversionId: row.targetAssetId,
    assetType: row.assetType,
    sourceEpisodeIds: unique(
      sourceRows.flatMap((source) => arrayOfStrings(source.sourceEpisodeIds)),
    ),
    sourceCandidateIds: row.sourceAssetCandidateIds,
    sourceNameOrLabel:
      row.sourceNameOrLabel ||
      joinedSourceField(sourceRows, "sourceNameOrLabel"),
    sourceEvidenceTimestamps: unique(
      sourceRows.flatMap((source) =>
        arrayOfStrings(source.sourceEvidenceTimestamps),
      ),
    ),
    sourcePositioning:
      row.sourcePositioning ||
      joinedSourceField(sourceRows, "sourcePositioning"),
    sourceRelationshipNotes: row.sourceRelationshipNotes || "",
    targetName: row.targetName,
    targetDescription:
      row.producerTargetDescription ||
      row.targetDesignSummary ||
      row.targetName,
    targetDescriptionZh:
      row.producerTargetDescription ||
      row.targetDesignSummary ||
      row.targetName,
    producerTargetDescription:
      row.producerTargetDescription ||
      row.targetDesignSummary ||
      row.targetName,
    targetVisualStylePolicy:
      row.targetVisualStylePolicy ||
      targetContract.targetVisualStylePolicy ||
      targetContract.targetPolicy?.targetVisualStylePolicy ||
      "遵守 target_localization_contract",
    recommendedAssetRoute: row.recommendedAssetRoute || "ai_generate",
    userDecision: row.userDecision || "pending",
    uploadedReferencePaths: [],
    canonicalAssetPath: "",
    uploadedReferenceCompliance: "missing",
    aiReferencePromptId: "",
    notesForProducer: row.conversionRationale || "",
  };
}

function toCharacterConfirmationRow(row, sourceById, targetContract) {
  const sourceRows = sourceRowsFor(row, sourceById);
  return {
    characterId: safeAssetId(row.targetAssetId, "character"),
    targetAssetConversionId: row.targetAssetId,
    sourceEpisodeIds: unique(
      sourceRows.flatMap((source) => arrayOfStrings(source.sourceEpisodeIds)),
    ),
    sourceCandidateIds: row.sourceAssetCandidateIds,
    sourceNameOrLabel:
      row.sourceNameOrLabel ||
      joinedSourceField(sourceRows, "sourceNameOrLabel"),
    sourceEvidenceTimestamps: unique(
      sourceRows.flatMap((source) =>
        arrayOfStrings(source.sourceEvidenceTimestamps),
      ),
    ),
    sourceRolePositioning:
      row.sourcePositioning ||
      joinedSourceField(sourceRows, "sourcePositioning"),
    sourceRelationshipNotes: row.sourceRelationshipNotes || "",
    targetLocalizedName: row.targetName,
    targetMarketPersona:
      row.targetMarketPersona ||
      row.producerTargetDescription ||
      row.targetName,
    targetCastingProfile:
      row.targetCastingProfile ||
      targetContract.targetCastingProfile ||
      targetContract.targetPolicy?.targetCastingProfile ||
      "",
    targetWardrobeStyling:
      row.targetWardrobeStyling ||
      targetContract.targetWardrobeStyling ||
      targetContract.targetPolicy?.targetWardrobeStyling ||
      "",
    targetVisualStylePolicy:
      row.targetVisualStylePolicy ||
      targetContract.targetVisualStylePolicy ||
      targetContract.targetPolicy?.targetVisualStylePolicy ||
      "",
    sourceIdentityLeakageRules:
      row.sourceIdentityLeakageRules ||
      targetContract.sourceIdentityLeakageRules ||
      targetContract.targetPolicy?.sourceIdentityLeakageRules ||
      [],
    recommendedAssetRoute: row.recommendedAssetRoute || "ai_generate",
    userDecision: row.userDecision || "pending",
    uploadedReferencePath: "",
    uploadedReferenceCompliance: "missing",
    threeViewGenerationReferencePath: "",
    aiReferencePromptId: "",
    notesForProducer: row.conversionRationale || "",
  };
}

function toCharacterRegistryRow(row, sourceById, targetContract) {
  const confirmation = toCharacterConfirmationRow(
    row,
    sourceById,
    targetContract,
  );
  return {
    characterId: confirmation.characterId,
    targetAssetConversionId: row.targetAssetId,
    sourceCandidateIds: row.sourceAssetCandidateIds,
    name: row.targetName,
    localizedName: row.targetName,
    targetLocalizedName: row.targetName,
    targetMarketPersona: confirmation.targetMarketPersona,
    targetCastingProfile: confirmation.targetCastingProfile,
    targetWardrobeStyling: confirmation.targetWardrobeStyling,
    targetVisualStylePolicy: confirmation.targetVisualStylePolicy,
    sourceIdentityLeakageRules: confirmation.sourceIdentityLeakageRules,
    producerTargetDescription: row.producerTargetDescription || "",
    conversionRationale: row.conversionRationale || "",
  };
}

function toSceneRegistryRow(row, sourceById, targetContract) {
  return {
    sceneId: safeAssetId(row.targetAssetId, "scene"),
    targetAssetConversionId: row.targetAssetId,
    sourceCandidateIds: row.sourceAssetCandidateIds,
    sourceNameOrLabel:
      row.sourceNameOrLabel ||
      joinedSourceField(sourceRowsFor(row, sourceById), "sourceNameOrLabel"),
    conversionAction: row.conversionAction,
    targetName: row.targetName,
    localizedName: row.targetName,
    producerTargetDescription: row.producerTargetDescription || "",
    targetDesignSummary: row.targetDesignSummary || "",
    targetVisualStylePolicy:
      row.targetVisualStylePolicy ||
      targetContract.targetVisualStylePolicy ||
      targetContract.targetPolicy?.targetVisualStylePolicy ||
      "",
    targetVisibleTextPolicy: row.targetVisibleTextPolicy || "",
    conversionRationale: row.conversionRationale || "",
  };
}

function toPropRegistryRow(row, sourceById) {
  return {
    propId: safeAssetId(row.targetAssetId, "prop"),
    targetAssetConversionId: row.targetAssetId,
    sourceCandidateIds: row.sourceAssetCandidateIds,
    sourceNameOrLabel:
      row.sourceNameOrLabel ||
      joinedSourceField(sourceRowsFor(row, sourceById), "sourceNameOrLabel"),
    conversionAction: row.conversionAction,
    targetName: row.targetName,
    localizedName: row.targetName,
    producerTargetDescription: row.producerTargetDescription || "",
    targetDesignSummary: row.targetDesignSummary || "",
    targetVisibleTextPolicy: row.targetVisibleTextPolicy || "",
    conversionRationale: row.conversionRationale || "",
  };
}

function renderMarkdown(title, assetRows) {
  const lines = [
    `# ${title}`,
    "",
    "| 资产类型 | 原片名称 | 原片定位 | 目标名称 | 目标说明 |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const row of assetRows) {
    lines.push(
      `| ${assetTypeLabel(row.assetType)} | ${escapeCell(row.sourceNameOrLabel)} | ${escapeCell(row.sourcePositioning)} | ${escapeCell(row.targetName)} | ${escapeCell(row.producerTargetDescription || row.targetDescription)} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

function sourceCandidateMap(payload) {
  const result = new Map();
  for (const field of ["characters", "scenes", "props"]) {
    for (const row of Array.isArray(payload?.[field]) ? payload[field] : []) {
      if (row?.sourceCandidateId) result.set(row.sourceCandidateId, row);
    }
  }
  return result;
}

function sourceRowsFor(row, sourceById) {
  return row.sourceAssetCandidateIds
    .map((id) => sourceById.get(id))
    .filter(Boolean);
}

function joinedSourceField(sourceRows, field) {
  return unique(
    sourceRows.map((source) => stringValue(source[field])).filter(Boolean),
  ).join(" / ");
}

function safeAssetId(targetAssetId, assetType) {
  const raw = stringValue(targetAssetId) || `${assetType}:001`;
  return raw
    .replace(/[^A-Za-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function assetTypeLabel(assetType) {
  if (assetType === "character") return "角色";
  if (assetType === "scene") return "场景";
  if (assetType === "prop") return "道具";
  return assetType;
}

function escapeCell(value) {
  return stringValue(value).replace(/\|/g, "｜").replace(/\r?\n/g, " ");
}

function readJson(root, relativePath) {
  const fullPath = path.join(root, relativePath);
  if (!existsSync(fullPath))
    throw new Error(`Missing required file: ${relativePath}`);
  return JSON.parse(readFileSync(fullPath, "utf8"));
}

function writeJson(root, relativePath, payload) {
  writeText(root, relativePath, `${JSON.stringify(payload, null, 2)}\n`);
}

function writeText(root, relativePath, content) {
  const fullPath = path.join(root, relativePath);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, "utf8");
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) args[key] = true;
    else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function arrayOfStrings(value) {
  return (
    Array.isArray(value)
      ? value
      : value === undefined || value === null
        ? []
        : [value]
  )
    .map(stringValue)
    .filter(Boolean);
}

function unique(values) {
  return [...new Set(values)];
}

function stringValue(value) {
  return typeof value === "string"
    ? value.trim()
    : value === undefined || value === null
      ? ""
      : String(value).trim();
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
