---
name: shotfun-drama-localization-pipeline
description: 用于把剧集/视频片段转成目标语言或目标市场版本，包括短剧转绘、视频转绘和生产级本地化。必须保留故事节拍、表演、走位、对白时间、角色身份、场景本地化，以及 ShotFun/Seedance 生成前的确认门禁。
---

# ShotFun 剧集本地化转绘流程

这个 skill 用于生产级的“源片到目标语言/目标市场”的剧集转绘、翻拍和本地化。它不是单纯配音流程，也不是普通的脚本生成视频捷径。

## 强制路由

如果项目类型、workflow id、标题或选中的 skill 路径包含 `redraw`、`drama-localization`、`视频转绘` 或 `shotfun-drama-localization-pipeline`，每一轮都必须使用本 skill。

除非用户明确修改项目类型，或者明确要求做一个低保真实验，否则不要改路由到 `drama-gen`、`shotfun-core`、配音工作流或通用 SD2 脚本生视频工作流。

这条路由规则约束的是 workflow 权威性，不是服务可用性。转绘流程仍然是生产规则的唯一来源，但可以调用 ShotFun core 的公共 CLI 来复用视频分析、云端 ASR、文件上传、项目素材创建、素材报白和基础媒体处理等能力。调用这些共享服务时，必须优先遵守本转绘 skill 中更严格的模型、素材、报白和 QA 规则，不要继承 ShotFun core 的通用默认策略。

开始任何实质工作前，必须阅读：

- `references/stage-protocol.md`
- `references/production-procedure.md`

这两个文件是阶段状态、安静生产回复、能力预检、首批可见角色资产、ASR、源镜头分析、资产创建、ShotFun 素材报白、Seedance/SD2 生成、QA、修复、拼接和预览的详细事实来源。

如果用户一次性提供多个源视频、明确提到多集/一季/批量剧集，或项目中检测到同一部作品的多个 episode 源视频，必须先识别为多集批量转绘场景。确认使用多集生成后，再读取 `references/series-batch-protocol.md`，并按其中的全剧级分析、跨集资产一致性、用户确认和多集并发生成规则执行。不要在未确认多集场景时默认读取或展开多集规则。

## 硬性事实来源

所有生产级转绘图片资产必须是 16:9 横图。角色、场景、道具、服装变体、表情变体、连续性/关键帧等所有图像生成请求都必须显式传入 16:9 画幅参数；不得继承源视频或交付视频的 9:16/竖屏比例，也不得只在 prompt 文字里写 16:9 而不传请求级画幅参数。

角色身份只能来自显式绑定且命名的 `@image` 角色参考图。角色参考图要求：16:9 横图、纯白背景；左侧是一张正面人脸大图，必须清楚看到人物从肩部往上的五官、发型、肤质和表情细节；右侧是同一人物的正面、侧面、背面全身三视图，三视图必须同脸、同发型、同年龄、同体型、同服装和鞋子。

场景设计只能来自显式绑定的本地化场景关键帧。默认场景关键帧必须是 16:9 横向画面，除非制片人明确批准某个具体场景使用其他比例。场景资产图必须是一个完整交代环境、空间结构、光线和氛围的真实环境画面或空景照片；不得生成海报、标题卡、信息图、分镜说明图、带大字的短剧封面、拼贴图或带任何文字说明的画面。

道具资产图必须是 16:9 横图，白色或浅灰纯净背景上的单一核心物体参考图，主体居中、完整、清晰、聚焦；除非制片人明确要求场景内使用图，否则不得带环境背景、人物、手、拼图边框、多视角分栏、重复物体、侧面细节插图或任何文字说明。

视频参考只有在条件满足时才可使用，并且只能作为动作参考：时间、走位、镜头运动、视线、手势、身体位置、表情节奏和 pacing。

对白来自字幕、ShotFun 云端 ASR、本地 ASR 或人工校正，并翻译成目标语言后在 Seedance 内部生成。除非用户明确改变策略，不要给主转绘路径额外添加独立 TTS。

## 必需流程

禁止只根据剧情摘要、粗略节拍、固定长度切段计划、角色 bible 或通用提示词列表生成视频。

生产阶段：

