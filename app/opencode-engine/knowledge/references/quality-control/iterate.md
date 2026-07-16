# 重做与迭代修复（iterate）

> **何时读**：**同一任务内出现重试或否决时自动触发。** 不需要用户显式说"iterate / 重做"——只要：
> - 上一次生成结果被用户否决；
> - sub-agent 自己觉得质量不达标需要修改；
> - 出现裁切、构图、一致性、主体丢失问题；
> - 任一 sub-agent 输出被否决后的二次派单。
>
> 第一次正向生成**不读**本文件。
>
> **职责**：把"生成失败/被否决怎么修"做成可查的执行手册——按失败类型查 i2i 重生 prompt 模板，而不是空泛"重做好看点"。
> **原创声明**：本文翻译采纳行业公开的"生成迭代修复"通用范式（KEEP/CHANGE 协议 / 按失败类型分修法 / i2i 重生模板），正文与判据为啊机沉淀，全程映射啊机真实工具。
> **与啊机已有的关系**：啊机 `workflows/drama/workflow.md §12` 有 KEEP/CHANGE 协议、`agents/orchestrator.md §5` 有指代消解、`contracts/anti-loop.md` 有重试上限——本文**不重造流程层**，补的是啊机缺的**执行层物料**（构图失败 i2i 重生表、氛围吞主体修复——这两块啊机原来整块空）+ 把裁切修复的碎片整理成查得到的分类表。

---

## 真实工具红线（本文全程遵守）

- **i2i 重生 = `generate_image`**（model 填 `gpt_image_2` / `gemini-2.5-flash-image` / `nano_banana_pro`），把要修的原图挂进【锚定槽位】→ 引擎导出 `reference_image_paths`（声明=实发）。本文所有 "i2i with reference" 都落到这里。
- **★精准局部改 = `edit_image(image, prompt[, model])`**（model 默 `flux_kontext_pro`，付费经确认闸）：只改局部 / 换色 / 加减元素 / 修瑕，**保留原图其余不变**——比"带参考图整图重出 `generate_image`"更精准、改动不外溢。两条路并存按需选：
  - **要保住原图绝大部分、只动一小块**（换某物颜色、去掉/补上一个元素、修一处瑕疵）→ `edit_image` 优先（重出会顺带重画无关区域、易丢一致性）。
  - **要大改构图/景别/整体氛围、或失败到要重来**（脚被切要换取景、整图过饱和要重调）→ 仍走带参考图 `generate_image` 重生。
  - 本文下面各分类表里的"i2i 重生 prompt"凡属"只动局部"性质的（换色、去元素、修一处瑕、保住其余）→ 落地时优先改用 `edit_image`；属"换取景/换构图/换氛围"的 → 仍走 `generate_image` 重生。
- **改前/改后自检 = `read_media(image[, focus])`**（只读、不扣生成费、无确认卡）：让视觉模型客观描述真实画面，或针对 `focus` 回答（如 `focus="脚和地面是否完整可见"`）。本文所有"自检""核对参考图真实属性"都落到它——**改图/重生前先 `read_media` 看清原图真问题，改完再 `read_media` 核对修没修对**，别凭记忆/文件名臆断。
- **图像编辑（小修）**：优先 `edit_image`（局部精准）；要整图风格重铺才走 `generate_image` 带参考图 + 修改 prompt。强度走措辞控制——同 `product-consistency.md` 五。
- **I2V 首帧重做**：重画首帧仍是 `generate_image`；下游视频是 `generate_video`（`seedance_2` 音画同出 / `kling_3_silent` 纯画面），首帧走 `firstFrameUrl`（role=first_frame 槽导出）。
- 重生结果落画布：改已有 asset 走 `canvas_update_node`（传 nodeId 走 PATCH，不新建重复节点，见 `contracts/canvas-discipline.md`）；读源节点 `canvas_get_node` / `canvas_list_nodes`。
- **啊机无 negative 独立字段**：本文模板里的 `Negative:` 段是 MiniMax 原文写法——**啊机落地时翻成内嵌 `no X` 短语缀 prompt 末尾**（同 `产品保真与文案纪律.md §1.7`），或优先正面化（"主体清晰可辨"代替 negative "blurry"）。出视频（seedance/kling 无负面字段）→ 全部正面化，不塞负面段。
- **`strength` / `denoise` 不在知识层暴露**——i2i 变化幅度靠"KEEP/CHANGE 措辞 + 参考图"控制，不给数值档（同 `product-consistency.md` 五）。

