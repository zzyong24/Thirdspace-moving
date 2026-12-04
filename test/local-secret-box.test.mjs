import assert from "node:assert/strict";
import test from "node:test";

import secretBoxModule from "../src-0811/electron/local-secret-box.cjs";

const { openSecret, sealSecret } = secretBoxModule;

const context = {
  deviceMaterial: "test-device-material",
  deviceId: "fz-test-device",
  productKey: "meicuo-moving",
  projectKey: "moving",
};

test("device-bound secret box encrypts without plaintext and round-trips in the same product/device", () => {
  const sealed = sealSecret("MOVING-CODE-001", context);
  assert.equal(JSON.stringify(sealed).includes("MOVING-CODE-001"), false);
  assert.equal(sealed.schemaVersion, 1);
  assert.equal(openSecret(sealed, context), "MOVING-CODE-001");
});

test("device-bound secret box rejects tampering, another device and another product", () => {
  const sealed = sealSecret("MOVING-CODE-001", context);
  assert.throws(() => openSecret({ ...sealed, ciphertext: `${sealed.ciphertext.slice(0, -2)}AA` }, context));
  assert.throws(() => openSecret(sealed, { ...context, deviceMaterial: "another-device", deviceId: "fz-another" }));
  assert.throws(() => openSecret(sealed, { ...context, productKey: "creatoros" }));
});
