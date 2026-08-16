const crypto = require("node:crypto");
const http = require("node:http");

const MAX_REQUEST_BYTES = 900_000;
const MAX_RESPONSE_BYTES = 2_000_000;
const TASK_ID_PATTERN = /^[A-Za-z0-9._:-]{1,200}$/;

class ManagedMediaBrokerError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "ManagedMediaBrokerError";
    this.code = code;
    this.status = status;
  }
}

function fail(code, message, status) {
  throw new ManagedMediaBrokerError(code, message, status);
}

function normalizeHttpsBase(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

function resolveManagedMediaRoute(projection, requestedModel) {
  const model = String(requestedModel || "").trim();
  const row = (Array.isArray(projection?.models) ? projection.models : []).find((item) =>
    item?.model === model && item?.kind === "video.generate"
  );
  const connection = row && (Array.isArray(projection?.connections) ? projection.connections : [])
    .find((item) => item?.id === row.connectionId && item?.serviceId === "omnihi-main");
  const baseURL = normalizeHttpsBase(connection?.baseURL);
  if (!row || !connection || connection.apiFormat !== "omnihi_media" || !baseURL) return null;
  return Object.freeze({
    model,
    connectionId: String(connection.id),
    serviceId: "omnihi-main",
    apiFormat: "omnihi_media",
    baseURL,
  });
}

function equalBearer(expected, authorization) {
  const actual = String(authorization || "").replace(/^Bearer\s+/i, "");
  const left = Buffer.from(String(expected || ""));
  const right = Buffer.from(actual);
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

function safeJson(value, depth = 0) {
  if (depth > 12 || value == null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => safeJson(item, depth + 1));
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (/(?:authorization|credential|api[_-]?key|token|secret|password)/i.test(key)) result[key] = "[redacted]";
    else result[key] = safeJson(item, depth + 1);
  }
  return result;
}

async function readRequestJson(request) {
  if (!/^application\/json(?:;|$)/i.test(String(request.headers["content-type"] || ""))) {
    fail("MEDIA_INPUT_INVALID", "视频请求格式无效", 415);
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_REQUEST_BYTES) fail("MEDIA_INPUT_TOO_LARGE", "视频请求内容过大", 413);
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid");
    return value;
  } catch {
    fail("MEDIA_INPUT_INVALID", "视频请求格式无效", 400);
  }
}

