---
name: 文字与字体排版（画面内文字的语言判定+字体选型+载体融合）
category: visual-aesthetics
triggers: [文字, 字体, 排版, 海报文字, 招牌, 牌匾, 标语, 标题, 副标题, 片名, 包装文字, logo文字, 标识, 路牌, 横幅, banner, 字幕, 书法, 美术字, typography, font, signage, poster text, title, label, wordmark, lettering, calligraphy, serif, sans-serif]
priority: 84
applies_to: ['all']
---

# 文字与字体排版

## TL;DR（结论先行，3 句话）

1. 画面内文字（海报标题 / 招牌 / 牌匾 / 包装字）是**独立的视觉资产**，要单独的语言判定 + 字体选型 + 信息层级 + 载体融合规则——不能只在 prompt 里写一句 `add text "面馆"`，那必然字体平淡、飘在表面、中文字形错乱。
2. 模型默认四种翻车：①中文用英文字体硬套 → 字形错乱 ②所有文字一样大 → 无层级 ③排满无留白 → 闷塞 ④文字飘在表面 → PS 贴片感。**强制 4 项**（语言判定 + 字体选型 + 层级 + 载体融合）一项一项治。
3. 触发场景：用户要做含文字的画面——海报片名/标语、店铺招牌牌匾、商品包装文字、路牌横幅、街景招牌、logo 文字。中文文字尤其高危（字形错乱是巨坑）。

## 何时加载

- prompt / 任务含：文字 / 字体 / 排版 / 海报文字 / 招牌 / 牌匾 / 标语 / 标题 / 片名 / 包装文字 / logo / 路牌 / 横幅 / banner / 书法 / signage / poster text / title
- 做电影/短剧海报（与 `movie-poster.md` 同时读）、电商包装图、街景/店面场景图、封面缩略图带标题
- 画面里要出现**中文**文字（字形错乱风险最高，必读本文 §一）

## 工具与模型口径（先对齐，防杜撰）

> 文字也是画在图里的，靠 `generate_image` 出。**没有"专属文字渲染函数"，也没有"字体参数字段"**——字体/层级/载体全靠写进 prompt 的英文描述实现。下面是啊机真实持有的工具/模型。

- **唯一出图工具**：`generate_image(prompt, model?, size?)`——文字按下文"文字渲染三路径"决定怎么出。
- **挂画布**：`generate_image` 的产物**自动登记画布节点**，文字知识文件**不教 image 员手动建节点**（手动 create 会克隆重复）。落节点/连线/分组是 `canvas` sub-agent 的活——它用 `canvas_create_node`（新建节点）/ `canvas_update_node`（改已有传 nodeId+patch）在已存在节点上做编排，`canvas_get_node` 读节点元数据，`canvas_group_recent` 编组（传 nodeIds 即手选编组，不传则整轮收口）。
- **三个图像模型按"文字渲染能力"路由**（`model` 字段）：
  - `gpt_image_2` —— **画面内文字最稳**：多行 / 英文长句 / 中英混排 / 演职员表等长文字版式选它（指令遵循最强）。
  - `nano_banana_pro` —— **中文标题 + 氛围质感**：中文片名 / 国风牌匾 / 杂志标题选它（中文字相对友好、美学密度高）。
  - `gemini-2.5-flash-image` —— **吃参考图保脸但文字弱**：人物图带短标题可用；**中文长标题不要交给它**（易字形错乱），走路 B 出 no-text 底图。
- **看图核字（`read_media`）**：文字出完后核对画面内文字真实字形对不对（中文笔画有没有错乱、有没有多/缺字、排版对不对），用 `read_media(image[, focus])` 让视觉模型客观读，比肉眼更稳。只读、不扣生成费、无确认卡。
- **单点改字 / 局部文字精修（`edit_image`）**：底图其余都好、只有"某一两个字字形糊 / 想换一处文字内容或颜色"时，用 `edit_image(image, prompt[, model])`（默 `flux_kontext_pro`）局部重绘那块文字，保留画面其余不漂，比整图重出 `generate_image` 精准。付费经确认闸。
- △ **整版叠字 / 字幕级版式合成工具啊机还没建**：把大段文字层（片名 + 演职员表 + 多行标语）按版式整体叠到已出底图上的"drawtext / 图层合成 / 自动排版"能力（ffmpeg / 字幕 MCP）**当前不存在，工具规划中（Phase3 剪辑/字幕工具补）**。路 B 出 no-text 底图后，**整版叠字当前由用户/后续 Phase3 工具完成**——本环节只负责"出干净底图 + 交付留白坐标"，**绝不调用一个不存在的整版叠字工具、绝不写假 ffmpeg 路径**。（`edit_image` 只能做局部一两处文字的精修，不能替代整版演职员表排版。）

