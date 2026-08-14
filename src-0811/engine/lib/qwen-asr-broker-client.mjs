import { createHash } from "node:crypto";

const MAX_RESPONSE_BYTES = 300_000;

export function createStableAsrIdempotencyKey({ audioBytes, outPath, paidAttempt = 1 }) {
  const attempt = Number.isInteger(Number(paidAttempt)) && Number(paidAttempt) > 0 ? Number(paidAttempt) : 1;
  const digest = createHash("sha256")
    .update(Buffer.from(audioBytes))
    .update("\0")
    .update(String(outPath || ""))
    .update("\0")
    .update(String(attempt))
    .digest("hex")
    .slice(0, 48);
  return `moving-asr:${digest}`;
}

function brokerUrl(origin) {
  let url;
  try { url = new URL(String(origin || "")); }
  catch { throw new Error("本机语音服务地址无效"); }
  if (
    url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port ||
    url.username || url.password || (url.pathname !== "/" && url.pathname !== "") || url.search || url.hash
  ) throw new Error("本机语音服务地址无效");
  return new URL("/v1/transcribe", url).toString();
}

async function responseValue(response) {
  const declared = Number(response.headers?.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) throw new Error("本机语音服务响应异常");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_RESPONSE_BYTES) throw new Error("本机语音服务响应异常");
  try { return JSON.parse(bytes.toString("utf8")); }
  catch { throw new Error("本机语音服务响应异常"); }
}

export async function requestManagedAsr({
  brokerOrigin,
  brokerToken,
  audioPath,
  durationSeconds,
  language,
  idempotencyKey,
  fetchImpl = fetch,
  timeoutMs = 320_000,
}) {
  if (!brokerToken) throw new Error("本机语音服务尚未启动");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(brokerUrl(brokerOrigin), {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${brokerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ audioPath, durationSeconds, language, idempotencyKey }),
    });
    const value = await responseValue(response);
    if (!response.ok) {
      const safe = value?.error?.message;
      const error = new Error(typeof safe === "string" && safe ? safe : "语音转文字服务暂时不可用");
      error.code = String(value?.error?.code || "ASR_BROKER_UNAVAILABLE");
      throw error;
    }
    if (
      value?.contractVersion !== "moving-qwen-asr-result-v1" ||
      typeof value.text !== "string" || !value.text.trim() ||
      value.chargedUnits !== 25_000 || typeof value.leaseRef !== "string"
    ) throw new Error("本机语音服务响应异常");
    return { ...value, text: value.text.trim() };
  } finally {
    clearTimeout(timer);
  }
}
