# SERVICE_CONTRACT — 媒措Moving 商业与创作运行时契约

## Artifact metadata

- Stage: `2-contract`
- Status: `confirmed-scope-review-pending`
- Contract: `moving-commerce-runtime-v1`
- Upstream: `FR-001..022`, `NFR-001..010`, `FLOW-001..012`, `DEC-016..022`
- Providers: Growth、Activity、OmniHi/Qwen ASR、Moving engine/Codex
- Consumer: 媒措Moving Electron main；renderer 只消费脱敏 IPC 投影
- Program coordinator: `Thirdspace-moving`
- Program journeys: `J-001..J-006`
- Release rule: 本契约通过、用户确认②、DESIGN 通过后才授权 BUILD；任何本地 PASS 都不能替代四仓同一 release set 的 program receipt。

## 1. 合同名称、目标与边界

本合同把“媒措Moving 当前设备权益 → Growth 商品/渠道/钱包 → 受管模型 → 本地创作任务”连成一条可回读链路。它不建立第二套会员、积分或支付系统。

| 事实 | 唯一权威 | Moving 的权限 |
| --- | --- | --- |
| 商品、价格、订单、续费、退款、渠道授权、批采、软件购买码、AI充值码、AI钱包、签名模型配置 | Growth | 读取组合投影、打开官方页面、发起受控请求；不得本地改余额/期限/价格 |
| 正式激活码、设备绑定、期限、撤权、配置短票 | Activity | 激活、状态、短票；不得本地签发或延长权益 |
| 项目、会话、方案、生成任务、产物、take选用 | Moving 本地项目 | 单一写者 |
| 聚合 used/frozen/remaining | OmniHi，经 Growth 投影 | 只显示 Growth 回读；不得从单任务价格伪造账本 |
| ASR 临时凭证与 25,000 units 结算 | Growth/Qwen ASR | 只在主进程内短时使用；不得落项目或 renderer |
| 展示、收款、发放预生成码及人工退款凭据 | 链动小铺/受控操作员 | 首期无可信 Webhook；不得把外部付款或导码视为 Growth 支付成功 |

两类码严格隔离：`software_purchase_code` 只能兑换唯一 Activity 正式激活码；`ai_recharge_code` 只能给当前授权对应的 Growth 钱包增加 units。任何跨类型输入统一 fail closed。

## 2. 固定身份与版本

| 字段 | 规则 |
| --- | --- |
| `brandRef` | `meicuo-moving`；只作展示/零售计划身份，不作授权 locator |
| `productKey/projectKey/clientId` | 在 Growth/Activity 分别创建独立正式值；不得复用 CreatorOS 或小梵值。具体生产值由 W0 配置回执锁定，不在客户端写死 |
| `storeSlug` | `moving`；Growth 零售 program 唯一解析到一个已发布 Moving 商品 |
| `channelRef` | Activity 激活事实签出，Growth 在线内省；客户端传入的同名 header 一律拒绝 |
| `contractVersion` | Activity 使用 `config-access-ticket-v3`；Growth bundle 使用其已发布合同版本；Moving 本契约为 `moving-commerce-runtime-v1` |
| `clientVersion` | SemVer；Growth 可声明 `minClientVersion`，低于下限返回不支持，不允许静默回退旧 bundle |
| `bundleVersion` | Growth 单调递增；Moving 只接受签名正确且 `version >= cachedVersion` 的 bundle |
| `localSchemaVersion` | 项目迁移采用单调整数；迁移前备份，失败时原目录保持可读 |

生产身份缺省不是可运行默认值。W0 未形成配置回执时，客户端显示“产品配置尚未发布”，不得回退原品牌或 localhost。

## 3. 通用 wire 规则

### 3.1 Closed schema 与错误体

- HTTP JSON 请求拒绝未知字段；时间为 RFC3339 UTC，金额为整数 `cents`，积分为整数 `units`。
- 服务错误统一投影为：`{"error":{"code":"STABLE_CODE","message":"安全用户文案","referenceId":"ref_...","retryable":false}}`。
- Growth/Activity 保留其既有错误码；Moving 只做稳定映射，不把原始异常、响应体、密钥或完整码回显给 renderer。
- 文字、图片、视频等模型可选目录以 Growth 已验签 bundle 的 `models[capability]` 为唯一产品权威；供应商 `/v1/models` 仅用于验证当前账号实时可用性。客户端只返回二者按精确模型 ID 的交集，保持 Growth 顺序与唯一默认项，禁止用供应商完整目录扩张渠道白名单。
- 文字服务失败为每个回合生成唯一、安全的 `referenceId`；renderer 只显示该参考编号，主进程只落脱敏分类、HTTP 状态和稳定供应商错误码，不记录原始响应体、用户原文或凭据。模型返回的 reasoning 字段及 `<think>...</think>` 内部思考内容不得进入正文、会话存档或诊断包。
- HTTP：`400/422` 输入或版本，`401` 无身份/坏签名，`403` 有身份但越权/撤权，`404` no-leak 不存在，`409` 幂等/版本/状态冲突，`410` 过期/撤权终态，`429` 限流，`503` 权威依赖未配置或不可用。

### 3.2 幂等与 exact replay

- 命令必须携带 `Idempotency-Key`；服务端保存 `SHA-256(canonical request + authority locator)`。
- 同 key、同 digest 返回原响应和原 `referenceId`，不得重复发码、入账、预占、续期、退款或撤权。
- 同 key、异 digest 返回 `409 IDEMPOTENCY_PAYLOAD_MISMATCH`（Growth 现存模块等价码可映射为 `IDEMPOTENCY_CONFLICT`）。
- 网络未知终态不得换 key 重提；先以 authority reference 查询或 exact replay。
- 读操作不要求幂等键，但 `ETag/If-None-Match`、版本和 owner scope 必须参与回读。

### 3.3 秘密与身份

- Activity 配置短票 TTL 300 秒、clock skew 30 秒；Growth 每次在线 introspection，不相信客户端自报 `projectKey/channelRef/clientId`。
- provider token、Activity 正式码、购买码、充值码、claim token、config ticket 不进入 renderer、项目文件、诊断包或日志。
- 正式码仅由 Electron `safeStorage` 加密保存；provider credential 只驻留主进程内存并按服务 TTL 清除。
- Moving 生产包必须移除或硬禁用 `SHOTFUN_SKIP_LICENSE`、`SHOTFUN_SKIP_LOGIN` 与任意 BYO-key 回退。

## 4. 操作目录与完整契约

每行均包含 happy path、错误、权限、状态/重复、例子和运行时 consumer。`existing` 表示按现有合同复用；`changed` 表示本 CONTRACT 计入范围预算。

### 4.1 Activity 授权与 Growth 配置

