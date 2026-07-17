# 任务看板 · 无限画布迭代

> 单一执行真相。详见 [PROJECT.md](PROJECT.md)。
> 合作边界：朋友的产品，**只优化不重写**。工作目录 `app/`。
> 铁律：完成 = 有真实 git commit + 文件核实，不采信未经验证的完成声明。

## ✅ 已完成（git 核实）

| ID | 任务 | commit |
|---|---|---|
| C-001 | mac 移植：去 Windows 硬编码，electron 在 mac 真启动，19 单测绿 | `580d982` |
| — | 迁入 app/ + 方向转变 + 清理 + PROJECT.md | `4c04db6`/`5e93ef0`/`9e90748`/`9e2f890` |

## 📋 待办（优先级序）

| ID | 任务 | 类型 |
|---|---|---|
| C-013 | 修 mac autosave 失效：fs 桥路径分隔符归一 + 保留穿越防护（不碰 renderer bundle） | 修bug |
| C-002 | 密钥加密：providers.apiKey 走 safeStorage `enc1:` + 明文平滑迁移 | 安全 |
| C-003 | 主进程 TS 收尾：先迁 security-guards / mcp-bridge-file / quit-flush-sync | 重构 |
| C-004 | UI 自动化回归：ui-smoke 扩为 建工程→加节点→保存→重载 | 工程化 |
| C-006 | 平台审核风险扫描（差异化，官方也无） | 补功能 |
| C-007 | 镜头多 take 管理（差异化） | 补功能 |
| C-009 | 真·多供应商 UI（数据层已有，UI 锁单站） | 补功能 |
| C-005 | renderer 拆包（重活，解锁一切 renderer 级迭代） | 重构 |

## ⚠️ 待用户拍板

- `mumu-lhl/fanzi-workbench` 仓库 404 — 若是真源码，迭代基础应迁过去（见 PROJECT.md §6）。
- 一张截图未读出，需补重点。

## 🗑️ 作废（误报纠正）

C-002/C-013/C-014/进展快照 曾报"已完成"，git 核实**均未落地**，已回退为待办。manju 从零搭 T-001~T-024 全部作废（DEC-010，脚手架已删、规划归档 docs/archive/）。
