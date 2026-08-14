// 出视频 CLI:忠实移植梵子(fanzi-opencode-engine)已打磨的「视频异步生成」逻辑。
// 提交 → 拿 task id → 轮询 → 取产物 URL → 下载落盘。核心路径 = 文生视频(t2v) + 图生视频(i2v)。
//
// 用法:
//   node gen-video.mjs --prompt "<英文提示词>" --out "<输出.mp4>" \
//        [--model seedance_2_720p] [--seconds 5] [--aspect-ratio 9:16] \
//        [--resolution 720p] [--image <参考图URL或本地路径,i2v用>] \
//        [--images "url1,url2,本地路径3"](逗号分隔多张参考图;与 --image 合并去重) \
//        [--first-image <URL/本地>] [--last-image <URL/本地>] \
//        [--audio <音频URL或本地路径>] [--audios "音频1,音频2"] [--no-audio] [--poll-timeout 900]
//   续取(不重新提交、不重复扣费):
//   node gen-video.mjs --resume-task <taskId> --out "<输出.mp4>" [--poll-timeout 900]
//
// 环境变量: FANZI_BASE_URL(如 https://api.fanziai.com/v1)、FANZI_KEY
//
// ─── 忠实性说明(契约以梵子源码为准) ──────────────────────────────────────────
//   提交端点 / 请求体字段 / 轮询端点 / 状态判定 / 结果URL多字段兼容 / 下载,
//   全部照抄 renderer/src/api/providerClient.ts 的「站点统一 /v1/videos」主路径。
//   梵子源逐处标在注释里(格式:梵子源 providerClient.ts:行号)。
//   梵子原代码走 window.fanzi.http(Electron 主进程代理),本脚本一律改成 Node 原生 fetch。
//
// ─── 本版留 TODO 的复杂分支(梵子源位置已标) ───────────────────────────────────
//   · omnihuman 数字人:需「人物图 + 驱动音频」双闸；本版已接 reference_audios/audio_url。
//   · 视频参考(v2v)已接通:--video/--videos 会上传并同时写入 reference_videos、
//       reference_video_urls、video/video_url/input_video 等渠道兼容字段。
//   · multipart 提交与多提交端点兜底(submitMultipartVideo):站点统一后主路径不用,未移植。
//       梵子源 providerClient.ts:1940-1961、:2007-2022。
//
// ─── 已移植的正规路径(原 TODO,2026-07-14 收口) ────────────────────────────────
//   · 上传本地素材换公网 URL:本地参考图现在**先上传成公网 http(s) URL**再进请求体
//       (uploadLocalAsset,忠实移植梵子 providerClient.ts:585 uploadAsset +
//        :567 shouldSendUploadAuth 白名单)。上传失败才退回 data: URL 内联兜底(见 resolveRef)。
//       治「本地图内联 base64 撑爆 900KB 请求体 → 退化成文生视频丢角色一致性」。
//   · 轮询瞬断容错 + --resume-task:见下方轮询循环注释。治「一次 fetch failed 整段失败 →
//       codex 重新提交同一段 → 双份扣费」。
import { writeFile, mkdir, readFile, rename, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { probe } from "./lib/ff.mjs"; // P1-03:下载后 ffprobe 校验真视频
import { basename, dirname, extname } from "node:path";
import { updateGenerationTask, registerArtifact, readGenerationTasks } from "./lib/project-state.mjs"; // 可选工程态(仅 --state-dir + --unit-id 时写)
import { assertVideoModelAccessible } from "./lib/model-access.mjs";
import { applyRelayPricing, classifyVideoSubmitFailure, isBad, registryInfo, validateVideoRequest } from "./lib/task-registry.mjs";
import { modelOverrideNotice, runtimeModelDecision } from "./lib/runtime-model-selection.mjs";
import { buildOmniHiVideoRequest, isOmniHiMediaBase, omniHiVideoJobUrl, omniHiVideoSubmitUrl } from "./lib/omnihi-video.mjs";

// ─────────────────────────── CLI 参数 ───────────────────────────
function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

// 提示词:--prompt 直传,或 --prompt-file 从文件读(编排层用·避免超长提示词撞命令行长度限)。
let prompt = arg("prompt");
const promptFileArg = arg("prompt-file", "");
if (!prompt && promptFileArg) {
  try { prompt = readFileSync(promptFileArg, "utf8"); } catch (e) { console.error(`读 --prompt-file 失败: ${e.message}`); process.exit(2); }
}
const out = arg("out");
const modelDecision = runtimeModelDecision("video", arg("model", ""), "seedance_2_720p");
const model = modelDecision.model;
if (modelDecision.overridden) console.log(`[gen-video] ${modelOverrideNotice(modelDecision)}`);
const secondsArg = Number(arg("seconds", "5"));
const aspectRatio = arg("aspect-ratio", "9:16");
const resolutionArg = arg("resolution", ""); // 空=按模型ID后缀/兜底推导
const imageArg = arg("image", "");           // i2v 单张参考图(URL 或本地路径,向后兼容)
const imagesArg = arg("images", "");         // 多张参考图,逗号分隔(URL/本地混合);与 --image 合并去重
const firstImageArg = arg("first-image", ""); // 可选首帧
const lastImageArg = arg("last-image", "");   // 可选尾帧
const videoRefArg = arg("video", "");         // v2v 动作参考(URL 或本地·单个);转绘固定传身份抑制源片段
const videosArg = arg("videos", "");          // 多个视频参考,逗号分隔(URL/本地混合)
const audioRefArg = arg("audio", "");         // 单个参考/驱动音频(URL 或本地)
const audiosArg = arg("audios", "");          // 多个音频参考,逗号分隔(URL/本地混合)
const generateAudio = !hasFlag("no-audio");   // 默认开声音;--no-audio 关
// ★Bug⑦修:非数字(如 --poll-timeout 480s / abc)→ NaN → deadline=NaN → 提交扣费却零轮询假超时。显式 isFinite 兜底(Math.max 救不了 NaN)。
const _pt = Number(arg("poll-timeout", "900"));
const pollTimeoutSec = Number.isFinite(_pt) && _pt > 0 ? _pt : 900; // 上游常超过 8 分钟；默认持续守候 15 分钟
// 续取已提交任务:只轮询 + 下载,**绝不重新提交**(治轮询断网后误重交 → 双份扣费)。
const resumeTaskId = arg("resume-task", "").trim();
// 可选工程态:给了 --state-dir + --unit-id 就把 taskNo/completed 写进 .shotfun/generation_tasks.json
//   (编排层 redraw-generate 用·崩了凭 taskNo 续跑防重扣);不给则 standalone 行为完全不变。
const stateDir = arg("state-dir", "").trim();
const unitId = arg("unit-id", "").trim();
const totalStartedMs = Date.now();
async function recordTaskState(patch, artifact) {
  if (!stateDir || !unitId) return; // 未接工程态 → 静默跳过
  try {
    await updateGenerationTask(stateDir, unitId, patch);
    if (artifact) await registerArtifact(stateDir, artifact);
  } catch (e) {
    console.warn(`[gen-video] ⚠ 写工程态失败(不影响生成): ${e.message}`); // 非致命:生成成功绝不因写状态失败而挂
  }
}
// P0-01:拿到 taskNo 后的严格持久化。失败返回 false → 调用方标 ambiguous 并退出,绝不当无事继续/自动重交。
async function recordTaskStateStrict(patch) {
  if (!stateDir || !unitId) return true; // standalone 无需持久化
  try { await updateGenerationTask(stateDir, unitId, patch); return true; } catch { return false; }
}
// P0-01:请求指纹(同一请求重试/重启识别为同一个,配合 submitting 状态防重复付费)
const requestHash = createHash("sha1").update(JSON.stringify({
  p: (prompt || "").slice(0, 800), model, seconds: secondsArg, aspectRatio,
  image: imageArg, images: imagesArg, video: videoRefArg, videos: videosArg, audio: audioRefArg, audios: audiosArg,
})).digest("hex").slice(0, 16);

const base = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
const key = process.env.FANZI_KEY || "";
const omniHiMedia = isOmniHiMediaBase(base);
let submitRequestStarted = false;

class VideoPreflightError extends Error {
  constructor(message, code = "VIDEO_REQUEST_INVALID") { super(message); this.name = "VideoPreflightError"; this.code = code; }
}

class HttpResponseError extends Error {
  constructor(message, response) { super(message); this.name = "HttpResponseError"; this.response = response; }
}

if (!out || (!prompt && !resumeTaskId)) {
  console.error('用法: --prompt <文本> --out <路径.mp4> [--model seedance_2_720p] [--seconds 5] [--aspect-ratio 9:16] [--resolution 720p] [--image <URL/本地图>] [--images "url1,url2,本地3"]\n或续取(不重新提交): --resume-task <taskId> --out <路径.mp4>');
  process.exit(2);
}
if (!base || !key) { console.error("缺环境变量 FANZI_BASE_URL / FANZI_KEY"); process.exit(2); }

// ─────────────────────────── 通用 HTTP(Node 原生 fetch) ───────────────────────────
// 替代梵子的 window.fanzi.http;签名/超时/错误风格与 gen-image.mjs 保持一致(AbortController 超时)。
async function httpJson(method, url, { headers = {}, body, timeoutMs = 60000 } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method,
      headers,
      // FormData 原样透传(multipart 上传用,fetch 自动带 boundary,勿手设 Content-Type);字符串原样;其余 JSON 序列化。
      body: body !== undefined ? (typeof body === "string" || (typeof FormData !== "undefined" && body instanceof FormData) ? body : JSON.stringify(body)) : undefined,
      signal: ac.signal,
    });
    const text = await resp.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { ok: resp.ok, status: resp.status, body: parsed };
  } catch (e) {
    // 与梵子 httpRequest 一致:异常归一成 status 0 的失败响应,不抛(由 ensureOk 统一报错)。
    return { ok: false, status: 0, body: null, error: e.name === "AbortError" ? `Timeout after ${timeoutMs}ms` : `${e.name}: ${e.message}` };
  } finally {
    clearTimeout(timer);
  }
}

