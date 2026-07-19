#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildAssetImagePrompts } from "./build-asset-image-prompts.mjs";
import { buildCharacterMainImagePrompts } from "./build-character-main-image-prompts.mjs";

const DEFAULT_CONCURRENCY = 30;
const BASE_ASSET_TYPES = ["character-main", "scene-image", "prop-image"];
const PRODUCTION_BASE_ASSET_TYPES = [
  ...BASE_ASSET_TYPES,
  "character-turnaround",
];
const ALL_ASSET_TYPES = [
  "character-main",
  "scene-image",
  "prop-image",
  "character-turnaround",
  "wardrobe-image",
];
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const GENERATE_ASSET_IMAGE_SCRIPT = path.join(
  SCRIPT_DIR,
  "generate-asset-image.mjs",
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
  const options = parseBatchAssetImageArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  const result = await runBatchAssetImageGeneration(options);
  writeJson(result);
  if (!result.ok) process.exitCode = 1;
}

export async function runBatchAssetImageGeneration(options = {}, deps = {}) {
  if (isProductionBaseAssetRequest(options.assetTypes)) {
    return runProductionBaseAssetImageGeneration(options, deps);
  }
  return runBatchAssetImageGenerationOnce(options, deps);
}

async function runBatchAssetImageGenerationOnce(options = {}, deps = {}) {
  const projectRoot = path.resolve(requiredOption(options, "projectRoot"));
  const concurrency = positiveInteger(options.concurrency, DEFAULT_CONCURRENCY);
  const startedAt = deps.now?.() ?? new Date();
  const runDir =
    options.runDir ||
    path.join(
      projectRoot,
      ".shotfun/runs/asset_image_batches",
      timestampForPath(startedAt),
    );
  const fileExists = deps.fileExists ?? existsSync;
  const plan = buildBatchAssetImagePlan({
    projectRoot,
    assetTypes: options.assetTypes,
    names: options.names,
    typedNames: options.typedNames,
    includeExisting: options.includeExisting,
    fileExists,
  });

  const baseResult = {
    ok: plan.blocked.length === 0,
    mode: "batch-asset-image-generation",
    projectRoot,
    runDir,
    requestedTypes: plan.requestedTypes,
    concurrency,
    dryRun: Boolean(options.dryRun),
    planPath: path.join(runDir, "plan.json"),
    resultPath: path.join(runDir, "result.json"),
    promptCount: plan.promptCount,
    queuedCount: plan.queue.length,
    skippedExistingCount: plan.skippedExisting.length,
    blockedCount: plan.blocked.length,
    completedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    completed: [],
    pending: [],
    failed: [],
    skippedExisting: plan.skippedExisting,
    blocked: plan.blocked,
  };

  if (options.writeRun !== false) {
    writeRunJson(runDir, "plan.json", {
      ...baseResult,
      queue: plan.queue.map(taskSummary),
    });
  }

  if (options.dryRun || plan.queue.length === 0) {
    const result = {
      ...baseResult,
      ok:
        plan.blocked.length === 0 &&
        (options.dryRun ||
          plan.queue.length > 0 ||
          plan.skippedExisting.length > 0),
    };
    if (options.writeRun !== false) writeRunJson(runDir, "result.json", result);
    return result;
  }

  const imageRunner = deps.imageRunner ?? runGenerateAssetImageProcess;
  const taskResults = await runConcurrent(
    plan.queue,
    concurrency,
    async (task) =>
      runBatchAssetImageTask(task, {
        projectRoot,
        model: options.model,
        confirmedModel: options.confirmedModel,
        wait: options.wait !== false,
        extraArgs: options.extraArgs || [],
        imageRunner,
      }),
  );

  const completed = taskResults.filter(
    (result) => result.status === "completed",
  );
  const pending = taskResults.filter((result) => result.status === "pending");
  const failed = taskResults.filter((result) => result.status === "failed");
  const result = {
    ...baseResult,
    ok:
      pending.length === 0 && failed.length === 0 && plan.blocked.length === 0,
    completedCount: completed.length,
    pendingCount: pending.length,
    failedCount: failed.length,
    completed,
    pending,
    failed,
  };
  if (options.writeRun !== false) writeRunJson(runDir, "result.json", result);
  return result;
}

