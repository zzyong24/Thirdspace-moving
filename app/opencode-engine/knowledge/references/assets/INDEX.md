# 资产 reference 索引（references/assets/）

> 这组回答"从需求/剧本里裁出该做参考图的人/物/景，并让它们跨图、跨镜、跨项目永远一致"。按需读，别一次拖全部。
> 红线优先级：冲突时以 `contracts/character-ref-guard.md`（锁脸红线）为准；本组是其方法论落地。

| 文件 | 管什么 | 什么时候读 |
|---|---|---|
| `asset-extraction.md` | **入口判定表**：哪些人/物/景该单独出资产、状态怎么拆、链式/独立顺序 | drama STEP 2→4 抽资产表、规划资产时 |
| `character-consistency.md` | **单角色锁脸**：i2i 保身份、身份增强词矩阵、anchorText 双锚点、denoise 方向、真人脸链路 | 同一角色跨图/跨镜、建角色卡、做 i2i 保身份时 |
| `character-features.md` | **多参考图防污染**：每张参考图允许取什么、@/ImageN 对位、pose transfer 白名单 | 给了 ≥2 张参考图（一张取身份一张取姿势/风格/场景）时 |
| `style-consistency.md` | **整项目风格锁**：STYLE LOCK + 单一媒介 + NOT 排除其它媒介、防漂移 | 多资产/多镜头项目，锁全局视觉系统时 |
| `character-sheet.md` | **角色多视角设定图**：三/六视图 turnaround 布局、头身比、模板、QC | 确认资产表后出角色卡时 |
| `prop-sheet.md` | **道具多视角设定图**：四视图布局、模板、QC | 确认资产表后出道具卡时 |
| `scene-sheet.md` | **场景多视角设定图**：2×2 四宫格四视角布局、模板、QC | 确认资产表后出场景卡时 |

> 上四件（extraction/三个 consistency/features）= 本补齐员（资产-一致性提取）所建；下三件 sheet = 并行的资产生产补齐员所建。两组合起来 = MiniMax assets 全套对标。

## 真实工具与边界（本组共用）

- **本组多数是判定/规划**（asset-extraction 全程纯本地、不花钱）。真正出卡才由 image agent 用 `generate_image`（文/参考图生图，付费，并入资产确认闸 R8）。整图大改/换姿势换场景走 `generate_image` 带源图当参考重出。
- **新到手工具（已建已真验，本组织入）**：
  - `read_media(image[, focus])` — 视觉模型客观读图：核对参考图真实五官/造型、出图后客观自检（数视角/查一致/找文字水印）、改图前后对比。**只读、不扣生成费、无确认卡**，连纯本地判定（asset-extraction）也可用来读清用户参考图。
  - `edit_image(image, prompt[, model])` — **局部精修/改一小块而保留原图其余**（换色/去杂物/补标志特征/修瑕），默 flux_kontext_pro，付费经确认闸。判据：保留大部分只动局部→`edit_image`；大改→`generate_image` 重出。
  - `generate_video` 新增 `reference_images[]` — 视频段多参考图锁角色/场景/道具：按声明顺序排，第 1 张对 `@图片1`、第 2 张对 `@图片2`（声明顺序=实发，R4）；prompt 用自然语言指名每张图角色，别把 `@图片N` 当模型读的魔法文字。（first_image/last_image/reference_audios 等其余新参数见 video/model-prompts 档。）
- 真实可调生成工具只有 `generate_image(prompt, model?, size?)` / `generate_video(prompt, model?, duration?)` / `query_video_task(task_id)` + `canvas_*`（list_nodes/get_node/create_node/set_node_result/update_node/connect_nodes/group_recent/relayout_group）+ 文件工具。
- 限定模型：图像 `gemini-2.5-flash-image`（俗称 nano banana，默认）/ `nano_banana_pro`（高保真）/ `gpt_image_2`；视频默认 `seedance_2_fast_480p`、音画同出基座 `seedance_2`（BGM 单独后配）/ 带声 `kling_3_audio` / 纯画面 `kling_3_silent`；音频走中转站。**别引用其它模型。**
- 真人脸**没有** `create_asset` / avatar 资产 id（那是别家概念）→ 走 `generate_image` I2I 洗定妆图 + 参考强绑，见 `workflows/koc/reference/deepfake-guard.md`。
- **多视角 turnaround 设定图**（character-sheet/prop-sheet/scene-sheet 三视图/四宫格）已建在本目录，出卡时读对应 sheet 拿布局/模板/QC。
