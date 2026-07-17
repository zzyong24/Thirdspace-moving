---
name: 色调与色彩的参数化写法（摄影机可执行）
category: visual-aesthetics
triggers: [色调, 色彩, 配色, 颜色, 调色, 偏色, 冷调, 暖调, 高饱和, 低饱和, 饱和度, 明度, 莫兰迪, 对比色, 互补色, 邻近色, 同类色, 单色, 三色, 多色, 分裂互补, 胶片色, 青橙, 高级灰, 撞色, 调性, 色卡, 主色, 辅色, 点缀色, 肤色, 蜡黄, 惨白, 红润, undertone, 赛博, 霓虹, color, palette, grading, saturation, hue, value, complementary, analogous, triadic, monochromatic, split-complementary, skin tone, Morandi, muted, vibrant, 整体偏色, 风格化, 一致性]
priority: 86
applies_to: ['all']
---

# 色调与色彩的参数化写法

## TL;DR（结论先行，3 句话）

1. 本文件把"色调/配色/调色"翻译成**模型 prompt 能执行的量**：色温倾向 + 饱和度档位 + 明度层次 + 配色关系(主/辅/点缀占比) + 阴影高光偏色 + 肤色 undertone——而不是"高级感的色调""治愈系的配色"这类空话。
2. 模型默认通病：**饱和度往最高拉**（AI 过饱和糖纸感）、**所有颜色一样亮**（无明度层次）、**肤色蜡黄或惨白**、**多色乱堆无主次**。本文每条规则都是冲着这四个病去的解药。
3. 触发场景：用户要"调个色/换色调/高级配色/胶片色/赛博/治愈/复古风"，人像要"肤色自然别蜡黄"，或多镜头项目要锁全片统一色调。

## 何时加载

- 写 prompt 要描述整体色调、配色、风格化色彩、肤色
- 用户要"调色/换色调/高级配色/某某色风格/肤色别黄"
- 多镜头/系列图要锁定全片统一色彩基调
- 把"治愈/高级/复古/赛博/孤独/奢华"这类风格词翻译成可执行参数

## 落地到啊机（真实工具 + 用户决策，先看这段）

- **本文产出的是 prompt 文本**，由 `image` sub-agent 写进 `generate_image` 的 prompt 里（文生图）。**改色两条路**：(1) 要"换某物颜色 / 调某局部色 / 保住原图其余只动色"——优先 `edit_image(原图, prompt, model 默 flux_kontext_pro)`，局部精准、不外溢（付费经确认闸）；(2) 要整图换调性/换风格化色彩基调——把成品图当参考图重出 `generate_image`。色彩规则不直接调画布工具——画布落节点是 `canvas` sub-agent 的活，本文不碰。
- **参考图取色 / 改色后核对**：要"参考这张图的配色"时，先用 `read_media(图[, focus="主色/配色关系/阴影高光偏色"])` 让视觉模型客观说出参考图真实色彩（只读、不扣生成费、无确认卡；或 `canvas_get_node` 读已缓存节点属性），**别凭文件名/记忆臆造色板**。改色重出/`edit_image` 后同样 `read_media(结果, focus="肤色有没有蜡黄、整体偏色对不对")` 核对真实出图色，别只看 prompt 写了就当成了。参考图本身走派单字段 `reference_image_paths` 传给模型，**不在 prompt 文本里写 `@Image1` 这种标记**（模型读不到文字标记，写了等于没传）——这是用户决策"吃 @ 映射但前提是参考图正确"的落地：@ 翻译成 `reference_image_paths` 数组里那张图的真实路径。
- **模型分工**（只认这三个图像模型，别写其它）：`gemini-2.5-flash-image`（参考图保色/保主体改色强）、`gpt_image_2`（电影级色彩密度高，纯氛围出图首选 / 指令遵循稳，版式/文字海报底）。更高保真可选 `nano_banana_pro`。色温/调色物理规则三者通用。
- **视频侧色调**：`seedance_2` / `kling_3_silent` 的 prompt 同样吃本文的色温/饱和/配色描述，但视频里**色彩随时间渐变**（情绪推进调色）属运镜/导演层，本文只管单帧色彩倾向。

## 核心规则

### R0 一个色调必须落到六个旋钮（最高铁律）☆

任何色调/配色描述，落地前能不能填满下表。填不满的（"治愈系""高级灰""很有质感的色调""文艺感配色"）删掉重写。

