const RELAY_PROVIDER_ID = "relay";
const DEFAULT_IMAGE_MODEL = "CX-gpt-image-2";

const REASONING_EFFORTS = new Set(["minimal", "low", "medium", "high", "xhigh"]);
const MODEL_VERBOSITIES = new Set(["low", "medium", "high"]);
const STALE_IMAGE_MODELS = new Set([
  "gpt-image-2", "gpt_image_2",
  "gpt-image-2-pro", "gpt_image_2_pro",
  "gpt-image-2-2k", "gpt_image_2_2k",
  "gpt-image-2-4k", "gpt_image_2_4k",
]);

function normalizeReasoningEffort(value) {
  const normalized = String(value || "low").trim().toLowerCase();
  return REASONING_EFFORTS.has(normalized) ? normalized : "low";
}

function normalizeModelVerbosity(value) {
  const normalized = String(value || "low").trim().toLowerCase();
  return MODEL_VERBOSITIES.has(normalized) ? normalized : "low";
}

function isStaleImageModel(value) {
  return STALE_IMAGE_MODELS.has(String(value || "").trim());
}

function migrateLegacyImageConfig(saved) {
  const config = saved && typeof saved === "object" ? { ...saved } : {};
  const wasPreviousDefault = config.imageModel === "gpt-image-1.5" && config.imageModelUserSelected !== true;
  if (!isStaleImageModel(config.imageModel) && !wasPreviousDefault) return { config, changed: false };
  const from = config.imageModel;
  return {
    changed: true,
    config: {
      ...config,
      imageModel: DEFAULT_IMAGE_MODEL,
      imageModelUserSelected: false,
      configRev: (Number(config.configRev) || 0) + 1,
      imageModelMigratedFrom: from,
    },
  };
}

function buildThreadParams({ model, approvalPolicy, cwd, developerInstructions, serviceName = "xiaofan_dream_factory" }) {
  const params = {
    model,
    modelProvider: RELAY_PROVIDER_ID,
    approvalPolicy,
    cwd,
    serviceName,
  };
  if (developerInstructions) params.developerInstructions = developerInstructions;
  return params;
}

function buildThreadResumeParams({ threadId, model, approvalPolicy, cwd, developerInstructions }) {
  const { serviceName: _serviceName, ...params } = buildThreadParams({
    model,
    approvalPolicy,
    cwd,
    developerInstructions,
  });
  return { threadId, ...params };
}

module.exports = {
  DEFAULT_IMAGE_MODEL,
  RELAY_PROVIDER_ID,
  buildThreadParams,
  buildThreadResumeParams,
  isStaleImageModel,
  migrateLegacyImageConfig,
  normalizeModelVerbosity,
  normalizeReasoningEffort,
};
