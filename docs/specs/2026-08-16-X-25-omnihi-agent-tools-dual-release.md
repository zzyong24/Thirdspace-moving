# X-25 OmniHi 直连智能体工具与双端发布规格

- Task ID：`X-25-OMNIHI-AGENT-TOOLS-DUAL-RELEASE`
- 日期：2026-08-16
- 状态：待审
- 上游依据：`PRODUCT_SPEC.md`、`SERVICE_CONTRACT.md`、`docs/build/2026-08-16-X-23-model-compatibility-video-smoke.md`

## 1. 问题与证据

Moving 过去使用 `Moving → New API → OmniHi`。撤掉 New API 后，当前主进程以 loopback Responses→Chat 桥接 Codex app-server 与 OmniHi `openai_chat`。

本地无上游抓包得到确定证据：

- 自定义模型 `gpt-5.6-sol` 在隔离 `CODEX_HOME` 中发出的 `/v1/responses` 请求 `tools=[]`；
- 同一 Codex 0.144.5、同一启动参数仅把模型改为内置目录可识别的 `gpt-5.2-codex` 后，会注册 `exec_command`、`write_stdin`、`apply_patch` 等工具；
- 官方 Codex 配置参考明确自定义 provider 的 `wire_api` 只支持 `responses`，并提供 `model_catalog_json` 作为启动时模型目录；
- 当前 Moving Responses→Chat 桥只转发 `type=function`，Chat Completions 无法直接承载 Responses 的 freeform/custom 工具。
- 复核 Codex 0.144.5 实际请求后发现：`model_catalog_json` 能装载签名模型，但不能让任意供应商 slug 获得直连工具；`gpt-5.6-sol` 在该版本被内置成 `code_mode_only + responses_lite`，普通 app-server 回合仍为 `tools=[]`，而同版本的内置直连能力档 `gpt-5.5` 会稳定注册 11 个工具。

根因不是 OmniHi 缺少 Chat 或函数调用，而是 Codex 0.144.5 的工具注册同时受模型目录和内置模型族/工具模式约束；仅补目录不能让供应商 slug 获得稳定工具。freeform 工具还需收敛为 Chat 可表达的函数工具。

## 2. 目标

1. Growth 签名文字模型仍是客户可选目录唯一权威；供应商实时目录只决定当前可用性交集。
2. 主进程把“Codex 本地工具能力档”和“Growth 签名的真实上游模型”分离：本地固定使用经实测可注册直连工具的内置能力档，上游请求仍使用用户选择的真实签名模型 ID。
3. 对 `openai_chat` 连接使用函数式 shell/apply-patch 能力，使桥能完成定义、调用、结果和下一轮请求的双向转换。
4. 真实桌面会话必须成功调用只读本机工具并回读既有任务状态；禁止再次提交付费视频。
5. 同一代码提交完成 macOS 正式签名公证与 Windows 安装态打包。

## 3. 数据与安全边界

- 模型目录文件只包含模型 ID、展示/能力元数据和通用指令，不包含 Activity 票据、Growth bundle、OmniHi token、钱包数据或用户提示词。
- 目录生成位置限定在本产品稳定 `CODEX_HOME`；采用原子写入，权限尽可能限制为当前用户。
- 模型 ID 必须来自当前已验签且未过期的 Moving runtime projection；空投影或未知连接失败关闭。
- Codex 子进程继续只拿随机 loopback bearer；上游长期凭据只存在 Electron 主进程内存。
- 不把 OmniHi、Growth、provider、API Key、token、模型能力目录等内部术语展示给客户。
- 客户界面、Growth 权威和发往 OmniHi 的请求都必须保持真实模型 ID；本地能力档只存在于 loopback 桥之前，不得写入上游请求、用户配置或客户界面。

## 4. 实现合同

### 4.1 本地能力档与真实模型绑定

- Growth 签名目录仍负责客户可选模型、默认模型和上游真实 model ID；不得引入第二份客户模型清单。
- 对 `openai_chat` 连接，Codex 子进程固定使用经本版本实测的直连工具能力档 `gpt-5.5`；loopback 桥持有 `targetModel`，在发往 OmniHi 前强制覆盖请求 `model` 为 Growth 当前签名模型。
- 该能力档是本机协议适配元数据，不代表也不展示供应商型号；日志必须同时把本地能力档标为内部值，并以脱敏方式记录真实目标模型。
- 非受管或原生 `openai_responses` 连接不启用该绑定。

### 4.2 Responses→Chat 桥

- `type=function` 工具继续转换为 Chat Completions `tools[].function`。
- Responses `type=custom` 的 `apply_patch` 显式包装为 Chat function；返回时必须按原工具类型还原为 `custom_tool_call` 及 input delta/done 事件。
- Codex 0.144.5 即使关闭功能开关仍会注入一个空的 `tool_search` 壳；Moving 不注册延迟 MCP/插件工具，因此桥必须显式剔除该空壳并以契约测试锁定，不能把它伪装成可用函数。
- 函数调用增量转换为 Responses `function_call` 事件，保留 `call_id/name/arguments`。
- 下一轮的 `function_call` 与 `function_call_output` 转回 assistant/tool message。
- 非函数工具不得静默冒充成功；若仍出现不支持类型，记录脱敏诊断并失败关闭。
- 上游 4xx/5xx 继续转换为客户可理解的统一错误，不回显原始 URL、JSON 或凭据。

### 4.3 真实验证

- 免费本地契约测试：供应商真实 slug 直启为 `tools=[]`；启用本地能力档后必须至少出现 `exec_command` 与 `apply_patch`，且桥发送到模拟上游的 `model` 必须等于签名真实模型而不是能力档。
- 真实文字回读：使用渠道允许模型读取工程内一个固定无敏感测试文件，回复文件中的 nonce；随后只读查询 X-23 已存在的 `generation_tasks.json` 状态。
- 不创建新视频任务、不调用 `/videos/generations` POST。
- 记录模型、参考编号、工具事件类型和最终回读，不记录 token 或完整系统提示词。

## 5. 发布验收

- 单元/语法/release verify 全绿。
- 提交并推送同一 SHA。
- GitHub macOS：Developer ID 签名、Apple Accepted、公证票据 staple、Gatekeeper accept、DMG 挂载与安装态启动通过。
- GitHub Windows：NSIS 构建、真实安装与启动冒烟、artifact 上传通过；签名状态如实标注。
- 两端 artifact 必须来自同一 SHA；任一端失败则任务保持进行中。

## 6. 非目标

- 不改变 Growth/Activity/OmniHi 的数据权威。
- 不新增用户自填 API 地址或密钥。
- 不把全部供应商模型暴露给客户。
- 不在本任务新增付费视频、图片或语音生成。
- 不更新飞书安装包；发布成功后的安装包替换另行按用户指令执行。

## 7. 验收清单

- [ ] 规格审核 `verdict != FAIL`
- [ ] 签名模型运行时 catalog 单测通过
- [ ] Codex 抓包含 `exec_command` 与函数式 `apply_patch`
- [ ] Responses→Chat 多轮工具契约通过
- [ ] 真实桌面只读文件工具回读通过
- [ ] 既有视频任务只读查询通过且零新视频 POST
- [ ] 全量测试与 release verify 通过
- [ ] 同 SHA 的 macOS 公证包与 Windows 安装包通过
- [ ] 看板更新、执行记录和 git commit 完成
