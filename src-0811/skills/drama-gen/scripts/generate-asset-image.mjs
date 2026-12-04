#!/usr/bin/env node
// 媒措Moving运行适配副本：保留作者的短剧资产图模型门禁、16:9 参考图契约和本地落盘要求，
// 只把旧 shotfun-core 图片 CLI 替换为媒措Moving engine/gen-image(.edit).mjs。
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_DRAMA_IMAGE_MODEL = "CX-gpt-image-2";
export const DEFAULT_DRAMA_IMAGE_ASPECT_RATIO = "16:9";
export const DEFAULT_DRAMA_IMAGE_WIDTH = 2560;
export const DEFAULT_DRAMA_IMAGE_HEIGHT = 1440;
export const DEFAULT_DRAMA_IMAGE_RESOLUTION = "2K";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(SCRIPT_DIR, "../../..");
const ENGINE_DIR = process.env.SHOTFUN_ENGINE_DIR || path.join(APP_ROOT, "engine");
const LEGACY_DEFAULTS = new Set([
  "gpt-image2", "gpt_image_2", "gpt-image-2", "gpt-image-2-pro", "gpt-image-2-2k", "gpt-image-2-4k",
]);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error?.stack || error?.message || String(error)}\n`);
    process.exitCode = 1;
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return printUsage();
  const invocation = buildInvocation(options);
  if (options.policyPlan || options.dryRun) {
    writeJson({ ok: true, dryRun: true, ...invocationSummary(invocation) });
    return;
  }
  if (existsSync(invocation.outputPath) && !options.force) {
    writeJson({ ok: true, status: "COMPLETED", skippedExisting: true, outputPath: invocation.outputPath, model: invocation.model });
    return;
  }

  const child = await run(invocation.executable, invocation.args, invocation.cwd);
  if (child.status !== 0 || !existsSync(invocation.outputPath)) {
    const detail = String(child.stderr || child.stdout || "图片引擎未返回本地产物").trim();
    const failure = classifyAssetImageFailure(detail);
    writeJson({
      ok: false,
      status: failure.status,
      retrySafe: failure.retrySafe,
      error: detail.slice(-2000),
      outputPath: invocation.outputPath,
      model: invocation.model,
      note: failure.note,
    });
    if (detail) process.stderr.write(`${detail}\n`);
    process.stderr.write(`${failure.note}\n`);
    process.exitCode = child.status || 1;
    return;
  }

  writeJson({
    ok: true,
    status: "COMPLETED",
    outputPath: invocation.outputPath,
    model: invocation.model,
    usedReferenceImage: Boolean(invocation.referencePath),
    assetImageGeometry: invocation.geometry,
  });
}

export function classifyAssetImageFailure(detail) {
  const text = String(detail || "");
  if (/(?:HTTP\s*)?502|Bad Gateway/i.test(text)) {
    return {
      status: "GATEWAY_FAILED",
      retrySafe: false,
      note: "中转站网关返回 502；该单项失败不应阻断其他独立图片。为避免重复扣费，不自动重交本项。",
    };
  }
  return { status: "FAILED", retrySafe: false, note: "该单项失败不应阻断同批其他独立图片。" };
}

export function buildInvocation(options = {}) {
  const projectRoot = path.resolve(options.projectRoot || process.env.SHOTFUN_WORK_DIR || process.cwd());
  if (!options.prompt) throw new Error("--prompt 不能为空");
  if (!options.outputPath) throw new Error("--output-path 不能为空");

  const softwareModel = String(process.env.SHOTFUN_IMAGE_MODEL || "").trim();
  const configuredModel = softwareModel || DEFAULT_DRAMA_IMAGE_MODEL;
  const explicitModel = String(options.model || "").trim();
  let requestedModel = softwareModel || explicitModel || configuredModel;
  if (LEGACY_DEFAULTS.has(requestedModel.toLowerCase())) requestedModel = configuredModel;
  if (!softwareModel && requestedModel !== configuredModel && !options.confirmedModel) {
    throw new Error(`当前图片模型是 ${configuredModel}。如用户明确确认改用 ${requestedModel}，请追加 --confirmed-model。`);
  }

  const outputPath = path.isAbsolute(options.outputPath)
    ? path.resolve(options.outputPath)
    : path.resolve(projectRoot, options.outputPath);
  const referencePath = options.imageFile
    ? (path.isAbsolute(options.imageFile) ? path.resolve(options.imageFile) : path.resolve(projectRoot, options.imageFile))
    : "";
  if (referencePath && !existsSync(referencePath)) throw new Error(`参考图不存在: ${referencePath}`);

  const entry = referencePath ? "gen-image-edit.mjs" : "gen-image.mjs";
  const args = [
    path.join(ENGINE_DIR, entry),
    ...(referencePath ? ["--image", referencePath] : []),
    "--prompt", options.prompt,
    "--out", outputPath,
    "--model", requestedModel,
    "--size", `${DEFAULT_DRAMA_IMAGE_WIDTH}x${DEFAULT_DRAMA_IMAGE_HEIGHT}`,
    "--state-dir", projectRoot,
    "--artifact-type", "image",
    "--artifact-kind", options.assetType || "asset",
    "--artifact-label", options.label || path.basename(outputPath),
  ];
  return {
    executable: process.env.SHOTFUN_NODE_EXE || process.execPath,
    args,
    cwd: projectRoot,
    projectRoot,
    outputPath,
    referencePath,
    model: requestedModel,
    entry,
    geometry: {
      aspectRatio: DEFAULT_DRAMA_IMAGE_ASPECT_RATIO,
      width: DEFAULT_DRAMA_IMAGE_WIDTH,
      height: DEFAULT_DRAMA_IMAGE_HEIGHT,
      resolution: DEFAULT_DRAMA_IMAGE_RESOLUTION,
    },
  };
}

export function parseArgs(argv = []) {
  const options = { prompt: "", outputPath: "", projectRoot: "", model: "", imageFile: "", assetType: "", label: "" };
  const valueFlags = new Map([
    ["--project-root", "projectRoot"], ["--dir", "projectRoot"], ["--prompt", "prompt"],
    ["--output-path", "outputPath"], ["--out", "outputPath"], ["--model", "model"], ["--image-model", "model"],
    ["--image-file", "imageFile"], ["--image", "imageFile"], ["--asset-type", "assetType"], ["--label", "label"],
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") { options.help = true; continue; }
    if (arg === "--confirmed-model" || arg === "--user-confirmed-model" || arg === "--allow-non-default-image-model") { options.confirmedModel = true; continue; }
    if (arg === "--policy-plan") { options.policyPlan = true; continue; }
    if (arg === "--dry-run") { options.dryRun = true; continue; }
    if (arg === "--force") { options.force = true; continue; }
    if (["--wait", "--agent-output"].includes(arg)) continue;
    let matched = false;
    for (const [flag, key] of valueFlags) {
      if (arg === flag) {
        const value = argv[index + 1];
        if (!value || value.startsWith("--")) throw new Error(`${flag} 缺少参数`);
        options[key] = value;
        index += 1;
        matched = true;
        break;
      }
      if (arg.startsWith(`${flag}=`)) {
        options[key] = arg.slice(flag.length + 1);
        matched = true;
        break;
      }
    }
    if (!matched && arg.startsWith("--")) {
      // 作者旧 CLI 的画幅字段由本适配器固定，不转交给媒措Moving引擎覆盖提示词效果。
      if (["--aspect-ratio", "--resolution", "--width", "--height", "--input"].includes(arg)) index += 1;
    }
  }
  return options;
}

function run(executable, args, cwd) {
  return new Promise((done) => {
    const child = spawn(executable, args, { cwd, env: process.env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => done({ status: 1, stdout, stderr: `${stderr}\n${error.message}` }));
    child.on("close", (status) => done({ status: status ?? 1, stdout, stderr }));
  });
}

function invocationSummary(invocation) {
  return {
    mode: "xiaofan-drama-asset-image",
    model: invocation.model,
    engineEntry: invocation.entry,
    outputPath: invocation.outputPath,
    referencePath: invocation.referencePath,
    assetImageGeometry: invocation.geometry,
  };
}

function writeJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function printUsage() {
  console.log("node generate-asset-image.mjs --project-root <工程> --prompt <完整提示词> --output-path <图片路径> [--image-file <参考图>] [--model <模型> --confirmed-model] [--dry-run]");
}