| API | operation / status | closed request → response | 错误与权限 | 状态、幂等与示例 | runtime consumer / evidence |
| --- | --- | --- | --- | --- | --- |
| `API-001` | `POST /api/license/entitlement-claims/consume` / existing | `{contractVersion,claimToken,projectKey,machineId,requestId,nonce}` → 签名 `{activationCode,licenseMode,expiresAt,channelRef,idempotent,referenceId}` | public short bearer；`422 CLAIM_INVALID`, `410 CLAIM_EXPIRED/CLAIM_REVOKED`, `409 CLAIM_VERSION_CONFLICT/CLAIM_IDEMPOTENCY_MISMATCH/CLAIM_ALREADY_CONSUMED` | `ready→claimed` 并原子绑定设备；同 `requestId` 同语义 exact replay。例：`requestId=req_01...` 领取年度 Moving 权益 | Electron main 新 bootstrap handler；Activity `entitlement-delivery-contract.ts:292-378`, `entitlement-delivery-service.ts:884-1079` |
| `API-002` | `POST /api/license/activate` / existing compatibility | `{projectKey,code,machineId,nonce}` → Ed25519 签名 `{valid,licenseMode,expiresAt,revoked,channelRef,nonce}` | public possession；`404 LICENSE_INVALID`, `409 LICENSE_BOUND_OTHER_DEVICE`, `410 LICENSE_EXPIRED`, `403 LICENSE_REVOKED` | 仅旧码输入；同码同机幂等。不得调用 legacy `/api/verify`。例：已有正式码迁移当前设备 | `license-service.cjs` 替换现有 verify；Activity `license-route-handlers.ts:89-100`, `license-response-signing.ts:134-260` |
| `API-003` | `POST /api/license/status` / existing, release-blocked fix | `{projectKey,code,machineId,nonce}` → 签名 `{valid,expiresAt,revoked,graceSeconds,channelRef,channelSnapshotVersion,nonce}` | possession + machine binding；`404 LICENSE_INVALID`, `409 LICENSE_BINDING_MISMATCH`, `410 LICENSE_EXPIRED`, `403 LICENSE_REVOKED` | 只读；撤权必须明确返回 `revoked=true/403`，不得继续以 404 混淆。例：启动与每 15 分钟复验 | Electron main；Activity `license-api.ts:116-188`; 当前偏差 `license-binding-service.ts:95-101` |
| `API-004` | `POST /api/license/client-config-tickets` / existing v3, release-blocked | `{contractVersion:"config-access-ticket-v3",projectKey,code,machineId,nonce}` → `{configAccessTicket,expiresAt,nonce}` | possession + active binding；`422 CONFIG_TICKET_REQUEST_INVALID`, `401 LICENSE_INVALID`, `403 LICENSE_REVOKED`, `409 LICENSE_BINDING_MISMATCH/CHANNEL_UNAVAILABLE`, `410 LICENSE_EXPIRED`, `503 CONFIG_TICKET_SIGNING_UNAVAILABLE` | 只读瞬时票；每次 fresh nonce。例：激活后申请 5 分钟票 | Electron main；Activity `client-config-ticket.ts:31-107,460-654`；当前未发布，必须先取得 Activity release receipt |
| `API-005` | `GET /api/client-config/bundles/current` / existing | query `clientVersion,accept[]`; Bearer v3 ticket; optional `If-None-Match` → `200` 签名 bundle 或 `304`，headers 含 ETag/version/kid/reference | Growth 在线内省；`401 CONFIG_ACCESS_TICKET_REQUIRED/INVALID`, `403 CONFIG_ACCESS_FORBIDDEN`, `409 CONFIG_VERSION_CONFLICT`, `422 CLIENT_EXTENSION_INVALID`, `503 CONFIG_NOT_CONFIGURED` | read；拒绝客户端 locator headers；bundle 版本禁止倒退。唯一 canonical 示例：`accept=moving.model-config@moving-commerce-runtime-v1`；仅含 protocolVersion 的值无效 | Electron main 新 config cache；Growth `client_config.py:542-593` |
| `API-006` | `GET /api/client-config/managed-credentials/current` / existing read-or-provision | query `serviceId`; Bearer v3 ticket → `{serviceId,baseUrl,credential,expiresAt,limits,referenceId}` | active entitlement；`401/403` 同上，`404 SERVICE_NOT_ALLOWED`, `409 ACTIVATION_ACCOUNT_PROVISIONING/ACTIVATION_GRANT_CONFLICT`, `503 MODEL_PROVIDER_NOT_CONFIGURED/UNAVAILABLE/RESPONSE_INVALID` | 唯一键 `(projectKey,entitlementBindingHash,serviceId)` 加事务锁；`absent/failed→provisioning→active`。provider 以确定性 key name 执行 ensure，不确定终态必须先按 name/budget 回读；并发 provisioning 返回稳定 409，active 重读同凭证/同账户；只有 active CAS 事务内创建唯一账户和唯一 `activation_grant`，未知 activation unit 固定零赠送并拒绝 provision。例：20次并发仅一账户一首赠 | Electron model client；Growth route `client_config.py:595-640`，实际写入 consumer `service.py:1911-2156` |
| `API-038` | `POST /api/integrations/growth/v1/entitlement-deliveries/provision` / existing | Growth HMAC + idempotency + `{contractVersion,externalOrderId,entitlementId,projectKey,planRef,channelRef,recipientRef,licenseMode,validDays}` → `201/200 {grantRef,providerClaimRef,claimVersion,claimExpiresAt,referenceId}` | `entitlement:provision` scoped to project/channel；`400 INVALID_REQUEST`, `401 INTEGRATION_AUTH_INVALID`, `403 SCOPE_FORBIDDEN`, `409 IDEMPOTENCY_PAYLOAD_MISMATCH/ENTITLEMENT_BUSINESS_KEY_CONFLICT`, `503 CLAIM_DELIVERY_NOT_READY` | 原子创建 grant/code/short claim；同 key exact replay，不向 Growth 返回长期 code。例：Moving订单履约生成领取凭据 | Growth fulfillment adapter → Activity；`entitlement-delivery-route-handlers.ts:87-117`, `entitlement-delivery-service.ts:478-615` |
| `API-039` | `GET /api/integrations/growth/v1/entitlement-deliveries/by-entitlement/{entitlementId}` / existing | Growth HMAC `entitlement:lookup` + idempotency；无 body → `200 {grantRef,entitlementId,projectKey,planRef,channelRef,status,licenseExpiresAt,claim:{providerClaimRef,claimVersion,status,claimExpiresAt,claimedAt},referenceId}`，不含 token/code | project/channel-scoped service key；`400 INVALID_REQUEST`, `401 INTEGRATION_AUTH_INVALID`, no-leak `404 ENTITLEMENT_DELIVERY_NOT_FOUND`, `409 IDEMPOTENCY_PAYLOAD_MISMATCH` | 只读；同 key exact replay；ready/expired/claimed/revoked 均按当前 authority 投影。例：用户重开订单先查 claimVersion | Growth owner support flow；`entitlement-delivery-route-handlers.ts:149-176`, service `:740-793` |
| `API-050` | `POST /api/integrations/growth/v1/entitlement-deliveries/{providerClaimRef}/reissue` / existing | Growth HMAC `entitlement:claim-reissue` + idempotency + `{contractVersion,sourceSystem,entitlementId,expectedClaimVersion,reason:"owner_requested"|"delivery_recovery"}` → `200 {grantRef,providerClaimRef,claimVersion,claimExpiresAt,launch:{claimToken,consumePath:"/api/license/entitlement-claims/consume",expiresAt},referenceId}` | project/channel-scoped service key；`400 INVALID_REQUEST`, no-leak `404 ENTITLEMENT_DELIVERY_NOT_FOUND`, `409 CLAIM_VERSION_CONFLICT/CLAIM_ALREADY_CONSUMED/CLAIM_VERSION_EXHAUSTED/GRANT_REVOKED/IDEMPOTENCY_PAYLOAD_MISMATCH`, `503 CLAIM_DELIVERY_NOT_READY` | 只有 lookup 返回的当前 expected version 可 CAS 到 `n+1`；成功立即使旧 token 失效。同 key replay 返回同一加密 launch receipt；新 key+旧 version 冲突。例：未领取凭据过期后恢复 | Growth owner reauth flow；`entitlement-delivery-route-handlers.ts:119-147`, contract `:230-250,450-528`, service `:617-737` |

### 4.2 AI 钱包、充值与 ASR

