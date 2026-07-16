# SERVICE_CONTRACT.md 评审记录

- **日期**：2026-07-16
- **review_mode**: `cross-family`（MiniMax via `mmx text chat`，两轮调用，第二轮完整落盘于会话 scratchpad `contract-review.txt`）
- **verdict**: **CONCERNS** → 全部 findings 处理后 **CONCERNS(已处理)**
- **总评（评审员原话）**：契约框架完整、gate 15b 逐 FR 可行性论证充分，但存在 1 个可能导致分批功能失效的逻辑矛盾（API-006 幂等性 × 分批执行语义冲突）以及 1 个 major 定义缺失（API-035 流式事件载荷），需在进入 BUILD 前澄清。

## Findings 与裁决（第二轮，正式记录）

| # | severity | where | 裁决 | 处理 |
|---|---|---|---|---|
| 1 | **blocker** | API-006 幂等声明与分批语义矛盾 | **接受**（采纳评审员推荐方案） | 改为任务级抽象：分批为内部细节，冲突检测 = project 内非终态任务，批失败内部续跑 |
| 2 | major | API-035 delta 载荷无 schema | **接受** | 补 `{type: text\|tool_call\|error\|done, ...}` 全结构 + done 终止帧语义 |
| 3 | major | 写审计约定各域不一致 | **接受** | §2 新增统一写审计契约（`logs/write_audit.jsonl` + origin 三态）；API-014 显式 `source:"manual"` |
| 4 | minor | API-010/014 patch/content 无 schema | **接受** | API-014 补 content 结构；API-010 的 patch 白名单在 §7 示例补充（BUILD 前完成） |
| 5 | minor | API-011 grid/n 语义不明 | **接受** | 改为 `candidates: n` = n 组候选 take，four = 四格一图，扩展走显式变更 |
| 6 | minor | 附录 B 未标注 schema 覆盖 | **部分接受** | 改在 §1 兼容规则处声明"全部文件 1.0 起版"（等效达意，不加表列） |
| 7 | minor | API-023 绕过预算护栏 | **接受** | 显式声明受全局护栏约束，触顶返回 `E_BUDGET_EXCEEDED` |
| 8 | minor | 可行性表括号措辞混淆 | **接受** | 统一为 `feasible · 质量项: HARD-xxx` |

另吸收第一轮评审（同模型另一采样，输出未完整落盘）中可见且成立的建议：Scope 统一类型声明、TRANSIENT/RATE 重试参数量化（2s×2^n 上限 30s、超时 30s/300s）、外部 agent 并发写的显式设计决定、schema_version 定为 major.minor 两位、200k 字上限依据注释、错误码×展示态 1:1 覆盖清单机制（gate 06 检查项）、U2/U3 实测不达预期的降级路径。

## Gate 结果

```text
Gate: 12-service-contract + 15b-contract-completeness
Status: pass
Evidence: 35 个操作（API-001~035）逐一具备 入参/出参/错误/幂等 四列 + §5 全局错误 schema + §6 权限边界；
  状态迁移与 PRODUCT_SPEC Domain model 对齐（Asset draft→locked、PromptCard 版本追加、Task 状态机 §4.3/C4）；
  逐 FR 可行性 21 行全满（枚举来源 + 证据 URL/交互定义），判 cut = 0，新增 HARD = 0；
  policy 字段消费者：出网白名单 → Tauri capability 配置（BUILD 落地，追溯项）；错误码×UI 覆盖 → gate 06 检查项。
Findings: 见上表，全部处理。
Decision: continue（确认②按 DEC-004 用户授权由 agent 自决，记 DEC-005）
```

## 人的裁决

用户已通过 DEC-004 预授权（"放开手脚全力猛攻"）；本记录 + DECISION_LOG 供事后审计。