| 旋钮 | 可执行取值 | 禁止写法 |
|---|---|---|
| ① 配色关系（方案） | 单色 / 邻近 / 互补 / 分裂互补 / 三色 / 中性基底+1强色 / 莫兰迪 | "好看的配色" |
| ② 主辅点占比 | ≥3 色时声明 主色 60-70% / 辅色 20-30% / 点缀 5-10% | "颜色丰富" |
| ③ 饱和度策略 | 灰调 / 克制中饱 / 健康中饱 / 局部高饱 / 全画面高饱(慎用) | "高级的色彩" |
| ④ 明度层次 | 高(90-100%) / 中(40-70%) / 低(5-25%) ≥3 档梯度 | "对比很美" |
| ⑤ 色温 & 阴影高光偏色 | 偏暖/中性/偏冷 + 阴影偏青·高光偏橙(青橙) / 阴影偏蓝 / 中性 | "电影感色调" |
| ⑥ 多色职责 | 每种颜色用在哪：高光/阴影/主体/背景/道具点缀 | 只列色名"黄蓝橙" |

> 旋钮 ①②③⑥ 对的是"AI 过饱和 + 多色乱堆 + 学了色板没学职责"三病；④ 对"明度扁平"；⑤ 是电影调的命门；人像再叠加 §四肤色 undertone。

✓ 正例："分裂互补，主色雾蓝 65%（背景+服装）/ 辅色暖灰 25%（环境）/ 点缀焦橙 10%（道具+面光），克制中饱，明度高对比（高光在脸、深影在角落），阴影偏青、高光留暖。"
✗ 反例："给个高级有质感的治愈系色调。"——零旋钮，模型乱给。

### R1 饱和度是"高级 vs 廉价"的第一旋钮（AI 过饱和通病的解药）☆

**模型默认拉满饱和度**——尤其赛博/节庆/食物/儿童类，出来一片荧光糖纸。必须显式压制。5 档量化：

| 饱和度档 | 大致 sat | 视觉 | 适用 | prompt 关键词 |
|---|---|---|---|---|
| 灰调 / 莫兰迪 | 10-30% | 全压灰、文艺 | 北欧/高级/文艺 | `desaturated Morandi tones, muted gray undertone throughout, controlled saturation` |
| 克制中饱 | 40-60% | 真实自然、电影感 | 通用/纪实/电影/产品 | `controlled muted saturation, naturalistic color grade, no oversaturation` |
| 健康中饱 | 60-75% | 商业标准、明快 | 广告/自媒体/美食 | `healthy saturation, vivid but balanced, color richness without overpush` |
| 局部高饱 | 整体压、局部纯 | 仅小面积鲜亮 | 海报/时尚/点缀 | `high saturation reserved for accent areas only, surrounding tones muted` |
| 全画面高饱 | 慎用 | 强冲击 | 流行艺术/Pop/节庆专属 | `vibrant high saturation throughout, intentional pop-art bold colors`——**必须用户明确要 pop/节庆才写** |

- **降饱和（去刺眼纯色）= 高级**：莫兰迪、高级灰、性冷淡都是低饱和。默认想要"质感"先降饱和。
- **局部饱和**：整体降饱和、只留主体一个颜色饱和（灰调里一抹红），是引导视线的高级手法（=§五点缀色）。
- **赛博/霓虹必加防失真句**：`controlled saturation despite neon palette, deep shadows preserving dynamic range, not blown out`——否则模型把霓虹拉到失真（详见 §六）。

**铁律**：写「鲜艳/炫/赛博/节庆/儿童/食物」时**必显式声明饱和度策略**，否则模型默认全屏拉满。

✓ 正例："整体降饱和到约 60%，只保留主角围巾的暖红为画面唯一高饱和点。"
✗ 反例："颜色鲜艳一点更好看"——全色相拉满，廉价。

### R2 配色关系：先定方案 + 主/辅/点缀占比（8 方案表）

模型默认乱堆色 → 写出方案名 + 比例。可执行配色骨架 **主色 60-70% / 辅色 20-30% / 点缀 5-10%**：

