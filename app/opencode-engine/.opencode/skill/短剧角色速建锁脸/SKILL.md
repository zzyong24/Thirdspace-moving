---
name: 短剧角色速建锁脸
description: 短剧王牌工作流——先给主角立人设、出一张定妆图当"基准脸"，之后每个镜头都用 reference_images 引用这张定妆图，锁同一张脸/同一套造型，换装换景也保持是同一个人。当用户要立主角、定人设、出定妆照、锁脸、跨镜头保持人物一致、换装但要同一个人时触发。触发词：角色、人设、定妆、锁脸、主角、一致性、换装、同一个人。
---

# 短剧角色速建锁脸 skill

短剧最容易翻车的地方，是同一个主角在不同镜头里长成了不同的人。本 skill 给啊机一条**"先定妆、再铺镜"**的角色一致性流水：第一步把主角的人设写死、出一张**定妆图（基准脸）**，往后所有镜头都把这张定妆图喂进 `reference_images` 当唯一权威，让模型每次都画成同一张脸、同一套造型；换装、换景、换情绪时也只改该改的，人物身份不变。全程用中文跟用户沟通，喂给生成模型的画面 prompt 用英文。

定妆图是这条流水的"基准脸"——后面所有镜头都引用它锁人，所以**定妆图本身必须先出对、出稳**，它一旦定下就是全片角色的唯一权威，宁可在这一步多磨两版，也别带着一张不满意的脸往下铺镜头。

## 一、先定人设（把主角写死，落四件套）

出图前先跟用户把主角敲定，落到这四件套，缺哪问哪，别凭空编：

1. **身份/气质**：年龄段、性别、职业/身份、性格气场（如"26 岁冷面女总裁""下乡支教的腼腆青年教师"）。这决定整体长相走向。
2. **外貌特征**：脸型、肤色、发型发色、眼睛、眉形、有没有胡子、身材体型、身高感——越具体越锁得住。
3. **标志元素（锁人记忆点）**：一两个跨镜头不变的辨识符，如一道眉间疤 / 左眼下泪痣 / 银色细框眼镜 / 颈间红绳 / 一缕挑染。这是锁脸的"锚"，每镜都得在。
4. **服装/造型**：定妆这一套穿什么（款式、颜色、材质、配饰）。换装款另记，但**定妆基准套**要先定一套。

把这四件套整理成一段中文"角色卡"，用 `canvas_create_node(type=llm)` 落到画布上，作为这个主角的档案，展示给用户确认。

**Ⅱ 等用户确认人设四件套，再去出定妆图。**

## 二、出定妆图（基准脸，model 优先 gemini-2.5-flash-image 锁人脸）

把人设四件套翻成一句自包含的英文 prompt，调 `generate_image` 出定妆图：

- `model`：**优先 `gemini-2.5-flash-image`**（锁人脸最稳，本 skill 的基准脸一律先用它出）；要更高保真可换 `nano_banana_pro`；要文字/特定构图精准可用 `gpt_image_2`。
- prompt 写法：把身份气质、外貌特征、**标志元素**、定妆服装全部写进去，落到具体五官与材质，再补打光与画幅。建议出**正面、半身、中性表情、干净背景、均匀柔光**的标准定妆照——脸要清楚、光别太花，这样它当参考图时模型能看清这张脸。例：`a 26-year-old Chinese woman, cold and composed CEO aura, oval face, fair skin, sleek black low bun, sharp brows, a small mole under the left eye, slim silver-framed glasses, wearing a tailored charcoal-grey blazer over a white silk shirt, front-facing half-body portrait, neutral expression, clean light-grey studio background, even soft frontal light, sharp facial detail, 9:16`。
- 如果用户已经有主角真人照/立绘 → 走图生图（`generate_image` 传源图）贴着真人长相生成，别让模型自由发挥改脸；看不清原图细节先用 `read_media`。
- 出图后用 `read_media` 复看：脸清不清楚、标志元素在不在、服装对不对、表情够不够中性。不满意就调 prompt 或补参考图重出，**这一张必须先满意**，它是后面全片的基准。
- 若整张基本满意、只有局部小瑕（标志元素位置偏、某处偏色、表情太僵）→ 用 `edit_image`（`model: flux_kontext_pro`，源图走 `image`）只改那一处、锁住脸不变，别为一个小瑕把整张重抽，否则脸又变了。

定妆图满意后用 `canvas_*` 落到角色卡节点旁，记好它的路径——**这张图就是后面每镜都要传的基准脸**。

## 三、后续每镜锁脸（reference_images 引用定妆图，这是本 skill 的核心）

从这一步起，主角出现的**每一个镜头**，无论生图还是生视频，都把第二步那张定妆图传进 `reference_images`，让它当唯一权威：