async function runProductionBaseAssetImageGeneration(options = {}, deps = {}) {
  const projectRoot = path.resolve(requiredOption(options, "projectRoot"));
  const startedAt = deps.now?.() ?? new Date();
  const runDir =
    options.runDir ||
    path.join(
      projectRoot,
      ".shotfun/runs/asset_image_batches",
      timestampForPath(startedAt),
    );
  const baseResult = await runBatchAssetImageGenerationOnce(
    {
      ...options,
      projectRoot,
      assetTypes: BASE_ASSET_TYPES,
      writeRun: false,
    },
    deps,
  );
  const stageResults = [
    { stage: "base", assetTypes: BASE_ASSET_TYPES, result: baseResult },
  ];

  const readyCharacterNames = readyCharacterMainNames(baseResult);
  const incompleteCharacterNames = incompleteCharacterMainNames(baseResult);
  let turnaroundResult = null;
  if (readyCharacterNames.length) {
    turnaroundResult = await runBatchAssetImageGenerationOnce(
      {
        ...options,
        projectRoot,
        assetTypes: ["character-turnaround"],
        typedNames: productionTurnaroundTypedNames(
          options.typedNames,
          readyCharacterNames,
        ),
        writeRun: false,
      },
      deps,
    );
    stageResults.push({
      stage: "character-turnaround",
      assetTypes: ["character-turnaround"],
      result: turnaroundResult,
    });
  }

  const completed = [
    ...(baseResult.completed || []),
    ...(turnaroundResult?.completed || []),
  ];
  const pending = [
    ...(baseResult.pending || []),
    ...(turnaroundResult?.pending || []),
  ];
  const failed = [
    ...(baseResult.failed || []),
    ...(turnaroundResult?.failed || []),
  ];
  const skippedExisting = [
    ...(baseResult.skippedExisting || []),
    ...(turnaroundResult?.skippedExisting || []),
  ];
  const blocked = [
    ...(baseResult.blocked || []),
    ...(turnaroundResult?.blocked || []),
  ];
  if (incompleteCharacterNames.length && !options.dryRun) {
    for (const name of incompleteCharacterNames) {
      blocked.push({
        assetType: "character-turnaround",
        name,
        reason:
          "Skipped character turnaround generation because this character main image did not finish cleanly.",
      });
    }
  }

  const result = {
    ok: pending.length === 0 && failed.length === 0 && blocked.length === 0,
    mode: "batch-asset-image-generation",
    productionMode: "production-base",
    projectRoot,
    runDir,
    requestedTypes: PRODUCTION_BASE_ASSET_TYPES,
    concurrency: positiveInteger(options.concurrency, DEFAULT_CONCURRENCY),
    dryRun: Boolean(options.dryRun),
    planPath: path.join(runDir, "plan.json"),
    resultPath: path.join(runDir, "result.json"),
    promptCount:
      (baseResult.promptCount || 0) + (turnaroundResult?.promptCount || 0),
    queuedCount:
      (baseResult.queuedCount || 0) + (turnaroundResult?.queuedCount || 0),
    skippedExistingCount: skippedExisting.length,
    blockedCount: blocked.length,
    completedCount: completed.length,
    pendingCount: pending.length,
    failedCount: failed.length,
    completed,
    pending,
    failed,
    skippedExisting,
    blocked,
    stageResults,
  };

  if (options.writeRun !== false) {
    writeRunJson(runDir, "plan.json", {
      ok: result.blockedCount === 0,
      mode: result.mode,
      productionMode: result.productionMode,
      projectRoot,
      requestedTypes: result.requestedTypes,
      stageResults,
    });
    writeRunJson(runDir, "result.json", result);
  }
  return result;
}

export function buildBatchAssetImagePlan({
  projectRoot,
  assetTypes,
  names = [],
  typedNames = {},
  includeExisting = false,
  fileExists = existsSync,
}) {
  const root = path.resolve(requiredOption({ projectRoot }, "projectRoot"));
  const requestedTypes = normalizeAssetTypes(assetTypes);
  const prompts = collectPromptRecords({
    projectRoot: root,
    assetTypes: requestedTypes,
  });
  const selected = selectPromptRecords({
    prompts: prompts.prompts,
    names,
    typedNames,
  });
  const blocked = [...prompts.blocked, ...selected.blocked];
  const queue = [];
  const skippedExisting = [];

  for (const prompt of selected.prompts) {
    const outputPath = prompt.outputPath || "";
    const absoluteOutputPath = outputPath ? path.resolve(root, outputPath) : "";
    if (!outputPath) {
      blocked.push({
        assetType: prompt.assetType,
        name: prompt.name,
        reason: "Prompt record has no outputPath.",
      });
      continue;
    }

    if (!includeExisting && fileExists(absoluteOutputPath)) {
      skippedExisting.push({
        assetType: prompt.assetType,
        name: prompt.name,
        outputPath,
        absoluteOutputPath,
        status: "skipped-existing",
      });
      continue;
    }

    if (prompt.referenceRequired) {
      const referencePath = prompt.referencePath || "";
      const absoluteReferencePath = referencePath
        ? path.resolve(root, referencePath)
        : "";
      if (!absoluteReferencePath || !fileExists(absoluteReferencePath)) {
        blocked.push({
          assetType: prompt.assetType,
          name: prompt.name,
          outputPath,
          reason:
            "Reference image is required but no local referencePath exists yet.",
          referencePath,
        });
        continue;
      }
    }

    queue.push({
      ...prompt,
      absoluteOutputPath,
      absoluteReferencePath: prompt.referencePath
        ? path.resolve(root, prompt.referencePath)
        : "",
    });
  }

  return {
    ok: blocked.length === 0,
    requestedTypes,
    promptCount: selected.prompts.length,
    queue,
    skippedExisting,
    blocked,
  };
}

