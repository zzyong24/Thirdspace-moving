const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ACTIVITY_TICKET_CONTRACT = "config-access-ticket-v3";
const GROWTH_BUNDLE_CONTRACT = "growth-client-config-bundle-v1";
const MAX_RESPONSE_BYTES = 300_000;
const MAX_DATE_SKEW_MS = 5 * 60 * 1000;
const RAW_ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

class EntitlementBootstrapError extends Error {
  constructor(code, message, retryable = false) {
    super(message);
    this.name = "EntitlementBootstrapError";
    this.code = code;
    this.retryable = retryable;
  }
}

function fail(code, message, retryable = false) {
  throw new EntitlementBootstrapError(code, message, retryable);
}

function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function exactObject(value, keys) {
  if (!isRecord(value)) return false;
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function canonicalJson(value) {
  if (value === null || typeof value === "boolean" || typeof value === "number" || typeof value === "string") {
    if (typeof value === "number" && !Number.isFinite(value)) fail("CONFIG_INVALID", "渠道配置响应无法验证");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (!isRecord(value)) fail("CONFIG_INVALID", "渠道配置响应无法验证");
  return `{${Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0).map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
}

function publicKey(rawBase64, code, message) {
  let raw;
  try { raw = Buffer.from(String(rawBase64 || "").trim(), "base64"); } catch { raw = Buffer.alloc(0); }
  if (raw.length !== 32) fail(code, message);
  return crypto.createPublicKey({
    key: Buffer.concat([RAW_ED25519_SPKI_PREFIX, raw]),
    format: "der",
    type: "spki",
  });
}

async function responseBytes(response) {
  const declared = Number(response.headers && response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) fail("AUTHORITY_INVALID", "授权服务响应无法验证", true);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_RESPONSE_BYTES) fail("AUTHORITY_INVALID", "授权服务响应无法验证", true);
  return bytes;
}

function parseUtcMs(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function verifyActivitySignedJson({ response, requestUrl, publicKeyBase64, now = new Date() }) {
  const bytes = await responseBytes(response);
  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  const cacheControl = String(response.headers.get("cache-control") || "");
  const signature = response.headers.get("x-license-signature");
  const date = response.headers.get("x-license-date");
  const digest = response.headers.get("x-license-digest");
  const computedDigest = `SHA-256=${crypto.createHash("sha256").update(bytes).digest("base64")}`;
  const dateMs = date ? Date.parse(date) : NaN;
  if (
    !contentType.startsWith("application/json") ||
    !/(?:^|,)\s*(?:private,\s*)?no-store(?:\s*,|$)/i.test(cacheControl) ||
    !signature || !date || digest !== computedDigest ||
    !Number.isFinite(dateMs) || Math.abs(now.getTime() - dateMs) > MAX_DATE_SKEW_MS
  ) {
    fail("AUTHORITY_INVALID", "授权服务响应无法验证，请稍后重试", true);
  }
  const url = new URL(requestUrl);
  const signingInput = `post ${url.pathname}\n${url.host}\n${date}\n${computedDigest}`;
  const signatureBytes = Buffer.from(signature, "base64");
  if (
    signatureBytes.length !== 64 ||
    !crypto.verify(null, Buffer.from(signingInput), publicKey(publicKeyBase64, "AUTHORITY_PENDING", "授权验签材料尚未就绪"), signatureBytes)
  ) {
    fail("AUTHORITY_INVALID", "授权服务响应无法验证，请稍后重试", true);
  }
  let value;
  try { value = JSON.parse(bytes.toString("utf8")); }
  catch { fail("AUTHORITY_INVALID", "授权服务响应无法验证，请稍后重试", true); }
  return { status: response.status, value };
}

async function verifyActivityResponse({ response, requestUrl, expectedNonce, publicKeyBase64, now = new Date() }) {
  const verified = await verifyActivitySignedJson({ response, requestUrl, publicKeyBase64, now });
  const { value } = verified;
  if (verified.status !== 200) {
    const errorCode = isRecord(value && value.error) ? String(value.error.code || "") : "";
    const mapping = {
      LICENSE_REVOKED: ["LICENSE_REVOKED", "当前授权已失效，请重新激活"],
      LICENSE_EXPIRED: ["LICENSE_EXPIRED", "当前授权已到期，请续费后重试"],
      LICENSE_BINDING_MISMATCH: ["LICENSE_BINDING_MISMATCH", "当前授权已绑定其他设备"],
      CONFIG_TICKET_SIGNING_UNAVAILABLE: ["AUTHORITY_UNAVAILABLE", "授权服务暂时不可用，请稍后重试"],
    };
    const mapped = mapping[errorCode] || ["LICENSE_REQUIRED", "当前授权无法同步配置"];
    fail(mapped[0], mapped[1], verified.status >= 500);
  }
  if (
    !exactObject(value, ["configAccessTicket", "contractVersion", "expiresAt", "nonce"]) ||
    value.contractVersion !== ACTIVITY_TICKET_CONTRACT ||
    typeof value.configAccessTicket !== "string" || value.configAccessTicket.length < 5 ||
    value.nonce !== expectedNonce
  ) {
    fail("AUTHORITY_INVALID", "授权服务响应无法验证，请稍后重试", true);
  }
  const expiresAt = parseUtcMs(value.expiresAt);
  if (expiresAt === null || expiresAt <= now.getTime() || expiresAt - now.getTime() > MAX_DATE_SKEW_MS + 30_000) {
    fail("AUTHORITY_INVALID", "本次配置授权已失效，请重试", true);
  }
  return value;
}

function parseBundle(value) {
  const topKeys = [
    "bundleDigest", "bundleVersion", "channelConfig", "channelRef", "clientId",
    "contractVersion", "environment", "extensions", "hardExpiresAt", "issuedAt",
    "keyId", "projectKey", "signature", "softExpiresAt",
  ];
  if (!exactObject(value, topKeys)) fail("CONFIG_INVALID", "渠道配置响应格式不受支持");
  if (
    value.contractVersion !== GROWTH_BUNDLE_CONTRACT ||
    !Number.isSafeInteger(value.bundleVersion) || value.bundleVersion < 1 ||
    typeof value.projectKey !== "string" || typeof value.channelRef !== "string" ||
    typeof value.clientId !== "string" || typeof value.environment !== "string" ||
    !/^sha256:[0-9a-f]{64}$/.test(String(value.bundleDigest || "")) ||
    typeof value.keyId !== "string" || typeof value.signature !== "string" ||
    !Array.isArray(value.extensions) || !isRecord(value.channelConfig)
  ) fail("CONFIG_INVALID", "渠道配置响应无法验证");
  return value;
}

function verifyGrowthBundle({ value, identity, expectedChannelRef, publicKeyBase64, expectedKeyId, cachedVersion = 0, now = new Date() }) {
  const bundle = parseBundle(value);
  if (
    bundle.projectKey !== identity.projectKey ||
    bundle.clientId !== identity.clientId ||
    bundle.channelRef !== expectedChannelRef
  ) fail("CONFIG_IDENTITY_MISMATCH", "渠道配置与当前产品身份不一致，请重新激活");
  if (bundle.keyId !== expectedKeyId) fail("CONFIG_SIGNATURE_INVALID", "渠道配置签名无法验证");
  if (bundle.bundleVersion < Number(cachedVersion || 0)) fail("CONFIG_VERSION_ROLLBACK", "渠道配置版本不能回退");
  const semantic = { ...bundle };
  delete semantic.bundleDigest;
  delete semantic.keyId;
  delete semantic.signature;
  const digest = `sha256:${crypto.createHash("sha256").update(canonicalJson(semantic)).digest("hex")}`;
  if (digest !== bundle.bundleDigest) fail("CONFIG_SIGNATURE_INVALID", "渠道配置签名无法验证");
  const signedObject = { ...semantic, bundleDigest: bundle.bundleDigest, keyId: bundle.keyId };
  const signature = Buffer.from(bundle.signature, "base64url");
  if (
    signature.length !== 64 ||
    !crypto.verify(null, Buffer.from(canonicalJson(signedObject)), publicKey(publicKeyBase64, "CONFIG_PENDING", "渠道配置验签材料尚未就绪"), signature)
  ) fail("CONFIG_SIGNATURE_INVALID", "渠道配置签名无法验证");
  const issuedAt = parseUtcMs(bundle.issuedAt);
  const softExpiresAt = parseUtcMs(bundle.softExpiresAt);
  const hardExpiresAt = parseUtcMs(bundle.hardExpiresAt);
  if (
    issuedAt === null || softExpiresAt === null || hardExpiresAt === null ||
    issuedAt > now.getTime() + MAX_DATE_SKEW_MS || softExpiresAt <= issuedAt ||
    hardExpiresAt < softExpiresAt || now.getTime() >= hardExpiresAt
  ) fail("CONFIG_EXPIRED", "渠道配置已过期，请联网后重试");
  return bundle;
}

function atomicWriteJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, filePath);
}

function readCache(cachePath) {
  try {
    const value = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    return isRecord(value) ? value : null;
  } catch { return null; }
}

function visibleUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch { return null; }
}

function projectBundle(bundle, identity) {
  const channelPayload = isRecord(bundle.channelConfig && bundle.channelConfig.payload) ? bundle.channelConfig.payload : {};
  const extension = bundle.extensions.find((item) => isRecord(item) && item.extensionKey === identity.extensionKey && item.protocolVersion === identity.protocolVersion);
  const payload = isRecord(extension && extension.payload) ? extension.payload : {};
  const services = Array.isArray(payload.services) ? payload.services.map((item) => ({
    id: String(item && item.id || ""),
    provider: String(item && item.provider || ""),
    managed: !!(item && isRecord(item.credential) && item.credential.source === "activation_managed"),
    credentialLifecycle: String(item && isRecord(item.credential) && item.credential.lifecycle || "persistent"),
  })).filter((item) => item.id) : [];
  const modelRows = Array.isArray(payload.models)
    ? payload.models
    : isRecord(payload.models)
      ? Object.entries(payload.models).flatMap(([capability, rows]) => Array.isArray(rows) ? rows.map((row) => ({ ...row, capability })) : [])
      : [];
  const models = modelRows.map((item) => ({
    id: String(item && item.id || ""),
    name: String(item && item.name || item && item.model || ""),
    model: String(item && item.model || ""),
    kind: String(item && (item.kind || item.capability) || ""),
    connectionId: String(item && item.connectionId || ""),
    isDefault: !!(item && item.isDefault),
    settings: isRecord(item && item.settings) ? { ...item.settings } : {},
  })).filter((item) => item.id && item.model);
  const connections = Array.isArray(payload.connections) ? payload.connections.map((item) => ({
    id: String(item && item.id || ""),
    serviceId: String(item && item.serviceId || ""),
    baseURL: visibleUrl(item && (item.baseURL || item.baseUrl)),
    apiFormat: String(item && item.apiFormat || ""),
  })).filter((item) => item.id && item.serviceId && item.baseURL) : [];
  return {
    configured: true,
    bundleVersion: bundle.bundleVersion,
    channelRef: bundle.channelRef,
    environment: bundle.environment,
    softExpiresAt: bundle.softExpiresAt,
    hardExpiresAt: bundle.hardExpiresAt,
    brandName: typeof channelPayload.brandName === "string" ? channelPayload.brandName : "媒措Moving",
    links: {
      purchase: visibleUrl(channelPayload.purchaseUrl),
      renewal: visibleUrl(channelPayload.renewalUrl),
      support: visibleUrl(channelPayload.channelSupportUrl),
      feedback: visibleUrl(channelPayload.bugFeedbackUrl),
      download: visibleUrl(channelPayload.downloadUrl),
    },
    services,
    connections,
    models,
  };
}

function projectWallet(wallet) {
  if (!isRecord(wallet)) return { linked: false, availableUnits: null, referenceId: null, channelCenterVisible: false };
  return {
    linked: wallet.linked === true,
    availableUnits: Number.isSafeInteger(wallet.availableUnits) && wallet.availableUnits >= 0 ? wallet.availableUnits : null,
    referenceId: typeof wallet.referenceId === "string" ? wallet.referenceId : null,
    channelCenterVisible: wallet.channelCenterVisible === true,
  };
}

function validatePaidTaskQuote(value, requestedItems) {
  const items = Array.isArray(value?.items) ? value.items : null;
  const requested = Array.isArray(requestedItems) ? requestedItems : [];
  const amount = /^\d+\.\d{8}$/;
  const expiresAt = Date.parse(String(value?.expiresAt || ""));
  if (
    !isRecord(value) || value.contractVersion !== "growth-paid-task-quote-v1" ||
    !/^PTQ-[A-Z0-9]{16,64}$/.test(String(value.quoteRef || "")) ||
    !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(String(value.pricingVersion || "")) ||
    value.currency !== "CNY" || !items || items.length !== requested.length ||
    !isRecord(value.totals) || !amount.test(String(value.totals.estimatedAmount || "")) ||
    !Number.isSafeInteger(value.totals.requiredUnits) || value.totals.requiredUnits < 0 ||
    !isRecord(value.wallet) || !Number.isSafeInteger(value.wallet.availableUnits) || value.wallet.availableUnits < 0 ||
    typeof value.wallet.covers !== "boolean" || typeof value.allowed !== "boolean" ||
    value.allowed !== value.wallet.covers ||
    value.reason !== (value.allowed ? "READY" : "AI_CREDIT_INSUFFICIENT") ||
    !Number.isFinite(expiresAt)
  ) fail("CONFIG_INVALID", "付费预检响应无法验证", false);
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (
      !isRecord(item) || item.clientItemId !== requested[index]?.clientItemId ||
      !amount.test(String(item.unitPrice || "")) || item.unit !== "second" ||
      !Number.isSafeInteger(item.billableQuantity) || item.billableQuantity < 1 ||
      !Number.isSafeInteger(item.quantity) || item.quantity < 1 ||
      !amount.test(String(item.estimatedAmount || "")) ||
      !Number.isSafeInteger(item.requiredUnits) || item.requiredUnits < 0
    ) fail("CONFIG_INVALID", "付费预检响应无法验证", false);
  }
  return value;
}

function createGrowthClient(options = {}) {
  const origin = String(options.origin || "").replace(/\/$/, "");
  const fetchImpl = options.fetchImpl || global.fetch;
  const requestTimeoutMs = Number(options.requestTimeoutMs) || 10_000;
  const parsedOrigin = new URL(origin);
  if (parsedOrigin.protocol !== "https:" || parsedOrigin.username || parsedOrigin.password || parsedOrigin.pathname !== "/") {
    throw new Error("Growth origin must be a closed HTTPS origin");
  }

  async function get(route, ticket, query) {
    if (typeof fetchImpl !== "function") throw new Error("当前运行环境无法同步会员与 AI 额度");
    const url = new URL(route, parsedOrigin);
    for (const [key, value] of Object.entries(query || {})) {
      if (Array.isArray(value)) for (const item of value) url.searchParams.append(key, String(item));
      else if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
    try {
      const response = await fetchImpl(url.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { Accept: "application/json", Authorization: `Bearer ${ticket}` },
      });
      if (response.status >= 300 && response.status < 400) fail("CONFIG_INVALID", "配置服务返回了不受信任的跳转", false);
      const bytes = await responseBytes(response);
      let value;
      try { value = JSON.parse(bytes.toString("utf8")); }
      catch { fail("CONFIG_INVALID", "配置服务响应无法验证", true); }
      if (!response.ok) {
        const code = isRecord(value && value.error) ? String(value.error.code || "") : "";
        if (response.status === 401 || response.status === 403) fail("LICENSE_REQUIRED", "当前授权无法取得配置", false);
        fail(code || "CONFIG_STALE", "配置服务暂时不可用，请稍后重试", response.status >= 500);
      }
      const cacheControl = String(response.headers.get("cache-control") || "");
      if (!/(?:^|,)\s*(?:private,\s*)?no-store(?:\s*,|$)/i.test(cacheControl)) {
        fail("CONFIG_INVALID", "配置服务响应无法验证", false);
      }
      return value;
    } finally { clearTimeout(timer); }
  }

  async function post(route, ticket, body, idempotencyKey) {
    if (typeof fetchImpl !== "function") throw new Error("当前运行环境无法同步会员与 AI 额度");
    const url = new URL(route, parsedOrigin);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
    try {
      const response = await fetchImpl(url.toString(), {
        method: "POST",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${ticket}`,
          "Content-Type": "application/json",
          "Idempotency-Key": String(idempotencyKey || ""),
        },
        body: JSON.stringify(body || {}),
      });
      if (response.status >= 300 && response.status < 400) fail("CONFIG_INVALID", "配置服务返回了不受信任的跳转", false);
      const bytes = await responseBytes(response);
      let value;
      try { value = JSON.parse(bytes.toString("utf8")); }
      catch { fail("CONFIG_INVALID", "配置服务响应无法验证", true); }
      if (!response.ok) {
        const code = isRecord(value && value.error) ? String(value.error.code || "") : "";
        if (response.status === 401 || response.status === 403) fail("LICENSE_REQUIRED", "当前授权无法使用会员服务", false);
        if (route === "/api/client-config/managed-credential-leases") {
          const asrMessages = {
            AI_CREDIT_INSUFFICIENT: "当前 AI 额度不足，请充值后重试",
            AI_CREDIT_ACCOUNT_LINK_REQUIRED: "请先连接 AI 额度账户",
            QWEN_ASR_NOT_CONFIGURED: "语音转文字服务暂时不可用",
            ASR_LEASE_RATE_LIMITED: "语音转文字请求较多，请稍后重试",
          };
          fail(code || "ASR_LEASE_UNAVAILABLE", asrMessages[code] || "语音转文字授权暂时不可用", response.status >= 500);
        }
        if (route === "/api/client-config/paid-task-quotes") {
          const quoteMessages = {
            AI_CREDIT_ACCOUNT_LINK_REQUIRED: "当前 AI 额度尚未准备好，请刷新授权后重试",
            PAID_TASK_MODEL_NOT_ALLOWED: "当前视频模型暂未对本产品开放",
            PAID_TASK_PRICE_UNAVAILABLE: "当前视频规格暂时无法取得可信报价",
            MODEL_PROVIDER_RESPONSE_INVALID: "AI 额度状态暂时无法确认，请稍后重试",
          };
          fail(code || "PAID_TASK_QUOTE_UNAVAILABLE", quoteMessages[code] || "付费预检暂时不可用，请稍后重试", response.status >= 500);
        }
        fail(code || "CONFIG_STALE", "额度中心暂时不可用，请稍后重试", response.status >= 500);
      }
      const cacheControl = String(response.headers.get("cache-control") || "");
      if (!/(?:^|,)\s*(?:private,\s*)?no-store(?:\s*,|$)/i.test(cacheControl)) {
        fail("CONFIG_INVALID", "配置服务响应无法验证", false);
      }
      return value;
    } finally { clearTimeout(timer); }
  }

  return {
    fetchBundle({ ticket, clientVersion, accept }) {
      return get("/api/client-config/bundles/current", ticket, { clientVersion, accept: [accept] });
    },
    fetchManagedCredential({ ticket, serviceId }) {
      return get("/api/client-config/managed-credentials/current", ticket, { serviceId });
    },
    createAiCreditLink({ ticket, idempotencyKey }) {
      return post("/api/ai-credit-link-sessions", ticket, {}, idempotencyKey);
    },
    createAsrLease({ ticket, idempotencyKey, durationSeconds, byteLength }) {
      return post("/api/client-config/managed-credential-leases", ticket, {
        serviceId: "qwen-asr-main",
        capability: "transcribe.audio",
        durationSeconds,
        byteLength,
      }, idempotencyKey);
    },
    async createPaidTaskQuote({ ticket, idempotencyKey, body }) {
      const value = await post(
        "/api/client-config/paid-task-quotes",
        ticket,
        body,
        idempotencyKey,
      );
      return validatePaidTaskQuote(value, body?.items);
    },
  };
}