---

## 0. 通用 KEEP / CHANGE 块协议

> 啊机已有此协议（`workflows/drama/workflow.md §12` + `orchestrator.md §5` 指代消解）。本节是它的**完整执行版**，补 MiniMax 的"prompt 句法位置规则"（啊机原来较弱的那半）。

重做画布上已有的 asset（"这版手太老了重做"、"换一个第一帧再生成视频"、"重做镜头 3"），orchestrator **不是从头开始**——必须**把 fix 叠加在原始创作意图之上**。Sub-agents（image / video / audio）只识别 KEEP / CHANGE 块格式并尊重它，**不 reword MUST-KEEP 子句**。

### 失败模式

Sub-agent 是无状态的。若新 `task_description` 只描述 fix，sub-agent 围绕 fix 重写 prompt，原始核心意图（一个关键动作 / 一个状态变化 / 一个关键细节）会被降级成段落里的半句话——或被丢弃。模型注意力被吵闹的 fix 修饰词夺走，原始动作渲染不到位。用户看到 fix 落地了但原始细节消失了。

### 强制工作流

派发任何 regeneration sub-agent 调用前：

1. **定位原始意图。** 在父 session 第一条用户消息里找到描述本 asset 的原话（或对镜头视频，对应剧本中的镜头）。**逐字引用——不 paraphrase**（这就是 `orchestrator.md §5` 的指代消解：carry 被指代的真实原话作基底）。

2. **定位上一版 `task_description`。** 找出**核心动作子句**——描述主要运动 / 状态变化 / 关键细节的那一句（如"lifting it slowly toward her lips"、"the door opens and light spills in"）。这是 **MUST-KEEP 子句**。

3. **用显式 KEEP / CHANGE 块构造新 `task_description`**（啊机补强的句法位置规则在这）：

   ```text
   This is a regeneration. Original creative intent MUST be preserved; the user's fix is layered on top.

   MUST KEEP (verbatim — do NOT reword, do NOT demote to a modifier):
   <quoted original-intent line>
   <quoted core-action clause from previous task_description>

   CHANGE (the fix the user requested):
   <user's fix description>

   Prompt construction rule: place MUST-KEEP core action as the primary verb-driven sentence;
   place CHANGE as supporting modifiers AFTER it, never before, never embedded inside.
   Modifier count must not dominate the core action's word count.
   ```

4. **验证重心。** sub-agent 回报后，若实际 prompt 把核心动作埋在 5+ 行 fix 修饰词后面、或变成从句，**重派要求更严的措辞**。

### 何时套用

每次 regeneration：被否决的首帧、有质量问题的 video clip、对话改了的 audio、任一构成元素改了之后的最终终剪重并。**只在用户明确说「忽略上一版从头来」时跳过**——此时按全新生成处理。

---

## 重试上限（CRITICAL）→ 指向啊机硬轨

> 啊机的重试上限是**代码硬轨**，比 MiniMax 的"约定 3 次"更工程化（`contracts/anti-loop.md`：语义指纹滑窗 + 步数上限 + 长生成超时兜底，永不无限挂起）。

同一 asset 最多受控重试 **2 次**（啊机多处契约取 2，比 MiniMax 的 3 更克制）。

- 第 1-2 次失败：按本文修复流程正常迭代（调 prompt / 换策略 / 加硬约束）。
- 第 2 次仍不满意：**停止重试**，上抛主脑，主脑向用户汇报：
  1. 失败原因（裁切？构图？一致性？主体丢失？）；
  2. 已尝试的修复手段；
  3. 建议下一步（换模型 / 调措辞 / 降低某项要求 / 手动编辑）。