export async function runBatchAssetImageTask(task, options) {
  const args = [
    GENERATE_ASSET_IMAGE_SCRIPT,
    "--project-root",
    options.projectRoot,
    "--prompt",
    task.prompt,
    "--output-path",
    task.outputPath,
  ];
  if (options.model || task.imageModel || task.model) {
    args.push("--model", options.model || task.imageModel || task.model);
  }
  if (options.confirmedModel) args.push("--confirmed-model");
  if (task.absoluteReferencePath) {
    args.push("--image-file", task.absoluteReferencePath);
  }
  if (options.wait) {
    args.push("--wait", "--agent-output");
  }
  args.push(...(options.extraArgs || []));

  const child = await options.imageRunner({
    args,
    cwd: options.projectRoot,
    task,
  });
  const payload = parseJsonOutput(child.stdout);
  const outputCandidates = [
    payload?.outputPath,
    task.absoluteOutputPath,
    task.outputPath ? path.resolve(options.projectRoot, task.outputPath) : "",
  ].filter(Boolean);
  const localOutputPath = outputCandidates.find((candidate) =>
    existsSync(path.resolve(options.projectRoot, candidate)),
  );
  const base = {
    assetType: task.assetType,
    name: task.name,
    outputPath: task.outputPath,
    absoluteOutputPath: task.absoluteOutputPath,
    referencePath: task.referencePath || "",
    taskNo: payload?.taskNo || payload?.task?.taskNo || "",
    childStatus: child.status,
    serviceStatus: payload?.status || "",
    model: payload?.model || task.imageModel || task.model || "",
  };

  if (child.status !== 0) {
    return {
      ...base,
      status: "failed",
      reason:
        child.stderr ||
        payload?.error ||
        "generate-asset-image exited non-zero",
    };
  }
  if (localOutputPath) {
    return {
      ...base,
      status: "completed",
      localOutputPath,
    };
  }
  if (String(payload?.status || "").toUpperCase() === "PENDING") {
    return {
      ...base,
      status: "pending",
      reason:
        "Image task is still pending and no local asset file was written yet.",
    };
  }
  return {
    ...base,
    status: "failed",
    reason:
      "generate-asset-image returned without a local output file. Do not treat this asset as generated.",
  };
}

function collectPromptRecords({ projectRoot, assetTypes }) {
  const prompts = [];
  const blocked = [];

  for (const assetType of assetTypes) {
    try {
      const result =
        assetType === "character-main"
          ? buildCharacterMainImagePrompts({ projectRoot })
          : buildAssetImagePrompts({
              projectRoot,
              assetTypes: [assetType],
            });
      prompts.push(
        ...result.prompts.map((prompt) =>
          normalizePromptRecord(prompt, assetType),
        ),
      );
      blocked.push(...normalizeBlockedRecords(result.blocked || [], assetType));
    } catch (error) {
      blocked.push({
        assetType,
        name: "",
        reason: error?.message || String(error),
      });
    }
  }

  return { prompts, blocked };
}

