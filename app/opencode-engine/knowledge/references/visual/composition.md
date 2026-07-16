---
name: 构图、景深与空间纵深的参数化写法（摄影机可执行）
category: visual-aesthetics
triggers: [构图, 排版, 布局, 景别, 机位, 视角, 主体, 视觉重心, 引导线, 留白, 对称, 非对称, 平衡, 节奏, 景深, 虚化, 浅景深, 全景深, 焦段, 广角, 长焦, 鱼眼, 焦距, 仰拍, 俯拍, 平视, 特写, 全景, 中景, 近景, 大景, 前景, 中景层, 背景, 远近, 纵深, 层次, 大气透视, 透视, 比例, 尺度, 三分法, 中心构图, 光圈, bokeh, composition, framing, depth of field, foreground, midground, background, wide angle, telephoto, fisheye, atmospheric perspective, scale, vanishing point, 镜头, 视线引导, 画面太平]
priority: 84
applies_to: ['all']
---

# 构图、景深与空间纵深的参数化写法

## TL;DR（结论先行，3 句话）

1. 本文件把"构图好看/画面有层次"翻译成 prompt 能执行的量：**景别 + 机位高度&角度 + 焦段 + 光圈(景深) + 主体位置(构图法) + 前中后景纵深 + 透视/比例**——构图决定"画面怎么排"（2D 平面），透视景深决定"空间怎么深"（3D 纵深），两者一体。
2. 镜头有"性格"但要落到参数：**焦段决定透视**（广角夸张近大远小、长焦压缩空间），**机位高度决定权力关系**（仰拍显高大、俯拍显弱小），**光圈决定虚化**，**前中后景三层 + 大气透视决定纵深**——每条都给数值。
3. 触发场景：用户要"换机位/景别""画面太平/太满/没层次""背景虚化""换视角"，或写 prompt 要定相机怎么拍、空间怎么深。

## 何时加载

- 写 prompt 要定景别、机位、焦段、景深、构图、空间纵深
- 用户嫌"画面太平/太满/太空/没重点/没纵深/像随手拍"
- 要做背景虚化、视线引导、电影感构图、远近层次
- 多镜头要规划景别节奏（远全中近特的切换）

## 落地到啊机（真实工具 + 用户决策，先看这段）

- **本文产出的是 prompt 文本**，由 `image` sub-agent 写进 `generate_image` 的 prompt 里。**改构图两条路按性质选**：换景别 / 换机位 / 换焦段 / 重排整体构图（大改）→ 把成品图当参考图重出 `generate_image`（这类必须整图重画）；只在原图上局部加/去一个前景元素、补一处遮挡、微调某个元素位置而保住其余 → 优先 `edit_image(原图, prompt, model 默 flux_kontext_pro)`，局部精准不外溢（付费经确认闸）。视频构图同样吃本文规则，由 `video` sub-agent 写进 `seedance_2` / `kling_3_silent` 的 prompt（运镜/调度属导演层，本文只管单帧构图与纵深）。构图规则不直接调画布工具——落节点是 `canvas` sub-agent 的活。
- **比例从派单拿**：景别/构图要配画幅比例（16:9 / 9:16 / 2.39:1 等），**比例由主脑下发**，sub-agent 不从像素/文件名反推（见 image agent 契约）。
- **参考图构图 / 改后核对**：要"参考这张图的构图/机位"时，先用 `read_media(图[, focus="景别/机位高度/主体位置/前中后景"])` 让视觉模型客观读出参考图真实画面属性（只读、不扣生成费；或 `canvas_get_node` 读已缓存节点），别凭文件名臆断。改构图重出后同样可 `read_media(结果, focus="主体在不在三分点、有没有边缘截断手脚")` 核对真实出图。参考图走 `reference_image_paths` 字段，**不在 prompt 文本里写 `@Image1`**（模型读不到文字标记）——用户决策"吃 @ 但前提是参考图正确"，@ 翻译成 `reference_image_paths` 真实路径。
- **模型差异**：`gemini-2.5-flash-image` 保主体保构图改图强；`gpt_image_2` 电影构图氛围密度高 / 版式指令稳。透视/景深/纵深物理规则三者通用。

## 核心规则

### R0 一个画面必须落到六个相机参数（最高铁律）

任何构图描述，落地前能不能填满下表。填不满的（"很美的构图""电影感画面""高级的视角"）删掉重写。

