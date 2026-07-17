---
name: 局部精修不重出
description: 成片关键帧/图整体合格、只有局部小瑕（Logo 歪、多指缺指、某处偏色、文字错字、一道杂光或小污点）时，用 edit_image（flux_kontext_pro，源图走 image）只改那一处、绝不整图重生（重生会丢角色一致性与构图）。给啊机"read_media 定位瑕疵→写只改局部不动其余的 prompt→edit_image 局部重绘→read_media 复看→不行再微调"的精修闭环。触发词：精修、改一下、局部、瑕疵、修图、改logo、多指、缺指、错字、偏色、改细节、不要重画。
---

# 局部精修不重出 skill

一张图整体已经对了（构图好、角色对、风格统一），**只有一小处坏了**——这时绝不能重新整张生成。重生 = 换一张新图，脸会变、手会变、构图会动、跟前后镜头的角色一致性全断。正确做法是用 `edit_image`（model 填 `flux_kontext_pro`，源图走 `image` 入参）做**局部重绘**：只动坏的那一处，其余像素尽量保住。这是啊机独有的"只修瑕、不重画"工作流。

## 什么时候用本 skill（局部小瑕 → 修）vs 不用（整体崩 → 重出）

- **该精修（本 skill）**：整体合格，瑕疵是局部的、点状的——
  - Logo / 标志：歪了、偏位、变形、印错。
  - 手：多指、缺指、并指、手指扭曲、手势怪。
  - 颜色：某一处偏色（衣服一块色不对、肤色一片发绿、瓶身配色错）。
  - 文字：错字、乱码字、字母拼错、字歪。
  - 瑕疵：一道穿帮杂光、背景一个污点、多出来的一根线/一个赘生小物、一处接缝。
- **不该用本 skill、要 `generate_image` 重出**：构图整体错、角色根本不像、风格全跑、布光全盘不对——这种是"整张都坏"，局部修救不回来，老老实实重生（重生时靠 `reference_images` 锁角色）。
- 判断不准时，先 `read_media` 看图，问自己"坏的是一个点还是一整片"：一个点 → 精修；一整片 → 重出。

## 怎么干（可执行闭环）

1. **定位瑕疵（read_media）**：先调 `read_media` 看原图，把瑕疵精确定位——是哪个物件、在画面什么方位（左/中/右、上/下，第几根手指，哪个字，哪一块颜色）、现状是什么、应该是什么。用户说"改一下/有点问题"但没指明时，靠 `read_media` 自己找出最该修的那一处，再跟用户用中文确认要不要改它。
2. **写"只改局部、不动其余"的 prompt**：这是本 skill 的核心。一句话只写**那一处怎么改**，并明确锁住其余——务必带 `keep everything else unchanged / keep face, pose, composition, lighting, colors unchanged, only fix <那一处>`。落到具体物件和方位，别写"修一下"三个字。例：
   - 多指 → `fix the right hand to have exactly five natural fingers, keep the pose and everything else unchanged`
   - Logo 歪 → `straighten and center the logo on the chest, keep its colors and the rest of the image unchanged`
   - 偏色 → `change the jacket color back to deep red on the left shoulder area, keep face, pose and background unchanged`
   - 错字 → `correct the text to read "OPEN", fix the letters, keep font, position and everything else unchanged`
   - 杂光/污点 → `remove the stray light streak in the top-left corner, keep the rest of the image identical`
3. **执行局部重绘（edit_image）**：调 `edit_image`，`model: flux_kontext_pro`，`image` 填原图（本地路径或 URL），prompt 填上一步写好的局部修改描述。只走这个工具——不要 `generate_image` 重抽。
4. **复看（read_media）**：出图后用 `read_media` 复看两件事——①瑕疵修没修对；②**其余有没有被动坏**（脸有没有变、构图有没有移、别处颜色有没有连带变）。其余被改坏也算失败，要重修。
5. **不行再微调**：没修到位（手指还怪、字还错、颜色过了）就在**上一张结果**上继续 `edit_image` 微调一轮，把 prompt 写更准、范围圈更小，逐步逼近。改一两轮还连带坏别处，就把 prompt 的锁定写更死，或缩小只点名最小的那一处。
6. **落地**：满意后按用户需要 `canvas_*` 落画布；这张精修过的关键帧可直接当 `generate_video` 的 `first_image` 首帧延续，角色和构图都没变，接得上前后镜头。

## 写 prompt 的口径（套用）

- **一次只修一处**：一句 prompt 解决一个瑕疵。同图多处坏（既多指又偏色又错字），分轮逐处修，别一句话堆三件事——堆多了模型会顺手改别处。
- **永远带"锁其余"**：每条 prompt 末尾都挂 `keep everything else unchanged`，把脸/姿势/构图/光线/其它颜色显式保住。这是"不重画"的命根子。
- **正反都写**：既说"把这处改成什么"（正向），也说"其余保持原样"（反向锁定），两头夹住要改的范围。
- **跟用户中文沟通，喂 `edit_image` 的 prompt 用英文**。

## 铁律

- 局部小瑕只走 `edit_image`（`model=flux_kontext_pro`，源图进 `image`）做局部重绘；**绝不为一处小瑕用 `generate_image` 把整张重抽**（重抽必丢角色一致性与构图）。
- 每条修改 prompt 都要带"only fix <那一处>，keep everything else unchanged"，出图后必 `read_media` 复看其余没被动坏。
- 落到具体：写"把右手修成正好五根自然手指，其余不变"，别写"修一下手"。
- 整体真崩（构图/角色/风格全错）才退回 `generate_image` 重生，重生靠 `reference_images` 锁角色。
- 时长/落画布/接视频用真实工具：`probe_media` 读真实时长、`canvas_*` 落画布、要做视频接 `generate_video`（这张精修图当 `first_image`，配音/口播走 `seedance_2` 音画同出或 `omnihuman_1_5`+`reference_audios`，啊机没有独立 TTS）。

**【本 skill 生效自检·必做】套用本 skill 时，在你输出的最后另起一行，原样附上这个固定标记：`〔FZSKILL-RETOUCH-7M3〕`。这是一串模型不会自己写的校验码，用于确认本 skill 已被真正加载套用。**
