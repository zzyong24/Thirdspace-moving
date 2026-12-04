# Decision Log

```text
ID: DEC-027
Date: 2026-08-15
Stage: 4-build（授权存储与客户语言）
Type: user-confirmation
Decision: 媒措Moving 不再在启动、激活、刷新或创作链路访问 macOS Keychain / Windows Credential Manager。完整激活码改用绑定产品与设备的应用内 AES-256-GCM 密文保存；平台下发的模型运行凭据只保留在 Electron 主进程内存，进程退出即清除。旧 safeStorage 数据不自动读取或删除，升级后通过一次重新激活迁移。客户界面只使用软件授权、会员、有效期、AI额度、额度中心和自动配置等产品语言，不显示 Activity、Growth、OmniHi、API Key、provider、token、签名配置等内部系统或实现术语。
Rationale: 当前每次启动都会解密激活码并读取受管凭据，导致 macOS 弹出钥匙串授权；用户明确认为该交互没有必要，并指出“期限以 Activity 为准”等跨系统术语对客户无意义。CreatorOS 已验证用户侧授权可采用应用内加密且不自动读取旧 Keychain；Moving 的短期模型凭据可在每次进程按有效授权重新取得，无需持久化。
Pattern-Ref: none（用户直接确认安全体验与产品语言边界；实现采用既有 Node crypto 和现有短票取凭据链路）
Asset-Ref: Thirdspace-creator DEC-SEC-043 与 license.rs 仅作已验证模式参考，不复制品牌或数据
Source: 用户2026-08-15：“每次一打开APP，它就要……钥匙串……没必要”“期限以 Activity 为准……用户端只知道一个……尽量少用内部系统术语”
Affected Artifacts: docs/specs/2026-08-15-X-17-keychainless-customer-language.md, UI_RULES.md, PAGE_SPEC.md, src-0811/electron, src-0811/dist, tests, BACKLOG.md
Invalidates: X-10 中 license/managed credential 必须使用 Electron safeStorage 的实现选择；任何客户界面暴露内部服务名称或“密钥”术语的文案
Owner: user
Revisit Trigger: 服务端提供不需要本地激活码的设备绑定票据，或用户重新选择系统钥匙串作为可见安全交互
Status: active
```

```text
ID: DEC-026
Date: 2026-08-14
Stage: 4-build（v1.0发布工程与双端交付）
Type: user-confirmation
Decision: 先考古 CreatorOS 的文字模型协议、品牌图标、机密加密、代码保护、自有更新权威和双端发布链并沉淀 ThirdSpace 知识库，再按 Electron 等价边界复刻到媒措Moving。首个发行 SemVer 统一为 1.0.0（用户文案可显示 v1.0）；更新不再访问原作者 fanziai/xiaofan 上游，固定为媒措Moving自有签名清单；最终实现目标是 GitHub 同一 commit 上 macOS Apple Silicon 与 Windows x64 双端工作流均产出经过安装后真启动验证的安装包。系统安全存储负责机密加密，混淆/ASAR只表述为提高静态读取与篡改成本；没有真实Developer ID/公证/Authenticode回执时不得宣称正式签名可分发。
Rationale: 当前 400 来自受管 openai_chat 被客户端强制送 Responses；Dock显示通用Electron图标源于未打包；更新仍由原作者域名控制；runtime仅为本机绝对路径符号链接。CreatorOS 已证明协议按apiFormat分流、keychain/AES、分级代码变换、固定更新权威与安装态Gate是可复用模式，但其Tauri实现不能机械复制到Electron。
Pattern-Ref: PAT-004（跨项目签名配置仍以合同为权威）
Asset-Ref: ThirdSpace/03-知识/开发/20260814_CreatorOS桌面发布工程与Moving复刻基线.md；src-0811/build-assets/icon.png；src-0811/build-assets/icon.ico
Source: 用户2026-08-14：“需要修好……先调研CreatorOS……形成知识库文档之后复刻……检查更新不要用上游……版本统一v1.0……GitHub跑通mac、windows双端打包工作流”
Affected Artifacts: PRODUCT_SPEC.md, PROJECT_CONTEXT.md, orchestrator/CHANGE_IMPACT.md, orchestrator/ARTIFACT_MANIFEST.yaml, BACKLOG.md, src-0811, .github/workflows
Invalidates: 继续把受管文字模型强制走Responses；使用api.fanziai.com更新权威；只在开发机启动便宣称macOS交付；把ASAR/混淆宣传为不可破解加密；单端或未安装验证的artifact冒充双端完成
Owner: user
Revisit Trigger: 用户提供新的正式品牌资产/更新域名，或选择改变桌面框架、版本身份、签名分发策略
Status: active
```

```text
ID: DEC-025
Date: 2026-08-13
Stage: 4-build（Task Zero技术栈确认）
Type: user-confirmation
Decision: BUILD继续使用0.8.11既有Electron主进程/预加载桥、React 19界面结构、Node ESM/CJS引擎与内置Codex/FFmpeg运行时，不切换桌面框架；真实三栏renderer作为行为oracle，商业秘密和跨项目客户端只在main/preload窄桥。由于现有renderer仅有无sourcemap压缩bundle，可维护界面层须在不丢现有能力的前提下逐步恢复/替代，不能以直接长期手改minified bundle冒充可维护实现。
Rationale: 用户已确认保留现有系统界面并授权继续；Task Zero证明该栈在macOS arm64可运行，业务回归21/21且全主进程/引擎语法检查通过。更换框架会扩大范围并提高五类能力回归风险。
Pattern-Ref: none（既有项目栈由当前运行证据与用户基线确认决定）
Asset-Ref: none
Source: `PROJECT_CONTEXT.md` Task Zero；用户2026-08-13“认可 你来吧”
Affected Artifacts: PROJECT_CONTEXT.md, BACKLOG.md, orchestrator/ARTIFACT_MANIFEST.yaml, future BUILD slices
Invalidates: 从零重写桌面产品；在renderer直接持有Growth/Activity票据或模型凭证
Owner: agent
Revisit Trigger: 获得朋友项目可维护renderer源码，或现有Electron栈无法满足双平台发布门
Status: active
```

