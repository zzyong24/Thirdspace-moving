# MV 提示词与可视化 —— 把每镜写成摄影机可执行的画面

> 服务：MV 工作流 STEP 4（视频提示词）。**进 STEP 4 前必读。这是 R1 可视化铁律的主战场。**
> 解决：每镜的视频提示词怎么写成参数化、可执行；色彩脚本/视觉母题怎么落到 prompt；哪些空词禁用；MV 典型光影场景的可视化参数模板（复用 FZ-VPS）。
> 原创声明：模板结构与参数口径为啊机原创。光影/色彩/构图/质感五参数完全遵守 `general §4` 与 `references/visual/`（lighting/color/composition/materials），本文不重写五参数定义、只给 MV 专用模板。

---

## 零、R1 可视化铁律（MV 版重申）

每一句光影/动作/镜头/材质描述，必须让摄影师 + 灯光师照着执行。判据：**可执行 + 可测量 + 可复现**。

**MV 比短剧更怕文学比喻**——MV 高频出现"光在跳舞""副歌炸裂的画面""有节奏感的运镜""情绪在脸上流动"这类词，模型会乱推镜、乱闪光，人脸在运动/频闪中忽明忽暗直接糊。一律改写成五参数物理描述。

**一票否决黑名单**（写进 prompt 即判错，重写）：
切成明暗两半 / 阴影有性格 / 呼吸感 / 光在跳舞 / 情绪化的光 / 隐入黑暗 / 撕裂的明暗 / 有张力的构图 / 炸裂的卡点 / 有节奏感的运镜 / 富有电影张力 / 光影流动。

---

## 一、MV-VPS 段级提示词结构（每镜逐块写）

每镜 prompt 按下面 7 块组装（缺哪块补哪块，可视化优先）：

```
【主体+动作】谁/什么 + 在做什么（逐拍物理化，幅度/速度；一段一个主要动作，R1）
【场景环境】在哪/时辰/关键陈设 + 介质（空气清透/薄雾/烟/雨幕/尘）
【景别+机位+运镜】景别(ELS/LS/MS/MCU/CU/ECU) + 机位高度角度(平/仰/俯·正/侧/45°) + 焦段 + 运动(推/拉/摇/移/跟/升降·速度·起幅→落幅)
【光影】主光方向 + 软硬 + 色温K + Key:Fill + 动机光出处 + 面部均匀保证
【色彩】本镜具体色彩词（不写"暖色调"，写"warm amber + pink highlights, cool blue shadows"）
【母题状态】视觉母题在本镜的演变态（Mode L 可省）
【风格锚点后缀 Style Anchor】全片不可删的一组关键词（见 §三）
```

### 1.1 标准模板（中英对照，AI prompt 用英文）
```
[Subject + action] in [setting + medium],
[framing] [camera height/angle] [lens] [camera motion: from→to, speed],
[key light direction + soft/hard + color temp K + Key:Fill, face evenly lit],
[specific color words], [motif state],
{Style Anchor suffix}
```

### 1.2 三档示例（按能量级，待实测）

**INTRO 能量 1（Mode C，约 6s）**
```
Dark cityscape at night, distant neon signs glowing through thin fog,
ELS, high eye-level, 35mm, slow crane descending (uniform, from high to low over 6s),
key light = ambient city glow from below + 6500K cold backlight, low contrast Key:Fill 1.5:1, no faces in frame,
cool blue base with faint magenta neon accents, low saturation ~55%,
motif: neon light streaks small and faint in distance,
cinematic 2.39:1, fine film grain
```

**VERSE 能量 3（Mode N，约 5s，有角色）**
```
[based on first frame] Female lead (referencing character sheet [char_01]) walking alone on a rainy street, looking down, slow pace,
MS, eye-level, 50mm, slow tracking follow (uniform),
key light = 4300K warm streetlamp from front-left 45° (soft, softbox-like), Key:Fill 2.5:1, face evenly lit five features clear, rain as medium,
muted warm amber with cool blue rain reflections, standard saturation,
motif: old photograph clutched in hand, partly visible,
cinematic, fine film grain
```

