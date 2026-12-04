import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import bootstrapModule from "../src-0811/electron/entitlement-bootstrap.cjs";

const {
  ACTIVITY_TICKET_CONTRACT,
  GROWTH_BUNDLE_CONTRACT,
  createEntitlementBootstrap,
  createGrowthClient,
  verifyActivityResponse,
  verifyGrowthBundle,
} = bootstrapModule;

const NOW = new Date("2026-08-13T12:00:00.000Z");
const IDENTITY = Object.freeze({
  productKey: "meicuo-moving",
  projectKey: "moving",
  clientId: "moving.desktop",
  extensionKey: "moving.model-config",
  protocolVersion: "moving-commerce-runtime-v1",
  storeSlug: "moving",
});

test("Growth client sends only bearer ticket and rejects redirects", async () => {
  const requests = [];
  const client = createGrowthClient({
    origin: "https://growth.aitongban.cloud",
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return new Response("{}", { status: 302, headers: { location: "https://evil.example/steal" } });
    },
  });
  await assert.rejects(() => client.fetchBundle({ ticket: "secret-ticket", clientVersion: "0.8.11", accept: "moving.model-config@moving-commerce-runtime-v1" }), /不受信任的跳转/);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].init.redirect, "manual");
  assert.deepEqual(Object.keys(requests[0].init.headers).sort(), ["Accept", "Authorization"]);
  assert.equal(requests[0].init.headers.Authorization, "Bearer secret-ticket");
  assert.equal(requests[0].url.includes("projectKey"), false);
  assert.equal(requests[0].url.includes("clientId"), false);
});

test("Growth AI credit portal request keeps ticket out of URL and uses a closed POST", async () => {
  const requests = [];
  const client = createGrowthClient({
    origin: "https://growth.aitongban.cloud",
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return new Response(JSON.stringify({
        flow: "portal",
        linkRef: "AIL-1",
        verificationUrl: "https://growth.aitongban.cloud/credits/launch#one-time-code",
        expiresAt: "2026-08-13T12:01:00.000Z",
        expiresIn: 60,
      }), { status: 201, headers: { "cache-control": "private, no-store", "content-type": "application/json" } });
    },
  });

  const result = await client.createAiCreditLink({ ticket: "secret-ticket", idempotencyKey: "moving-credit-link-1" });
  assert.equal(result.flow, "portal");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://growth.aitongban.cloud/api/ai-credit-link-sessions");
  assert.equal(requests[0].url.includes("secret-ticket"), false);
  assert.equal(requests[0].init.method, "POST");
  assert.equal(requests[0].init.body, "{}");
  assert.equal(requests[0].init.headers.Authorization, "Bearer secret-ticket");
  assert.equal(requests[0].init.headers["Idempotency-Key"], "moving-credit-link-1");
});

test("Growth ASR lease request uses the exact T-135 closed body and keeps the Activity ticket out of the URL", async () => {
  const requests = [];
  const client = createGrowthClient({
    origin: "https://growth.aitongban.cloud",
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return new Response(JSON.stringify({
        contractVersion: "growth-managed-model-credential-lease-v1",
        leaseRef: "MCL-public-1",
        serviceId: "qwen-asr-main",
        baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
        model: "qwen3-asr-flash",
        credential: { type: "api_key", token: "ephemeral-token" },
        expiresAt: "2026-08-13T12:01:00.000Z",
        chargedUnits: 25000,
        limits: { maxDurationSeconds: 300, maxBytes: 10485760 },
      }), { status: 200, headers: { "cache-control": "private, no-store", "content-type": "application/json" } });
    },
  });

  await client.createAsrLease({
    ticket: "activity-v3-ticket",
    idempotencyKey: "moving-asr-request-001",
    durationSeconds: 8,
    byteLength: 2048,
  });

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://growth.aitongban.cloud/api/client-config/managed-credential-leases");
  assert.equal(requests[0].url.includes("activity-v3-ticket"), false);
  assert.deepEqual(JSON.parse(requests[0].init.body), {
    serviceId: "qwen-asr-main",
    capability: "transcribe.audio",
    durationSeconds: 8,
    byteLength: 2048,
  });
  assert.equal(requests[0].init.headers.Authorization, "Bearer activity-v3-ticket");
  assert.equal(requests[0].init.headers["Idempotency-Key"], "moving-asr-request-001");
});

