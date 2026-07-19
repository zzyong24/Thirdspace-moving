---
name: shotfun-core
description: ShotFun 共享核心能力包，提供 OpenAPI 调用规范、模型目录、CLI/service 入口、成本判断、输出约定和底层媒体能力。它不包含具体业务流程实现。
---

# ShotFun Core

ShotFun Core 面向 AI 内容生产场景，提供共享原子服务和底层媒体能力，包括图片生成、图生视频、语音生成、视频处理、素材管理、视频分析、字幕和本地 workflow runtime。它负责 ShotFun OpenAPI 的调用规范、模型选择、成本判断、输出约定和 CLI/service 入口，不承载具体业务流程实现。

它适合作为其他内容生产能力的共享依赖：当需要调用图片、视频、音频、视频处理、视频分析、字幕、素材管理、账户余额查询或底层多步骤 workflow 时，读取本文档和 `references/` 中的对应说明，再使用 `scripts/cli/*.js` 或 `scripts/services/*.js` 完成调用。

把本文档视为共享核心协议：先确认要调用的底层能力，再读取对应 reference，最后按所选 CLI/service 的交付约定汇报最终产物、关键参数和必要的中间产物。

## 回复语言与用户展示规则

- 如果用户用中文提问或给中文素材，面向用户的自然语言回复必须使用中文，不要夹杂英文解释。只有模型 key、命令、文件路径、环境变量、JSON 字段、API 名称、URL、专有品牌名等不可翻译标识可以保留原文；需要出现时，先用中文说明它的作用。
- 面向用户的生产计划必须用小白能看懂的中文步骤名，不要把内部字段名直接展示给用户，例如不要把 `reference_images`、`group_videos`、`audio_or_tts`、`local_post`、`paidStages` 当作表格里的步骤名称。
- 常用用户可见步骤名：
  - `剧本和分镜整理`：把用户剧本整理成标准分镜和视频分组。
  - `画面参考图`：生成角色、场景、关键道具的参考图，后续视频用它们保持画面一致。
  - `正片视频生成`：按分组生成真正的视频片段。
  - `加字和合成成片`：本地添加标题、字幕、屏幕文字、音效微调，并合成为最终视频。
  - `单独配音`：只有用户要求精确旁白、指定声音、替换原声，或所选视频模型不能生成可用声音时才出现；默认不要列入主方案。
- 如果主方案选择 SD 2.0 系列视频模型，且声音可以随视频一起生成，用户可见的主计划里不要再列“音频 / TTS / 配音”步骤，也不要用“0 积分”占一行解释；只需在“正片视频生成”的说明里写清楚“声音随视频一起生成”。单独配音只能作为用户明确要求时的可选增强。
- 如果用户没有明确要求更便宜、更快或更高清，SD 2.0 系列图生视频默认优先使用 `sd2.0-720p`。不要因为 `sd2_mini_720p` 更便宜或 `sd2.0-fast-720p` 更快就默认替换；只有用户表达“先省钱 / 低成本 / 草稿 / 试试 / 快速出片”时，才推荐价格更低或更快的候选，并先让用户确认。
- 如果主方案选择 SD 2.0 系列视频模型，且参考图片或参考视频里包含真人、真实人脸、口播人物、演员、模特、主播或用户本人，必须先走素材报白：使用 `--asset-mode asset`，让 `video-generate.js` 先创建或复用资产组、把参考图片/视频转成 `Asset://...` 引用后，再提交 SD2 视频生成任务。不要把真人参考素材用普通 direct URL 直接传给 SD2 模型。
- “本地后期”这类内部说法面向用户时统一写成“加字和合成成片”，并说明它不消耗 ShotFun 积分。
- 面向用户的模型选择表要短，目的是帮用户选模型，不要重复主方案表里的步骤名、数量、产物等信息。优先使用 `方案 / 建议 / 预计积分 / 适合情况 / 取舍` 这类决策列；完整的数量、单价、小计和风险明细可以写入 JSON 或 manifest。

## 分层架构

本核心包按共享能力组织：

1. `SKILL.md`：核心说明。负责解释共享规则、原子服务、模型选择、成本判断和输出约定。
2. `references/`：调用约定、模型目录、输出格式、常见问题和能力说明。
3. `scripts/services/`：atomic services。API 级原子调用服务，例如图片生成、参考图生视频、TTS、视频处理、视频分析、资产管理等。
4. `scripts/cli/`：面向人类和 Agent 的命令行入口。
5. `scripts/workflows/`：需要多步骤编排时使用的底层 workflow runtime。

选择原则：优先使用明确的 CLI 或 atomic service；只有需要多步骤编排时，才使用 workflow runtime。

## 前置检查

