---
name: 选模唯一真相源·models
read_when: 主脑（orchestrator）每次派图/视频任务、临派单选模时必读；sub-agent 不主动读，只执行 task_description 里主脑写好的 `model:` 字段
priority: high
原创声明: 借鉴 MiniMax Hub 的「能力矩阵 + 选型铁律 + 优先级链 + 选型算法」组织结构，正文 100% 啊机原创，模型/工具/参数全部对到啊机真实中转站与真实工具
---

# 选模唯一真相源（models）

> 这是啊机选模系统的**总表 + 路由算法**。回答主脑临派单时的唯一问题：**这个任务该派哪个模型？失败了给用户哪些备选？**
>
> **读时机**：主脑 orchestrator 阶段 D（临派单选模）必读。image / video sub-agent **不主动读本文件**，它们只严格执行 task_description 里主脑写好的 `model:` 字段（见 `agents/image.md`、`agents/video.md`：「主脑派的 model:X 就是定的」）。

> **真实工具（本文件全程只认这几个，不写假工具）**
> - 图像生成：`generate_image`（image agent 持有；文/图生图，一次可带 prompts 数组批量）
> - 视频生成：`generate_video` + `query_video_task`（video agent 持有；一调一 clip，长任务轮询取结果）
> - 画布：`canvas_list_nodes / canvas_get_node / canvas_create_node / canvas_set_node_result / canvas_update_node / canvas_connect_nodes / canvas_group_recent / canvas_relayout_group`
> - 辅助：读图/视频真实属性用 `read` 工具 + `canvas_get_node` 取已登记元数据（啊机无独立 `read_media`）；读模型用法片段用 `read` 工具读 `knowledge/workflows/*.md`（无 `load_workflow` 工具）。已批准锚点写回 task_description / 画布节点，啊机无独立"记忆写入"工具。
> - 付费红线：主脑**物理不持有**任何 `generate_*`，只能派单（见 `contracts/relay-routing.md` P1）。
>
> **新到手的真实媒体工具（已建已真验，选模时把它们的能力一并纳入路由判断）**
> - `edit_image(image, prompt[, model])` — 局部改图/换色/加减元素/修瑕，默认 `flux_kontext_pro`。**选型含义**：当任务是"只改一处、保原图其余不动"（而非整图带参考重出）时，路由到 `edit_image` 比派 `generate_image` 整图重生更精准；属付费、经资产确认闸。
> - `read_media(image[, focus])` — 视觉模型客观读图（主色/构图/光，或针对 focus 回答）。**只读、不扣费、无确认卡**，可在选模/cross-check 前先核对参考图真实属性（如"这张是 i2i 参考还是首帧？画内有没有中文字？"），免得选错模式空跑一趟。
> - `probe_media(url)` — 本机 ffprobe 读视频/音频真实时长/尺寸/帧率/有无音轨（免费）。**选时长档/拆 clip 前先 probe 拿真实 duration**，别凭估计选档。
> - `merge_videos(clips[])` / `embed_audio(video, audio[, mode])` — 多 clip 按序拼成片 / 给成片配音轨（replace 换原声 or mix 垫 BGM），落本地路径。多镜头拆成 N clip 后的拼接、BGM 后配走它们（见 §2 音频分工）。
>
> 注：配乐/BGM `generate_music`（Suno，异步，付费确认闸）+ `query_music_task` **已可用**——要主题曲/纯配乐直接调它现生，再 `embed_audio` mix 压进成片。独立 TTS 旁白 `generate_speech` 仍**规划中**（上游账号未开），对白/音效走 seedance2.0 音画同出替代。

---

## 0. 选型铁律（最高优先，凌驾下方所有路由表）

### 铁律 0 — 用户显式指定模型 100% 听命
用户通过 `@model`（如 `@seedance2.0`、`@kling3`）或自然语言（"用可灵"、"用 seedance 出"、"banana 出一张"）显式点名模型时，**100% 听命，覆盖下方所有路由表**，直接写 `model: <用户指定>` 派单，**跳过选模确认 ask_user**。路由表只在用户**未指定**时生效。（对齐 `agents/orchestrator.md` 阶段 D「用户指定模型→强制主选」。）

### 铁律 1 — 能力保留（失败给的备选不能降能力）
主脑在某模型失败、用 `ask_user` 给用户列备选时，备选**必须保住原任务的能力需求**。
- 图生图（i2i / 带参考图）任务 → 备选池**禁止**塞进不吃参考图的纯文生图退化项。
- 带音频参考、要音画同出的视频任务 → 备选只能在**支持原生音频**的模型里挑（当前只有 seedance2.0）。
> 反例：用户要"带对白的口播视频"，主模型失败后把备选列成只能哑出的模型 = 让用户在不知情下丢了声音。

