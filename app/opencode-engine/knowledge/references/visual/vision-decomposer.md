---
name: 图反推 prompt（参考图→拆解→复刻同款画面）
category: visual-aesthetics
triggers: [反推prompt, 反推提示词, image to prompt, image-to-prompt, reverse engineer, 拆解画面, 拆解参考图, 分析画面, 分析参考图, 复刻, 还原, 解构, 转prompt, decompose, deconstruct, 一模一样, 同款, 完全一样, mood reference, cinematic dna, 这张图怎么写出来的, 逆向, 看图写prompt]
priority: 85
applies_to: ['all']
---

# 图反推 prompt —— 拆解参考图，输出可复刻同款画面的 prompt

## TL;DR（结论先行，3 句话）

1. 用户给参考图、要"反推 / 拆解 / 复刻 / 逆向出 prompt"——目的是**生成跟参考图同款的画面**。别看一眼就写 `cinematic portrait of a woman in red dress` 这种笼统词（会丢掉所有光学/调色/镜头细节）；先按 4 块（Subject / Environment / Lighting / Tech）拆，再用固定 6 段式公式产出**纯英文 comma-separated 关键词**。
2. **只写参考图里看得见的**——不自创、不脑补、不夸张；不写完整句、不写中文、不写 `The image shows...`（那是赏析文，不能直接喂模型）。
3. 落地工具：拆参考图前先用 `read_media(参考图[, focus])` 让视觉模型客观读出真实主体/光位/调色/质感（取真实属性再写 prompt，别脑补）；产出的英文 prompt 交给 `generate_image`（人脸一致优先 `gemini-2.5-flash-image`，纯文字/高清优先 `gpt_image_2`）复刻；图反推**只产 prompt**，是给图像生成的"施工图"。

> 本文件方法采纳 MiniMax vision-decomposer，工具/模型映射改为啊机真实链路。
> **与画风迁移 `style-migration-workflow.md` 方向相反、同一任务互斥**：本文件=拆参考图→输出 prompt→复刻**同款画面**（同一画面）；画风迁移=提取风格→应用到**新主体**（不同画面）。先判用户要"同款"还是"换主体同画风"。

## 何时加载

触发词：`反推 prompt / image to prompt / reverse engineer / 拆解画面 / 拆解参考图 / 分析画面 / 复刻 / 还原 / 解构 / 转 prompt / 一模一样 / 同款 / 完全一样 / mood reference / cinematic dna / 这张图怎么写出来的`——共同点是**要还原出和参考图基本一致的画面**。

- **不加载**：用户要的是"参考这个画风画一个别的主体/场景"——那是画风迁移 `style-migration-workflow.md` 的活，二者互斥。

## △ 红线（高频翻车点，最高优先）

| 写法 | 性质 | 后果 |
|---|---|---|
| × 看图后直接写 `cinematic portrait of a woman in red dress` | 笼统词、缺光学拍摄细节 | 模型出"差不多"图，丢氛围 |
| × `The image shows a woman...`（自然语言描述） | 写成赏析文 | 不能直接喂模型 |
| × 自创参考图里没有的元素 | hallucination | 偏离原图（这是 koc 杜撰式翻车在视觉侧的版本，严禁） |
| × 中英文混写 / 长句子 | 不符合 prompt 格式 | 模型理解差 |
| ✓ `medium close-up, 85mm eye-level, woman in vintage red silk dress turned slightly away, asymmetric blocking on right-third, dim cluttered domestic interior with mirror reflection in midground, faint blue street light through window, Rembrandt key light with deep shadow side, low-key chiaroscuro warm tungsten 2800K against cool blue moonlight, teal-orange color grade with film grain and slight halation, Kodak Portra 400 emulation` | 6 段公式 + 纯英文关键词 | 真正可复刻 |

**强制 4 项**（输出 prompt 前必须全部满足）：

