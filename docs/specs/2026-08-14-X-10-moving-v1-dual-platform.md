# X-10 媒措Moving v1.0 双端发布工程规格

> 状态：用户已确认范围；代码实现前置规格。上游产品锚点：`FR-001`、`FR-004`、`FR-022`、`NFR-002`、`NFR-007`、`HARD-007`、`DEC-026`。

## 1. 用户结果

用户安装并启动的必须是独立的“媒措Moving v1.0”，而不是披着 Moving 界面的 Electron/小梵旧包：

1. 智能体按 Growth 签名模型配置选择正确文字协议，受管 `openai_chat` 不再被强制发往 Responses；失败时只显示安全人话。
2. macOS Dock、应用包、DMG 与 Windows 安装器/快捷方式使用同一套媒措Moving紫色 M 图标。
3. 所有产品版本表面统一为合法 SemVer `1.0.0`；用户文案可简称 `v1.0`。
4. 检查更新只访问媒措Moving自有固定地址，不访问 `fanziai/xiaofan` 上游；下载前校验签名、平台、版本、大小和 SHA-256。
5. 激活码和受管凭据继续由系统安全存储加密；发行代码经保守混淆、ASAR integrity/Fuses 与秘密扫描。不得把 ASAR/混淆宣传成不可破解加密。
6. GitHub 同一 commit 的 macOS Apple Silicon 与 Windows x64 job 均生成可安装包，并在上传 artifact 前完成安装后真启动冒烟。

## 2. 已确认事实

- CreatorOS 以 `apiFormat` 而非 provider/model 名称决定 `anthropic`、`openai_chat`、`openai_responses` adapter。
- Moving `managed-runtime-access.cjs` 已读取 `omnihi-main/openai_chat`，随后却硬写 `wireApi=responses`；`main.cjs` 保存配置时再次强制 Responses，这是截图 400 的本地根因。
- Moving 已有 `safeStorage` 加密的 license 与 managed credential；本任务不重造第二套密钥系统。
- 正式品牌源已存在：`src-0811/build-assets/icon.png`（1024）和 `icon.ico`；缺的是 ICNS 与构建引用。
- 旧更新源为 `https://api.fanziai.com/xiaofan-updates/latest.json`，且缓存/安装器命名带 Xiaofan。
- 当前 `runtime/` 只是开发机绝对路径符号链接，不能作为安装包资源。
- GitHub 仓当前无 Actions secrets/variables；因此双端构建/安装冒烟可先闭合，平台正式签名状态必须按真实凭据单独判定。

## 3. 实现合同

### 3.1 文字协议

- `resolveManagedRuntimeAccess` 从已验签 projection 选择文字 connection 与 model option，并把 `apiFormat` 映射为明确上游协议；`openai_chat` 保留签名默认文字模型，`openai_responses` 只允许 Responses-capable model。
- 当前 Codex 0.144.5 只接受 Responses wire。上游为 `openai_chat` 时，Electron 主进程启动仅监听 `127.0.0.1` 的 Responses→Chat 流式桥：每次进程随机 bearer、拒绝浏览器 Origin、限制 body、客户端中断即取消上游。Growth 长期 token 只留主进程内存，Codex 子进程只得到本机随机 token。
- 上游为 `openai_responses` 时直连；不支持的 `apiFormat` fail closed。桥接失败不得回退旧账号、未签名端点或重复付费提交。
- 配置保存不得覆盖受管协议权威；开发兼容配置仍需白名单验证。
- 原始网关 JSON、provider、serviceId、完整响应正文不进入 renderer 错误卡。

### 3.2 产品身份、版本与图标

- `appId=cloud.aitongban.moving`、`productName=媒措Moving`、`executableName=MeicuoMoving`、`version=1.0.0`。
- 生成并提交 `icon.icns`；PNG/ICNS/ICO 均从同一品牌源派生并做像素/格式 Gate。
- macOS `BrowserWindow`、bundle 与 DMG，Windows executable、NSIS 与快捷方式均引用该资产。
- 版本一致性脚本读取 package、构建配置、更新 manifest 与 artifact 名；任一不一致失败。

### 3.3 机密与代码保护

- license/managed credential 继续使用 Electron `safeStorage`；系统安全存储不可用时 fail closed，不写明文。
- release staging 从受控源码复制，不修改开发源；授权、权益、受管凭证、协议桥、更新与计费关键模块以保守 preset 混淆，动态主入口按显式 allowlist 排除并记录原因。
- renderer 当前已是压缩 bundle；在 staging 内仅做不启用 control-flow/dead-code 的保守 string-array/identifier 变换，并以打包态启动约束兼容性。
- `asar=true`，启用 cookie encryption、ASAR integrity、only-load-from-ASAR，关闭 Node CLI inspect、`NODE_OPTIONS` 注入与 Electron `runAsNode`。Moving 的脚本执行由独立打包 Node runtime 承担，不依赖 Electron run-as-node。
- 构建前后运行秘密扫描；匹配真实 token、激活码、私钥或票据时失败。示例、测试公钥和安全字段名须以规则明确区分。
- 产出机器可读 `release-attestation.json`，记录版本、commit、platform、arch、混淆文件数/排除项、ASAR/Fuses、秘密扫描、签名/公证状态；未发生的状态为 false/`not-configured`。