test("Growth paid task quote keeps entitlement identity server-side and validates the closed response", async () => {
  const requests = [];
  const requestBody = {
    contractVersion: "growth-paid-task-quote-request-v1",
    items: [{
      clientItemId: "shot-001",
      capability: "video.generate",
      model: "seedance/seedance-2.0-fast",
      quantity: 1,
      spec: { mode: "t2v", duration: 5, resolution: "480p", generateAudio: false },
    }],
  };
  const client = createGrowthClient({
    origin: "https://growth.aitongban.cloud",
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      return new Response(JSON.stringify({
        contractVersion: "growth-paid-task-quote-v1",
        quoteRef: "PTQ-1234567890ABCDEF",
        pricingVersion: "2026-08-16.1",
        currency: "CNY",
        items: [{
          clientItemId: "shot-001",
          unitPrice: "0.37200000",
          unit: "second",
          billableQuantity: 5,
          quantity: 1,
          estimatedAmount: "1.86000000",
          requiredUnits: 93000,
        }],
        totals: { estimatedAmount: "1.86000000", requiredUnits: 93000 },
        wallet: { availableUnits: 250000, covers: true },
        allowed: true,
        reason: "READY",
        expiresAt: "2026-08-16T12:01:00.000Z",
      }), { status: 200, headers: { "cache-control": "private, no-store", "content-type": "application/json" } });
    },
  });

  const result = await client.createPaidTaskQuote({
    ticket: "activity-v3-ticket",
    idempotencyKey: "moving-paid-quote-001",
    body: requestBody,
  });

  assert.equal(result.allowed, true);
  assert.equal(requests[0].url, "https://growth.aitongban.cloud/api/client-config/paid-task-quotes");
  assert.equal(requests[0].url.includes("activity-v3-ticket"), false);
  assert.deepEqual(JSON.parse(requests[0].init.body), requestBody);
  assert.equal(requests[0].init.headers.Authorization, "Bearer activity-v3-ticket");
  assert.equal(requests[0].init.headers["Idempotency-Key"], "moving-paid-quote-001");
});

test("Growth ASR lease maps insufficient credit to a user-safe recharge message", async () => {
  const client = createGrowthClient({
    origin: "https://growth.aitongban.cloud",
    fetchImpl: async () => new Response(JSON.stringify({
      error: { code: "AI_CREDIT_INSUFFICIENT", message: "internal wallet detail" },
    }), { status: 402, headers: { "cache-control": "private, no-store", "content-type": "application/json" } }),
  });
  await assert.rejects(
    () => client.createAsrLease({ ticket: "ticket", idempotencyKey: "moving-asr-request-002", durationSeconds: 1, byteLength: 1 }),
    (error) => error?.code === "AI_CREDIT_INSUFFICIENT" && error?.message === "当前 AI 额度不足，请充值后重试",
  );
});

function rawPublicKey(publicKey) {
  return publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
}