1. **只写参考图里看得见的**——不自创、不脑补、不夸张。
2. **纯英文 comma-separated keywords**——不写完整句、不写中文、不写 `The image shows...`。
3. **严格 6 段式公式**（见 R2）——顺序不能换。
4. **拆解走完 4 块**（Subject / Environment / Lighting / Tech，见 R1）——任一块缺，prompt 输出就寡淡。

## 核心规则

### R1 先做 4 块拆解（拆完再写 prompt，顺序：先拆后写）

> **拆之前先客观看图（治 hallucination 红线）**：拆 4 块前用 `read_media(参考图[, focus])` 让视觉模型客观描述真实画面（可分块提问，如 `focus="光从哪来、什么光质、冷暖"`、`focus="主体服饰材质和景别"`），拿到真实属性再逐块提取——这是压住"自创参考图里没有的元素"红线的关键，**只写 `read_media` 读到的，不脑补**。`read_media` 只读、不扣生成费、无确认卡。

**① Subject —— 主体与调度**

| 维度 | 提取内容 |
|---|---|
| 主体身份 | 服饰（年代 / 风格 / 材质）、年龄、肤质、妆容、微表情 |
| 景别 | ELS / LS / MS / Two-shot / CU / Choker CU / Extreme CU / Insert |
| 调度（Blocking） | 主体位置（居中 / 三分点 / 边缘）、是否朝向镜头、面前是否有物理障碍、高度差（dominance） |
| 姿态与动势 | 静止 / 拉伸 / 扭转 / 动态模糊；视觉重量；运动矢量 |
| 视线 | 望向哪里、眼神有无与镜头交流 |

**② Environment —— 环境与空间几何**

| 维度 | 提取内容 |
|---|---|
| 场景与美术 | 时代 / 地点 / 背景 / 建筑 / 材质表面（光面 / 哑面 / 锈蚀） |
| 三层景深 | 前景（带引导细节）/ 中景（动作面）/ 背景 —— 是否清晰分离 |
| figure-ground | 主体被环境包围还是被分离；形态叠合关系；是否用镜面/玻璃反射扩展空间 |
| 大气透视 | 远景对比降低 / 饱和度下降 / 冷青偏移 |
| 画面几何 | 对称轴 / 非对称、压迫感、表面切割、前景框架 |

**③ Lighting —— 光影与对比**

| 维度 | 提取内容 |
|---|---|
| 光比 / 对比度 | 高光 vs 阴影面积比；阴影深度；局部色 vs 被光修饰色（valeurs） |
| 光位 | 主光(Key) / 辅光(Fill) / 逆光(Backlight/Rim) / 造型光；伦勃朗 / 分割 / 蝴蝶 / 环形 |
| 光质 | 硬光 / 柔光；点光源 / 面光源 / 漫射 |
| 破碎光与反射光 | gobos / 百叶窗 / 树叶投影；邻物反色（色彩从邻物反射到皮肤/衣物） |
| 调性 | high-key / low-key / silhouette；冷暖对比（warm tungsten vs cool daylight） |

**④ Tech —— 光学与影像质感**

| 维度 | 提取内容 |
|---|---|
| 机位 / 视角 | High angle / Low angle / Eye-level / Dutch tilt / OTS / POV |
| 运动 | 静止 / Push-in / Tracking / Handheld（看动态模糊轨迹） |
| 焦段 + 景深 | Wide-angle 畸变 / Telephoto 压缩；DOF 深浅；Rack focus / Bokeh 形态 |
| 滤镜 | 扩散滤镜（Pro-Mist / Black Pro-Mist / Fog）做高光晕(halation)/皮肤柔化/微对比降低；偏振镜（消反光） |
| 胶片 / 质感 | 35mm / 70mm / IMAX；Bleach Bypass；Film grain；色散(chromatic aberration)；vignette |

### R2 6 段式 prompt 公式（顺序不能换，最高铁律）☆

拆完 4 块，按这个固定顺序组装成英文 prompt：

