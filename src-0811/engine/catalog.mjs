// 模型目录 —— 直接搬自梵子 renderer/src/api/fanziCatalog.ts(fanziai 权威目录)。
// 用途:让重建引擎知道真实可用的图片/视频/文本模型 + 类型 + 计费 + 卖价,不再硬编码。
// 硬规则:id 原样作请求值;text→/v1/chat/completions、image→/v1/images/generations、video→/v1/videos(异步轮询)。

export const FANZI_CATALOG = [
  // ── 文本 ── /v1/chat/completions
  { id: "claude-opus-4-7", kind: "text", name: "Claude Opus 4.7", billing: "per_1m_tokens", price: "¥3/¥15 每百万 in/out" },
  { id: "claude-opus-4-8", kind: "text", name: "Claude Opus 4.8", billing: "per_1m_tokens", price: "¥3/¥15 每百万 in/out" },
  { id: "claude-sonnet-4-6", kind: "text", name: "Claude Sonnet 4.6", billing: "per_1m_tokens", price: "¥1.8/¥9 每百万 in/out" },
  { id: "gpt-5", kind: "text", name: "GPT-5", billing: "per_1m_tokens", price: "¥0.75/¥6 每百万 in/out" },
  { id: "gpt-5.5", kind: "text", name: "GPT-5.5", billing: "per_1m_tokens", price: "¥3/¥18 每百万 in/out" },
  // ── 图片 ── /v1/images/generations · 按次
  // 2026-07-17 实时 /api/pricing + /v1/models 交集。CX 是当前默认；无权限的客户必须从实时清单改选账号可见模型。
  { id: "CX-gpt-image-2", kind: "image", name: "CX GPT Image 2(默认)", billing: "per_request", price: "¥0.16/次", desc: "当前账号在册·支持横/竖/方图·长任务持续等待" },
  { id: "gpt-image-1.5", kind: "image", name: "GPT Image 1.5(稳定备选)", billing: "per_request", price: "¥0.20/次", desc: "通用图片生成·CX 渠道异常时切换" },
  { id: "gemini-2.5-flash-image-preview", kind: "image", name: "Gemini 2.5 Flash Preview(最省)", billing: "per_request", price: "¥0.12/次" },
  { id: "kling-image", kind: "image", name: "Kling Image", billing: "per_request", price: "¥0.24/次" },
  { id: "nano-banana-2", kind: "image", name: "Nano Banana 2(AIID)", billing: "per_request", price: "¥0.249/次" },
  { id: "gemini-2.5-flash-image", kind: "image", name: "Nano Banana(谷歌·快)", billing: "per_request", price: "¥0.24/次", desc: "快、性价比高" },
  { id: "gemini-3-pro-image-preview", kind: "image", name: "Nano Banana Pro(谷歌·最强)", billing: "per_request", price: "¥0.88/次", desc: "质量最高" },
  { id: "nano_banana_2", kind: "image", name: "Nano Banana 2(动漫)", billing: "per_request", price: "¥0.28/次", desc: "动漫/二次元风" },
  { id: "nano_banana_pro", kind: "image", name: "Nano Banana Pro(动漫)", billing: "per_request", price: "¥0.28/次", desc: "专业动漫画风" },
  { id: "flux_kontext_pro", kind: "image", name: "Flux Kontext Pro", billing: "per_request", price: "¥0.28/次" },
  { id: "midjourney_v7", kind: "image", name: "Midjourney V7", billing: "per_request", price: "¥0.28/次", desc: "艺术感强" },
  // ── 视频 ── /v1/videos(异步轮询)· 按秒/按次
  { id: "seedance_2", kind: "video", name: "Seedance 2", billing: "per_second", price: "¥1.15/秒", desc: "豆包 Seedance 2.0·默认720p" },
  { id: "seedance_2_720p", kind: "video", name: "Seedance 2 720P", billing: "per_second", price: "¥1.15/秒", desc: "旗舰首选" },
  { id: "seedance_2_1080p", kind: "video", name: "Seedance 2 1080P", billing: "per_second", price: "¥2.55/秒" },
  { id: "seedance_2_fast", kind: "video", name: "Seedance 2 Fast", billing: "per_second", price: "¥0.9/秒", desc: "极速版" },
  { id: "seedance_2_fast_720p", kind: "video", name: "Seedance 2 Fast 720P", billing: "per_second", price: "¥0.9/秒" },
  { id: "seedance_2_480p", kind: "video", name: "Seedance 2 480P", billing: "per_second", price: "¥0.65/秒" },
  { id: "seedance_2_fast_480p", kind: "video", name: "Seedance 2 Fast 480P", billing: "per_second", price: "¥0.55/秒", desc: "实时价格以 /api/pricing 为准" },
  // ── 转绘 v2v 推荐(便宜 + 支持视频参考 + 不卡脸)。真实价来自 fanziai /api/pricing(2026-07-14) ──
  { id: "sdvip720p", kind: "video", name: "炳火 sdvip 720p", billing: "per_second", price: "¥0.66/秒", desc: "支持参考9图3视3音·不卡脸" },
  { id: "SD2.0-720p-fast", kind: "video", name: "炳火 SD2.0 720p Fast(★转绘v2v首选)", billing: "per_second", price: "¥0.858/秒(参考视频×1.5)", desc: "支持参考9图3视3音·不卡脸·转绘v2v最合适" },
  { id: "doubao-seedance-1-5-pro_720p", kind: "video", name: "豆包 Seedance 1.5 Pro 720p", billing: "per_second", price: "¥0.692/秒", desc: "便宜·v2v支持待验" },
  { id: "doubao-seedance-1-5-pro_1080p", kind: "video", name: "豆包 Seedance 1.5 Pro 1080p", billing: "per_second", price: "¥1.556/秒" },
  { id: "jimeng-sd2-720p", kind: "video", name: "即梦 Seedance2.0 720p", billing: "per_second", price: "¥0.7/秒" },
  { id: "jimeng-sd2-1080p", kind: "video", name: "即梦 Seedance2.0 1080p", billing: "per_second", price: "¥1.1/秒", desc: "支持首尾帧" },
  { id: "kling_3_omni", kind: "video", name: "Kling 3 Omni", billing: "per_second", price: "¥0.4/秒", desc: "可灵3全能" },
  { id: "kling_3_silent", kind: "video", name: "Kling 3 Silent", billing: "per_second", price: "¥0.4/秒" },
  { id: "sora_2", kind: "video", name: "Sora 2", billing: "per_request", price: "¥2/次", desc: "OpenAI Sora 2·~4-12s" },
  { id: "sora-2-pro", kind: "video", name: "Sora 2 Pro", billing: "per_second", price: "¥1.6/秒" },
  { id: "wan_2_6", kind: "video", name: "通义万相 2.6", billing: "per_request", price: "¥2/次", desc: "≤15s·首尾帧+参考图" },
  { id: "vidu_q3", kind: "video", name: "Vidu Q3", billing: "per_request", price: "¥2/次", desc: "5-15s·图/视频/音频参考" },
  { id: "omnihuman_1_5", kind: "video", name: "OmniHuman 数字人 1.5", billing: "per_request", price: "¥2/次", desc: "人物参考图+驱动音频→对口型视频" },
  { id: "happyhorse_1", kind: "video", name: "HappyHorse 1.0", billing: "per_second", price: "¥0.4/秒" },
];

const BY_ID = Object.fromEntries(FANZI_CATALOG.map((m) => [m.id, m]));

// 实测确认不可用/需隐藏的模型(搬自梵子 KNOWN_BAD_MODEL_IDS)
export const KNOWN_BAD_MODEL_IDS = new Set([
  "r_sd2", "r_sd2_480p", "r_sd2_720p",
  "doubao-seedance-2-0-260128", "doubao-seedance-2-0-fast-260128",
  "sd2_manxue_720p", "sd2_manxue_1080p",
  "kl-seedance-2-0-480p", "kl-seedance-2-0-720p", "kl-seedance-2-0-1080p",
  "kl-seedance-2-0-fast-480p", "kl-seedance-2-0-fast-720p", "kl-seedance-2-0-fast-1080p",
]);

export function catalogInfo(id) { return BY_ID[id]; }
export function catalogKind(id) { return BY_ID[id]?.kind; }
export function isKnownBadModel(id) { return KNOWN_BAD_MODEL_IDS.has(id); }
export function listByKind(kind) {
  return FANZI_CATALOG.filter((m) => m.kind === kind && !KNOWN_BAD_MODEL_IDS.has(m.id));
}
