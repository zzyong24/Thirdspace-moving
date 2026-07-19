#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  collectSourceCandidateIds,
  validateSourceAssetCandidatesPayload,
} from "./build-source-asset-candidates.mjs";

const REQUIRED_MARKDOWN_COLUMNS = [
  "资产类型",
  "原片名称",
  "原片定位",
  "目标名称",
  "目标说明",
];

const ASSET_CONFIRMATION_FILE = "转绘方案/全剧/资产确认表.md";
const CHARACTER_CONFIRMATION_FILE = "转绘方案/全剧/角色确认表.md";
const ASSET_CONFIRMATION_JSON = "转绘方案/全剧/asset_confirmation.json";
const CHARACTER_CONFIRMATION_JSON = "转绘方案/全剧/character_confirmation.json";
const SOURCE_ASSET_CANDIDATES_JSON =
  "原片分析/全剧/source_asset_candidates.json";
const TARGET_ASSET_CONVERSION_JSON =
  "转绘方案/全剧/target_asset_conversion.json";

const ASSET_TYPES = new Set(["character", "scene", "prop"]);
const ASSET_ROUTES = new Set(["user_upload", "ai_generate"]);
const CONVERSION_ACTIONS = new Set([
  "preserve",
  "localize",
  "replace",
  "remove",
]);
const USER_DECISIONS = new Set([
  "pending",
  "user_upload",
  "ai_generate",
  "upload_as_reference_then_ai_generate",
  "needs_reupload",
  "merge",
  "remove",
]);
const ASSET_UPLOAD_COMPLIANCE = new Set([
  "compliant_production_asset",
  "non_compliant_reference_only",
  "missing",
  "unknown",
]);
const CHARACTER_UPLOAD_COMPLIANCE = new Set([
  "compliant_three_view",
  "non_compliant_single_reference",
  "missing",
  "unknown",
]);

const REQUIRED_ASSET_FIELDS = [
  "assetId",
  "targetAssetConversionId",
  "assetType",
  "sourceEpisodeIds",
  "sourceNameOrLabel",
  "sourceEvidenceTimestamps",
  "sourceCandidateIds",
  "sourcePositioning",
  "sourceRelationshipNotes",
  "targetName",
  "targetDescription",
  "targetVisualStylePolicy",
  "recommendedAssetRoute",
  "userDecision",
  "uploadedReferencePaths",
  "canonicalAssetPath",
  "uploadedReferenceCompliance",
  "aiReferencePromptId",
  "notesForProducer",
];

const REQUIRED_CHARACTER_FIELDS = [
  "characterId",
  "targetAssetConversionId",
  "sourceEpisodeIds",
  "sourceNameOrLabel",
  "sourceEvidenceTimestamps",
  "sourceRolePositioning",
  "sourceRelationshipNotes",
  "targetLocalizedName",
  "targetMarketPersona",
  "targetCastingProfile",
  "targetWardrobeStyling",
  "targetVisualStylePolicy",
  "sourceIdentityLeakageRules",
  "recommendedAssetRoute",
  "userDecision",
  "uploadedReferencePath",
  "uploadedReferenceCompliance",
  "threeViewGenerationReferencePath",
  "aiReferencePromptId",
  "notesForProducer",
];

const REQUIRED_NON_EMPTY_ASSET_FIELDS = [
  "assetId",
  "assetType",
  "sourceNameOrLabel",
  "sourcePositioning",
  "targetName",
  "targetDescription",
  "targetVisualStylePolicy",
  "recommendedAssetRoute",
  "userDecision",
  "uploadedReferenceCompliance",
];

const REQUIRED_NON_EMPTY_CHARACTER_FIELDS = [
  "characterId",
  "sourceNameOrLabel",
  "sourceRolePositioning",
  "targetLocalizedName",
  "targetMarketPersona",
  "targetCastingProfile",
  "targetWardrobeStyling",
  "targetVisualStylePolicy",
  "sourceIdentityLeakageRules",
  "recommendedAssetRoute",
  "userDecision",
  "uploadedReferenceCompliance",
];

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateAssetConfirmationProject(projectRoot);
  if (!result.ok) {
    console.error(JSON.stringify(result, null, 2));
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify(result, null, 2));
}

