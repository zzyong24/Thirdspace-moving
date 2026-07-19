// 中转站模型目录的纯逻辑：以带客户令牌的 /v1/models 为“可用性”事实源，
// /api/pricing 只补充价格、标签与接口类型。模型 ID 始终原样保留，不做大小写或别名转换。
const { createHash } = require("node:crypto");

function stringList(value) {
  return Array.isArray(value) ? value.filter(Boolean).map(String) : [];
}

// 旧静态白名单保留给离线推荐与回归测试；在线选择不再被它限制。
// gen-video 会按作者原版模型家族规则动态建立能力表，并在付费前校验时长与参考素材。
const CLIENT_VIDEO_MODEL_IDS = new Set([
  "sdvip720p",
  "SD2.0-720p-fast",
  "seedance_2_720p",
  "seedance_2_fast_720p",
  "seedance_2_480p",
  "seedance_2_fast_480p",
  "kling_3_omni",
]);

function relayCatalogCacheKey(base, userId, apiKey) {
  const token = String(apiKey || "");
  const tokenHash = token ? createHash("sha256").update(token).digest("hex").slice(0, 16) : "anonymous";
  const identity = userId !== undefined && userId !== null ? `user:${userId}` : "token";
  return `${String(base || "").replace(/\/+$/, "")}|${identity}|${tokenHash}`;
}

function classifyRelayModel(name, tags, endpointTypes) {
  const n = String(name || "").toLowerCase().replace(/_/g, " ");
  const t = String(tags || "").toLowerCase();
  const eps = stringList(endpointTypes).map((item) => item.toLowerCase());
  const explicitVideo = eps.some((item) => item.includes("video")) || /视频生成|video-generation|(^|,)video(,|$)/.test(t);
  if (explicitVideo) return "video";
  const explicitImage = /图片|绘画|图片生成|图片编辑|(^|,)image(,|$)/.test(t) || /(?:^|[- .])image$/.test(n);
  if (explicitImage) return "image";
  const video = /^gemini[ .-]omni$/.test(n)
    || /\b(video|seedance|sd2|sora|kling|veo|wan|hailuo|runway|luma|vidu|viduq|happyhorse|omnihuman|pixverse|pika|cogvideo|mochi|ltx|framepack|hunyuanvideo)(?=[ .\d-]|\b)/.test(n)
    || /(^|[- .])(t2v|i2v|r2v|v2v)([- .]|$)/.test(n)
    || /(^|[- .])(gz-sd|sdvip|sdquan|doubaofast|quanneng|b-quannengship|sd-933|omni-fast)([- .\d]|$)/.test(n);
  if (video) return "video";
  if (/语音|转写|音乐生成/.test(t) || /(^|,)audio(,|$)|(^|,)tts(,|$)|(^|,)music(,|$)/.test(t)
    || eps.some((item) => /audio|speech|tts/.test(item))
    || /\b(audio|speech|tts|voice|whisper|asr|transcribe|music|sound|minimax-speech)\b/.test(n)) return "audio";
  if (eps.some((item) => item.includes("image"))
    || /\b(image|gpt-image|dall-e|dalle|flux|stable|sdxl|sd3|midjourney|mj|seedream|seededit|qwen-image|kontext|recraft|ideogram|hidream|kolors|wanx|cogview|nano|banana|imagen)\b/.test(n)) return "image";
  return "chat";
}

function relayPriceLabel(model) {
  if (!model) return "价格未知";
  const tags = String(model.tags || "");
  const endpoints = stringList(model.supported_endpoint_types);
  const isVideo = endpoints.includes("openai-video");
  const name = String(model.model_name || "");
  const knownPerCallVideo = /^(wan_2_6|vidu_q3(?:_pro)?|sora_2|omnihuman_1_5)$/i.test(name);
  const rawPrice = model.model_price;
  const hasPrice = rawPrice !== undefined && rawPrice !== null && rawPrice !== "" && Number.isFinite(Number(rawPrice));
  if (/按秒计费/.test(tags) || (isVideo && !/按次计费|按条计费/.test(tags) && !knownPerCallVideo)) {
    return hasPrice ? `¥${rawPrice}/秒` : "价格未知";
  }
  if (/按次计费|按条计费|per-request/.test(tags) || knownPerCallVideo || model.quota_type === 1) {
    return hasPrice ? `¥${rawPrice}/次` : "价格未知";
  }
  if (model.model_ratio !== undefined && model.model_ratio !== null && model.model_ratio !== "") return `按量·${model.model_ratio}x`;
  return hasPrice && Number(rawPrice) > 0 ? `¥${rawPrice}` : "按量";
}

