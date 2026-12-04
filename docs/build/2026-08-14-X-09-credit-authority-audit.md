# X-09 Growth / OmniHi 额度与重复账户只读审计

- 审计时间：2026-08-14（America/Los_Angeles）
- 范围：Growth AI 额度门户、OmniHi API Keys 控制台、Growth / Moving 合同与实现
- 方法：复用用户已登录的 Chrome 会话，只读查看页面和当前投影；未刷新钱包、未调整额度、未删除或停用 Key、未发起任何模型任务。
- 敏感信息：未记录完整 API Key、Cookie、会话令牌或本地存储内容。

## 结论

1. Growth 下拉框中的两组“CreatorOS”和两组“媒措Moving”不是同一个 DOM 选项重复渲染，而是四个不同的 `accountRef`。数据模型允许同一用户因不同软件权益持有多个独立额度账户；真正的产品缺陷是页面只显示 `productName`，没有显示账户尾号、激活时间或权益标识，用户无法区分。
2. 当前登录身份下共看到 15 把启用中的 OmniHi 子 Key：13 把属于 CreatorOS、2 把属于 Moving。Moving 两把 Key 名称摘要、创建时间、预算和用量均不同，不是同一 Key 的重复记录。
3. 两个 Moving 钱包中，一个 Growth 总额度为 750,000 units，按合同固定换算 `50,000 units / CNY` 等于 ¥15，与一把 OmniHi Moving Key 的 ¥15 预算吻合；另一个 Growth 总额度为 250,000 units，等于 ¥5，但对应的 OmniHi Moving Key 当前预算已被直接改为 ¥100。后者是本次“额度奇怪”的核心漂移。
4. 直接在 OmniHi 后台修改受管子 Key 预算，不会给 Growth 钱包充值，也不会新增 Growth 账本记录，只会改变供应商侧可消费上限。Growth 刷新时要求 OmniHi `budget_amount` 必须等于 Growth 保存的 `omnihi_budget_target_amount`，不一致会返回 `MODEL_PROVIDER_BUDGET_CONFLICT`，而不会把外部改动自动当成充值。
5. 因而，如果“违规”指本产品既定的数据权威和运维边界，则该行为属于越过 Growth 权威的带外写入，应判为违规操作；但仅凭本次检查不能把它定性为违法，也不能断言违反 OmniHi 平台条款——OmniHi 页面本身允许有权限的账号修改预算。两种“违规”含义必须分开。
6. 暂时不能删除或合并任一账户 / Key：不同权益必须硬隔离，且部分 Key 仍有近期调用。应先做只读映射和对账，再由 Growth 的受管预算流程执行纠偏。

## Growth 门户实测

页面下拉框返回了四个唯一账户：

| 显示名 | accountRef | 总额度 | 已使用 | 可用 | 处理中 | 页面最近更新 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| CreatorOS | `AICA-A10ECF19CE9844F9A043` | 2,000,000 | 421,520 | 1,578,480 | 0 | 2026/08/14 21:05 |
| CreatorOS | `AICA-8675B2C2D53244C4A8EC` | 250,000 | 0 | 250,000 | 0 | 2026/08/10 10:39 |
| 媒措Moving | `AICA-0C579B4AD9724A73854F` | 750,000 | 0 | 750,000 | 0 | 2026/08/14 10:50 |
| 媒措Moving | `AICA-796A1B2506AE46D6896A` | 250,000 | 117,515 | 132,485 | 0 | 2026/08/14 18:40 |

截图中的 `132,485 = 250,000 - 117,515`，计算本身没有错误；问题是这个 Growth 快照与 OmniHi 当前预算 / 用量已经不是同一个时点、也不是同一个目标额度。

Growth 当前返回的账户载荷只有 `accountRef`、`productName` 和额度字段。前端若直接以 `productName` 作为选项文本，就会得到两个无法区分的“媒措Moving”。这属于显示与可操作性缺陷，不等于数据库重复。

## OmniHi 控制台实测

当前控制台共 15 把启用 Key：CreatorOS 13 把，Moving 2 把。完整 API Key 未读取或记录。Moving 两把受管 Key 如下：

| 受管 Key 名称 | Key 尾号 | 创建时间 | 最近使用 | 当前预算 | 调用数 | 已使用 |
| --- | --- | --- | --- | ---: | ---: | ---: |
| `Growth-moving-524cce7d79c9c9f3f135` | `tXIx` | 2026-08-14 11:21 | 2026-08-14 21:04 | ¥100.00 | 34 | ¥23.4517 |
| `Growth-moving-fed80609554964ee79e8` | `XxcQ` | 2026-08-14 10:50 | 2026-08-14 10:53 | ¥15.00 | 2 | ¥0.3847 |

