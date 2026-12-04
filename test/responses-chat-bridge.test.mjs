import assert from "node:assert/strict";
import test from "node:test";

import module from "../src-0811/electron/responses-chat-bridge.cjs";

const {
  buildChatCompletionRequest,
  createChatStreamTranslator,
  createResponsesChatBridge,
  isLightweightConversationRequest,
} = module;

test("Responses request maps instructions, messages, tool calls and outputs to Chat Completions", () => {
  const chat = buildChatCompletionRequest({
    model: "minimax-m3",
    instructions: "You are a production agent.",
    input: [
      { role: "user", content: [{ type: "input_text", text: "Make a short film" }] },
      { type: "function_call", call_id: "call_1", name: "shell", arguments: "{\"cmd\":\"pwd\"}" },
      { type: "function_call_output", call_id: "call_1", output: "workspace" },
    ],
    tools: [{ type: "function", name: "shell", description: "Run a command", parameters: { type: "object" }, strict: true }],
    tool_choice: "auto",
    stream: true,
  });

  assert.equal(chat.model, "minimax-m3");
  assert.equal(chat.stream, true);
  assert.deepEqual(chat.messages, [
    { role: "system", content: "You are a production agent." },
    { role: "user", content: "Make a short film" },
    { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "shell", arguments: "{\"cmd\":\"pwd\"}" } }] },
    { role: "tool", tool_call_id: "call_1", content: "workspace" },
  ]);
  assert.deepEqual(chat.tools[0], {
    type: "function",
    function: { name: "shell", description: "Run a command", parameters: { type: "object" }, strict: true },
  });
});

test("bridge keeps the Growth-signed target model and converts apply_patch custom tool", () => {
  const chat = buildChatCompletionRequest({
    model: "gpt-5.5",
    input: [
      { role: "user", content: "update one file" },
      { type: "custom_tool_call", call_id: "patch_1", name: "apply_patch", input: "*** Begin Patch" },
      { type: "custom_tool_call_output", call_id: "patch_1", output: "Done" },
    ],
    tools: [{ type: "custom", name: "apply_patch", description: "Apply patch" }],
  }, { targetModel: "gpt-5.6-sol" });

  assert.equal(chat.model, "gpt-5.6-sol");
  assert.equal(chat.tools[0].function.name, "apply_patch");
  assert.deepEqual(chat.tools[0].function.parameters.required, ["input"]);
  assert.equal(chat.messages[1].tool_calls[0].function.arguments, JSON.stringify({ input: "*** Begin Patch" }));
  assert.equal(chat.messages[2].role, "tool");
});

test("parallel Responses tool calls become one Chat assistant tool_calls message", () => {
  const chat = buildChatCompletionRequest({
    model: "gpt-5.5",
    input: [
      { role: "assistant", content: "先并行读取。" },
      { type: "function_call", call_id: "call_1", name: "exec_command", arguments: '{"cmd":"pwd"}' },
      { type: "function_call", call_id: "call_2", name: "exec_command", arguments: '{"cmd":"ls"}' },
      { type: "custom_tool_call", call_id: "call_3", name: "apply_patch", input: "*** Begin Patch" },
      { type: "function_call_output", call_id: "call_1", output: "workspace" },
      { type: "function_call_output", call_id: "call_2", output: "files" },
      { type: "custom_tool_call_output", call_id: "call_3", output: "Done" },
    ],
    tools: [
      { type: "function", name: "exec_command", parameters: { type: "object" } },
      { type: "custom", name: "apply_patch" },
    ],
  });

  assert.deepEqual(chat.messages.map((message) => message.role), ["assistant", "assistant", "tool", "tool", "tool"]);
  assert.equal(chat.messages[1].tool_calls.length, 3);
  assert.deepEqual(chat.messages[1].tool_calls.map((call) => call.id), ["call_1", "call_2", "call_3"]);
  assert.equal(chat.messages[1].tool_calls[2].function.name, "apply_patch");
  assert.equal(chat.messages[1].tool_calls[2].function.arguments, JSON.stringify({ input: "*** Begin Patch" }));
  assert.deepEqual(chat.messages.slice(2).map((message) => message.tool_call_id), ["call_1", "call_2", "call_3"]);
});

test("interleaved tool call/output cycles remain separate Chat assistant groups", () => {
  const chat = buildChatCompletionRequest({
    input: [
      { type: "function_call", call_id: "call_1", name: "exec_command", arguments: "{}" },
      { type: "function_call_output", call_id: "call_1", output: "one" },
      { type: "function_call", call_id: "call_2", name: "exec_command", arguments: "{}" },
      { type: "function_call_output", call_id: "call_2", output: "two" },
    ],
  });
  assert.deepEqual(chat.messages.map((message) => message.role), ["assistant", "tool", "assistant", "tool"]);
  assert.deepEqual(chat.messages.filter((message) => message.role === "assistant").map((message) => message.tool_calls.length), [1, 1]);
});

