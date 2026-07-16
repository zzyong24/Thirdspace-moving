---
name: 光的参数化写法（摄影机可执行）
category: visual-aesthetics
triggers: [光影, 打光, 布光, 主光, 辅光, 轮廓光, 逆光, 顺光, 侧光, 顶光, 底光, 伦勃朗, 分割光, 蝴蝶光, 环形光, 软光, 硬光, 色温, 高光, 阴影, 明暗, 对比, 高调, 低调, 明暗对照, 氛围, 高级感, 电影感, 神秘, 戏剧, 治愈, 赛博, 霓虹, 烛光, 屏幕光, 路灯, 黄金时刻, 蓝色时刻, 体积光, 丁达尔, 镜头光晕, 星芒, 拉丝光, 湿地反射, 产品棚拍, lighting, key light, fill light, rim light, backlight, chiaroscuro, high key, low key, volumetric, lens flare, anamorphic, god rays, 黑脸, 脸黑, 阴阳脸, 五官不清, 受光不均]
priority: 90
applies_to: ['all']
---

# 光的参数化写法

## TL;DR（结论先行，3 句话）

1. 本文件把"光"翻译成摄影机能执行的五个物理参数：**方向 + 软硬 + 色温K + 对比比例(Key:Fill) + 介质**——任何一句光的描述都必须能落到这五项上，否则就是文学比喻，重写。
2. 凡是会让人脸出现"半黑/五官割裂/阴阳脸"的高对比布光（分割光、强侧光、硬逆光），必须同时配齐**暗侧保细节 + 辅光比例上限 + 轮廓光把脸捞回**三件套（防错），缺一件就会毁脸；而要把图从"对"变"美"，要从**主动氛围放大器 + 强氛围配方库**里主动加 2-3 个物理细节（增美）——防错和增美是两套，都要做。
3. 触发场景：用户要"打光好看一点""电影感""氛围光""逆光剪影""赛博霓虹""伦勃朗光""主角脸太黑"，或任何生图/生视频 prompt 里需要写光的环节。

## 何时加载

- 写图像/视频 prompt 时要描述照明
- 用户抱怨"脸黑了/五官看不清/阴阳脸/光不对/太平淡/没氛围/不够电影感"
- 需要把一句"打光高级一点""来个赛博感/黄金时刻"翻译成可执行参数
- 多镜头项目要锁定全片统一的灯光基调

## 这套知识落在哪个工具上（防悬空）

- **图像生成**：本文件的 prompt 写法由 `image` sub-agent 在调 `generate_image`（模型 `gemini-2.5-flash-image` / `gpt_image_2`）时整段写进英文 prompt。光影是 prompt 的 Lighting 段。
- **视频生成**：`video` sub-agent 调 `generate_video`（模型 `seedance_2` 或 `kling_3_silent`）时，把"延续首帧布光 + 运动全程面部均匀"的光照保持句写进 prompt（见 `model-prompts/seedance-2.md` §4.2）。**视频不重新布光，是延续首帧的光**——所以光的设计在出首帧那一步（图像）就要定死。
- **节点落地**：出图/出视频的产物由对应 sub-agent 自动登记画布节点，**本文件不直接碰 `canvas_create_node`**（那是 `canvas` sub-agent 的活，且生成产物已自动建节点，重复写会克隆）。
- **△ 不写假能力**：本文件不出现"调光工具/打光 API/灯光节点编辑"这类啊机没有的工具。啊机改光=改 prompt 出图，两条真路按性质选：**只改某局部光 / 加一道轮廓光 / 把某块死黑提亮而保住其余画面** → `edit_image(原图, prompt, model 默 flux_kontext_pro)` 局部精准（付费经确认闸）；**改整体布光基调 / 换光位换氛围** → 把成品图当参考图重出 `generate_image`。所有"打光"=写进 prompt 的语言描述，不是后期灯光台。

> **△ Agent 复制纪律**：本文件标 `☆☆ 整段粘贴` 的代码块是给 agent 直接粘贴进 `generate_image` prompt 的 Lighting 段用的整段英文——只挑句中关键词混搭 = 翻车，必须**整段粘贴**。当前覆盖：强逆光（§逆光做美 8 项）/ 赛博霓虹（§人造光源·霓虹）/ 产品棚拍背景光 / 6 套强氛围配方。命中这些场景 → 必走对应 block 整段粘贴。

## △ 红线（高频翻车点）

**最高频翻车点**：用户说"电影感夜景街道"，agent 只写 `cinematic night street` 模型出来一张平铺直叙的夜景照——缺光的方向、缺氛围介质、缺对比层级，"电影感"完全丢失。

| 写法 | 性质 | 后果 |
|---|---|---|
| × `cinematic lighting` | 只有情绪词 | 模型给最大众平铺光 |
| × `neon-lit cyberpunk street` | 只有场景词 | 平面贴几个霓虹灯，无湿地反射 / 无 anamorphic flare |
| × `golden hour portrait` | 时段对但无光特征 | 模型给暖色调但没长阴影 / 无 rim light |
| × `dramatic lighting` 但没指定方向 | 性质对但方向缺 | 模型选默认顶光，戏剧感打折 |
| ✓ `night street, low-key chiaroscuro, single warm sodium street lamp from frame-right, long hard shadows stretching left, mist diffusing distant lights, teal-orange color grade, anamorphic horizontal lens flare` | 方向 + 性质 + 色温 + 氛围 + 物理 | 真电影感 |
| ✓ `golden hour portrait, low warm sun from camera-left 30 degrees, long soft shadow cast right, golden rim light on hair edge, slight atmospheric haze` | 同上 | 真黄金时刻 |

## 核心规则

### R0 一句光必须落到五参数（最高铁律）

任何光的描述，落地前自检能不能填满下面这张表。填不满的词（"高级的光""有呼吸感的光""把脸切成明暗两半""阴影有性格"）一律删掉重写。

| 参数 | 可执行取值（举例） | 禁止写法（文学比喻） |
|---|---|---|
| 方向 | 正面顺光 / 45°前侧 / 90°正侧 / 135°后侧 / 正逆光 / 顶光 / 底光 | "从灵魂深处打来的光" |
| 软硬 | 大柔光箱(柔) / 裸灯硬光(硬) / 阴天散射(极柔) / 正午直射(极硬) | "温柔的光""凌厉的光" |
| 色温K | 3200K暖钨丝 / 4300K黄昏 / 5600K日光 / 6500K阴天蓝 / 7500K正蓝 | "温暖的色调" |
| 对比 Key:Fill | 1:1平光 / 2:1低反差 / 4:1标准 / 8:1强戏剧 ；命名层=high-key/low-key/chiaroscuro | "明暗对比强烈有张力" |
| 介质 | 空气清透 / 薄雾丁达尔 / 烟雾体积光 / 雨幕 / 玻璃漫射 / 镜头光晕 / bokeh光斑 | "朦胧的氛围感" |

