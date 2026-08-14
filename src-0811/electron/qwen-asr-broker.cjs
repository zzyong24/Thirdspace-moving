const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const QWEN_ORIGIN = "https://dashscope.aliyuncs.com";
const QWEN_BASE_URL = `${QWEN_ORIGIN}/compatible-mode/v1`;
const SERVICE_ID = "qwen-asr-main";
const CAPABILITY = "transcribe.audio";
const CONNECTION_ID = "qwen-asr";
const API_FORMAT = "qwen_chat_audio";
const MODEL = "qwen3-asr-flash";
const MAX_DURATION_SECONDS = 300;
const MAX_BYTES = 10_485_760;
const CHARGE_UNITS = 25_000;
const MAX_LOCAL_REQUEST_BYTES = 16_384;
const MAX_QWEN_RESPONSE_BYTES = 300_000;

class QwenAsrBrokerError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "QwenAsrBrokerError";
    this.code = code;
    this.status = status;
  }
}

function fail(code, message, status) {
  throw new QwenAsrBrokerError(code, message, status);
}

function normalizedHttpsBase(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

function resolveQwenAsrRoute(projection) {
  const services = Array.isArray(projection?.services) ? projection.services : [];
  const connections = Array.isArray(projection?.connections) ? projection.connections : [];
  const models = Array.isArray(projection?.models) ? projection.models : [];
  const service = services.find((item) =>
    item?.id === SERVICE_ID && item?.provider === "qwen" && item?.managed === true &&
    item?.credentialLifecycle === "per_request"
  );
  const connection = connections.find((item) => item?.id === CONNECTION_ID && item?.serviceId === SERVICE_ID);
  const model = models.find((item) =>
    item?.connectionId === CONNECTION_ID && item?.kind === CAPABILITY &&
    item?.model === MODEL && item?.isDefault === true
  );
  const baseURL = normalizedHttpsBase(connection?.baseURL);
  if (
    !service || !connection || !model || connection.apiFormat !== API_FORMAT ||
    baseURL !== QWEN_BASE_URL
  ) return null;
  return {
    serviceId: SERVICE_ID,
    capability: CAPABILITY,
    provider: "qwen",
    connectionId: CONNECTION_ID,
    baseURL,
    apiFormat: API_FORMAT,
    model: MODEL,
    maxDurationSeconds: MAX_DURATION_SECONDS,
    maxBytes: MAX_BYTES,
    chargeUnits: CHARGE_UNITS,
  };
}

function equalToken(expected, authorization) {
  const actual = String(authorization || "").replace(/^Bearer\s+/, "");
  const left = Buffer.from(String(expected || ""));
  const right = Buffer.from(actual);
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

function validateLocalAudioPath(input) {
  const value = String(input || "");
  if (!path.isAbsolute(value) || !/^asr-[a-z0-9._-]+\.mp3$/i.test(path.basename(value))) {
    fail("ASR_INPUT_INVALID", "语音文件无法验证");
  }
  let actual;
  let tempRoot;
  try {
    actual = fs.realpathSync(value);
    tempRoot = fs.realpathSync(os.tmpdir());
  } catch {
    fail("ASR_INPUT_INVALID", "语音文件无法验证");
  }
  const relative = path.relative(tempRoot, actual);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    fail("ASR_INPUT_INVALID", "语音文件无法验证");
  }
  const stat = fs.statSync(actual);
  if (!stat.isFile() || stat.size < 1 || stat.size > MAX_BYTES) {
    fail("ASR_INPUT_LIMIT", "音频需小于 10MB");
  }
  return { path: actual, byteLength: stat.size };
}

function validateInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("ASR_INPUT_INVALID", "语音转文字请求无效");
  const keys = Object.keys(body).sort();
  const expected = ["audioPath", "durationSeconds", "idempotencyKey", "language"].sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    fail("ASR_INPUT_INVALID", "语音转文字请求无效");
  }
  const durationSeconds = body.durationSeconds;
  const idempotencyKey = String(body.idempotencyKey || "");
  const language = String(body.language || "").trim();
  if (
    !Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > MAX_DURATION_SECONDS ||
    !/^[A-Za-z0-9:_-]{8,128}$/.test(idempotencyKey) ||
    !/^[A-Za-z0-9_-]{0,16}$/.test(language)
  ) fail("ASR_INPUT_INVALID", "音频需小于 5 分钟且请求标识有效");
  return { ...validateLocalAudioPath(body.audioPath), durationSeconds, idempotencyKey, language };
}

