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
- 发现 `/Applications/媒措Moving.app` 仍是未包含 `app-menu.cjs` 的旧包后，先将旧 app 可恢复地
  移入 `~/.Trash/媒措Moving-before-paste-fix-20260814.app`，再安装新包并通过 `codesign
  --verify --deep --strict`。真实激活框使用无效探针 `MOVING-PASTE-SMOKE-20260814` 执行
  `Command+V`，随后 `Command+A/Command+C` 回读逐字一致；探针已清空，未触发激活请求。
- 用户在新安装包中重新复制文本激活码后复测确认“已经可以了”。此前一次失败时系统剪贴板不含
  文本类型；最终不增加全局快捷键拦截，以免破坏聊天框的图片或文件粘贴。

## 购买入口边界

现网 `https://buy.aitongban.cloud/` 是 CreatorOS 专属购买站，页面商品和零售接口均为
CreatorOS；其 `/moving` 当前仍回落到相同页面。Moving 合同要求 `storeSlug=moving` 且购买码、
正式激活码和订单与 CreatorOS 严格隔离，因此本修复没有把 Moving 按钮指向 CreatorOS 商品。
Moving 独立官方购买站及客户端可信入口另由 `X-14-MOVING-PUBLIC-STORE` 跟踪。