✓ 正例："45°前侧主光，1.2米柔光箱柔化，5600K，Key:Fill=3:1，空气微尘可见体积光。"
✗ 反例："给她打一束很有故事感的光，明暗交错很有味道。"——零参数，摄影机无法执行。

> **介质项任何场景都不豁免**：哪怕清淡商业产品也要给一点 `subtle haze`。模型默认会把氛围拉回"安全平淡"，所以介质这一项是顶住平淡的硬底线。

### R0.5 氛围强度默认拉到"中-强"（agent 行为铁律 △ 新增）

模型默认行为是"拉回安全保守审美"——你写得普通它就给你更普通。所以 agent 必须**主动多写 2-3 个氛围细节顶住，宁多勿少**。按场景定密度：

| 强度 | 何时用 | 配方密度 |
|---|---|---|
| **弱** | 商业产品白底图 / 证件照 / 极简平面 | 五参数基础 + 1 介质足够 |
| **中**（默认）| 通用人像 / 场景 / 自媒体 / 海报 | 五参数 + 1-2 介质 + 1 物理放大（如 rim light / contact shadow）|
| **强**（用户含"电影感/氛围感/高级/神秘/戏剧/赛博/史诗/治愈/黄金时刻"等词）| 必走 | 五参数 + 2-3 介质 + 2-3 物理放大 + **必查下方"强氛围放大器配方库"对应配方** |

### R1 方向决定五官立体度，禁顶光/底光打正脸

- **正面顺光（0°）**：五官最平、最安全、最不出错，皮肤瑕疵也最暴露。证件照、电商正脸、需要绝对清晰时用。
- **前侧 30–45°（最常用）**：鼻子投出短而自然的影，立体感够、五官全清晰。**人像默认从这里起步。**
- **正侧 90°**：半边脸进阴影，立体但风险高——必须配辅光（见 R4）。
- **顶光（正上方）**：眼窝、鼻底、下巴下方出黑影（"骷髅影"），✗ 几乎不用于正脸。
- **底光（下方往上）**：恐怖片专用，正常人像 ✗ 禁用。
- **正逆光（180°）**：脸正面全黑只剩轮廓，做剪影可以；要看清脸必须补正面辅光或反光板（见 R6）。
- **轮廓光（rim/后方）**：头发肩缘勾金边、分离主体与背景，是"高级感/电影感"的常用放大器（不是主光，配主光用）。

✓ 正例："前侧 40° 主光定五官，正侧再加一支描发光分离头发与背景。"
✗ 反例："顶光直打脸做神圣感"——眼睛变黑洞，毁脸。

**方向速查（含英文 prompt 词，给 `generate_image` 直接用）**：

| 方向 | 视觉特征 | 适用 | prompt 关键词 |
|---|---|---|---|
| 逆光 Backlight △ | 主体剪影 / 边缘金边 / 易剪影化 | 黄金时刻人像 / 演唱会 / 神圣感 | `backlight from sun, golden rim light on hair edge, lens flare, atmospheric haze, dust particles in light beam` |
| 侧光 Side | 立体感强 / 揭示材质纹理 | 静物 / 雕塑 / 风景 / 戏剧人像 | `side lighting from camera-left, raking light revealing texture, subtle fill on shadow side` |
| 45° 主光 Key | 标准人像 / 立体自然 | 通用人像 / 产品 | `45-degree key light from camera-left, soft fill from right, balanced exposure` |
| 顶光 Top | 短阴影 / 严肃 / 审讯感 | 噩梦感 / 不安 / 正午街拍 | `harsh overhead light, short hard shadow under chin, oppressive atmosphere` |
| 底光 Underlight | 反常 / 恐怖 / 不自然 | 恐怖片 / 篝火 / 反派 | `underlight from below, unnatural upward shadows, horror lighting` |
| 顺光 Front Flat | 平淡 / 商业证件感 | 证件照 / 简单商品 | `flat front lighting, even illumination, minimal shadow` |
| 轮廓光 Rim | 头发 / 肩缘亮线 / 分离主体 | 高级感 / 电影感 / 主体分离 | `strong rim light from behind, hair light separating subject from dark background` |

### R2 软硬 = 阴影边缘的虚实，由"光源相对脸的大小"决定

- 光源相对被摄体**越大越柔**（柔光箱越大、离脸越近、阴天云层越厚 → 影子边缘越虚、过渡越长）。
- 光源相对被摄体**越小越硬**（裸灯、远处点光源、正午太阳 → 影子边缘越锐、明暗一刀切）。
- **人脸默认偏柔**：柔光让皮肤过渡均匀、瑕疵弱化。硬光只在要质感肌理/硬汉/悬疑时用，且必须配足辅光防割裂。

✓ 正例："1.5米八角柔光箱贴近到 0.8 米，影子边缘柔、肤色过渡均匀。"
✗ 反例："裸灯硬光怼脸"做日常人像——法令纹、痘印、明暗线全部炸出来。

### R3 色温K 必须给数字 + 给动机

- 写色温只写感觉（"暖一点"）不行，给开尔文数：暖 3200K / 中性日光 5600K / 冷 6500–7500K。
- **同一画面里不同色温的光必须有动机光来源**：暖光来自台灯/烛火/夕阳，冷光来自窗外天光/月光/屏幕。冷暖对撞要说清谁是谁。
- **混合色温必须显式声明"对比"**，否则模型会自动校正色温把对比抹平：`warm tungsten interior 3000K + cool daylight from window 5500K, color temperature contrast emphasized`。
- 肤色基准：人脸在 4800–5600K 下最接近自然血色。低于 3000K 偏橘、皮肤显脏；高于 7000K 偏青、皮肤显病态——除非刻意。（肤色 undertone 的细化在 `color.md` §肤色专章。）

✓ 正例："主光 3400K 模拟室内钨丝暖光照脸，窗外 6500K 冷天光作背景辅光，冷暖分区清晰。"
✗ 反例："整体打个暖色调"——没数字、没动机，模型乱给。

### R4 对比比例 Key:Fill —— 这是"脸会不会黑"的总开关

主光(Key)和辅光(Fill)的亮度比，直接决定暗侧有多暗：

| Key:Fill | 命名层 | 暗侧表现 | 适用 | 毁脸风险 |
|---|---|---|---|---|
| 1:1 | — | 几乎无阴影，全亮 | 美妆、电商、证件 | 无（但平） |
| 2:1 | high-key 高调 | 暗侧微沉，五官全清 | 通用人像 / 清新 / 北欧 | 无 |
| 4:1 | balanced 中对比 | 暗侧明显但有细节 | 标准电影感 / 商业 | 低（需保细节） |
| 8:1 | low-key 低调 | 暗侧很深、接近黑 | 强戏剧、悬疑、奢华 | **高，必读 R5** |
| 16:1+ | chiaroscuro 明暗对照 | 暗侧死黑、半脸消失 | 剪影/极端风格 | **极高，正脸禁用** |

