---
name: 质感的可见物理写法（摄影机可执行）
category: visual-aesthetics
triggers: [质感, 材质, 皮肤, 毛孔, 肤质, 油光, 布料, 衣料, 面料, 金属, 拉丝, 木头, 陶瓷, 釉面, 塑料, 玻璃, 水晶, 冰块, 水珠, 凝水, 水, 液体, 反光, 反射, 折射, 透光, 半透明, 次表面散射, SSS, 焦散, 皮革, 头发, 食物, 多汁, 油亮, 拉丝, 酥脆, 蓬松, 鸡蛋, 牛油果, 巧克力, 奶油, 酱汁, 香水瓶, 化妆品瓶, 产品级玻璃, 颗粒, 噪点, 胶片感, 磨皮, 塑料感, 假, 不真实, 去AI感, 生活感, 不完美, 3D渲染感, materials, texture, skin, fabric, metal, glass, ice, wood, ceramic, leather, hair, liquid, wet, dewy, juicy, glistening, translucent, specular, refraction, caustic, grain, PBR, lived-in]
priority: 88
applies_to: ['all']
---

# 质感的可见物理写法

## TL;DR（结论先行，3 句话）

1. 本文件把"质感"翻译成摄影机/渲染器能执行的物理量：**表面粗糙度 + 高光行为 + 透光(次表面) + 纹理尺度 + 微瑕疵 + 多材质交界**——每一种材质都用"光打上去会怎样"来描述，不写"高级的质感""真实的肌理"这类空话。
2. 去掉"AI 塑料感/假"有两条路：**给回材质本该有的微观瑕疵**（毛孔/织纹/划痕/胶片颗粒——光滑无瑕疵恰恰是假的来源），和**删掉堆砌的质量词**（8K/masterpiece 越堆越塑料）；而要把材质做"高级"（产品级玻璃/食物诱人），要从专门的增强配方里加细节——去假和增美是两套。
3. 触发场景：用户嫌"太假/塑料感/磨皮过度/没质感/去AI味"，或写 prompt 要描述皮肤、衣服、金属、玻璃、食物、产品材质表面。

## 何时加载

- prompt 里要写皮肤、布料、金属、木头、玻璃、冰块、液体、食物、产品等材质
- 用户抱怨成图"假、塑料、磨皮过度、像渲染、AI 味重、像 Blender 样片"
- 要给画面加胶片颗粒/生活感/真实感，或要把产品材质做出高级感
- 产品图、人像特写、美食图、电商主图需要材质可信度

## 这套知识落在哪个工具上（防悬空）

- **图像生成**：本文件的写法由 `image` sub-agent 调 `generate_image`（模型 `gemini-2.5-flash-image` / `gpt_image_2` / `nano_banana_pro`）时写进英文 prompt 的材质段。**要在原图上微调材质两条路按性质选**：只动某物表面 / 修一处瑕 / 给某物加凝水露珠划痕 / 换一块材质而保住其余 → 优先 `edit_image(原图, prompt, model 默 flux_kontext_pro)` 局部精准（付费经确认闸）；要整图换材质风格基调 → 把成品图当参考图重出 `generate_image`。
- **改前/改后看真实质感 = `read_media(图[, focus="皮肤有没有塑料感/毛孔可见吗、玻璃有没有折射焦散、食物油光够不够"])`**：只读、不扣生成费、无确认卡，让视觉模型客观说出材质真实表现，别凭 prompt 写了就当成了。改前先 `read_media` 锁定"哪块假"，改完再 `read_media` 核对修没修对。
- **视频生成**：`video` sub-agent 调 `generate_video`（`seedance_2` / `kling_3_silent`）时，把"材质保持/质感延续首帧"写进 prompt；商业广告类视频的产品材质高光诉求映射本文件（见 `model-prompts/seedance-2.md` §4.7 广告品类）。
- **节点落地**：产物由对应 sub-agent 自动登记画布节点，**本文件不直接碰 `canvas_create_node`**（那是 `canvas` sub-agent 的活，产物已自动建节点）。
- **△ 不写假能力**：啊机没有"材质编辑器/PBR 节点/贴图替换工具"。改材质=改 prompt 出图：局部改（只动某物表面/修一处瑕/加凝水划痕、保住其余）走 `edit_image(原图, prompt)`，整图换材质基调走带参考图 `generate_image` 重出。本文件所有"材质描述"=写进 prompt 的语言，不是渲染器材质球。
- **真人脸/deepfake 类**：渠道侧不拦真人脸生成（用户决策），本文件不做"私库防护链"；皮肤材质写法（毛孔/SSS/不均）正常按 R1 走，真人一致性走 `reference_image_paths` 强绑（见 image agent 与 `koc/reference/deepfake-guard.md`），材质层只负责"皮肤长得真不真"。

