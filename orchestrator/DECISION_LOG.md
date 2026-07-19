# Decision Log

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
