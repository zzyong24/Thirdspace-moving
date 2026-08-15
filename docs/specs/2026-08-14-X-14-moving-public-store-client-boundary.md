# X-14 Moving 独立购买官网与客户端边界

## 状态与确认

- 状态：用户已确认，待实现与跨项目验收。
- 确认日期：2026-08-14。
- 协作边界：购买官网由既有 Thirdspace-moonlit“规划 Creator OS 官方购买站”任务实现；
  Thirdspace-moving 只负责客户端侧去购买跳转。

## 不可变规则

1. 媒措Moving 客户端只提供激活码输入、验证、设备码和授权刷新，不提供“购买软件”按钮、
   购买文案、购买 URL、购买 IPC 或任何打开购买官网的行为。
2. `buy.aitongban.cloud` 作为独立购买官网体系，同时承载 CreatorOS 与媒措Moving 两个产品；
   两个产品必须有不同且可直接分享的稳定 URL，`/moving` 不得回落到 CreatorOS。
3. 两个产品的品牌、商品/SKU、价格、购买码、正式激活码、下载地址、推荐人归因、cookie namespace
   和 Growth `SoftwareProductProfile/storeSlug` 必须隔离，禁止跨产品兑换或串发码。
4. 官网可以调用 Growth `API-015/016` 完成购买意向与购买码兑换；Moving Electron 客户端不是这些
   API 的消费者，也不持有官网购买状态。
5. 本任务不修改 GitHub 双端打包工作流，不把未部署的官网 URL 写入客户端，不伪造支付、发码或
   部署成功。

## 客户端变更范围

- 激活页删除“购买软件”按钮及“通过购买软件取得授权”文案。
- 删除 renderer 可调用的 `openLicensePurchase` bridge。
- 删除主进程 `license:purchase` IPC handler 和 Growth/官网 fallback。
- 保留 Activity 激活、刷新、清理、设备码与 Growth entitlement bootstrap。

## 验收

- `TEST-X14-CLIENT-01`：renderer 不含“购买软件”，激活码输入、粘贴、Enter/按钮提交保持可用。
- `TEST-X14-CLIENT-02`：preload 不暴露 `openLicensePurchase`，main 不注册 `license:purchase`，点击或
  页面脚本无法触发购买外链。
- `TEST-X14-CLIENT-03`：现有授权、品牌、菜单、Growth 权益与 release verify 测试全部通过。
- `TEST-X14-WEB-01`：官网会话交付 CreatorOS 与 Moving 两个真实 URL，桌面/手机均通过，错误路由
  不串产品；购买、兑换、下载链路由该会话保留部署与真实回读证据。

## 完成条件

客户端去跳转改动可作为 X-14 的独立提交先合入；X-14 只有在官网会话同时交付两个生产 URL 和
产品隔离验收后才能标记完成。