### 3.4 运行时闭包

- CI 在目标 runner 上准备 Codex、Node、FFmpeg、FFprobe 的真实平台二进制，禁止提交本机绝对符号链接。
- Codex 固定到锁定版本并执行 `codex --version`；Node/FFmpeg/FFprobe 同样执行版本探针。
- extraResources 放入 `resources/runtime/{codex,node,bin}`；engine/skills 置于 `app.asar.unpacked`，与现有 `runtime-paths.cjs` 合同一致。
- 包结构 Gate 拒绝绝对符号链接、缺二进制、错架构或 runtime probe 失败。

### 3.5 自有更新权威

- 默认清单固定为本仓 GitHub Releases：`https://github.com/zzyong24/Thirdspace-moving/releases/latest/download/latest.json`；只允许测试环境以 `MOVING_UPDATE_FEED_URL` 覆盖且仍强制 HTTPS。
- `latest.json` 使用 canonical JSON payload + Ed25519 detached signature，包含 `version/publishedAt/notes/artifacts`；平台项包含 `url/sha256/size/kind`。
- 客户端内嵌更新公钥，只接受 `darwin-arm64` 或 `win32-x64` 当前项；签名、版本、平台、HTTPS、origin allowlist、大小和 hash 任一失败即拒绝。
- 本任务不自动发布 GitHub Release、不更新生产 latest.json；workflow 可生成待发布 manifest/artifacts。正式发布仍需 SHIP 确认。
- 所有发行代码中旧 `api.fanziai.com/xiaofan-updates`、`XiaofanDreamFactory` 更新缓存/安装器名零命中。

### 3.6 GitHub Actions

- 新 workflow 支持 `push main`、`workflow_dispatch` 与版本 tag；双端固定为 `macos-14/arm64`、`windows-2022/x64`。
- 每个 job 顺序固定：干净安装 → 单测/语法/版本/秘密 Gate → 准备 runtime → staging 混淆 → package → 包结构 Gate → 安装态启动 → attestation → 上传。
- macOS 测试边界：无证书时生成明确 `ad-hoc-test` DMG，DMG 只读挂载后从挂载卷真启动并取得结构化 smoke 回执；有 Developer ID/公证凭据时必须签名、公证、staple、Gatekeeper 全通过，否则失败。
- Windows：NSIS 静默安装到临时目录，启动并等待 renderer ready，随后调用卸载器；无 Authenticode 时 attestation 标 `not-configured`，不得写 signed=true。
- 两端安装文件名包含 `1.0.0`、平台和架构，Actions artifact 集合与 attestation 绑定完整 commit SHA。只有安装/启动 Gate 通过才上传。
- 现有 `verify.yml` 必须改为本项目真实 npm 命令，不能继续运行不存在的 pnpm 根项目流程。

## 4. 测试合同

### 聚焦测试

- `managed-runtime-access`：Chat 保持 Chat、Responses 保持 Responses、无兼容模型 fail closed、不得按模型名静默改协议。
- `codex-error-presentation`：400/upstream 原始 JSON 收敛为安全人话。
- `update-service`：签名、平台、版本、origin、大小、SHA 正反例；旧源零命中。
- build scripts：版本一致、runtime 错架构/符号链接、混淆排除、秘密扫描、attestation 诚实状态。

### 本地发行验证

- 全量 `node --test test/*.test.mjs`。
- Electron/engine 语法检查。
- macOS 本机至少构建 arm64 `.app/.dmg`，验证 Info.plist 图标/版本/appId、ASAR/Fuses、runtime probe 与真启动。

### GitHub 真实验收

- 同一 SHA 的 macOS/Windows jobs 均为 success。
- mac artifact 含 DMG + attestation；Windows artifact 含 NSIS setup + attestation。
- 日志证明安装后真启动而非仅进程存在；Windows 还需主动卸载成功。
- 若仓库仍无签名凭据，最终结论只能是“双端测试安装包工作流通过，正式平台签名未配置”。

## 5. 非目标与停止点

- 不切换 Electron/Tauri，不重写 renderer，不扩大五类功能。
- 不复制 CreatorOS 私钥、证书或专有 Tauri/Rust 代码；只复用工程原则。
- 不把混淆当 DRM，不承诺防专业逆向。
- 不创建 tag/Release、不分发给真实用户、不更新生产更新清单，除非用户在 SHIP 确认点再次授权。
- 真实文字对话会消耗测试额度；只在本地路由与错误面验证通过后执行一次最小回读。

## 6. 验收

- `AC-X10-01`：当前测试账号真实文字会话成功；400 根因回归覆盖，原始上游 JSON 不显示。
- `AC-X10-02`：开发态和打包态均显示媒措Moving图标，所有版本表面为 `1.0.0`。
- `AC-X10-03`：安装包秘密扫描、混淆、ASAR/Fuses、runtime layout 机器可读 Gate 通过。
- `AC-X10-04`：客户端只认自有签名更新清单，旧上游更新标识零命中。
- `AC-X10-05`：GitHub 同一 SHA 双端 workflow 成功，安装后真启动通过并上传两个安装 artifacts；签名/公证/AuthentiCode 状态与真实回执一致。
