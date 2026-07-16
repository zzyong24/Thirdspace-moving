---
name: N 宫格 / 故事板布局（一张多格图：叙事预览 / 子帧 / 表情包）
category: directing
triggers: [N宫格, n宫格, 九宫格, 故事板, storyboard, story board, 多格图, panel, 子帧, 关键瞬间预览, 分镜预览, 表情包, sticker, 角色多表情, 多角度展示, 四格漫画, 连环画格]
priority: 84
applies_to: [短剧, MV, 广告, 通用, 表情包]
---

# N 宫格 / 故事板布局

> 这文件讲怎么把"一段叙事 / 一个镜头 / 一组表情"压成**一张 N 格图**（故事板预览 / 逐镜头子帧 / 表情包变体），用啊机的 `generate_image` 一次出整图。
>
> 来源：N 宫格是图像生成通用技法，本文件翻译采纳并**映射到啊机真实工具**——出图全走 `generate_image`（model 填 `gemini-2.5-flash-image` / `nano_banana_pro` / `gpt_image_2`），参考图走 `reference_image_paths` 字段，子帧转视频走 seedance_2 / kling 的首尾帧 I2V。啊机此前完全没有这块，本文件为新建。

## 何时加载

- 用户说 n 宫格 / N 宫格 / 九宫格 / 故事板 / storyboard / 多格图 / panel layout / 四格 / 连环画格 / 表情包 / 角色多表情 / 多角度
- 用户已有分镜脚本 / shot list / 镜头表，想给每个镜头**各做一张 N 宫格**做子帧 / 多角度 / 关键瞬间预览
- 要在正式逐段生成视频前，先用一张便宜的图把整段故事或某镜的关键瞬间预览出来给用户看

## Iron Rules（四条铁律，违反即翻车）

1. **生成 1 张图，不是 N 张图** —— `generate_image` 的 prompt 必须含 `single image output, NOT [N] separate images`。不写这句，模型常返回 N 张独立小图而不是一张多格图。
2. **布局必须明确** —— 用 `X 列 × Y 行` 或 `XxY grid`，并写清总格数。
3. **背景色必须明确** —— 用 hex（如 `pure white #FFFFFF`），不要含糊的 "white background"。
4. **风格一致性必须强调** —— 所有格子同一画风、同一色板、同一线条/光影。

---

## X×Y 行列约定（避免歧义）

- `XxY grid` 或 `X×Y` = **X 列 × Y 行**（列在前，行在后）
- 例：`3x4 grid` = 3 列 4 行 = 12 格
- 例：`3x3 grid` = 3 列 3 行 = 9 格
- prompt 中**显式声明**避免误解：

```
3x4 grid layout (3 columns × 4 rows = 12 panels)
```

---

## 用法一：一段叙事 → 1 张 N 格图

有 narrative / story / 分镜预览时，先把叙事拆成**恰好 N 个 panel**，N = 行数 × 列数。

- 顺序固定：从左到右、从上到下。
- 每格只写一个可视化瞬间，不合并、不跳格、不额外加格。
- 每格描述要自包含：主体、动作、场景、构图、光线、情绪、风格锚点都能独立作为图像 prompt 的一行。
- 面向模型的格描述默认用英文（`generate_image` 的实际语言偏好按所选图像模型档走）；展示给用户的说明仍用用户语言（中文）。
- 最终 `generate_image` 的 prompt 必须把所有格子合成**一张整图**，显式写清模板结构、每格位置、单格比例和统一风格。

△ 本用法管「一段叙事 → 1 张 N 格图」。如果是为已有分镜脚本的每个镜头**各做一张 N 宫格**（N 个镜头 = N 张图），走下面的【用法二】，别套用本规则。

---

## 用法二：分镜 → 逐镜头 N 宫格（子帧预览）

**触发条件**：用户已有分镜脚本 / shot list / 镜头表，想给每个镜头**各做一张 N 宫格**（子帧预览 / 多角度展示 / 关键瞬间拆分），而不是把整段叙事压成 1 张 N 格图。

### 核心原则

**一个镜头 = 一次 `generate_image` 调用 = 一张 N 宫格**。N 个镜头就调 N 次（或在一次 `generate_image` 里带 `prompts` 数组批量出 N 张同类，每张仍是一个镜头的一张多格图）——不要把所有镜头塞同一张大图，那是【用法一】的场景。

### 每个 N 宫格的 N 怎么定

按该镜头复杂度决定，不是用一个固定值套所有镜头：

| 镜头复杂度 | 推荐格数 | 用途 |
|---|---|---|
| 静态镜头 / 轻微环境运动 | 2-3 格 | 起始 / 结束子帧 |
| 有姿态变化 / 景别变化 | 4-6 格 | 起 / 中 / 终 + 关键过渡 |
| 大动作 / 爆发 / 多阶段状态 | 6-9 格 | 完整动作轨迹分解 |

### 单格内容写法

每格内容沿用**该镜头自己**的画面描述，**不再二次拆叙事**。