export function validateAssetConfirmationProject(projectRoot) {
  const errors = [];
  const checked = [];

  const assetMarkdown = validateMarkdownConfirmation({
    projectRoot,
    relativePath: ASSET_CONFIRMATION_FILE,
    characterOnly: false,
    errors,
    checked,
  });
  const characterMarkdown = validateMarkdownConfirmation({
    projectRoot,
    relativePath: CHARACTER_CONFIRMATION_FILE,
    characterOnly: true,
    errors,
    checked,
  });
  const sourceCandidates = validateSourceAssetCandidatesJson({
    projectRoot,
    errors,
    checked,
  });
  const targetConversion = validateTargetAssetConversionJson({
    projectRoot,
    sourceCandidates,
    errors,
    checked,
  });
  const assetRows = validateAssetConfirmationJson({
    projectRoot,
    errors,
    checked,
  });
  const characterRows = validateCharacterConfirmationJson({
    projectRoot,
    errors,
    checked,
  });

  validateAssetMarkdownMatchesJson(assetMarkdown, assetRows, errors);
  validateCharacterMarkdownMatchesJson(
    characterMarkdown,
    characterRows,
    errors,
  );
  validateCharacterJsonCoveredByAssetJson(characterRows, assetRows, errors);
  validateAssetRowsTraceToSourceCandidates(assetRows, sourceCandidates, errors);
  validateAssetRowsTraceToTargetConversion(assetRows, targetConversion, errors);
  validateCharacterRowsTraceToTargetConversion(
    characterRows,
    targetConversion,
    errors,
  );

  return {
    ok: errors.length === 0,
    checked,
    summary: {
      assetMarkdownRows: assetMarkdown.length,
      characterMarkdownRows: characterMarkdown.length,
      assetJsonRows: assetRows.length,
      characterJsonRows: characterRows.length,
      sourceCandidateRows: sourceCandidates.ids.size,
      targetConversionRows: targetConversion.targetAssetIds.size,
      excludedSourceCandidates:
        targetConversion.excludedSourceCandidateIds.size,
    },
    errors,
  };
}

function validateSourceAssetCandidatesJson({ projectRoot, errors, checked }) {
  checked.push(SOURCE_ASSET_CANDIDATES_JSON);
  const payload = readJsonFile(
    projectRoot,
    SOURCE_ASSET_CANDIDATES_JSON,
    errors,
  );
  if (!payload)
    return { ids: new Set(), requiredIds: new Set(), rowsById: new Map() };
  const candidateErrors = validateSourceAssetCandidatesPayload(payload);
  for (const error of candidateErrors) {
    errors.push({ file: SOURCE_ASSET_CANDIDATES_JSON, ...error });
  }
  const rows = allSourceCandidateRows(payload);
  return {
    ids: collectSourceCandidateIds(payload),
    requiredIds: new Set(
      rows
        .filter((row) => row.productionAssetRequired === true)
        .map((row) => row.sourceCandidateId)
        .filter(Boolean),
    ),
    rowsById: new Map(
      rows.map((row) => [row.sourceCandidateId, row]).filter(([id]) => id),
    ),
  };
}

