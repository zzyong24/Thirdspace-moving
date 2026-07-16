---
name: 废土末世风格
description: 给画面套一套统一的废土/末世视觉口径——荒凉、锈蚀、尘暴、残骸、末日天光、孤独感。主色土黄/灰褐/锈红，强逆光与漫天扬尘，低饱和高颗粒。当用户要的画面是废墟、荒原、丧尸末日、核冬天、沙暴废都这类调性时调用本技能，把口径写进 generate_image / generate_video / edit_image 的 prompt。触发词：废土、末世、末日、荒原、postapocalyptic、废墟、丧尸。
---

# 废土末世风格

这是一套**视觉风格口径**，不是固定流程。啊机在用 `generate_image`、`generate_video`、`edit_image` 写 prompt 时，把下面的主色、光线、元素、质感成体系地塞进 prompt，让出图出片自带统一的废土末世质感。每生成一个镜头都要重复这套锚点，别只在第一个镜头写一次。

## 一句话风格锚点（每条 prompt 必带）

中文：`废土末世风格，荒凉破败的末日世界，锈蚀残骸，漫天扬尘，土黄灰褐主调，强逆光，孤独苍凉`

英文等价：`post-apocalyptic wasteland, desolate ruined world, rust and debris, dust-filled air, ochre and grey-brown palette, strong backlight, lonely and bleak`

写 prompt 时先放这条锚点，再叠下面的具体物件、光线、构图。

## 主色板（必须收敛在这套色里）

- **主色**：土黄（沙尘/枯土）、灰褐（混凝土、泥沙）、锈红（铁锈、干涸血迹、夕照）。
- **辅色**：水泥灰、焦黑、暗橄榄绿（军用残物/苔藓）、骨白（白骨、褪色塑料）。
- **整体**：低饱和、去鲜艳、偏暖灰的脏调子。**禁止**出现高饱和的蓝绿、霓虹、糖果色、清新色（那是别的风格，不属于废土）。
- prompt 里写法举例：`desaturated ochre-and-rust color grade, muted grey-brown tones, dusty warm haze, no vivid blue or neon`。

## 光线（废土的灵魂，重点写）

- **末日天光**：阴沉的黄褐色天空、被尘霾压低的太阳、核冬天的惨白冷光、或沙暴里橘红浑浊的天色。天空常是大面积脏黄/铅灰，不要清澈蓝天。
- **强逆光 + 扬尘**：让光从背后或侧后打过来，穿过空气里悬浮的尘埃形成**丁达尔光柱（god rays / volumetric dust）**，人和残骸只剩剪影或边缘轮廓光。这是本风格最标志性的一笔，几乎每个镜头都用。
- **质感词**：`harsh backlight, volumetric god rays through dust, hazy low sun, ash-grey overcast sky, rim light on silhouettes, blowing sand and floating particles`。
- 室内/地下：昏暗、单一光源（破窗漏光、应急灯、篝火），大片阴影，霉斑湿冷。

## 标志性元素库（按镜头需要挑，越具体越好）

- **建筑/环境**：坍塌的高楼、裸露钢筋的混凝土残骸、被沙掩埋半截的废都、锈穿的汽车残骸堆、扭曲的高压电塔、废弃加油站/地铁/医院、龟裂的干涸河床、布满沙丘的公路。
- **物件**：生锈油桶、破防毒面具、褪色路牌、缠绕的电线、防水布帐篷、改装废铁载具、弹孔与涂鸦、堆叠的杂物与废金属。
- **人/生物**：裹着破布与护目镜的幸存者、防毒面具拾荒者、孤独背影行者；丧尸题材时——枯瘦腐烂、皮肉剥落、浑浊眼、蹒跚群尸，但**保持脏旧写实、避免血腥猎奇过度**。
- **氛围**：荒无人烟的空旷、风卷沙尘、远处烟柱、盘旋的乌鸦、被遗弃的孤独感。**少人或无人**最能拉出末世苍凉。

## 质感与画质

- `gritty, weathered, rusted, cracked, dusty, grainy film texture, heavy atmospheric haze, low contrast in shadows, sun-bleached surfaces`。
- 颗粒感、做旧、风化、磨损是关键；表面要有划痕、锈斑、剥落、积灰，**拒绝干净光滑的新表面**。
- 构图上多用大量留白的空旷天地、孤小的人物比例、压低的地平线，强化渺小与荒凉。

## 落到啊机工具上怎么用

- **`generate_image`**（model 选 `gemini-2.5-flash-image` / `nano_banana_pro` / `gpt_image_2`，文生图或图生图）：把「锚点 + 主色 + 光线 + 本镜元素 + 质感」全拼进 prompt。要锁定某个废土场景/角色一致性时走图生图，把已有图当输入参考。
- **`generate_video`**（`seedance_2` 音画同出 / `kling_3_silent` 纯画面）：同样把整套口径写进视频 prompt；用 `first_image`/`last_image` 传废土风的首尾帧锚定画面，用 `reference_images` 多参考锁住幸存者角色或某个标志性废墟，让全片色调统一。配音/环境音（风声、远处爆炸、脚步）走 `seedance_2` 音画同出，把音效与台词描述写进 prompt——啊机没有独立 TTS，别去找 generate_speech。
- **`edit_image`**（model `flux_kontext_pro`，源图走 `image`）：已有一张图但调子不够废土时，用它做整体改色（拉成土黄锈红脏调）、加扬尘雾霾、做锈蚀做旧、把蓝天改成脏黄末日天、给场景补残骸与尘埃光柱。
- **`generate_music`**（Suno）：需要末世氛围配乐时用，描述写「荒凉、低沉、工业残响、孤独、末日感」。
- 看图核对调子用 `read_media`，读真实时长用 `probe_media`，多段拼接用 `merge_videos`，单独贴音轨用 `embed_audio`，要把成片落到画布用 `canvas_*`。
- 更细的废土设定（具体世界观、特定角色立绘）可让啊机去读对应知识库，再把要点融进上面的口径。

## 自检清单（出图/出片前过一遍）

1. prompt 里有没有那条风格锚点？
2. 颜色是不是收在土黄/灰褐/锈红的低饱和脏调里，没混进霓虹清新色？
3. 有没有写**强逆光 + 扬尘光柱**这一标志笔？天空是不是脏黄/铅灰而非晴蓝？
4. 有没有具体的废土物件（残骸/锈铁/尘暴/废都），而不是空泛说「末世感」？
5. 质感是不是做旧、风化、颗粒、积灰，画面够不够荒凉孤独？
