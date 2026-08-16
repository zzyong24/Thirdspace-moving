import assert from "node:assert/strict";
import test from "node:test";

import { assertPaidTaskQuote } from "../src-0811/engine/lib/model-access.mjs";

function requestBody() {
  return {
    contractVersion: "growth-paid-task-quote-request-v1",
    items: [{
      clientItemId: "shot-001",
      capability: "video.generate",
      model: "seedance/seedance-2.0-fast",
      quantity: 1,
      spec: { mode: "t2v", duration: 5, resolution: "480p", generateAudio: false },
    }],
  };
}

function responseBody(overrides = {}) {
  return {
    contractVersion: "growth-paid-task-quote-v1",
    quoteRef: "PTQ-1234567890ABCDEF",
    pricingVersion: "2026-08-16.1",
    currency: "CNY",
    items: [{ clientItemId: "shot-001" }],
    totals: { estimatedAmount: "1.86000000", requiredUnits: 93000 },
    wallet: { availableUnits: 250000, covers: true },
    allowed: true,
    reason: "READY",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    ...overrides,
  };
}

test("paid task quote uses loopback bearer and accepts a fresh covered quote", async () => {
  const originalFetch = global.fetch;
  let call;
  global.fetch = async (url, init) => {
    call = { url, init };
    return new Response(JSON.stringify(responseBody()), { status: 200 });
  };
  try {
    const value = await assertPaidTaskQuote({
      base: "http://127.0.0.1:52344/media/v1",
      key: "loopback-secret",
      body: requestBody(),
    });
    assert.equal(value.allowed, true);
    assert.equal(call.url, "http://127.0.0.1:52344/media/v1/paid-task-quotes");
    assert.equal(call.init.headers.Authorization, "Bearer loopback-secret");
  } finally {
    global.fetch = originalFetch;
  }
});

test("paid task quote blocks insufficient and expired responses before submission", async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async () => new Response(JSON.stringify(responseBody({
      wallet: { availableUnits: 92999, covers: false },
      allowed: false,
      reason: "AI_CREDIT_INSUFFICIENT",
    })), { status: 200 });
    await assert.rejects(
      () => assertPaidTaskQuote({ base: "http://127.0.0.1:1/media/v1", key: "local", body: requestBody() }),
      (error) => error?.code === "AI_CREDIT_INSUFFICIENT",
    );

    global.fetch = async () => new Response(JSON.stringify(responseBody({
      expiresAt: new Date(Date.now() + 2_000).toISOString(),
    })), { status: 200 });
    await assert.rejects(
      () => assertPaidTaskQuote({ base: "http://127.0.0.1:1/media/v1", key: "local", body: requestBody() }),
      (error) => error?.code === "PAID_TASK_QUOTE_INVALID",
    );
  } finally {
    global.fetch = originalFetch;
  }
});
