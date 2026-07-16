# PAGE_SPEC — manju-studio 页面契约（binding 全覆盖）

- Stage: `3-design` | Status: `draft` | Upstream: PRODUCT_SPEC（IA-001~011）+ SERVICE_CONTRACT（API-001~035）+ UI_RULES.md
- 纪律：**No API, no UI**——binding 列只允许 `API-xxx` / `planned(可见「规划中」标)` / `static`。本文件 0 个 planned（契约已全覆盖）。
- 每页默认继承：AsyncState 三态封装、§5 错误展示规约、API-034 外部变更提示条。

## PAGE-001 首页/项目列表（IA-001）

用途：项目入口。布局：最近项目卡片墙 + 新建按钮 + 模板入口（读 StyleTemplate 列表）。

| 控件/交互 | binding |
|---|---|
| 最近项目列表（含最后打开时间） | API-003 |
| 新建项目（弹窗：名称/位置/模板） | API-001 |
| 打开项目（卡片点击 / 选目录） | API-002 |
| 模板选择下拉（StyleTemplate） | static（随 API-001 的 template_id 提交） |
| 打开失败（E_NOT_PROJECT/E_SCHEMA_NEWER） | 区块 ErrorState + 指引 |

## PAGE-002 项目工作台骨架（IA-002）

用途：流水线导航 + 全局顶栏。布局见 UI_RULES §2。

| 控件/交互 | binding |
|---|---|
| 阶段导航完成度徽标（六阶段） | API-002 返回的各域摘要（打开时）+ API-033/034 增量刷新 |
| 顶栏任务小组件（运行数/累计花费） | API-021（轮询缓存）+ API-033 |
| 顶栏 BudgetBar | API-021 聚合（账本 + 运行中预估） |
| 外部变更提示条（"项目文件已被外部修改"→刷新） | API-034 |

## PAGE-003 剧本页（IA-003）

用途：FLOW-001 前半。布局：左章场树 + 右正文编辑器 + 顶部统计。

| 控件/交互 | binding |
|---|---|
| 导入剧本（文件选择/粘贴，txt/md） | API-004 |
| 覆盖导入二次确认（写明将替换现有剧本） | static（确认后走 API-004） |
| 正文编辑 + 保存 | API-005 |
| 章场树增删改（拖拽合并/拆分章节） | API-005（章场树 patch） |
| 字数/章场统计条 | API-002 摘要 + API-005 返回 |
| 「生成分镜」主 CTA（跳 PAGE-005 并预填 scope） | static（导航；提交在 PAGE-005） |
| E_TOO_LARGE / E_ENCODING | inline 字段错 + 指引 |

## PAGE-004 资产库（IA-004）

用途：FLOW-002。布局：类型 tab（角色/场景/道具）+ 卡片墙 + 详情抽屉。

| 控件/交互 | binding |
|---|---|
| 「从剧本提取资产」CTA | API-009 |
| 资产卡片墙（名称/缩略/锁定状态/引用镜数） | API-002 摘要 + assets.json 读取 |
| 资产编辑（名称/描述/外观要点） | API-010 |
| 生成参考图（四格/单张，n 组候选，**显示预估花费**） | API-011 |
| 参考图 TakeGrid 选定 → 锁定 | API-012 |
| 引用镜清单（点击跳分镜表定位） | static（shots.json 反查，App 内导航） |
| 提取进行中/失败态 | API-033（task 事件） |
| 未锁定资产告警徽标（下游编译依赖） | static（assets.json 派生） |

## PAGE-005 分镜表（IA-005）

用途：FLOW-001 后半 + FR-014 风险标记展示。布局：虚拟化表格（500 镜流畅，NFR-003）+ 单镜详情抽屉。

| 控件/交互 | binding |
|---|---|
| 「生成分镜」（scope：全部/选定章；batch 进度） | API-006 + API-033 |
| 生成冲突提示（已有任务运行中） | E_TASK_CONFLICT → 任务级错误展示 |
| 表格行内编辑（八字段） | API-007 |
| 拆分/合并镜 | API-008 |
| 镜行 RiskBadge + 风险原因悬浮 | API-031 结果（shots.json 风险标记） |
| 「合规扫描」按钮 | API-031 |
| 定稿标记（镜/批量） | API-007（status patch） |
| 行级「查看提示词」→ PAGE-006 定位 | static（导航） |

## PAGE-006 提示词工作台（IA-006）