```
[Shot type, optics and angle],
[Subject, blocking, visual weight, clothing and action],
[Multi-plane environment (Foreground / Midground / Background), overlapping and geometry],
[Lighting scheme, optical contrast, gobos and reflexes],
[Color palette, temperature contrast and aerial perspective],
[Color grading, diffusion filters, film stock, textural artifacts]
```

| 段位 | 内容来自 | 示例 |
|---|---|---|
| ① 镜头 / 光学 / 角度 | Tech 块 | `medium close-up, 85mm, eye-level` |
| ② 主体 / 调度 / 重心 / 衣着动作 | Subject 块 | `woman in vintage red silk dress, asymmetric blocking right-third, turned slightly away` |
| ③ 多层环境 + 叠合 + 几何 | Environment 块 | `dim cluttered domestic interior, mirror reflection in midground, claustrophobic asymmetric framing` |
| ④ 光位 / 光质 / 光比 / gobo / 反射 | Lighting 块 | `Rembrandt key light, low-key chiaroscuro, gobo light through window blinds, blue rim from street` |
| ⑤ 色彩 + 冷暖对比 + 大气透视 | Lighting + Environment（色彩部分） | `warm tungsten 2800K against cool blue moonlight, distant background fading into cool haze` |
| ⑥ 调色 / 滤镜 / 胶片 / 颗粒 | Tech 块 | `teal-orange color grade, halation, film grain, Kodak Portra 400 emulation` |

### R3 回复结构（给用户/主脑的双 block 输出）

agent 反推后保持自身主身份（image 员 / 主脑），不切换人格，按这个结构回：

**Block 1 —— 拆解日志（每行 1-2 句，中文可读）**

```
Subject & Blocking: <主体身份 + 景别 + 调度>
Environment & Depth: <场景 + 三层景深 + 几何>
Lighting & Contrast: <光位 + 光质 + 调性 + 冷暖>
Tech & Optics: <机位 + 焦段 + 滤镜 + 胶片质感>
```

**Block 2 —— Final Prompt（代码块包裹，方便复制）**

````
```
<按 R2 6 段式公式产出的英文 comma-separated keywords>
```
````

Prompt 后正常给出 model / size 派单建议（接 R4 选模）。

### R4 出图复刻：选模 + 工具（啊机真实链路）

反推产出的 prompt 用 `generate_image` 复刻同款。按画面特征选啊机三个图像模型之一（**模型由主脑/用户定，image 员不自换、不 fallback**）：

| 画面特征 | 推荐模型 | 理由 |
|---|---|---|
| 有人脸、要五官/角色一致 | `gemini-2.5-flash-image` | 对参考图/人脸一致性最稳 |
| 高分辨率写实、清晰大图 | `nano_banana_pro` | 出图细腻 |
| 含清晰文字 / 海报标题 | `gpt_image_2` | 文字渲染强 |

- **要不要传参考图**：图反推默认靠"反推出的文字 prompt"复刻，不一定要传原图。若同时把原图作为参考图传入 `generate_image` 能进一步提一致性——此时遵循参考图引用纪律：**引用/传入的图片必须是对的那张**（参考图传错 = 复刻错对象，比不传更糟）。
- **@标记语境澄清**：用户决策里"seedance 吃 @ 标记（@Image1 等）、参考图要对"是**视频侧**（`seedance_2` 视频生成）引用参考图的机制；图反推产出的是给**图像模型**出图的文字 prompt，不在 prompt 关键词里塞 @Image1 这类视频标记。若反推后用户要的是把同款画面做成视频，再走 video 员（`seedance_2`/`kling_3_silent`）那条链，@标记规则在那边生效。
- **复刻后核对（`read_media`）**：复刻图出来后，与原参考图做前后对比——对两张分别 `read_media` 读真实属性，逐段（光位/调色/景别/质感）定位哪段没复刻到位，再回 6 段 prompt 补那段重出。比肉眼"看着像不像"更准。只读、不扣生成费、无确认卡。
- **局部不像可精修（`edit_image`）**：整体已复刻到位、只有某一处（一个色块/一处光斑/一个元素）和原图不一致时，用 `edit_image(复刻图, 局部改写 prompt[, model])` 局部重绘那块，保留其余复刻成果不漂，比整图重出 `generate_image` 省。付费经确认闸。
- **画布落地**：复刻图出来后产物**自动登记画布节点**，image 员**不手动重复建节点**（手动 create 会克隆重复）。挂节点/连线/分组由 `canvas` 编排员用 `canvas_create_node`（新建节点）/ `canvas_update_node`（改已有传 nodeId+patch）在已存在节点上做，`canvas_get_node` 读节点元数据，`canvas_group_recent` 编组（传 nodeIds 即手选编组，不传则整轮收口）。