- 取该镜头的画面描述，拆成时间 / 动作 / 视角的子瞬间，每个子瞬间填一格
- 单格描述仍需自包含（主体 / 动作 / 构图 / 光线，按 `references/visual/` 物理参数写），否则 prompt 化时会丢细节
- 跨格保持该镜头的景别系统（远全中近特，见 `references/visual/composition.md` R1），不要在一张 N 宫格里乱跳景别

### 风格一致性的锚定范围

△ 跟【用法一】不同——本场景下：

- **每张 N 宫格内部**的统一 style profile 锚定到**该镜头自己**的 reference（角色卡 / 场景图 / 风格图），通过 `reference_image_paths` 传给 `generate_image`
- **跨镜头不强制继承**统一 profile——不同镜头本就允许景别 / 光线 / 节奏不同
- 跨镜头一致性靠角色卡 / 场景图等**共享 reference**保证（同一角色每张 N 宫格都挂同一张角色卡，见 character-ref-guard K4），不靠 N 宫格 prompt 文本

### 与下游 I2V 的关系（子帧 → 视频）

逐镜头 N 宫格可直接作为视频生成的**首帧/尾帧候选**：用户从 N 宫格里**人工选 1-3 格**当关键帧，送 `generate_video`（model 填 `seedance_2` 或 `kling_3_silent`）走 I2V / 首尾帧生成视频 clip。落到真实新参数：

子帧选定规则：
- 静态镜头 → 选 1 格当首帧：`generate_video(..., first_image=该格图)`（i2v）
- 有运镜 / 姿态变化 → 选 2 格当首尾：`generate_video(..., first_image=首格, last_image=尾格)`，用 seedance_2 / kling_3_silent 的**首尾帧**能力补中间运动
- 大动作 → 选 3-4 格里挑首尾两端做 `first_image`+`last_image`，中间过程交给模型补；要锁角色/场景再叠 `reference_images=[角色卡, 场景图]`
- 送进生成前，对选中的格图跑 `read_media(image, focus="主体是否顶边/脸糊不糊/几根手指")` 自检，坏格别硬当首帧

> 选中的格子用 `reference_image_paths` 传给 `generate_video`；未被选中的格子作为参考保留，不送入生成。
> 注意：N 宫格是一张图里的多个小格，要把某格当独立首帧用，需先把该格**裁切成单独图片**。啊机当前**没有自动裁格工具**（`edit_image` 是改图/局部重绘，不是裁格/切图工具，别拿它当裁格用）——当前落地方式：让用户手动裁出该格再回传路径，或在生成 N 宫格时就**对要当关键帧的镜头单独再出一张满幅整图**（不走 N 宫格、直接 `generate_image` 出单图当首帧），避免裁切环节。那张满幅首帧若只差小修（去背景杂物/换色/补道具），可 `edit_image(满幅图, "...保持人物五官不变")` 局部改，不必整图重出。

---

## 参考图优先级（有参考图先抽 profile）

只要有参考图（通过 `reference_image_paths` 传入），先**读出它的真实视觉属性、抽取视觉 profile**，再写 N 宫格 prompt——别凭文件名臆测内容。参考图不是可选灵感，而是所有格子的视觉约束。
> 怎么读（真实工具）：用 `read_media(image[, focus])` 让视觉模型客观描述参考图的真实主体/风格/主色/构图/光，或针对 `focus` 回答（只读、不扣生成费、无确认卡）；参考图若已是画布节点，可叠用 `canvas_get_node` 取已登记描述。**别凭文件名臆测内容**——先 `read_media` 读真实属性再写 N 宫格 prompt。

每张参考图必须提取：
- 主体 / 物件 / 场景：图里实际出现了什么
- 风格：摄影、写实、插画、水彩、动漫、像素、油画等
- 色彩：冷暖、明度、饱和度、主色和点缀色（对照 `references/visual/color.md`）
- 构图 / 取景：主体大小、视角、留白、镜头感（对照 `references/visual/composition.md`）
- 光线 / 材质：软硬光、方向、质感、表面反光或纹理（对照 `references/visual/lighting.md` / `materials.md`）
- 氛围：戏剧、轻松、暗黑、温柔、荒诞等

多张参考图时，提炼共同主体、共同风格、共同色彩、共同氛围，合并成一个 `unified style profile`；所有格子都沿用这个 profile。单张参考图时，该图的主体、风格、色彩、光线和情绪就是绑定约束。

> **@标记翻译**（落用户决策）：用户若用 `@Image1` / `@ref` 之类标记指代某张参考图，**翻译成啊机真实派单字段 `reference_image_paths`**——把被 @ 的那张图的真实路径放进数组，并确保引用的图确实是对的那张（用户决策：吃 @ 映射，前提是参考图正确）。prompt 文本里**不**保留 `@Image1` 这种标记（模型读不到，漏传 = 视觉约束丢失）。

---

## 叙事与参考图冲突

参考图与用户叙事冲突或无关时，不丢参考图。