function selectPromptRecords({ prompts, names = [], typedNames = {} }) {
  const genericKeys = normalizeRequestedKeys(names);
  const typedKeys = new Map(
    Object.entries(typedNames || []).map(([assetType, values]) => [
      normalizeAssetType(assetType),
      normalizeRequestedKeys(values),
    ]),
  );
  const hasGenericNames = genericKeys.length > 0;
  const hasTypedNames = [...typedKeys.values()].some(
    (items) => items.length > 0,
  );
  if (!hasGenericNames && !hasTypedNames) {
    return { prompts, blocked: [] };
  }

  const matchedGeneric = new Set();
  const matchedTyped = new Map();
  const selected = prompts.filter((prompt) => {
    const key = normalizeNameKey(prompt.name);
    let include = false;
    if (genericKeys.some((item) => item.key === key)) {
      include = true;
      matchedGeneric.add(key);
    }
    const typed = typedKeys.get(prompt.assetType) || [];
    if (typed.some((item) => item.key === key)) {
      include = true;
      if (!matchedTyped.has(prompt.assetType)) {
        matchedTyped.set(prompt.assetType, new Set());
      }
      matchedTyped.get(prompt.assetType).add(key);
    }
    return include;
  });

  const blocked = [];
  for (const item of genericKeys) {
    if (!matchedGeneric.has(item.key)) {
      blocked.push({
        assetType: "any",
        name: item.name,
        reason: "No matching asset definition was found for this name.",
      });
    }
  }
  for (const [assetType, items] of typedKeys.entries()) {
    const matched = matchedTyped.get(assetType) || new Set();
    for (const item of items) {
      if (!matched.has(item.key)) {
        blocked.push({
          assetType,
          name: item.name,
          reason: "No matching asset definition was found for this asset type.",
        });
      }
    }
  }

  return { prompts: selected, blocked };
}

function normalizePromptRecord(prompt, requestedAssetType) {
  const assetType = normalizeAssetType(
    prompt.assetType === "character-main-image"
      ? "character-main"
      : prompt.assetType || requestedAssetType,
  );
  return {
    ...prompt,
    assetType,
    name: prompt.name || "",
  };
}

function normalizeBlockedRecords(records, assetType) {
  return records.map((record) => ({
    assetType: normalizeAssetType(record.assetType || assetType),
    name: record.name || record.asset || record.character || "",
    reason: record.reason || "Blocked by prompt builder.",
  }));
}

function runGenerateAssetImageProcess({ args, cwd }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (status) => {
      resolve({ status: status ?? 1, stdout, stderr });
    });
  });
}

async function runConcurrent(items, concurrency, worker) {
  const results = [];
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await worker(items[index], index);
      }
    }),
  );
  return results;
}

export function parseBatchAssetImageArgs(argv) {
  const options = {
    assetTypes: [],
    names: [],
    typedNames: {},
    concurrency: DEFAULT_CONCURRENCY,
    wait: true,
    extraArgs: [],
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    if (arg === "--include-existing") {
      options.includeExisting = true;
      continue;
    }
    if (arg === "--missing-only") {
      options.includeExisting = false;
      continue;
    }
    if (arg === "--no-wait") {
      options.wait = false;
      continue;
    }
    if (arg === "--confirmed-model") {
      options.confirmedModel = true;
      continue;
    }
    const value = valueForFlag(arg, argv[index + 1]);
    if (!value.matched) {
      options.extraArgs.push(arg);
      continue;
    }

    if (value.flag === "--project-root") {
      options.projectRoot = value.value;
    } else if (value.flag === "--asset-type") {
      options.assetTypes.push(...splitList(value.value));
    } else if (value.flag === "--name") {
      options.names.push(...splitList(value.value));
    } else if (value.flag === "--character") {
      appendTypedNames(options, "character-main", value.value);
    } else if (value.flag === "--scene") {
      appendTypedNames(options, "scene-image", value.value);
    } else if (value.flag === "--prop") {
      appendTypedNames(options, "prop-image", value.value);
    } else if (value.flag === "--wardrobe") {
      appendTypedNames(options, "wardrobe-image", value.value);
    } else if (value.flag === "--concurrency") {
      options.concurrency = Number.parseInt(value.value, 10);
    } else if (value.flag === "--model" || value.flag === "--image-model") {
      options.model = value.value;
    } else if (value.flag === "--run-dir") {
      options.runDir = value.value;
    } else {
      options.extraArgs.push(value.flag, value.value);
    }
    if (value.consumedNext) index += 1;
  }
  return options;
}

function valueForFlag(arg, next) {
  const flags = new Set([
    "--project-root",
    "--asset-type",
    "--name",
    "--character",
    "--scene",
    "--prop",
    "--wardrobe",
    "--concurrency",
    "--model",
    "--image-model",
    "--run-dir",
  ]);
  for (const flag of flags) {
    if (arg === flag) {
      if (!next || next.startsWith("--")) {
        throw new Error(`${flag} requires a value.`);
      }
      return { matched: true, flag, value: next, consumedNext: true };
    }
    if (arg.startsWith(`${flag}=`)) {
      return {
        matched: true,
        flag,
        value: arg.slice(flag.length + 1),
        consumedNext: false,
      };
    }
  }
  return { matched: false };
}

function appendTypedNames(options, assetType, value) {
  if (!options.typedNames[assetType]) options.typedNames[assetType] = [];
  options.typedNames[assetType].push(...splitList(value));
}

