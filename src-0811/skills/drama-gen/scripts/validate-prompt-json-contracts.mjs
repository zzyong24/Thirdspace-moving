#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PROMPT_TRACE_DIR = ".shotfun/runs/prompt_json_writes";
const ASSET_IDENTIFICATION_TRACE_DIR = ".shotfun/runs/asset_identification";

const FORBIDDEN_PROMPT_WRAPPER_FIELDS = new Set([
  "schemaVersion",
  "episode",
  "projectConfig",
  "projectName",
  "source",
  "sourcePath",
  "sourceGroupingPlan",
  "visualStyle",
  "aspectRatio",
  "scriptLanguage",
  "reviewStatus",
  "summary",
  "style",
  "runId",
  "generatedAt",
  "status",
  "audit",
]);

const BACKEND_ASSET_REQUIRED_FIELDS = ["name"];

const WARDROBE_REQUIRED_FIELDS = [
  "name",
  "from_sc",
  "to_sc",
  "redesign_reason",
  "clothing",
  "reuse_existing",
];

const WARDROBE_FORBIDDEN_TOP_LEVEL_FIELDS = [
  "sourceStoryboard",
  "useDefaultClothing",
  "changeClothingReason",
  "characterWardrobe",
  "generatedImageManifest",
];

const WARDROBE_FORBIDDEN_FIELDS = [
  "id",
  "character",
  "characterId",
  "characterName",
  "looks",
  "sceneRange",
  "set",
  "costumeProps",
  "notes",
  "visualDescription",
  "usedInShots",
  "continuityNotes",
  "imagePath",
  "imageStatus",
  "imageTaskNo",
  "imageUrl",
  "updatedAt",
  "status",
];

const CONTRACTS = [
  {
    name: "characters",
    match: (file) => normalizePath(file) === "资产/角色/角色定义.json",
    promptFiles: ["prompts/添加角色提示词.txt"],
    assetIdentification: {
      kind: "character",
      taskCodes: ["character_design_new", "llm_character_design_new_en", "xiaofan_character_design_v1", "xiaofan_character_design_v1_en"],
    },
    validate: validateCharacters,
  },
  {
    name: "scenes",
    match: (file) => normalizePath(file) === "资产/场景/场景定义.json",
    promptFiles: ["prompts/添加场景提示词.txt"],
    assetIdentification: {
      kind: "scene",
      taskCodes: ["set_design", "llm_set_design_en", "xiaofan_set_design_v1", "xiaofan_set_design_v1_en"],
    },
    validate: validateScenes,
  },
  {
    name: "props",
    match: (file) => normalizePath(file) === "资产/道具/道具定义.json",
    promptFiles: ["prompts/添加道具提示词.txt"],
    assetIdentification: {
      kind: "prop",
      taskCodes: ["prop_design", "llm_prop_design_en", "xiaofan_prop_design_v1", "xiaofan_prop_design_v1_en"],
    },
    validate: validateProps,
  },
  {
    name: "wardrobe",
    match: (file) =>
      /^资产\/换装\/EP\d{2}_换装\.json$/i.test(normalizePath(file)),
    promptFiles: ["prompts/角色状态服装生成提示词.txt"],
    validate: validateWardrobe,
  },
  {
    name: "storyboard",
    match: (file) =>
      /^分镜\/(?:storyboard-)?EP\d{2}\.json$/i.test(normalizePath(file)),
    requiredTopLevel: [
      "use_default_clothing",
      "change_clothing_reason",
      "chapters",
    ],
    forbiddenTopLevel: FORBIDDEN_PROMPT_WRAPPER_FIELDS,
  },
  {
    name: "grouping",
    match: (file) =>
      /^视频片段\/分组方案\/EP\s*\d{1,3}\s*视频分组方案\.json$/i.test(
        normalizePath(file),
      ),
    promptFiles: ["prompts/分镜分组提示词.txt"],
    validate: validateGroupingPlan,
  },
  {
    name: "video-prompts",
    match: (file) =>
      /^视频片段\/视频提示词\/EP\s*\d{1,3}\s*视频提示词\.json$/i.test(
        normalizePath(file),
      ),
    validate: validateVideoPrompts,
  },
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
  const result = validateProjectPromptJsonContracts(projectRoot, {
    requirePromptTrace: booleanArg(args, "require-prompt-trace"),
  });
  if (result.errors.length > 0) {
    console.error(JSON.stringify(result, null, 2));
    process.exitCode = 1;
    return;
  }
  console.log(JSON.stringify(result, null, 2));
}