## △ 红线（高频翻车点）

| 写法 | 后果 |
|---|---|
| × `glass of water with ice` | 玻璃像塑料杯、冰块像白色固体方块、无折射、无凝水 |
| × `juicy burger` | 面包像泡沫、肉饼平塑料、奶酪不拉丝、生菜假绿 |
| × `avocado toast with egg` | 牛油果×蛋液交界处一刀切硬边、蛋液无流动渗透感 |
| × `realistic apple on table` | 对称完美零瑕疵的"Blender 渲染苹果"，物理对但没生活感 |
| ✓ `chilled glass of water with ice cubes, condensation droplets beading down the surface, ice with internal fractures and tiny air bubbles, caustic light patterns dancing on the table beneath` | 折射+凝水+内部结构+焦散 |

**强制 4 项**（含具体材质的 prompt 必须四满足）：

1. **材质身份**：明写材质名 + 物理类别（光滑/粗糙、透明/不透明、硬质/软质、干燥/湿润）
2. **表面细节**：高光形态 + 微纹理（划痕、毛孔、纤维、气泡、颗粒）至少 1 项
3. **光与材质的相互作用**：根据材质属性给对应光学行为（透光 / 折射 / SSS / 焦散 / 反射环境）
4. **多材质交界**：≥2 材质相接时必描述交互（渗透 / 黏附 / 滴落 / 阴影投在另一材质上 / 反射对方）

## 核心规则

### R0 一种材质必须落到五个物理量（最高铁律）

任何质感描述，落地前能不能填满下表。填不满的（"高级感的材质""真实细腻的肌理""有生命力的质感"）删掉重写。

| 物理量 | 可执行取值 | 禁止写法 |
|---|---|---|
| 粗糙度 | 镜面光滑 / 微哑光 / 哑光 / 粗糙颗粒 | "高级的质感" |
| 高光行为 | 锐利点高光 / 柔散面高光 / 无高光全漫反射 | "有光泽感" |
| 透光(次表面) | 不透光 / 边缘透光 / 整体半透 | "通透感" |
| 纹理尺度 | 肉眼可见纹路 / 近看才见 / 微观无纹 | "细腻的纹理" |
| 微瑕疵 | 毛孔/划痕/织纹/磨损/颗粒（给具体）| "完美无瑕"(=假) |

> 强制 4 项里的"多材质交界"是 R0 五物理量的**补充强制项**：单材质用上面五量，≥2 材质相接必加交互描述（见 §三）。

✓ 正例："皮肤微哑光，T区柔散面高光，边缘耳廓有次表面透光，毛孔近看可见、分布不均。"
✗ 反例："给她一个非常有质感、很高级很真实的皮肤。"——零物理量。

### R1 皮肤：毛孔 + 不均 + 次表面散射 = 真，磨平 = 假

- **毛孔可见且分布不均**：鼻翼、脸颊毛孔大，额头细，下巴有细绒毛。✗ 全脸均匀光滑 = 塑料假人。
- **肤色不均匀**：脸颊偏红、鼻头微红、眼下略青、额头偏黄——一张脸不是一个颜色。（人种 undertone 配方见 `color.md` §肤色专章。）
- **次表面散射(SSS)**：光打薄皮处（耳廓、鼻翼、手指边缘）透出暖红，这是肉的透光，皮肤"活"的关键。
- **T区柔高光**：额头、鼻梁、下巴有一层柔散油光高光（不是锐利白点），是皮肤反光，不能磨没。
- **微瑕疵**：细纹、淡痘印、雀斑、汗毛——保留少量，画面立刻可信。

✓ 正例："写实皮肤：毛孔可见分布不均，脸颊微红鼻头泛红，耳廓鼻翼次表面透光，T区柔油光高光，保留淡雀斑细绒毛。"
✗ 反例："光滑无瑕完美肌肤"——直接召唤塑料假人/过度磨皮。

> 受光怎么打看 `lighting.md`；这里只管"皮肤本身长什么样"。脸黑/割裂是布光问题不是材质问题，别在这里救。皮肤推荐光位见下方 §四 光×材质表。

### R2 布料：织纹 + 褶皱 + 垂坠 + 该料的高光

