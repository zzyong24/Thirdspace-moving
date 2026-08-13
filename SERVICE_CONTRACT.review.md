# SPEC Review — current

- Task: X-09-CONTRACT
- Verdict: PASS
- Round: 3/3 (recheck)
- Spec receipt: a71ff07c548b
- Review receipt: e211688c0025

## 当前有效问题

当前无未销账问题。

已销账：REV-001 (SPEC-LINE:82:83ae98a78a54ad18：已规定 `(projectKey,entitlementBindingHash,serviceId)` 唯一键与事务锁、`absent/failed→provisioning→active`、确定性 provider key 的 unknown 回读、并发 provisioning 的稳定 409，以及 active CAS 内唯一账户和唯一 activation_grant。)；REV-002 (SPEC-LINE:154:9d5f5d2bc7c11371、SPEC-LINE:155:2257ce965318f7d0、SPEC-LINE:156:e2b797adc8daed9b：send、recover、stop 已拆为独立闭合操作；recover 禁止新建/覆盖消息或更换 threadId，stop 规定先 flush 增量、重放返回同一 finalRevision 且保留 threadId/消息。)；REV-003 (SPEC-LINE:84:d6a8f56b44820da3 与 SPEC-LINE:85:fb0666691ad89946：lookup 和 reissue 已分为 API-039/API-050，分别给出路径、请求/响应、成功码、project/channel scoped 权限、no-leak 错误；reissue 以 expectedClaimVersion CAS，成功使旧 token 失效，同 key exact replay，新 key 携旧版本返回冲突。)；REV-004 (SPEC-LINE:124:d2f1ce21eb3b7711 明定 API-016 在事务锁内验证 intent、购买码批次、正式码批次的 SoftwareProductProfile 一致，且该 profile 的 Activity projectKey 与正式码 provider project 一致；不一致 no-leak 且零写入。SPEC-LINE:126:3c31a99eb117bc11 与 SPEC-LINE:130:2b886a6868b3f3c7 补足批次创建和持久化产品归属约束。)；REV-005 (SPEC-LINE:287:82e85499ac0addb1 已如实计入 12 项操作并明确 `0 / 2 / 12 / 0`、`[REV-ADD]=0` 与 B 案豁免；SPEC-LINE:354:c8833e3f09896d93 记录 scope-budget 为 exempted。DEC-022（orchestrator/DECISION_LOG.md:4-17）记录用户正式选择 B 并仅授权该范围；SCOPE_LEDGER.md:18,24 登记 `exempted DEC-022`、同 FR 家族累计 `0 / 2 / 12 / 0`、豁免次数 1；SCOPE_OPTIONS_X-09-CONTRACT.md:20-40 提供具体 B 工件与选择记录。)

```spec-review-state
{
  "schema": "spec-review-state/v2",
  "task_id": "X-09-CONTRACT",
  "round": 3,
  "max_rounds": 3,
  "review_kind": "recheck",
  "verdict": "PASS",
  "summary": "REV-001..004 保持已销账。REV-005 的 B 案用户裁决、DEC-022、范围账本和合同变更行已满足 gate 03；本轮 changed lines 未引入新的安全、数据丢失或不可逆问题。",
  "spec_path": "SERVICE_CONTRACT.md",
  "spec_sha256": "a71ff07c548be6644aaf9821f68e03dd3e4d19e9fbdae515044f7f51966331db",
  "constitution_path": "PRODUCT_SPEC.md",
  "constitution_sha256": "8528301ab0c7d291ffaf20036b0bf74faa7fa43ee64ae05bb5d0327cf25b3a71",
  "review_path": "SERVICE_CONTRACT.review.md",
  "review_mode": "cross-model-same-family",
  "model": "gpt-5.6-terra",
  "policy": "convergent-review/v2",
  "latest_event_hash": "ec9189ad1b9f0580fb7e75522090f8be5ae4ca3104d081b0ce9457e0c1678463",
  "open_findings": [],
  "resolved_findings": [
    {
      "id": "REV-001",
      "resolution_evidence": "SPEC-LINE:82:83ae98a78a54ad18：已规定 `(projectKey,entitlementBindingHash,serviceId)` 唯一键与事务锁、`absent/failed→provisioning→active`、确定性 provider key 的 unknown 回读、并发 provisioning 的稳定 409，以及 active CAS 内唯一账户和唯一 activation_grant。"
    },
    {
      "id": "REV-002",
      "resolution_evidence": "SPEC-LINE:154:9d5f5d2bc7c11371、SPEC-LINE:155:2257ce965318f7d0、SPEC-LINE:156:e2b797adc8daed9b：send、recover、stop 已拆为独立闭合操作；recover 禁止新建/覆盖消息或更换 threadId，stop 规定先 flush 增量、重放返回同一 finalRevision 且保留 threadId/消息。"
    },
    {
      "id": "REV-003",
      "resolution_evidence": "SPEC-LINE:84:d6a8f56b44820da3 与 SPEC-LINE:85:fb0666691ad89946：lookup 和 reissue 已分为 API-039/API-050，分别给出路径、请求/响应、成功码、project/channel scoped 权限、no-leak 错误；reissue 以 expectedClaimVersion CAS，成功使旧 token 失效，同 key exact replay，新 key 携旧版本返回冲突。"
    },
    {
      "id": "REV-004",
      "resolution_evidence": "SPEC-LINE:124:d2f1ce21eb3b7711 明定 API-016 在事务锁内验证 intent、购买码批次、正式码批次的 SoftwareProductProfile 一致，且该 profile 的 Activity projectKey 与正式码 provider project 一致；不一致 no-leak 且零写入。SPEC-LINE:126:3c31a99eb117bc11 与 SPEC-LINE:130:2b886a6868b3f3c7 补足批次创建和持久化产品归属约束。"
    },
    {
      "id": "REV-005",
      "resolution_evidence": "SPEC-LINE:287:82e85499ac0addb1 已如实计入 12 项操作并明确 `0 / 2 / 12 / 0`、`[REV-ADD]=0` 与 B 案豁免；SPEC-LINE:354:c8833e3f09896d93 记录 scope-budget 为 exempted。DEC-022（orchestrator/DECISION_LOG.md:4-17）记录用户正式选择 B 并仅授权该范围；SCOPE_LEDGER.md:18,24 登记 `exempted DEC-022`、同 FR 家族累计 `0 / 2 / 12 / 0`、豁免次数 1；SCOPE_OPTIONS_X-09-CONTRACT.md:20-40 提供具体 B 工件与选择记录。"
    }
  ],
  "receipt": "e211688c0025"
}
```