**默认安全区：人像 2:1 到 4:1。** 想要"电影感戏剧光"也不要一上来冲 8:1，先 4:1 看效果。

> **量化(Key:Fill 数字) + 命名(high-key/low-key/chiaroscuro) 两套都给齐**。数字给摄影执行精度，命名给模型大众记忆锚点（chiaroscuro 直接让模型联想卡拉瓦乔式大黑小亮）。两者一起写，模型理解最准。

✓ 正例："Key:Fill=3:1，暗侧压下去但鼻翼、嘴角、暗侧眼睛仍可辨。"
✗ 反例："强烈明暗对比，半边脸隐入黑暗"——这是毁脸的标准句式，落地必爆阴阳脸。

### R5 分割光怎么用对 = 根治毁脸三件套（本文件核心反超点 ☆）

分割光（split light，光从正侧 90° 来，把脸分成受光/背光两半）是最容易毁脸的布光。要用对，**必须同时满足三条，缺一即重写**：

1. **暗侧保细节（不许死黑）**：暗侧的辅光/环境光不能为 0。给暗侧一支远距离弱辅光或反光板，让暗侧曝光比受光侧低但**鼻翼、嘴角、暗侧那只眼睛仍能看清**。落到参数：暗侧相对受光侧 **不低于 1/6 亮度（Key:Fill ≤ 6:1）**。
2. **辅光比例封顶**：分割光的 Key:Fill **上限锁 4:1（戏剧场景最多放到 6:1）**，绝不允许"另一半隐入黑暗"。比例一过线，脸就割裂成两块、五官在暗侧丢失。
3. **轮廓光把脸捞回（描边分离）**：在暗侧一侧的后方加一支**轮廓光/边缘光（rim/kicker）**，色温可与主光一致或略冷，沿暗侧脸的轮廓勾一条亮边，把暗侧的脸从背景里"捞"出来——这条亮边是防止半张脸糊进黑背景的关键。

> 一句话记法：**分割光 = 主光定一半 + 辅光救另一半(≤4:1) + 轮廓光勾暗侧边。** 三支灯齐了才准用分割光。

✓ 正例（用对了）："90°正侧主光 4300K 柔化；暗侧 1/5 亮度弱辅光保细节(Key:Fill=4:1)；暗侧后方加 5000K 轮廓光勾出脸的边缘，暗侧那只眼和嘴角仍清晰可辨，五官完整不割裂。"
✗ 反例（毁脸）："分割光把脸切成明暗两半，一半亮一半隐入黑暗，制造神秘感。"——没辅光、没轮廓光、暗侧死黑，必出阴阳脸。

> **这是啊机明显胜过 MiniMax 的一处**：MiniMax 把分割光当一种风格，啊机把它当"最易毁脸的高危布光"专门给了 Key:Fill 数字上限 + 暗侧轮廓光救脸 + R7 三条体检兜底。保留。

### R6 轮廓光/逆光：剪影、看清脸、做美——三套写法别混

- **要剪影**：正逆光 + 正面不补光，脸成纯黑剪影，只保轮廓——故意的，写明 `silhouette, no front fill`。
- **要逆光氛围但看清脸**：后方逆光做发丝光/空气体积光，**正面必须补一支主光或反光板**让脸正常曝光，否则脸黑。
- **要把逆光做美（电影梦幻感）**：见下方 §逆光做美 8 项——这是从"不黑脸"再进一步到"美"。
- 逆光遇雾/烟/尘 → 出体积光（丁达尔），写"薄雾 + 后方硬逆光出体积光束"。

✓ 正例："后方 6500K 硬逆光勾发丝光 + 正面 5200K 柔主光 Key:Fill=2.5:1 保证脸清晰。"
✗ 反例："逆光很美"——不说正面补不补、不给 8 项，模型大概率给你一张黑脸或平淡剪影。

### R7 面部受光均匀性硬底线（毁脸总闸 ☆ 反超点）

无论用什么布光、加多少氛围放大器，落地前过这三条体检，任一不过就调参重写：

- [ ] 暗侧那只眼睛能看清吗？（看不清 → 加暗侧辅光或降 Key:Fill）
- [ ] 明暗分界线是否正好压在五官上把脸劈开？（是 → 移动主光方向，让分界线避开眼鼻）
- [ ] 整张脸的肤色过渡连续吗，有没有一块突然死黑？（有死黑块 → 加辅光/轮廓光把那块捞回）

> **这三条体检用 `read_media` 客观跑，别只靠肉眼**：出图后调 `read_media(图, focus="暗侧那只眼睛能否看清、脸上有没有一块死黑、明暗分界有没有压在五官上")`，让视觉模型直接回答，比人工扫一眼更稳。判定脸黑/割裂后若只需局部提亮暗侧 / 补一道轮廓光、其余满意 → 用 `edit_image(原图, prompt="lift the shadow side of the face so the dark-side eye and features are clearly visible, keep everything else unchanged")` 局部救，不必整图重出（不扣无关区域、保住已满意的氛围）。

> 底线一句话：**主光定方向、辅光定下限、轮廓光定分离**——人脸任何时候都要五官清晰、受光均匀、不割裂。戏剧感靠对比比例(R4)在安全区内调，绝不靠"把半张脸扔进黑暗"。**氛围放大器（下方）只能往画面加美，绝不能突破 R7 让脸变黑。**

---

## ★ 增美层：把"对的"图变"美的"图

> R0-R7 是"防错"（保证脸不黑、物理不穿帮）。下面这一整层是"增美"——MiniMax 最强的部分，啊机原来基本空着，现补齐。**增美永远服从 R7 防错底线。**

### 物理自洽 checklist（出图前自查，防穿帮）

| 检查项 | 通过标准 | 不通过示例 |
|---|---|---|
| **阴影方向一致** | 同帧所有物体阴影朝同一方向（除非显式多光源）| A 物阴影朝右、B 物阴影朝下 → × |
| **软硬匹配光质** | 硬光→硬阴影边缘锐利；软光→阴影边缘羽化 | 写 `soft light` 但阴影边缘锐利 → × |
| **接触阴影（防悬浮）** | 物体与地面接触处有更深的小段阴影 | 物体"漂浮"在地面 → ×（最常见悬浮感来源）|
| **高光符合材质** | 金属锐利反光+反映环境；玻璃边缘高光+反射；皮肤 SSS | 哑光木头出现金属高光 → × |
| **反射对应环境** | 反射内容必须是周围可见环境 | 海边场景金属反射出森林 → × |
| **物理矛盾词不混用** | 暖色×6500K冷白 / soft×harsh shadow / golden hour×顶光 不共存 | `warm soft golden hour overhead harsh` → × |