function validateLease(value, route) {
  if (value?.contractVersion === "growth-managed-model-credential-lease-status-v1") {
    const code = value.result === "provider_unknown"
      ? "ASR_LEASE_PROVIDER_UNKNOWN"
      : value.result === "charged_expired"
        ? "ASR_LEASE_CHARGED_EXPIRED"
        : "ASR_LEASE_NOT_ISSUED";
    fail(code, value.result === "provider_unknown" ? "语音转文字授权状态仍在确认，请稍后按原任务重试" : "语音转文字授权未签发", 503);
  }
  const token = value?.credential?.type === "api_key" ? String(value.credential.token || "") : "";
  const expiresAt = Date.parse(String(value?.expiresAt || ""));
  if (
    value?.contractVersion !== "growth-managed-model-credential-lease-v1" ||
    value?.serviceId !== route.serviceId || value?.baseURL?.replace(/\/$/, "") !== route.baseURL ||
    value?.model !== route.model || value?.chargedUnits !== CHARGE_UNITS ||
    value?.limits?.maxDurationSeconds !== MAX_DURATION_SECONDS || value?.limits?.maxBytes !== MAX_BYTES ||
    !String(value?.leaseRef || "") || !token || !Number.isFinite(expiresAt) || expiresAt <= Date.now()
  ) fail("ASR_LEASE_INVALID", "语音转文字授权无法验证", 503);
  return { token, leaseRef: String(value.leaseRef), chargedUnits: value.chargedUnits };
}

function completionsUrl(baseURL) {
  return `${baseURL.replace(/\/$/, "")}/chat/completions`;
}

async function responseJsonBounded(response) {
  const declared = Number(response.headers?.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_QWEN_RESPONSE_BYTES) fail("ASR_PROVIDER_INVALID", "语音转文字服务响应异常", 503);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_QWEN_RESPONSE_BYTES) fail("ASR_PROVIDER_INVALID", "语音转文字服务响应异常", 503);
  try { return JSON.parse(bytes.toString("utf8")); }
  catch { fail("ASR_PROVIDER_INVALID", "语音转文字服务响应异常", 503); }
}