function validateTargetAssetConversionJson({
  projectRoot,
  sourceCandidates,
  errors,
  checked,
}) {
  checked.push(TARGET_ASSET_CONVERSION_JSON);
  const payload = readJsonFile(
    projectRoot,
    TARGET_ASSET_CONVERSION_JSON,
    errors,
  );
  const result = {
    targetAssetIds: new Set(),
    sourceCandidateIds: new Set(),
    excludedSourceCandidateIds: new Set(),
    rowsByTargetAssetId: new Map(),
  };
  if (!payload) return result;
  if (payload.schemaVersion !== "target_asset_conversion.v1") {
    errors.push({
      file: TARGET_ASSET_CONVERSION_JSON,
      error: 'schemaVersion must be "target_asset_conversion.v1"',
      actual: payload.schemaVersion,
    });
  }
  if (payload.inputs?.promptVersion !== "asset_conversion.v1.prompt") {
    errors.push({
      file: TARGET_ASSET_CONVERSION_JSON,
      error: 'inputs.promptVersion must be "asset_conversion.v1.prompt"',
      actual: payload.inputs?.promptVersion,
    });
  }
  const targetRows = [
    ...validateTargetRows(payload.targetCharacters, "character", errors),
    ...validateTargetRows(payload.targetScenes, "scene", errors),
    ...validateTargetRows(payload.targetProps, "prop", errors),
  ];
  for (const row of targetRows) {
    result.targetAssetIds.add(row.targetAssetId);
    result.rowsByTargetAssetId.set(row.targetAssetId, row);
    for (const sourceCandidateId of row.sourceAssetCandidateIds) {
      result.sourceCandidateIds.add(sourceCandidateId);
      if (!sourceCandidates.ids.has(sourceCandidateId)) {
        errors.push({
          file: TARGET_ASSET_CONVERSION_JSON,
          targetAssetId: row.targetAssetId,
          error:
            "sourceAssetCandidateId is not present in source_asset_candidates.json",
          sourceCandidateId,
        });
      }
    }
  }

  const excludedRows = Array.isArray(payload.excludedSourceCandidates)
    ? payload.excludedSourceCandidates
    : [];
  if (!Array.isArray(payload.excludedSourceCandidates)) {
    errors.push({
      file: TARGET_ASSET_CONVERSION_JSON,
      error: "excludedSourceCandidates must be an array",
    });
  }
  for (const [index, row] of excludedRows.entries()) {
    const sourceCandidateId = stringValue(row?.sourceAssetCandidateId);
    if (!sourceCandidateId) {
      errors.push({
        file: TARGET_ASSET_CONVERSION_JSON,
        scope: `excludedSourceCandidates[${index}]`,
        error: "missing required field: sourceAssetCandidateId",
      });
      continue;
    }
    result.excludedSourceCandidateIds.add(sourceCandidateId);
    if (!sourceCandidates.ids.has(sourceCandidateId)) {
      errors.push({
        file: TARGET_ASSET_CONVERSION_JSON,
        scope: `excludedSourceCandidates[${index}]`,
        error:
          "excluded source candidate is not present in source_asset_candidates.json",
        sourceCandidateId,
      });
    }
    if (!stringValue(row.exclusionReason)) {
      errors.push({
        file: TARGET_ASSET_CONVERSION_JSON,
        scope: `excludedSourceCandidates[${index}]`,
        error: "missing required field: exclusionReason",
      });
    }
  }

  for (const requiredId of sourceCandidates.requiredIds) {
    if (
      result.sourceCandidateIds.has(requiredId) ||
      result.excludedSourceCandidateIds.has(requiredId)
    ) {
      continue;
    }
    errors.push({
      file: TARGET_ASSET_CONVERSION_JSON,
      error:
        "productionAssetRequired source candidate must be converted or explicitly excluded",
      sourceCandidateId: requiredId,
    });
  }

  return result;
}