| 参数 | 可执行取值 | 禁止写法 |
|---|---|---|
| ① 景别 | 大远景/全景/中景/近景/特写/大特写 + 主体占画面比例 | "好看的画面" |
| ② 机位高度 | 仰拍/平视(眼平)/俯拍/顶视 | "独特的视角" |
| ③ 机位角度 | 正面/侧面/斜45°/背面 | "有张力的角度" |
| ④ 焦段 | 鱼眼8-15/超广角14-24/广角24-35/标准50/中长焦85/长焦135+ | "电影镜头" |
| ⑤ 光圈(景深) | f/1.4浅景深虚化 / f/8前后清晰 + 焦点落哪 + bokeh 形态 | "背景虚化一下" |
| ⑥ 主体位置 + 纵深 | 三分点/中心/对称/前景框架 + 前中后景 ≥1 项空间深度 | "构图舒服" |

✓ 正例："中景，眼平正面，85mm，f/2 浅景深焦点在眼睛、creamy bokeh，主体置右三分线，前景虚化栏杆做框架、背景大气透视淡化。"
✗ 反例："来个有电影感的好构图。"——零参数。

### R1 景别：先定"给观众看多少"（含主体占比铁律）

| 景别 | 框住范围 | 主体占画面 | 用途 |
|---|---|---|---|
| 大远景 | 环境为主，人很小 | 10-25% | 交代地点/气势/孤独感 |
| 全景 | 人物全身 + 环境 | 10-25% | 交代人物状态与动作 |
| 中景 | 人物腰以上 | 30-50% | 对话、日常、最通用 |
| 近景 | 胸/肩以上 | 30-50% | 情绪、表演 |
| 特写 | 脸/手/物 | 60-80% | 强情绪、强调细节 |
| 大特写 | 眼睛/局部 | 80%+ | 极致张力 |

> **主体占比铁律**：模型默认给"半身居中 40%"。要特写必显式写占比 `face filling 70% of frame`，否则给不够紧的中景。
> **多镜头节奏铁律**：别全片一个景别。用远全中近特切换给节奏；情绪点切特写、交代点切全景。

✓ 正例："对话用中景，到她落泪那句切特写脸，face filling 70%。"
✗ 反例："全程中景拍到底"——平、闷、无节奏。

### R2 焦段决定透视，不只是远近（6 焦段表 + 广角怼脸警告）

焦段不是"拉近拉远"，它改变空间感和脸型——新手最易错：

| 焦段 | 空间特征 | 适用 | prompt 关键词 |
|---|---|---|---|
| 鱼眼 8-15mm | 强桶形畸变、夸张张力 | 实验/极限运动/怪诞 | `fisheye lens distortion, exaggerated curvature at edges` |
| 超广角 14-24mm | 强透视、夸张前景 | 建筑/风景/室内/戏剧 | `ultra wide-angle 16mm, exaggerated perspective, prominent foreground` |
| 广角 24-35mm | 自然容纳全景+轻微透视 | 街拍/环境人像 | `24mm wide angle, environmental context, subject in their world` |
| 标准 50mm | 接近人眼，自然不变形 | 通用记录/纪实 | `50mm standard lens, natural human eye perspective` |
| 中长焦 85mm | 主体压缩、背景虚化、脸型好看 | 人像/特写 | `85mm portrait lens, naturally compressed, creamy bokeh background` |
| 长焦 135mm+ | 强压缩+极浅景深 | 远摄人像/体育/偷拍感 | `135mm telephoto, strong background compression, isolated subject` |

> **★广角怼脸毁脸警告（啊机强项，MiniMax 没明说）**：广角 16-35mm **近距离拍脸会变形（鼻子大、脸宽）**，✗ 别用广角怼脸拍人像。**人像/特写默认 85mm 起。** 超长焦 200mm+ 极致压缩强虚化，体育/野生/极致背景分离用。

**视角高度（必显式）**：
- **eye-level 平视**：平等/客观/自然——默认安全位。
- **low angle 仰拍**：英雄感/威严/高大/压迫。
- **high angle 俯拍**：脆弱/弱小/孤立/可爱（萌宠俯拍）/全局。
- **overhead 顶视**：抽象/设计感/平面构图（美食/物品平铺）。

✓ 正例："反派出场低机位仰拍强化压迫；85mm 拍半身人像脸型自然背景虚化。"
✗ 反例："广角特写怼脸"——鼻子放大、脸变形，毁脸。

### R3 景深策略（5 类 + 焦点落点 + bokeh 形态）

景深 = 焦点清晰范围。模型默认中等景深 → 缺戏剧性。

