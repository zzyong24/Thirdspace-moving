// 本地素材上传成公网 http(s) URL 的共享库。
//
// 固定调用 FANZI_UPLOAD_URL 或 base 同源 /media/upload;不猜测不存在的候选端点,
// 不把文件转成 JSON base64 重发。瞬时失败有限重试,确定失败后熔断当前进程。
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
export async function uploadLocalAsset(path, { base, key, cache, uploadUrl } = {}) {
  const store = cache instanceof Map ? cache : uploadLocalAsset._cache;
  const cached = store.get(path);
  if (cached) return cached;
  const cleanBase = (base || "").replace(/\/+$/, "");
  let origin = "";
  try { origin = new URL(cleanBase).origin; } catch { origin = ""; }
  const target = String(uploadUrl || process.env.FANZI_UPLOAD_URL || (origin ? `${origin}/media/upload` : "")).trim();
  if (!target) throw new Error("未配置 FANZI_UPLOAD_URL,且无法从 FANZI_BASE_URL 推导同源 /media/upload");
  const circuitError = uploadLocalAsset._failures.get(target);
  if (circuitError) throw new Error(circuitError);

  const buf = await readFile(path);
  const mime = mimeFromExt(path);
  const filename = basename(path) || "reference.png";
  const sendAuth = shouldSendUploadAuth(target, cleanBase);
  const headers = { Accept: "application/json" };
  if (sendAuth) headers.Authorization = `Bearer ${key}`;
  let resp;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const fd = new FormData();
    fd.set("file", new Blob([buf], { type: mime }), filename);
    resp = await httpJson("POST", target, { headers, body: fd, timeoutMs: 240_000 });
    const url = resp.ok ? deepFindPublicUrl(resp.body) : "";
    if (url) {
      store.set(path, url);
      return url;
    }
    if (!(resp.status === 0 || resp.status >= 500)) break;
    if (attempt < 3) await sleep(400 * attempt);
  }
  const reason = `${target} -> HTTP ${resp?.status ?? 0}${resp?.ok ? ",响应中没有公网 URL" : ""}${sendAuth ? "" : "(非白名单域·未携带凭据)"}`;
  const failure = `素材上传端点不可用,已熔断后续上传: ${reason}`;
  uploadLocalAsset._failures.set(target, failure);
  throw new Error(failure);
}
// 默认进程内缓存(同一路径只传一次)。调用方也可传自己的 Map。
uploadLocalAsset._cache = new Map();
uploadLocalAsset._failures = new Map();