### 铁律 2 — 派单前能力 cross-check（主动比对，别等网关报错）
选完主模型后，主脑把 task 的**实际参数**跟该模型的能力白名单（§1 / §2）逐项比对，不通过就换模型或调任务，**不要把活派下去等网关报错来拦**（那是浪费一次往返 + 配额）。
- 图像 cross-check：`模式(t2i/i2i)` / `参考图张数 ≤ max_refs` / `画内中英文文字渲染`。
- 视频 cross-check：`输入模式(参考/首尾帧)` / `时长在白名单内` / `参考图张数 ≤ max_refs` / `要不要原生音频` / `是不是多镜头`。详见 §4 选型流程。
- 不通过怎么办：换一个通过的候选当主推 → 走选模确认；都不通过 → 调任务（如 3s 视频 snap 到 4s）或 `ask_user`。

### 铁律 3 — 不预先构造 fallback 链（失败上抛，主脑问用户）
task_description **只写 `model: X` 单字段，不写 fallback 字段**。运行时主模型失败 → sub-agent 返回 `failed:true, model_signal: ask_user_for_model, available_tools:[…]` → 主脑用 `ask_user` 让用户从 §3 / §4 的备选池里挑下一个，再重新派单。
> **禁止**任何"sub-agent 自动按链顺序重试换模型"。理由（对齐 orchestrator）：fallback 链 = sub-agent 静默换模型 = 让用户为一个他没看见的决策买单。

### 铁律 4 — 付费必经人在环
任何 `generate_image / generate_video` 都是付费调用。选模只决定"派谁"，**真正触发生成必经资产/视频确认闸由用户亲点**（见 `contracts/relay-routing.md` P1/P2、drama workflow 资产闸）。选模阶段不烧钱。

---

## 1. 能力矩阵（图像）

> 限定模型：本表只列啊机中转站当前主力的三个图像模型（对应 `model-prompts/` 三份档案）。其它图像模型稳定后再加，不在此臆造。

| 模型（`model` 值） | 别名/档案 | t2i | i2i | max_refs | 中文文字渲染 | 英文文字渲染 | 主体/脸一致 | 强项 | 弱项 |
|---|---|---|---|---|---|---|---|---|---|
| **`gpt_image_2`** | gpt-image-2.md | ✓ | ✓ | 多（业界偏多）| ✓ 最稳 | ✓ 最稳（长文案/复杂版式）| ✓ 强（多参考加持）| **含字海报、中文标题、中英混排、文字密集营销图、电商商品图、多视角设定图布局** | 艺术 vibe 一般 |
| **`gemini-2.5-flash-image`** | nano-banana.md（俗称 nano banana）| ✓ | ✓ | 多 | ✓（短字）| 中（短英文）| ✓ 强 | i2i + 主体一致 + 二次元立绘/厚涂 + 表情/姿势变体 + 九宫格变体；更高保真升 `nano_banana_pro` | 真人写实面部偏弱、长文字版式弱 |
| **`nano_banana_pro`** | seedream.md | ✓ | ✓ | 多 | 中 | 中 | 强 | 二次元立绘/厚涂、真人写实面部、韩漫 webtoon、3D 手办（高保真） | 中文/英文海报文字弱 |

**怎么用这张表（cross-check 落点）**：
- 任务要**画内中文文字**（海报标题、字幕卡、电商商品文案）→ 主选 `gpt_image_2`（中文渲染最稳）。
- 任务是**二次元/厚涂/动漫角色**→ 主选 `gemini-2.5-flash-image`，`gpt_image_2` 次之。
- 任务要**多参考图 i2i 保身份**（角色一致、商品保形）→ `gpt_image_2` 或 `gemini-2.5-flash-image`（max_refs 多 + 主体一致强）。
- 任务是**真人写实脸/韩漫/3D 手办立绘**→ `nano_banana_pro` 进候选。

> 不写 REGION 国内外双 token 切换：啊机是自有中转站统一通道，per-channel/区域翻译在**网关侧**做，大脑不该知道（见 `contracts/relay-routing.md` 不管段）。选模只认上面这一套统一 `model` 值。

---

## 2. 能力矩阵（视频）

