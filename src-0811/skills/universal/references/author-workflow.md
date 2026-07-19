---
name: universal
description: ShotFun agent-skills 总路由。仅用于根据用户意图汇总并指向 agent-skills 下的独立 skill 包；本目录不包含任何业务 skill、服务实现、脚本入口、项目结构或产物规则。
---

# Agent Skills 总路由

## 定位

`universal` 是 `agent-skills/` 的总入口和路由索引。它只回答一个问题：用户当前请求应该交给哪个独立 skill 包处理。

本目录不承载任何具体能力：

- 不写业务 workflow 规则；
- 不放 task skill；
- 不复制 `shotfun-core` 服务；
- 不维护脚本、模板、prompt 或示例；
- 不定义用户项目目录、`.shotfun/` 状态或 workbench 规则；
- 不直接调用生成、下载、发布、分析等命令。

选中目标 skill 后，必须进入对应文件夹读取该 skill 的 `SKILL.md`，并按该 skill 的规则继续。

## 路由顺序

1. 先判断是否有明确领域 skill 可以完整覆盖用户目标。
2. 如果是共享底层能力、模型目录、CLI/service 调用规范，路由到 `shotfun-core`。
3. 如果是杂项 task skill，例如公众号、小红书、通用图片、HyperFrames、参考视频分析、视频号发布，路由到 `other-skills`。
4. 如果多个 skill 都相关，优先选择最窄、最贴近用户目标的 skill；只在必要时同时读取多个 skill。
5. 如果没有任何匹配项，说明当前没有专用 skill，再建议新增独立 skill 包；不要把新业务规则写进 `universal`。

## Skill 包索引

| 目录 | 负责内容 | 什么时候读 |
| --- | --- | --- |
| `shotfun-core/` | ShotFun 共享核心能力：OpenAPI 调用规范、模型目录、CLI/service、成本和输出约定 | 需要生图、生视频、TTS、视频处理、视频分析、素材、模型决策、账户余额等底层能力时 |
| `drama-gen/` | 精品剧/短剧从剧本到分镜、角色/道具/场景资产、视频分组、封面和首批视频生成 | 用户要做短剧、精品剧、剧本驱动的视频生产 |
| `shotfun-drama-localization-pipeline/` | 视频转绘、剧集本地化、保留故事节拍和角色关系的再生产流程 | 用户要转绘、视频本地化、多集转绘、参考视频改编 |
| `koubo/` | 中文口播/真人出镜视频包、封面、产品 demo 混剪、HyperFrames 口播包装模板 | 用户给口播稿、标题或个人 IP 内容，希望生成口播视频/封面/混剪 |
| `media-download/` | 抖音、TikTok、YouTube、Bilibili 视频下载到本地 MP4 和 manifest | 用户给平台链接并要求下载、保存、抓取、准备参考视频 |
| `ecommerce-video-agent/` | 电商短视频提示词、Seedance 2.0 广告视频模板选择、卖点分析和改稿提示 | 用户提供商品图或商品信息，要做电商广告/带货短视频 |
| `other-skills/` | 杂项任务能力：公众号封面/文章、小红书图片卡、通用内容生图、参考视频分析、HyperFrames 项目、Web 工作台、视频号发布 | 用户目标是这些独立任务，但不属于上面的领域 workflow |

## 用户意图到 Skill

| 用户意图 | 读取 |
| --- | --- |
| 生成图片、图生视频、TTS、视频处理、视频分析、素材管理、模型价格/推荐 | `shotfun-core/SKILL.md` |
| 短剧/精品剧完整生产 | `drama-gen/SKILL.md` |
| 视频转绘、剧集本地化、多集转绘规则 | `shotfun-drama-localization-pipeline/SKILL.md` |
| 口播视频、真人出镜、口播封面、产品 demo 混剪、口播 HyperFrames 模板 | `koubo/SKILL.md` |
| 下载抖音/TikTok/YouTube/Bilibili 视频 | `media-download/SKILL.md` |
| 电商视频、商品卖点视频、广告短视频 prompt | `ecommerce-video-agent/SKILL.md` |
| 公众号文章/封面、小红书图卡、通用内容生图、参考视频分析、HyperFrames 项目、视频号发布 | `other-skills/SKILL.md` |

## 维护规则

- 新增一个独立 skill 文件夹时，在本文件和 `references/README.md` 中补一行索引。
- 删除或重命名 skill 文件夹时，同步更新本路由。
- 不要把被路由 skill 的细节复制到这里；这里保留一句话能力边界即可。
- 如果某个能力需要服务实现，统一放在对应独立 skill 或 `shotfun-core`，不要放在 `universal`。
- 如果某个 skill 有自己的项目结构或 workbench 规则，只在该 skill 的 `references/` 中维护。
- 当用户从全能入口触发任何会消耗 ShotFun 积分的图片、音频、视频或多媒体生成时，路由到目标领域 skill 后，遵守该 skill 和 `shotfun-core` 的结构化失败报告规则：成功项的链接、可恢复状态和 `taskNo` 不能被后续失败原因覆盖。

## 交付规则

当 `universal` 被选中时，最终回答应只说明：

- 已识别的用户意图；
- 应读取/使用的目标 skill；
- 如果需要，下一步要读取的文件路径。

不要从 `universal` 直接承诺已经生成、下载、发布或写入任何业务产物。