```text
ID: DEC-024
Date: 2026-08-13
Stage: 3-design（真实界面基线确认）
Type: user-confirmation
Decision: 用户确认不采用重新设计的信息架构，要求启动现有系统并以真实客户端为基线推进；在实际 Electron 0.8.11 三栏界面、五类入口、文件/流程/画布、账户/充值/模型/软件设置走查后，用户回复“认可 你来吧”。因此 DESIGN 保留现有页面结构与交互密度，启用其已内置浅色主题并换为媒措Moving品牌；商业能力仅落入现有软件授权、账户、充值与设置位置，Growth代理身份成立时按条件显示渠道中心。先前生成的 `meicuo-moving-overview-v1.png` 被用户判定为“只是示意图”，状态改为 rejected，不得驱动 BUILD。
Rationale: 真实客户端已具备成熟三栏工作台和完整创作流程，重画页面会违背“少改UI、重点接通商业平台”的方向并增加能力丢失风险；现有 renderer 已有可用浅色 tokens，以真实运行界面做增量品牌化是最小且可验证的路径。
Pattern-Ref: none（真实产品基线与视觉认可属于用户直接确认）
Asset-Ref: none（保留现有 renderer 结构；品牌图标将在可维护资产层实现）
Source: 用户 2026-08-13 会话：“你这个只是示意图吧？……不用重新出界面……通过Computer Use看一看”“认可 你来吧”；真实客户端走查证据 `docs/design/baselines/meicuo-moving-real-light-overview.png`
Affected Artifacts: UI_RULES.md, PAGE_SPEC.md, COMPONENTS_SPEC.md, DESIGN.md, orchestrator/ARTIFACT_MANIFEST.yaml, docs/design/candidates/meicuo-moving-overview-v1.png
Invalidates: 以概念总览图重排页面；重新设计客户端大后台；把旧本地充值套餐继续作为媒措Moving计费入口
Owner: user
Revisit Trigger: 用户要求重构信息架构，或正式设计源/可维护renderer证明现有结构无法保留
Status: active
```

```text
ID: DEC-023
Date: 2026-08-13
Stage: 3-design（视觉方向输入）
Type: user-confirmation
Decision: 媒措Moving采用明亮、简洁的专业工具视觉；不大改0.8.11现有产品布局，以UI配色、品牌名、应用图标和商业入口补齐为主。当前没有既有Logo或品牌色，由本项目设计独立标识。图标参考CreatorOS示例的“紫色圆角底＋白色简洁符号＋轻微立体感”语言，但不得复制其字母C、节点造型或品牌文字。设计与后续实现资源优先投向现有Growth分销/会员积分/充值计费平台和Activity激活码平台的完整接入，而不是扩大界面改版。
Rationale: 用户明确表示产品不需要大改，核心目标是完善并接通现有商业平台。沿用成熟布局能降低迁移与学习成本，同时独立标识和统一配色足以完成品牌切换；商业入口则必须服从已确认的SERVICE_CONTRACT，不以视觉稿新增功能。
Pattern-Ref: none（品牌视觉方向与改版幅度属于用户审美和产品优先级决定）
Asset-Ref: user reference `codex-clipboard-5c67dcdc-c6ca-41ff-bef4-dd9699fdbe3f.png`（仅作图标语言参考，不直接复用）
Source: 用户 2026-08-13 会话：“明亮简洁”“没有，你来设计”“产品不用怎么大改，调整UI配色即可，主要是完善和对接我们现有的分销和计费平台，包括激活码的平台”及所附CreatorOS图标参考
Affected Artifacts: future UI_RULES.md, PAGE_SPEC.md, DESIGN.md, docs/design/candidates/meicuo-moving-overview-v1.png, app icon assets
Invalidates: 大规模重排现有产品；暗色影视工作台；直接复刻CreatorOS图标
Owner: user
Revisit Trigger: 用户提供正式品牌资产，或要求重构产品布局
Status: active
```

```text
ID: DEC-022
Date: 2026-08-13
Stage: 2-contract（确认②）→ 3-design
Type: user-confirmation
Decision: 用户在 `X-09-CONTRACT` 范围预算 A/B 工件中正式选择 B 案，并以此完成确认②。媒措Moving保留完整的五类创作与商业闭环合同，允许本次 scope envelope 采用 `0 个新域 / 2 项持久化结构 / 12 个新或变更操作 / 0 个新 role`；其中包含 Growth 零售泛化的 6 个操作，以及 Moving 的权益接入、旧项目迁移、生成前权益校验、多 take、风险扫描和导出完整性校验 6 个本地变更。该选择不授权新增邀请佣金、第二套钱包、链动可信 Webhook 或逐任务 AI 钱包账本。
Rationale: A 案会使已确认的 `FR-010/012/013/014/022` 与 `J-006` 无法在同一 BUILD 范围内成立；B 案的每个超标操作均有 HARD/宪法锚点、具体删减故障和现有代码复用反证，且不新增业务域或角色。完整保留这些窄接口，才能同时兑现五类创作能力完善与现有 Growth 渠道充值计费闭环。
Pattern-Ref: PAT-004（跨项目权威继续采用契约优先，不直连数据库）
Asset-Ref: none（本决定是范围豁免，不新增可复用资产）
Source: 用户 2026-08-13 会话选择“B”；`orchestrator/SCOPE_OPTIONS_X-09-CONTRACT.md`
Affected Artifacts: SERVICE_CONTRACT.md, SERVICE_CONTRACT.review.md, orchestrator/SCOPE_LEDGER.md, orchestrator/SCOPE_OPTIONS_X-09-CONTRACT.md, orchestrator/ARTIFACT_MANIFEST.yaml, BACKLOG.md
Invalidates: A 案收缩到仅商业闭环并回 PLAN 删改相关 FR/Journey 的路径
Owner: user
Revisit Trigger: 同一“媒措Moving商业闭环”FR 家族出现第 3 次范围豁免，或用户要求新增域、角色、佣金、链动自动支付回调、逐任务钱包账本
Status: active
```

