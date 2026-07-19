// 模型注册表 + 自动选型(能力 P0 #2/#3 · 对应 ShotFun shotfun-core/task-registry.js + task-selector.js)。
// 离线能力事实源 + 价格兜底:每模型的能力标志、场景推荐分和最近一次已知价格。
// 联网时价格必须由 /api/pricing 覆盖，避免渠道调价后继续显示旧值。
//
// 价来源:fanziai /api/pricing(2026-07-14 带 cookie 实拉)+ 真机实测。积分 1:1 人民币(quota_per_unit=500000)。
// caps 字段:v2v(视频参考)/refImages/refVideos/refAudio(参考上限)/audioOutput(音画同出)/
//           faceStable(不卡脸·适合换脸)/maxDurationSec/integerSecondsOnly/resolutions。
import { KNOWN_BAD_MODEL_IDS } from "../catalog.mjs";
import { classifyRelayModelKind, createDynamicVideoEntry } from "./relay-media-profile.mjs";

// billing: 'per_second' 用 pricePerSecond;'per_call' 用 pricePerCall。
// videoRefMultiplier: 用视频参考(v2v)时价格倍率(SD2.0 明写参考视频 1.5x)。
export const REGISTRY = {
  // ===== 视频(转绘/短剧主战场,价目最关键) =====
  "sdvip720p": {
    kind: "video", billing: "per_second", endpointType: "openai-video", displayName: "炳火 sdvip 720p",
    pricePerSecond: 0.66, videoRefMultiplier: 1.5,
    caps: { v2v: true, refImages: 9, refVideos: 3, refAudio: 3, audioOutput: true, faceStable: true, minDurationSec: 5, maxDurationSec: 15, integerSecondsOnly: true, resolutions: ["720p"] },
    recommend: { redraw: 96, drama: 84, koubo: 70, ecommerce: 78 },
  },
  "SD2.0-720p-fast": {
    kind: "video", billing: "per_second", endpointType: "openai-video", displayName: "炳火 SD2.0 720p Fast",
    pricePerSecond: 0.858, videoRefMultiplier: 1.5,
    caps: { v2v: true, refImages: 9, refVideos: 3, refAudio: 3, audioOutput: true, faceStable: true, minDurationSec: 5, maxDurationSec: 15, integerSecondsOnly: true, resolutions: ["720p"] },
    recommend: { redraw: 95, drama: 82, koubo: 70, ecommerce: 78 },
  },
  "doubao-seedance-1-5-pro_720p": {
    // 2026-07-17 实时清单只声明 openai，不是当前 gen-video 使用的 openai-video 入口。
    kind: "video", billing: "per_second", endpointType: "openai", displayName: "豆包 Seedance 1.5 Pro 720p",
    pricePerSecond: 0.692, videoRefMultiplier: 1.5,
    caps: { v2v: false, refImages: 4, refVideos: 0, refAudio: 0, audioOutput: true, faceStable: true, minDurationSec: 5, maxDurationSec: 15, integerSecondsOnly: true, resolutions: ["720p"] },
    recommend: { redraw: 60, drama: 85, koubo: 72, ecommerce: 80 },
  },
  "seedance_2_720p": {
    kind: "video", billing: "per_second", endpointType: "openai-video", displayName: "Seedance 2 720P",
    pricePerSecond: 1.15, videoRefMultiplier: 1.5,
    caps: { v2v: true, refImages: 9, refVideos: 3, refAudio: 3, audioOutput: true, faceStable: false, minDurationSec: 5, maxDurationSec: 15, integerSecondsOnly: true, resolutions: ["720p"] },
    recommend: { redraw: 78, drama: 80, koubo: 65, ecommerce: 72 },
  },
  "seedance_2_fast_720p": {
    kind: "video", billing: "per_second", endpointType: "openai-video", displayName: "Seedance 2 Fast 720P",
    pricePerSecond: 0.9, videoRefMultiplier: 1.5,
    caps: { v2v: true, refImages: 9, refVideos: 3, refAudio: 3, audioOutput: true, faceStable: false, minDurationSec: 5, maxDurationSec: 15, integerSecondsOnly: true, resolutions: ["720p"] },
    recommend: { redraw: 72, drama: 76, koubo: 62, ecommerce: 72 },
  },
  "seedance_2_480p": {
    kind: "video", billing: "per_second", endpointType: "openai-video", displayName: "Seedance 2 480P",
    pricePerSecond: 0.65, videoRefMultiplier: 1.5,
    caps: { v2v: true, refImages: 9, refVideos: 3, refAudio: 3, audioOutput: true, faceStable: false, minDurationSec: 5, maxDurationSec: 15, integerSecondsOnly: true, resolutions: ["480p"] },
    recommend: { redraw: 70, drama: 72, koubo: 58, ecommerce: 68 },
  },
  "seedance_2_fast_480p": {
    kind: "video", billing: "per_second", endpointType: "openai-video", displayName: "Seedance 2 Fast 480P",
    pricePerSecond: 0.55, videoRefMultiplier: 1.5,
    caps: { v2v: true, refImages: 9, refVideos: 3, refAudio: 3, audioOutput: true, faceStable: false, minDurationSec: 5, maxDurationSec: 15, integerSecondsOnly: true, resolutions: ["480p"] },
    recommend: { redraw: 68, drama: 70, koubo: 56, ecommerce: 66 },
  },
  "kling_3_omni": {
    kind: "video", billing: "per_second", endpointType: "openai-video", displayName: "Kling 3 Omni",
    pricePerSecond: 0.4, videoRefMultiplier: 1.5,
    caps: { v2v: false, refImages: 4, refVideos: 0, refAudio: 1, audioOutput: true, faceStable: true, minDurationSec: 5, maxDurationSec: 10, integerSecondsOnly: true, resolutions: ["720p"] },
    recommend: { redraw: 45, drama: 70, koubo: 68, ecommerce: 75 },
  },
  "omnihuman_1_5": {
    kind: "video", billing: "per_call", endpointType: "openai-video", displayName: "OmniHuman 数字人 1.5",
    clientEnabled: true, // gen-video 已接人物图 + 驱动音频双闸及 reference_audios/audio_url
    pricePerCall: 2.0, videoRefMultiplier: 1,
    caps: { v2v: false, refImages: 1, refVideos: 0, refAudio: 1, audioOutput: true, faceStable: true, lipSync: true, requiresImage: true, requiresAudio: true, minDurationSec: 5, maxDurationSec: 15, integerSecondsOnly: false, resolutions: ["720p"] },
    recommend: { redraw: 10, drama: 30, koubo: 96, ecommerce: 40 }, // 口播对口型首选
  },

  // ===== 图片 =====
  "CX-gpt-image-2": {
    kind: "image", billing: "per_call", displayName: "CX GPT Image 2(默认)",
    pricePerCall: 0.16,
    caps: { edit: true, refImages: 4, resolutions: ["720x1280", "1280x720", "1024x1024"] },
    recommend: { redraw: 98, drama: 96, koubo: 90, ecommerce: 92 },
  },
  "gpt-image-1.5": {
    kind: "image", billing: "per_call", displayName: "GPT Image 1.5(稳定备选)",
    pricePerCall: 0.20,
    caps: { edit: true, refImages: 4, resolutions: ["1024"] },
    recommend: { redraw: 90, drama: 88, koubo: 80, ecommerce: 85 },
  },
  "gemini-3-pro-image-preview": {
    kind: "image", billing: "per_call", displayName: "Nano Banana Pro(最强)",
    pricePerCall: 0.88,
    caps: { edit: true, refImages: 4, resolutions: ["2048"] },
    recommend: { redraw: 85, drama: 82, koubo: 70, ecommerce: 88 },
  },

  // ===== 文本(大脑/推理·按 token,选型主要看能力不看价) =====
  "claude-sonnet-4-6": {
    kind: "text", billing: "per_1m_tokens", displayName: "Claude Sonnet 4.6",
    pricePer1mIn: 1.8, pricePer1mOut: 9,
    caps: { multimodal: true, jsonStable: true },
    recommend: { redraw: 90, drama: 85, koubo: 80, ecommerce: 82 },
  },
  "claude-opus-4-8": {
    kind: "text", billing: "per_1m_tokens", displayName: "Claude Opus 4.8",
    pricePer1mIn: 3, pricePer1mOut: 15,
    caps: { multimodal: true, jsonStable: true },
    recommend: { redraw: 82, drama: 88, koubo: 78, ecommerce: 80 },
  },
};

