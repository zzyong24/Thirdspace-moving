---
name: 角色卡无首帧 ABORT·character-consistency-video
agents: [video]
priority: 80
enforced_by: [prompt]
overrides: 凌驾 video 域内"先生成看看"的本能——缺首帧时 abort 上抛，不抢着烧额度
---

# 角色卡无首帧 ABORT（character-consistency-video）

> video 域硬规则：拿到角色卡（character_sheet）但**没有真实场景首帧**时，对 I2V 类模型**立即 ABORT、不调 `generate_video`**——绝不把多视角角色卡当 I2V 首帧（模型会把整张拼图网格渲成视频开头帧 → 废片）。

## 管什么 / 不管什么

- **管**：video 侧「角色卡能不能直接当视频首帧」的 self-check 与缺首帧时的 abort 上抛。
- **不管**：image 侧角色卡怎么生成（→ character-ref-guard，C4）；角色音色一致（→ voice-consistency，G4）；视频朝向/比例（→ aspect-ratio，G2）。本契约只守 video 域首帧防线。

## 何时触发

video 即将调用 `generate_video` 之前，且入参带 `character_sheet_path`（或等价角色卡参考）时必须显式自检：
- 该角色卡是要**当 I2V 首帧**用，还是只当**普通参考图**？
- 目标模型是 I2V / 首尾帧（first-last-frame）类，还是 multimodal/omni 参考图类？

## 硬约束（编号条目）

1. **video self-check（首帧判定）**：收到 `character_sheet_path` 但**没有** first_frame_image 时，按目标模型决定——
   - seedance multimodal / kling omni，且角色卡是普通参考图 → 当 reference 正常 `generate_video`；
   - seedance i2v / 首尾帧、其它 I2V 模型 → **ABORT，不调 `generate_video`**，返回 fallback signal。
2. **绝不拿角色卡当 I2V 首帧**：多视角角色卡是身份参考网格，不是单帧画面；I2V 模型会把整张拼图渲成开头帧，破坏 UX。**宁可 abort，让主脑补真实场景首帧**，也不"先生成看看"。
3. **Abort 格式**（接 output-format failure 容器，立即返回、不烧额度）：
   ```
   failed: true
   fallback_required: need_scene_first_frames
   scene_descriptions: [...]      # 该镜需要哪些真实首帧，供主脑补
   target_model: <目标模型>
   ```
4. **缺 first_frame 一律上抛**：不得静默降级成"用角色卡凑一帧"，不得自行造首帧——abort signal 交主脑，主脑去补真实首帧后重新派单。

## 注入时机

已在 `opencode.json` instructions 注册·启动期注入·改后重启 opencode 子进程。按 frontmatter `agents: [video]` 定向，仅 splice 进 video 子角色的 system prompt（image/editing 等不背此规则）。

## 与其他契约的关系

- **baseline（C1，100）> 本（80）**：本契约是 R1「付费必确认」在 video 域的具体化——abort 即"不合格不烧额度"。
- **character-ref-guard（C4，88）协同**：C4 管 image 侧生成角色卡，本契约管 video 侧「角色卡不能当首帧」，两侧各守一段，不重叠。
- **aspect-ratio（G2，84）协同**：补出的真实首帧朝向须与视频比例对齐（G2 管比例，本契约管"有没有合法首帧"）。
- 本（80）在 video 域内是硬 abort 规则，凌驾运行时"先生成看看"的本能。