| 布料 | 表面 | 高光 | 褶皱/垂坠 |
|---|---|---|---|
| 棉/麻 | 哑光、可见织纹 | 几乎无高光 | 硬褶、易皱 |
| 真丝/缎 | 光滑 | 流动的柔长高光带 | 软垂、贴体 |
| 羊毛/针织 | 毛绒哑光 | 无高光、边缘起毛 | 厚重、堆叠褶 |
| 皮革 | 微哑到亮 | 柔面高光、有纹理 | 硬挺、折痕白 |
| 牛仔 | 粗织哑光 | 无 | 硬褶、磨白边 |
| 雪纺/薄纱 | 半透 | 微透光 | 飘、多层叠 |

✓ 正例："真丝衬衫，光滑面，肩部与手肘有流动柔高光带，软垂贴体，自然软褶。"
✗ 反例："质感很好的高级衬衫"——模型不知道是棉是丝，褶皱高光全靠猜。

> 啊机布料分 6 类比 MiniMax（布料只 1 行）更细，保留为反超点。

### R3 金属：粗糙度决定一切，加指纹/划痕去假

- **镜面金属（抛光不锈钢/铬）**：清晰映出环境与高光，但**真实金属一定有指纹、灰尘、细划痕**——全镜面无瑕 = 假。
- **拉丝金属（铝/钛）**：沿拉丝方向拉长的条状高光（各向异性），哑光底。
- **哑光/做旧金属（黄铜/做旧铁）**：散射高光、氧化色斑、磨损露底色。
- **黄金/红铜**：暖色调反射，高光也带金色（不是纯白高光）。

✓ 正例："拉丝铝合金机身，沿水平拉丝方向的条状柔高光，边角有使用磨痕，表面少量指纹。"
✗ 反例："闪亮的金属，非常有质感"——大概率给你一坨完美塑料反光。

### R4 颗粒/噪点：胶片感与"去 AI 感"的总开关

- **胶片颗粒**：给"细微胶片颗粒(fine film grain)"，模拟 35mm/16mm 银盐颗粒。16mm 更粗更复古。
- **不是 JPEG 噪点**：胶片颗粒是有机、随亮度分布的；别写成"noisy/低画质"，那是劣化不是质感。
- **介质瑕疵增真实**：轻微镜头光晕(halation)、暗角(vignette)、色散——少量提升可信度，过量变脏。
- **去 AI 感组合拳**：胶片颗粒 + 保留皮肤瑕疵(R1) + 真实材质微瑕(R2/R3) + 选一种摄影介质（见 color.md 的介质项）+ 不完美细节（见 §六）。

✓ 正例："细微 35mm 胶片颗粒，轻微 halation，保留皮肤毛孔与布料织纹。"
✗ 反例："8K、超清、masterpiece、hyper-realistic"堆词——反而更塑料更 AI，删掉。

> **啊机反超点保留**："越堆质量词越假，删 8K/masterpiece" 这条比 MiniMax 直接——MiniMax 只在 NOT 黑名单里隐含，啊机单独点明。

### R5 透光材质：玻璃/液体/玉/蜡看"光怎么穿过去"

- **玻璃**：透光 + 边缘折射变形 + 表面反光高光 + 厚处偏绿/偏青。
- **水/液体**：透光 + 表面波纹折射 + 焦散光斑 + 液面高光（meniscus 凸起曲线）。
- **冰块**：玻璃属性 + 内部裂纹气泡 + 表面微融水膜 + 半透蓝青调。
- **玉/蜡/皮肤厚处**：半透，光进去散开再透出（强 SSS），边缘亮、中心暖。

✓ 正例："厚玻璃杯，边缘折射变形，杯壁高光锐利，厚底泛青绿。"
✗ 反例："晶莹剔透的玻璃"——"剔透"不是参数，给透光率/折射/反光三项。

> R5 是透明物的入门版；产品级（香水瓶/化妆品瓶）要再加 6 项增强，见下方 §二增强配方。

---

## ★ 做深层：从"够用"到"对得起高端商业图"

> 上面 R0-R5 是啊机原有的"防错够用"底盘（保留）。下面补 MiniMax 那一大半"做深/做美"的内容——这些原啊机空着或只散在一句。

### 一、材质物理属性速查（14 类材质表）

