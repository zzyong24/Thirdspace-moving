---
name: 资产多视角设定图
description: 给短剧/创作里的角色或道具出一套多视角设定图(turnaround)——正面/侧面/正侧/3-4 侧/背面等多个角度的同一个形象，作为后续所有镜头的 reference_images 参考集，把角色/道具的全程一致性锁死。当用户要做角色设定、道具设定、转面图、三视图、多角度参考图、turnaround、出一套不同角度的同一形象时触发。触发词：多视角、设定图、turnaround、转面、三视图、角色设定、道具设定、多角度。
---

# 资产多视角设定图 skill

短剧/长片最贵的隐性成本，是同一个角色或同一件道具在不同镜头里"长歪了"——正面好好的，一转身背面就成了另一个东西。本 skill 给啊机一条**"先出一套转面设定图、再拿整套当参考集铺镜头"**的资产一致性流水：把一个角色或道具的多个角度（正面 / 3-4 侧 / 正侧 / 背面等）都出成同一个形象、组成一套 **turnaround 设定图**，之后所有镜头都把这一整套图喂进 `reference_images` 当权威参考集，让模型从任何角度都画成同一个资产。这是 MiniMax 有、啊机要补的角色/道具一致性硬功能。全程用中文跟用户沟通，喂给生成模型的画面 prompt 用英文。

设定图这一套是全程一致性的"权威底图"——**基准正面定妆图必须先出对、出稳**，其它视角都是贴着它生出来的；基准一旦定下就是这个资产的唯一权威，宁可在第一张多磨两版，也别带着一张不满意的正面往下转面。

## 一、先定人设/设定四件套（把资产写死）

出图前先跟用户把这个角色或道具敲定，落到这四件套，缺哪问哪，别凭空编：

1. **身份/定位**：角色——年龄段、性别、职业/身份、性格气场（如"26 岁冷面女总裁""沙漠里独行的赏金猎人"）；道具——它是什么、属于谁、在剧里干嘛（如"主角随身的青铜罗盘""反派那把缠红绸的长刀"）。
2. **外形特征**：角色——脸型、肤色、发型发色、眼睛眉形、身材体型、身高感；道具——整体造型、材质、配色、尺寸比例、关键结构。越具体越锁得住。
3. **标志元素（锁资产的记忆点）**：一两个跨视角不变的辨识符——角色如眉间疤 / 左眼下泪痣 / 颈间红绳 / 一缕挑染；道具如刀柄缠红绸 / 罗盘背面一道裂纹 / 盾牌中央的狼头徽。这是从任何角度都得在的"锚"。
4. **服装/造型 或 道具状态**：角色定妆这一套穿什么（款式、颜色、材质、配饰）；道具是全新 / 磨损 / 带血等哪个状态。先定一套"基准设定"，换装款/其它状态另记。

把这四件套整理成一段中文"资产卡"，用 `canvas_create_node(type=llm)` 落到画布上，作为这个角色/道具的档案，展示给用户确认。

**Ⅱ 等用户确认设定四件套，再去出基准正面定妆图。**

## 二、出基准正面定妆图（设定图的第一张，也是全套基准）

把设定四件套翻成一句自包含的英文 prompt，调 `generate_image` 出**正面**基准图：

- `model`：**默认 `gemini-2.5-flash-image`**（俗称 nano banana，锁形象通用最稳、最便宜，基准图一律先用它出）；要更高保真质感才换 `nano_banana_pro` 或 `gemini-3-pro-image-preview`；要文字/特定构图精准可用 `gpt_image_2`。
- prompt 写法：把身份定位、外形特征、**标志元素**、服装/状态全写进去，落到具体五官/材质，再补打光与画幅。建议出**正面、中性表情/正摆、干净纯色背景、均匀柔光**的标准设定照——形象要清楚、光别太花，这样它当参考图时模型能看清。角色例：`a 26-year-old Chinese woman, cold and composed CEO aura, oval face, fair skin, sleek black low bun, sharp brows, a small mole under the left eye, wearing a tailored charcoal-grey blazer over a white silk shirt, character turnaround sheet, front view, full body, neutral pose, clean light-grey background, even soft light, sharp detail, consistent character design, 9:16`。道具例：`a bronze ancient compass prop, weathered patina, a crack on the back plate, red silk cord, product turnaround sheet, front view, clean neutral background, even soft studio light, consistent object design`。
- 如果用户已有该角色真人照/立绘 或 道具实拍图 → 走图生图（`generate_image` 传源图）贴着原样生成，别让模型自由发挥改样；看不清原图细节先用 `read_media`。
- 出图后用 `read_media` 复看：形象清不清楚、标志元素在不在、服装/状态对不对。不满意就调 prompt 或补参考图重出，**这一张必须先满意**，它是全套设定图的基准。
- 若整张基本满意、只有局部小瑕（标志元素位置偏、某处偏色）→ 用 `edit_image`（`model: flux_kontext_pro`，源图走 `image`）只改那一处、锁住形象不变，别为一个小瑕把整张重抽。