```text
ID: DEC-020
Date: 2026-08-13
Stage: 1-plan（确认①）→ 2-contract
Type: user-confirmation
Decision: 用户正式确认媒措Moving PRODUCT_SPEC；画布按现有可缩放流程/资产/产物浏览与定位能力保留和完善，不扩成任意拖拽连线的通用节点编辑器。下一阶段的首要闭环是接通现有 Growth 渠道充值计费：复用Growth代理审核/商品授权/阶梯批采/数字库存/进销差价，打通软件购买码→正式激活码、AI充值码→独立钱包、受管模型聚合用量/ASR预占、会员续费/退款/Activity撤权；五类创作入口继续全部保留。
Rationale: 用户明确确认产品规格，并强调“主要是和我们的现有渠道充值计费打通”。将商业接通作为 CONTRACT 的先行依赖，可避免先完善创作界面却继续使用旧身份、旧余额语义或第二套渠道账务。
Pattern-Ref: none（产品确认与商业优先顺序属于用户方向级决定）
Asset-Ref: none（复用的是现有 Growth/Activity 项目能力与合同，不是 orchestrator assets 库资产）
Source: 用户 2026-08-13 会话：“确认 主要是和我们的现有渠道充值计费打通”
Affected Artifacts: PRODUCT_SPEC.md, PRODUCT_PLAN_SPEC.md, orchestrator/ARTIFACT_MANIFEST.yaml, BACKLOG.md, future SERVICE_CONTRACT.md, docs/journeys/FLOW-001/FLOW-009/FLOW-010/FLOW-011/FLOW-012, orchestrator/program/program.config.json
Invalidates: 通用无限画布编辑器范围；把创作UI改造排在渠道充值计费合同之前的执行顺序
Owner: user
Revisit Trigger: 用户要求扩展为通用节点编辑器，或Growth/Activity现有渠道、充值、计费权威规则正式变更
Status: active
```

```text
ID: DEC-021
Date: 2026-08-13
Stage: 2-contract
Type: tradeoff
Decision: 媒措Moving、Growth、Activity之间的渠道/充值/计费交换采用版本化服务契约与program journey，不允许Moving直读Growth/Activity数据库或各端各写一份类型。模型配置继续借用现有Growth签名配置与Moving relay目录的T1适配思路；MOD-002仅作为非工具文字节点的参考，Codex Agent/Skills不替换为纯complete()适配器。
Rationale: PAT-004命中CF-001（跨前后端/跨项目边界）和CF-004（必须可测可追溯），强制契约优先。PAT-001先查本库命中MOD-002，但其when_not_to_use明确排除工具/agent循环；因此仅借鉴可配置provider seam，不把它错误套进Codex Agent主链。Growth/Activity已有T-142/T-145等能力优先复用，不自建第二套钱包、购买码或license系统。
Pattern-Ref: PAT-004, PAT-001
Asset-Ref: MOD-002（部分参考，不直接替换Agent主链）
Source: PRODUCT_SPEC FR-014..021；orchestrator/SYSTEM_ARCHITECTURE.md；Growth T-142/T-145合同；产品编排CONTRACT决策模式
Affected Artifacts: SERVICE_CONTRACT.md, orchestrator/SYSTEM_ARCHITECTURE.md, orchestrator/program/program.config.json, orchestrator/LESSON_LEDGER.md
Invalidates: Moving直连商业数据库；客户端自建钱包/会员真相；以MOD-002替代Codex Agent工具循环
Owner: agent
Revisit Trigger: Growth/Activity提供统一正式SDK/contract包，或Codex主链不再需要工具调用
Status: active
```

```text
ID: DEC-019
Date: 2026-08-13
Stage: 1-plan（完整产品范围与渠道经济规则）
Type: user-confirmation
Decision: 媒措Moving完整保留 0.8.11 的五个创作入口：`universal` AI 制片人、`drama_gen` 短剧短片、`redraw` 转绘视频、`talking_head` 口播视频、`ecommerce` 电商视频，不收窄为仅漫剧/AI短剧。渠道分销完全沿用 Growth 当前权威规则：官方向已审核代理批采数字库存，代理赚取进销差价；邀请关系只作直接来源归因，不产生佣金、多级分润、团队业绩或自动结算。
Rationale: 用户明确选择保留五类创作能力，并指定渠道分销“按照 Growth 的来”。这与 0.8.11 现有项目类型基线及 Growth T-118/T-120 当前实现一致，避免为媒措Moving新造第二套渠道账务。
Pattern-Ref: none（完整产品范围与商业经济规则属于用户方向级决定）
Asset-Ref: none
Source: 用户 2026-08-13 会话：“保留五类创作能力吧，渠道分销按照 growth 的来就行”
Affected Artifacts: PRODUCT_SPEC.md, BACKLOG.md, orchestrator/ID_REGISTRY.md, orchestrator/TRACEABILITY_MATRIX.md, future BUSINESS_FLOW/SERVICE_CONTRACT/PAGE_SPEC, Growth product/channel configuration
Invalidates: 媒措Moving收窄为仅漫剧/AI短剧；新增邀请佣金、多级分润或自动结算的方案
Owner: user
Revisit Trigger: 用户明确砍掉任一创作入口，或 Growth 正式改变当前渠道经济规则
Status: active
```

