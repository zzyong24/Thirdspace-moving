import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import brokerModule from "../src-0811/electron/qwen-asr-broker.cjs";

const { createQwenAsrBroker, resolveQwenAsrRoute } = brokerModule;

const projection = {
  services: [{ id: "qwen-asr-main", provider: "qwen", managed: true, credentialLifecycle: "per_request" }],
  connections: [{
    id: "qwen-asr",
    serviceId: "qwen-asr-main",
    baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    apiFormat: "qwen_chat_audio",
  }],
  models: [{
    id: "qwen3-asr-flash",
    model: "qwen3-asr-flash",
    kind: "transcribe.audio",
    connectionId: "qwen-asr",
    isDefault: true,
  }],
};

test("signed Moving projection resolves only the exact Qwen ASR route", () => {
  assert.deepEqual(resolveQwenAsrRoute(projection), {
    serviceId: "qwen-asr-main",
    capability: "transcribe.audio",
    provider: "qwen",
    connectionId: "qwen-asr",
    baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    apiFormat: "qwen_chat_audio",
    model: "qwen3-asr-flash",
    maxDurationSeconds: 300,
    maxBytes: 10485760,
    chargeUnits: 25000,
  });
  assert.equal(resolveQwenAsrRoute({ ...projection, connections: [{ ...projection.connections[0], baseURL: "https://evil.example/v1" }] }), null);
});

test("broker obtains one per-request lease and sends audio directly to Qwen without exposing the token", async () => {
  const audioPath = path.join(os.tmpdir(), `asr-${process.pid}-broker-test.mp3`);
  fs.writeFileSync(audioPath, Buffer.from([1, 2, 3, 4]));
  const leaseCalls = [];
  const qwenCalls = [];
  const broker = createQwenAsrBroker({
    authToken: "local-broker-token",
    licenseService: {
      requestConfigTicket: async () => ({ configAccessTicket: "activity-v3-ticket" }),
    },
    growthClient: {
      createAsrLease: async (input) => {
        leaseCalls.push(input);
        return {
          contractVersion: "growth-managed-model-credential-lease-v1",
          leaseRef: "MCL-public-1",
          serviceId: "qwen-asr-main",
          baseURL: projection.connections[0].baseURL,
          model: "qwen3-asr-flash",
          credential: { type: "api_key", token: "ephemeral-token" },
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          chargedUnits: 25000,
          limits: { maxDurationSeconds: 300, maxBytes: 10485760 },
        };
      },
    },
    refreshProjection: async () => projection,
    fetchImpl: async (url, init) => {
      qwenCalls.push({ url, init });
      return new Response(JSON.stringify({ choices: [{ message: { content: "这是一段千问转写。" } }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  try {
    const result = await broker.transcribe({
      authorization: "Bearer local-broker-token",
      body: { audioPath, durationSeconds: 3, language: "zh", idempotencyKey: "moving-asr-request-001" },
    });
    const replay = await broker.transcribe({
      authorization: "Bearer local-broker-token",
      body: { audioPath, durationSeconds: 3, language: "zh", idempotencyKey: "moving-asr-request-001" },
    });
    assert.deepEqual(result, {
      contractVersion: "moving-qwen-asr-result-v1",
      text: "这是一段千问转写。",
      language: "zh",
      durationSeconds: 3,
      chargedUnits: 25000,
      leaseRef: "MCL-public-1",
    });
    assert.deepEqual(leaseCalls, [{
      ticket: "activity-v3-ticket",
      idempotencyKey: "moving-asr-request-001",
      durationSeconds: 3,
      byteLength: 4,
    }]);
    assert.equal(qwenCalls[0].url, "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions");
    assert.equal(qwenCalls[0].init.redirect, "error");
    assert.equal(qwenCalls[0].init.headers.Authorization, "Bearer ephemeral-token");
    const qwenBody = JSON.parse(qwenCalls[0].init.body);
    assert.equal(qwenBody.model, "qwen3-asr-flash");
    assert.deepEqual(qwenBody.asr_options, { enable_itn: true });
    assert.match(qwenBody.messages[0].content[0].input_audio.data, /^data:audio\/mpeg;base64,/);
    assert.equal(JSON.stringify(result).includes("ephemeral-token"), false);
    assert.deepEqual(replay, result);
    assert.equal(leaseCalls.length, 1);
    assert.equal(qwenCalls.length, 1);
  } finally {
    fs.rmSync(audioPath, { force: true });
  }
});

test("broker rejects unauthorized callers before requesting a paid lease", async () => {
  let leaseCalls = 0;
  const broker = createQwenAsrBroker({
    authToken: "local-broker-token",
    licenseService: { requestConfigTicket: async () => ({ configAccessTicket: "ticket" }) },
    growthClient: { createAsrLease: async () => { leaseCalls += 1; return {}; } },
    refreshProjection: async () => projection,
    fetchImpl: async () => new Response("{}"),
  });
  await assert.rejects(
    () => broker.transcribe({ authorization: "Bearer wrong", body: {} }),
    (error) => error?.code === "ASR_BROKER_UNAUTHORIZED",
  );
  assert.equal(leaseCalls, 0);
});

test("closed lease status never calls Qwen or silently creates a second charge", async () => {
  const audioPath = path.join(os.tmpdir(), `asr-${process.pid}-broker-status.mp3`);
  fs.writeFileSync(audioPath, Buffer.from([1]));
  let qwenCalls = 0;
  const broker = createQwenAsrBroker({
    authToken: "local-broker-token",
    licenseService: { requestConfigTicket: async () => ({ configAccessTicket: "ticket" }) },
    growthClient: { createAsrLease: async () => ({
      contractVersion: "growth-managed-model-credential-lease-status-v1",
      result: "provider_unknown",
      leaseRef: "MCL-public-unknown",
      chargeState: "reserved",
      chargedUnits: 0,
      terminalStatus: "pending",
    }) },
    refreshProjection: async () => projection,
    fetchImpl: async () => { qwenCalls += 1; return new Response("{}"); },
  });
  try {
    await assert.rejects(
      () => broker.transcribe({
        authorization: "Bearer local-broker-token",
        body: { audioPath, durationSeconds: 1, language: "zh", idempotencyKey: "moving-asr-request-unknown" },
      }),
      (error) => error?.code === "ASR_LEASE_PROVIDER_UNKNOWN",
    );
    assert.equal(qwenCalls, 0);
  } finally {
    fs.rmSync(audioPath, { force: true });
  }
});
