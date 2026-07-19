// video-processing.mjs —— 云端视频后处理(去字幕 subtitle-remove)。能力 P1 #10。
//
// ─── 忠实性(业务规则逐字照抄 ShotFun) ───────────────────────────────────────────
//   照抄 D:\ShotFunClaw\agent-skills\shotfun-core\scripts\services\video-processing-service.js
//   + core/task-registry.js(videoProcessTask)+ core/capability-schema.js(video-processing):
//     · 唯一合法操作 = subtitle-remove(字幕擦除),后端 taskCode = ai_smart_erase。
//     · inputParams 只有 { url, durationSeconds }(buildInputParams 'video-process',空值丢弃)。
//     · durationSeconds 默认 5(capability-schema video-processing.durationSeconds.default = 5)。
//     · upscale/超分 已在 ShotFun 下架(task-registry.test.js 断言不含 video_process.upscale;
//       video-processing-service.test.js「rejects removed upscale operation」)——本文件同样必拒,
//       消息与 ShotFun 一致:`operation must be one of: subtitle-remove`。别自己发明超分实现。
//     · 视频输入二选一:远程 URL 或本地文件;本地文件先上传成公网 URL 再提交。
//       两者都缺 → 报错 `Missing --video-url or --video-file`(照 processVideo)。
//   —— 只把「端点 / 目录 / 上传工具」换到 fanziai 约定,业务规则一字不改。
//
// ─── 端点适配(照 ShotFun 路径形状 + 本仓 /videos 约定) ──────────────────────────
//   ShotFun 走通用任务 API:提交 POST /open-api/v1/task/create、轮询 GET /open-api/v1/task/query/{taskNo}。
//   本仓视频约定是 OpenAI 兼容的 {base}/videos 异步(见 gen-video.mjs)。fanziai 的视频处理真实端点
//   ⚠ 未在线核对(needsLiveProbe)。故本文件按「候选端点」依次尝试两种路径形状,提交→轮询→下载,
//   全部不通则优雅报错并提示用 --endpoint / --poll-endpoint 钉死正确端点。
//   轮询 / 结果 URL 提取 / 失败原因挖取,忠实照抄 gen-video.mjs(即梵子 providerClient.ts)的多字段兼容逻辑。
//
// ─── 烧钱闸 ─────────────────────────────────────────────────────────────────────
//   付费能力默认 --dry-run(只打印计划,零网络);--run 才真跑。--self-test 免费自测(纯逻辑,无网络)。
//
// 用法:
//   干跑(默认·不烧钱): node video-processing.mjs --video <URL/本地> --op subtitle-remove --out out.mp4
//   真跑:              node video-processing.mjs --video <URL/本地> --op subtitle-remove --out out.mp4 --run
//   续取已提交任务:     node video-processing.mjs --resume-task <taskId> --out out.mp4 --run
//   自测(免费·无网络): node video-processing.mjs --self-test
//
// 常用旗标:
//   --video <URL/本地>        源视频(远程 URL 或本地路径,本地会先上传);等价 --video-url / --video-file
//   --op subtitle-remove      操作(仅 subtitle-remove;upscale 已下架必拒);等价 --operation
//   --out <x.mp4>             产物落盘路径
//   --duration-seconds <n>    处理时长上限(默认 5)
//   --run                     真跑(不给则 --dry-run 只打印计划)
//   --endpoint <URL>          钉死提交端点(覆盖候选;含 /task/create 走 ShotFun 形状,否则 /videos 形状)
//   --poll-endpoint <URL>     钉死轮询端点(可用 {taskId} 占位)
//   --poll-timeout <秒>       轮询总超时(默认 480)
//   --resume-task <taskId>    只轮询+下载,绝不重新提交(防重复扣费)
//   --project <name>          projectCode(默认 env SHOTFUN_PROJECT_CODE 或 default)
//   --state-dir <工程根>       给了就把产物登记进 .shotfun/artifacts.json(UI 右栏索引源)
//
// 环境变量: FANZI_BASE_URL(如 https://api.fanziai.com/v1)、FANZI_KEY
import { writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname } from "node:path";
import assert from "node:assert/strict";
import { uploadLocalAsset } from "./lib/upload.mjs"; // 本地文件 → 公网 URL(勿重复造轮子)
import { registerArtifact } from "./lib/project-state.mjs"; // 可选工程态(仅 --state-dir 时写)