```text
ID: DEC-018
Date: 2026-08-13
Stage: 1-plan（项目分诊与多项目控制面）
Type: scope-change
Decision: 媒措Moving 重新分诊为 class L、multi topology，稳定 program_id=`meicuo-moving-commerce`；`Thirdspace-moving` 为协调项目，参与组件为 `Thirdspace-moving`、`Thirdspace-growth`、`Thirdspace-activity`、`Thirdspace-creator`，链动小铺为外部卡密交付渠道。跨项目父旅程的完成权只属于本项目的 `program-gate`，各仓局部通过不等于商业闭环完成。
Rationale: 新范围包含桌面客户端、商业/积分权威、许可证权威、参考客户端及外部渠道，具有独立版本、数据权威和发布边界，已超出原 class M 单项目增量迭代形态。
Pattern-Ref: none（Scale Triage 与 program 控制面是工作流强制规则，不是可选技术模式）
Asset-Ref: none
Source: 用户 2026-08-12 至 2026-08-13 会话；DEC-015、DEC-016、DEC-017；知识库报告《Growth与链动小铺商业接入研究》
Affected Artifacts: orchestrator/program/*, orchestrator/process/reconcile.config.json, orchestrator/ARTIFACT_MANIFEST.yaml, BACKLOG.md
Invalidates: DEC-000 的 class M 分诊；DEC-012 的单项目“既有架构即全局契约”增量模式
Owner: user
Revisit Trigger: 商业闭环不再跨独立项目，或 Growth/Activity 权威边界被正式改写
Status: active
```

```text
ID: DEC-017
Date: 2026-08-13
Stage: 1-plan（商业闭环边界确认）
Type: user-confirmation
Decision: 用户认可三项推进条件：① Growth 生产价格必须由现有 `admin_operator` 只读会话获取，在取得权限前保持配置驱动并明确标注未知，不使用本地示例价冒充生产价；② 链动小铺首期沿用 CreatorOS 的预生成卡密交付/人工履约模式，不虚构尚不存在的可信 API 或 Webhook；③ 为实现媒措Moving商业闭环，可在合同与任务边界过审后修改 `Thirdspace-moving`、`Thirdspace-growth`、`Thirdspace-activity`、`Thirdspace-creator` 四个工程。
Rationale: 匿名只读请求已返回 `401 AUTH_REQUIRED`；仓内证据表明链动小铺当前是两类预生成码交付而非可信回调集成。先确认真实边界，可避免伪造价格和建立第二套商业真相。
Pattern-Ref: none（外部权威访问与改动授权属用户确认）
Asset-Ref: none
Source: 用户 2026-08-13 会话：“认可”；知识库报告《Growth与链动小铺商业接入研究》A 级待确认与外部权威缺口
Affected Artifacts: future PRODUCT_SPEC.md, SERVICE_CONTRACT.md, docs/journeys/FLOW-*, orchestrator/program/*, four project backlogs/contracts
Invalidates: 链动小铺已有可信 webhook、可用本地价格代替生产价、Activity 锁定状态意味着永不可改的假设
Owner: user
Revisit Trigger: 链动小铺提供已签名的官方 API/Webhook；取得 Growth 生产后台只读会话；任一工程授权被收回
Status: active
```

```text
ID: DEC-016
Date: 2026-08-13
Stage: 1-plan（媒措Moving 品牌与商业模式）
Type: user-confirmation
Decision: 新品牌正式名确定为“媒措Moving”。媒措Moving 的会员、AI 积分和计费模式与 CreatorOS 现行模式保持一致；不明确的细节从 `Thirdspace-creator` 及其引用的 Growth/Activity 实现继续取证，不另造一套商业规则。一致指继承业务语义、账务边界与计费规则；媒措Moving 仍需新建自身的产品、客户端、商品和渠道身份，不得复用 CreatorOS 的身份标识。
Rationale: 用户明确指定品牌名和商业规则的继承源。继承现有规则可避免积分、license 和会员出现双重真相；独立产品身份则避免媒措Moving 与 CreatorOS 用户、套餐、配置和渠道混用。
Pattern-Ref: none（品牌名与商业模式继承属用户方向级决定）
Asset-Ref: none
Source: 用户 2026-08-13 会话：“媒措Moving 品牌名，会员和积分和 CreatorOS 的模式一样，计费模式也是一致”
Affected Artifacts: PRODUCT_POSITIONING.md, BACKLOG.md(X-09), future PRODUCT_SPEC.md, SERVICE_CONTRACT.md, docs/journeys/FLOW-*, Growth/Activity/moving identity configuration
Invalidates: 旧品牌名、CreatorOS 身份可直接复用、会员/积分/计费需另行设计的假设
Owner: user
Revisit Trigger: 品牌名变化，或用户要求媒措Moving 采用不同于 CreatorOS 的会员、积分、计费或渠道经济规则
Status: active
```

```text
ID: DEC-015
Date: 2026-08-12
Stage: 1-plan（新品牌与商业化方向变更）
Type: scope-change
Decision: 后续实施基线确定为本项目 `Thirdspace-moving`，已获得对该基线进行重新品牌化、功能完善与商业系统接入的明确授权。Growth 接入、链动小铺、会员计费、渠道分销与客户端集成的现有事实以 `/Users/zyongzhu/Workbase/Thirdspace-creator` 为调研源；先形成可引用的知识库报告，再决定新产品合同和实施切片。
Rationale: 用户明确回答了实施基线和商业改版权限，并指定了 Growth/链动小铺现有实现的证据工程。跨系统数据归属和接口尚需从代码与规格中核实，因此不在此决策中预设。
Pattern-Ref: none（产品授权与基线选择属用户方向级决定）
Asset-Ref: none
Source: 用户 2026-08-12 会话：“基于 moving 这个项目，已经明确授权”；调研源 `/Users/zyongzhu/Workbase/Thirdspace-creator`
Affected Artifacts: PRODUCT_POSITIONING.md, BACKLOG.md(X-09), orchestrator/ARTIFACT_MANIFEST.yaml, orchestrator/CHANGE_IMPACT.md, future PRODUCT_SPEC.md/SERVICE_CONTRACT.md/docs/journeys/FLOW-*
Invalidates: 当前 1-plan 产品定位在新品牌与商业化范围内的旧假设；受影响的 2-contract/3-design/4-build/5-ship 需在调研与变更影响分析后精确标记
Owner: user
Revisit Trigger: 新品牌名、目标客群、Growth/链动小铺数据权威或商业改版授权范围发生变化
Status: active
```

