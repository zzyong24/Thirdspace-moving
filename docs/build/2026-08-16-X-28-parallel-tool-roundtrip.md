# X-28 并行工具回传修复执行记录

- Task：`X-28-PARALLEL-TOOL-ROUNDTRIP`
- 日期：2026-08-16
- 状态：完成

## 安装态根因

- 客户运行的是 X-27 新包：安装态 `app.asar` 包含 X-26 轻量路由与 402 终态失败实现，Codex 能力档为 `gpt-5.5`。
- 会话 `01a00a7c-979d-78b2-9ffa-fe0a8e51d2f4` 首轮模型成功返回正文及 5 个并行 `exec_command`。
- 5 个工具均以 exit code 0 完成；第二次 sampling 随即收到 `upstream_unavailable`。
- 根因是桥把同一回合 5 个 function calls 转成 5 条独立 Chat assistant 消息，之后才追加 5 条 tool outputs，违反并行工具调用的 Chat 消息序列。

## 修复

- 连续 function/custom calls 聚合为一条 assistant `tool_calls[]`。
- 首个 tool output、普通 message 或 input 结束时 flush 聚合组。
- 交错 call/output 保持独立调用组；custom `apply_patch` 参数合同不变。
- 非终态上游错误增加脱敏 `upstream_status` 数字诊断，不暴露原始正文、URL 或凭据。

## 验证

- 聚焦协议测试：20/20 通过。
- 全量测试：90/90 通过。
- Release secret scan 与 v1.0.0 stage verify 通过。
- 真实 Codex 0.144.5 app-server + 严格模拟 Chat 上游：
  - 第一次请求返回 2 个并行本机工具调用；
  - 两个工具完成后第二次请求包含一条 assistant、2 个 `tool_calls` 与按 call_id 对齐的 2 条 tool outputs；
  - 第二轮返回 `MULTI_TOOL_OK`；总请求数 2、重试日志 0。

## GitHub 双端发布验收

- 代码提交：`6380b10fbd7ff2719d197b2458c519cf0d787a75`。
- Verify：Actions `31946720987`，结论 `success`，与代码提交同 SHA。
- 手动精确 ref 发布：Actions `31946719949`，结论 `success`：
  - macOS arm64：Developer ID 签名、Apple 公证、staple、Gatekeeper、DMG 挂载及安装态启动全部通过；artifact `moving-v1.0.0-macos-arm64-6380b10fbd7ff2719d197b2458c519cf0d787a75`，`314,830,159` bytes。
  - Windows x64：受保护 NSIS 构建、解包态启动、真实安装、安装后启动及卸载全部通过；artifact `moving-v1.0.0-windows-x64-6380b10fbd7ff2719d197b2458c519cf0d787a75`，`248,968,214` bytes。
- 推送触发的同 SHA `desktop-package` Actions `31946720932` 亦为 `success`；交付以手动精确 ref 运行 `31946719949` 为权威，避免混淆重复产物。

## 后续架构建议

当前客户端薄桥修复可恢复使用。长期建议把文字 Responses→Chat 兼容、模型白名单、用量和错误语义收口到 Growth 的专用文字网关；不恢复通用 New API 管理面板，避免再次产生双账号、双余额与配置漂移。媒体链路仍可维持受管直连或短期凭证。