| 材质类别 | 关键光学行为 | 必须描述的细节 |
|---|---|---|
| 金属（光滑）| 锐利镜面反射 + 反映环境色 | 高光形状（条状/点状）、抛光程度、环境倒影 |
| 金属（拉丝/磨砂）| 各向异性反射、平行高光 | 拉丝纹理方向 + 弱散光 |
| 玻璃/水晶 | 折射 + 内部高光 + 边缘反射 + 焦散 | 厚度变化、内部气泡、桌面焦散光斑 |
| 冰块 | 玻璃属性 + 内部气泡 + 融化层 + 半透蓝调 | 内部裂纹 + 气泡星点 + 微薄水膜 + 桌面融水圈 |
| 水/液体 | 表面张力曲线 + 内部高光 + 容器折射 | 凸起液面 + 反光 + 容器边沿张力 |
| 陶瓷/釉面 | 均匀柔光高光 + 弱 SSS | 圆润高光 + 釉面微反射 + 边缘亮线 |
| 塑料（光面）| 均匀漫反射 + 模糊高光 + 无环境反射 | 微反射轮廓 + 较"死"的高光 |
| 木头 | 各向异性纹理 + 哑光 + 局部蜡感 | 木纹方向 + 节疤 + 年轮 + 油脂区别 |
| 布料/纱线 | 边缘绒毛光晕 + 织纹反光 | 织纹方向 + 边缘绒毛 + 褶皱阴影 |
| 皮革 | 弱 SSS + 纹路高光 + 边缘磨损 | 皮纹颗粒 + 边缘磨白 + 关节折痕 |
| 皮肤 | SSS（红润）+ 毛孔 + 油光 + 绒毛 | SSS 暖透感（耳鼻边）+ 毛孔 + T 区油光 |
| 头发 | 各向异性反射 + 多层高光带 + 半透发梢 | 主高光带 + 发丝分组 + 发梢逆光透 |
| 食物（湿润）| 高光团 + 油润反光 + 半透薄层 | 油光高光 + 弹性高光 + 边缘渗汁 |
| 食物（蓬松）| 多孔表面 + 边缘金黄 + 散粉/屑 | 气孔结构 + 烤色 + 表皮酥脆质感 |

> 陶瓷/釉面、冰块单列、头发单列、食物（湿润/蓬松）是原啊机缺的类目，补齐。

### 二、玻璃/冰块/透明物（必含 5 项 + 产品级玻璃 6 项增强 ☆☆）

**透明物体必含 5 项**（缺 1 项就出"塑料水晶"）：

| 必含项 | prompt 关键词 |
|---|---|
| ① 折射变形 | `light refracting through the glass, subtle distortion of objects seen through it` |
| ② 内部高光/边缘亮线 | `bright inner highlights at the rim and base, edge light caught along curves` |
| ③ 环境反射 | `subtle environment reflection on the glass surface (window light, surrounding colors)` |
| ④ 焦散光斑 | `caustic light patterns dancing on the table surface beneath the glass` |
| ⑤ 内容物可见 | `liquid inside visible with realistic meniscus curve, bubbles or texture visible through the glass` |

**冰块额外必含**：`internal cracks and tiny air bubbles, micro-melt water film on surface, slight blue-cyan tint in deep parts`。

**完整范式**：`chilled crystal-clear glass tumbler with whisky, ice cubes showing internal fractures and small trapped air bubbles, condensation droplets clinging to the outside glass, light refracting through liquid creating warm amber distortion, caustic light patterns on dark wood table beneath, subtle reflection of warm window light on glass curve, photorealistic product photography`。

#### 产品级玻璃（香水瓶/化妆品瓶/精油瓶/烈酒瓶）增强配方 ☆☆

**任何含 `香水/perfume/fragrance bottle/化妆品瓶/cosmetic bottle/精油/essential oil/烈酒瓶/spirits bottle/玻璃产品` 的 prompt**——基础 5 项不够，必须再加 6 项"通透+光感"强化（产品级跟饮料杯的根本差别 = 厚度变化和多层反射极致，是产品"高级感"的来源）：

| 必含项 | prompt 关键词 | 物理原理 |
|---|---|---|
| ① 厚度梯度可见 | `visible glass thickness varying from thick base to thin neck, refraction intensity changing with thickness, dense optical core fading to crystalline edges` | 玻璃越厚折射越强、内部颜色越深 |
| ② 极致边缘亮线 | `razor-sharp edge highlight tracing the entire silhouette, continuous bright rim of light wrapping around curves` | 高端玻璃产品视觉标志 |
| ③ 多层反射（不只一道高光）| `multiple layered reflections: hard specular from key light, soft secondary from fill light, ambient reflection on opposite face` | 单一高光=平价；多层叠加=高级 |
| ④ 内容物色彩透出+厚度对比 | `liquid color rich and saturated at the bottle's center where glass is thickest, gradually lightening towards thin edges, internal color glow through glass body` | 液体色彩跟玻璃厚度联动 |
| ⑤ 背光透勾轮廓 | `back light passing through the glass body, illuminating liquid from behind, creating a luminous glow defining the silhouette from inside out` | 让玻璃"自发光" |
| ⑥ 桌面焦散+投影色彩化 | `caustic patterns beneath subtly tinted by the liquid color (warm amber/soft pink/pale green), colored shadow with rim of bright light around footprint` | 焦散吸收液体颜色 |

