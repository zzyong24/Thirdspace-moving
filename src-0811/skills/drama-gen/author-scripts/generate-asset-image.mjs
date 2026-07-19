#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_DRAMA_IMAGE_MODEL = "gpt-image2";
export const DEFAULT_DRAMA_IMAGE_ASPECT_RATIO = "16:9";
export const DEFAULT_DRAMA_IMAGE_WIDTH = 2560;
export const DEFAULT_DRAMA_IMAGE_HEIGHT = 1440;
export const DEFAULT_DRAMA_IMAGE_RESOLUTION = "2K";
export const DRAMA_ASSET_IMAGE_WRAPPER_ENV =
  "SHOTFUN_DRAMA_GEN_ASSET_IMAGE_WRAPPER";

const IMAGE_MODEL_FLAGS = new Set(["--model", "--image-model"]);
const CONFIRMATION_FLAGS = new Set([
  "--confirmed-model",
  "--user-confirmed-model",
  "--allow-non-default-image-model",
]);
const ASSET_GEOMETRY_FLAGS = new Set([
  "--aspect-ratio",
  "--resolution",
  "--width",
  "--height",
]);
const ASSET_GEOMETRY_INPUT_KEYS = new Set([
  "aspectRatio",
  "aspect_ratio",
  "resolution",
  "width",
  "height",
]);
const LEGACY_HUMAN_CHARACTER_PROMPT_PREFIX =
  "角色设定参考图，单人全身正面";
const LEGACY_CHARACTER_REFERENCE_PREFIX = "角色设定参考图，";
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

if (isDirectInvocation(process.argv[1], fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    console.error(error?.stack || error?.message || String(error));
    process.exitCode = 1;
  });
}

async function main() {
  const invocation = buildDramaGenImageInvocation({
    argv: process.argv.slice(2),
  });

  if (invocation.help) {
    printUsage();
    return;
  }

  if (invocation.policyPlan) {
    writeJson(invocationSummary(invocation));
    return;
  }

  const child = spawnSync(process.execPath, invocation.args, {
    cwd: invocation.cwd,
    env: {
      ...process.env,
      [DRAMA_ASSET_IMAGE_WRAPPER_ENV]: "1",
    },
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 64,
  });

  if (child.status !== 0) {
    if (child.stdout) process.stdout.write(child.stdout);
    if (child.stderr) process.stderr.write(child.stderr);
    process.exitCode = child.status ?? 1;
    return;
  }

  const payload = parseJsonOutput(child.stdout);
  if (!payload) {
    if (child.stdout) process.stdout.write(child.stdout);
    if (child.stderr) process.stderr.write(child.stderr);
    return;
  }

  const outputPath = invocation.outputPath
    ? copyPrimaryLocalArtifact({
        payload,
        outputPath: invocation.outputPath,
        projectRoot: invocation.projectRoot,
      })
    : null;

  writeJson({
    ...payload,
    model: payload.model || invocation.model,
    dramaGenImagePolicy: {
      defaultModel: DEFAULT_DRAMA_IMAGE_MODEL,
      selectedModel: invocation.model,
      nonDefaultModelConfirmed: invocation.nonDefaultModelConfirmed,
      catalogPath: invocation.catalogPath,
      assetImageGeometry: invocation.geometry,
    },
    ...(outputPath ? { outputPath } : {}),
  });
}

export function buildDramaGenImageInvocation({
  argv,
  shotfunCoreDir,
  catalogText,
  cwd = process.cwd(),
} = {}) {
  const parsed = parseDramaGenImageArgs(argv || []);
  const coreDir = resolveShotfunCoreDir(shotfunCoreDir);
  const catalogPath = path.join(coreDir, "references/model-catalog.md");
  const effectiveCatalogText =
    catalogText ?? readRequiredFile(catalogPath, "ShotFun model catalog");
  const model = resolveDramaGenImageModel({
    requestedModel: parsed.requestedModel,
    nonDefaultModelConfirmed: parsed.nonDefaultModelConfirmed,
    catalogText: effectiveCatalogText,
  });
  const cli = path.join(coreDir, "scripts/cli/image-generate.js");
  if (!existsSync(cli)) {
    throw new Error(`ShotFun image CLI not found: ${cli}`);
  }
  const passthrough = waitPassthroughForOutputPath({
    passthrough: parsed.passthrough,
    outputPath: parsed.outputPath,
  });

  const args = [
    cli,
    "--model",
    model,
    ...passthrough,
    "--aspect-ratio",
    DEFAULT_DRAMA_IMAGE_ASPECT_RATIO,
    "--resolution",
    DEFAULT_DRAMA_IMAGE_RESOLUTION,
    "--width",
    String(DEFAULT_DRAMA_IMAGE_WIDTH),
    "--height",
    String(DEFAULT_DRAMA_IMAGE_HEIGHT),
  ];
  const sanitizedInput = enforceDramaGenImageInputGeometry(parsed.input);
  if (Object.keys(sanitizedInput).length) {
    args.push("--input", JSON.stringify(sanitizedInput));
  }
  if (parsed.projectRoot && !hasFlag(args, "--project-code")) {
    args.push("--project-code", parsed.projectRoot);
  }

  return {
    help: parsed.help,
    policyPlan: parsed.policyPlan,
    model,
    nonDefaultModelConfirmed: parsed.nonDefaultModelConfirmed,
    cli,
    args,
    cwd,
    projectRoot: parsed.projectRoot,
    outputPath: parsed.outputPath,
    catalogPath,
    geometry: dramaGenImageGeometry(),
  };
}

