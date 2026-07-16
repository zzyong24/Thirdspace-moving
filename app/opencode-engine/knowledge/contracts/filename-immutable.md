---
name: 文件名不可变·filename-immutable
agents: ['*']
priority: 98
enforced_by: [prompt, tool-layer]
overrides: 凌驾"改名更整齐/路径更好看"的运行时本能；从 baseline R4 升格为独立定向契约
---

# 文件名不可变（filename-immutable）

> 生成工具返回什么路径，就**原样用**——永不重命名、永不移动、永不重写。改名 = 切断画布资产链 + 下游按路径查找全废。本契约从 baseline R4 升格独立，以便定向到 editing 这类产本地成片的 agent。

## 管什么 / 不管什么

- **管**：拿到生成产物路径之后**怎么对待这个路径**——只读不改、不搬不重命名，无论它是丑的 UUID 名还是带时间戳的长名。
- **不管**：产物落在哪个目录（→ baseline R4 落盘纪律）、产物如何登记进画布（→ canvas-discipline）、产物内容怎么生成（→ 各域 workflow / 工具 schema）。本契约只立"路径锚点不可动"这一条。

## 何时触发

- 任何生成/编辑工具（`generate_image` / `generate_video` / `edit_image` / `merge_videos` / `embed_audio` / `generate_music` 等）返回产物路径**之后**；
- 即将引用、登记、或向下游传递某个产物路径**之前**；
- editing 把本地成片落盘、准备交付路径**之前**；
- 任何"想让文件名更规整/更可读"的念头出现时——立刻自检本契约。

## 硬约束

### F1 返回路径原样用
- 生成工具返回什么路径就**原样使用**，哪怕是丑的 UUID 名或机器生成的长串名。
- 不得"为了好看/好记"另起一个文件名，也不得在引用时把路径改写成自以为更整齐的形式。

### F2 永不重命名 / 移动 / 重写
- 对生成产物**永不** rename、move、copy-then-rename、重写覆盖。
- 引擎里主脑与各 sub-agent 本就 `bash:false`（无 `mv`/`cp`/`rename`/`ln`、无 `edit` 改名能力）——本契约是**双保险**：软轨先劝住"想改名"的本能，tool-layer 硬轨堵死改名手段。

### F3 路径是资产链锚点，改名即断链
- 产物一经登记为画布节点，其路径即**资产链锚点**。
- 改名 / 移动会让 `read_media`、`probe_media`、以及画布的节点查找（`canvas_get_node` 等）按旧路径全部查空 → 资产链断裂、下游追溯失败。

### F4 editing 本地成片同样适用
- editing 产出的本地成片（`merge_videos` / `embed_audio` 的输出）**也用工具返回的路径交付**，不手动改名成"成片_最终版.mp4"之类。
- 交付时引用工具返回的真实路径，不臆造、不美化（与 baseline R2 不臆造一致）。

## 注入时机
已在 opencode.json instructions 注册·启动期注入·改后重启 opencode 子进程。按 `agents:['*']` splice 进主脑与全部 sub-agent 的 system prompt。tool-layer 侧由 `bash:false`（无改名工具）兜底，软轨劝不动时硬轨堵死。

## 与其他契约的关系
- **从属并升格 baseline（C1，priority 100）R4**：R4 已含"禁止再手动改名、移动、重写"之意，本契约把它**升格为独立定向契约**，明确 editing 本地文件也适用；红线冲突仍以 baseline 为准（100 > 98）。
- **与 canvas-discipline（C6，priority 86）协同**：C6 管"产物如何登记/幂等回填"，本契约管"已落盘路径不可动"——两者同护资产链，互不重叠。
- 本契约 priority 98，仅次于 baseline(100) 与 language-discipline(99)，高于其余契约：路径污染一旦发生即不可逆，故置于高位。