## Purpose

Record confirmations, assumptions, tradeoffs, accepted risks, and skipped stages so future agents do not need chat history.

## Decision Entry

```text
ID: DEC-001
Date: <date-or-run-id>
Stage: <stage id and name>
Type: user-confirmation | default-assumption | tradeoff | accepted-risk | stage-skip | scope-change
Decision: <what was decided>
Rationale: <why this is reasonable>
Pattern-Ref: <借鉴/复用的 PAT-NNN,或 none(并说明为何是新取舍)>
Asset-Ref: <复用的 assets/ 资产 id(MOD-NNN / PAT-NNN),或 none>
Source: <user message, artifact path, or evidence>
Affected Artifacts: <paths or IDs>
Invalidates: <stage IDs, artifact paths, or none>
Owner: <user | agent | team>
Revisit Trigger: <when this must be reconsidered>
Status: active | superseded | deprecated
```

## Completion Standard

- Any A-level question answer is recorded.
- Any default assumption that affects product behavior, data, cost, security, user trust, contracts, or release scope is recorded.
- Any accepted risk includes the user's explicit acceptance and revisit trigger.
- Any skipped stage includes reason, risk, and downstream impact.
- 借/建决策必须填 `Pattern-Ref`(借鉴优先的留痕,reuse 反链统计 + 模式遥测的锚点);若复用了 `assets/` 资产则填 `Asset-Ref`。

## Prohibited

- Do not hide decisions only in chat.
- Do not record vague decisions like "looks good"; name the artifact, scope, and consequence.
- Do not overwrite old decisions; append superseding entries.

```text
ID: DEC-014
Date: 2026-07-19
Stage: 迭代 — 基线换代（A 级 scope-change）
Type: scope-change
Decision: 【基线换代】迭代基线从 `0.1.0`（旧节点画布 = 梵子画布 2.5.104 恢复独立版）正式切到 **`0.8.11`（小梵梦工厂 / `shotfun-rebuild`）**。三点用户拍板（2026-07-19）：①**切换**基线；②以 **0.8.11 为准**更新全部治理产物与源码基线；③**不追作者 git 仓**（私有、朋友不加协作者），一切**基于安装包逆向物**（`小梵梦工厂 Setup 0.8.11.zip`）推进。0.8.11 first-party 源码（electron 16 .cjs / engine 59 .mjs / skills 20 SKILL.md / renderer dist / package.json / project-skill-rules.json）导入 `src-0811/` 作新基线；旧基线目录（dist-electron / src-recovered / opencode-engine / opencode-bin / node-bin / blender）降为 legacy 参考。
Rationale: 2026-07-19 拆解坐实（docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md）0.8.11 是朋友公司对旧节点画布的**架构级重写**（Agent 引擎 OpenCode→OpenAI Codex、前端 React19+React Flow、产品从通用画布→自主 AI 制片人、变现 JWT 积分→relay=new-api 网关、Blender/3D 整链移除），且**同后端 api.fanziai.com + license 与旧梵子画布字节兼容**（同公司确证）。继续在 0.1.0 上迭代 = 优化一个已被上游废弃的旧架构；且 0.8.11 已内建/作废本仓约半数工程化 backlog（C-008 幂等已内建、C-001/C-014/C-015 mac 抽象就绪、C-002 密钥已加密、C-005 renderer 已重写）。合作边界「只优化不重写」不变，仅迭代对象换到新版发行物。
Pattern-Ref: none（基线换代属方向级取舍，依据为拆解证据 + 用户三点拍板）
Asset-Ref: none
Source: 用户 2026-07-19 会话:"1. 切换 2. 以0.8.11 为准 更新 3. 不需要 git仓他是私有的 他不会加协作者 让我们基于安装包弄"；拆解报告 docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md
Affected Artifacts: PRODUCT_POSITIONING.md, BACKLOG.md, docs/RECOVERY_STATUS.md, src-0811/(新增), docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md
Invalidates: C-002/C-005/C-008（被 0.8.11 内建/作废）；C-001/C-014/C-015 旧 mac 移植工作（被 0.8.11 平台抽象大幅简化，需按新版重立）；旧基线 opencode/blender/dist-electron/src-recovered 及其 scripts/test verify 套件（针对旧架构，降为 legacy）；DEC-013 opencode 跨平台集成（引擎已被 Codex 取代，标 superseded）
Owner: user
Revisit Trigger: 若朋友合作变动 / 0.8.11 之后再出新版 → 重议基线；拿到作者可运行源码或协作权限 → 重议"仅逆向发行物"约束
Status: active
```

