import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import module from "../src-0811/electron/update-service.cjs";

const { canonicalJson, launchUpdateInstaller, normalizeUpdateManifest } = module;

function signedManifest(patch = {}) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const semantic = {
    schemaVersion: 1,
    product: "meicuo-moving",
    channel: "stable",
    version: "1.0.1",
    publishedAt: "2026-08-14T00:00:00.000Z",
    notes: "安全更新",
    mandatory: false,
    artifacts: {
      "darwin-arm64": {
        url: "https://github.com/zzyong24/Thirdspace-moving/releases/download/v1.0.1/Meicuo-Moving-1.0.1-arm64.dmg",
        sha256: "A".repeat(64),
        size: 123,
        kind: "dmg",
      },
      "win32-x64": {
        url: "https://github.com/zzyong24/Thirdspace-moving/releases/download/v1.0.1/Meicuo-Moving-Setup-1.0.1.exe",
        sha256: "B".repeat(64),
        size: 456,
        kind: "nsis",
      },
    },
    ...patch,
  };
  const value = crypto.sign(null, Buffer.from(canonicalJson(semantic)), privateKey).toString("base64");
  return {
    raw: { ...semantic, signature: { algorithm: "Ed25519", keyId: "test", value } },
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }),
  };
}

test("signed manifest selects the exact current platform artifact", () => {
  const { raw, publicKeyPem } = signedManifest();
  const result = normalizeUpdateManifest(
    raw,
    "https://github.com/zzyong24/Thirdspace-moving/releases/latest/download/latest.json",
    "1.0.0",
    { publicKeyPem, platformKey: "darwin-arm64" },
  );
  assert.equal(result.hasUpdate, true);
  assert.equal(result.platformKey, "darwin-arm64");
  assert.match(result.url, /\.dmg$/);
});

test("tampered or foreign manifests fail closed", () => {
  const { raw, publicKeyPem } = signedManifest();
  raw.version = "9.9.9";
  assert.throws(() => normalizeUpdateManifest(
    raw,
    "https://github.com/zzyong24/Thirdspace-moving/releases/latest/download/latest.json",
    "1.0.0",
    { publicKeyPem, platformKey: "win32-x64" },
  ), /签名校验失败/);
  assert.throws(() => normalizeUpdateManifest(
    raw,
    "https://example.com/latest.json",
    "1.0.0",
    { publicKeyPem, platformKey: "win32-x64" },
  ), /GitHub Release/);
});

test("installer launch behavior is platform-specific and honest", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "moving-update-test-"));
  const dmg = path.join(dir, "Moving.dmg");
  fs.writeFileSync(dmg, "test");
  let call;
  const result = launchUpdateInstaller(dmg, {
    platform: "darwin",
    spawnImpl: (command, args) => { call = { command, args }; return { unref() {} }; },
  });
  assert.equal(result.shouldQuit, false);
  assert.equal(call.command, "/usr/bin/open");
  assert.deepEqual(call.args, [dmg]);
  fs.rmSync(dir, { recursive: true, force: true });
});