| 景深类型 | 光圈 | 视觉特征 | 适用 | prompt 关键词 |
|---|---|---|---|---|
| 极浅景深 | f/1.2-1.8 | 仅眼睛清、背景全融 | 极致人像/情绪 | `extremely shallow f/1.4, only the eyes in focus, everything else melting into creamy bokeh` |
| 浅景深 | f/2.0-2.8 | 主体清、背景柔虚 | 人像/美食/静物 | `shallow depth of field f/2.8, sharp subject with soft blurred background` |
| 中景深 | f/4-8 | 主体+部分前后景清 | 通用/叙事 | `medium depth of field f/5.6, subject and immediate surroundings in focus` |
| 全景深 | f/11-22 | 全画面清晰 | 风景/建筑/街景/群像 | `deep focus f/16, everything from foreground to distant mountains tack sharp` |
| 移轴/微缩 | — | 模拟微缩模型 | 创意/城市/鸟瞰 | `tilt-shift miniature effect, narrow band of focus, top and bottom heavily blurred` |

- **焦点落点（必显式）**：模型默认焦点在画面中心，但很多场景焦点不在中心。写 `focus on subject's eyes` / `focus on foreground object` / `focus pulled to background detail`。
- **bokeh 形态**：写 `creamy bokeh circles` / `hexagonal aperture bokeh` / `swirly vintage lens bokeh`——别只写 `bokeh background`，模型给假贴片圆点。
- **虚化联动公式（啊机强项）**：虚化程度 = 焦段 × 光圈 × 主体背景距离。**长焦 + 离主体近 + 离背景远 = 虚化最强**。

✓ 正例："f/1.8 + 85mm，焦点在眼睛，背景化为 creamy bokeh，主角脸清晰跳出。"
✗ 反例："背景虚化一下"——给光圈值、焦点落点、bokeh 形态。

### R4 前中后景纵深三层（防扁平的另一半）☆☆

模型默认前中后景一样亮一样清晰 → 画面扁平。这是与"画面怎么排"并列的另一半（空间怎么深）。必声明 3 层关系：

| 空间层 | 推荐处理 | prompt 关键词 |
|---|---|---|
| 前景 Foreground | 框架/虚化/暗化/引导 | `out-of-focus foreground branches softly framing the scene` / `dark silhouetted foreground elements adding depth layer` |
| 中景 Midground（主体所在）| 清晰 + 主光 + 视觉焦点 | `subject in midground in sharp focus catching the main light` |
| 背景 Background | 虚化/大气透视淡化/压暗 | `distant background softly blurred and fading into atmospheric haze` |

> 跨查 `lighting.md`：光在前中后景的不同分布（前暗中亮后雾化）是纵深的另一半，光×景深联动两边配合。

### R5 大气透视（远景必加 4 项）☆

模型默认远山跟近景一样深一样饱和 → 假。真实远景必有 4 项：

| 项 | prompt 关键词 |
|---|---|
| 色彩淡化 | `distant mountains fading into pale blue-gray haze` |
| 对比度降低 | `reduced contrast in distance, soft tonal range far away` |
| 细节模糊 | `atmospheric softness on distant elements, less detail with distance` |
| 轻微冷偏 | `cool blue-cyan shift in distant atmosphere` |

**完整范式**：`rolling mountain landscape, sharp detailed foreground rocks, midground forest in clear definition, distant peaks fading into pale blue-cyan atmospheric haze with reduced contrast and softened detail, depth layers clearly separated`

### R6 机位高度 = 权力关系，别随便平视到底

- **仰拍（机位低往上拍）**：主体显高大/强势/压迫/英雄感。
- **平视（眼平）**：平等/客观/自然——默认安全位。
- **俯拍（机位高往下拍）**：主体显弱小/被审视/孤立/可爱（萌宠）。
- **顶视（正上方）**：抽象/设计感/平面构图（美食/物品平铺）。

✓ 正例："反派出场低机位仰拍强化压迫感；受害者用俯拍显无助。"
✗ 反例："全片平视"——情绪关系全靠演，浪费了机位这个工具。

### R7 主体位置（9 构图法则 + 边缘截断避坑）

模型默认主体居中正面 → 平庸。必显式声明位置：

| 构图法则 | 应用场景 | prompt 关键词 |
|---|---|---|
| 三分构图（默认）| 通用人像/风景/街拍 | `subject positioned on the right-third intersection, rule of thirds` |
| 黄金分割 | 高级/艺术/静物 | `subject placed at golden ratio sweet spot, 1.618 proportional balance` |
| 居中对称 | 庄严/仪式/建筑/韦斯安德森 | `perfectly centered symmetrical framing, Wes Anderson style` |
| 非对称平衡 | 现代/故事感/动感 | `asymmetric composition, subject offset to left, balanced by visual weight on right` |
| 引导线 | 风景/街景/透视感 | `strong leading line (road / railing / shadow) drawing the eye toward the subject` |
| 框中框 | 戏剧/窥视感/故事 | `frame-within-frame, subject seen through doorway / window / arch` |
| 留白 | 极简/高级/文艺 | `generous negative space surrounding the subject, isolated against minimal background` |
| 对角线 | 动感/张力 | `diagonal composition, key elements aligned along strong diagonal axis` |
| 群体疏密 | 多主体/群像 | `clustered grouping on left with single isolated figure on right, rhythmic density` |