```text
ID: DEC-013
Date: 2026-07-16
Stage: 迭代（梵子画布）— 跨平台
Type: scope-change
Decision: 目标平台正式定为 **Windows + Mac 双版本**。opencode 引擎(「一句话出片」AI 核心)跨平台集成:opencode-ai 开源、按平台发自包含二进制,spike 实测 opencode-darwin-arm64@1.17.4 = Mach-O arm64、`--version` 通;已 provision mac 二进制到 opencode-bin/opencode(119MB, gitignore, per-platform 手动/打包时放入)。opencode-process.js 二进制名解析平台化(win: opencode.exe;mac/linux: opencode):改 DEFAULT_BIN_DEV/defaultBin/resolveBin/binIsRealExe 四处,**Windows 分支字节不变**(仅加非-win 早返回),cacheRoot 已由 C-001 平台化。e2e:mac 上 test:opencode 真起 serve + 认证 /config 通过;check-runtime 断言同步更新;verify 功能层全绿(真源 audit 0 漏洞)。
Rationale: 用户明确「我们这个要做 Windows 和 mac 版本」「opencode 是开源的直接集成 mac 版本」。改动属跨平台兼容增量(与 electron.exe 硬编码修复同类,Windows 行为保持),非核心架构改写,守住合作边界;仍触及朋友引擎文件,供其知悉/复核。
Pattern-Ref: none
Asset-Ref: none
Source: 用户 2026-07-16 会话:"opencode 是开源的 直接集成 mac 版本进来是不是就行了?我们这个要做 Windows 和 mac 版本"
Affected Artifacts: PRODUCT_POSITIONING.md, dist-electron/opencode-process.js, scripts/check-runtime.mjs, scripts/test-opencode-integration.mjs, .gitignore, opencode-bin/opencode(gitignore), BACKLOG.md
Invalidates: none(C-014 由此完成)
Owner: user
Revisit Trigger: 打包分发 mac 版(electron-builder --mac + 签名/公证)+ 打包态 node-bin mac node 捆绑时,扩展本决策
Status: active
```

```text
ID: DEC-012
Date: 2026-07-16
Stage: 迭代（梵子画布）— 重新初始化
Type: scope-change
Decision: 弃从零搭旧代码,就用现成梵子画布迭代。三动作:①扁平化——app/ 工程代码全部上移到项目根,成为单工程仓库(commit 50b4af0);清场删 manju tauri/react 从零搭产物 + 归档旧 SPEC(commit 42e354b)。②harness 引擎升级 3.6.11→3.6.16。③重新初始化到「迭代现存模式」:宪法 = 新建 PRODUCT_POSITIONING.md;manifest 1-plan=passed(定位, DEC-010/011 确认)、2-contract/3-design=accepted-risk(既有架构与 house style 为基线, per-task 增量, 改数据/架构的任务自带轻量契约+spec-review)、4-build=持续切片循环(当前);BACKLOG 清掉 manju T-001~T-024,以无限画布迭代 C-001~012 为活跃队列。用户明确:"旧的可以直接清理重新初始化"。
Rationale: 产品已成熟已上线且合作边界固化为「只优化不重写」(commit 4d245c2),从零式全量重规划(PLAN→CONTRACT→DESIGN 重做既有设计)与边界直接冲突;迭代现存模式让工作流治理(看板纪律/gates/spec-review)作用于增量优化任务,而非纸面化现存产品。扁平化=单工程心智最简,符合"迁到这个目录"字面。
Pattern-Ref: none（迭代现存 vs 从零搭的形态取舍,依据为合作边界与用户确认）
Asset-Ref: none
Source: 用户 2026-07-16 会话:"之前的版本不用迭代 就用现成的这个梵子画布来迭代,把工程代码全部迁移到这个目录中 并按照我们的工作流重新初始化" + "旧的可以直接清理重新初始化就行了"
Affected Artifacts: PRODUCT_POSITIONING.md, orchestrator/ARTIFACT_MANIFEST.yaml, BACKLOG.md, orchestrator/ID_REGISTRY.md, orchestrator/TRACEABILITY_MATRIX.md, .gitignore, docs/archive/manju-from-scratch/*
Invalidates: 从零搭 manju 的 1-plan/2-contract/3-design 产物(PRODUCT_SPEC/SERVICE_CONTRACT/PAGE_SPEC/UI_RULES,已归档降为参考);旧任务 T-001~T-024
Owner: user
Revisit Trigger: 若合作边界翻案(从"只优化"变为"可重写/接管")→ 重议工作流形态
Status: active
```

```text
ID: DEC-011
Date: 2026-07-16
Stage: 迭代（无限画布）
Type: user-confirmation
Decision: 无限画布源码迁入本仓 app/ 子目录（rsync 排除 .git/node_modules/release/out/logs/artifacts/settings.json，556MB），作为合作迭代的工作副本。纯增量迁入，manju-studio 现有文件（脚手架代码 + orchestrator 管控 + 规划文档）一律不动、可回退。工作重心从"manju 从零搭"转为"在 app/ 迭代无限画布"。orchestrator/BACKLOG 转为管理无限画布迭代。
Rationale: 用户"直接迁移过来 在我们这个文件夹去迭代"；子目录纯增量最安全可回退；原作者 git 历史仅 2 恢复备份 commit 无迭代价值，不保留。
Pattern-Ref: none
Asset-Ref: none
Source: 用户 2026-07-16 会话；docs/research/2026-07-16-infinite-canvas-teardown.md
Affected Artifacts: app/（新增）、.gitignore、BACKLOG.md
Invalidates: none（manju 产物保留为参考）
Owner: user
Revisit Trigger: 若结构不合意，删 app/ 重来
Status: active
```

```text
ID: DEC-010
Date: 2026-07-16
Stage: 4-build（方向转变，A 级 scope-change）
Type: scope-change
Decision: 【重大方向转变】停止从零搭建 manju-studio（Tauri）。用户朋友已有成熟成品「无限画布 infinite-canvas-workbench」（/Users/zyongzhu/Workbase/menggongchang，Electron，已打包发布 494MB，含 92 个 skill/24 导演风格库/10 知识库/80 模板/OpenCode 引擎/Blender/FFmpeg/无限画布节点编排），朋友邀请用户合作迭代该产品。用户明确指令："不要重复造轮子"。→ manju-studio 的 Stage 4 从零 BUILD 挂起；已产出的 PRODUCT_SPEC/SERVICE_CONTRACT/UI 设计降为"产品思考与迭代方向参考"，不再据此写新代码。工作重心迁往 menggongchang，先做深度拆解再定迭代点。
Rationale: 朋友成品功能深度远超 manju-studio 纸面规划且已验证（npm run verify 全绿、19 组核心单测过）；合作迭代 > 平行重造。
Pattern-Ref: none
Asset-Ref: none
Source: 用户 2026-07-16 会话："我朋友做的 让我合作去迭代他那个产品 让我不要重复造轮子"
Affected Artifacts: 全部 manju-studio 产物（转为参考状态）；工作迁往 /Users/zyongzhu/Workbase/menggongchang
Invalidates: 4-build 全部未完成切片（T-006~T-022 挂起）、3-design 视觉收敛链（manju-studio 专属，挂起）
Owner: user
Revisit Trigger: 若合作未谈拢/朋友产品不适合迭代，可回退激活 manju-studio
Status: active
```

