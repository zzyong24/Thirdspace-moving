# X-10 媒措Moving v1.0 双端发布工程证据

## 结论

CreatorOS 发布工程已完成考古并沉淀到 ThirdSpace；Moving 的文字 400、版本/图标、受管秘密边界、发布态混淆与完整性、自有更新权威、本地 macOS 安装包均已闭合。GitHub macOS arm64 与 Windows x64 工作流由本任务提交触发，最终双端状态以 Actions 同一 commit 回执为准。

## 文字模型真实回读

- 当前 Growth 签名 connection：`omnihi-main` / `openai_chat`，默认文字模型 `minimax-m3`。
- 只读协议探针：同一受管配置的 Responses 请求返回 400；Chat Completions 返回 200。
- 修复：Electron 主进程内的 127.0.0.1 随机 bearer 协议桥把 Codex Responses 请求/流转换为 Chat Completions；长期受管 token 不交给 Codex 或 renderer。
- 真实客户端冒烟：`thread/start`、`turn/start`、`item/agentMessage/delta`、`turn/completed` 全部出现，最终回复“桥接成功”，没有 `turn/failed`。

## 本地确定性验证

- `npm test`：61/61 通过。
- `npm run release:prepare && npm run release:verify`：10 个关键模块与 renderer 的 staging 保护完成；秘密扫描通过；版本/图标/更新源 Gate 通过。
- Electron main 与 staging engine/Electron 模块语法检查通过。
- 本地 macOS arm64 构建：`Meicuo-Moving-1.0.0-mac-arm64.dmg`。
- Info.plist：`CFBundleIdentifier=cloud.aitongban.moving`、版本 `1.0.0`、`CFBundleIconFile=icon.icns`、名称“媒措Moving”。
- 签名边界：ad-hoc test；`codesign --verify --deep --strict` 通过，但未执行 Developer ID、公证或 stapling。
- 安装态：DMG 只读挂载，从挂载卷运行 `--package-smoke`，得到 `MOVING_PACKAGE_SMOKE_V1`、`ok=true`。
- runtime layout：engine、skills、package、project rules、Codex、Node、FFmpeg、FFprobe 共 8/8 通过。

### GitHub 首轮失败与纠正

- 首轮 Windows x64 完整通过并上传：构建、unpacked 启动、NSIS 安装后启动、卸载、attestation。
- 首轮 macOS 已生成 DMG，但 electron-builder 在 `pull_request` 事件自动跳过了配置中的 ad-hoc 重签；Fuses 修改后的 Electron 链接签名因此不再覆盖 bundle resources，`codesign --verify --deep --strict` 正确失败。
- 纠正：仅在 macOS PR 的 DMG 构建步骤设置 `CSC_FOR_PULL_REQUEST=true`，恢复显式 `identity="-"` 的本地测试签名。该 job 不接收 Developer ID、更新私钥或其他 secret，仍标 `ad-hoc-test`。

## GitHub 最终回执

- PR head：`55796f2a0e87ac1b1caf730061844ff027c65f27`；PR test merge SHA：`103e18cd9154fc69c87944b195efbdc4599db181`。两个平台 artifact 绑定同一 test merge SHA。
- `verify` run `31823556382`：success，39 秒；锁文件安装、61 项测试、保护 staging、秘密扫描、主进程语法全部通过。
- `desktop-package` run `31823556410`：success。
  - Windows x64 job `94842272130`：success，5分04秒；unpacked 启动、NSIS 安装后启动、卸载均通过。
  - macOS arm64 job `94842272193`：success，5分44秒；ad-hoc 重签、`codesign --verify --deep --strict`、unpacked 启动、DMG 只读挂载内启动均通过。
- Windows artifact `9228038182`：`moving-v1.0.0-windows-x64-103e18cd9154fc69c87944b195efbdc4599db181`，249,222,728 bytes。
- macOS artifact `9228056173`：`moving-v1.0.0-macos-arm64-103e18cd9154fc69c87944b195efbdc4599db181`，316,857,907 bytes。
- PR：`https://github.com/zzyong24/Thirdspace-moving/pull/1`。本任务未创建 tag/Release。

## GitHub 验收合同（已执行）

- `verify` 使用 Node 22 + npm lockfile执行产品全量测试和保护 staging，不再运行失效的根项目 pnpm 模板。
- `desktop-package` 在同一 commit 上运行 `macos-14` arm64 和 `windows-2022` x64。
- macOS 上传前验证 `.app`、只读挂载 DMG 和挂载内真启动；attestation 标 `ad-hoc-test`。
- Windows 上传前验证 unpacked App，随后 NSIS 静默安装、安装目录真启动、主动卸载；attestation 标 `unsigned-test`。
- 两端均携带 platform/version/commit/SHA-256/size/保护状态 attestation；未配置平台证书时不宣称正式签名分发。
