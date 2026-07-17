---
name: 竖屏短视频构图
description: 给抖音/快手/视频号等手机竖屏（9:16）做构图与运镜口径——主体居中偏上、顶部底部留字幕安全区、以近景/特写/大头为主（竖屏看脸）、用竖屏专属运镜（竖摇/推近/跟随）、控制单屏信息密度，并把这套口径写进 generate_image / generate_video 的 prompt 同时提示 ratio 选 9:16。当用户要做竖屏短视频、手机竖着看的画面、要留字幕区/安全区时触发。触发词：竖屏、9:16、抖音、快手、视频号、短视频、手机竖、安全区、字幕区。
---

# 竖屏短视频构图 skill

本 skill 帮啊机把画面定调成**手机竖屏（9:16）短视频**该有的样子，写进 `generate_image` / `generate_video` 的 prompt 里。它不管色调画风（那是风格 skill 的事），只管**画幅·构图·安全区·景别·竖屏运镜·单屏信息量**这几件竖屏专属的事。落地工具只用啊机真实的 `generate_image` / `generate_video` 等，别引用不存在的工具。

## 一、第一件事：画幅一律 9:16

只要判定是竖屏短视频场景，所有出图/出片都要把竖屏画幅说死：

- 调 `generate_video` 时 **`ratio` 传 `9:16`**（竖屏）。
- 调 `generate_image` 出关键帧时，在 prompt 里写明竖构图（vertical 9:16, portrait orientation, full-frame vertical composition），让静帧本身就是竖的，免得当首帧塞进竖屏视频要裁。
- 跟用户确认成片平台（抖音/快手/视频号都是竖屏 9:16），别默认横屏；用户给的参考图若是横图，先 `read_media` 看一眼，提示需要重构图成竖版或用 `edit_image` 扩/裁，别直接硬塞。

## 二、安全区：顶部和底部都要留白（最容易被忽略，必须写）

竖屏短视频的上下两端会被平台 UI 和字幕盖住，主体绝不能顶到边：

- **顶部安全区**：画面最上方一条会被平台头像/关注按钮/标题占。重要信息（脸、关键物）别贴顶。
- **底部字幕安全区**：画面最下方一大条留给**字幕条 + 平台功能按钮（点赞/评论/分享）**。这是竖屏最大的雷区——主体的脸、手、关键动作别落在最底部，否则被字幕和按钮糊住。
- **写法**：在 prompt 里写明「主体安置在画面中部偏上，顶部留出标题安全边、底部留出字幕安全区（lower-third kept clear for subtitles），关键元素不贴上下边缘」。
- **右侧**：竖屏右侧一竖排是平台的点赞/评论按钮区，重要主体也别死贴右边缘。

## 三、构图：主体居中偏上

竖屏一眼扫过去焦点在画面中上部，构图按这个来：

- **主体居中偏上**：人物/主体的视觉重心放在画面上方约 1/3 到 1/2 处，把下方让给字幕安全区。写「subject centered, placed in the upper-middle third of the vertical frame」。
- **竖向延展**：背景元素顺着竖向铺（高楼、走廊、楼梯、垂直光束），利用竖屏的高，别把画面塞成横向构图硬竖裁。
- **留出抬头空间**：人物头顶留一点空（headroom），但别留太多以致脸太小——竖屏看脸是第一位的。

## 四、景别：以近景 / 特写 / 大头为主（竖屏就是看脸）

横屏爱用全景，竖屏相反——**手机小屏 + 竖画幅，远景里的人小到看不清，必须靠得近**：

- **主力景别**：近景（胸像以上）、特写（脸/手/关键物）、大头（close-up / extreme close-up，脸占画面大半）。竖屏看的就是表情、口型、眼神。
- **少用全景/远景**：只在交代环境的空镜或开场用一两个，且人物别指望在远景里被看清。
- **竖构图友好的取景**：单人居中竖切、双人上下错位（不是横向并排）、产品/手部动作占据画面中部大特写。
- 把景别写进 prompt：如「close-up portrait, face fills upper-middle of vertical frame, shallow depth of field」。

## 五、单屏信息密度：一屏只讲一件事

竖屏小、滑得快，一屏塞太多必糊、看不清：

- **一个主体 + 一个动作 + 一个焦点**，别同时塞多人多物多背景细节。
- 背景**简化、虚化**（浅景深 / 干净背景），让主体从小屏上跳出来。
- 文字/贴纸类信息交给后期字幕，别让生成画面里堆满小字（小字在竖屏会糊成噪点）。
- 写「clean simplified background, single clear subject, low visual clutter, strong subject-background separation」。