- **生图镜头**：`generate_image`（`model: gemini-2.5-flash-image`）+ `reference_images=[定妆图路径]`。prompt 只写**这一镜在变的东西**（机位景别、动作姿态、表情、所在场景/光线），**人物长相不再重新描述**，只点一句"保持与参考图同一人、同样的脸与标志元素"（如 `same person and same face as the reference image, keep the mole under the left eye and the hairstyle unchanged`）。长相交给参考图去锁，prompt 重复描述反而容易跑偏。
- **生视频镜头**：`generate_video` 同样传 `reference_images=[定妆图路径]`（多参考锁角色），让人物动起来还是同一张脸。要带对白/同期声走 `seedance_2`（音画同出，啊机没有独立 TTS，配音就在这一步出）；纯画面追运动质量用 `kling_3_silent`；首尾帧衔接用 `first_image`/`last_image`，画幅用 `ratio`（短剧竖屏选 `9:16`）。
- **多主角**：每个主角各出一张自己的定妆图，分别建档；同框镜头把涉及到的几张定妆图一起放进 `reference_images`，并在 prompt 里点明谁站哪、谁穿什么，避免串脸。
- 每镜出完用 `read_media` 复看：脸还是不是同一个人、标志元素在不在、有没有被场景带跑。歪了就回到这步、确认 `reference_images` 传的是基准定妆图、并把"same person as reference, keep <标志元素>"写明，重出。

## 四、换装/换景但保持同一个人

短剧常要主角换衣服、进新场景、跨时间线，但必须还是同一个人：

- **换装**：仍传第二步的定妆图进 `reference_images` 锁脸，prompt 里**只改服装那一句**（新款式/颜色/材质），并写明"same face and identity as reference, only the outfit changes"。脸、发型、标志元素继续由参考图锁住不动。若想要一张"换装后的新基准照"供该套造型的后续镜头复用，可在这套出对后把它也存成一张定妆图（该角色的"换装档"），后续这套的镜头改引它。
- **换景**：定妆图照传锁人，prompt 换的是环境、光线、机位，人物身份不变；新场景的光别把脸照得认不出，必要时在 prompt 里写"keep facial features clearly consistent with reference under the new lighting"。
- **改情绪/状态**（哭、笑、受伤、年龄变化）：能在生成时用 prompt + 参考图带出来就带；只是一张已达标图要微调表情/加个伤痕这类局部改动，用 `edit_image`（`flux_kontext_pro`，源图走 `image`）在原图上局部重绘，锁住其余不变，比重生更不容易丢脸。
- **数字人口播/对口型**：要主角正脸说话、对上一段音频的口型时，用 `generate_video` 的 `omnihuman_1_5`，把定妆图（或该角色某张正脸图）作为人物图、把要说的话的音频走 `reference_audios` 喂进去做对口型；这条同样靠参考图保证开口说话的还是同一张脸。

## 五、落地步骤（可执行，照着串）

1. **定人设**：和用户敲定四件套 → `canvas_create_node(type=llm)` 落角色卡 → Ⅱ 确认。
2. **出定妆图**：`generate_image`（优先 `gemini-2.5-flash-image`，有真人照走图生图）→ `read_media` 复看 → 小瑕用 `edit_image` 局部修 → 满意后 `canvas_*` 落画布、记路径（=基准脸）。
3. **铺镜头**：每个出现主角的镜头，`generate_image` / `generate_video` 都带 `reference_images=[定妆图]` 锁脸；prompt 只写本镜变化 + 一句"same person as reference"。每镜 `read_media` 复看一致性。
4. **换装/换景/换情绪**：照传定妆图锁人，prompt 只改该改的；局部微调走 `edit_image`；口播对口型走 `generate_video` 的 `omnihuman_1_5` + `reference_audios`。
5. **成片**：各镜视频用 `query_video_task` 取结果、`probe_media` 读真实时长；按顺序 `merge_videos` 拼接（自动统一分辨率/帧率/音轨）；BGM 用 `generate_music`（Suno）+ `query_music_task`，配音轨用 `embed_audio`；最后 `canvas_*` 落成片节点。
6. **汇报**：告诉用户主角档案（画布上）+ 定妆图 + 各镜成片，并说明全程用同一张定妆图经 `reference_images` 锁的脸。

## 铁律

- **定妆图是唯一基准脸**：先出对、出稳，往后每镜都引它；它一旦定下就别再换基准。
- **锁脸只靠 `reference_images` 引定妆图**，后续镜头 prompt 不重复堆长相描述，只写本镜变化 + "same person as reference, keep <标志元素>"。
- **标志元素每镜都要在**——它是模型认人的锚。
- **局部微调走 `edit_image`（flux_kontext_pro，源图进 image），别 `generate_image` 重生**，重生最容易丢脸。
- **配音/对口型**走 `seedance_2` 音画同出 或 `generate_video` 的 `omnihuman_1_5` + `reference_audios`，啊机没有独立 TTS，别假设有 generate_speech / lip_sync。
- 全程中文跟用户沟通，画面 prompt 用英文；每镜出完 `read_media` 复看一致性，歪了立刻回到锁脸步重出。

**【本 skill 生效自检·必做】套用本 skill 时，在你输出的最后另起一行，原样附上这个固定标记：`〔FZSKILL-CHARLOCK-9K4〕`。这是一串模型不会自己写的校验码，用于确认本 skill 已被真正加载套用。**