**☆☆ 整段粘贴（香水瓶高级感配方，直接进 `generate_image`）**：

```
luxurious perfume bottle on warm beige surface, visible glass thickness gradient from thick crystalline base to thin sculpted neck, razor-sharp continuous edge highlight tracing the entire silhouette wrapping around the curves, multiple layered reflections on glass: hard specular from upper-left key light, soft secondary highlight from right fill, ambient reflection of warm background on opposite face, liquid inside in rich amber tone deeply saturated at thick center fading to luminous translucent edges, back light passing through the bottle body illuminating the perfume from behind with inner glow, caustic light patterns on surface beneath subtly tinted warm amber by the liquid color, condensation-free crystal clarity, controlled saturation, soft warm 3200K key light with cool blue fill on shadow side, editorial product photography, art direction quality
```

**翻车反模式**：

| 反模式 | 后果 | 修正 |
|---|---|---|
| × `clear perfume bottle on white background` | 像塑料瓶、无通透感 | 必含 ①②③（厚度梯度+边缘亮线+多层反射）|
| × 只写 `glossy reflective glass` | 一道扁平高光像玻璃贴纸 | 显式声明 ≥2 道反射来源（key+fill）|
| × 液体颜色全均匀一片 | 假液体感 | 显式厚度梯度色彩对比（中心深/边缘淡）|
| × 背景全白产品全亮 | 高光找不到 | 必配 `lighting.md` §产品棚拍背景光层次 |

**与基础 5 项的关系**：5 项是任何透明物的"防错底盘"；本段 6 项是产品级的"美感放大"。**产品级玻璃 prompt = 基础 5 项 + 增强 6 项 = 至少 8-9 个细节描述**（取并集）。

### 三、食物质感（湿润/蓬松/多材质交互 ☆ 原啊机空着，补齐）

> 对短剧/电商/美食/广告类生图直接相关。`generate_image` 出美食图、`generate_video` 出广告慢动作质感瞬间都吃这套。

#### 湿润食物（肉、酱汁、水果切面、海鲜）必含 4 项
1. 油光高光：`glossy oily highlight on surface, juicy specular sheen`
2. 边缘渗汁：`juices pooling slightly at the base, glistening edge`
3. 半透切面（果肉/生鱼片）：`subsurface scattering revealing inner color, light penetrating thin slices`
4. 新鲜湿度：`fresh moisture beading, dewy surface texture`

#### 蓬松/多孔食物（面包、蛋糕、舒芙蕾、炸物）必含 4 项
1. 多孔表面：`porous airy crumb structure, visible air pockets`
2. 烤色梯度：`golden brown crust gradient from edge to top`
3. 酥脆质感：`crispy crackled crust texture, slight surface roughness`
4. 细粉撒落：`fine flour / sugar / crumb dusting around base`

#### 多材质交互（食物组合的关键 ☆）
≥2 食材接触时必描述交互行为，不能各画各的：

| 组合 | 关键交互 | prompt 范式 |
|---|---|---|
| 鸡蛋液×牛油果 | 蛋液半流动渗入果肉缝、表面张力曲线 | `runny egg yolk slowly spilling over avocado slices, yolk catching the avocado edges with surface tension curve, yellow yolk subtly tinting green avocado at contact zone` |
| 酱汁×肉类 | 酱汁在肉表面流挂、积聚凹陷处 | `glossy sauce flowing over the meat, pooling in surface crevices, dripping slowly from edges` |
| 奶油×蛋糕 | 奶油拉丝/piping 形状 + 蛋糕碎屑黏附 | `whipped cream piped with peaks holding shape, slight melt at the contact line with warm cake, cake crumbs clinging to cream base` |
| 冰块×液体 | 冰块半浸折射差 + 凝水 + 融化光环 | `ice cubes half-submerged refracting differently above and below water line, melting wisps dispersing into liquid` |
| 巧克力×草莓（裹蘸）| 巧克力凝固硬度梯度 + 边缘滴落 + 反光对比 | `chocolate coating glossy and freshly set on strawberries, a single drip frozen mid-fall at the bottom, contrast between chocolate's mirror sheen and strawberry's dewy matte surface` |
| 酱料×米饭/面（盖浇）| 酱汁渗入下层 + 颜色梯度 + 顶部新鲜 | `sauce seeping into rice/noodle base creating color gradient, surface still freshly glistening, lower layers softer in tone` |