export function registryInfo(id) {
  const key = String(id || "").trim();
  if (!key) return null;
  // 测试阶段允许中转站新增视频模型即时进入统一 /v1/videos 提交器。
  // 静态条目仍优先；动态条目只在名称明确属于视频族时建立，避免把文本模型误送到付费视频端点。
  if (!REGISTRY[key] && classifyRelayModelKind(key) === "video") REGISTRY[key] = createDynamicVideoEntry(key);
  return REGISTRY[key] || null;
}
export function isBad(id) {
  return KNOWN_BAD_MODEL_IDS.has(id);
}

// /api/pricing 才是价格与入口类型的实时事实源。静态注册表只负责离线兜底和能力上限；
// 拉到实时清单后只覆盖价格/计费方式，不碰能力字段，避免渠道改价后软件继续报旧价。
export function relayPricingFact(item) {
  if (!item || typeof item !== "object") return null;
  const id = String(item.model_name || item.id || "").trim();
  if (!id) return null;
  const tags = String(item.tags || "");
  const endpointTypes = Array.isArray(item.supported_endpoint_types)
    ? item.supported_endpoint_types.map((x) => String(x || "").trim()).filter(Boolean)
    : [];
  const price = Number(item.model_price);
  let billing = null;
  if (/按秒计费/.test(tags)) billing = "per_second";
  else if (/按次计费/.test(tags)) billing = "per_call";
  return { id, price: Number.isFinite(price) ? price : null, billing, endpointTypes, tags, raw: item };
}

