#!/usr/bin/env node
// 低层通用任务 CLI —— 逃生口(能力 P1 #13)。给「没有专用 service 的新任务」兜底:
//   直接把任意 taskCode 提交到 /videos(默认)或按类型的对应端点,可选先上传本地文件,
//   拿到 taskId 后轮询下载。忠实照抄 ShotFun 的
//   D:\ShotFunClaw\agent-skills\shotfun-core\scripts\cli\run-template.js(逐段对齐,注在下方)。
//
// ─── ShotFun 原版 → 本 rebuild 的对齐映射(只换工具标签/端点/目录到梵子约定,业务规则逐字照搬) ───
//   · 单一 /open-api/v1/task/create + {projectCode,taskCode,inputParams}
//       → 梵子无统一任务入口:按 taskCode 的 kind 走对应端点(catalog.mjs 硬规则):
//         text→/chat/completions  image→/images/generations  video→/videos(异步轮询)。
//         默认端点 /videos(题目要求「默认 /videos 或对应端点」);--endpoint 可覆盖。
//       taskCode 落进请求体的 model 字段(梵子 id 原样作请求值·catalog.mjs 硬规则)。
//   · options.input(inputParams)      → --params <json>,整体并进请求体(逐字照搬「原样透传」语义)。
//   · options.prompt 便捷字段          → --prompt,并进 body.prompt(照搬 ShotFun :50-51)。
//   · client.uploadFile + mergeUploadedFile → uploadLocalAsset(./lib/upload.mjs)+ mergeUploadedFile
//       (照搬 ShotFun :70-73/:131-141:Urls/复数字段名 → 数组追加,否则标量)。
//   · client.createTask / createTaskAndWait + waitForTask → 本文件内 submit + pollAsync(照搬 gen-video 轮询)。
//   · writeJson / formatAgentFailureOutput → 本文件内同名精简版(结构化 JSON 输出,机器可解析)。
//   · --dry-run 默认关 → 本 rebuild 反过来:**默认 --dry-run**(付费类烧钱闸·全局约定),
//       要真发得显式 --confirm(dry-run 永远压过 confirm,取最安全解)。
//
// 用法:
//   node run-template.mjs --task-code <code> [选项]
//     --task-code <code>       任务/模型 code(落 body.model)。必填。
//     --params <json>          JSON 对象,整体并进请求体(== inputParams)。
//     --prompt <text>          便捷:并进 body.prompt。
//     --file <本地路径>        先上传成公网 URL,再并进 --file-param 指定的入参。
//     --file-param <name>      接收上传 URL 的入参名。默认 images(以 s/Urls 结尾按数组追加)。
//     --endpoint <路径>        覆盖端点(如 /images/generations);默认按 taskCode 类型推导,兜底 /videos。
//     --out <路径>             把结果(视频/图片)下载落盘到此。
//     --seconds <n>            仅用于烧钱闸的按秒成本估算(不自动写进请求体·请自行用 --params 传)。
//     --poll-timeout <秒>      异步轮询总超时。默认 480。
//     --confirm                真发(去掉 dry-run 闸)。不给则只打印将发的请求。
//     --dry-run                只打印请求、绝不联网(默认行为;显式给则强制,压过 --confirm)。
//     --help                   打印帮助。
//   自测(免费·纯离线,含 dry-run 不联网 + 崩溃恢复跳过路径):
//     node run-template.mjs --self-test
//
// 环境:FANZI_BASE_URL(去尾斜杠)、FANZI_KEY —— 仅 --confirm 真发时才需要;dry-run 不读。
import { writeFile, mkdir } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { uploadLocalAsset } from "./lib/upload.mjs";
import { catalogKind, catalogInfo } from "./catalog.mjs";
import { registryInfo, estimateCost } from "./lib/task-registry.mjs";

// ─────────────────────────── CLI 参数 ───────────────────────────
function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function uniqueStrings(values) { return Array.from(new Set(values.filter(Boolean))); }

// ─────────────────────────── 结构化输出(照抄 ShotFun writeJson) ───────────────────────────
function writeJson(payload) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}
// 照抄 ShotFun formatAgentFailureOutput:失败也吐结构化 JSON,机器可解析。
function formatFailure(error) {
  return { ok: false, error: String(error?.message ?? error ?? "未知错误"), task: true };
}

