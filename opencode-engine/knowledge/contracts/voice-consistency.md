---
name: 一角色一音色·voice-consistency
agents: [fanzi, video]
priority: 83
enforced_by: [prompt]
overrides: 凌驾运行时"换个音色更出彩"的漂移；同角色音色锚点一旦在项目里定下，任何单轮临时想法都不得中途改动
---

# 一角色一 voice（音色一致）

> 一个角色全项目只用一个音色锚点，跨场景、跨 clip、跨轮稳定不变——中途换音色是短剧"角色一致性"卖点最明显的质量翻车。

## 管什么 / 不管什么

- **管**：同一角色的音色（音质/音色描述/声音参考）在整部片里保持一致；不同角色音色相区分；旁白与角色音色相区分；跨轮承接已有项目时音色锚点的继承与缺失处理。
- **不管**：怎么出声（→ audio-approach 契约管四音频路径与防双 BGM）；台词内容/语言（→ language-discipline）；音色锚点落哪条记忆、怎么浮出派单（→ memory-discipline / Memory 锚点编排）。本契约只立"一角色一音色"这一条硬规则。

## 何时触发

- 主脑 `fanzi` 规划一个角色首次开口的场景、或承接"已有项目的场景 N"时；
- video 域用 `generate_video`（`generate_audio:true`）让角色音画同出、即将固定该角色音色表现之前；
- 走声音参考克隆（seedance reference_audio）、即将选定参考样本之前。

## 硬约束（编号条目）

1. **一角色一音色锚点·全项目稳定**：同一角色跨场景/跨 clip 用同一音色描述或同一声音参考（写进 seedance prompt 的音色描述，或固定的声音参考样本）；不同角色用相区分的音色；**旁白 ≠ 任何角色音色**。一经定下，后续场景沿用，不得中途改。
2. **引擎现实约束**：引擎**无独立 TTS**（`generate_speech` 已砍）、**无 speech 子角色**，配音靠 **seedance 音画同出**（`generate_video` 的 `generate_audio` 开关）。因此音色一致**不走** voice_id 解析/试听那套——音色锚点 = seedance prompt 里的音色描述或声音参考样本，体现在 video 域。
3. **声音参考克隆纪律**（仅当走 seedance reference_audio 时）：跨片同一角色音色一致须用**同一段约 3 秒**的参考样本；样本若过长须先用 `embed_audio` 裁到约 3 秒，否则上游拒收。
4. **跨轮继承**：主脑承接"已有项目的场景 N"时，该项目里已出现角色的音色锚点**隐式继承**沿用；当 `task_description` 对音色沉默且上下文也查不到锚点时——**问用户，绝不自行重挑**（重挑必致中途换音色灾难）。先按 read-before-ask 读项目已锚定的音色再决定问不问。

## 注入时机

已在 opencode.json instructions 注册·启动期注入·改后重启 opencode 子进程。按 frontmatter `agents: [fanzi, video]` 定向 splice 进主脑与 video 子角色的 system prompt；其余 agent 不背此契约。

## 与其他契约的关系

- **priority 83**，低于 baseline(100)/anti-loop(95)/read-before-ask(90)/character-ref-guard(88)/relay-routing(87)/canvas-discipline(86)/output-format(85)/aspect-ratio(84)，高于 audio-approach(82) 及以下。冲突时让位于上列更高契约。
- 与 **baseline R5（各管各的域）** 一致：音色决策与执行都在 fanzi/video 域内，不越界到 editing。
- 与 **read-before-ask（C3）** 协同：承接已有项目先读已锚定音色，再决定继承还是问用户。
- 与 **memory-discipline（G8）** 协同：本契约管"一角色一音色"这条硬规则，音色锚点的写入纪律与跨轮复用归 memory-discipline / Memory 锚点编排。
- 与 **audio-approach（G3，82）** 邻接：G3 管音频路径与防双 BGM 的"怎么出声"，本契约管"谁用什么音色"，二者正交不重叠。
