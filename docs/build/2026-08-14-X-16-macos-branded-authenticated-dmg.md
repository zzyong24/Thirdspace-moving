# X-16 macOS 品牌化认证 DMG

## 已完成

- 从原品牌源确定性移除不透明白色四角及旧白色抗锯齿边，不使用生成模型重画标志。
- 同一源生成 1024 PNG、完整 ICNS 和六档 ICO；四角 alpha=0、中心 alpha=255 的自动测试通过。
- 新增 Moving 自有 820×500、72 DPI DMG 背景，真实 Finder 窗口固定 820×500，包含应用到
  `/Applications` 的唯一拖拽动作、Moving 品牌文案和 01/02/03 安装说明。
- CI 保留独立 ad-hoc 测试配置；正式本机构建自动选择 Developer ID，不把测试签名冒充正式签名。
- 新增认证打包脚本，强制要求 Keychain notary profile，并依次执行 Developer ID 校验、
  `notarytool submit --wait`、Accepted 回读、staple、Gatekeeper 和 DMG 安装态冒烟。
- 兼容 electron-builder 26 的证书名称格式，并在提交 Apple 前单独签名 DMG 容器，避免 App 已签名但
  外层 DMG 被 Gatekeeper 判定为 `no usable signature`。

## 当前构建证据

- 67/67 单测通过；release staging、秘密扫描、版本和 DMG 安装态启动通过。
- Developer ID：`Developer ID Application: zhu zyong (2K9D3QH3YJ)`。
- `TeamIdentifier=2K9D3QH3YJ`，可信时间戳存在；证书有效期至 2031-08-01。
- 最终 DMG：`src-0811/release/Meicuo-Moving-1.0.0-mac-arm64.dmg`（278,883,345 bytes）。
- SHA-256：`1dc31912d0ea744a8c17bd656270e629eb8e6c9f5890a443f0b49fd59acdbeb6`。
- Apple 公证提交：`a7ace56a-67be-42ff-9004-084be3fa037c`，状态 `Accepted`。
- `stapler staple` 与 `stapler validate` 均通过；Gatekeeper 返回 `accepted`、
  `source=Notarized Developer ID`。
- DMG 挂载后的 App 深度签名通过，安装态冒烟 `MOVING_PACKAGE_SMOKE_V1` 8/8 通过。
- Finder 实装预览：`docs/build/evidence/moving-branded-dmg-preview-2026-08-14.png`。

## 凭据与复现边界

本机 `moving-notary` Keychain profile 已验证可用；后续可使用
`MOVING_NOTARY_KEYCHAIN_PROFILE=moving-notary npm run package:mac:authenticated` 复现同一认证链。
Apple App 专用密码仅保存在 macOS Keychain，不进入聊天、仓库、命令行参数、构建日志或 DMG。
GitHub Actions 当前仍未配置 Apple 公证凭据，因此本次认证完成的是本机正式交付包；若要让 CI
也自动公证，须另行以 GitHub Actions Secrets 配置 Apple 公证身份。