1. 快速源片预检：确认视频可读，已知时长、画幅和音频事实，并且 `.shotfun/capabilities.json` 中记录了 ShotFun core 能力。
2. 源视频分析：在 ASR、抽帧、源镜头分析、角色提取、本地化规划或生成单元规划之前，先运行 ShotFun core `video-analyze.js`，模型使用 `gemini-3.5-flash`。源视频必须按默认 45 秒、带 1-2 秒 overlap 的 analysis unit 处理；动作戏、多人对白、快切或信息密集段可进一步降到 30-45 秒。每个 analysis unit 使用独立的 480p 代理视频片段提交，再合并回全局时间线。机器可解析的结构化 JSON 必须写入 `原片分析/{episode_id}/视频理解/video_understanding.json`，schema 使用 `video_understanding.v2`。它只是一层源片事实：包含源角色、源场景、核心道具、可见文字、对白观察和逐镜头 `shots[]`；不得输出生成分段候选、生成风险、目标角色/目标场景/目标对白、`Asset://`、`@image`、`mustPreserve` 或 `mustNotChange`。原始服务响应只放在 `.shotfun/` 的 debug/run 文件中，不能替代结构化分析。
3. 当 `原片分析/{episode_id}/视频理解/video_understanding.json` 可用后，并行启动 ShotFun 云端 ASR 和高密度内部抽帧。ASR 前必须先从本地源视频抽取轻量音频，落盘到 `原片分析/{episode_id}/台词/source_audio/`，只上传该音频文件或复用已上传的音频 URL 进行 ASR；禁止把本地源 MP4 或远程源 MP4 直接提交给 ASR。内部抽帧是每集必做动作，必须落盘到 `原片分析/{episode_id}/抽帧/frames/`，并写出 `原片分析/{episode_id}/抽帧/frame_evidence.json`；ASR 用于修正精确对白和时间，抽帧用于验证和修复视频理解、人物覆盖、镜头边界、动作变化、道具/可见文字，并为 `source_shot_audit.json` 提供证据。对每个 `hasAudio=true` 的 episode，ShotFun 云端 ASR 是硬门禁：必须写出 `原片分析/{episode_id}/台词/asr_raw.json` 和 `原片分析/{episode_id}/台词/asr_status.json`，且 status 成功后，才能构造该集 `source_shots.json`、`target_shots.json`、`generation_units.json`、`prompt_manifest.json`、最终 `.prompt.txt` 或提交付费生成。禁止只对 EP01 跑 ASR 后让 EP02+ 靠 `dialogueEvents` 猜台词时间。默认不要生成给制片人看的大接触表；只有调试、QA 修复或用户要求时才生成。不要把“默认不生成接触表”理解为“可以跳过内部抽帧”。
4. 源片资产候选提取必须从结构化视频分析开始。先运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/build-source-asset-candidates.mjs --project-root "<项目根目录>" --episode-id "$EPISODE_ID"`，从 `video_understanding.json` 归一化写出 `原片分析/全剧/source_asset_candidates.json`，必要时也写出 `原片分析/{episode_id}/资产/source_asset_candidates.json`。这个候选表只保留源片角色、场景、道具事实和证据，不写目标市场改造结果。
5. 目标资产转换：根据用户需求锁定目标策略，创建 `转绘方案/全剧/target_localization_contract.json`。随后使用固定 prompt `agent-skills/shotfun-drama-localization-pipeline/prompts/asset_conversion.v1.prompt.md`，只以 `source_asset_candidates.json`、`target_localization_contract.json` 和必要项目元数据为输入，生成结构化中间产物 `转绘方案/全剧/target_asset_conversion.json`。这个文件负责目标资产转换判断：目标角色由目标语言、目标市场和 casting policy 推导，不能直接复制源民族、源市场演员设定；目标场景和道具必须明确 preserve/localize/replace/remove。不得让 agent 直接手写最终确认表作为唯一来源。
6. 资产确认检查点：运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/render-asset-confirmation.mjs --project-root "<项目根目录>"`，从 `target_asset_conversion.json` 程序化生成 `series_character_registry.json`、`series_scene_registry.json`、`series_prop_registry.json`、`asset_confirmation.json`、`character_confirmation.json`、`资产确认表.md` 和兼容的 `角色确认表.md`。`asset_confirmation.json` 的每个资产行必须写 `sourceCandidateIds` 和 `targetAssetConversionId`，同时追溯到 `原片分析/全剧/source_asset_candidates.json` 与 `转绘方案/全剧/target_asset_conversion.json`。面向用户的回复必须在聊天中直接渲染一个紧凑 Markdown 表格，列名固定为：`资产类型`、`原片名称`、`原片定位`、`目标名称`、`目标说明`。确认表和聊天确认面向中国用户，默认必须用中文展示：`原片名称`、`原片定位`、`目标说明` 必须写中文；`目标名称` 可以保留目标市场角色名/资产名。第一步资产确认的用户可见内容固定为：聊天内展示资产确认表；文件链接只给 `转绘方案/全剧/资产确认表.md`，不要再链接角色确认表、JSON、registry、分析文件或其他机器文件。渲染脚本会调用 `validate-asset-confirmation.mjs`；如果校验返回非 0 或 `ok=false`，必须根据错误修复 `target_asset_conversion.json` 或渲染结果并重跑，直到通过后才允许把紧凑 Markdown 表发给用户或进入后续资产生成。暂停等待用户确认提取结果，并让用户逐个资产选择：上传图片、让 AI 生成，或把上传图作为参考再让 AI 生成。
7. 图像资产提示词规划：当资产确认检查点已足够决定每个资产路线后，从源事实和 Target Localization Contract 中提取所需的角色卡、场景关键帧、道具图、服装变体、表情变体和其他图像参考。创建重复资产前，先把每集的场景和道具候选合并到项目级 `转绘方案/全剧/series_scene_registry.json` 和 `转绘方案/全剧/series_prop_registry.json`。先准备提示词，再把所有已就绪图像任务放入有上限的并行队列。所有图片资产提示词和请求参数都必须锁定 16:9 横图。角色提示词必须明确写“16:9 horizontal, pure white background, left large shoulders-up front face portrait, right front/side/back full-body three-view lineup”；场景提示词必须明确写“16:9 horizontal empty environment plate / no people / no text / not a poster / not a title card / not an infographic / not a storyboard panel”；道具提示词必须明确写“16:9 horizontal single isolated object centered on pure white or light gray background / no environment / no split view / no collage / no duplicate object / no labels”。混合决策时，用户上传的资产立即注册；只有路线为 `ai_generate` 或 `upload_as_reference_then_ai_generate` 的资产才创建 AI 任务；真正未决定的资产保留在 `needs_user_decision`。
8. 并行图像资产库：对未由用户上传的目标语言角色卡、本地化场景关键帧、本地化核心道具图和必要变体，使用一个跨角色、场景、道具、服装、表情和关键帧的单一 ready queue 并发生成。`转绘方案/全剧/图片生成/image_jobs.json.concurrencyCap` 必须来自 `.shotfun/project.json` 的 `projectConfig.redraw.imageConcurrencyCap`，并写入 `concurrencySource: "projectConfig.redraw.imageConcurrencyCap"`；缺字段时默认按 50 处理并在更新项目配置时补回。禁止写 `concurrencyCap: 3`，禁止先只跑 3 张角色图作为第一批，除非用户明确要求降并发或真实服务限流/失败要求临时降级，并必须记录 `concurrencyOverrideReason`。资产确认检查点对就绪资产完成后，不要为了只确认角色图而暂停场景/道具图片生成。除非用户明确指定其他图像模型，生产级转绘图像资产必须使用 `gpt-image2`；如果 `gpt-image2` 不可用、超时，或 API 返回真实不支持/不可用错误，立即用 `nano2` 重试；如果 `nano2` 也不可用或超时，立即用 `seedream5` 重试。每次为转绘资产调用 ShotFun core `image-generate.js` 时，都必须通过 `--model` 显式传入所选兜底模型，不能依赖 ShotFun core 的通用默认值或自动选型。写出 `转绘方案/全剧/图片生成/image_jobs.json` 后、提交任何图片生成任务前，必须运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-redraw-image-assets.mjs --project-root "<项目根目录>"`；所有图片落地后、要求用户确认前必须再运行一次。只要返回 `ok=false`，必须修复请求参数、提示词或重生成图片，不得继续确认或进入付费视频生成。
9. 统一图像审查：每个生成或用户上传的图像一落地，就注册到 `.shotfun/artifacts.json`。只有当必需角色、场景和道具图像都可用后，才要求用户确认整批图像资产。第二步资产确认的用户可见内容固定为：只列出三个可点击 Markdown 入口链接，必须逐字使用 `- [角色](结果/资产/角色)`、`- [场景](结果/资产/场景)`、`- [道具](结果/资产/道具)` 这三行；不要输出缩进裸文字 `角色`、`场景`、`道具`，因为客户端不会把裸文字识别成链接。不要在聊天中展开每张图片、每个资产列表、prompt、JSON、报白状态或调试文件。正式视频生成必须等待这个统一图像确认完成。
10. 角色音色锁定：统一图像确认后、正式视频生成方案确认前，只为本次生成范围内出现在超过 3 个片段且有对白/旁白的目标角色准备固定音色参考；3 个片段以内的短期角色可不绑定固定音色，除非用户已上传或制片人明确要求。优先使用用户确认上传的角色音色；没有上传音色时，生成目标角色短参考视频并抽取音频，落盘到 `结果/资产/角色/视频参考/` 和 `结果/资产/角色/音色/`，同时写入 `转绘方案/全剧/character_voice_mapping.json`。这一步只是建立 Seedance/SD2 音色参考，不引入独立 TTS，不改变对白来自 ASR/字幕/人工校正并由 Seedance 内部生成的主链路。
11. 素材报白清单和 ShotFun `Asset://...` 引用只用于包含或可能包含可识别人脸的参考，以及任何要发给 Seedance/SD2 的参考视频。音频参考不需要人脸报白，但必须在提交任务里作为 `audioFiles`、`audioUrls` 或 `audioRefs` 明确传入。
12. 提示词构造必须从 `target_shots.json + generation_units.json + prompt_manifest.json` 渲染独立 `.prompt.txt`。`target_shots.json` 负责目标市场版本逐镜头“拍什么”，`generation_units.json` 负责把连续目标镜头打包成 4-15 秒生成段，`prompt_manifest.json` 只负责每段的资产绑定和 `@imageN` 映射。正式视频提示词绝不能是一句剧情摘要加通用约束；它必须继承源视频理解、源镜头表和目标分镜表同等粒度的信息。
13. 轻量付费生成前确认：包含确认范围、片段数量、时长、模型、ShotFun 积分余额检查状态、含脸素材报白状态、角色音色绑定校验状态，以及提交付费生成的精确问题。第三步视频方案确认的用户可见内容固定为：按 episode 列出可点击的方案文件夹链接，例如 `- [EP01](转绘方案/EP01)`、`- [EP02](转绘方案/EP02)`；用户点开后在右侧工作台查看该集分段、提示词、连续性和确认文件。不要在聊天中逐段列出 `generation_units.json` 或每个 `prompt.txt`，除非用户明确要求调试细节。不要在聊天中展示积分估算；ShotFunClaw 有统一的积分消耗详情页。不要花用户可见时间重复确认 ShotFun core 默认能力、默认素材或已知能力事实。
14. Seedance 2.0 生成。用户语义是“整部剧 / 全部 / 多集 / 全剧生成 / 把这些都生成”时，付费确认和提交范围默认覆盖 `原片分析/全剧/source_episode_index.json` 中的全部 episode；不要只提交 EP01 或当前可见 episode 后再等用户追问。只有用户明确说“只生成第 N 集 / 先跑一集 / 只跑当前集 / 试跑”时，才允许收窄到指定 episode，并必须在确认文案和 `.shotfun/generation_tasks.json` 中记录该 scope。全剧提交前必须运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-generation-scope.mjs --project-root "<项目根目录>" --scope all`；指定单集提交前运行同脚本并传 `--episode-id EPxx`。
15. 对齐源片的生成后 QA、修复、归一化、拼接和预览。

生成单元是执行计划，不是剧情分析事实来源。在付费生成确认前，本次运行必须有完整的源镜头分析文件和制片人可读的源镜头/故事审查文件，保留每个源镜头中的可见文本、身份/标题卡、进出场、道具交接、对白来源、镜头语言、光线、镜头转换和叙事功能。`generation_units` 文件或简短单元摘要绝不能替代源镜头/故事分析。

时间格式必须统一。`video_understanding.json` 和 `source_shots.json` 的源片镜头时间统一放在每个 shot 的 `timeRange.startSeconds`、`timeRange.endSeconds`、`timeRange.durationSeconds` 中，不再并列维护 `timestamp_start` / `timestamp_end` / `duration_seconds` 或 shot 根部 `startSeconds` / `endSeconds` / `durationSeconds`。`target_shots.json` 也使用每个 shot 的 `timeRange`，但这是目标片时间线，必须按目标语言对白和表演节奏重新估算，不默认等于源片时长。生成单元、ASR 对齐和任务文件仍可使用自身层级的秒数字段。源片绝对时间的显示字符串必须使用 `HH:MM:SS.mmm`；生成单元内本地时间必须使用 `MM:SS.cc` 且从 `00:00.00` 开始。禁止把 `1.14` 解释成“1 分 14 秒”，禁止使用无上下文的 `01:14`、`01:xx` 或反向时间区间；发现服务返回含糊或反向时间时，必须先规范化和修复，再写入 `source_shots.json`、`target_shots.json`、`generation_units.json` 或最终 `.prompt.txt`。

源镜头表是视频理解、ASR、字幕、抽帧校对后的原片事实终稿，也是源人物身份锚定层。`video_understanding.json` 可以保留 `man`、`woman`、`man in striped shirt` 等视觉泛称；但新 run 的 `原片分析/{episode_id}/剧情/source_shots.json` 必须写 `source_shots.v2`，并且字段结构必须与 `video_understanding.v2` 对齐：顶层使用 `shots[]`，每个 shot 使用 `sourceShotId`、`shotNumber`、`timeRange`、`scene`、`characters`、`props`、`blockingSpatialRelation`、`visualAction`、`framingComposition`、`cameraMovement`、`lightingColor`、`dialogueEvents`、`audioObservation`、`visibleTextRefs`、`postProductionTransitions`、`storyFunction`、`uncertainty`。`source_shots.json` 只记录校对后的原片事实，不得写 `source_shots[]`、`sourceShots[]`、`dialogue_timing`、shot 级 `evidence` 对象、`foreground_count`、`source_characters[]`、`character_tracking`、`story_relations`、`target_localization`、`production_constraints`、`Asset://`、`@image`、目标角色名、目标场景、目标对白或生成约束。证据帧、ASR 对齐、修正原因、冲突说明和与初稿的差异必须写入 `原片分析/{episode_id}/剧情/source_shot_audit.json` 或同类审计文件。`source_shots.v2` 必须从 0 到真实源视频时长完整覆盖，不得漏掉后半段、不得产生时间洞，也不得把 generation unit 的 15 秒上限套到源镜头事实上；长源镜头可以超过 15 秒，后续再在 generation unit 层拆分。写完或修改 `source_shots.json` 后，必须先运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-shots-schema.mjs --project-root "<项目根目录>" --scope all`，再运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-timeline-coverage.mjs --project-root "<项目根目录>" --scope all`；单集修复时两个脚本都传 `--episode-id EPxx`。如果任一校验失败，必须自动根据真实视频时长、抽帧、ASR/字幕和视频理解重建/补齐 source_shots，重跑到 `ok=true` 后才允许生成 `generation_units.json`。