禁止超限的自动重试循环——框架的语义指纹滑窗会把"同参数重复调用"判成 loop 直接 STOP。换模型走 sub-agent 上抛 + 主脑 `ask_user`（不预构造 fallback 链，见 `agents/orchestrator.md §3`）。

---

## 1. 裁切修复（脚 / 头 / 侧边被切）

> 啊机有裁切核心（`agents/image.md §5` full-body 硬表达 + `单图与组图质量标准.md C5` 逐元素取景），本节把它整理成**按裁切类型查修法**的完整表（啊机原来碎）。

### △ 红线（高频翻车点）

用户说"全身像 / full body / character sheet"，agent 直接 prompt 写 `full body`，backend 默认裁到七分身（腰/膝盖以上），脚被切掉。**这不是模型能力问题，是 prompt 没用硬表达。**

| 写法 | 性质 | 后果 |
|---|---|---|
| × `full body shot` / `whole body` | 弱表达 | 裁到大腿/膝盖 |
| × `from head to toe` | 略好仍易裁 | 偶尔到脚不稳定 |
| ✓ `head-to-toe full body, including feet, no cropping at legs / waist` | 硬表达 + 否定约束 | 真到脚 |
| ✓ `full body, feet visible, ground or floor visible, no leg cropping` | 同上 + 地面参照 | 同上 |

**强制 2 项**（重生 prompt 含 "full body / 立绘 / character sheet" 任一时必须双满足）：
1. **正向硬约束**：`head-to-toe` + `including feet` + `feet visible` 三选二；
2. **否定约束**：`no cropping at {legs / waist / feet}` 显式否定（啊机落地=内嵌 `no X` 短语缀 prompt 末尾）。

### 裁切类型与修法

| 裁切类型 | 信号 | 修法（i2i 重生 prompt 加） |
|---|---|---|
| 脚被切（最常见）| 全身像但脚/鞋不可见 | `head-to-toe, feet visible, including shoes and ground` |
| 头顶被切 | 头发顶部触图顶 | `full head visible, hair top within frame, room above head` |
| 侧边被切（手/肘/道具）| 侧面元素触图侧 | `arms fully within frame, no edge clipping, complete subject inside frame` |
| 多视图单视图被切 | 多视图里某 1-2 个不到脚 | `each view head-to-toe individually, all views feet visible across the sheet` |
| 群像某人被切 | 多人合影某人脚/头被切 | `group full body, all characters head-to-toe, all feet on ground visible` |
| 中景误判为全身 | 用户要全身但出半身 | `wide shot, far distance, full subject occupies 60% vertical frame` |

### Prompt 模板

**单图全身重生**（落 `generate_image`，原图挂 `reference_image_paths`）：
```text
i2i with reference: {original_image}
KEEP all visual elements (character, style, scene, color), only fix the cropping.
Re-generate as full head-to-toe shot:
  - head-to-toe full body, including feet
  - feet visible, shoes touching the ground
  - ground or floor visible at the bottom of frame
  - no cropping at legs, waist, or feet
  - subject occupies vertical center, with room above head and below feet
  - wide enough framing to show the complete person
```

**群像全身重生**：
```text
i2i with reference: {group_v1}
Re-generate group shot, all characters fully visible:
  - group full body, all members head-to-toe
  - all feet on ground visible
  - all members within frame, no edge clipping
  - sufficient negative space at bottom for ground / shoes
```

### 自检（重生后必走）
1. 脚/鞋是否可见？ 2. 地面/站立面是否可见？ 3. 头顶有 room（不贴顶）？ 4. 多视图时**每个视图**都到脚吗？ 5. 比例自然吗？
任一"否" → 加强约束再 i2i 一次（不超重试上限）。

