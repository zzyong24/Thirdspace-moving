# 产品定位与合作边界（宪法 / Constitution）

> 本文件是**迭代现存模式**下的单一真值(constitution)。每一条 SPEC / 每一个迭代任务都对照本文判定:*是否符合定位、是否越过合作边界*。
> 读取顺序:**BACKLOG → 任务引用的 SPEC → 代码**。
> 建立依据:DEC-010(方向转变)、DEC-011(源码迁入)、DEC-012(重新初始化到迭代现存模式 + 扁平化)、**DEC-014(基线换代:0.1.0 → 0.8.11)**。合作边界固化于 commit `4d245c2`。
> **⚠ 基线已换代(DEC-014, 2026-07-19)**:迭代对象从旧节点画布 `0.1.0` 切到 **小梵梦工厂 `0.8.11`(shotfun-rebuild)**。本文已按 0.8.11 拆解事实重写。旧 0.1.0 相关表述见 git 历史。

---

## 0. 一句话定位

**小梵梦工厂(XiaofanDreamFactory / `shotfun-rebuild` 0.8.11)是用户朋友公司的成熟已上线产品;我们的角色 = 帮它做工程化 + 补功能真空的增量优化,不重写、不接管、不据为己有。**

---

## 1. 产品是什么(不是我们造的)

- **形态**:桌面端(Electron)**自主 AI 制片人**——用户把剧本/图片/音频/视频/一句想法交给它,它自动理解需求、制定方案、推进到成片,**付费前只确认一次**。面向国内漫剧/AI 视频创作(短剧/转绘/口播/电商)。
- **技术栈(0.8.11 拆解确证)**:
  - **Agent 引擎 = OpenAI Codex**(`resources/runtime/codex/codex.exe`,app-server / JSON-RPC over stdio,并行会话:1 会话=1 codex 进程)。配自定义 `relay` model provider + 自家 skills + `engine/*.mjs` 工具集;禁用 codex 内置 `.system` 技能。
  - **前端 = React 19 + @xyflow/react(React Flow v12)**,renderer 精简为单 bundle(859KB minified,无 sourcemap)。
  - **能力流水线 = 59 个 `engine/*.mjs` 工具**(identify-assets → gen-image/gen-image-edit → gen-video → tts/asr → analyze-video → assemble…)+ ffmpeg/ffprobe。
  - **skill 体系 = 20 个 Agent Skills(SKILL.md 渐进披露,共 21 skill 目录含 `_shared`)**,键石契约 `_shared/xiaofan-runtime-adapter.md`。
- **首页 5 项目类型**(`project-skill-rules.json`):`universal`(AI 制片人,推荐入口) / `drama-gen`(短剧短片) / `drama-redraw`(转绘视频) / `koubo`(口播视频) / `ecommerce`(电商视频)。
- **变现内核**:`relay` = **new-api 聚合网关**(`api.fanziai.com/v1`,`/v1/models`+`/api/pricing`,按秒/按次/按量计费),路由 sora_2/kling_3/seedance sd2.0/gpt-image2/nano2/seedream5/gemini-3.5-flash 等最新款。授权 = **卡密/license(safeStorage 加密)+ relay 登录 token**;**用户不自带第三方 key**(禁 BYO-key,全走 relay)。
- **版本事实**:`name: shotfun-rebuild`、`version: 0.8.11`、后端 `api.fanziai.com`、license 与旧梵子画布**字节兼容**(同公司)。**官方仍纯 Windows 发行**(codex.exe/node.exe/ffmpeg.exe,全包 0 个 mac 特征),但**代码层跨平台抽象已就绪**(`runtime-paths.cjs` 平台分支、D 盘硬编码清零)。
- **血缘**:产品把上游"**作者**(ShotFun,`open.shotfun`/`shotfun.cn`)"的作者能力**适配重写**到 fanzi 自家 relay(适配层主动拦截直连旧 ShotFun Provider)。
- **拆解报告**:[`docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md`](docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md)(任务源 = §10 BACKLOG 影响表)。
- **源码基线**:`src-0811/`(逆向发行物提取的 first-party 源码;**非作者 git 仓**——朋友仓私有不加协作者,DEC-014 定为"仅基于安装包")。

## 2. 合作边界(🤝 硬约束,不可越)

用户 2026-07-16 固化(commit `4d245c2`),DEC-014 基线换代**不改边界**:

