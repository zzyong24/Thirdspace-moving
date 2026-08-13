import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import module from "../src-0811/electron/managed-credential-store.cjs";

const { createManagedCredentialStore } = module;

test("managed credential is encrypted at rest and only main-process load returns token", () => {
  const filePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "moving-managed-key-")), "credential.json");
  const safeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(`sealed:${value}`),
    decryptString: (value) => value.toString().replace(/^sealed:/, ""),
  };
  const store = createManagedCredentialStore({ filePath, safeStorage });
  const projection = store.save("omnihi-main", { token: "sk-secret-managed", tokenPrefix: "sk-sec" });
  assert.deepEqual(projection, { serviceId: "omnihi-main", managed: true, tokenPrefix: "sk-sec" });
  assert.equal(fs.readFileSync(filePath, "utf8").includes("sk-secret-managed"), false);
  assert.deepEqual(store.load("omnihi-main"), { serviceId: "omnihi-main", token: "sk-secret-managed", type: "api_key" });
  store.clear();
  assert.equal(fs.existsSync(filePath), false);
});