function validateTargetRows(rows, assetType, errors) {
  const field =
    assetType === "character"
      ? "targetCharacters"
      : assetType === "scene"
        ? "targetScenes"
        : "targetProps";
  if (!Array.isArray(rows)) {
    errors.push({
      file: TARGET_ASSET_CONVERSION_JSON,
      field,
      error: `${field} must be an array`,
    });
    return [];
  }
  const normalized = [];
  for (const [index, row] of rows.entries()) {
    const scope = `${field}[${index}]`;
    if (!isObject(row) || Array.isArray(row)) {
      errors.push({
        file: TARGET_ASSET_CONVERSION_JSON,
        scope,
        error: "row must be an object",
      });
      continue;
    }
    const requiredFields = [
      "targetAssetId",
      "sourceAssetCandidateIds",
      "sourceNameOrLabel",
      "sourcePositioning",
      "targetName",
      "producerTargetDescription",
      "targetDesignSummary",
      "conversionRationale",
      "recommendedAssetRoute",
      "userDecision",
    ];
    if (assetType === "character") {
      requiredFields.push(
        "targetMarketPersona",
        "targetCastingProfile",
        "targetWardrobeStyling",
        "targetVisualStylePolicy",
        "sourceIdentityLeakageRules",
      );
    } else {
      requiredFields.push("conversionAction");
    }
    if (assetType === "scene") {
      requiredFields.push("targetVisualStylePolicy", "targetVisibleTextPolicy");
    }
    if (assetType === "prop") {
      requiredFields.push("targetVisibleTextPolicy");
    }
    validateRequiredFields(
      TARGET_ASSET_CONVERSION_JSON,
      scope,
      row,
      requiredFields,
      errors,
    );
    validateNonEmptyFields(
      TARGET_ASSET_CONVERSION_JSON,
      scope,
      row,
      requiredFields.filter(
        (fieldName) => fieldName !== "sourceIdentityLeakageRules",
      ),
      errors,
    );
    validateArrayField(
      TARGET_ASSET_CONVERSION_JSON,
      scope,
      row,
      "sourceAssetCandidateIds",
      errors,
    );
    validateEnum(
      TARGET_ASSET_CONVERSION_JSON,
      scope,
      row,
      "recommendedAssetRoute",
      ASSET_ROUTES,
      errors,
    );
    validateEnum(
      TARGET_ASSET_CONVERSION_JSON,
      scope,
      row,
      "userDecision",
      USER_DECISIONS,
      errors,
    );
    if (assetType !== "character") {
      validateEnum(
        TARGET_ASSET_CONVERSION_JSON,
        scope,
        row,
        "conversionAction",
        CONVERSION_ACTIONS,
        errors,
      );
    }
    const targetAssetId = stringValue(row.targetAssetId);
    if (targetAssetId && !targetAssetId.startsWith(`${assetType}:`)) {
      errors.push({
        file: TARGET_ASSET_CONVERSION_JSON,
        scope,
        error: `targetAssetId must start with ${assetType}:`,
        targetAssetId,
      });
    }
    const sourceAssetCandidateIds = Array.isArray(row.sourceAssetCandidateIds)
      ? row.sourceAssetCandidateIds.map(stringValue).filter(Boolean)
      : [];
    if (sourceAssetCandidateIds.length === 0) {
      errors.push({
        file: TARGET_ASSET_CONVERSION_JSON,
        scope,
        error: "sourceAssetCandidateIds must be a non-empty array",
      });
    }
    normalized.push({
      ...row,
      assetType,
      targetAssetId,
      sourceAssetCandidateIds,
    });
  }
  return normalized;
}

function validateMarkdownConfirmation({
  projectRoot,
  relativePath,
  characterOnly,
  errors,
  checked,
}) {
  const fullPath = path.join(projectRoot, relativePath);
  checked.push(relativePath);
  if (!existsSync(fullPath)) {
    errors.push({ file: relativePath, error: "missing required file" });
    return [];
  }

  const source = readFileSync(fullPath, "utf8");
  const table = findConfirmationTable(source);
  if (!table) {
    errors.push({
      file: relativePath,
      error: `missing Markdown table with exact columns: ${REQUIRED_MARKDOWN_COLUMNS.join(" | ")}`,
    });
    return [];
  }

  if (!sameStringArray(table.headers, REQUIRED_MARKDOWN_COLUMNS)) {
    errors.push({
      file: relativePath,
      line: table.line,
      error: `table headers must be exactly: ${REQUIRED_MARKDOWN_COLUMNS.join(" | ")}`,
      actual: table.headers,
    });
  }
  if (table.rows.length === 0) {
    errors.push({
      file: relativePath,
      line: table.line,
      error: "table must contain at least one row",
    });
  }

  for (const row of table.rows) {
    for (const column of REQUIRED_MARKDOWN_COLUMNS) {
      if (!String(row[column] ?? "").trim()) {
        errors.push({
          file: relativePath,
          line: row.line,
          error: `empty producer-facing table cell: ${column}`,
        });
      }
    }
    if (characterOnly && normalizeAssetType(row["资产类型"]) !== "character") {
      errors.push({
        file: relativePath,
        line: row.line,
        error: "角色确认表.md must only contain rows where 资产类型 is 角色",
        actual: row["资产类型"],
      });
    }
  }

  return table.rows;
}

