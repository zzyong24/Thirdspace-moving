# 任务看板 · 无限画布迭代

> 单一执行真相。宪法/定位详见 [PRODUCT_POSITIONING.md](PRODUCT_POSITIONING.md)。
> 合作边界：朋友的成熟产品，**只优化不重写、不接管**（固化 commit `4d245c2`）。
> 工作目录 = **项目根**（梵子画布工程已扁平化，DEC-012；不再是 `app/`）。
> 铁律：完成 = 有真实 git commit + 文件核实，不采信未经验证的完成声明。改**数据/架构**的任务开工前须过 spec-review（verdict≠FAIL）。

## ✅ 已完成（git 核实）

| ID | 任务 | commit |
|---|---|---|
| C-001 | mac 移植：平台适配去 Windows 硬编码，electron 在 mac 真启动，19 单测绿；**冒烟脚本去 electron.exe 硬编码 + mac 干净退出，启动冒烟 errors:[] 绿** | `580d982` + `0c04657` |
| mac 兼容 | verify 套件全面去 Windows 假设：3 处 electron.exe 硬编码、app.close 挂起、package-layout/recovery 平台化跳过；**verify 功能层全绿(0 漏洞)，启动冒烟绿** | `d1d3b12` |
| C-014 | **opencode 引擎 mac 通路**(DEC-013)：provision mac arm64 二进制(1.17.4) + opencode-process 二进制名解析平台化(Windows 分支不变) + check 断言同步；**mac e2e：真起 serve、认证 /config 通过** | 本次 |
| 基建 | 迁入梵子画布 → 扁平化到根 → 方向转变/清场 → harness 重初始化(迭代现存模式) | `4c04db6`/`5e93ef0`/`42e354b`/`50b4af0`/`2d492e5` |

## 📋 待办（优先级序）

| ID | 任务 | 类型 | 审核 |
|---|---|---|---|
| C-015 | **mac 打包分发**(DEC-013 后续)：electron-builder 加 --mac target + 签名/公证 + 打包态 node-bin 捆绑 mac node(MCP 用) + extraResources per-platform；产出可分发 .app/.dmg | 移植/打包 | — |
| C-013 | 修 mac autosave：复现 renderer 自动保存路径在 mac 是否失效（fs 桥路径分隔符归一 + 保留穿越防护，不碰 renderer bundle）。注：显式 saveCanvas 冒烟已证往返正常，待查的是 debounce 自动保存那条路 | 修bug | — |
| C-002 | 密钥加密：providers.apiKey 走 safeStorage `enc1:` + 明文平滑迁移 | 安全 | — |
| C-003 | 主进程 TS 收尾：先迁 security-guards / mcp-bridge-file / quit-flush-sync（测试已存在，零行为改动）| 重构 | — |
| C-004 | UI 自动化回归：ui-smoke 扩为 建工程→加节点→保存→重载 | 工程化 | — |
| C-006 | 平台审核风险扫描（差异化，官方也无）：发布前敏感词+平台规则扫描挂进管线 | 补功能 | 待审 |
| C-007 | 镜头多 take 管理（差异化）：每镜 takes 数组 + 采纳/回滚 | 补功能 | 待审 |
| C-009 | 真·多供应商 UI（数据层已有，UI 锁单站）：放开 providers 数组 | 补功能 | 待审 |
| C-005 | renderer 拆包（重活，解锁一切 renderer 级迭代）：235k 行 bundle 提 provider/settings/管线为独立 TS + vite | 重构 | — |

> `待审` = 改数据/架构，开工前须过 spec-review，否则 backlog-guard hook 阻断标 🔨。

## ⚠️ 待用户拍板

- **`mumu-lhl/fanzi-workbench` 仓库 404**（并发会话记录）：若那是朋友的真·源码仓，迭代基础也许应以它为准 —— 需你确认是否存在/给访问权，再定要不要换基线。
- **一张竞品/参考截图未读出**，需你补关键点。

## 🗑️ 作废（误报纠正 / 方向废止）

- 并发会话（Fable，session `518c4c33`，已关闭）曾把若干项报"已完成"，git 核实**部分未落地**已回退；其留下的看板把工作目录写成 `app/`、引用不存在的 `PROJECT.md` 与 commit `9e2f890`，本次已按磁盘现实纠正。
- manju 从零搭 T-001~T-024 全部废止（DEC-010，脚手架已删、规划归档 `docs/archive/manju-from-scratch/`）。审计历史见 `orchestrator/DECISION_LOG.md`。