- 保留参考图核心主体 / 物件 / 视觉识别，在每格都出现或被明确关联。
- 保留参考图风格、色盘、光线、材质和氛围。
- 把用户叙事改写成围绕参考主体发生的场景、时间推进或主题覆盖。
- 不把参考图降级成"风格参考"后换掉主体。

例：参考图是红苹果，用户要太空大战 → N 宫格应是"红苹果进入太空大战场景"的连续画面，而不是直接生成飞船大战。

---

## 拆格中间结构（复杂任务先搭骨架再合成 prompt）

复杂叙事 / 多参考图任务，派 `generate_image` 前先在内部形成中间结构，再合成最终 prompt：

```text
reference_analysis: 参考图主体、风格、色彩、构图、光线、材质、氛围；无参考图则写 no reference images
style_profile: 所有格子必须遵循的统一视觉 profile
reconciliation_strategy: 用户叙事如何适配参考图主体与风格
panels: rows × cols 个格子，每格含 row / col / description（自包含画面描述）
overall_prompt: 生成整张 N 宫格单图的合并 prompt，含布局、单格比例、每格内容、统一风格和参考图锚点
```

中间结构是给啊机自己理思路的，**最终只把 `overall_prompt` 喂给 `generate_image`**。

---

## 关键技法关键词（写进 generate_image 的 prompt）

```
布局触发: single image grid layout, [X] columns × [Y] rows, [N] panels total
单图强调: single image output, NOT [N] separate images
格数强调: EXACTLY [N] panels, ONLY [Y] rows, NO extra rows
背景: pure white #FFFFFF background (或其他 hex)
边距: equal cells, no borders or grid lines between cells
       (或: clean cell separation with thin lines)
       (或: generous white space around each cell)
排序: arrange in reading order (left to right, top to bottom)
一致性: consistent style across all panels, same color palette,
       identical lineart weight (绘画类)
       same lighting and tone (摄影类)
参考图: strictly follow the reference subject, unified style profile,
       color palette, lighting, texture, and mood across every panel
```

## 通用 Negative

> 啊机图像模型按各自模型档处理负向（部分模型有独立负面字段，部分没有）。**先正面化**（如怕跨格风格乱就正面写 `consistent style across all panels`），确需负向再按所选 `generate_image` 模型档的写法落，不另造字段：

```
separate images, inconsistent styles, different art styles, text labels,
borders between cells (除非要求), busy backgrounds
```

---

## 比例必须显式推导（CRITICAL — 最常见翻车点）

`aspect_ratio`（画幅比例，由主脑/任务下发给 `generate_image`）控制的是**整图比例**，不是单格比例。光说「1:1」会被模型当成整图比例 → 4×2 网格塞进正方形导致单格被压扁。

prompt 必须**推导清楚**三者关系，把整图比例 / 单格比例 / 网格数都写明白。

公式：**整图比例 = 列数 : 行数 × 单格比例**（用户要单格 1:1 时，整图比例 = 列数 : 行数）

常见场景（用户要单格 1:1）：

| 网格 | 单格目标 | 推导出的整图比例 |
|---|---|---|
| 4×2 = 8 格 | 1:1 | **2:1** |
| 3×3 = 9 格 | 1:1 | **1:1**（巧合）|
| 2×4 = 8 格 | 1:1 | **1:2** |
| 4×3 = 12 格 | 1:1 | **4:3** |

prompt **必须显式三件事**：

```
N panels in X columns × Y rows
each panel is 1:1 (square)
overall canvas aspect ratio = X:Y
```

并把推导出的整图比例同步设到 `generate_image` 的画幅参数（画幅由主脑下发，按所选图像模型档的画幅写法落，不在 prompt 文本里编尺寸像素数）。

表情包 / sticker / 头像 / 角色卡类用户即使没明示，默认期望单格 1:1，啊机必须主动推导出整图比例。

---

## 表情包 / 角色多表情变体场景

表情包 = N 宫格布局 + 人物一致性，强制配合 character-ref-guard 使用：
- 角色卡通过 `reference_image_paths` 传入，prompt 必须含 `same character from reference, facial features unchanged`（对应 character-ref-guard K4 参考图强绑 + K6 锁身份放表情）。
- 每格只换表情/姿态，**不换脸、不换发型、不换服装**（违一致性即翻车）。
- 守 character-ref-guard K7：即使做夸张表情，五官也要清晰可辨，不把脸做糊。

---

## 与其它 reference 的关系

- 景别系统 / 构图参数（跨格保持同一景别系统）→ `references/visual/composition.md`
- 色彩 / 光线 / 材质的物理参数（抽参考图 profile、写每格光影）→ `references/visual/color.md`、`lighting.md`、`materials.md`
- 人物一致性 · 锁脸（同角色跨格/跨镜强绑参考图）→ `contracts/character-ref-guard.md`
- 子帧选出来转视频（首尾帧 I2V）→ `model-prompts/seedance-2.md`、`model-prompts/kling.md`
- 分镜怎么拆（用法二的"每个镜头"从哪来）→ `references/directing/storyboard-discipline.md`
