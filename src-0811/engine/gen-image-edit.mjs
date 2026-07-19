// 图生图 CLI。multipart POST fanziai(OpenAI 兼容 /v1/images/edits):拿一张参考图 + 英文改写指令 → 生成图。
// fanziai 图生图走 /images/edits；具体模型能力以实时清单和上游响应为准。用途:①真人↔卡通"同人物保脸"线
// ②转绘 Class D 锁脸修复 ③"上传参考图再生成"路线。个别模型/渠道不支持时有防御性回退提示(见末尾)。
// 用法: node gen-image-edit.mjs --image <参考图> --prompt "英文改写指令" --out "输出.png" [--model CX-gpt-image-2] [--size 1024x1024]
// 环境: FANZI_BASE_URL、FANZI_KEY
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, extname, basename } from "node:path";
import { createHash } from "node:crypto";
import { assertModelAccessible, createTimeoutSignal } from "./lib/model-access.mjs";
import { buildImagePrompt, DEFAULT_IMAGE_MODEL, extractImageResult, normalizeImageSize } from "./lib/image-request.mjs";
import { modelOverrideNotice, runtimeModelDecision } from "./lib/runtime-model-selection.mjs";
import { registerArtifact } from "./lib/project-state.mjs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const image = arg("image");
const prompt = arg("prompt");
const out = arg("out");
const modelDecision = runtimeModelDecision("image", arg("model", ""), DEFAULT_IMAGE_MODEL);
const model = modelDecision.model;
if (modelDecision.overridden) console.log(`[gen-image-edit] ${modelOverrideNotice(modelDecision)}`);
const requestedSize = arg("size", "1024x1024");
const imageFormat = normalizeImageSize(model, requestedSize);
const requestPrompt = buildImagePrompt(model, prompt, imageFormat);
const stateDir = arg("state-dir", "");
const artifactType = arg("artifact-type", "image");
const artifactKind = arg("artifact-kind", "");
const artifactLabel = arg("artifact-label", "");
const base = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
const key = process.env.FANZI_KEY || "";
if (!image || !prompt || !out) { console.error("用法: --image <参考图> --prompt <英文指令> --out <路径.png> [--model CX-gpt-image-2] [--size 1024x1024]"); process.exit(2); }
if (!base || !key) { console.error("缺环境变量 FANZI_BASE_URL / FANZI_KEY"); process.exit(2); }
if (!existsSync(image)) { console.error(`参考图不存在: ${image}`); process.exit(1); }

function mimeOf(p) {
  const e = extname(p).toLowerCase();
  return e === ".png" ? "image/png" : e === ".webp" ? "image/webp" : e === ".jpg" || e === ".jpeg" ? "image/jpeg" : "image/png";
}

const generation = createTimeoutSignal(900_000);
const requestId = `imgedit_${createHash("sha256").update(`${model}\n${requestedSize}\n${prompt}\n${out}`).digest("hex").slice(0, 24)}`;
try {
  await assertModelAccessible({ base, key, model });
  const buf = await readFile(image);
  const fd = new FormData();
  fd.set("image", new Blob([buf], { type: mimeOf(image) }), basename(image));
  fd.set("prompt", requestPrompt);
  fd.set("model", model);
  fd.set("n", "1");
  fd.set("size", imageFormat.effectiveSize);
  if (imageFormat.adjusted) console.log(`[gen-image-edit] CX 尺寸适配:${imageFormat.requestedSize} → ${imageFormat.effectiveSize}(${imageFormat.aspectRatio})`);
  console.log(`[gen-image-edit] 请求 ${model} 图生图 ${imageFormat.effectiveSize} · request_id=${requestId} …`);
  const startedAt = Date.now();
  const heartbeat = setInterval(() => console.log(`[gen-image-edit] 仍在生成 · 已等待 ${Math.round((Date.now() - startedAt) / 1000)}s · request_id=${requestId}`), 15_000);
  heartbeat.unref?.();
  let resp;
  try {
    resp = await fetch(`${base}/images/edits`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Idempotency-Key": requestId, "X-Client-Request-Id": requestId }, // multipart 不手设 Content-Type
      body: fd, signal: generation.controller.signal,
    });
  } finally { clearInterval(heartbeat); }
  const text = await resp.text();
  let j; try { j = JSON.parse(text); } catch { j = null; }
  if (!resp.ok || !j || j.error) {
    const msg = (j && (j.error?.message || j.error)) || text.slice(0, 300);
    console.error(`[gen-image-edit] 失败 HTTP ${resp.status} · request_id=${requestId}: ${String(msg).slice(0, 300)}`);
    if (resp.status === 404 || /no.*distributor|无可用渠道|not found|unsupported/i.test(String(msg))) {
      console.error(`→ 该模型/渠道(${model})此刻不支持图生图。换个支持的图片模型重试;或兜底:让多模态模型看参考图写详细描述 → 走 gen-image 纯文生图。`);
    }
    process.exit(1);
  }
  const extracted = extractImageResult(j);
  const url = extracted.urls[0];
  const b64 = extracted.base64s[0];
  await mkdir(dirname(out), { recursive: true });
  if (url) {
    const download = createTimeoutSignal(120_000);
    let imageBuffer;
    try {
      const img = await fetch(url, { signal: download.controller.signal });
      if (!img.ok) { console.error(`下载失败 HTTP ${img.status} · request_id=${requestId}`); process.exit(1); }
      imageBuffer = Buffer.from(await img.arrayBuffer());
    }
    finally { download.clear(); }
    await writeFile(out, imageBuffer);
  } else if (b64) {
    await writeFile(out, Buffer.from(b64, "base64"));
  } else { console.error(`响应里没有可下载图片 · request_id=${requestId}，禁止自动重交`); process.exit(1); }
  console.log(`[gen-image-edit] ✅ 已保存: ${out}`);
  if (stateDir) {
    try {
      await registerArtifact(stateDir, { type: artifactType, kind: artifactKind || undefined, label: artifactLabel || basename(out), path: out, stage: "image-generation", status: "ready" });
    } catch (e) { console.warn(`[gen-image-edit] ⚠ 写工程态失败(不影响出图): ${e.message}`); }
  }
} catch (e) {
  console.error("[gen-image-edit] 异常:", e.name === "AbortError" ? `本地等待超时(>900s) · request_id=${requestId}——上游可能仍在生成并已扣费,请先查积分明细,禁止直接重发` : e.message);
  process.exit(1);
} finally { generation.clear(); }
