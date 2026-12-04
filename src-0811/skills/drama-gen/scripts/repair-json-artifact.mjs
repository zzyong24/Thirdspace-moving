#!/usr/bin/env node
// 媒措Moving运行适配副本：业务骨架保持作者原文，只替换网络与运行依赖。
import { randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  atomicWriteJson,
  parseModelJsonResult,
} from "../../../engine/lib/xiaofan-model-json-result.js";
import { createJsonArtifactAdapter } from "./lib/json-artifact-contracts.mjs";
import {
  canonicalJson,
  hashPromptJsonPayload,
  validatePromptJsonContractForFile,
} from "./validate-prompt-json-contracts.mjs";
import { writePromptOwnedJson } from "./write-prompt-owned-json.mjs";

const ASSET_TRACE_DIR = ".shotfun/runs/asset_identification";

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  try {
    const result = repairJsonArtifact({
      projectRoot: requiredArg(args, "project-root"),
      inputFile: firstArg(args, "input-file"),
      tracePath: firstArg(args, "trace"),
      outputPath: firstArg(args, "output-path"),
      artifactKind: firstArg(args, "artifact-kind") || "auto",
      promptFile: firstArg(args, "prompt-file"),
      taskCode: firstArg(args, "task-code"),
      taskNo: firstArg(args, "task-no"),
      applySafe: booleanArg(args, "apply-safe"),
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    const payload = {
      ok: false,
      errorCode: error?.code || "JSON_ARTIFACT_RECOVERY_FAILED",
      error: error?.message || String(error),
      ...(error?.jsonRecovery ? { jsonRecovery: error.jsonRecovery } : {}),
    };
    console.error(JSON.stringify(payload, null, 2));
    process.exitCode = 1;
  }
}

export function repairJsonArtifact(options = {}) {
  const projectRoot = path.resolve(
    requiredValue(options.projectRoot, "projectRoot"),
  );
  const source = resolveRecoverySource({
    projectRoot,
    inputFile: options.inputFile,
    tracePath: options.tracePath,
  });
  const outputPath = normalizeOutputPath(
    projectRoot,
    options.outputPath || source.sourceReport?.outputPath || options.inputFile,
  );
  const adapter = createJsonArtifactAdapter({
    projectRoot,
    outputPath,
    artifactKind: options.artifactKind,
  });
  if (
    adapter.kind === "generic" &&
    options.applySafe &&
    !isInternalPath(outputPath)
  ) {
    throw new Error(
      "Generic JSON can only be inspected; applying to a visible file requires a registered artifact contract",
    );
  }

  const taskCode =
    normalizeText(options.taskCode) || source.sourceReport?.taskCode || "";
  const taskNo =
    normalizeText(options.taskNo) || source.sourceReport?.taskNo || "";
  const explicitPromptFile =
    normalizeText(options.promptFile) || source.sourceReport?.promptFile || "";
  const promptFile = explicitPromptFile || adapter.promptFile;
  const parsed = parseModelJsonResult(source.rawText, {
    projectRoot,
    operation: "manual-json-recovery",
    artifactKind: adapter.kind,
    taskNo,
    taskCode,
    sourcePath: source.inputPath,
    outputPath,
    promptFile,
    label: `${adapter.kind} JSON`,
    validate: adapter.validate,
  });

  const result = {
    ok: true,
    mode: "json-artifact-recovery",
    artifactKind: adapter.kind,
    inputPath: source.inputPath,
    outputPath,
    applied: false,
    jsonRecovery: parsed.jsonRecovery,
  };
  if (!options.applySafe) {
    return {
      ...result,
      nextAction: {
        action: "apply_safe_repair",
        command: buildApplyCommand({
          projectRoot,
          inputPath: source.inputPath,
          tracePath: source.tracePath,
          outputPath,
          artifactKind: adapter.kind,
          promptFile: explicitPromptFile,
          taskCode,
          taskNo,
        }),
      },
    };
  }

  const writePlan = prepareRecoveryWrite({
    outputPath,
    payload: parsed.payload,
    promptFile,
    taskCode,
    preferPromptWriter: Boolean(explicitPromptFile) || !taskCode,
  });
  const backupPath = backupExistingOutput(projectRoot, outputPath);
  const writeResult = writeRecoveredPayload({
    projectRoot,
    outputPath,
    payload: parsed.payload,
    writePlan,
    taskCode,
    taskNo,
  });
  return {
    ...result,
    applied: true,
    backupPath,
    ...writeResult,
  };
}

function resolveRecoverySource({ projectRoot, inputFile, tracePath }) {
  const normalizedTrace = normalizeText(tracePath);
  if (normalizedTrace) {
    const traceDir = resolveInsideProject(projectRoot, normalizedTrace);
    const rawPath = path.join(traceDir, "raw.txt");
    if (!existsSync(rawPath)) {
      throw new Error(
        `Recovery trace does not contain raw.txt: ${normalizedTrace}`,
      );
    }
    const reportPath = path.join(traceDir, "report.json");
    return {
      inputPath: normalizePath(path.relative(projectRoot, rawPath)),
      tracePath: normalizePath(path.relative(projectRoot, traceDir)),
      rawText: readFileSync(rawPath, "utf8"),
      sourceReport: existsSync(reportPath)
        ? JSON.parse(readFileSync(reportPath, "utf8"))
        : null,
    };
  }

  const normalizedInput = requiredValue(inputFile, "inputFile or tracePath");
  const absoluteInput = path.isAbsolute(normalizedInput)
    ? path.resolve(normalizedInput)
    : path.resolve(projectRoot, normalizedInput);
  if (!existsSync(absoluteInput)) {
    throw new Error(`Input JSON does not exist: ${normalizedInput}`);
  }
  return {
    inputPath: normalizePath(path.relative(projectRoot, absoluteInput)),
    tracePath: "",
    rawText: readFileSync(absoluteInput, "utf8"),
    sourceReport: null,
  };
}

function prepareRecoveryWrite({
  outputPath,
  payload,
  promptFile,
  taskCode,
  preferPromptWriter,
}) {
  const contract = validatePromptJsonContractForFile(outputPath, payload);
  if (contract.checked && contract.errors.length) {
    throw new Error(
      `Refusing to write invalid recovered JSON for ${outputPath}: ${contract.errors
        .slice(0, 12)
        .join("; ")}`,
    );
  }

  const normalizedPromptFile = normalizePath(promptFile);
  const promptAllowed = contract.promptFiles.includes(normalizedPromptFile);
  if (contract.assetIdentification) {
    if (preferPromptWriter) {
      if (!promptAllowed) {
        throw new Error(
          `Applying recovered ${contract.contract} through its prompt-owned path requires one of: ${contract.promptFiles.join(", ")}`,
        );
      }
      return {
        mode: "prompt-owned",
        promptFile: normalizedPromptFile,
        contract,
      };
    }
    if (!contract.assetIdentification.taskCodes.includes(taskCode)) {
      throw new Error(
        `Applying recovered ${contract.contract} through its backend-owned path requires an allowed --task-code: ${contract.assetIdentification.taskCodes.join(", ")}`,
      );
    }
    return { mode: "asset-identification", promptFile: "", contract };
  }

  if (contract.promptFiles.length) {
    if (!promptAllowed) {
      throw new Error(
        `Applying recovered ${contract.contract} requires one of these prompt files: ${contract.promptFiles.join(", ")}`,
      );
    }
    return {
      mode: "prompt-owned",
      promptFile: normalizedPromptFile,
      contract,
    };
  }
  return { mode: "atomic", promptFile: "", contract };
}

function writeRecoveredPayload({
  projectRoot,
  outputPath,
  payload,
  writePlan,
  taskCode,
  taskNo,
}) {
  if (writePlan.mode === "prompt-owned") {
    return writePromptOwnedJson({
      projectRoot,
      outputPath,
      promptFile: writePlan.promptFile,
      payload,
      note: "Safely recovered malformed model JSON with repair-json-artifact.mjs",
    });
  }

  atomicWriteJson(path.join(projectRoot, outputPath), payload);
  let tracePath = "";
  if (writePlan.mode === "asset-identification") {
    tracePath = writeRecoveredAssetTrace({
      projectRoot,
      outputPath,
      payload,
      kind: writePlan.contract.assetIdentification.kind,
      taskCode,
      taskNo,
    });
  }
  return { outputPath, promptFile: "", tracePath };
}

function writeRecoveredAssetTrace({
  projectRoot,
  outputPath,
  payload,
  kind,
  taskCode,
  taskNo,
}) {
  const now = new Date();
  const tracePath = path.join(
    projectRoot,
    ASSET_TRACE_DIR,
    `${compactTimestamp(now)}-${kind}-json-recovery-${randomUUID().slice(0, 8)}.json`,
  );
  mkdirSync(path.dirname(tracePath), { recursive: true });
  writeFileSync(
    tracePath,
    canonicalJson({
      schemaVersion: 1,
      kind,
      outputPath,
      taskCode,
      taskNo,
      payloadSha256: hashPromptJsonPayload(payload),
      recoveredAt: now.toISOString(),
      writer: "agent-skills/drama-gen/scripts/repair-json-artifact.mjs",
    }),
    "utf8",
  );
  return normalizePath(path.relative(projectRoot, tracePath));
}

function backupExistingOutput(projectRoot, outputPath) {
  const absoluteOutput = path.join(projectRoot, outputPath);
  if (!existsSync(absoluteOutput)) return "";
  const backupPath = path.join(
    projectRoot,
    ".shotfun/runs/json_recovery/manual_backups",
    `${compactTimestamp(new Date())}-${safeName(outputPath)}-${randomUUID().slice(0, 8)}.txt`,
  );
  mkdirSync(path.dirname(backupPath), { recursive: true });
  copyFileSync(absoluteOutput, backupPath);
  return normalizePath(path.relative(projectRoot, backupPath));
}

function normalizeOutputPath(projectRoot, value) {
  const raw = requiredValue(value, "outputPath");
  const absolutePath = path.isAbsolute(raw)
    ? path.resolve(raw)
    : path.resolve(projectRoot, raw);
  const relative = normalizePath(path.relative(projectRoot, absolutePath));
  if (!relative || relative.startsWith("../") || path.isAbsolute(relative)) {
    throw new Error(`Output path must be inside the project root: ${value}`);
  }
  return relative;
}

function resolveInsideProject(projectRoot, value) {
  const absolutePath = path.isAbsolute(value)
    ? path.resolve(value)
    : path.resolve(projectRoot, value);
  const relative = path.relative(projectRoot, absolutePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Path must be inside the project root: ${value}`);
  }
  return absolutePath;
}

function buildApplyCommand({
  projectRoot,
  inputPath,
  tracePath,
  outputPath,
  artifactKind,
  promptFile,
  taskCode,
  taskNo,
}) {
  const command = [
    "node agent-skills/drama-gen/scripts/repair-json-artifact.mjs",
    `--project-root ${shellQuote(projectRoot)}`,
    tracePath
      ? `--trace ${shellQuote(tracePath)}`
      : `--input-file ${shellQuote(inputPath)}`,
    `--output-path ${shellQuote(outputPath)}`,
    `--artifact-kind ${shellQuote(artifactKind)}`,
  ];
  if (promptFile) command.push(`--prompt-file ${shellQuote(promptFile)}`);
  if (taskCode) command.push(`--task-code ${shellQuote(taskCode)}`);
  if (taskNo) command.push(`--task-no ${shellQuote(taskNo)}`);
  command.push("--apply-safe");
  return command.join(" ");
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) throw new Error(`Unknown argument: ${item}`);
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

function requiredArg(args, key) {
  return requiredValue(firstArg(args, key), key);
}

function firstArg(args, key) {
  const value = args[key];
  return Array.isArray(value) ? value.at(-1) : value;
}

function booleanArg(args, key) {
  const value = firstArg(args, key);
  return value === true || value === "true" || value === "1";
}

function requiredValue(value, label) {
  const normalized = normalizeText(value);
  if (!normalized) throw new Error(`Missing required ${label}`);
  return normalized;
}

function isInternalPath(value) {
  return normalizePath(value).startsWith(".shotfun/");
}

function compactTimestamp(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function safeName(value) {
  return normalizePath(value)
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 120);
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'"'"'`)}'`;
}

function normalizePath(value) {
  return String(value ?? "")
    .replace(/\\/g, "/")
    .replace(/^\.\//, "");
}

function normalizeText(value) {
  return String(value ?? "").trim();
}
