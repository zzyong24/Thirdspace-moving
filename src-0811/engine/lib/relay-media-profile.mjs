// 中转站媒体模型的共享识别与视频能力兜底。
// 规则来自作者原版 modelCapabilities.ts 的模型分类、炳火能力表和各视频家族参数，
// 用于“实时模型清单新增了模型，但 rebuild 还没有静态 REGISTRY 项”时即时接通。

const list = (value) => Array.isArray(value) ? value.filter(Boolean).map((item) => String(item).toLowerCase()) : [];

export function classifyRelayModelKind(name, tags = "", endpointTypes = []) {
  const raw = String(name || "").trim();
  const id = raw.toLowerCase().replace(/_/g, " ");
  const tag = String(tags || "").toLowerCase();
  const endpoints = list(endpointTypes);

  // endpoint=images 也可能承载 OmniHuman 视频结果，因此业务类型优先看明确的视频标签/模型族。
  const explicitVideo = endpoints.some((item) => item.includes("video")) || /视频生成|video-generation|(^|,)video(,|$)/.test(tag);
  if (explicitVideo) return "video";
  const explicitImage = /图片|绘画|图片生成|图片编辑|(^|,)image(,|$)/.test(tag) || /(?:^|[- .])image$/.test(id);
  if (explicitImage) return "image";
  const video = /^gemini[ .-]omni$/.test(id)
    || /\b(video|seedance|sd2|sora|kling|veo|wan|hailuo|runway|luma|vidu|viduq|happyhorse|omnihuman|pixverse|pika|cogvideo|mochi|ltx|framepack|hunyuanvideo)(?=[ .\d-]|\b)/.test(id)
    || /(^|[- .])(t2v|i2v|r2v|v2v)([- .]|$)/.test(id)
    || /(^|[- .])(gz-sd|sdvip|sdquan|doubaofast|quanneng|b-quannengship|sd-933|omni-fast)([- .\d]|$)/.test(id);
  if (video) return "video";

  const audio = /语音|转写|音乐生成/.test(tag)
    || /(^|,)audio(,|$)|(^|,)tts(,|$)|(^|,)music(,|$)/.test(tag)
    || endpoints.some((item) => /audio|speech|tts/.test(item))
    || /\b(audio|speech|tts|voice|whisper|asr|transcribe|music|sound|minimax-speech)\b/.test(id);
  if (audio) return "audio";

  const image = endpoints.some((item) => item.includes("image"))
    || /\b(image|gpt-image|dall-e|dalle|flux|stable|sdxl|sd3|midjourney|mj|seedream|seededit|qwen-image|kontext|recraft|ideogram|hidream|kolors|wanx|cogview|nano|banana|imagen)\b/.test(id);
  if (image) return "image";
  return "chat";
}

const BINGHUO_VIDEO_IDS = new Set([
  "sd2.0-480p-fast", "sd2.0-480p", "sd2.0-720p-fast", "sd2.0-720p", "sd2.0-720p-drama", "sd2.0-1080p",
  "seedance-2.0-480p-fast", "seedance-2.0-480p", "seedance-2.0-720p-fast", "seedance-2.0-720p", "seedance-2.0-720p-drama", "seedance-2.0-1080p",
  "sdvip720p", "sdvip1080p", "gz-sd480p", "gz-sd720p", "gz-sd1080p", "gz-sd4k",
  "sdquan-2-miao", "wanneng1.1", "doubaofast", "b-quannengship2.0", "quanneng2.0", "sd-933",
  "me-kuaile1.0", "zh-grok-video-1.0", "zh-grok-video-1.5",
]);

function fixedResolution(id, fallback = ["720p"]) {
  if (/4k|1080/.test(id)) return ["1080p"];
  if (/480/.test(id)) return ["480p"];
  if (/720/.test(id)) return ["720p"];
  return fallback;
}

