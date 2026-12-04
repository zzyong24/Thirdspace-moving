function createManagedCredentialStore() {
  const credentials = new Map();

  function save(serviceId, credential) {
    const token = credential && credential.token;
    if (typeof serviceId !== "string" || !serviceId || typeof token !== "string" || !token) {
      throw new Error("自动配置返回的内容无效");
    }
    credentials.set(serviceId, {
      serviceId,
      type: "api_key",
      token,
    });
    return { serviceId, managed: true };
  }

  function load(serviceId) {
    const value = credentials.get(serviceId);
    return value ? { ...value } : null;
  }

  function clear() {
    credentials.clear();
  }

  return { clear, load, save };
}

module.exports = { createManagedCredentialStore };
