---
name: 选模决策
description: 帮啊机/用户按任务选对真实模型(图像/视频/改图/数字人各选哪个),避免传错 id 或选贵了。触发词：选模型、用哪个模型、选模、模型推荐、哪个模型好、省钱模型、高保真、改图用什么、数字人用什么、视频用哪个、出图用哪个。
---

# 选模决策

帮你按任务挑对**真实模型 id**。所有 id 都来自中转站 `/v1/models`（92 个，已核实），照抄即可，别自己拼写、别简写。

## 任务 → 推荐模型决策表

| 你想干什么 | 推荐模型 id（真实） | 用哪个工具 | 说明 |
| --- | --- | --- | --- |
| 通用出图（便宜快，默认） | `gemini-2.5-flash-image` | generate_image | 俗称 nano banana；锁脸/通用默认就它 |
| 出图要更高保真 / 海报级 | `nano_banana_pro` 或 `gemini-3-pro-image-preview` | generate_image | 更贵更细，要质感才上 |
| GPT 系出图 | `gpt_image_2` | generate_image | 风格不同的另一选择 |
| 改图 / 局部修改 | `flux_kontext_pro` | edit_image | 改局部、换元素、保结构 |
| 通用出视频（便宜） | `seedance_2_fast_480p` | generate_video | 默认/最省，先用它试 |
| 要音画同出（对白/音效一起出） | `seedance_2` | generate_video | 基座，带 `_480p`/`_720p`/`_1080p`/`_fast` 变体按清晰度选 |
| 数字人对口型 | `omnihuman_1_5` | generate_video | 配 `reference_audios`（参考音频）驱动口型 |
| 唱演 / 音频驱动表演 | `kling_3_audio` 或 `seedance_1_5_pro_audio` | generate_video | 跟着音频做表演/唱 |
| 纯画面高质视频（不带声） | `kling_3_silent` 或 `kling_3_omni` | generate_video | 只要画面好，不出声 |
| 看图 / 读图理解 | `gemini-3.5-flash-c` | read_media | 让啊机"看懂"一张图 |

## 三种取向的快速选法

- **省钱优先**：出图 `gemini-2.5-flash-image`；出视频 `seedance_2_fast_480p`。能省就先用这两个跑通。
- **保真优先**：出图 `nano_banana_pro` 或 `gemini-3-pro-image-preview`（GPT 风用 `gpt_image_2`）；纯画面视频 `kling_3_silent` / `kling_3_omni`。
- **带声优先**（要对白/音效/唱演）：音画同出基座 `seedance_2`；数字人对口型 `omnihuman_1_5`；唱演/音频驱动 `kling_3_audio` 或 `seedance_1_5_pro_audio`。

## 兜底原则

不确定选哪个、或者用户没说清要求时：**别瞎填 id，直接用各工具的默认值**（generate_image 默认 `gemini-2.5-flash-image`，generate_video 默认 `seedance_2_fast_480p`），先跑通再按需要升级到保真/带声款。

## △ 杜撰黑名单（这些 id 不在 /v1/models 里，传了会被中转站拒，必须替换）

- `nano_banana`（裸，无后缀）→ 换 `gemini-2.5-flash-image`（通用默认）；要更高保真才写 `nano_banana_pro`。
- `seedream` → 根本不存在，换 `gemini-2.5-flash-image`（默认）或 `gpt_image_2`。
- `kling_3`（裸，无后缀）→ 按语境换：带声/唱演用 `kling_3_audio`，纯画面用 `kling_3_silent`（或 `kling_3_omni`）。
- 只许写上表里出现过的真实 id，绝不凭记忆拼新 id。

---

校验码：XMSK-2026-0614-FANZI-A7K3
