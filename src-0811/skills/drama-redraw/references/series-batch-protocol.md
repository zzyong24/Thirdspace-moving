---
name: redraw-series-batch-protocol
description: ShotFun 转绘项目的多集批量生成协议，用于同一部作品多集并发分析、全剧资产合并、角色映射确认和多集并发视频生成。
---

# 多集批量转绘生成协议

本文件只在确认当前任务是同一部作品的多集批量转绘、批量本地化或一季/多集连续生成时读取。单集转绘仍然只使用 `stage-protocol.md` 和 `production-procedure.md`。

多集模式的目标是：多集并行分析，全剧共享资产，先确认整部作品的角色/场景/道具映射，再并发生成每集新视频。不要让每集各自生成一套角色或场景资产。

## 触发条件

满足任一条件时，应先判断是否进入多集模式：

- 用户一次性提供多个源视频，或明确说“多集”“一季”“第 1-5 集”“批量剧集”“一起转绘/本地化/生成”。
- 项目目录中检测到多个 episode 源视频，且它们属于同一部作品。
- 用户要求保持整部作品的人物、场景、道具、视觉风格或角色关系一致。

如果多个视频明显属于不同项目、不同作品或互不相关的独立素材，不要进入多集模式；应拆成独立任务或请求用户确认归属。

## 总体流程

多集模式扩展单集转绘流程，但不替代单集质量规则。每集仍要有自己的视频理解、源镜头分析、生成单元、提示词草稿、付费确认和 QA；全剧层负责汇总和锁定跨集共享事实。

推荐阶段：

1. `series-intake`：识别 episode 列表、源视频路径、集数编号和目标语言/市场。
2. `series-capability-preflight`：复用 `.shotfun/capabilities.json`，确认视频分析、ASR、素材报白、余额检查和 SD2/Seedance 能力。
3. `series-video-understanding`：并发分析每集源视频，写入每集视频理解文件。
4. `series-source-merge`：汇总所有集的角色、场景、道具、关系和重复资产。
5. `series-character-mapping-confirmation`：让用户确认原视频角色与待生产新视频角色的对应关系。
6. `series-asset-production`：根据用户确认并发生成或注册全剧共享资产。
7. `episode-generation-planning`：各集并发生成分段计划和提示词草稿，但必须引用全剧 registry。
8. `episode-paid-generation`：用户确认后，按全局并发上限提交各集正式视频生成。
9. `series-final-review`：逐集 QA，并做全剧连续性检查。

## 目录结构

全剧级分析和共享资产写在项目级目录，不放到某一集下面：

```text
原片分析/
  全剧/
    series_video_understanding_summary.json
    source_asset_candidates.json
    series_character_registry_source.json
    series_character_mapping_review.md
    series_scene_registry_source.json
    series_prop_registry_source.json
    multi_episode_analysis_report.md

转绘方案/
  全剧/
    target_localization_contract.json
    series_character_registry.json
    series_scene_registry.json
    series_prop_registry.json
    资产确认表.md
    角色确认表.md
    character_mapping_confirmation.json
    asset_confirmation.json
    character_confirmation.json
```

每集独立分析和执行计划写在自己的 episode 目录：

```text
原片分析/
  {episode_id}/
    视频理解/video_understanding.json
    剧情/source_shots.json
    剧情/source_shot_story_review.md

转绘方案/
  {episode_id}/
    分镜/target_shots.json
    分段/generation_units.json
    提示词/prompt_manifest.json
    提示词/final/{unit_id}.prompt.txt
    确认/pre_generation_confirmation.md
    确认/generation_task_status.md

结果/
  {episode_id}/
    segments/
    final/
    qa/
```

`{episode_id}` 应使用稳定、可排序的编号，例如 `EP01`、`EP02`。不要使用容易变化的短标题作为唯一标识。

## 多集并发分析

识别 episode 列表后，可以并发对每集运行 ShotFun core `video-analyze.js`。每集都必须产出：

- `原片分析/{episode_id}/视频理解/video_understanding.json`
- `原片分析/{episode_id}/剧情/source_shots.json`
- `原片分析/{episode_id}/剧情/source_shot_story_review.md`

所有 episode 的视频理解完成后，汇总到：

- `原片分析/全剧/series_video_understanding_summary.json`
- `原片分析/全剧/multi_episode_analysis_report.md`