function canonical(value) {
  if (value === null || typeof value === "boolean" || typeof value === "number" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(",")}}`;
}

function signedActivityResponse({ privateKey, url, nonce, body, status = 200, date = NOW.toUTCString() }) {
  const bytes = Buffer.from(JSON.stringify({ ...body, nonce }));
  const digest = `SHA-256=${crypto.createHash("sha256").update(bytes).digest("base64")}`;
  const target = `post ${new URL(url).pathname}\n${new URL(url).host}\n${date}\n${digest}`;
  const signature = crypto.sign(null, Buffer.from(target), privateKey).toString("base64");
  return new Response(bytes, {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "x-license-date": date,
      "x-license-digest": digest,
      "x-license-signature": signature,
    },
  });
}

function signedGrowthBundle(privateKey, overrides = {}) {
  const semantic = {
    contractVersion: GROWTH_BUNDLE_CONTRACT,
    bundleVersion: 7,
    projectKey: IDENTITY.projectKey,
    channelRef: "official",
    clientId: IDENTITY.clientId,
    environment: "production",
    issuedAt: "2026-08-13T11:59:00.000Z",
    softExpiresAt: "2026-08-14T11:59:00.000Z",
    hardExpiresAt: "2026-08-15T11:59:00.000Z",
    channelConfig: {
      revision: 3,
      payload: {
        brandName: "媒措Moving",
        purchaseUrl: "https://growth.aitongban.cloud/store/moving",
        renewalUrl: "https://growth.aitongban.cloud/account",
        channelSupportUrl: null,
        bugFeedbackUrl: null,
        downloadUrl: null,
      },
    },
    extensions: [{
      extensionKey: IDENTITY.extensionKey,
      protocolVersion: IDENTITY.protocolVersion,
      revision: 4,
      payload: {
        services: [{ id: "omnihi-main", provider: "omnihi", credential: { type: "api_key", source: "activation_managed", allowMultiple: false } }],
        connections: [{ id: "relay-text", serviceId: "omnihi-main", baseURL: "https://api.omnihi.ai/openai", apiFormat: "openai_chat" }],
        models: { default: [{ id: "text-default", model: "gpt-5.5", connectionId: "relay-text", isDefault: true }] },
      },
    }],
    ...overrides,
  };
  const bundleDigest = `sha256:${crypto.createHash("sha256").update(canonical(semantic)).digest("hex")}`;
  const keyId = "growth-client-config-test-01";
  const signedObject = { ...semantic, bundleDigest, keyId };
  return {
    ...signedObject,
    signature: crypto.sign(null, Buffer.from(canonical(signedObject)), privateKey).toString("base64url"),
  };
}

test("Activity v3 ticket response verifies exact bytes, nonce and Ed25519 headers", async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const url = "https://license.aitongban.cloud/api/license/client-config-tickets";
  const nonce = "nonce-activity-01";
  const response = signedActivityResponse({
    privateKey,
    url,
    nonce,
    body: {
      contractVersion: ACTIVITY_TICKET_CONTRACT,
      configAccessTicket: "header.payload.signature",
      expiresAt: "2026-08-13T12:05:00.000Z",
    },
  });

  const verified = await verifyActivityResponse({
    response,
    requestUrl: url,
    expectedNonce: nonce,
    publicKeyBase64: rawPublicKey(publicKey),
    now: NOW,
  });
  assert.equal(verified.configAccessTicket, "header.payload.signature");

  const replay = signedActivityResponse({
    privateKey,
    url,
    nonce: "nonce-from-another-request",
    body: { contractVersion: ACTIVITY_TICKET_CONTRACT, configAccessTicket: "stolen", expiresAt: "2026-08-13T12:05:00.000Z" },
  });
  await assert.rejects(() => verifyActivityResponse({ response: replay, requestUrl: url, expectedNonce: nonce, publicKeyBase64: rawPublicKey(publicKey), now: NOW }), /授权服务响应无法验证/);
});

test("Growth bundle rejects cross-product identity, rollback and expired signatures", () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const common = { identity: IDENTITY, expectedChannelRef: "official", publicKeyBase64: rawPublicKey(publicKey), expectedKeyId: "growth-client-config-test-01", now: NOW };
  const valid = verifyGrowthBundle({ ...common, value: signedGrowthBundle(privateKey), cachedVersion: 6 });
  assert.equal(valid.bundleVersion, 7);

  assert.throws(() => verifyGrowthBundle({ ...common, value: signedGrowthBundle(privateKey, { clientId: "creatoros.desktop" }), cachedVersion: 6 }), /产品身份不一致/);
  assert.throws(() => verifyGrowthBundle({ ...common, value: signedGrowthBundle(privateKey, { bundleVersion: 5 }), cachedVersion: 6 }), /版本不能回退/);
  assert.throws(() => verifyGrowthBundle({ ...common, value: signedGrowthBundle(privateKey, { hardExpiresAt: "2026-08-13T11:00:00.000Z" }), cachedVersion: 6 }), /配置已过期/);
});

test("bootstrap follows license -> ticket -> bundle -> wallet and never exposes ticket or credentials", async () => {
  const calls = [];
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const cachePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "moving-entitlement-")), "cache.json");
  const bundle = signedGrowthBundle(privateKey);
  const service = createEntitlementBootstrap({
    identity: IDENTITY,
    clientVersion: "0.8.11",
    growthOrigin: "https://growth.aitongban.cloud",
    growthPublicKeyBase64: rawPublicKey(publicKey),
    growthKeyId: "growth-client-config-test-01",
    cachePath,
    now: () => NOW,
    licenseStatus: async () => {
      calls.push("license");
      return { allowed: true, status: "valid", channelRef: "official", expireAt: Date.parse("2027-08-13T00:00:00.000Z") };
    },
    requestConfigTicket: async () => {
      calls.push("ticket");
      return { configAccessTicket: "secret-ticket", expiresAt: "2026-08-13T12:05:00.000Z" };
    },
    fetchBundle: async ({ ticket }) => {
      calls.push("bundle");
      assert.equal(ticket, "secret-ticket");
      return bundle;
    },
    readWallet: async () => {
      calls.push("wallet");
      return { linked: true, availableUnits: 250000, referenceId: "wallet_public_01", credential: "must-not-leak" };
    },
  });

  const result = await service.bootstrap({ force: true });
  assert.deepEqual(calls, ["license", "ticket", "bundle", "wallet"]);
  assert.equal(result.license.allowed, true);
  assert.equal(result.bundle.bundleVersion, 7);
  assert.deepEqual(result.bundle.connections, [{ id: "relay-text", serviceId: "omnihi-main", baseURL: "https://api.omnihi.ai/openai", apiFormat: "openai_chat" }]);
  assert.deepEqual(result.bundle.services, [{ id: "omnihi-main", provider: "omnihi", managed: true, credentialLifecycle: "persistent" }]);
  assert.equal(result.bundle.models[0].model, "gpt-5.5");
  assert.deepEqual(result.wallet, { linked: true, availableUnits: 250000, referenceId: "wallet_public_01", channelCenterVisible: false });
  assert.equal(JSON.stringify(result).includes("secret-ticket"), false);
  assert.equal(JSON.stringify(result).includes("must-not-leak"), false);
});

test("offline bootstrap only uses an unexpired signed cache and marks paid submit unavailable", async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const cachePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "moving-entitlement-offline-")), "cache.json");
  const options = {
    identity: IDENTITY,
    clientVersion: "0.8.11",
    growthOrigin: "https://growth.aitongban.cloud",
    growthPublicKeyBase64: rawPublicKey(publicKey),
    growthKeyId: "growth-client-config-test-01",
    cachePath,
    now: () => NOW,
    licenseStatus: async () => ({ allowed: true, status: "valid", channelRef: "official", expireAt: Date.parse("2027-08-13T00:00:00.000Z") }),
    requestConfigTicket: async () => ({ configAccessTicket: "secret-ticket", expiresAt: "2026-08-13T12:05:00.000Z" }),
    fetchBundle: async () => signedGrowthBundle(privateKey),
    readWallet: async () => ({ linked: true, availableUnits: 250000, referenceId: "wallet_public_01" }),
  };
  await createEntitlementBootstrap(options).bootstrap({ force: true });

  const offline = createEntitlementBootstrap({
    ...options,
    requestConfigTicket: async () => { throw new Error("network down"); },
  });
  const result = await offline.bootstrap({ force: true });
  assert.equal(result.offline, true);
  assert.equal(result.stale, true);
  assert.equal(result.canSubmitPaidTask, false);
  assert.equal(result.bundle.bundleVersion, 7);
});