prompt 加强词：`accurate shadow direction`, `contact shadow under object`, `ambient occlusion`, `physically correct lighting`, `reflection matches environment context`。

> 与啊机 R7 的分工：R7 管"人脸防毁"，本表管"全画面防穿帮"。两张表都过。

### 主动氛围放大器（10 项，强氛围必选 2-3 项 ☆）

物理 checklist 防错，这层是加强。**强氛围场景必须从下表选 2-3 项主动写进 prompt**——这是把"对的"变"美的"的关键：

| 物理效应 | 视觉特征 | 适用 | prompt 关键词 |
|---|---|---|---|
| **星芒光源** | 强光源呈 6-12 道光线放射 | 太阳直射 / 街灯 / 强 LED | `sun rendered as 8-point star burst with radiating rays` |
| **轻微色散** | 强光边缘红/青分离色边 | 逆光 / 镜头光晕 / 复古 | `subtle chromatic aberration with red-cyan fringing on flare edges` |
| **前景过曝** | 主体亮部有意推高保亮 | 逆光 / 高调 / 梦幻 | `mild front overexposure keeping subject bright, lifted highlights on face` |
| **后景轮廓化** | 背景压暗或轻微剪影化 | 逆光 / 戏剧 / 突出主体 | `background slightly silhouetted, darker background pushing subject forward` |
| **弥散晕染** | 强光边缘"渗出"到周围 | 雨夜 / 雾夜 / 霓虹 / 城市夜景 | `dense neon glow bleeding into mist, soft diffused halos around light sources` |
| **拉丝光效（anamorphic）** | 强光横向拉出长条蓝光痕 | 赛博 / 科幻 / 夜店 / 高级电影 | `prominent anamorphic horizontal blue lens streaks smearing across frame` |
| **可见光路（god rays）** | 光穿过介质的体积感路径 | 教堂 / 树林 / 窗光 / 舞台烟雾 | `visible volumetric light shaft, god rays cutting through atmosphere` |
| **金边轮廓** | 主体边缘被强光勾出发光线 | 逆光人像 / 高级电影 / 神圣感 | `strong rim glow on subject edges, hair strands as glowing threads` |
| **介质粒子可见** | 灰尘/雪/雨/花粉在光中飞舞 | 暖光丁达尔 / 雪夜 / 仪式感 | `dust particles dancing in light beam, suspended particles illuminated` |
| **湿地深反射** | 水面如镜的强对比反射 | 雨夜 / 都市夜景 / 赛博 | `deep glossy wet pavement reflection, mirror-like rain-slicked street reflecting neon` |

**铁律**：强氛围 prompt 至少含 2 项。如"逆光人像"必含：星芒+镜头光晕+色散+前景过曝+金边+介质粒子 中的 4 项。

### 逆光做美 8 项（强绑定，缺一不算"真逆光" ☆☆）

**任何含 `逆光 / backlight / 背光 / 黄金时刻人像 / 演唱会 / 神圣感 / silhouette / sun behind subject` 的场景**——单写 `backlight` 模型 100% 给平淡剪影。**必须强绑定下列 8 项**，缺 1 项都不算"真逆光"（且做美时仍守 R6/R7：前景过曝项就是把脸保亮，别让逆光把脸做黑）：

| # | 必含项 | prompt 关键词 |
|---|---|---|
| ① | 太阳/强光源入画 | `sun visible in upper-left frame / strong light source behind subject` |
| ② | 星芒光源 | `sun rendered as bright white 8-point star burst with radiating rays` |
| ③ | 多层镜头光晕 | `multiple lens flare halos cascading down from sun, polygonal aperture flares, halation bloom` |
| ④ | 轻微色散 | `subtle chromatic aberration with red-cyan fringing on flare edges` |
| ⑤ | 前景轻微过曝（主体保亮，=守 R7）| `mild front overexposure keeping subject's face and skin bright and luminous, lifted highlights` |
| ⑥ | 金边轮廓+头发亮丝 | `intense golden rim glow on subject edges, hair strands catching backlight as glowing translucent threads` |
| ⑦ | 后景轻微剪影化 | `background slightly silhouetted into warm haze, distant scenery darker than subject` |
| ⑧ | 介质粒子可见（丁达尔光路）| `visible Tyndall light shaft, dust particles dancing in sunbeam, air haze catching light` |

**为什么 8 项必须齐**：缺 ②③→平面剪影无电影感；缺 ⑤⑥→主体黑成轮廓没人脸（=毁脸）；缺 ④⑧→失"梦幻空气感"；缺 ①→模型分不清"逆光"和"背景偏暗"。**整套是物理因果链，不是装饰清单。**

**☆☆ 整段粘贴 — agent 把下面整段英文逐字粘进 `generate_image` 的 Lighting 段，禁止只挑 1-2 项**：

```
strong backlight with sun visible in upper-left frame as bright white 8-point star burst, multiple polygonal lens flare halos cascading down from sun, subtle red-cyan chromatic aberration on flare edges, mild front overexposure keeping subject's face and skin bright and luminous, intense golden rim glow on subject's edges with hair strands lit as glowing translucent threads, background slightly silhouetted into warm hazy gradient with distant scenery darker than subject, visible atmospheric haze and dust particles catching sunlight, dreamy magic hour aesthetic
```

可改太阳方位（upper-left / upper-right / behind-head）与色温（golden / cool morning），但 8 项物理元素一项不漏。摘录 = 翻车。

### 经典人像布光范式（5 种命名 + Key:Fill 数字 ☆ 反超点）

| 布光名 | 光源位置 | 视觉特征 | Key:Fill | 适用 | prompt 关键词 |
|---|---|---|---|---|---|
| 伦勃朗 Rembrandt | 主光 45° 斜上 | 暗侧颊出倒三角亮区 | 4:1（暗侧留三角光斑保细节）| 沉郁/艺术/绘画感 | `Rembrandt lighting, triangular cheek light, classical painterly portrait` |
| 蝴蝶光 Butterfly | 正上略前 | 鼻下蝶状阴影 | 3:1 | 美感/时尚/女性肖像 | `butterfly lighting, paramount lighting, fashion portrait` |
| 分割光 Split | 正侧 90° | 半亮半暗（**必读 R5**）| ≤4:1 + 暗侧轮廓光 | 神秘/冲突/戏剧 | `split lighting, half-shadow face, dramatic chiaroscuro` |
| 轮廓光 Rim | 主体背后 | 发肩金边、脸偏暗 | 配主光 | 高级感/电影感/分离 | `rim light, edge light, hair light from behind` |
| 环形光 Loop | 正前略上 | 鼻下环形小阴影 | 2.5:1 | 时尚/美妆/证件感 | `loop lighting` |

