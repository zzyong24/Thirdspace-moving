const crypto = require("node:crypto");
const MODEL_ROUTE_MESSAGE = "当前文字模型与会话接口不兼容。请重试，软件会改用支持智能创作会话的模型；本次失败未生成内容。";
const CREDIT_INSUFFICIENT_MESSAGE = "当前 AI 额度不足，模型没有开始生成，本次不会重复扣费。请先充值后重试。";
const UPSTREAM_UNAVAILABLE_MESSAGE = "文字模型服务暂时无法完成请求，请稍后重试。本次失败未生成内容。";

function createTextReferenceId(now = new Date()) {
  const day = now.toISOString().slice(0, 10).replace(/-/g, "");
  return `TXT-${day}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function containsModelRouteMismatch(value) {
  if (typeof value === "string") {
    if (/model_endpoint_mismatch|does not support the Responses API|use POST \/openai\/chat\/completions/i.test(value)) return true;
    try { return containsModelRouteMismatch(JSON.parse(value)); } catch { return false; }
  }
  if (Array.isArray(value)) return value.some(containsModelRouteMismatch);
  if (!isRecord(value)) return false;
  return Object.values(value).some(containsModelRouteMismatch);
}

function presentCodexEvent(event, options = {}) {
  if (!isRecord(event)) return event;
  const modelMismatch = containsModelRouteMismatch(event);
  const creditInsufficient = /(?:status\s*)?402\b|payment required|API\s*预算不足|额度不足|余额不足/i.test(JSON.stringify(event));
  const upstreamUnavailable = /upstream_error|upstream_unavailable|unexpected status 400|服务暂时无法完成请求/i.test(JSON.stringify(event));
  if (!modelMismatch && !creditInsufficient && !upstreamUnavailable) return event;
  const baseMessage = modelMismatch
    ? MODEL_ROUTE_MESSAGE
    : (creditInsufficient ? CREDIT_INSUFFICIENT_MESSAGE : UPSTREAM_UNAVAILABLE_MESSAGE);
  const referenceId = String(options.referenceId || createTextReferenceId());
  const message = `${baseMessage}参考编号：${referenceId}`;
  const params = isRecord(event.params) ? { ...event.params } : {};
  params.error = {
    code: modelMismatch ? "MODEL_ROUTE_MISMATCH" : (creditInsufficient ? "AI_CREDIT_INSUFFICIENT" : "TEXT_UPSTREAM_UNAVAILABLE"),
    message,
    referenceId,
    retryable: !creditInsufficient,
  };
  params.message = message;
  params.text = message;
  return { ...event, params };
}

module.exports = {
  CREDIT_INSUFFICIENT_MESSAGE,
  MODEL_ROUTE_MESSAGE,
  UPSTREAM_UNAVAILABLE_MESSAGE,
  containsModelRouteMismatch,
  createTextReferenceId,
  presentCodexEvent,
};
