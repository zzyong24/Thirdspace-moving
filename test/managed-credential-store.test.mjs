import assert from "node:assert/strict";
import test from "node:test";

import module from "../src-0811/electron/managed-credential-store.cjs";

const { createManagedCredentialStore } = module;

test("managed credential stays only in the current main-process store instance", () => {
  const store = createManagedCredentialStore();
  const projection = store.save("omnihi-main", { token: "sk-secret-managed", tokenPrefix: "sk-sec" });
  assert.deepEqual(projection, { serviceId: "omnihi-main", managed: true });
  assert.deepEqual(store.load("omnihi-main"), { serviceId: "omnihi-main", token: "sk-secret-managed", type: "api_key" });
  assert.equal(createManagedCredentialStore().load("omnihi-main"), null);
  store.clear();
  assert.equal(store.load("omnihi-main"), null);
});