- **留白方向**：主体一侧留空，留出视线方向/动作方向的空间，画面才透气。
- **★边缘截断避坑**：禁写模糊的 `cut off / cropped`——模型会随机截断手脚关节。要紧凑构图必显式：`tightly framed at shoulder line, hands fully included` 或 `subject's full body within frame, healthy margin from edges`。

✓ 正例："主体置左三分线，面朝画面右侧留白，前景虚化栏杆做框架，hands fully included。"
✗ 反例："人物居中拍满"——满、堵、无呼吸（除非刻意对称）。

### R8 透视准确性（6 类透视表）

透视错乱比构图差更让人本能不适。常见类型 + 翻车提示：

| 透视类型 | 适用场景 | prompt 关键词 | 翻车提醒 |
|---|---|---|---|
| 一点透视 | 走廊/街道/隧道 | `one-point perspective, all lines converging to single vanishing point at center` | 模型常给两点 → 强调 single point |
| 两点透视 | 建筑外角/室内角 | `two-point perspective, two vanishing points on horizon line` | — |
| 三点透视 | 仰拍/俯拍高楼 | `three-point perspective, vertical lines also converging upward / downward` | 仰拍写 vertical lines converging upward dramatically |
| 平行投影（等距）| 等距插画/像素/游戏 | `isometric projection, parallel lines no convergence, 30-degree angles` | 模型常给正常透视 → 强调 no convergence |
| 广角畸变 | 16-24mm 镜头特征 | `wide-angle lens distortion, foreground exaggerated and stretched, background pushed away` | — |
| 长焦压缩 | 远摄/街景人车叠合 | `telephoto compression, distant elements appearing closer, layers stacked` | — |

### R9 比例与尺度（4 场景锁定，防大人小屋）

模型常出"大人小屋"或"娃娃比成年人大"。比例错乱必显式锁定：

| 场景 | prompt 关键词 |
|---|---|
| 人与建筑 | `human figure for scale, person dwarfed by massive cathedral / skyscraper / tree` |
| 微距 vs 宏观 | `extreme macro view, dewdrop magnified to fill frame` / `vast aerial scale, human figures barely visible as specks` |
| 多人物身高差 | `child reaching up to adult's waist height, realistic adult-child proportion` |
| 物体在手中 | `held in hand with realistic palm-to-object proportion, object size relative to fingers visible` |

### R10 画面"太平/太满/太空"诊断处方（啊机强项，贴用户口语）☆

| 症状 | 病因 | 处方 |
|---|---|---|
| 太平、无立体 | 全平视、无前后景、顺光 | 换机位高度(R6) + 加前景纵深(R4) + 侧光(见 lighting) |
| 太满、堵 | 主体顶满画框、无留白 | 退景别 + 留白(R7) + 收紧主体占比 |
| 太空、没重点 | 主体太小、无视线引导 | 进景别 + 三分点放主体 + 加引导线(R7) |
| 没纵深、像贴纸 | 前中后景一样清一样亮 | 声明 3 层纵深(R4) + 远景加大气透视 4 项(R5) |
| 像随手拍 | 中心居中 + 标准平视 + 全清晰 | 三分法(R7) + 调机位(R6) + 大光圈虚化背景(R3) |
| 脸变形 | 广角近距怼脸 | 换 85mm 退后拍(R2) |
| 边缘尴尬截断 | 手脚关节被框边切 | 显式 subject fully within frame, healthy margin（R7）|
| 比例错乱 | 人比车大/远物比近物大 | 锁定参考尺寸(R9) |
| 透视乱 | 建筑变形/街道乱 | 显式透视类型 + 视角高度(R8) |
| 群像无节奏 | 多主体均匀排像证件照 | 显式 clustered grouping with rhythmic density, main figure isolated by spacing |

## 多镜头景别节奏速查（啊机原创，常用）

- **进场**：远景/全景交代环境 → 中景带出人物 → 近景/特写进情绪。
- **对话**：中景对切（过肩）+ 情绪句切特写。
- **强调物/线索**：特写插入（insert）。
- **情绪高潮**：推近到特写/大特写 + 浅景深。
- 节奏原则：**景别有进有退、机位有高有低、纵深有前有后**，别一招用到底。

