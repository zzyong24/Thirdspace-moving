import assert from "node:assert/strict";
import test from "node:test";

import module from "../src-0811/electron/responses-chat-bridge.cjs";

const { buildChatCompletionRequest, createChatStreamTranslator } = module;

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
