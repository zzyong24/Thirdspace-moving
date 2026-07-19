#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  canonicalJson,
  hashPromptJsonPayload,
  validatePromptJsonContractForFile,
} from "./validate-prompt-json-contracts.mjs";

const SKILL_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PROMPT_TRACE_DIR = ".shotfun/runs/prompt_json_writes";

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const payload = readJson(path.resolve(requiredArg(args, "payload-file")));
  const result = writePromptOwnedJson({
    projectRoot: requiredArg(args, "project-root"),
    outputPath: requiredArg(args, "output-path"),
    promptFile: requiredArg(args, "prompt-file"),
    payload,
    note: args.note || "",
  });
  console.log(JSON.stringify(result, null, 2));
}

export function writePromptOwnedJson({
  projectRoot,
  outputPath,
  promptFile,
  payload,
  note = "",
  now = new Date(),
}) {
  const absoluteProjectRoot = path.resolve(
    requiredValue(projectRoot, "projectRoot"),
  );
  const relativeOutputPath = normalizeProjectRelativePath(
    requiredValue(outputPath, "outputPath"),
    absoluteProjectRoot,
  );
  const contract = validatePromptJsonContractForFile(
    relativeOutputPath,
    payload,
  );
  if (!contract.checked) {
    throw new Error(
      `No prompt JSON contract is registered for ${relativeOutputPath}`,
    );
  }
  if (contract.errors.length) {
    throw new Error(
      `Refusing to write invalid prompt-owned JSON for ${relativeOutputPath}: ${contract.errors
        .slice(0, 12)
        .join("; ")}`,
    );
  }

  const prompt = resolvePromptFile(requiredValue(promptFile, "promptFile"));
  if (!contract.promptFiles.includes(prompt.relativePath)) {
    throw new Error(
      `Prompt ${prompt.relativePath} is not allowed for ${relativeOutputPath}; expected one of: ${contract.promptFiles.join(", ")}`,
    );
  }

  const outputAbsolutePath = path.join(absoluteProjectRoot, relativeOutputPath);
  mkdirSync(path.dirname(outputAbsolutePath), { recursive: true });
  writeFileSync(outputAbsolutePath, canonicalJson(payload), "utf8");

  const trace = {
    schemaVersion: 1,
    outputPath: relativeOutputPath,
    promptFile: prompt.relativePath,
    promptSha256: sha256(prompt.text),
    payloadSha256: hashPromptJsonPayload(payload),
    wroteAt: now.toISOString(),
    writer: "agent-skills/drama-gen/scripts/write-prompt-owned-json.mjs",
    note,
  };
  const tracePath = path.join(
    absoluteProjectRoot,
    PROMPT_TRACE_DIR,
    `${compactTimestamp(now)}-${safeName(relativeOutputPath)}-${sha256(
      relativeOutputPath,
    ).slice(0, 8)}.json`,
  );
  mkdirSync(path.dirname(tracePath), { recursive: true });
  writeFileSync(tracePath, canonicalJson(trace), "utf8");

  return {
    ok: true,
    outputPath: relativeOutputPath,
    promptFile: prompt.relativePath,
    tracePath: normalizePath(path.relative(absoluteProjectRoot, tracePath)),
  };
}

function resolvePromptFile(promptFile) {
  const normalized = normalizePath(promptFile);
  let absolutePath;
  const promptIndex = normalized.indexOf("prompts/");
  if (path.isAbsolute(promptFile)) {
    absolutePath = promptFile;
  } else if (promptIndex >= 0) {
    absolutePath = path.join(SKILL_ROOT, normalized.slice(promptIndex));
  } else {
    absolutePath = path.resolve(promptFile);
  }

  const relativePath = normalizePath(path.relative(SKILL_ROOT, absolutePath));
  if (
    relativePath.startsWith("../") ||
    path.isAbsolute(relativePath) ||
    !relativePath.startsWith("prompts/")
  ) {
    throw new Error(
      `Prompt file must be under ${path.join(SKILL_ROOT, "prompts")}`,
    );
  }
  if (!existsSync(absolutePath)) {
    throw new Error(`Prompt file does not exist: ${absolutePath}`);
  }
  return {
    absolutePath,
    relativePath,
    text: readFileSync(absolutePath, "utf8"),
  };
}

function normalizeProjectRelativePath(value, projectRoot) {
  const raw = String(value ?? "");
  const relativePath = path.isAbsolute(raw)
    ? normalizePath(path.relative(projectRoot, raw))
    : normalizePath(raw);
  if (
    !relativePath ||
    relativePath.startsWith("../") ||
    path.isAbsolute(relativePath)
  ) {
    throw new Error(`Output path must be inside the project root: ${value}`);
  }
  return relativePath;
}

function requiredArg(args, key) {
  const value = args[key];
  if (!value) throw new Error(`Missing required --${key}`);
  return value;
}

function requiredValue(value, label) {
  if (!value) throw new Error(`Missing required ${label}`);
  return value;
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

function sha256(text) {
  return createHash("sha256").update(String(text)).digest("hex");
}

function normalizePath(value) {
  return String(value ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
}
