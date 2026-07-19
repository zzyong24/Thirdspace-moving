function relayRoot(baseUrl) {
  return String(baseUrl || "").replace(/\/+$/, "").replace(/\/v1$/i, "");
}

function modelIds(body) {
  return Array.isArray(body && body.data)
    ? body.data.map((item) => String(item && (item.id || item.model_name) || "")).filter(Boolean)
    : [];
}

async function requestJson(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...(options || {}), signal: controller.signal });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return body;
  } finally {
    clearTimeout(timer);
  }
}

// 登录后，/v1/models 才是“这个客户能否调用”的事实源。
// /api/pricing 只在无令牌或账号清单暂时请求失败时作为兼容回退，避免后台已配好渠道但环境检测仍误报红色。
async function probeCloudAsrAvailability({
  baseUrl,
  apiKey,
  model = "whisper-1",
  timeoutMs = 5_000,
  fetchImpl = fetch,
} = {}) {
  const root = relayRoot(baseUrl);
  const wanted = String(model || "whisper-1");
  if (!root) return { ok: false, source: "none", model: wanted, message: "缺少中转站地址" };

  if (apiKey) {
    try {
      const accountBody = await requestJson(fetchImpl, `${root}/v1/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      }, timeoutMs);
      const available = modelIds(accountBody).includes(wanted);
      return {
        ok: available,
        source: "account",
        model: wanted,
        message: available ? "" : `当前账号不可用 ${wanted}`,
      };
    } catch {
      // 临时网络/服务端错误时再查公开目录；若账号清单明确返回但没有模型，则绝不拿价目表制造假绿。
    }
  }

  try {
    const pricingBody = await requestJson(fetchImpl, `${root}/api/pricing`, {}, timeoutMs);
    const registered = modelIds(pricingBody).includes(wanted);
    return {
      ok: registered,
      source: "pricing",
      model: wanted,
      unverified: true,
      message: registered ? "" : `中转站目录未登记 ${wanted}`,
    };
  } catch {
    return { ok: false, source: "none", model: wanted, message: "中转站模型清单暂时不可用" };
  }
}

module.exports = {
  modelIds,
  probeCloudAsrAvailability,
  relayRoot,
};