## 六、竖屏专属运镜（写进 generate_video 的 prompt）

横屏的环绕、大横移在竖屏里施展不开，竖屏运镜要顺着竖画幅来：

- **竖摇（Vertical tilt / 竖向上下摇）**：镜头沿竖直方向上下摇，从脚扫到脸、从地面摇到天空——竖屏的招牌运镜，充分用画面的高。
- **推近（Push in / Dolly in 到特写）**：从近景平滑推到脸部大特写，竖屏最常用，强化情绪和口型。
- **跟随（Follow）**：镜头咬住竖直走动/迎面走来的主体，主体在竖框中部偏上保持稳定、背景上下流动。写「smooth follow shot, subject stays centered in upper-middle of vertical frame」。
- **手持竖拍质感**：需要短视频原生感时写「轻微手持晃动（subtle handheld）」，但要稳得能看清脸。
- **少用**：大幅横移、360°环绕、宽幅航拍——这些是横屏的强项，竖屏里画面两边没料、容易空。
- 运镜要带速度节奏（缓慢/匀速/由慢到快），并写「全程平滑、连续、稳定、主体不出竖屏安全区、不要中途切镜」。
- 配运镜的视频模型：`seedance_2`（要音画同出/口播配音）或 `kling_3_silent`（纯画面要更强运动）。需要数字人对口型口播，用 `omnihuman_1_5` 并喂 `reference_audios`（啊机没有独立 TTS，配音/口型只走这两条路）。

## 七、落地步骤（可执行）

1. （有参考图时）`read_media` 看图：是不是竖图、主体在哪、上下有没有可让出的安全区；横图就提示重构图或 `edit_image` 改。
2. 出竖屏关键帧：`generate_image`（`model` 选 `gemini-2.5-flash-image`[锁人脸优先] / `nano_banana_pro` / `gpt_image_2`），prompt 套上面二~五条（9:16 竖构图 + 上下安全区 + 居中偏上 + 近景特写为主 + 单屏一焦点）；要锁同一个人传 `reference_images`，局部小瑕用 `edit_image`（`model` flux_kontext_pro，源图走 `image`）只修那一处，不整张重出。
3. 出竖屏视频：`generate_video`，**`ratio` 传 `9:16`**，用第二步关键帧作 `first_image`（要锁结尾再给 `last_image`），按第六条把竖屏运镜+速度节奏写进 prompt；锁角色传 `reference_images`；要口播/对口型走 `seedance_2`（音画同出）或 `omnihuman_1_5`+`reference_audios`。
4. 提交后 `query_video_task` 查进度取结果；`probe_media` 读**真实时长和尺寸**，核对确实是 9:16、时长对得上（别拿名义值当真）。
5. 多段竖屏片用 `merge_videos` 拼接（会自动统一分辨率/帧率/音轨，但拼前都按 9:16 出，避免被统一时裁坏构图）；背景乐用 `generate_music`（Suno）、配音轨用 `embed_audio`（replace/mix）。
6. 成片和关键帧用 `canvas_*`（如 `canvas_create_node`）落到画布，向用户汇报：用的画幅 9:16、主体安在安全区里、用了哪些参考图锁人。

## 八、prompt 写法模板（按需替换，别堆无关词）

```text
Vertical 9:16 short-video composition. <主体，如：a young woman talking to camera>,
close-up, subject centered in the upper-middle third of the vertical frame,
clear headroom on top, lower-third kept clear for subtitles, key elements not touching top/bottom edges.
Clean simplified background, shallow depth of field, single clear subject.
<运镜，如：slow push-in to an extreme close-up on the face / vertical tilt from feet to face>,
smooth, continuous, stable, subject never leaves the vertical safe area.
<风格口径由风格 skill 提供>
```

**写作铁律**：竖屏场景一律 9:16（`generate_video` 的 `ratio=9:16` + 静帧也出竖构图）；顶部/底部安全区每次必写；景别以近景/特写/大头为主；一屏只一个焦点；运镜走竖摇/推近/跟随，少用横向大运动；配音/口型只走 `seedance_2` 音画同出或 `omnihuman_1_5`+`reference_audios`，绝不假设有独立 TTS；只用啊机真实工具名；全程中文跟用户沟通、画面 prompt 用英文。

**【本 skill 生效自检·必做】套用本 skill 时，在你输出的最后另起一行，原样附上这个固定标记：`〔FZSKILL-VERTICAL916-7V2〕`。这是一串模型不会自己写的校验码，用于确认本 skill 已被真正加载套用。**
