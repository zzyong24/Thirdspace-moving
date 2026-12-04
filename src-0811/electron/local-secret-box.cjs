const crypto = require("node:crypto");

const SCHEMA_VERSION = 1;
const CIPHER = "aes-256-gcm";
const KDF = "scrypt";

function normalizedContext(context = {}) {
  const deviceMaterial = String(context.deviceMaterial || "");
  const deviceId = String(context.deviceId || "");
  const productKey = String(context.productKey || "");
  const projectKey = String(context.projectKey || "");
  if (!deviceMaterial || !deviceId || !productKey || !projectKey) {
    throw new Error("本机授权加密上下文不完整");
  }
  return { deviceMaterial, deviceId, productKey, projectKey };
}

function additionalData(context) {
  return Buffer.from([
    "moving-local-secret",
    String(SCHEMA_VERSION),
    context.productKey,
    context.projectKey,
    context.deviceId,
  ].join("\0"), "utf8");
}

function deriveKey(context, salt) {
  const input = [context.deviceMaterial, context.productKey, context.projectKey].join("\0");
  return crypto.scryptSync(input, salt, 32, { N: 16384, r: 8, p: 1 });
}

function sealSecret(value, inputContext) {
  const context = normalizedContext(inputContext);
  const plaintext = String(value || "");
  if (!plaintext) throw new Error("授权信息不能为空");
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(context, salt);
  const cipher = crypto.createCipheriv(CIPHER, key, iv);
  cipher.setAAD(additionalData(context));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  key.fill(0);
  return {
    schemaVersion: SCHEMA_VERSION,
    cipher: CIPHER,
    kdf: KDF,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

function openSecret(value, inputContext) {
  const context = normalizedContext(inputContext);
  if (!value || value.schemaVersion !== SCHEMA_VERSION || value.cipher !== CIPHER || value.kdf !== KDF) {
    throw new Error("本机授权信息格式不受支持");
  }
  const salt = Buffer.from(String(value.salt || ""), "base64");
  const iv = Buffer.from(String(value.iv || ""), "base64");
  const tag = Buffer.from(String(value.tag || ""), "base64");
  const ciphertext = Buffer.from(String(value.ciphertext || ""), "base64");
  if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16 || ciphertext.length < 1) {
    throw new Error("本机授权信息已损坏");
  }
  const key = deriveKey(context, salt);
  try {
    const decipher = crypto.createDecipheriv(CIPHER, key, iv);
    decipher.setAAD(additionalData(context));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } finally {
    key.fill(0);
  }
}

module.exports = { openSecret, sealSecret };