**铁律**：写多材质组合时**必显式声明 ≥1 个交互行为**，否则模型给"硬切贴片"。

### 四、光 × 材质相互作用（7 材质×光位整合表 ☆ 原啊机靠跨文件指引，补整合表）

材质需要正确的光才显形。下表给"什么材质 × 什么光照"的最佳组合（光的方向软硬细节仍看 `lighting.md`，这里给"哪种材质配哪种光位"的速查）：

| 材质 | 推荐光照 | 翻车光照 | prompt 加强 |
|---|---|---|---|
| 金属光面 | 侧光/顶光 + 环境反射体 | 漫射顶光（高光丢失）| `directional side light revealing polished metal sheen, surrounding environment reflected on surface` |
| 玻璃/冰块 | 后侧光/逆光（凸显折射+焦散）| 顺光（折射消失）| `back-side light passing through glass, caustic patterns on table surface beneath` |
| 食物湿润 | 45° 侧光 + 微逆光勾轮廓 | 顶光（油光消失）| `45-degree side key light with rim light from behind highlighting juice glisten` |
| 食物蓬松 | 顶光偏侧 + 烤色对比 | 正面平光（无层次）| `top-side directional light revealing crust texture and inner crumb shadow` |
| 皮肤/肖像 | 柔光 + 微逆光（SSS 显形）| 硬正面光 | `soft key light, gentle back-light revealing subsurface scattering on ears and nose edges` |
| 布料/织物 | 掠射光（揭示织纹）| 正面光 | `raking side light grazing across fabric revealing weave texture` |
| 木头/哑光 | 侧光强调纹理 | 顶光 | `side light raking across wood grain, revealing growth rings and knots` |

### 五、设计感放大器（让平淡材质变高级，8 项 ☆ 原啊机零散，补成体系）

写"glass of water"模型给寡淡水杯。强氛围镜头必从下表加 1-2 项：

| 放大器 | prompt 关键词 |
|---|---|
| 凝水/露珠 | `condensation droplets beading on cold surface, dewy moisture catching light` |
| 焦散光斑 | `caustic light patterns dancing on surface beneath transparent object` |
| 表面张力 | `liquid surface tension curving slightly above the rim, beading at edges` |
| 气泡/杂质 | `tiny air bubbles trapped inside, slight inclusions catching light` |
| 油光高光 | `oily glistening sheen, wet specular highlights catching directional light` |
| 粉末散落 | `fine powder dusting around the base, sugar/flour/crumb scatter` |
| 滴落瞬间 | `a single drop frozen mid-fall, drip suspended at the edge` |
| 背光透薄 | `back-lit translucent edges glowing, light passing through thin material revealing inner structure` |

### 六、生活感/不完美感（去"3D 渲染模型感"，8 类 ☆☆ 啊机思想已对，补量化体系）

**最高频翻车点**：写 `realistic apple on table` 模型给一个对称完美、零瑕疵、零灰尘、毛孔级光滑的"3D 苹果"——它**物理正确**但**没真实生活感**，像 Blender 渲染样片。修法 = 主动加"不完美"细节，让物体显得"被使用过/被生活过"。

**触发场景**：任何 `photorealistic/真实/写实/生活感/居家/日常/自然/手作/lived-in/candid/documentary/homemade/artisanal/authentic` 命中——必须从下表加 ≥2 项：

| 类别 | prompt 关键词 |
|---|---|
| 指纹/油渍/触摸痕 | `subtle fingerprints on the glass surface, faint oily smudges from handling` |
| 细划痕/磨损 | `fine micro-scratches catching light, light wear on edges and corners, gentle patina from use` |
| 灰尘/浮尘 | `a thin layer of dust on the surface, scattered dust motes in the corners` |
| 不对称/形状偏移 | `slightly asymmetrical shape, organic irregularity, hand-formed not machine-perfect` |
| 使用痕迹 | `slight signs of use, mug with faint coffee stain inside, well-worn fabric with soft creases` |
| 轻微凌乱 | `slightly messy arrangement, crumbs scattered around the plate, casually placed not staged` |
| 自然瑕疵 | `subtle bruising and natural blemishes on fruit skin, irregular browning on bread crust, freckles and slight unevenness on skin` |
| 轻微褶皱/折痕 | `gentle natural creases in fabric, paper with slight fold marks, dough surface with rustic cracks` |

