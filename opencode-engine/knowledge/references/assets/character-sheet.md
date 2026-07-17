---
name: 角色多视角设定图（character sheet / 三视图）
category: assets
triggers: [角色卡, 三视图, 六视图, character sheet, turnaround, 人物参考图, 多角度参考, 角色设定图, 定妆设定图]
priority: 90
applies_to: [短剧, 漫剧, 电影策划, 广告, 通用]
enforced_by: [prompt]
---

# 角色多视角设定图（character sheet）

> 对标 MiniMax `references/assets/character-sheet.md`，翻译采纳其方法论 + 映射啊机真实工具 + 落用户决策。正文中文重写，非复制竞品。
>
> **它回答**：从一句角色描述/一张参考图，怎么产出一张「一个人、多个角度同时画在一张图里」的标准设定图（turnaround），让后续每一镜都能拿它当脸锚保一致。
>
> **啊机原状（对照 07 组）**：啊机原来的"角色卡" = **单张定妆照**（agent/image.md §7：完整全身、头到脚、占 70-85%、推荐 3:4 竖版）。这是 MiniMax 没有、啊机也有用的形态，但它**不是多视角设定图**。本文件给啊机补上「3×2 六视角 turnaround」这层标准交付物，与原来的单张定妆照**并存、按需选**（见"一、两种交付物怎么选"）。

---

## 0. 真实工具与红线（防杜撰，先读）

- **出图只有一个工具**：`generate_image(prompt, model?, size?)`。参考图驱动按它实际支持的入参走（参考图喂给模型靠这一个工具，**不是**单独的 `reference_image_paths` API 字段——派单时把参考图节点/url 交给图像生成员，它通过 `generate_image` 入参传给模型）。
- **啊机没有 `edit_image` / 独立图生图编辑工具**。MiniMax 里"小问题用 image edit 修"的做法，啊机落地为：① 用 `generate_image` 带上一版成品图当参考重出（参考图驱动，只改要改的）；② 真要"只在原图上局部重绘一块"而当前接口做不到 → 如实返回 `failed:true, reason: edit_tool_not_available`，**绝不假装调用一个不存在的编辑工具**。独立局部编辑工具 = **工具规划中（Phase3 补）**。
- **图像模型只有三个**：`gpt_image_2`、`gemini-2.5-flash-image`（俗称 nano banana）、`nano_banana_pro`。**啊机没有 midjourney**——MiniMax 在设定图里推荐 midjourney 的地方，啊机一律映射到这三个之一。
- **无官方布局模板图**：MiniMax 用它自家 CDN 的灰底剪影模板当第一张参考图。啊机**没有**这个官方模板资源，不引用任何外部 CDN 占位图（那是悬空路径）。啊机改用**纯文字把网格布局写死在 prompt 里**（见"四、prompt 模板"），不依赖模板图也能稳定出六宫格。
- **画布登记**：产物由 `generate_image` 自动登记画布节点（image.md §8 / canvas-discipline V2），**别再** `canvas_create_node` 重写（克隆）。需要核对源图节点用 `canvas_get_node`。

---

## 一、两种交付物怎么选（啊机并存，不是替换）

| 交付物 | 长什么样 | 什么时候用 | 文件归属 |
|---|---|---|---|
| **单张定妆照**（啊机原有） | 一张竖版全身像，一个角度 | 快速出个形象、单图项目、用户只要一张定妆图、预算紧 | agent/image.md §7 + `资产规划与绑定.md` |
| **多视角设定图 / 六视图**（本文件新增） | 一张 16:9 横版，3×2 六个角度画在一起 | 角色要在**多镜/多状态/多张图**里反复出现、要做严格一致性、用户说"三视图/角色卡/turnaround/多角度参考" | 本文件 |

- 触发词命中"三视图 / 角色卡 / character sheet / turnaround / 多角度参考"且角色要反复用 → **走六视图**。
- 用户只说"画个人/出张形象/定妆照"且不强调多角度 → 走**单张定妆照**（原流程）即可，不必强上六视图烧钱。
- 拿不准 → 默认六视图（一致性资产收益高），但**这是一次付费 `generate_image` 调用，受付费人在环约束**（调用自带付费确认卡，用户亲点才扣费）。

