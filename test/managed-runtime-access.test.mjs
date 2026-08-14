import assert from "node:assert/strict";
import test from "node:test";

import module from "../src-0811/electron/managed-runtime-access.cjs";

const { resolveManagedRuntimeAccess } = module;

test("Growth managed runtime overrides legacy account and user-provided keys", () => {
  const result = resolveManagedRuntimeAccess({
    config: { apiKey: "user-key-must-lose", baseUrl: "https://legacy.example/v1", model: "legacy-model" },
    accountToken: "account-token-must-lose",
    environmentToken: "env-token-must-lose",
    managedCredential: { token: "growth-managed-token" },
    projection: {
      connections: [{ serviceId: "omnihi-main", apiFormat: "openai_chat", baseURL: "https://api.omnihi.ai/openai" }],
      models: [{ model: "gpt-5.5", isDefault: true }],
    },
  });
  assert.deepEqual(result, {
    apiKey: "growth-managed-token",
    baseUrl: "https://api.omnihi.ai/openai",
    model: "gpt-5.5",
    wireApi: "responses",
    modelError: "",
    managed: true,
  });
});

test("legacy account token remains a compatibility fallback only when managed access is absent", () => {
  const result = resolveManagedRuntimeAccess({
    config: {},
    defaults: { baseUrl: "https://legacy.example/v1", model: "legacy-model" },
    accountToken: "legacy-account-token",
  });
  assert.equal(result.managed, false);
  assert.equal(result.apiKey, "legacy-account-token");
});

test("Codex runtime skips a chat-completions-only default and selects a Responses-compatible model", () => {
  const result = resolveManagedRuntimeAccess({
    config: { model: "MiniMax-M3" },
    managedCredential: { token: "growth-managed-token" },
    projection: {
      connections: [{ serviceId: "omnihi-main", apiFormat: "openai_chat", baseURL: "https://api.omnihi.ai/openai" }],
      models: [
        { model: "minimax-m3", kind: "default", isDefault: true },
        { model: "openai/gpt-image-2-text-to-image", kind: "image.generate", isDefault: true },
        { model: "gpt-5.6-terra", kind: "default", isDefault: false },
      ],
    },
  });
  assert.equal(result.model, "gpt-5.6-terra");
  assert.equal(result.wireApi, "responses");
});