function validateAssetConfirmationJson({ projectRoot, errors, checked }) {
  checked.push(ASSET_CONFIRMATION_JSON);
  const payload = readJsonFile(projectRoot, ASSET_CONFIRMATION_JSON, errors);
  if (!payload) return [];
  const rows = getArrayField(payload, [
    "assets",
    "rows",
    "assetRows",
    "asset_rows",
  ]);
  if (!rows) {
    errors.push({
      file: ASSET_CONFIRMATION_JSON,
      error:
        "JSON must contain an array field named assets, rows, assetRows, or asset_rows",
    });
    return [];
  }
  if (rows.length === 0) {
    errors.push({
      file: ASSET_CONFIRMATION_JSON,
      error: "asset rows array must not be empty",
    });
  }
  for (const [index, row] of rows.entries()) {
    const scope = `row ${index}`;
    validateObjectRow(ASSET_CONFIRMATION_JSON, scope, row, errors);
    if (!isObject(row)) continue;
    validateRequiredFields(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      REQUIRED_ASSET_FIELDS,
      errors,
    );
    validateNonEmptyFields(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      REQUIRED_NON_EMPTY_ASSET_FIELDS,
      errors,
    );
    validateArrayField(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      "sourceEpisodeIds",
      errors,
    );
    validateArrayField(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      "sourceEvidenceTimestamps",
      errors,
    );
    validateArrayField(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      "sourceCandidateIds",
      errors,
    );
    validateArrayField(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      "uploadedReferencePaths",
      errors,
    );
    validateEnum(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      "assetType",
      ASSET_TYPES,
      errors,
    );
    validateEnum(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      "recommendedAssetRoute",
      ASSET_ROUTES,
      errors,
    );
    validateEnum(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      "userDecision",
      USER_DECISIONS,
      errors,
    );
    validateEnum(
      ASSET_CONFIRMATION_JSON,
      scope,
      row,
      "uploadedReferenceCompliance",
      ASSET_UPLOAD_COMPLIANCE,
      errors,
    );
  }
  return rows.filter(isObject);
}

function validateAssetRowsTraceToSourceCandidates(
  assetRows,
  sourceCandidates,
  errors,
) {
  if (assetRows.length === 0) return;
  for (const [index, row] of assetRows.entries()) {
    if (
      !Array.isArray(row.sourceCandidateIds) ||
      row.sourceCandidateIds.length === 0
    ) {
      errors.push({
        file: ASSET_CONFIRMATION_JSON,
        row: index,
        error: "asset row must include non-empty sourceCandidateIds",
        assetId: row.assetId,
      });
      continue;
    }
    for (const sourceCandidateId of row.sourceCandidateIds) {
      if (!sourceCandidates.ids.has(sourceCandidateId)) {
        errors.push({
          file: ASSET_CONFIRMATION_JSON,
          row: index,
          error:
            "sourceCandidateId is not present in source_asset_candidates.json",
          assetId: row.assetId,
          sourceCandidateId,
        });
      }
    }
  }
}