export function applyRelayPricing(items) {
  const changed = [];
  for (const raw of Array.isArray(items) ? items : []) {
    const fact = relayPricingFact(raw);
    if (!fact || classifyRelayModelKind(fact.id, fact.tags, fact.endpointTypes) !== "video") continue;
    if (!REGISTRY[fact.id]) REGISTRY[fact.id] = createDynamicVideoEntry(fact.raw);
    const info = REGISTRY[fact.id];
    if (!info || info.kind !== "video") continue;
    if (fact.billing) info.billing = fact.billing;
    if (fact.price != null) {
      if (info.billing === "per_second") info.pricePerSecond = fact.price;
      if (info.billing === "per_call") info.pricePerCall = fact.price;
    }
    // 官网客户端契约统一走 /v1/videos；/api/pricing 的 openai 只是上游兼容标签，
    // 不能再把 Hailuo / Wan / KL Seedance 等视频模型错误挡在聊天入口。
    info.endpointType = "openai-video";
    changed.push(fact.id);
  }
  return changed;
}

// 付费提交前的能力硬校验：只报错，不截时长、不删参考图、不换模型。
// 这保证“提示词/参考素材/时长效果优先”，模型不兼容时让编排重新分段或由用户换模型。
export function validateVideoRequest(id, { seconds, refImages = 0, refVideos = 0, refAudio = 0, resolution = "" } = {}) {
  const info = registryInfo(id);
  const errors = [];
  if (!info || info.kind !== "video") return { ok: false, errors: [`视频模型「${id}」缺少已验证的能力表，拒绝盲目付费提交`], info: null };
  if (info.endpointType && info.endpointType !== "openai-video") errors.push(`模型入口是 ${info.endpointType}，不能通过 /v1/videos 提交`);
  const caps = info.caps || {};
  const s = Number(seconds);
  const min = Number(caps.minDurationSec ?? 5);
  const max = Number(caps.maxDurationSec ?? 15);
  if (!Number.isFinite(s)) errors.push("视频时长不是有效数字");
  else {
    if (caps.integerSecondsOnly && !Number.isInteger(s)) errors.push(`只支持整数秒，当前为 ${s} 秒`);
    if (s < min || s > max) errors.push(`时长只支持 ${min}-${max} 秒，当前为 ${s} 秒`);
  }
  const imageCount = Math.max(0, Number(refImages) || 0);
  const videoCount = Math.max(0, Number(refVideos) || 0);
  const audioCount = Math.max(0, Number(refAudio) || 0);
  if (caps.requiresImage && imageCount < 1) errors.push("该模型必须提供至少 1 张人物/首帧参考图");
  if (caps.requiresAudio && audioCount < 1) errors.push("该模型必须提供驱动音频");
  if (imageCount > Number(caps.refImages || 0)) errors.push(`参考图最多 ${caps.refImages || 0} 张，当前为 ${imageCount} 张`);
  if (videoCount > 0 && !caps.v2v) errors.push("不支持视频参考(v2v)");
  else if (videoCount > Number(caps.refVideos || 0)) errors.push(`参考视频最多 ${caps.refVideos || 0} 个，当前为 ${videoCount} 个`);
  if (audioCount > Number(caps.refAudio || 0)) errors.push(`参考音频最多 ${caps.refAudio || 0} 个，当前为 ${audioCount} 个`);
  if (resolution && Array.isArray(caps.resolutions) && caps.resolutions.length && !caps.resolutions.includes(resolution)) {
    errors.push(`分辨率只支持 ${caps.resolutions.join("/")}，当前为 ${resolution}`);
  }
  return { ok: errors.length === 0, errors, info };
}