> 啊机的反超点：**多给了 Key:Fill 具体数字 + 分割光直接绑 R5 防毁脸**。这些是人像术语，**禁止误用到产品图**——产品图用"45°侧光+长阴影"这类描述。

### 自然时段（4 时段表）

| 时刻 | 色温 | 阴影 | 氛围 | prompt 关键词 |
|---|---|---|---|---|
| 黄金时刻 Golden Hour | 2800-3500K 暖橙 | 长柔 | 浪漫/温暖/希望 | `golden hour, warm low sun, long soft horizontal shadows, golden glow` |
| 蓝色时刻 Blue Hour | 8000K+ 冷蓝紫 | 几乎无 | 静谧/神秘/都市/忧伤 | `blue hour, twilight, deep cobalt sky, warm city lights beginning to glow` |
| 正午 Noon | 5500K 中性 | 短而硬 | 真实/强烈/暴露 | `harsh noon sunlight, top-down, short hard shadow, high contrast` |
| 阴天 Overcast | 6000K 偏冷中性 | 几乎无 | 平静/文艺/北欧 | `overcast diffused light, soft ambient, no direct sun` |

**翻车提示**：写 `golden hour` 但模型给竖直阴影 → 物理矛盾，必须强调 `low sun angle, long horizontal shadow`。

### 人造光源（霓虹/烛光/屏幕光/路灯 ☆ 原啊机 lighting 空着，补齐）

#### 霓虹 / Neon（赛博朋克 / 都市夜景关键 △）

**☆ 赛博 / 霓虹场景统一锚点 = Blade Runner 2049**：任何含 `霓虹 / 赛博 / cyberpunk / neon / 雨夜霓虹 / 都市夜景` 的 prompt——**必须**在末尾点名 `Blade Runner 2049 aesthetic`，让模型自取经典电影记忆。**配色侧同时点名**（见 `color.md` §赛博）——色彩+灯光双锚才压得住模型默认的"廉价霓虹塑料感"。

只写 `neon lights` = 平面贴几个霓虹灯。"赛博朋克电影感"**必含 7 项**（强氛围≥5 项，弱氛围≥3 项）：

| 要素 | prompt 关键词 |
|---|---|
| ① 色彩泼洒（地面/墙/皮肤）| `neon light spilling on wet surfaces and character's skin` |
| ② anamorphic 拉丝 ☆核心 | `prominent anamorphic horizontal blue lens streak smearing across frame` |
| ③ 湿地深反射（非浅倒影）| `deep glossy wet pavement reflection, mirror-like rain-slicked street reflecting neon` |
| ④ teal-orange 环境吸收 | `teal and orange color grading, cyberpunk color palette` |
| ⑤ 大气感+弥散晕染 | `dense atmospheric mist, neon glow bleeding into thick mist creating soft halos` |
| ⑥ 人物轮廓金边 | `rim light on figure silhouette outlining the subject` |
| ⑦ 远景灯光晕成大光斑 | `distant lights diffused into large bokeh halos by atmospheric density` |

**☆☆ 整段粘贴**：

```
saturated neon signs in magenta-pink and electric cyan dominating the scene, prominent anamorphic horizontal blue lens streaks smearing across frame, dense atmospheric mist with neon glow bleeding into thick mist creating large soft diffused color halos around every sign, deep glossy wet pavement reflecting neon like a dark mirror, neon light spilling on wet surfaces and character's skin, rim light on figure silhouette outlining the subject against backlight, distant lights diffused into large bokeh halos by mist density, extreme teal-orange cinematic color grade with one warm orange tungsten anchor 15-20% balancing the cyan-magenta, Blade Runner 2049 aesthetic
```

可改场景词（alley/rooftop/highway/巷子/天台）与 sign 文字，但 7 项视觉元素 + Blade Runner 2049 锚点全保留。摘录 = 翻车。

#### 烛光 / Candlelight
- 极暖 1800K-2200K、点光源、低位、闪烁感、衰减快（只照亮近处）。**关键**：远处必须暗淡。
- prompt：`candlelight glow, warm 1800K, intimate close-up illumination, dark surroundings, flickering soft falloff`

#### 屏幕光 / Screen Light
- 冷蓝白、局部照亮主体面部/手部、有色彩偏移。
- prompt：`screen glow on face, monitor light, cool blue cast, partial face illumination, dark room`

#### 路灯 / 钠灯 / 车灯
- 单一暖黄点光源（钠灯 2200K）、向下投影、地面圆形光斑。
- prompt：`street lamp pool of warm light, sodium vapor light, downward cone of illumination`

### 多光源混合（三点布光 + 混合色温 + 统一调性）

**三点布光**：主光(Key 决定明暗) + 辅光(Fill 补暗部) + 背景/轮廓光(分离主体)。`three-point lighting, key light from camera-left, soft fill from right, rim light from behind`。

**Key:Fill 比例**见 R4（啊机已量化，这里只补场景映射）：商业/通用人像 4:1~6:1；电影/戏剧/低调 8:1~16:1；高调/清新 2:1；极致剪影 no fill。

**主光偏侧角度必显式写**：默认写 `side light` 模型常给 0° 正面光。30° 立体弱、45° 标准、90° 强戏剧分割（→R5）。

**非人像（产品/静物/场景）**：用"主侧光 + 弱反向补光 + 顶光勾轮廓"替代人像术语：`primary 45-degree side key light from left, weak bounce fill from right (1/4 intensity), subtle top rim separating subject from background`。

### 产品棚拍：背景光层次默认必加（☆☆ 原啊机空着，补齐）

**任何 `产品 / 商品 / product / packshot / 棚拍 / studio shot / 静物棚拍` 命中**——纯白底+顶平光出"电商货架素材"，无氛围、看一眼忘。**默认必给背景一层光影氛围层次**（除非用户明确说"纯白底正面平光/抠图素材"）。核心配方=模仿"强光透窗打进背景墙"，背景不是白纸而是一面带光影故事的墙。

**必含 5 项**：

| # | 必含项 | prompt 关键词 |
|---|---|---|
| ① | 背景非纯色 | `softly lit textured wall backdrop instead of clinical white` |
| ② | 背景光形（光斑/窗影/投影）| `soft window light pouring onto background wall from upper-left, bright pool fading into shadow` |
| ③ | 背景明暗梯度 | `background gradient from bright top-left to deep shadow bottom-right` |
| ④ | 背景介质粒子 | `subtle atmospheric haze behind subject, faint dust particles catching backdrop light` |
| ⑤ | 主体与背景明度对位（三层）| `subject brighter than the shadow side of backdrop but darker than the lit backdrop zone — three luminance layers` |

**☆☆ 整段粘贴（产品棚拍默认配方）**：