| API | operation / status | closed request → response | 错误与权限 | 状态、幂等与示例 | runtime consumer / evidence |
| --- | --- | --- | --- | --- | --- |
| `API-007` | `POST /api/ai-credit-link-sessions` / existing | Bearer v3 ticket + idempotency，无 body → `201 {userCode,expiresAt,referenceId}` | active entitlement；`401 CONFIG_ACCESS_TICKET_REQUIRED`, `403 TICKET_FORBIDDEN`, `409 LINK_CONFLICT` | pending link；同 key exact replay。例：桌面端显示一次性认领码 | Electron account bridge；Growth `ai_credits.py:248-265` |
| `API-008` | `GET /api/ai-credit-accounts` / existing | Growth `ai_credit_user` session → `{accounts:[{accountRef,entitlementRef,productName,totalUnits,usedUnits,frozenUnits,asrReservedUnits,asrCommittedUnits,remainingUnits,syncStatus,creditVersion}]}` | owner only；`401 AUTH_REQUIRED`, `403 ACCOUNT_FORBIDDEN` | read；Moving 按当前 entitlement 精确选一账户，禁止跨账户相加。例：账户页刷新 | Growth portal + Electron 安全 browser flow；`ai_credit_service.py:970-1110`；须去除 `:975-978` CreatorOS 硬编码 |
| `API-009` | `POST /api/ai-credit-accounts/{accountRef}/redemptions` / existing, release-blocked idempotency audit | `{code}` + user session + idempotency → `202 {entryRef,status,creditUnits,referenceId}` | owner；`404 CODE_INVALID`, `409 CODE_UNAVAILABLE/IDEMPOTENCY_CONFLICT`, `422 CODE_TYPE_MISMATCH`, `429 RATE_LIMITED` | `available→reserved→redeemed` 或 terminal failure；同 key exact replay；软件码固定 `CODE_TYPE_MISMATCH`。例：50元码到账 2,500,000 units | Growth portal，Moving 只打开/刷新；Growth `ai_credits.py:339-354`, `ai_credit_service.py:1153-1348` |
| `API-010` | `POST /api/ai-credit-accounts/{accountRef}/refresh` / existing | `{}` + owner session → 最新聚合账户投影 | `401/403`; `409 PROVIDER_BUDGET_CONFLICT`; `503 MODEL_PROVIDER_UNAVAILABLE` | read/sync，不新造消费流水；provider unknown 保留旧安全快照并显示 stale。例：生成后手动刷新 | Growth portal/Moving refresh；Growth `ai_credits.py:356-370`, `ai_credit_service.py:1013-1070` |
| `API-011` | `POST /api/client-config/managed-credential-leases` / existing | Bearer v3 + idempotency + `{serviceId:"qwen-asr",model,clientRequestRef}` → issued secret once or replay status `{leaseRef,status,chargedUnits:25000,expiresAt,referenceId}` | active linked wallet；`409 IDEMPOTENCY_CONFLICT/ASR_LEASE_ALREADY_ACTIVE/PROVIDER_UNKNOWN`, `402 AI_CREDIT_INSUFFICIENT`, `503 QWEN_ASR_NOT_CONFIGURED` | `reserved→provisioning→issued(committed)`；明确失败 `→released`；unknown 隔离后 reconcile；过期重放不重发 token。例：转绘听台词 | Electron ASR adapter；Growth `client_config.py:642-692`, `asr_lease_service.py:246-675` |
| `API-040` | `POST /api/ai-credit-link-sessions/current/approve` / existing | user session + `X-AI-Credit-Link-Code`/`{userCode}` + idempotency → `{status:"linked",accountRef,entitlementRef,referenceId}` | `ai_credit_user`；`404 LINK_NOT_FOUND`, `409 LINK_EXPIRED/LINK_CONFLICT/IDEMPOTENCY_CONFLICT` | pending→linked；同权益重复批准回原账户，跨用户拒绝。例：Growth网页确认桌面端认领码 | Growth portal；`ai_credits.py:267-296` |
| `API-041` | `POST /api/admin/ai-credit-code-batches` / existing | `{skuRef,quantity}` + idempotency → `201/200 {batchRef,quantity,status,referenceId}` | `admin_operator`；`404 SKU_NOT_FOUND`, `409 IDEMPOTENCY_CONFLICT`, `422 QUANTITY_INVALID` | 创建五档之一批次；同 key exact replay。例：生成100枚50元AI充值码 | Growth admin；`ai_credits.py:149-173` |
| `API-042` | `GET /api/admin/ai-credit-code-batches/{batchRef}/export.txt` / existing | no body → UTF-8 TXT + no-store | `admin_operator`；`404 BATCH_NOT_FOUND`, `409 BATCH_NOT_EXPORTABLE` | 每次导出留审计但不标记已售/已付款。例：上传链动AI充值货架 | Growth admin；`ai_credits.py:184-208` |
| `API-043` | `POST /api/admin/ai-credit-codes/{codeRef}/sale-status` / existing, conformance-blocked | `{sold:boolean}` + idempotency → `{codeRef,saleStatus,referenceId}` | `admin_operator`；`404 CODE_NOT_FOUND`, `409 CODE_STATE_CONFLICT/IDEMPOTENCY_CONFLICT` | 仅交付运营标记；不入钱包。同 key 同 digest replay，异 body冲突。例：链动售出后人工标记 | Growth admin；`ai_credits.py:210-227`；现实现未把 key 传 service，须先符合既有幂等合同 |
| `API-044` | `POST /api/admin/ai-credit-codes/{codeRef}/revoke` / existing, conformance-blocked | `{reasonCode}` + idempotency + reauth → `{codeRef,status:"revoked",referenceId}` | `admin_operator` + `reauthorize(ai_credit_revoke)`；`404 CODE_NOT_FOUND`, `409 CODE_ALREADY_REDEEMED/IDEMPOTENCY_CONFLICT`, `403 REAUTH_REQUIRED` | 仅 available/reserved-safe 状态可撤；已核销不得伪装退款；同 key exact replay。例：未售错发码作废 | Growth admin；`ai_credits.py:229-246` |

普通文字/图片/视频在本合同中只展示 Growth/OmniHi 聚合 used/frozen/remaining；不新增逐任务钱包预占接口，也不把引擎现有“积分≈人民币”当 Growth 账本。若上游未来要求按次 reserve/commit/release，属于方向/范围变更，须新合同和范围预算。

### 4.3 渠道批采与数字库存

| API | operation / status | closed request → response | 错误与权限 | 状态、幂等与示例 | runtime consumer / evidence |
| --- | --- | --- | --- | --- | --- |
| `API-012` | `GET /api/partner/purchase-options` / existing | partner session → 授权商品、`authorizationRef/channelRef/minQuantity/tiers/inventoryExpiry` | active partner + product authorization；`401 AUTH_REQUIRED`, `403 PARTNER_NOT_ACTIVE`, `404 NO_AUTHORIZED_PRODUCT` | read published snapshot。例：代理查看 Moving 50套阶梯 | Growth partner portal；`inventory.py:619-668`, `inventory_service.py:1925-2007` |
| `API-013` | `POST /api/partner/wholesale-orders` / existing compatibility | `{agreement_public_ref: authorizationRef,quantity}` + idempotency → `201 {orderRef,status:"pending_payment",unitPriceCents,totalAmountCents,currency:"CNY",paymentRequired,referenceId}` | partner；`403 WHOLESALE_DISABLED/PARTNER_GATE_FAILED`, `409 DEPENDENCY_CHANGED/IDEMPOTENCY_MISMATCH`, `422 MINIMUM_QUANTITY_NOT_MET` | 创建不等于支付；同 key exact replay。遗留字段名在 v1 保留，DESIGN 文案称“商品授权”。例：授权代理批采50套 | Growth partner portal；`inventory.py:669-684`, `inventory_service.py:2009-2219` |
| `API-014` | `GET /api/partner/inventory` / existing | filters/page → lot 六桶、到期、授权与金额投影 | owner partner；`401/403`，越权 lot no-leak 404 | read；`original=available+reserved+allocated+consumed+refunding+refunded`。例：支付/审批后看到可交付库存 | Growth partner portal；`inventory.py:756-873`, `inventory models.py:113-338` |
| `API-045` | `POST /api/admin/offline-inventory-grants` / existing, conformance-blocked | `{authorizationRef,agreementRef,quantity,unitCostCents,billingReference,reason}` + idempotency → `201/200 {grantRef,status:"pending_approval",referenceId}` | `admin_operator`；`403 PARTNER_GATE_FAILED`, `409 IDEMPOTENCY_MISMATCH/DEPENDENCY_CHANGED`, `422 INPUT_INVALID` | 只创建申请，不建 lot/发码；同 key exact replay。例：人工确认渠道线下款后提交入库申请 | Growth admin；`inventory.py:491-528`, service `:1254-1497` 当前直接 approved，须符合既有 maker-checker 设计 |
| `API-046` | `POST /api/admin/offline-inventory-grants/{grantRef}/decision` / existing | `{decision:"approve"|"reject",reasonCode}` + idempotency → `{grantRef,status,inventoryLotRef?,codeDelivery?,referenceId}` | `admin_finance` 且 checker≠maker；`403 MAKER_CHECKER_REQUIRED`, `404 GRANT_NOT_FOUND`, `409 STATE_CONFLICT/IDEMPOTENCY_MISMATCH` | `pending_approval→approved|rejected`；仅 approve 后原子建 lot，再幂等发码。例：财务异人批准批采库存 | Growth admin；`inventory.py:530-565` |
| `API-047` | `POST /api/admin/official-code-batches` / existing | `{productRef,quantity,unactivatedPerpetual}` + idempotency → `201/200 {batchRef,status,quantity,codeRefs,referenceId}` | `catalog_admin`；`404 PRODUCT_NOT_AVAILABLE`, `409 IDEMPOTENCY_MISMATCH`, `503 ACTIVITY_CODE_ISSUER_NOT_CONFIGURED/BATCH_INCOMPLETE` | `provisioning→active/partially_used/failed`；逐枚调用 Activity，明文仅受控导出。例：预配 Moving 正式激活码池 | Growth admin；`inventory.py:361-430`, `inventory_service.py:4049-4478` |