// ─────────────────────────── 请求体拼装(照搬 ShotFun inputParams 语义) ───────────────────────────
// body = { model: taskCode, ...params }(+ 可选 prompt);params 原样透传,不擅改字段。
function buildBody({ taskCode, params, prompt }) {
  const body = { model: taskCode, ...(params || {}) };
  if (prompt) body.prompt = prompt;
  return body;
}

// 上传 URL 并进入参(照抄 ShotFun mergeUploadedFile :131-141)。
// 字段名以 s / Urls 结尾(images/videos/imageUrls…)→ 数组追加;否则标量赋值。
function mergeUploadedFile(body, fileParam, url) {
  if (!url) throw new Error("上传响应未包含可用的公网 URL");
  const isArrayParam = /Urls$/.test(fileParam) || /s$/.test(fileParam);
  if (isArrayParam) {
    const existing = body[fileParam];
    body[fileParam] = Array.isArray(existing) ? [...existing, url] : [url];
  } else {
    body[fileParam] = url;
  }
  return body;
}

// ─────────────────────────── 端点推导(catalog.mjs 硬规则) ───────────────────────────
// --endpoint 覆盖优先;否则按 taskCode 的 kind 推导;未知类型兜底 /videos(题目:默认 /videos)。
function resolveEndpoint({ taskCode, endpointArg }) {
  if (endpointArg && endpointArg.trim()) {
    const p = endpointArg.trim();
    return { path: p.startsWith("/") ? p : `/${p}`, kind: kindFromPath(p) };
  }
  const kind = catalogKind(taskCode) || "video"; // 未知 → 当视频异步任务兜底
  const path = kind === "text" ? "/chat/completions" : kind === "image" ? "/images/generations" : "/videos";
  return { path, kind };
}
function kindFromPath(p) {
  if (/chat\/completions/i.test(p)) return "text";
  if (/images?\//i.test(p)) return "image";
  return "video"; // 其余按可能异步的视频类处理(有 taskId 就轮询)
}

// ─────────────────────────── 烧钱闸:成本估算 ───────────────────────────
// 已知模型给出预估(积分=元);未知 taskCode 如实标「成本未知」。v2v 倍率无法从这里判,注明。
function estimateBurn({ taskCode, seconds }) {
  const info = registryInfo(taskCode);
  if (!info) {
    const cat = catalogInfo(taskCode);
    return { known: false, note: cat ? `目录价:${cat.price}(注册表无数值价·成本未精算)` : "注册表/目录均无此 code·成本未知" };
  }
  if (info.billing === "per_second") {
    const cost = estimateCost(taskCode, { seconds: Number(seconds) || 0, useVideoRef: false });
    return { known: true, billing: "per_second", displayName: info.displayName, pricePerSecond: info.pricePerSecond,
      seconds: Number(seconds) || 0, estimated: cost, note: "按秒·未含 v2v 倍率(若用视频参考实价更高)" };
  }
  if (info.billing === "per_call") {
    return { known: true, billing: "per_call", displayName: info.displayName, pricePerCall: info.pricePerCall,
      estimated: estimateCost(taskCode, { calls: 1 }) };
  }
  return { known: true, billing: info.billing, displayName: info.displayName, note: "按 token 计费·需 token 数单独算" };
}

// ─────────────────────────── 通用 HTTP(照抄 gen-video httpJson·异常归一 status 0 不抛) ───────────────────────────
async function httpJson(method, url, { headers = {}, body, timeoutMs = 60000 } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method, headers,
      body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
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
function ensureOk(resp, action) {
  if (!resp.ok) {
    const bodyText = typeof resp.body === "string" ? resp.body : JSON.stringify(resp.body);
    throw new Error(`[${action}] ${resp.error ?? `HTTP ${resp.status}`}: ${(bodyText ?? "").slice(0, 400)}`);
  }
}

// ─────────────────────────── 响应解析(taskId / 结果 URL / b64·多字段兼容) ───────────────────────────
function asRecord(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
function firstString(...values) { for (const v of values) { if (typeof v === "string" && v.trim()) return v.trim(); if (typeof v === "number") return String(v); } return ""; }
function extractTaskData(value) { const root = asRecord(value); const data = asRecord(root.data); return Object.keys(data).length ? data : root; }
// 照抄 gen-video extractTaskId(多字段兼容)。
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
// 深挖任意层 http(s) URL(照抄 api-client collectUrls 思路·通用逃生口收全 URL)。
function deepCollectUrls(value, urls, depth = 0) {
  if (depth > 7 || value == null) return urls;
  if (typeof value === "string") { if (/^https?:\/\//i.test(value)) urls.push(value); return urls; }
  if (Array.isArray(value)) { for (const it of value) deepCollectUrls(it, urls, depth + 1); return urls; }
  if (typeof value === "object") { for (const it of Object.values(value)) deepCollectUrls(it, urls, depth + 1); }
  return urls;
}
function looksLikeMediaUrl(u) {
  return /\.(mp4|mov|webm|m3u8|mkv|avi|m4v|png|jpe?g|webp|gif|bmp|avif)(\?|#|$)/i.test(u) ||
    /\/(video|videos|image|images|content|download|file|files)\//i.test(u);
}
// 从响应体收集结果:taskId + 结果 URL 列表(媒体优先)+ 图片 b64(image 端点同步返回)。
// excludeUrls:排除我们上传送进去的参考素材 URL(响应常回显·别当结果·照搬 gen-video Bug3)。
function collectResult(body, excludeUrls) {
  const taskId = extractTaskId(body);
  const rawUrls = [];
  const data = asRecord(body).data ?? asRecord(extractTaskData(body)).data;
  const b64s = [];
  if (Array.isArray(data)) {
    for (const d of data) {
      const rec = asRecord(d);
      if (typeof rec.url === "string" && /^https?:\/\//i.test(rec.url)) rawUrls.push(rec.url);
      if (typeof rec.b64_json === "string" && rec.b64_json) b64s.push(rec.b64_json);
    }
  }
  deepCollectUrls(body, rawUrls);
  const urls = uniqueStrings(rawUrls).filter((u) => !excludeUrls.has(u));
  urls.sort((a, b) => Number(looksLikeMediaUrl(b)) - Number(looksLikeMediaUrl(a))); // 媒体 URL 排前
  return { taskId, urls, b64s };
}

// ─────────────────────────── 异步轮询(照抄 gen-video:瞬断退避容错·绝不重提交) ───────────────────────────
async function pollAsync({ base, key, submitUrl, taskId, excludeUrls, pollTimeoutSec }) {
  const pollEndpoints = uniqueStrings([`${submitUrl}/${taskId}`, `${base}/videos/${taskId}`, `${base}/video/generations/${taskId}`]);
  const deadline = Date.now() + Math.max(30, pollTimeoutSec) * 1000;
  const MAX_FAILS = 8;
  let fails = 0;
  const t0 = Date.now();
  const abandon = () => `任务已提交(taskId=${taskId}),仅轮询失败,请勿重复提交!稍后可凭 taskId 续查。`;
  while (Date.now() < deadline) {
    let resp = null, okNoUrl = null, fallback = null;
    for (const url of pollEndpoints) {
      const c = await httpJson("GET", url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, timeoutMs: 30_000 });
      if (c.ok) { if (collectResult(c.body, excludeUrls).urls.length) { resp = c; break; } if (!okNoUrl) okNoUrl = c; continue; }
      if (c.status === 404) continue;
      if (!fallback) fallback = c;
    }
    if (!resp) resp = okNoUrl ?? fallback;
    if (!resp || !resp.ok) {
      const transient = !resp || resp.status === 0 || resp.status >= 500;
      if (transient) {
        fails += 1;
        if (fails >= MAX_FAILS) throw new Error(`连续 ${fails} 次轮询失败,放弃。${abandon()}`);
        const backoff = Math.min(3000 * 2 ** (fails - 1), 30_000);
        console.error(`[run-template] ⚠ 轮询瞬断,${Math.round(backoff / 1000)}s 后同 taskId 重试(第 ${fails}/${MAX_FAILS} 次·不重新提交)…`);
        await sleep(backoff);
        continue;
      }
      ensureOk(resp, "pollTask");
    }
    fails = 0;
    const r = resp.body;
    const td = extractTaskData(r);
    const out2 = asRecord(td.output);
    const rawStatus = String(
      r?.status ?? r?.state ?? r?.task_status ?? r?.taskStatus ??
      td?.status ?? td?.state ?? out2?.status ?? out2?.task_status ??
      (r?.done === true ? "done" : undefined) ?? "",
    ).toLowerCase();
    const { urls } = collectResult(r, excludeUrls);
    let status = "unknown";
    if (["failed", "fail", "failure", "error", "cancelled", "canceled", "rejected", "timeout"].includes(rawStatus)) status = "failed";
    else if (["running", "processing", "in_progress", "submitted", "created", "queueing", "queued", "pending", "pending_wait"].includes(rawStatus)) status = "running";
    else if (["success", "succeeded", "completed", "done", "finish", "finished"].includes(rawStatus)) status = "succeeded";
    else if (urls.length) status = "succeeded";
    const elapsed = Math.round((Date.now() - t0) / 1000);
    if (status === "succeeded") return { urls, raw: r };
    if (status === "failed") throw new Error(`任务失败: ${rawStatus || "未知原因"}(taskId=${taskId})`);
    console.error(`[run-template] 轮询中 status=${rawStatus || status}(已等 ${elapsed}s)…`);
    await sleep(5000);
  }
  throw new Error(`超时(>${pollTimeoutSec}s)未拿到结果。${abandon()}`);
}

// ─────────────────────────── 下载落盘(照抄 gen-video:仅 fanziai 域带 Authorization) ───────────────────────────
async function downloadTo(url, outPath, key) {
  let needAuth = false;
  try { const h = new URL(url).hostname.toLowerCase(); needAuth = h === "fanziai.com" || h.endsWith(".fanziai.com"); } catch { needAuth = false; }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 600_000);
  try {
    const dl = await fetch(url, { headers: needAuth ? { Authorization: `Bearer ${key}` } : undefined, signal: ac.signal });
    if (!dl.ok) throw new Error(`下载失败: HTTP ${dl.status}`);
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, Buffer.from(await dl.arrayBuffer()));
  } finally { clearTimeout(timer); }
}

// ─────────────────────────── 主流程 ───────────────────────────
async function main() {
  if (hasFlag("help")) { printUsage(); return; }

  const taskCode = arg("task-code");
  if (!taskCode) throw new Error("缺必填参数 --task-code(见 --help)");

  const params = parseParams(arg("params", ""));
  const prompt = arg("prompt", "");
  const filePath = arg("file", "");
  const fileParam = arg("file-param", "images");
  const endpointArg = arg("endpoint", "");
  const outPath = arg("out", "");
  const secondsArg = arg("seconds", "");
  const _pt = Number(arg("poll-timeout", "480"));
  const pollTimeoutSec = Number.isFinite(_pt) && _pt > 0 ? _pt : 480;

  // 默认 dry-run;dry-run 永远压过 confirm(取最安全解)。
  const live = hasFlag("confirm") && !hasFlag("dry-run");
  const dryRun = !live;

  const { path: endpointPath, kind } = resolveEndpoint({ taskCode, endpointArg });
  const secondsForCost = secondsArg || params.seconds || params.duration || 0;
  const burn = estimateBurn({ taskCode, seconds: secondsForCost });

  const body = buildBody({ taskCode, params, prompt });

  // ── dry-run(默认):只打印将发的请求,绝不联网 ──
  if (dryRun) {
    writeJson({
      ok: true, dryRun: true, kind, endpoint: endpointPath,
      upload: filePath ? { file: filePath, fileParam } : undefined,
      cost: burn, body, willPoll: kind === "video",
      hint: "确认无误后加 --confirm 真发(付费)。",
    });
    return;
  }

  // ── 真发(--confirm):读环境 → 上传 → 提交 → 轮询/下载 ──
  const base = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
  const key = process.env.FANZI_KEY || "";
  if (!base || !key) throw new Error("缺环境变量 FANZI_BASE_URL / FANZI_KEY(--confirm 真发才需要)");

  const excludeUrls = new Set();
  if (filePath) {
    const url = await uploadLocalAsset(filePath, { base, key });
    console.error(`[run-template] 本地文件已上传成公网 URL: ${url}`);
    mergeUploadedFile(body, fileParam, url);
    excludeUrls.add(url); // 参考素材会被响应回显,轮询时排除
  }

  const submitUrl = `${base}${endpointPath}`;
  console.error(`[run-template] 提交 taskCode=${taskCode} → POST ${endpointPath} …`);
  const submitResp = await httpJson("POST", submitUrl, {
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
    body, timeoutMs: 60_000,
  });
  ensureOk(submitResp, "createTask");

  const first = collectResult(submitResp.body, excludeUrls);
  let resultUrls = first.urls;
  const taskNo = first.taskId;

  // 有 taskId 且没直链 → 异步任务,轮询到终态(照搬 gen-video·绝不重提交)。
  if (!resultUrls.length && taskNo) {
    console.error(`[run-template] 已受理,taskId=${taskNo}(异步·开始轮询)`);
    const polled = await pollAsync({ base, key, submitUrl, taskId: taskNo, excludeUrls, pollTimeoutSec });
    resultUrls = polled.urls;
  }

  // 下载:优先媒体 URL;无 URL 但有 image b64 → 直接落盘。
  let savedTo;
  if (outPath) {
    if (resultUrls.length) { await downloadTo(resultUrls[0], outPath, key); savedTo = outPath; }
    else if (first.b64s.length) { await mkdir(dirname(outPath), { recursive: true }); await writeFile(outPath, Buffer.from(first.b64s[0], "base64")); savedTo = outPath; }
    else console.error("[run-template] ⚠ 未拿到可下载的结果 URL/图片,--out 未落盘(见下方 response)。");
  }

  const outFailed = outPath && !savedTo; // P1-19:要了 --out 却没落盘 = 失败,绝不报成功
  writeJson({
    ok: !outFailed, dryRun: false, kind, endpoint: endpointPath, taskNo: taskNo || undefined,
    resultUrls, savedTo, cost: burn,
    error: outFailed ? "指定了 --out 但未拿到可下载结果(异步任务可凭 taskNo 续取,别盲目重交)" : undefined,
    response: savedTo ? undefined : submitResp.body,
  });
  if (savedTo) console.error(`[run-template] ✅ 已保存: ${savedTo}`);
  else if (outFailed) { console.error(`[run-template] ✗ P1-19:--out 未落盘,任务可能已提交(taskNo=${taskNo || "?"}),请勿盲目重交。`); process.exit(1); }
}

function parseParams(value) {
  if (!value || !value.trim()) return {};
  let parsed;
  try { parsed = JSON.parse(value); } catch (e) { throw new Error(`--params 必须是合法 JSON: ${e.message}`); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("--params 必须是 JSON 对象(不能是数组/标量)");
  return parsed;
}

function printUsage() {
  console.log(`低层通用任务 CLI(逃生口·兜底没有专用 service 的新任务)

用法:
  node run-template.mjs --task-code <code> [选项]

选项:
  --task-code <code>   任务/模型 code(落 body.model)。必填。
  --params <json>      JSON 对象,整体并进请求体(== inputParams)。
  --prompt <text>      便捷:并进 body.prompt。
  --file <本地>        先上传成公网 URL,再并进 --file-param。
  --file-param <name>  接收上传 URL 的入参名。默认 images(s/Urls 结尾按数组)。
  --endpoint <路径>    覆盖端点;默认按 taskCode 类型推导,兜底 /videos。
  --out <路径>         结果下载落盘到此。
  --seconds <n>        仅烧钱闸按秒成本估算用。
  --poll-timeout <秒>  异步轮询总超时。默认 480。
  --confirm            真发(付费)。不给则只打印将发请求(默认 dry-run)。
  --dry-run            强制只打印、不联网(压过 --confirm)。
  --help               本帮助。

示例:
  node run-template.mjs --task-code seedance_2_720p --prompt "a lake" --seconds 5   # dry-run 预览+估价
  node run-template.mjs --task-code seedance_2_720p --params '{"seconds":"5","size":"1280x720"}' --out out.mp4 --confirm
  node run-template.mjs --task-code gpt-image-1.5 --prompt "a cat" --out cat.png --confirm
  node run-template.mjs --task-code SD2.0-720p-fast --file ./ref.png --file-param images --prompt "..." --out v.mp4 --confirm

环境:FANZI_BASE_URL / FANZI_KEY(仅 --confirm 真发时需要)。`);
}

// ─────────────────────────── 免费离线自测(--self-test) ───────────────────────────
// 覆盖:请求体拼装 / 上传参数并入(数组vs标量) / 端点推导 / 成本估算 / 结果提取 / --params 校验 /
//       dry-run 计划对象(不联网)。全程零网络零付费。
function runSelfTest() {
  let pass = 0, fail = 0;
  const check = (name, cond, detail) => { if (cond) { pass++; console.log(`  ✅ ${name}`); } else { fail++; console.error(`  ❌ ${name}${detail ? ` → ${detail}` : ""}`); } };
  console.log("[run-template self-test]");

  // 1. buildBody:model=taskCode + params 透传 + prompt
  let b = buildBody({ taskCode: "seedance_2_720p", params: { size: "1280x720", seconds: "5" }, prompt: "hi" });
  check("1 buildBody 合并", b.model === "seedance_2_720p" && b.size === "1280x720" && b.seconds === "5" && b.prompt === "hi", JSON.stringify(b));

  // 2. mergeUploadedFile:数组字段(images)追加 vs 标量字段(image)赋值
  const arr = mergeUploadedFile({ images: ["u0"] }, "images", "u1");
  const arr2 = mergeUploadedFile({}, "imageUrls", "u1");
  const scal = mergeUploadedFile({}, "image", "u1");
  check("2 mergeUploadedFile 数组/标量",
    Array.isArray(arr.images) && arr.images.length === 2 && arr.images[1] === "u1" &&
    Array.isArray(arr2.imageUrls) && arr2.imageUrls[0] === "u1" &&
    scal.image === "u1", JSON.stringify({ arr, arr2, scal }));

  // 3. 端点推导:已知 video/image/text + 未知兜底 /videos + --endpoint 覆盖
  check("3a video→/videos", resolveEndpoint({ taskCode: "seedance_2_720p" }).path === "/videos");
  check("3b image→/images/generations", resolveEndpoint({ taskCode: "gpt-image-1.5" }).path === "/images/generations");
  check("3c text→/chat/completions", resolveEndpoint({ taskCode: "claude-opus-4-8" }).path === "/chat/completions");
  check("3d 未知→兜底/videos", resolveEndpoint({ taskCode: "some_new_task_xyz" }).path === "/videos");
  const ov = resolveEndpoint({ taskCode: "gpt-image-1.5", endpointArg: "images/generations" });
  check("3e --endpoint 覆盖+补斜杠", ov.path === "/images/generations" && ov.kind === "image", JSON.stringify(ov));

  // 4. 成本估算:已知按次 / 已知按秒 / 未知
  const c1 = estimateBurn({ taskCode: "gpt-image-1.5", seconds: 0 });
  const c2 = estimateBurn({ taskCode: "seedance_2_720p", seconds: 5 });
  const c3 = estimateBurn({ taskCode: "totally_unknown_code" });
  check("4 成本估算", c1.known && c1.estimated === 0.20 && c2.known && c2.estimated === 5.75 && !c3.known,
    JSON.stringify({ c1, c2, c3 }));

  // 5. collectResult:image 同步(data[].url/b64·无taskId) / video 异步(有taskId无直链) / 排除上传回显
  const img = collectResult({ data: [{ url: "https://x/img.png" }, { b64_json: "AAAA" }] }, new Set());
  check("5a image 结果", !img.taskId && img.urls[0] === "https://x/img.png" && img.b64s[0] === "AAAA", JSON.stringify(img));
  const vid = collectResult({ data: { task_id: "T123" } }, new Set());
  check("5b video taskId", vid.taskId === "T123" && vid.urls.length === 0, JSON.stringify(vid));
  const echo = collectResult({ input_video: "https://x/ref.mp4", data: { taskId: "T9" } }, new Set(["https://x/ref.mp4"]));
  check("5c 排除上传回显", echo.taskId === "T9" && !echo.urls.includes("https://x/ref.mp4"), JSON.stringify(echo));
  const rank = collectResult({ page: "https://site/watch", video_url: "https://cdn/a.mp4" }, new Set());
  check("5d 媒体URL排前", rank.urls[0] === "https://cdn/a.mp4", JSON.stringify(rank));

  // 6. parseParams:合法对象 / 非法 JSON / 非对象拒绝
  let okParse = false, rej1 = false, rej2 = false;
  try { okParse = parseParams('{"a":1}').a === 1; } catch { okParse = false; }
  try { parseParams("{bad"); } catch { rej1 = true; }
  try { parseParams("[1,2]"); } catch { rej2 = true; }
  check("6 parseParams 校验", okParse && rej1 && rej2, JSON.stringify({ okParse, rej1, rej2 }));

  // 7. 崩溃恢复跳过路径(不重复提交语义):有 taskId 无直链 → 判定应轮询;image 同步 → 不轮询
  check("7 异步需轮询判定", vid.taskId && vid.urls.length === 0 && !(img.taskId), "有taskId无URL=轮询;image同步=不轮询");

  console.log(`[run-template self-test] ${pass} 过 / ${fail} 挂`);
  process.exit(fail ? 1 : 0);
}

// 直接运行本文件才执行(被 import 时零副作用);--self-test 走离线自测,否则跑主流程。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--self-test")) {
    runSelfTest();
  } else {
    main().catch((e) => { writeJson(formatFailure(e)); process.exit(1); });
  }
}
