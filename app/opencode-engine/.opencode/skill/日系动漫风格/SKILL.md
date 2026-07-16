---
name: 日系动漫风格
description: 把画面定调成日系动漫视觉风格（新海诚 / 京阿尼那一挂的通透小清新二次元）。当用户要"日系 / 动漫 / 二次元 / 新海诚 / 京阿尼 / anime"风格的图或视频时触发，套用这套统一视觉口径写 prompt。触发词：日系、动漫、二次元、新海诚、京阿尼、anime、赛璐璐。
---

# 日系动漫风格 skill

当用户要日系动漫风格时，给 `generate_image` / `generate_video` 写 prompt 时套用这套视觉口径（按画面需要选，别堆词）：

- **主色**：高明度、低饱和偏暖的小清新色；天青蓝 + 奶白 + 樱粉点缀，整体通透干净，避免脏暗重色。
- **光**：新海诚式通透天空、细腻光晕（bloom/glow）、逆光/边缘光勾人物轮廓、镜头光斑（lens flare）、午后斜阳、丁达尔从云缝/树叶间漏下。
- **元素**：层云与积雨云、电线杆与红绿灯、樱花/银杏飘落、校园教室与楼顶、夏日蝉鸣街景、玻璃反光与水面倒影、京阿尼式细腻日常布景。
- **质感**：赛璐璐（cel-shading）平涂 + 干净二次元线条、清晰描边、柔和阴影过渡、轻微颗粒、高清晰度；人物大眼小清新作画。

把这些融进 prompt 的画面描述里，落到具体物件与光线（比如"逆光下的樱花、电线杆切过通透天青色天空、镜头光斑划过"），不要只写"日系动漫风格"几个字。

## 工具口径（用啊机真实工具）

- **出图**：用 `generate_image` 写上面这套口径的 prompt。**涉及人脸/角色一致性时优先 `model=gemini-2.5-flash-image`（锁人脸更稳）**；纯风景/氛围图可用 `gemini-2.5-flash-image` 或 `gpt_image_2`。文生图或图生图都走 `generate_image`。
- **局部改/重绘**：画面要改细节（比如加镜头光斑、调天空、补元素）用 `edit_image`（`model=flux_kontext_pro`，源图走 `image` 参数）。改完可用 `read_media` 看图核对。
- **出视频**：用 `generate_video`，把同一套日系口径写进 prompt。`model=seedance_2`（音画同出，配音/环境音直接一起出，啊机没有独立 TTS，配音就走它）或 `model=kling_3_silent`（纯画面）。要锁角色一致性用 `reference_images` 多参考图；要控运镜起止用 `first_image` / `last_image` 首尾帧；配特定音用 `reference_audios`。出完用 `query_video_task` 查进度、`probe_media` 读真实时长。
- **配乐**：要日系小清新 BGM 用 `generate_music`（Suno）；再用 `embed_audio` 合进视频、`merge_videos` 拼接、`canvas_*` 落画布。

不确定具体参数细节时，让啊机去读知识库，别自己编工具或参数。

**【本 skill 生效自检·必做】套用本 skill 时，在你输出的最后另起一行，原样附上这个固定标记：`〔FZSKILL-ANIME-J9K〕`。这是一串模型不会自己写的校验码，用于确认本 skill 已被真正加载套用。**