```
single warm directional key light from upper-left at 30 degrees illuminating the product, soft window light spilling onto the textured wall backdrop behind creating a bright glowing pool fading into deep shadow on the right, visible Tyndall light shaft and faint dust particles catching the warm light across the background, subtle gradient on backdrop from warm 3200K bright zone to cool blue shadow zone, three clear luminance layers: lit backdrop zone (brightest) — product midground (medium-bright) — shadow backdrop (darkest), gentle ambient occlusion contact shadow under product anchoring it to surface, editorial product photography mood, not flat catalog lighting
```

**例外（豁免）**：用户明确说"纯白底 / clean white background / 电商抠图素材 / cutout-ready"时，按指令出纯白底正面平光。（与电商品类规范的"抠图主图"诉求一致——见 `workflows/ecommerce`。）

### 单色调必加对立点光源破单调（铁律 ☆ 原啊机未单列，补齐）

"全冷"或"全暖"画面**永远单调无张力**——真实优秀的"冷孤独/暖治愈"都自带反色锚点：

| 主色调 | 必加对立点光源 | 占比 | prompt 模板 |
|---|---|---|---|
| 冷孤独/都市夜 | 远处暖黄路灯 / 窗内 2800K 暖光 / 香烟头微光 / 屏幕红 LED | 暖占 5-10%（不超 15%）| `cool 6500K cyan-blue ambient dominating 85%, single distant warm 2800K sodium street lamp glowing as visual anchor, warm accent 10-15% breaking the monotony` |
| 暖治愈/黄昏 | 远处冷蓝阴影 / 衣褶冷色 / 窗外深蓝天 | 冷占 10-15% | `warm 3000K golden ambient, subtle cool blue accent in shadow areas and clothing folds, deep blue sky glimpse providing cool counterbalance` |
| 赛博青粉 | 暖橙作人物面部/暖灯招牌/餐车光源 | 暖橙占 15-25% | `dominant cyan-magenta neon, one warm orange tungsten window or food cart lamp anchoring warm side, characters' faces partially lit by warm spill` |

**铁律**：写"孤独冷调/温馨暖调"等单色调情绪时，**必须显式声明对立点光源位置 + 占比百分比**，否则模型默认全屏单色调出无趣纯色片。

### 对比度 4 类（命名 + 大师锚 ☆ 补齐命名体系）

啊机已有 Key:Fill 数字（R4），这里补"命名 + 大师锚点"让模型记忆更准：

| 对比类型 | 视觉特征 | 适用 | prompt 关键词 |
|---|---|---|---|
| 高对比 Chiaroscuro | 大面积深黑+小面积强亮 | 油画感/神秘/电影/高级 | `chiaroscuro, dramatic high contrast, deep shadows with bright highlights, Caravaggio-style lighting` |
| 中对比 Balanced | 暗亮都有细节、过渡丰富 | 真实/商业标准/产品 | `balanced contrast, retained shadow and highlight detail` |
| 低对比高调 High Key | 整体明亮/阴影柔/无死黑 | 清新/纯净/护肤/婴儿/北欧 | `high key lighting, bright airy, soft pale shadows` |
| 低调 Low Key | 整体暗/局部亮 | 奢华/神秘/复古/黑色电影 | `low key lighting, mostly dark with selective highlights, moody` |

**室内"陈质感"秘诀**：单一方向光（窗光/桌灯）打在主体 + 周围环境较暗 + 形成"光池焦点"：`single directional window light illuminating subject, surrounding room in soft shadow, pool of light effect, Vermeer-like interior lighting`。

### 光 × 空间景深联动（强氛围必修 ☆ 原啊机空着，补齐）

强氛围 ≠ 光本身强，而是光在**前中后景**不同分布制造的纵深。模型默认前中后景一样亮——必须显式声明：

| 空间层 | 必显式声明 |
|---|---|
| 前景 Foreground | 暗：`foreground in soft shadow, dark silhouetted foreground`；或亮：`foreground sharply lit in spotlight` |
| 中景 Midground（主体）| `subject in midground catching the main light, midground brightest plane` |
| 背景 Background | 雾化：`distant background fading into atmospheric haze`；过曝：`background overexposed glowing white, light blooming behind subject`；压暗：`background pushed into deep shadow` |

**景深 × 光 4 种经典组合**：

| 组合 | prompt 范式 |
|---|---|
| 前暗+中亮+后雾化（电影感三明治）| `dark foreground silhouette framing the scene, subject in midground catching warm key light, distant background fading into soft atmospheric haze` |
| 前明+中明+后过曝（梦幻高调/婚纱）| `bright overexposed background glowing white with sun bleeding through, midground subject softly lit, foreground catching gentle warm spill` |
| 前焦+中虚+后焦（玻璃感）| `sharp foreground object in focus, soft blurred midground, distant background reframed sharp through gap` |
| 前焦+中焦+后大光斑（夜景散景人像）| `subject in midground crisp, dramatic large bokeh light circles in background, shallow depth of field` |

**铁律**：写强氛围必声明 3 层中至少 2 层的光照差异——同强同亮永远扁平。（纵深的"构图侧"分配见 `composition.md`。）

---

## 强氛围放大器配方库（6 套整段菜谱 ☆☆ 原啊机只有人像布光，补场景级）

> 啊机原"常用布光配方"是**人像微观打脸级**（保留在下方），这 6 套是**整场氛围宏观级**——agent 写强氛围 prompt 先查这里，命中即整段粘贴进 `generate_image` 的 Lighting 段。

### 配方 1：暖光 + 丁达尔束光（治愈/温暖 ☆）
必含 6 项：暖侧/窗光 3000-3500K · 可见光路 · 介质密度 · 冷蓝阴影破单一 · 发丝/物体轮廓光 · 光池焦点构图。
```
warm directional window light entering at 30 degrees from camera-left, intense visible volumetric light shaft cutting diagonally through the room, dense dust particles dancing and shimmering in the warm light beam, shadow areas tinted with subtle cool blue ambient breaking warm monotony, strong golden rim light glowing on subject's hair edge and shoulder line, warm 3200K pool of light forming clear focus on midground subject, surrounding room in soft cool shadow, painterly chiaroscuro depth, cinematic atmosphere
```

### 配方 2：雨夜赛博强氛围（赛博/雨夜 ☆）
必含 8 项：霓虹青粉对比 · anamorphic 蓝拉丝 · 弥散晕染 · 湿地深反射 · teal-orange grade · 暖橙小片破青粉 · 主体轮廓金边 · 远景大光斑。
```
rain-soaked cyberpunk alley at night, dense atmospheric mist and light rain, saturated neon signs in magenta-pink and electric cyan dominating the scene, prominent anamorphic horizontal blue lens streaks smearing across frame, intense neon glow bleeding into thick mist creating large soft diffused color halos around every sign, deep glossy wet pavement reflecting neon signs like a dark mirror, one warm orange tungsten food cart lamp anchoring the warm side at 15-20% balance, character's face partially caught by warm orange spill, rim light on figure silhouette, distant city lights diffused into large bokeh halos by mist density, extreme teal-orange cinematic color grade, Blade Runner 2049 aesthetic
```