export function validateProjectPromptJsonContracts(projectRoot, options = {}) {
  const files = [];
  walk(projectRoot, "", files);
  const checked = [];
  const errors = [];
  const traceIndex = options.requirePromptTrace
    ? readPromptTraceIndex(projectRoot)
    : [];
  const assetTraceIndex = options.requirePromptTrace
    ? readAssetIdentificationTraceIndex(projectRoot)
    : [];

  for (const file of files) {
    const payload = readJson(path.join(projectRoot, file));
    const result = validatePromptJsonContractForFile(file, payload);
    if (!result.checked) continue;
    checked.push(file);
    for (const error of result.errors) {
      errors.push({ file, contract: result.contract, error });
    }
    if (
      options.requirePromptTrace &&
      (result.promptFiles.length > 0 || result.assetIdentification)
    ) {
      const traceError = validatePromptTrace({
        projectRoot,
        file,
        payload,
        promptFiles: result.promptFiles,
        traceIndex,
      });
      const assetTraceError = result.assetIdentification
        ? validateAssetIdentificationTrace({
            file,
            payload,
            assetIdentification: result.assetIdentification,
            traceIndex: assetTraceIndex,
          })
        : "";
      if (result.assetIdentification) {
        if (traceError && assetTraceError) {
          errors.push({
            file,
            contract: result.contract,
            error: `${assetTraceError}; ${traceError}`,
          });
        }
      } else if (traceError) {
        errors.push({
          file,
          contract: result.contract,
          error: traceError,
        });
      }
    }
  }

  return {
    ok: errors.length === 0,
    checkedCount: checked.length,
    checked,
    errors,
  };
}

export function validatePromptJsonContractForFile(file, payload) {
  const contract = CONTRACTS.find((item) => item.match(file));
  if (!contract) {
    return {
      checked: false,
      contract: "",
      errors: [],
      promptFiles: [],
      assetIdentification: null,
    };
  }
  const errors = contract.validate
    ? contract.validate(payload)
    : validateTopLevelContract(payload, contract);
  return {
    checked: true,
    contract: contract.name,
    errors,
    promptFiles: contract.promptFiles ?? [],
    assetIdentification: contract.assetIdentification ?? null,
  };
}

export function hashPromptJsonPayload(payload) {
  return sha256(canonicalJson(payload));
}