> **限定模型（用户拍板·2026-06-20 放开 veo）**：视频侧 `seedance2.0` + `kling3` + **`veo`（`veo_3_1-fast`·固定 8s·原生音频·参考图≤3 或 首尾帧二选一·16:9/9:16）**；其它（vidu / premium / sora 等）稳定后再加，不臆造。
> **★模型由用户选**：veo **只是放开成可选项，不设为任何品类的默认/主力/优先**。用户 `@model` 显式点名一律 100% 听命（见 §1·L34）；用户没点名时按 §4 能力过滤给候选池让用户挑，不替用户预选 veo。
> （兼容指针：现有模型档案文件名为 `seedance-2.md` / `kling.md`，别名见各档案 front-matter；本表 `model` 值 = 派单写进 task_description 的 `model:` 字段，以中转站实测接入名为准。）

| `model` | 档案 | 输入模式 | 时长(s) | 参考图 max_refs | 原生音频 | 多镜头(multi-shot) | 选它的场景 |
|---|---|---|---|---|---|---|---|
| **`seedance2.0`** | seedance-2.md | 参考图 / 首尾帧 / 多模态参考（含音频参考）| **4–15** | 多（图）+ 音频参考 | ✓ **音画同出**（`generate_audio: on/off`）| ✓ | 正片质量主力；要**带对白/音效的视频**（音画同出）；首尾帧精确控制；电影感氛围 |
| **`kling3`** | kling.md（可灵）| 参考图 / 首尾帧 | 短段为主（长拆/续）| 1–少 | ×（哑视频，声音后配）| 较弱 | **流畅自然的人物动作/运动镜头**、首尾帧平滑过渡；seedance2.0 在某镜头表演/物理翻车时的换路备选 |
| **`veo`** | veo.md（`veo_3_1-fast`）| 参考图(≤3) / 首尾帧（二选一·互斥）| **固定 8s**（不可调）| ≤3（图）| ✓ **原生音频**（内心独白/对白/音效/环境/配乐写进自然语言 prompt，不写就没声）| ✓（时间戳 `[00:00-00:03]` 在 8s 内分段叙事）| **漫剧/解说漫/对白漫**——第一人称内心独白 + 对白一体音画同出；固定 8s、自然语言不堆参数、防字幕铁律、≤1024 tokens |

**视频 cross-check 三条硬约束**：
1. **要音画同出（带对白/音效一体生成）→ `seedance2.0` 或 `veo`**（两者都原生出声：seedance 自配台词/音效，veo 把内心独白/对白/音效写进自然语言 prompt 一体生成）。`kling3` 出哑视频，声音得后配（BGM 本就后配，见 §音频）。
2. **要流畅连续人物动作（走、跑、转身、跳）→ `kling3` 物理连贯更顺**；`seedance2.0` 表演畸变时换它重生成。
3. **多镜头时间戳分段（"1-3s X / 5-7s Y"）→ 走 `seedance2.0` 多参考模式**（见 `references/model-routing/seedance-multi-ref.md`）。

**视频输入模式与口型/唱演的路由补充（按 `generate_video` 真实参数选路）**：
- **i2v / 图生视频**：给一张定妆/分镜首帧让它动起来 → `generate_video` 带 `first_image`（首帧驱动）。要精确控制"从 A 运动到 B" → 同时带 `last_image`（首尾帧过渡）。
- **多参考锁角色/场景**：跨镜锁同一张脸/同一空间 → `reference_images[]`（对应 prompt 里 `@图片1/@图片2`，1:1 映射；见 seedance-multi-ref.md §1）。
- **数字人 / 对口型**：让一张人像跟一段音频对口型说话 = `model=omnihuman_1_5` + `reference_audios=[音频]`（**不是独立 lip_sync 工具**，就是 `generate_video` 的数字人模型 + 音频参考）。
- **唱演（人物跟音乐/歌声演）**：`model=kling_3_audio` 或 `model=seedance_1_5_pro_audio` + `reference_audios=[音频]`。
- **参考音频喂法统一**：以上 `reference_audios` 对应 prompt 里 `@音频1`；选这几条路前可先 `probe_media(音频)` 确认时长，再按音频实测时长选 `duration` 档。

> **音频不在视频模型里出的部分**：背景音乐 / BGM **单独后配**（用户决策：seedance2.0 音画同出只管对白+动作音效+环境音；BGM 走中转站音频通道由 audio agent 单独生成，再在 canvas/timeline 合成）。

---

## 3. 任务签名 → 主模型 + 备选候选池（图像）

> 主脑派单时按任务签名查表，把 **`model:` 单字段**写进 task_description（不写 fallback）。"备选候选池"是**主模型失败时**主脑用 `ask_user` 给用户的选项来源，按能力兼容 + 优先级列出，**不自动重试**。