用途：FLOW-003 核心页。布局（v2，DEC-008 增补）：**左侧镜列表迷你栏（120px，全镜状态点速览+点击跳转+当前高亮）** + 中央 ShotCard 卡片流（虚拟列表）+ **顶部两级工具条**（一级：模式与编译；二级：二次润色条）+ **底部状态统计栏**；每卡左缘带 9:16 分镜缩略图（有产物时）。

| 控件/交互 | binding |
|---|---|
| 模式切换「图片(逐镜) \| 视频(按组)」分段控件 | static（视图切换；数据同源 prompts/*.json） |
| 「一键编译」（scope/channels 选择） | API-013 |
| 「全部重生」（整片重编译，带二次确认与费用提示） | API-013（scope=all） |
| 「撤回」（回滚最近一次批量变更） | API-017（批量语义） |
| 「已自动保存」状态标记 + 「保存」 | static（写路径本就落盘，标记为状态回显） |
| 二次润色工具条：模板下拉 + **「额外要求(可选)」输入框**（如"更暗、加强动作、强调某角色"）+ 「全部润色」/「只润未润色」复选 | API-015（template_id + extra_hint + only_unpolished） |
| 「AI 审核并修正」（单卡/批量） | API-016 |
| 镜列表迷你栏（状态点：已编译/润色/告警/未编译四态） | static（prompts/*.json 派生） |
| 未锁定资产占位告警（卡片黄条 + 跳资产库） | API-013 的 E_ASSET_UNLOCKED 告警路径 |
| 卡内手动编辑保存 | API-014 |
| 每卡操作组：「存一版」「按模板润色」「AI 审核」「历史(N)」「放大」（全屏编辑抽屉） | API-014 / API-015 / API-016 / API-017 / static |
| 版本对比视图（当前 vs 选中历史） | static（版本数据已在 prompts/*.json） |
| 卡片左缘 9:16 分镜缩略图（最新 take 或分镜图；无则线稿占位） | static（takes.json 引用） |
| 资产引用 chips 行（本镜引用的角色/场景/道具，点击跳资产卡） | static（shots.json asset_refs 派生） |
| 卡片右下「提交生成 ¥N」（单镜快捷，带预估） | API-018（单 item） |
| 编译/润色/审核任务进度条 | API-033 |
| 底部状态栏：「312 镜 · 已编译 296 · 已润色 118 · 告警 3」+ 快捷键提示（J/K 上下镜 · Enter 放大） | static（派生统计） |

## PAGE-007 生成中心（IA-007）

用途：FLOW-004 队列管理。布局：批次分组任务表 + 顶部 BudgetBar + 日志入口。

| 控件/交互 | binding |
|---|---|
| 批量提交入口（从 PAGE-006 带入 items；预算 cap 输入 + 预估明细确认） | API-018 |
| 预算触顶横幅（暂停整批 + 调整 cap 重开） | E_BUDGET_EXCEEDED 全局横幅 + API-019 |
| 任务表（状态/供应商/花费/尝试次数/错误） | API-021 + API-033 |
| 暂停/恢复/取消（批次级、任务级） | API-019 |
| 失败重试（单任务/按错误类筛选批量） | API-020 |
| 任务详情抽屉（供应商原始错误、请求参数、日志跳转） | API-021 + API-032 |
| 排队展示：位次/预计等待（U3 降级路径的两种展示态） | API-033 载荷 |
| 「查看日志」 | API-032 |

## PAGE-008 产物墙（IA-008）

用途：FLOW-004 选片。布局：按镜分列的 TakeGrid 虚拟滚动（HARD-005 PoC 对象），视频 hover 预览。

| 控件/交互 | binding |
|---|---|
| 按镜 TakeGrid（多 take 对比，视频/图缩略） | takes.json + media/ 直读（API-002 摘要索引） |
| 选用勾选（每镜唯一） | API-022 |
| 重 roll（可改提示词版本/参数，显示单条预估） | API-023 |
| 重 roll 超预算拒绝 | E_BUDGET_EXCEEDED 全局横幅 |
| 尾帧串联标记（上一镜尾帧作下一镜首帧，2.0 能力） | API-023 params_patch（附录 C1 return_last_frame 产物） |
| 未选用镜筛选器 | static（takes.json 派生） |

## PAGE-009 导出页（IA-009）

用途：FLOW-005。布局：选用完整性检查清单 + 导出配置 + 粗拼预览。

| 控件/交互 | binding |
|---|---|
| 选用完整性检查（缺选镜清单，点击跳 PAGE-008 定位） | API-024 |
| 导出素材包（目录选择 + 内容勾选 video/image/srt/storyboard） | API-025 |
| 粗拼预览生成 + 内置播放器 | API-026 |
| 缺选阻断（E_MISSING_SELECTION） | 区块 ErrorState + 跳转补选 |
| ffmpeg 失败（E_FFMPEG） | 任务级错误 + 日志链接 |

## PAGE-010 设置（IA-010）

用途：FR-009/015 配置中枢。布局：左侧分区（供应商/模型默认/通用/日志）。

| 控件/交互 | binding |
|---|---|
| 供应商 profile 列表（**永不显示 key 明文**） | API-030 |
| 新增/编辑 profile（key 输入 + 「校验」按钮：一次真实调用验 key） | API-029 |
| Seedance 2.0 开通门槛提示（余额>200 元，附录 C1） | static（校验失败 E_KEY_INVALID 时的指引文案） |
| 各阶段默认模型选择 | API-030（模型列表）+ API-029（写默认） |
| 日志查看器（按天/任务/级别筛选） | API-032 |
| 语言/主题 | static（本地配置） |
| E_KEYRING 错误（钥匙串不可用） | 全局横幅 + 平台指引 |

## PAGE-011 AI 助手面板（IA-011，全局侧栏）

用途：FLOW-006。布局：会话流 + 快捷指令 chips + 输入框。

| 控件/交互 | binding |
|---|---|
| 发送消息 / 快捷指令（分析风格/统一画风/挑审核风险/润色某镜） | API-027 |
| 流式回复渲染（text/tool_call/error/done 帧） | API-035 |
| ConfirmDiff 变更确认（逐条勾选 → 应用） | API-028 |
| 基线已变提示（E_STALE_CHANGE → 重新生成建议） | 任务级错误展示 |
| 会话历史切换 | static（assistant/sessions/ 直读） |
| 记忆查看（state.json 只读展示） | static |

---

## 附录 · 错误码 × 展示态覆盖清单（契约 §5 要求，gate 06 检查项）

| AppError.code | 展示形态（UI_RULES §5 四型） | 所在页 |
|---|---|---|
| E_FS_DENIED / E_EXISTS | 2 区块 ErrorState | PAGE-001/003/009 |
| E_NOT_PROJECT / E_SCHEMA_NEWER | 2 区块 ErrorState + 升级指引 | PAGE-001 |
| E_ENCODING / E_TOO_LARGE | 1 inline | PAGE-003 |
| E_NO_SCRIPT | 2 区块（引导先导剧本） | PAGE-004/005 |
| E_TASK_CONFLICT | 3 任务级 | PAGE-005 |
| E_SHOT_LOCKED / E_NOT_FOUND / E_VALIDATION | 1 inline | PAGE-005/006 |
| E_ASSET_UNLOCKED（告警型） | 卡片黄条 + 跳转 | PAGE-006 |
| E_PROVIDER_AUTH / E_KEY_INVALID | 3 任务级 + 跳设置 | PAGE-007/010 |
| E_PROVIDER_RATE / E_PROVIDER_TRANSIENT | 3 任务级（自动重试计数展示） | PAGE-007 |
| E_PROVIDER_BALANCE | 4 全局横幅（暂停整批） | 全局 |
| E_PROVIDER_CONTENT | 3 任务级 + RiskBadge 联动 + 原因展示 | PAGE-007/008 |
| E_PROVIDER_PARAM | 1 inline（参数面板） | PAGE-006/007 |
| E_BUDGET_EXCEEDED | 4 全局横幅 | 全局 |
| E_KEYRING | 4 全局横幅 + 平台指引 | 全局 |
| E_FFMPEG | 3 任务级 + 日志链接 | PAGE-009 |
| E_NOT_RETRIABLE | 3 任务级 | PAGE-007 |
| E_STALE_CHANGE | 3 任务级（重新生成建议） | PAGE-011 |
| E_MISSING_SELECTION | 2 区块 + 跳转补选 | PAGE-009 |

**覆盖核对**：契约 §5 全部命名空间（E_FS/E_SCHEMA/E_TASK/E_PROVIDER×6/E_BUDGET/E_KEYRING/E_FFMPEG/E_NOT_FOUND/E_VALIDATION）均有归属，0 个裸 toast。