### R5 方法论来源（背景知识，不必背全）

| 维度 | 来源 |
|---|---|
| 构图 | Bruce Block《The Visual Story》 |
| 色彩理论 | Itten《色彩的艺术》七大对比 |
| 知觉心理 | Arnheim《艺术与视知觉》（视觉重量 / 平衡 / 张力） |
| 景别系统 | Mascelli《The Five C's of Cinematography》 |
| 场面调度 | Kenworthy《Master Shots》（blocking 隔离 / 高度差 / 物理障碍） |
| 摄影 / 调色 | Zheleznyakov（光学对比 / valeurs / 滤镜系统） |
| 导演风格 | Spielberg 三层景深 / Scorsese 调度 / Tarantino 色彩 |

知道关键词哪里来即可，拆解时心里有谱、不乱编。

## 常用 prompt 词条速查（按 6 段分组，直接取用）

```
# 段 ① 镜头光学角度
extreme long shot / long shot / medium shot / close-up / extreme close-up / insert
14mm / 24mm / 35mm / 50mm / 85mm / 135mm
eye-level / low angle / high angle / overhead / Dutch tilt / over-the-shoulder / POV

# 段 ② 主体调度
centered / right-third / left-third / edge-framed / isolated
turned away from camera / shooting from behind / level change dominance
visual weight on left / asymmetric blocking

# 段 ③ 多层环境
foreground framing branches / midground action plane / distant background
mirror reflection expanding context / overlapping forms / claustrophobic compression

# 段 ④ 光位与对比
Rembrandt key / butterfly / split / loop / paramount
hard light / soft diffused light / Hi-key / low-key / silhouette
gobo through blinds / gobo through foliage / color reflex from neighboring object onto skin

# 段 ⑤ 色彩温度大气
warm tungsten 2800K against cool blue daylight
teal-orange complementary contrast
distant background fading into cool blue haze, reduced contrast far away

# 段 ⑥ 调色滤镜胶片
teal-orange color grade / bleach bypass / vintage Kodachrome
Pro-Mist diffusion / Black Pro-Mist / Fog filter
35mm film grain / IMAX 70mm clarity / chromatic aberration / slight vignette
Kodak Portra 400 / Cinestill 800T / Fujifilm Velvia emulation
```

## 与其它 reference 的关系（拆解时可同时命中，互补不重叠）

| 文件 | 互补点 |
|---|---|
| `style-migration-workflow.md` | **方向相反**——它讲风格迁移到新主体；本文件讲复刻同款画面。**同一任务两者互斥，不可同时套用** |
| `lighting.md` | Lighting 块拆完后查它把抽象光影描述转 prompt 关键词（光位/光质/对比/介质） |
| `composition.md` | 主体调度 / 景别 / 三层景深 / 焦段判定查它 |
| `color.md` | 色彩拆解（主辅点占比 / 饱和度 / 冷暖对比 / 调色）查它 |
| `materials.md` | 拆主体服饰 / 道具材质细节查它 |

## 留白

- 可补：常见"名导/名片调性"反推预设（如《银翼杀手2049》《布达佩斯大饭店》典型 6 段值），高频 mood reference 直接套预设再微调。
- 可补：反推结果与复刻图的"差距自检表"（复刻出来不像时，按 6 段逐段定位是哪段没拆到位）。