线下库存发放必须 `pending_approval→approved` 且 maker 与 checker 不同后才建 lot/发码；当前服务直接 approved 的实现不得进入 Moving release set。邀请关系只保留直接归因，任何 Moving 批采不得创建 `CommissionEntry` 或自动结算。

### 4.4 软件购买码与链动卡密货架

以下六项是本 CONTRACT 唯一新增/变更的远程操作面。它们把 CreatorOS 专用零售服务泛化为配置驱动 `SoftwareRetailProgram`，旧 CreatorOS 路由保留兼容 alias，不复制第二套零售服务。

| API | operation / status | closed request → response | 错误与权限 | 状态、幂等与示例 | runtime consumer / evidence |
| --- | --- | --- | --- | --- | --- |
| `API-015` | `POST /api/store/{storeSlug}/intents` / changed | path `moving`; `{referrerWechat?}` + same-origin JSON + idempotency → `201 {checkoutUrl}` + program-scoped HttpOnly cookie | public same-origin；`404 RETAIL_PROGRAM_NOT_FOUND`, `409 IDEMPOTENCY_CONFLICT`, `422 RETAIL_INPUT_INVALID`, `503 RETAIL_NOT_CONFIGURED` | `created→open→expired/redeemed`；同 key exact replay。例：Moving购买页跳转链动商品页 | Growth store；泛化 `creatoros_retail.py:124-163` |
| `API-016` | `POST /api/store/{storeSlug}/redemptions` / changed | path `moving`; program cookie + `{purchaseCode}` + idempotency → `{status:"fulfilled",orderRef,activationCode,downloads,referenceId}` | public intent possession + rate limit；`409 INTENT_REQUIRED/EXPIRED/CODE_INVALID_OR_UNAVAILABLE/IDEMPOTENCY_CONFLICT`, `422 CODE_TYPE_MISMATCH`, `429 RATE_LIMITED` | 事务锁定后必须证明 `intent.softwareProductProfileRef == purchaseCode.batch.officialBatch.productProfileRef == officialCode.batch.productProfileRef`，且该 profile 的 Activity `projectKey` 与 official code provider project 一致；任一不一致以 no-leak `CODE_INVALID_OR_UNAVAILABLE` 零写入失败。通过后 purchase code `available→redeemed`、official code `available→claimed`、唯一 order `→fulfilled` 原子完成；同码同意向 replay 同一结果。例：Moving 意向只能兑换 Moving 购买码 | Growth store；泛化 `creatoros_retail.py:165-187`, service `:560-721` |
| `API-017` | `GET /api/admin/software-retail-code-batches?programRef=` / changed | filter/paging → 脱敏 batch list | `catalog_admin`；`401/403`, `404 PROGRAM_NOT_FOUND` | read。例：运营查看 Moving 未售批次 | Growth admin；泛化 `creatoros_retail.py:189-196` |
| `API-018` | `POST /api/admin/software-retail-code-batches` / changed | `{softwareProductProfileRef,officialBatchRef,quantity}` + idempotency → `201 {batchRef,quantity,status,referenceId}` | `catalog_admin` + reauth；`409 IDEMPOTENCY_CONFLICT/OFFICIAL_CODE_ALREADY_RESERVED/PRODUCT_MISMATCH`, `422 QUANTITY_INVALID`, `503 ACTIVITY_INVENTORY_UNAVAILABLE` | profile、official batch 及其 Activity project 必须一致；`creating→available`；一枚 purchase code 只预留一枚 official code；同 key exact replay。例：生成100枚 Moving购买码 | Growth admin；泛化 `creatoros_retail.py:198-217` |
| `API-019` | `GET /api/admin/software-retail-code-batches/{batchRef}/export` / changed | no body → UTF-8 TXT，一行一码，`no-store` | `catalog_admin` + reauth；`404 BATCH_NOT_FOUND`, `409 BATCH_NOT_EXPORTABLE` | 每次导出写审计但不改变“已售”；导出绝不等于付款。例：上传链动卡密库存 | Growth admin；泛化 `creatoros_retail.py:219-247` |
| `API-020` | `GET /api/admin/software-retail-orders?programRef=` / changed | filters/paging → `{orders:[{orderRef,status,purchaseCodeDigest,activationCodeRef,intentRef,createdAt,referenceId}]}` | `catalog_admin`；`401/403`; no full code | read。例：按订单参考编号核对链动售后 | Growth admin；泛化 `creatoros_retail.py:249-256` |

零售不新建平行 program 表：在既有 `SoftwareProductProfile` 增加唯一 `storeSlug` 及零售配置 `{brandRef,checkoutUrl,cookieNamespace,downloadArtifacts,activeVersion}`，在历史物理表 `CreatorosRetailIntent` 增加 `software_product_profile_id`。购买码从 `Code→CodeBatch→OfficialCodeBatch→SoftwareProductProfile` 导出产品归属。只允许一个已发布 profile 对应 `storeSlug=moving`，cookie namespace 按 profile 隔离。链动无可信 webhook，因此不定义 payment callback；库存上传、下载或用户持码都不是 Growth 支付终态。

### 4.5 续费、退款与撤权

| API | operation / status | closed request → response | 错误与权限 | 状态、幂等与示例 | runtime consumer / evidence |
| --- | --- | --- | --- | --- | --- |
| `API-021` | `GET /api/subscription-lineages/{lineageId}/renewal-context` / existing | owner session → eligibility、published price、window、current/target term、version | entitlement owner；`401/403`, `404 LINEAGE_NOT_FOUND`, `409 RENEWAL_NOT_ELIGIBLE` | read；永久权益返回不可续费，不显示伪价格。例：年度版到期前查看续费 | Growth portal；`renewal.py:233-245`, `renewal_service.py:1791-2098` |
| `API-022` | `POST /api/subscription-lineages/{lineageId}/renewal-orders` / existing | `{ownerClaimRef,expectedVersion}` + idempotency → `{orderRef,status:"pending_payment",targetTermEndAt,amountCents,referenceId}` | owner；`409 DUPLICATE_RENEWAL_TARGET/PRICE_CHANGED/IDEMPOTENCY_MISMATCH`, `422 WINDOW_CLOSED` | pending payment 不改 Activity；支付权威完成后 outbox 才触发 `API-026`。例：365天权益顺延 | Growth portal；`renewal.py:307-345` |
| `API-023` | `POST /api/orders/{orderId}/refund-requests` / existing, release-blocked fix | `{reasonCode,evidenceRefs[]}` + idempotency → `{refundId,status,referenceId}` | order owner；`409 PAYMENT_NOT_FINALIZED/REFUND_NOT_ELIGIBLE/IDEMPOTENCY_MISMATCH`, `422 EVIDENCE_INVALID` | `requested→approved/rejected→executing→succeeded/failed_unknown`；同 key 异 body必须冲突。链动仅在人工凭据入档后进入 requested。例：关联链动退款凭据 | Growth portal/admin；`payment.py:213-246`, 当前缺口 `payment_service.py:735-743` |
| `API-024` | `POST /api/admin/refunds/{refundId}/decision` / existing, release-blocked fix | `{decision,reasonCode}` + idempotency + reauth → `{refundId,status,referenceId}` | `refund_finance` + 真实 `reauthorize(refund_decision)`；`403 REAUTH_REQUIRED`, `409 ELIGIBILITY_STALE/IDEMPOTENCY_MISMATCH` | maker-checker；批准后创建撤权 barrier/outbox，同 key exact replay。例：财务批准链动人工退款 | Growth admin；`payment.py:248-273`, `payment_service.py:949-1268` |
| `API-025` | `POST /api/internal/refunds/{refundId}/execute` / existing | service auth + idempotency → provider query-first result `{status,providerRef?,referenceId}` | internal worker only；`409 UNKNOWN_REQUIRES_RECONCILE`, `503 PROVIDER_UNAVAILABLE` | unknown 不重扣/重退，先 reconcile；成功后触发 Activity revoke/reverse renewal。例：通用支付退款执行 | Growth worker；`payment.py:359-379` |
| `API-026` | Activity `grant:renew` / existing | Growth HMAC + selector + `{externalOrderId,renewalRef,expectedGrantVersion,extensionDays}` → `{version,expiresAt,referenceId}` | Growth service action；`404 GRANT_NOT_FOUND`, `409 GRANT_VERSION_CONFLICT/GRANT_REVOKED/BUSINESS_KEY_CONFLICT` | active TIME grant CAS version+1；同 renewalRef exact replay。例：支付成功延长365天 | Growth outbox → Activity；Activity `growth-integration-service.ts:916-1066` |
| `API-027` | Activity `grant:revoke` 或年度 reversal / existing, release-blocked alignment | Growth HMAC + selector + `{reasonCode,externalRefundId,operatorRef}` → `{status:"revoked",version,revokedAt,actorKeyId,referenceId}` | Growth service action；`409 ALREADY_REVOKED_BY_OTHER_REFUND/TERM_VERSION_CONFLICT`, `404 GRANT_NOT_FOUND` | revoke 终态；年度只允许撤当前 renewal chain tail；同 refund ref exact replay。例：退款后撤权 | Growth outbox → Activity；Activity `growth-integration-service.ts:1068-1193`, `annual-service.ts:936-1105`；需补 actorKeyId/并发裁决 |
| `API-048` | `POST /api/orders/{orderId}/payment-intents` / existing | `{provider,returnUrl}` + owner session + idempotency → `{paymentId,redirectUrl,referenceId}` | `order_payment` owner；`404 ORDER_NOT_FOUND`, `409 IDEMPOTENCY_MISMATCH`, `503 PAYMENT_PROVIDER_DISABLED/PAYMENT_INTENT_PENDING` | `order pending_payment→payment pending`；provider unknown 保留 receipt，replay 不二次外调。链动订单不调用此操作。例：官方年度续费创建支付 | Growth portal；`payment.py:90-120` |
| `API-049` | `GET|POST /api/providers/payments/{provider}/webhook` / existing provider adapter | provider signed form ≤64KiB → literal success ack；持久化 event/inbox 后异步推进订单 | provider signature；`400 PROVIDER_EVENT_INVALID`, `413 PAYLOAD_TOO_LARGE`, `503 INBOX_UNAVAILABLE/PROVIDER_DISABLED` | event id/digest 去重；只有验签且持久化后 ack，重复 event exact no-op。链动没有此适配器。例：正式支付回调推进续费 | Growth payment ingress；`payment.py:122-163` |