> **用 `read_media` 替"肉眼自检"做客观核对**：重生后调 `read_media(new_image, focus="脚、鞋、地面是否完整在画面内，头顶有无被切")`，让视觉模型直接回答有没有裁切，比人工扫一眼更稳——尤其多视图/群像逐个核对。改前同样可先 `read_media(原图, focus="哪些部位被切")` 锁定真问题再下 prompt。

---

## 2. 构图修复（啊机原来空着——本文新建）

> 啊机有"好构图什么样"的正向规范（`单图与组图质量标准.md` 三分法/留白/主体占比、`封面与缩略图主视觉配方册.md` 主视觉配方），但**没有"构图失败→i2i 重生怎么修"的迭代表+模板**。本节补这块。

### △ 红线（高频翻车点）

构图失败后用户说"重做，构图好看点"，agent 直接在原 prompt 加 `better composition` / `professional layout` 等空泛词——模型没拿到具体方向，重生还是崩。

| 写法 | 性质 | 后果 |
|---|---|---|
| × `better composition` / `nice layout` | 空泛形容词 | 模型自由发挥，再崩 |
| × 改 negative 加 `bad composition` | 否定无方向 | 没用 |
| ✓ 显式描述新构图（梯度过渡/主体居中/三分/黄金分割）+ 显式描述要避免的旧问题 | 有方向 | 模型有路径 |

**强制 2 项**（构图重生 prompt 必须双满足）：
1. **显式新构图描述**：写出"想要什么构图"——居中 / 三分 / 黄金分割 / 梯度过渡 / 满版式；
2. **显式否定旧问题**：把上一张失败的具体构图问题翻成内嵌 `no X` 短语（啊机落地，不开 negative 字段）。

### 4 类构图失败的修法

| 失败 | 信号 | 修法（i2i 重生加） |
|---|---|---|
| 密度梯度断裂（上下色块硬切）| 上下纯色硬切，文字浮在色块中央 | `seamless tonal gradient between text area and main visual area, no hard color block boundaries, soft visual blend` |
| 主体偏移 / 不居中 | 主体跑边缘/偏小/被框切 | `main subject centered in frame, occupies 50-60% of space, balanced negative space around` |
| 留白塌陷（无呼吸带）| 全画面密布，眼睛无处歇 | `intentional negative space at {position}, luminous emptiness, no texture in breathing space` |
| 构图模式不对（该用沉浸式却用上下色块）| 海报像 PPT 拼贴 | 选定构图模式（immersive overlay / wrap-around / editorial minimal / full bleed / magazine）重写描述 |

### Prompt 模板

**海报/营销图构图重生**（落 `generate_image`）：
```text
i2i with reference: {original_failed_image}
KEEP: subject, copy text, brand color, style, character identity.
CHANGE composition:
  - Use {composition mode}: immersive overlay / wrap-around / editorial minimal / full bleed / magazine
  - Density gradient (continuous, not three sliced regions):
    - high-density area: {subject location, e.g. lower 2/3 main visual}
    - transition band: {middle horizontal band, soft tonal blend}
    - breathing space: {luminous open area, e.g. upper 1/3 intentional emptiness}
  - Text placement: floats on the transition band, never touching high-density area or breathing-space center
  - Avoid: hard color block boundaries, geometric divisions like "Top 1/3 + Bottom 2/3"
内嵌负向（缀末尾）: no hard horizontal color split, no color block layout, no PPT-like flat division, no text floating without anchor, no subject pushed to edge
```

**三分构图重生**：
```text
i2i with reference: {original}
CHANGE composition to rule-of-thirds:
  - main subject placed at 1/3 vertical line, {left or right}
  - secondary elements at intersection points
  - horizon at 1/3 horizontal line
  - asymmetric but balanced
内嵌负向: no dead-centered subject, no single-axis alignment
```

> 海报主视觉的正向配方（不是修复、是首次设计）→ `workflows/poster/reference/封面与缩略图主视觉配方册.md`。

---

## 3. 主体被氛围吞掉修复（啊机原来整块空——本文新建）

