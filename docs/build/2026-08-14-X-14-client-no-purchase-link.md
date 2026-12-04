# X-14 Moving 客户端去购买跳转验证

## 已完成的客户端边界

- 激活页删除“购买软件”按钮和引导文案，只保留激活码输入、校验、设备码与授权刷新。
- renderer 不再暴露或调用 `openLicensePurchase`。
- preload 不再导出购买 bridge，主进程不再注册 `license:purchase`，也不再构造 Growth 商店 fallback。
- `API-015/016` 仅供独立购买官网使用；Moving Electron 客户端不保存或推断官网购买状态。

## 验证证据

- `node scripts/patch-moving-renderer.cjs` 连续执行前后 renderer SHA-256 均为
  `31edc7c97949db4aff65b4e64ae154933d40a9b45b7e931ebec254a00f550baa`，补丁可重复执行且不漂移。
- `npm test`：68/68 通过，含客户端无购买外链、激活输入、Growth 权益和品牌回归。
- `npm run release:prepare`：成功生成 v1.0.0 受保护发布目录。
- `npm run release:verify`：秘密扫描与发布结构验证通过。
- 本地真实页面 `?license=gate` 走查：购买文案计数 0、外链计数 0；输入
  `TEST-MOVING-ACTIVATION` 后激活按钮可用，说明去外链没有破坏输入和提交路径。

## 跨项目并行状态

- `https://buy.aitongban.cloud/creatoros/` 与 `https://buy.aitongban.cloud/moving/` 已形成独立生产路由；
  未知路径和错误配置按 404 关闭，不再通过 SPA fallback 串到 CreatorOS。
- CreatorOS 真实购买意向已通过；Moving 页面当前只展示独立品牌受控空态，不伪造价格、购买、兑换或下载成功。
- Growth 仍需交付 Moving 的 `API-015/016`、published profile、正式 SKU/价格、链动 URL、购买码与正式激活码批次、
  产品专属 cookie、跨产品拒绝测试和稳定公开下载 URL。

X-14 保持进行中；只有上述 Growth 数据与官网真实端到端回读齐备后，才可完成跨项目商业链路验收。