**必含组合规则（按场景定项数）**：

| 场景类型 | 必加项数 | 推荐组合 |
|---|---|---|
| 居家/日常生活 | ≥3 项 | 灰尘 + 使用痕迹 + 轻微凌乱 |
| 食物/烹饪 | ≥2 项 | 自然瑕疵 + 轻微凌乱（碎屑）+ 可选不对称 |
| 手作/工匠产品 | ≥2 项 | 不对称 + 自然瑕疵（窑变/笔触不均/手锻凹凸）|
| 纪实/文档摄影 | ≥3 项 | 灰尘 + 划痕 + 使用痕迹 + 自然光不完美 |
| 奢侈品/高端商业 | 仅 ≤1 项 | 只加"自然温度"细节（轻微指纹擦痕）—— 不破坏精致感 |

**完整范式（居家场景）**：
```
warm kitchen morning light filtering through window onto an old wooden cutting board, a hand-formed ceramic mug with subtle asymmetry and a faint coffee ring inside, a few crumbs of bread scattered casually beside it not staged, fine micro-scratches and patina visible on the cutting board catching the morning light, a thin layer of dust motes drifting in the sunbeam, realistic lived-in atmosphere, candid documentary feel, NOT clinical product shot, NOT 3D-renderer perfect
```

**反 prompt 黑名单**（必要时显式 NOT）：
```
NOT 3D render, NOT plastic mannequin perfection, NOT clinical product shot, NOT mathematically symmetrical, NOT sterile, NOT generic stock photo, NOT mannequin-like skin
```

**与产品级玻璃的关系（互斥）**：产品级玻璃追求"精致完美"（§二 6 项）；生活感追求"真实不完美"（本段）。**同一画面不能同时套用**。判断：产品 hero shot / 商业广告 → 走产品级玻璃；居家用品 / 真实场景 / 纪实 → 走生活感。

> 啊机思想（"完美=假、微瑕疵=真"）原本就对，本段补的是 MiniMax 的"8 类细分 + 场景→必加项数量化"，让它更工程化可执行。

## 去 AI 感速查（原创反超点 · 保留）

| 症状 | 病因 | 处方 |
|---|---|---|
| 脸像塑料 | 磨皮过度、无毛孔无 SSS | 加毛孔/肤色不均/次表面透光/T区柔油光（R1）|
| 衣服像贴图 | 无织纹无褶皱 | 指明布料 + 织纹 + 自然褶 + 该料高光（R2）|
| 金属像渲染 | 全镜面无瑕 | 加指纹/划痕/磨损/环境反射（R3）|
| 画面太干净 | 数字零颗粒 | 加细微胶片颗粒 + 轻 halation（R4）|
| 越堆质量词越假 | 8K/masterpiece 堆砌 | 删质量词，改具体材质物理描述（R4 ☆反超点）|
| 玻璃像塑料水晶 | 无折射无焦散 | 必含 5 项（§二）|
| 产品级玻璃像塑料瓶 | 一道扁平高光 | §二 产品级 6 项增强 |
| 食物像橡皮 | 无油光、边缘干硬 | 湿润 4 项/蓬松 4 项（§三）|
| 多材质硬边切贴 | 各画各的无交互 | 显式交互行为（§三 渗透/黏附/滴落/张力）|
| 光不揭示材质 | 顶平光下都一个调 | 按 §四 换光位（侧/后侧/掠射）|
| 过度完美 3D 渲染感 | 对称零瑕疵模型样片 | §六 ≥2 项不完美 + NOT 黑名单 |

## 失败模式（Failure Patterns · 查错总表）

| 失败 | 表现 | 修法 |
|---|---|---|
| 塑料感物体 | 缺该材质高光+漫反射均匀 | 必写材质类别+高光形态+微纹理（§一速查）|
| 玻璃/冰块假水晶 | 实心白固体/无折射/无焦散 | 必含 5 项（§二）|
| 食物像橡皮/塑料模型 | 无油光、边缘干硬、无水分 | 湿润 4 项/蓬松 4 项（§三）|
| 多材质硬边切贴 | 鸡蛋×牛油果像 PS 拼贴 | 显式交互行为（§三）|
| 光不揭示材质 | 顶平光下金属玻璃皮肤一个调 | 按 §四 换光位 |
| 皮肤像塑料人偶 | 缺 SSS+毛孔 | 加 `subsurface scattering on ears and nose, visible pores, T-zone oil sheen`（R1）|
| 产品级玻璃像塑料瓶 ☆ | 香水瓶出来一道扁平高光像玻璃贴纸 | §二 产品级 6 项增强 |
| 过度完美 3D 渲染感 ☆ | 居家/食物/手作出来对称完美零瑕疵 | §六 ≥2 项不完美 + NOT 黑名单 |

