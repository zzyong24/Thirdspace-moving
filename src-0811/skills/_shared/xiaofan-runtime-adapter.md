# 媒措Moving运行适配契约

本文件只替换基础设施，不改写作者的业务流程、提示词、输出结构、确认门禁、校验规则、连续性规则和失败恢复语义。

## 权威顺序

1. 当前模式 `references/author-workflow.md`：作者业务流程事实源。
2. 作者随包 `prompts/`、`references/`、可执行的本地确定性 `scripts/`：提示词、schema、协议和机械校验事实源。
3. 本适配契约：媒措Moving的模型、路径、账号和命令边界。
4. `{{ENGINE_DIR}}` 下的现有引擎：唯一允许提交模型服务任务的运行实现。

发生冲突时，只允许本文件覆盖作者旧网络地址、API Key 名称、taskCode、CLI 路径、模型目录和工作台路径；不得借适配之名缩短作者提示词或省略生产阶段。

## 模型与账号边界

- 所有文本、图片、视频、音频和分析请求都必须走媒措Moving当前登录账号及中转站。
- 禁止直接请求作者旧网络服务或旧 OpenAPI，禁止读取或要求旧作者 API Key。
- 当前客户可用模型以带客户令牌的中转站 `/v1/models` 为事实源；图片和视频提交前仍需通过媒措Moving能力表校验接口类型、时长和参考素材上限。
- 作者模型名是能力意图，不是可盲传的真实 SKU。使用界面选中的 `{{IMAGE_MODEL}}`、`{{VIDEO_MODEL}}`，或中转站实时可见且媒措Moving已适配的等效模型。
- 桌面主进程会在每个会话末尾注入 `RUNTIME_MODEL_SELECTION`，并把同一份无密钥快照写到工程 `.shotfun/runtime-model-selection.json`。这份运行时选择高于作者示例命令、旧 `project_config`、旧 storyboard、旧 `generation_units.videoModel` 和旧 prompt manifest；发现不一致时更新新产物里的模型字段，不改作者提示词正文。
- 不得用临时 curl、PowerShell、浏览器命令或自写脚本重复探测 `/v1/models`，也不得因为临时探针没有携带当前客户令牌就宣称“模型数为 0”。直接使用当前运行时模型调用媒措Moving活动入口；真正付费前由活动引擎使用主进程注入的登录令牌完成可用性与能力预检。
- 媒措Moving活动引擎会让 `SHOTFUN_IMAGE_MODEL`、`SHOTFUN_VIDEO_MODEL` 覆盖旧命令中的冲突 `--model`。这是模型 SKU 适配，不是提示词改写；禁止因此删减、压缩或重写作者正式提示词。
- 作者后端持有的 `character_design_new`、`set_design`、`prop_design` 及三个英文版没有随包提示词。不得伪称获得原版隐藏提示词，也不得直接提交旧 taskCode。短剧基础资产改用媒措Moving明确标注的 `xiaofan_*_design_v1` 等效模板与 `identify-assets.mjs`；这些模板只复现公开输入输出契约，不冒充作者原文。

## 媒措Moving命令映射

| 作者能力意图 | 媒措Moving运行入口 |
| --- | --- |
| 图片生成 | `node "{{ENGINE_DIR}}/gen-image.mjs"` |
| 图片编辑/参考图生图 | `node "{{ENGINE_DIR}}/gen-image-edit.mjs"` |
| 视频生成 | `node "{{ENGINE_DIR}}/gen-video.mjs"` |
| 视频分析 | `node "{{ENGINE_DIR}}/analyze-video.mjs"` |
| ASR | `node "{{ENGINE_DIR}}/asr-audio.mjs"` |
| 视频处理 | `node "{{ENGINE_DIR}}/video-processing.mjs"` |
| 抽帧 | `node "{{ENGINE_DIR}}/grab-frame.mjs"` |
| 拼接 | `node "{{ENGINE_DIR}}/assemble.mjs"` |
| TTS | `node "{{ENGINE_DIR}}/tts.mjs"` |
| 角色/场景/道具基础识别 | `node "{{ENGINE_DIR}}/identify-assets.mjs"`；默认只编译计划，当前会话生成后用 `--apply-responses`，无人值守且用户确认后才用 `--execute` |
| 通用批量队列 | `node "{{ENGINE_DIR}}/batch-run.mjs"`，默认只 dry-run，确认后才加 `--execute` |