> 啊机**完全没有**"氛围效果（motion blur / bokeh / soft focus / dreamy haze）把主体吞掉时怎么 i2i 修回来"这个模块。这是很实战的翻车（用户要氛围又要主体可辨）。本节补整块。

### △ 红线（高频翻车点）

用户要"motion blur 春日海报" / "梦幻 bokeh 婚纱"，出图全幅模糊主体不可辨。agent 重生时**直接删掉 motion blur / bokeh 关键词**——氛围没了，但用户原意（要氛围）也丢了。

| 写法 | 性质 | 后果 |
|---|---|---|
| × 直接删 `motion blur` / `bokeh` | 粗暴去氛围 | 用户原意丢失 |
| × `motion blur but with sharp subject` | 矛盾描述 | 模型困惑 |
| ✓ `{effect} applied to background only, main subject in clear focus, identifiable silhouette preserved` | 氛围限定到背景 + 主体保留 | 真氛围 + 主体可辨 |

**强制 2 项**（主体丢失重生必须双满足）：
1. **氛围效果显式限定到背景**：`{effect} applied to background only` / `{effect} on background, subject sharp`；
2. **主体显式声明保留**：`main subject in clear focus` / `subject silhouette preserved`。

> **此类"只把主体捞回清晰、其余氛围保留"最适合 `edit_image`**：整图重出容易把已满意的氛围/构图也一起重画掉。改用 `edit_image(原图, prompt="keep the atmosphere and composition unchanged, only bring the main subject back into sharp clear focus, identifiable silhouette")`，原图氛围其余原样保留、只动主体清晰度，比重生更稳。改完用 `read_media(结果, focus="主体是否清晰可辨，背景氛围是否还在")` 核对。

### 主体丢失类型与修法

| 丢失类型 | 信号 | 修法（i2i 重生加） |
|---|---|---|
| 全幅 motion blur 吞主体 | 整张拖影，看不出画的是什么 | `motion blur on background only, subject in focal plane sharp and clearly identifiable` |
| Bokeh 吞主体 | 满屏光斑没有焦点 | `bokeh background, subject in clear focus, focal plane on subject` |
| Soft focus 吞产品 logo | 品牌字/logo 看不清 | `product label and brand logo remain crisp, soft focus on background only` |
| Dreamy haze 溶解人物 | 人形剪影不可辨 | `subject silhouette and contour preserved, haze in atmosphere only, not on subject` |
| Heavy grain 糊细节 | 主体细节淹没在颗粒里 | `grain applied uniformly, subject features still readable through grain` |
| 双曝光主体被覆盖 | 第二层把主层盖掉 | `double exposure overlay, primary subject layer remains dominant and recognizable` |
| 强光/强阴影吞主体 | 主体融入光晕或阴影 | `dramatic lighting, subject still well-lit and visible, contrast preserves subject readability` |

### Prompt 模板

**Motion blur 海报重生**（落 `generate_image`）：
```text
i2i with reference: {original_blurred}
KEEP: motion blur atmosphere, theme, color palette, composition.
CHANGE: subject must be clearly identifiable.
  - motion blur applied to background only
  - main subject ({subject_keyword}) remains in clear focus, sharp and recognizable
  - identifiable subject silhouette / shape preserved
  - focal plane on subject, motion blur radiates outward
内嵌负向: no full-frame motion blur, no erased subject, keep focal point, no pure abstract color blur
```

**Soft focus 美妆/产品重生**（与 `brand-logo-guard.md` 第 4 步配合——logo 不能糊）：
```text
i2i with reference: {original_soft}
KEEP: ethereal soft focus mood, color, lighting.
CHANGE:
  - soft focus applied only to background and peripheral edges
  - product label, brand logo, key surface details remain crisp and readable
  - product hero zone in sharp focus
内嵌负向: no blurred logo, no illegible brand text, no lost product details, no all-over softness
```

---

## 4. I2V 首帧重做（啊机补强：pre-action 设计原则）