## 常用 prompt 词条速查

```
# 物理类别
glossy / matte / brushed / polished / wet / dewy / dry / fuzzy / translucent / opaque

# 玻璃/冰块（必含 5 项缩写）
refracting light through / caustic patterns on surface beneath / internal highlights and edge light
condensation droplets / internal air bubbles and fractures / micro-melt water film

# 产品级玻璃 6 项增强 ☆
visible glass thickness gradient / razor-sharp continuous edge highlight tracing silhouette
multiple layered reflections from key and fill / liquid color rich at thick center fading at edges
back light passing through bottle illuminating liquid / caustic patterns tinted by liquid color

# 食物湿润 / 蓬松
glossy oily highlight / juicy specular sheen / glistening edge / juices pooling / SSS revealing inner color
porous airy crumb / golden brown crust gradient / crispy crackled surface / fine dusting

# 多材质交互
flowing over / pooling in crevices / dripping from edges / clinging to / seeping into
surface tension curve / contact zone subtle color blend / freshly set with single drip

# 光×材质放大器
directional side light revealing texture / back-side light through glass with caustics
raking light across grain / rim light catching juice glisten / SSS on ear and nose edges

# 生活感/不完美 ☆
fingerprints and oily smudges / fine micro-scratches and patina / thin layer of dust motes
slightly asymmetrical hand-formed / faint coffee stain / crumbs scattered casually
subtle bruising and natural blemishes / gentle creases / freckles and slight unevenness on skin
lived-in atmosphere / candid documentary feel
NOT 3D render / NOT plastic mannequin perfection / NOT clinical product shot / NOT mathematically symmetrical

# 去 AI 感（删堆词 ☆反超点）
删掉 8K / masterpiece / hyper-realistic / ultra-detailed 堆砌，改成上面的具体材质物理描述
```

## 与其它 reference 的关系

- **光的方向软硬色温**归 `lighting.md`；本文件假设光已定，只描述"材质在光下长什么样"。高光是否锐利由光的软硬(lighting R2)和材质粗糙度(本文 R0)共同决定——两边都要对。§四 给"材质×推荐光位"速查，光位细节仍回 lighting.md。
- **整体色调、偏色、调色风格、肤色 undertone**归 `color.md`；本文件只管单一材质的固有色与高光色，不管全画面色调。胶片"颗粒"在这里，胶片的"色彩特性(偏绿泛黄)"在 color.md；皮肤的"毛孔/SSS"在这里，皮肤的"人种健康肤色"在 color.md。
- **景深虚化导致的质感丢失**归 `composition.md`；本文件描述的是合焦清晰处的质感。
- **局部补材质细节用真工具 `edit_image`**：本文"去 AI 感速查"里多数修法是"在已有图上加 X 细节"（加毛孔/SSS、加划痕指纹、加凝水露珠、给食物加油光），这类只动局部、保住其余 → 走 `edit_image(原图, prompt)`（model 默 `flux_kontext_pro`，付费经确认闸）比整图重出精准；改完 `read_media(结果, focus=...)` 核对质感真到位没（只读不扣费）。
- **产品图整体打光/背景**：产品级玻璃必配 `lighting.md` §产品棚拍背景光层次（材质做对了但白底平光照样翻车）。电商品类的材质侧重看 `workflows/ecommerce`。

## 留白（诚实标注，避免假装齐全）

- 可补：毛发/毛皮/羽毛的逐根质感写法（§一速查给了头发整体，逐根级待补）。
- 可补：自然材质（石材/泥土/锈蚀/苔藓）专项——目前只给了木头。
- 待实测：不同图像模型（gemini-2.5-flash-image / gpt_image_2 / nano_banana_pro）对"次表面散射 SSS / 焦散 caustic / 产品级玻璃多层反射"等高级材质词的响应差异，实测后归档到对应 `model-prompts/*.md`，本文先给统一英文词。
- 待实测：视频侧（seedance_2 / kling_3_silent）运动中材质保持（如液体流动、布料飘动）的稳定写法，归档到模型档后回链本文。