**CHORUS 能量 5（Mode P，约 4s，副歌峰值）**
```
[based on first frame] Singer (referencing character sheet [char_01]) center frame, head tilts up slightly, slow micro-expression intensity (no open-mouth shout — use eye-focus),
CU, low angle, 85mm, rapid push in (from MS to CU over 2s),
key light = 90° side soft light 4300K, Key:Fill 4:1, dark side filled to 1/5 with rim light 5000K from behind on shadow side, face five features clear not split, magenta backlight,
high saturation magenta + electric blue, contrast raised from verse 2.5:1 to chorus 4:1,
motif: neon light streaks filling background at maximum,
{Style Anchor}
```

> 注意 CHORUS 例里**没让歌手张嘴呐喊**（I2V 红线），用 eye-focus + 微表情替代；副歌提对比到 4:1 但配齐暗侧辅光 + 轮廓光（R1/lighting R5），运动全程保脸。

---

## 二、色彩脚本写法（落到 prompt，R4）

### 2.1 全片色彩弧线（5 选 1）
| 弧线 | 演变 | 适合 |
|---|---|---|
| cold_to_warm | 冷→暖 | 治愈/释然/温暖结局 |
| warm_to_cold | 暖→冷 | 失落/离别/黑暗结局 |
| monochrome_to_color | 黑白→彩色 | 觉醒/发现/重生 |
| color_to_monochrome | 彩色→黑白 | 失去/死亡/麻木 |
| cyclic | 起始色→中段对比→回起始 | 循环/仪式/往复 |

### 2.2 按段落分配（示例：cold_to_warm）
```
INTRO: deep cold blue        VERSE_1: muted blue-gray
CHORUS_1: warm pink amber     VERSE_2: warm orange
CHORUS_2: saturated warm amber OUTRO: soft warm yellow
```
每镜 `color_script` 字段写本镜内色彩演变（如 `cold_blue_to_warm_amber`）。

### 2.3 必写具体色彩词（禁"暖色调"）
- 冷：cool blue / cyan / teal / cold steel gray / icy white
- 暖：warm amber / orange / pink / golden / sun-kissed
- 中性：muted gray / sepia / desaturated
- 高饱和：saturated magenta / electric blue / hot pink / neon green

× "warm tones" → ✓ "warm amber and pink highlights with cool blue shadows"。

### 2.4 风格方向 → prompt 关键词组（展开风格名，禁只写"赛博朋克风"）
| 风格 | prompt 关键词组 |
|---|---|
| 赛博朋克 | neon-lit wet streets, holographic signage, dark metallic surfaces, magenta/cyan split, rain reflections, lens flare |
| 复古胶片 | film grain, warm amber highlights, faded shadows, light leak, soft vignette, Kodak Portra 400 color, slightly overexposed |
| 日系清新 | soft diffused daylight, pastel tones, shallow depth of field, white linen texture, gentle lens flare, low saturation, airy |
| 暗黑哥特 | deep shadows, desaturated cool palette, candlelight warmth on skin, ornate dark architecture, fog diffusion, chiaroscuro |
| Y2K千禧 | chrome reflective surfaces, bubblegum pink + baby blue, glossy plastic, camcorder grain, low-angle flash |
| 极简高级 | neutral gray backdrop, single-point lighting, negative space dominant, matte texture, monochrome + one accent color |
| 国风古韵 | ink wash gradient sky, muted earth tones + vermilion accent, silk fabric flow, morning mist over mountains, golden hour rim light |
| 街头潮流 | concrete urban texture, harsh direct flash, high contrast, graffiti walls, fisheye distortion, desaturated bg + saturated subject |
| 梦幻童话 | soft bokeh orbs, iridescent pastel shimmer, golden hour backlight, floating petals, gauze diffusion, warm highlight bloom |
| 末日废土 | cracked earth, rust + oxidized metal, overcast desaturated sky, dust in volumetric light, warm orange horizon vs cold gray foreground |

用法：识别风格 → 查表取关键词组 → 拆进 Style Anchor 的 color/texture/mood tokens；用户具体偏好优先于表默认；可组合多风格取并集去矛盾。

---

## 三、视觉母题写法（落到 prompt，R4，Mode L 可省）

母题 = 1~2 个贯穿全片的视觉元素，每镜 prompt 必含母题关键词。