function mergeRelayModels(pricingRows, visibleRows) {
  const pricing = Array.isArray(pricingRows) ? pricingRows : [];
  const visibilityVerified = Array.isArray(visibleRows);
  const visible = visibilityVerified ? visibleRows : [];
  const pricingByName = new Map();
  const visibleByName = new Map();

  for (const item of pricing) {
    const name = String(item && item.model_name || "");
    if (name) pricingByName.set(name, item);
  }
  for (const item of visible) {
    const name = String(item && item.id || "");
    if (name) visibleByName.set(name, item);
  }

  const names = new Set([...pricingByName.keys(), ...visibleByName.keys()]);
  return [...names].map((name) => {
    const price = pricingByName.get(name) || null;
    const account = visibleByName.get(name) || null;
    const endpointTypes = [...new Set([
      ...stringList(price && price.supported_endpoint_types),
      ...stringList(account && account.supported_endpoint_types),
    ])];
    const tags = String(price && price.tags || "");
    const accountVisible = visibilityVerified ? visibleByName.has(name) : null;
    const kind = classifyRelayModel(name, tags, endpointTypes);
    // 官网客户端契约：文本→chat/responses、图片→images/generations、视频→videos。
    // pricing 中仍有一些视频模型只标 openai；业务类型已由标签/模型族确认，允许交给统一视频提交器。
    const clientCompatible = kind === "chat" || kind === "image" || kind === "video";
    const endpointPath = kind === "video" ? "/v1/videos" : kind === "image" ? "/v1/images/generations" : kind === "chat" ? "/v1/chat/completions" : "";
    return {
      name,
      kind,
      priceLabel: relayPriceLabel(price),
      endpointTypes,
      accountVisible,
      selectable: accountVisible === true && clientCompatible,
      clientCompatible,
      endpointPath,
      inPricing: !!price,
      tags,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

async function requestJson(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...(options || {}), signal: controller.signal });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = body && (body.message || (body.error && body.error.message));
      throw new Error(`${url} 返回 HTTP ${response.status}${message ? `：${message}` : ""}`);
    }
    return body;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRelayModelCatalog({ base, apiKey, timeoutMs = 10_000, fetchImpl = fetch } = {}) {
  const root = String(base || "").replace(/\/+$/, "").replace(/\/v1$/i, "");
  if (!root) throw new Error("缺少中转站地址");

  const pricingPromise = requestJson(fetchImpl, `${root}/api/pricing`, {}, timeoutMs);
  const visiblePromise = apiKey
    ? requestJson(fetchImpl, `${root}/v1/models`, { headers: { Authorization: `Bearer ${apiKey}` } }, timeoutMs)
    : null;
  const [pricingResult, visibleResult] = await Promise.all([
    pricingPromise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error })),
    visiblePromise
      ? visiblePromise.then((value) => ({ ok: true, value }), (error) => ({ ok: false, error }))
      : Promise.resolve({ ok: false, skipped: true }),
  ]);

  if (!pricingResult.ok && !visibleResult.ok) {
    const errors = [pricingResult.error, visibleResult.error].filter(Boolean).map((error) => error.message).join("；");
    throw new Error(errors || "中转站模型清单不可用");
  }

  const pricingRows = pricingResult.ok && Array.isArray(pricingResult.value && pricingResult.value.data)
    ? pricingResult.value.data : [];
  const visibleRows = visibleResult.ok && Array.isArray(visibleResult.value && visibleResult.value.data)
    ? visibleResult.value.data : null;
  const models = mergeRelayModels(pricingRows, visibleRows);
  const warnings = [];
  if (!pricingResult.ok) warnings.push("价格表暂时不可用，部分模型显示价格未知");
  if (apiKey && !visibleResult.ok) warnings.push("账号可用模型清单暂时不可用，已停止提供未确认的选择");
  if (!apiKey) warnings.push("未登录，无法确认当前账号可用模型");

  return {
    models,
    visibilityVerified: !!visibleResult.ok,
    pricingAvailable: !!pricingResult.ok,
    catalogCount: pricingRows.length,
    visibleCount: visibleRows ? visibleRows.length : 0,
    warning: warnings.join("；"),
  };
}

module.exports = {
  classifyRelayModel,
  relayPriceLabel,
  mergeRelayModels,
  fetchRelayModelCatalog,
  CLIENT_VIDEO_MODEL_IDS,
  relayCatalogCacheKey,
};
