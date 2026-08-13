function resolveManagedRuntimeAccess(options = {}) {
  const cfg = options.config || {};
  const defaults = options.defaults || {};
  const managed = options.managedCredential || null;
  const projection = options.projection || null;
  const textConnection = projection?.connections?.find((item) => item.serviceId === "omnihi-main" && item.apiFormat === "openai_chat")
    || projection?.connections?.find((item) => item.serviceId === "omnihi-main");
  const defaultModel = projection?.models?.find((item) => item.isDefault) || projection?.models?.[0];
  if (managed?.token && textConnection?.baseURL) {
    return {
      apiKey: managed.token,
      baseUrl: textConnection.baseURL,
      model: defaultModel?.model || cfg.model || defaults.model || "",
      managed: true,
    };
  }
  return {
    apiKey: String(cfg.apiKey || options.accountToken || options.environmentToken || ""),
    baseUrl: String(cfg.baseUrl || defaults.baseUrl || ""),
    model: String(cfg.model || defaults.model || ""),
    managed: false,
  };
}

module.exports = { resolveManagedRuntimeAccess };