### 3.1 默认优先级（高 → 低）
```
gpt_image_2  →  gemini-2.5-flash-image  →  nano_banana_pro
```
括号里是**对当前任务的推荐/不推荐理由**（主脑 runtime 按用户当前需求动态生成，不写死映射）：
- `gpt_image_2`（推荐/默认兜底）—— 通用稳、中文/长文字/多参考槽位最强，含字海报与电商商品图首选。
- `gemini-2.5-flash-image`（次推）—— i2i + 主体一致 + 变体均衡，备选首选。
- `nano_banana_pro`（niche 才进）—— 二次元厚涂/真人写实脸/韩漫/3D 手办时才进候选；含中文文字的海报别用它。

### 3.2 特例：二次元 / 动漫 / 厚涂
在 `gemini-2.5-flash-image` 和 `gpt_image_2` 之间互换主选：
```
gemini-2.5-flash-image  →  gpt_image_2  →  nano_banana_pro
```
- `gemini-2.5-flash-image`（推荐）—— 二次元立绘/厚涂/动漫角色是它强项。
- `gpt_image_2`（次推）—— 通用稳，能交付，vibe 不如香蕉。
- 立绘 / 多视角设定图 / 真人写实脸 / 韩漫 / 3D 手办 → 回 §3.1 默认（gpt_image_2 优先），或按 §3.3 设定图例外。

### 3.3 多视角设定图例外（角色卡/道具卡/场景卡 turnaround）
派"多视角设定图"（角色六视图 / 道具四视图 / 场景四宫格，见 `references/assets/character-sheet.md` 等）时，主选**只在 `gpt_image_2` 与 `gemini-2.5-flash-image` 之间询问/推荐**（写实/版式稳走 gpt_image_2，二次元走 gemini-2.5-flash-image），**不把 `nano_banana_pro` 放进用户候选池**（多视角网格布局它不稳）。

### 3.4 派单 task_description 的"must preserve"标签
默认 `model: gpt_image_2`，按任务加 must preserve 标签（告诉 sub-agent 这次必须守住什么）：
- 中文海报：`must preserve: 中文文字渲染、版式不乱`
- 真人角色设定图：`must preserve: 面部身份一致、多视角布局`
- 商品 i2i：`must preserve: 产品外形、包装、Logo 位`（**强制 i2i + 用户参考图**，禁纯 t2i——见 `references/product/product-consistency.md`）
- 多参考隔离：`must preserve: 各参考图取用域隔离`（见 `references/assets/character-features.md`，防"姿势图的衣服画到身份图人物身上"）

二次元 case：`model: gemini-2.5-flash-image` + `must preserve: 画风一致、角色身份一致`。

---

## 4. 视频模型选型（能力过滤 + 优先级算法）

> 视频选型不按"任务签名"分类，**纯按 §2 矩阵做能力过滤 + 固定优先级**。下方算法依序跑，输出 `主模型` + `备选候选池` + 生成参数。当前候选池 `seedance2.0` / `kling3` / `veo`（veo = 漫剧 8s 固定·原生音频·参考图≤3 或 首尾帧）。