function binghuoCaps(id) {
  const common = { refImages: 1, refVideos: 0, refAudio: 0, minDurationSec: 4, maxDurationSec: 15, integerSecondsOnly: true, resolutions: fixedResolution(id) };
  if (id === "sdvip720p") return { ...common, refImages: 9, refVideos: 3, refAudio: 3, v2v: true, resolutions: ["720p"] };
  if (id === "sdvip1080p") return { ...common, refImages: 9, refAudio: 3, resolutions: ["1080p"], maxDurationSec: 11 };
  if (/^gz-sd/.test(id)) return { ...common, refImages: 9, refVideos: 3, refAudio: 3, v2v: true };
  if (/^(sd|seedance-)2\.0-/.test(id)) {
    const noVideoRef = /drama|1080p/.test(id);
    return { ...common, minDurationSec: /drama/.test(id) ? 8 : 4, refImages: 9, refVideos: noVideoRef ? 0 : 3, refAudio: 3, v2v: !noVideoRef };
  }
  if (id === "sdquan-2-miao") return { ...common, refImages: 9, refVideos: 3, refAudio: 3, v2v: true, requiresImage: true };
  if (id === "wanneng1.1") return { ...common, refImages: 9 };
  if (id === "doubaofast") return { ...common, minDurationSec: 1, refImages: 10 };
  if (id === "b-quannengship2.0") return { ...common, refImages: 9, refVideos: 3, refAudio: 3, v2v: true };
  if (id === "quanneng2.0") return { ...common, minDurationSec: 5, refImages: 4, refVideos: 3, refAudio: 1, v2v: true };
  if (id === "sd-933") return { ...common, minDurationSec: 15, maxDurationSec: 15, refImages: 9, refVideos: 3, refAudio: 3, v2v: true, requiresImage: true };
  if (id === "me-kuaile1.0") return { ...common, minDurationSec: 5, refImages: 5, resolutions: ["720p", "1080p"] };
  if (id === "zh-grok-video-1.0") return { ...common, minDurationSec: 6, maxDurationSec: 10, refImages: 3, requiresImage: true };
  return { ...common, minDurationSec: 6, refImages: 1, requiresImage: true };
}