目标分镜是提示词前的执行事实层。新 run 必须写 `转绘方案/{episode_id}/分镜/target_shots.json`，schema 使用 `target_shots.v1`，并由固定 prompt `agent-skills/shotfun-drama-localization-pipeline/prompts/target_shots.v1.prompt.md` 从 `source_shots.v2`、目标本地化合同、目标资产注册表、资产确认表和对白翻译/改写结果生成。每个 target shot 的主体字段必须与 `source_shots.v2` shot 同构：`targetShotId`、`sourceShotId`、`shotNumber`、`timeRange`、`scene`、`characters`、`props`、`blockingSpatialRelation`、`visualAction`、`framingComposition`、`cameraMovement`、`lightingColor`、`dialogueEvents`、`audioObservation`、`visibleTextRefs`、`postProductionTransitions`、`storyFunction`、`timingAdaptation`、`uncertainty`。`scene`、`characters`、`props` 必须引用目标注册表/资产 id，例如 `scene:S001`、`character:C001`、`prop:P001`；不得写源片角色 id。`dialogueEvents[]` 必须使用 `targetText`、`speakerTargetCharacterId`、`listenerTargetCharacterIds` 和目标语言，不得保留 `observedText`、`speakerSourceCharacterId` 等源对白字段。`target_shots.json` 不得包含 `Asset://`、`@image`、prompt 正文、generation unit、`sourceShotIds`、`sourceTimeRange`、`targetTimeRange`、`targetDialogue` 或其他自定义漂移字段。写完或修改后必须运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-target-shots-schema.mjs --project-root "<项目根目录>" --scope all` 或单集传 `--episode-id EPxx`。

`prompt_manifest.json` 是轻量资产绑定层，不复制目标分镜正文。它按 generation unit 记录本段需要提交的视频/图片/音频引用、每个资产绑定的 `@imageN` token、资产路径或报白后的 `Asset://`、face status、whitelist status、角色/场景/道具目标名，以及最终 `.prompt.txt` 路径。没有出现在 `prompt_manifest.json` 的 `@imageN` 不得出现在 `.prompt.txt`。