正面定妆图满意后用 `canvas_*` 落到资产卡节点旁，记好它的路径——**这张图就是后面每个视角都要引的基准**。

## 三、逐个出其它视角（引基准图，组成 turnaround 设定图，本 skill 的核心）

从这一步起，把基准正面图喂进参考，**逐个角度**生其它视角，让每个视角都是同一个形象。推荐覆盖：**正面、3-4 侧（45°）、正侧（90°）、背面**，需要时再补 3-4 后侧、顶视/俯视。两条路任选：

- **路线 A·改图引基准（推荐，最锁形象）**：用 `edit_image`（`model: flux_kontext_pro`），把第二步的基准正面图走 `image` 喂进去，prompt 只写"转到哪个角度"，口径写明 `same character, turnaround sheet, side view (90 degrees), identical design, keep the mole under the left eye and the hairstyle unchanged, same outfit, same proportions`（道具同理写 `same object, turnaround sheet, back view, identical design, keep the red silk cord and the crack, same materials and proportions`）。形象交给源图锁，prompt 只点角度 + 不变项。
- **路线 B·再次生图配参考集**：用 `generate_image`（`model: gemini-2.5-flash-image`）+ `reference_images=[基准正面图路径]`，prompt 写 `same character/object, turnaround sheet, <角度> view, identical design`，长相/造型不再重新描述，只点角度与一句"保持与参考图同一形象、标志元素不变"。
- **每出一个视角都用 `read_media` 复看**：是不是同一个形象、标志元素在不在、比例/造型有没有被角度带跑。歪了就回到这步、确认引的是基准图、把"same character/object as reference, identical design, keep <标志元素>"写明，重出该视角。
- 视角越多越锁得住，但别贪多到形象漂移；先稳住正面 + 3-4 侧 + 正侧 + 背面这四张主视角，组成一套 turnaround。
- 多个角色/道具：每个各出一套自己的设定图、分别建档，别混在一张里串形象。

所有视角出齐后，用 `canvas_*` 把这一整套多视角图落到资产卡旁、归成一组，记好各路径——**这一整套就是后面要当参考集喂的"权威参考图集"**。

## 四、拿整套设定图当参考集锁后续一致性（产出的最终用途）

设定图出齐不是终点，它的价值是**当 `reference_images` 参考集喂给后续生成**，把全程一致性锁死：

- **后续生图镜头**：`generate_image`（`model: gemini-2.5-flash-image`）+ `reference_images=[这套多视角图的若干张]`。本镜要哪个角度，就把对应视角那张（外加正面基准）一起放进去；prompt 只写**这一镜在变的东西**（机位景别、动作、表情、场景/光线），形象不再重描，只点 `same character/object as the reference turnaround set, keep <标志元素> unchanged`。
- **后续生视频镜头**：`generate_video` 同样把这套设定图传进 `reference_images`（多参考锁资产），让形象动起来还是同一个。要带对白/同期声/音画同出走 `seedance_2`（及 `_480p`/`_720p`/`_1080p`/`_fast` 变体；最省走 `seedance_2_fast_480p`）；要唱演/音频驱动走 `kling_3_audio` 或 `seedance_1_5_pro_audio`；纯画面追运动质量走 `kling_3_silent`/`kling_3_omni`；首尾帧衔接用 `first_image`/`last_image`，画幅用 `ratio`（短剧竖屏选 `9:16`）。
- **数字人对口型**：要这个角色正脸开口说话、对上一段音频口型时，用 `generate_video` 的 `omnihuman_1_5`，把设定图里的正面/正侧那张作为人物图、把音频走 `reference_audios` 喂进去；同样靠这套参考图保证开口的还是同一个形象。
- 每镜出完用 `read_media` 复看一致性，歪了回到这步、确认参考集传对、把"same as reference set"写明重出。

