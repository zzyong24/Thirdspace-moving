import { classifyRelayModelKind } from "./relay-media-profile.mjs";
import { isOmniHiMediaBase } from "./omnihi-video.mjs";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function pricingUrl(base) {
  const raw = String(base || "").replace(/\/+$/, "");
  try {
    const u = new URL(raw);
    return `${u.origin}/api/pricing`;
  } catch {
    return raw.replace(/\/v1$/i, "") + "/api/pricing";
  }
}

export async function fetchRelayPricing({ base, timeoutMs = 10_000 } = {}) {
  if (!base) throw new Error("实时价格预检缺少 base");
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const response = await fetch(pricingUrl(base), { signal: ac.signal });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(`实时价格预检失败:HTTP ${response.status}`);
      error.retryable = response.status >= 500 || response.status === 429;
      throw error;
    }
    if (!Array.isArray(body?.data)) throw new Error("实时价格预检失败:/api/pricing 未返回模型清单");
    return body.data;
  } finally {
    clearTimeout(timer);
  }
}

// 付费媒体请求提交前的零费用门禁。只在 /v1/models 明确认得该模型时才继续，
// 防止静态目录过期后反复撞 model_not_found、让用户误以为“模型正在生成”。
export async function assertModelAccessible({ base, key, model, timeoutMs = 10_000, attempts = 2 }) {
  if (!base || !key || !model) throw new Error("模型预检缺少 base/key/model");
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const response = await fetch(`${String(base).replace(/\/+$/, "")}/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: ac.signal,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = body?.error?.message || body?.message || `HTTP ${response.status}`;
        const error = new Error(`模型预检失败:${message}`);
        error.retryable = response.status >= 500 || response.status === 429;
        throw error;
      }
      const models = Array.isArray(body?.data) ? body.data : [];
      const item = models.find((entry) => String(entry?.id || "") === model);
      if (!item) {
        const error = new Error(`模型 ${model} 不在当前账号 /v1/models 可用清单中,已在付费提交前停止`);
        error.retryable = false;
        throw error;
      }
      return { item, models };
    } catch (error) {
      lastError = error;
      // 明确的权限/参数/模型错误无需重试；网络抖动、限流、服务端故障才短退避再查一次。
      if (error?.retryable === false) throw error;
      if (attempt < attempts) await delay(250 * attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("模型预检失败");
}

// 视频零费用预检：账号可见性 + 业务类型必须同时满足。
// 梵子官网的客户端契约已把视频统一到 /v1/videos；部分渠道在 pricing 中仍标 openai，
// 那是上游兼容标签，不能据此把 Hailuo / Wan / KL Seedance 等真实视频模型拦掉。
export async function assertVideoModelAccessible({ base, key, model, timeoutMs = 10_000, apiFormat = "" } = {}) {
  const omniHiMedia = isOmniHiMediaBase(base, apiFormat);
  const [pricing, access] = await Promise.all([
    omniHiMedia ? Promise.resolve([]) : fetchRelayPricing({ base, timeoutMs }),
    assertModelAccessible({ base, key, model, timeoutMs, attempts: 2 }),
  ]);
  const priceItem = pricing.find((entry) => String(entry?.model_name || "") === model) || null;
  const item = priceItem || access?.item || null;
  const endpoints = Array.isArray(item?.supported_endpoint_types) ? item.supported_endpoint_types.map(String) : [];
  const tags = String(priceItem?.tags || item?.tags || "");
  if (classifyRelayModelKind(model, tags, endpoints) !== "video") {
    const error = new Error(`模型 ${model} 在当前账号可见，但没有被识别为视频模型，已在付费提交前停止`);
    error.retryable = false;
    error.code = "VIDEO_MODEL_KIND_MISMATCH";
    throw error;
  }
  return { pricing, item, access };
}

export async function assertPaidTaskQuote({ base, key, body, timeoutMs = 10_000 } = {}) {
  if (!base || !key || !body) throw new Error("付费预检所需信息不完整");
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const response = await fetch(`${String(base).replace(/\/+$/, "")}/paid-task-quotes`, {
      method: "POST",
      signal: ac.signal,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = String(value?.error?.message || "付费预检暂时不可用");
      const error = new Error(message);
      error.code = String(value?.error?.code || "PAID_TASK_QUOTE_UNAVAILABLE");
      error.retryable = response.status >= 500 || response.status === 429;
      throw error;
    }
    const expiresAt = Date.parse(String(value?.expiresAt || ""));
    const amount = /^\d+\.\d{8}$/;
    if (
      value?.contractVersion !== "growth-paid-task-quote-v1" ||
      !/^PTQ-[A-Z0-9]{16,64}$/.test(String(value?.quoteRef || "")) ||
      value?.currency !== "CNY" || !Array.isArray(value?.items) ||
      value.items.length !== body.items.length ||
      !amount.test(String(value?.totals?.estimatedAmount || "")) ||
      !Number.isSafeInteger(value?.totals?.requiredUnits) || value.totals.requiredUnits < 0 ||
      !Number.isSafeInteger(value?.wallet?.availableUnits) || value.wallet.availableUnits < 0 ||
      typeof value?.wallet?.covers !== "boolean" ||
      value?.allowed !== value.wallet.covers ||
      value?.reason !== (value.allowed ? "READY" : "AI_CREDIT_INSUFFICIENT") ||
      !Number.isFinite(expiresAt) || expiresAt - Date.now() < 5_000
    ) {
      const error = new Error("付费预检响应无法验证，请稍后重试");
      error.code = "PAID_TASK_QUOTE_INVALID";
      error.retryable = false;
      throw error;
    }
    for (let index = 0; index < value.items.length; index++) {
      if (value.items[index]?.clientItemId !== body.items[index]?.clientItemId) {
        const error = new Error("付费预检响应与当前任务不一致，请稍后重试");
        error.code = "PAID_TASK_QUOTE_INVALID";
        error.retryable = false;
        throw error;
      }
    }
    if (!value.allowed) {
      const error = new Error(`当前 AI 额度不足：本次预计需要 ${value.totals.requiredUnits.toLocaleString("zh-CN")}，当前可用 ${value.wallet.availableUnits.toLocaleString("zh-CN")}`);
      error.code = "AI_CREDIT_INSUFFICIENT";
      error.retryable = false;
      throw error;
    }
    return value;
  } finally {
    clearTimeout(timer);
  }
}

export function createTimeoutSignal(timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return { controller, clear: () => clearTimeout(timer) };
}