function createQwenAsrBroker(options = {}) {
  const authToken = String(options.authToken || crypto.randomBytes(32).toString("base64url"));
  const fetchImpl = options.fetchImpl || global.fetch;
  const completed = new Map();
  const inFlight = new Map();
  let server = null;
  let origin = "";

  async function performTranscription(input) {
    const projection = await options.refreshProjection();
    const route = resolveQwenAsrRoute(projection);
    if (!route) fail("ASR_ROUTE_UNAVAILABLE", "当前会员未配置语音转文字能力", 503);
    const ticket = await options.licenseService.requestConfigTicket();
    const leaseValue = await options.growthClient.createAsrLease({
      ticket: ticket?.configAccessTicket,
      idempotencyKey: input.idempotencyKey,
      durationSeconds: input.durationSeconds,
      byteLength: input.byteLength,
    });
    const lease = validateLease(leaseValue, route);
    const audio = fs.readFileSync(input.path);
    const requestedLanguage = input.language && input.language !== "zh" ? input.language : "";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Number(options.providerTimeoutMs) || 300_000);
    try {
      const response = await fetchImpl(completionsUrl(route.baseURL), {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: { Authorization: `Bearer ${lease.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: route.model,
          messages: [{
            role: "user",
            content: [{ type: "input_audio", input_audio: { data: `data:audio/mpeg;base64,${audio.toString("base64")}` } }],
          }],
          asr_options: { ...(requestedLanguage ? { language: requestedLanguage } : {}), enable_itn: true },
        }),
      });
      const value = await responseJsonBounded(response);
      const text = String(value?.choices?.[0]?.message?.content || "").trim();
      if (!response.ok || !text) fail("ASR_PROVIDER_UNAVAILABLE", "语音转文字服务暂时不可用", 503);
      return {
        contractVersion: "moving-qwen-asr-result-v1",
        text,
        language: input.language || "zh",
        durationSeconds: input.durationSeconds,
        chargedUnits: lease.chargedUnits,
        leaseRef: lease.leaseRef,
      };
    } catch (error) {
      if (error instanceof QwenAsrBrokerError) throw error;
      fail("ASR_PROVIDER_UNAVAILABLE", "语音转文字服务暂时不可用", 503);
    } finally {
      clearTimeout(timer);
      lease.token = "";
      audio.fill(0);
    }
  }

  async function transcribe({ authorization, body }) {
    if (!equalToken(authToken, authorization)) fail("ASR_BROKER_UNAUTHORIZED", "本机语音服务拒绝了请求", 401);
    if (typeof fetchImpl !== "function") fail("ASR_PROVIDER_UNAVAILABLE", "语音转文字服务暂时不可用", 503);
    const input = validateInput(body);
    const requestDigest = crypto.createHash("sha256").update(JSON.stringify({
      audioPath: input.path,
      byteLength: input.byteLength,
      durationSeconds: input.durationSeconds,
      language: input.language,
    })).digest("hex");
    const now = Date.now();
    for (const [key, entry] of completed) if (entry.expiresAt <= now) completed.delete(key);
    const cached = completed.get(input.idempotencyKey);
    if (cached) {
      if (cached.requestDigest !== requestDigest) fail("ASR_IDEMPOTENCY_CONFLICT", "语音转文字任务标识冲突", 409);
      return cached.result;
    }
    const pending = inFlight.get(input.idempotencyKey);
    if (pending) {
      if (pending.requestDigest !== requestDigest) fail("ASR_IDEMPOTENCY_CONFLICT", "语音转文字任务标识冲突", 409);
      return pending.promise;
    }
    const promise = performTranscription(input).then((result) => {
      completed.set(input.idempotencyKey, { requestDigest, result, expiresAt: Date.now() + 5 * 60_000 });
      return result;
    }).finally(() => {
      inFlight.delete(input.idempotencyKey);
    });
    inFlight.set(input.idempotencyKey, { requestDigest, promise });
    return promise;
  }

  async function readBody(request) {
    const chunks = [];
    let length = 0;
    for await (const chunk of request) {
      length += chunk.length;
      if (length > MAX_LOCAL_REQUEST_BYTES) fail("ASR_INPUT_INVALID", "语音转文字请求过大", 413);
      chunks.push(chunk);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
    catch { fail("ASR_INPUT_INVALID", "语音转文字请求无效"); }
  }

  function send(response, status, value) {
    const payload = Buffer.from(JSON.stringify(value));
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(payload.length),
      "Cache-Control": "private, no-store",
      Pragma: "no-cache",
    });
    response.end(payload);
  }

  async function start() {
    if (server) return { origin, authToken };
    server = http.createServer(async (request, response) => {
      try {
        if (request.method !== "POST" || request.url !== "/v1/transcribe") {
          send(response, 404, { error: { code: "NOT_FOUND", message: "not found" } });
          return;
        }
        const result = await transcribe({ authorization: request.headers.authorization, body: await readBody(request) });
        send(response, 200, result);
      } catch (error) {
        const known = error instanceof QwenAsrBrokerError;
        send(response, known ? error.status : 503, {
          error: {
            code: known ? error.code : "ASR_BROKER_UNAVAILABLE",
            message: known ? error.message : "语音转文字服务暂时不可用",
          },
        });
      }
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    origin = `http://127.0.0.1:${address.port}`;
    return { origin, authToken };
  }

  async function stop() {
    const closing = server;
    server = null;
    origin = "";
    if (closing) await new Promise((resolve) => closing.close(resolve));
  }

  return { authToken, start, stop, transcribe };
}

module.exports = {
  CHARGE_UNITS,
  MAX_BYTES,
  MAX_DURATION_SECONDS,
  QwenAsrBrokerError,
  createQwenAsrBroker,
  resolveQwenAsrRoute,
};
