# Universal 路由维护说明

`agent-skills/universal` 是整个 `agent-skills/` 的总路由索引，不是业务 skill。

它的职责：

- 汇总当前仓库中的独立 skill 包；
- 说明用户意图应该路由到哪个目录；
- 帮助维护者在新增、删除、重命名 skill 包时更新索引。

它不应该包含：

- 任何生成、下载、发布、分析的业务流程；
- 任何 `scripts/`、`prompts/`、`examples/`、`templates/`；
- 任何 ShotFun OpenAPI wrapper；
- 任何项目文件结构、`.shotfun/` 状态或 workbench 规则；
- 任何具体 task skill 内容。

## 当前 Skill 包

| 目录 | 类型 | 说明 |
| --- | --- | --- |
| `shotfun-core/` | shared core | ShotFun OpenAPI、模型目录、CLI/service、输出和调用约定 |
| `drama-gen/` | workflow skill | 精品剧/短剧生产 |
| `shotfun-drama-localization-pipeline/` | workflow skill | 视频转绘、剧集本地化、多集转绘 |
| `koubo/` | workflow/task skill | 口播视频、真人出镜、封面、产品 demo/HyperFrames 混剪 |
| `media-download/` | task skill | 抖音/TikTok/YouTube/Bilibili 视频下载 |
| `ecommerce-video-agent/` | task/workflow skill | 电商视频 prompt、广告视频模板、卖点分析 |
| `other-skills/` | task skill collection | 公众号、小红书、通用生图、参考视频分析、HyperFrames、视频号发布等杂项能力 |
| `universal/` | router only | 总路由索引；不放实现 |

## 新增 Skill 包时

1. 在 `agent-skills/<new-skill>/SKILL.md` 中写清触发场景、边界和执行规则。
2. 如果该 skill 有长说明，放在自己的 `references/` 中。
3. 如果需要服务实现，优先复用 `shotfun-core`；确实属于该 skill 的领域脚本才放进该 skill。
4. 更新 `universal/SKILL.md` 的 `Skill 包索引` 和 `用户意图到 Skill`。
5. 更新本文件的 `当前 Skill 包` 表格。

## 重命名或删除 Skill 包时

1. 用 `rg` 检查旧目录名是否被引用。
2. 更新 `universal/SKILL.md` 和本文件。
3. 同步更新相关 skill 中的交叉引用。
4. 不要在 `universal` 中保留旧 skill 的业务说明。

## 路由原则

- 路由到最窄的匹配 skill。
- 不确定时先读目标 skill 的 `description` 和一级标题，不要把多个 skill 的规则混在 `universal` 中。
- 底层媒体能力统一路由到 `shotfun-core`。
- 杂项 task skill 统一路由到 `other-skills`。
- 领域 workflow 优先路由到对应独立目录。