### 配方 3：孤独冷光 + 必含暖点缀（孤独/冷峻 ☆）
必含 5 项：6500K+ 冷蓝占 80-85% · 必含暖点（远灯/窗暖/屏幕/烟头）· 暖点占 5-15% · 暖点偏离主体 · low-key 倾向。
```
cold lonely night scene, predominantly cool 6500K cyan-blue ambient dominating 85% of frame, deep low-key contrast with selective lit areas, mostly dark composition, single distant warm 2800K sodium street lamp glowing in background as visual anchor, soft warm light spilling from one distant apartment window providing emotional counterpoint, warm accents occupying only 10-15% breaking cool monotony, clear separation between light pool and surrounding shadow, contemplative melancholic mood
```

### 配方 4：强逆光（详见上方 §逆光做美 8 项整段粘贴块，必含 8 项）

### 配方 5：戏剧光影反差（电影感/戏剧 ☆）
必含 5 项：low-key chiaroscuro 高对比 · 单一强方向主光 · 明暗清晰分界（不羽化）· 暗侧保细节但偏暗 · 介质让光路可见。**注意守 R7**：分界线避开五官、暗侧仍保细节。
```
low-key chiaroscuro cinematic lighting, single strong directional key light from camera-right at 70 degrees, dramatic clear shadow line splitting subject's face into bright and dark halves while keeping the dark side's eye and features still readable, shadow side retaining subtle texture detail but predominantly dark, visible volumetric light haze making the beam itself faintly visible, deep blacks in background, only small bright highlights on subject edge and key facial features, Caravaggio painterly contrast, Roger Deakins inspired
```

### 配方 6：金色时刻人像（黄金氛围 ☆）
必含 6 项：低角度暖太阳（30°以下）· 长水平阴影 · 金色边缘光 · 金色尘埃 · 远景暖雾 · 头发亮丝。
```
late golden hour portrait, low warm sun at 20 degrees from camera-right, extremely long horizontal soft shadows stretching across the ground, intense golden rim light wrapping subject's hair and shoulder edges with hair strands glowing as luminous threads, warm dust particles suspended and shimmering in the golden light, distant background fading into warm honey-colored haze, shallow depth of field with creamy bokeh, magic hour atmospheric depth, warm 2800K key light with cool 6500K subtle accent in deep shadow areas
```

## 常用布光配方（参数化速查 · 人像微观级 · 原创反超点保留）

| 配方 | 方向 | 软硬 | 色温 | Key:Fill | 适用 |
|---|---|---|---|---|---|
| 平光美颜 | 正面 0° | 极柔大柔光 | 5200K | 1:1 | 美妆/电商正脸 |
| 标准人像 | 前侧 40° | 柔光箱 | 5400K | 2.5:1 | 通用肖像 |
| 伦勃朗 | 前侧 45°偏高 | 柔光 | 4500K | 4:1（暗侧颧骨下留三角光斑保细节）| 古典电影感 |
| 蝴蝶光 | 正面偏高 15° | 柔光（鼻下蝶形短影）| 5000K | 3:1 | 美人光/时尚 |
| 分割光（用对版）| 正侧 90° | 柔光 | 4300K | ≤4:1 + 暗侧轮廓光 | 戏剧/悬疑（必读 R5）|
| 黄昏氛围 | 后侧 135° | 半硬 | 3200K暖 + 背景6500K冷 | 3:1 + 正面反光板 | 情绪戏 |
| 逆光发丝 | 后方逆光 + 前侧补 | 逆光硬/补光柔 | 逆6500K/补5200K | 2.5:1 | 唯美/MV |

> 这些数值是起步基准，最终按实际画面微调；改任何一项都要重过 R0 五参数表和 R7 体检。

## 氛围介质表（5 类，凡"氛围/高级/电影/神秘/治愈"必加 1-2 个）

| 介质 | 物理原理 | 适用 | prompt 关键词 |
|---|---|---|---|
| 雾/薄雾 | 水汽散射光线 | 森林/清晨/神秘 | `morning mist, atmospheric haze, fog diffusing light` |
| 光束/体积光 | 光穿尘埃雾的可见路径 | 教堂/森林透光/舞台 | `volumetric light beam, god rays, light shaft` |
| 丁达尔效应 | 超细粒子散射使光路可见 | 树林晨光/窗户尘埃/舞台烟 | `Tyndall effect, visible light rays through dust` |
| 镜头光晕/泛光 | 镜头吸收强光的视觉效果 | 逆光/霓虹/夜景电影 | `lens flare, bloom, halation, glow around light source` |
| 景深光斑 bokeh | 焦外散景 | 夜景人像/蜡烛人像 | `bokeh light circles, defocused background lights` |

## 语义 → 光影翻译表（核心查找表 16 行 ☆ 原啊机 lighting 侧空着，补齐）

agent 把"形容词 prompt"转成"光影 prompt"的查找表。**含 ☆ 标记的行 → 必走上方对应配方库整段粘贴**：

