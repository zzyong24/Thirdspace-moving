# X-09-ENTITLEMENT · Moving 本地实现证据

日期：2026-08-13

范围：仅媒措Moving客户端仓的商业身份、Activity授权、Growth配置与受管模型接入。

结论：**本地切片通过；跨项目父任务未完成。**

## 交付内容

- `src-0811/product-identity.json`：独立 Moving 身份、官方服务源和公开验签材料。
- `src-0811/electron/license-service.cjs`：Activity v3 激活、状态、撤权/到期安全失败和配置短票。
- `src-0811/electron/entitlement-bootstrap.cjs`：`API-028` 主进程 bootstrap、Activity/Growth 签名校验、bundle 身份/版本/过期约束和脱敏 renderer 投影。
- `src-0811/electron/managed-credential-store.cjs`：OmniHi 受管凭据以 Electron `safeStorage` 加密存储，不进入 renderer、项目文件或日志。
- `src-0811/electron/managed-runtime-access.cjs`：官方 Growth 受管凭据优先，旧账号令牌仅为未迁移环境兼容回退。
- `src-0811/electron/main.cjs` / `preload.cjs`：窄 IPC、购买入口、付费提交前权益门和退出授权后的凭据/缓存清除。

## TDD 与自动验证

先红：新增测试在实现文件不存在或旧 `/license/verify` 行为下失败。

后绿：

```text
node --test test/entitlement-bootstrap.test.mjs test/license-service-activity.test.mjs test/managed-credential-store.test.mjs test/managed-runtime-access.test.mjs
10 tests, 10 pass, 0 fail

node --test test/*.test.mjs
31 tests, 31 pass, 0 fail
```

补充检查：全部 `src-0811/electron/*.cjs`、`src-0811/engine/*.mjs`、`src-0811/engine/lib/*.mjs` 语法检查通过，`git diff --check` 通过。

## 真实运行验证

- macOS Apple Silicon，Electron 开发态启动；仅为不扣费界面冒烟使用 `SHOTFUN_SKIP_LICENSE=1 SHOTFUN_SKIP_LOGIN=1`。
- 应用稳定开窗并加载现有三栏、项目/会话、创作流程和画布标签；主动退出后无应用残留进程。
- 截图：`docs/build/evidence/x-09-entitlement-desktop-smoke.png`。
- 本次没有把旧深色品牌界面误报为已完成；品牌浅色化属于后续 `X-09-COMMERCE-UI`。

## 安全负例

- Growth 302/307 跳转拒绝，ticket 只以 Bearer 发送。
- Activity 响应篡改、nonce 不一致、签名/摘要/时间异常拒绝。
- Growth 跨产品、跨客户端、跨渠道、签名错误、版本倒退和硬过期拒绝。
- 缓存仅在签名仍有效时可读，离线状态禁止新增付费任务。
- 托管凭据加密落盘，renderer 投影不包含 ticket、激活码或模型 token。

## 未完成的跨项目回执

以下内容是 `X-09-ENTITLEMENT` 完成条件，不得以本文件替代：

1. Activity v3 正式环境发布与撤权/到期响应回执。
2. Growth 创建并发布 Moving 独立 profile、SKU、channel、`moving.model-config@moving-commerce-runtime-v1` bundle。
3. Growth 钱包去 CreatorOS 硬编码并按当前 entitlement 精确回读余额。
4. staging 完成“购买/激活→短票→签名配置→唯一钱包→进入客户端”的真写真读、并发/重放和跨品牌负例。
