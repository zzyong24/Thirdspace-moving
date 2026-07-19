# Universal 不定义项目结构

`universal` 是总路由索引，不是业务 workflow，因此不定义任何用户项目目录、`.shotfun/` 状态、产物路径或 workbench 分区。

如果某个请求需要项目结构规则：

1. 先通过 `universal/SKILL.md` 路由到具体 skill 包。
2. 再读取该 skill 自己的 `references/project-structure.md` 或等价说明。
3. 只有具体 skill 才能决定用户可见目录、内部状态文件、产物归档和 workbench 映射。

当前已知：

- `drama-gen/`、`shotfun-drama-localization-pipeline/` 等 workflow skill 可以定义自己的项目结构。
- `shotfun-core/` 只提供共享调用和输出约定，不是某个具体项目结构。
- `other-skills/`、`koubo/`、`media-download/` 等应在自身规则中说明输出位置。

不要在 `universal` 中创建 `.shotfun/` 模板，也不要把任何真实项目实例状态提交到本目录。