最终提示词只写独立文本文件：`转绘方案/{episode_id}/提示词/final/{unit_id}.prompt.txt`。它必须由程序读取当前 generation unit 覆盖的 target shots、该 unit 的 continuity、`prompt_manifest.json` 的资产绑定和必要的目标合同规则渲染出来；不要再把长篇 prompt 正文复制进 `prompt_drafts.json`。`.prompt.txt` 必须写成可执行逐时间段脚本，例如 `0.00-2.00s: ...`、`2.00-6.00s: ...`、`6.00-10.00s: ...`；每个时间段都要完整写清目标角色名、剧情推进、人物动作、站位/走位/视线、表演状态、目标对白或 no-dialogue/no-lip-sync、光影、运镜、切镜/转场、道具/可见文字决策、环境声/拟音/音效。每个 `.prompt.txt` 必须渲染 Reference binding block，并硬性包含 no subtitles/no captions/no text overlays 和 no background music/no BGM/no music bed。提交前必须逐段检查最终 `.prompt.txt`：不得包含 `NaN`、`undefined`、`null-null`、空时间段、源人物名、源语言名字/拼音/romanization、`localized version of`、`source role`、`original role`、未绑定的 `@imageN`、缺失的 `@imageN` 引用，或作为关键动作主体的裸 `man/woman/the couple/group of men`。发现任一项时必须回到 `source_shots.v2`、`target_shots.json`、`generation_units.json` 或 `prompt_manifest.json` 修复，不能提交付费生成。

