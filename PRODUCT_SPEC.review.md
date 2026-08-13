# SPEC Review — current

- Task: X-09
- Verdict: CONCERNS
- Round: 1/3 (initial)
- Spec receipt: e396f3366474
- Review receipt: 9e10f2173d0c

## 当前有效问题

| ID | 严重度 | 需求锚点 | 失败模式 | 来源 |
|---|---|---|---|---|
| REV-001 | major | FR-022 | 实现可在两个新建项目上完成 AC-011，却没有导入或迁移任何 0.8.11 既有项目；用户仍需重建素材，违反既有项目目录可迁移及 FAQ-2 的承诺。 | baseline |
| REV-002 | major | FR-013 | AC-006 允许只用一个类别的已知风险样例通过，例如仅扫描剧本；台词、提示词或成片元数据可完全未被检查，仍会在导出前漏掉 FR-013 要求的风险提示。 | baseline |
| REV-003 | major | FR-016 | 规格没有定义共享测试“每机”首赠与“以权益类型幂等”的优先级及唯一键；按权益去重会漏发其他机器的50,000 units，按机器去重又可能不满足 AC-007 的“一条首赠”，造成重复或漏发。ENT-010 仅以 entitlement locator 关联钱包，未消除该歧义。 | baseline |

已销账：—

```spec-review-state
{
  "schema": "spec-review-state/v2",
  "task_id": "X-09",
  "round": 1,
  "max_rounds": 3,
  "review_kind": "initial",
  "verdict": "CONCERNS",
  "summary": "发现三个会使既有需求无法被完整验收或产生不一致结果的问题。",
  "spec_path": "PRODUCT_SPEC.md",
  "spec_sha256": "e396f33664740e2357ec53637410dc668d67927bec303428d81f7650863f5209",
  "constitution_path": "PRODUCT_SPEC.md",
  "constitution_sha256": "e396f33664740e2357ec53637410dc668d67927bec303428d81f7650863f5209",
  "review_path": "PRODUCT_SPEC.review.md",
  "review_mode": "cross-model-same-family",
  "model": "gpt-5.6-terra",
  "policy": "convergent-review/v2",
  "latest_event_hash": "166ed2bf93e52d76f23ab656fe915a82cc79636c861a2260abfb9c6714e646fb",
  "open_findings": [
    {
      "id": "REV-001",
      "status": "open",
      "severity": "major",
      "category": "completeness",
      "requirement_anchor": {
        "id": "FR-022",
        "quote": "项目目录可迁移"
      },
      "acceptance_anchor": {
        "id": "AC-011",
        "quote": "两个系统各完成“激活→对话→生成一个视频→重启恢复→导出”旅程"
      },
      "where": "FR-022 与 AC-011 的项目迁移验收",
      "failure_mode": "实现可在两个新建项目上完成 AC-011，却没有导入或迁移任何 0.8.11 既有项目；用户仍需重建素材，违反既有项目目录可迁移及 FAQ-2 的承诺。",
      "evidence_kind": "spec-contradiction",
      "evidence_ref": "PRODUCT_SPEC.md#FR-022;PRODUCT_SPEC.md#FAQ-2;PRODUCT_SPEC.md#AC-011",
      "risk_class": "confirmed-requirement",
      "disposition": "mitigate",
      "remedy_type": "constraint",
      "scope_effect": "none",
      "origin": "baseline",
      "origin_ref": "round-1 full review",
      "suggestion": "在 AC-011 或单独验收中规定：以既有 0.8.11 项目验证迁移或只读导入，不覆盖原项目，且迁移后相对路径、历史产物与会话可解析。",
      "resolution_evidence": "",
      "parent_id": ""
    },
    {
      "id": "REV-002",
      "status": "open",
      "severity": "major",
      "category": "completeness",
      "requirement_anchor": {
        "id": "FR-013",
        "quote": "对剧本、台词、提示词和成片元数据做平台风险辅助"
      },
      "acceptance_anchor": {
        "id": "AC-006",
        "quote": "已知风险样例被标注证据和建议"
      },
      "where": "FR-013 的风险辅助覆盖范围",
      "failure_mode": "AC-006 允许只用一个类别的已知风险样例通过，例如仅扫描剧本；台词、提示词或成片元数据可完全未被检查，仍会在导出前漏掉 FR-013 要求的风险提示。",
      "evidence_kind": "spec-contradiction",
      "evidence_ref": "PRODUCT_SPEC.md#FR-013;PRODUCT_SPEC.md#AC-006",
      "risk_class": "confirmed-requirement",
      "disposition": "mitigate",
      "remedy_type": "constraint",
      "scope_effect": "none",
      "origin": "baseline",
      "origin_ref": "round-1 full review",
      "suggestion": "规定验收样例覆盖剧本、台词、提示词与成片元数据四类输入，或经确认将 FR-013 收窄为明确的已支持类别。",
      "resolution_evidence": "",
      "parent_id": ""
    },
    {
      "id": "REV-003",
      "status": "open",
      "severity": "major",
      "category": "consistency",
      "requirement_anchor": {
        "id": "FR-016",
        "quote": "渠道权益首赠250,000、共享测试每机首赠50,000；首赠以权益类型幂等发放"
      },
      "acceptance_anchor": {
        "id": "AC-007",
        "quote": "新权益20次并发/重放只产生一个钱包和一条首赠"
      },
      "where": "共享测试首赠的归属与幂等键",
      "failure_mode": "规格没有定义共享测试“每机”首赠与“以权益类型幂等”的优先级及唯一键；按权益去重会漏发其他机器的50,000 units，按机器去重又可能不满足 AC-007 的“一条首赠”，造成重复或漏发。ENT-010 仅以 entitlement locator 关联钱包，未消除该歧义。",
      "evidence_kind": "spec-contradiction",
      "evidence_ref": "PRODUCT_SPEC.md#FR-016;PRODUCT_SPEC.md#AC-007;PRODUCT_SPEC.md#ENT-010",
      "risk_class": "confirmed-requirement",
      "disposition": "mitigate",
      "remedy_type": "constraint",
      "scope_effect": "none",
      "origin": "baseline",
      "origin_ref": "round-1 full review",
      "suggestion": "明确共享测试首赠的归属主体与幂等键（包含权益、机器及权益类型的关系），并把 AC-007 的20次重放限定为同一主体，同时增加不同机器的预期结果。",
      "resolution_evidence": "",
      "parent_id": ""
    }
  ],
  "resolved_findings": [],
  "receipt": "9e10f2173d0c"
}
```