```yaml
visual_motif:
  name: "霓虹光线"
  prompt_keyword: "neon light streaks"
  evolution: "小→大 / 模糊→锐利 / 单点→群体"
  per_section:
    INTRO:  "small and faint in distance"
    VERSE:  "reflected on wet asphalt, abstract"
    CHORUS: "filling the frame at maximum"
    BRIDGE: "fragmented / inverted"
    OUTRO:  "fading to a single point"
```
每镜 prompt 把母题状态嵌进去：`...(motif: neon light streaks small and faint)...`。

母题类型选择：物件母题（旧照片/玫瑰/钥匙/沙漏，适 N）/ 光线母题（霓虹/阳光斑驳/闪电，适 C）/ 元素母题（雨/烟/雪/沙尘，适 C）/ 几何母题（圆/三角/螺旋/网格，适 A/极简）/ 动作母题（旋转/飘落/爆发，全模式）。

---

## 四、Style Anchor（审美锚点，每镜必带后缀）

从参考四维（D1-D4）+ 用户风格偏好提取一组**不可删的 prompt 关键词**，作全片视觉一致性锚。每镜 prompt 末尾必附。

```yaml
style_anchor:
  color_tokens:   ["neon magenta + electric blue accents", "dark metallic base high contrast"]  # 从 D1
  mood_tokens:    ["fierce and confrontational"]                                                 # 从 D4
  texture_tokens: ["glitchy digital artifacts", "fine film grain"]                               # 从参考质感
  medium_lock:    ["cinematic 2.39:1 anamorphic"]                                                # 从风格选择
```
用法：每镜 prompt 末尾附 `, {color_tokens}, {mood_tokens}, {texture_tokens}, {medium_lock}`。**一旦确认不中途换**（除非用户明确要求）。

---

## 五、万金油词禁令（命中必替换）

以下词禁止单独用，必须换成具体描述：

| 禁止词 | 问题 | 替换示例 |
|---|---|---|
| beautiful | 无信息量 | ethereal / striking / haunting |
| amazing | 同上 | explosive / overwhelming / breathtaking scale |
| cool | 歧义（温度?态度?） | cold steel gray / defiant attitude |
| nice | 无信息 | warm amber glow / serene |
| a scene | 过泛 | a desolate rooftop at midnight |
| some effects | 不可执行 | particle sparks trailing from fingertips |
| dynamic | 模糊 | rapid dolly push with lens flare |
| cinematic lighting | 太泛（仅可作 medium lock） | rim light from upper left, warm key at 45° |
| high quality / detailed | 无视觉信息 | 删除不写 |
| epic | 语义空洞 | towering scale / vast expanse |
| vibrant | 笼统 | saturated magenta / electric cyan |

生成 prompt 后扫描以上词，命中必替换才能过。

---

## 六、MV 典型光影场景·可视化参数模板（复用 FZ-VPS，填厚方向⑤）

> 这是把 `references/visual/lighting.md` 的五参数（方向+软硬+色温K+Key:Fill+介质）落到 **MV 高频场景**的现成模板。每个模板都已配齐保脸三件套（暗侧辅光 + Key:Fill 封顶 + 轮廓光），可直接套用、按镜微调。**改任何一项都要重过 lighting R0 五参数表和 R7 面部体检。**

### 6.1 舞台表演光（Mode P 副歌，高对比但保脸）
```
主光：90° 正侧柔光，4300K，Key:Fill 4:1（封顶，不超）
暗侧：1/5 亮度弱辅光保细节，鼻翼/嘴角/暗侧眼可辨
轮廓光：暗侧后方 5000K 描边光，把脸从暗背景捞出（防糊背景）
背景：magenta/cyan 背光，与主体冷暖分离
介质：薄烟出体积光束（舞台烟）
保脸：运动/频闪全程面部均匀、五官清晰、无忽明忽暗
```
英文：`90° side soft key 4300K, Key:Fill 4:1, dark side filled 1/5 + rim light 5000K behind shadow side, magenta backlight, light haze volumetric beams, face five features clear throughout motion`

### 6.2 夜景霓虹街（Mode C/赛博，氛围）
```
主光：环境霓虹漫射（无单一主光），招牌作动机光（magenta/cyan）
辅光：湿地面反射补底，Key:Fill 2:1（氛围低对比，仍保人脸清晰）
色温：霓虹冷 6500K + 暖招牌点 3200K 对撞，分区清晰
介质：薄雾 + 雨幕，霓虹出丁达尔体积光
保脸：人物入画时正面补 5200K 柔光一支，避免霓虹偏色带脏脸
```
英文：`ambient neon diffusion, magenta/cyan signage as motive light, wet ground bounce fill Key:Fill 2:1, 6500K cold + 3200K warm sign accents, thin fog + rain volumetric, front fill 5200K on face`

