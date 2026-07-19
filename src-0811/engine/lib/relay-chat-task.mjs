import { createHash } from "node:crypto";

export async function runChatTask(options, deps = {}) {
  const content = text(options?.content);
  const taskCode = text(options?.taskCode);
  const projectCode = text(options?.projectCode);
  if (!content) throw new Error("生产文本任务缺少 content");
  if (!taskCode) throw new Error("生产文本任务缺少 taskCode");
  const model = text(process.env.SHOTFUN_CHAT_MODEL || options?.model);
  const baseUrl = text(options?.baseUrl || process.env.FANZI_BASE_URL).replace(/\/+$/, "");
  const apiKey = text(options?.apiKey || process.env.FANZI_KEY);
  const requestId = createHash("sha256").update(`${projectCode}\n${taskCode}\n${content}`).digest("hex");
  const request = { provider: "xiaofan-relay", endpoint: baseUrl ? `${baseUrl}/chat/completions` : "", model: model || null, taskCode, requestId };
  if (options?.dryRun) return { ok: true, dryRun: true, request, text: "", taskNo: "" };
  if (!baseUrl || !apiKey) throw new Error("缺 FANZI_BASE_URL/FANZI_KEY，未提交生产文本任务");
  if (!model) throw new Error("缺文本模型；请在软件设置中配置默认文本模型");

  const controller = new AbortController();
  const timeoutMs = positiveInteger(options?.timeoutMs, 240_000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await (deps.fetch || globalThis.fetch)(request.endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": requestId,
        "X-Client-Request-Id": requestId,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: "严格执行用户提供的生产提示词、输出结构和字段约束。只返回要求的 JSON，不得解释、删减字段或擅自改变名称。" },
          { role: "user", content },
        ],
        max_tokens: positiveInteger(options?.maxTokens, 32_000),
      }),
    });
  } catch (error) {
    if (error?.name === "AbortError") throw new Error(`生产文本任务超过 ${Math.round(timeoutMs / 1000)} 秒；状态未知，禁止自动重交`);
    throw new Error(`生产文本任务请求失败: ${error?.message || error}`);
  } finally {
    clearTimeout(timer);
  }
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { body = raw; }
  if (!response.ok) throw new Error(`生产文本任务 HTTP ${response.status}: ${text(body?.error?.message || body?.message || raw).slice(0, 500)}`);
  const reply = extractReplyText(body);
  if (!reply) throw new Error("生产文本模型成功响应但没有可解析正文");
  return { ok: true, text: reply, taskNo: `relay-${requestId.slice(0, 20)}`, request, raw: body };
}

function extractReplyText(body) {
  const direct = body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? body?.output_text ?? body?.data?.output_text;
  if (typeof direct === "string") return direct.trim();
  if (Array.isArray(direct)) return direct.map((item) => text(item?.text || item?.content || item)).filter(Boolean).join("\n");
  if (Array.isArray(body?.output)) return body.output.flatMap((item) => Array.isArray(item?.content) ? item.content : []).map((item) => text(item?.text || item?.content)).filter(Boolean).join("\n");
  return "";
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function text(value) { return String(value ?? "").trim(); }