async function readResponseJson(response) {
  const declared = Number(response.headers?.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    fail("MEDIA_PROVIDER_INVALID", "视频服务响应异常", 502);
  }
  const chunks = [];
  let length = 0;
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      length += chunk.length;
      if (length > MAX_RESPONSE_BYTES) {
        try { await reader.cancel(); } catch {}
        fail("MEDIA_PROVIDER_INVALID", "视频服务响应异常", 502);
      }
      chunks.push(chunk);
    }
  } else {
    const chunk = Buffer.from(await response.arrayBuffer());
    if (chunk.length > MAX_RESPONSE_BYTES) fail("MEDIA_PROVIDER_INVALID", "视频服务响应异常", 502);
    chunks.push(chunk);
  }
  try { return safeJson(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
  catch { fail("MEDIA_PROVIDER_INVALID", "视频服务响应异常", 502); }
}

function matchRoute(method, requestUrl) {
  let url;
  try { url = new URL(requestUrl, "http://127.0.0.1"); }
  catch { return null; }
  if (url.search || url.hash) return null;
  if (method === "GET" && url.pathname === "/media/v1/models") return { method, suffix: "/models", body: false };
  if (method === "POST" && url.pathname === "/media/v1/videos/generations") {
    return { method, suffix: "/videos/generations", body: true };
  }
  if (method === "POST" && url.pathname === "/media/v1/paid-task-quotes") {
    return { method, local: "paid-task-quote", body: true };
  }
  const job = /^\/media\/v1\/jobs\/([^/]+)$/.exec(url.pathname);
  if (method === "GET" && job) {
    let taskId = "";
    try { taskId = decodeURIComponent(job[1]); } catch { return null; }
    if (!TASK_ID_PATTERN.test(taskId)) return null;
    return { method, suffix: `/jobs/${encodeURIComponent(taskId)}`, body: false };
  }
  return null;
}

function createManagedMediaBroker(options = {}) {
  const upstreamBaseUrl = normalizeHttpsBase(options.upstreamBaseUrl);
  const upstreamToken = String(options.upstreamToken || "");
  const authToken = String(options.authToken || crypto.randomBytes(32).toString("base64url"));
  const fetchImpl = options.fetchImpl || global.fetch;
  const quotePaidTasks = options.quotePaidTasks;
  if (!upstreamBaseUrl || !upstreamToken || typeof fetchImpl !== "function") {
    throw new Error("视频服务自动配置不完整");
  }
  let server = null;
  let origin = "";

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

  async function forward(request, response, route) {
    const body = route.body ? await readRequestJson(request) : null;
    const controller = new AbortController();
    request.once("aborted", () => controller.abort());
    const upstream = await fetchImpl(`${upstreamBaseUrl}${route.suffix}`, {
      method: route.method,
      redirect: "error",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${upstreamToken}`,
        ...(route.body ? { "Content-Type": "application/json" } : {}),
      },
      ...(route.body ? { body: JSON.stringify(body) } : {}),
    });
    send(response, upstream.status || 502, await readResponseJson(upstream));
  }

  async function quote(request, response) {
    if (typeof quotePaidTasks !== "function") {
      fail("PAID_TASK_QUOTE_UNAVAILABLE", "付费预检暂时不可用", 503);
    }
    const body = await readRequestJson(request);
    try {
      const result = await quotePaidTasks(body);
      send(response, 200, safeJson(result));
    } catch (error) {
      const allowed = new Set([
        "AI_CREDIT_INSUFFICIENT",
        "AI_CREDIT_ACCOUNT_LINK_REQUIRED",
        "PAID_TASK_MODEL_NOT_ALLOWED",
        "PAID_TASK_PRICE_UNAVAILABLE",
        "PAID_TASK_QUOTE_INPUT_INVALID",
        "PAID_TASK_QUOTE_UNAVAILABLE",
        "LICENSE_REQUIRED",
        "CONFIG_INVALID",
      ]);
      const code = allowed.has(error?.code) ? error.code : "PAID_TASK_QUOTE_UNAVAILABLE";
      const status = code === "LICENSE_REQUIRED" ? 401
        : code === "AI_CREDIT_ACCOUNT_LINK_REQUIRED" ? 404
          : code === "PAID_TASK_QUOTE_INPUT_INVALID" ? 422
            : ["PAID_TASK_MODEL_NOT_ALLOWED", "PAID_TASK_PRICE_UNAVAILABLE"].includes(code) ? 409
              : 503;
      fail(code, String(error?.message || "付费预检暂时不可用"), status);
    }
  }

  async function start() {
    if (server) return { origin, baseUrl: `${origin}/media/v1`, authToken, apiFormat: "omnihi_media" };
    server = http.createServer(async (request, response) => {
      try {
        if (!equalBearer(authToken, request.headers.authorization) || request.headers.origin) {
          fail("MEDIA_BROKER_UNAUTHORIZED", "本机视频服务拒绝了请求", 401);
        }
        const route = matchRoute(request.method, request.url);
        if (!route) fail("MEDIA_ROUTE_NOT_FOUND", "not found", 404);
        if (route.local === "paid-task-quote") await quote(request, response);
        else await forward(request, response, route);
      } catch (error) {
        const known = error instanceof ManagedMediaBrokerError;
        send(response, known ? error.status : 503, {
          error: {
            code: known ? error.code : "MEDIA_BROKER_UNAVAILABLE",
            message: known ? error.message : "视频服务暂时不可用",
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
    return { origin, baseUrl: `${origin}/media/v1`, authToken, apiFormat: "omnihi_media" };
  }

  async function stop() {
    const closing = server;
    server = null;
    origin = "";
    if (closing) await new Promise((resolve) => closing.close(resolve));
  }

  return { authToken, start, stop };
}

module.exports = {
  MAX_REQUEST_BYTES,
  MAX_RESPONSE_BYTES,
  ManagedMediaBrokerError,
  createManagedMediaBroker,
  resolveManagedMediaRoute,
};
