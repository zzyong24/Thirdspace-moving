# X-21 旧品牌、原生图标与 GitHub 公证包执行记录

日期：2026-08-15  
任务：`X-21-BRAND-ICON-NOTARIZED-CI`

## 修复结论

- 客户可见的 Electron、engine、skills 与 renderer 发布内容已清除“小梵梦工厂”“小梵”“梦工厂”；首页全能入口显示为“媒措Moving全能路由”。
- 发布验证新增递归旧品牌门禁；以后任一客户文本重新出现旧中文品牌都会直接阻断发布。
- 图标不再对旧白底源图只做内缩遮罩。构建脚本现在重建铺满原生画布边缘的紫色圆角底板，并只提取白色 M 标记，避免 macOS 把它识别为缩在灰色系统底板里的 legacy glyph。
- `icon.png`、`icon.icns`、`icon.ico` 已从同一修复逻辑重建；打包态 `Contents/Resources/icon.icns` 与仓库品牌 ICNS 的 SHA-256 完全一致。
- GitHub macOS job 已取消 `ad-hoc-test` 路径，改为一次性钥匙串导入 Developer ID、Apple 公证、staple、Gatekeeper、DMG 挂载启动和认证 attestation。缺任一正式凭据直接失败，不再上传测试签名包冒充正式包。
- 认证 Secret 不向 pull request 代码开放；正式认证包只在 push/tag 或对精确 ref 的 `workflow_dispatch` 中生成。

## 本机真实认证证据

- Developer ID：`Developer ID Application: zhu zyong (2K9D3QH3YJ)`
- Bundle ID：`cloud.aitongban.moving`
- Apple 公证状态：`Accepted`
- Apple 公证请求：`76bd13ba-b35e-4f16-a898-f29df0aaa69c`
- staple：通过
- Gatekeeper：`accepted` / `source=Notarized Developer ID`
- DMG 内安装态冒烟：`MOVING_PACKAGE_SMOKE_V1`，8/8 runtime checks 通过
- 全量单测：76/76 通过
- release secret scan：通过
- release verify：通过

## GitHub 正式认证回执

Moving 仓库已配置以下公开变量：

- `APPLE_TEAM_ID=2K9D3QH3YJ`
- `APPLE_SIGNING_IDENTITY=Developer ID Application: zhu zyong (2K9D3QH3YJ)`

Moving 仓库已配置以下 Secret；这里只记录名称，不记录值：

- `APPLE_CERTIFICATE_P12_B64`
- `APPLE_CERTIFICATE_PASSWORD`
- `APPLE_ID`
- `APPLE_APP_PASSWORD`

GitHub Actions `desktop-package` 已对精确分支执行一次 `workflow_dispatch`：

- 运行：[31898226742](https://github.com/zzyong24/Thirdspace-moving/actions/runs/31898226742)
- Git commit：`9c0c926eef916698e1a37c1401ed051033a6f0ae`
- 总结论：`success`
- macOS job：`macOS arm64 Developer ID, notarize and launch`，`success`（7m17s）
- Windows job：`Windows x64 package, install and launch`，`success`（6m6s）
- macOS 日志：导入 1 个签名身份，Apple 公证凭据验证成功；DMG 签名通过，staple/validate 通过，Gatekeeper 为 `accepted` / `source=Notarized Developer ID`，DMG 挂载启动和 8/8 runtime checks 通过
- Windows 日志：NSIS 构建、未安装态启动、真实安装启动、卸载和 attestation 均通过

上传产物：

- `moving-v1.0.0-macos-arm64-9c0c926eef916698e1a37c1401ed051033a6f0ae`，314,783,320 bytes，包含公证 DMG、`macos-notarization.json`、构建日志与认证 attestation
- `moving-v1.0.0-windows-x64-9c0c926eef916698e1a37c1401ed051033a6f0ae`，248,962,168 bytes，包含 NSIS 安装器与如实标注签名状态的 attestation

本次 GitHub 认证结果与本机 X-16 的 Apple Accepted 结果一致；X-21 正式完成。GitHub 的 Node.js 20 迁移提示来自 `actions/checkout@v4`、`actions/setup-node@v4` 和 `actions/upload-artifact@v4` 的运行时兼容警告，不影响本次双端产物与认证结论。
