# 导演库索引（references/directing/）

> 导演层 = "怎么把已写好的故事/剧本变成有镜头语言的画面"。写分镜、拆镜头、把文学剧本转成 shot list / 镜头组、逐镜生成 clip 之前，按下表读对应文件。
> 上游（故事写得好不好、人物弧光、对白）属编剧层；下游（参数物理化）属 `references/visual/`；工程落地（11 区块提示词）属 `workflows/drama/reference/FZ-VPS-段级规范.md`。

## 本目录文件

| 文件 | 管什么 | 什么时候读 |
|---|---|---|
| `视听语言手册.md` | 景别系统 + 景别铁律 L1-L9 + 运镜情绪映射 + 台词情绪标注 + 四要素深度 + 状态延续审计 + 跳切≥2级 + 长台词反应镜头 + 三拍法 + 开篇/结尾爆款镜头库+决策树 + 6字段分镜表 | 任何拆镜头/写分镜前必读（视听语言基础） |
| `storyboard-discipline.md`（分镜纪律） | 从文学剧本拆专业可执行分镜表：逐镜写作规则 + 镜头组拆分信号 + 三拍法 + 状态延续 + 黑盒自检 + Seedance Gate | 把剧本拆成分镜表时 |
| `seedance-shortgroup.md`（分镜组派单） | 分镜表→分组→资产打包→可派单段→逐组生成→审核→拼接（导演全局调度）+ 9 条 Prompt 规则 + @标记映射 + 中英映射 | 把多镜头叙事派成 seedance 视频时（STEP 3→7 间） |
| `图生视频规范.md` | I2V 4 模式 + 5字段单镜 prompt + 一镜一请求 + 子帧切分 + 参考图分配 + 动作能力红线表 + 累加法拼接 | 用户要逐镜单生 clip / 把图动起来 / 首尾帧生成 |
| `montage-theory.md`（蒙太奇理论） | 爱森斯坦五类蒙太奇（节拍/韵律/调性/泛音/理性）+ 广告类型映射 + AI 视频 Match Cut + 落地到 generate_video 段间承接 | 要让镜头组接产生新含义、卡点、剪辑节奏更丰富时 |
| `n-grid.md`（N 宫格故事板） | 一张多格图（叙事预览/子帧/表情包）+ 比例推导 + 逐镜子帧 + 选格转 I2V 关键帧 | 要一张 N 格故事板 / 角色多表情 / 逐镜子帧预览时 |

> 覆盖对标：本目录 6 文件对应 MiniMax 导演库 6 文件全集（视听语言手册 / 分镜纪律 / 分镜组 / I2V 规范 / 蒙太奇 / N 宫格），逐文件补齐。

## 与外部知识的链路

- 工程落地（决策→11区块提示词）：`workflows/drama/reference/FZ-VPS-段级规范.md`
- 短剧分镜表字段/对话锚定/资产绑定：`workflows/drama/reference/` 下 分镜表规范 / 对话与锚定锁定 / 资产规划与绑定 / 风格skill写法
- 物理参数配方：`references/visual/lighting.md` / `color.md` / `composition.md` / `materials.md`
- 视频模型档：`model-prompts/seedance-2.md` / `seedance-2-fast.md` / `kling.md`
- 图像模型档（N宫格出图/子帧）：`model-prompts/nano-banana.md` / `seedream.md` / `gpt-image-2.md`
- MV/koc 品类专属镜头套路：`workflows/mv/reference/分镜套路与镜头密度.md` / `workflows/koc/reference/shot-craft.md`
- 广告类型结构（蒙太奇↔广告映射的另一半）：`workflows/ad/reference/广告类型结构库.md`

## 真实工具红线（导演库全文遵守）

本库映射的工具只认啊机真实持有：`generate_image` / `generate_video` / `query_video_task` + `canvas_list_nodes` / `canvas_get_node` / `canvas_create_node` / `canvas_set_node_result` / `canvas_update_node` / `canvas_connect_nodes` / `canvas_group_recent` / `canvas_relayout_group` + 文件工具 `read`/`list`/`glob`/`grep`。

参考图绑定走提示词内【锚定槽位】文字声明（`图片N=角色锚定：<名>` + `（名｜reference）`标记），发送前由引擎按绑定面板**导出**为派单字段 `reference_image_paths`（数组，顺序=声明顺序，R4 声明=实发）+ `firstFrameUrl`（role=first_frame 槽导出）+ `duration`（4~15s 本地校验）+ 音频参考（seedance_2 `audio_reference=true` 才实发）。**`first_frame_image_path` / `hub_upload_to_cdn` 不是啊机工具，不写。**

音频/剪辑（TTS 配音/配乐生成/拼时间线/补帧/转场特效）的统一工具链啊机未建，规划中 Phase3 补——遇到时如实告知用户"能力在路上"，绝不假装有；已有音频文件才绑进音频槽。视频模型 seedance2.0（`audio_reference=true`，音画同出）/ seedance_2_fast / kling3 / **veo（`veo_3_1-fast`·漫剧/解说漫·固定8s·原生音频·参考图≤3或首尾帧，2026-06-20 放开）**。
