# manju-studio 任务看板(BACKLOG)

> **单一执行真相。每个会话必读(SessionStart hook 自动注入)。** 规则见项目 `AGENTS.md` / SKILL.md Harness Control Plane。
> 状态:📋 待办 · 🔨 进行中 · ✅ 完成 · ⏸️ 搁置。
> 读取顺序:**本看板 → 任务引用的 SPEC → 代码**。
> 铁律:需求即任务(提了就建,别只活在对话里);开工从看板顶取并改 🔨;做完改 ✅+提交;**禁止 P0/P1 分级、禁止多阶段执行**,任务清楚即起 Workflow/并行 subagent 一次做完;改方向/架构/数据归属的 SPEC **过审(spec-review gate,verdict≠FAIL)才准开工**。


> ⏸️ **2026-07-16 方向转变（DEC-010）**：停止从零搭 manju-studio，转为合作迭代朋友的成品「无限画布」(/Users/zyongzhu/Workbase/menggongchang)。以下 T-006~T-022 全部挂起；本产品规划物降为迭代参考。工作重心迁往 menggongchang。

## 🔨 进行中 / 📋 待办(按执行顺序,从上往下取)

| ID | 任务 | 状态 | 文档 | 审核 | 一句话 |
|---|---|---|---|---|---|
| T-001 | Stage 1 PLAN：PRODUCT_SPEC 撰写 + 跨模型评审 + 用户签核（确认①） | ✅ | [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | PASS | 评审 PASS（4 minor 已回改，见 [review](PRODUCT_SPEC.review.md)）；待 RAT 实测 + 用户签核 |
| T-002 | Stage 2 CONTRACT：服务契约 + 逐 FR 数据链路可行性 | ✅ | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | CONCERNS(已处理) | 35 操作 + 21 行可行性全 feasible；评审 blocker/major 全回改；确认②=DEC-005 |
| T-003 | Stage 3 DESIGN：UI_RULES + PAGE_SPEC（binding 全覆盖） | ✅ | [PAGE_SPEC.md](PAGE_SPEC.md) | — | 11 页 binding 双向 0 悬空；错误码×展示态全枚举覆盖；gate06/05 pass |
| T-004 | S0·Task Zero：Tauri v2+React19 脚手架、cargo/vitest 双测试器绿基线、typed api adapter 骨架、ai-context schema 类型（Rust+TS 同源） | ✅ | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | 首片前置（project-bootstrap） |
| T-005 | S1·项目域：API-001/002/003 + ai-context 目录生成 + PAGE-001 首页 + PAGE-002 工作台骨架（导航/顶栏） | ✅ | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-001；含 E_NOT_PROJECT/E_SCHEMA_NEWER 展示态 |
| T-006 | S2·剧本域：API-004/005 + 章场树 + PAGE-003 剧本页 | 🔨 | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-002；200k 上限 + 编码错误展示态；⚠️ W2 因限额中断，worktree 保留待续跑 |
| T-007 | S3·LLM 适配层：OpenAI-compatible 客户端 + 结构化输出抽取-校验-重试共用封装 + logs/ 全链路日志（NFR-001） | ✅ | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | 契约 §3；storyboard/assets/prompts/assistant 的共同地基 |
| T-008 | S4·分镜切片：API-006(任务级抽象+分批上下文包)/007/008 + PAGE-005 分镜表（虚拟表格） | 🔨 | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-003 + HARD-006；依赖 S3；⚠️ W2 因限额中断，worktree 保留待续跑 |
| T-009 | S5·资产提取：API-009/010 + PAGE-004 资产库（卡片墙/详情） | 🔨 | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-004；依赖 S3；⚠️ W2 因限额中断（已到红测试阶段），worktree 保留待续跑 |
| T-010 | S6·生成引擎核心：ProviderAdapter trait + ArkImageAdapter + SQLite 队列/intent 账本/预算护栏/断点恢复 + API-018~021/029/030/033 + PAGE-007 生成中心 + PAGE-010 设置(供应商) | 📋 | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | FR-008/009 + HARD-003/004；keyring；测试用 mock provider，真通道走 T-019 |
| T-011 | S7·参考图与锁定：API-011(四格/candidates)/012 + 资产 TakeGrid + 锁定流 | 📋 | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-005 + HARD-001 底线方案；依赖 S6 |
| T-012 | S8·提示词编译链：API-013(三段管线+golden回归集)/014~017 + PAGE-006 工作台 + skill 规则库 vendor | 📋 | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | FR-006/007 + HARD-002；依赖 S3/S5；**vendor 前须 ASM-001 书面授权（T-021）** |
| T-013 | S9·视频生成与产物墙：ArkVideoAdapter + API-022/023(尾帧串联) + PAGE-008 产物墙 | 📋 | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-010；依赖 S6 + T-020 PoC 结论 |
| T-014 | S10·导出：ffmpeg sidecar + API-024/025/026 + PAGE-009 导出页 | 📋 | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-011；依赖 S9 有真产物 |
| T-015 | S11·助手与 ai-context 开放性：API-027/028/034/035 + PAGE-011 面板 + 文件监听/写确认 | 📋 | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-012/013；依赖 S3；AC-006 双路径验收 |
| T-016 | S12·合规扫描：API-031 + 规则库(国内平台规范整理) + RiskBadge 联动 | 📋 | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-014；依赖 S8 |
| T-017 | S13·设置完善与日志查看器：API-032 + PAGE-010 剩余分区 + 出网白名单 capability 锁定（契约 §6 policy 消费点） | 📋 | [PAGE_SPEC.md](PAGE_SPEC.md) | — | FR-015 + NFR-005 |
| T-018 | S14·第二通道 VidUAdapter：可替换性证明（capabilities 声明差异吸收） | 📋 | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | 附录 C3；依赖 S6 |
| T-019 | RAT 实测：附录 C5 U1~U5（方舟试用额度/列表查询对账/轮询间隔/Vidu URL 有效期/组图一致性） | ⏸️ | [SERVICE_CONTRACT.md](SERVICE_CONTRACT.md) | — | **等用户提供 API key**（唯一外部依赖）；到手即置顶执行，结论回填契约 C5 |
| T-020 | HARD-005 PoC：Tauri 产物墙性能（500镜×3take ≥30fps 双平台）；>5 工作日不达标切 Electron | ✅ | [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | — | S9 前必须出结论；用合成视频素材，不依赖真 API |
| T-021 | ASM-001：取得朋友 4 个 skill 仓库的书面商用授权，存 docs/legal/ | ⏸️ | [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | — | **等用户微信截图**；未取得则 T-012 规则库改自研重写 |
| T-022 | 产品整体性审计（每 ~10 片跑 product-audit，先到先跑） | 📋 | — | — | 3-5 页真数据走查，按根因立任务 |
| T-024 | UI 视觉设计稿：按 UI_RULES 用 Stitch 生成 11 页高保真设计（核心 6 页优先），设计定稿回写 UI_RULES/PAGE_SPEC，后续切片按稿实现 | 🔨 | [UI_RULES.md](UI_RULES.md) | — | v1 系列 10/10 出齐；用户初审（2026-07-16）：过暗+过简，风格方向**待用户外部讨论后拍板**——在此之前不动 UI_RULES/不重生成/不进 Stitch；gate06 binding 结论仍有效 |
| T-023 | shared 词表归拢：STAGE_PROGRESS_LABEL 与时间格式 util 从 pages/ 迁入 src/shared/vocabulary.ts（唯一定义处） | ✅ | [UI_RULES.md](UI_RULES.md) | — | T-005 上报；W2 开波前随 shared hoist 一并做 |

> 审核列:`—` 免审(琐碎)/ `待审` / `PASS` / `CONCERNS(已处理)` / `FAIL`(评审未过,修改 spec 后重审)。改方向/架构/数据归属的任务,开工前此列须为 PASS 或 CONCERNS(已处理);`待审`/`FAIL`/裸 `CONCERNS` 标 🔨 会被 backlog-guard hook 阻断。

## ✅ 已完成(粗粒度,倒序)

| 任务 | 文档 |
|---|---|
| <已完成功能> | <spec> |
