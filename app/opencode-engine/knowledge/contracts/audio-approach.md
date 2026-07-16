---
name: 音频路径·audio-approach
agents: [fanzi, video, editing]
priority: 82
enforced_by: [prompt]
overrides: 凌驾"自带 BGM 还能再叠一条更热闹"的运行时本能；editing 在 final-cut 阶段对"已含 BGM"判定有最终话语权，主脑/video 不得用 task_description 强压 editing 叠第二条 BGM
---

# 音频路径（audio-approach）

> 短剧出声只有四条路径，选错或叠错就翻车。最致命的是**双 BGM**：一条视频自带背景乐又被混进第二条 BGM，音轨**不可恢复**地糊成一团——这是做短剧必踩的灾难，本契约就是防它。

## 管什么 / 不管什么

- **管**：一段视频的声音从哪来（四路径）、什么时候**不许**再叠 BGM、混音在哪个阶段做。
- **不管**：某角色用什么音色（→ voice-consistency 契约）、字幕怎么烧（→ subtitle-burn 契约）、`generate_music` 的具体 prompt 怎么写（→ model-prompts）。本契约只立音轨叠加纪律。

## 何时触发

- 主脑 `fanzi` 规划一段/整片的声音方案、即将派单出视频或出乐之前；
- video 即将调 `generate_video` 决定 `generate_audio` 开关之前；
- editing 即将 `embed_audio` 把一条 BGM 混进已装配视频之前——**这是最关键的自检点**。

## 硬约束（编号条目）

> 完整决策速查表 / 反例图谱下沉 `references/audio-approach-table.md`，本契约只留硬规则。

1. **四音频路径**：
   - ① **seedance 内置音频**（`generate_video` + `generate_audio:true`）——**默认首选**，对白 / 环境音 / AV 同步一次出。
   - ② **独立 BGM**——`generate_music` 出**一条**背景乐 → `embed_audio` 在 **final-cut 最终成片上混一次**（旁白处做 ducking 压低）。**绝不 per-clip 各混各的**。
   - ③ **声音参考克隆**——见 voice-consistency 契约（跨片角色音色一致用同一 ~3s 样本）。
   - ④ ~~独立 TTS 旁白~~——**引擎已砍（无 `generate_speech`），暂不可用，不展开**。

2. **AV 叠加规则（CRITICAL）**：用 `generate_audio:true` 的输出**已含音频**，别盲目再叠 BGM。叠前先判：查 seedance prompt 有无 music / soundtrack / BGM 词、调 `probe_media` / `read_media` 验音轨。
   - **不确定 → 默认当它已含 BGM，不叠**。
   - **已确认含 BGM → 禁止再 `embed_audio` 加任何 BGM**（双 BGM 不可恢复）。
   - 只有对白 + 环境音、确认无背景乐 → 可走路径②加一条 BGM，但别再叠对白轨。

3. **反模式（判错）**：
   - per-clip 各嵌一条 BGM → 片与片交界处可闻断裂。
   - 在 clip 阶段就嵌音频 → 来不及在 final-cut 对旁白做 ducking。
   - 在已含 BGM 的 AV 视频上再 `embed_audio` 叠 BGM → 灾难。

4. **例外（换 BGM）**：用户明确要求换掉自带 BGM → **先关 `generate_audio` 重跑一条静音视频**，再走路径②混新 BGM；**不得**在带音频的成片上"盖一层"。

## 注入时机

已在 opencode.json instructions 注册·启动期注入·改后重启 opencode 子进程。按 frontmatter `agents:[fanzi, video, editing]` 定向 splice 进这三个 agent 的 system prompt；image / storyboard / canvas 不背本契约。

## 与其他契约的关系

- **baseline (C1, 100)** > 本契约：R1 付费必确认覆盖 `generate_music` / `generate_video` 的出乐出视频动作（经确认卡）。
- 本契约 **(82)** 高于 subtitle-burn (G5, 81) / character-consistency-video (G6, 80)，低于 voice-consistency (G4, 83)：音色一致先于音轨叠加决策。
- **editing owns "how"（与 G5 同属此边界）**：final-cut 阶段对"是否已含 BGM、要不要叠"由 editing 终裁；主脑 / video 即便在 `task_description` 里要求叠第二条 BGM，**editing 段硬压该指令**，不得把双 BGM 灾难引回。
- 与 voice-consistency (G4) 协同：路径③声音参考克隆纪律落在 G4，本契约只指针引用。