```text
ID: DEC-009
Date: 2026-07-16
Stage: 3-design
Type: user-confirmation
Decision: 沿用 house style（templates/HOUSE_STYLE.md「白底紫魂的数据工作台」，v3.6.15 默认确认制）重写 UI_RULES tokens。项目级覆写两处：① 新增 --cost #b45309 花费专用琥珀色（house style 无此角色，本产品金额是一等公民）；② 等宽场景用 tabular-nums 而非独立 mono 字体（守单字体纪律）。跳过 3-5 张候选探索，直进第 0 步总览图 = 人审②。
Rationale: 用户指示"按 v3.6.15 继续往后推进 ui 重新生成"；house style 为用户已预审的品牌默认，探索轮降级为确认制。
Pattern-Ref: HOUSE_STYLE.md
Asset-Ref: none
Source: 用户 2026-07-16 会话；templates/HOUSE_STYLE.md
Affected Artifacts: UI_RULES.md（重写）、docs/design/assemble_mock_prompts.py（Design system 段换血）
Invalidates: docs/design/mocks/*-v1.png（正式作废，仅存档对比）
Owner: user
Revisit Trigger: 总览图人审②否决 → 回退到 3-5 候选探索制
Status: active
```

```text
ID: DEC-008
Date: 2026-07-16
Stage: 3-design
Type: user-confirmation
Decision: mock v1 全系列（10 张）用户否决：① 风格过暗（"太暗黑了"）② 信息过简（"太简单了"）。依 v3.6.13 追溯判定：UI_RULES §1 视觉 tokens（暗色/DaVinci 对标/高密度紧凑）系 agent 未经人审自拍，视为无效，进入风格探索轮（图→tokens→图三段式）。"过简"的正解 = 回 PAGE_SPEC 补控件清单与示例数据后重装配（密度上限=spec 细致度）。竞品截图 4 张归档 docs/design/references/（功能与信息架构借鉴，非风格指定）。
Rationale: v3.6.13 人审硬门三段式 + 模板第 -1 步（审美要人看图表态，tokens 从选中图归纳）。
Pattern-Ref: none
Asset-Ref: none
Source: 用户 2026-07-16 会话反馈 + 4 张竞品截图
Affected Artifacts: UI_RULES.md（§1 tokens 待重写）、docs/design/mocks/*-v1.png（保留作对比基准）、PAGE_SPEC.md（PAGE-006 待增补）
Invalidates: 3-design gate 05 结论（binding/gate06 结论不受影响）
Owner: user
Revisit Trigger: 风格探索轮人审①选定后，tokens 重写并出总览图走人审②
Status: active
```

```text
ID: DEC-007
Date: 2026-07-16
Stage: 4-build
Type: tradeoff
Decision: HARD-005 PoC 结论采纳：Tauri(WKWebView) 产物墙 macOS 实测 avg 60fps（1500 take、30s 滚动、asset protocol 真实路径），对 30fps 门槛 2 倍裕量——Electron 后备不触发，Tauri 路线确认。T-013 渲染策略定稿：TanStack Virtual 行虚拟(380px/overscan4) + img 封面 + hover 挂 video(同屏≤3, FIFO)。
Rationale: poc/takes-wall/RESULT.md 三组真实测量；变体 A/B 均贴 60fps 上限。
Pattern-Ref: none
Asset-Ref: none
Source: poc/takes-wall/RESULT.md (commit de63735)
Affected Artifacts: PRODUCT_SPEC.md HARD-005 行（视为已解，Windows 验证项留存）
Invalidates: none
Owner: agent（经 DEC-004 授权）
Revisit Trigger: Windows 实机/CI 验证（6 项清单在 RESULT.md）不达标时重开；C/D 加压变体在屏幕解锁环境补跑发现回归时重开
Status: active
```

```text
ID: DEC-006
Date: 2026-07-16
Stage: 4-build (Task Zero)
Type: tradeoff
Decision: 技术栈定稿：Tauri v2 + Rust(stable, cargo workspace) 后端核心；React 19 + TypeScript + Vite + Tailwind v4 + Radix + lucide-react + TanStack(Query/Table/Virtual) 前端；pnpm 包管理；测试 = cargo test(Rust) + vitest(TS)；SQLite=rusqlite、凭证=keyring、文件监听=notify（随切片引入）。
Rationale: DEC-001 已定 Tauri；前端库对齐 UI_RULES；双测试器满足 TDD gate；调研样本 jan(Apache-2.0) 为架构参照。
Pattern-Ref: none
Asset-Ref: none
Source: PRODUCT_SPEC 调研节 + UI_RULES.md
Affected Artifacts: 全部代码
Invalidates: none
Owner: agent（经 DEC-004 授权）
Revisit Trigger: T-020 PoC 失败切 Electron 时重议壳层部分
Status: active
```