> 啊机有"坏首帧 ABORT 打回"（`agents/video.md §4`）和首帧质量自检，但**没有"首帧要画成起始姿势、给运动留终点空间"这个为下游视频服务的设计纪律**。本节补。

为下游 I2V 视频（`generate_video`，`seedance_2` / `kling_3_silent`，首帧走 `firstFrameUrl`）重做首帧时，往 image sub-agent 的 `task_description` 加：

- `this is the START frame for an I2V video; the downstream video must animate: <核心动作 verbatim from MUST-KEEP>`；
- 主体处于 **starting / pre-action 姿势**，**不要** mid-action、**不要** post-action——闭合/居中/完全收尾的取景在有运动跟进时是禁忌（模型没空间运动）；
- 运动镜头（lift / open / turn / approach / collide）：把运动**终点区域**纳入取景，让模型有可见空间运动到。

> 完整关键帧设计原则（子画面切分 / 能量映射 / 起中终多帧引导）→ `references/directing/图生视频规范.md`。本节只列 regenerate 场景的精简红线。

> **首帧出来先 `read_media` 自检再喂下游视频**：调 `read_media(首帧, focus="主体是否画坏、有无多指/糊脸、姿势是否是起始姿势")`，画坏直接 ABORT 重画首帧，别把坏首帧喂进 `generate_video`（坏首帧 → 整段视频废，浪费生成费）。锁脸/锁角色一致性时同样用 `read_media` 核对五官。

---

## 5. 通用失败模式（末尾 checkpoint）

- × 重生 2 次仍崩（同模型）→ 模型对该问题训练偏差，**换模型 + 换策略**：sub-agent 上抛 `model_signal: ask_user_for_model`，主脑 `ask_user` 让用户挑下一个模型（**不预构造 fallback 链**，见 `agents/orchestrator.md §3`）。换模型参数对照 `model-prompts/README.md` 各档案。
- × 重生 i2i 但 fallback 落到不支持参考图的模型 → 自动丢参考图、i2i 降级 t2i。`task_description` 必加 `must preserve: i2i, reference image`（能力保留铁律，见 `agents/orchestrator.md §3` + `model-prompts/`）。换模型时检查目标模型是否支持参考图，不支持就别换到它。
- × 改画布已有 asset 时新建了重复节点 → 违 `canvas-discipline`。改已有传 nodeId 走 `canvas_update_node` PATCH，不新建（V4）。
- × "只改一小块"却整图重出 `generate_image` → 顺带重画了已满意的无关区域、丢一致性。**只动局部（换色/去元素/补元素/修一处瑕、保住其余）→ 优先 `edit_image`**；只有要换取景/换构图/换整体氛围才整图重生。
- × 凭记忆/文件名判断"原图哪里坏了"就直接下 fix prompt → 改错地方。改前先 `read_media(原图, focus=...)` 让视觉模型客观说出真问题，改后再 `read_media` 核对修没修对（只读、不扣生成费）。

---

## 与其它知识的关系

- **KEEP/CHANGE 流程层 + 指代消解**→ `workflows/drama/workflow.md §12` + `agents/orchestrator.md §5`（本文不重造，补执行层）。
- **重试上限硬轨**（语义指纹滑窗 + 步数上限）→ `contracts/anti-loop.md`。
- **换模型不预构造 fallback**→ `agents/orchestrator.md §3`。
- **改已有节点不重复建**→ `contracts/canvas-discipline.md` V4/V7。
- **裁切/取景正向规范**→ `agents/image.md §5` + `workflows/ecommerce/reference/单图与组图质量标准.md C5`。
- **海报主视觉正向配方**→ `workflows/poster/reference/封面与缩略图主视觉配方册.md`。
- **I2V 完整关键帧设计**→ `references/directing/图生视频规范.md`。
- **品牌/logo 输出复核**（生成后读输出图）→ `references/product/brand-logo-guard.md` 第 4 步。
- **i2i 强度靠措辞不靠数值**→ `references/product/product-consistency.md` 五。
