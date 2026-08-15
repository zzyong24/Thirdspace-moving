# X-16 macOS 品牌化认证 DMG

## 已完成

- 从原品牌源确定性移除不透明白色四角及旧白色抗锯齿边，不使用生成模型重画标志。
- 同一源生成 1024 PNG、完整 ICNS 和六档 ICO；四角 alpha=0、中心 alpha=255 的自动测试通过。
- 新增 Moving 自有 820×500、72 DPI DMG 背景，真实 Finder 窗口固定 820×500，包含应用到
  `/Applications` 的唯一拖拽动作、Moving 品牌文案和 01/02/03 安装说明。
- CI 保留独立 ad-hoc 测试配置；正式本机构建自动选择 Developer ID，不把测试签名冒充正式签名。
- 新增认证打包脚本，强制要求 Keychain notary profile，并依次执行 Developer ID 校验、
  `notarytool submit --wait`、Accepted 回读、staple、Gatekeeper 和 DMG 安装态冒烟。

## 当前构建证据

- 67/67 单测通过；release staging、秘密扫描、版本和 DMG 安装态启动通过。
- Developer ID：`Developer ID Application: zhu zyong (2K9D3QH3YJ)`。
- `TeamIdentifier=2K9D3QH3YJ`，可信时间戳存在；证书有效期至 2031-08-01。
- 当前 DMG SHA-256：`adaf472ac9b678419864b6d766cee70b6f25d1a2328601254aa6ccbb9dc27ebe`。
- Finder 实装预览：`docs/build/evidence/moving-branded-dmg-preview-2026-08-14.png`。

## 未完成门禁

当前机器原先没有 `notarytool` Keychain profile，GitHub Actions 也只有更新清单签名私钥，没有
Apple 公证凭据。Gatekeeper 对当前 Developer ID 包明确返回 `Unnotarized Developer ID`，DMG 没有
stapled ticket，因此该文件不得作为最终认证包交付。

已在本机 Terminal 打开 Apple 官方凭据保存命令，profile 固定为 `moving-notary`。用户在 Terminal
中安全输入 Apple ID 与 App 专用密码并验证保存后，使用
`MOVING_NOTARY_KEYCHAIN_PROFILE=moving-notary npm run package:mac:authenticated` 继续。秘密不得进入
聊天、仓库、命令行参数、构建日志或 DMG。