> 默认填充：用户没指定的参数（布局/视角数/背景色/画风）自动填本文件默认，**不主动反问**。唯一需要确认的是模型选择（见"五、模型选择"）和性别不明（见"二"）。

---

## 二、进设定图之前的两道前置闸（不脑补）

1. **性别/身份必询关卡**（contracts/character-ref-guard.md K1/K2）：描述未明确性别、仅凭代词无法确定 → **不自己定、不默认男性**，返回缺口给啊机去问用户。给了角色参考图的，以图为准不问。
2. **资产依据**：已有资产表（`asset-extraction.md` 抽出的角色名/状态/造型）就按表执行，不重新发明人物状态、服装套数；没有就先从用户描述整理「角色名 + 状态 + 服装 + 面部特征关键词」。多状态变体命名沿用 `资产规划与绑定.md` 二：`{基础名}·{状态}`（间隔号 `·`、禁括号、≤24 字）。

> **啊机不做 MiniMax 的"搜明星选角参考图"分支**。MiniMax 让 agent 去搜 3-4 个影视明星图给用户挑——啊机图像生成员真实工具里**没有联网图片搜索工具**，硬写"搜明星图"=假能力。啊机的起点是：用户给参考图就用，没有就按文字描述生成。**选角搜图 = 工具规划中（需先补图片检索 MCP，Phase3 评估）**，当前不写进流程。

---

## 三、标准布局（六视角）

默认输出 **一张 16:9 横版、3 列 2 行共 6 格的设定图**：

- **上行（3 格）**：全身正面 / 全身侧面 / 全身背面。每格头到脚完整、脚可见、不裁切。
- **下行（3 格）**：正脸特写 / 侧脸特写 / 3/4 脸特写。只画头/肩特写，**不画全身**。

硬约束：
- 六格必须是**同一人物、同一服装、同一发型、同一画风**。
- 背景为干净中灰色（`#7c7c7c` 一类的均匀灰），柔和工作室漫射光；它是资产参考图，不是写真/海报/剧情场景。
- "三视图 / 四个方向 / 前后左右"默认仍走这套六视角；只有用户明确说"只要 3 个全身 / 2×2 / 竖版"才改布局。

### 头身比（必写，每个全身格都适用）

prompt 必须写头身比 + 物理锚点，不能只写一次：

- 写实 / 影视感 / 少女漫：**7.5–8 头身**。`Head occupies only 1/8 of total height. Legs visibly longer than torso. Navel around 60% height from the ground.`
- 韩漫 / webtoon：**8.5–9 头身**。`Head very small relative to body. Legs extremely long and elegant, dramatically longer than torso.`
- Q版 / chibi：**2–3 头身**。`Head enormous, roughly 1/2 to 1/3 of total height. Body and limbs stubby and compact.`
- 3D 手办 / 盲盒：**3–4 头身**。`Large head, compact stylized body, toy-like proportions.`

---

## 四、prompt 模板（无模板图版 · 啊机专用）

> 啊机无官方布局模板图，所以**靠文字把网格写死**。六格位置、上下行约束、头身比、面部特征、灰底，全部在 prompt 里讲清。

```text
NO text, NO labels, NO captions, NO watermarks anywhere in the image.

Character design reference sheet of [角色名]. ONE single 16:9 horizontal image divided into a 3-column, 2-row grid (6 cells total):
- TOP ROW: full-body standing poses head-to-toe — front view, side view, back view. Feet fully visible, head near top edge, NO cropping.
- BOTTOM ROW: close-up head/shoulder portraits only — front face, side profile, three-quarter view. No legs, no feet, no full-body in bottom row.

[头身比 + 物理锚点声明，每个全身格都适用]
Facial features: [面部特征关键词：脸型/五官/发型发色/肤色等].
[角色描述原文 / 服装设定].
Even soft lighting on face, all facial features clearly visible across every cell.
Plain medium-gray studio background (#7c7c7c), soft diffused studio lighting, consistent identity / outfit / hairstyle across all six views.
Output as ONE single unified image, NOT six separate images.
```

