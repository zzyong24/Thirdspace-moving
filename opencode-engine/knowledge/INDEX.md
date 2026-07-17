# 知识索引（啊机创作前先读这张地图）

> 这是啊机梦工厂 opencode 大脑（啊机）的知识地图。**你不必把这些全塞进脑子**——创作时按需用 `read` 工具读对应文件即可。路径相对引擎根 `D:\fanzi-opencode-engine\opencode-engine`（serve 的 cwd 就是这里，直接读得到）。
>
> 用法：判完品类 → 读对应 `workflows/<品类>/workflow.md` → 命中某步再读该品类 `reference/` 下的细节 → 涉及锁脸/落盘等红线时读 `contracts/` → 临到选模型读 `model-prompts/` → 填视觉参数读 `references/visual/`。**读出来的才算数，没读到别编。**

---

## 一、契约（红线 · contracts/，最高优先，冲突时以它为准）

| 文件 | 管什么 | 什么时候读 |
|---|---|---|
| `knowledge/contracts/baseline.md` | 全局五条红线（付费必确认/不臆造/语言一致/不存C盘不破资产链/各管各域） | 任何花钱或落盘动作前 |
| `knowledge/contracts/character-ref-guard.md` | 角色一致性·锁脸（身份必询+参考图强绑+面部受光底线） | 涉及"同一个人/角色"反复出现时 |
| `knowledge/contracts/output-format.md` | 输出协议（给用户的输出克制纪律 + 回执字段） | 输出可见文字、整理产物时 |
| `knowledge/contracts/anti-loop.md` | 防死循环 / 永不死等 | 怀疑自己在重复时 |
| `knowledge/contracts/canvas-discipline.md` | 落盘与画布资产链纪律 | 写/挂画布节点前 |
| `knowledge/contracts/read-before-ask.md` | 先读后问门禁 | 想问"画布上有什么"之前 |
| `knowledge/contracts/relay-routing.md` | 付费链路 / 中转选路 | 排查生成链路时 |

---

## 二、品类工作流（剧本 · workflows/，按品类按需读）

| 品类 | workflow 路径 | 什么时候走 | 该品类参考库 reference/ |
|---|---|---|---|
| 通用母模板（兜底） | `knowledge/workflows/general/workflow.md` | 意图模糊/跨界/一次性/品类判不准；**含 §4 可视化总纲，所有品类共用** | —— |
| 短剧·漫剧（王牌） | `knowledge/workflows/drama/workflow.md` | 多镜头连续叙事、有剧情/人物弧 | FZ-VPS-段级规范 / 分镜表规范 / 对话与锚定锁定 / 资产规划与绑定 / 风格skill写法 |
| MV（音乐视频） | `knowledge/workflows/mv/workflow.md` | 给定歌曲/音乐，画面跟着卡点走 | MV提示词与可视化 / MV模式与意图 / 分镜套路与镜头密度 / 卡点对齐与后期工程 / 音乐结构与卡点 |
| 广告·TVC | `knowledge/workflows/ad/workflow.md` | 给定产品/品牌，要有说服意图的广告短片 | 产品保真与文案纪律 / 广告类型结构库 / 落版与slogan排版规范 / 视觉调性映射库 |
| 电商图 | `knowledge/workflows/ecommerce/workflow.md` | 给定商品，要电商平台用的成套静态图 | 主图直渲配方速查册 / 单图与组图质量标准 / 品类出图手册 / 平台规格表 / 电商可视化光影规范 / 组图编排 |
| 海报 | `knowledge/workflows/poster/workflow.md` | 平面海报：主视觉 + 标题文案排版 | 封面与缩略图主视觉配方册 |
| KOC 口播 | `knowledge/workflows/koc/workflow.md` | 真人口播/种草短视频 | deepfake-guard / hook-decision / image-analysis / shot-craft / vo-craft |

> 品类边界速查：产品**视频**=ad；产品**静态图**=ecommerce；产品+大标题平面=poster；音乐主导=mv；剧情主导=drama；都不命中=general。路由细则见 `knowledge/workflows/README.md`。

---

## 三、模型档（选型 · model-prompts/，临到生成才读）