汇总内容至少包含：每集标题/编号、时长、主要事件、出现角色、重复场景、核心道具、跨集关系变化、可能需要保持一致的视觉元素，以及每集独有资产。

ASR、抽帧和源镜头分析可以在每集内部并发执行，但全剧角色/资产合并必须至少等待所有关键 episode 的 `video_understanding.json` 可用。

## 全剧角色和资产合并

多集模式下，角色、常驻场景和核心道具必须先合并到全剧级 registry，再进入资产生成。

源片事实写入：

- `原片分析/全剧/series_character_registry_source.json`
- `原片分析/全剧/series_scene_registry_source.json`
- `原片分析/全剧/series_prop_registry_source.json`

目标生产事实写入：

- `转绘方案/全剧/series_character_registry.json`
- `转绘方案/全剧/series_scene_registry.json`
- `转绘方案/全剧/series_prop_registry.json`

合并规则：

- 同一角色跨集出现时，只允许有一个全剧级目标角色 id。
- 同一场景跨集复用时，只允许有一个全剧级场景 id；不同时间、布置或剧情状态可写为 scene variant。
- 核心道具跨集复用时，只允许有一个全剧级道具 id；破损、换色、使用状态可写为 prop variant。
- 不能把每集抽帧里相似但未确认的人物静默合并；必须记录证据和不确定性。
- 新增单集角色可以写入全剧 registry，并标记 `episodeScope`。

## 用户确认

多集模式必须先确认全剧角色/资产映射，再进入正式视频生成。不要让每集分别确认一套角色图，否则会破坏整部作品一致性。

确认文件：

- `转绘方案/全剧/series_character_mapping_review.md`
- `转绘方案/全剧/character_mapping_confirmation.json`
- `转绘方案/全剧/资产确认表.md`
- `转绘方案/全剧/角色确认表.md`
- `转绘方案/全剧/asset_confirmation.json`
- `转绘方案/全剧/character_confirmation.json`

在写上述确认文件前，必须先从各集 `video_understanding.json` 归一化生成全剧源片资产候选表：

```text
原片分析/全剧/source_asset_candidates.json
```

`asset_confirmation.json` 的每个资产行必须包含 `sourceCandidateIds`，并能追溯到这个源片候选表。

聊天中必须展示统一紧凑确认表，列名固定为：

```text
资产类型 | 原片名称 | 原片定位 | 目标名称 | 目标说明
```

