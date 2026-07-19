# Dummy Workflow 02 参考说明

这个 `references/` 目录会保留在每个 dummy workflow 槽位里。接入真实 workflow 时，请把这里改成 workflow 专属说明，但保留 `references/` 作为长文档和结构契约的入口。

## 迁移已有本地 Workflow

把已有 workflow 搬进 `agent-skills/<skill-name>/` 时，可以按下面方式整理：

| 原始材料 | 建议放置位置 |
| --- | --- |
| 主 agent 指令 | `SKILL.md` |
| agent/provider 配置 | `agents/` |
| workflow 操作手册 | `docs/` 或 `references/workflow.md` |
| prompt 模板 | `prompts/` |
| 较长的运行说明 | `references/workflow.md` |
| 项目目录规则 | `references/project-structure.md` |
| Node/Python/shell 适配脚本 | `scripts/` |
| JSON/YAML schema | `references/schemas/` |
| 示例输入/输出 | `examples/` |

不要把 workflow 导入到本包内部的 `workflow-skills/<skill-name>/`。每个 workflow 自己就是一个顶层 `agent-skills/<skill-name>/` 包。

## 最小 Skill 契约

最终版 `SKILL.md` 至少要讲清楚：

- 什么时候应该使用这个 skill
- 哪些任务不属于这个 skill
- 必填和可选的用户输入
- workflow 是否会消耗 ShotFun 点数
- 付费 API 调用前需要哪些确认
- 输出产物是什么，以及分别写到哪里
- 失败后如何恢复、重试或继续
- 允许调用哪些 `shotfun-core` CLI/service

## Workbench 交接规则

如果 workflow 有 Claw 工作台，`references/project-structure.md` 必须定义：

- 用户在项目侧边栏里应该看到哪些可见目录
- `.shotfun/` 里有哪些隐藏状态文件和目录
- 哪些文件进入 workbench 的哪些 section
- `.shotfun/workbench.json` 应该如何用 `pathPrefixes`、`namePatterns`、`keywords` 匹配文件
- 聊天进度改变项目后，哪些 `.shotfun` 文件必须更新
- 哪些用户可见文件可以证明某一步已经完成

Workbench 应该理解真实项目文件结构。不要让它只依赖聊天摘要；当用户需要检查正式产物时，也不要把正式产物藏在 `.shotfun/` 里。

注意：`.shotfun/project_manifest.json`、`.shotfun/project.json`、`.shotfun/workbench.json`、`.shotfun/artifacts.json` 是真实项目实例里的状态文件，不是 skill 包的一部分。新增 workflow 时，先在本目录说明这些文件应该长什么样、什么时候更新；只有 Claw Client 创建了真实项目，或 Agent 正在真实项目根目录里工作时，才写入这些文件。

## ShotFun Core 使用规则

不要把共享 API wrapper 复制进这个 skill。需要 ShotFun 能力时，调用旁边的 `shotfun-core` 包。

从 vendor root 调用时，常见命令示例：

```bash
node shotfun-core/scripts/cli/image-generate.js --project-code "$PWD" --prompt "..." --wait --agent-output
node shotfun-core/scripts/cli/video-generate.js --project-code "$PWD" --prompt "..." --image-url "https://..." --wait --agent-output
node shotfun-core/scripts/cli/audio-generate.js --project-code "$PWD" --kind single --text "..." --wait --agent-output
node shotfun-core/../shotfun-core/scripts/cli/video-process.js --project-code "$PWD" --operation upscale --video-url "https://..." --wait --agent-output
```

只有当 cwd 就是真实 ShotFun 项目根目录时，才使用 `--project-code "$PWD"`。否则要传真实项目根绝对路径，或传后端项目 code。

## 交接前检查

- `SKILL.md` front matter 里有唯一的 `name`。
- `description` 足够窄，不会让 Codex 在无关请求里误选这个 skill。
- `references/project-structure.md` 和 workflow 的真实项目目录一致。
- 如果 workflow 有工作台，`.shotfun/workbench.json` 的匹配规则已经写清楚。
- 没有把 `.shotfun` 四件套作为静态模板提交到 `agent-skills/<skill-name>/`；它们应该由真实项目实例生成和维护。
- 付费命令前最好有 dry-run 或确认门槛。
- 不要提交 API key、私密 token、签名 URL 或生成产物。

## 关于当前样例

当前仓库里的 `drama-gen/` 可以作为接入方式的样例：它展示了 skill 包、项目目录、`.shotfun` 状态和 workbench 如何协作。但它不是业务模板。新增 workflow 时，只参考它的结构接法，不要复制它的领域目录、产物类型、命名规则或流程判断。
