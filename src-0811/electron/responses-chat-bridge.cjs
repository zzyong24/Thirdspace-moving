const crypto = require("node:crypto");
const http = require("node:http");

const MAX_REQUEST_BYTES = 16 * 1024 * 1024;
const SUPPORTED_CUSTOM_TOOLS = new Set(["apply_patch"]);
const LIGHTWEIGHT_MAX_CHARS = 40;
const LIGHTWEIGHT_SYSTEM_INSTRUCTION = [
  "你是媒措Moving内置创作助手。",
  "只用简体中文简短回答当前寒暄、致谢、告别、身份或能力问题。",
  "可以概括软件能帮助用户把想法、脚本或素材转成短视频、电商视频、口播及相关创作方案。",
  "不要声称已经执行任何操作，也不要提及内部系统、供应商、API、密钥、token、Growth、Activity或OmniHi。",
].join("");
const LIGHTWEIGHT_UTTERANCE = /^(?:你好|您好|嗨|哈喽|hello|hi|hey|在吗|谢谢|多谢|好的|好|ok|okay|明白了?|收到|再见|拜拜|你是谁|你叫什么|你能干嘛|你会什么|能做什么|你可以做什么|怎么称呼你)[啊呀吗呢吧哟哦！!？?。.～~]*$/i;

function textFromContent(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return String(content ?? "");
  const parts = [];
  for (const part of content) {
    if (typeof part === "string") parts.push(part);
    else if (["input_text", "output_text", "text"].includes(part?.type)) parts.push(String(part.text || ""));
    else if (part?.type === "input_image" && part.image_url) parts.push({ type: "image_url", image_url: { url: part.image_url } });
  }
  if (parts.every((part) => typeof part === "string")) return parts.join("");
  return parts.map((part) => typeof part === "string" ? { type: "text", text: part } : part);
}

function plainTextFromContent(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return String(content ?? "");
  return content.map((part) => typeof part === "string" ? part : String(part?.text || "")).join("");
}

function hasNonTextContent(content) {
  if (!Array.isArray(content)) return false;
  return content.some((part) => typeof part !== "string" && !["input_text", "output_text", "text"].includes(part?.type));
}

function isRuntimeContextMessage(item) {
  if (item?.role !== "user") return false;
  const text = plainTextFromContent(item.content);
  return /^\s*<(?:environment_context|permissions|user_instructions)\b/i.test(text)
    || /<environment_context>[\s\S]*<\/environment_context>/i.test(text);
}

function isLightweightUtterance(text) {
  const value = String(text || "").trim();
  return value.length > 0
    && [...value].length <= LIGHTWEIGHT_MAX_CHARS
    && LIGHTWEIGHT_UTTERANCE.test(value);
}

function lightweightUserText(request = {}) {
  const input = typeof request.input === "string"
    ? [{ role: "user", content: request.input }]
    : (Array.isArray(request.input) ? request.input : []);
  if (!input.length) return "";
  const userTexts = [];
  for (const item of input) {
    if (["function_call", "custom_tool_call", "function_call_output", "custom_tool_call_output"].includes(item?.type)) return "";
    if (hasNonTextContent(item?.content)) return "";
    if (isRuntimeContextMessage(item)) continue;
    if (item?.role === "user") {
      const text = plainTextFromContent(item.content).trim();
      if (!isLightweightUtterance(text)) return "";
      userTexts.push(text);
    }
  }
  return userTexts.at(-1) || "";
}

function isLightweightConversationRequest(request = {}) {
  return !!lightweightUserText(request);
}

function customToolNames(request = {}) {
  return new Set((Array.isArray(request.tools) ? request.tools : [])
    .filter((tool) => tool?.type === "custom" && SUPPORTED_CUSTOM_TOOLS.has(String(tool.name || "")))
    .map((tool) => String(tool.name)));
}