test("bridge fails closed for tool types Chat Completions cannot represent", () => {
  assert.throws(() => buildChatCompletionRequest({
    model: "gpt-5.5",
    tools: [{ type: "web_search" }],
  }), /不支持的智能体工具类型/);
});

test("bridge explicitly removes the empty Codex tool_search shell", () => {
  const chat = buildChatCompletionRequest({
    model: "gpt-5.5",
    tools: [
      { type: "tool_search" },
      { type: "function", name: "exec_command", parameters: { type: "object" } },
    ],
  }, { targetModel: "gpt-5.6-sol" });
  assert.deepEqual(chat.tools.map((tool) => tool.function.name), ["exec_command"]);
});

test("standalone greetings and capability questions use a compact tool-free request", () => {
  const request = {
    model: "gpt-5.5",
    instructions: "x".repeat(20_000),
    input: [
      { role: "developer", content: [{ type: "input_text", text: "y".repeat(18_000) }] },
      { role: "user", content: [{ type: "input_text", text: "<environment_context>runtime</environment_context>" }] },
      { role: "user", content: [{ type: "input_text", text: "你好" }] },
      { role: "assistant", content: [{ type: "output_text", text: "你好，我是媒措Moving。" }] },
      { role: "user", content: [{ type: "input_text", text: "你能干嘛？" }] },
    ],
    tools: [{ type: "function", name: "exec_command", parameters: { type: "object" } }],
    tool_choice: "auto",
  };
  assert.equal(isLightweightConversationRequest(request), true);
  const chat = buildChatCompletionRequest(request, { targetModel: "gpt-5.6-sol" });
  assert.equal(chat.model, "gpt-5.6-sol");
  assert.equal(chat.tools, undefined);
  assert.equal(chat.tool_choice, undefined);
  assert.equal(chat.messages.length, 2);
  assert.equal(chat.messages[1].content, "你能干嘛？");
  assert.ok(JSON.stringify(chat).length < JSON.stringify(request).length * 0.2);
});

test("fixed capability wording remains lightweight while real action requests do not", () => {
  assert.equal(isLightweightConversationRequest({ input: [{ role: "user", content: "你可以做什么？" }] }), true);
  assert.equal(isLightweightConversationRequest({ input: [{ role: "user", content: "你可以做一个视频吗？" }] }), false);
});

test("creation, file and query intents keep the full agent context and tools", () => {
  for (const text of ["做一个视频", "读取这个文件", "帮我查一下模型状态"]) {
    const request = {
      model: "gpt-5.5",
      instructions: "full instructions",
      input: [{ role: "user", content: text }],
      tools: [{ type: "function", name: "exec_command", parameters: { type: "object" } }],
    };
    assert.equal(isLightweightConversationRequest(request), false, text);
    const chat = buildChatCompletionRequest(request);
    assert.equal(chat.messages[0].role, "system");
    assert.equal(chat.tools[0].function.name, "exec_command");
  }
});

test("tool history disables compact mode even when the latest text is a greeting", () => {
  assert.equal(isLightweightConversationRequest({
    input: [
      { type: "function_call", call_id: "call_1", name: "exec_command", arguments: "{}" },
      { type: "function_call_output", call_id: "call_1", output: "ok" },
      { role: "user", content: "你好" },
    ],
  }), false);
});

