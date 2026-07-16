---
name: 场景多视角设定图（scene sheet / 2×2 四宫格）
category: assets
triggers: [场景卡, 场景概念图, 场景参考图, scene sheet, 四宫格, 场景四视角, 场景turnaround, 场景设定图]
priority: 90
applies_to: [短剧, 漫剧, 电影策划, 广告, 通用]
enforced_by: [prompt]
---

# 场景多视角设定图（scene sheet）

> 对标 MiniMax `references/assets/scene-sheet.md`，翻译采纳 + 映射啊机真实工具 + 落用户决策。正文中文重写，非复制竞品。
>
> **它回答**：一个反复出现的物理空间（茅屋内 / 控制室 / 病房），怎么出一张「同一个空间、四个机位画在一张 2×2 四宫格里」的标准场景设定图，让多镜里这个空间的墙/地/顶/家具长一个样。
>
> **啊机原状（对照 07 组）**：啊机场景卡原来只说"含环境/光照基调/时段"——**单图描述**，没有 2×2 四宫格 turnaround。本文件补上四宫格交付物。**啊机原有的"场景派生拓扑序 + 环检测"是 MiniMax 没有的工程反超点，本文件全部保留并接上四宫格。**

---

## 0. 真实工具与红线（防杜撰，先读）

- **出图工具**：`generate_image(prompt, model?, size?)`。参考图按其实际入参走（不是 `reference_image_paths` API 字段，是把参考图节点/url 经此工具入参喂模型）。
- **啊机没有 `edit_image`**：MiniMax 的"小问题 image edit"在啊机 = 带成品图当参考 `generate_image` 重出；纯局部重绘做不到 → `failed:true, reason: edit_tool_not_available`（**工具规划中 Phase3**），不假装调编辑工具。
- **图像模型只三个**：`gpt_image_2` / `gemini-2.5-flash-image`（俗称 nano banana）/ `nano_banana_pro`。**啊机没有 midjourney**——MiniMax 在场景卡里推荐 midjourney 的地方，映射到这三个。
- **不搜参考图**：MiniMax 默认"搜影视/游戏/建筑摄影同类场景图"——啊机图像生成员**无联网图片搜索工具**。啊机起点：用户给场景参考图/概念图就用，没有就按文字描述生成。**参考搜图 = 工具规划中（图片检索 MCP，Phase3）**，当前不写进流程。
- **画布登记**：产物自动登记节点，别再 `canvas_create_node` 重写（canvas-discipline V2）。派生关系连线用 `canvas_connect_nodes(sourceId, targetId)`，透传 `sourceNodeId` 建资产链（V7）。

---

## 一、要不要出场景卡 + 一个空间一张卡（先判定）

- 是否出某场景卡先按 `references/assets/asset-extraction.md` 的场景判定。**一个物理地点 = 一张场景卡**（判断标准："美术师到现场是不是同一块布景"）。
- 命名沿用 `{空间}·{时辰}`（如 `茅屋内·烛光`，`分镜表规范.md` 三）。
- 需求驱动：只给剧情反复用、需保持一致的关键空间出卡，不全量。

---

## 二、布局与视角（2×2 四宫格）

默认输出 **一张 16:9 横版单图**，在 **2×2 四宫格**里呈现 4 个机位。**不是 4 张独立图，也不能拆成 4 次 `generate_image` 调用。**

固定顺序：
- **左上**：正视图，主摄像机位，面向空间主纵深方向。
- **右上**：俯视图，垂直向下，展示空间布局与动线。
- **左下**：镜头在空间**左侧**向右拍（展示右墙与纵深）。
- **右下**：镜头在空间**右侧**向左拍（展示左墙与纵深）。

硬约束：
- 4 格是**同一物理空间**：墙/地/顶/固定家具/材质/色调/光源方向一致。
- 纯环境参考图：**无角色、路人、剪影、人影、动物**。
- 保留不会移动的大型固定物（病床 / 控制台 / 钢琴 / 桌椅），不放可移动小道具。
- 允许细黑线分隔四宫格，但**禁止文字标签 / 方向标注 / 水印 / UI 元素**。
- prompt 必须写：`All 4 views show the EXACT SAME space — identical walls, floor, ceiling, fixed furniture, materials, color palette, and lighting direction.`