export function canonicalJson(payload) {
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function validatePromptTrace({
  projectRoot,
  file,
  payload,
  promptFiles,
  traceIndex,
}) {
  if (!promptFiles.length) return "prompt trace is not configured";
  const payloadSha256 = hashPromptJsonPayload(payload);
  const candidates = traceIndex.filter(
    (trace) =>
      normalizePath(trace.outputPath) === file &&
      trace.payloadSha256 === payloadSha256,
  );
  if (!candidates.length) {
    return `missing prompt trace; write ${file} with scripts/write-prompt-owned-json.mjs and one of: ${promptFiles.join(", ")}`;
  }

  const trace = candidates.find((item) =>
    promptFiles.includes(normalizePath(item.promptFile)),
  );
  if (!trace) {
    const used = candidates
      .map((item) => normalizePath(item.promptFile))
      .filter(Boolean)
      .join(", ");
    return `prompt trace uses unexpected prompt ${used || "(none)"}; expected one of: ${promptFiles.join(", ")}`;
  }

  const promptPath = path.join(SKILL_ROOT, normalizePath(trace.promptFile));
  if (!existsSync(promptPath)) {
    return `prompt trace references missing prompt file: ${trace.promptFile}`;
  }
  const currentPromptSha256 = sha256(readFileSync(promptPath, "utf8"));
  if (trace.promptSha256 !== currentPromptSha256) {
    return `prompt trace hash does not match current prompt file: ${trace.promptFile}`;
  }
  return "";
}

function validateAssetIdentificationTrace({
  file,
  payload,
  assetIdentification,
  traceIndex,
}) {
  const payloadSha256 = hashPromptJsonPayload(payload);
  const candidates = traceIndex.filter(
    (trace) =>
      normalizePath(trace.outputPath) === file &&
      trace.payloadSha256 === payloadSha256 &&
      trace.kind === assetIdentification.kind,
  );
  if (!candidates.length) {
    return `missing asset identification trace; write ${file} with scripts/identify-assets.mjs --kind ${assetIdentification.kind}`;
  }

  const trace = candidates.find((item) =>
    assetIdentification.taskCodes.includes(String(item.taskCode || "")),
  );
  if (!trace) {
    const used = candidates
      .map((item) => String(item.taskCode || "").trim())
      .filter(Boolean)
      .join(", ");
    return `asset identification trace uses unexpected task code ${used || "(none)"}; expected one of: ${assetIdentification.taskCodes.join(", ")}`;
  }
  return "";
}

function readPromptTraceIndex(projectRoot) {
  const traceRoot = path.join(projectRoot, PROMPT_TRACE_DIR);
  return readTraceIndex(traceRoot);
}

function readAssetIdentificationTraceIndex(projectRoot) {
  const traceRoot = path.join(projectRoot, ASSET_IDENTIFICATION_TRACE_DIR);
  return readTraceIndex(traceRoot);
}

function readTraceIndex(traceRoot) {
  const files = [];
  walkTraceFiles(traceRoot, files);
  const traces = [];
  for (const file of files) {
    try {
      const payload = readJson(file);
      if (isObject(payload)) traces.push(payload);
    } catch {
      // Ignore malformed trace files; the validated artifact will still fail if no valid trace matches.
    }
  }
  return traces;
}

function walkTraceFiles(root, files) {
  let entries = [];
  try {
    entries = readdirSync(root);
  } catch {
    return;
  }
  for (const entry of entries) {
    const absolutePath = path.join(root, entry);
    let stats;
    try {
      stats = statSync(absolutePath);
    } catch {
      continue;
    }
    if (stats.isDirectory()) {
      walkTraceFiles(absolutePath, files);
    } else if (entry.endsWith(".json")) {
      files.push(absolutePath);
    }
  }
}

function validateTopLevelContract(payload, contract) {
  const errors = [];
  if (!isObject(payload)) {
    return ["JSON must be a top-level object"];
  }
  for (const field of contract.requiredTopLevel ?? []) {
    if (!(field in payload))
      errors.push(`missing required top-level field: ${field}`);
  }
  if (contract.requiredOneOfTopLevel?.length) {
    const hasAny = contract.requiredOneOfTopLevel.some(
      (field) => field in payload,
    );
    if (!hasAny) {
      errors.push(
        `missing one of required top-level fields: ${contract.requiredOneOfTopLevel.join(", ")}`,
      );
    }
  }
  for (const field of contract.forbiddenTopLevel ?? []) {
    if (field in payload)
      errors.push(`forbidden agent wrapper field: ${field}`);
  }
  return errors;
}

function validateCharacters(payload) {
  return validateBackendAssetDefinition(payload, "characters");
}

function validateScenes(payload) {
  return validateBackendAssetDefinition(payload, "scenes");
}

function validateProps(payload) {
  const errors = [...validateBackendAssetDefinition(payload, "props")];

  if ("prop_assets" in Object(payload))
    errors.push("forbidden legacy prop array: prop_assets");
  if ("scope" in Object(payload))
    errors.push("forbidden legacy prop field: scope");
  if ("excluded_objects" in Object(payload)) {
    errors.push("forbidden legacy prop field: excluded_objects");
  }
  if ("excludedCandidates" in Object(payload)) {
    errors.push("forbidden legacy exclusion field: excludedCandidates");
  }

  return errors;
}

function validateBackendAssetDefinition(payload, fieldName) {
  return [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: [fieldName],
      forbiddenTopLevel: FORBIDDEN_PROMPT_WRAPPER_FIELDS,
    }),
    ...validateArrayRecords(payload, fieldName, {
      requiredFields: BACKEND_ASSET_REQUIRED_FIELDS,
      nonEmptyFields: BACKEND_ASSET_REQUIRED_FIELDS,
    }),
  ];
}

function validateWardrobe(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: ["character_wardrobe"],
      forbiddenTopLevel: FORBIDDEN_PROMPT_WRAPPER_FIELDS,
    }),
  ];
  for (const field of WARDROBE_FORBIDDEN_TOP_LEVEL_FIELDS) {
    if (isObject(payload) && field in payload) {
      errors.push(`forbidden legacy wardrobe field: ${field}`);
    }
  }
  errors.push(
    ...validateArrayRecords(payload, "character_wardrobe", {
      requiredFields: WARDROBE_REQUIRED_FIELDS,
      forbiddenFields: WARDROBE_FORBIDDEN_FIELDS,
      nonEmptyFields: [
        "name",
        "from_sc",
        "to_sc",
        "redesign_reason",
        "clothing",
      ],
      fieldValidators: {
        reuse_existing: validateBoolean,
      },
    }),
  );
  return errors;
}