**负向（内嵌成正面化或按模型负面能力走）**：`silhouette, faceless figure, mannequin, multiple different people, different person per panel, mixed identities, separate images, four separate frames, panel borders, action poses, complex background, any written words / letters / captions / text labels, watermarks`。
- `gpt_image_2` 走文字渲染遵循度高，可把上面当 negative 思路写进 prompt 的排除句。
- `gemini-2.5-flash-image` 易复制参考图里的辅助线/标注 → 若用了参考图，追加：`Ignore any guide lines, colored markers, numbers, text or layout annotations in the reference. Output a fully rendered character only.`

### 派单怎么写（媒体派 image 生成员，不透传用户原话）

- `task_description` 写"生成角色**六视图标准设定图**"，不要写"四视图"；把用户说的"前后左右/四个方向"转成标准六视角。
- 比例默认 `16:9`（通过 `generate_image` 的 `size?` 表达成横版尺寸；**禁止从像素/文件名反推比例**——image.md §6）。
- 参考图（用户给的 / 上一版成品）放进 `generate_image` 入参，prompt 里用 `image 1 = 该角色脸` 这种 1:1 指代说清每张图是干嘛的。
- 禁止把六视图拆成 6 次 `generate_image` 调用——它是**一张图**，一次调用出。

---

## 五、模型选择（只在三个真实模型里收窄）

> 角色设定图专属收窄：只在 `gpt_image_2` 和 `gemini-2.5-flash-image` 之间推荐，不给其它候选。`nano_banana_pro` 作通用备选。**没有 midjourney**。

- 写实 / 真人感 / 实拍风：默认 `gpt_image_2`（多视角布局稳、细节精、文字遵循度高）；fallback `gemini-2.5-flash-image`。
- 漫画 / anime / comic：默认 `gemini-2.5-flash-image`（俗称 nano banana，二次元强）；fallback `gpt_image_2`。
- 3D / 手办 / 盲盒 / clay：让用户在 `gpt_image_2` / `gemini-2.5-flash-image` 间选。
- 风格未明：默认 `gpt_image_2`；fallback `gemini-2.5-flash-image`。
- **铁律**：模型由啊机定，图像生成员**不换不 fallback**；不可用就 `failed:true, model_signal: ask_user_for_model` 上抛（image.md §3）。

---

## 六、QC 与返工（啊机无 edit_image，修复走重出）

出图后自检：
- [ ] 6 个视角齐、上行全身无裁切（脚/头未切）、下行不是全身；
- [ ] 六格身份/服装/发型一致，不是六个不同人；
- [ ] 中灰工作室背景，无文字/标签/水印；
- [ ] 面部受光均匀、五官清晰不割裂（防毁脸铁律，contracts/character-ref-guard.md K7）。

> **新工具 · 出图客观自检（`read_media`）**：上面这些 QC 项别只靠肉眼一扫。用 `read_media(image, focus="数一数有几个视角、上行是否全身不裁、六格是否同一人同服装同发型、有无文字水印、面部五官是否清晰")` 让视觉模型客观回读这张设定图，把模型的描述对照清单逐项核。`read_media` 只读不扣费，是六格"像不像同一人"的低成本判官。

修复：
- **小问题**（某格略偏、灰底不够干净）→ 把这一版成品图当参考，`generate_image` 参考图驱动重出，prompt 里写明"保持 X，只修 Y"。**不调 edit_image（不存在）**。
- **大问题**（六格不像同一人、布局塌）→ 重新生成。
- 受控重生 **≤2 次**（baseline R-retry / character-ref-guard）；仍不行 → 上抛啊机，报已尝试手段 + 建议（换模型 / 换参考图），**不无限重试**。
- 局部精修（"只重画左眼"这类）当前接口做不到 → `failed:true, reason: edit_tool_not_available`，等编辑工具（Phase3）。

> **新工具 · 局部精修（`edit_image`）**：六视图里只有**某一处小瑕疵**要修（如某格领口颜色错、某处发丝乱、背景一点杂物），而六格整体身份/布局都对时，用 `edit_image(image, prompt="只修该处、其余保持不变")`（默 flux_kontext_pro，付费经确认闸），比把整张六视图重出更省、更不动其余五格。仅当问题是"整张不像同一人/布局塌"这类大问题时，才走重出/重生。改完用 `read_media` 复核没误伤别格。

---

## 七、生成后立刻锚定（接 character-consistency）