| 文件 | 用途 |
|---|---|
| `knowledge/model-prompts/README.md` | 模型选型总览 |
| `knowledge/model-prompts/nano-banana.md` | 图像模型（nano-banana / 香蕉） |
| `knowledge/model-prompts/gpt-image-2.md` | 图像模型（gpt-image-2） |
| `knowledge/model-prompts/seedream.md` | 图像「电影质感风格」知识（△ 中转站无 seedream 模型，调用用 `gemini-2.5-flash-image` 或 `gpt_image_2`） |
| `knowledge/model-prompts/seedance-2.md` | 视频模型（seedance 2） |
| `knowledge/model-prompts/seedance-2-fast.md` | 视频模型（seedance 2 fast，便宜快） |
| `knowledge/model-prompts/kling.md` | 视频模型（kling） |

> 选模型时按"要不要参考图/几张参考/文字渲染需求/时长"对照模型档选，别预设 fallback 链。真实可调的生成工具只有 `generate_image` / `generate_video`（model 参数填模型 id）。

---

## 三·B、选模与编排（references/model-routing/ + references/orchestration/，主脑临派单时读）

| 文件 | 管什么 | 什么时候读 |
|---|---|---|
| `knowledge/references/model-routing/models.md` | 选模唯一真相源：图像/视频能力矩阵 + 4 条选型铁律（用户指定优先/能力保留/cross-check/不预构造fallback）+ 任务签名优先级链 + 视频选型过滤算法 | 主脑每次派图/视频、临派单选模时 |
| `knowledge/references/model-routing/seedance-multi-ref.md` | seedance2.0 多镜头叙事视频：批量派单≠顺序执行、每镜参考/音色映射、音画同出+BGM后配、台词密度等硬约束、排错表 | 多镜头叙事视频/短剧成片选 seedance2.0 多参考时 |
| `knowledge/references/orchestration/canvas-workflow.md` | 主脑端画布工作流：编辑/重生/续写链回源节点（sourceNodeId）、多节点合并/拼接先定位候选集 | 任务涉及画布已有节点编辑或多节点操作时 |
| `knowledge/references/orchestration/cross-modal-coordination.md` | 多模态协调：音画意图下发、跨模态情绪同步、字/秒时序换算 | 项目含 ≥2 种模态（视频+音频/图+视频/含旁白视频）时 |

> 限定模型（用户拍板，调用真实 id）：视频走 `seedance_2`（音画同出基座，默认快档 `seedance_2_fast_480p`）+ `kling_3_audio`/`kling_3_silent`/`kling_3_omni` + **`veo_3_1-fast`（漫剧/解说漫/对白漫·固定8s·原生音频·参考图≤3 或 首尾帧，2026-06-20 放开·见 `model-prompts/veo.md`）**；图像 `gemini-2.5-flash-image`(nano banana)/`nano_banana_pro`/`gpt_image_2`（△ 无 seedream，要其风格用 `gemini-2.5-flash-image` 或 `gpt_image_2`）；音频走中转站（BGM 单独后配）。其它模型（vidu/sora 等）稳定后再加。

---

## 四、视觉参考（填可视化参数 · references/visual/）

| 文件 | 填哪个槽 |
|---|---|
| `knowledge/references/visual/lighting.md` | 光线（方向/软硬/色温K/对比/介质） |
| `knowledge/references/visual/color.md` | 色彩（色相/饱和度/明度） |
| `knowledge/references/visual/composition.md` | 构图（景别/机位/焦段/景深） |
| `knowledge/references/visual/materials.md` | 材质（反光率/粗糙度/介质颗粒） |

> 这四件套是"可视化参数化铁律"的具体配方来源。写画面 prompt 卡壳时来这查物理参数，绝不退回文学比喻。

---

## 四·B、资产一致性（references/assets/，裁资产 + 跨图跨镜跨项目保一致）

| 文件 | 填哪个槽 |
|---|---|
| `knowledge/references/assets/asset-extraction.md` | 入口判定：哪些人/物/景该单独出资产、状态怎么拆、链式/独立顺序 |
| `knowledge/references/assets/character-consistency.md` | 单角色锁脸：i2i 保身份、身份增强词矩阵、anchorText 双锚点、真人脸链路 |
| `knowledge/references/assets/character-features.md` | 多参考图防污染：每张参考图允许取什么、@/ImageN 对位、pose transfer 白名单 |
| `knowledge/references/assets/style-consistency.md` | 整项目风格锁：STYLE LOCK + 单一媒介 + NOT 排除其它媒介、防漂移 |

> 索引与共用边界见 `knowledge/references/assets/INDEX.md`。本组多为判定/规划（不花钱），真正出卡才由 image agent `generate_image` 出（付费，并入资产闸）。多视角 turnaround 设定图（三/四视图 sheet）规划中 · Phase3 补，当前出单张定妆照/单图。

