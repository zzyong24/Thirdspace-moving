const CODEX_RESPONSES_PRIORITY = [
  /(^|\/)gpt-5\.5($|[-.])/i,
  /(^|\/)gpt-5\.6-terra$/i,
  /(^|\/)gpt-5\.6-sol$/i,
  /(^|\/)gpt-5\.6-luna$/i,
  /(^|\/)gpt-/i,
];

function isCodexResponsesModel(model) {
  return /(^|\/)gpt-[a-z0-9][a-z0-9._-]*$/i.test(String(model || "").trim());
}

function selectCodexResponsesModel(models, configuredModel) {
  const options = (Array.isArray(models) ? models : []).filter((item) => {
    if (!item || typeof item.model !== "string" || !item.model.trim()) return false;
    const kind = String(item.kind || "").trim().toLowerCase();
    return !kind || kind === "default" || kind === "chat" || kind === "text" || kind === "text.generate";
  });
  const configured = String(configuredModel || "").trim().toLowerCase();
  const configuredOption = configured && options.find((item) => item.model.trim().toLowerCase() === configured);
  if (configuredOption && isCodexResponsesModel(configuredOption.model)) return configuredOption;
  const defaultOption = options.find((item) => item.isDefault && isCodexResponsesModel(item.model));
  if (defaultOption) return defaultOption;
  for (const matcher of CODEX_RESPONSES_PRIORITY) {
    const option = options.find((item) => isCodexResponsesModel(item.model) && matcher.test(item.model));
    if (option) return option;
  }
  return options.find((item) => isCodexResponsesModel(item.model)) || null;
}

function textModelOptions(models) {
  return (Array.isArray(models) ? models : []).filter((item) => {
    if (!item || typeof item.model !== "string" || !item.model.trim()) return false;
    const kind = String(item.kind || "").trim().toLowerCase();
    return !kind || kind === "default" || kind === "chat" || kind === "text" || kind === "text.generate";
  });
}

function selectSignedTextModel(models, configuredModel) {
  const options = textModelOptions(models);
  const configured = String(configuredModel || "").trim().toLowerCase();
  return (configured && options.find((item) => item.model.trim().toLowerCase() === configured))
    || options.find((item) => item.isDefault)
    || options[0]
    || null;
}

function catalogKind(capability, providerKind) {
  if (providerKind) return String(providerKind);
  const value = String(capability || "").toLowerCase();
  if (!value || value === "default" || value.includes("text") || value.includes("chat")) return "chat";
  if (value.includes("image")) return "image";
  if (value.includes("video")) return "video";
  if (value.includes("audio") || value.includes("transcribe") || value.includes("speech")) return "audio";
  return value;
}

function intersectSignedModelCatalog(signedModels, providerModels) {
  const providerByName = new Map((Array.isArray(providerModels) ? providerModels : [])
    .filter((item) => item && typeof item.name === "string")
    .map((item) => [item.name, item]));
  return (Array.isArray(signedModels) ? signedModels : [])
    .filter((item) => item && typeof item.model === "string" && item.model.trim())
    .map((signed) => {
      const model = signed.model.trim();
      const live = providerByName.get(model) || null;
      const accountVisible = live?.accountVisible === true;
      return {
        ...(live || {}),
        name: model,
        displayName: String(signed.name || model),
        signedId: String(signed.id || model),
        kind: catalogKind(signed.kind, live?.kind),
        isDefault: signed.isDefault === true,
        accountVisible: live ? live.accountVisible : false,
        selectable: accountVisible && live?.clientCompatible !== false,
        clientCompatible: live?.clientCompatible !== false,
        priceLabel: String(live?.priceLabel || "以额度中心显示为准"),
        inSignedCatalog: true,
      };
    });
}

function resolveManagedRuntimeAccess(options = {}) {
  const cfg = options.config || {};
  const defaults = options.defaults || {};
  const managed = options.managedCredential || null;
  const projection = options.projection || null;
  const textConnection = projection?.connections?.find((item) => {
    return item?.serviceId === "omnihi-main" && ["openai_chat", "openai_responses"].includes(item.apiFormat);
  });
  if (managed?.token && textConnection?.baseURL) {
    const upstreamApiFormat = String(textConnection.apiFormat || "");
    const requiresResponsesChatBridge = upstreamApiFormat === "openai_chat";
    const selectedModel = requiresResponsesChatBridge
      ? selectSignedTextModel(projection?.models, cfg.model)
      : selectCodexResponsesModel(projection?.models, cfg.model);
    return {
      apiKey: managed.token,
      baseUrl: textConnection.baseURL,
      model: selectedModel?.model || "",
      wireApi: "responses",
      upstreamApiFormat,
      requiresResponsesChatBridge,
      modelError: selectedModel ? "" : "当前会员配置中没有可用于智能创作会话的文字模型，请联系管理员更新模型配置",
      managed: true,
    };
  }
  const developmentToken = options.allowDevelopmentFallback === true
    ? String(options.accountToken || options.environmentToken || "")
    : "";
  return {
    apiKey: developmentToken,
    baseUrl: String(cfg.baseUrl || defaults.baseUrl || ""),
    model: String(cfg.model || defaults.model || ""),
    wireApi: String(cfg.wireApi || defaults.wireApi || "responses"),
    managed: false,
  };
}

module.exports = {
  intersectSignedModelCatalog,
  isCodexResponsesModel,
  resolveManagedRuntimeAccess,
  selectCodexResponsesModel,
  selectSignedTextModel,
};