## △ 红线（高频翻车点）

| 写法 | 后果 |
|---|---|
| × `add text "欢迎光临" on signboard` | 字体平淡 / 飘在牌面 / 无设计感 |
| × `poster with title and tagline` | 字号一样大 / 无层级 / 排版铺满 |
| × `Chinese restaurant sign saying "面馆"` | 模型用英文字体硬套中文 / 字形错乱 |
| ✓ `weathered wooden signboard with carved "面馆" in bold seal-script calligraphy, deeply embossed strokes, paint slightly chipped revealing wood grain underneath, hung above shop entrance` | 字体 + 工艺 + 载体融合 + 物理细节都到位 |

**强制 4 项**（含文字描述的 prompt 必须四满足）：

1. **语言判定**：先确认文字语言（中 / 英 / 日 / 韩 / 混排），匹配该语言的字体类别（§一）。
2. **字体选型**：明确字体类别（衬线 / 无衬线 / 手写 / 书法 / 像素 / 哥特…），不只写 `text`（§一）。
3. **层级**：≥2 处文字必给主 / 次层级（字号比 + 字重 + 间距差异，§二）。
4. **载体融合**：文字所在物理表面（招牌 / 包装 / 屏幕 / 印刷 / 投影）必须显式声明融合工艺（§四）。

## 一、语言 → 字体选型

| 语言 | 调性 | 推荐字体类别 | prompt 关键词 |
|---|---|---|---|
| **中文 · 正式 / 文艺** | 古典 / 厚重 / 文化 | 宋体 / 楷书 / 隶书 / 行书 / 篆刻 | `Song typeface / Kai calligraphy / clerical script / seal script` |
| **中文 · 现代 / 商业** | 干净 / 科技 / 简约 | 黑体 / 思源 / 苹方 | `modern Chinese sans-serif (Heiti / Source Han Sans style)` |
| **中文 · 街头 / 烟火** | 老招牌 / 市井 / 复古 | 美术字 / 颜体 / 手写招牌字 | `hand-painted Chinese sign lettering, vintage shop calligraphy, bold brush strokes` |
| **英文 · 正式 / 高级** | 出版 / 奢侈 / 时尚 | 衬线（Didot / Bodoni / Garamond） | `elegant serif typeface, high-contrast strokes, editorial style` |
| **英文 · 现代 / 科技** | 极简 / 清晰 / UI | 几何无衬线（Futura / Helvetica / Inter） | `geometric sans-serif, clean modern typography` |
| **英文 · 复古 / 手作** | 70s / 包装 / 复古海报 | 手写 / 装饰体 / 复古无衬线 | `vintage hand-lettered serif, retro display typeface, art deco lettering` |
| **混排（中英）** | 商业 / 品牌 | 中文主、英文副，字号比 1:0.6~0.7 | `bilingual layout, Chinese primary with smaller English subtitle below, balanced weight` |

**铁律（中文专属）**：写中文文字 prompt **必显式声明语言 + 字体类别**，否则模型常用英文字体形状硬套中文 → 字形错乱。**短剧/电影场景**（中文片名/招牌/街景）这是高频高危区——中文标题多/长时，模型选 `nano_banana_pro` 或 `gpt_image_2`（中文友好），不要交给 `gemini-2.5-flash-image`（详工具口径段）。

## 二、文字层级（信息层级铁律）

≥2 处文字必给 3 层结构。模型默认所有文字一样大 → 信息扁平：

| 层级 | 占比 | 字重 | 间距 |
|---|---|---|---|
| **主标题**（片名 / 品牌名 / 主标语）| 最大，占画面文字面积 50%+ | bold / extra-bold | 紧凑或微负字距 |
| **副标题 / 标语**（tagline / 卖点）| 主标题的 1/3~1/2 | medium | 正常字距 |
| **辅信息**（日期 / 地址 / 演职员 / 配料表）| 主标题的 1/5~1/8 | light / regular | 宽字距（letter-spacing 加大）|

**prompt 范式**：`bold large primary title "XXX" dominating top third, medium subtitle "YYY" half size below with normal weight, small light release date and credits at bottom with wide letter-spacing`

## 三、留白与排版

- **留白比例**：文字 + 主体占画面 50-65%，留白 35-50%。模型默认排满 → 必须显式 `generous breathing room, ample negative space around text`。
- **安全区**：文字距画面边缘留 ≥5% 安全边距 → `text with safe margin from edges, not touching frame border`。
- **对齐**：禁"自由摆放"——必须显式（居中 / 左对齐 / 右对齐 / 网格对齐）→ `centered alignment` / `left-aligned grid layout`。
- **反"满版"铁律**：写 `poster with lots of text` 模型必给字字相挤。强制写 `minimal text density, key message only, surrounding negative space`。

