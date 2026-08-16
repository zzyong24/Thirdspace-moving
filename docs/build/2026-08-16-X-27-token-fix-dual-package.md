# X-27 Token 修复双端安装包发布回执

- Task：`X-27-TOKEN-FIX-DUAL-PACKAGE`
- 发布代码 SHA：`1b2ba23ed7e0d8da3e06ef9fec9c12b3cc360680`
- GitHub 分支：`codex/moving-v1-dual-platform`
- PR：[#1](https://github.com/zzyong24/Thirdspace-moving/pull/1)

## 校验

- Verify：[run 31945530894](https://github.com/zzyong24/Thirdspace-moving/actions/runs/31945530894)，`success`。
- 双端正式打包：[run 31945533496](https://github.com/zzyong24/Thirdspace-moving/actions/runs/31945533496)，`success`。

## macOS arm64

- Developer ID 凭证导入：通过。
- 应用签名、Apple 公证、DMG staple：通过。
- Gatekeeper、运行时、DMG 挂载与安装态启动：通过。
- Artifact：`moving-v1.0.0-macos-arm64-1b2ba23ed7e0d8da3e06ef9fec9c12b3cc360680`
- GitHub 压缩 artifact 大小：`314,812,224 bytes`。

## Windows x64

- NSIS 安装器构建：通过。
- 解包应用启动：通过。
- 真实安装、启动、卸载：通过。
- 构建证明与 artifact 上传：通过。
- Artifact：`moving-v1.0.0-windows-x64-1b2ba23ed7e0d8da3e06ef9fec9c12b3cc360680`
- GitHub 压缩 artifact 大小：`248,966,629 bytes`。

## 说明

- 两端安装包来自同一个发布代码 SHA。
- Windows 构建证明继续如实标记为未做代码签名；macOS 为 Developer ID 签名、公证并装订的正式包。
- Actions 的 Node 20 弃用提示来自 `actions/checkout@v4`、`actions/setup-node@v4` 与 `actions/upload-artifact@v4` 的运行时迁移提示，不影响本次构建结论。
- 本次没有把本地未跟踪压缩包、截图或历史审查资料提交到 GitHub。