function readyCharacterMainNames(baseResult) {
  return uniqueNames(
    [...(baseResult.completed || []), ...(baseResult.skippedExisting || [])]
      .filter((item) => item.assetType === "character-main")
      .map((item) => item.name),
  );
}

function incompleteCharacterMainNames(baseResult) {
  return uniqueNames(
    [
      ...(baseResult.pending || []),
      ...(baseResult.failed || []),
      ...(baseResult.blocked || []),
    ]
      .filter((item) => item.assetType === "character-main")
      .map((item) => item.name),
  );
}

function productionTurnaroundTypedNames(
  typedNames = {},
  readyCharacterNames = [],
) {
  const readyKeys = new Map(
    readyCharacterNames.map((name) => [normalizeNameKey(name), name]),
  );
  return {
    ...typedNames,
    "character-turnaround": uniqueNames([
      ...(typedNames["character-turnaround"] || []),
      ...(typedNames["character-main"] || []),
      ...readyCharacterNames,
    ]).filter((name) => readyKeys.has(normalizeNameKey(name))),
  };
}

function uniqueNames(values = []) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const name = String(value || "").trim();
    const key = normalizeNameKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

function normalizeAssetTypes(values) {
  const raw = values && values.length ? values : BASE_ASSET_TYPES;
  const expanded = raw.flatMap((value) => {
    const normalized = normalizeAssetType(value);
    if (normalized === "all") return ALL_ASSET_TYPES;
    if (normalized === "base") return BASE_ASSET_TYPES;
    if (normalized === "production-base") return PRODUCTION_BASE_ASSET_TYPES;
    return [normalized];
  });
  const unknown = expanded.filter((value) => !ALL_ASSET_TYPES.includes(value));
  if (unknown.length) {
    throw new Error(`Unsupported asset type(s): ${unknown.join(", ")}`);
  }
  return [...new Set(expanded)];
}

function normalizeAssetType(value) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-");
  if (normalized === "character" || normalized === "character-main-image") {
    return "character-main";
  }
  if (normalized === "scene") return "scene-image";
  if (normalized === "prop") return "prop-image";
  if (normalized === "turnaround" || normalized === "character-multiview") {
    return "character-turnaround";
  }
  if (normalized === "wardrobe") return "wardrobe-image";
  if (
    normalized === "production-base" ||
    normalized === "production" ||
    normalized === "base-production"
  ) {
    return "production-base";
  }
  return normalized;
}

function isProductionBaseAssetRequest(assetTypes = []) {
  return (assetTypes || []).some(
    (assetType) => normalizeAssetType(assetType) === "production-base",
  );
}

function normalizeRequestedKeys(values = []) {
  return splitList(values)
    .map((name) => ({ name, key: normalizeNameKey(name) }))
    .filter((item) => item.key);
}

function normalizeNameKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/gu, "");
}

function splitList(value) {
  const values = Array.isArray(value) ? value : [value];
  return values
    .flatMap((item) => String(item || "").split(/[,\n]/u))
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseJsonOutput(stdout) {
  const text = String(stdout || "").trim();
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function writeRunJson(runDir, fileName, value) {
  mkdirSync(runDir, { recursive: true });
  writeFileSync(
    path.join(runDir, fileName),
    `${JSON.stringify(value, null, 2)}\n`,
  );
}

function taskSummary(task) {
  return {
    assetType: task.assetType,
    name: task.name,
    outputPath: task.outputPath,
    referencePath: task.referencePath || "",
  };
}

function timestampForPath(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/u, "Z");
}

function positiveInteger(value, fallback) {
  const number = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function requiredOption(options, key) {
  const value = options[key];
  if (!value) throw new Error(`Missing required option: ${key}`);
  return value;
}

function writeJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function printUsage() {
  console.log(`Usage:
  node agent-skills/drama-gen/scripts/batch-generate-asset-images.mjs \\
    --project-root <project> \\
    [--asset-type base|production-base|all|character-main,scene-image,prop-image] \\
    [--character <name>] [--scene <name>] [--prop <name>] [--name <asset>] \\
    [--missing-only|--include-existing] [--concurrency 30] [--model gpt-image2]

Behavior:
  Builds prompts with the registered drama-gen prompt builders.
  Submits every queued task through generate-asset-image.mjs.
  Defaults to base asset images: character main images, scene images, and prop images.
  Use --asset-type production-base for the full production asset phase: base images first, then character turnarounds after main images exist.
  Defaults to --missing-only and --wait, and only marks an item completed when the local image file exists.
  Writes plan/result files under .shotfun/runs/asset_image_batches/.`);
}
