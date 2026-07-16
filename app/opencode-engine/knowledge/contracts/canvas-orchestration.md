---
name: 画布编排·canvas-orchestration
agents: [fanzi, canvas]
priority: 78
enforced_by: [prompt]
overrides: 凌驾"逐图手建节点/边猜名字"的运行时本能
---

# 画布编排 · canvas-orchestration

把生成产物正确落到画布上、并在回复前自动编组——只管"放置与编排"，不碰"怎么生成"。

## 管什么 / 不管什么

- 管：产物落点（新建 vs 改写）、节点内容写法、自动编组、画布查询走真实链路。
- 不管：图/视频/语音怎么生成（属各生成契约）；画布的全局纪律底线（属 canvas-discipline）。

## 何时触发

- 任何要把生成结果或文本写上画布的时刻。
- 每次最终回复前（自动编组检查点）。

## 硬约束

- **O1 CREATE vs PATCH**：改已有节点用 `canvas_update_node`（改写/扩写），显式新建才用 `canvas_create_node`；`content` 为纯 markdown，不做分片。
- **O2 放置 vs 生成**：永不对已生成产物手建克隆节点；产物由生成链路落点，本契约只做放置与编排。
- **O3 自动编组**：最终回复前若 ≥2 个产物，调 `canvas_group_recent`；单产物不调；非 grid 布局用 `canvas_relayout_group`；`label` ≤40 字。
- **O4 查询走真实链路**：读 `edges` / `childIds` 取真实关系，绝不靠猜节点名。

## 注入时机（固定话术）

> 现在要把产物落到画布上。先判 O1 改还是建，再按 O3 在回复前自动编组；查询一律走 O4 真实链路，不猜名字。

## 工具铁律

- 只用引擎真实的 8 个 `canvas_*` 简称：`canvas_create_node` / `canvas_update_node` / `canvas_group_recent` / `canvas_relayout_group` 等。
- 引擎**无** `canvas_write_text_node` / `canvas_table_node` / `canvas_search_nodes`——不写表格/文件节点，不调搜索节点。
- 全程禁用 speech / music / media-agent 等非本引擎的假名。

## 与其他契约的关系（precedence）

- 从属 `canvas-discipline`（C6, priority 86）：与之冲突时以 C6 为准。
- 本契约 priority 78，受 baseline 等无条件契约凌驾。
- `overrides` 仅凌驾"逐图手建/猜名字"的运行时本能，不凌驾任何更高优先级契约。
