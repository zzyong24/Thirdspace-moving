import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createStableAsrIdempotencyKey,
  requestManagedAsr,
} from "../src-0811/engine/lib/qwen-asr-broker-client.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("engine ASR client uses a stable paid-attempt idempotency key", () => {
  const first = createStableAsrIdempotencyKey({ audioBytes: Buffer.from([1, 2, 3]), outPath: "/work/asr.json", paidAttempt: 1 });
  const replay = createStableAsrIdempotencyKey({ audioBytes: Buffer.from([1, 2, 3]), outPath: "/work/asr.json", paidAttempt: 1 });
  const nextPaidAttempt = createStableAsrIdempotencyKey({ audioBytes: Buffer.from([1, 2, 3]), outPath: "/work/asr.json", paidAttempt: 2 });
  assert.equal(first, replay);
  assert.notEqual(first, nextPaidAttempt);
  assert.match(first, /^moving-asr:[0-9a-f]{48}$/);
});

test("engine ASR client talks only to the authenticated loopback broker", async () => {
  let captured;
  const result = await requestManagedAsr({
    brokerOrigin: "http://127.0.0.1:43123",
    brokerToken: "broker-secret",
    audioPath: "/tmp/asr-1.mp3",
    durationSeconds: 4,
    language: "zh",
    idempotencyKey: "moving-asr:1234567890abcdef1234567890abcdef1234567890abcdef",
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return new Response(JSON.stringify({
        contractVersion: "moving-qwen-asr-result-v1",
        text: "千问返回的逐字稿",
        language: "zh",
        durationSeconds: 4,
        chargedUnits: 25000,
        leaseRef: "MCL-public-1",
      }), { status: 200, headers: { "content-type": "application/json" } });
    },
  });
  assert.equal(result.text, "千问返回的逐字稿");
  assert.equal(captured.url, "http://127.0.0.1:43123/v1/transcribe");
  assert.equal(captured.init.headers.Authorization, "Bearer broker-secret");
  assert.deepEqual(JSON.parse(captured.init.body), {
    audioPath: "/tmp/asr-1.mp3",
    durationSeconds: 4,
    language: "zh",
    idempotencyKey: "moving-asr:1234567890abcdef1234567890abcdef1234567890abcdef",
  });
  await assert.rejects(() => requestManagedAsr({
    brokerOrigin: "https://growth.aitongban.cloud",
    brokerToken: "broker-secret",
    audioPath: "/tmp/asr-1.mp3",
    durationSeconds: 4,
    language: "zh",
    idempotencyKey: "moving-asr:1234567890abcdef1234567890abcdef1234567890abcdef",
    fetchImpl: async () => new Response("{}"),
  }), /本机语音服务地址无效/);
});

test("Electron injects only the local ASR broker and the engine no longer calls OmniHi whisper", () => {
  const main = fs.readFileSync(path.join(root, "src-0811/electron/main.cjs"), "utf8");
  const engine = fs.readFileSync(path.join(root, "src-0811/engine/asr-audio.mjs"), "utf8");
  assert.match(main, /SHOTFUN_ASR_BROKER_URL/);
  assert.match(main, /SHOTFUN_ASR_BROKER_TOKEN/);
  assert.doesNotMatch(main, /SHOTFUN_ASR_MODEL/);
  assert.match(engine, /requestManagedAsr/);
  assert.doesNotMatch(engine, /\/audio\/transcriptions/);
  assert.doesNotMatch(engine, /FANZI_BASE_URL|FANZI_KEY|whisper-1/);
});