人物绑定、对白覆盖、对白去重、目标分镜结构、资产绑定、最终 prompt 结构和音色绑定都是硬门禁，不是提示词风格建议。进入付费生成确认前必须先运行 source shot schema/timeline 校验，再运行 `validate-target-shots-schema.mjs`、`validate-generation-scope.mjs --stage plan`、`validate-prompt-manifest.mjs`、`validate-final-prompts.mjs`、`validate-character-bindings.mjs`、`validate-dialogue-coverage.mjs`、`validate-dialogue-dedupe.mjs --fix` 和 `validate-voice-bindings.mjs --stage plan`。任一脚本返回非 0 或 `ok=false` 时，必须修复 ASR、人物映射、`source_shots.json`、`target_shots.json`、`generation_units.json`、`prompt_manifest.json`、`voice_bindings` 和最终 `.prompt.txt`，重跑通过后才允许生成前确认或提交 Seedance/SD2。

生成单元打包对连续性至关重要。目标镜头可能只有 1-2 秒，但它们不是付费生成边界。每个正式 generation unit 的 `durationSeconds` 必须在 4-15 秒内；生成方案时要基于 `target_shots.json` 自动做候选分段、相邻短段合并、超长段拆分和边界重平衡，直到 `generation_units.json` 中每个 unit 都满足 4-15 秒。发现 `<4` 或 `>15` 时，不要把问题抛给用户，也不要继续生成坏方案；必须内部重写 `target_shots.json` 的必要时间适配、`generation_units.json`、`prompt_manifest.json`、独立 `.prompt.txt` 和确认文件，然后重跑校验。只要合并后的单元不超过 15 秒，并共享兼容的场景、时间线、参考策略、角色集合和动作连续性，就应把连续目标镜头打包成更少的 10-15 秒 Seedance 单元。`generation_units.json` 是轻量分段计划，不复制 `target_shots.v1` 的逐镜头内容；每个 unit 只记录 target shot ids、source shot trace ids、sub-shot local timings、duration、packing reason、reference strategy、cast summary 和 continuity。每个 unit 写 `continuity.start_frame_description` 和 `continuity.end_frame_description`；除每集第一段外，下一 unit 的 `start_frame_description` 必须以前一 unit 的 `continuity.end_frame_description` 作为本段开场画面描述，明确角色身份、站/坐位置、视线、场景地理、光线、服装、道具位置、camera angle 和情绪状态。默认用 prompt-state-lock 保持并行生成；只有 repair、用户要求增强连续性或 prompt-state-lock QA 失败时才使用 tail-frame bridge。

角色人数和身份是 QA 关键点。如果抽帧显示一个独立前景人物被 `原片分析/{episode_id}/视频理解/video_understanding.json` 遗漏或合并到其他角色，不要静默合并。记录一个带证据帧的 unresolved/new character candidate，并在付费生成前修复分析或请求用户确认。

速度和稳定性是生产要求：