function validateAssetRowsTraceToTargetConversion(
  assetRows,
  targetConversion,
  errors,
) {
  if (assetRows.length === 0) return;
  for (const [index, row] of assetRows.entries()) {
    const conversionId = stringValue(row.targetAssetConversionId);
    if (!conversionId) continue;
    const conversionRow =
      targetConversion.rowsByTargetAssetId.get(conversionId);
    if (!conversionRow) {
      errors.push({
        file: ASSET_CONFIRMATION_JSON,
        row: index,
        assetId: row.assetId,
        targetAssetConversionId: conversionId,
        error:
          "asset row targetAssetConversionId is not present in target_asset_conversion.json",
      });
      continue;
    }
    if (conversionRow.assetType !== row.assetType) {
      errors.push({
        file: ASSET_CONFIRMATION_JSON,
        row: index,
        assetId: row.assetId,
        targetAssetConversionId: conversionId,
        error:
          "asset row assetType does not match target_asset_conversion.json",
        expected: conversionRow.assetType,
        actual: row.assetType,
      });
    }
    const expectedSourceIds = new Set(conversionRow.sourceAssetCandidateIds);
    for (const sourceCandidateId of row.sourceCandidateIds ?? []) {
      if (expectedSourceIds.has(sourceCandidateId)) continue;
      errors.push({
        file: ASSET_CONFIRMATION_JSON,
        row: index,
        assetId: row.assetId,
        targetAssetConversionId: conversionId,
        error:
          "asset row sourceCandidateIds are not covered by target_asset_conversion.json",
        sourceCandidateId,
      });
    }
  }
}

function validateCharacterConfirmationJson({ projectRoot, errors, checked }) {
  checked.push(CHARACTER_CONFIRMATION_JSON);
  const payload = readJsonFile(
    projectRoot,
    CHARACTER_CONFIRMATION_JSON,
    errors,
  );
  if (!payload) return [];
  const rows = getArrayField(payload, ["characters", "rows"]);
  if (!rows) {
    errors.push({
      file: CHARACTER_CONFIRMATION_JSON,
      error: "JSON must contain an array field named characters or rows",
    });
    return [];
  }
  if (rows.length === 0) {
    errors.push({
      file: CHARACTER_CONFIRMATION_JSON,
      error: "character rows array must not be empty",
    });
  }
  for (const [index, row] of rows.entries()) {
    const scope = `row ${index}`;
    validateObjectRow(CHARACTER_CONFIRMATION_JSON, scope, row, errors);
    if (!isObject(row)) continue;
    validateRequiredFields(
      CHARACTER_CONFIRMATION_JSON,
      scope,
      row,
      REQUIRED_CHARACTER_FIELDS,
      errors,
    );
    validateNonEmptyFields(
      CHARACTER_CONFIRMATION_JSON,
      scope,
      row,
      REQUIRED_NON_EMPTY_CHARACTER_FIELDS,
      errors,
    );
    validateArrayField(
      CHARACTER_CONFIRMATION_JSON,
      scope,
      row,
      "sourceEpisodeIds",
      errors,
    );
    validateArrayField(
      CHARACTER_CONFIRMATION_JSON,
      scope,
      row,
      "sourceEvidenceTimestamps",
      errors,
    );
    validateEnum(
      CHARACTER_CONFIRMATION_JSON,
      scope,
      row,
      "recommendedAssetRoute",
      ASSET_ROUTES,
      errors,
    );
    validateEnum(
      CHARACTER_CONFIRMATION_JSON,
      scope,
      row,
      "userDecision",
      USER_DECISIONS,
      errors,
    );
    validateEnum(
      CHARACTER_CONFIRMATION_JSON,
      scope,
      row,
      "uploadedReferenceCompliance",
      CHARACTER_UPLOAD_COMPLIANCE,
      errors,
    );
  }
  return rows.filter(isObject);
}

