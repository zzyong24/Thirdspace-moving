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

## GitHub 配置核对

`Thirdspace-creator` 已有四个 Apple Secret 和两个公开变量；GitHub Secret 为仓库级，不能被 `Thirdspace-moving` 跨仓读取。Moving 已补齐：

- `APPLE_TEAM_ID=2K9D3QH3YJ`
- `APPLE_SIGNING_IDENTITY=Developer ID Application: zhu zyong (2K9D3QH3YJ)`

Moving 正式 Actions 仍需同名复制下列四个 Secret 后才能触发最终双端验收：

- `APPLE_CERTIFICATE_P12_B64`
- `APPLE_CERTIFICATE_PASSWORD`
- `APPLE_ID`
- `APPLE_APP_PASSWORD`

这些值不得写入仓库、日志或文档。配置完成后，对本任务提交执行一次 `desktop-package` 的 `workflow_dispatch`，以同一 SHA 的 macOS Accepted 公证回执和 Windows 安装态回执完成看板验收。