- 当 `原片分析/{episode_id}/视频理解/video_understanding.json` 可用后，应尽早基于视频分析和抽帧验证创建目标本地化合同、目标本地化角色注册表、资产确认表、场景需求、道具需求和图像提示词队列。ASR 和内部抽帧必须并行启动，内部抽帧必须写出 `原片分析/{episode_id}/抽帧/frame_evidence.json` 和 `frames/`；但不要等待 ASR 清理、制片人接触表、长审查 Markdown、源镜头 JSON、目标分镜 JSON 或最终提示词后才准备已就绪图像任务。只为已确认走 AI 生成或参考引导 AI 生成路线的资产提交图像生成；用户上传且合规的资产跳过 AI 生成。
- 所有独立图像生成默认并行，跨类别和类别内都并行。角色卡、场景关键帧、道具图、服装变体、表情变体和连续性/关键帧图，一旦各自提示词和必要参考就绪，就必须进入同一个有上限的图像队列。不要等全部角色图完成后才提交场景/道具图，也不要等场景图完成后才提交道具图。
- 用户审查是统一图像资产检查点：所需角色、场景和道具图生成或注册后，要求用户检查/确认整批资产，然后再进入付费视频生成。不要把“只确认角色参考图”作为生成场景/道具图的前置条件。
- 默认不要生成给制片人看的接触表。内部抽帧必须用于验证并写入 frame evidence；大型接触表图片只在 QA 修复、歧义审查、调试或用户明确要求时生成。
- 付费生成有计划锁定规则。提交任何 Seedance/SD2 任务前，`转绘方案/{episode_id}/分段/generation_units.json`、`原片分析/{episode_id}/剧情/source_shot_story_review.md`、打包审计和 `转绘方案/{episode_id}/确认/pre_generation_confirmation.md` 必须描述同一个最终单元计划，且每个 generation unit 都必须满足 4-15 秒。不要提交临时、草稿、可能重打包或时长不合规的生成计划。
- 任何付费 Seedance/SD2 任务一旦提交，不要静默丢弃该计划再提交替代计划。如果提交后发现计划错误，保留已提交任务记录作为审计证据，并询问用户是否运行付费修复/替换批次。
- 多集/全剧生成范围是硬契约。用户一次性上传多集、项目有多个 episode，或用户表达“全部生成/整部剧/全剧/这些都生成”时，方案确认和付费提交都必须覆盖确认范围内每一集。禁止默认只做 EP01、当前展开 episode 或第一批可见 episode。进入视频方案确认前，必须先运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-timeline-coverage.mjs --project-root "<项目根目录>" --scope all`，确认每集 `source_shots.v2` 完整覆盖真实源片时长；再为每个 expected episode 写好 `target_shots.json`、`generation_units.json`、`prompt_manifest.json`、每个 unit 的独立 `提示词/final/{unit_id}.prompt.txt` 和 `确认/pre_generation_confirmation.md`，然后运行 `validate-target-shots-schema.mjs`、`validate-generation-scope.mjs --scope all --stage plan`、`validate-prompt-manifest.mjs --scope all`、`validate-final-prompts.mjs --scope all` 和 `validate-voice-bindings.mjs --stage plan`；缺任一集、任一 source-shot 覆盖、任一 target-shot 覆盖、任一 prompt manifest、任一 prompt 文件、任一 target shot 到 generation unit 的映射或任一必要音色绑定时都要先补齐，不得让用户再在对话里追加“继续出后面方案”。进入付费提交前，`.shotfun/generation_tasks.json` 必须包含确认范围内每一集的每个 generation unit，每个 task 的 `requestedDurationSeconds` 必须等于对应 generation unit 的 `Math.ceil(durationSeconds)`，并记录实际提交的 `audioFiles`、`audioUrls` 或 `audioRefs`；运行 `validate-generation-scope.mjs --scope all --stage submit`、`validate-final-prompts.mjs --scope all` 和 `validate-voice-bindings.mjs --stage submit`。禁止创建或使用把每段请求时长固定成 5 秒的旁路脚本（例如 `requestedDuration(task) { return 5; }`）；只有用户明确说“只生成第 N 集 / 先试一集 / 当前集”时，才允许改用 `--episode-id EPxx` 收窄范围。
- 独立 Seedance 单元默认并发提交，直到配置的并发上限；只有单元显式使用 `tail-frame-bridge` 或其他依赖关系时，才需要顺序执行。
- 付费生成一开始，就在首次网络调用前写入 `.shotfun/stage_state.json`、`.shotfun/artifacts.json`、`.shotfun/generation_tasks.json` 和 `转绘方案/{episode_id}/确认/generation_task_status.md`，并在每次任务提交和每次轮询结果后刷新它们，让右侧工作台不会在静默长时间工具调用中等待。
- 所有转绘付费图片/视频任务都遵守 ShotFun core 的结构化失败契约。若图片资产、参考图、视频单元或补片生成部分失败，最终回答必须先从 `转绘方案/全剧/图片生成/image_results.json`、`.shotfun/generation_tasks.json`、`generation_task_status.md` 或 `.shotfun/artifacts.json` 汇总已成功项和已提交可恢复任务，列出本地路径/远程 URL（如有）和 `taskNo`，再列失败项和错误原因。禁止只回复最后一个“积分不足”而省略已成功图片、视频或任务号。

## 运行时契约

阶段状态、安静生产回复、能力预检、增量工件刷新、并发规则和付费生成确认由 `references/stage-protocol.md` 定义。

硬性运行要求：

- 维护 `.shotfun/stage_state.json` 和 `.shotfun/artifacts.json`，作为进度和工作台可见文件的事实来源。
- 探测服务前先读取 `.shotfun/capabilities.json`。如果缺失，创建它，并记录 ShotFun core 视频分析、ShotFun 云端 ASR、素材报白、OpenAPI 积分检查路径和 Seedance 生成能力事实。不要在快速可见路径中运行实时积分/余额查询。
- 默认使用安静生产模式：聊天只展示阶段摘要、可审查文件链接、确认问题和最终结果链接。
- 用户可见确认入口必须固定，不得自由添加文件。第一步资产确认：聊天内展示资产确认表，文件链接只给 `转绘方案/全剧/资产确认表.md`。第二步图片资产确认：只给 `- [角色](结果/资产/角色)`、`- [场景](结果/资产/场景)`、`- [道具](结果/资产/道具)` 三个 Markdown 链接，不展开具体图片列表，也不要写不可点击的裸文字标签。第三步视频方案确认：按 episode 列出方案文件夹链接，例如 `- [EP01](转绘方案/EP01)`、`- [EP02](转绘方案/EP02)`，不要逐段列出分段文件或独立 `prompt.txt`。第四步最终结果：只列出每一集成片的可点击 Markdown 文件链接，例如 `- [EP01](结果/成片/EP01.mp4)`、`- [EP02](结果/成片/EP02.mp4)`；不得输出不可点击的 `成片目录`、`视频片段目录`、裸路径或缩进纯文本；不得列 segment、QA、manifest、日志或调试文件。
- 除非用户要求调试细节，不要链接目录外的 `.shotfun/` 内部文件、日志、缓存、临时文件或机器专用 JSON。
- 生成可审查图像后，立即登记具体图片到 `.shotfun/artifacts.json` 供工作台使用；但聊天中的统一图像资产检查点只列 `角色`、`场景`、`道具` 三个入口。审查 Markdown、提示词草稿、项目 manifest、QA JSON 和其他内部文件不得延迟图像可见性。
- 当工作进入源镜头分析或生成单元规划时，必须把制片人可读的源镜头/故事审查文件列为可审查文件。对于用于沟通故事理解的阶段，不要只列出 `generation_units`。
- 生成任何生产级图像资产前，确认 `转绘方案/全剧/target_localization_contract.json`、相关 series registry 文件、`转绘方案/全剧/资产确认表.md` 和 `转绘方案/全剧/asset_confirmation.json` 已存在；确认用户已对该资产确认提取/上传-vs-AI 路线，或明确表示剩余资产都由 AI 生成；并确认角色提示词使用目标本地化角色字段，而不是原始源人物描述。
- 用户上传的角色、场景或道具图片在 canonical 化前只是临时参考。上传图通过校验后，只把目标资产注册或复制到 `结果/资产/角色/`、`结果/资产/场景/` 或 `结果/资产/道具/`，写入 `canonicalAssetPath`；原始上传路径如需保留，只能作为隐藏 `.shotfun/uploads` 或 `.shotfun/tmp` 元数据。canonical 目标资产存在后，不要再把原始上传/参考图复制或保留在 `原片/`、`原片分析/` 或其他面向用户的可见目录里。
- 在写目标角色前必须锁定目标策略。如果用户要求英文剧/英文翻拍，并且没有明确要求保留中国/东亚身份，则设置 `sourceIdentityPreservation: false`，并在 `targetCharacters` 中使用英语市场本地化 casting；不要把 `East Asian`、`Chinese` 或其他源市场 casting 从 `sourceCharacters` 复制到目标角色身份或图像提示词中。其他目标也应用同样的动态规则，例如墨西哥西语剧或中文剧。
- 对生产级转绘图像资产，除非用户明确指定图像模型，否则使用固定兜底顺序：`gpt-image2` -> `nano2` -> `seedream5`。如果某次图像生成请求超时，则把该模型视为该资产不可用，并立即用下一个兜底模型提交同一提示词。这个规则适用于角色卡、场景关键帧、道具图、服装变体、表情变体、连续性/关键帧和修复图像资产。每次请求必须显式传入 16:9 横图画幅参数，例如 `--aspect-ratio 16:9` 或服务等价字段；不要继承项目/源片/成片的竖屏比例。`image_jobs.json`、`image_results.json` 和每个生成图片文件本身都必须通过 `validate-redraw-image-assets.mjs` 校验；禁止把 `vertical`、`portrait`、`9:16`、`竖屏` 或 `竖图` 写入转绘图片资产 prompt。记录每个生成图像工件和任务号使用的模型及画幅参数。

## 公共 ShotFun Core 服务

通过 `SHOTFUN_CORE_DIR` 调用公共服务 CLI 来复用能力。不要把 `shotfun-core` 当成当前激活的 workflow skill，也不要继承 ShotFun core 的通用 workflow 默认值。

强制服务路径：

- 云端 ASR：`node "$SHOTFUN_CORE_DIR/scripts/cli/run-workflow.js" --workflow video-subtitle --video-file "<local-source-mp4>" --no-burn-subtitles --output-dir ".shotfun/runs"`
- 视频分析：对本地源 MP4，运行 `node "$SHOTFUN_CORE_DIR/scripts/cli/video-analyze.js" --project-code "$SHOTFUN_PROJECT_CODE" --model gemini-3.5-flash --video-file "<local-source-mp4>" --episode-id "$EPISODE_ID" --analysis-unit-id "$ANALYSIS_UNIT_ID" --source-file-id "<source-file-id>" --wait --agent-output`。未显式传 `--prompt` 或 `--prompt-file` 时，`video-analyze.js` 必须自动读取固定模板 `agent-skills/shotfun-drama-localization-pipeline/prompts/video_understanding.v2.prompt.md`，并在输出中记录 `schemaVersion: video_understanding.v2`、`promptVersion: video_understanding.v2.prompt`。`video-analyze.js` 必须先生成 480p analysis proxy，上传 proxy 到 ShotFun 文件服务，再把 proxy remote URL 提交给 ShotFun OpenAPI 任务 `agent_video_analyze`；生产级转绘路径中不要直接上传原始高码率源片做视频分析。只有已经存在可用远程 proxy/MP4 URL 时，才使用 `--video-url`。这条路径从 `SHOTFUN_API_KEY` 扣除 credits；生产级转绘路径中不要使用直接的 Tencent/Gemini key。
- 图像资产：默认使用 `node "$SHOTFUN_CORE_DIR/scripts/cli/image-generate.js" --project-code "$SHOTFUN_PROJECT_CODE" --model gpt-image2 --prompt "<asset prompt>" --wait --agent-output`。如果 `gpt-image2` 不可用或超时，立即用 `--model nano2` 重试同一提示词；如果 `nano2` 也不可用或超时，改用 `--model seedream5` 重试。当 `gpt-image2` 可用时，不要因为写实、速度、成本或 ShotFun core 通用推荐而静默选择 `seedream5`。
- 素材报白：`node "$SHOTFUN_CORE_DIR/scripts/cli/project-assets.js" --action asset-create ... --task-code agent_sd2_volengine_asset_create`
- 付费生成确认前的 ShotFun 积分余额检查：`node "$SHOTFUN_CORE_DIR/scripts/cli/account-balance.js"`

来自 `SHOTFUN_API_KEY` / `/open-api/v1/account/balance` 的 ShotFun 积分余额，是付费生成 credits 的唯一事实来源。桌面会员/设置里的余额和 `/member/analytics/balance` 只是 UI 信息。这是付费生成确认检查，不是启动/预检任务；绝不要因为实时余额查询而延迟已就绪图像资产或其他可审查准备产物。

## 素材报白门禁

任何包含 `face_present` 或 `face_possible` 的图像或视频参考，在进入 Seedance/SD2 前都必须解析为可用的 `Asset://...` 引用。这包括角色参考图、含脸尾帧和参考视频。不要把真实或可能含脸的原始本地文件、上传 URL、直接 URL、`--image-file`、`--image-url`、`--video-file` 或 `--video-url` 直接提交给 Seedance。