| 用户语义 | 色温 | 性质 | 方向 | 对比度 | 氛围介质 | 完整 prompt 范式 |
|---|---|---|---|---|---|---|
| 温暖/治愈 ☆ | 2800-3500K 暖橙 | 柔光+丁达尔 | 侧/45° | 中低 | 束光+介质粒子（配方1）| `warm soft window light with visible volumetric shaft, dust particles in beam, cool blue shadow accent breaking warm monotony` |
| 冷峻/孤独 ☆ | 6000K+ 冷白主导 | 漫射 | 顶/全向 | 中(low key)| 暖点缀（配方3）| `cool 6500K cyan-blue ambient dominant, single distant warm 2800K street lamp anchor, warm accent 10-15%` |
| 浪漫 | 1800-2200K 极暖 | 暖点光 | 低位 | 中高 | 散景光晕/烛火颗粒 | `candlelight glow, intimate warm pool of light, bokeh background, soft falloff` |
| 电影感/戏剧 ☆ | teal-orange 双色 | 混合 | 复杂 | 高 | chiaroscuro+介质（配方5）| `cinematic teal-orange grade, low-key chiaroscuro, single directional key light, clear shadow line, visible volumetric haze, anamorphic lens flare` |
| 奢华 | 3000K 暖金 | 主硬+侧软 | 戏剧侧光/顶 | 高(low key)| 金属反射/轮廓光 | `low key dramatic lighting, golden rim light, polished metal reflections, deep shadow, museum spotlight` |
| 清新 | 5500K 中性偏冷 | 漫射 | 多向均匀 | 低(high key)| 明亮通透/轻泛光 | `high key bright airy lighting, soft diffused, natural daylight, minimal shadow` |
| 科技/未来 | 7000K+ 冷蓝/紫青 | 硬光+LED | 多向 | 高 | 屏幕光/霓虹反射/几何光束 | `cool blue tech lighting, LED accent lights, sharp directional beams, holographic glow` |
| 复古/怀旧 | 3500K 暖褐 | 柔光 | 单向窗光 | 中(褪色)| 颗粒/轻 vignette | `vintage warm tungsten lighting, faded color, soft window light, film grain, slight vignette, 70s aesthetic` |
| 戏剧/张力 ☆ | 视场景 | 硬光 | 强侧/底光 | 极高 | 明暗分界+光路（配方5）| `dramatic chiaroscuro, strong single key light, clear shadow line, visible light haze, intense contrast` |
| 神秘/悬疑 | 偏冷/单色 | 硬光局部 | 后侧 | 高(low key)| 雾/剪影/体积光 | `mysterious low key lighting, single directional cool beam, fog, partial silhouette, volumetric light shaft` |
| 黄金时刻/暖人像 ☆ | 2800-3500K 极暖 | 低角度直射 | 后侧/低逆光 | 高(强反差)| 长阴影+金边+暖雾（配方6）| `late golden hour, low warm sun at 20°, extreme long horizontal shadow, intense golden rim glow on hair edges, warm dust particles, distant warm haze` |
| 强逆光 ☆ | 视太阳色温 | 直射逆光 | back | 极高 | 星芒+光晕+色散+过曝+金边（§逆光做美8项）| `strong backlight with sun visible, sun as 8-point star burst, lens flare cascade, chromatic aberration, mild front overexposure, golden rim, atmospheric haze` |
| 赛博朋克/雨夜 ☆ | 青粉+暖橙 | 霓虹混合 | 多方向 | 高 | anamorphic拉丝+弥散+湿地反射（配方2）| `cyberpunk rain night, magenta-cyan neon, anamorphic horizontal blue streaks, neon glow bleeding into mist, deep glossy wet pavement mirror reflection, warm orange anchor 15-20%, Blade Runner 2049 aesthetic` |
| 极简 | 5500K 中性 | 柔光 | 单一方向 | 中 | 干净/几何投影 | `minimalist single soft directional light, clean geometric shadow, neutral white, gallery lighting` |
| 节日/庆祝 | 暖混彩 | 多点光源 | 多向 | 中高 | 散景光晕/串灯 | `festive warm fairy lights, multiple colored bokeh, twinkling, celebratory glow` |

## 失败模式（Failure Patterns · 查错总表）

| 失败 | 表现 | 修法 |
|---|---|---|
| 悬浮物体 | 物体不"落在"地面 | 加 `contact shadow under object, ambient occlusion` |
| 塑料感物体 | 缺该材质对应高光 | 金属 `polished metal specular`、玻璃 `edge highlight+refraction`、皮肤 `subsurface scattering`（细节看 `materials.md`）|
| 平淡逆光 | 写 backlight 出来平 | 走 §逆光做美 8 项整段粘贴 |
| 平面霓虹 | 写 neon 出来贴片 | 走 §人造光源·霓虹 7 项整段粘贴 |
| 温暖却冷峻 | 色温与情绪不匹配 | 显式 K 值或时刻词锁定（"温暖"必出 2800-3500K）|
| 色温混乱 | 室内冷+窗外暖没说明 | 显式声明"对比逻辑"`color temperature contrast emphasized` |
| 阴影方向错乱 | 多主体阴影不一致 | 加 `accurate shadow direction, single light source` 或显式多光源 |
| 死黑无细节 | 暗部全黑无层次 | 加 `retained shadow detail` 或降对比 |
| 画面寡淡 | 没对比、扁平 | 显式选 chiaroscuro/low key/high key 之一 |
| 金属反射错 | 海边金属反射出森林 | 加 `reflection matches environment context` |
| 氛围太保守 ☆ | 模型拉回安全审美/差点意思 | agent 主动多写 2-3 个氛围细节（从 §主动氛围放大器抽）|
| 单色调单调 ☆ | "孤独冷调"出来纯蓝一片 | 显式对立点光源 + 占比（§单色调必加对立点光源）|
| 扁平无纵深 ☆ | 前中后景一样亮 | 显式 3 层光照差异（§光×空间景深联动）|
| 主次光混乱/平淡正面光 ☆ | 写 side light 出正面光/Key Fill 等亮 | 显式主光偏侧角度 + Key:Fill 比例（§三点布光）|
| 产品棚拍白底平淡 ☆ | packshot 出纯白货架素材 | 走 §产品棚拍背景光层次 5 项（除非用户要纯白底）|
| 逆光出平面剪影没人脸 ☆ | backlight 主体黑成剪影 | 走 §逆光做美 8 项强绑定 |
| 脸黑/五官割裂/阴阳脸 ☆反超点 | 高对比布光把脸劈开/暗侧死黑 | 过 R5 毁脸三件套 + R7 三条体检（啊机独有防错）|

## 与其它 reference 的关系

- **色温的"色彩层"含义**（整体偏色、色调情绪、调色、肤色 undertone）归 `color.md`；本文件只管"光源色温K作为照明物理参数"。两者交叉时：先在这里定光源色温，再去 color.md 定整体调色 + 肤色保护。赛博/霓虹是**色彩侧 + 灯光侧双锚**——两个文件都点名 Blade Runner 2049。
- **皮肤/材质在光下的质感**（毛孔、油光、SSS、玻璃焦散、金属反射）归 `materials.md`；本文件只定光的方向软硬，"光打在材质上长什么样"看 materials.md。材质×推荐光位的整合表也在 materials.md。
- **机位、景别、景深、纵深三层的构图分配**归 `composition.md`；本文件不管相机站哪，只管灯站哪。光×景深联动里"光怎么分"在本文，"景深三层怎么排"在 composition.md。
- **视频里光随镜头/时间变化**：seedance/kling 视频是"延续首帧布光"，光的设计在出首帧（图像）那步定死，视频 prompt 只写"光照保持"（见 `model-prompts/seedance-2.md` §4.2）。

## 留白（诚实标注，避免假装齐全）

- 可补：多人合影/群像的分区布光（前后排曝光一致）——目前 §三点布光给了单主体，群像分区待补。
- 可补：视频里光随时间变化（日转夜、灯光闪烁）的动态写法——当前视频侧只覆盖"延续首帧"，时变光照待 seedance 实测后归档到模型档。
- 待实测：不同图像模型（gemini-2.5-flash-image / gpt_image_2 / nano_banana_pro）对 `anamorphic / chromatic aberration / Tyndall` 等高级氛围词的响应差异——实测后归档到对应 `model-prompts/*.md`，本文先给统一英文词。
