// 出图 CLI:调 fanziai(OpenAI 兼容 /v1/images/generations)生成图片并下载落盘。
// 用法: node gen-image.mjs (--prompt "提示词" | --prompt-file "提示词.txt") --out "输出.png" [--model CX-gpt-image-2] [--size 1024x1024]
// 环境变量: FANZI_BASE_URL(如 https://api.fanziai.com/v1)、FANZI_KEY
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, basename } from "node:path";
import { createHash } from "node:crypto";
import { registerArtifact } from "./lib/project-state.mjs"; // 可选工程态(仅 --state-dir 时写)
import { assertModelAccessible, createTimeoutSignal } from "./lib/model-access.mjs";
import { buildImagePrompt, DEFAULT_IMAGE_MODEL, extractImageResult, normalizeImageSize } from "./lib/image-request.mjs";
import { modelOverrideNotice, runtimeModelDecision } from "./lib/runtime-model-selection.mjs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const promptFile = arg("prompt-file", "");
const prompt = promptFile ? await readFile(promptFile, "utf8") : arg("prompt");
const out = arg("out");
const modelDecision = runtimeModelDecision("image", arg("model", ""), DEFAULT_IMAGE_MODEL);
const model = modelDecision.model;
if (modelDecision.overridden) console.log(`[gen-image] ${modelOverrideNotice(modelDecision)}`);
const requestedSize = arg("size", "1024x1024");
const imageFormat = normalizeImageSize(model, requestedSize);
const requestPrompt = buildImagePrompt(model, prompt, imageFormat);
const rawTimeoutSec = Number(arg("timeout-seconds", "900"));
const timeoutSec = Number.isFinite(rawTimeoutSec) ? Math.max(60, Math.min(1800, Math.round(rawTimeoutSec))) : 900;
const rawHeartbeatSec = Number(arg("heartbeat-seconds", "15"));
const heartbeatSec = Number.isFinite(rawHeartbeatSec) ? Math.max(1, Math.min(60, Math.round(rawHeartbeatSec))) : 15;
// 可选工程态:给了 --state-dir 就把这张图登记进 .shotfun/artifacts.json(UI/工作台索引源);不给则 standalone 行为不变。
const stateDir = arg("state-dir", "");
const artifactType = arg("artifact-type", "image");
const artifactKind = arg("artifact-kind", "");
const artifactLabel = arg("artifact-label", "");
const base = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
const key = process.env.FANZI_KEY || "";

if (!prompt || !out) { console.error("用法: (--prompt <文本> | --prompt-file <文件>) --out <路径.png>"); process.exit(2); }
if (!base || !key) { console.error("缺环境变量 FANZI_BASE_URL / FANZI_KEY"); process.exit(2); }

// CX 等图片适配器可能长时间保持一个同步 HTTP 请求。持续心跳避免 Codex 因 180 秒无输出误判挂死，
// 同时给中转站最多 15 分钟；超时后只报 request id，绝不自动重交。
const generation = createTimeoutSignal(timeoutSec * 1000);
const requestId = `img_${createHash("sha256").update(`${model}\n${requestedSize}\n${prompt}\n${out}`).digest("hex").slice(0, 24)}`;
try {
  await assertModelAccessible({ base, key, model });
  if (imageFormat.adjusted) console.log(`[gen-image] CX 尺寸适配:请求 ${imageFormat.requestedSize} → 实际 ${imageFormat.effectiveSize}(${imageFormat.aspectRatio})；创意提示词原文不改，只附加画幅声明`);
  console.log(`[gen-image] 正在提交 ${model} ${imageFormat.effectiveSize} · request_id=${requestId} …完成前请勿中断或重复提交`);
  const startedAt = Date.now();
  const heartbeat = setInterval(() => {
    const elapsed = Math.round((Date.now() - startedAt) / 1000);
    console.log(`[gen-image] 仍在生成 · 已等待 ${elapsed}s · request_id=${requestId}`);
  }, heartbeatSec * 1000);
  heartbeat.unref?.();
  let resp;
  try {
    resp = await fetch(`${base}/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Accept: "application/json,image/*",
        "Idempotency-Key": requestId,
        "X-Client-Request-Id": requestId,
      },
      body: JSON.stringify({ model, prompt: requestPrompt, n: 1, size: imageFormat.effectiveSize }),
      signal: generation.controller.signal,
    });
  } finally {
    clearInterval(heartbeat);
  }
  const contentType = String(resp.headers.get("content-type") || "").toLowerCase();
  let directImage = null;
  let j = {};
  if (contentType.startsWith("image/")) directImage = Buffer.from(await resp.arrayBuffer());
  else {
    const responseText = await resp.text();
    try { j = responseText ? JSON.parse(responseText) : {}; }
    catch { j = { error: { message: `非 JSON 响应(${contentType || "unknown"}):${responseText.slice(0, 180)}` } }; }
  }
  if (!resp.ok || j.error) {
    console.error(`出图失败 HTTP ${resp.status} · request_id=${requestId}:`, JSON.stringify(j.error || j).slice(0, 400));
    process.exit(1);
  }
  const extracted = extractImageResult(j);
  const url = extracted.urls[0];
  const b64 = extracted.base64s[0];
  await mkdir(dirname(out), { recursive: true });
  if (directImage?.length) {
    await writeFile(out, directImage);
  } else if (url) {
    // 下载单独计时，不能复用已消耗 8 分钟的生成计时器。
    const download = createTimeoutSignal(120_000);
    let imageBuffer;
    try {
      const img = await fetch(url, { signal: download.controller.signal });
      if (!img.ok) { console.error(`下载图片失败 HTTP ${img.status} · request_id=${requestId}`); process.exit(1); }
      imageBuffer = Buffer.from(await img.arrayBuffer());
    }
    finally { download.clear(); }
    await writeFile(out, imageBuffer);
  } else if (b64) {
    await writeFile(out, Buffer.from(b64, "base64"));
  } else {
    const taskId = j?.task_id || j?.taskId || j?.id || j?.data?.id || "";
    console.error(`响应里没有可下载图片${taskId ? `，但返回 task_id=${taskId}` : ""} · request_id=${requestId}。禁止自动重交，请用该编号在中转站找回结果`);
    process.exit(1);
  }
  console.log(`[gen-image] ✅ 已保存: ${out}`);
  // 工程态:登记这张图(有 --state-dir 才写)。非致命:出图成功绝不因写状态失败而挂。
  if (stateDir) {
    try {
      await registerArtifact(stateDir, { type: artifactType, kind: artifactKind || undefined, label: artifactLabel || basename(out), path: out, stage: "image-generation", status: "ready" });
    } catch (e) { console.warn(`[gen-image] ⚠ 写工程态失败(不影响出图): ${e.message}`); }
  }
} catch (e) {
  console.error("[gen-image] 异常:", e.name === "AbortError" ? `本地等待超时(>${timeoutSec}s) · request_id=${requestId}——上游可能仍在生成并已扣费,请先查积分明细,禁止直接重发` : e.message);
  process.exit(1);
} finally {
  generation.clear();
}
