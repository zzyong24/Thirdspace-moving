# X-15 macOS 钥匙串授权弹窗诊断

## 结论

激活时出现的是 macOS 登录钥匙串授权弹窗，不是软件 API Key、激活码或新的付费要求。
Electron `safeStorage` 使用登录钥匙串中的 `媒措Moving Safe Storage`（账户
`媒措Moving Key`）保护本地激活码和 Growth 下发的受管模型凭证。

## 现场证据

- `security find-generic-password` 只读回读到该条目位于
  `~/Library/Keychains/login.keychain-db`；未读取或输出秘密值。
- 当前 `/Applications/媒措Moving.app` 的标识为 `cloud.aitongban.moving`，但签名为
  `adhoc`、`TeamIdentifier=not set`。
- 当前源码在 `license-service.cjs` 使用 `safeStorage.encryptString/decryptString` 保存激活码，
  `managed-credential-store.cjs` 使用相同系统能力加密受管模型 token。

## 为什么重新出现

本地测试包采用临时 ad-hoc 签名，并在粘贴修复后重新安装。macOS 无法把变化后的临时签名稳定
识别为此前获准访问该钥匙串条目的同一开发者发行物，因此重新要求用户授权。

## 用户操作与正式修复

- 若信任当前本地测试包，可输入本机“登录”钥匙串密码并选择“始终允许”；选择“拒绝”会导致
  激活码或受管凭证无法安全保存/读取。
- 不应为消除弹窗而改成明文保存秘密。
- 正式发行应使用稳定的 Apple Developer ID 签名、公证和相同 bundle identifier；这样升级包
  才有稳定代码身份，避免每次本地临时重签后重复询问。