| 方案 | 取色法 / 特点 | 适用 | prompt 关键词 |
|---|---|---|---|
| 单色 Monochromatic | 同一色相不同明度/饱和 | 极简/高级/静谧/文艺 | `monochromatic palette in deep teal, varying brightness and saturation only, no other hues` |
| 邻近 Analogous | 色环相邻 3 色 | 和谐/治愈/自然 | `analogous palette of warm yellow / orange / red-orange, harmonious adjacent hues` |
| 互补 Complementary | 色环对角 2 色 | 高对比/张力/戏剧 | `complementary palette: dominant teal with orange accents, opposite on color wheel` |
| 分裂互补 Split-Comp | 1 主色 + 2 互补邻色 | 平衡感强、不刺眼 | `split-complementary: dominant blue with accents in yellow-orange and red-orange` |
| 三色 Triadic | 色环等距 3 色 | 鲜活/平衡/玩具感 | `triadic palette: red, yellow, blue equally spaced on color wheel` |
| 四色 Tetradic | 2 对互补色 | 复杂/节庆/童话 | `tetradic palette: teal + orange + purple + yellow, two complementary pairs` |
| 中性基底+1强色 | 灰/米/黑白 + 1 鲜亮 | 高级/时尚/编辑感 | `neutral base of warm gray and cream with single vivid red accent` |
| 莫兰迪/高级灰 | 全部低饱和、灰调 | 文艺/北欧/极简 | `Morandi palette, all colors muted with gray undertone, low saturation harmony` |

> **方案 + 占比铁律**：方案选完 ≥3 色时必声明占比（`dominant teal 70% / accent orange 20% / punctuation pink 10%`），否则模型三色平均铺。
> **画面别超过三大色系**——颜色越多越乱越廉价；多出来的压灰或去掉。

✓ 正例："主色雾蓝(65%) + 辅色暖灰(25%) + 点缀焦橙(10%)，分裂互补但饱和压低，焦橙只落在面光与一个道具上。"
✗ 反例："五颜六色很热闹"——无主次，视觉噪音。

### R3 明度层次：画面分 3 档明度区域（防扁平）

模型默认全画面一致明度 → 寡淡像贴纸。必声明 ≥3 档，且**指明哪个区域多亮**：

| 区域 | 明度 | prompt 关键词 |
|---|---|---|
| 最亮区（高光/焦点）| 90-100% | `brightest highlight zone on subject's face / hands / key element` |
| 中明度（主要画面）| 40-70% | `mid-tone fills majority of frame, soft color body` |
| 最暗区（阴影/边角）| 5-25% | `deepest shadow in corners and recessed areas, preserves contrast` |

**prompt 范式**：`clear value structure with bright highlight on subject, mid-tone environment, deep shadow corners providing visual rest`

> 这一档是"明度对比"旋钮的升级——不只定"高/中/低对比"，更要定**亮的在哪、暗的在哪**（空间分配），这才压得住扁平。

### R4 青橙(Teal & Orange)：最常用的电影调，但别套死

- **原理**：人脸/肤色天然偏暖橙，把**阴影/背景推向青蓝**，肤色就跳出来——好莱坞最常用商业片调。
- **可执行**：阴影偏青(teal)，高光与肤色保暖(orange)，中间调过渡。`teal-orange color grade, cool teal shadows and background, warm orange skin and highlights`
- **别滥用**：所有片子都套青橙会腻。情绪戏可全暖、悬疑可冷蓝单色、清新可低饱和邻近绿。青橙是工具不是默认。

✓ 正例："青橙分离：阴影与背景偏青蓝，肤色与高光保暖橙，肤色与冷背景对比拉开。"
✗ 反例："上个电影感的色调"——电影调上百种，不指明就是青橙的偷懒说法，给具体旋钮。

### R5 肤色（人像必修，6 人种 undertone 表）☆☆

模型默认两种翻车：(1) 亚洲肤色偏**蜡黄/灰黄** (2) 西方肤色偏**粉惨白**。修法 = **底色（undertone）必显式 + NOT 黑名单**：

| 人种 / 肤色 | 健康 undertone | prompt 关键词 |
|---|---|---|
| 亚洲（东亚）| 暖黄 + 微红润 | `healthy warm beige skin tone with subtle pink undertone in cheeks and nose, natural luminosity, NOT waxy yellow` |
| 东南亚 / 拉丁 | 暖琥珀 + 红铜 | `warm amber-toned skin with rich golden undertone, healthy glow` |
| 中东 / 印度 | 暖橄榄 / 蜜糖 | `warm olive skin with honey undertone, soft sheen` |
| 非洲 / 深肤色 | 深棕 + 暖红/紫红 | `rich deep brown skin with warm reddish-purple undertone, luminous specular highlights catching the light` |
| 欧洲（白皙）| 暖米 + 微粉 | `creamy warm beige skin with subtle pink undertone, NOT chalky pale` |
| 欧洲（自然）| 中性米 + 淡红 | `natural neutral beige skin with healthy pink in cheeks, soft warmth` |