无脸场景图、空环境、道具、UI/文档参考、物体和房间不需要素材报白。把它们记录为 `face_status: face_free`，并直接使用，除非后续提示词把它变成含脸参考。

如果报白失败或没有返回可用 `Asset://...` 引用，在付费生成前暂停，并说明哪个资产仍需准备。不要静默降级为无参考、纯场景、直接源视频或直接 URL 生成。

## 付费生成规则

在 `references/stage-protocol.md` 定义的预生成确认完成前，不要创建付费生成 manifest，不要要求付费生成确认，也不要提交 Seedance/SD2。

确认内容必须包括片段数量和时长、所选模型、ShotFun 积分余额检查状态、含脸素材报白状态和可审查文件。不要在聊天中展示 credits 估算；ShotFunClaw 有统一积分消耗详情页。不要要求用户再次确认默认 ShotFun core 能力、默认素材可用性或其他已知运行事实。只有用户明确确认付费生成后，才能开始。

生产路径：

- 默认模型：`sd2.0-720p`
- 经济备选模型：当用户明确要求低成本、快速试跑或性价比路线时，使用 `sd2_mini_720p`。不要静默从 `sd2.0-720p` 切到 `sd2_mini_720p`；必须在预生成确认和生成 manifest 中记录所选模型。
- Asset mode：`asset`
- 音频：有对白时在 Seedance 内部生成
- 视频参考：Class A/C 不使用；Class B 只使用身份抑制后的动作 `Asset://...`；Class D 只有 QA 之后才使用锁脸视频 `Asset://...`