## 四、文字 × 载体融合（防"贴片感"☆）

文字必须**物理嵌入**所在表面，不能浮贴。每种载体的融合关键词不同——文字所在物理载体**必须**带 1 个融合关键词，否则模型出"PS 贴图感"：

| 载体 | 融合工艺 | prompt 关键词 |
|---|---|---|
| **木质招牌** | 雕刻 / 烙印 / 油漆斑驳 / 木纹透出 | `carved into wood, embossed strokes, weathered paint chipping revealing wood grain` |
| **金属招牌 / 霓虹** | 凸起金属 / 焊接发光管 / 反射环境光 | `raised metal lettering, neon tube bent into characters, reflecting ambient light` |
| **石碑 / 砖墙** | 凿刻 / 阴文凹陷 / 苔藓填缝 | `chiseled into stone, recessed engraving with moss in grooves` |
| **纸质包装** | 印刷压痕 / 烫金 / UV 局部光油 | `gold foil stamping, embossed print, matte paper with glossy spot UV` |
| **布料 / 旗帜** | 刺绣 / 丝印 / 随风褶皱变形 | `embroidered thread, screen-printed on fabric, text distorting with wind folds` |
| **屏幕 / LED** | 像素发光 / 扫描线 / 屏幕反射 | `LED pixel glow, screen scanlines, subject's face lit by screen text reflection` |
| **手绘海报** | 手写笔触 / 颜料厚度 / 笔触不均 | `hand-painted with visible brush strokes, uneven paint thickness, slight imperfections` |
| **印刷海报** | 网点 / 套色 / 老化褪色 | `offset print halftone dots, slightly misaligned color registration, faded vintage poster` |

## 五、Ready-to-paste prompt block（3 类场景 ☆☆）

**Agent 在写含中文招牌 / 英文标题 / 日文街景文字的 `generate_image` prompt 时，把对应 block 逐字粘进 prompt 的 Typography 段**——只挑句中 3-5 个关键词混搭会让文字退化成"几何无衬线 / LED 黑体"通用造型。每个 block 里的 NOT 黑名单**必须保留**，那是压住模型默认平淡输出的关键。

### 场景 A：中文招牌 / 牌匾 / 中文海报标题

```
Chinese signage text rendered as physical signboard integrated into the scene: brushstroke Chinese calligraphy 行楷 / 隶书 stroke shape with thick-thin contrast and ink texture, OR neon tube bent into Chinese character strokes with magenta-cyan glow, OR raised lacquered wood plaque with carved Chinese characters revealing wood grain at chipped edges, the lettering casts physical shadow on the substrate and reflects ambient light, occupies an integrated portion of the surface not a flat overlay, text legibility prioritized with strong figure-ground contrast, NOT generic geometric sans-serif, NOT post-processed sticker, NOT default LED block font
```

### 场景 B：日文街景（拉麺 / 居酒屋 / OPEN 等街头招牌）

```
Japanese street signage rendered as authentic Tokyo / Osaka shop signs physically integrated into the alley: vertical Japanese characters in vintage hand-painted calligraphy style with thick brush stroke and slight uneven paint thickness, OR neon tube bent into Japanese kana and kanji glowing in saturated magenta or warm orange spilling color onto wet pavement, OR weathered painted wood plaque with carved characters and chipping paint revealing aged wood grain, each sign with distinct font style not all-uniform, signs of different sizes and orientations creating depth and density, characters cast real shadow and reflect on wet ground, NOT generic LCD font, NOT flat overlay text, NOT post-stamped sticker
```

### 场景 C：英文标题 / 海报主视觉 / 包装文字

```
English title typography integrated into the poster composition: editorial serif display typeface (Didone / Bodoni / Playfair) with sharp thick-thin stroke contrast and elegant proportions, OR brutalist heavy sans-serif (Akzidenz / Helvetica Black) with negative space punctuation, OR custom hand-lettered display with organic stroke variation, the text physically embossed / foil-stamped / printed with ink texture matching the paper grain, drop shadow grounding the lettering on the substrate, hierarchical scale separating title from subtitle (3-4x contrast ratio), letter-spacing intentionally adjusted (tight for title, opened for caps subtitle), NOT default generic sans-serif, NOT system font Arial / Helvetica fallback
```

**复制纪律**：
- 选 1 个场景 block 整段粘贴，**禁止只挑句中 3-5 个关键词混搭**。
- 可调具体字符内容（把"拉麺/居酒屋"换成实际所需文字）和 OR 分支（保留你想要的那一种工艺）。
- block 中 NOT 黑名单**必须保留**。
- 同一画面多种文字（如东京街景 = 多块招牌）→ 多个 block 都粘进去，不要硬合并成一句。

