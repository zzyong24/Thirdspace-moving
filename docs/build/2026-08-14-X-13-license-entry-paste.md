# X-13 激活页粘贴修复

## 根因

主进程通过 `Menu.setApplicationMenu(null)` 删除了整个 Electron 应用菜单。macOS 的
`Command+V`、复制、剪切和全选由原生编辑菜单角色提供，因此激活码输入框虽然是正常可编辑
输入框，系统粘贴快捷键仍会失效。

## 修复

- macOS 安装最小原生应用菜单，恢复 `undo/redo/cut/copy/paste/selectAll`。
- 菜单不包含 `reload`、`forceReload` 或 `toggleDevTools`，不重新引入误刷新生成任务或打开
  调试面板的快捷键。
- Windows 继续隐藏应用菜单，保留原有外观和 Chromium 输入框快捷键行为。

## 验证

- `npm test`：64/64 通过；新增测试验证粘贴角色存在且刷新/DevTools 角色不存在。
- `npm run release:prepare && npm run release:verify`：发布暂存、混淆和秘密扫描通过，版本
  `1.0.0`。
- `npm run package:mac`：成功生成 `Meicuo-Moving-1.0.0-mac-arm64.dmg`。
- `bash scripts/smoke-macos-dmg.sh release/Meicuo-Moving-1.0.0-mac-arm64.dmg`：DMG 只读挂载、
  app 签名结构校验和安装态 `MOVING_PACKAGE_SMOKE_V1` 回执通过。

## 购买入口边界

现网 `https://buy.aitongban.cloud/` 是 CreatorOS 专属购买站，页面商品和零售接口均为
CreatorOS；其 `/moving` 当前仍回落到相同页面。Moving 合同要求 `storeSlug=moving` 且购买码、
正式激活码和订单与 CreatorOS 严格隔离，因此本修复没有把 Moving 按钮指向 CreatorOS 商品。
Moving 独立官方购买站及客户端可信入口另由 `X-14-MOVING-PUBLIC-STORE` 跟踪。
