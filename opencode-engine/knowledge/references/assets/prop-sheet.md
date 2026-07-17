---
name: 道具多视角设定图（prop sheet / 四视图）
category: assets
triggers: [道具卡, 道具四视图, 道具参考图, prop sheet, 道具三视图, 道具turnaround, 道具设定图]
priority: 90
applies_to: [短剧, 漫剧, 电影策划, 广告, 通用]
enforced_by: [prompt]
---

# 道具多视角设定图（prop sheet）

> 对标 MiniMax `references/assets/prop-sheet.md`，翻译采纳 + 映射啊机真实工具 + 落用户决策。正文中文重写，非复制竞品。
>
> **它回答**：剧情里需要保持一致的关键道具（信物 / 武器 / 系统面板 / 特定包装），怎么出一张「同一个道具、多个角度画在一张图里」的标准四视图，让它在多镜里长一个样。
>
> **啊机原状（对照 07 组）**：啊机道具卡原来只在 `分镜表规范.md` 三里说"含外形/材质/颜色"——是**单图描述**，没有多视角 turnaround 这层交付物。本文件补上「16:9 横版 4 视角」标准设定图。

---

## 0. 真实工具与红线（防杜撰，先读）

- **出图工具**：`generate_image(prompt, model?, size?)`。参考图按其实际入参走（不是 `reference_image_paths` API 字段，是把参考图节点/url 交给图像生成员经此工具入参喂模型）。
- **啊机没有 `edit_image`**：MiniMax 的"小问题 image edit"在啊机落地为「带成品图当参考 `generate_image` 重出」；纯局部重绘当前接口做不到 → `failed:true, reason: edit_tool_not_available`（**工具规划中 Phase3 补**），绝不假装调编辑工具。
- **图像模型只三个**：`gpt_image_2` / `gemini-2.5-flash-image`（俗称 nano banana）/ `nano_banana_pro`。**啊机没有 midjourney**——MiniMax 在道具卡里推荐 midjourney 的地方，映射到这三个。
- **不搜参考图**：MiniMax 默认"先搜影视/游戏/IP 同类道具图"——啊机图像生成员**无联网图片搜索工具**，硬写"搜参考"=假能力。啊机起点：用户给道具参考图就用，没有就按文字描述生成。**参考搜图 = 工具规划中（需图片检索 MCP，Phase3）**，当前不写进流程。
- **画布登记**：产物 `generate_image` 自动登记节点，别再 `canvas_create_node` 重写（克隆，canvas-discipline V2）。

---

## 一、要不要出道具卡（先判定）

是否给某道具出设定图，先按 `references/assets/asset-extraction.md` 的道具判定（叙事重要性 × 视觉独特性 + 戏用道具）。**本文件只管"决定要出之后怎么出图"。** 需求驱动：只给剧情真正反复用到、需要保持一致的关键道具出卡（呼应 `资产规划与绑定.md` 一"只生用到的"），不全量出道具卡。

---

## 二、视角与布局（四视角）

默认输出 **一张 16:9 横版、4 视角水平排列的道具设定图**：正面 / 侧面 / 3-4 侧面 / 背面。

硬约束：
- "道具三视图 / 道具卡 / prop sheet"默认仍生成 **4 视角**；只有用户明确"只要 2 视角 / 竖版"才改。
- 中灰工作室背景、均匀柔光；**无环境、无人物、无手、无文字、无标签、无尺寸线、无水印**。
- 道具完整不裁切、不重叠，视角间留白均匀、尺度一致。
- 4 视角是**同一物体**：形状/尺寸/材质/配色/细节等级一致。
- prompt 必须写：`All 4 views show the EXACT SAME object from different angles — identical shape, size, color, material, and detail level.`

### 特殊道具例外（按形态分布局）

- **扁平物**（文件 / 卡片 / 契约书）：正面 + 背面 + 侧面薄厚，不强行四视角。
- **对称物**（瓶 / 杯）：正面 + 3/4 + 俯视，重点展示口部/顶部结构。
- **超长物**（刀剑 / 权杖）：竖版 9:16，或横版全长 + 局部细节特写。
- **组合物**（剑+鞘、枪+弹匣）：组装态 4 视角；拆解态另出 1 张平铺部件图。

---

## 三、prompt 模板

```text
[道具名称] prop reference sheet, 4-angle turnaround arranged horizontally in ONE single 16:9 image,
front view | side view | three-quarter view | back view,
All 4 views show the EXACT SAME object from different angles — identical shape, size, color, material, and detail level across all views. Each view roughly equal width, evenly spaced, consistent scale.
[材质关键词: 反光率/粗糙度/颗粒，不写"高级质感"], [年代/风格关键词], [尺寸参照暗示],
[关键细节: 雕花 / 磨损 / 发光 / 铭文等],
neutral gray studio background, product-photography style, uniform soft studio lighting from a consistent direction, sharp focus.
NO text, NO labels, NO human, NO hand, NO dimension lines, NO watermark. Output as ONE single image, NOT four separate images.
```

**负向思路**：`human, hand, finger, person, shadow on ground, gradient/colored background, environment, scene, text, label, watermark, annotation, dimension line, different designs per view, inconsistent proportions, mismatched colors, varying scale, cropped`。
- `gpt_image_2` 文字遵循度高，可把排除句直接写进 prompt。
- `gemini-2.5-flash-image` 用了参考图时追加：`Ignore any guide lines, text, numbers or annotations in the reference; render a clean prop only.`

### 派单怎么写（媒体派 image 生成员，不透传原话）