## 六、字体设计感放大器

平淡的字体描述（如 `bold serif title`）出来寡淡。强氛围海报 / 标志必须从下表抽 1-2 项：

| 效应 | prompt 关键词 |
|---|---|
| **金属质感字** | `chrome metallic lettering, polished surface with environmental reflection` |
| **立体浮雕字** | `3D extruded lettering with depth, drop shadow grounding text on surface` |
| **光影投射字** | `text catching dramatic side light, half characters in deep shadow` |
| **镂空 / 描边字** | `outlined stroke only, hollow lettering, double-stroke border` |
| **复古印刷瑕疵** | `slight ink bleed, vintage print imperfection, paper texture showing through` |
| **手作笔触** | `organic hand-drawn strokes, varying line weight, calligraphic energy` |

## 七、文字渲染三路径（挂接 poster workflow，决定文字怎么出）

画面内文字怎么落地，按文字的"语言 + 长度 + 是否要锁脸"选路径（与 poster workflow `§8.3`、`movie-poster.md` 制作顺序一致）：

- **路 A · prompt 逐字渲染**：文字直接写进 `generate_image` prompt 让模型画出来。适合短标题 / 文字量不大 / 字形可控的场景。中文 → `nano_banana_pro`；多行/英文/混排 → `gpt_image_2`。务必带 §一字体类别 + §四载体融合词。
- **路 B · 出 `no text` 底图 + 后期叠字**：prompt 里写 `no text`，在文字位留出"刻意空"的干净留白带（`deliberately empty clean area for title overlay`），**返回留白区坐标**。适合中文长标题 / 演职员表 / 要 `gemini-2.5-flash-image` 保脸但中文易糊的人物海报。△ **叠字工具 Phase3 才建**——当前本环节只交付 no-text 底图 + 留白坐标，叠字由用户或后续 Phase3 字幕工具完成，**不假装调用叠字工具**。
- **路 C · i2i 模板替换文字位**：在已有版式模板上用 i2i 替换文字区。受现有 `generate_image` 能力约束，做不到的如实返回，不强塞。**只换某一处文字 / 局部一两个字**而想保留版式其余时，优先用 `edit_image`（局部重绘）替整图重出，更精准不漂；改完可 `read_media` 核对新字形对不对。

## 失败模式（Failure Patterns）

| 失败 | 表现 | 修法 |
|---|---|---|
| **字形错乱（中文尤甚）** | 中文写成奇怪笔画 / 偏旁错位 / 像英文塞中文 | 显式语言 + 字体类别（§一）；中文长标题用 nano_banana_pro/gpt_image_2，别用 gemini-2.5-flash-image；出完用 `read_media` 核字形，只糊一两个字可 `edit_image` 局部重绘那块 |
| **无层级 / 字号扁平** | 主副标题一样大 | 显式声明 3 层字号比 + 字重（§二）|
| **排版过满无留白** | 文字铺满画面，闷塞 | 加 `generous negative space, breathing room around text`（§三）|
| **字体太普通无设计感** | 用了 `text` 但没指定字体 | 必给字体类别 + 1 个设计放大器（§六）|
| **文字浮在表面（贴片感）** | 招牌字像 PS 贴上去 | 必加载体融合工艺关键词（§四）|
| **海报无信息层级** | 缺片名/标语/日期，或全部同重 | 按 3 层结构声明每条文字的层级、字号比、位置（§二）|

## 常用 prompt 词条速查

```
# 语言 + 字体
Chinese seal script / Kai calligraphy / Song typeface / Heiti modern sans
elegant serif / geometric sans / hand-lettered / art deco / brush calligraphy
bilingual layout (Chinese primary, English subtitle)

# 层级
bold primary title dominating / medium subtitle half size / small light credits with wide letter-spacing

# 排版与留白
centered alignment / left-aligned grid / generous breathing room / ample negative space
safe margin from edges / minimal text density / key message only

# 载体融合（防贴片感）
carved into wood / embossed metal / chiseled stone / gold foil stamping
embroidered fabric / LED pixel glow / hand-painted brush strokes / offset halftone

# 设计感放大器
chrome metallic / 3D extruded / dramatic side light on text / outlined stroke
ink bleed vintage imperfection / organic varying line weight
```

---

> 文字与字体排版完。本文管"画面内文字怎么不翻车"（语言判定 + 字体选型 + 层级 + 载体融合 + 三类粘贴块）；海报模型路由/海报类型回 `movie-poster.md`；构图留白/配色对比深挖回 `composition.md` / `color.md`；文字渲染路径与封面主视觉串回 poster workflow。叠字/字幕后期合成工具尚在 Phase3 规划，当前走路 B 出 no-text 底图 + 留白坐标，绝不假装调用不存在的叠字工具。