// ─────────────────────────── CLI 参数(与 gen-image/gen-video 同风格) ───────────────────────────
function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

// ─────────────────────────── ShotFun 业务规则(纯函数,可自测) ───────────────────────────
// 唯一合法操作;upscale 已下架(照 ShotFun task-registry 只留 subtitle_remove)。
const VALID_OPERATIONS = ["subtitle-remove"];
// 操作 → 后端 taskCode(照 core/task-registry.js videoProcessTask: subtitle-remove → ai_smart_erase)。
const TASK_CODES = { "subtitle-remove": "ai_smart_erase" };
// durationSeconds 默认值(照 capability-schema video-processing.durationSeconds.default)。
const DEFAULT_DURATION_SECONDS = 5;

// 归一 + 校验(照 ShotFun normalizeInputs → processVideo 的顺序与消息)。纯逻辑,不碰网络。
//   入参:{ operation, videoUrl?, videoFile?, durationSeconds? }
//   返回:{ operation, taskCode, videoUrl, videoFile, durationSeconds }
function normalizeVideoProcess({ operation, videoUrl, videoFile, durationSeconds } = {}) {
  // ① operation enum(ShotFun normalizeInputs 阶段):upscale / 未知一律拒,消息与 ShotFun 一致。
  if (!VALID_OPERATIONS.includes(operation)) {
    throw new Error(`operation must be one of: ${VALID_OPERATIONS.join(", ")}`);
  }
  // ② 视频输入二选一(ShotFun processVideo:两者都缺才报 Missing;本地文件在真跑时上传成 URL)。
  const url = (videoUrl || "").trim();
  const file = (videoFile || "").trim();
  if (!url && !file) {
    throw new Error("Missing --video-url or --video-file.");
  }
  // ③ durationSeconds 默认 5;显式给了则用给的(允许 0 之外的有限数值)。
  let dur = DEFAULT_DURATION_SECONDS;
  if (durationSeconds !== undefined && durationSeconds !== "" && durationSeconds !== null) {
    const n = Number(durationSeconds);
    if (!Number.isFinite(n)) throw new Error("--duration-seconds must be a number.");
    dur = n;
  }
  return { operation, taskCode: TASK_CODES[operation], videoUrl: url, videoFile: file, durationSeconds: dur };
}

// 构造 ShotFun 形状的任务请求(buildVideoProcessInputParams → buildInputParams 'video-process')。
//   inputParams 只保留 { url, durationSeconds },空值丢弃(照 input-params.js cleanObject)。
function buildTaskRequest({ projectCode, taskCode, url, durationSeconds }) {
  const inputParams = {};
  if (url) inputParams.url = url;
  if (durationSeconds !== undefined && durationSeconds !== null && durationSeconds !== "") {
    inputParams.durationSeconds = durationSeconds;
  }
  return { projectCode, taskCode, inputParams };
}

// ─────────────────────────── 通用小工具 / HTTP(照 gen-video.mjs) ───────────────────────────
function uniqueStrings(values) { return Array.from(new Set(values.filter(Boolean))); }
function asRecord(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
function firstString(...values) {
  for (const v of values) if (typeof v === "string" && v.trim()) return v.trim();
  return "";
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function httpJson(method, url, { headers = {}, body, timeoutMs = 60000 } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? (typeof body === "string" || (typeof FormData !== "undefined" && body instanceof FormData) ? body : JSON.stringify(body)) : undefined,
      signal: ac.signal,
    });
    const text = await resp.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { ok: resp.ok, status: resp.status, body: parsed };
  } catch (e) {
    return { ok: false, status: 0, body: null, error: e.name === "AbortError" ? `Timeout after ${timeoutMs}ms` : `${e.name}: ${e.message}` };
  } finally {
    clearTimeout(timer);
  }
}
// 非 2xx 抛带响应片段的错误(只含 body,不含任何 header/key)。梵子源 providerClient.ts:394 ensureOk。
function ensureOk(resp, action) {
  if (!resp.ok) {
    const bodyText = typeof resp.body === "string" ? resp.body : JSON.stringify(resp.body);
    throw new Error(`[${action}] ${resp.error ?? `HTTP ${resp.status}`}: ${(bodyText ?? "").slice(0, 400)}`);
  }
}