function chatTool(tool) {
  const name = String(tool?.name || tool?.function?.name || "");
  // Codex 0.144.5 会固定注入 tool_search，即使产品未注册任何延迟 MCP/插件工具。
  // Chat Completions 没有等价类型；Moving 明确不启用动态工具，故只剔除这个空壳。
  if (tool?.type === "tool_search" && !name) return null;
  if (tool?.type === "function") {
    return {
      type: "function",
      function: {
        name,
        description: String(tool.description || tool.function?.description || ""),
        parameters: tool.parameters || tool.function?.parameters || { type: "object", properties: {} },
        ...(tool.strict !== undefined || tool.function?.strict !== undefined
          ? { strict: tool.strict ?? tool.function.strict }
          : {}),
      },
    };
  }
  if (tool?.type === "custom" && SUPPORTED_CUSTOM_TOOLS.has(name)) {
    return {
      type: "function",
      function: {
        name,
        description: String(tool.description || "Apply a patch to workspace files."),
        parameters: {
          type: "object",
          properties: { input: { type: "string", description: "完整补丁文本" } },
          required: ["input"],
          additionalProperties: false,
        },
      },
    };
  }
  throw new Error("不支持的智能体工具类型");
}

function buildChatCompletionRequest(request = {}, { targetModel } = {}) {
  const lightweightText = lightweightUserText(request);
  const lightweight = !!lightweightText;
  const messages = [];
  if (lightweight) {
    messages.push({ role: "system", content: LIGHTWEIGHT_SYSTEM_INSTRUCTION });
    messages.push({ role: "user", content: lightweightText });
  } else if (request.instructions) {
    messages.push({ role: "system", content: String(request.instructions) });
  }
  const input = typeof request.input === "string"
    ? [{ role: "user", content: request.input }]
    : (Array.isArray(request.input) ? request.input : []);
  let pendingToolCalls = [];
  const flushToolCalls = () => {
    if (!pendingToolCalls.length) return;
    messages.push({ role: "assistant", content: null, tool_calls: pendingToolCalls });
    pendingToolCalls = [];
  };
  for (const item of lightweight ? [] : input) {
    if (item?.type === "function_call") {
      pendingToolCalls.push({
        id: String(item.call_id || item.id || crypto.randomUUID()),
        type: "function",
        function: { name: String(item.name || ""), arguments: String(item.arguments || "") },
      });
      continue;
    }
    if (item?.type === "custom_tool_call") {
      pendingToolCalls.push({
        id: String(item.call_id || item.id || crypto.randomUUID()),
        type: "function",
        function: { name: String(item.name || ""), arguments: JSON.stringify({ input: String(item.input || "") }) },
      });
      continue;
    }
    flushToolCalls();
    if (item?.type === "function_call_output" || item?.type === "custom_tool_call_output") {
      messages.push({ role: "tool", tool_call_id: String(item.call_id || ""), content: textFromContent(item.output) });
      continue;
    }
    if (item?.role) messages.push({ role: String(item.role), content: textFromContent(item.content) });
  }
  flushToolCalls();
  const result = {
    model: String(targetModel || request.model || ""),
    messages,
    stream: request.stream !== false,
  };
  if (result.stream) result.stream_options = { include_usage: true };
  if (!lightweight && Array.isArray(request.tools) && request.tools.length) {
    result.tools = request.tools.map(chatTool).filter(Boolean);
  }
  if (!lightweight && request.tool_choice !== undefined) {
    result.tool_choice = request.tool_choice?.type === "function" && request.tool_choice?.name
      ? { type: "function", function: { name: request.tool_choice.name } }
      : request.tool_choice;
  }
  if (request.temperature !== undefined) result.temperature = request.temperature;
  if (request.top_p !== undefined) result.top_p = request.top_p;
  if (request.max_output_tokens !== undefined) result.max_tokens = request.max_output_tokens;
  return result;
}

function terminalFailureForStatus(status) {
  if (status === 402) return {
    code: "insufficient_quota",
    message: "当前 AI 额度不足，模型没有开始生成，本次不会重复扣费。请先充值后重试。",
  };
  if (status === 401) return { code: "authentication_error", message: "当前创作能力尚未准备好，请稍后重试。" };
  if (status === 403) return { code: "permission_denied", message: "当前创作能力暂不可用，请联系管理员。" };
  return null;
}