// POST 失败分类：只有结果未知才禁止自动重交；明确拒绝/退款可安全重试。
export function classifyVideoSubmitFailure({ status = 0, body = null, error = "" } = {}) {
  const text = `${error || ""} ${typeof body === "string" ? body : JSON.stringify(body || {})}`.toLowerCase();
  const refunded = /自动退款|已退款|退款成功|refunded|auto.?refund|已自动退还/.test(text);
  if (refunded) return { status: "refunded", retrySafe: true, reason: "中转站明确返回已退款，未创建可续取任务" };
  const definitelyRejected = /fail_to_fetch_task|所有兼容渠道已关闭|无可用渠道|no available channels|model_not_found|模型不存在|unsupported|不支持|invalid[_ ]?(request|parameter)|参数错误/.test(text);
  if (status >= 400 && status < 500) return { status: "submit_failed", retrySafe: true, reason: `HTTP ${status} 明确拒绝，未返回任务号` };
  if (status >= 500 && definitelyRejected) return { status: "submit_failed", retrySafe: true, reason: "中转站明确未能创建上游任务" };
  return { status: "ambiguous", retrySafe: false, reason: status === 0 ? "连接中断或超时，无法确认请求是否被受理" : `HTTP ${status || "?"} 未返回任务号，结果未知` };
}

// P1-04 兼容旧报价调用：真实提交不再使用这个 clamp；gen-video 必须先过 validateVideoRequest，
// 因此不会把 15 秒偷偷改成 10 秒或擅自改变成片效果。
export function normalizeSeconds(id, seconds) {
  const m = registryInfo(id);
  const max = (m && m.caps && m.caps.maxDurationSec) || 15;
  const min = 5; // gen-video 的钳制底也是 5
  const s = Math.round(Number(seconds) || 0);
  return Math.max(min, Math.min(max, s || min));
}
// 成本估算(积分=元)。视频按秒×(v2v?×倍率):按次的忽略 seconds。★按 normalizeSeconds 后的时长报价(P1-04)。
export function estimateCost(id, { seconds = 0, useVideoRef = false, calls = 1 } = {}) {
  const m = registryInfo(id);
  if (!m) return null; // ★未知模型 → null,调用方必须阻断执行(不能按 0 跑)
  if (m.billing === "per_second") {
    if (!Number.isFinite(Number(m.pricePerSecond))) return null;
    const mult = useVideoRef ? (m.videoRefMultiplier || 1) : 1;
    return round2(normalizeSeconds(id, seconds) * m.pricePerSecond * mult * calls);
  }
  if (m.billing === "per_call") return Number.isFinite(Number(m.pricePerCall)) ? round2(m.pricePerCall * calls) : null;
  return null; // per_1m_tokens 需 token 数,单独算
}
// 单价(每秒有效价·含 v2v 倍率),给选型排序 + UI 展示用。
export function effectivePerSecond(id, { useVideoRef = false } = {}) {
  const m = registryInfo(id);
  if (!m || m.billing !== "per_second" || !Number.isFinite(Number(m.pricePerSecond))) return null;
  return round2(m.pricePerSecond * (useVideoRef ? (m.videoRefMultiplier || 1) : 1));
}

