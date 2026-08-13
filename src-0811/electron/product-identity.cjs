const fs = require("node:fs");
const path = require("node:path");

const IDENTITY_PATH = path.join(__dirname, "..", "product-identity.json");

function httpsOrigin(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${label} is invalid`); }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`${label} must be a closed HTTPS origin`);
  }
  return url.origin;
}

function rawPublicKey(value, label) {
  const raw = Buffer.from(String(value || ""), "base64");
  if (raw.length !== 32) throw new Error(`${label} must be a 32-byte Ed25519 public key`);
  return String(value);
}

function loadProductIdentity(filePath = IDENTITY_PATH) {
  const value = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const required = ["brandName", "brandRef", "productKey", "projectKey", "clientId", "extensionKey", "protocolVersion", "storeSlug", "growthKeyId"];
  for (const key of required) {
    if (typeof value[key] !== "string" || !value[key].trim()) throw new Error(`product identity ${key} is required`);
  }
  if (value.schemaVersion !== 1) throw new Error("unsupported product identity schema");
  if ([value.brandRef, value.productKey, value.projectKey, value.clientId, value.extensionKey, value.protocolVersion, value.storeSlug, value.growthKeyId].some((item) => !/^[a-z0-9][a-z0-9._-]*$/.test(item))) {
    throw new Error("product identity locator contains unsupported characters");
  }
  if (value.projectKey === "creatoros" || value.clientId.startsWith("creatoros.")) throw new Error("Moving must not reuse CreatorOS identity");
  return Object.freeze({
    ...value,
    activityOrigin: httpsOrigin(value.activityOrigin, "activityOrigin"),
    growthOrigin: httpsOrigin(value.growthOrigin, "growthOrigin"),
    activityPublicKeyBase64: rawPublicKey(value.activityPublicKeyBase64, "activityPublicKeyBase64"),
    growthPublicKeyBase64: rawPublicKey(value.growthPublicKeyBase64, "growthPublicKeyBase64"),
  });
}

module.exports = { IDENTITY_PATH, loadProductIdentity };