// 梵子源 providerClient.ts:394 ensureOk —— 非 2xx 抛带响应片段的错误(隐私:只含 body,不含任何 header/key)。
function ensureOk(resp, action) {
  if (!resp.ok) {
    const bodyText = typeof resp.body === "string" ? resp.body : JSON.stringify(resp.body);
    throw new HttpResponseError(`[${action}] ${resp.error ?? `HTTP ${resp.status}`}: ${(bodyText ?? "").slice(0, 400)}`, resp);
  }
}

// ─────────────────────────── 通用小工具(梵子源 providerClient.ts) ───────────────────────────
function uniqueStrings(values) { return Array.from(new Set(values.filter(Boolean))); } // :1676
function asRecord(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } // :1680
function firstString(...values) { // :1559
  for (const v of values) if (typeof v === "string" && v.trim()) return v.trim();
  return "";
}
function extractTaskData(value) { // :1684
  const root = asRecord(value);
  const data = asRecord(root.data);
  return Object.keys(data).length ? data : root;
}

// ─────────────────────────── 任务id提取(多字段兼容,梵子源 :1690) ───────────────────────────
function extractTaskId(value) {
  const root = asRecord(value);
  const data = asRecord(root.data);
  const task = extractTaskData(value);
  return firstString(
    root.id, root.task_id, root.taskId, root.operation_name, root.operationName, root.name,
    data.id, data.task_id, data.taskId, data.operation_name, data.operationName, data.name,
    task.id, task.task_id, task.taskId, task.operation_name, task.operationName, task.name,
    asRecord(task.output).task_id, asRecord(task.output).taskId,
  );
}