出现集数、源片候选 ID、证据时间、生产方式、上传/AI 路线和用户决策必须写入 `资产确认表.md`、`asset_confirmation.json` 和相关 mapping 文件，不要放进聊天里的紧凑确认表。写完四个资产确认文件后，必须运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-asset-confirmation.mjs --project-root "<项目根目录>"`；如果失败，必须根据错误重写并重跑，直到通过后再发确认表或继续生产。

确认表面向中国用户，默认必须用中文展示说明信息。`原片名称`、`原片定位`、`目标说明` 必须写中文；`目标名称` 可以保留目标市场资产名（例如英文角色名/场景名），必要时可加中文括注。不要把英文-only 的 `sourceNameOrLabel`、`sourcePositioning` 或 `targetDescription` 直接贴到用户可见确认表；英文生产描述只保留在内部 JSON 字段中，并同时提供中文制片人可读字段供确认表渲染。

多集模式的第一步资产确认用户可见文件也必须固定：聊天内展示这张紧凑确认表，文件链接只给 `转绘方案/全剧/资产确认表.md`。不要在聊天中链接 `角色确认表.md`、JSON、registry、单集分析文件、日志或 `.shotfun` 内部文件。

用户需要确认：

- 原视频角色、场景、道具是否识别正确。
- 原视频角色和待生产新视频角色的对应关系是否正确。
- 哪些资产使用用户上传图，哪些由 AI 生成，哪些用上传图作为参考再生成。
- 是否允许全剧共享同一套角色卡、场景关键帧和核心道具。

用户确认前，不要提交正式视频生成。对于可并行的准备工作，可以继续整理 ASR、源镜头分析和提示词草稿，但不要生成依赖未确认角色映射的最终资产。

## 资产一致性规则

全剧共享资产只生成或注册一次，然后跨集复用。包括：

- 常驻角色卡
- 常驻角色服装基准
- 主场景关键帧
- 核心道具
- 统一视觉风格
- 统一目标市场设定
- 统一角色姓名和身份

每集提示词只能引用全剧 registry 中的目标资产，例如：

```text
@image character:M01
@image scene:S01
@image prop:P01
```

如果某集需要新增角色、场景或道具，必须先追加到全剧 registry，再由该集引用。不要只在某一集的 prompt 中临时发明新资产。

## 生成计划和并发

全剧资产确认完成后，可以并发为每集创建：

- `转绘方案/{episode_id}/分段/generation_units.json`
- `转绘方案/{episode_id}/分镜/target_shots.json`
- `转绘方案/{episode_id}/提示词/prompt_manifest.json`
- `转绘方案/{episode_id}/提示词/final/{unit_id}.prompt.txt`
- `转绘方案/{episode_id}/确认/pre_generation_confirmation.md`

每集生成计划必须引用全剧 registry，并校验所有角色、场景和道具 id 可解析。
每集必须先从 `source_shots.v2`、目标本地化合同、全剧 registry、资产确认表和对白改写结果生成 `target_shots.json`，再从 `target_shots.json` 打包 `generation_units.json`。每个 generation unit 必须写 `targetShotIds` 和 `subShots[].localTimeRange`，本地时间从 `0.00s` 开始并覆盖该 unit 全长。随后写轻量 `prompt_manifest.json`，只记录每个 unit 的资产绑定、`@imageN` 映射和最终 `promptTextPath`；不要把长篇 prompt 正文或 target shot 正文复制进 manifest。最终提交给 Seedance/SD2 的文本只来自独立 `提示词/final/{unit_id}.prompt.txt` 文件，并由 `target_shots.json + generation_units.json + prompt_manifest.json` 渲染出来。`prompt_drafts.json` 仅允许作为 legacy/debug 文件存在，不得作为正式 prompt 来源；如果它含有 `promptText`，校验必须失败。
全剧/多集批量提交 Seedance/SD2 前，每个 `.shotfun/generation_tasks.json` task 必须记录对应 `promptTextPath`，并且这些 prompt 文件必须通过最终提示词 QA：本地时间从 `0.00s` 开始、按 subShot 分段、无 `NaN`、无源人物名泄漏、无未绑定 `@imageN`、无泛指主体承载关键动作、无重复对白、无 summary-only 或 table-only prompt。
每个 generation unit 的 `durationSeconds` 必须是 4-15 秒。多集模式下如果某一集出现 `<4s` 或 `>15s` 的候选 unit，必须在该集内部自动合并、拆分或重平衡边界，并同步重写该集 `target_shots.json` 的必要时间适配、`generation_units.json`、`prompt_manifest.json`、独立最终 `.prompt.txt` 和 `pre_generation_confirmation.md`；不得把该集跳过，不得要求用户手动处理，也不得用不合规分段继续后续流程。
每集的 `source_shots.v2` 必须先使用与 `video_understanding.v2` 对齐的 `shots[]` 字段结构，并覆盖真实源片从 0 到结尾的完整时间轴。`video_understanding.json` 的时间戳只作为分析证据；如果某集的视频理解时间轴超过源片真实时长、缺后半段、出现时间洞，或 source_shots 看起来把长镜头硬截成 15 秒，必须根据 ffprobe/源文件时长、抽帧、ASR/字幕和可见剪辑边界修复 source_shots，不能把缺失内容留给 generation_units 或最终 prompt 自行补。多集方案确认前必须先运行：

```bash
node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-shots-schema.mjs --project-root "<project-root>" --scope all
node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-source-timeline-coverage.mjs --project-root "<project-root>" --scope all
```

两个脚本都返回 `ok=true` 后，才允许进入全剧 generation unit 方案确认。

如果用户语义是全剧/全部/多集都处理，视频方案确认前必须先完成全部 expected episodes 的方案文件，不允许只给 EP01 或当前可见集。确认前运行：

```bash
node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-generation-scope.mjs --project-root "<project-root>" --scope all --stage plan
```

该校验必须确认每一集都有 `target_shots.json`、`generation_units.json`、`prompt_manifest.json`、每个 unit 的独立最终 `.prompt.txt` 文件和 `pre_generation_confirmation.md`。只有用户明确要求“只跑第 N 集 / 先试一集 / 当前集”时，才允许改用 `--episode-id EPxx --stage plan`。

付费生成可以有两种确认方式：

- 全剧批次确认：一次确认多个 episode 的片段数量、模型、报白状态和余额检查状态。
- 单集确认：每集独立确认并生成。

无论使用哪种确认方式，都必须明确告诉用户确认范围。用户确认后，按全局并发上限提交确认范围内各集生成任务。不同 episode 可以并发；同一 episode 内如果有 `tail-frame-bridge` 或其他连续性依赖，则该 episode 内部按依赖顺序执行。用户语义是“全部 / 全剧 / 整部剧 / 多集都生成 / 这些都生成”时，确认范围默认是 `原片分析/全剧/source_episode_index.json` 里的全部 episode；不要只提交 EP01、当前 episode 或第一批可见 episode。只有用户明确说“只生成第 N 集 / 先跑一集 / 试跑当前集”时，才允许收窄确认范围，并必须在确认文案和 `.shotfun/generation_tasks.json` 中写清 scope。

## 关键门禁

多集模式下必须遵守这些门禁：

- 没有完成全剧角色/资产汇总，不允许生成最终角色卡。
- 用户没有确认全剧角色映射，不允许进入正式视频生成。
- 全剧共享资产没有落地，不允许每集各自生成替代资产。
- 每个 `hasAudio=true` 的 episode 都必须有成功的 `原片分析/{episode_id}/台词/asr_raw.json` 和 `原片分析/{episode_id}/台词/asr_status.json`。多集批量模式禁止只跑 EP01 ASR 后继续处理 EP02+；缺任一集 ASR 时，阻断该集 `source_shots`、`target_shots`、`prompt_manifest`、最终 prompt 和付费生成。
- 每集付费生成前，必须校验引用的角色、场景、道具都来自全剧 registry。
- 全剧/多集视频方案确认前必须运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-generation-scope.mjs --project-root "<project-root>" --scope all --stage plan`。该脚本必须确认全部 expected episodes 都已产出可检查方案和最终 prompt 文件；缺任一集或任一 prompt 文件时，不允许询问用户确认方案。
- 全剧/多集确认后，正式提交前必须运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-generation-scope.mjs --project-root "<project-root>" --scope all --stage submit`。该脚本必须确认 `generation_tasks.json` 覆盖全部 expected episodes 和每个 generation unit，并且每个 task 的 `requestedDurationSeconds` 等于对应 generation unit 的 `Math.ceil(durationSeconds)`；缺任一集、任一 unit，或出现固定 5 秒请求时，不允许提交或宣称完成。
- 每集付费生成前，必须运行 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-character-bindings.mjs --project-root "<project-root>" --episode-id <episode_id>`、`node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-dialogue-coverage.mjs --project-root "<project-root>" --episode-id <episode_id>`、`node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-dialogue-dedupe.mjs --project-root "<project-root>" --episode-id <episode_id> --fix` 和 `node agent-skills/shotfun-drama-localization-pipeline/scripts/validate-voice-bindings.mjs --project-root "<project-root>" --episode-id <episode_id> --stage plan`，四者都 `ok=true` 才允许进入确认；正式提交前还必须用 `--stage submit` 重跑音色绑定校验，确认 `.shotfun/generation_tasks.json` 已记录实际 `audioFiles`、`audioUrls` 或 `audioRefs`。
- 对含脸或可能含脸的跨集共享参考，仍必须完成 ShotFun `Asset://...` 素材报白。
- 如果某集发现新重要角色，必须更新全剧 registry，并在需要时补充用户确认。

## QA 和最终交付

多集模式除了单集 QA，还必须做全剧一致性 QA：

- 同一角色跨集姓名、面貌、服装基准、年龄感和身份一致。
- 同一场景跨集空间结构、风格、光线逻辑和关键物件一致。
- 核心道具跨集外观和状态变化符合剧情。
- 目标语言、目标市场、文化本地化策略全剧一致。
- 每集标题、编号、输出路径和最终视频链接可追踪。

最终交付时，聊天中只按 episode 列出每集最终成片文件，并且必须使用可点击 Markdown 文件链接，例如 `- [EP01](结果/成片/EP01.mp4)`、`- [EP02](结果/成片/EP02.mp4)`。不要只给一个混合目录链接，不要输出不可点击的 `成片目录`、`视频片段目录` 或裸路径，也不要在最终回复里链接 raw segments、QA 文件、manifest、日志、报表或调试文件；全剧 QA 摘要写入内部文件，只有用户要求时再展示。
