const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const {
  ACTIVITY_TICKET_CONTRACT,
  verifyActivityResponse,
  verifyActivitySignedJson,
} = require("./entitlement-bootstrap.cjs");
const { openSecret, sealSecret } = require("./local-secret-box.cjs");

const DEFAULT_ACTIVITY_ORIGIN = "https://license.aitongban.cloud";
const DEFAULT_PROJECT_KEY = "moving";
const DEFAULT_REVERIFY_MS = 60 * 1000;
const DEFAULT_OFFLINE_GRACE_MS = 15 * 60 * 1000;
const DEFAULT_CLOCK_TOLERANCE_MS = 2 * 60 * 1000;

function atomicWriteFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, filePath);
  try { fs.chmodSync(filePath, 0o600); } catch {}
}

// Keep this byte-for-byte compatible with the old 梵子画布 client. Existing cards
// already bound on the same Windows installation therefore remain usable.
function stableDeviceIdFromRaw(raw) {
  return "fz-" + crypto.createHash("sha256").update(String(raw || "")).digest("hex").slice(0, 32);
}

function firstExternalMac() {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const item of list || []) {
      if (!item.internal && item.mac && item.mac !== "00:00:00:00:00:00") return item.mac;
    }
  }
  return "";
}

function readRawDeviceIdentity() {
  if (process.platform === "win32") {
    try {
      const stdout = execFileSync("reg.exe", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"], {
        windowsHide: true,
        encoding: "utf8",
        timeout: 5000,
      });
      const match = /MachineGuid\s+REG_SZ\s+([0-9A-Fa-f-]+)/.exec(stdout || "");
      if (match && match[1]) return match[1];
    } catch {}
  }
  return `${os.hostname()}|${os.platform()}|${os.arch()}|${firstExternalMac()}`;
}

function statusMessage(status) {
  return ({
    none: "请输入激活码验证软件授权",
    invalid: "激活码无效，请检查后重试",
    expired: "激活码已到期，请输入新的激活码",
    device_limit: "这张卡已绑定其他设备，请联系管理员解绑",
    disabled: "这张卡已被禁用，请联系管理员",
    product_mismatch: "这张卡不适用于媒措Moving，请使用本产品专用激活码",
    invalid_product: "当前媒措Moving版本无法验证授权，请更新后重试",
    offline_locked: "离线宽限已结束，请联网验证授权",
    clock_error: "检测到系统时间异常，请联网后重新验证",
    storage_error: "本机授权信息无法读取，请重新输入激活码",
    migration_required: "软件授权需要重新确认，请重新输入激活码",
  })[status] || "授权不可用，请重新激活";
}

function normalizeRemoteResult(body, httpStatus = 200) {
  const valid = !!(body && (body.valid === true || (body.success === true && body.isActivated === true)));
  const allowed = new Set(["valid", "invalid", "expired", "device_limit", "disabled", "product_mismatch", "invalid_product", "revoked"]);
  const fallbackStatus = httpStatus === 403 ? "disabled" : httpStatus === 409 ? "device_limit" : httpStatus === 410 ? "expired" : (valid ? "valid" : "invalid");
  const rawStatus = String((body && body.status) || fallbackStatus);
  const status = allowed.has(rawStatus) ? rawStatus : (valid ? "valid" : "invalid");
  const numericExpireAt = Number(body && body.expireAt);
  const parsedExpireAt = typeof (body && body.expiresAt) === "string" ? Date.parse(body.expiresAt) : NaN;
  const expireAt = Number.isFinite(numericExpireAt) ? numericExpireAt : parsedExpireAt;
  return {
    valid,
    status,
    expireAt: Number.isFinite(expireAt) && expireAt > 0 ? expireAt : null,
    plan: body && (body.plan || body.licenseMode || body.license_mode) ? String(body.plan || body.licenseMode || body.license_mode) : "",
    channelRef: body && body.channelRef ? String(body.channelRef) : "",
    graceSeconds: Number.isSafeInteger(body && body.graceSeconds) ? body.graceSeconds : null,
    message: body && body.message ? String(body.message) : "",
  };
}