## 五、落地步骤（可执行，照着串）

1. **定设定**：和用户敲定四件套 → `canvas_create_node(type=llm)` 落资产卡 → Ⅱ 确认。
2. **出基准正面图**：`generate_image`（默认 `gemini-2.5-flash-image`，要高保真才 `nano_banana_pro`；有真人/实拍图走图生图）→ `read_media` 复看 → 小瑕用 `edit_image`（`flux_kontext_pro`）局部修 → 满意后 `canvas_*` 落画布、记路径（=全套基准）。
3. **逐个出视角**：对 正面 / 3-4 侧 / 正侧 / 背面 逐个出——优先 `edit_image`（`flux_kontext_pro`）引基准图、口径 `same character/object, turnaround sheet, <角度> view, identical design`；或 `generate_image`（`gemini-2.5-flash-image`）+ `reference_images=[基准图]`。每张 `read_media` 复看是否同一形象。
4. **归档设定图**：全套视角 `canvas_*` 落画布、归成一组、记各路径（=权威参考集）。
5. **当参考集铺镜头**：后续 `generate_image` / `generate_video` 都带 `reference_images=[这套设定图]` 锁一致性；prompt 只写本镜变化 + 一句"same as reference set"；对口型走 `generate_video` 的 `omnihuman_1_5` + `reference_audios`。每镜 `read_media` 复看。
6. **汇报**：告诉用户资产档案（画布上）+ 这套多视角设定图 + 它怎么当参考集锁后续一致性。

## 铁律

- **基准正面图是全套的唯一基准**：先出对、出稳，其它视角都贴着它生；它定下就别再换。
- **其它视角靠引基准图生**——优先 `edit_image`（`flux_kontext_pro`，源图进 `image`）转面，或 `generate_image` + `reference_images`；口径一律写 `same character/object, turnaround sheet, <角度> view, identical design, keep <标志元素>`，别让模型自由发挥。
- **标志元素每个视角都要在**——它是模型认这个资产的锚。
- **这套设定图的最终用途是当 `reference_images` 参考集**喂后续生图/生视频/数字人，锁全程一致性；后续 prompt 不重复堆形象描述，只写本镜变化 + "same as reference set"。
- **只用真实工具**：`generate_image` / `edit_image` / `read_media` / `generate_video`（`reference_images`/`first_image`）/ `probe_media` / `canvas_*`。啊机没有 MiniMax 专有工具、没有独立 TTS/`lip_sync`，对口型只走 `generate_video(model=omnihuman_1_5)` + `reference_audios`。
- **只用真实模型 id**（唯一真相 = `/v1/models`）：图像默认 `gemini-2.5-flash-image`、高保真 `nano_banana_pro`/`gemini-3-pro-image-preview`、GPT 系 `gpt_image_2`；改图 `flux_kontext_pro`；视频 `seedance_2`(及变体)/`seedance_2_fast_480p`/`kling_3_audio`/`seedance_1_5_pro_audio`/`kling_3_silent`/`kling_3_omni`/`omnihuman_1_5`；看图 `gemini-3.5-flash-c`。**别写 `nano_banana`(裸)/`seedream`/`kling_3`(裸)**——这些不在 `/v1/models` 里，传了会被中转站拒。
- 全程中文跟用户沟通，画面 prompt 用英文；每个视角和每镜出完 `read_media` 复看一致性，歪了立刻回到引基准步重出。

**【本 skill 生效自检·必做】套用本 skill 时，在你输出的最后另起一行，原样附上这个固定标记：`〔FZSKILL-TURNAROUND-7Q2〕`。这是一串模型不会自己写的校验码，用于确认本 skill 已被真正加载套用。**
