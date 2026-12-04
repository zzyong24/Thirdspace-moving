import assert from "node:assert/strict";
import test from "node:test";

import module from "../src-0811/electron/codex-error-presentation.cjs";

const { presentCodexEvent } = module;

test("model endpoint mismatch is presented without raw gateway JSON", () => {
  const event = presentCodexEvent({
    method: "turn/failed",
    params: {
      error: {
        message: '{"error":{"code":"model_endpoint_mismatch","message":"Model minimax-m3 does not support the Responses API. Use POST /openai/chat/completions."}}',
      },
    },
  });
  assert.match(event.params.error.message, /当前文字模型与会话接口不兼容/);
  assert.match(event.params.error.message, /本次失败未生成内容/);
  assert.doesNotMatch(event.params.error.message, /chat\/completions|\{"error"/);
});

test("provider 402 is presented as a clear recharge action without endpoint details", () => {
  const event = presentCodexEvent({
    method: "error",
    params: { message: "unexpected status 402 Payment Required: API 预算不足, url: https://api.omnihi.ai/openai/responses" },
  });
  assert.match(event.params.error.message, /当前 AI 额度不足/);
  assert.match(event.params.error.message, /请先充值后重试/);
  assert.equal(event.params.error.retryable, false);
  assert.doesNotMatch(event.params.error.message, /https:\/\/|unexpected status/);
});

test("generic upstream 400 is presented without raw gateway JSON", () => {
  const event = presentCodexEvent({
    method: "turn/failed",
    params: { message: '{"error":{"code":"upstream_error","upstream_status":400,"message":"internal route"}}' },
  }, { referenceId: "TXT-20260815-AB12CD34" });
  assert.match(event.params.error.message, /文字模型服务暂时无法完成请求/);
  assert.match(event.params.error.message, /本次失败未生成内容/);
  assert.match(event.params.error.message, /TXT-20260815-AB12CD34/);
  assert.equal(event.params.error.referenceId, "TXT-20260815-AB12CD34");
  assert.equal(event.params.error.category, undefined);
  assert.doesNotMatch(event.params.error.message, /upstream|\{"error"/i);
  assert.doesNotMatch(event.params.error.message, /TEXT_SERVICE_UNAVAILABLE/);
});
