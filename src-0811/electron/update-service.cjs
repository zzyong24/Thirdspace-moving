const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const DEFAULT_UPDATE_FEED_URL = "https://github.com/zzyong24/Thirdspace-moving/releases/latest/download/latest.json";
const UPDATE_PRODUCT = "meicuo-moving";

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

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function assertHttps(url, label) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error(`${label}必须使用 HTTPS`);
  return parsed;
}

function releaseOrigin(url) {
  const parsed = assertHttps(url, "发布地址");
  if (parsed.hostname !== "github.com") throw new Error("更新清单和安装包必须来自本产品 GitHub Release");
  if (!parsed.pathname.startsWith("/zzyong24/Thirdspace-moving/releases/")) throw new Error("更新地址不属于媒措Moving发布仓库");
  return parsed;
}

function platformKey(platform = process.platform, arch = process.arch) {
  return `${platform}-${arch}`;
}

function verifyManifestSignature(raw, publicKeyPem) {
  const signature = raw?.signature;
  if (signature?.algorithm !== "Ed25519" || typeof signature.value !== "string") throw new Error("更新清单缺少 Ed25519 签名");
  if (!publicKeyPem) throw new Error("客户端缺少更新签名公钥");
  const semantic = { ...raw };
  delete semantic.signature;
  const valid = crypto.verify(null, Buffer.from(canonicalJson(semantic)), publicKeyPem, Buffer.from(signature.value, "base64"));
  if (!valid) throw new Error("更新清单签名校验失败");
  return semantic;
}

function normalizeUpdateManifest(raw, feedUrl, currentVersion, options = {}) {
  const feed = releaseOrigin(feedUrl);
  const semantic = verifyManifestSignature(raw, options.publicKeyPem);
  if (semantic.schemaVersion !== 1 || semantic.product !== UPDATE_PRODUCT) throw new Error("更新清单产品身份不匹配");
  const version = String(semantic.version || "").trim().replace(/^v/i, "");
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) throw new Error("更新清单缺少合法 version");
  const key = options.platformKey || platformKey(options.platform, options.arch);
  const selected = semantic.artifacts?.[key];
  if (!selected) throw new Error(`当前发布不包含 ${key} 安装包`);
  const download = releaseOrigin(new URL(String(selected.url || ""), feed).toString());
  const expectedExtension = key.startsWith("darwin-") ? ".dmg" : (key.startsWith("win32-") ? ".exe" : "");
  if (!expectedExtension || !download.pathname.toLowerCase().endsWith(expectedExtension)) throw new Error("更新清单安装包类型与当前系统不匹配");
  const sha256 = String(selected.sha256 || "").trim().toUpperCase();
  if (!/^[A-F0-9]{64}$/.test(sha256)) throw new Error("更新清单缺少合法 SHA256");
  const size = Number(selected.size);
  return {
    version,
    url: download.toString(),
    sha256,
    size: Number.isFinite(size) && size > 0 ? Math.floor(size) : 0,
    kind: String(selected.kind || expectedExtension.slice(1)),
    platformKey: key,
    notes: String(semantic.notes || "").trim(),
    mandatory: Boolean(semantic.mandatory),
    publishedAt: String(semantic.publishedAt || ""),
    current: String(currentVersion || "0.0.0").replace(/^v/i, ""),
    hasUpdate: compareVersions(version, currentVersion) > 0,
    feedUrl: feed.toString(),
    signatureKeyId: String(raw.signature.keyId || ""),
  };
}

async function fetchUpdateManifest({ feedUrl = DEFAULT_UPDATE_FEED_URL, currentVersion, publicKeyPem, fetchImpl = fetch, timeoutMs = 12_000, platform, arch } = {}) {
  releaseOrigin(feedUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(feedUrl, {
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`更新服务器返回 HTTP ${response.status}`);
    let raw;
    try { raw = JSON.parse(await response.text()); }
    catch { throw new Error("更新服务器没有返回有效 JSON 清单"); }
    return normalizeUpdateManifest(raw, feedUrl, currentVersion, { publicKeyPem, platform, arch });
  } catch (error) {
    if (error?.name === "AbortError") throw new Error("连接更新服务器超时");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function safeInstallerName(manifest) {
  const extension = manifest.platformKey.startsWith("darwin-") ? ".dmg" : ".exe";
  return `Meicuo-Moving-${String(manifest.version).replace(/[^0-9A-Za-z._-]/g, "_")}-${manifest.platformKey}${extension}`;
}

async function downloadUpdateInstaller({ manifest, tempRoot, fetchImpl = fetch, onProgress = () => {}, timeoutMs = 30 * 60_000 } = {}) {
  if (!manifest?.hasUpdate) throw new Error("当前没有可下载的新版本");
  const download = releaseOrigin(manifest.url);
  releaseOrigin(manifest.feedUrl);
  const root = path.resolve(tempRoot || "");
  if (!root) throw new Error("缺少更新缓存目录");
  const versionDir = path.join(root, String(manifest.version));
  fs.mkdirSync(versionDir, { recursive: true });
  const finalPath = path.join(versionDir, safeInstallerName(manifest));
  const partialPath = `${finalPath}.partial`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let handle = null;
  try {
    const response = await fetchImpl(download.toString(), { signal: controller.signal, headers: { Accept: "application/octet-stream" } });
    if (!response.ok || !response.body) throw new Error(`下载安装包失败：HTTP ${response.status}`);
    const headerSize = Number(response.headers?.get?.("content-length")) || 0;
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
    return { ok: true, path: finalPath, bytes: received, sha256: digest, version: manifest.version, platformKey: manifest.platformKey };
  } catch (error) {
    if (handle) await handle.close().catch(() => {});
    await fs.promises.rm(partialPath, { force: true }).catch(() => {});
    if (error?.name === "AbortError") throw new Error("下载更新超时");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function launchUpdateInstaller(installerPath, { platform = process.platform, silent = true, spawnImpl = spawn } = {}) {
  const file = path.resolve(String(installerPath || ""));
  const expected = platform === "darwin" ? /\.dmg$/i : /\.exe$/i;
  if (!fs.existsSync(file) || !expected.test(file)) throw new Error("已下载的更新安装包不存在或类型不匹配");
  const command = platform === "darwin" ? "/usr/bin/open" : file;
  const args = platform === "darwin" ? [file] : (silent ? ["/S", "--updated", "--force-run"] : []);
  const child = spawnImpl(command, args, { detached: true, stdio: "ignore", windowsHide: platform === "win32" });
  if (child?.unref) child.unref();
  return { ok: true, path: file, silent: platform === "win32" && silent, shouldQuit: platform === "win32" };
}

module.exports = {
  DEFAULT_UPDATE_FEED_URL,
  UPDATE_PRODUCT,
  canonicalJson,
  compareVersions,
  downloadUpdateInstaller,
  fetchUpdateManifest,
  launchUpdateInstaller,
  normalizeUpdateManifest,
  platformKey,
  verifyManifestSignature,
};