function createLicenseService(options = {}) {
  const statePath = options.statePath;
  if (!statePath) throw new Error("license statePath is required");
  const fetchImpl = options.fetchImpl || global.fetch;
  const activityOrigin = String(options.activityOrigin || DEFAULT_ACTIVITY_ORIGIN).replace(/\/$/, "");
  const activityPublicKeyBase64 = String(options.activityPublicKeyBase64 || "");
  const now = options.now || (() => Date.now());
  const getRawDeviceIdentity = options.getRawDeviceIdentity || readRawDeviceIdentity;
  const reverifyMs = Number(options.reverifyMs) || DEFAULT_REVERIFY_MS;
  const offlineGraceMs = Number(options.offlineGraceMs) || DEFAULT_OFFLINE_GRACE_MS;
  const clockToleranceMs = Number(options.clockToleranceMs) || DEFAULT_CLOCK_TOLERANCE_MS;
  const requestTimeoutMs = Number(options.requestTimeoutMs) || 15000;
  const appVersion = String(options.appVersion || "unknown");
  const productKey = String(options.productKey || "meicuo-moving");
  const projectKey = String(options.projectKey || options.product || DEFAULT_PROJECT_KEY);
  const mirrorPaths = Array.isArray(options.mirrorPaths)
    ? options.mirrorPaths.map((item) => path.resolve(String(item))).filter((item) => item !== path.resolve(statePath))
    : [];
  const onChange = typeof options.onChange === "function" ? options.onChange : () => {};
  let deviceContextPromise = null;
  let checkPromise = null;
  let timer = null;

  function readState() {
    for (const candidatePath of [statePath, `${statePath}.bak`]) {
      try {
        const parsed = JSON.parse(fs.readFileSync(candidatePath, "utf8"));
        if (!parsed || typeof parsed !== "object") continue;
        if (candidatePath !== statePath) atomicWriteFile(statePath, JSON.stringify(parsed, null, 2));
        return parsed;
      } catch {}
    }
    return {};
  }

  function saveState(state) {
    const next = { ...state, schemaVersion: 2 };
    // Never persist the card in plaintext, including accidental legacy fields.
    delete next.code;
    const serialized = JSON.stringify(next, null, 2);
    try {
      const previous = JSON.parse(fs.readFileSync(statePath, "utf8"));
      if (previous && typeof previous === "object" && (previous.sealedCode || previous.encryptedCode)) {
        atomicWriteFile(`${statePath}.bak`, JSON.stringify(previous, null, 2));
      }
    } catch {}
    atomicWriteFile(statePath, serialized);
    for (const mirrorPath of mirrorPaths) {
      try { atomicWriteFile(mirrorPath, serialized); } catch {}
    }
    return next;
  }

  async function getDeviceContext() {
    if (!deviceContextPromise) {
      deviceContextPromise = Promise.resolve().then(async () => {
        const raw = await getRawDeviceIdentity();
        return {
          deviceMaterial: String(raw || ""),
          deviceId: stableDeviceIdFromRaw(raw),
          productKey,
          projectKey,
        };
      });
    }
    return deviceContextPromise;
  }

  async function getDeviceId() {
    return (await getDeviceContext()).deviceId;
  }

  async function encryptCode(code) {
    return sealSecret(String(code), await getDeviceContext());
  }

  async function decryptCode(state) {
    if (!state || !state.sealedCode) return "";
    return openSecret(state.sealedCode, await getDeviceContext());
  }

  function estimatedServerNow(state, localNow) {
    const verifiedLocal = Number(state.lastVerifyAt) || 0;
    const verifiedServer = Number(state.lastServerAt) || verifiedLocal;
    if (!verifiedLocal) return localNow;
    return verifiedServer + Math.max(0, localNow - verifiedLocal);
  }

  function publicState(state, access = {}) {
    return {
      allowed: !!access.allowed,
      needActivate: !access.allowed,
      status: String(access.status || state.status || (state.sealedCode ? "invalid" : (state.encryptedCode ? "migration_required" : "none"))),
      expireAt: Number(state.expireAt) || null,
      plan: state.plan ? String(state.plan) : "",
      channelRef: state.channelRef ? String(state.channelRef) : "",
      licenseMode: state.licenseMode ? String(state.licenseMode) : (state.plan ? String(state.plan) : ""),
      deviceId: state.deviceId ? String(state.deviceId) : "",
      lastVerifyAt: Number(state.lastVerifyAt) || null,
      offline: !!access.offline,
      offlineGraceUntil: Number(state.lastVerifyAt) ? Number(state.lastVerifyAt) + offlineGraceMs : null,
      codePresent: !!state.sealedCode,
      projectKey,
      note: access.note ? String(access.note) : "",
    };
  }

  function emit(state, access) {
    const value = publicState(state, access);
    try { onChange(value); } catch {}
    return value;
  }

  function nonce() {
    return crypto.randomBytes(24).toString("base64url");
  }

  async function activityPost(route, body) {
    if (typeof fetchImpl !== "function") throw new Error("当前运行环境无法联网验证");
    if (!activityPublicKeyBase64) throw new Error("授权验签材料尚未就绪");
    const requestUrl = `${activityOrigin}${route}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
    try {
      const response = await fetchImpl(requestUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      return { response, requestUrl };
    } catch (error) {
      if (error && error.name === "AbortError") throw new Error("验证超时，请检查网络后重试");
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function verifyOnline(code, deviceId, action = "status") {
    const challenge = nonce();
    const route = action === "activate" ? "/api/license/activate" : "/api/license/status";
    const { response, requestUrl } = await activityPost(route, {
      projectKey,
      code,
      machineId: deviceId,
      nonce: challenge,
    });
    const verified = await verifyActivitySignedJson({
      response,
      requestUrl,
      publicKeyBase64: activityPublicKeyBase64,
      now: new Date(now()),
    });
    const body = verified.value && typeof verified.value === "object" ? verified.value : {};
    if (body.nonce !== challenge) throw new Error("授权服务响应无法验证，请稍后重试");
    const result = normalizeRemoteResult(body, verified.status);
    let serverAt = NaN;
    try { serverAt = Date.parse(response.headers && response.headers.get("x-license-date")); } catch {}
    return { ...result, serverAt: Number.isFinite(serverAt) ? serverAt : now() };
  }

  async function requestConfigTicket() {
    const state = readState();
    const deviceId = await getDeviceId();
    let code;
    try { code = await decryptCode(state); }
    catch { throw new Error("本机授权信息无法读取，请重新激活"); }
    if (!code) throw new Error("请先激活媒措Moving");
    const challenge = nonce();
    const { response, requestUrl } = await activityPost("/api/license/client-config-tickets", {
      contractVersion: ACTIVITY_TICKET_CONTRACT,
      projectKey,
      code,
      machineId: deviceId,
      nonce: challenge,
    });
    return verifyActivityResponse({
      response,
      requestUrl,
      expectedNonce: challenge,
      publicKeyBase64: activityPublicKeyBase64,
      now: new Date(now()),
    });
  }

  async function runCheck(force = false) {
    const localNow = now();
    let state = readState();
    const deviceId = await getDeviceId();
    state.deviceId = deviceId;
    const clockRollback = Number(state.lastObservedAt) > 0 && localNow + clockToleranceMs < Number(state.lastObservedAt);
    const identityMismatch = state.projectKey !== projectKey;
    state.lastObservedAt = Math.max(Number(state.lastObservedAt) || 0, localNow);

    if (!state.sealedCode) {
      if (state.encryptedCode) {
        state.status = "migration_required";
        state = saveState(state);
        return emit(state, { allowed: false, status: "migration_required", note: statusMessage("migration_required") });
      }
      state.status = "none";
      state = saveState(state);
      return emit(state, { allowed: false, status: "none", note: statusMessage("none") });
    }

    let code = "";
    try { code = await decryptCode(state); }
    catch {
      state.status = "storage_error";
      state = saveState(state);
      return emit(state, { allowed: false, status: "storage_error", note: statusMessage("storage_error") });
    }

    const due = force || identityMismatch || clockRollback || state.status !== "valid" || !state.lastVerifyAt || localNow - Number(state.lastVerifyAt) >= reverifyMs;
    const locallyExpired = !!state.expireAt && estimatedServerNow(state, localNow) >= Number(state.expireAt);
    if (!due && !locallyExpired) {
      state = saveState(state);
      return emit(state, { allowed: true, status: "valid" });
    }

    try {
      const remote = await verifyOnline(code, deviceId);
      if (remote.valid) {
        state = {
          ...state,
          status: "valid",
          projectKey,
          expireAt: remote.expireAt,
          plan: remote.plan || state.plan || "",
          licenseMode: remote.plan || state.licenseMode || "",
          channelRef: remote.channelRef || state.channelRef || "",
          lastVerifyAt: localNow,
          lastServerAt: remote.serverAt,
          lastObservedAt: localNow,
          lastMessage: remote.message || "",
        };
        state = saveState(state);
        return emit(state, { allowed: true, status: "valid", note: remote.message || "" });
      }
      state = {
        ...state,
        status: remote.status,
        expireAt: remote.expireAt || state.expireAt || null,
        lastObservedAt: localNow,
        lastMessage: remote.message || statusMessage(remote.status),
      };
      state = saveState(state);
      return emit(state, { allowed: false, status: remote.status, note: remote.message || statusMessage(remote.status) });
    } catch (error) {
      const elapsed = state.lastVerifyAt ? localNow - Number(state.lastVerifyAt) : Number.POSITIVE_INFINITY;
      const withinGrace = !identityMismatch && !clockRollback && state.status === "valid" && elapsed >= 0 && elapsed <= offlineGraceMs && !locallyExpired;
      if (withinGrace) {
        state = saveState(state);
        return emit(state, { allowed: true, status: "valid", offline: true, note: "网络暂不可用，当前处于 15 分钟离线宽限期" });
      }
      const blockedStatus = clockRollback ? "clock_error" : "offline_locked";
      state.status = blockedStatus;
      state.lastMessage = error && error.message ? String(error.message) : statusMessage(blockedStatus);
      state = saveState(state);
      return emit(state, { allowed: false, status: blockedStatus, note: `${statusMessage(blockedStatus)}（${state.lastMessage}）` });
    }
  }

  async function checkAccess(force = false) {
    // ★ DEV-ONLY 授权跳过(可逆, env 开关): SHOTFUN_SKIP_LICENSE=1 时直接放行,
    //   经 emit 走正常 publicState + license:changed 广播, 主进程 requireLicenseAccess
    //   与 renderer 激活门同时打开。默认(无此 env)行为/Windows 分发完全不变。
    if (process.env.SHOTFUN_SKIP_LICENSE === "1") {
      return emit(readState(), { allowed: true, status: "valid", note: "开发模式跳过授权(SHOTFUN_SKIP_LICENSE=1)" });
    }
    if (checkPromise) return checkPromise;
    checkPromise = runCheck(force).finally(() => { checkPromise = null; });
    return checkPromise;
  }

  async function activate(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) return { ok: false, message: "请输入激活码" };
    if (code.length > 160) return { ok: false, message: "激活码格式不正确" };
    const deviceId = await getDeviceId();
    try {
      const remote = await verifyOnline(code, deviceId, "activate");
      if (!remote.valid) return { ok: false, message: remote.message || statusMessage(remote.status), status: remote.status };
      const localNow = now();
      const current = readState();
      const state = saveState({
        ...current,
        sealedCode: await encryptCode(code),
        encryptedCode: undefined,
        encryption: "device-bound-aes-256-gcm",
        projectKey,
        deviceId,
        status: "valid",
        expireAt: remote.expireAt,
        plan: remote.plan || "",
        licenseMode: remote.plan || "",
        channelRef: remote.channelRef || "",
        lastVerifyAt: localNow,
        lastServerAt: remote.serverAt,
        lastObservedAt: localNow,
        lastMessage: remote.message || "",
      });
      const value = emit(state, { allowed: true, status: "valid", note: remote.message || "激活成功" });
      return { ok: true, message: remote.message || "激活成功", state: value };
    } catch (error) {
      return { ok: false, message: `联网验证失败：${(error && error.message) || error}` };
    }
  }

  async function clear() {
    const state = saveState({ projectKey, deviceId: await getDeviceId(), status: "none", lastObservedAt: now() });
    for (const candidatePath of [`${statePath}.bak`, ...mirrorPaths.map((item) => `${item}.bak`)]) {
      try { fs.rmSync(candidatePath, { force: true }); } catch {}
    }
    return emit(state, { allowed: false, status: "none", note: statusMessage("none") });
  }

  function start() {
    if (timer) return;
    void checkAccess(true);
    timer = setInterval(() => { void checkAccess(false); }, 30 * 1000);
    if (timer && typeof timer.unref === "function") timer.unref();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { activate, checkAccess, clear, getDeviceId, requestConfigTicket, start, stop, verifyOnline, readState };
}

module.exports = {
  DEFAULT_ACTIVITY_ORIGIN,
  DEFAULT_PROJECT_KEY,
  DEFAULT_REVERIFY_MS,
  DEFAULT_OFFLINE_GRACE_MS,
  createLicenseService,
  stableDeviceIdFromRaw,
};