function responseFailureEnvelope({ model, status, error = null, responseId }) {
  return {
    id: responseId,
    object: "response",
    created_at: Math.floor(Date.now() / 1000),
    status,
    error,
    incomplete_details: null,
    instructions: null,
    max_output_tokens: null,
    model: String(model || ""),
    output: [],
    output_text: "",
    parallel_tool_calls: true,
    previous_response_id: null,
    reasoning: { effort: null, summary: null },
    store: false,
    temperature: null,
    text: { format: { type: "text" } },
    tool_choice: "auto",
    tools: [],
    top_p: null,
    truncation: "disabled",
    usage: null,
    user: null,
    metadata: {},
  };
}

function writeTerminalFailure(response, { model, code, message }) {
  const responseId = `resp_${crypto.randomUUID().replace(/-/g, "")}`;
  response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  sseWrite(response, {
    type: "response.created",
    response: responseFailureEnvelope({ model, status: "in_progress", responseId }),
  });
  sseWrite(response, {
    type: "response.failed",
    response: responseFailureEnvelope({ model, status: "failed", responseId, error: { code, message } }),
  });
  response.end("data: [DONE]\n\n");
}

function normalizeUsage(usage) {
  if (!usage) return null;
  return {
    input_tokens: Number(usage.prompt_tokens || 0),
    output_tokens: Number(usage.completion_tokens || 0),
    total_tokens: Number(usage.total_tokens || 0),
  };
}

function createInternalThinkFilter() {
  const open = "<think>";
  const close = "</think>";
  let buffer = "";
  let inside = false;

  function longestTagPrefixSuffix(value, tag) {
    const lower = value.toLowerCase();
    for (let size = Math.min(tag.length - 1, value.length); size > 0; size -= 1) {
      if (lower.endsWith(tag.slice(0, size))) return size;
    }
    return 0;
  }

  function push(value) {
    buffer += String(value || "");
    let visible = "";
    while (buffer) {
      const lower = buffer.toLowerCase();
      if (inside) {
        const end = lower.indexOf(close);
        if (end >= 0) {
          buffer = buffer.slice(end + close.length);
          inside = false;
          continue;
        }
        const keep = longestTagPrefixSuffix(buffer, close);
        buffer = keep ? buffer.slice(-keep) : "";
        break;
      }
      const start = lower.indexOf(open);
      if (start >= 0) {
        visible += buffer.slice(0, start);
        buffer = buffer.slice(start + open.length);
        inside = true;
        continue;
      }
      const keep = longestTagPrefixSuffix(buffer, open);
      visible += keep ? buffer.slice(0, -keep) : buffer;
      buffer = keep ? buffer.slice(-keep) : "";
      break;
    }
    return visible;
  }

  function finish() {
    const visible = inside ? "" : buffer;
    buffer = "";
    inside = false;
    return visible;
  }

  return { push, finish };
}