function validateAssetMarkdownMatchesJson(markdownRows, assetRows, errors) {
  if (markdownRows.length === 0 || assetRows.length === 0) return;
  const jsonKeys = new Set(
    assetRows.map((row) =>
      rowKey({
        assetType: row.assetType,
        sourceName: row.sourceNameOrLabel,
        targetName: row.targetName,
      }),
    ),
  );
  for (const row of markdownRows) {
    const key = rowKey({
      assetType: normalizeAssetType(row["资产类型"]),
      sourceName: row["原片名称"],
      targetName: row["目标名称"],
    });
    if (!jsonKeys.has(key)) {
      errors.push({
        file: ASSET_CONFIRMATION_FILE,
        line: row.line,
        error: "table row is not represented in asset_confirmation.json",
        sourceName: row["原片名称"],
        targetName: row["目标名称"],
      });
    }
  }
}

function validateCharacterMarkdownMatchesJson(
  markdownRows,
  characterRows,
  errors,
) {
  if (markdownRows.length === 0 || characterRows.length === 0) return;
  const jsonKeys = new Set(
    characterRows.map((row) =>
      sourceTargetKey({
        sourceName: row.sourceNameOrLabel,
        targetName: row.targetLocalizedName,
      }),
    ),
  );
  for (const row of markdownRows) {
    const key = sourceTargetKey({
      sourceName: row["原片名称"],
      targetName: row["目标名称"],
    });
    if (!jsonKeys.has(key)) {
      errors.push({
        file: CHARACTER_CONFIRMATION_FILE,
        line: row.line,
        error: "table row is not represented in character_confirmation.json",
        sourceName: row["原片名称"],
        targetName: row["目标名称"],
      });
    }
  }
}

function validateCharacterJsonCoveredByAssetJson(
  characterRows,
  assetRows,
  errors,
) {
  if (characterRows.length === 0 || assetRows.length === 0) return;
  const assetCharacterKeys = new Set(
    assetRows
      .filter((row) => row.assetType === "character")
      .map((row) =>
        sourceTargetKey({
          sourceName: row.sourceNameOrLabel,
          targetName: row.targetName,
        }),
      ),
  );
  for (const [index, row] of characterRows.entries()) {
    const key = sourceTargetKey({
      sourceName: row.sourceNameOrLabel,
      targetName: row.targetLocalizedName,
    });
    if (!assetCharacterKeys.has(key)) {
      errors.push({
        file: CHARACTER_CONFIRMATION_JSON,
        row: index,
        error:
          "character_confirmation.json row is not covered by a character row in asset_confirmation.json",
        sourceName: row.sourceNameOrLabel,
        targetName: row.targetLocalizedName,
      });
    }
  }
}

function validateCharacterRowsTraceToTargetConversion(
  characterRows,
  targetConversion,
  errors,
) {
  if (characterRows.length === 0) return;
  for (const [index, row] of characterRows.entries()) {
    const conversionId = stringValue(row.targetAssetConversionId);
    if (!conversionId) continue;
    const conversionRow =
      targetConversion.rowsByTargetAssetId.get(conversionId);
    if (!conversionRow) {
      errors.push({
        file: CHARACTER_CONFIRMATION_JSON,
        row: index,
        characterId: row.characterId,
        targetAssetConversionId: conversionId,
        error:
          "character row targetAssetConversionId is not present in target_asset_conversion.json",
      });
    } else if (conversionRow.assetType !== "character") {
      errors.push({
        file: CHARACTER_CONFIRMATION_JSON,
        row: index,
        characterId: row.characterId,
        targetAssetConversionId: conversionId,
        error:
          "character row targetAssetConversionId does not point to a character conversion row",
      });
    }
  }
}

function findConfirmationTable(source) {
  const lines = source.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!isMarkdownTableLine(line)) continue;
    const separator = lines[index + 1];
    if (!isMarkdownSeparatorLine(separator)) continue;
    const headers = splitMarkdownTableLine(line);
    const rows = [];
    for (let rowIndex = index + 2; rowIndex < lines.length; rowIndex += 1) {
      if (!isMarkdownTableLine(lines[rowIndex])) break;
      const cells = splitMarkdownTableLine(lines[rowIndex]);
      const row = { line: rowIndex + 1 };
      for (const [cellIndex, header] of headers.entries()) {
        row[header] = cells[cellIndex] ?? "";
      }
      rows.push(row);
    }
    if (sameStringArray(headers, REQUIRED_MARKDOWN_COLUMNS)) {
      return { headers, rows, line: index + 1 };
    }
    if (headers.some((header) => REQUIRED_MARKDOWN_COLUMNS.includes(header))) {
      return { headers, rows, line: index + 1 };
    }
  }
  return null;
}

