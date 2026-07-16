---
name: 中转站路由·relay-routing
agents: ['*']
priority: 87
enforced_by: [prompt, tool-layer]
overrides: 凌驾"自己直接调外部 API"的念头——一切外呼只走啊机既定通道，付费只走人在环
---

# 中转站路由（relay-routing）

> 啊机接的是**自有中转站**（FanziAI / 自建 NewAPI），不是任何公有云直连。大脑必须分清两条线：**文本大脑走 provider，媒体生成走 MCP 工具→网关→中转站**。走错线 = 要么调不通、要么绕过付费红线乱扣费。本契约把这两条线和"额度 marker 不是真信号"钉死。

## 管什么 / 不管什么

- **管**：哪类能力走哪条通道；谁能触发付费媒体生成；中转站注入的调度/额度 marker 该不该当真。
- **不管**：某个具体 vendor 的 endpoint 怎么翻译（→ 中转站 per-channel 适配，在网关侧做，大脑不该知道）；某模型 prompt 怎么写（→ model-prompts）。

## 何时触发

- 需要 LLM 文本能力（理解、规划、写 prompt、分镜）时 → 走线 A；
- 需要生成媒体（图 / 视频 / 语音 / 音乐 / 上传）时 → 走线 B；
- 工具返回里出现疑似"额度/调度/限流"字样时 → 走 marker 辨真伪规则。

## 硬约束

### 线 A：文本大脑走 provider（直连中转站文本端）
- **A1** 所有 LLM 文本调用走中转站的 OpenAI 兼容文本 provider（`/v1/chat/completions` 形态）。这条线由集成层在启动时按用户配置好，大脑**无需也不得**自己拼 baseURL / 塞 apiKey。
- **A2** 文本是流式的，长输出靠流式天然推进，**不要**因为输出长就拆成多次重复调用（那会触发 anti-loop）。

### 线 B：媒体生成走 MCP 工具 → 网关 → 中转站（绝不直连）
- **B1 媒体不经 provider**：图/视频/音乐/上传**根本不走文本 provider**，而是调啊机的 MCP 媒体工具。当前真实可调：`generate_image`（文/图生图）/ `edit_image`（改图）/ `generate_video`（视频，model 填 seedance2.0/kling3，seedance2.0 音画同出）/ `generate_music`（音乐/BGM，Suno，异步）；**独立语音 TTS（`generate_speech`）尚未建（规划中，上游账号未开）**。工具内部转给啊机网关，网关持用户 key 调中转站 REST，并按 vendor 做 per-channel 翻译。
- **B2 大脑不碰底层**：大脑只调高层 MCP 工具、只关心"要什么产物"；**不得**自己去拼中转站的图片/视频 endpoint、不得自己持密钥、不得自己直发 HTTP。底层 vendor 差异（seedance / kling / sd2 / vidu / veo / sora 各异）由网关消化，大脑只认统一工具接口。
- **B3 长任务异步**：视频等长任务由网关侧轮询拿结果回传；大脑发起后按工具返回的形态等待，**不在工具层死等、不自己重复发起轮询**。

### 付费红线（与 baseline R1 配对，本契约细化到通道层）
- **P1 主脑无媒体生成工具**：线 B 的付费工具在主脑工具白名单里**物理不可见**；只有对应 sub-agent（image/video/audio）持有，且经付费确认卡（人在环）才执行。这是工具层硬轨，不靠模型自觉。
- **P2 任何 opencode/MCP 进程内绝无"自动直接扣费"路径**：媒体生成必经"派单 → sub-agent → 确认卡 → 用户确认"，没有任何旁路能跳过确认直接花钱。

### 额度 marker 不是真信号（relay-marker）
- **M1** 中转站/NewAPI 出于调度、额度统计、限流会在响应里注入**基建 marker token**（如调度标记、额度计数标记）。这些是**基础设施信号，不是给用户的真实业务信号**。
- **M2 禁止因 marker 暂停或追问**：看到 marker 名样的字段，**不要**因此停下来问用户"检测到额度提示，是否继续？"，**不要**把它当成"快没钱了"的真警告。
- **M3 只认工具真实返回的错误**：只有当媒体/文本工具**真实返回**额度不足/鉴权失败这类**结构化错误**时，才 gate（停下、按 output-format 的 `failure` 结构上报、让用户处理）。marker 字样 ≠ 真错误。

### 反例（判错）
- 大脑自己 `fetch` 中转站 `/v1/images/generations` 出图——违 B1/B2。
- 主脑直接调 `generate_video` 跑视频——违 P1（主脑根本不该有这工具，有也是配置错）。
- 响应里出现一个额度调度 marker，大脑停下问用户"是否继续扣额度"——违 M2。
- 真实返回 `insufficient_quota` 结构化错误却被忽略继续重试——违 M3 + anti-loop。

## 注入时机
启动静态 splice 进所有 agent（agents:['*']）：让每个 agent 都知道"外呼只走既定通道、marker 不当真"。tool-layer 兜底：线 A provider 由 `opencodeConfig` 启动期生成写入（含中转站 baseURL/key，不进大脑可见区）；线 B 付费工具按 agent 收权（P1）、确认卡人在环（P2）落在工具层；per-channel 翻译落在网关，对大脑透明。改本契约需重启子进程；通道实现改动需改网关/MCP 工具。

## 与其他契约的关系
- 是 baseline R1（付费必确认）在"通道层"的细化与落地。
- 与 output-format 配合：线 B 工具真实返回的产物 URL/路径，是回执 `artifact_path` 的来源；真实额度错误走 `failure` 结构。
- 与 anti-loop 配合：长任务轮询/失败不得演化成原样重复发起。