**肤色 + 光照配套**（肤色翻车 80% 是光的错，跨查 `lighting.md`）：
- 写自然暖肤色 → 必配 `warm 2800-3500K key light`，别用冷白光照亚洲女性。
- 次表面散射揭示红润 → `subtle subsurface scattering on ears, nose, fingers showing warm red undertone`。
- 妆容场景必加 → `healthy bloom on cheeks, soft blush undertone`。

**铁律**：人像 prompt 必含 undertone 词（warm / cool / neutral / pink / golden / olive）+ NOT 黑名单（`NOT waxy yellow / NOT chalky pale / NOT ashy gray`）。
**与整体偏色的冲突保护**：整体上了冷调/青橙时，肤色仍要单独保暖红——**冷背景 + 暖肤色才是青橙的正解**，别让整体偏色把脸带脏带病态（这正是啊机原 color.md 留白区点名要补的"肤色保护"）。

### R6 点缀色（画龙点睛 vs 抢戏）

点缀色用对 = 全场画龙点睛；用错 = 主体被抢戏。

**正确点缀**：占画面 **5-10%**（不超 15%）/ 位置在视觉次焦点（不在主体身上、不在画面中心）/ 与主色形成适度对比（互补或饱和度对比）/ 重复 ≥2 次形成节奏（一处突兀、多处呼应）。

**反模式**：
- × 点缀色占 30%+ → 变第二主色 / 跟主色打架
- × 点缀色在主体正中 / 跟主体撞 → 抢戏
- × 全画面只 1 处点缀 → 突兀
- × 点缀色饱和度跟环境一样 → 不出彩

**prompt 范式**：`predominantly muted teal scene 75%, single red book on the shelf and matching small red flower on table create 8% punctuation echoing each other diagonally, drawing eye to secondary focal points without competing with main subject`

### R7 赛博朋克 / 霓虹色彩锚点（统一收口 Blade Runner 2049 双锚）☆☆

**任何含 `霓虹 / 赛博 / 赛博朋克 / cyberpunk / cyber / neon / 雨夜霓虹 / 都市夜景` 的 prompt——色彩侧必须在末尾点名 `Blade Runner 2049 aesthetic`**。让模型自取经典电影记忆压住"廉价网红霓虹塑料感"。**灯光侧同步点名**（见 `lighting.md` 霓虹/人造光源段）——色彩 + 灯光**双锚**才压得住。

色彩侧组合规则（锚点不替代纪律，4 项必齐）：

| 必含 | 内容 |
|---|---|
| ① 主辅点占比清晰 | 走 §R2 方案 + §R1 饱和度 + §R6 点缀色，**禁止**只靠 "Blade Runner 2049 aesthetic" 一个标签敷衍 |
| ② 末尾点名 | prompt 末尾追加 `Blade Runner 2049 aesthetic` |
| ③ 饱和度显式压制 | `controlled saturation despite neon palette, deep shadows preserving dynamic range` |
| ④ 冷暖对立锚（teal-orange）| 主色冷青粉时必含 10-25% 暖橙锚点（食物车暖灯/角色面光），破纯冷单调 |

**完整 prompt 范式**：
```
rain-soaked cyberpunk alley at night,
dominant deep teal-cyan 65% on background and rain mist,
saturated magenta-pink neon signs as 20% accent on signage and reflections,
warm orange punctuation 15% on character face and one tungsten food cart lamp anchoring the warm side,
controlled saturation despite neon palette with deep shadows preserving dynamic range,
clear value structure: brightest neon signs, mid-tone wet pavement, deepest shadow in alley recesses,
Blade Runner 2049 aesthetic
```

**反模式**：

| 反模式 | 后果 |
|---|---|
| × 只写 `Blade Runner 2049 aesthetic` 不写主辅点/饱和度/占比 | 模型靠记忆糊一张，可控性差 |
| × 只写 "cyberpunk neon, colorful" 不点名 BR2049 | 回到默认廉价霓虹路径 |
| × BR2049 锚点 + 全屏荧光过饱和 | 锚点被饱和度通病吃掉，出"廉价网红版赛博" |

### R8 风格词 → 五旋钮翻译表（把审美词落地，啊机结构化强项）☆

