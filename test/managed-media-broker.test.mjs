import assert from "node:assert/strict";
import test from "node:test";

import module from "../src-0811/electron/managed-media-broker.cjs";

const { createManagedMediaBroker, resolveManagedMediaRoute } = module;

function projection() {
  return {
    models: [{ model: "seedance/seedance-2.0-fast", kind: "video.generate", connectionId: "relay-video" }],
    connections: [{ id: "relay-video", serviceId: "omnihi-main", apiFormat: "omnihi_media", baseURL: "https://api.omnihi.ai/media/v1" }],
  };
}

test("signed projection resolves only the configured OmniHi video route", () => {
  assert.deepEqual(resolveManagedMediaRoute(projection(), "seedance/seedance-2.0-fast"), {
    model: "seedance/seedance-2.0-fast",
    connectionId: "relay-video",
    serviceId: "omnihi-main",
    apiFormat: "omnihi_media",
    baseURL: "https://api.omnihi.ai/media/v1",
  });
  assert.equal(resolveManagedMediaRoute(projection(), "unlisted-model"), null);
  assert.equal(resolveManagedMediaRoute({ ...projection(), connections: [{ ...projection().connections[0], baseURL: "http://api.omnihi.ai/media/v1" }] }, "seedance/seedance-2.0-fast"), null);
});

test("broker authenticates loopback calls and forwards only allowlisted video routes", async (t) => {
  const calls = [];
  const quoteCalls = [];
  const broker = createManagedMediaBroker({
    upstreamBaseUrl: "https://api.omnihi.ai/media/v1",
    upstreamToken: "upstream-secret",
    authToken: "local-secret",
    quotePaidTasks: async (body) => {
      quoteCalls.push(body);
      return {
        contractVersion: "growth-paid-task-quote-v1",
        quoteRef: "PTQ-1234567890ABCDEF",
        pricingVersion: "2026-08-16.1",
        currency: "CNY",
        items: [],
        totals: { estimatedAmount: "1.86000000", requiredUnits: 93000 },
        wallet: { availableUnits: 250000, covers: true },
        allowed: true,
        reason: "READY",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      };
    },
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method, authorization: init.headers.Authorization, body: init.body || "" });
      if (url.endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "seedance/seedance-2.0-fast", tags: "video" }] }), { status: 200, headers: { "Content-Type": "application/json" } });
      if (url.endsWith("/videos/generations")) return new Response(JSON.stringify({ id: "job_123", credential: { token: "must-not-leak" } }), { status: 201, headers: { "Content-Type": "application/json" } });
      return new Response(JSON.stringify({ id: "job_123", status: "completed", output: { video_url: "https://cdn.example/video.mp4" } }), { status: 200, headers: { "Content-Type": "application/json" } });
    },
  });
  const access = await broker.start();
  t.after(() => broker.stop());
  assert.match(access.baseUrl, /^http:\/\/127\.0\.0\.1:\d+\/media\/v1$/);

  const headers = { Authorization: "Bearer local-secret" };
  const models = await fetch(`${access.baseUrl}/models`, { headers });
  assert.equal(models.status, 200);
  const submit = await fetch(`${access.baseUrl}/videos/generations`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "seedance/seedance-2.0-fast", input: { prompt: "test" }, parameters: {} }),
  });
  assert.equal(submit.status, 201);
  assert.equal((await submit.json()).credential, "[redacted]");
  const job = await fetch(`${access.baseUrl}/jobs/job_123`, { headers });
  assert.equal(job.status, 200);
  const quoteBody = { contractVersion: "growth-paid-task-quote-request-v1", items: [] };
  const quote = await fetch(`${access.baseUrl}/paid-task-quotes`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(quoteBody),
  });
  assert.equal(quote.status, 200);
  assert.equal((await quote.json()).quoteRef, "PTQ-1234567890ABCDEF");
  assert.deepEqual(quoteCalls, [quoteBody]);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((item) => item.url), [
    "https://api.omnihi.ai/media/v1/models",
    "https://api.omnihi.ai/media/v1/videos/generations",
    "https://api.omnihi.ai/media/v1/jobs/job_123",
  ]);
  assert.ok(calls.every((item) => item.authorization === "Bearer upstream-secret"));

  assert.equal((await fetch(`${access.baseUrl}/models`)).status, 401);
  assert.equal((await fetch(`${access.baseUrl}/models`, { headers: { ...headers, Origin: "https://evil.example" } })).status, 401);
  assert.equal((await fetch(`${access.baseUrl}/unknown`, { headers })).status, 404);
  assert.equal((await fetch(`${access.baseUrl}/jobs/%2e%2e`, { headers })).status, 404);
  assert.equal(calls.length, 3);
});