```text
输入：用户任务（参考图/首帧、时长、要不要原生音频/对白、是不是多镜头、是不是要流畅连续动作）

─────────────────────────────────────────
STEP 1 ─ 按 §2 矩阵剔除不合格模型
─────────────────────────────────────────
□ 要原生音频 / 音画同出（带对白或一体音效）
    → seedance2.0（4-15s 变长·自配台词音效）与 veo（固定8s·把内心独白+对白写进自然语言 prompt）都存活；kling3 哑视频出局
    · 二者都过音画同出过滤 → **不自动优先任一个**：用户 @model 指定就听命；没指定就把 seedance2.0/veo 都放进候选池让用户挑（漫剧 8s 固定的特性写在候选说明里供用户判断，但不替用户预选）
□ 多镜头时间戳分段（"1-3s A / 5-8s B"）
    → 走 seedance2.0 多参考模式（见 seedance-multi-ref.md）
□ 要"很流畅的连续人物动作"且不需要原生音频
    → kling3 优先（物理连贯更顺）
□ 时长
    seedance2.0：4–15s 逐秒；超 15s 必拆多 clip
    kling3：短段为主，长内容拆段/续写
    用户要 ≤3s 或某模型不支持的时长 → 调任务（snap 到合法档）或 ask_user
□ 参考图张数 > 模型 max_refs → 剔除或减参考

─────────────────────────────────────────
STEP 2 ─ 候选池按固定优先级排序
─────────────────────────────────────────
默认优先级（高 → 低）：seedance2.0 > kling3
例外：任务核心是"流畅连续大动作镜头"且不要原生音频 → kling3 升为主推

─────────────────────────────────────────
STEP 3 ─ 派主模型（不预构造 fallback 链）
─────────────────────────────────────────
主模型     = 候选池排序后第一个 → 复杂/多镜头/品牌/一致性任务走选模确认 ask_user
                                  （主推 + 备选一次性列给用户拍板）
备选候选池 = 候选池剩余按同序（仅供主模型失败时 ask_user 呈现，不写进 task_description、不自动重试）
候选池为空 → ask_user 调需求（如放宽时长/关掉音频参考/改成首尾帧锁帧）

─────────────────────────────────────────
STEP 4 ─ 配生成参数
─────────────────────────────────────────
□ 输入模式：reference（图当内容参考，不锁起止帧）或 first-last-frame（必须从该图首/尾）
□ 原生音频（仅 seedance2.0）：
    用户没要求自定义音频 → 默认开模型自带音画同出（generate_audio: on）
    用户要换音色 / 独立配音 / 加 BGM → 关掉音画同出，走独立音频流程（audio agent）
    △ BGM 永远走独立后配（seedance2.0 音画同出不含 BGM）

─────────────────────────────────────────
STEP 5 ─ 多镜头 clip 规划（主脑负责，不机械二分）
─────────────────────────────────────────
综合判断：总时长、所选模型单 clip 上限（seedance2.0 4-15s / kling3 短段）、用户分镜的叙事结构（幕/场景边界）。

  case 1 ─ 总时长 ≤ 单 clip 上限
      → 1 个 clip：整段（含分镜/时间戳）打包派给 video agent，模型内部切镜头
        （seedance2.0 multi-shot；开销小、镜头间一致性最好）
  case 2 ─ 总时长 > 单 clip 上限
      → 按用户脚本的自然幕/场景边界拆 N 个 clip（每个 ≤ 上限）
        主脑发 N 次并行调用（或一次数组载荷），最后由 canvas agent 拼时间线
  case 3 ─ 普通单段（无多镜头性质）
      → 1 个 clip，1 次调用

△ 拆分按叙事切，不要按 ceil(总时长 / 上限) 硬除。
   绝对禁止：把同一角色的连续台词跨 clip 拆开（见 seedance-multi-ref.md §硬约束）。
```

---

## 5. 反模式（面向主脑派单）

| 反模式 | 后果 | 正确做法 |
|---|---|---|
| × 派单不写 `model` 字段（让 sub-agent 自己选）| sub-agent 上抛 `ask_user_for_model` 白跑一趟 | 按 §3/§4 选主模型，写 `model: X` |
| × 派单预写 fallback 链（`fallback: A,B,C`）| sub-agent 静默换模型，用户为没看见的决策买单 | 只写 `model: X`；失败由主脑 `ask_user` 按需问（铁律3）|
| × 要带对白的视频却派 `kling3` | kling3 哑视频，对白丢失 | 音画同出只有 `seedance2.0`（§2 硬约束1）|
| × 多参考 i2i 任务的备选塞了不吃参考图的退化项 | 参考丢失、身份/产品崩 | 备选必须 max_refs ≥ 原任务、真 i2i（铁律1）|
| × 只按签名选模、不做 cross-check；或参数变了（时长/输入模式/参考数）沿用上轮选型 | 网关报错才被动失败、反复试错烧配额 | 派单前/参数变化后跑铁律2 cross-check |
| × 多视角设定图候选池放了 `nano_banana_pro` | 多视角网格布局不稳、视角错乱 | 设定图只在 gpt_image_2/gemini-2.5-flash-image 间选（§3.3）|
| × 多镜头按 ceil(总时长/上限) 机械二分 | 在叙事中段硬切，镜头割裂 | 按幕/场景边界拆，禁跨 clip 拆连续台词（§4 STEP5）|
| × 把 BGM 指望 seedance2.0 音画同出一起出 | seedance 音画同出不含 BGM | BGM 走独立后配（audio agent）|

---

## 6. 与其它知识的关系
- 派单载荷怎么写 → `agents/orchestrator.md` §5（task_description ≠ prompt）。
- 选了模型后怎么写它的 prompt → `model-prompts/` 对应档案（gpt-image-2 / nano-banana / seedream / seedance-2 / kling）。
- seedance2.0 多镜头/多参考视频的细则 → `references/model-routing/seedance-multi-ref.md`。
- 通道/付费红线 → `contracts/relay-routing.md`（线 A 文本 / 线 B 媒体 + 付费人在环）。
- 角色/商品一致性的参考图强绑 → `contracts/character-ref-guard.md`。
