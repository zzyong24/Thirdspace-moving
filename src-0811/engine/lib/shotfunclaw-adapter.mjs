// ShotFunClaw 作者能力意图 → 媒措Moving engine capability 的纯适配层。
// 本模块不发网络请求；只做边界校验、模型意图替换和 batch-run item 编译。

const HIDDEN_BACKEND_TASK_CODES = new Set([
  "character_design_new",
  "set_design",
  "prop_design",
  "llm_character_design_new_en",
  "llm_set_design_en",
  "llm_prop_design_en",
]);

const CAPABILITY_ALIASES = new Map([
  ["image.generate", "image-generate"],
  ["image-generate", "image-generate"],
  ["text-to-image", "image-generate"],
  ["image.edit", "image-edit"],
  ["image-edit", "image-edit"],
  ["video.generate", "video-generate"],
  ["video-generate", "video-generate"],
  ["image-to-video", "video-generate"],
  ["reference-to-video", "video-generate"],
  ["video.analyze", "analyze-video"],
  ["analyze-video", "analyze-video"],
  ["video-analysis", "analyze-video"],
  ["audio.transcribe", "asr"],
  ["asr", "asr"],
  ["audio.generate", "tts"],
  ["tts", "tts"],
  ["redraw.build-units", "build-units"],
  ["build-units", "build-units"],
]);

const IMAGE_INTENTS = new Set(["gpt-image2", "nano2", "seedream5", "z-image"]);
const VIDEO_INTENTS = new Set([
  "sd2.0-720p",
  "sd2_mini_720p",
  "sd2.0-1080p",
  "sd2.0-fast-720p",
  "happy-horse-720p",
  "happy-horse-1080p",
  "agent_r2v_sd2_volcengine_720p",
]);
const ANALYZE_INTENTS = new Set(["gemini-3.5-flash"]);

function text(value) {
  return String(value ?? "").trim();
}

function containsLegacyShotFunUrl(value) {
  return /(^|\.)shotfun\.cn|open\.shotfun/i.test(text(value));
}

function assertProviderBoundary(item) {
  const args = item?.args || {};
  for (const [key, value] of Object.entries(args)) {
    if (/base.?url|endpoint|host/i.test(key) && containsLegacyShotFunUrl(value)) {
      throw new Error(`禁止直连旧 ShotFun Provider: ${key}=${value}`);
    }
  }
  const taskCode = text(item?.taskCode || args.taskCode);
  if (HIDDEN_BACKEND_TASK_CODES.has(taskCode)) {
    throw new Error(`作者后端专有能力 ${taskCode} 不得直接提交；请改用 engine/identify-assets.mjs 的媒措Moving等效实现`);
  }
}

function resolveCapability(value) {
  const key = text(value).toLowerCase();
  const capability = CAPABILITY_ALIASES.get(key);
  if (!capability) throw new Error(`尚未适配的作者能力: ${value || "(empty)"}`);
  return capability;
}

function resolveModel(capability, requested, config = {}) {
  const model = text(requested);
  if (capability === "image-generate" || capability === "image-edit") {
    if (text(config.imageModel)) return text(config.imageModel);
    if (!model || IMAGE_INTENTS.has(model)) return text(config.imageModel) || model;
  }
  if (capability === "video-generate") {
    if (text(config.videoModel)) return text(config.videoModel);
    if (!model || VIDEO_INTENTS.has(model)) return text(config.videoModel) || model;
  }
  if (capability === "analyze-video") {
    if (text(config.chatModel)) return text(config.chatModel);
    if (!model || ANALYZE_INTENTS.has(model)) return text(config.chatModel) || model;
  }
  return model;
}

function assertImagePromptAspectRatio(capability, args) {
  if (capability !== "image-generate" && capability !== "image-edit") return;
  const ratio = text(args.aspectRatio || args.ratio);
  if (!ratio) return;
  const prompt = text(args.prompt);
  const normalized = ratio.replace(/\s+/g, "");
  const ratioPattern = normalized === "16:9"
    ? /(16\s*:\s*9|horizontal|landscape|横图|横向)/i
    : normalized === "9:16"
      ? /(9\s*:\s*16|vertical|portrait|竖图|竖向)/i
      : new RegExp(normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  if (!ratioPattern.test(prompt)) {
    throw new Error(`图片提示词没有明确写入画幅 ${ratio}；按用户规则禁止只靠请求参数补比例`);
  }
}

export function compileAuthorTask(item, config = {}) {
  assertProviderBoundary(item);
  const capability = resolveCapability(item?.capability || item?.kind);
  const sourceArgs = { ...(item?.args || {}) };
  assertImagePromptAspectRatio(capability, sourceArgs);

  const modelIntent = text(sourceArgs.model);
  const model = resolveModel(capability, modelIntent, config);
  const args = { ...sourceArgs };
  delete args.taskCode;
  delete args.aspectRatio;
  delete args.ratio;
  if (model) args.model = model;

  return {
    capability,
    args,
    author: {
      capability: text(item?.capability || item?.kind),
      taskCode: text(item?.taskCode || sourceArgs.taskCode) || null,
      modelIntent: modelIntent || null,
      provider: "xiaofan-fanzi-relay",
    },
  };
}

export function compileAuthorPlan(items, config = {}) {
  if (!Array.isArray(items) || !items.length) throw new Error("作者任务计划必须是非空数组");
  return items.map((item) => compileAuthorTask(item, config));
}

export function isHiddenBackendTaskCode(value) {
  return HIDDEN_BACKEND_TASK_CODES.has(text(value));
}

export const SHOTFUNCLAW_ADAPTER_CONTRACT = Object.freeze({
  provider: "xiaofan-fanzi-relay",
  directLegacyShotFunAllowed: false,
  paidCalls: false,
  hiddenBackendTaskCodes: [...HIDDEN_BACKEND_TASK_CODES],
  capabilities: [...new Set(CAPABILITY_ALIASES.values())],
});
