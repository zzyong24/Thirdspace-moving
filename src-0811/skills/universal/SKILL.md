---
name: universal
description: 媒措Moving全能路由。用于识别用户的真实生产目标并路由到短剧、转绘、口播、电商、媒体下载或其他作者技能；自身不复制业务流程，也不直接提交生成任务。
---

# 媒措Moving全能路由

先阅读 `{{SKILLS_DIR}}/_shared/xiaofan-runtime-adapter.md` 和本目录 `references/author-workflow.md`。

先按 `{{SKILLS_DIR}}/_shared/ai-director-autopilot.md` 盘点用户实际输入并自动判断生产目标。普通用户不需要先选择模式；用户选中的模式只是优先线索，证据不匹配时应自动切换到正确生产内核。

## 唯一职责

识别用户意图并读取最窄、最匹配的技能：

- 剧本到短剧成片：`{{SKILLS_DIR}}/drama-gen/SKILL.md`
- 源视频转绘/本地化：`{{SKILLS_DIR}}/drama-redraw/SKILL.md`
- 口播、真人出镜、不出镜口播、包装混剪：`{{SKILLS_DIR}}/koubo/SKILL.md`
- 商品图到电商广告视频：`{{SKILLS_DIR}}/ecommerce/SKILL.md`
- 用户给平台链接要求下载：`{{SKILLS_DIR}}/media-download/SKILL.md`
- 图片、视频、ASR、TTS、素材、模型目录等共享底层能力：以媒措Moving运行适配契约和 `{{ENGINE_DIR}}` 为准。
- 公众号、小红书图卡、通用内容生图、参考视频分析、HyperFrames、视频号发布等杂项：`{{SKILLS_DIR}}/other-skills/SKILL.md`

路由后必须进入目标技能继续，不得在全能模式里凭记忆简化目标技能。涉及生成时，全部走模型服务适配层；不得调用作者旧网络服务。

路由完成后立即进入目标技能推进免费且可逆的准备工作，不要只报告“下一步”后停住。不要在尚未执行目标技能时声称已经生成、下载或保存产物。