function isMarkdownTableLine(line) {
  return typeof line === "string" && /^\s*\|.*\|\s*$/.test(line);
}

function isMarkdownSeparatorLine(line) {
  return (
    typeof line === "string" &&
    /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)
  );
}

function splitMarkdownTableLine(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function readJsonFile(projectRoot, relativePath, errors) {
  const fullPath = path.join(projectRoot, relativePath);
  if (!existsSync(fullPath)) {
    errors.push({ file: relativePath, error: "missing required file" });
    return null;
  }
  try {
    const payload = JSON.parse(readFileSync(fullPath, "utf8"));
    if (!isObject(payload) || Array.isArray(payload)) {
      errors.push({
        file: relativePath,
        error: "JSON must be a top-level object",
      });
      return null;
    }
    return payload;
  } catch (error) {
    errors.push({
      file: relativePath,
      error: `invalid JSON: ${error.message}`,
    });
    return null;
  }
}

function getArrayField(payload, fields) {
  for (const field of fields) {
    if (Array.isArray(payload[field])) return payload[field];
  }
  return null;
}

function allSourceCandidateRows(payload) {
  return ["characters", "scenes", "props"].flatMap((field) =>
    Array.isArray(payload?.[field]) ? payload[field].filter(isObject) : [],
  );
}

function validateObjectRow(file, scope, row, errors) {
  if (!isObject(row) || Array.isArray(row)) {
    errors.push({ file, scope, error: "row must be an object" });
  }
}

function validateRequiredFields(file, scope, row, fields, errors) {
  for (const field of fields) {
    if (!(field in row)) {
      errors.push({ file, scope, error: `missing required field: ${field}` });
    }
  }
}

function validateNonEmptyFields(file, scope, row, fields, errors) {
  for (const field of fields) {
    if (field in row && !String(row[field] ?? "").trim()) {
      errors.push({ file, scope, error: `field must be non-empty: ${field}` });
    }
  }
}

function validateArrayField(file, scope, row, field, errors) {
  if (field in row && !Array.isArray(row[field])) {
    errors.push({ file, scope, error: `field must be an array: ${field}` });
  }
}

function validateEnum(file, scope, row, field, allowedValues, errors) {
  if (field in row && !allowedValues.has(row[field])) {
    errors.push({
      file,
      scope,
      error: `invalid ${field}: ${row[field]}`,
      allowed: Array.from(allowedValues),
    });
  }
}

function sameStringArray(left, right) {
  return (
    left.length === right.length &&
    left.every((item, index) => item === right[index])
  );
}

function normalizeAssetType(value) {
  const text = String(value ?? "")
    .trim()
    .toLowerCase();
  if (text === "角色" || text === "character" || text === "characters")
    return "character";
  if (text === "场景" || text === "scene" || text === "scenes") return "scene";
  if (text === "道具" || text === "prop" || text === "props") return "prop";
  return text;
}

function rowKey({ assetType, sourceName, targetName }) {
  return [
    normalizeAssetType(assetType),
    normalizeComparableText(sourceName),
    normalizeComparableText(targetName),
  ].join("::");
}

function sourceTargetKey({ sourceName, targetName }) {
  return [
    normalizeComparableText(sourceName),
    normalizeComparableText(targetName),
  ].join("::");
}

function normalizeComparableText(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function stringValue(value) {
  if (typeof value === "string") return value.trim();
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function isObject(value) {
  return value !== null && typeof value === "object";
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
