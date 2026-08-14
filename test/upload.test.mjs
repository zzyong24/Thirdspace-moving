import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { uploadLocalAsset } from "../src-0811/engine/lib/upload.mjs";

async function withUploadServer(handler, run) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

async function withTempAsset(run) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shotfun-upload-"));
  const asset = path.join(directory, "reference.png");
  await writeFile(asset, Buffer.from("not-a-real-png"));
  try {
    await run(asset);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test.beforeEach(() => {
  uploadLocalAsset._cache.clear();
  uploadLocalAsset._failures.clear();
});

test("素材只上传到固定同源端点并携带同源令牌", async () => {
  let requests = 0;
  await withUploadServer((request, response) => {
    requests += 1;
    assert.equal(request.method, "POST");
    assert.equal(request.url, "/media/upload");
    assert.equal(request.headers.authorization, "Bearer test-key");
    assert.match(request.headers["content-type"], /^multipart\/form-data;/);
    request.resume();
    response.writeHead(201, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ url: "https://cdn.example.test/reference.png" }));
  }, async (origin) => {
    await withTempAsset(async (asset) => {
      const url = await uploadLocalAsset(asset, { base: `${origin}/v1`, key: "test-key" });
      assert.equal(url, "https://cdn.example.test/reference.png");
    });
  });
  assert.equal(requests, 1);
});

test("确定性失败后熔断且不探测其他候选端点", async () => {
  let requests = 0;
  await withUploadServer((request, response) => {
    requests += 1;
    request.resume();
    response.writeHead(404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: "not found" }));
  }, async (origin) => {
    await withTempAsset(async (asset) => {
      await assert.rejects(
        uploadLocalAsset(asset, { base: `${origin}/v1`, key: "test-key" }),
        /已熔断后续上传.*HTTP 404/,
      );
      await assert.rejects(
        uploadLocalAsset(`${asset}.other`, { base: `${origin}/v1`, key: "test-key" }),
        /已熔断后续上传.*HTTP 404/,
      );
    });
  });
  assert.equal(requests, 1);
});
