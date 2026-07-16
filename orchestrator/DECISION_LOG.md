# Decision Log

## Purpose

Record confirmations, assumptions, tradeoffs, accepted risks, and skipped stages so future agents do not need chat history.

## Decision Entry

```text
ID: DEC-001
Date: <date-or-run-id>
Stage: <stage id and name>
Type: user-confirmation | default-assumption | tradeoff | accepted-risk | stage-skip | scope-change
Decision: <what was decided>
Rationale: <why this is reasonable>
Pattern-Ref: <借鉴/复用的 PAT-NNN,或 none(并说明为何是新取舍)>
Asset-Ref: <复用的 assets/ 资产 id(MOD-NNN / PAT-NNN),或 none>
Source: <user message, artifact path, or evidence>
Affected Artifacts: <paths or IDs>
Invalidates: <stage IDs, artifact paths, or none>
Owner: <user | agent | team>
Revisit Trigger: <when this must be reconsidered>
Status: active | superseded | deprecated
```

## Completion Standard

- Any A-level question answer is recorded.
- Any default assumption that affects product behavior, data, cost, security, user trust, contracts, or release scope is recorded.
- Any accepted risk includes the user's explicit acceptance and revisit trigger.
- Any skipped stage includes reason, risk, and downstream impact.
- 借/建决策必须填 `Pattern-Ref`(借鉴优先的留痕,reuse 反链统计 + 模式遥测的锚点);若复用了 `assets/` 资产则填 `Asset-Ref`。

## Prohibited

- Do not hide decisions only in chat.
- Do not record vague decisions like "looks good"; name the artifact, scope, and consequence.
- Do not overwrite old decisions; append superseding entries.

```text
ID: DEC-001
Date: 2026-07-16
Stage: 1-plan
Type: user-confirmation
Decision: 产品方向七项确认：① 借鉴梵子但做自有产品设计（不照抄）；② 生成只接云 API，不做任何本地推理；③ 桌面技术栈 Tauri；④ AI 助手采用 ai-context 文件化方案（兼容外部 agent）；⑤ 商业模式 BYO-key 先行、架构预留积分网关；⑥ 首发场景国内漫剧优先，海外/带货为下一代模块；⑦ 纯单机单用户，无服务端。
Rationale: 用户在 AskUserQuestion 中逐项选择；BYO-key+单机使 MVP 周期减半且贴合数据主权差异化。
Pattern-Ref: none（方向级取舍，依据为用户确认与 docs/research 调研）
Asset-Ref: none
Source: 用户 2026-07-16 会话两轮 AskUserQuestion 回答；竞品截图分析
Affected Artifacts: PRODUCT_SPEC.md
Invalidates: none
Owner: user
Revisit Trigger: 商业假设证伪信号（beta 第 30 天检验时点，见 PRODUCT_SPEC Success signals）触发⑤重议；海外/带货模块立项触发⑥扩展
Status: active
```

```text
ID: DEC-000
Date: 2026-07-16
Stage: 1-plan
Type: tradeoff
Decision: Scale triage class = M (SKILL.md 「Scale Triage」). Constitution placeholder: PRODUCT_SPEC.md, due at 1-plan approval.
Rationale: one DEC pre-authorizes the class's stage merges/skips; no per-stage skip DECs needed.
Pattern-Ref: none(分诊规则本身即依据)
Asset-Ref: none
Source: tools/init-project.sh
Affected Artifacts: orchestrator/ARTIFACT_MANIFEST.yaml
Invalidates: none
Owner: user
Revisit Trigger: project outgrows class M (e.g. real users appear on an S project)
Status: active
```