function createEntitlementBootstrap(options = {}) {
  const identity = Object.freeze({ ...(options.identity || {}) });
  const cachePath = String(options.cachePath || "");
  const now = options.now || (() => new Date());
  let inFlight = null;
  if (!identity.projectKey || !identity.clientId || !identity.extensionKey || !identity.protocolVersion) {
    throw new Error("entitlement identity is incomplete");
  }
  if (!cachePath) throw new Error("entitlement cachePath is required");

  function verifiedCache(license) {
    const cache = readCache(cachePath);
    if (!cache || !cache.bundle) return null;
    const bundle = verifyGrowthBundle({
      value: cache.bundle,
      identity,
      expectedChannelRef: license.channelRef,
      publicKeyBase64: options.growthPublicKeyBase64,
      expectedKeyId: options.growthKeyId,
      cachedVersion: 0,
      now: now(),
    });
    return { bundle, wallet: projectWallet(cache.wallet) };
  }

  async function run(force) {
    const license = await options.licenseStatus(!!force);
    if (!license || license.allowed !== true) fail("LICENSE_REQUIRED", (license && license.note) || "请先激活媒措Moving");
    if (!license.channelRef) fail("LICENSE_SCOPE_MISSING", "当前授权缺少渠道信息，请重新激活");
    const cached = readCache(cachePath);
    const cachedVersion = cached && cached.bundle && Number(cached.bundle.bundleVersion) || 0;
    try {
      const ticket = await options.requestConfigTicket();
      if (!ticket || typeof ticket.configAccessTicket !== "string") fail("CONFIG_STALE", "配置授权暂时不可用", true);
      const rawBundle = await options.fetchBundle({
        ticket: ticket.configAccessTicket,
        clientVersion: options.clientVersion,
        accept: `${identity.extensionKey}@${identity.protocolVersion}`,
        etag: cached && cached.bundle ? cached.bundle.bundleDigest : null,
      });
      const bundle = verifyGrowthBundle({
        value: rawBundle,
        identity,
        expectedChannelRef: license.channelRef,
        publicKeyBase64: options.growthPublicKeyBase64,
        expectedKeyId: options.growthKeyId,
        cachedVersion,
        now: now(),
      });
      let wallet = { linked: false, availableUnits: null, referenceId: null, channelCenterVisible: false };
      if (typeof options.readWallet === "function") {
        try { wallet = projectWallet(await options.readWallet({ ticket: ticket.configAccessTicket, bundle })); }
        catch { wallet = { linked: false, availableUnits: null, referenceId: null, channelCenterVisible: false }; }
      }
      atomicWriteJson(cachePath, { schemaVersion: 1, checkedAt: now().toISOString(), bundle, wallet });
      return {
        license: { ...license, channelRef: String(license.channelRef) },
        bundle: projectBundle(bundle, identity),
        wallet,
        offline: false,
        stale: false,
        canSubmitPaidTask: wallet.linked,
      };
    } catch (error) {
      if (error instanceof EntitlementBootstrapError && error.retryable === false) throw error;
      const local = verifiedCache(license);
      if (!local) throw error;
      return {
        license: { ...license, channelRef: String(license.channelRef) },
        bundle: projectBundle(local.bundle, identity),
        wallet: local.wallet,
        offline: true,
        stale: true,
        canSubmitPaidTask: false,
      };
    }
  }

  async function bootstrap(input = {}) {
    if (inFlight) return inFlight;
    inFlight = run(!!input.force).finally(() => { inFlight = null; });
    return inFlight;
  }

  return { bootstrap };
}

module.exports = {
  ACTIVITY_TICKET_CONTRACT,
  GROWTH_BUNDLE_CONTRACT,
  EntitlementBootstrapError,
  canonicalJson,
  createEntitlementBootstrap,
  createGrowthClient,
  verifyActivityResponse,
  verifyActivitySignedJson,
  verifyGrowthBundle,
};