// 自动选型:硬过滤能力 + 预算,再按场景推荐分排序。返回可审计的选择理由。
//   needs: { v2v, faceStable, audioOutput, lipSync, refImages(最少张数), refVideos, refAudio }
//   scene: 'redraw' | 'drama' | 'koubo' | 'ecommerce'
//   budgetPerSecond / budgetPerCall: 有效单价上限(可选)
export function selectVideoModel({ needs = {}, scene = "drama", useVideoRef = false, budgetPerSecond, budgetPerCall } = {}) {
  const reasons = [];
  const candidates = Object.entries(REGISTRY)
    .filter(([id, m]) => m.kind === "video")
    .filter(([id, m]) => { if (m.clientEnabled === false) { reasons.push(`排除 ${id}:客户端能力尚未接通`); return false; } return true; })
    .filter(([id, m]) => { if (m.endpointType !== "openai-video") { reasons.push(`排除 ${id}:入口 ${m.endpointType || "未知"} 不兼容`); return false; } return true; })
    .filter(([id]) => { if (isBad(id)) { reasons.push(`排除 ${id}:KNOWN_BAD`); return false; } return true; })
    .filter(([id, m]) => {
      const c = m.caps || {};
      if (needs.v2v && !c.v2v) { reasons.push(`排除 ${id}:不支持 v2v`); return false; }
      if (needs.faceStable && !c.faceStable) { reasons.push(`排除 ${id}:卡脸(不适合换脸)`); return false; }
      if (needs.audioOutput && !c.audioOutput) { reasons.push(`排除 ${id}:非音画同出`); return false; }
      if (needs.lipSync && !c.lipSync) { reasons.push(`排除 ${id}:不对口型`); return false; }
      if (needs.refImages && (c.refImages || 0) < needs.refImages) { reasons.push(`排除 ${id}:参考图上限 ${c.refImages||0}<${needs.refImages}`); return false; }
      if (needs.refVideos && (c.refVideos || 0) < needs.refVideos) { reasons.push(`排除 ${id}:参考视频上限不足`); return false; }
      if (needs.refAudio && (c.refAudio || 0) < needs.refAudio) { reasons.push(`排除 ${id}:参考音频上限不足`); return false; }
      return true;
    })
    .filter(([id, m]) => {
      if (budgetPerSecond != null && m.billing === "per_second") {
        const eff = effectivePerSecond(id, { useVideoRef });
        if (eff > budgetPerSecond) { reasons.push(`排除 ${id}:有效单价 ¥${eff}/秒>预算 ¥${budgetPerSecond}`); return false; }
      }
      if (budgetPerCall != null && m.billing === "per_call") {
        if ((m.pricePerCall || 0) > budgetPerCall) { reasons.push(`排除 ${id}:按次 ¥${m.pricePerCall}>预算 ¥${budgetPerCall}`); return false; }
      }
      return true;
    })
    .map(([id, m]) => ({ id, m, score: (m.recommend && m.recommend[scene]) || 0, eff: effectivePerSecond(id, { useVideoRef }) }));

  if (!candidates.length) return { id: null, reason: "无满足条件的视频模型", rejected: reasons };
  // 排序:场景推荐分降序,平局按有效单价升序(便宜优先)
  candidates.sort((a, b) => b.score - a.score || ((a.eff ?? Infinity) - (b.eff ?? Infinity)));
  const win = candidates[0];
  return {
    id: win.id,
    displayName: win.m.displayName,
    pricePerSecond: win.m.pricePerSecond,
    effectivePerSecond: win.eff,
    billing: win.m.billing,
    reason: `场景=${scene} 推荐分 ${win.score}${useVideoRef ? "·v2v含倍率" : ""}·候选 ${candidates.length} 选优`,
    alternatives: candidates.slice(1, 4).map((c) => ({ id: c.id, score: c.score, eff: c.eff })),
    rejected: reasons,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
