const path = require("node:path");

const RUNTIME_MODEL_POLICY_VERSION = "xiaofan.runtime-model-policy.v1";

function cleanModelId(value, fallback = "") {
  const id = String(value || "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return id || String(fallback || "").trim();
}

function runtimeModelSelection(config = {}, defaults = {}) {
  return {
    schemaVersion: RUNTIME_MODEL_POLICY_VERSION,
    chatModel: cleanModelId(config.model, defaults.model),
    imageModel: cleanModelId(config.imageModel, defaults.imageModel),
    videoModel: cleanModelId(config.videoModel, defaults.videoModel),
    configRev: Number(config.configRev) || 0,
  };
}

function buildRuntimeModelInstructions(selection) {
  const safe = runtimeModelSelection(selection, selection);
  const payload = JSON.stringify({
    chatModel: safe.chatModel,
    imageModel: safe.imageModel,
    videoModel: safe.videoModel,
    configRev: safe.configRev,
  });
  return [
    "# 当前媒措Moving运行时模型合同（本会话强制）",
    `RUNTIME_MODEL_SELECTION=${payload}`,
    "",
    "- 上述三个模型来自软件设置页，是本会话唯一允许使用的文本/图片/视频 SKU。",
    "- 作者资料、示例命令、旧项目 JSON 中出现的其他模型名只表示历史能力意图；执行前必须替换为对应的当前选择，不得据此覆盖设置页。",
    "- 调用媒措Moving活动脚本时，即使旧示例带了其他 `--model`，底层也会再次以 SHOTFUN_CHAT_MODEL / SHOTFUN_IMAGE_MODEL / SHOTFUN_VIDEO_MODEL 为准。",
    "- 不要自行用 curl、PowerShell 或临时脚本读取令牌并探测 `/v1/models`；是否可付费提交由媒措Moving活动引擎使用当前登录令牌做零费用预检。自制探针失败不得宣称模型数为 0。",
    "- 旧工程里的 videoModel/imageModel 与当前选择不一致时，免费准备阶段应把新生成的 manifest、generation_units 和项目配置写成当前选择；不得改写或压缩原作者提示词正文。",
    "- 若当前选择确实与素材能力不兼容，只报告具体的时长/分辨率/参考图视频音频上限冲突，不得静默换回作者示例模型。",
  ].join("\n");
}

function runtimeModelSnapshotPath(workDir) {
  return path.join(workDir, ".shotfun", "runtime-model-selection.json");
}

module.exports = {
  RUNTIME_MODEL_POLICY_VERSION,
  buildRuntimeModelInstructions,
  cleanModelId,
  runtimeModelSelection,
  runtimeModelSnapshotPath,
};
