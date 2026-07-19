const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const DEFAULT_UPDATE_FEED_URL = "https://api.fanziai.com/xiaofan-updates/latest.json";

function compareVersions(a, b) {
  const parse = (value) => String(value || "0").replace(/^v/i, "").split(/[+-]/)[0].split(".").map((part) => Number.parseInt(part, 10) || 0);
  const left = parse(a);
  const right = parse(b);
  for (let index = 0; index < Math.max(3, left.length, right.length); index += 1) {
    const diff = (left[index] || 0) - (right[index] || 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function assertHttps(url, label) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error(`${label}必须使用 HTTPS`);
  return parsed;
}

function normalizeUpdateManifest(raw, feedUrl, currentVersion) {
  const feed = assertHttps(feedUrl, "更新源");
  const version = String(raw && raw.version || "").trim().replace(/^v/i, "");
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) throw new Error("更新清单缺少合法 version");
  const download = assertHttps(new URL(String(raw && raw.url || ""), feed).toString(), "安装包地址");
  if (download.origin !== feed.origin) throw new Error("安装包必须与更新清单同源，已阻止跨站可执行文件");
  if (!/\.exe$/i.test(download.pathname)) throw new Error("更新清单的安装包不是 Windows .exe");
  const sha256 = String(raw && raw.sha256 || "").trim().toUpperCase();
  if (!/^[A-F0-9]{64}$/.test(sha256)) throw new Error("更新清单缺少合法 SHA256");
  const size = Number(raw && raw.size);
  return {
    version,
    url: download.toString(),
    sha256,
    size: Number.isFinite(size) && size > 0 ? Math.floor(size) : 0,
    notes: String(raw && raw.notes || "").trim(),
    mandatory: Boolean(raw && raw.mandatory),
    publishedAt: String(raw && raw.publishedAt || ""),
    current: String(currentVersion || "0.0.0").replace(/^v/i, ""),
    hasUpdate: compareVersions(version, currentVersion) > 0,
    feedUrl: feed.toString(),
  };
}

async function fetchUpdateManifest({ feedUrl = DEFAULT_UPDATE_FEED_URL, currentVersion, fetchImpl = fetch, timeoutMs = 12_000 } = {}) {
  assertHttps(feedUrl, "更新源");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(feedUrl, {
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`更新服务器返回 HTTP ${response.status}`);
    let raw;
    try {
      if (typeof response.text === "function") {
        const body = await response.text();
        raw = JSON.parse(body);
      } else {
        raw = await response.json();
      }
    } catch {
      throw new Error("更新服务器没有返回有效 JSON 清单（当前地址可能被官网首页接管）");
    }
    return normalizeUpdateManifest(raw, feedUrl, currentVersion);
  } catch (error) {
    if (error && error.name === "AbortError") throw new Error("连接更新服务器超时");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function safeInstallerName(version) {
  return `XiaofanDreamFactory-Setup-${String(version).replace(/[^0-9A-Za-z._-]/g, "_")}.exe`;
}

async function downloadUpdateInstaller({ manifest, tempRoot, fetchImpl = fetch, onProgress = () => {}, timeoutMs = 30 * 60_000 } = {}) {
  if (!manifest || !manifest.hasUpdate) throw new Error("当前没有可下载的新版本");
  const download = assertHttps(manifest.url, "安装包地址");
  const feed = assertHttps(manifest.feedUrl, "更新源");
  if (download.origin !== feed.origin) throw new Error("安装包与更新源不同源，已阻止下载");
  const root = path.resolve(tempRoot || "");
  if (!root) throw new Error("缺少更新缓存目录");
  const versionDir = path.join(root, String(manifest.version));
  fs.mkdirSync(versionDir, { recursive: true });
  const finalPath = path.join(versionDir, safeInstallerName(manifest.version));
  const partialPath = `${finalPath}.partial`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let handle = null;
  try {
    const response = await fetchImpl(download.toString(), { signal: controller.signal, headers: { Accept: "application/octet-stream" } });
    if (!response.ok || !response.body) throw new Error(`下载安装包失败：HTTP ${response.status}`);
    const headerSize = Number(response.headers && response.headers.get && response.headers.get("content-length")) || 0;
    const total = manifest.size || headerSize;
    const hash = crypto.createHash("sha256");
    let received = 0;
    let lastEmittedAt = 0;
    handle = await fs.promises.open(partialPath, "w");
    for await (const rawChunk of response.body) {
      const chunk = Buffer.from(rawChunk);
      hash.update(chunk);
      await handle.write(chunk);
      received += chunk.length;
      const now = Date.now();
      if (now - lastEmittedAt >= 200 || (total && received >= total)) {
        lastEmittedAt = now;
        onProgress({ received, total, percent: total ? Math.min(100, Math.round(received * 1000 / total) / 10) : 0 });
      }
    }
    await handle.close();
    handle = null;
    const digest = hash.digest("hex").toUpperCase();
    if (manifest.size && received !== manifest.size) throw new Error(`安装包大小校验失败：应为 ${manifest.size}，实际 ${received}`);
    if (digest !== manifest.sha256) throw new Error("安装包 SHA256 校验失败，已删除可疑文件");
    await fs.promises.rm(finalPath, { force: true });
    await fs.promises.rename(partialPath, finalPath);
    onProgress({ received, total: total || received, percent: 100, verified: true });
    return { ok: true, path: finalPath, bytes: received, sha256: digest, version: manifest.version };
  } catch (error) {
    if (handle) await handle.close().catch(() => {});
    await fs.promises.rm(partialPath, { force: true }).catch(() => {});
    if (error && error.name === "AbortError") throw new Error("下载更新超时");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function launchUpdateInstaller(installerPath, { silent = true, spawnImpl = spawn } = {}) {
  const file = path.resolve(String(installerPath || ""));
  if (!fs.existsSync(file) || !/\.exe$/i.test(file)) throw new Error("已下载的更新安装包不存在");
  const child = spawnImpl(file, silent ? ["/S", "--updated", "--force-run"] : [], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  if (child && typeof child.unref === "function") child.unref();
  return { ok: true, path: file, silent };
}

module.exports = {
  DEFAULT_UPDATE_FEED_URL,
  compareVersions,
  downloadUpdateInstaller,
  fetchUpdateManifest,
  launchUpdateInstaller,
  normalizeUpdateManifest,
};