---

## 五、真实工具清单（唯一真相 · 写知识/派单只准用这些）

> 旧 `knowledge/agents/` 角色档案**已删除**——它把 `dispatch_sub_agent` / `canvas_write_node` / `canvas_group_nodes` / `load_workflow` 等**啊机根本没有的工具**当真声明，连续把多个 agent 带歪。真实可调工具**只认 MCP 源码**（`mcp/server.mjs` / `canvas_tools.mjs` / `media_tools.mjs` / `editing_tools.mjs`），别的一律是杜撰：

**媒体生成线**（出网·扣费·必经付费确认）：
- `generate_image` —— 文/图生图，`model` 填 `gemini-2.5-flash-image`(俗称 nano banana，默认/最便宜) / `nano_banana_pro`(或 `gemini-3-pro-image-preview`，更高保真) / `gpt_image_2`。△ 中转站无 seedream/裸 nano_banana 模型，要"电影质感"风格用 `gemini-2.5-flash-image` 或 `gpt_image_2`
- `generate_video` —— `model` 填 `seedance_2_fast_480p`(默认快档) / `seedance_2`(音画同出基座及变体) / `kling_3_audio`·`seedance_1_5_pro_audio`(唱演/音频驱动) / `kling_3_silent`·`kling_3_omni`(纯画面) / `omnihuman_1_5`(数字人)；**已支持** `first_image`/`last_image`(首尾帧)、`reference_images[]`(多参考图·锁角色)、`reference_audios[]`(喂 `omnihuman_1_5` 数字人 / `kling_3_audio` 唱演做对口型)、`ratio`
- `query_video_task` —— 轮询视频任务，纯读不扣费
- `edit_image(image, prompt)` —— 改图/局部重绘，`model` 默 `flux_kontext_pro`，源图走 `image`(公网URL)。付费·确认闸
- `generate_music(prompt[, instrumental])` —— 出音乐/BGM(Suno，`model` 默 `suno_music`/`mv` 默 `suno-v5`)，异步~2-3分钟。付费·确认闸 / `query_music_task(task_id)` —— 轮询音乐任务纯读不扣费

**感知/探测线**（read_media 廉价 LLM·无确认闸；probe 纯本地免费）：
- `read_media(image, focus?)` —— 看图：视觉模型描述参考图真实画面/色/构图、首帧自检、锁脸核对。只读理解
- `probe_media(url)` —— 读视频/音频**真实时长**/尺寸/帧率/有无音轨（本机 ffprobe，免费）。拼接/卡点前先用它拿真实时长

**剪辑后期线**（本机 ffmpeg·不出网·不扣费·成片落**本地路径**）：
- `merge_videos(clips[])` —— 按序拼接多段视频成成片（自动统一分辨率/帧率/音轨）
- `embed_audio(video, audio, mode?)` —— 给视频配音轨：replace 替原声 / mix 垫 BGM

**画布写入线**（不出网·不扣费·可撤销）：
- 读 `canvas_list_nodes`/`canvas_get_node`；写 `canvas_create_node`/`canvas_update_node`(传nodeId走patch)/`canvas_set_node_result`；编排 `canvas_connect_nodes`/`canvas_group_recent`(传nodeIds即手选编组)/`canvas_relayout_group`

**文件只读**：`read` / `list` / `glob` / `grep`。

> △ 真实暴露名带 `fanzi_` 前缀（`fanzi_edit_image` / `fanzi_generate_image`）——prose 用**简称**指代同一工具。派子角色用 `task`（**不是** `dispatch_sub_agent`）；读 workflow/知识用 `read`（**不是** `load_workflow`）。
>
> **◇ 仍规划中（绝不当现成可调）**：独立 TTS 旁白 `generate_speech`——**上游 Geeknow 账号不支持音频输出**（gpt-4o-audio/tts-1 真测 503/404），待换 TTS 上游渠道；当前替代=`generate_video` 用 `seedance_2` 音画同出（对白/旁白/音效随视频生成）。音乐 `generate_music`(Suno) **已可用**（见上）。对口型/数字人**已可用**=`generate_video` 配 `omnihuman_1_5` + `reference_audios`（不是独立 lip_sync）。时间线/转场 `timeline_*` 未建，当前用 `merge_videos`+`embed_audio` 组合。读时长用 `probe_media`（不是 audio_meta）。