- ✅ **只做优化**:让它更好用 / 更健康的增量 —— 跨平台移植、修 bug、补功能真空、工程化。
- ❌ **不重写**:不推翻核心架构(Codex 引擎 / relay 网关 / skill 契约 / 5 项目类型)、不重造已成熟能力。
- ❌ **不接管 / 不据为己有**:这是朋友公司的产品,我们是合作迭代方。
- ❌ **不追作者 git 仓**(DEC-014):朋友仓私有、不加协作者;一切基于安装包逆向物,改动供其知悉/复核。
- 任何改**方向 / 架构 / 数据归属**的任务,开工前须过 spec-review gate(verdict ≠ FAIL)。
- ⚠ 触及 relay/license/update 原站管线的改动一律**排除在独立化范围外**(见 §6)。

## 3. 我们补什么(迭代方向 = 它最缺的)

任务源 = 0.8.11 拆解报告 §10 影响表,落为 BACKLOG「小梵梦工厂 0.8.11 迭代」章节。**0.8.11 已内建/作废旧 backlog 约半数**(幂等 C-008、密钥 C-002、renderer 拆包 C-005 均已由上游解决;mac 移植 C-001/C-014/C-015 被平台抽象大幅简化),故迭代方向收敛为两类:

1. **工程化真空**(新版仍缺):mac 打包分发(provision 三件套 mac 二进制 + electron-builder mac target + 验证 codex mac 通路)、把逆向发行物固化为可复现构建、独立化(去 relay/license/update 原站耦合的可选路径)。
2. **功能真空**(新版完全没有,差异化护城河,拆解坐实仍空白):平台审核/敏感词风险扫描(旧 C-006)、镜头多 take 采纳/回滚(旧 C-007)。

> 具体活跃队列见 BACKLOG。改数据/架构的差异化任务须过 spec-review。

## 4. 工作流形态(迭代现存模式,非从零搭)

- 本项目**不走从零式 PLAN→CONTRACT→DESIGN 全量重规划**——产品已成熟已上线,从零纸面化其既有设计会违反「只优化不重写」边界。
- **每个迭代任务 = 一个垂直切片**:改数据/架构的自带轻量契约 + spec-review + TDD(红→绿证据);纯工程化/修 bug 走下限门。
- **基线 = `src-0811/`**(逆向提取的 0.8.11 first-party 源码)。对照它读架构、定切片;改动以"Windows 行为不变的跨平台/工程化增量"为准绳。
- manifest 五阶段:1-plan = 本定位文档(DEC-010/011/014 确认);2-contract / 3-design = accepted-risk(0.8.11 既有架构与 house style 为基线,per-task 增量);4-build = 持续切片循环(当前所在);5-ship = 各切片集成 + 发布。

## 5. 历史规划物的地位(降级为参考)

- **manju-studio 从零搭产物**(`PRODUCT_SPEC / SERVICE_CONTRACT / PAGE_SPEC / UI_RULES`)已归档至 `docs/archive/manju-from-scratch/`,降为产品思考参考(DEC-010),不据此写新代码。
- **旧 0.1.0 基线**(dist-electron / src-recovered / opencode-engine / opencode-bin / node-bin / blender + 其 scripts/test verify 套件)自 DEC-014 起**降为 legacy 参考**(针对已废弃的 OpenCode/Blender 旧架构)。恢复历史见 `docs/RECOVERY_STATUS.md`;版本对比见 `docs/research/2026-07-16-fanzi-2.5.104-vs-recovered.md`。

## 6. 原站耦合边界(可借鉴 vs 绝不倒回)

0.8.11 是带账号/卡密/自更新的完整商业版,以下存在于产品、**做独立版必须继续排除**:

| 原站耦合 | 位置 | 处置 |
|---|---|---|
| relay 变现网关(new-api) | `relay-model-catalog.cjs` + `api.fanziai.com/v1` | ❌ 不倒回;独立版需自备 OpenAI 兼容端点 |
| license 卡密验证(每 60s 复验 + 设备绑定) | `license-service.cjs` + `api.fanziai.com/license/verify` | ❌ 不倒回 |
| 自更新拉装 | `update-service.cjs` + `api.fanziai.com/xiaofan-updates/latest.json`(仅 Windows .exe) | ❌ 不倒回;独立版走手动/GitHub Releases |

**可借鉴 = 功能实现**(Codex app-server 集成范式、run-ledger 幂等账本、runtime-paths 平台抽象、relay 模型分类/计费逻辑、skill 适配契约纪律、59 engine 工具流水线拆分);**绝不倒回 = 卡密/relay/自更新的原站管线**。

---

_维护:定位/边界变化必须先改本文并记 DEC,再动下游任务。_