每生成一个角色/状态的设定图后，立刻提取**文字锚点（anchorText / Lock Card）** 并建立"图文双锚点"——图像锚点 = 这张设定图，文字锚点 = anchorText（性别年龄 + 脸型发型 + 服装主色 + 标志特征，≤40 字，单一来源逐字复用）。细则见 `资产规划与绑定.md` 与 `对话与锚定锁定.md`（啊机引擎对锚定句有**事后子串校验、被改写机械替换回并告警**的硬轨，是 MiniMax 没有的反超点，保留）。

后续跨镜复用：设定图当脸锚，每次派单**永远把它通过 `generate_image` 参考图入参带上**（漏传一致性当场崩，contracts/character-ref-guard.md K4）。

---

## 八、多状态与链式（接 asset-extraction / 资产规划与绑定）

- 多状态（`沈砚·受伤`、`沈砚·战斗服`）按 `asset-extraction.md` 的**链式 / 独立**关系执行：
  - **链式**（后状态 = 前状态 + 新增变化）：N 完成再做 N+1，**用 N 的成品设定图当参考图**（`generate_image` 入参）保脸；逐项写 `KEEP 已有` + `ADD 新增`，伤损精确写位置。
  - **独立**（完全换装 / 时间线分离）：可并行。
- `gpt_image_2` 拒绝血液/伤口内容时，先用 `theatrical stage makeup` / `stage prop blood` 影视化道具妆表述重试；仍失败切 `gemini-2.5-flash-image`，并带前一状态参考图。
- 命名沿用 `{基础名}·{状态}`；下游视频生成把设定图当参考图传（seedance2.0 吃 `@Image1` 标记，前提参考图是对的那张，video.md §4）。

> **新工具 · 链式核对 + 视频段传设定图**：
> - 做链式下一状态前，先 `read_media(前一状态成品图, focus="确认有哪些已有特征要 KEEP、原伤损/服装在什么位置")`，据此写准 `KEEP/ADD` 清单，别凭记忆漏掉要保留的特征。
> - 下游视频段把这张设定图当脸锚时，落到 `generate_video(..., reference_images=[设定图])` 入参，prompt 里 `@图片1` 对位这张设定图（声明顺序=实发，`character-consistency.md` 六）；多角色就按序放多张设定图对 `@图片1/@图片2`。

---

## 九、自检清单

- [ ] 选对交付物（多角度复用→六视图；单图→定妆照），没乱花钱
- [ ] 性别/身份不明已上抛，没脑补
- [ ] 六视图：3×2 六格、上行全身不裁、下行特写不画全身、六格同一人
- [ ] 头身比按画风写了物理锚点，每个全身格适用
- [ ] 一张图一次 `generate_image` 调用（没拆 6 次）
- [ ] 模型在 `gpt_image_2`/`gemini-2.5-flash-image`/`nano_banana_pro` 内，没引 midjourney
- [ ] 没引用外部 CDN 模板图（用文字写死网格）
- [ ] QC 走重出修复，没假装调 edit_image
- [ ] 生成后立刻建图文双锚点，跨镜永远带脸锚
- [ ] 没引用任何不存在的工具/模型/路径

## 十、与其它 reference 的关系

- 哪些角色/状态该出设定图（判定方法论）→ `references/assets/asset-extraction.md`
- 锁脸 anchorText / Lock Card / 跨镜复用 → `references/assets/character-consistency.md` + `资产规划与绑定.md`
- 多张参考图混用时各图取什么（防污染）→ `references/assets/character-features.md`
- 道具 / 场景设定图 → `references/assets/prop-sheet.md` / `scene-sheet.md`
- 出图防毁脸红线 → `contracts/character-ref-guard.md`
- 模型脾气与写法 → `model-prompts/gpt-image-2.md` / `nano-banana.md` / `seedream.md`

## 十一、留白（工具规划中，绝不当现有能力写）

- 选角搜图分支：需先补**图片检索 MCP** 工具，Phase3 评估再开（当前不写进流程）。
- 局部编辑/精修：需补 **edit_image / inpaint MCP** 工具（Phase3），当前小问题走参考图重出。
- 官方布局模板图：啊机可在 Phase3 自建一张**啊机自己的**灰底网格模板图并登记为内部资产后引用；当前用纯文字网格声明，不引外部 CDN。