function validateArrayRecords(payload, fieldName, options = {}) {
  const errors = [];
  if (!isObject(payload)) return errors;
  const records = payload[fieldName];
  if (!Array.isArray(records)) {
    if (fieldName in payload) errors.push(`${fieldName} must be an array`);
    return errors;
  }

  records.forEach((record, index) => {
    const recordPath = `${fieldName}[${index}]`;
    if (!isObject(record)) {
      errors.push(`${recordPath} must be an object`);
      return;
    }

    for (const field of options.requiredFields ?? []) {
      if (!(field in record)) {
        errors.push(`${recordPath}.${field} is required`);
      }
    }
    for (const field of options.nonEmptyFields ?? []) {
      if (field in record && !hasPromptValue(record[field])) {
        errors.push(`${recordPath}.${field} must not be empty`);
      }
    }
    for (const field of options.forbiddenFields ?? []) {
      if (field in record) {
        errors.push(`${recordPath} forbidden agent field: ${field}`);
      }
    }
    for (const [field, validator] of Object.entries(
      options.fieldValidators ?? {},
    )) {
      if (field in record) {
        const error = validator(record[field], `${recordPath}.${field}`);
        if (error) errors.push(error);
      }
    }
  });

  return errors;
}

function hasPromptValue(value) {
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "boolean") return true;
  if (Array.isArray(value)) return true;
  if (isObject(value)) return true;
  return value !== null && value !== undefined;
}

function validateBoolean(value, pathLabel) {
  return typeof value === "boolean" ? "" : `${pathLabel} must be a boolean`;
}

function validateGroupingPlan(payload) {
  const errors = [];
  if (!isObject(payload) || Array.isArray(payload)) {
    return [
      "grouping plan must be a pure top-level object keyed by group name",
    ];
  }
  for (const field of FORBIDDEN_PROMPT_WRAPPER_FIELDS) {
    if (field in payload)
      errors.push(`forbidden agent wrapper field: ${field}`);
  }
  for (const [groupKey, groupValue] of Object.entries(payload)) {
    if (!isObject(groupValue)) {
      errors.push(`${groupKey} must be an object`);
      continue;
    }
    if (!Array.isArray(groupValue.group)) {
      errors.push(`${groupKey}.group must be an array`);
    }
    if (typeof groupValue.reason !== "string") {
      errors.push(`${groupKey}.reason must be a string`);
    }
  }
  return errors;
}

function validateVideoPrompts(payload) {
  const errors = [];
  if (!isObject(payload) || Array.isArray(payload)) {
    return ["video prompt file must be a top-level object keyed by group name"];
  }
  for (const field of FORBIDDEN_PROMPT_WRAPPER_FIELDS) {
    if (field in payload)
      errors.push(`forbidden agent wrapper field: ${field}`);
  }
  for (const [groupKey, groupValue] of Object.entries(payload)) {
    if (!isObject(groupValue)) {
      errors.push(`${groupKey} must be an object`);
      continue;
    }
    if (typeof groupValue.prompt !== "string" || !groupValue.prompt.trim()) {
      errors.push(`${groupKey}.prompt must be a non-empty string`);
    }
    if (!Array.isArray(groupValue.reference_asset_infos)) {
      errors.push(`${groupKey}.reference_asset_infos must be an array`);
    }
    if (!("updated_at" in groupValue)) {
      errors.push(`${groupKey}.updated_at is required`);
    }
  }
  return errors;
}

function walk(root, relativeDir, files) {
  const absoluteDir = path.join(root, relativeDir);
  let entries = [];
  try {
    entries = readdirSync(absoluteDir);
  } catch {
    return;
  }
  for (const entry of entries) {
    const relativePath = normalizePath(path.join(relativeDir, entry));
    if (
      relativePath.startsWith(".shotfun/") ||
      relativePath.startsWith("自由生成/")
    )
      continue;
    const absolutePath = path.join(root, relativePath);
    let stats;
    try {
      stats = statSync(absolutePath);
    } catch {
      continue;
    }
    if (stats.isDirectory()) {
      walk(root, relativePath, files);
    } else if (relativePath.endsWith(".json")) {
      files.push(relativePath);
    }
  }
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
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

function booleanArg(args, key) {
  const value = args[key];
  return value === true || value === "true" || value === "1" || value === "";
}

function sha256(text) {
  return createHash("sha256").update(String(text)).digest("hex");
}

function normalizePath(value) {
  return String(value ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
}

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