---

## 三、prompt 模板

```text
[场景名称] interior/exterior scene reference sheet, 4-view layout in a 2x2 grid in ONE single 16:9 image,
top-left: front view facing the main depth of the space (primary camera, looking into the room from the entrance),
top-right: top-down overhead view (bird's-eye, vertical, showing spatial layout and floor plan),
bottom-left: camera on the LEFT side of the space looking RIGHT (showing the right wall and depth),
bottom-right: camera on the RIGHT side of the space looking LEFT (showing the left wall and depth),
All 4 views show the EXACT SAME space — identical walls, floor, ceiling, fixed furniture, materials, color palette, and lighting direction across all views.
[建筑风格关键词], [氛围关键词],
[关键固定物: 具体列举],
[光线条件: 光源方向 + 色温K + 强度, 4 视角统一],
[空气感: 薄雾 / 灰尘 / 湿气 / 体积光 等],
cinematic concept art, architectural-photography style, NO people, NO characters, NO figures.
thin black grid lines separating the 4 cells in a 2x2 layout, sharp focus, NO text, NO labels, NO view annotations. Output as ONE single image, NOT 4 separate images.
```

**负向思路**：`human, person, character, figure, silhouette, crowd, animal, text, label, watermark, view label, direction marker, UI element, HUD, 4 separate images, split frames, inconsistent space across views, different rooms in different cells, mismatched lighting between cells, cropped, oversaturated`。

### 派单怎么写（媒体派 image 生成员，不透传原话）

- `task_description` 写"生成场景**四宫格参考图（单张 16:9）**"。
- 比例默认 `16:9`（经 `generate_image` 的 `size?` 表达）。
- prompt 写完整 2×2 布局 + 固定顺序；**禁止写 `4 separate images` / `generate 4 images`**，禁止文件名用 `_front` / `_sideA` 这种单视角后缀。
- 一张图一次 `generate_image`，不拆 4 次。

---

## 四、模型选择（只在三个真实模型里）

- 默认首选 `gpt_image_2`：单图多视角布局稳、空间一致性好、文字遵循度高。
- 需要更强概念美术 / 氛围渲染：用 `gemini-2.5-flash-image`（俗称 nano banana）或 `nano_banana_pro`（**不是 midjourney——啊机没有**）。
- `gpt_image_2` 拒绝废墟 / 血迹场景 / 暴力现场时，改"影视布景 / 灾后场景"表述；仍失败切 `gemini-2.5-flash-image`。
- 模型由啊机定，不换不 fallback；不可用就上抛 `model_signal: ask_user_for_model`。

---

## 五、QC 与返工（啊机无 edit_image，修复走重出）

自检：
- [ ] 整图 16:9 单图、2×2 网格、顺序正确（左上正/右上俯/左下从左/右下从右）；
- [ ] 4 格是同一空间，俯视图与立面视角对应；
- [ ] 无人物/剪影，固定物正确；
- [ ] 氛围/色温/光源方向一致，空间比例合理，无文字标签。

> **新工具 · 客观自检（`read_media`）**：用 `read_media(image, focus="是否 2×2 四格、四格是否同一空间（墙/地/顶/固定家具一致）、有无人物剪影、有无文字标签、光源方向是否统一")` 客观回读这张四宫格，再对照上面清单逐项核，比纯肉眼判"四格像不像同一空间"更稳。只读不扣费。

修复：
- **氛围/色调小问题** → 成品图当参考 `generate_image` 重出，prompt 写"保持空间结构，只调光/色"。**不调 edit_image（不存在）**。
- **空间结构错位 / 视角错位 / 4 格不像同一空间** → 重新生成。
- 受控重生 **≤2 次**；仍不行上抛报建议，不无限重试。
- 局部精修做不到 → `failed:true, reason: edit_tool_not_available`（Phase3 补）。

