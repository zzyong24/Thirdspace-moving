# X-26 短对话 Token 与确定性失败治理执行记录

- Task：`X-26-TEXT-TOKEN-EFFICIENCY`
- 日期：2026-08-16
- 状态：实现与本地验证通过

## 根因证据

- 成功会话实测：用户消息约 264 字，`input_tokens=12,252`、`output_tokens=434`、`cached_input_tokens=0`。
- 隔离请求抓包：原始 `/v1/responses` 约 58,320 bytes，包含约 21K 字符 instructions、约 25 KB developer/runtime input 与 10 个工具定义。
- 文本服务日志：参考编号 `TXT-20260816-DE4AA2A8` 的上游 402 连续出现 5 次，确认非用户重复发送。

## 实现

- `responses-chat-bridge.cjs`
  - 402/401/403 转为 HTTP 200 的合法 Responses SSE 终态失败流，不再制造传输断线。
  - 仅对固定完整句白名单的寒暄、感谢、告别、身份和能力问答启用轻量模式。
  - 轻量模式丢弃工具定义、运行环境噪声和完整工程型指令；任务、附件、工具历史与不确定意图继续走完整智能体。
  - 日志只输出模式、请求字节数、工具数和单次尝试标记，不输出正文或凭据。
- `codex-error-presentation.cjs`
  - `AI_CREDIT_INSUFFICIENT.retryable=false`；客户仍只看到额度与充值动作，不看到供应商或内部账户术语。

## 验证

- 聚焦契约：17/17 通过。
- 全量测试：87/87 通过。
- Release：secret scan 与 v1.0.0 stage verify 通过。
- 真实 Codex 0.144.5 app-server + 模拟 402：
  - 轻量 Chat 请求 `538 bytes`、`tools=0`；相对 58,320 bytes 样本减少约 99.1%。
  - 上游尝试数 `1`，Codex stderr 重试行 `0`；事件序列包含 `error` 后正常 `turn/completed`，未再发第二次请求。

## 边界

- 本任务没有修改 Growth/OmniHi 余额、价格或账本。
- 供应商是否支持 prompt caching 仍以其真实 usage 为准；本次节省来自确定性裁剪，不依赖缓存承诺。
- 未重新生成或上传双端安装包。
