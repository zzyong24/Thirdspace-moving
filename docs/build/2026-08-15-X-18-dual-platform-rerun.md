# X-18 v1.0 双端流水线重跑

## 触发范围

- 分支：`codex/moving-v1-dual-platform`
- PR：`#1 媒措Moving v1.0 双端打包与安全发行`
- Head commit：`fab3cd6c4e533dda71e501261a2cec94b6cf2f49`
- PR merge commit / artifact suffix：`22d4d9254326433d5232ad174058252f7b10fb57`
- 触发方式：推送当前分支后由 `pull_request` 自动触发。

## 验证流水线

- Run：`31877313758`
- URL：`https://github.com/zzyong24/Thirdspace-moving/actions/runs/31877313758`
- 结果：`success`。
- 产品测试、protected release staging、release verify 与主进程语法检查全部通过。

## 双端打包流水线

- Run：`31877313853`
- URL：`https://github.com/zzyong24/Thirdspace-moving/actions/runs/31877313853`
- 总结果：`success`。

### macOS arm64

- Job：`94994856791`，2 分 16 秒，`success`。
- DMG 构建、应用签名一致性、运行时/版本检查、DMG 挂载后启动、构建声明和 artifact 上传全部通过。
- Artifact：`moving-v1.0.0-macos-arm64-22d4d9254326433d5232ad174058252f7b10fb57`。
- Artifact ID：`9245102765`，大小 `317389605` bytes，保留至 `2026-08-29T09:35:56Z`。
- Artifact ZIP SHA-256：`e2ba780c8f16250bdc4a98d9c36a1e84f59bf911e13fbb28cbe4a83c5830b80a`。
- 流水线声明为 `ad-hoc-test`，不冒充本机已完成 Apple 公证的正式分发包。

### Windows x64

- Job：`94994856854`，5 分 48 秒，`success`。
- NSIS 安装程序构建、未安装态启动、真实安装、安装态启动、卸载、构建声明和 artifact 上传全部通过。
- Artifact：`moving-v1.0.0-windows-x64-22d4d9254326433d5232ad174058252f7b10fb57`。
- Artifact ID：`9245137704`，大小 `250034210` bytes，保留至 `2026-08-29T09:39:11Z`。
- Artifact ZIP SHA-256：`ce43d08f7c20cfffc7ae4923ea3bd0d538b1af2c1dcfd96a98069a629e9cd442`。
- 流水线声明为 `unsigned-test`，不冒充正式 Windows 代码签名包。

## 非阻塞提醒

GitHub 对 `actions/checkout@v4`、`actions/setup-node@v4` 和 `actions/upload-artifact@v4` 给出 Node.js 20 弃用提醒，并已强制在 Node.js 24 上运行。本次所有步骤仍通过；该提醒应在后续单独升级 Actions 主版本时处理，不影响本次产物。