test("provider 402 becomes one terminal Responses failure stream", async (t) => {
  let attempts = 0;
  const bridge = await createResponsesChatBridge({
    upstreamBaseUrl: "https://provider.invalid/openai",
    upstreamToken: "managed-secret",
    targetModel: "gpt-5.6-sol",
    fetchImpl: async () => {
      attempts += 1;
      return new Response('{"error":{"message":"provider budget 0","token":"must-not-leak"}}', {
        status: 402,
        headers: { "Content-Type": "application/json" },
      });
    },
  });
  t.after(() => bridge.close());

  const response = await fetch(`${bridge.baseUrl}/responses`, {
    method: "POST",
    headers: { Authorization: `Bearer ${bridge.authToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-5.5", input: [{ role: "user", content: "你好" }], stream: true }),
  });
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.equal(attempts, 1);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  assert.match(body, /"type":"response.failed"/);
  assert.match(body, /"code":"insufficient_quota"/);
  assert.doesNotMatch(body, /provider budget|must-not-leak|provider\.invalid/);
});

test("generic upstream rejection exposes only a numeric diagnostic status", async (t) => {
  const bridge = await createResponsesChatBridge({
    upstreamBaseUrl: "https://provider.invalid/openai",
    upstreamToken: "managed-secret",
    targetModel: "gpt-5.6-sol",
    fetchImpl: async () => new Response('{"error":{"message":"private provider detail","url":"https://secret.invalid"}}', {
      status: 400,
      headers: { "Content-Type": "application/json" },
    }),
  });
  t.after(() => bridge.close());
  const response = await fetch(`${bridge.baseUrl}/responses`, {
    method: "POST",
    headers: { Authorization: `Bearer ${bridge.authToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-5.5", input: [{ role: "user", content: "制作一个短片" }], stream: true }),
  });
  const body = await response.text();
  assert.equal(response.status, 400);
  assert.match(body, /"upstream_status":400/);
  assert.doesNotMatch(body, /private provider detail|secret\.invalid|provider\.invalid/);
});

test("Chat streaming text is emitted as valid Responses SSE events", () => {
  const translator = createChatStreamTranslator({ model: "minimax-m3", responseId: "resp_test" });
  const first = translator.push({ choices: [{ delta: { content: "你" } }] });
  const second = translator.push({ choices: [{ delta: { content: "好" }, finish_reason: "stop" }], usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 } });
  const done = translator.finish();
  const events = [...first, ...second, ...done];
  assert.ok(events.some((event) => event.type === "response.output_text.delta" && event.delta === "你"));
  assert.ok(events.some((event) => event.type === "response.output_text.delta" && event.delta === "好"));
  const completed = events.find((event) => event.type === "response.completed");
  assert.equal(completed.response.status, "completed");
  assert.equal(completed.response.output_text, "你好");
  assert.deepEqual(completed.response.usage, { input_tokens: 3, output_tokens: 2, total_tokens: 5 });
});

test("Chat streaming strips split internal think tags from customer text", () => {
  const translator = createChatStreamTranslator({ model: "minimax-m3", responseId: "resp_think" });
  const events = [
    ...translator.push({ choices: [{ delta: { content: "<thi" } }] }),
    ...translator.push({ choices: [{ delta: { content: "nk>internal reasoning" } }] }),
    ...translator.push({ choices: [{ delta: { content: "</think>你好" } }] }),
    ...translator.finish(),
  ];
  const deltas = events.filter((event) => event.type === "response.output_text.delta").map((event) => event.delta).join("");
  const completed = events.find((event) => event.type === "response.completed");
  assert.equal(deltas, "你好");
  assert.equal(completed.response.output_text, "你好");
  assert.doesNotMatch(JSON.stringify(events), /internal reasoning|<think>/i);
});

test("Chat streaming ignores provider reasoning_content", () => {
  const translator = createChatStreamTranslator({ model: "minimax-m3", responseId: "resp_reasoning" });
  const events = [
    ...translator.push({ choices: [{ delta: { reasoning_content: "private chain", content: "答案" } }] }),
    ...translator.finish(),
  ];
  const completed = events.find((event) => event.type === "response.completed");
  assert.equal(completed.response.output_text, "答案");
  assert.doesNotMatch(JSON.stringify(events), /private chain/);
});

test("Chat streaming tool calls are emitted as Responses function_call items", () => {
  const translator = createChatStreamTranslator({ model: "minimax-m3", responseId: "resp_tools" });
  const events = [
    ...translator.push({ choices: [{ delta: { tool_calls: [{ index: 0, id: "call_7", type: "function", function: { name: "shell", arguments: "{\"cmd\":" } }] } }] }),
    ...translator.push({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "\"pwd\"}" } }] }, finish_reason: "tool_calls" }] }),
    ...translator.finish(),
  ];
  assert.ok(events.some((event) => event.type === "response.function_call_arguments.delta"));
  const done = events.find((event) => event.type === "response.output_item.done" && event.item.type === "function_call");
  assert.equal(done.item.call_id, "call_7");
  assert.equal(done.item.name, "shell");
  assert.equal(done.item.arguments, "{\"cmd\":\"pwd\"}");
});

test("Chat apply_patch function is restored as a Responses custom tool call", () => {
  const translator = createChatStreamTranslator({ model: "gpt-5.5", customTools: ["apply_patch"], responseId: "resp_patch" });
  const events = [
    ...translator.push({ choices: [{ delta: { tool_calls: [{ index: 0, id: "patch_7", type: "function", function: { name: "apply_patch", arguments: '{"input":"*** Begin' } }] } }] }),
    ...translator.push({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: ' Patch"}' } }] }, finish_reason: "tool_calls" }] }),
    ...translator.finish(),
  ];
  const delta = events.find((event) => event.type === "response.custom_tool_call_input.delta");
  const done = events.find((event) => event.type === "response.output_item.done" && event.item.type === "custom_tool_call");
  assert.equal(delta.delta, "*** Begin Patch");
  assert.equal(done.item.call_id, "patch_7");
  assert.equal(done.item.name, "apply_patch");
  assert.equal(done.item.input, "*** Begin Patch");
});
