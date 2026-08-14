# X-09 Growth 额度入口产品身份与不足提示诊断

日期：2026-08-14（America/Los_Angeles）

## 结论

1. Growth 页面显示 CreatorOS 不是 Moving 的 Activity/Growth 产品身份串错，而是额度门户仍有前后端写死文案与返回值：
   - `frontend/src/app/portal/aiCredits.jsx` 的连接标题、错误文案、账户页标题和空状态均直接写死 `CreatorOS`。
   - `server/application/ai_credit_service.py` 的 `read_link_session()` 与 `_account_payload()` 直接返回 `productName: "CreatorOS"`。
   - Moving 的签名 bundle 实际仍为 `projectKey=moving`、`clientId=moving.desktop`、品牌 `媒措Moving`，所以这是 Growth 门户泛化缺口，不是底层权益串号。
2. 截图中的“请换一个客户账号”是当前角色隔离按设计生效：当前 Growth 登录态为合作伙伴或官方账号，额度钱包只允许 `ai_credit_user` 客户身份认领。页面品牌应改为媒措Moving，但不能取消这个身份隔离。
3. `157,485 AI额度` 不代表足够完成当前请求：按现行 `50,000 units/CNY` 折算仅为 `3.1497 CNY`。失败请求恢复了历史线程 `019f7bd3-2e88-7e41-859c-8e0300282f2e`，最后一次成功记录已有 `100,773` input tokens；改走 GPT-5.6 Terra 后需重新携带大段上下文，OmniHi 在开始生成前返回 402。
4. Growth 当前可用额度投影还有一个独立缺口：供应商已经返回 `confirmed_budget_frozen` 与 `confirmed_budget_remaining`，但门户 `_account_payload()` 和 Moving `_managed_credential_response()` 都用 `wallet_total - used - ASR` 重新计算，没有减去供应商冻结额，也没有采用已确认的 provider remaining。因此 `157,485` 可能高于真正可立即消费的额度。
5. 本次没有再次调用模型、充值、兑换或修改账户。当前失败发生在模型开始生成前，未观察到新的成功用量记录；Codex 对同一 402 做了 5 次传输层重试。

## 修复边界

- 产品身份：从 link session 所属 `ManagedModelCredential.project_key` 解析产品显示名，Growth 前端只消费服务端 `productName/clientName`，不得再以 CreatorOS 作为默认文案；CreatorOS 既有账户仍保持原名。
- 钱包投影：以 provider 已确认 `budget_remaining` 为 OmniHi 可消费余额，并与 Growth ASR reserve/commit 做一次明确、守恒的单位换算；冻结额必须在总览与 Moving 投影中同时可见或扣除。
- 请求体验：历史长会话在发送前提示上下文规模与余额不足风险，提供“新建精简会话继续”，不能等供应商 402 后才提示充值。
- 权限：继续保持客户、合作伙伴、官方账号隔离，不用品牌修复绕过 `ai_credit_user` 权限门。

## 直接证据

- Moving 本地签名缓存：`projectKey=moving`、`clientId=moving.desktop`、`brandName=媒措Moving`、`availableUnits=157485`。
- Growth 契约 `API-008` 已明确标记须去除 `ai_credit_service.py:975-978` CreatorOS 硬编码。
- Growth 服务当前在 `read_link_session()` 和 `_account_payload()` 返回固定 `CreatorOS`。
- Growth 门户当前在连接页和账户页多处固定显示 `CreatorOS`。
- 历史会话最后成功 token 记录：`input_tokens=100773`、`cached_input_tokens=99829`、`model_context_window=258400`。
