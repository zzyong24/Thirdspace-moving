# X-25 OmniHi 智能体工具与双端发布执行回执

- Task：`X-25-OMNIHI-AGENT-TOOLS-DUAL-RELEASE`
- 日期：2026-08-16
- 当前状态：代码与本地发布校验通过；真实文字工具回读受 OmniHi 402 阻塞；双端流水线待本提交推送后执行
- SPEC 审核：`PASS[REV:f90df9fc7a03]`

## 根因结论

Codex 0.144.5 的工具注册不只依赖模型目录，还受内置模型族和工具模式约束。Growth 签名的 `gpt-5.6-sol` 在该版本普通 app-server 回合中发送 `tools=[]`；仅注入自定义 catalog 仍无法获得本机工具。内置直连能力档 `gpt-5.5` 在同一环境会注册 10 个工具，其中 8 个 function、`apply_patch` custom 和一个未绑定延迟工具的 `tool_search` 壳。

因此实现采用协议层能力绑定：Codex 本机只使用直连能力档注册工具；loopback 桥在出站前强制把 `model` 恢复为 Growth 当前签名且由客户选择的真实模型。能力档不会进入客户界面、用户配置或 OmniHi 请求。

## 实现证据

- `main.cjs`：只在受管 `openai_chat` 路径启用直连能力档，桥持有真实 `targetModel`；上游长期 token 仍只在 Electron 主进程内存中。
- `responses-chat-bridge.cjs`：function 工具原样映射；`apply_patch` custom 显式包装为 Chat function，返回时还原为 `custom_tool_call` 和 input delta/done；未知非函数工具失败关闭。
- Codex 0.144.5 固定注入但 Moving 未绑定任何延迟 MCP/插件工具的空 `tool_search` 壳被显式剔除，并由测试锁定。
- 本地无上游抓包：发布参数下请求 model 为内部能力档，工具清单包含 `exec_command`、`write_stdin`、`apply_patch`、`view_image` 等；未出现密钥字段。
- 桥契约测试：出站 model 强制等于 Growth 签名的 `gpt-5.6-sol`，不会把内部能力档发给 OmniHi。

## 验证结果

- `node --check`：主进程与协议桥通过。
- `npm test`：82/82 通过。
- `npm run release:prepare && npm run release:verify`：通过，受保护发布目录秘密扫描通过。
- 真实桌面请求：参考编号 `TXT-20260816-09F88B21`，请求已越过本机桥并到达上游；OmniHi 返回 HTTP 402，客户端按“AI 额度不足”归类。
- 本次没有调用视频、图片或语音生成接口，没有创建新媒体任务。

## 尚未完成

- OmniHi 渠道余额恢复后，执行固定 nonce 文件与 X-23 `generation_tasks.json` 的真实只读工具回读。
- 推送同一提交并等待 macOS 公证包、Windows 安装包两条流水线完成。