export function deriveRelayVideoCaps(modelId, tags = "") {
  const id = String(modelId || "").trim().toLowerCase();
  const silent = /silent|不出声|静音/.test(`${id} ${String(tags || "").toLowerCase()}`);
  let caps;
  if (BINGHUO_VIDEO_IDS.has(id)) caps = binghuoCaps(id);
  else if (id === "seedance/seedance-2.0-fast") caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: ["480p"], refImages: 8, refVideos: 3, refAudio: 1, v2v: true };
  else if (/^doubao-seedance-2-0/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: ["480p", "720p", "1080p"], refImages: 8, refVideos: 3, refAudio: 1, v2v: true };
  else if (/^jimeng-sd2-/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: fixedResolution(id), refImages: /min/.test(id) ? 4 : 8, refVideos: 0, refAudio: 1, v2v: false };
  else if (id === "seedance_2" || /^r[_-]?sd2/.test(id) || /^sd2-/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: fixedResolution(id), refImages: /^sd2-/.test(id) ? 9 : 8, refVideos: /^sd2-/.test(id) ? 0 : 3, refAudio: 1, v2v: !/^sd2-/.test(id) };
  else if (/^sd2_manxue/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: fixedResolution(id), refImages: 8, refVideos: 3, refAudio: 1, v2v: true };
  else if (/^seedance_1_5_pro/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 10, resolutions: ["720p", "1080p"], refImages: 4, refVideos: 0, refAudio: /audio/.test(id) ? 1 : 0, v2v: false };
  else if (/^kling/.test(id) || /^happyhorse/.test(id)) caps = { minDurationSec: 3, maxDurationSec: 15, resolutions: fixedResolution(id, ["720p", "1080p"]), refImages: 4, refVideos: 0, refAudio: /audio|omni/.test(id) ? 1 : 0, v2v: false };
  else if (/^grok-video-1\.5|^grok-imagine-video-1\.5/.test(id)) caps = { minDurationSec: 3, maxDurationSec: 15, resolutions: ["720p", "1080p"], refImages: 1, refVideos: 0, refAudio: 0, v2v: false };
  else if (id === "grok_imagine_video" || /grok-imagine-1\.0/.test(id)) caps = { minDurationSec: 1, maxDurationSec: 10, resolutions: ["480p", "720p"], refImages: 1, refVideos: 0, refAudio: 0, v2v: false };
  else if (id.includes("seedance") || /^ep-\d/.test(id) || /^kl-seedance/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: fixedResolution(id, ["720p", "1080p"]), refImages: 8, refVideos: 3, refAudio: 1, v2v: true };
  else if (/sora/.test(id)) caps = { minDurationSec: 4, maxDurationSec: /12s/.test(id) ? 12 : /8s/.test(id) ? 8 : 12, resolutions: ["720p", "1080p"], refImages: 1, refVideos: 0, refAudio: 0, v2v: false };
  else if (/wan[_.-]?\d|万象|万相/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: ["720p", "1080p"], refImages: 1, refVideos: 0, refAudio: 0, v2v: false };
  else if (/vidu/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: ["720p", "1080p"], refImages: 7, refVideos: 1, refAudio: 1, v2v: true };
  else if (/^omnihuman/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: ["480p", "720p", "1080p"], refImages: 2, refVideos: 0, refAudio: 1, v2v: false, requiresImage: true, requiresAudio: true, lipSync: true };
  else if (/^gemini[-_]omni$/.test(id)) caps = { minDurationSec: 4, maxDurationSec: 10, resolutions: ["480p", "720p", "1080p"], refImages: 8, refVideos: 1, refAudio: 0, v2v: true };
  else if (/^veo/.test(id)) caps = { minDurationSec: 8, maxDurationSec: 8, resolutions: ["720p", "1080p"], refImages: 1, refVideos: 0, refAudio: 0, v2v: false };
  else if (/hailuo/.test(id)) caps = { minDurationSec: 3, maxDurationSec: 15, resolutions: ["720p", "1080p"], refImages: 1, refVideos: 0, refAudio: 0, v2v: false };
  else if (/omni-fast/.test(id)) caps = { minDurationSec: 5, maxDurationSec: 15, resolutions: ["720p", "1080p"], refImages: 8, refVideos: /v2v/.test(id) ? 1 : 0, refAudio: 1, v2v: /v2v/.test(id) };
  else caps = { minDurationSec: 3, maxDurationSec: 10, resolutions: fixedResolution(id, ["720p", "1080p"]), refImages: 1, refVideos: 0, refAudio: 0, v2v: false };

  return {
    integerSecondsOnly: true,
    audioOutput: !silent,
    faceStable: /sdvip|gz-sd|kling|hailuo|happyhorse|omnihuman/.test(id),
    ...caps,
  };
}

export function relayBillingFact(item) {
  const tags = String(item?.tags || "");
  const raw = Number(item?.model_price);
  const price = Number.isFinite(raw) ? raw : null;
  const perCall = /按次计费|按条计费|per-request/.test(tags) || Number(item?.quota_type) === 1;
  const perSecond = /按秒计费|per-second|per-time/.test(tags);
  return { billing: perSecond ? "per_second" : perCall ? "per_call" : null, price };
}

export function createDynamicVideoEntry(item) {
  const id = String(item?.model_name || item?.id || item || "").trim();
  const tags = String(item?.tags || "");
  const bill = relayBillingFact(typeof item === "object" ? item : {});
  const entry = {
    kind: "video",
    billing: bill.billing || "per_call",
    endpointType: "openai-video", // 梵子站点统一 POST/GET /v1/videos；pricing 的 openai 标签不能覆盖业务路由。
    displayName: id,
    videoRefMultiplier: 1,
    dynamic: true,
    caps: deriveRelayVideoCaps(id, tags),
    recommend: { redraw: 40, drama: 40, koubo: 35, ecommerce: 40 },
  };
  if (entry.billing === "per_second" && bill.price != null) entry.pricePerSecond = bill.price;
  if (entry.billing === "per_call" && bill.price != null) entry.pricePerCall = bill.price;
  return entry;
}
