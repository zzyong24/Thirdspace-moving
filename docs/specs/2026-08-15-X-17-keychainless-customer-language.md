# X-17 启动无钥匙串与用户语言收口

## 状态与确认

- 状态：用户已确认，待规格审查后实现。
- 确认日期：2026-08-15。
- 任务：`X-17-KEYCHAINLESS-CUSTOMER-LANGUAGE`。
- 上游：`NFR-002`、`PAGE-001`、`PAGE-004`、`DEC-027`。
- 本规格是 X-10 中“license/managed credential 使用 Electron safeStorage”的后续安全与体验修订；同时修订 `SERVICE_CONTRACT.md` §7 中 `secure credential` 的客户端实现选择，服务端权威和 API 合同不变；
  对本任务范围，以本规格的更晚确认结论为准。

## 用户结果

1. 打开媒措Moving、刷新授权、进入创作或调用模型时，不出现 macOS 钥匙串或 Windows 凭据管理器授权弹窗。
2. 用户只接触“软件授权、会员、有效期、AI额度、额度中心、自动配置”等产品词汇；界面不解释内部系统之间如何交换数据。
3. 激活码和模型运行凭据不以明文写入磁盘、renderer、项目文件、日志、诊断包或导出物。

## 存储与运行边界

### 激活信息

- 激活成功后，完整激活码由 Electron 主进程使用 Node `crypto` 的 AES-256-GCM 加密后写入授权状态文件。
- 加密上下文固定绑定 `productKey + projectKey + deviceId + schemaVersion`；密钥由本机稳定设备材料与应用固定上下文经
  `scrypt` 派生，不单独落盘。密文被复制到另一设备、另一产品或被篡改时必须解密失败并要求重新激活。
- 状态文件与备份在支持权限位的平台写为 `0600`；原子替换后再次校正权限。完整激活码不得进入 public state、IPC、日志或错误文案。
- 该方案避免系统钥匙串交互并阻止磁盘直接读取明文，但不宣称能抵御已经控制同一系统账户和应用代码的攻击者；这是已确认的
  本地桌面威胁边界，不以“不可破解”宣传。

### 模型运行凭据

- 平台下发的模型运行凭据仅保存于 Electron 主进程内存；进程退出即消失，不写 JSON、数据库、钥匙串或项目文件。
- 新进程需要时通过当前有效授权重新取得；取得失败时显示用户可理解的联网/刷新动作，不退回旧凭据，不要求用户输入“密钥”。
- renderer 只能获得模型名称、能力和可用状态；不得获得 token、前缀或内部服务标识。

### 旧版本迁移

- 启动时不得自动读取、解密或删除旧版 `safeStorage`/Keychain/DPAPI 数据，因此升级过程本身不会触发系统授权弹窗。
- 发现只有旧 `encryptedCode` 而没有新 `sealedCode` 时，客户端进入“需要重新激活”状态，文案说明“软件授权需要重新确认”；
  用户重新输入原激活码成功后写入新格式并从当前状态文件删除旧 ciphertext。
- 不主动清理系统钥匙串中的历史条目；清理必须由独立、显式、可恢复的运维动作完成。

## 用户语言规则

### 可用词汇

- 软件授权、激活码、当前设备、会员、有效期、长期有效、AI额度、额度中心、模型、自动配置、刷新授权、参考编号。

### 禁止出现在客户界面的词汇

- `Activity`、`Growth`、`OmniHi`、`API Key`、`provider`、`token`、`credential`、`client-config-ticket`、
  “受管凭据”“签名下发”“内部中转”“期限以 Activity 为准”。
- 上述词汇可以留在代码标识、开发文档和经过脱敏的内部日志字段中，但不得进入按钮、标题、说明、toast、错误、空态或帮助文案。

### 固定替换口径

| 旧表达 | 新表达 |
| --- | --- |
| Activity 授权 · Growth 会员与 AI 额度 | 软件授权 · 会员与 AI 额度 |
| 期限以 Activity 为准 | 有效期正在同步 |
| 以 Growth 页面为准 | 以额度中心显示为准 |
| 由 Growth 签名下发，无需输入 API Key | 由软件自动配置，无需手动设置 |
| Growth 额度中心 | 额度中心 |
| 受管模型配置尚未就绪 | 当前创作能力尚未准备好 |

## 不改变的边界

- 不改变授权、会员、额度和模型配置的服务端权威，也不新增第二套账户、钱包、计费或激活系统。
- 不把激活码改为明文，不把模型凭据移到 renderer，不新增用户可填写的自备模型密钥。
- 不读取或修改用户现有系统钥匙串条目，不修改 GitHub 打包工作流、购买官网或生产服务。

## 验收

- `TEST-X17-01`：代码与发布 staging 不导入或调用 Electron `safeStorage`；以会抛错的假 `safeStorage` 启动、激活、刷新和取运行凭据仍能完成。
- `TEST-X17-02`：激活状态只包含 `sealedCode`，不含明文或旧 `encryptedCode`；密文篡改、设备变化和产品变化均 fail closed。
- `TEST-X17-03`：模型运行凭据保存后只在当前 store 实例可读，磁盘无新凭据文件；新实例为空，`clear` 后内存不可读。
- `TEST-X17-04`：旧 `encryptedCode` 启动不调用旧解密，公开状态为需要重新激活，用户重新激活后迁移到新格式。
- `TEST-X17-05`：renderer 与主进程所有用户可见文案通过内部术语扫描；永久授权显示“长期有效”，未取得日期时显示“有效期正在同步”。
- `TEST-X17-06`：现有激活、权益 bootstrap、AI额度、文字/图片/视频/ASR 路由和 release verify 回归通过。

## 完成条件

- 聚焦测试先红后绿，全量测试和 release verify 通过。
- 生成的 release staging 不含 `safeStorage` 调用、明文激活码或落盘模型凭据。
- 在临时用户数据目录完成一次真实 Electron 启动冒烟；验证启动未访问旧格式，并看到客户语言的重新激活状态。
- 任务记录更新为完成并提交独立 git commit；不 push、不发布更新清单。

## 客户界面旅程合同

```frontend-journey-contract
{
  "schema": "frontend-journey-contract/v2",
  "task_id": "X-17-KEYCHAINLESS-CUSTOMER-LANGUAGE",
  "copy_guard": { "forbid_internal_ids": true },
  "watched_paths": [
    "src-0811/electron",
    "src-0811/scripts/patch-moving-renderer.cjs",
    "src-0811/scripts/x17-ui-smoke.cjs",
    "src-0811/dist"
  ],
  "required_checks": [
    { "id": "TEST-X17-01", "test_id": "X17-FOCUSED" },
    { "id": "TEST-X17-02", "test_id": "X17-FOCUSED" },
    { "id": "TEST-X17-03", "test_id": "X17-FOCUSED" },
    { "id": "TEST-X17-04", "test_id": "X17-FOCUSED" },
    { "id": "TEST-X17-05", "test_id": "X17-DESKTOP" },
    { "id": "TEST-X17-06", "test_id": "X17-FULL" }
  ],
  "required_conditions": ["loading", "empty", "error", "back", "refresh", "repeat"],
  "viewports": [{"width":1440,"height":900},{"width":1024,"height":700}],
  "coherence_groups": []
}
```
