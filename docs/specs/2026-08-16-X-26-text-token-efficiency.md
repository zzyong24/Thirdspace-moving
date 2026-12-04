# X-26 短对话 Token 与确定性失败治理规格

- Task ID：`X-26-TEXT-TOKEN-EFFICIENCY`
- 日期：2026-08-16
- 状态：待审
- 上游依据：`SERVICE_CONTRACT.md`、`docs/specs/2026-08-16-X-25-omnihi-agent-tools-dual-release.md`

## 1. 已确认问题

本机真实日志表明：一条约 264 字的消息实际消耗 `12,252` 输入 Token、`434` 输出 Token，且 `cached_input_tokens=0`。隔离抓包显示单次 `/v1/responses` 请求约 58 KB，其中包含约 21K 字符 instructions、约 25 KB developer/runtime input 与 10 个工具定义。

同一参考编号 `TXT-20260816-DE4AA2A8` 在上游明确返回 HTTP 402 后连续出现 5 次请求。当前 Responses→Chat 桥把确定性 402 继续作为非 2xx HTTP 返回，Codex 将其归类为传输断开并自动重试。

## 2. 目标与边界

1. HTTP 402/明确额度不足只允许一次上游尝试；桥必须把它转换为合法的 Responses 终态失败流，令当前回合结束而非触发网络重试。
2. 独立寒暄和固定能力问答使用轻量请求：不发送工具定义、历史工具态、运行环境块或完整工程型 instructions。
3. 轻量模式必须严格白名单、默认关闭：只接受短文本、无附件、无工具历史、无创作/查询/文件/媒体/修改/执行意图的独立问答。无法确定时走完整智能体请求。
4. 创作任务和任何需要本机能力的任务不得因省 Token 丢失工具；不得改变 Growth 模型目录、真实上游 model ID、受管凭据或钱包权威。
5. 日志只记录参考编号、模式、请求字节数、工具数量、上游状态和尝试次数；不记录用户正文、完整提示词或凭据。

## 3. 协议合同

### 3.1 确定性失败

- 上游 `402` 映射为 HTTP `200` 的 Responses SSE：`response.created` → `response.failed` → `[DONE]`。
- `response.failed.response.error.code` 固定为 `insufficient_quota`，message 使用客户语言，不回显上游 URL、账户、预算、token 或原始 JSON。
- 其他明确不可重试的 `401/403` 同样以终态失败流返回，分别使用 `authentication_error` / `permission_denied`；暂时性 `408/409/425/429/5xx` 保留现行可重试语义。
- 客户端错误投影中 `AI_CREDIT_INSUFFICIENT.retryable=false`；普通暂时性错误保持可重试。

### 3.2 轻量对话

- `isLightweightConversationRequest` 只识别固定的寒暄、感谢、告别、身份与“能做什么”类短句；长度上限 40 个 Unicode 字符。
- 任一 input 含图片、附件、`function_call`、`custom_tool_call` 或工具输出时，禁止轻量模式。允许丢弃的历史仅限同样命中轻量白名单的寒暄/感谢/告别/身份能力问答；出现其他用户或助手历史即回退完整模式。
- 除固定枚举的“你能做什么/你可以做什么”能力问法外，任一文本包含“做/生成/创建/写/改/查/读取/打开/下载/上传/视频/图片/文件/项目/运行/测试/发布/打包/删除/充值/额度”等动作或资源词时，禁止轻量模式；白名单采用完整句匹配，不能因只含其中一个词而放行。
- 轻量模式只发送固定最小 system 说明与最后一条真实用户文本；不发送 `tools`、`tool_choice`、完整 developer/runtime input。最小说明仅约束简体中文、简洁回答、客户术语和不得声称已经执行操作。
- 完整智能体模式保持 X-25 的全部工具与上下文合同。

## 4. 验收

- 单测证明：402 只产生一个终态失败流且正文脱敏；`AI_CREDIT_INSUFFICIENT.retryable=false`。
- 单测证明：“你好”“你能干嘛”进入轻量模式，输出请求无 tools，且请求体较原始请求减少至少 80%。
- 单测证明：“做一个视频”“读取文件”“帮我查一下”和带历史工具态的请求继续保留完整上下文与工具。
- 使用本机模拟上游和真实 Codex app-server 验证：402 时上游计数为 1，Codex 回合失败后不再重复请求。
- 聚焦测试与全量测试通过；执行证据写入 `docs/build/2026-08-16-X-26-text-token-efficiency.md`。

## 5. 非目标

- 不改 OmniHi/Growth 计费单价或额度账本。
- 不承诺供应商一定支持 prompt caching。
- 不对创作上下文做有损摘要。
- 不重新打包双端安装包，除非用户另行要求。