### 4.6 Moving 本地创作契约

这些操作在 Electron IPC/子进程内完成，不新增远程商业端点；大部分复用现有能力。请求和结果统一 `{ok,data?,error?,referenceId}`，`referenceId` 为本地 ULID。

| API | operation / status | closed request → response | 错误与权限 | 状态、幂等与示例 | runtime consumer / evidence |
| --- | --- | --- | --- | --- | --- |
| `API-028` | `entitlement:bootstrap` / new local adapter | `{force}` → 组合 `{license,bundle,wallet,offline,stale}` | renderer 可调用，main 持 secret；`LICENSE_REQUIRED/CONFIG_STALE/WALLET_UNLINKED` | 顺序 `status→ticket→bundle→wallet`；离线最多沿用已签名未过期安全缓存且禁止付费新提交 | preload 窄桥 + main；替换 `main.cjs:1286-1316`, `preload.cjs:103-114` |
| `API-029` | `project:create/open/migrate` / existing+schema extension | `{projectId,type,root}` 或 `{root,expectedSchemaVersion}` → project snapshot | 本机用户；`PROJECT_CORRUPT/PATH_OUTSIDE_ROOT/MIGRATION_FAILED` | migration 先备份、原子切换；重复打开不重复迁移。例：打开0.8.11项目 | main project IPC；`main.cjs:1318-1330`, `project-state.mjs:15-60` |
| `API-030` | `conversation:send` / existing | `{projectId,convId,text,expectedRevision,clientMessageId}` → `{accepted,turnId,codexThreadId,revision}` + stream events | 有效 license；`MODEL_UNAVAILABLE/REVISION_CONFLICT/SESSION_RUNNING` | `idle→running→idle/failed`；先幂等追加 client message，再启动真实 turn；同 clientMessageId 同 text 回同 turn，异 text 冲突。例：修改第3镜 | preload/main Codex；`main.cjs:159-205,291-337`, `preload.cjs:14-29` |
| `API-051` | `conversation:recover` / existing | `{projectId,convId}` → `{status,codexThreadId,turnActive,turnStartedAt,lastEventAt,persistedRevision}` | project owner；`CONVERSATION_NOT_FOUND/ROLLOUT_CORRUPT` | 只读恢复；不得新建 turn、覆盖消息或更换 threadId；缺失流式尾部只能以现有 rollout 恢复并追加。例：重启回到真实历史 | main `sessionStatus/recover_from_rollouts`；`main.cjs:159-205`, `preload.cjs:17,155` |
| `API-052` | `conversation:stop` / existing | `{projectId,convId,turnId}` → `{stopped,finalRevision,status:"stopped"|"idle"}` | project owner；`CONVERSATION_NOT_FOUND/TURN_MISMATCH` | `running→stopped`；先 flush 已接收 assistant 增量再停止进程；同 turnId 重放回同 finalRevision，不删除 codexThreadId/消息。例：停止当前生成但保留上下文 | main Codex stop；`main.cjs:199-208`, `preload.cjs:16` |
| `API-031` | `creative-plan:update` / existing file contract | `{projectId,baseRevision,patch,sourceMessageId}` → `{revision,plan}` | project owner；`REVISION_CONFLICT/PLAN_INVALID` | `draft→reviewable→confirmed`，修改生成新版本。例：角色服装改为蓝色 | Skill/engine project write；`project-state.mjs:87-136` |
| `API-032` | `generation:submit` / existing with entitlement gate | `{projectId,unitId,intent,inputHash,model,duration,artifactTargets}` → `{runId,taskNo?,status,referenceId}` | active entitlement + supported signed model；`LICENSE_REQUIRED/INSUFFICIENT_UNITS/MODEL_NOT_ALLOWED/INPUT_INVALID` | 先落 `pending` 再付费 submit；同 inputHash/run key exact replay；例：Seedance 15秒镜头 | engine runner/main；`run-ledger.mjs:60-125`, `project-state.mjs:138-200` |
| `API-033` | `generation:status/recover/stop` / existing | `{projectId,runId,taskNo?,action}` → task snapshot | active project；`TASK_NOT_FOUND/PROVIDER_UNKNOWN/STOP_UNSUPPORTED` | `pending→submitted→running→completed/failed/unknown`；保留 taskNo；unknown 先 query，不重新 submit。例：重启恢复长视频 | engine generators + run ledger |
| `API-034` | `artifact:index` / existing | `{projectId,sinceRevision?}` → ready artifacts + revision | project owner；`ARTIFACT_MISSING/CORRUPT` | `writing→ready→validated`；稳定落盘后才广播，右栏/画布/文件共用。例：镜头视频完成回显 | main watcher + `project-state.mjs:111-136` |
| `API-035` | `take:select` / planned under `X-07` | `{projectId,subjectId,takeId,expectedRevision}` → `{selectedTakeId,previousTakeId,revision}` | project owner；`TAKE_NOT_FOUND/REVISION_CONFLICT/ARTIFACT_NOT_READY` | candidate→selected↔superseded；每 subject 至多一个 selected；重放同选择无变化。例：B切回A | `PKG-003/X-07` 在现有 project state 扩展；当前无实现证据见附录 B |
| `API-036` | `risk:scan` / planned under `X-06` | `{projectId,targets[],rulePackVersion}` → `{findings:[{ruleId,severity,evidenceRef,suggestion}],disclaimer,referenceId}` | project owner；`TARGET_MISSING/RULE_PACK_UNAVAILABLE` | 只读派生报告；不改变发布状态、不承诺平台通过。例：导出前扫描台词/提示词 | `PKG-003/X-06`；当前无实现证据见附录 B |
| `API-037` | `export:capcut-package` / existing+validation | `{projectId,selectedSubjects[],destination}` → `{manifestPath,files,referenceId}` | project owner；`TAKE_UNSELECTED/ARTIFACT_MISSING/PATH_INVALID` | 写临时目录→校验→原子完成；重复导出不删源文件。例：10/15秒镜头素材包 | Moving engine + FFmpeg；`assemble.mjs`, `runtime-paths.cjs` |