### 6.3 黄昏/逆光唯美（Mode N/治愈，发丝光）
```
主光：后侧 135° 逆光勾发丝光，6500K（暖逆 or 冷逆按色彩弧）
补光：正面反光板/柔主光 5200K 保脸，Key:Fill 2.5:1
背景：天空暖金 6500K→3200K 渐变
介质：空气微尘 + 镜头轻 halation
保脸：逆光必配正面补光，不做黑脸剪影（除非刻意 silhouette 写明）
```
英文：`135° back rim light on hair 6500K, front fill board 5200K Key:Fill 2.5:1, golden sky gradient, air dust + light halation, face properly exposed (not silhouette)`

### 6.4 极简高级/单色（Mode C/极简，干净）
```
主光：单点前侧 40° 大柔光，5400K，Key:Fill 2.5:1（标准人像安全区）
背景：中性灰/单色 backdrop，负空间主导
色彩：monochrome + 单一 accent 色（如灰调里一抹红）
质感：哑光表面，细微胶片颗粒去 AI 感
保脸：前侧 40° 是人像默认安全位，五官全清晰立体
```
英文：`single front-side 40° large softbox 5400K, Key:Fill 2.5:1, neutral gray backdrop negative space, monochrome + one accent color, matte texture, fine grain`

### 6.5 概念空镜/无人脸（Mode C/抽象，纯氛围）
```
（无人脸，R7 面部红线不适用，但仍给可执行光）
光：体积光束（薄雾/烟 + 后方硬逆光 6500K 出丁达尔）
色彩：母题色 + 全片色彩弧线当前段色
运动：缓慢 crane/push，匀速，给起幅落幅
质感：粒子/光线/材质微距，细微颗粒
```
英文：`volumetric light beams (haze + hard 6500K backlight), motif color + current arc color, slow uniform crane, particle/texture macro, fine grain`

### 6.6 歌词板背景（Mode L，低信息量不抢字）
```
背景：单色/渐变色块 或 虚化光斑 bokeh，低饱和
光：均匀柔光铺底（背景不需戏剧光，避免抢文字）
文字：高对比保可读（深底浅字 或 浅底深字）
运动：背景缓慢粒子/流体，文字按逐字时间戳浮现
```
英文：`solid/gradient color block or blurred bokeh background, low saturation, even soft fill, high-contrast readable text, slow particle motion, lyrics fade per word-timestamp`

---

## 七、运动与镜头参数化（防乱推乱摇、运动糊脸）

视频比图像更怕文学运镜。按 `model-prompts/seedance-2.md` §4.2：
- ✓ `中景平视，缓慢 dolly in 至近景，匀速，约 3s 完成`
- ✗ `镜头富有呼吸感地游走、充满电影张力` → 乱推乱摇，主体跑出画
- ✓ `延续首帧 45° 侧前柔光，运动全程面部受光均匀、五官清晰`
- ✗ `光影随情绪明灭变化` → 暗帧糊脸
- 一段 4~15s 只放**一个主要动作 + 轻微辅助**，别塞连续动作串；快速动作/手部特写最易畸变，改慢速或中景。

---

## 八、提示词自检（进生成前过一遍）
- [ ] 黑名单文学比喻 0 处？万金油词 0 处（命中已替换）？
- [ ] 每镜光影写了 方向+软硬+色温K+Key:Fill+介质？面部均匀保脸句在？
- [ ] 每镜运镜写了 景别+机位+焦段+运动+速度+起止？
- [ ] 色彩写的是具体色彩词（不是"暖色调"）？符合全片色彩弧线？
- [ ] 母题状态嵌进 prompt 了（Mode L 除外）？
- [ ] Style Anchor 后缀每镜都带、全片一致？
- [ ] 有角色的镜带了 `referencing character sheet [char_id]` + outfit 一致？
- [ ] 锚定槽位声明=实发（图片1=首帧、图片2=某角色，发送前按绑定重写）？