调用 ShotFun 之前：

1. 确认用户目标：完整工作流、单个任务产物，还是原子能力调用。
2. 读取 `references/calling-conventions.md`（环境变量、输出目录、安全约束）和 `references/output-conventions.md`。
3. 如果在 `shotfun-output/`、`manual-inputs/` 或用户指定路径中发现可能相关的历史 run、`latest.json`、`manifest.json` 或已生成产物，不要自动接着历史 run 做，也不要直接复用其中的最终成品、参考图、视频或输入文件。先用简短信息向用户确认：候选 run 的 `project/runId`、状态、更新时间、为什么可能相关、可复用的主要产物，并明确询问“是否接着这个 run / 复用这些产物继续做”。只有用户明确说“继续 / 接着这个 / 复用 / 用这个 run / resume <run-id>”后，才可以按历史 run 恢复或复用；否则按本轮输入新建 run。
4. 对会创建项目或新建 workflow run 的视频生产流程，必须先确认项目配置，再进入分镜、生产计划或付费任务。项目配置至少包含：画幅比例、视觉风格、剧中语言。不要把用户聊天语言当成剧中语言。
5. 确认运行环境中存在 `SHOTFUN_API_KEY`。在 ShotFunClaw 桌面端里，登录态中的 `apiKey` 会由 Tauri 注入为 `SHOTFUN_API_KEY`，所以不要因为用户没有手写 `.env.local` 就说缺 key。只有实际检查运行环境后仍不存在 `SHOTFUN_API_KEY`，才明确告诉用户“我现在缺少 `SHOTFUN_API_KEY`，所以还不能提交真实生成任务。你可以去 https://shotfun.cn/dashboard/api-keys 获取 API Key，拿到后直接告诉我”。可用 `--dry-run` 帮用户预览执行计划。
6. 对多步骤或含糊请求，优先使用 `--dry-run` 预演。
7. 对用户期望本轮直接拿到结果的单能力任务，使用 `--wait`。
8. 对工作流执行，只有在真实运行有成本门槛的工作流时才使用 `--confirm`，不要在 dry-run 规划阶段使用。
9. `--project-code` 传用户填写的 ShotFun 项目名称，未传时默认为 `default`；`--project-name` 只控制本地归档目录，未传时也使用 `default`。
10. 如果任务反馈余额不足、积分不足或账户余额不够，先用 `node scripts/cli/account-balance.js` 查询 ShotFun 积分余额。该查询使用 `SHOTFUN_API_KEY` / `shotfun_api_key` 调用 `/open-api/v1/account/balance`，是付费生成判断的唯一准绳；客户端会员页或设置页展示的余额只能作为 UI 信息，不能作为生产判断。余额查询结果要区分展示：`balance.balance` 是当前 API Key 所属账号自身账面余额，`frozenCredits` 是该账号自身冻结金额，`effectiveAvailableCredits` / 顶层 `credits` 是真实可提交付费任务的可用积分（子账号场景会包含父账号可用余额）。向用户说明余额时必须明确列出冻结金额，避免只说总余额或可用余额。只有 ShotFun 积分余额确认不足，或真实付费任务接口明确返回积分不足时，才停止继续提交并引导用户到 [ShotFun 充值页](https://shotfun.cn/dashboard/recharge) 充值后再继续。
11. 所有视频生成请求都必须显式传入 `aspectRatio` / `--aspect-ratio`。上层可以向用户推荐 `16:9` 等方案，但必须先将选择写入项目配置或本次执行计划，再作为明确请求参数提交；底层视频 service 和模型注册表不提供隐藏画幅默认值，缺失时直接停止，避免付费生成错误方向的成片。

凭证在 ShotFunClaw 桌面端优先来自登录态注入的运行时环境变量；脚本直跑时仍可从本地 `<cwd>/.env.local` 或 `.shotfun-agent/.env` 读取。不要把 API Key、token、私有 URL 或生成资产硬编码到 skill 文件或已跟踪文件中。

## 项目配置规则

ShotFun Claw 新建项目或新建工作流 run 时，必须把项目配置作为稳定输入保存下来，后续分镜、参考图、视频生成和本地合成都从同一份配置读取。

必须确认的配置：

- 画幅比例：只向用户展示 `横屏 16:9`、`横屏 4:3`、`竖屏 9:16`、`竖屏 3:4` 这些小白能理解的选项；内部保存为 `aspectRatio`，并可同时保存宽高预设。
- 视觉风格：通过 `scripts/services/project-config-service.js` 读取 `/member/style/list` 返回的当前会员风格列表，包含 `name`、`description`、预览图和背景色等字段；不要读取旧的 `/client/config/select_style`，也不要把硬编码或本地兜底风格当作当前风格库。没有会员风格列表时，应提示登录态或网络不可用，而不是返回旧风格。
- 剧中语言：只问故事里对白、旁白和屏幕文字主要使用中文还是英文；内部可保存为 `scriptLanguage` 或 `script_language`，用户可见写作 `中文剧本` / `英文剧本` 或 `中文` / `英文`。剧中语言不等于 UI 语言，也不等于用户和你聊天的语言。

画幅比例和剧中语言属于稳定本地枚举，不需要每次从后端获取；视觉风格属于会员配置，可能随后台更新或用户自定义变化，必须从 `/member/style/list` 读取。可以用 `node scripts/cli/project-config.js` 查看当前可用配置。若已有项目目录中存在 `project_config.json`、历史 run 的 `manifest.projectConfig`，或用户本轮已经明确给出这些配置，可以复述并让用户确认；否则必须先问清楚再新建 run。确认后把配置写入 `manifest.json`、生产计划 JSON，并用于生成提示词中的画幅、风格和语言约束。

当用户询问“有哪些视觉风格”或要求看风格图时，优先用 `node scripts/cli/project-config.js --gallery` 按当前 region 生成本地 HTML gallery，再把 `visual-style-gallery.html` 以可点击 Markdown 链接给用户查看，例如 `[visual-style-gallery.html](<local html path or file URL>)`；不要把远程预览图硬贴成聊天里的 Markdown 表格作为主要展示方式。只有 `styles.json.source` 以 `member-style-list` 开头且包含非空 `styles` 时才可作为当前风格库；旧的 `backend-config`、`local-fallback` 或空列表不能拿来推荐。Gallery 面向客户只展示风格预览图和风格名称，详细描述保存在 `styles.json` / 项目配置中供后续生图生视频使用，不在客户选择页展示。

当用户要创建自己的视觉风格时，按 Tauri 客户端的个人风格字段引导用户提供：风格名称、详细风格描述、预览图 URL 或本地预览图文件、卡片背景色 `#RRGGBB`。复述这四项并取得明确确认后，调用 `node scripts/cli/project-config.js --create-style --name ... --description ... --image-url ... --bg-color ...`；如果只有本地图片，使用 `--image-file` 让 CLI 先上传。创建成功后重新生成 gallery，并让用户用新风格的准确名称继续项目配置。

## ShotFun API Key 引导

当任务需要调用 ShotFun OpenAPI 时，先实际检查运行环境是否已经有 `SHOTFUN_API_KEY`。在 ShotFunClaw 桌面端，用户登录后通常会自动注入该变量；不要把“没有 `.env.local`”当成缺 key。只有环境中确实没有 `SHOTFUN_API_KEY` 时，才停止真实执行并用简短步骤引导用户。回复里必须同时满足下面两点：



## 需求澄清规则

当用户输入不够明确，且会影响成本、模型选择、产物质量或是否能执行时，先引导用户确认需求，不要直接猜测并提交真实任务。

必须澄清的情况：

- 缺少核心输入：例如没有提示词、没有参考图、没有口播稿、没有视频/图片 URL、没有项目名称或必要凭证。
- 输出规格不明确且会影响结果：例如图片比例、分辨率、视频时长、语言、音色、是否需要字幕、是否需要严格保留人物身份。
- 任务类型存在歧义：例如用户只说“做个视频”，但没有说明是图生视频、口播视频、单镜头视频还是完整工作流。
- 成本或执行风险较高：例如高分辨率、长视频、多步骤工作流、批量生成、会发布到外部平台。
- 参考素材的用途不明确：例如用户给了人物照片和场景图，但没有说明要换背景、合成场景、做口播图还是做视频。

澄清方式：

- 优先问 1-3 个最关键问题，不要一次性抛出长表单。
- 给出推荐值帮助用户快速确认，例如“我建议 16:9、默认模型、先 dry-run，再正式生成”；视频真实执行时仍必须把确认后的画幅作为显式参数传入，不能依赖执行层默认值。
- 如果需求可以安全默认，先说明默认假设，再执行 dry-run；真实执行前仍需确认高成本或外部发布动作。
- 如果用户已经明确说“直接生成/按你建议来”，可以使用合理默认值继续执行。

## 核心能力调用规则

如果用户明确要求使用某个 reference、workflow、atomic service、脚本或 CLI 命令，就不要再根据用户目标重新选择路径，直接进入用户点名的能力：读取对应文档或调用对应 service，并只在该能力缺失、不可用或输入不足时说明阻塞原因。

按以下顺序使用核心能力：

1. 先读 `references/calling-conventions.md` 和 `references/output-conventions.md`。
2. 根据能力类型读取 `references/model-catalog.md` 对应章节。
3. 调用 `scripts/cli/*.js` 作为命令入口，或在代码中导入 `scripts/services/*.js`。
4. 若是多步骤底层 workflow，使用 `scripts/cli/run-workflow.js` 并遵守该 workflow 的确认门禁。
5. `shotfun-core` 不维护业务流程规则；业务流程由上层能力自行决定何时调用这里的 CLI/service。

### 历史 Run 复用纪律

历史 run 可以用来节省成本和保持连续性，但不能替用户做隐含选择。只要发现一个或多个可能相关的历史 run：

1. 先暂停会改变当前交付物或消耗 credits 的动作。
2. 向用户列出最多 3 个最相关候选，包含 `project/runId`、状态、更新时间、主要产物和匹配原因。
3. 询问是否接着其中某个 run 做，还是新建 run。
4. 只有得到明确确认后，才使用 `--resume`、`reuseExistingRun`、历史 `manifest.json`、历史参考图、历史视频或历史输入文件。
5. 如果用户要求“重新做 / 新建 / 不用旧的”，即使历史产物完全匹配，也必须新建 run，最多把历史发现作为背景信息记录在本轮 manifest/notes。

## 核心能力索引

| 能力 | 优先读取 | 推荐命令 |
| --- | --- | --- |
| 一句话同时生图和生视频 | `references/model-catalog.md#单镜头工作流` | `node scripts/cli/one-shot.js ...` |
| 生成或编辑图片 | `references/model-catalog.md#图片生成` | `node scripts/cli/image-generate.js ...` |
| 将图片转成视频 | `references/model-catalog.md#视频生成图生视频` | `node scripts/cli/video-generate.js ...` |
| 生成 TTS、试听音色或声音克隆直生成 | `references/model-catalog.md#音频--tts` | `node scripts/cli/audio-generate.js ...` |
| 视频超分或去字幕 | `references/model-catalog.md#视频处理` | `node scripts/cli/video-process.js ...` |
| 分析单个视频并返回文本 | `references/model-catalog.md#video-analysis` | `node scripts/cli/video-analyze.js ...` |
| 只跑 ASR 并保存转写 JSON | `references/model-catalog.md#语音识别` | `node scripts/cli/asr-transcribe.js ...` |
| 创建 ShotFun 素材组或素材 | `references/model-catalog.md#项目素材` | `node scripts/cli/project-assets.js ...` |
| 生成一个短镜头视频 | `references/model-catalog.md#单镜头工作流` | `node scripts/cli/one-shot.js ...` |

### News Broadcast 输入纪律

当用户只说“用 News Broadcast Video Workflow 做一个播报视频”或类似请求，但没有在本轮明确给出主题、素材、JSON 路径或“复用某个历史 run”的指令时：

1. 先问用户现在想播报什么，不要在 `shotfun-output/`、`manual-inputs/` 或历史 run 里自动挑一个 JSON。
2. 可以运行 `node scripts/cli/run-workflow.js --workflow news-broadcast-video --project-name "<name>"` 生成 `needs-broadcast-input` 请求包，但不要把历史产物当作正式输入。
3. 只有当用户明确说要复用某个历史文件/run 时，才可以传 `--input-file` 指向 `shotfun-output/` 下的 JSON，并且必须同时传 `--allow-historical-input`。

只有当注册表中存在专用服务尚未支持的任务时，才把 `scripts/cli/run-template.js` 作为低层逃生口使用。

## 模型决策协议

调用任何 ShotFun service / CLI 之前，AI 必须按本协议选定 `--model` / `--kind` / `--operation`，不要让用户自己挑模型，也不要在业务文档里硬编码。

### 1. 读 catalog

每次调用前必读 `references/model-catalog.md`。该文件由 `scripts/core/dump-model-catalog.js` 从 `scripts/core/task-registry.js` 自动生成，包含所有可用 model 的 `key / priceTier / 推荐分 / 适用场景 / 能力约束 / 亮点 / 取舍`。registry 更新后必须重新运行脚本同步。

不要凭记忆调用未在 catalog 中列出的 model key。

### 2. 选 model 的判断顺序

1. **用户已显式指定**：用户消息含具体 `--model X` 或写了 model key，直接采用，不再决策。
2. **任务级硬约束**：根据输入特征过滤候选模型：
   - 有参考图 / `anchorPhoto` / `Asset://...` → 必须 `supports.referenceImage = true`。
   - SD 2.0 系列视频模型（`sd2.0-*` / `sd2_mini_*`）遇到真人参考图片或真人参考视频 → 必须选择支持 `supports.assetMode = true` 的 SD2 候选，并调用时传 `--asset-mode asset`；等待素材报白得到 `Asset://...` 后再提交视频生成。
   - 要求素材模式 → 必须 `supports.assetMode = true`。
   - 用户指定分辨率 1080P / 4K → 选 `defaults.resolution` 匹配的或显式 1080p 的 model。
   - 用户指定时长 10s → 优先固定 10s 的 model（如 `ref2v-grok-cheap`）。
3. **场景匹配**：剩余候选按 `selection.scenarios` 与用户描述做语义匹配，命中场景的优先。
4. **SD 2.0 图生视频默认**：
   - 只要候选包含 SD 2.0 系列，且用户没有明确价格、速度或高清偏好，默认选择 `sd2.0-720p`。
   - 用户表达价格敏感、只是草稿、想快速试跑时，不要直接改用 `sd2_mini_720p` 或 `sd2.0-fast-720p`；先用一句话说明质量/价格/速度取舍并让用户确认。
   - 用户表达高清、1080P、投放级画质或更高分辨率时，先复述 `sd2.0-1080p` 的高成本取舍并等待确认。
5. **预算偏好**：
   - 用户暗示「便宜 / 草稿 / 试试」→ 选 `priceTier ∈ {low, standard}` 中推荐分最高的。
   - 用户暗示「最好 / 发布 / 投放」→ 进入下面的高成本确认流程。
   - 用户未表态 → 默认走高质量，`priceTier = standard` 推荐分最高者优先；同分按 credits 升序。
6. **同分裁决**：先看 `selection.tags` 中 `default` 标签；再看 `recommendationScore`；再看 `credits` 升序。

### 3. 静默推进 vs 复述确认

**默认静默推进**（不打断对话）：

- `priceTier ∈ {low, standard, free}`
- 单次调用、`--dry-run`、`--wait` 单产物
- 用户已显式指定 model 或说过「按你建议」/「直接生成」

静默推进时 AI 仍要在最终汇报里写明实际使用的 `model` 和一句话原因（如 `model: gpt-image2 — 默认理解力最高 + 支持参考图`）。

**必须复述确认**（拦截一步，等用户回应）：

- `priceTier ∈ {high, premium}`
- model key ∈ `{sora2, *-1080p, nano-pro, nano-pro-stable, seedream5}`
- 工作流多镜头 / 批量生成 / 单次任务 ≥ 5 个产物
- 用户描述含「发布 / 上线 / 投放 / 给客户 / 给老板 / 上传到平台」
- 单次预估 credits ≥ 12

复述格式（保持简短；中文用户必须使用中文）：

```
我打算用 <model-key>（预计 <credits> 积分，<一句话原因>），需要换吗？
可选：<其他 1-2 个候选 key + 价格差异>
```

用户回复任一以下视为确认：「是 / 行 / 可以 / 继续 / 用这个 / 按你建议」。回复具体 key 视为指定。回复「换 / 不要 / 太贵」要重新决策并复述。

### 4. 决策可追溯

- 工作流（写 manifest 的场景）：把最终选定的 `model` 和选中原因写进 `manifest.json` 的 `decision` / `notes` 字段（若 runtime 暂未支持该字段，可暂留在 step sidecar）。
- 单次 CLI 调用：在最后向用户的汇报里附 `model + 一句话原因`。

### 5. 例外

- 音频、视频处理、素材管理这几类 category 没有"挑模型"的语义（key 就是 kind/operation/action），按用户意图直接选对应 `--kind` / `--operation` / `--action` 即可，不需要复述。
- 单镜头工作流的图片步骤可以默认走 `nano2`；视频步骤如果走 SD 2.0 图生视频，默认使用 `sd2.0-720p`，除非用户明确要求低成本/快速试跑或高清，并按上面的确认规则处理。

## 当前可用的任务生成能力

已端到端实现：

- 通过 `image-generate.js` 生成或编辑单张图片。
- 通过 `video-generate.js` 执行图生视频。
- 通过 `audio-generate.js` 执行 TTS/音频生成/声音克隆直生成。
- 通过 `video-process.js` 执行视频处理。
- 通过 `video-analyze.js` 执行单视频文本分析。
- 通过 `asr-transcribe.js` 只执行 ShotFun 云端 ASR，根据音频识别内容转为文字。
- 通过 `one-shot.js` 执行一句话生图 + 生视频。
- 通过 `run-workflow.js --workflow single-shot` 执行单镜头工作流。
- 通过 `project-assets.js` 创建素材组和素材。

## 批量任务执行经验

多图/多视频/多音频生成时，不要让 Agent 自己判断"这次要不要并发提交多个工具调用"——固定调用通用批量入口 `scripts/cli/batch-run.js`：

1. 把每一项的参数整理成 `items.json`（数组，字段与该 capability 单条 CLI 的参数一一对应，如 `prompt` / `model` / `imageUrls`）。
2. 调用一次：
   ```bash
   node scripts/cli/batch-run.js --capability <key> --items ./items.json --project-code <project-name>
   ```
   `<key>` 是 capability key（如 `text-to-image` / `image-to-video`，完整列表见 `scripts/core/capability-schema.js`）。并发度默认走 `SHOTFUN_CONCURRENCY`（未配置时 `50`，硬上限 `50`），需要更低并发时传 `--concurrency <n>`。
3. `batch-run.js` 内部对每一项强制 `wait: true`，逐项提交并轮询到终态，单项失败不影响其他项，最终返回 `ok`、`status`（`succeeded` / `partial_failed` / `failed`）、`summary`（total/succeeded/failed）、`runId`、`manifest` 路径、逐项 `tasks[]`（index/status/taskNo/userArtifacts/error/inputHash）和汇总后的 `userArtifacts`。
4. 当 `status=partial_failed` 时，最终回答必须先列出已成功项的视频/图片/音频链接和 `taskNo`，再列出失败项和错误原因；不要只回复失败原因（例如积分不足）而省略已成功产物。失败项如果是在创建任务前因积分不足等原因失败，可能没有 `taskNo`，这是正常情况。
5. 如果上次批量任务中途失败或中断，先按「历史 Run 复用纪律」向用户列出候选 run 并确认，得到明确确认后再传 `--resume <runId>` 跳过已成功项、只重跑 `pending`/`failed` 的项，避免重复扣费。`--resume` 时 `--project-code` 必须与该 run 首次执行时一致（resume 依赖 project-code 计算 run 目录路径），不一致会导致找不到 manifest。

适用场景：多页 PPT 图片重绘、小红书多图卡片、批量封面、任意内容多图展示图。单张图或需要人工逐张确认风格时，仍可直接调用单条 CLI 串行生成。

### 批量图片归档默认规则

对小红书、多图封面、系列海报等批量图片任务，默认不要只返回分散在各个 run 目录里的原始图片。

- 生成完成后，应额外整理一个同批次的聚合目录。
- 聚合目录下统一使用 `card-01.png`、`card-02.png` 这类命名。
- 同时提供一个 `index.json`，记录每张图的 `taskNo`、原始 run 路径、批次路径、标题和顺序。
- 如果用户明确要求保留原始 run 结构，再只返回分散路径。

暂未作为工作流实现：

- `short-drama`：把故事、角色、分镜、图片、视频和处理串成一个可恢复流程。
- `character-pack`：多视角一致角色素材。
- `video-scene`：包含多个协同镜头的单场景。
- 通过 `--fetch-remote` 下载远程产物。
- 导出可分享的 manifest 脱敏版本，隐藏私有/签名 URL。
- `scripts/core/task-registry.js` 中经过真实校验的价格；当前价格标记为 `unverified`。

不要把未支持的工作流承诺为完整自动化能力。应提供最接近的已实现路径，并明确说明限制。

## 命令模板

使用 `{baseDir}` 表示包含本 `SKILL.md` 的目录。

### 单镜头视频

默认流程：用户一句话先生成图片，再基于该图片生成视频。用户说“一句话生图和生视频”“generate an image and video from this prompt”或“make this into a short shot”时使用。

最短入口：

```bash
node {baseDir}/scripts/cli/one-shot.js \
  --project-code <project-name> \
  --prompt "A cinematic sunrise over a quiet lake" \
  --confirm
```

请求含糊或用户要求先预览时，先规划：

```bash
node {baseDir}/scripts/cli/one-shot.js \
  --project-code <project-name> \
  --prompt "A cinematic sunrise over a quiet lake" \
  --dry-run
```

使用已有图片：

```bash
node {baseDir}/scripts/cli/run-workflow.js \
  --workflow single-shot \
  --project-code <project-name> \
  --prompt "Slow camera push-in, soft morning haze" \
  --image-url "https://example.com/scene.png" \
  --confirm
```

恢复工作流：

```bash
node {baseDir}/scripts/cli/run-workflow.js \
  --workflow single-shot \
  --project-code <project-name> \
  --prompt "A cinematic sunrise over a quiet lake" \
  --resume "<run-id>" \
  --confirm
```

### 图片

```bash
node {baseDir}/scripts/cli/image-generate.js \
  --project-code <project-name> \
  --prompt "A polished product poster, Claw lighting" \
  --model nano2 \
  --wait \
  --agent-output
```

带参考图：

```bash
node {baseDir}/scripts/cli/image-generate.js \
  --project-code <project-name> \
  --prompt "Keep the character, change outfit to a black suit" \
  --image-url "https://example.com/character.png" \
  --model nano2 \
  --wait \
  --agent-output
```

### 图生视频

```bash
node {baseDir}/scripts/cli/video-generate.js \
  --project-code <project-name> \
  --prompt "Animate this character with a slow confident walk" \
  --image-url "https://example.com/character.png" \
  --model seedance \
  --asset-mode none \
  --wait \
  --agent-output
```

当请求需要素材模式参考行为时，使用 `sd-reference`：

```bash
node {baseDir}/scripts/cli/video-generate.js \
  --project-code <project-name> \
  --prompt "Animate this character, preserve identity" \
  --image-url "https://example.com/character.png" \
  --model sd-reference \
  --wait \
  --agent-output
```

### 语音 / 音频

音色按平台从 `references/voice_<platform>.json` 读取；格式见 `references/voice-catalog-format.md`。用户指定 `--voice-id` / `--voice-name` 时精确查找，未指定时自动使用该平台默认音色，并把表中的 `voiceId` 写入任务参数。

```bash
node {baseDir}/scripts/cli/audio-generate.js \
  --project-code <project-name> \
  --kind single \
  --voice-platform <platform> \
  --text "你好，这是语音生成测试。" \
  --wait \
  --agent-output
```

声音克隆后生成语音：

```bash
node {baseDir}/scripts/cli/audio-generate.js \
  --project-code <project-name> \
  --kind clone \
  --voice-url "https://example.com/voice.mp3" \
  --text "你好，这是克隆音色后的语音生成测试。" \
  --wait \
  --agent-output
```

声音克隆直生成（一次任务内完成克隆与合成）：

```bash
node {baseDir}/scripts/cli/audio-generate.js \
  --project-code <project-name> \
  --kind clone-direct \
  --voice-url "https://example.com/voice.mp3" \
  --clone-name "Narrator" \
  --voice-prefix narrator \
  --text "你好，这是克隆音色直生成的语音测试。" \
  --language zh \
  --model cosyvoice-v3-flash \
  --wait \
  --agent-output
```

### 视频处理

去字幕：

```bash
node {baseDir}/scripts/cli/video-process.js \
  --project-code <project-name> \
  --operation subtitle-remove \
  --video-url "https://example.com/input.mp4" \
  --wait \
  --agent-output
```

常用 `--operation` 值：`subtitle-remove`。

### 视频分析

```bash
node {baseDir}/scripts/cli/video-analyze.js \
  --project-code <project-name> \
  --prompt "分析视频" \
  --video-url "https://example.com/input.mp4" \
  --wait \
  --agent-output
```

`videoUrls` 是后端入参数组；CLI 中使用单个 `--video-url`，当前服务每次只允许传一个视频。

### 语音识别 / ASR

只需要 ASR JSON、不需要生成 SRT 或烧录字幕时，使用独立 ASR CLI。它会调用 `agent_asr_bailian_transcription`，把远程音频/视频 URL 或上传后的本地音频/视频 URL 写入后端入参 `videoUrls: [url]`，并把返回的 ASR JSON 保存到本地运行目录。

推荐转绘流程先从本地源视频抽取轻量音频，再把音频传给 ASR；不要为了只做 ASR 而把源视频交给 `video-subtitle` 工作流。

```bash
node {baseDir}/scripts/cli/asr-transcribe.js \
  --project-code <project-name> \
  --audio-file "source.wav"
```

远程音频：

```bash
node {baseDir}/scripts/cli/asr-transcribe.js \
  --project-code <project-name> \
  --audio-url "https://example.com/source.wav"
```

兼容远程或本地视频输入：

```bash
node {baseDir}/scripts/cli/asr-transcribe.js \
  --project-code <project-name> \
  --video-url "https://example.com/input.mp4"
```

使用约束：

- `--audio-url`、`--audio-file`、`--video-url`、`--video-file` 四选一，且只能传一个。
- 默认等待 ASR 任务完成并下载 JSON；当前真实运行不支持 `--no-wait`。
- 输出是 workflow 风格 JSON，包含 `runId`、`outputDir`、`manifest` 和 `userArtifacts[0]` 的 `asr-json`。
- 如果需要“ASR + SRT + 可选烧字幕”，再使用 `run-workflow.js --workflow video-subtitle`。

### 项目素材

```bash
node {baseDir}/scripts/cli/project-assets.js \
  --project-code <project-name> \
  --action asset-group-create \
  --name "Hero refs" \
  --description "Reference images" \
  --wait
```

```bash
node {baseDir}/scripts/cli/project-assets.js \
  --project-code <project-name> \
  --action asset-create \
  --group-id 123 \
  --url "https://example.com/hero.png" \
  --name hero \
  --asset-type Image \
  --wait
```

## 输出规则

单能力 CLI 默认返回面向任务的 JSON。当调用方需要稳定的 `userArtifacts` JSON、而不是原始 `task` 对象时，对图片、视频、音频、视频处理和视频分析 CLI 添加 `--agent-output`。工作流始终返回面向 Agent 的 JSON：

```json
{
  "ok": true,
  "runId": "20260514-031211-a1b2c3d4",
  "outputDir": "/abs/path/to/shotfun-output/...",
  "manifest": "/abs/path/to/manifest.json",
  "userArtifacts": [
    { "kind": "video", "name": "video", "url": "https://..." }
  ],
  "cost": { "estimated": 0, "currency": "CNY" }
}
```

返回图片、视频、音频结果时，默认把本地路径和线上 URL 都格式化成可点击链接；优先给本地路径，其次补充线上 URL。项目里的文本、图片、视频、音频、JSON、HTML 等文件也要用 Markdown 链接格式，例如 `[剧本/EP01.txt](剧本/EP01.txt)`、`[资产/角色/主角.png](资产/角色/主角.png)`。不要只用纯文本路径展示，聊天界面不会自动把普通路径猜成链接。

向用户汇报时：

- 优先给出来自 `userArtifacts` 或 `resultUrls` 的最终产物 URL 或本地路径，并用 Markdown 可点击链接格式输出。
- 对工作流运行，说明 `outputDir` 和 `manifest`。
- 对分组项目运行，在有帮助时说明 `projectName`、`projectSlug`，以及项目 `latest.json`/`index.jsonl` 的位置。
- 不要粘贴内部 `task` 对象、token、签名 URL 查询参数细节、原始 API 响应或大段 JSON。
- 如果 URL 看起来是签名或私有链接，告诉用户它可能会过期，并建议下载或妥善保存。

## 失败与恢复规则

- 缺少 API key、用户输入的项目名称、提示词、输入文件、URL 或必需选项：停止并报告缺失输入。
- 所有会消耗 ShotFun 积分的入口（单任务 CLI、`batch-run`、`run-workflow`、以及业务 wrapper）失败时都必须输出结构化 JSON：`ok`、`status`（`succeeded` / `partial_failed` / `failed`）、`summary`、`tasks[]` 或 `steps[]`、`userArtifacts`、`failures[]`。失败发生在创建任务前时允许没有 `taskNo`，不要为了补字段伪造任务号。
- API 任务失败：报告 `taskNo`、状态和人类可读错误；不要隐藏失败。如果 stdout/stderr 里有结构化 JSON，优先解析该 JSON，再决定最终回复内容。
- 如果失败原因是任务余额不足或积分不足，明确提示用户去 [ShotFun 充值页](https://shotfun.cn/dashboard/recharge) 充值。
- 超时：如果存在 `taskNo`，将其报告为可恢复状态。
- 批量/工作流/业务循环部分失败：保留并读取现有 `manifest.json`、步骤 sidecar、`.shotfun/generation_tasks.json`、`image_results.json`、`seedance_tasks.json` 或脚本元数据；最终回答先报告所有已成功产物、已提交可恢复任务的 `taskNo` 和可点击链接，再报告失败项、错误原因和 `--resume <run-id>` 或业务恢复方式。禁止只回复最后一个错误（例如“积分不足”）而省略前面成功项。
- 只有当工作流输入 hash、注册表版本、工作流版本和步骤输入 hash 都匹配时，恢复才安全。工作流版本不匹配时必须重新运行。

## 架构指引

- `scripts/core/task-registry.js`：任务编码、后端类型、能力支持和价格元数据的单一来源。
- `scripts/core/capability-schema.js`：capability 级语义与入参/出参 schema 的单一来源（service/CLI 从这里派生）。
- `scripts/core/schema-runtime.js`：通用 `normalizeInputs` / `parseCliArgs` / `printCliUsage`，所有 service 与 CLI 调用它，不再各自手写。
- `scripts/core/dump-model-catalog.js`：合并 registry + capability-schema，生成 `references/model-catalog.md`。
- `scripts/core/api-client.js`：OpenAPI 传输、鉴权、轮询、上传和响应提取。
- `scripts/core/shotfun-service.js`：项目名称解析、任务执行、上传和输出格式化的共享 helper。
- `scripts/core/workflow-runtime.js`：成本估算、manifest、步骤 sidecar、JSONL 日志、hash 和 `userArtifacts`。
- `scripts/services/*.js`：可导入的业务服务。
- `scripts/cli/*.js`：面向人类和 Agent 的 CLI 入口（唯一入口）。
- `scripts/workflows/*.js`：多步骤编排。