## 5. 状态组合与失败裁决

### 5.1 启动/付费提交门

```text
Activity invalid/revoked/expired -> 禁止受保护入口与新付费提交
Activity valid + Growth bundle unavailable -> 允许浏览本地项目；禁止新模型提交
Activity valid + bundle valid + wallet unlinked -> 允许文本方案；付费模型前引导认领
Activity valid + bundle valid + wallet remaining不足 -> 保留方案/任务草稿；不提交 provider
provider unknown -> 保留 taskNo/预占事实；查询或 reconcile，禁止换 key 重提
```

Activity、Growth、provider 任一未知都不能被客户端解释为成功。15 分钟离线宽限只允许继续本地编辑和已提交任务回读；不得在无法确认钱包/配置时启动新付费任务。

### 5.2 软件零售

```text
intent: created -> open -> redeemed | expired
purchase_code: available -> redeemed | revoked
official_code: available -> claimed -> activated -> expired | revoked
retail_order: none -> fulfilled -> refund_requested -> refunded/revoked
```

`API-016` 在一个 Growth 事务内完成 purchase code CAS、official code claim 与唯一 fulfilled order；任何一步失败整体回滚。同购买码异 intent 不得泄露是否已售。

### 5.3 AI 充值与余额

```text
recharge_code: available -> reserved -> redeemed
                              \-> failed_terminal（释放码或按既有规则收敛）
               available -> revoked
ledger: pending -> applied | failed_terminal
ASR: reserved -> provisioning -> issued(committed)
                         \-> released | provider_unknown -> reconciled
```

充值档位固定由 Growth SKU 配置发布：10/50/100/200/500 CNY，换算 `1 CNY=50,000 units`。渠道正式权益首赠 250,000、共享测试每机 50,000；`channel_plan/shared_test_machine` 之外零赠送，赠送按 activation unit identity 幂等。

### 5.4 续费、退款、撤权 saga

```text
renewal order pending_payment -> paid -> Activity renew applied
refund requested -> approved -> executing -> provider_succeeded
                                        -> Activity revoke/reversal applied
                                        -> Moving next refresh blocks/updates term
unknown at any authority -> reconcile/read-back; never optimistic success
```

永久版没有续费状态。链动人工退款必须先有 `orderRef + purchaseCodeDigest + evidenceRefs + operator + timestamp`；只有 Growth 财务批准和 Activity 回执都完成，UI 才显示“退款与撤权完成”。已核销 AI 充值码当前无负向流水，不承诺退款或追回。

## 6. 兼容、迁移与发布阻塞

### 6.1 兼容规则

- Growth 旧 `/api/store/creatoros/*` 与 admin 路由在一个退役窗口内作为 alias；CreatorOS 行为和 cookie namespace 不变，Moving 必须只用 `storeSlug=moving`。
- `API-013` v1 保留 `agreement_public_ref` 字段名但值解析为授权引用；未来改名需新 contractVersion，不在本任务制造 breaking change。
- Activity legacy `/api/verify` 与 `/api/license/consume` 不进入 Moving；新领取走 claim consume，旧码走 activate，日常只读走签名 status。
- 旧 0.8.11 项目读取成功后写入新 schema 备份；不改源媒体相对路径，不将旧 provider key 或地址带进新 config。
- Growth bundle 只允许 additive optional field；删除/改义/枚举收窄须新 contractVersion 与用户确认。

### 6.2 进入 BUILD 前必须有的 release-blocker 回执

| Blocker | 完成条件 | Owner / deadline |
| --- | --- | --- |
| `CB-001` Activity v3 尚未发布 | v3 代码有正式 commit、部署、capability 与 Moving 测试权益 HTTPS 回执 | Activity / `PKG-004` BUILD 首切片提交模型调用代码前 |
| `CB-002` revoked status 语义偏差 | `/api/license/status` 对撤权返回签名 `revoked=true` 与稳定错误；不再靠 404 猜测 | Activity / 同上 |
| `CB-003` retail CreatorOS 硬编码 | 六个 changed 操作由同一 generic service 支持 Moving，CreatorOS 回归不变 | Growth / `PKG-005` 软件码联调前 |
| `CB-004` 线下库存绕过 maker-checker | 服务从 pending approval 起步，异人批准后才建 lot/发码 | Growth / 渠道批采联调前 |
| `CB-005` AI 卡密/退款幂等与 reauth | sale/revoke、refund request/decision 保存 digest exact replay，财务 decision 真 reauth | Growth / 充值退款联调前 |
| `CB-006` 生产价格未知 | 取得 Growth `admin_operator` 只读 published snapshot；客户端仍配置驱动 | Growth operator / DESIGN 出价格文案前 |

## 7. platform_execution_matrix

| Surface | Supported OS | command/API | shell-free argv + path/encoding | completion semantics | user copy | unsupported behavior | evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| secure credential | Windows x64 | Electron `safeStorage`/DPAPI | UTF-8 JSON仅存 ciphertext；路径用 `app.getPath("userData")` | encrypt/decrypt callback 完成才更新状态 | “授权信息已安全保存” | safeStorage unavailable → 阻断激活，不明文降级 | `license-service.cjs:143-157` |
| secure credential | macOS arm64 | Electron `safeStorage`/Keychain | 同上；Unicode/NFD 路径按 Node path 透传 | 同上 | 同上 | Keychain locked/unavailable → `STORAGE_ERROR` | 同上 |
| machine identity | Windows x64 | `reg.exe` MachineGuid | `spawnFile("reg.exe",["query",...])`；stdout UTF-8/本地编码正规化后 hash | exit 0 且值合法才完成 | “当前设备” | 读取失败回退稳定硬件材料并记录安全错误 | `license-service.cjs:20-49` |
| machine identity | macOS arm64 | hostname/platform/arch/MAC hash（目标实现需迁移到稳定 platform-scoped identity） | 无 shell；原始值只在内存，发送 project-scoped hash | hash 生成后完成 | “当前设备” | 无稳定材料 → 阻断新绑定，不每次生成新 ID | `license-service.cjs:20-49` |
| Codex runtime | Windows x64 | bundled `codex.exe app-server` | `spawn(exe,["app-server",...],{shell:false})`；UTF-8 JSONL | 初始化握手成功，不以 spawn 成功代替 | “AI 制片人已连接” | runtime 缺失 → 禁用真实对话并给诊断 | `runtime-paths.cjs`, `main.cjs:145-205` |
| Codex runtime | macOS arm64 | bundled `codex app-server` | 同上；app bundle `resources/runtime` 绝对路径 | 同上 | 同上 | 未签名/不可执行 → 阻断并给修复信息 | `META.md:43-53`, `runtime-paths.cjs` |
| media runtime | Windows x64 | bundled `node.exe/ffmpeg.exe/ffprobe.exe` | argv array，路径独立参数，禁止 shell 拼接；UTF-8 文件名 | 子进程 exit 0 + 输出 probe/文件稳定后完成 | “素材已生成/导出” | 缺 runtime → 任务失败、不显示完成 | `runtime-paths.cjs`, `assemble.mjs` |
| media runtime | macOS arm64 | bundled `node/ffmpeg/ffprobe` | 同上；支持空格/CJK/NFD 路径 | 同上 | 同上 | quarantine/signature failure → 明确打包错误 | 同上 |
| reveal/export | Windows x64 | Electron `shell.showItemInFolder/openPath` | 规范化绝对路径，必须在项目/用户选择目标内 | API promise resolve 且返回空错误 | “在文件资源管理器中显示” | 越界/不存在 → `PATH_INVALID` | `preload.cjs:151-154` |
| reveal/export | macOS arm64 | 同 Electron API | 同上 | 同上 | “在访达中显示” | 同上 | 同上 |

Linux 不在本产品支持矩阵；运行时必须显示“不支持的平台”，不得静默尝试 Windows/macOS 路径。

## 8. Observability and support lookup