## 失败模式（Failure Patterns · 查错总表）

| 失败 | 表现 | 修法 |
|---|---|---|
| 主体居中无构图感 | 主体永远在画面正中 | 显式三分/黄金/off-center + 视觉引导（R7）|
| 画面扁平无纵深 | 前中后景一样亮一样清 | 声明 3 层纵深（R4）+ 大气透视 4 项（R5）|
| bokeh 像贴片 | 模糊圈是假圆点 | 焦段 + 光圈 + bokeh 形态 + 焦点落点（R3）|
| 远景假实 | 远山跟近景一样饱和 | 大气透视 4 项（淡化+减对比+软细节+冷偏，R5）|
| 比例错乱 | 人比车大/远物比近物大 | 锁定参考尺寸（R9）|
| 边缘尴尬截断 | 手脚关节被框边切 | subject fully within frame, healthy margin（R7）|
| 透视乱 | 建筑变形/街道乱 | 显式透视类型 + 视角高度（R8）|
| 群像无节奏 | 多主体均匀排像证件照 | clustered grouping with rhythmic density（R7）|
| 广角怼脸毁脸 | 鼻子大脸宽 | 换 85mm 退后拍（R2）|

## 与其它 reference 的关系

- **灯站哪、光怎么打**归 `lighting.md`；本文管相机站哪 + 空间怎么深。画面"太平"常是机位(本文)+布光(lighting)+纵深(本文 R4)一起的问题。**光×景深联动**（前暗中亮后雾化制造纵深）两边配合。
- **背景虚化后丢失的材质细节**：合焦处的质感看 `materials.md`；本文只定虚化程度与景深。
- **色块如何引导视线、配色**归 `color.md`；本文用形状/线条/景深/明暗引导视线，color 用颜色引导，二者配合（明度区域落画面哪里 = color R3 + 本文纵深）。
- **海报/封面的版式构图**：商业主视觉排版在 `workflows/poster` 配方册；本文管通用摄影构图，海报特化走品类手册。

## 常用 prompt 词条速查

```
# 构图位置
rule of thirds / golden ratio sweet spot / centered symmetric / asymmetric balanced
leading line / frame-within-frame / generous negative space / diagonal / clustered rhythmic density

# 焦段
fisheye / ultra wide 16mm / wide 24mm / standard 50mm / portrait 85mm / telephoto 135mm

# 视角高度
eye-level / low angle (heroic) / high angle (vulnerable) / overhead bird's eye

# 景深 + bokeh
extremely shallow f/1.4 only eyes in focus / shallow f/2.8 / deep focus f/16 tack sharp
tilt-shift miniature / focus on subject's eyes / creamy bokeh circles / hexagonal / swirly vintage

# 前中后景纵深
out-of-focus foreground framing / subject in midground sharp / background fading into atmospheric haze

# 大气透视
distant mountains fading into pale blue-gray haze / reduced contrast in distance
atmospheric softness on distant elements / cool blue-cyan shift in distance

# 透视
one-point / two-point / low-angle three-point converging vertical
isometric parallel projection / wide-angle distortion / telephoto compression

# 比例尺度
human figure for scale / dwarfed by / extreme macro / vast aerial scale / realistic palm-to-object

# 边缘安全
subject fully within frame, healthy margin from edges / hands fully included
```

## 留白（规划中，标清非杜撰）

- 可补：运动镜头（推拉摇移跟升降）的参数化写法——属导演/运镜层，规划中单独建 directing 运镜档案（当前替代：单帧构图按本文，运镜走 `references/directing` 视听语言手册）。
- 可补：多人物场景的精细站位与画面平衡（R7 群体疏密给了起步规则）。
- 可补：特定题材构图范式（电商主图/竖屏短视频安全框）——电商已在 `workflows/ecommerce` 品类手册，本文不重造。
- 图反推构图（给图复刻同款机位/景深）→ 规划中 Phase2 `vision-decomposer`（啊机尚未建该文件，别引用为现成能力；当前替代：用 `read_media(参考图, focus="景别/机位/焦段/景深/前中后景")` 读参考图 → 按本文 R0 六参数人工拆 prompt）。
- 局部构图微调（在原图上加/去一个前景元素、补一处遮挡、不动整体）用真工具 `edit_image(原图, prompt)`（model 默 `flux_kontext_pro`，付费经确认闸）；大改景别/机位/构图仍整图重出 `generate_image`。改完 `read_media` 核对真实构图。