> **新工具 · 局部精修（`edit_image`）**：四宫格只有**某一处小瑕疵**要修（如某格多了个人影/小道具、某面墙颜色错、一处文字水印），而四格空间结构都对时，用 `edit_image(image, prompt="只去掉/修该处、其余四格保持不变")`（默 flux_kontext_pro，付费经确认闸），比整张四宫格重出更省、更不动其余三格的空间一致性。空间结构整体错位才走重出/重生。改完 `read_media` 复核没误伤别格。

---

## 六、★ 场景派生拓扑序 + 环检测（啊机反超点，保留）

> 这是啊机比 MiniMax 强的一块（对照 07 组明确：MiniMax 只说"顺序生成"，啊机有拓扑序 + 环检测）。同一空间的不同时辰/状态（`茅屋内` → `茅屋内·烛光`）不是各画各的，而是**有父子派生关系**：

- **父场景先生成**，派生子场景**以父场景四宫格当参考图**（`generate_image` 入参）生成，保证墙/地/顶/家具一致，只变光线/时辰/状态。
- **拓扑序**：按派生依赖排序，父先子后，逐层生成。
- **环检测**：若派生链出现环（链深 > 8，或子场景指回自身/祖先）→ **断链**，该节点按无参考独立生成并**告警**，不死循环。
- 派生关系在画布上用 `canvas_connect_nodes(父nodeId, 子nodeId)` 连线、透传 `sourceNodeId` 建资产链（canvas-discipline V7），让"这张子场景图从哪张父图来"可追溯。

> 落地呼应 `资产规划与绑定.md` 三"场景派生拓扑序 + 有环检测"。本文件把它接到四宫格交付物上：派生的也是**四宫格**，不是单图。

---

## 七、状态变化与下游使用

- 场景有**不可逆视觉变化**（完好→爆炸废墟 / 整洁→被洗劫）时，每个状态独立出 1 张四宫格。
- 状态间链式：正常态四宫格当参考图，变化 prompt 明写差异（`destroyed`, `debris`, `broken windows`, `fire damage`）。
- 命名 `{场景名}·{状态}`。
- 下游视频生成把四宫格当参考图传（`generate_image` 不适用——视频走 `generate_video` 的参考图入参；seedance2.0 吃 `@Image1`，按固定四宫格顺序读对应视角，video.md §4）。
- 场景里已呈现的固定大件**不再单独出道具卡**，除非需要独立特写。

> **新工具 · 下游视频段传场景四宫格（`generate_video` 的 `reference_images[]`）**：让镜头里这个空间长一个样时，把四宫格设定图放进 `generate_video(..., reference_images=[场景四宫格])`，prompt 里 `@图片1` 对位它（声明顺序=实发，`character-consistency.md` 六）；若同段还要锁角色，按序追加角色卡对 `@图片2`。这是把"四宫格当场景锚"延伸到视频段的真实落地入参。

---

## 八、自检清单

- [ ] 该空间确需出卡，一个物理地点一张卡
- [ ] 2×2 四宫格、固定顺序、同一空间、无人物
- [ ] 一张图一次 `generate_image`（没拆 4 次 / 没写 4 separate images）
- [ ] 模型在三个真实模型内，没引 midjourney
- [ ] 没硬写"搜参考图"无工具能力
- [ ] 派生场景以父图为参考、有拓扑序、有环检测（反超点保留）
- [ ] 派生关系画布连线 + sourceNodeId 可追溯
- [ ] QC 修复走重出，没假装调 edit_image
- [ ] 没引用任何不存在的工具/模型/路径

## 九、与其它 reference 的关系

- 哪些场景该出卡 + 合并/拆分判定 → `references/assets/asset-extraction.md`
- 命名 / 派生 / 绑定槽位 → `资产规划与绑定.md`
- 角色 / 道具设定图 → `references/assets/character-sheet.md` / `prop-sheet.md`
- 模型脾气与写法 → `model-prompts/gpt-image-2.md` / `nano-banana.md` / `seedream.md`

## 十、留白（工具规划中）

- 参考搜图分支：需补图片检索 MCP（Phase3）。
- 局部编辑/精修：需补 edit_image / inpaint MCP（Phase3）。