用户给风格词/情绪词，查这张表翻译成 R0 五/六旋钮（原创基准，按画面微调）。比"给推荐色系"更可执行：

| 风格 / 情绪词 | 色温 | 饱和 | 对比/明度 | 配色 | 偏色 | 末尾锚点 |
|---|---|---|---|---|---|---|
| 治愈 / 小清新 | 偏暖中性 | 低-中 | 低对比高调 | 邻近浅色 | 高光奶油暖 | — |
| 高级灰 / 莫兰迪 | 中性偏冷 | 低 | 低-中 | 同类灰调/莫兰迪 | 整体掺灰 | — |
| 孤独 / 忧郁 | 偏冷 | 低 | 中-高对比 | 冷蓝青为主+一点暖琥珀 | 阴影偏蓝 | 远处暖灯做情绪锚 |
| 神秘 / 危险 | 偏冷 | 低 | 高对比低调 | 深紫+暗绿+血红点缀 | 阴影偏紫 | — |
| 奢华 / 复古 | 偏暖 | 中-低 | 低调 | 酒红+金+深咖 | 高光金、阴影暖 | — |
| 科技 / 未来 | 偏冷 | 中 | 高对比 | 冷蓝+紫+黑+1点暖橙 | 阴影偏蓝 | — |
| 赛博朋克 | 偏冷 | 高(霓虹局部) | 高对比 | 互补 品红 vs 青 + teal-orange | 阴影深蓝+霓虹点 | **Blade Runner 2049 aesthetic** |
| 复古胶片 | 偏暖 | 中-低 | 中(暗部不死黑) | 邻近暖 | 阴影偏绿+泛黄 | vintage film grain |
| 悬疑 / 冷峻 | 强偏冷 | 低 | 高对比 | 单色蓝青 | 阴影偏蓝 | — |
| 暖阳 / 黄昏 | 强偏暖 | 中-高 | 中 | 同类橙金 | 高光金、阴影暖 | — |
| 童趣 / 节庆 | 中性 | 中(克制) | 中 | 三色/多色 | 不刻意偏色 | not garish |
| 纪实 / 自然 | 中性 | 标准 | 标准 | 真实还原 | 不刻意偏色 | — |

✓ 正例："复古胶片：偏暖、饱和中偏低、暗部不死黑保细节、阴影微偏绿、整体泛淡黄，末尾加 vintage film grain。"
✗ 反例："来个赛博朋克的感觉"——不展开就是空词，套表给五旋钮 + BR2049 锚点。

### R9 多镜头一致性：锁一套色卡，全片复用

- 多镜头项目**开拍前定一套色卡**：主/辅/点缀的具体取向 + 阴影高光偏色 + 饱和档位，写成一句"全局调色后缀"，每个镜头 prompt 都带上。
- **白平衡基准统一**：全片肤色色温一致（参考 `lighting.md`），否则角色在不同镜头肤色忽暖忽冷，一眼出戏。
- 允许单镜头按情绪微调（回忆偏暖、危机偏冷），但**偏移幅度受控**，不脱离全片基调。
- **工具落地**：色卡后缀整理成一句"全局调色后缀"（用户批准后由主脑/用户在项目层固定下来），多镜头复用同一串后缀，配合 `gemini-2.5-flash-image` 的保色能力维持跨镜头一致性。

✓ 正例："全片色卡：偏冷、低饱和、青橙分离、阴影偏青——每镜 prompt 末尾统一追加此调色后缀，回忆镜头单独转暖。"
✗ 反例：每个镜头各调各的色——全片色调跳，廉价、不连贯。

## 失败模式（Failure Patterns · 查错总表）

