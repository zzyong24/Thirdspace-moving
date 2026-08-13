const fs = require("node:fs");
const path = require("node:path");

function atomicWrite(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, filePath);
  try { fs.chmodSync(filePath, 0o600); } catch {}
}

function createManagedCredentialStore(options = {}) {
  const filePath = String(options.filePath || "");
  const safeStorage = options.safeStorage;
  if (!filePath) throw new Error("managed credential filePath is required");

  function encryptionReady() {
    try { return !!safeStorage && safeStorage.isEncryptionAvailable(); } catch { return false; }
  }

  function save(serviceId, credential) {
    const token = credential && credential.token;
    if (!encryptionReady()) throw new Error("系统安全存储暂不可用");
    if (typeof serviceId !== "string" || !serviceId || typeof token !== "string" || !token) {
      throw new Error("受管模型凭证响应无效");
    }
    const encryptedToken = Buffer.from(safeStorage.encryptString(token)).toString("base64");
    atomicWrite(filePath, JSON.stringify({
      schemaVersion: 1,
      serviceId,
      type: "api_key",
      encryptedToken,
      tokenPrefix: typeof credential.tokenPrefix === "string" ? credential.tokenPrefix : "",
      savedAt: new Date().toISOString(),
    }));
    return { serviceId, managed: true, tokenPrefix: typeof credential.tokenPrefix === "string" ? credential.tokenPrefix : "" };
  }

  function load(serviceId) {
    if (!encryptionReady()) return null;
    try {
      const value = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (value.schemaVersion !== 1 || value.serviceId !== serviceId || typeof value.encryptedToken !== "string") return null;
      const token = safeStorage.decryptString(Buffer.from(value.encryptedToken, "base64"));
      return token ? { serviceId, token, type: "api_key" } : null;
    } catch { return null; }
  }

  function clear() {
    try { fs.rmSync(filePath, { force: true }); } catch {}
  }

  return { clear, load, save };
}

module.exports = { createManagedCredentialStore };