function createChatStreamTranslator({ model, customTools = [], responseId = `resp_${crypto.randomUUID().replace(/-/g, "")}` } = {}) {
  const createdAt = Math.floor(Date.now() / 1000);
  const messageId = `msg_${crypto.randomUUID().replace(/-/g, "")}`;
  const output = [];
  const toolCalls = new Map();
  let text = "";
  let usage = null;
  let started = false;
  let messageStarted = false;
  let finished = false;
  const thinkFilter = createInternalThinkFilter();
  const customNames = new Set(customTools);

  const response = (status) => ({
    id: responseId,
    object: "response",
    created_at: createdAt,
    status,
    error: null,
    incomplete_details: null,
    instructions: null,
    max_output_tokens: null,
    model: String(model || ""),
    output: output.map((item) => ({ ...item })),
    output_text: text,
    parallel_tool_calls: true,
    previous_response_id: null,
    reasoning: { effort: null, summary: null },
    store: false,
    temperature: null,
    text: { format: { type: "text" } },
    tool_choice: "auto",
    tools: [],
    top_p: null,
    truncation: "disabled",
    usage: status === "completed" ? (usage || { input_tokens: 0, output_tokens: 0, total_tokens: 0 }) : null,
    user: null,
    metadata: {},
  });

  function begin(events) {
    if (started) return;
    started = true;
    events.push({ type: "response.created", response: response("in_progress") });
  }

  function beginMessage(events) {
    if (messageStarted) return;
    messageStarted = true;
    const item = { id: messageId, type: "message", status: "in_progress", role: "assistant", content: [] };
    output.push(item);
    events.push({ type: "response.output_item.added", output_index: output.length - 1, item: { ...item } });
    const part = { type: "output_text", text: "", annotations: [], logprobs: [] };
    events.push({ type: "response.content_part.added", item_id: messageId, output_index: output.length - 1, content_index: 0, part });
  }

  function push(chunk = {}) {
    if (finished) return [];
    const events = [];
    begin(events);
    if (chunk.usage) usage = normalizeUsage(chunk.usage);
    for (const choice of Array.isArray(chunk.choices) ? chunk.choices : []) {
      const delta = choice?.delta || {};
      const content = thinkFilter.push(typeof delta.content === "string" ? delta.content : "");
      if (content) {
        beginMessage(events);
        text += content;
        events.push({
          type: "response.output_text.delta",
          item_id: messageId,
          output_index: output.findIndex((item) => item.id === messageId),
          content_index: 0,
          delta: content,
          logprobs: [],
        });
      }
      for (const callDelta of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
        const index = Number(callDelta.index || 0);
        let call = toolCalls.get(index);
        if (!call) {
          call = {
            id: `fc_${crypto.randomUUID().replace(/-/g, "")}`,
            type: "function_call",
            status: "in_progress",
            call_id: String(callDelta.id || `call_${crypto.randomUUID().replace(/-/g, "")}`),
            name: "",
            arguments: "",
          };
          toolCalls.set(index, call);
          output.push(call);
        }
        if (callDelta.id) call.call_id = String(callDelta.id);
        if (callDelta.function?.name) call.name += String(callDelta.function.name);
        const args = String(callDelta.function?.arguments || "");
        if (args) call.arguments += args;
      }
    }
    return events;
  }

  function finish() {
    if (finished) return [];
    finished = true;
    const events = [];
    begin(events);
    const trailing = thinkFilter.finish();
    if (trailing) {
      beginMessage(events);
      text += trailing;
      events.push({
        type: "response.output_text.delta",
        item_id: messageId,
        output_index: output.findIndex((item) => item.id === messageId),
        content_index: 0,
        delta: trailing,
        logprobs: [],
      });
    }
    if (messageStarted) {
      const index = output.findIndex((item) => item.id === messageId);
      const item = output[index];
      item.status = "completed";
      item.content = [{ type: "output_text", text, annotations: [], logprobs: [] }];
      events.push({ type: "response.output_text.done", item_id: messageId, output_index: index, content_index: 0, text, logprobs: [] });
      events.push({ type: "response.content_part.done", item_id: messageId, output_index: index, content_index: 0, part: item.content[0] });
      events.push({ type: "response.output_item.done", output_index: index, item: { ...item } });
    }
    for (const call of toolCalls.values()) {
      const index = output.findIndex((item) => item.id === call.id);
      const isCustom = customNames.has(call.name);
      if (isCustom) {
        let input = call.arguments;
        try {
          const parsed = JSON.parse(call.arguments || "{}");
          input = String(parsed.input ?? parsed.patch ?? parsed.__arg1 ?? "");
        } catch {}
        call.type = "custom_tool_call";
        call.input = input;
        delete call.arguments;
        events.push({ type: "response.output_item.added", output_index: index, item: { ...call, status: "in_progress", input: "" } });
        if (input) events.push({ type: "response.custom_tool_call_input.delta", item_id: call.id, call_id: call.call_id, output_index: index, delta: input });
        events.push({ type: "response.custom_tool_call_input.done", item_id: call.id, call_id: call.call_id, output_index: index, input });
      } else {
        events.push({ type: "response.output_item.added", output_index: index, item: { ...call, status: "in_progress", arguments: "" } });
        if (call.arguments) events.push({ type: "response.function_call_arguments.delta", item_id: call.id, output_index: index, delta: call.arguments });
        events.push({ type: "response.function_call_arguments.done", item_id: call.id, output_index: index, arguments: call.arguments });
      }
      call.status = "completed";
      events.push({ type: "response.output_item.done", output_index: index, item: { ...call } });
    }
    events.push({ type: "response.completed", response: response("completed") });
    return events;
  }

  return { push, finish };
}

