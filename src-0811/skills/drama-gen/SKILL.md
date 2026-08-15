---
name: drama-gen
description: 媒措Moving短剧生产内核。用于把创意、小说或已确认剧本推进为剧本拆分、角色/场景/道具资产、标准分镜、视频分组、完整视频提示词、参考绑定、逐组生成、补镜和合成，并保留作者 ShotFunClaw 的确认、校验、恢复与并发规则。
---

# 媒措Moving短剧生产内核

## 必读权威

1. `{{SKILLS_DIR}}/_shared/xiaofan-runtime-adapter.md`
2. `{{SKILLS_DIR}}/drama-gen/references/author-workflow.md`
3. 作者工作流点名的本目录 `prompts/`、`references/` 和 `scripts/`

作者工作流决定做什么、按什么顺序做、生成什么结构；媒措Moving适配契约只替换模型、账号、命令和路径。不得把正式流程退化成“剧本→几句提示词→直接出视频”。

## 生产骨架

- 先判断用户是全新制作、已有剧本、已有分镜，还是已有部分资产/视频；复用已有产物，不覆盖用户文件。
- 依作者规则完成项目配置、剧本导入与拆分、视觉风格、基础资产、标准分镜、换装/状态、分镜分组、视频提示词、角色音色、参考素材、付费确认、逐组生成、补镜、合成和封面。
- 快速短片仍使用作者 `drama-gen` 的快速模式，不再切换到另一套简化的首页工作流。
- 作者已提供的正式提示词必须使用作者 `prompts/*.txt`；现有兼容 `.md` 只能作为历史适配对照，不能覆盖作者原文。唯一例外是作者明确未随包提供的六个后台基础资产 taskCode，使用下述媒措Moving等效模板。
- 写入可见 JSON 后，运行作者对应的确定性校验器。校验失败必须修复再前进。
- 并发只用于互不依赖的任务；依赖步骤必须等待上游落盘。已成功任务按输入哈希和任务号跳过，禁止重复扣费。
- 素材盘点、剧本拆分、资产识别、分镜、完整提示词、干跑和校验默认连续推进，由 Codex 采用专业默认并记录理由；不要每个阶段都要求用户点“继续”。只有无法从素材推断且会改变成片方向的冲突才集中提问。

## 图片完成后的硬接力

“参考图已生成”不是可结束回合的交付节点。只要当前剧集的剧本、角色/场景/道具定义和所需参考图已经存在，必须在同一生产回合继续完成以下免费准备链，不得只汇报“缺少标准分镜”后等待用户再问下一步：

1. 复核图片文件真实存在、可读取，名称与角色/场景/道具定义一一对应；缺图或错绑先修复。
2. 扫描当前范围缺少的 `分镜/storyboard-EPXX.json`。缺失本身是待执行步骤，不是阻塞理由；立即调用活动 `scripts/generate-storyboards.mjs --project-root "{{WORK_DIR}}" --episodes <范围> --concurrency 15` 生成标准分镜并检查 `storyboardReview`。
3. 标准分镜通过后，立即调用 `scripts/generate-storyboard-groups.mjs --project-root "{{WORK_DIR}}" --episodes <范围> --concurrency 15` 生成镜头分组。
4. 立即调用 `scripts/build-video-group-prompts.mjs --project-root "{{WORK_DIR}}" --episodes <范围> --concurrency 15`，把每组完整视频提示词和真实参考资产绑定写入工程。
5. 运行作者要求的分镜、对白、提示词、引用上限、画幅、时长和连续性校验；失败时自动修复并重跑受影响步骤。产物落盘后让文件区、流程区和画布读取这些正式文件，不得只在聊天中口头描述。
6. 只有上述质量闸全部通过后，才展示一次合并付费确认：默认建议全部生成，同时保留“先试 2 段”。用户确认后再提交视频，随后自动续取、补镜、拼接和质检。

以下情况才允许在视频付费确认前暂停：源剧本实际缺失或不可读；素材之间存在会改变剧情/人物方向的真实冲突；活动脚本在自动修复后仍终止；参考资产缺失且无法从现有定义生成。不能把“还没运行分镜脚本”“还没生成视频提示词”或“画布尚未刷新”当成需要用户推动的理由，也不要问“接下来要做什么”。

## 媒措Moving可执行边界

本目录 `scripts/` 中的本地规划、编译、迁移、写入和校验脚本可以直接使用。被同步到 `author-scripts/` 的脚本含旧 ShotFun 服务依赖，只保留业务语义，不得直接执行；相应图片、视频、分析、ASR、TTS和批量任务改用共享适配契约里的媒措Moving引擎。

资产图生成必须走活动 `scripts/generate-asset-image.mjs`；两张及以上必须走 `scripts/batch-generate-asset-images.mjs`，不得由 Codex 手写逐张顺序循环。活动单图入口会根据参考图自动转交媒措Moving `gen-image-edit.mjs` 或 `gen-image.mjs`，批量入口负责并发、逐项隔离和结果账本。某一张遇到 502/网关错误时保留该失败记录并继续其他独立图片，不得终止整批，也不得静默改成无参考文生图。

## 基础资产等效实现

作者未随包提供 `character_design_new`、`set_design`、`prop_design` 及三个英文版的后台提示词。不得执行 `author-scripts/identify-assets.mjs`，也不得把媒措Moving实现称为作者原版。改用：

```text
node "{{ENGINE_DIR}}/identify-assets.mjs" --dir "{{WORK_DIR}}" --kind all --language zh --model "{{CHAT_MODEL}}"
```

英文剧本把 `--language` 改为 `en`。该命令默认只编译逐块提示词计划，零网络、零扣费。优先由当前 Codex 会话读取计划中的 `promptPath`，把严格 JSON 写到对应 `responsePath`，再用同参数加 `--apply-responses` 校验并落盘；这样复用当前文本模型，不额外调用第二次模型。

只有用户确认需要无人值守批处理时，才展示计划中的调用次数并加 `--execute`，让脚本调用模型服务当前 `{{CHAT_MODEL}}`。已有有效响应必须续用，损坏或状态未知时禁止自动重交。

六套等效模板位于 `prompts/xiaofan-asset-identification/`，只补作者缺失能力，输出仍严格使用作者下游读取的：

- `资产/角色/角色定义.json` → `characters`
- `资产/场景/场景定义.json` → `scenes`
- `资产/道具/道具定义.json` → `props`

生成后运行 `scripts/validate-prompt-json-contracts.mjs --project-root "{{WORK_DIR}}" --require-prompt-trace`。校验不通过不得进入参考图和分镜阶段。

## 付费门禁

图片和视频提交前必须给出一份合并的可审查计划。付费批量必须得到用户一次明确确认；确认范围后自动生成、续取、补镜、合成和质检，不再逐段询问。任务一旦返回任务号就只续取，部分失败不得覆盖已成功文件。

普通回复使用中文，只展示用户可理解的项目阶段、可点击产物和下一步，不暴露内部技能路径、旧 ShotFun 名称、密钥或 `.shotfun/` 状态目录。