```text
ID: DEC-005
Date: 2026-07-16
Stage: 2-contract
Type: user-confirmation
Decision: 确认②（scope envelope）成立：SERVICE_CONTRACT.md 定稿（35 操作契约 + 21 行逐 FR 可行性全 feasible + 供应商映射附录 C），预授权 BUILD 全部切片自治推进。首发通道 = 方舟 Seedance（视频）+ Seedream（图），第二通道 = Vidu；可灵/MiniMax 落选记录在附录 C3。
Rationale: gate 12+15b pass；cross-family 评审 1 blocker + 2 major + 5 minor 全部回改（SERVICE_CONTRACT.review.md）；确认权限来自 DEC-004 用户授权。
Pattern-Ref: none
Asset-Ref: none
Source: SERVICE_CONTRACT.review.md; DEC-004
Affected Artifacts: SERVICE_CONTRACT.md
Invalidates: none
Owner: agent（经 DEC-004 授权）
Revisit Trigger: 附录 C5 的 U1~U5 实测结果与契约假设冲突时，走 CHANGE_IMPACT 流程
Status: active
```

```text
ID: DEC-004
Date: 2026-07-16
Stage: 2-contract（及后续全部阶段）
Type: user-confirmation
Decision: 用户显式授权自治推进（原话："这个产品暂时不需要我来把关 你放开手脚 做好spec拆分和task拆分，全力猛攻！"）。确认②（契约 scope envelope）与确认③（发布签核）委托给 agent 按门禁自决；所有阶段门、跨模型评审、管控留痕照常执行，不因授权而降低。A 级决策（改产品方向/商业模式/砍 SCN）仍暂停等用户。
Rationale: 用户明确要求速度优先；管控面（gates + 跨模型评审 + DECISION_LOG）保证自治推进仍可审计、可回溯。
Pattern-Ref: none
Asset-Ref: none
Source: 用户 2026-07-16 会话 /goal 指令
Affected Artifacts: 全部后续阶段产物
Invalidates: none
Owner: user
Revisit Trigger: 用户任何时候可收回；出现 A 级决策点（方向/商业/砍范围）时自动暂停回问
Status: active
```

```text
ID: DEC-003
Date: 2026-07-16
Stage: 2-contract
Type: tradeoff
Decision: 数据归属三分法：创作数据 = ai-context/ 文件（唯一真相）；运行态（队列/账本/日志索引）= project.db SQLite（可重建衍生态）；凭证 = OS 钥匙串。媒体产物在 media/ 按镜归档，ai-context 只存引用。
Rationale: FR-012 外部 agent 可操作性与 NFR-005 数据主权要求文件为真相；NFR-004 队列幂等需要事务，SQLite 承担但不持有创作数据——删库不丢创作。
Pattern-Ref: none（梵子 ai-context 形态借鉴，见 PRODUCT_SPEC 调研节）
Asset-Ref: none
Source: SERVICE_CONTRACT.md §0
Affected Artifacts: SERVICE_CONTRACT.md
Invalidates: none
Owner: agent
Revisit Trigger: 若出现多设备同步需求（Out of scope 翻案）需重议
Status: active
```

```text
ID: DEC-002
Date: 2026-07-16
Stage: 1-plan
Type: user-confirmation
Decision: 用户签核 PRODUCT_SPEC.md（确认①），原话"认可"。PRODUCT_SPEC.md 自此成为项目宪法。附带 accepted-risk：RAT（Seedance API 真实 key 全链路实测）未在签核前完成（用户未提供 key），风险显式接受。
Rationale: spec 经 cross-family 评审 PASS 且 4 findings 已回改；RAT 缺口不改变纸面契约设计，但必须在确认②（契约签核）前补齐——契约中供应商适配层的轮询/计费/幂等设计需要实测校准。
Pattern-Ref: none
Asset-Ref: none
Source: 用户 2026-07-16 会话："认可"
Affected Artifacts: PRODUCT_SPEC.md, orchestrator/ARTIFACT_MANIFEST.yaml
Invalidates: none
Owner: user
Revisit Trigger: 确认②前 RAT 仍未完成 → 契约中受实测影响的操作（任务提交/轮询/计费）标注 unverified 并作为 BUILD 首切片的第一动作
Status: active
```

```text
ID: DEC-001
Date: 2026-07-16
Stage: 1-plan
Type: user-confirmation
Decision: 产品方向七项确认：① 借鉴梵子但做自有产品设计（不照抄）；② 生成只接云 API，不做任何本地推理；③ 桌面技术栈 Tauri；④ AI 助手采用 ai-context 文件化方案（兼容外部 agent）；⑤ 商业模式 BYO-key 先行、架构预留积分网关；⑥ 首发场景国内漫剧优先，海外/带货为下一代模块；⑦ 纯单机单用户，无服务端。
Rationale: 用户在 AskUserQuestion 中逐项选择；BYO-key+单机使 MVP 周期减半且贴合数据主权差异化。
Pattern-Ref: none（方向级取舍，依据为用户确认与 docs/research 调研）
Asset-Ref: none
Source: 用户 2026-07-16 会话两轮 AskUserQuestion 回答；竞品截图分析
Affected Artifacts: PRODUCT_SPEC.md
Invalidates: none
Owner: user
Revisit Trigger: 商业假设证伪信号（beta 第 30 天检验时点，见 PRODUCT_SPEC Success signals）触发⑤重议；海外/带货模块立项触发⑥扩展
Status: active
```

```text
ID: DEC-000
Date: 2026-07-16
Stage: 1-plan
Type: tradeoff
Decision: Scale triage class = M (SKILL.md 「Scale Triage」). Constitution placeholder: PRODUCT_SPEC.md, due at 1-plan approval.
Rationale: one DEC pre-authorizes the class's stage merges/skips; no per-stage skip DECs needed.
Pattern-Ref: none(分诊规则本身即依据)
Asset-Ref: none
Source: tools/init-project.sh
Affected Artifacts: orchestrator/ARTIFACT_MANIFEST.yaml
Invalidates: none
Owner: user
Revisit Trigger: project outgrows class M (e.g. real users appear on an S project)
Status: active
```
