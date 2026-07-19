// 本地素材上传成公网 http(s) URL 的共享库(从 gen-video.mjs 的 uploadLocalAsset 抽出,供 analyze-video 的 upload 传输模式复用)。
// gen-video.mjs 暂保留自己的内联副本不动(已 live 验过,避免回归);后续可在 review 下改成 import 本模块去重。
//
// 忠实性:端点候选链、白名单携带凭据、multipart/JSON base64 兜底、重试退避,全照 gen-video.mjs(即梵子 providerClient.ts:585)。
// 安全:key 只发给「它本来就属于的站」(fanziai 及子域 / 与 base 同主机),其余裸传;错误信息只含端点+状态码,不含 header/key。
import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function mimeFromExt(p) {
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

// 通用 HTTP(与 gen-video httpJson 同风格:异常归一 status 0,不抛)。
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

function uniqueStrings(values) { return Array.from(new Set(values.filter(Boolean))); }

// 上传时是否对该 uploadUrl 携带 Authorization(Bearer key)。梵子源 providerClient.ts:567 shouldSendUploadAuth。
function shouldSendUploadAuth(uploadUrl, base) {
  const hostOf = (u) => { if (!u || !u.trim()) return ""; try { return new URL(u.trim()).hostname.toLowerCase(); } catch { return ""; } };
  const host = hostOf(uploadUrl);
  if (!host) return false;
  if (host === "fanziai.com" || host.endsWith(".fanziai.com")) return true;
  const baseHost = hostOf(base);
  if (baseHost && host === baseHost) return true;
  return false;
}

// 从上传响应体任意层挖公网 URL。梵子源 providerClient.ts:1566 deepFindPublicUrl。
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

// 本地文件 → 公网 http(s) URL。base=FANZI_BASE_URL、key=FANZI_KEY。失败抛(错误只含端点+状态码)。
// 端点候选:① {origin}/media/upload(自建图床,只收 file 字段) ② {base}/files ③ {base}/uploads ④ {base}/assets。
export async function uploadLocalAsset(path, { base, key, cache } = {}) {
  const store = cache instanceof Map ? cache : uploadLocalAsset._cache;
  const cached = store.get(path);
  if (cached) return cached;
  const cleanBase = (base || "").replace(/\/+$/, "");
  const buf = await readFile(path);
  const mime = mimeFromExt(path);
  const kind = mime.startsWith("video/") ? "video" : "image";
  const filename = basename(path) || "reference.png";
  let origin = "";
  try { origin = new URL(cleanBase).origin; } catch { origin = ""; }
  const uploadUrls = uniqueStrings([...(origin ? [`${origin}/media/upload`] : []), `${cleanBase}/files`, `${cleanBase}/uploads`, `${cleanBase}/assets`]);
  const errors = [];
  for (const uploadUrl of uploadUrls) {
    const isPlainFileHost = /\/media\/upload$/i.test(uploadUrl);
    const sendAuth = shouldSendUploadAuth(uploadUrl, cleanBase);
    const headers = { Accept: "application/json" };
    if (sendAuth) headers.Authorization = `Bearer ${key}`;
    let resp;
    let url = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      const fd = new FormData();
      if (!isPlainFileHost) { fd.set("purpose", "assistants"); fd.set("kind", kind); fd.set("mime", mime); }
      fd.set("file", new Blob([buf], { type: mime }), filename);
      resp = await httpJson("POST", uploadUrl, { headers, body: fd, timeoutMs: 240_000 });
      url = resp.ok ? deepFindPublicUrl(resp.body) : "";
      if (url) break;
      if (!(resp.status === 0 || resp.status >= 500)) break;
      if (attempt < 3) await sleep(400 * attempt);
    }
    if (!url && resp && [400, 404, 405, 415, 422].includes(resp.status)) {
      const jr = await httpJson("POST", uploadUrl, {
        headers: { ...headers, "Content-Type": "application/json" },
        body: { filename, mime, kind, sizeBytes: buf.byteLength, base64: buf.toString("base64") },
        timeoutMs: 240_000,
      });
      url = jr.ok ? deepFindPublicUrl(jr.body) : "";
      resp = jr;
    }
    if (url) { store.set(path, url); return url; }
    errors.push(`${uploadUrl} -> HTTP ${resp?.status ?? 0}${resp?.ok ? ",无 URL" : ""}${sendAuth ? "" : "(非白名单域·未携带凭据)"}`);
  }
  throw new Error(`素材上传失败: ${errors.join("; ")}`);
}
// 默认进程内缓存(同一路径只传一次)。调用方也可传自己的 Map。
uploadLocalAsset._cache = new Map();