- 用户统一看到“参考编号”；Growth/Activity 使用其 correlation/receipt，Moving 使用 ULID，并在本地仅保存映射：`localReferenceId,authority,remoteReferenceId,operation,projectIdHash,createdAt,status`。
- 允许日志字段：operation、route template、HTTP/RPC status、stable error code、duration、retry count、bundleVersion、clientVersion、taskNo hash、order/account/entitlement 的 public ref。
- 禁止日志字段：完整软件码/购买码/充值码、claim/config ticket、provider key、machineId 原值、cookie、Authorization、用户文稿/提示词/媒体内容、原始异常响应。
- 异步链路必须传播 `X-Correlation-ID`；outbox/worker 和本地 task 保存同一 remote reference。
- Growth/Activity 保留期和访问权沿用各自已批准运维策略；Moving 本地诊断包由用户显式导出，默认不上传。
- 生产支持查询示例（只读、无秘密）：按 `referenceId` 在 Growth 管理端查订单/钱包/退款，或在 Activity 管理端查 grant public ref；结果只显示摘要与状态。不得要求用户发送完整码或密钥。

## 9. Cross-project parent journeys

| Journey | 依赖与完成条件 | release receipt |
| --- | --- | --- |
| `J-001` 软件购买码→正式激活码→Activity激活→Growth bundle/wallet→Moving进入 | Growth→Activity→Moving；坏码/坏票/跨产品负例同时通过 | `orchestrator/program/receipts/J-001.json` |
| `J-002` AI充值码→指定权益钱包→Moving刷新 | 依赖 J-001；同码重放与跨权益拒绝 | `J-002.json` |
| `J-003` 渠道授权→阶梯批采→异人审批→数字库存→客户独立权益 | 零 CommissionEntry；客户不获得代理权限 | `J-003.json` |
| `J-004` ASR reserve→provider submit→commit/release→余额守恒 | 依赖 J-001；故障注入覆盖 provider unknown | `J-004.json` |
| `J-005` 年度续费/退款→Activity期限/撤权→Moving刷新 | 永久版负例、链动人工凭据、exact replay | `J-005.json` |
| `J-006` 同一权益与 bundle 下五类真实创作 | 依赖 J-001/J-002/J-004；每类有真实产物、任务与用量投影 | `J-006.json` |

`orchestrator/program/program.config.json` 是 DAG 权威。任何 receipt 含密钥、完整码、fixture-only、不同 commit/release set 或缺组件回执时，program gate 必须 NO-GO。

## 10. Scope-budget inventory

计量单位 `X-09-CONTRACT`，FR 家族“媒措Moving商业闭环”。复用端点不计新增；`API-035/036` 分属既有 `X-07/X-06`，不在本任务重复记账。

| 类别 | 明细 | 数量 |
| --- | --- | ---: |
| 新域 | 无；Growth/Activity/Moving/外部链动均已在宪法和架构中 | 0 |
| 新/语义变更表 | `SoftwareProductProfile.store_slug + retail_config`（同一产品零售配置，计1）；`CreatorosRetailIntent.software_product_profile_id`（物理历史名保留，计1）。购买码产品从既有 batch→official batch 关系导出；AI卡密/退款命令复用 `CommerceCommandReceipt` | 2 |
| 新/变更操作 | `API-015..020` 六个 generic retail；`API-028` bootstrap；`API-029` migrate branch；`API-032` entitlement gate；`API-035` take；`API-036` risk；`API-037` export validation | 12 |
| 新 role/资源权限 | 无；复用 `catalog_admin/admin_operator/partner/ai_credit_user/refund_finance` 与 Activity service actions | 0 |
| `[REV-ADD]` | 无 | 0 |

结论：`0 / 2 / 12 / 0`，操作数超过默认触发线 6。Activity/Growth 既有合同的 conformance 修复（撤权语义、命令 digest、reauth、maker-checker）不另计新表面，但本任务新增/改变的本地操作如实计入。用户已在 `orchestrator/SCOPE_OPTIONS_X-09-CONTRACT.md` 的具体 A/B 工件间选择 B；按 `DEC-022` 以完整合同豁免，`SCOPE_LEDGER.md` 状态为 `exempted DEC-022`。`[REV-ADD]` 为零。

## 11. Hard problems、候选解法与期限

| HARD | 当前结论与具体解法 | Owner / verification deadline |
| --- | --- | --- |
| `HARD-001` | renderer 无可维护源码。采用“新建可维护 React renderer 源，复用现有 preload/engine，发行 bundle 只作行为 oracle”；禁止长期 patch minified bundle。 | `PKG-001`；首个 UI BUILD 切片前证明新源可构建、五入口/项目打开 smoke 通过 |
| `HARD-002` | 复用每 convId Codex 进程、thread 持久化；用消息 revision + recover/stop 合同收敛并发。 | `PKG-002`；`API-030` BUILD 验收前真实往返与重启恢复 |
| `HARD-003` | 复用 run-ledger 的 inputHash/taskNo；provider unknown 只能 query/reconcile。 | `PKG-002`；每个付费 generator BUILD 完成前故障注入 |
| `HARD-004` | 采用 Activity v3 ticket + Growth 在线 introspection/bundle；本地只存签名缓存。`CB-001/002` 未完成不得接模型。 | `PKG-004`；商业 BUILD 首切片提交前 |
| `HARD-005` | 组合投影保留 authority 字段和 refreshedAt/stale；不合成一个“会员积分状态”。 | `PKG-004/005`；账户页 DESIGN 签核前状态矩阵走查 |
| `HARD-006` | 采用 generic retail program + 两类码隔离 + 链动人工证据；无 Webhook 不建自动支付。 | `PKG-005/006`；软件码/退款联调及 SHIP journey 前 |
| `HARD-007` | electron-builder 分平台 bundled runtime、mac 签名/公证、Windows 签名，安装包跑完整 journey。 | `PKG-001/006`；`J-006` release receipt 前 |
| `HARD-008` | take 作为现有 Artifact/ProjectState 扩展，单 selected invariant；列表/画布按 revision 增量加载。 | `PKG-003/X-07`；500镜×3take 性能验收前 |
| `HARD-009` | program gate 聚合四仓 commit/deploy/test refs，禁止 CreatorOS 通过替代 Moving。 | `PKG-006`；SHIP 前 |
| `HARD-010` | 删除“积分≈人民币”展示；钱包只显示 Growth units/聚合用量，任务页显示 provider 状态与可选非账本成本估算。 | `PKG-002/005`；生成任务与账户页 DESIGN 前 |

## 附录 A · 逐 FR 数据链路可行性

