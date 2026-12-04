# X-19 模型渠道目录修复后双端流水线

日期：2026-08-15

## 发布范围

- 分支：`codex/moving-v1-dual-platform`
- PR：`#1 媒措Moving v1.0 双端打包与安全发行`
- 功能提交：`077cafd fix: enforce signed channel model catalog`
- 首轮发布 head：`1658b8b4383b4b76e4d34c7e5c01ece4583d0639`
- PR 构建 merge SHA / artifact 后缀：`31bdbde692668e214c7b6468a5fdb035f7a52d45`
- 发布目标：verify、macOS arm64 DMG、Windows x64 NSIS、双端安装态启动冒烟与 artifacts。
- 历史未跟踪压缩包、审查记录和本机证据不进入本次提交。

## 运行回执

### Verify

- Run：`31893312778`
- URL：`https://github.com/zzyong24/Thirdspace-moving/actions/runs/31893312778`
- Job：`95032716600`，39 秒，`success`。
- 锁定依赖安装、75 项产品测试、protected release staging、release secret scan、v1.0.0 release verify 与主进程语法检查全部通过。

### macOS arm64

- Run：`31893312781`
- Job：`95032716723`，1 分 38 秒，`success`。
- arm64 runtime 准备、DMG 构建、应用签名一致性、运行时/版本检查、DMG 挂载启动、构建声明和 artifact 上传全部通过。
- Artifact：`moving-v1.0.0-macos-arm64-31bdbde692668e214c7b6468a5fdb035f7a52d45`
- Artifact ID：`9249133544`，`317403575` bytes，保留至 `2026-08-29T15:40:30Z`。
- Artifact ZIP SHA-256：`099618fc25272af54904d6958a70932c648a967b94ff061087185e5284ad5946`。
- 流水线声明为 `ad-hoc-test`；这不是 Developer ID 正式签名与 Apple 公证包。

### Windows x64

- Run：`31893312781`
- Job：`95032716781`，5 分 23 秒，`success`。
- x64 runtime 准备、NSIS 构建、未安装态启动、真实安装、安装态启动、卸载、构建声明和 artifact 上传全部通过。
- Artifact：`moving-v1.0.0-windows-x64-31bdbde692668e214c7b6468a5fdb035f7a52d45`
- Artifact ID：`9249179317`，`250036369` bytes，保留至 `2026-08-29T15:44:14Z`。
- Artifact ZIP SHA-256：`fef80c4cc9011b1e46b7425bff64dee39631b26915ec2d11d9d81b4490ad6de6`。
- 流水线声明为 `unsigned-test`；这不是正式 Windows 代码签名包。

## 非阻塞提醒

GitHub 对 `actions/checkout@v4`、`actions/setup-node@v4` 与 `actions/upload-artifact@v4` 给出 Node.js 20 弃用提醒，并已强制使用 Node.js 24 运行。本次所有步骤成功，该提醒不影响本轮产物。
