# 梵子画布迭代 任务看板(BACKLOG)

> **单一执行真相。每个会话必读(SessionStart hook 自动注入)。** 规则见项目 `AGENTS.md` / SKILL.md Harness Control Plane。
> 状态:📋 待办 · 🔨 进行中 · ✅ 完成 · ⏸️ 搁置。
> 读取顺序:**本看板 → `PRODUCT_POSITIONING.md`(宪法) → 任务引用的文档 → 代码**。
> 铁律:需求即任务(提了就建,别只活在对话里);开工从看板顶取并改 🔨;做完改 ✅+提交;**禁止 P0/P1 分级、禁止多阶段执行**,任务清楚即起 Workflow/并行 subagent 一次做完;改**方向/架构/数据归属**的任务须过 spec-review gate(verdict≠FAIL)才准开工。
> 🤝 **合作边界(固化,commit `4d245c2`)**:梵子画布是朋友的成熟产品,**我们只做优化,不重写、不接管、不据为己有**。见宪法 §2。

---

## 🎬 无限画布迭代（主线；宪法 = PRODUCT_POSITIONING.md；任务源 = docs/research/2026-07-16-infinite-canvas-teardown.md §6）

> 工作目录 = 项目根（梵子画布工程已扁平化到根，DEC-011/DEC-012）。合作定位：补它最缺的**工程化 + 4 个功能真空**，不重造它已有的成熟能力。

| ID | 任务 | 状态 | 类型 | 审核 | 一句话 |
|---|---|---|---|---|---|
| C-001 | **mac 跑起来**：平台适配层（缓存根/settings/ffmpeg/Blender/MoMask 探测去 Windows 硬编码）+ npm scripts 去 `set` 语法 + npm install + build/check/单测绿 + electron 启动冒烟 | 🔨 | 补功能/移植 | — | 合作第一步；拆解 §6 #3；平台适配层+build/check/单测已绿(commit 580d982)，待 electron 启动冒烟收尾 |
| C-002 | 密钥加密恢复：重启启用 safeStorage enc1: 通路（代码已在 security-guards.js:198-208） | 📋 | 修bug/安全 | — | 明文 sk- key 是硬伤；#4 |
| C-003 | 主进程 TS 迁移收尾：先迁 security-guards/mcp-bridge-file/quit-flush-sync（测试已存在，零行为改动） | 📋 | 重构 | — | 消灭混合目录；#1 |
| C-004 | UI 自动化回归补做：ui-smoke.mjs 扩为"建工程→加节点→保存→重载"（mac 无 Windows 截图问题） | 📋 | 工程化 | — | 安全网；#9 |
| C-005 | renderer 反混淆拆包：从 235k 行 bundle 提取 provider/settings/管线为独立 TS 模块 + vite 工程 | 📋 | 重构 | — | 解锁一切 renderer 迭代；#2（重活） |
| C-006 | 平台审核风险扫描（它完全没有）：发布前敏感词+平台规则扫描，挂进管线 | 📋 | 补功能 | 待审 | 差异化；#6；改管线数据流→须 spec-review |
| C-007 | 镜头多 take 管理：A/B 对比从临时草稿改为每镜 takes 数组+采纳/回滚 | 📋 | 补功能 | 待审 | 重roll 最高频；#7；改数据模型→须 spec-review |
| C-008 | 生成步骤级幂等防重复扣费：付费生成落请求指纹，重试先查本地 | 📋 | 修bug | — | 直接省钱；#8 |
| C-009 | 真·多供应商+BYO-key：providers 数组 UI 从单站锁定放开 | 📋 | 补功能 | 待审 | 依赖 C-005；#5；改数据模型→须 spec-review |
| C-010 | 提示词版本历史+回滚：基于 pskill sha+diff 半成品补全 | 📋 | 补功能 | — | #11 |
| C-011 | 拆遗留原站通道：删/改 publish:upload、update:*、登录充值 UI | 📋 | 重构 | — | 减攻击面/法务；#10 |
| C-012 | sandbox 开启 + preload 能力面收敛 | 📋 | 安全 | — | #12 |

> 第一个月路径：C-001 跑起来 → C-002 密钥 + C-003 TS 收尾 → C-004 回归护栏 → 并行 C-005 拆包 + C-006/C-007 功能差异化。
> 审核列:`—` 免审(工程化/修bug,琐碎)/ `待审` / `PASS` / `CONCERNS(已处理)` / `FAIL`。改**方向/架构/数据归属**的任务开工前此列须 PASS 或 CONCERNS(已处理);`待审`/`FAIL`/裸 `CONCERNS` 标 🔨 会被 backlog-guard hook 阻断。

## ✅ 已完成（倒序）

| 任务 | 说明 |
|---|---|
| 扁平化迁移 | 梵子画布工程从 app/ 上移到项目根(commit 50b4af0) |
| 清场归档 | manju 从零搭 SPEC 归档 docs/archive/manju-from-scratch/ + 删旧工程(commit 42e354b) |

---

> 📦 **历史**:从零搭 manju-studio 阶段(DEC-000~009,任务 T-001~T-024)已随 DEC-010 方向转变废止,规划物归档 `docs/archive/manju-from-scratch/`,降为迭代参考。审计历史见 `orchestrator/DECISION_LOG.md`。
