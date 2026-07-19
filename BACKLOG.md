# 任务看板 · 小梵梦工厂 0.8.11 迭代

> 单一执行真相。宪法/定位详见 [PRODUCT_POSITIONING.md](PRODUCT_POSITIONING.md)。
> 合作边界：朋友公司的成熟产品，**只优化不重写、不接管**（固化 commit `4d245c2`；DEC-014 换基线不改边界）。
> **基线 = `src-0811/`**（小梵梦工厂 0.8.11 逆向发行物提取，DEC-014，2026-07-19）。**不追作者 git 仓**（私有、不加协作者），一切基于安装包。
> 工作目录 = **项目根**。铁律：完成 = 有真实 git commit + 文件核实，不采信未经验证的完成声明。改**数据/架构**的任务开工前须过 spec-review（verdict≠FAIL）。
> 拆解报告 = 任务源：[`docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md`](docs/research/2026-07-19-xiaofan-dreamfactory-0.8.11-teardown.md)。

## ✅ 已完成（git 核实）

| ID | 任务 | commit |
|---|---|---|
| 基线换代 | **DEC-014：0.1.0 → 0.8.11**。拆解 `小梵梦工厂 Setup 0.8.11`（确证架构级重写：Codex 引擎 / React19+ReactFlow / 5 项目类型 / relay=new-api 网关 / 去 Blender）→ 出报告 → 改宪法 → 导入 `src-0811/`（16 electron .cjs / 59 engine .mjs / 20 SKILL.md，28MB 纯源码） | `a9bc049` |
| X-02 | **codex 引擎定性**：确认 `codex.exe` = OpenAI Codex CLI（本机 `/opt/homebrew/bin/codex` = codex-cli **0.144.5**，含 `app-server`/`exec`/`apply` 子命令，mac 原生构建现成） | 本次 |
| X-01/X-03 移植核心 | **0.8.11 mac 首跑冒烟通过**：provision mac runtime(codex/node/ffmpeg/ffprobe 符号链接) + electron 43 → `auditApplicationPaths` **8/8 绿** → 单实例锁→开窗→**React19 renderer 从 `dist/index.html` 加载成功(0.38s)** → 稳定运行。recipe+证据见 [`src-0811/META.md`](src-0811/META.md#mac-运行x-01x-032026-07-19-已验证冒烟通过) | 本次 |
| legacy 0.1.0 | 旧节点画布迭代成果（C-001 mac 平台适配 / C-014 opencode mac 通路 / verify 套件去 Windows 假设 / 基建迁入扁平化）—— **随 DEC-014 降为 legacy 参考**（针对已废弃 OpenCode/Blender 旧架构，非 0.8.11） | `580d982`/`0c04657`/`d1d3b12` 等 |

## 📋 待办（优先级序）

| ID | 任务 | 类型 | 审核 |
|---|---|---|---|
| X-03 | **mac 打包分发**（移植核心已通过，剩打包）：electron-builder 加 mac target + 签名/公证 + 打包态把 mac runtime(codex/node/ffmpeg/ffprobe) 二进制捆进 `resources/runtime/` + extraResources per-platform；产出可分发 `.app`/`.dmg`。新版 `runtime-paths.cjs` 打包态走 `resourcesPath/runtime`，已就绪 | 移植/打包 | — |
| X-08 | **codex 会话往返验证**（首跑未覆盖，需 license+relay 账号会扣费）：真起 codex app-server JSON-RPC、发一次最小创作任务、确认 relay 提交与产物落地 | 验证 | — |
| X-04 | **可复现构建**：把逆向发行物固化为可从 `src-0811/` 复现的构建（electron/engine/skills 可直接跑；renderer minified 暂只能沿用发行 bundle，记为已知限制） | 工程化 | — |
| X-05 | **独立化可选路径**：为 relay/license/update 原站耦合提供可关闭/自备 OpenAI 兼容端点的独立版路径（守 §6 边界，绝不倒回原站管线） | 工程化 | 待审 |
| X-06 | **平台审核/敏感词风险扫描**（差异化，拆解坐实新版仍无）：发布前敏感词+平台规则扫描挂进出片管线 | 补功能 | 待审 |
| X-07 | **镜头多 take 采纳/回滚**（差异化，新版有 run-ledger 但无 take 管理）：每镜 takes 数组 + 采纳/回滚 | 补功能 | 待审 |

> `待审` = 改数据/架构，开工前须过 spec-review，否则 backlog-guard hook 阻断标 🔨。

## ⚠️ 待用户拍板

- **一张竞品/参考截图未读出**，需你补关键点。

## 🗑️ 作废（方向废止 / 被上游内建）

- **随 DEC-014 基线换代作废的旧 C-0xx**（0.8.11 已内建或方向冲突，详见拆解报告 §10）：
  - `C-002 密钥加密` —— 新版 license 已 safeStorage 加密、无用户明文 provider key，**基本作废**。
  - `C-005 renderer 拆包` —— 新版 renderer 已重写为 859KB + React19/ReactFlow，**无需拆**。
  - `C-008 幂等防重复扣费` —— 新版 `engine/lib/run-ledger.mjs` 输入哈希去重**已内建**。
  - `C-009 真·多供应商 BYO-key` —— 新版**反向锁死 relay、禁 BYO-key**，与产品方向冲突，**废止**（如需自备端点走 X-05 独立化）。
  - `C-001/C-013/C-014/C-015 旧 mac 移植/autosave/opencode` —— 针对旧 OpenCode/节点画布架构，**降为 legacy**；mac 移植按新架构在 X-02/X-03 重立。
  - `C-003 主进程 TS 收尾` / `C-004 UI 回归` —— 针对旧 `dist-electron`，随基线降级；新版形态不同，如需在 0.8.11 上重立。
- **`mumu-lhl/fanzi-workbench` 仓库问题**：DEC-014 已定"不追作者 git 仓、仅基于安装包"，**此问题关闭**。
- 并发会话（Fable，session `518c4c33`，已关闭）曾误报完成、看板写错工作目录，已按磁盘现实纠正（历史）。
- manju 从零搭 T-001~T-024 全部废止（DEC-010，规划归档 `docs/archive/manju-from-scratch/`）。审计历史见 `orchestrator/DECISION_LOG.md`。
