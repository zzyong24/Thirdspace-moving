# Change Impact Analysis

## Change Request

- **Change ID**: `CHG-001`
- **Requested By**: user
- **Date**: 2026-08-13
- **Source Artifact / ID**: `DEC-015`, `DEC-016`, `DEC-017`, `DEC-018`
- **Change Summary**: 将 0.8.11 迭代项目重新品牌化为“媒措Moving”，补全产品能力，并接入 Growth、Activity 与链动小铺，形成会员、积分、计费、许可证和渠道交付闭环。
- **Reason**: 原单仓“只做增量优化”定位无法描述新的商业数据权威、跨项目旅程和产品身份隔离要求。

## Impact Matrix

| Area | Impacted IDs / Files | Impact Type | Required Action |
| --- | --- | --- | --- |
| Product spec | `PRODUCT_POSITIONING.md`, `X-09` | invalidate | 形成并确认新的 `PRODUCT_SPEC.md` |
| Business flow | 新 `FLOW-*` | create | 描述购买/激活、续费、积分充值扣费、退款撤权和创作出片旅程 |
| Domain model | 新 `ENT-*` | create | 区分 Growth 商业与积分权威、Activity 许可证权威、Moving 本地创作数据 |
| IA / page specs | 旧 house style 与现有页面 | review | 在合同通过后确定品牌、商业入口、账户与权益反馈页面 |
| Frontend | `src-0811/dist/*`, renderer 相关实现 | invalidate | DESIGN 通过后按真实合同拆分页面切片并做浏览器/桌面验证 |
| Mock data | 旧 relay/license 示例 | revise | 商业链路不得用本地示例价或 fixture 冒充生产事实 |
| Backend / contracts | Moving/Growth/Activity/Creator 交互 | invalidate | 建立签名配置、身份隔离、卡密、积分账本与撤权幂等合同 |
| Release evidence | `INTEGRATION_REPORT.md`, `RELEASE_REVIEW.md` | invalidate | 四项目同一 release set 上取得 `program-gate GO` 后重建 |

## Decision

- **Confirmation Required**: yes
- **User Decision**: approved
- **Decision Log ID**: `DEC-015`, `DEC-016`, `DEC-017`, `DEC-018`
- **Manifest Updates Required**: `1-plan=invalidated`、`2-contract=invalidated`、`3-design/4-build/5-ship=not-started`，从 PLAN 重新推进。

## Completion Standard

- `PRODUCT_SPEC.md` 清零方向级未决项并通过 product gate、scope smell 与收敛评审。
- 跨项目 FLOW、权威边界、独立产品身份和生产配置来源在 CONTRACT 中可执行且可测试。
- 每个参与仓的局部验收与父旅程回执均绑定同一部署集合；最终发布以 `program-gate GO` 为唯一跨项目完成依据。
- Growth 生产价格只从已授权后台读取；取得权限前保持“配置驱动/待回填”，不得猜测。
