import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import licenseModule from "../src-0811/electron/license-service.cjs";

const { createLicenseService } = licenseModule;
const NOW = Date.parse("2026-08-13T12:00:00.000Z");

function rawPublicKey(publicKey) {
  return publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
}

function signedResponse({ privateKey, url, body, status = 200 }) {
  const bytes = Buffer.from(JSON.stringify(body));
  const date = new Date(NOW).toUTCString();
  const digest = `SHA-256=${crypto.createHash("sha256").update(bytes).digest("base64")}`;
  const input = `post ${new URL(url).pathname}\n${new URL(url).host}\n${date}\n${digest}`;
  return new Response(bytes, {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "x-license-date": date,
      "x-license-digest": digest,
      "x-license-signature": crypto.sign(null, Buffer.from(input), privateKey).toString("base64"),
    },
  });
}

test("activate/status use Moving Activity identity and config ticket stays in main process", async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const calls = [];
  const statePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "moving-license-")), "license.json");
  const service = createLicenseService({
    statePath,
    productKey: "meicuo-moving",
    activityOrigin: "https://license.aitongban.cloud",
    activityPublicKeyBase64: rawPublicKey(publicKey),
    projectKey: "moving",
    appVersion: "meicuo-moving/0.8.11",
    now: () => NOW,
    getRawDeviceIdentity: () => "test-machine",
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, body });
      assert.equal(body.projectKey, "moving");
      assert.equal(body.machineId.startsWith("fz-"), true);
      assert.equal(typeof body.nonce, "string");
      assert.equal(body.nonce.length >= 16, true);
      if (url.endsWith("/api/license/activate")) {
        return signedResponse({ privateKey, url, body: {
          success: true, valid: true, isActivated: true, licenseMode: "TIME",
          expiresAt: "2027-08-13T00:00:00.000Z", graceSeconds: 86400,
          channelRef: "official", nonce: body.nonce, message: "激活成功",
        } });
      }
      if (url.endsWith("/api/license/status")) {
        return signedResponse({ privateKey, url, body: {
          success: true, valid: true, isActivated: true, licenseMode: "TIME",
          expiresAt: "2027-08-13T00:00:00.000Z", graceSeconds: 86400,
          channelRef: "official", nonce: body.nonce, message: "授权有效",
        } });
      }
      if (url.endsWith("/api/license/client-config-tickets")) {
        assert.equal(body.contractVersion, "config-access-ticket-v3");
        return signedResponse({ privateKey, url, body: {
          contractVersion: "config-access-ticket-v3",
          configAccessTicket: "secret.config.ticket",
          expiresAt: "2026-08-13T12:05:00.000Z",
          nonce: body.nonce,
        } });
      }
      throw new Error(`unexpected URL ${url}`);
    },
  });

  const activated = await service.activate("moving-code-001");
  assert.equal(activated.ok, true);
  assert.equal(activated.state.channelRef, "official");
  assert.equal(JSON.stringify(activated).includes("moving-code-001"), false);

  const diskState = JSON.parse(fs.readFileSync(statePath, "utf8"));
  assert.equal(typeof diskState.sealedCode?.ciphertext, "string");
  assert.equal("encryptedCode" in diskState, false);
  assert.equal(JSON.stringify(diskState).includes("MOVING-CODE-001"), false);

  const status = await service.checkAccess(true);
  assert.equal(status.allowed, true);
  assert.equal(status.channelRef, "official");

  const ticket = await service.requestConfigTicket();
  assert.equal(ticket.configAccessTicket, "secret.config.ticket");
  assert.deepEqual(calls.map((item) => new URL(item.url).pathname), [
    "/api/license/activate",
    "/api/license/status",
    "/api/license/client-config-tickets",
  ]);
});

test("tampered Activity response never activates or persists a code", async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const statePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "moving-license-bad-")), "license.json");
  const service = createLicenseService({
    statePath,
    productKey: "meicuo-moving",
    activityOrigin: "https://license.aitongban.cloud",
    activityPublicKeyBase64: rawPublicKey(publicKey),
    projectKey: "moving",
    now: () => NOW,
    getRawDeviceIdentity: () => "test-machine",
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      const response = signedResponse({ privateKey, url, body: { success: true, valid: true, nonce: body.nonce, channelRef: "official" } });
      response.headers.set("x-license-signature", Buffer.alloc(64).toString("base64"));
      return response;
    },
  });
  const result = await service.activate("moving-code-tampered");
  assert.equal(result.ok, false);
  const disk = fs.existsSync(statePath) ? fs.readFileSync(statePath, "utf8") : "";
  assert.equal(disk.includes("moving-code-tampered"), false);
});

test("legacy safeStorage state never decrypts on startup and asks for one reactivation", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "moving-license-legacy-"));
  const statePath = path.join(dir, "license.json");
  fs.writeFileSync(statePath, JSON.stringify({
    schemaVersion: 1,
    encryptedCode: Buffer.from("old-keychain-ciphertext").toString("base64"),
    status: "valid",
    projectKey: "moving",
  }));
  const service = createLicenseService({
    statePath,
    productKey: "meicuo-moving",
    projectKey: "moving",
    activityOrigin: "https://license.aitongban.cloud",
    activityPublicKeyBase64: Buffer.alloc(32).toString("base64"),
    getRawDeviceIdentity: () => "test-machine",
    fetchImpl: async () => { throw new Error("legacy startup must not reach the network"); },
    safeStorage: new Proxy({}, { get() { throw new Error("legacy startup must not access safeStorage"); } }),
  });
  const state = await service.checkAccess(true);
  assert.equal(state.allowed, false);
  assert.equal(state.status, "migration_required");
  assert.equal(state.note, "软件授权需要重新确认，请重新输入激活码");
  assert.equal(state.codePresent, false);
  assert.equal(JSON.parse(fs.readFileSync(statePath, "utf8")).encryptedCode.length > 0, true);
});