需要把作者能力计划转换成媒措Moving批量任务时，先运行 `node "{{ENGINE_DIR}}/shotfunclaw-adapter.mjs" --plan <author-plan.json> --image-model "{{IMAGE_MODEL}}" --video-model "{{VIDEO_MODEL}}"`。该编译器只生成 dry-run 计划，负责阻断旧 ShotFun 地址和未公开的后端 taskCode，不会自行提交付费请求。

作者源码归档只用于核对原业务语义，不得直接执行其中的旧网络提交路径。

## 短剧活动路径完整性

作者工作流中的业务步骤保留，但短剧运行时必须使用下列已经接入模型服务的活动脚本；不得去作者归档区找同名文件，也不得因为作者旧核心未激活就宣称整个运行内核缺失：

| 生产步骤 | 媒措Moving活动入口 |
| --- | --- |
| 基础资产识别 | `node "{{SKILLS_DIR}}/drama-gen/scripts/identify-assets.mjs" --project-root "{{WORK_DIR}}"` |
| 正式标准分镜 | `node "{{SKILLS_DIR}}/drama-gen/scripts/generate-storyboards.mjs" --project-root "{{WORK_DIR}}"` |
| 分镜分组 | `node "{{SKILLS_DIR}}/drama-gen/scripts/generate-storyboard-groups.mjs" --project-root "{{WORK_DIR}}"` |
| 分组完整视频提示词 | `node "{{SKILLS_DIR}}/drama-gen/scripts/build-video-group-prompts.mjs" --project-root "{{WORK_DIR}}"` |
| 分镜后新资产 | `node "{{SKILLS_DIR}}/drama-gen/scripts/process-new-assets.mjs" --project-root "{{WORK_DIR}}"` |
| JSON 恢复 | `node "{{SKILLS_DIR}}/drama-gen/scripts/repair-json-artifact.mjs" --project-root "{{WORK_DIR}}"` |
| 角色参考视频与音色 | `node "{{SKILLS_DIR}}/drama-gen/scripts/generate-character-reference-videos.mjs" --project-root "{{WORK_DIR}}"` |
| 分组视频生成 | `node "{{SKILLS_DIR}}/drama-gen/scripts/generate-video-groups.mjs" --project-root "{{WORK_DIR}}"` |

路径判断规则：

- 先把 `{{SKILLS_DIR}}`、`{{ENGINE_DIR}}` 和 `{{WORK_DIR}}` 替换成当前会话注入的绝对路径，再检查文件。
- 桌面主程序同时注入 `SHOTFUN_NODE_EXE`、`SHOTFUN_FFMPEG_EXE`、`SHOTFUN_FFPROBE_EXE`、`SHOTFUN_RUNTIME_ROOT`；媒体脚本必须使用随包内核，不能要求客户另装 Node/FFmpeg，也不能引用开发者电脑的盘符路径。
- `ffmpeg` 与 `ffprobe` 是一组不可拆分的媒体内核：前者负责抽帧、转码和拼接，后者负责时长与成片完整性校验。只检查其中一个不算运行环境通过。
- 安装态活动脚本位于 `app.asar.unpacked/engine` 与 `app.asar.unpacked/skills`，四个内核位于 `resources/runtime`；主代码和配置位于 `app.asar`。不得把三层目录互相替代。
- 必须检查活动 `scripts/` 和媒措Moving `engine/`，不能用归档 `author-scripts/` 的依赖缺失代表活动入口缺失。
- 文本/媒体任务先运行对应的 `--dry-run` 或免费预检；不得在未检查活动路径和 --dry-run 前宣称“适配入口缺失”“运行内核缺失”或要求用户等待开发修复。
- 只有活动文件确实不存在、模块导入真实失败或干跑返回明确错误时，才允许报告技术阻塞，并必须附上实际错误，不得自行发明阻塞项。