export function waitPassthroughForOutputPath({ passthrough = [], outputPath = "" } = {}) {
  if (!outputPath || hasFlag(passthrough, "--wait")) return passthrough;
  return [...passthrough, "--wait"];
}

export function parseDramaGenImageArgs(argv) {
  const passthrough = [];
  let requestedModel = "";
  let nonDefaultModelConfirmed = false;
  let help = false;
  let policyPlan = false;
  let projectRoot = "";
  let outputPath = "";
  let input = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--help" || arg === "-h") {
      help = true;
      continue;
    }
    if (arg === "--policy-plan") {
      policyPlan = true;
      continue;
    }
    if (CONFIRMATION_FLAGS.has(arg)) {
      nonDefaultModelConfirmed = true;
      continue;
    }

    const modelValue = valueForFlag(arg, argv[index + 1], IMAGE_MODEL_FLAGS);
    if (modelValue.matched) {
      requestedModel = modelValue.value;
      if (modelValue.consumedNext) index += 1;
      continue;
    }

    const projectRootValue = valueForFlag(arg, argv[index + 1], [
      "--project-root",
    ]);
    if (projectRootValue.matched) {
      projectRoot = path.resolve(projectRootValue.value);
      if (projectRootValue.consumedNext) index += 1;
      continue;
    }

    const outputPathValue = valueForFlag(arg, argv[index + 1], [
      "--output-path",
    ]);
    if (outputPathValue.matched) {
      outputPath = outputPathValue.value;
      if (outputPathValue.consumedNext) index += 1;
      continue;
    }

    const geometryValue = valueForFlag(
      arg,
      argv[index + 1],
      ASSET_GEOMETRY_FLAGS,
    );
    if (geometryValue.matched) {
      if (geometryValue.consumedNext) index += 1;
      continue;
    }

    const inputValue = valueForFlag(arg, argv[index + 1], ["--input"]);
    if (inputValue.matched) {
      input = {
        ...input,
        ...parseJsonObject(inputValue.value, "--input"),
      };
      if (inputValue.consumedNext) index += 1;
      continue;
    }

    passthrough.push(arg);
  }

  return {
    help,
    policyPlan,
    requestedModel,
    nonDefaultModelConfirmed,
    projectRoot,
    outputPath,
    input,
    passthrough: sanitizeDramaGenImagePassthrough(passthrough),
  };
}

export function sanitizeDramaGenImagePassthrough(args = []) {
  const sanitized = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--prompt" && index + 1 < args.length) {
      sanitized.push(arg, stripLegacyHumanCharacterPromptPrefix(args[index + 1]));
      index += 1;
      continue;
    }
    if (typeof arg === "string" && arg.startsWith("--prompt=")) {
      sanitized.push(
        `--prompt=${stripLegacyHumanCharacterPromptPrefix(arg.slice("--prompt=".length))}`,
      );
      continue;
    }
    sanitized.push(arg);
  }
  return sanitized;
}

export function stripLegacyHumanCharacterPromptPrefix(prompt) {
  if (
    typeof prompt === "string" &&
    prompt.startsWith(LEGACY_HUMAN_CHARACTER_PROMPT_PREFIX)
  ) {
    return prompt.slice(LEGACY_CHARACTER_REFERENCE_PREFIX.length);
  }
  return prompt;
}

export function enforceDramaGenImageInputGeometry(input = {}) {
  const sanitized = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (!ASSET_GEOMETRY_INPUT_KEYS.has(key)) sanitized[key] = value;
  }
  return sanitized;
}

export function dramaGenImageGeometry() {
  return {
    aspectRatio: DEFAULT_DRAMA_IMAGE_ASPECT_RATIO,
    width: DEFAULT_DRAMA_IMAGE_WIDTH,
    height: DEFAULT_DRAMA_IMAGE_HEIGHT,
    resolution: DEFAULT_DRAMA_IMAGE_RESOLUTION,
  };
}