映射判断：

- `AICA-0C57...` 的 750,000 units 正好等于 ¥15，页面更新时间也与 ¥15 Key 的创建时间一致，可高置信映射到 `Growth-moving-fed...`。
- `AICA-796A...` 的 250,000 units 正好等于 Growth 目标 ¥5；另一把 Moving Key 当前为 ¥100。结合用户确认刚在 OmniHi 后台调整额度，可高置信判定这就是被带外放大的账户。最终纠偏前仍应由服务端只读查询 `accountRef → managed_credential_id → provider_key_id` 做一次确定映射，不应仅凭时间猜测执行写操作。
- Growth 页面显示已使用 117,515 units，换算约 ¥2.3503；OmniHi 对应 Key 当前已使用 ¥23.4517。由于页面快照较旧，且目标预算冲突时刷新会 fail-closed，Growth 不会自动吞入这一外部变化。

## 合同与实现证据

- Moving 合同规定钱包列表必须按当前权益精确选择一个账户，禁止跨账户相加；普通模型用量只显示 Growth 回读的 OmniHi 聚合快照：`SERVICE_CONTRACT.md:92-102`。
- Growth 隔离合同规定受管凭证按 `(project_key, entitlement_binding_hash, service_id)` 唯一；不同权益即使渠道相同也必须创建不同子 Key，且一把子 Key 只能对应一个额度账户：`Thirdspace-growth/docs/contracts/T-141-ai-credit-customer-identity-isolation.md:26-40`。
- Growth 受管 Key 名称的摘要也包含 `project_key + entitlement_binding_hash + service_id`，所以两个不同后缀代表两个不同权益绑定，而不是随机重复命名：`Thirdspace-growth/server/modules/client_config/service.py:1921-1930`。
- Growth 的账户响应只投影 `accountRef` 与 `productName`，没有供 UI 区分同名账户的权益尾号或激活时间：`Thirdspace-growth/server/application/ai_credit_service.py:985-1007`。
- 手动刷新先读取供应商预算，再严格比较 `budget_amount` 与 `omnihi_budget_target_amount`；不相等即 `MODEL_PROVIDER_BUDGET_CONFLICT`：`Thirdspace-growth/server/application/ai_credit_service.py:1029-1086`。
- Growth 在受管扣费 / 预留流程中自行计算并保存 provider 预算目标；当目标小于已用加冻结时同样拒绝：`Thirdspace-growth/server/application/asr_lease_service.py:272-293`。

## 风险判断

| 风险 | 当前判断 |
| --- | --- |
| 供应商超额消费 | 高。¥5 的 Growth 钱包目标被上游放大到 ¥100，增加的 ¥95 并无 Growth 充值账本支撑。 |
| Growth 余额误导 | 已发生。页面仍显示 132,485 可用，但供应商当前已用金额已经远超该钱包总额度换算值。 |
| 刷新失败 | 高概率。当前实现会在预算目标不一致时返回 `MODEL_PROVIDER_BUDGET_CONFLICT`。 |
| 账户误删 / 合并 | 不允许直接做。两个账户可能来自两个真实权益，合同要求隔离。 |
| 模型恢复 | 无直接关系。提高预算只改变消费上限，不会把供应商实时清单中缺失的视频模型变为可用。 |

## 不改数据的纠偏边界

1. 立即停止在 OmniHi 控制台直接修改所有 `Growth-*` 受管 Key 的预算。
2. 先由 Growth 管理侧只读导出四段映射：`accountRef → entitlementBindingHash → managedCredentialId → providerKeyId`，确认两组同名账户分别来自哪次激活 / 哪个权益。
3. 对被改为 ¥100 的 Key，先核对当前 `used + frozen`。因为当前已用 ¥23.4517，不能简单把预算手工降回 ¥5；这会低于已消费金额，可能被供应商拒绝或制造新的冲突。
4. 由 Growth 账本决定合法目标：若 ¥100 是真实追加资金，应走 Growth 正式充值 / 账本入账流程；若不是，应记录带外支出并通过 Growth 的对账 / 受管预算流程收敛到不低于 `used + frozen` 的安全目标。不得在 OmniHi 页面继续“调到看起来一致”。
5. UI 应把选项改为例如“媒措Moving · 账户 796A · 2026-08-14 激活”，并按当前 Activity 权益自动选中精确账户；不能让用户凭同名选项猜测。

## 审计边界

本任务只形成诊断和纠偏建议，没有执行充值、预算回退、账户合并、Key 停用、钱包刷新或付费模型请求。是否执行生产纠偏需另行授权，并先确认真实账户映射及已用 / 冻结金额。