## 提示词与画幅

- 作者正式提示词原文必须保留，运行参数通过结构化输入追加，不得为了速度改写、压缩或删除细节。
- 图片画幅必须明确写进最终图片提示词。中转站模型支持请求级尺寸时，可以同时传 `--size`，但请求级参数不能替代提示词中的比例描述。
- `@imageN`、视频参考、音频参考的顺序必须由 manifest 决定；不得在提交时临时换序。
- 最终视频提示词必须来自作者规定的结构化中间产物和渲染/编译步骤，禁止退化成一句剧情摘要。

## 状态、扣费与恢复

- 使用媒措Moving工程内 `.shotfun/` 保存任务号、输入哈希、产物和恢复状态；普通用户回复不展示该内部目录。
- 任何付费批量任务必须先给出 dry-run/生产计划并得到用户明确确认。
- 已获得任务号的任务只轮询或续取，禁止重新提交；部分成功时先保留成功产物，再报告失败项。
- 批量图片中的角色、场景、道具等独立任务必须逐项隔离：单张遇到 502/网关故障时记录 request id 和失败项，继续尚未提交的其他独立图片；不得因为第一张失败就终止整批。502 是否已被上游受理不明确，因此失败项不自动重交，核对扣费/任务记录后再安全续跑。
- 图片、视频和音频生成都必须先写任务状态，再提交付费请求。

## 智能范围、质量闸与并发

- 全部模式先遵守 `_shared/ai-director-autopilot.md`：模式、模型、时长、画幅、批次和并发优先由 Codex 根据输入证据自动决策。免费且可逆的生产阶段连续推进，不逐步打扰普通用户。
- 不要把并发数、批次大小、任务范围等技术选择全部甩给普通用户。Codex 必须先根据待处理数量、依赖关系、实时价格、账号余额和已有成功/失败记录给出一个默认建议，用户通常只需确认一次。
- 正式视频生成建议出现前，必须确认分镜结构、角色/场景/道具参考图、分镜图/生成单元对应关系、最终视频提示词、模型素材限制和实时价格全部通过。任一项未通过时只报告需要修复的内容，不得展示可点击的付费执行建议。
- 默认确认文案应直接说明：“建议生成多少段、预计费用、同时在途多少个”。同时提供“先试 2 段”和折叠的高级调整，但不要强迫用户逐项配置。
- 用户确认“全部生成”时，确认范围内几百个独立任务也应进入同一个可续跑队列；并发任务池完成一个就补一个，直到范围完成。软件不得写死 2、30 或 50 的提供商并发上限；实际并发只取用户/项目配置、待生成数量和真实依赖关系的较小值。
- 中转站没有固定并发上限。没有用户历史配置时，可把已实测稳定的 30 路作为智能建议起点，但这只是建议值，不是硬上限。用户明确要求更高并发时按其要求执行并记录本次值。
- 图片、提示词构建和视频片段中互不依赖的任务都使用同一原则并发；`tail-frame-bridge` 等明确依赖上一个产物的单元必须保持顺序，不能为了并发破坏连续性。
- 余额不足以覆盖全部已知费用时，智能建议自动收窄为余额可覆盖的前 N 个安全任务，并明确说明原因；不得静默超额提交。

## 用户界面

- 只保留全能、短剧、转绘、口播、电商五个首页入口。
- `universal` 只是路由器，不复制其他模式的业务规则。
- 作者归档路径、内部 skill id、旧品牌名称和兼容状态目录默认不向普通用户展示。