export function resolveDramaGenImageModel({
  requestedModel,
  nonDefaultModelConfirmed = false,
  catalogText = "",
} = {}) {
  const model =
    String(requestedModel || "").trim() || DEFAULT_DRAMA_IMAGE_MODEL;
  if (!catalogHasImageModel(catalogText, model)) {
    throw new Error(
      `Image model "${model}" is not present in the current ShotFun image catalog.`,
    );
  }
  if (model !== DEFAULT_DRAMA_IMAGE_MODEL && !nonDefaultModelConfirmed) {
    throw new Error(
      `短剧短片资产图默认必须使用 ${DEFAULT_DRAMA_IMAGE_MODEL}。如用户明确确认使用 ${model}，请重新调用并传 --confirmed-model；不要自动回落到 lower-level 默认模型。`,
    );
  }
  return model;
}

export function catalogHasImageModel(catalogText, model) {
  const escaped = escapeRegExp(model);
  return new RegExp(String.raw`\|\s*\`${escaped}\`\s*\|`).test(
    String(catalogText || ""),
  );
}

export function isDirectInvocation(argvPath, modulePath) {
  if (!argvPath || !modulePath) return false;
  const resolvedArgvPath = path.resolve(argvPath);
  const resolvedModulePath = path.resolve(modulePath);
  if (resolvedArgvPath === resolvedModulePath) return true;

  try {
    return realpathSync(resolvedArgvPath) === realpathSync(resolvedModulePath);
  } catch {
    return false;
  }
}

function copyPrimaryLocalArtifact({ payload, outputPath, projectRoot }) {
  const source = firstLocalArtifactPath(payload);
  if (!source) return null;
  const destination = path.resolve(projectRoot || process.cwd(), outputPath);
  mkdirSync(path.dirname(destination), { recursive: true });
  copyFileSync(source, destination);
  return destination;
}

function firstLocalArtifactPath(payload) {
  const candidates = [
    ...(Array.isArray(payload.userArtifacts) ? payload.userArtifacts : []),
    ...(Array.isArray(payload.artifacts) ? payload.artifacts : []),
  ];
  return candidates
    .map((artifact) => artifact?.localPath || artifact?.path)
    .find((filePath) => filePath && existsSync(filePath));
}

function parseJsonOutput(stdout) {
  const text = String(stdout || "").trim();
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  return JSON.parse(text.slice(start, end + 1));
}

function parseJsonObject(value, flag) {
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`${flag} expects JSON.`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`${flag} expects a JSON object.`);
  }
  return parsed;
}

function valueForFlag(arg, next, flags) {
  for (const flag of flags) {
    if (arg === flag) {
      if (!next || next.startsWith("--")) {
        throw new Error(`${flag} requires a value.`);
      }
      return { matched: true, value: next, consumedNext: true };
    }
    if (arg.startsWith(`${flag}=`)) {
      return {
        matched: true,
        value: arg.slice(flag.length + 1),
        consumedNext: false,
      };
    }
  }
  return { matched: false, value: "", consumedNext: false };
}

function hasFlag(args, flag) {
  return args.some((arg) => arg === flag || arg.startsWith(`${flag}=`));
}

function resolveShotfunCoreDir(shotfunCoreDir) {
  if (shotfunCoreDir) return path.resolve(shotfunCoreDir);
  if (process.env.SHOTFUN_CORE_DIR)
    return path.resolve(process.env.SHOTFUN_CORE_DIR);
  return path.resolve(SCRIPT_DIR, "../../shotfun-core");
}

function readRequiredFile(filePath, label) {
  if (!existsSync(filePath)) throw new Error(`${label} not found: ${filePath}`);
  return readFileSync(filePath, "utf8");
}

function invocationSummary(invocation) {
  return {
    ok: true,
    policy: "drama-gen-asset-image",
    defaultModel: DEFAULT_DRAMA_IMAGE_MODEL,
    selectedModel: invocation.model,
    nonDefaultModelConfirmed: invocation.nonDefaultModelConfirmed,
    cli: invocation.cli,
    args: invocation.args,
    catalogPath: invocation.catalogPath,
    assetImageGeometry: invocation.geometry,
  };
}

function writeJson(value) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  process.stdout.write(text);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function printUsage() {
  console.log(`Usage:
  node agent-skills/drama-gen/scripts/generate-asset-image.mjs \\
    --project-root <project> \\
    --prompt <prompt> \\
    [--output-path <relative-or-absolute-path>] \\
    [--wait] \\
    [--model <model> --confirmed-model] \\
    [image-generate.js options...]

Policy:
  Defaults all 短剧短片 asset-image requests to ${DEFAULT_DRAMA_IMAGE_MODEL}.
  Rejects non-default image models unless --confirmed-model is present.
  Locks asset-image geometry to ${DEFAULT_DRAMA_IMAGE_ASPECT_RATIO} ${DEFAULT_DRAMA_IMAGE_WIDTH}x${DEFAULT_DRAMA_IMAGE_HEIGHT}, independent of project video aspect ratio.
  When --output-path is present, automatically waits for the task so the local file exists before completion.
  Forwards to shotfun-core/scripts/cli/image-generate.js with an explicit --model.`);
}
