# SERVICE_CONTRACT — 媒措Moving

## Artifact metadata

- Stage: `2-contract`
- Status: `draft`
- Primary objective: 接通现有 Growth 渠道、充值、计费与 Activity 授权链路；不创建第二套商业真相
- Upstream: `FR-014..021`, `NFR-001..005`, `FLOW-001`, `FLOW-009..012`, `DEC-020`, `DEC-021`
- Providers: Growth、Activity、OmniHi/ASR
- Consumer: 媒措Moving Electron main；renderer仅消费安全组合投影
- Program coordinator: `Thirdspace-moving`
- Current limit: 本稿是 CONTRACT 工作入口；完整操作表、逐FR可行性、状态迁移、错误码和父旅程DAG尚待本阶段补齐，未授权业务实现

## Contract boundary

1. Growth 是商品、订单、渠道、批采阶梯、软件购买码、AI充值码、AI钱包、续费/退款与签名模型配置唯一权威。
2. Activity 是正式激活码、设备绑定、期限、撤权与短票唯一权威。
3. Moving 是本地创作项目、会话、模型任务、产物和take选择唯一权威；不得直接写Growth/Activity数据库。
4. 链动小铺当前只展示、收款并交付Growth预生成码；没有可信Webhook，不能触发自动支付成功。
5. 两类码隔离：软件购买码只能兑换预配正式激活码；AI充值码只能给指定权益钱包加units。

## Contract work order

| Wave | Outcome | Primary FR/FLOW | Dependency |
| --- | --- | --- | --- |
| `W0` | 媒措Moving独立产品/项目/客户端/SKU/plan/offering/channel身份与版本字段 | `FR-001`, `FR-014..016`, `FLOW-001` | PLAN confirmed |
| `W1` | Activity激活事实→短票→Growth签名配置/钱包投影，含跨品牌/权益/渠道负例 | `FR-014..017`, `FLOW-001` | W0 |
| `W2` | Growth代理授权、阶梯批采、数字库存、margin收益与零佣金 | `FR-019`, `FLOW-011` | W0 |
| `W3` | 软件购买码→唯一正式激活码；AI充值码→唯一钱包；两类码隔离 | `FR-018`, `FR-020`, `FLOW-009` | W0, W1 |
| `W4` | 受管模型聚合用量、ASR 25,000 reserve/commit/release、余额组合投影 | `FR-016..018`, `FLOW-009` | W1, W3 |
| `W5` | 年度续费、通用退款、链动人工退款、码作废、Activity撤权 | `FR-015`, `FR-021`, `FLOW-010`, `FLOW-012` | W1, W3 |
| `W6` | 五类创作消费同一签名配置/钱包投影，跨项目program receipts | `FR-002..012`, `FR-022`, `NFR-010` | W1..W5 |

## Operations to specify

以下为本阶段必须补全的操作族，不代表新增端点；优先映射Growth/Activity现有操作，只有无现成操作且PLAN要求时才新增。

| Operation family | Provider → consumer | Required result |
| --- | --- | --- |
| Product identity/config | Growth → Moving | 按Activity短票返回媒措Moving签名产品/渠道/模型配置，防版本倒退 |
| License/ticket | Activity → Moving/Growth | 激活、状态、短票、续期结果、撤权结果；不泄露完整码/machineId |
| Partner/inventory | Growth admin/partner | 商品授权、阶梯价、批采订单、数字库存、`earning_mode=margin`、零`CommissionEntry` |
| Software retail code | Growth store/admin | 购买码与正式激活码一对一，唯一fulfilled订单，同码重放同结果 |
| AI recharge code | Growth user/admin | 五档units、指定权益钱包、幂等核销、未核销作废 |
| Wallet/usage | Growth → Moving | wallet total、OmniHi used/frozen、ASR reserved/committed、remaining |
| Renewal/refund/revoke | Growth ↔ Activity | 年度顺延、永久版不续费、退款/撤权幂等、链动人工凭据 |
| Support lookup | Growth/Activity/Moving | 用户参考编号可反查脱敏事件，不记录密钥、完整码、原文或machineId |

## Required operation fields

每个最终 `API-xxx` 操作必须写明：closed request、response、HTTP/RPC错误码、权限、状态迁移、幂等键与digest、exact replay、版本兼容、运行时consumer、参考编号和无秘密示例。

## Cross-project parent journeys

- `J-001`：购买码→正式激活码→Activity激活→Growth签名配置/钱包→Moving可进入。
- `J-002`：AI充值码→指定权益钱包→Growth余额刷新→Moving刷新。
- `J-003`：渠道审核/授权→阶梯批采→数字库存→客户独立激活，零佣金。
- `J-004`：ASR预占→提交→成功commit或明确失败release→余额守恒。
- `J-005`：年度续费/退款→Activity期限或撤权→Moving刷新；链动路径需人工凭据。
- `J-006`：同一权益与签名配置下，`universal`及四类垂直创作完成真实任务。

## Hard parts for this contract

- `HARD-004`：Activity短票、Growth签名bundle、新产品/渠道身份和本地安全缓存。
- `HARD-005`：期限、钱包、OmniHi/ASR用量的组合投影不产生第三套真相。
- `HARD-006`：无链动Webhook时两类码、退款凭据、撤权和人工SOP闭环。
- `HARD-010`：Moving现有“积分≈人民币”改为Growth units与聚合用量语义。

## Appendices required before CONTRACT gate

### A. Per-FR data-path feasibility

必须覆盖 `FR-001..022`，每行使用官方API/用户录入/授权第三方/系统内生/无枚举，附真实file:line、合同或可执行证据；只能判 `feasible/HARD/cut`。

### B. Existing implementation evidence

必须逐项核对Moving、Growth、Activity和CreatorOS参考实现；“已存在”附file:line，“无实现”附反证搜索，禁止重复造轮子。

### C. platform_execution_matrix

必须覆盖Windows x64/macOS Apple Silicon的safeStorage、machineId、Codex/Node/FFmpeg运行时、文件路径/编码、完成语义和用户文案。

### D. Scope-budget inventory

逐项列出新域/表/操作/role和30天累计，先跑scope-budget，再跑service-contract与completeness gate。
