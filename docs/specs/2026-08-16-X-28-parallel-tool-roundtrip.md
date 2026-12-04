# X-28 并行工具回传协议修复规格

- Task ID：`X-28-PARALLEL-TOOL-ROUNDTRIP`
- 日期：2026-08-16
- 状态：待审
- 上游依据：`docs/specs/2026-08-16-X-25-omnihi-agent-tools-dual-release.md`、`SERVICE_CONTRACT.md`

## 1. 真实故障证据

安装态会话 `01a00a7c-979d-78b2-9ffa-fe0a8e51d2f4` 在 2026-08-16 12:12 UTC 的第一轮模型请求成功，返回一条 assistant 文本与 5 个并行 `exec_command` function calls；5 个本机工具均以 exit code 0 完成。工具结果进入第二次 sampling 后，上游返回 `upstream_unavailable`，回合终止。

现有 `buildChatCompletionRequest` 为每个 Responses `function_call` 单独生成一条 Chat assistant 消息，随后才追加所有 tool outputs。对于同一回合的并行调用，这会形成 `assistant(call1) → assistant(call2)… → tool(call1)…`，不符合 Chat Completions 要求的一条 assistant `tool_calls[]` 后紧跟对应 tool messages 的序列。

## 2. 合同

1. 连续的 Responses `function_call` / `custom_tool_call` 必须合并为一条 Chat assistant 消息，其 `tool_calls` 按原始顺序排列。
2. 遇到首个 tool output、普通 message 或 input 结束前，桥必须 flush 当前聚合组；各 output 仍按 `call_id` 映射为 Chat tool message。
3. 若调用与输出交错，新的调用组必须在上一组 outputs 之后开始，不跨回合错误合并。
4. `custom_tool_call` 参数继续包装为 `{input}`，下一轮还原合同不变。
5. 上游非终态错误响应可增加 `upstream_status` 数字字段供主进程诊断；不得包含原始响应正文、URL、账户、凭据或用户提示词。
6. 402 单次终态失败与 X-26 轻量问答行为不得回归。

## 3. 验收

- 单测覆盖 5 个连续 function calls + 5 个 outputs，断言只有一条 assistant tool_calls 消息且顺序、call_id 正确。
- 单测覆盖 function + custom 混合与交错两组，不误合并。
- 模拟严格 Chat 上游在收到合法序列后返回最终文本；真实 Codex 0.144.5 app-server 完成“首轮两工具→本机执行→第二轮最终回答”，上游两次请求均成功且无重试。
- 87+ 全量测试、release verify 通过。
- 修复提交推送后，同一 SHA 的 macOS 正式公证包与 Windows 安装包均通过安装态冒烟并上传 artifact。
