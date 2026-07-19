const ENV_BY_KIND = Object.freeze({
  chat: "SHOTFUN_CHAT_MODEL",
  image: "SHOTFUN_IMAGE_MODEL",
  video: "SHOTFUN_VIDEO_MODEL",
  audio: "SHOTFUN_ASR_MODEL",
});

function clean(value) {
  return String(value || "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
}

// 桌面软件的设置页是模型选择的唯一事实源。环境变量存在时必须覆盖作者示例、旧项目 JSON
// 和 Codex 临时拼出的 --model；独立 CLI 没有桌面环境时才尊重显式参数与历史兜底。
export function runtimeSelectedModel(kind, requested = "", fallback = "") {
  const envName = ENV_BY_KIND[kind];
  return clean(envName && process.env[envName]) || clean(requested) || clean(fallback);
}

export function runtimeModelDecision(kind, requested = "", fallback = "") {
  const envName = ENV_BY_KIND[kind] || "";
  const configured = clean(envName && process.env[envName]);
  const asked = clean(requested);
  const model = configured || asked || clean(fallback);
  return {
    kind,
    model,
    requested: asked,
    configured,
    envName,
    overridden: Boolean(configured && asked && configured !== asked),
    source: configured ? "software-settings" : asked ? "explicit-cli" : "fallback",
  };
}

export function modelOverrideNotice(decision) {
  if (!decision?.overridden) return "";
  return `作者/旧工程模型「${decision.requested}」已适配为软件当前选择「${decision.model}」`;
}