| FR | 来源类型 | 证据(URL/curl/交互定义) | 存储 | 读回显路径 | 冷启动/历史窗口 | 判定 |
| --- | --- | --- | --- | --- | --- | --- |
| `FR-001` | 系统内生 | Growth 商品 CRUD `catalog_admin.py:258-395`；Activity project locator `client-config-ticket.ts:460-470` | Growth Product/Profile + Activity Project + package metadata | `API-003/005`、设置/关于 | W0 配置后生效；旧项目映射迁移 | feasible |
| `FR-002` | 系统内生 | `src-0811/project-skill-rules.json:3-49` | Moving project type | `API-029`/首页 | 0.8.11 已有五类 | feasible |
| `FR-003` | 系统内生 | preload capabilities `preload.cjs:61-80`、project IPC `:82-101` | Moving project files/state | `API-029/034` | 既有数据可迁移 | feasible |
| `FR-004` | 系统内生 | Codex 进程/持久化 `main.cjs:159-205,291-337` | ConversationThread | `API-030`/工作台 | 已有历史会话；真实付费往返需 BUILD 验证 | HARD：复用 Codex + revision/recover；`PKG-002`，`API-030` BUILD 完成前 |
| `FR-005` | 用户录入 | 交互定义：用户输入材料→真实模型给方案→用户确认/修改写新 revision；`universal/SKILL.md:1-20` | CreativePlan | `API-030/031` | 新消息起；旧方案迁移可读 | feasible |
| `FR-006` | 用户录入 | 交互定义 SCN-003；五类 engine 证据见拆解报告 `:102-118` | plan/task/artifact | `API-031..034/037` | 项目创建起；旧媒体可索引 | feasible |
| `FR-007` | 用户录入 | 交互定义 SCN-004；`project-skill-rules.json:3-49` | 同上 + 源素材引用 | 同上 | 用户导入源片起 | feasible |
| `FR-008` | 用户录入 | 交互定义 SCN-005；缺出镜图在 submit 前校验 | 同上 + transcript | 同上 | 用户稿件起 | feasible |
| `FR-009` | 用户录入 | 交互定义 SCN-006；商品展示镜头必须引用用户导入商品图 | 同上 + asset refs | 同上 | 用户商品图起 | feasible |
| `FR-010` | 授权第三方 | provider task API 经受管 credential；`run-ledger.mjs:60-125` | GenerationTask/run-ledger | `API-032/033` | submit 起；旧 taskNo 保留 | HARD：inputHash+taskNo query-first；`PKG-002`，每个 generator BUILD 前 |
| `FR-011` | 系统内生 | artifact watcher `main.cjs:210-247`；index `project-state.mjs:111-136` | Artifact index + files | `API-034`/右栏/画布/文件 | 既有 ready 文件可重建索引 | feasible |
| `FR-012` | 系统内生 | 用户选择 take 的交互定义 SCN-007；0.8.11 无模型 | ProjectState TakeSelection | `API-035`/右栏与导出 | 从 schema migration 后；旧产物作为 candidate | HARD：同一索引扩展；`PKG-003/X-07`，该任务 BUILD 前 |
| `FR-013` | 系统内生 | 交互定义：本地/版本化规则对剧本、提示词、元数据输出证据与免责声明 | 派生 RiskReport | `API-036`/导出检查 | rule pack 发布后；按需重扫历史项目 | HARD：版本化可解释 rule pack；`PKG-003/X-06`，该任务 BUILD 前 |
| `FR-014` | 官方API | Activity `API-004` + Growth `API-005`，精确代码证据见操作表 | Activity ticket digest + Growth bundle version + local signed cache | `API-028`/设置诊断 | 仅当前有效权益；缓存不跨过期 | HARD：`CB-001/002`；`PKG-004`，商业 BUILD 首切片前 |
| `FR-015` | 官方API | Activity status/renew/revoke `API-003/026/027`；Growth renewal `API-021/022` | Growth lineage + Activity grant | `API-028/021`/账户页 | 当前 lineage 全历史；旧权益需导入 mapping | feasible |
| `FR-016` | 官方API | Growth T-142 v3 activation grant；账户字段 `ai_credit models.py:82-161` | AiCreditAccount/Ledger | `API-008` | unit identity 首次出现起；幂等补发可回读 | HARD：v3 正式发布与三种 unit 负例；`PKG-004/005`，J-001/J-002 前 |
| `FR-017` | 官方API | `API-008/010/011`；Growth `ai_credit_service.py:970-1110`, `asr_lease_service.py:274-458` | Growth wallet/provider snapshot/lease | 账户页、任务页 | OmniHi 当前快照，无伪造逐任务历史 | feasible |
| `FR-018` | 官方API | Growth `ai_credits.py:149-246,339-354` | SKU/Code/Ledger | Growth portal + `API-008` refresh | 发码后起；已核销永久审计 | feasible |
| `FR-019` | 官方API | `API-012..014`；Growth `partner_identity_service.py:1408-1518`, `inventory_service.py:1925-2219` | authorization/order/lot/movement | Growth partner portal | 授权发布后起 | HARD：修复 maker-checker 并验零佣金；`PKG-005`，J-003 前 |
| `FR-020` | 授权第三方 | 链动仅受控 URL/TXT 发码；Growth `API-015..020` 是唯一核销事实 | RetailProgram/Intent/Code/Order + evidence | Growth store/admin、Moving外部入口 | program 发布后；无链动支付历史回填 | HARD：generic retail + 人工SOP；`PKG-005/006`，J-001/J-005 前 |
| `FR-021` | 官方API | Growth `API-021..025` + Activity `API-026/027` | renewal/refund/outbox/grant | Growth/Activity回读→`API-028` | lineage/order 全历史 | HARD：补 command digest/reauth/错误对齐；`PKG-005`，J-005 前 |
| `FR-022` | 系统内生 | mac 开发态 `src-0811/META.md:43-53`；runtime paths/engine | installer + local project | 安装后 `API-028..037` | 0.8.11项目迁移；无跨架构二进制复用 | HARD：双平台签名包；`PKG-001/006`，J-006/SHIP 前 |

## 附录 B · 现网事实 / 仓内已有实现

| 断言 | 类型 | 证据 | 结论 |
| --- | --- | --- | --- |
| Moving 五入口、Codex、项目/任务/产物底座存在 | 已存在 | `project-skill-rules.json:3-49`; `main.cjs:159-247`; `project-state.mjs:15-60,111-200`; `run-ledger.mjs:60-125` | 复用 |
| Moving 当前仍硬编码原品牌、旧 Activity product 与购买地址 | 已存在 | `main.cjs:1286-1316`; `license-service.cjs:7-10` | 替换为签名配置，不兼容回退 |
| Moving 当前直接登录旧 relay、读取 quota 并创建 token | 已存在 | `main.cjs:632-720`; `preload.cjs:4-18` | 由 Activity/Growth adapter 取代；renderer 不见 token |
| Moving 正式多 take 不存在 | 无实现 | `rg -n "selectedTake|takeSelection|previousSelection" src-0811 --glob '!dist/**'` 无命中；拆解报告 `:188-194` | `X-07/API-035` 新建于现有 ProjectState |
| Moving 平台风险扫描不存在 | 无实现 | `rg -n "risk.?scan|sensitive.?word|platform.?rule" src-0811/engine src-0811/electron src-0811/skills` 无对应实现；拆解报告 `:188-194` | `X-06/API-036` 新建 |
| Growth 商品/渠道/批采/库存/正式码已存在 | 已存在 | `catalog_admin.py:258-395`; `partner_identity.py:583-641`; `inventory.py:361-684,756-1371` | 复用并修正确认缺口 |
| Growth AI充值/钱包/OmniHi/ASR已存在 | 已存在 | `ai_credits.py:149-370`; `ai_credit_service.py:970-1348`; `asr_lease_service.py:246-675` | 复用 |
| Growth 软件零售只实现 CreatorOS 专用路由 | 已存在/缺泛化 | `creatoros_retail.py:134-256`; `rg -n "/api/store/(moving|software)" server` 无命中 | 泛化为 `API-015..020`，不复制服务 |
| Growth 没有可信链动 API/Webhook | 无实现 | `rg -ni "liandong|链动|webhook" server docs/contracts` 仅人工/TXT语义，无签名 payment handler | 首期不建自动履约 |
| Growth 线下库存表支持审批但 service 直接 approved | 已存在偏差 | `inventory_service.py:1254-1497`; `inventory.py:491-528` | 修复既有状态机，不新建表 |
| Growth refund decision 缺真实 reauth/命令 digest | 已存在偏差 | `payment.py:248-268`; `payment_service.py:735-743` | release blocker |
| Activity claim/activate/status/renew/revoke存在 | 已存在 | `entitlement-delivery-service.ts:478-615,884-1079`; `growth-integration-service.ts:916-1193` | 复用 |
| Activity v3 config ticket 存在于工作区但未发布 | 已存在/未发布 | `client-config-ticket.ts:31-107,460-861`; Activity `BACKLOG.md:12` | `CB-001`，不得宣称生产可用 |
| Activity revoked status 当前以 404 投影 | 已存在偏差 | `license-binding-service.ts:95-101`; `tests/growth-integration-lifecycle.test.ts:256-286` | `CB-002` 修正后接入 |

## 附录 C · 门禁结论

| Gate | Status | Evidence | Findings / Decision |
| --- | --- | --- | --- |
| scope-budget | exempted | §10 + `SCOPE_OPTIONS_X-09-CONTRACT.md` + `SCOPE_LEDGER.md` + `DEC-022` | `0/2/12/0` 触发；用户选择 B，完整范围获豁免；`[REV-ADD]` 为零 |
| service-contract | final-review-pending | §1–9；`API-001..052` 有 request/response、错误/权限、状态/幂等、例子、consumer | Round 2 已销账 `REV-001..004`；`REV-005` 已由 `DEC-022` 处理，等待最终复审 |
| contract-completeness | final-review-pending | 附录 A 覆盖 `FR-001..022`；附录 B 为仓内事实证据；`orphan-scan` 双向通过 | HARD 均有具体解法、owner 与截止点；无 cut/空行 |
