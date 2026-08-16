# 任务看板 · 媒措Moving

> 单一执行真相。原宪法 [PRODUCT_POSITIONING.md](PRODUCT_POSITIONING.md) 已因品牌化与商业闭环方向变更失效；新宪法将在 X-09 的 PLAN 阶段形成并确认。
> 合作边界：朋友公司的成熟产品，**只优化不重写、不接管**（固化 commit `4d245c2`；DEC-014 换基线不改边界）。
> **基线 = `src-0811/`**（小梵梦工厂 0.8.11 逆向发行物提取，DEC-014，2026-07-19）。**不追作者 git 仓**（私有、不加协作者），一切基于安装包。
> 工作目录 = **项目根**。铁律：完成 = 有真实 git commit + 文件核实，不采信未经验证的完成声明。改**数据/架构**的任务开工前须过 spec-review（verdict≠FAIL）。
> 拆解报告 = 任务源：[`docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md`](docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md)。

## ✅ 已完成（git 核实）

| ID | 任务 | commit | 审核 | 验收 |
|---|---|---|---|---|
| 基线换代 | **DEC-014：0.1.0 → 0.8.11**。拆解 `小梵梦工厂 Setup 0.8.11`（确证架构级重写：Codex 引擎 / React19+ReactFlow / 5 项目类型 / relay=new-api 网关 / 去 Blender）→ 出报告 → 改宪法 → 导入 `src-0811/`（16 electron .cjs / 59 engine .mjs / 20 SKILL.md，28MB 纯源码） | `a9bc049` | — | — |
| X-02 | **codex 引擎定性**：确认 `codex.exe` = OpenAI Codex CLI（本机 `/opt/homebrew/bin/codex` = codex-cli **0.144.5**，含 `app-server`/`exec`/`apply` 子命令，mac 原生构建现成） | 本次 | — | — |
| X-01/X-03 移植核心 | **0.8.11 mac 首跑冒烟通过**：provision mac runtime(codex/node/ffmpeg/ffprobe 符号链接) + electron 43 → `auditApplicationPaths` **8/8 绿** → 单实例锁→开窗→**React19 renderer 从 `dist/index.html` 加载成功(0.38s)** → 稳定运行。recipe+证据见 [`src-0811/META.md`](src-0811/META.md#mac-运行x-01x-032026-07-19-已验证冒烟通过) | 本次 | — | — |
| legacy 0.1.0 | 旧节点画布迭代成果（C-001 mac 平台适配 / C-014 opencode mac 通路 / verify 套件去 Windows 假设 / 基建迁入扁平化）—— **随 DEC-014 降为 legacy 参考**（针对已废弃 OpenCode/Blender 旧架构，非 0.8.11） | `580d982`/`0c04657`/`d1d3b12` 等 | — | — |

## 📋 待办（优先级序）

| ID | 任务 | 类型 | 状态 | 文档 | 审核 | 验收 |
| --- | --- | --- | --- | --- | --- | --- |
| X-09 | **媒措Moving 品牌化 + 五类创作功能完善 + Growth/链动小铺商业闭环（方向级变更）**：保留 `universal`、`drama_gen`、`redraw`、`talking_head`、`ecommerce` 五类入口；会员、积分、计费和渠道批采进销差价规则继承 CreatorOS/Growth 现行模式，邀请零资金影响。按 PLAN→CONTRACT→DESIGN→BUILD→SHIP 形成新宪法、跨项目合同、真实页面与同一 release set 的闭环回执。 | 产品方向/跨系统集成 | 🔨 | [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | — | 待验 |
| X-10-MOVING-V1-DUAL-PLATFORM | **CreatorOS 发布工程复刻为媒措Moving v1.0 双端交付**：先考古 CreatorOS 的文字模型协议选择、品牌图标、密钥/授权加密、源码与产物混淆、更新清单权威、签名公证和 GitHub Actions 双端打包，形成 ThirdSpace 知识库文档与差异矩阵；再在 Moving 修复智能体 `upstream_error 400`、替换全套应用图标、移除上游更新源并切到自有更新清单、统一版本 `1.0.0`，落实安全存储/混淆/资源封装，最终以 GitHub 上 macOS + Windows 工作流均产出可安装包且安装态冒烟可核验为完成。 | 架构/安全/发布工程 | ✅ | [X-10 SPEC](docs/specs/2026-08-14-X-10-moving-v1-dual-platform.md) / [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) | PASS[REV:94e203c41e36] | PASS：Actions `31823556382/31823556410`，双端安装态与 artifacts 通过 |
| X-11-CLOAK-UX-TEARDOWN | **Cloak 安装与首次引导对标调研**：只读拆解本机 Cloak 的定制 DMG、拖拽安装表达、签名/公证、首次启动和引导流程，区分可借鉴的产品模式与不可照搬的品牌素材；形成 ThirdSpace 知识文档及 Moving 图标、安装页、首次启动引导的复刻建议。本任务仅调研，不修改 Cloak，也不直接变更 Moving 发行行为。 | 竞品调研/发布体验 | ✅ | [调研证据](docs/research/2026-08-14-cloak-install-onboarding-teardown.md) | — | PASS：本机包、官方手册、公开 Release 与 Moving 差距矩阵均核验 |
| X-12-MOVING-LOCAL-LICENSE-CLEAR | **清理本机 Moving 激活码状态**：仅清除本机加密激活码、授权备份、Growth 受管凭证和权益缓存，保留设备标识并写入明确的未激活状态，防止旧备份自动迁回；不撤销 Activity 服务端绑定，不改 Growth 钱包、账户、项目或会话。 | 本地运维 | ✅ | [操作记录](docs/build/2026-08-14-X-12-local-license-clear.md) | — | PASS：双授权状态为none、无encryptedCode，缓存/凭证已移出且可恢复 |
| X-13-LICENSE-ENTRY-PASTE | **修复激活页粘贴**：恢复 macOS 激活码输入框的系统粘贴快捷键和标准编辑菜单，不重新开放刷新/DevTools；完成真实剪贴板、单测与打包态冒烟。 | 客户端修复 | ✅ | [验证记录](docs/build/2026-08-14-X-13-license-entry-paste.md) / [PAGE_SPEC.md](PAGE_SPEC.md) | — | PASS：64项测试、release verify、mac DMG 冒烟、`/Applications` 真实激活框及用户复测通过 |
| X-14-MOVING-PUBLIC-STORE | **Moving 独立官方购买站与客户端去跳转**：`buy.aitongban.cloud` 为 CreatorOS 与媒措Moving提供两个产品隔离的稳定购买链接；品牌、SKU、购买码、激活码、下载与 Growth 映射不得串产品。Moving 客户端只保留激活，不提供购买按钮、URL、IPC 或外链跳转；官网由既有 Thirdspace-moonlit 购买站会话并行实现。跨项目实现对应 Growth T-150。 | 跨项目商业化 | 🔨 | [X-14 SPEC](docs/specs/2026-08-14-X-14-moving-public-store-client-boundary.md) / [客户端验证](docs/build/2026-08-14-X-14-client-no-purchase-link.md) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | PASS[REV:de12cb2c3f26] | 客户端已验；等待 Growth 与官网真实 Moving 商业链路 |
| X-15-MACOS-KEYCHAIN-PROMPT | **解释并核验激活时的 macOS 钥匙串授权弹窗**：确认弹窗来自 Electron Safe Storage、所保护的本地数据、当前包签名身份及重复提示原因；只读诊断，不读取钥匙串秘密、不清除授权状态。 | 本地诊断 | ✅ | [诊断记录](docs/build/2026-08-14-X-15-macos-keychain-prompt.md) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | PASS：钥匙串条目、safeStorage 调用及 adhoc/无 Team ID 签名三层一致 |
| X-16-MACOS-BRANDED-AUTHENTICATED-DMG | **修复 macOS 图标并交付品牌化认证安装包**：解决 Dock/Finder 图标白底、非原生安全边距和卷图标问题；按 Cloak 可借鉴模式制作 Moving 自有品牌 DMG 拖拽安装页与 Applications 别名；使用稳定 Developer ID 签名、公证、staple 与 Gatekeeper 验证，只有完整认证链通过才交付。 | 品牌/发布工程 | ✅ | [执行记录](docs/build/2026-08-14-X-16-macos-branded-authenticated-dmg.md) / [X-10 SPEC](docs/specs/2026-08-14-X-10-moving-v1-dual-platform.md) / [Cloak 调研](docs/research/2026-08-14-cloak-install-onboarding-teardown.md) | — | PASS：Apple Accepted；staple/validate、Notarized Developer ID、安装态 8/8 全通过 |
| X-17-KEYCHAINLESS-CUSTOMER-LANGUAGE | **移除启动钥匙串提示并统一用户语言**：本地激活码改为设备绑定的应用内加密，受管模型凭据只在当前进程内短暂保存，不在启动、激活、刷新或创作时访问系统钥匙串；旧钥匙串数据不自动读取或删除，升级后以一次重新激活完成迁移。用户界面只说软件授权、会员、有效期、AI额度、额度中心和自动配置，不出现 Activity、Growth、OmniHi、API Key、provider、token、签名配置等内部系统或实现术语。 | 安全/客户端体验 | ✅ | [X-17 SPEC](docs/specs/2026-08-15-X-17-keychainless-customer-language.md) / [执行证据](docs/build/2026-08-15-X-17-keychainless-customer-language.md) / [UI_RULES.md](UI_RULES.md) / [PAGE_SPEC.md](PAGE_SPEC.md) | PASS[REV:59f0dbd91d8c] | PASS:6cbeb67e5acb |
| X-18-DUAL-PLATFORM-RERUN | **重新运行 v1.0 双端发布流水线**：将 X-17 最终提交推送到当前 PR，触发同一 commit 的 verify 与 desktop-package；以 macOS arm64、Windows x64 各自完成构建、安装后启动冒烟和 artifact 上传为验收，签名状态按流水线真实能力标注，不把测试签名冒充正式发布签名。 | 发布运维 | ✅ | [运行证据](docs/build/2026-08-15-X-18-dual-platform-rerun.md) | — | — |
| X-19-MODEL-CATALOG-DUAL-PACKAGE | **模型渠道目录修复后重跑 v1.0 双端发布流水线**：将 `077cafd` 及当前分支尚未推送的已提交变更推送到 PR #1；以同一代码提交完成 verify、macOS arm64 DMG 构建/挂载启动、Windows x64 NSIS 构建/真实安装启动与双端 artifact 上传。签名状态继续按流水线真实能力标注，历史未跟踪压缩包和审查记录不得混入提交。 | 发布运维 | ✅ | [运行证据](docs/build/2026-08-15-X-19-model-catalog-dual-package.md) | — | PASS：Actions `31893312778/31893312781`，双端安装态与 artifacts 通过 |
| X-20-MOVING-QUICKSTART-DOC | **创建媒措Moving v1.0 一天体验与快速上手文档**：参考用户指定的 CreatorOS 销售交付页结构，在同一飞书知识空间创建 Moving 独立文档；保留体验判断、真实边界、双端安装、首次激活、最短价值路线、验收观察点与 FAQ，但内容只写 Moving 已实现能力，不复制 CreatorOS 的账号绑定、自填密钥、公开体验码或正式下载承诺。 | 销售交付文档 | ✅ | [飞书文档](https://my.feishu.cn/wiki/QphAwrDxGixG1kkEeRYcadmKn2g) / [创建回执](docs/build/2026-08-15-X-20-moving-quickstart-doc.md) | — | PASS：独立 Wiki 页面、完整目录与内部术语扫描通过 |
| X-21-BRAND-ICON-NOTARIZED-CI | **清除旧品牌、修复原生图标并交付 GitHub 公证包**：媒措Moving 的客户可见界面和发布包不得再出现“小梵梦工厂/小梵/梦工厂”；从品牌源资产重建透明无白底、无嵌套灰底的 macOS/Windows 全尺寸图标；GitHub macOS job 必须复用 CreatorOS 同口径的 Developer ID、Apple 公证、staple、Gatekeeper 与安装态冒烟门，缺凭据直接失败，禁止再上传 ad-hoc 包冒充正式包；Windows 同一 commit 完成安装态冒烟并如实标注签名状态。 | 品牌/发布工程 | ✅ | [执行记录](docs/build/2026-08-15-X-21-brand-icon-notarized-ci.md) / [X-10 SPEC](docs/specs/2026-08-14-X-10-moving-v1-dual-platform.md) / [X-16 执行记录](docs/build/2026-08-14-X-16-macos-branded-authenticated-dmg.md) / [UI_RULES.md](UI_RULES.md) | — | PASS：Actions `31898226742`，同 SHA `9c0c926` 的 macOS Developer ID/Apple 公证/staple/Gatekeeper/DMG 启动与 Windows 安装启动均通过，双端 artifacts 已上传 |
| X-22-MOVING-QUICKSTART-PACKAGE-REFRESH | **更新飞书快速上手页正式安装包**：将 X-21 同 SHA 双端流水线产出的 macOS 公证 DMG 与 Windows NSIS 安装器覆盖到既有飞书文件 token，保留文档结构与下载入口，回读核对新文件大小、文件名、页面版本说明和下载可用性。 | 发布交付 | ✅ | [飞书快速上手页](https://my.feishu.cn/wiki/QphAwrDxGixG1kkEeRYcadmKn2g) / [执行记录](docs/build/2026-08-15-X-22-moving-quickstart-package-refresh.md) | — | PASS：飞书原位覆盖返回新版本号；页面 revision 13；双端附件重新下载 SHA-256 与 Actions `31898226742` 源安装包一致 |
| X-24-INCREMENTAL-UPDATE-AUDIT | **调研当前工程是否实现增量更新**：只读追踪客户端更新入口、版本清单、差分下载/安装、失败回退与测试证据，区分“自动更新”“整包更新”“差分增量更新”和业务数据增量同步；形成可复核结论，不改发行行为。 | 工程调研 | ✅ | [调研记录](docs/research/2026-08-16-incremental-update-audit.md) | — | — |
| X-23-MODEL-COMPATIBILITY-VIDEO-SMOKE | **生产模型兼容矩阵与单次视频实跑**：以 Growth 签名渠道目录为允许集合、供应商实时目录为可见性交集，对全部文字模型分别执行最小普通对话与智能体工具调用探测，区分“列表可见/普通聊天可用/智能体可用”；随后核对视频历史任务、价格与幂等状态，只提交一次最小 9:16 短视频，轮询下载并验证真实媒体文件。探测和生成不得暴露受管凭据，未知提交先查询，禁止重复扣费。 | 生产验证 | ✅ | [X-23 SPEC](docs/specs/2026-08-16-X-23-model-compatibility-video-smoke.md) / [执行记录](docs/build/2026-08-16-X-23-model-compatibility-video-smoke.md) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | PASS[REV:285505563282] | PASS：13/13 普通 Chat、12/13 最小函数调用；单次 Seedance 任务完成，5.085 秒 720×1280 H.264 成片与 SHA-256 已核验 |
| X-09-PLAN | **媒措Moving 产品宪法与商业边界确认**：品牌、五类创作入口、Growth/Activity/Moving 权威边界、现有渠道批采进销差价、软件购买码与AI充值码隔离、会员/积分继承规则、链动首期人工履约，以及后续阶段顺序。 | 产品规划 | ✅ | [PRODUCT_PLAN_SPEC.md](PRODUCT_PLAN_SPEC.md) | PASS[REV:195dd2012ac6] | — |
| X-09-CONTRACT | **现有 Growth 渠道充值计费跨项目合同**：以Growth为商品/订单/渠道/AI钱包权威、Activity为激活/期限/撤权权威、Moving为消费端，定义代理批采进销差价、软件购买码→正式激活码、AI充值码→独立钱包、模型聚合用量/ASR预占、会员续费/退款/撤权的操作、幂等、错误、状态和回读；为每个FR给出数据链路可行性，并配置跨项目父旅程DAG。只做CONTRACT，不改业务代码。 | 跨系统合同 | ✅ | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | PASS[REV:e211688c0025] | — |
| X-09-DESIGN | **媒措Moving 产品界面与交互设计**：在已确认合同上形成 UI_RULES、PAGE_SPEC、组件规则和逐页操作绑定；覆盖五类创作、真实对话工作台、产物预览/画布/文件、会员积分、充值续费与渠道入口。先输出产品总览图供用户轻量人审，过审后再定稿逐屏设计；不得新增无合同支撑的按钮或页面。 | 产品设计 | ✅ | [PRODUCT_SPEC.md](PRODUCT_SPEC.md) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | — |
| X-09-BOOTSTRAP | **媒措Moving BUILD Task Zero**：在不触碰用户既有引擎改动的前提下，固化0.8.11真实客户端的安装/运行/测试/聚焦测试/构建或语法检查命令；证明测试器能先红后绿，运行主进程与renderer冒烟通过，并把现状与已知付费验证边界写入PROJECT_CONTEXT。 | 工程基线 | ✅ | [PRODUCT_SPEC.md](PRODUCT_SPEC.md) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | — |
| X-09-ENTITLEMENT | **Growth/Activity/Moving商业身份与权益接入**：完成媒措Moving独立productKey/projectKey/clientId/profile/SKU/channel身份，补齐Activity v3短票发布与撤权语义、Growth签名bundle/钱包泛化和必要幂等/异人审批缺口，在Moving主进程实现`API-028`安全bootstrap与只读投影；同片完成“购买/激活→签名配置→唯一钱包→进入客户端”的真写真读与负例。 | 跨项目实现 | 🔨 | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) / [PAGE_SPEC.md](PAGE_SPEC.md) | — | 待验 |
| X-09-COMMERCE-UI | **现有商业入口接真与品牌浅色化**：保留真实三栏和五类入口，换为媒措Moving品牌与浅色默认；原软件授权/账户/充值/模型设置分别接Activity/Growth真实投影，移除本地写死套餐、“¥1≈1积分”、内部中转与凭证文案；仅对有效代理显示Growth渠道中心，AI充值码与软件购买码界面完全隔离。 | 客户端实现 | 🔨 | [PAGE_SPEC.md](PAGE_SPEC.md) / [UI_RULES.md](UI_RULES.md) | — | 待验 |
| X-09-TRANSACTION-READY | **Growth交易供应商就绪恢复**：定位生产 `transaction_providers=disabled_for_published_offering` 的唯一原因，恢复已发布媒措Moving商品所需的正式交易provider或按链动人工履约合同纠正readiness判定；不得伪造支付终态，完成线上健康回读与回归测试。 | 跨项目实现 | ✅ | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | — |
| X-09-VIDEO-SMOKE | **Seedance 2.0真实出片闭环**：沿Growth签名模型配置与OmniHi受管凭证提交最小视频任务，区分客户端/中转/供应商故障，保留task引用并按unknown query-first；以真实成功视频或可归属的外部阻塞回执验收。 | 跨项目验证 | ✅ | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | — |
| X-09-VIDEO-DEMO | **飞书指定内容短样片实跑**：读取用户指定飞书知识库内容，提炼最短可验收脚本，通过媒措Moving智能体真实预检并尝试生成一条短样片；保留任务引用、成片路径与故障归属，未知结果先查询。当前在付费前由模型可见性门禁拦截，归属为 Growth 签名配置与供应商账号实时清单不一致。 | 实跑验证 | ✅ | [实跑证据](docs/build/2026-08-14-X-09-video-demo.md) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | 外部阻塞：未提交、未扣费、无 taskNo |
| X-09-VIDEO-RECOVERY-CHECK | **Seedance 实时恢复复查**：重新读取 Growth 签名视频配置，并通过当前受管凭证只读查询供应商模型清单，确认 `seedance/seedance-2.0-fast` 是否恢复；禁止付费提交。`2026-08-14 13:04:12 UTC` 复查仍为 79 个文本模型、0 个视频模型。 | 实时验证 | ✅ | [复查证据](docs/build/2026-08-14-X-09-video-demo.md#2026-08-14-实时恢复复查) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | 未恢复；未提交、未扣费 |
| X-09-VIDEO-DEMO-RETRY | **书籍解说短样片恢复重试**：复用飞书《政史社科图书 AI 视频带货》与现有“王阳明·知行合一”5秒单镜头资产，先回读 Growth 签名配置和供应商实时视频模型；仅在模型可见且无未知历史任务时提交一次，随后续取、下载并验证真实成片。模型已恢复，最低兼容规格 720p 提交一次并完成下载；交付件为 5.04 秒、720×1280、H.264、无音轨。 | 实跑验证 | ✅ | [实跑证据](docs/build/2026-08-14-X-09-video-demo.md) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | 真实成片通过 |
| X-09-MOVING-PERMANENT-CODE | **Growth 正式链路签发 Moving 永久激活码**：核对 Growth 中媒措Moving永久版销售状态、永久权益与 `moving` 交付映射，通过“官方发码”由 Growth 调 Activity 生成 1 枚永久码，并在线激活当前客户端设备；禁止在 Activity 绕过商品链直接造孤立码。 | 跨系统运维 | ✅ | [操作证据](docs/build/2026-08-14-X-09-video-demo.md) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | 批次已回执，客户端授权 valid |
| X-09-TEXT-MODEL | **真实文字模型路由与渠道白名单闭环**：修复受管配置把 `minimax-m3` 错送 Responses API 的端点不匹配；Growth 签名模型配置是客户端可选目录唯一权威，供应商实时目录只做可用性交集，禁止把账号完整模型清单暴露给客户；设置页展示渠道允许模型及默认项。客户端须按模型/供应商能力选择 Responses 或 Chat Completions，过滤模型内部思考标签，失败显示可关联脱敏诊断的唯一参考编号，并在当前媒措Moving会话完成一次真实对话回读，错误界面不得暴露原始网关 JSON。 | 跨项目实现 | 🔨 | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) / [PAGE_SPEC.md](PAGE_SPEC.md) / [实现回执](docs/build/2026-08-15-X-09-text-model-channel-catalog.md) | — | 代码、75项测试、双尺寸界面与release verify已过；待新包真实对话回读 |
| X-09-QWEN-ASR | **千问 ASR 真实接线**：复用 CreatorOS/Growth 已发布的 `qwen-asr-main` 一次性凭证租约与 `qwen3-asr-flash`；Moving 在每次云端转写前以 Activity v3 短票向 Growth 申请 lease，按 `qwen_chat_audio` 直传音频，固定预占 25,000 AI 额度；明确成功提交、确定失败释放、未知结果先查询，禁止回退 OmniHi `whisper-1`，长期密钥不得落盘或进入 renderer，并完成最小真实音频回读。 | 跨项目实现 | ✅ | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) / [Growth T-135 契约](/Users/zyongzhu/Workbase/Thirdspace-growth/docs/contracts/T-135-qwen-asr-direct-client.md) | — | — |
| X-09-PORTAL-CREDIT-DIAG | **Growth额度入口产品身份与不足提示诊断**：核实媒措Moving打开额度入口后仍显示CreatorOS的身份来源，并核对客户端显示额度、Growth钱包、OmniHi预算与文字模型请求估算之间为何出现“有余额却不足”；只形成可复现根因与修复边界，不执行充值或再次扣费。 | 跨系统诊断 | ✅ | [诊断证据](docs/build/2026-08-14-X-09-portal-credit-diagnosis.md) | — | — |
| X-09-CREDIT-AUTHORITY-AUDIT | **Growth/OmniHi 额度与重复账户只读审计**：核对 Growth 门户额度、OmniHi API key/预算、截图中 CreatorOS/媒措Moving 重复项的真实账户标识与归属；判断直接在 OmniHi 后台改额度是否越过 Growth 权威，并给出不改数据的纠偏边界。确认四个同名选项对应四个独立账户，Moving ¥5 Growth目标与 OmniHi ¥100 预算发生带外漂移；未执行任何生产写入。 | 跨系统诊断 | ✅ | [审计证据](docs/build/2026-08-14-X-09-credit-authority-audit.md) / [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | 只读核验完成 |
| X-09-CREDIT-RECONCILE | **测试账户 Growth/OmniHi 额度对账纠偏**：在用户确认两个同名 Moving 账户均为测试账户后，精确映射 Growth 钱包与 OmniHi 受管 Key；以 Growth 为权威，通过正式账本/受管预算路径消除带外 ¥100 预算漂移，回读验证 total/used/remaining/target/provider 一致并保留操作证据。禁止直接改数据库或伪造支付终态。 | 跨系统运维 | 🔨 | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) / [操作记录](docs/build/2026-08-14-X-09-credit-reconcile.md) | — | 待验：切换到 Growth 实际绑定的 OmniHi 测试账号后续办 |
| X-03 | **mac 打包分发**（移植核心已通过，剩打包）：electron-builder 加 mac target + 签名/公证 + 打包态把 mac runtime(codex/node/ffmpeg/ffprobe) 二进制捆进 `resources/runtime/` + extraResources per-platform；产出可分发 `.app`/`.dmg`。新版 `runtime-paths.cjs` 打包态走 `resourcesPath/runtime`，已就绪 | 移植/打包 | 📋 | — | — | — |
| X-08 | **codex 会话往返验证**（首跑未覆盖，需 license+relay 账号会扣费）：真起 codex app-server JSON-RPC、发一次最小创作任务、确认 relay 提交与产物落地 | 验证 | 📋 | — | — | — |
| X-04 | **可复现构建**：把逆向发行物固化为可从 `src-0811/` 复现的构建（electron/engine/skills 可直接跑；renderer minified 暂只能沿用发行 bundle，记为已知限制） | 工程化 | 📋 | — | — | — |
| X-06 | **平台审核/敏感词风险扫描**（差异化，拆解坐实新版仍无）：发布前敏感词+平台规则扫描挂进出片管线 | 补功能 | 📋 | — | 待审 | 待验 |
| X-07 | **镜头多 take 采纳/回滚**（差异化，新版有 run-ledger 但无 take 管理）：每镜 takes 数组 + 采纳/回滚 | 补功能 | 📋 | — | 待审 | 待验 |

> `待审` = 改数据/架构，开工前须过 spec-review，否则 backlog-guard hook 阻断标 🔨。

## ⚠️ 待用户拍板

- **Growth 生产价格**：需现有 `admin_operator` 只读会话回填；在此之前按配置项处理，不猜值、不阻塞 PLAN。

## 🗑️ 作废（方向废止 / 被上游内建）

- **随 DEC-014 基线换代作废的旧 C-0xx**（0.8.11 已内建或方向冲突，详见拆解报告 §10）：
  - `C-002 密钥加密` —— 新版 license 已 safeStorage 加密、无用户明文 provider key，**基本作废**。
  - `C-005 renderer 拆包` —— 新版 renderer 已重写为 859KB + React19/ReactFlow，**无需拆**。
  - `C-008 幂等防重复扣费` —— 新版 `engine/lib/run-ledger.mjs` 输入哈希去重**已内建**。
  - `C-009 真·多供应商 BYO-key` —— 新版**反向锁死 relay、禁 BYO-key**，与产品方向冲突，**废止**（如需自备端点走 X-05 独立化）。
  - `C-001/C-013/C-014/C-015 旧 mac 移植/autosave/opencode` —— 针对旧 OpenCode/节点画布架构，**降为 legacy**；mac 移植按新架构在 X-02/X-03 重立。
  - `C-003 主进程 TS 收尾` / `C-004 UI 回归` —— 针对旧 `dist-electron`，随基线降级；新版形态不同，如需在 0.8.11 上重立。
- **X-05 独立化/BYO-key 路径**：DEC-016/017/019 已确认媒措Moving接入 Growth、Activity 与受管模型配置，独立自备端点会制造第二套授权和计费真相，移出本产品范围；若未来另立独立版，须重新走方向变更。
- **`mumu-lhl/fanzi-workbench` 仓库问题**：DEC-014 已定"不追作者 git 仓、仅基于安装包"，**此问题关闭**。
- 并发会话（Fable，session `518c4c33`，已关闭）曾误报完成、看板写错工作目录，已按磁盘现实纠正（历史）。
- manju 从零搭 T-001~T-024 全部废止（DEC-010，规划归档 `docs/archive/manju-from-scratch/`）。审计历史见 `orchestrator/DECISION_LOG.md`。