- `task_description` 写"生成道具**四视角参考图**"，不能写"三视图"。
- 比例默认 `16:9`（经 `generate_image` 的 `size?` 表达；特殊道具或用户明确时可调，如超长物竖版）。
- 把用户说的"道具三视图"转成标准 4 视角；禁止在 prompt / 文件名里写 `three-view` / `3 views`。
- 参考图（用户给的）放进 `generate_image` 入参，prompt 里指代清楚。
- 禁止把四视图拆成 4 次调用——一张图一次 `generate_image`。

---

## 四、模型选择（只在三个真实模型里）

- 默认首选 `gpt_image_2`：多视角布局稳、细节精确、文字遵循度高（最适合道具卡）。
- 需要更强概念设计 / 美术品质：用 `gemini-2.5-flash-image`（俗称 nano banana）或 `nano_banana_pro`（**不是 midjourney——啊机没有**）。
- `gpt_image_2` 拒绝武器 / 血迹 / 破损内容时，改为"影视道具 / 舞台道具"表述重试；仍失败切 `gemini-2.5-flash-image`，带前一状态参考图。
- 模型由啊机定，图像生成员不换不 fallback；不可用就 `failed:true, model_signal: ask_user_for_model` 上抛。

---

## 五、QC 与返工（啊机无 edit_image，修复走重出）

自检：
- [ ] 4 视角清晰完整、无裁切；
- [ ] 比例一致、材质/配色/关键细节一致；
- [ ] 中灰工作室背景，无人物/手/文字/标签/水印；
- [ ] 风格符合项目美学。

> **新工具 · 客观自检（`read_media`）**：用 `read_media(image, focus="是否四视角同一物体（形状/尺寸/配色/材质一致）、有无裁切、背景是否纯中灰、有无人手/文字/尺寸线/水印")` 回读这张道具卡，再逐项对清单核，比肉眼判"四视角像不像同一物"更稳。只读不扣费。

修复：
- **小问题**（某视角略偏、背景不净）→ 成品图当参考 `generate_image` 重出，prompt 写"保持 X 只修 Y"。**不调 edit_image（不存在）**。
- **大问题**（四视角不像同一物、布局塌）→ 重新生成。
- 受控重生 **≤2 次**；仍不行上抛啊机报建议，不无限重试。
- 局部精修做不到 → `failed:true, reason: edit_tool_not_available`（Phase3 补）。

> **新工具 · 局部精修（`edit_image`）**：道具卡只有**某一处小瑕疵**要修（如某视角背景没擦干净、混进一只手、一处铭文/磨损画错），而四视角整体形态一致时，用 `edit_image(image, prompt="只修该处、其余视角保持不变")`（默 flux_kontext_pro，付费经确认闸），比整张四视图重出更省、更不动其余视角的一致性。四视角整体不像同一物才走重出/重生。改完 `read_media` 复核没误伤别视角。

---

## 六、组合与状态变化（接 asset-extraction / 资产规划与绑定）

- 组合物先出组装态 4 视角；必要时再出拆解态平铺图。
- 道具有明显状态变化（完好→破损 / 干净→血迹 / 关闭→打开发光）时，每个关键状态单独出卡。
- 状态间**链式生成**：前一状态成品当参考图（`generate_image` 入参）生成下一状态，保持造型一致（呼应 `资产规划与绑定.md` 三链式保脸）。
- 命名沿用 `{道具名}·{状态}`（间隔号 `·`、禁括号、≤24 字，`资产规划与绑定.md` 二）。下游视频生成把道具卡当参考图传（seedance2.0 吃 `@Image1`，前提参考图对，video.md §4）。

> **新工具 · 链式核对 + 视频段传道具卡**：
> - 做链式下一状态（完好→破损/血迹/打开发光）前，先 `read_media(前一状态成品图, focus="确认道具当前造型/材质/配色/已有细节，哪些要 KEEP")`，据此写准下一状态的"保持造型 + 只加 X"，别漏掉要保留的细节。
> - 下游视频段让道具长一个样时，把道具卡放进 `generate_video(..., reference_images=[道具卡])`，prompt 里 `@图片1` 对位它（声明顺序=实发，`character-consistency.md` 六）；同段还要锁角色/场景就按序追加对 `@图片2/@图片3`。

---

## 七、自检清单

- [ ] 该道具确需出卡（叙事重要 + 视觉独特 / 戏用），不是全量
- [ ] 4 视角、同一物体、中灰底、无人手文字尺寸线
- [ ] 特殊形态用了对应布局（扁平/对称/超长/组合）
- [ ] 一张图一次 `generate_image`（没拆 4 次）
- [ ] 模型在三个真实模型内，没引 midjourney
- [ ] 没硬写"搜参考图"这种无工具的能力
- [ ] QC 修复走重出，没假装调 edit_image
- [ ] 状态变化链式带参考图保形态
- [ ] 没引用任何不存在的工具/模型/路径

## 八、与其它 reference 的关系

- 哪些道具该出卡（判定方法论）→ `references/assets/asset-extraction.md`
- 命名 / 链式 / 绑定槽位 → `资产规划与绑定.md`
- 角色 / 场景设定图 → `references/assets/character-sheet.md` / `scene-sheet.md`
- 模型脾气与写法 → `model-prompts/gpt-image-2.md` / `nano-banana.md` / `seedream.md`

## 九、留白（工具规划中）

- 参考搜图分支：需补图片检索 MCP（Phase3），当前不写进流程。
- 局部编辑/精修：需补 edit_image / inpaint MCP（Phase3），当前走参考图重出。