// ─────────────────────────── 结果视频 URL 提取(多字段兼容 + 排除图片URL) ───────────────────────────
function looksLikeVideoUrl(value) { // :1718
  return /^https?:\/\//i.test(value) && (
    /\.(mp4|mov|webm|m3u8)(\?|#|$)/i.test(value) ||
    /\/(video|videos|content|download|file|files)\//i.test(value)
  );
}
// 明显是图片的 URL 要排除,否则会把首帧/预览图/参考图当视频播 → 黑屏。梵子源 :1727 isImageUrl。
function isImageUrl(value) {
  if (/\.(mp4|mov|webm|m3u8|mkv|avi|m4v)(\?|#|$)/i.test(value)) return false;
  return /\.(png|jpe?g|webp|gif|bmp|avif|svg|heic|heif)(\?|#|$)/i.test(value) || /\/images?\//i.test(value);
}
function deepFindVideoUrl(value, depth = 0) { // :1733
  if (depth > 6 || value == null) return "";
  if (typeof value === "string") return looksLikeVideoUrl(value) ? value : "";
  if (Array.isArray(value)) { for (const item of value) { const f = deepFindVideoUrl(item, depth + 1); if (f) return f; } return ""; }
  if (typeof value !== "object") return "";
  const record = value;
  const preferredKeys = ["video_url", "videoUrl", "url", "content_url", "contentUrl", "output_url", "outputUrl", "download_url", "downloadUrl", "file_url", "fileUrl", "uri"];
  for (const k of preferredKeys) { const field = record[k]; if (typeof field === "string" && looksLikeVideoUrl(field)) return field; }
  for (const item of Object.values(record)) { const f = deepFindVideoUrl(item, depth + 1); if (f) return f; }
  return "";
}
function extractVideoUrl(value) { // :1771
  const task = extractTaskData(value);
  const metadata = asRecord(task.metadata);
  const content = asRecord(task.content);
  const output = asRecord(task.output);
  const data = asRecord(task.data);
  const dataOutput = asRecord(data.output);
  const direct = firstString(
    task.video_url, task.videoUrl, task.url, task.content_url, task.output_url,
    metadata.url, metadata.video_url,
    content.video_url, content.videoUrl, content.url,
    output.video_url, output.videoUrl, output.url, output.uri,
    dataOutput.video_url, dataOutput.videoUrl, dataOutput.url, dataOutput.uri,
    data.video_url, data.videoUrl, data.url, data.uri,
  );
  if (direct.startsWith("http") && !isImageUrl(direct)) return direct;
  for (const container of [task, metadata, content, output, data, dataOutput]) {
    for (const key of ["videos", "urls", "files", "outputs", "contents", "creations", "generatedVideos"]) {
      const list = container[key];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (typeof item === "string" && item.startsWith("http") && !isImageUrl(item)) return item;
        const itemRecord = asRecord(item);
        const video = asRecord(itemRecord.video);
        const url = firstString(itemRecord.video_url, itemRecord.videoUrl, itemRecord.url, itemRecord.output_url, itemRecord.uri, video.uri, video.url);
        if (url.startsWith("http") && !isImageUrl(url)) return url;
      }
    }
  }
  return deepFindVideoUrl(value);
}
function deepCollectVideoUrls(value, depth = 0, urls = new Set()) { // :1821
  if (depth > 7 || value == null) return urls;
  if (typeof value === "string") { if (looksLikeVideoUrl(value)) urls.add(value); return urls; }
  if (Array.isArray(value)) { for (const item of value) deepCollectVideoUrls(item, depth + 1, urls); return urls; }
  if (typeof value !== "object") return urls;
  const record = value;
  for (const k of ["video_url", "videoUrl", "url", "content_url", "contentUrl", "output_url", "outputUrl", "download_url", "downloadUrl", "file_url", "fileUrl", "uri"]) {
    const field = record[k];
    if (typeof field === "string" && looksLikeVideoUrl(field)) urls.add(field);
  }
  for (const item of Object.values(record)) deepCollectVideoUrls(item, depth + 1, urls);
  return urls;
}
function extractVideoUrls(value) { // :1855
  const first = extractVideoUrl(value);
  return uniqueStrings([first, ...Array.from(deepCollectVideoUrls(value))].filter(Boolean)).filter((u) => !isImageUrl(u));
}

// ─────────────────────────── 失败原因 & 错误真伪判定(梵子源 :2222 / :2177) ───────────────────────────
function looksLikeError(v) { // :2223
  if (v == null) return false;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") { const s = v.toLowerCase().trim(); return s !== "" && !["success", "succeeded", "ok", "0", "done", "completed", "finished"].includes(s); }
  if (typeof v === "object") {
    const o = v;
    const msg = o.message ?? o.msg ?? o.reason;
    if (msg != null) return looksLikeError(msg);
    if (o.code != null) return looksLikeError(o.code);
    return Object.keys(o).length > 0;
  }
  return false;
}
function extractVideoFailReason(raw) { // :2177(逐字端口:多字段兜底挖上游真实错误)
  const r = raw;
  if (!r || typeof r !== "object") return "";
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const td = isObj(r.task) ? r.task : isObj(r.data) ? r.data : r;
  const out = isObj(td.output) ? td.output : {};
  const errObj = isObj(r.error) ? r.error : isObj(td.error) ? td.error : isObj(out.error) ? out.error : {};
  const itemsArr = Array.isArray(r.items) ? r.items : Array.isArray(td.items) ? td.items : Array.isArray(out.items) ? out.items : [];
  const item0 = asRecord(itemsArr[0]);
  const itemErr = asRecord(item0.error);
  const cands = [
    itemErr?.message, itemErr?.msg, item0.error, item0.fail_reason, item0.status_msg, item0.task_status_msg,
    errObj?.message, errObj?.msg, errObj?.reason, r.error, td.error,
    r.message, td.message, out.message,
    td.fail_reason, out.fail_reason, r.fail_reason,
    td.task_status_msg, out.task_status_msg, r.task_status_msg,
    td.status_reason, out.status_reason,
    itemErr?.code, errObj?.code, r.code, td.code,
  ];
  for (const c of cands) {
    if (typeof c === "string" && looksLikeError(c)) return c.trim();
    if (typeof c === "number" && c !== 0) return `code ${c}`;
  }
  return "";
}

// ─────────────────────────── 尺寸(梵子源 modelCapabilities.ts) ───────────────────────────
function sizeFromVideoParams(ar, resolution) { // modelCapabilities.ts:750
  const longSide = resolution === "1080p" ? 1920 : resolution === "720p" ? 1280 : 854;
  const shortSide = resolution === "1080p" ? 1080 : resolution === "720p" ? 720 : 480;
  if (ar === "21:9") return `${longSide}x${Math.round((longSide * 9) / 21)}`;
  if (ar === "16:9") return `${longSide}x${shortSide}`;
  if (ar === "4:3") return `${Math.round((shortSide * 4) / 3)}x${shortSide}`;
  if (ar === "1:1") return `${shortSide}x${shortSide}`;
  if (ar === "3:4") return `${shortSide}x${Math.round((shortSide * 4) / 3)}`;
  return `${shortSide}x${longSide}`;
}
// ─────────────────────────── 参考图解析(URL 直传 / 本地→先上传公网 URL) ───────────────────────────
function mimeFromExt(p) {
  const e = extname(p).toLowerCase();
  return e === ".png" ? "image/png"
    : e === ".jpg" || e === ".jpeg" ? "image/jpeg"
    : e === ".webp" ? "image/webp"
    : e === ".gif" ? "image/gif"
    : e === ".bmp" ? "image/bmp"
    : e === ".avif" ? "image/avif"
    : e === ".mp4" || e === ".m4v" ? "video/mp4"
    : e === ".mov" ? "video/quicktime"
    : e === ".webm" ? "video/webm"
    : "image/png";
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ★安全白名单:上传时是否对该 uploadUrl 携带 Authorization(Bearer key)。
// 梵子源 providerClient.ts:567 shouldSendUploadAuth —— key 只发给「它本来就属于的站」:
//   ① fanziai.com 及其子域;② 与 FANZI_BASE_URL 同主机。其余主机一律裸传(把 key 发第三方=凭据外泄面)。
//   URL 解析失败一律不带(保守)。(梵子还有「用户显式 assetUploadUrl 同主机」第三分支 :580-581,本 CLI 无该配置项。)
function shouldSendUploadAuth(uploadUrl) {
  const hostOf = (u) => { if (!u || !u.trim()) return ""; try { return new URL(u.trim()).hostname.toLowerCase(); } catch { return ""; } };
  const host = hostOf(uploadUrl);
  if (!host) return false; // 解析失败:保守不带
  if (host === "fanziai.com" || host.endsWith(".fanziai.com")) return true;
  const baseHost = hostOf(base);
  if (baseHost && host === baseHost) return true;
  return false;
}

// 从上传响应体任意层挖公网 URL。梵子源 providerClient.ts:1566 deepFindPublicUrl(逐字端口)。
function deepFindPublicUrl(value, depth = 0) {
  if (depth > 6 || value == null) return "";
  if (typeof value === "string") return /^https?:\/\//i.test(value.trim()) ? value.trim() : "";
  if (Array.isArray(value)) { for (const item of value) { const f = deepFindPublicUrl(item, depth + 1); if (f) return f; } return ""; }
  if (typeof value !== "object") return "";
  const record = value;
  const preferredKeys = ["url", "file_url", "fileUrl", "asset_url", "assetUrl", "public_url", "publicUrl", "download_url", "downloadUrl", "cdn_url", "cdnUrl"];
  for (const k of preferredKeys) { const f = deepFindPublicUrl(record[k], depth + 1); if (f) return f; }
  for (const item of Object.values(record)) { const f = deepFindPublicUrl(item, depth + 1); if (f) return f; }
  return "";
}

// 本地图上传成公网 http(s) URL(Bug1 修复主体)。忠实移植梵子 providerClient.ts:585 uploadAsset:
//   端点候选(:598-607):① {origin}/media/upload(国内自建图床,优先,只收 file 字段)
//                        ② {base}/files ③ {base}/uploads ④ {base}/assets(multipart 字段 file + purpose/kind/mime)
//   (梵子第②位还有 aiid 第三方图床 imageproxy.zhongzhuan.chat(:602-604),本 CLI 不移植:
//    不把用户素材发第三方域,且该链路曾发生图床链腐 404。)
//   瞬时失败(HTTP 0 / 5xx)每端点重试 3 次,400ms→800ms 线性退避(:631-648,RETRY_POLICIES.upload 等价)。
//   multipart 被 400/404/405/415/422 拒 → 同端点再试一次 JSON base64(:649-659)。
//   成功判定 = deepFindPublicUrl 从响应体挖到公网 URL(:644)。
const uploadCache = new Map(); // 本地路径 → 已上传公网 URL(同一路径只传一次,--image/--images 重复引用不重复上传)
async function uploadLocalAsset(path) {
  const cached = uploadCache.get(path);
  if (cached) return cached;
  const buf = await readFile(path);
  const mime = mimeFromExt(path);
  const kind = mime.startsWith("video/") ? "video" : "image"; // 视频参考上传要标 kind=video
  const filename = basename(path) || "reference.png";
  let origin = "";
  try { origin = new URL(base).origin; } catch { origin = ""; }
  const uploadUrls = uniqueStrings([...(origin ? [`${origin}/media/upload`] : []), `${base}/files`, `${base}/uploads`, `${base}/assets`]);
  const errors = [];
  for (const uploadUrl of uploadUrls) {
    const isPlainFileHost = /\/media\/upload$/i.test(uploadUrl); // 自建图床只收 file 字段,不要 purpose 等(梵子源 :619)
    const sendAuth = shouldSendUploadAuth(uploadUrl);
    const headers = { Accept: "application/json" };
    if (sendAuth) headers.Authorization = `Bearer ${key}`;
    let resp;
    let url = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      // FormData 每次 fetch 会被消费,须逐次重建。
      const fd = new FormData();
      if (!isPlainFileHost) { fd.set("purpose", "assistants"); fd.set("kind", kind); fd.set("mime", mime); } // 梵子源 :640
      fd.set("file", new Blob([buf], { type: mime }), filename); // multipart 字段名 file(梵子源 :641)
      resp = await httpJson("POST", uploadUrl, { headers, body: fd, timeoutMs: 240_000 }); // 240s=梵子默认 timeoutSeconds(:629)
      url = resp.ok ? deepFindPublicUrl(resp.body) : "";
      if (url) break;
      if (!(resp.status === 0 || resp.status >= 500)) break; // 非瞬时错误(4xx)不重试(梵子源 :646)
      if (attempt < 3) await sleep(400 * attempt);
    }
    // 某些接口要 JSON base64(multipart 给 400/404/405/415/422 时再试一次 JSON)。梵子源 :649-659。
    if (!url && resp && [400, 404, 405, 415, 422].includes(resp.status)) {
      const jr = await httpJson("POST", uploadUrl, {
        headers: { ...headers, "Content-Type": "application/json" },
        body: { filename, mime, kind, sizeBytes: buf.byteLength, base64: buf.toString("base64") },
        timeoutMs: 240_000,
      });
      url = jr.ok ? deepFindPublicUrl(jr.body) : "";
      resp = jr;
    }
    if (url) { uploadCache.set(path, url); return url; }
    // 失败信息只含端点+状态码,不含任何 header/key。非白名单域如实标注(梵子源 :661)。
    errors.push(`${uploadUrl} -> HTTP ${resp?.status ?? 0}${resp?.ok ? ",无 URL" : ""}${sendAuth ? "" : "(非白名单域·未携带凭据)"}`);
  }
  throw new Error(`素材上传失败: ${errors.join("; ")}`);
}

// 梵子对视频参考素材要求 http(s) / asset:// 公网地址(会拒 data: 与本地路径,见 validateVideoReferenceUrls :1497)。
// Bug1 修复:本地路径 → **先上传成公网 http(s) URL**(uploadLocalAsset,梵子正规路径);
//   上传失败才退回旧的 data: URL 内联兜底(小图仍可用;大图会被下方 900KB 请求体护栏如实拦下)。
//   远程 URL / asset:// 原样直传,行为不变。
async function resolveRef(value, label) {
  if (!value) return "";
  const v = value.trim();
  if (/^https?:\/\//i.test(v) || /^asset:\/\//i.test(v)) return v; // 公网/人像库直传
  try {
    const url = await uploadLocalAsset(v);
    console.log(`[gen-video] ${label} 本地文件已上传成公网 URL: ${url}`);
    return url;
  } catch (e) {
    console.warn(`[gen-video] ⚠ ${label} 上传失败(${e.message}),退回 data: URL 内联兜底;大图可能触发「请求体过大」。`);
    const buf = await readFile(v);
    return `data:${mimeFromExt(v)};base64,${buf.toString("base64")}`;
  }
}

// 请求体大小护栏(梵子源 :1516 assertVideoPayloadSize,上限 900KB)——内联大图会在此被拦。
const MAX_VIDEO_REQUEST_BYTES = 900_000;
function assertVideoPayloadSize(payload) {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json).byteLength;
  if (bytes > MAX_VIDEO_REQUEST_BYTES) {
    throw new Error(`[createVideo] 请求体过大(约 ${(bytes / 1024 / 1024).toFixed(2)} MB)。请把本地参考图先上传成远程 http(s) URL 后再生成。`);
  }
}

// ─────────────────────────── 提交任务(--resume-task 时整段跳过,绝不重新提交) ───────────────────────────
async function submitTask() {
  if (isBad(model)) throw new VideoPreflightError(`模型「${model}」已下架(站点无可用渠道)，未提交付费请求`, "VIDEO_MODEL_KNOWN_BAD");
  // 分辨率:模型 ID 后缀 > --resolution > 兜底 720p。梵子源 providerClient.ts:2041-2042。
  const modelResMatch = /[_-]((?:480|720|1080)p)(?:[_-]|$)/.exec(model || "");
  const resolution = modelResMatch?.[1] ?? (resolutionArg || "720p");
  const size = sizeFromVideoParams(aspectRatio, resolution);

  // 在上传素材和付费 POST 前做两层零费用闸：实时在册/入口 + 本地能力上限。
  // 只阻断并说明，不截时长、不删图、不换模型、不改提示词。
  const imagesList = imagesArg.split(",").map((s) => s.trim()).filter(Boolean);
  const rawImageRefs = uniqueStrings([imageArg.trim(), ...imagesList]);
  const videoRefList = [videoRefArg, ...videosArg.split(",").map((s) => s.trim())].filter(Boolean);
  const rawVideoRefs = uniqueStrings(videoRefList);
  const audioRefList = [audioRefArg, ...audiosArg.split(",").map((s) => s.trim())].filter(Boolean);
  const rawAudioRefs = uniqueStrings(audioRefList);
  if (/^omnihuman/i.test(model) && (!rawImageRefs.length || !rawAudioRefs.length)) {
    throw new VideoPreflightError("数字人(OmniHuman)必须同时提供人物参考图和驱动音频，已在付费提交前停止");
  }
  // 先用免费实时清单把中转站新增模型注册进动态能力表，再校验时长/参考素材。
  // 全程发生在上传素材和付费 POST 之前。
  const live = await assertVideoModelAccessible({ base, key, model, timeoutMs: 10_000 });
  applyRelayPricing([...(live.pricing || []), ...(live.item ? [live.item] : [])]);
  const validation = validateVideoRequest(model, {
    seconds: secondsArg,
    refImages: rawImageRefs.length,
    refVideos: rawVideoRefs.length,
    refAudio: rawAudioRefs.length,
    resolution,
  });
  if (!validation.ok) {
    throw new VideoPreflightError(`模型「${model}」与当前任务不兼容：${validation.errors.join("；")}。请重新分段或换兼容模型；软件没有截短时长、删除参考素材或改写提示词`);
  }
  const liveInfo = registryInfo(model);
  const livePrice = liveInfo?.billing === "per_second" ? `¥${liveInfo.pricePerSecond}/秒` : liveInfo?.billing === "per_call" ? `¥${liveInfo.pricePerCall}/次` : "价格未知";
  console.log(`[gen-video] 免费预检通过:账号可见 · 统一 /v1/videos 入口 · 动态能力匹配 · 实时价 ${livePrice}`);
  const dur = secondsArg;

  // 参考素材解析
  const refImage = await resolveRef(imageArg, "参考图(--image)");
  // 多参考图:--images 逗号分隔,逐张解析(URL 直传 / 本地 data: 内联兜底,同 resolveRef 规则)。
  const refImages = [];
  for (let i = 0; i < imagesList.length; i++) {
    refImages.push(await resolveRef(imagesList[i], `参考图#${i + 1}(--images)`));
  }
  const firstFrameUrl = await resolveRef(firstImageArg, "首帧(--first-image)");
  const lastFrameUrl = await resolveRef(lastImageArg, "尾帧(--last-image)");
  // 视频参考(v2v 动作参考):--video 单个 + --videos 逗号分隔,本地→上传公网URL(同参考图)。
  const vids = [];
  for (let i = 0; i < videoRefList.length; i++) vids.push(await resolveRef(videoRefList[i], `视频参考#${i + 1}(--video)`));
  const vidRefs = uniqueStrings(vids);
  const audios = [];
  for (let i = 0; i < audioRefList.length; i++) audios.push(await resolveRef(audioRefList[i], `音频参考#${i + 1}(--audio)`));
  const audioRefs = uniqueStrings(audios);
  // 普通参考图数组(多张):--image 在前 + --images 按序在后,合并去重。
  // 梵子源 providerClient.ts:1888-1898 extractImageRefs:多张参考图收集 + uniqueStrings 去重;
  //   且首/尾帧**绝不进**该数组(:1889-1892 教训:进了会顶掉第 0 位,把提示词里「图片N=X」的锚点整体错位)——
  //   本脚本同构:--first-image/--last-image 只走下方专用字段,不占 imgs 编号位。
  // 数组顺序即锚点序:第 N 位对应提示词里的 <<<image_N>>> 标签(约定见 skills/_shared/reference-anchors.md)。
  const imgs = uniqueStrings([refImage, ...refImages]);

  // 模式判定(忠实照抄梵子 HEAD 锁定路径):有首尾帧→first_last;有任意参考图/首帧→image2video;否则 text2video。
  // 梵子源 providerClient.ts:2066-2073。
  const useFrames = !!lastFrameUrl && (!!firstFrameUrl || imgs.length >= 1);
  const mode = useFrames ? "first_last" : (imgs.length || firstFrameUrl) ? "image2video" : "text2video";

  // ─── 提交请求体(字段名/结构逐字照抄站点统一路径)。梵子源 providerClient.ts:2074-2158 ───
  const vbody = {
    model,                                    // 原样传(不改下划线/短横线)
    prompt,
    duration: dur,                            // int(站点要 int,字符串会被 400)
    seconds: String(dur),                     // 站点统一入口 seconds 是 string(发 int 会被入口 400)
    size,
    ratio: aspectRatio,
    aspect_ratio: aspectRatio,
    resolution,
    mode,                                     // text2video / image2video / first_last
    generate_audio: generateAudio !== false,
    watermark: false,
  };
  // 首帧:旧字段 + Geeknow 原生别名。梵子源 :2095-2098。
  if (firstFrameUrl) {
    vbody.image = firstFrameUrl; vbody.input_reference = firstFrameUrl;
    vbody.first_image = firstFrameUrl; vbody.first_frame_url = firstFrameUrl; vbody.first_image_url = firstFrameUrl;
  }
  // 尾帧:旧字段 + Geeknow 别名。梵子源 :2100-2103。
  if (lastFrameUrl) {
    vbody.end_image = lastFrameUrl; vbody.last_frame_url = lastFrameUrl;
    vbody.last_image = lastFrameUrl; vbody.last_image_url = lastFrameUrl;
  }
  // 参考图回填(★全能参考锁定通道):多张参考图整批、同时进 images + reference_images + reference_image_urls
  // 三个字段(上游各渠道认的字段名不同,多带无害)。梵子源 providerClient.ts:2110(收集自 :2054 extractImageRefs)。
  // seedance「锁角色/场景」靠的就是 images 数组 + mode=image2video 这一组合(梵子源 :2104-2109)。
  // (梵子源 :2116-2117 sd2_manxue 首尾帧与参考图互斥的特判未移植——该两模型已由 isBad 拦截。)
  if (imgs.length) { vbody.images = imgs; vbody.reference_images = imgs; vbody.reference_image_urls = imgs; }
  // 视频参考(v2v):seedance reference_videos/_urls + omni-fast-v2v video/video_url/input_video。梵子源 providerClient.ts:2123-2129。
  // 转绘原片复刻:把对应源片段 delogo+降采样+强模糊+去音(redact-clip.mjs)后当 --video 传,只搬运动/表演/机位/节奏不泄脸。
  if (vidRefs.length) {
    vbody.videos = vidRefs; vbody.video_reference = vidRefs[0];
    vbody.reference_videos = vidRefs; vbody.reference_video_urls = vidRefs;
    vbody.video = vidRefs[0]; vbody.video_url = vidRefs[0]; vbody.input_video = vidRefs[0];
  }
  // 音频参考/驱动音频:兼容 Seedance 音色参考与 OmniHuman 驱动音频字段。梵子源 :2119-2122。
  if (audioRefs.length) {
    vbody.audios = audioRefs; vbody.reference_audios = audioRefs; vbody.reference_audio_urls = audioRefs;
    vbody.audio = audioRefs[0]; vbody.audio_url = audioRefs[0]; vbody.input_audio = audioRefs[0];
  }

  // orientation:sd-2/sd-2-vip 必填,其它模型忽略无害。梵子源 :2136-2137。
  const arM = /^(\d+):(\d+)$/.exec(aspectRatio);
  vbody.orientation = arM && Number(arM[1]) > Number(arM[2]) ? "landscape" : "portrait";
  // sd-2 / sd-2-vip:size 要字面 "large"/"small"。梵子源 :2140-2142。
  if (/^sd-2(-vip)?$/i.test(model.trim())) vbody.size = resolution === "1080p" ? "large" : "small";
  // 即梦 jimeng-sd2:只认 metadata.{modeType,ratio,enableSound}。梵子源 :2147-2158。
  if (/jimeng-sd2/i.test(model)) {
    const modeType = mode === "first_last" ? "frames2video" : mode === "image2video" ? "image2video" : "text2video";
    if (modeType === "frames2video" && firstFrameUrl && lastFrameUrl) vbody.images = [firstFrameUrl, lastFrameUrl];
    vbody.metadata = { modeType, ratio: aspectRatio, enableSound: generateAudio !== false ? "on" : "off" };
  }

  assertVideoPayloadSize(vbody);

  // ─── 提交 POST {base}/videos。梵子源 providerClient.ts:2159 submitJsonVideo(:1908) ───
  const attemptAt = new Date().toISOString();
  const stateReady = await recordTaskStateStrict({ status: "submitting", taskNo: null, requestHash, attemptAt, note: "付费 POST 即将发出" });
  if (!stateReady) throw new VideoPreflightError("无法在付费提交前写入任务账本，已停止请求以避免重复扣费", "VIDEO_LEDGER_WRITE_FAILED");
  console.log(`[gen-video] 提交 ${model} ${size} ${dur}s mode=${mode} …`);
  submitRequestStarted = true;
  const submitStartedMs = Date.now();
  await recordTaskState({ submittedAt: new Date(submitStartedMs).toISOString() });
  const submitBody = omniHiMedia ? buildOmniHiVideoRequest({
    model,
    prompt,
    duration: dur,
    resolution,
    aspectRatio,
    generateAudio,
    images: imgs,
    firstImage: firstFrameUrl,
    lastImage: lastFrameUrl,
    videos: vidRefs,
    audios: audioRefs,
  }) : vbody;
  const submitResp = await httpJson("POST", omniHiMedia ? omniHiVideoSubmitUrl(base) : `${base}/videos`, {
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
    body: submitBody,
    timeoutMs: 60_000,
  });
  ensureOk(submitResp, "createVideo");
  const taskId = extractTaskId(submitResp.body);
  if (!taskId) {
    throw new HttpResponseError(`createVideo: 响应里没有 task id, body=${JSON.stringify(submitResp.body).slice(0, 300)}`, submitResp);
  }
  await recordTaskState({
    acceptedAt: new Date().toISOString(),
    submissionElapsedSeconds: Math.round((Date.now() - submitStartedMs) / 10) / 100,
  });
  console.log(`[gen-video] 已受理, task_id=${taskId}`);
  return { taskId, refVideoUrls: vidRefs }; // vidRefs=我们送进去的参考视频URL,响应会回显它们,轮询里要排除
}

// ─────────────────────────── 主流程 ───────────────────────────
async function main() {
  let taskId;
  // ★Bug3:提交时送的"参考视频URL"会在任务响应里被回显,不能把它当成结果视频。收集起来在轮询里排除。
  const excludeUrls = new Set();
  if (resumeTaskId) {
    // Bug2 配套:凭 task_id 续取已提交任务——只轮询+下载,不重新提交、不重复扣费。
    taskId = resumeTaskId;
    // 续取排除参考URL:--exclude-url 显式传入 + ★P1-02 从工程态账本自动载入提交时存的 refVideoUrls
    for (const u of arg("exclude-url", "").split(",").map((s) => s.trim()).filter(Boolean)) excludeUrls.add(u);
    if (stateDir && unitId) {
      try { const gt = await readGenerationTasks(stateDir); const t = gt && gt.tasks && gt.tasks.find((x) => x.taskKey === unitId || (!x.taskKey && x.unitId === unitId)); for (const u of (t && t.refVideoUrls) || []) excludeUrls.add(u); } catch {}
    }
    console.log(`[gen-video] --resume-task: 续取已提交任务 task_id=${taskId}(只轮询+下载,不重新提交;已排除 ${excludeUrls.size} 个输入参考URL)`);
    await recordTaskState({ status: "submitted", taskNo: taskId, resumedAt: new Date().toISOString() }); // 续取:幂等重写
  } else {
    let sub;
    try {
      sub = await submitTask();
    } catch (e) {
      const response = e?.response || null;
      let outcome;
      if (response || submitRequestStarted) {
        outcome = classifyVideoSubmitFailure({ status: response?.status || 0, body: response?.body, error: response?.error || e?.message || "" });
      } else if (e instanceof VideoPreflightError || e?.retryable === false) {
        outcome = { status: "validation_failed", retrySafe: true, reason: "付费请求前校验未通过" };
      } else {
        outcome = { status: "preparation_failed", retrySafe: true, reason: "素材准备或免费预检失败，尚未发出付费请求" };
      }
      const note = `${outcome.reason}: ${e?.message || e}`.slice(0, 800);
      await recordTaskState({ status: outcome.status, taskNo: null, requestHash, failedAt: new Date().toISOString(), note, retrySafe: outcome.retrySafe });
      if (outcome.retrySafe) console.error(`[gen-video] 提交未创建任务(${outcome.status})，可在修复参数/渠道后安全重试：${e?.message || e}`);
      else console.error(`[gen-video] 提交结果未知(ambiguous)，为防重复扣费请先对账，勿自动重交：${e?.message || e}`);
      throw e;
    }
    taskId = sub.taskId;
    for (const u of sub.refVideoUrls || []) excludeUrls.add(u);
    // ★P0-01:拿到 taskNo 立即严格落盘;失败=ambiguous+退出非零(可能已扣费,绝不当无事继续/自动重交)。
    const persisted = await recordTaskStateStrict({ status: "submitted", taskNo: taskId, requestHash, refVideoUrls: sub.refVideoUrls || [] }); // P1-02:存参考URL,恢复时凭它排除
    if (!persisted) {
      await recordTaskState({ status: "ambiguous", taskNo: taskId, note: "taskNo 落盘失败,可能已扣费,需人工对账" }).catch(() => {});
      console.error(`[gen-video] ✗ P0-01:taskNo=${taskId} 落盘失败 → 标 ambiguous 退出。**请勿自动重交**(可能已扣费)。人工核对后凭此 taskNo 续取: --resume-task ${taskId}`);
      process.exit(1);
    }
  }

  // 轮询端点(站点统一 + 旧接口兜底)。梵子源 providerClient.ts:1533-1545 videoStatusEndpoints。
  const pollEndpoints = omniHiMedia
    ? [omniHiVideoJobUrl(base, taskId)]
    : uniqueStrings([`${base}/videos/${taskId}`, `${base}/video/generations/${taskId}`]);
  // 内容端点(succeeded 但无直链时的带鉴权兜底)。梵子源 :1547-1551 + :2303-2306。
  const contentEndpoints = omniHiMedia ? [] : pollEndpoints.map((e) => (e.includes("?") ? e.replace("?", "/content?") : `${e}/content`));

  // ─── 轮询直到出结果 / 失败 / 超时。梵子源 providerClient.ts:2237 pollVideoTask ───
  // Bug2 修复:轮询**瞬时网络错误容错**——fetch failed/TypeError(httpJson 已归一成 status 0)、5xx、
  //   以及一轮全 404(任务刚提交尚未可查)都不再一抖就抛,而是在**同一个 task_id 上重试轮询**:
  //   3s→6s→12s→24s→30s 封顶退避,连续 8 次失败或超总超时才放弃;**绝不因轮询失败而重新提交任务**
  //   (重新提交=双份扣费)。非瞬时错误(401/403 等 4xx)不属网络抖动,仍如实抛。
  //   梵子源 pollVideoTask :2266-2271 同思路(单端点 404/瞬时错误只换端点不判死),这里再加跨轮次容错。
  const deadline = Date.now() + Math.max(30, pollTimeoutSec) * 1000;
  const intervalMs = 5000;
  // 连接瞬断不能让后台已成功的任务失去客户端守候。只要没到总 deadline，就始终在同一 task_id
  // 上退避重试；401/403 等明确非瞬时错误仍立即停止。绝不因轮询失败重新提交。
  const MAX_CONSECUTIVE_POLL_FAILS = Number.POSITIVE_INFINITY;
  let consecutivePollFails = 0;
  // 放弃轮询时的口径:任务已提交,别让 codex/用户误重交。
  const abandonMsg = () => `任务已提交(task_id=${taskId}),仅轮询失败,请勿重复提交!可稍后凭 task_id 续取: node gen-video.mjs --resume-task ${taskId} --out <路径.mp4>`;
  let videoUrl = "";
  const t0 = Date.now();
  await recordTaskState({ pollStartedAt: new Date(t0).toISOString() });
  while (Date.now() < deadline) {
    // 每轮遍历端点:带直链的成功响应优先采用;成功但无直链先记下继续找;404 换下一个;其它错误记为兜底。梵子源 :2250-2272。
    let resp = null, okNoUrlResp = null, fallbackResp = null;
    for (const url of pollEndpoints) {
      const c = await httpJson("GET", url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, timeoutMs: 30_000 });
      if (c.ok) {
        if (extractVideoUrls(c.body).length > 0) { resp = c; break; }
        if (!okNoUrlResp) okNoUrlResp = c;
        continue;
      }
      if (c.status === 404) continue;
      if (!fallbackResp) fallbackResp = c;
    }
    if (!resp) resp = okNoUrlResp ?? fallbackResp;
    // 本轮没有可用应答:resp 为空=所有端点 404;status 0=连接级失败(fetch failed/TypeError/超时);5xx=上游临时抽风。
    if (!resp || !resp.ok) {
      const transient = !resp || resp.status === 0 || resp.status >= 500;
      if (transient) {
        consecutivePollFails += 1;
        if (consecutivePollFails >= MAX_CONSECUTIVE_POLL_FAILS) {
          await recordTaskState({ status: "submitted", note: `轮询连续失败，任务号仍有效；${abandonMsg()}`, pollingInterruptedAt: new Date().toISOString() });
          console.error(`[gen-video] 连续 ${consecutivePollFails} 次轮询失败,放弃轮询。${abandonMsg()}`);
          process.exit(1);
        }
        const backoffMs = Math.min(3000 * 2 ** (consecutivePollFails - 1), 30_000);
        const cause = resp ? (resp.error ?? `HTTP ${resp.status}`) : "所有轮询端点 404";
        console.warn(`[gen-video] ⚠ 轮询瞬断(${cause}),${Math.round(backoffMs / 1000)}s 后在同一 task_id 上重试(连续第 ${consecutivePollFails} 次；总守候 ${pollTimeoutSec}s),不会重新提交任务…`);
        await sleep(backoffMs);
        continue;
      }
      ensureOk(resp, "pollVideo"); // 非瞬时(4xx)→ 如实抛(错误体只含响应片段,不含 key)
    }
    consecutivePollFails = 0; // 有可用应答 → 清零连续失败计数

    const r = resp.body;
    const taskData = extractTaskData(r);
    const out2 = asRecord(taskData.output);
    // 状态字段多字段兼容。梵子源 :2276-2291。
    const rawStatus = String(
      r?.status ?? r?.state ?? r?.task_status ?? r?.taskStatus ??
      taskData?.status ?? taskData?.state ?? taskData?.task_status ?? taskData?.taskStatus ??
      out2?.task_status ?? out2?.taskStatus ?? out2?.status ?? out2?.state ??
      (r?.done === true ? "done" : undefined) ?? ""
    ).toLowerCase();

    // ★Bug3:排除掉我们送进去的参考视频URL(响应会回显),否则会把参考片当结果、提前判成功、下参考片。
    let urls = extractVideoUrls(r).filter((u) => !excludeUrls.has(u));
    videoUrl = urls[0] ?? "";

    // 成功/失败/进行中判定。★改:先认明确 status(尤其 in_progress/running → 继续等),
    //   只有在【没有明确状态】时才靠"找到结果URL"判成功。避免 in_progress 时被回显URL误判完成。
    let status = "unknown";
    if (["failed", "fail", "failure", "error", "cancelled", "canceled", "rejected", "timeout"].includes(rawStatus)) status = "failed";
    else if (["running", "processing", "in_progress", "submitted"].includes(rawStatus)) status = "running";
    else if (["created", "queueing", "queued", "pending", "pending_wait"].includes(rawStatus)) status = "queued";
    else if (["success", "succeeded", "completed", "done", "finish", "finished", "succeeded_with_warnings"].includes(rawStatus)) status = "succeeded";
    else if (videoUrl) status = "succeeded"; // 无明确状态时才靠"拿到(非参考)结果URL"判成功
    else if (looksLikeError(r?.error) || looksLikeError(taskData?.error) || looksLikeError(out2?.error) || looksLikeError(out2?.code)) status = "failed";
    // 若 status=succeeded 但 videoUrl 为空(被排除或没直链),下方 succeeded 分支会用 content 端点兜底。

    // 上游真实进度(可选展示)。梵子源 :2311-2316。
    const progRaw = r?.progress ?? taskData?.progress ?? out2?.progress;
    let progress;
    if (progRaw != null) {
      const n = typeof progRaw === "string" ? parseFloat(String(progRaw).replace("%", "")) : Number(progRaw);
      if (Number.isFinite(n)) progress = Math.max(0, Math.min(100, n > 0 && n <= 1 ? Math.round(n * 100) : Math.round(n)));
    }

    const elapsed = Math.round((Date.now() - t0) / 1000);
    if (status === "succeeded") {
      // succeeded 但无直链 → 用带鉴权的内容端点兜底。梵子源 :2303-2306。
      if (!videoUrl && contentEndpoints[0]) videoUrl = contentEndpoints[0];
      await recordTaskState({
        upstreamCompletedAt: new Date().toISOString(),
        generationElapsedSeconds: Math.round((Date.now() - t0) / 10) / 100,
      });
      console.log(`[gen-video] 生成完成(${elapsed}s)`);
      break;
    }
    if (status === "failed") {
      const reason = extractVideoFailReason(r) || rawStatus || "未知原因";
      const failure = classifyVideoSubmitFailure({ status: 500, body: r, error: reason });
      const refunded = failure.status === "refunded";
      await recordTaskState({ status: refunded ? "refunded" : "failed", note: reason, failedAt: new Date().toISOString(), retrySafe: refunded });
      console.error(`[gen-video] 生成失败: ${reason}`);
      process.exit(1);
    }
    console.log(`[gen-video] 轮询中 status=${rawStatus || status}${progress != null ? ` progress=${progress}%` : ""} (已等 ${elapsed}s)`);
    await sleep(intervalMs);
  }

  if (!videoUrl) {
    await recordTaskState({ status: "submitted", note: `轮询超时，任务号仍有效；${abandonMsg()}`, pollingInterruptedAt: new Date().toISOString() });
    console.error(`[gen-video] 超时(>${pollTimeoutSec}s)仍未拿到视频结果。${abandonMsg()}`);
    process.exit(1);
  }

  // ─── 下载产物落盘。梵子源 providerClient.ts:2327 downloadBinary ───
  // 安全:只对 fanziai.com 及其子域带 Authorization(避免把 Key 发到聚合的第三方直链主机)。梵子源 :2331-2341。
  let needAuth = false;
  try { const host = new URL(videoUrl).hostname.toLowerCase(); needAuth = host === "fanziai.com" || host.endsWith(".fanziai.com"); } catch { needAuth = false; }

  console.log(`[gen-video] 下载视频 …`);
  const downloadStartedMs = Date.now();
  await recordTaskState({ downloadStartedAt: new Date(downloadStartedMs).toISOString() });
  const dlAc = new AbortController();
  const dlTimer = setTimeout(() => dlAc.abort(), 600_000); // 默认 10 分钟(梵子源 :2347)
  try {
    const dl = await fetch(videoUrl, { headers: needAuth ? { Authorization: `Bearer ${key}` } : undefined, signal: dlAc.signal });
    if (!dl.ok) { console.error(`[gen-video] 下载失败: HTTP ${dl.status}`); process.exit(1); }
    const ct = (dl.headers.get("content-type") || "").toLowerCase();
    const buf = Buffer.from(await dl.arrayBuffer());
    // P1-03:验证是真视频,不把 JSON/HTML/错误响应/截断当成功视频落盘。
    const head = buf.subarray(0, 12);
    const isTextLike = /json|html|xml|text\//.test(ct) || [0x7b, 0x5b, 0x3c].includes(buf[0]); // { [ <
    const looksMp4 = buf.length > 12 && head.subarray(4, 8).toString("latin1") === "ftyp";
    const looksWebm = buf.length > 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
    if (isTextLike || buf.length < 2048 || !(looksMp4 || looksWebm)) {
      console.error(`[gen-video] ✗ P1-03:下载内容不是有效视频(content-type=${ct || "?"}, ${buf.length}B, 头=${head.toString("hex")})。不落盘为 mp4(可能错误响应/截断)。`);
      process.exit(1);
    }
    // 原子写:先落 .part → ffprobe 校验(截断的 mp4 靠它抓)→ rename 成正式文件,校验不过绝不留 .mp4。
    await mkdir(dirname(out), { recursive: true });
    const tmpOut = out + ".part";
    await writeFile(tmpOut, buf);
    try {
      const info = await probe(tmpOut);
      if (!info || !(Number(info.duration) > 0)) throw new Error("ffprobe 无有效时长");
    } catch (e) {
      await rm(tmpOut, { force: true }).catch(() => {});
      console.error(`[gen-video] ✗ P1-03:下载视频 ffprobe 校验失败(可能截断/损坏): ${e.message}`);
      process.exit(1);
    }
    await rename(tmpOut, out);
  } finally {
    clearTimeout(dlTimer);
  }

  console.log(`[gen-video] ✅ 已保存: ${out}`);
  // 工程态:记 completed + 登记成片 artifact(有 --state-dir/--unit-id 才写)。
  await recordTaskState(
    {
      status: "completed", outputPath: out,
      downloadCompletedAt: new Date().toISOString(),
      downloadElapsedSeconds: Math.round((Date.now() - downloadStartedMs) / 10) / 100,
      savedAt: new Date().toISOString(),
      totalElapsedSeconds: Math.round((Date.now() - totalStartedMs) / 10) / 100,
    },
    { type: "video", kind: "segment", label: unitId || basename(out), path: out, stage: "video-generation", status: "ready" },
  );
}

main().catch((e) => {
  console.error("[gen-video] 异常:", e.name === "AbortError" ? "超时" : e.message);
  process.exit(1);
});
