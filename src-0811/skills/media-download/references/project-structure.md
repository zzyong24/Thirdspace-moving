# Dummy Workflow 02 项目结构

这是这个占位 workflow 的目录约定模板。真正上线前请按自己的项目结构重写；下面列的是通用示例，不是强制业务目录。

## 读取顺序

决定把产物写到哪里时，按下面顺序判断：

1. 先读选中的 workflow skill 的 `SKILL.md`。
2. 再读这个文件。
3. 再读当前项目的 `.shotfun/project_manifest.json`。
4. 再读当前项目的 `.shotfun/agent_context.md`。
5. 再读 `.shotfun/project.json`、`.shotfun/artifacts.json` 和 `.shotfun/workbench.json`（如果存在）。
6. 如果 workflow 没有更具体的规则，就默认用 `自由生成/` 放探索性媒体。

如果项目状态和这个包约定不一致，先说明差异，再迁移或重写路径。

## 可见目录示例

| 目录 | 含义 | 用法 |
| --- | --- | --- |
| `自由生成/` | 探索性媒体和一次性试验 | 当内容不属于主 workflow 的正式产物时，把单次生成的图片、视频、音频和测试放这里。 |
| `素材/` | 用户提供或可复用的源素材 | 只有当 workflow 明确把它们视为项目资产时，才把长期引用文件放这里。 |
| `工作流/` | workflow 自己维护的结构化输出 | 在真实 workflow 定义好具体文件名后，把 spec / plan / manifest 的 JSON 或 Markdown 放这里。 |
| `成片/` | 最终交付物 | 只有当 workflow 把产物标记为 final 后，才把最终视频、封面、导出包放这里。 |

如果某个 workflow 有更贴合的目录名，可以在这里直接改成自己的命名；这份模板只负责把规则写清楚。

## 内部状态

使用 `.shotfun/` 存放内部文件：

| 路径 | 含义 |
| --- | --- |
| `.shotfun/project.json` | 项目元数据、workflow 绑定、别名和当前 project config |
| `.shotfun/project_manifest.json` | 项目契约和 workflow 指针 |
| `.shotfun/agent_context.md` | Codex 可读的项目上下文和最新的持久交接状态 |
| `.shotfun/artifacts.json` | 生成和上传文件的 artifact 索引 |
| `.shotfun/workbench.json` | Claw workbench 的分区定义和文件匹配规则 |
| `.shotfun/workbench-history/` | 当映射被重置或替换时，保留旧的 workbench 定义 |
| `.shotfun/uploads/` | 用户上传池和上传索引 |
| `.shotfun/runs/` | 运行状态、日志、确认记录和可恢复的 manifest |
| `.shotfun/logs/` | 日志 |
| `.shotfun/cache/` | 缓存 |
| `.shotfun/tmp/` | 临时文件 |

一句话记忆：manifest 说“我是谁、去哪里读规则”；project 说“我现在怎么配置、路径叫什么”；workbench 说“这些文件在工作台怎么分栏”；artifacts 说“我已经有哪些真实产物”。

这些文件只有在用户创建或打开真实 Claw 项目后才应该出现在项目根目录下。这个 `references/project-structure.md` 只负责描述规则和期望结构，不要在 skill 包里预置 `.shotfun/` 目录或把某个项目实例的状态文件提交进来。

Coding agent 可以按这个顺序落地：

1. 在 skill 包里写清 workflow 规则和项目结构契约。
2. 接入 Claw Client 的项目创建逻辑时，让新项目脚手架在项目根目录生成 `.shotfun/project_manifest.json`、`.shotfun/project.json`、`.shotfun/workbench.json`、`.shotfun/artifacts.json`。
3. Agent 进入真实项目后，先读取这些文件；当配置、工作台分组或产物状态变化时，再更新对应文件。
4. 如果当前工作目录不是项目根目录，只说明规则，不创建或修改 `.shotfun`。

## Workbench 约定

Workbench 是对项目文件的语义视图。它应该理解 workflow 的真实目录结构，而不是只看聊天状态。

用 `.shotfun/workbench.json` 定义 workbench 时：

- 使用稳定的 section id 和标题
- 用 `pathPrefixes` 映射可见目录
- 用 `namePatterns` 或 `keywords` 做跨目录或按文件名分组
- 当应用支持重置或替换定义时，把 `historyDir` 放到 `.shotfun/workbench-history/` 下
- 把用户可见产物放在可见目录里，不要藏进 `.shotfun/`

当聊天进度改变了项目时，先写真实文件，再更新对应的 `.shotfun` 状态：

- `.shotfun/artifacts.json` 用于记录 app 或后续 agent 需要复用的生成/导入文件
- `.shotfun/runs/` 用于任务 manifest、确认、重试和可恢复的机器状态
- `.shotfun/agent_context.md` 用于保存持久、可读的人类交接状态
- `.shotfun/workbench.json` 只有在分组或匹配规则变化时才更新

如果最新进度只存在于对话里，不要把 workbench 说成已经更新。

如果要参考当前仓库里的集成样例，可以看看 `drama-gen/`，但只参考它的目录拼装、状态流转和 workbench 接法，不要照搬它的领域规则。

## ShotFun 媒体输出

使用 `shotfun-core` 的单能力 CLI 且带 `--wait` 时，`--project-code` 要传项目根绝对路径。成功下载的媒体默认可以出现在：

```text
自由生成/<run-id>/
  images/
  videos/
  audio/
```

这只是媒体探索的默认示例。真实 workflow 可以在本文件中定义更贴合自己的可见目录。

当 CLI 检测到项目根目录时，也应该更新 `.shotfun/artifacts.json`。
