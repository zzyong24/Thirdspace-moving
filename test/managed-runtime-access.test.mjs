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
    upstreamApiFormat: "openai_chat",
    requiresResponsesChatBridge: true,
    modelError: "",
    managed: true,
  });
});

test("legacy account token is ignored unless an explicit development-only fallback is enabled", () => {
  const result = resolveManagedRuntimeAccess({
    config: {},
    defaults: { baseUrl: "https://legacy.example/v1", model: "legacy-model" },
    accountToken: "legacy-account-token",
  });
  assert.equal(result.managed, false);
  assert.equal(result.apiKey, "");
  assert.equal(resolveManagedRuntimeAccess({
    config: {},
    accountToken: "development-token",
    allowDevelopmentFallback: true,
  }).apiKey, "development-token");
});

test("a plaintext renderer config key is never accepted as a runtime credential", () => {
  const result = resolveManagedRuntimeAccess({ config: { apiKey: "renderer-must-not-control-secrets" } });
  assert.equal(result.apiKey, "");
});

test("managed chat configuration keeps the signed default model and requests the local Responses-to-Chat bridge", () => {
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
  assert.equal(result.model, "minimax-m3");
  assert.equal(result.wireApi, "responses");
  assert.equal(result.upstreamApiFormat, "openai_chat");
  assert.equal(result.requiresResponsesChatBridge, true);
});

test("managed Responses configuration selects a Responses-compatible model without a bridge", () => {
  const result = resolveManagedRuntimeAccess({
    config: { model: "gpt-5.6-terra" },
    managedCredential: { token: "growth-managed-token" },
    projection: {
      connections: [{ serviceId: "omnihi-main", apiFormat: "openai_responses", baseURL: "https://api.omnihi.ai/openai" }],
      models: [
        { model: "minimax-m3", kind: "default", isDefault: true },
        { model: "gpt-5.6-terra", kind: "default", isDefault: false },
      ],
    },
  });
  assert.equal(result.model, "gpt-5.6-terra");
  assert.equal(result.upstreamApiFormat, "openai_responses");
  assert.equal(result.requiresResponsesChatBridge, false);
});
