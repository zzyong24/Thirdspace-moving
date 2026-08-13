# X-09-CONTRACT 范围预算 A/B 工件

> Gate: `03-scope-budget`
> 当前实数：新域 0 / 持久化结构 2 / 新或变更操作 12 / 新 role 0。
> 触发原因：操作数 12 超过默认触发线 6；触发不等于否决，必须在 A 收缩与 B 豁免中选择。

## A 案：收缩到商业闭环

保留本合同全部远程商业操作与现有本地创作操作说明，但从 `X-09-CONTRACT` 的确认② scope envelope 移出以下 6 个本地变更：

- `API-028` Moving entitlement bootstrap adapter；
- `API-029` 旧项目迁移 schema branch；
- `API-032` 生成提交前 entitlement gate；
- `API-035` 多 take 选择；
- `API-036` 风险扫描；
- `API-037` 导出前完整性校验。

结果：本 CONTRACT 计数回到 `0 / 2 / 6 / 0`。但这不是只改任务拆分：上述能力属于已确认 `FR-010/012/013/014/022`，移出 scope envelope 后不能进入随后的统一 BUILD，必须回 PLAN 修改本次完整目标或另等用户再次确认，`J-006` 也不能宣称完整。

## B 案：保留完整合同并豁免（推荐）

保留 `API-028/029/032/035/036/037`，确认②一次授权五类创作与商业闭环按同一合同实现，范围账本记录 `exempted DEC-022`。

不可约证据：

| 超标操作 | HARD / 宪法锚点 | 砍掉后的具体故障 | 复用结论 |
| --- | --- | --- | --- |
| `API-028` | `HARD-004/005`, `FR-014..017` | 客户端继续使用原产品 license/relay 登录，无法消费 Activity→Growth 权威链，可能跨产品取配置/钱包 | 复用现有 license IPC 外形，但必须替换 authority；`main.cjs:1286-1316` |
| `API-029` | `HARD-001/007`, `FR-022` | 0.8.11 用户项目可能被原地覆盖或无法迁移，产生数据丢失 | 复用项目 IPC，新增 migration branch；`main.cjs:1318-1330` |
| `API-032` | `HARD-003/010`, `FR-010/014/017` | 付费任务可在权益/配置/余额未知时提交，造成重复费用或无权调用 | 复用 run-ledger，但现有 submit 未消费新权威状态；`run-ledger.mjs:60-125` |
| `API-035` | `HARD-008`, `FR-012` | 多次生成覆盖/失去采纳态，AC-005 无法成立 | 全仓反证无 take selection；必须在既有 ProjectState 扩展 |
| `API-036` | `FR-013` | 导出前没有风险证据/建议，AC-006 无法成立 | engine/electron/skills 反证无 risk scanner |
| `API-037` | `HARD-007`, `FR-011/012/022` | 导出可能包含未选 take、缺文件或错误平台路径，Windows/macOS 验收不可判定 | 复用 assemble/FFmpeg，新增完整性 gate |

B 不增加新域、第三张表或新角色；多出的 6 项全部来自用户已确认的 PRODUCT_SPEC，不是评审新增。安全和资金深度仍在既有窄接口内，不新增逐任务钱包账本、链动 Webhook 或佣金系统。

## 选择记录

- 结果：用户于 2026-08-13 选择 **B 案**；以 `DEC-022` 记录范围豁免，完整合同进入最终复审。
- `[REV-ADD]`：无。
- A 案保留为当范围重新收缩时的变更参照；不得通过拆任务绕过本次累计预算。