| 失败 | 表现 | 修法 |
|---|---|---|
| **过饱和糖纸感** ☆ | 赛博/节庆/食物出来荧光塌成糖纸 | 显式饱和度档位 + `controlled saturation, deep shadows preserving dynamic range`（§R1）|
| **多色乱堆无主次** | 5+ 颜色均匀分布/像 PPT 配色表 | 声明方案 + 主辅点占比（§R2）|
| **参考图色彩学了像没学** | 只学色板没学职责/颜色乱用 | 每种颜色必加使用位置（高光/阴影/主体/道具，R0⑥）；先用 `read` 工具确认参考图真实色 |
| **肤色蜡黄/惨白** ☆ | 亚洲蜡黄/西方惨白/缺红润 | undertone + 配暖光 + NOT 黑名单（§R5）|
| **明度扁平** | 全画面一致明度像贴纸 | 显式声明 3 档明度区域（§R3）|
| **点缀色抢戏** | 点缀色 30%+/跟主色打架 | 占比压 5-10% + 位置避开主体 + ≥2 处呼应（§R6）|
| **色情绪不匹配** | 温馨场景用冷色/神秘场景用粉 | 按 §R8 风格→旋钮表反推 |
| **赛博/霓虹廉价塑料感** ☆ | 像"网红霓虹自拍背景墙"无电影感 | 走 §R7 双锚（色彩点名 BR2049 + 灯光侧同步 + 饱和度压制 + 冷暖对立锚）|
| **单色调闷塞** | 全冷/全暖一色调闷 | 加对立点缀（§R6 + `lighting.md` 单色调对立点光源）|
| **整体偏色带脏脸** | 上了冷调把脸也带青带病态 | 肤色单独保暖红，冷背景+暖肤色（§R5 末段）|

## 与其它 reference 的关系

- **光源色温K（照明物理）**归 `lighting.md`；本文管"整体画面色彩倾向/调色"（后期/风格层）。先在 lighting 定光源色温，再在这里定整体调色——两者方向应协调（暖光场景配暖调更自然）。**赛博 BR2049 双锚**：色彩侧（本文 §R7）+ 灯光侧（lighting）两边都要点名。
- **单一材质的固有色与高光色**归 `materials.md`；本文管全画面色彩关系，不管某块布是什么色。胶片"颗粒"在 materials，胶片"色彩特性(偏绿泛黄)"在本文 §R8。
- **颜色引导视线、色块构图**与 `composition.md` 交叉：本文定"用什么色"，composition 定"色块放哪、怎么引导视线、明度区域落在画面哪里"。
- **参考图配色提取**：若做"参考这张图的画风/配色生成新图"，配色拆解走画风迁移工作流（规划中 Phase2 补 style-migration，当前替代：用 `read_media(参考图, focus="配色关系/主辅点占比/偏色")` 读参考图真实色彩 → 按本文 R0 六旋钮人工拆成 prompt）。
- **局部改色用真工具 `edit_image`**：要在一张已满意的图上只换某物颜色 / 只调局部色而保住其余，走 `edit_image(原图, prompt)`（model 默 `flux_kontext_pro`，付费经确认闸），比整图重出更精准、不动无关区域。改完 `read_media` 核对出图真实色。

## 常用 prompt 词条速查

```
# 配色方案
monochromatic / analogous / complementary / split-complementary / triadic / tetradic
neutral base with single accent / Morandi muted harmony

# 主辅点占比
dominant {color} 70% / secondary {color} 20% / accent {color} 10%

# 饱和度策略
controlled saturation / desaturated Morandi tones / muted gray undertone
high saturation reserved for accent only / deep shadows preserving dynamic range
NOT blown out / NOT oversaturated

# 明度层次
clear value structure / brightest highlight zone / mid-tone environment / deepest shadow corners

# 肤色 undertone（人像必含）
warm beige with subtle pink undertone / golden amber undertone / olive honey undertone
rich deep brown with warm red undertone / creamy with pink undertone
NOT waxy yellow / NOT chalky pale / NOT ashy gray
healthy bloom / luminous specular / subsurface scattering on edges

# 青橙电影调
teal-orange color grade / cool teal shadows / warm orange skin and highlights

# 点缀色
single {color} punctuation 8% / matching accents echoing diagonally
secondary focal point not competing with main subject

# 赛博双锚
Blade Runner 2049 aesthetic / controlled saturation despite neon palette
teal-cyan dominant + magenta-pink accent + warm orange punctuation

# 色情绪
warm orange and cream / cool blue-cyan with amber anchor / deep purple with blood red
faded vintage film grain / opulent low-key / high-key low-saturation
```

## 留白（规划中，标清非杜撰）

- 可补：具体行业色彩规范（电商品类主色、品牌色锁定）——部分已在 `workflows/ecommerce` 品类手册，本文不重造。
- 可补：HSL 分通道调色的可执行写法（单独压某个色相的饱和/明度）——当前替代：用 R0 旋钮 + 局部饱和描述近似。
- 可补：视频里色调随时间/情绪推进的渐变写法——属导演/运镜层，待 directing 运镜档案补。
- 参考图配色提取的完整 6 层拆解 → 规划中 Phase2 `style-migration-workflow`（啊机尚未建该文件，别引用为现成能力）。