`sd2.0-720p` 是正式转绘默认模型。`sd2_mini_720p` 是低成本 720p 备选。除非用户在知道这是正式转绘流程之外的低保真实验后明确要求，否则 `sd2.0-fast-*` 和 `assetMode: none` 不适用于正式生产。

## 输出 QA

每个提示词都必须具体绑定具名 `@image` 参考，每个 sub-shot 只使用一种对白模式，保留前景人数和叙事关系，并禁止错误语言语音、双语语音（除非明确要求）、复制源对白、源字幕/标牌泄漏、源演员脸部回拉、未经批准的源场景污染、生成字幕、字幕条、标题文字、lower-third、漂浮文字、卡拉 OK 歌词、标签、文字覆盖和装饰性文字效果。除非用户明确要求某个具体屏幕文字元素，并且 Target Localization Contract 批准了该精确可见文字。场景资产 QA 必须拒绝任何叠字、说明文字、标题卡、海报化构图或拼贴重影；道具资产 QA 必须拒绝任何多视图拼接、重复主体、场景背景、人物/手部干扰或文字标签。

拼接前必须检查每个原始片段。失败单元要修复，不能靠最终合成隐藏。多单元付费生成如果只有部分失败，最终回答必须先列出已成功单元的本地视频路径、远程 URL（如有）和 `taskNo`，再列出失败单元及错误原因；不要因为后续单元积分不足而省略前面成功的视频或任务号。后续恢复只重跑失败/缺失单元，复用现有 `.shotfun/generation_tasks.json`、`generation_task_status.md` 和 `.shotfun/artifacts.json` 状态。
