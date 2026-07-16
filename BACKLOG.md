# manju-studio 任务看板(BACKLOG)

> **单一执行真相。每个会话必读(SessionStart hook 自动注入)。** 规则见项目 `AGENTS.md` / SKILL.md Harness Control Plane。
> 状态:📋 待办 · 🔨 进行中 · ✅ 完成 · ⏸️ 搁置。
> 读取顺序:**本看板 → 任务引用的 SPEC → 代码**。
> 铁律:需求即任务(提了就建,别只活在对话里);开工从看板顶取并改 🔨;做完改 ✅+提交;**禁止 P0/P1 分级、禁止多阶段执行**,任务清楚即起 Workflow/并行 subagent 一次做完;改方向/架构/数据归属的 SPEC **过审(spec-review gate,verdict≠FAIL)才准开工**。

## 🔨 进行中 / 📋 待办(按执行顺序,从上往下取)

| ID | 任务 | 状态 | 文档 | 审核 | 一句话 |
|---|---|---|---|---|---|
| T-001 | Stage 1 PLAN：PRODUCT_SPEC 撰写 + 跨模型评审 + 用户签核（确认①） | ✅ | [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | PASS | 评审 PASS（4 minor 已回改，见 [review](PRODUCT_SPEC.review.md)）；待 RAT 实测 + 用户签核 |
| T-002 | Stage 2 CONTRACT：服务契约 + 逐 FR 数据链路可行性 | ✅ | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | CONCERNS(已处理) | 35 操作 + 21 行可行性全 feasible；评审 blocker/major 全回改；确认②=DEC-005 |
| T-003 | Stage 3 DESIGN：UI_RULES + PAGE_SPEC（binding 全覆盖） | ✅ | [PAGE_SPEC.md](PAGE_SPEC.md) | — | 11 页 binding 双向 0 悬空；错误码×展示态全枚举覆盖；gate06/05 pass |
| T-004 | Stage 4 BUILD：切片拆解 + 逐片实现（进本看板逐条展开） | 📋 | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | 首动作 = 附录 C5 U1~U5 RAT 实测 + HARD-005 PoC |

> 审核列:`—` 免审(琐碎)/ `待审` / `PASS` / `CONCERNS(已处理)` / `FAIL`(评审未过,修改 spec 后重审)。改方向/架构/数据归属的任务,开工前此列须为 PASS 或 CONCERNS(已处理);`待审`/`FAIL`/裸 `CONCERNS` 标 🔨 会被 backlog-guard hook 阻断。

## ✅ 已完成(粗粒度,倒序)

| 任务 | 文档 |
|---|---|
| <已完成功能> | <spec> |