// ─────────────────────────── 任务 id / 结果 URL / 失败原因提取(照 gen-video.mjs) ───────────────────────────
function extractTaskData(value) { // 梵子源 :1684
  const root = asRecord(value);
  const data = asRecord(root.data);
  return Object.keys(data).length ? data : root;
}
function extractTaskId(value) { // 多字段兼容(含 ShotFun taskNo)。梵子源 :1690 + api-client extractTaskNo
  const root = asRecord(value);
  const data = asRecord(root.data);
  const task = extractTaskData(value);
  return firstString(
    root.id, root.task_id, root.taskId, root.taskNo, root.operation_name, root.operationName, root.name,
    data.id, data.task_id, data.taskId, data.taskNo, data.operation_name, data.operationName, data.name,
    task.id, task.task_id, task.taskId, task.taskNo, task.operation_name, task.operationName, task.name,
    asRecord(task.output).task_id, asRecord(task.output).taskId,
  );
}
function looksLikeVideoUrl(value) { // 梵子源 :1718
  return /^https?:\/\//i.test(value) && (
    /\.(mp4|mov|webm|m3u8)(\?|#|$)/i.test(value) ||
    /\/(video|videos|content|download|file|files)\//i.test(value)
  );
}
function isImageUrl(value) { // 梵子源 :1727
  if (/\.(mp4|mov|webm|m3u8|mkv|avi|m4v)(\?|#|$)/i.test(value)) return false;
  return /\.(png|jpe?g|webp|gif|bmp|avif|svg|heic|heif)(\?|#|$)/i.test(value) || /\/images?\//i.test(value);
}
function deepFindVideoUrl(value, depth = 0) { // 梵子源 :1733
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
function extractVideoUrl(value) { // 梵子源 :1771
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
function deepCollectVideoUrls(value, depth = 0, urls = new Set()) { // 梵子源 :1821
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
function extractVideoUrls(value) { // 梵子源 :1855
  const first = extractVideoUrl(value);
  return uniqueStrings([first, ...Array.from(deepCollectVideoUrls(value))].filter(Boolean)).filter((u) => !isImageUrl(u));
}
function looksLikeError(v) { // 梵子源 :2223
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
function extractVideoFailReason(raw) { // 梵子源 :2177(多字段兜底挖上游真实错误)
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
    errObj?.message, errObj?.msg, errObj?.reason, r.error, td.error, r.errorMessage, td.errorMessage,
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

// ─────────────────────────── 端点候选 / 请求体形状 ───────────────────────────
function originOf(base) { try { return new URL(base).origin; } catch { return ""; } }

// 该端点是否是 ShotFun 原生 task 形状(路径含 /task/create 或以 /task 结尾)。
function isTaskShape(endpoint) { return /\/task\/create\b/i.test(endpoint) || /\/task\/?$/i.test(endpoint); }

// 按端点形状构造提交请求体。
//   · ShotFun task 形状:{ projectCode, taskCode, inputParams:{url,durationSeconds} }(原样)。
//   · /videos 形状(本仓约定):把 taskCode/operation/url/时长摊平进请求体(上游各渠道字段名不同,多带无害)。
function buildSubmitBody(endpoint, taskRequest, operation) {
  if (isTaskShape(endpoint)) return { ...taskRequest };
  const { url, durationSeconds } = taskRequest.inputParams;
  return {
    model: taskRequest.taskCode, // 站点若把处理任务也映射到 /videos,taskCode 当 model 名
    task: taskRequest.taskCode,
    operation,
    url,
    video_url: url,
    duration: durationSeconds,
    durationSeconds,
    seconds: durationSeconds !== undefined ? String(durationSeconds) : undefined,
  };
}

// 按提交端点形状派生轮询端点(可被 --poll-endpoint 覆盖)。
function pollEndpointsFor(endpoint, taskId, { base, origin }) {
  if (isTaskShape(endpoint)) {
    return uniqueStrings([`${origin}/open-api/v1/task/query/${encodeURIComponent(taskId)}`]);
  }
  return uniqueStrings([`${base}/videos/${taskId}`, `${base}/video/generations/${taskId}`]);
}

// ─────────────────────────── 提交(依候选端点尝试,全不通优雅报错) ───────────────────────────
async function submitProcessing({ taskRequest, operation, base, origin, key, explicitEndpoint }) {
  // 候选:显式 --endpoint 最高优先;否则先本仓 /videos(约定),再 ShotFun 原生 task 形状。
  const candidates = uniqueStrings([
    explicitEndpoint,
    `${base}/videos`,
    origin ? `${origin}/open-api/v1/task/create` : "",
  ]);
  const attempts = [];
  for (const endpoint of candidates) {
    const body = buildSubmitBody(endpoint, taskRequest, operation);
    console.log(`[video-processing] 提交 ${operation}(taskCode=${taskRequest.taskCode}) → ${endpoint} …`);
    const resp = await httpJson("POST", endpoint, {
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body,
      timeoutMs: 60_000,
    });
    if (resp.ok) {
      // 有些处理端点同步直接返回结果 URL:直接采纳,免轮询。
      const syncUrls = extractVideoUrls(resp.body);
      const taskId = extractTaskId(resp.body);
      if (taskId || syncUrls.length) {
        return { endpoint, taskId, syncUrl: syncUrls[0] || "", body: resp.body };
      }
      attempts.push(`${endpoint} -> HTTP ${resp.status}(2xx 但无 task id / 结果 URL)`);
      continue; // 2xx 却没拿到可用信息 → 换下一个候选
    }
    // 404 / 连接级失败 = 该端点不对,换下一个;其它 4xx 记录后也继续尝试其它形状。
    attempts.push(`${endpoint} -> ${resp.error ?? `HTTP ${resp.status}`}`);
  }
  throw new Error(
    `视频处理端点均不通(fanziai 真实端点未在线核对)。请用 --endpoint 钉死正确的提交端点后重试。\n  已尝试:\n    - ${attempts.join("\n    - ")}`,
  );
}

// ─────────────────────────── 轮询(照 gen-video.mjs,瞬断容错) ───────────────────────────
async function pollUntilDone({ pollEndpoints, key, pollTimeoutSec, taskId }) {
  const deadline = Date.now() + Math.max(30, pollTimeoutSec) * 1000;
  const intervalMs = 5000;
  const MAX_CONSECUTIVE_POLL_FAILS = 8;
  let consecutivePollFails = 0;
  const abandonMsg = () => `任务已提交(task_id=${taskId}),仅轮询失败,请勿重复提交!可稍后续取: node video-processing.mjs --resume-task ${taskId} --out <路径.mp4> --run`;
  const t0 = Date.now();
  let videoUrl = "";
  while (Date.now() < deadline) {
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
    if (!resp || !resp.ok) {
      const transient = !resp || resp.status === 0 || resp.status >= 500;
      if (transient) {
        consecutivePollFails += 1;
        if (consecutivePollFails >= MAX_CONSECUTIVE_POLL_FAILS) {
          throw new Error(`连续 ${consecutivePollFails} 次轮询失败,放弃轮询。${abandonMsg()}`);
        }
        const backoffMs = Math.min(3000 * 2 ** (consecutivePollFails - 1), 30_000);
        const cause = resp ? (resp.error ?? `HTTP ${resp.status}`) : "所有轮询端点 404";
        console.warn(`[video-processing] ⚠ 轮询瞬断(${cause}),${Math.round(backoffMs / 1000)}s 后在同一 task_id 上重试(第 ${consecutivePollFails}/${MAX_CONSECUTIVE_POLL_FAILS} 次),不会重新提交…`);
        await sleep(backoffMs);
        continue;
      }
      ensureOk(resp, "pollVideoProcess"); // 非瞬时(4xx)→ 如实抛
    }
    consecutivePollFails = 0;

    const r = resp.body;
    const taskData = extractTaskData(r);
    const out2 = asRecord(taskData.output);
    const rawStatus = String(
      r?.status ?? r?.state ?? r?.task_status ?? r?.taskStatus ??
      taskData?.status ?? taskData?.state ?? taskData?.task_status ?? taskData?.taskStatus ??
      out2?.task_status ?? out2?.taskStatus ?? out2?.status ?? out2?.state ??
      (r?.done === true ? "done" : undefined) ?? ""
    ).toLowerCase();

    videoUrl = extractVideoUrls(r)[0] ?? "";

    let status = "unknown";
    if (["failed", "fail", "failure", "error", "cancelled", "canceled", "rejected", "timeout"].includes(rawStatus)) status = "failed";
    else if (["running", "processing", "in_progress", "submitted"].includes(rawStatus)) status = "running";
    else if (["created", "queueing", "queued", "pending", "pending_wait"].includes(rawStatus)) status = "queued";
    else if (["success", "succeeded", "completed", "done", "finish", "finished", "succeeded_with_warnings"].includes(rawStatus)) status = "succeeded";
    else if (videoUrl) status = "succeeded";
    else if (looksLikeError(r?.error) || looksLikeError(taskData?.error) || looksLikeError(out2?.error) || looksLikeError(out2?.code)) status = "failed";

    const progRaw = r?.progress ?? taskData?.progress ?? out2?.progress;
    let progress;
    if (progRaw != null) {
      const n = typeof progRaw === "string" ? parseFloat(String(progRaw).replace("%", "")) : Number(progRaw);
      if (Number.isFinite(n)) progress = Math.max(0, Math.min(100, n > 0 && n <= 1 ? Math.round(n * 100) : Math.round(n)));
    }

    const elapsed = Math.round((Date.now() - t0) / 1000);
    if (status === "succeeded") {
      // succeeded 但无直链 → 用带鉴权内容端点兜底(照 gen-video :2303-2306)。
      if (!videoUrl) {
        const content = pollEndpoints.map((e) => (e.includes("?") ? e.replace("?", "/content?") : `${e}/content`))[0];
        if (content) videoUrl = content;
      }
      console.log(`[video-processing] 处理完成(${elapsed}s)`);
      return videoUrl;
    }
    if (status === "failed") {
      const reason = extractVideoFailReason(r) || rawStatus || "未知原因";
      throw new Error(`视频处理失败: ${reason}`);
    }
    console.log(`[video-processing] 轮询中 status=${rawStatus || status}${progress != null ? ` progress=${progress}%` : ""} (已等 ${elapsed}s)`);
    await sleep(intervalMs);
  }
  throw new Error(`超时(>${pollTimeoutSec}s)仍未拿到处理结果。${abandonMsg()}`);
}

// ─────────────────────────── 下载(仅 fanziai 域带鉴权,照 gen-video) ───────────────────────────
async function downloadTo(videoUrl, out, key) {
  let needAuth = false;
  try { const host = new URL(videoUrl).hostname.toLowerCase(); needAuth = host === "fanziai.com" || host.endsWith(".fanziai.com"); } catch { needAuth = false; }
  console.log(`[video-processing] 下载产物 …`);
  const dlAc = new AbortController();
  const dlTimer = setTimeout(() => dlAc.abort(), 600_000);
  try {
    const dl = await fetch(videoUrl, { headers: needAuth ? { Authorization: `Bearer ${key}` } : undefined, signal: dlAc.signal });
    if (!dl.ok) throw new Error(`下载失败: HTTP ${dl.status}`);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, Buffer.from(await dl.arrayBuffer()));
  } finally {
    clearTimeout(dlTimer);
  }
}

// ─────────────────────────── 免费自测(--self-test,纯逻辑无网络) ───────────────────────────
function runSelfTest() {
  let pass = 0;
  const checks = [];
  const ok = (name, fn) => { try { fn(); checks.push(`  ✅ ${name}`); pass++; } catch (e) { checks.push(`  ❌ ${name}: ${e.message}`); } };

  ok("subtitle-remove + url + 无时长 → taskCode ai_smart_erase / durationSeconds 默认 5", () => {
    const n = normalizeVideoProcess({ operation: "subtitle-remove", videoUrl: "https://x/a.mp4" });
    assert.equal(n.taskCode, "ai_smart_erase");
    assert.equal(n.durationSeconds, 5);
    const req = buildTaskRequest({ projectCode: "demo", taskCode: n.taskCode, url: n.videoUrl, durationSeconds: n.durationSeconds });
    assert.deepEqual(req, { projectCode: "demo", taskCode: "ai_smart_erase", inputParams: { url: "https://x/a.mp4", durationSeconds: 5 } });
  });
  ok("subtitle-remove + 显式时长 12 → durationSeconds 12", () => {
    const n = normalizeVideoProcess({ operation: "subtitle-remove", videoUrl: "https://x/a.mp4", durationSeconds: "12" });
    assert.equal(n.durationSeconds, 12);
  });
  ok("upscale(已下架) → 拒,消息 operation must be one of: subtitle-remove", () => {
    assert.throws(() => normalizeVideoProcess({ operation: "upscale", videoUrl: "https://x/a.mp4" }), /operation must be one of: subtitle-remove/);
  });
  ok("未知 operation → 拒(同上消息)", () => {
    assert.throws(() => normalizeVideoProcess({ operation: "nope", videoUrl: "https://x/a.mp4" }), /operation must be one of: subtitle-remove/);
  });
  ok("视频输入两者都缺 → Missing --video-url or --video-file", () => {
    assert.throws(() => normalizeVideoProcess({ operation: "subtitle-remove" }), /Missing --video-url or --video-file/);
  });
  ok("本地文件也算合法输入(videoFile 单独给)", () => {
    const n = normalizeVideoProcess({ operation: "subtitle-remove", videoFile: "C:/x/a.mp4" });
    assert.equal(n.videoFile, "C:/x/a.mp4");
    assert.equal(n.videoUrl, "");
  });
  ok("inputParams 丢空值(url 缺 → 不写 url 键)", () => {
    const req = buildTaskRequest({ projectCode: "demo", taskCode: "ai_smart_erase", url: "", durationSeconds: 5 });
    assert.deepEqual(req.inputParams, { durationSeconds: 5 });
  });
  ok("端点形状判定:/task/create 走 ShotFun 形状,/videos 走摊平形状", () => {
    assert.equal(isTaskShape("https://api.fanziai.com/open-api/v1/task/create"), true);
    assert.equal(isTaskShape("https://api.fanziai.com/v1/videos"), false);
    const tr = { projectCode: "demo", taskCode: "ai_smart_erase", inputParams: { url: "https://x/a.mp4", durationSeconds: 5 } };
    const taskBody = buildSubmitBody("https://h/open-api/v1/task/create", tr, "subtitle-remove");
    assert.deepEqual(taskBody, tr);
    const vidBody = buildSubmitBody("https://h/v1/videos", tr, "subtitle-remove");
    assert.equal(vidBody.url, "https://x/a.mp4");
    assert.equal(vidBody.model, "ai_smart_erase");
    assert.equal(vidBody.seconds, "5");
  });
  ok("轮询端点派生:task 形状 → /task/query/{id};/videos 形状 → /videos/{id}", () => {
    const a = pollEndpointsFor("https://h/open-api/v1/task/create", "T1", { base: "https://h/v1", origin: "https://h" });
    assert.ok(a[0].endsWith("/open-api/v1/task/query/T1"));
    const b = pollEndpointsFor("https://h/v1/videos", "T2", { base: "https://h/v1", origin: "https://h" });
    assert.ok(b.some((u) => u.endsWith("/videos/T2")));
  });
  ok("结果 URL 提取:排除图片、深挖 output.video_url", () => {
    assert.equal(extractVideoUrl({ data: { output: { video_url: "https://cdn/out.mp4" } } }), "https://cdn/out.mp4");
    assert.equal(isImageUrl("https://cdn/thumb.png"), true);
  });
  ok("dry-run 计划结构 = { ok, dryRun:true, request }", () => {
    const plan = buildDryRunPlan({ projectCode: "demo", operation: "subtitle-remove", videoUrl: "https://x/a.mp4", durationSeconds: 5, out: "out.mp4", endpoint: "" });
    assert.equal(plan.ok, true);
    assert.equal(plan.dryRun, true);
    assert.equal(plan.request.taskCode, "ai_smart_erase");
    assert.deepEqual(plan.request.inputParams, { url: "https://x/a.mp4", durationSeconds: 5 });
  });

  const failed = checks.filter((c) => c.includes("❌")).length;
  console.log(`\n[video-processing] 自测结果 ${pass}/${pass + failed} 通过:`);
  console.log(checks.join("\n"));
  return failed === 0;
}

// dry-run 计划(与 ShotFun runTask dryRun 返回形状对齐:{ ok, dryRun, request, ... })。
function buildDryRunPlan({ projectCode, operation, videoUrl, videoFile, durationSeconds, out, endpoint }) {
  // 本地文件在真跑时才上传;dry-run 用占位标注,不做网络。
  const url = videoUrl || (videoFile ? `<将上传本地文件:${videoFile}>` : "");
  const request = buildTaskRequest({ projectCode, taskCode: TASK_CODES[operation], url, durationSeconds });
  return {
    ok: true,
    dryRun: true,
    category: "video-processing",
    operation,
    request,
    submitEndpointCandidates: endpoint ? [endpoint] : ["{base}/videos", "{origin}/open-api/v1/task/create"],
    out,
    note: "付费能力默认 --dry-run;确认无误后加 --run 真跑。fanziai 真实端点未在线核对(needsLiveProbe)。",
  };
}

// ─────────────────────────── 主流程 ───────────────────────────
async function main() {
  // 自测优先(免费,无需环境变量)。
  if (hasFlag("self-test") || hasFlag("selftest")) {
    process.exit(runSelfTest() ? 0 : 1);
  }

  const operation = arg("op", arg("operation", "subtitle-remove"));
  const out = arg("out");
  // 源视频:--video 通吃(URL 或本地),兼容 --video-url / --video-file。
  const videoArg = arg("video", "");
  const videoUrlArg = arg("video-url", "");
  const videoFileArg = arg("video-file", "");
  const durationSeconds = arg("duration-seconds", "");
  const projectCode = arg("project", process.env.SHOTFUN_PROJECT_CODE || "default");
  const explicitEndpoint = arg("endpoint", "").trim();
  const pollEndpointArg = arg("poll-endpoint", "").trim();
  const resumeTaskId = arg("resume-task", "").trim();
  const stateDir = arg("state-dir", "").trim();
  const _pt = Number(arg("poll-timeout", "480"));
  const pollTimeoutSec = Number.isFinite(_pt) && _pt > 0 ? _pt : 480;
  // 烧钱闸:默认 dry-run,--run 才真跑。
  const dryRun = !hasFlag("run");

  if (!out) { console.error("用法: --video <URL/本地> --op subtitle-remove --out <x.mp4> [--run]  (自测: --self-test)"); process.exit(2); }

  // --video 自动分流:是 http(s) → 当 URL;否则当本地文件。显式 --video-url/--video-file 优先。
  let videoUrl = videoUrlArg;
  let videoFile = videoFileArg;
  if (videoArg && !videoUrl && !videoFile) {
    if (/^https?:\/\//i.test(videoArg)) videoUrl = videoArg;
    else videoFile = videoArg;
  }

  // 归一 + 校验(ShotFun 业务规则;非法 operation / 缺输入 在此如实报错并退出)。
  let normalized;
  try {
    normalized = normalizeVideoProcess({ operation, videoUrl, videoFile, durationSeconds: durationSeconds || undefined });
  } catch (e) {
    console.error(`[video-processing] ${e.message}`);
    process.exit(resumeTaskId ? 1 : 2);
  }

  const base = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
  const key = process.env.FANZI_KEY || "";

  // ── 干跑:只打印计划,零网络、零扣费 ──
  if (dryRun && !resumeTaskId) {
    const plan = buildDryRunPlan({
      projectCode,
      operation: normalized.operation,
      videoUrl: normalized.videoUrl,
      videoFile: normalized.videoFile,
      durationSeconds: normalized.durationSeconds,
      out,
      endpoint: explicitEndpoint,
    });
    console.log(JSON.stringify(plan, null, 2));
    console.log("\n[video-processing] (dry-run)未发生任何网络调用。确认无误后加 --run 真跑。");
    process.exit(0);
  }

  // ── 真跑 / 续取:需环境变量 ──
  if (!base || !key) { console.error("缺环境变量 FANZI_BASE_URL / FANZI_KEY"); process.exit(2); }
  const origin = originOf(base);

  let taskId = resumeTaskId;
  let submitEndpoint = explicitEndpoint || `${base}/videos`;
  let videoUrlResult = "";

  if (!resumeTaskId) {
    // 本地文件先上传成公网 URL(勿把本地路径/内联 base64 直接提交)。
    let sourceUrl = normalized.videoUrl;
    if (!sourceUrl && normalized.videoFile) {
      if (!existsSync(normalized.videoFile)) { console.error(`[video-processing] 本地视频不存在: ${normalized.videoFile}`); process.exit(1); }
      try {
        sourceUrl = await uploadLocalAsset(normalized.videoFile, { base, key });
        console.log(`[video-processing] 本地视频已上传成公网 URL: ${sourceUrl}`);
      } catch (e) {
        console.error(`[video-processing] 本地视频上传失败: ${e.message}`);
        process.exit(1);
      }
    }
    const taskRequest = buildTaskRequest({ projectCode, taskCode: normalized.taskCode, url: sourceUrl, durationSeconds: normalized.durationSeconds });
    let submit;
    try {
      submit = await submitProcessing({ taskRequest, operation: normalized.operation, base, origin, key, explicitEndpoint });
    } catch (e) {
      console.error(`[video-processing] ${e.message}`);
      process.exit(1);
    }
    submitEndpoint = submit.endpoint;
    taskId = submit.taskId;
    videoUrlResult = submit.syncUrl || "";
    if (taskId) console.log(`[video-processing] 已受理, task_id=${taskId}`);
    else if (videoUrlResult) console.log(`[video-processing] 端点同步返回结果 URL,免轮询。`);
  } else {
    console.log(`[video-processing] --resume-task: 续取已提交任务 task_id=${taskId}(只轮询+下载,不重新提交)`);
  }

  // ── 轮询(除非提交已同步拿到结果 URL) ──
  if (!videoUrlResult) {
    if (!taskId) { console.error("[video-processing] 未拿到 task id,无法轮询。"); process.exit(1); }
    // 轮询端点:--poll-endpoint 显式覆盖(支持 {taskId} 占位),否则按提交端点形状派生。
    const pollEndpoints = pollEndpointArg
      ? uniqueStrings([pollEndpointArg.replace(/\{taskId\}/g, encodeURIComponent(taskId))])
      : pollEndpointsFor(submitEndpoint, taskId, { base, origin });
    try {
      videoUrlResult = await pollUntilDone({ pollEndpoints, key, pollTimeoutSec, taskId });
    } catch (e) {
      console.error(`[video-processing] ${e.message}`);
      process.exit(1);
    }
  }

  if (!videoUrlResult) { console.error("[video-processing] 未拿到结果视频 URL。"); process.exit(1); }

  // ── 下载落盘 ──
  try {
    await downloadTo(videoUrlResult, out, key);
  } catch (e) {
    console.error(`[video-processing] ${e.message}`);
    process.exit(1);
  }
  console.log(`[video-processing] ✅ 已保存: ${out}`);

  // 工程态:登记产物(有 --state-dir 才写;非致命)。
  if (stateDir) {
    try {
      await registerArtifact(stateDir, { type: "video", kind: "processed", label: basename(out), path: out, stage: "video-processing", status: "ready" });
    } catch (e) { console.warn(`[video-processing] ⚠ 写工程态失败(不影响处理): ${e.message}`); }
  }
}

main().catch((e) => {
  console.error("[video-processing] 异常:", e.name === "AbortError" ? "超时" : e.message);
  process.exit(1);
});