function upstreamChatUrl(baseUrl) {
  const base = new URL(String(baseUrl || ""));
  base.pathname = `${base.pathname.replace(/\/+$/, "")}/`;
  return new URL("chat/completions", base).toString();
}

function sseWrite(response, event) {
  response.write(`data: ${JSON.stringify(event)}\n\n`);
}

async function streamChatResponse(upstream, response, model, customTools) {
  const translator = createChatStreamTranslator({ model, customTools });
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of upstream.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let split;
    while ((split = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, split).trim();
      buffer = buffer.slice(split + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let parsed;
      try { parsed = JSON.parse(data); } catch { continue; }
      for (const event of translator.push(parsed)) sseWrite(response, event);
    }
  }
  for (const event of translator.finish()) sseWrite(response, event);
  response.end("data: [DONE]\n\n");
}

async function createResponsesChatBridge({ upstreamBaseUrl, upstreamToken, targetModel, fetchImpl = fetch } = {}) {
  if (!upstreamBaseUrl || !upstreamToken) throw new Error("文字模型桥接配置不完整");
  const authToken = crypto.randomBytes(32).toString("base64url");
  const server = http.createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    if (request.method !== "POST" || request.url !== "/v1/responses") {
      response.writeHead(404, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: { code: "not_found", message: "Not found" } }));
      return;
    }
    if (request.headers.authorization !== `Bearer ${authToken}` || request.headers.origin) {
      response.writeHead(401, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: { code: "unauthorized", message: "Unauthorized" } }));
      return;
    }
    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_REQUEST_BYTES) throw new Error("请求内容过大");
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const controller = new AbortController();
      request.once("aborted", () => controller.abort());
      const chatRequest = buildChatCompletionRequest(body, { targetModel });
      console.log(`[responses-chat-bridge] request mode=${isLightweightConversationRequest(body) ? "lightweight" : "agent"} bytes=${Buffer.byteLength(JSON.stringify(chatRequest))} tools=${Array.isArray(chatRequest.tools) ? chatRequest.tools.length : 0} attempt=1`);
      const upstream = await fetchImpl(upstreamChatUrl(upstreamBaseUrl), {
        method: "POST",
        headers: { Authorization: `Bearer ${upstreamToken}`, "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify(chatRequest),
        signal: controller.signal,
      });
      if (!upstream.ok || !upstream.body) {
        const terminalFailure = terminalFailureForStatus(upstream.status);
        if (terminalFailure) {
          writeTerminalFailure(response, { model: body.model, ...terminalFailure });
          return;
        }
        response.writeHead(upstream.status || 502, { "Content-Type": "application/json" });
        response.end(JSON.stringify({
          error: {
            code: "upstream_unavailable",
            message: "文字模型服务暂时无法完成请求，请稍后重试",
            upstream_status: Number(upstream.status || 502),
          },
        }));
        return;
      }
      response.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      await streamChatResponse(upstream, response, body.model, customToolNames(body));
    } catch (error) {
      console.warn(`[responses-chat-bridge] ${String(error?.message || "bridge request failed").slice(0, 240)}`);
      if (response.headersSent) {
        sseWrite(response, { type: "error", error: { code: "bridge_error", message: "文字模型服务暂时无法完成请求，请稍后重试" } });
        response.end();
      } else {
        response.writeHead(error?.message === "请求内容过大" ? 413 : 400, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: { code: "invalid_request", message: error?.message === "请求内容过大" ? error.message : "请求格式无效" } }));
      }
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  return {
    origin,
    baseUrl: `${origin}/v1`,
    authToken,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

module.exports = {
  buildChatCompletionRequest,
  createChatStreamTranslator,
  createResponsesChatBridge,
  isLightweightConversationRequest,
};
