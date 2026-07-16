# SERVICE_CONTRACT — manju-studio

### Artifact metadata

- Stage: `2-contract`
- Status: `draft`
- Upstream IDs: PRODUCT_SPEC.md 全部 FR-001~015 / NFR-001~006 / FLOW-001~006 / ENT-001~011 / HARD-001~006
- Decision IDs: DEC-001（Tauri/云 API/BYO-key/单机）、DEC-002（确认①）、DEC-003（数据归属，见下）
- Manifest status: `2-contract: in-progress`

---

## 0. 契约总览

本产品是单机 Tauri 应用，契约分三层，消费者/提供者关系如下：

| 层 | 提供者 | 消费者 | 载体 |
|---|---|---|---|
| L1 UI 契约 | Rust 核心（Tauri commands + events） | React 前端 | `invoke()` 命令 + 事件通道，全部走一个 typed adapter（`src/api/`，唯一出入口） |
| L2 数据契约 | `ai-context/` 项目文件 + `project.db`（SQLite） | Rust 核心、外部 agent（Claude Code 等）、内置助手 | 文件 schema（本文档 §2）；**文件 = 创作数据唯一真相** |
| L3 供应商契约 | 云 API（LLM / 文生图 / 图生视频） | Rust 核心适配层 | `ProviderAdapter` trait（§4）+ 各家 HTTP API 映射（附录 C） |

### DEC-003 数据归属决策（本契约新增，随契约一并签核）

- **创作数据**（剧本/资产/分镜/提示词版本/take 元数据/助手记忆）：`ai-context/` 下的 md/json 文件，唯一真相。理由：FR-012 的外部 agent 可操作性 + NFR-005 数据主权承诺，文件是两者的最小公分母；git 可版本化是免费收益。
- **运行态数据**（生成任务队列、花费账本、调用日志索引）：项目目录内 `project.db`（SQLite）。理由：队列的并发控制/断点恢复/幂等对账需要事务（NFR-004），文件锁做不可靠；但它是**可重建的衍生态**——删库不丢创作数据，只丢任务历史。
- **凭证**：仅存 OS 钥匙串（`keyring` crate），`project.db` 与 `ai-context/` 存的只是 `key_ref` 别名（NFR-002）。
- **媒体产物**（参考图/生成图/视频 take）：`media/` 目录按镜归档，`ai-context/` 中只存相对路径引用。

---

## 1. 项目目录布局（L2 契约的根）

```text
<project-root>/
├── manju.project.json          # 项目清单：schema_version, name, created_at, 默认供应商/模型配置引用
├── ai-context/
│   ├── OVERVIEW.md             # 项目总览（题材/风格圣经/统计），助手与外部 agent 的入口文件
│   ├── script/
│   │   ├── script.md           # 剧本正文（章/场用 heading 层级表达）
│   │   └── structure.json      # 章场树 + 字数统计（由 script.md 派生，App 维护）
│   ├── assets/
│   │   ├── assets.json         # 资产索引：[{id,type,name,desc,locked_take,ref_media[],referenced_by_shots[]}]
│   │   └── <asset-id>.md       # 单资产卡：描述/外观锁定要点/参考图清单
│   ├── storyboard/
│   │   └── shots.json          # 分镜全量：[{shot_id,group_id,镜号,景别,时长,转场,主体动作,叙事功能,台词,音效,asset_refs[],status}]
│   ├── prompts/
│   │   └── <shot-id>.json      # 双通道提示词卡：{image:{current,versions[]},video_group:{current,versions[]}}，版本仅追加
│   ├── takes/
│   │   └── takes.json          # take 元数据：[{take_id,shot_id,task_id,media_path,selected,created_at,cost}]
│   └── assistant/
│       ├── state.json          # 助手长期记忆（风格约定/用户偏好）
│       └── sessions/<ts>.json  # 会话历史
├── media/
│   ├── assets/<asset-id>/      # 参考图 takes
│   └── shots/<shot-id>/        # 生成图/视频 takes
├── project.db                  # SQLite：tasks, cost_ledger, api_log_index
└── logs/                       # NFR-001 全链路日志（JSONL，按天滚动，保留 ≥30 天）
```

**兼容规则**：每个 json 文件带顶层 `schema_version`，格式 **`major.minor` 两位**（如 `"1.0"`）：minor 递增 = 新增字段（同 major 内 additive-only），major 递增 = 破坏性变更。读到更高 major → 只读模式打开并提示升级 App。本契约定稿即全部文件 `1.0` 起版。外部 agent 写入后 App 通过文件监听（API-034）重载；写入方须整文件原子替换（临时文件 + rename），禁止部分写。

---

## 2. L1 · Tauri Command 契约

通用约定：所有 command 返回 `Result<T, AppError>`；`AppError = {code, message, detail?, retriable: bool}`；code 枚举见 §5。长任务（生成类）一律**不在 command 内等待**——command 只创建任务返回 `task_id`，进度走事件通道（API-033）。

**写审计契约（NFR-001）**：所有写 `ai-context/` 的 command 原子替换（临时文件 + rename）后，向 `logs/write_audit.jsonl` 追加 `{ts, api_id, path, version_id?, origin: app|assistant|external}`；`origin=external` 由 API-034 监听器补记。写审计与 AI 调用日志（§3）为不同文件，同受 30 天保留窗口。

### 2.1 项目域（Source: FR-001）

| ID | 命令 | 入参 | 出参 | 错误 | 幂等 |
|---|---|---|---|---|---|
| API-001 | `project_create` | `{path, name, template_id?}` | `ProjectMeta` | `E_FS_DENIED`,`E_EXISTS` | 目录已存在即失败，无副作用 |
| API-002 | `project_open` | `{path}` | `ProjectMeta + 各域摘要` | `E_NOT_PROJECT`,`E_SCHEMA_NEWER` | 只读打开，天然幂等 |
| API-003 | `project_recent` | `{}` | `[{path,name,last_opened}]` | — | 幂等 |

### 2.2 剧本域（Source: FR-002）

| ID | 命令 | 入参 | 出参 | 错误 | 幂等 |
|---|---|---|---|---|---|
| API-004 | `script_import` | `{content \| file_path, format: txt\|md}` | `structure.json 摘要` | `E_ENCODING`,`E_TOO_LARGE`(>200k 字；上限依据 = 分批流程（HARD-006）的操作余量安全阈值，非 LLM 单次上下文；BUILD 期按实测调整) | 重复导入覆盖前询问（UI 层确认），command 本身覆盖写 |
| API-005 | `script_update` | `{content, 章场树 patch?}` | 新 `structure.json` 摘要 | `E_FS_DENIED` | 全量替换，幂等 |

### 2.3 分镜域（Source: FR-003, HARD-006）

| ID | 命令 | 入参 | 出参 | 错误 | 幂等 |
|---|---|---|---|---|---|
| API-006 | `storyboard_generate` | `{scope: Scope, llm_profile_id, batch_size?}` | `{task_id}`（LLM 任务入队） | `E_NO_SCRIPT`,`E_PROVIDER_*` | **任务级抽象**：分批串行是 task 内部实现细节，不暴露为多次调用；冲突检测 = 同一 project 内已有**非终态** `storyboard_generate` 任务即拒（`E_TASK_CONFLICT`）；单批失败在 task 内部重试/续跑（对齐 FLOW-001 异常路径），不要求用户重新调用 |
| API-007 | `shot_update` | `{shot_id, patch}` | 更新后 `Shot` | `E_NOT_FOUND`,`E_SHOT_LOCKED` | patch 语义幂等 |
| API-008 | `shot_split_merge` | `{op: split\|merge, shot_ids[], at?}` | 新 `Shot[]`（镜号自动重排，group 归属保持） | `E_NOT_FOUND` | 以结果状态判重 |

**分批契约（HARD-006 的落地）**：`storyboard_generate` 内部按 `batch_size`（默认 1 章/批）串行调 LLM；每批注入「全片上下文包」= OVERVIEW 风格圣经 + 已生成批次的镜组摘要（每组 ≤50 字）+ 角色状态表，保证跨批连续；单批失败只重试该批（FLOW-001 异常路径）。

### 2.4 资产域（Source: FR-004/005, HARD-001）

| ID | 命令 | 入参 | 出参 | 错误 | 幂等 |
|---|---|---|---|---|---|
| API-009 | `asset_extract` | `{llm_profile_id}` | `{task_id}` → 完成后 `assets.json` 增量 | `E_NO_SCRIPT` | 提取结果与既有资产按 name 合并去重 |
| API-010 | `asset_update` | `{asset_id, patch}` | `Asset` | `E_NOT_FOUND` | patch 幂等 |
| API-011 | `asset_ref_generate` | `{asset_id, provider_profile_id, grid: four\|single, candidates: n}` —— `grid=four` 为 FR-005 四格角色板（一组 = 4 格一图，走 Seedream 组图/多参考图，附录 C2）；`candidates` = 生成 n 组候选 take；枚举扩展须走显式变更 | `{task_id}`（文生图入队，走 §4 队列） | `E_PROVIDER_*`,`E_BUDGET_*` | 队列幂等键 = `intent_id`（§4.3） |
| API-012 | `asset_lock` | `{asset_id, take_id}` | `Asset(locked)` | `E_NOT_FOUND` | 重复锁同一 take 幂等 |

### 2.5 提示词域（Source: FR-006/007/014, HARD-002）

**Scope 统一类型**（本域及 API-006/031 共用）：`type Scope = {type:"all"} | {type:"shots", ids: string[]} | {type:"chapters", ids: string[]}`；省略 = `all`。

| ID | 命令 | 入参 | 出参 | 错误 | 幂等 |
|---|---|---|---|---|---|
| API-013 | `prompt_compile` | `{scope: all\|shot_ids[], channels: image\|video\|both, llm_profile_id}` | `{task_id}` → 完成后逐镜写入 `prompts/*.json` 新版本（来源标记 `compile`） | `E_ASSET_UNLOCKED`(告警型：产出带占位并列入待办，FLOW-003) | 每次编译追加新版本，不覆盖 |
| API-014 | `prompt_update` | `{shot_id, channel, content: {base, asset_refs[]?, timeline?}}` | 新版本对象（显式含 `source:"manual"`） | `E_NOT_FOUND` | 内容相同不追加 |
| API-015 | `prompt_polish` | `{scope, template_id, extra_hint?, only_unpolished?}` | `{task_id}` → 新版本（来源 `polish`） | 同上 | 同上 |
| API-016 | `prompt_review` | `{scope, llm_profile_id}` | `{task_id}` → 审核意见 + 可选修正版本（来源 `review`） | 同上 | 同上 |
| API-017 | `prompt_rollback` | `{shot_id, channel, version_id}` | 当前版指针切换 | `E_NOT_FOUND` | 幂等 |
| API-031 | `compliance_scan` | `{scope, ruleset: cn-shortvideo}` | `{task_id}` → `[{shot_id, risk_level, reason, suggestion}]` 写入分镜风险标记 | — | 重扫覆盖旧标记 |

**编译链契约（HARD-002 的落地）**：`prompt_compile` = 确定性三段管线：① 上下文组装（镜数据 + 资产锁定卡 + 风格圣经 + skill 规则库节选，规则库 vendor 于 App 资源内、带版本号）→ ② LLM 结构化输出（JSON schema 强约束：`{基础风格, 场景锚定, 主体动作, 运镜与时间轴, 资产锁定引用[]}`）→ ③ 校验器（引用的 asset_id 必须存在且 locked、字段完备性、长度上限），校验失败自动重试 ≤2 次后标记该镜失败。**金标准回归集**：`resources/golden/` 存 ≥10 组「镜数据→期望要素清单」样例，编译链改动（含换模型）必须跑回归对比（TEST 阶段落地）。

### 2.6 生成队列域（Source: FR-008/009/010, HARD-003/004）

| ID | 命令 | 入参 | 出参 | 错误 | 幂等 |
|---|---|---|---|---|---|
| API-018 | `queue_submit` | `{items: [{shot_id\|asset_id, channel, prompt_version_id, provider_profile_id, params}], budget_cap_cny}` | `{batch_id, task_ids[], estimated_cost}` | `E_BUDGET_EXCEEDED`(预估>cap 直接拒),`E_PROVIDER_*` | 见 §4.3 intent 账本 |
| API-019 | `queue_control` | `{op: pause\|resume\|cancel, batch_id\|task_id}` | 状态 | `E_NOT_FOUND` | 幂等 |
| API-020 | `queue_retry` | `{task_ids[]}` | 新尝试计数 | `E_NOT_RETRIABLE` | 同任务 running 时拒绝 |
| API-021 | `task_query` | `{filter}` | `Task[]`（含 status/cost/error/attempts） | — | 幂等 |
| API-022 | `take_select` | `{shot_id, take_id}` | `takes.json` 更新 | `E_NOT_FOUND` | 幂等 |
| API-023 | `take_reroll` | `{shot_id, prompt_version_id?, params_patch?}` | `{task_id}` | 同 API-018；**受全局预算护栏约束**：账本+运行中预估已触顶时返回 `E_BUDGET_EXCEEDED`，不创建 intent | 新 intent |

### 2.7 导出域（Source: FR-011）

| ID | 命令 | 入参 | 出参 | 错误 | 幂等 |
|---|---|---|---|---|---|
| API-024 | `export_check` | `{}` | `{missing_selection: shot_ids[]}` | — | 幂等（FLOW-005 阻断依据） |
| API-025 | `export_material_pack` | `{dest_dir, include: video\|image\|srt\|storyboard}` | `{exported_files[], manifest}` | `E_MISSING_SELECTION`,`E_FS_DENIED` | 覆盖写 dest |
| API-026 | `export_rough_cut` | `{dest_file}` | `{file, duration}`（ffmpeg sidecar concat，按镜序 + 台词字幕烧录可选） | `E_FFMPEG`,`E_MISSING_SELECTION` | 覆盖写 |

### 2.8 助手域（Source: FR-012/013）

| ID | 命令 | 入参 | 出参 | 错误 | 幂等 |
|---|---|---|---|---|---|
| API-027 | `assistant_send` | `{session_id?, message, quick_command?}` | 流式回复（事件通道）+ 结束时 `{proposed_changes[]?}` | `E_PROVIDER_*` | 会话追加 |
| API-028 | `assistant_apply` | `{change_set_id}` | 落盘结果（走各域 command 的同一写路径） | `E_STALE_CHANGE`(基线已变) | change_set 一次性 |

**写确认契约（FLOW-006）**：助手对 `ai-context/` 的一切写操作必须先产出 `proposed_changes`（结构化 diff），用户在 UI 确认后经 API-028 落盘；外部 agent 直接写文件不受此限（它有自己的确认机制），App 靠 API-034 感知刷新且**不阻断**用户当前操作。显式设计决定：外部并发修改不做冲突锁，以"变更提示条 + 刷新"处理；若 DESIGN 阶段 UX 走查发现同镜并发编辑是真实痛点，再引入基线校验（`E_STALE_CHANGE` 语义扩展到全域写），走显式契约变更。

### 2.9 设置域（Source: FR-009/015, NFR-002）

| ID | 命令 | 入参 | 出参 | 错误 | 幂等 |
|---|---|---|---|---|---|
| API-029 | `provider_profile_set` | `{profile_id?, provider_type, base_url?, api_key, default_models{}}` | `{profile_id}`（key 写钥匙串，返回引用） | `E_KEYRING`,`E_KEY_INVALID`(带一次校验调用) | 覆盖更新 |
| API-030 | `provider_profile_list` / `provider_models` | `{}` / `{profile_id}` | 配置清单（**永不含 key 明文**）/ 模型列表 | `E_PROVIDER_*` | 幂等 |
| API-032 | `logs_query` | `{day?, task_id?, level?}` | 日志分页 | — | 幂等 |

### 2.10 事件通道

| ID | 事件 | 载荷 | 消费者 |
|---|---|---|---|
| API-033 | `task://progress` | `{task_id, batch_id?, status, progress?, cost_delta?, error?}` | 生成中心、产物墙、预算护栏 UI |
| API-034 | `context://changed` | `{paths[], origin: app\|external}` | 全部页面（外部 agent 修改 → 提示刷新） |
| API-035 | `assistant://stream` | `{session_id, delta: {type: text\|tool_call\|error\|done, content?, tool?: {name, input}, proposed_changes?}}`——`type:done` 为终止帧，携带可选 `proposed_changes[]`（与 API-028 的 `change_set_id` 对应）；`type:error` 携带 AppError | 助手面板 |

---

## 3. L3 · LLM 适配契约（文本类调用）

- 统一走 OpenAI-compatible Chat Completions 形态（`base_url + api_key + model`），支持任何兼容端点（DeepSeek/Kimi/通义/OpenAI/Claude 网关等）——**理由**：目标用户已有的 LLM key 形态各异，OpenAI 兼容是事实标准，一个适配器覆盖 90% 通道。
- 结构化输出策略：优先 `response_format: json_schema`；端点不支持时降级为「prompt 内嵌 schema + 输出抽取 + 本地校验重试 ≤2」。所有结构化调用共用同一个抽取-校验-重试封装（shared，防止各域各写一套）。
- 每次调用落 `logs/`（NFR-001）：`{ts, purpose(storyboard|extract|compile|polish|review|assistant|compliance), model, prompt_hash, tokens, cost_est, duration, ok|error}`。

## 4. L3 · 生成供应商适配契约（图/视频）

### 4.1 `ProviderAdapter` trait（Rust）

```rust
trait ProviderAdapter {
    fn capabilities(&self) -> Caps;            // {modes: t2i|i2v|t2v, aspect_ratios, max_duration, ref_image: none|single|multi, subject_consistency: bool}
    async fn estimate(&self, req: &GenRequest) -> Cost;      // 提交前预估，预算护栏依据
    async fn submit(&self, req: &GenRequest) -> ProviderTaskId;
    async fn poll(&self, id: &ProviderTaskId) -> TaskState;  // Queued|Running|Succeeded(result_urls)|Failed(reason)
    async fn fetch(&self, urls) -> Vec<LocalPath>;           // 下载归档到 media/（结果 URL 有限期，成功即取回）
    async fn cancel(&self, id: &ProviderTaskId) -> ();
}
```

首发实现：`ArkVideoAdapter`（火山方舟 Seedance 图生视频/文生视频）、`ArkImageAdapter`（Seedream/即梦文生图）。第二通道（可灵/Vidu/海螺）按 capabilities 声明差异接入，BUILD 期至少接一家作为适配层可替换性的证明（Pre-mortem #1 的对冲）。各家 HTTP 映射细节见附录 C（实测校准项标 `unverified`）。

### 4.2 错误分类（供应商错误 → 统一码）

`E_PROVIDER_AUTH`（key 无效/过期）· `E_PROVIDER_RATE`（限流，自动退避重试）· `E_PROVIDER_BALANCE`（余额不足，暂停整批）· `E_PROVIDER_CONTENT`（内容审核拒绝，**不重试**，标记该镜并附原因——与 FR-014 联动）· `E_PROVIDER_PARAM` · `E_PROVIDER_TRANSIENT`（5xx/超时）。

**重试参数（统一，adapter 可声明覆盖）**：TRANSIENT/RATE 重试 ≤3 次，退避 `2s × 2^attempt` 上限 30s；HTTP 单次超时：提交/查询 30s，下载 300s。重试耗尽 → 任务终态 `failed`（错误透传），失败为最终状态，重提须经 `queue_retry`（人工或规则触发），不自动无限重试。

### 4.3 幂等与断点契约（HARD-004 的落地）

各家 API 幂等键支持不一（附录 C 实测项），因此**幂等在我方落地，不依赖供应商**：

1. `queue_submit` 先在 `project.db` 事务内写入 `tasks` 行（`intent_id` 唯一键，状态 `intent`），**落库成功才发起远端提交**；
2. 远端返回 `provider_task_id` 后回写（状态 `submitted`）；
3. 崩溃恢复对账：启动时扫 `intent` 态任务——无 `provider_task_id` 的按「未提交」处理（重新提交前先按请求指纹查询供应商近期任务列表，可查则对账，不可查[附录 C]则允许一次显式确认后重提）；有 `provider_task_id` 的恢复轮询；
4. 花费账本 `cost_ledger` 只在终态（Succeeded/Failed-已计费）写入，预算护栏 = `sum(ledger) + sum(运行中 estimate) ≤ budget_cap`，触顶暂停整批（FLOW-004）。

**降级路径（对应附录 C5 实测项）**：U2 若列表查询精度不足以对账 → 恢复流程退化为"本地 intent 态 + 用户显式确认弹窗后重提"（复用 §2.8 确认交互）；U3 若排队时长普遍 >30s → 生成中心以"预计等待"替代实时进度条（DESIGN 阶段两种展示态都要有）。

## 5. 全局错误码 schema

`AppError.code` 命名空间：`E_FS_*`（文件系统）、`E_SCHEMA_*`（数据版本）、`E_TASK_*`（队列）、`E_PROVIDER_*`（§4.2）、`E_BUDGET_*`、`E_KEYRING`、`E_FFMPEG`、`E_NOT_FOUND`、`E_VALIDATION`。每个错误 UI 层必须有对应展示态，禁止裸 toast `Unknown error`。**执行机制**：DESIGN 阶段 PAGE_SPEC 必须附"错误码 × 展示态"覆盖清单（全枚举 1:1，gate 06 检查项）；BUILD 每切片对其触达的错误码写展示态测试。

## 6. 权限

单机产品无用户权限模型。权限边界只有三条：① key 只进钥匙串（NFR-002）；② 助手写 ai-context 必须过 API-028 用户确认（FLOW-006）；③ App 出网白名单 = 已配置 provider 的 base_url（NFR-005，DESIGN/BUILD 期在 Tauri capability 配置里锁死）。

## 7. Examples（代表性全 schema 示例）

```jsonc
// API-018 queue_submit 请求
{
  "items": [{
    "shot_id": "S-012", "channel": "video",
    "prompt_version_id": "S-012:video:v3",
    "provider_profile_id": "ark-main",
    "params": { "model": "seedance-x", "aspect_ratio": "9:16", "duration_s": 8, "ref_images": ["assets/A-顾清璃/locked.png"] }
  }],
  "budget_cap_cny": 50.0
}
// 响应
{ "batch_id": "B-007", "task_ids": ["T-0192"], "estimated_cost": 3.2 }
// task://progress 事件（终态）
{ "task_id": "T-0192", "status": "succeeded", "cost_delta": 3.4, "take_id": "TK-0311" }
```

---

## 附录 A · 逐 FR 数据链路可行性（gate 15b，无行可空）

| FR | 来源类型 | 证据（URL/curl/交互定义） | 存储 | 读回显路径 | 冷启动/历史窗口 | 判定 |
| --- | --- | --- | --- | --- | --- | --- |
| FR-001 | 系统内生 | 文件系统操作，API-001~003 交互定义见 §2.1 | 项目目录 + `manju.project.json` | `project_open` → 各域摘要 | 无历史依赖 | feasible |
| FR-002 | 用户录入 | API-004 导入交互定义（txt/md 本地文件） | `ai-context/script/` | 剧本页直读文件 | 用户自带剧本，无回填 | feasible |
| FR-003 | 官方API（LLM，OpenAI-compatible）+ 用户录入修订 | §3 结构化输出契约 + 分批契约 §2.3；长文一致性 → HARD-006（PKG-002，BUILD 首月验证） | `storyboard/shots.json` | 分镜表直读 + API-007 写回 | 依赖 FR-002 先行 | feasible · 质量项: HARD-006 |
| FR-004 | 官方API（LLM 提取）+ 用户录入增删 | 同上（purpose=extract） | `assets/assets.json` | 资产库直读 | 依赖 FR-002 | feasible |
| FR-005 | 官方API（文生图，Ark/Seedream） | 附录 C §C2（官方文档）；实测项标 unverified，确认②前 RAT 补齐（DEC-002） | `media/assets/` + `assets.json` 引用 | 资产卡 takes 展示 | 依赖 FR-004 | feasible · 质量项: HARD-001 |
| FR-006 | 官方API（LLM）+ 内置规则库（已授权 skill vendor） | §2.5 编译链契约 + 金标准回归集 | `prompts/<shot>.json`（版本追加） | 提示词工作台直读 | 依赖 FR-003/005；资产未锁定走占位告警路径 | feasible · 质量项: HARD-002 |
| FR-007 | 系统内生（版本存储） | §2.5 API-014~017 交互定义 | 同上 | 同上 | 无 | feasible |
| FR-008 | 系统内生（SQLite 队列）+ 官方API | §4.3 幂等契约（事务 + intent 账本 + 对账） | `project.db` tasks/cost_ledger | 生成中心 API-021 查询 + API-033 事件 | 无 | feasible · 质量项: HARD-004(附录C5实测) |
| FR-009 | 官方API + OS 钥匙串 | §4.1 trait + keyring crate（macOS Keychain/Win Credential Manager，成熟库） | 钥匙串（key）+ `project.db`（profile） | 设置页 API-030（无明文） | 无 | feasible · 余额查询为可选能力,本地账本代偿(附录C1) |
| FR-010 | 系统内生（文件归档） | §2.6 take 契约；结果 URL 有限期 → fetch 即归档（§4.1） | `media/shots/` + `takes.json` | 产物墙直读 | 无 | feasible |
| FR-011 | 系统内生（ffmpeg sidecar） | Tauri sidecar 机制（官方支持）+ ffmpeg concat/subtitles（业界标准用法） | 导出目录 | API-024~026 | 依赖 take 选用 | feasible |
| FR-012 | 系统内生（文件契约） | §1 目录布局 + 原子写 + API-034 监听（notify crate） | `ai-context/` | 外部 agent 直读文件；App 全页面 | 无 | feasible |
| FR-013 | 官方API（LLM） | §2.8 写确认契约 | `assistant/` | 助手面板 | 无 | feasible |
| FR-014 | 官方API（LLM 按规则集扫描）+ 内置规则库（自建，来源：平台公开社区规范整理） | API-031 定义；规则库为静态资源可随版本更新 | 分镜风险标记字段 | 分镜表/提示词工作台风险徽标 | 规则库随安装包分发 | feasible |
| FR-015 | 系统内生 | §2.9 交互定义 | 钥匙串 + app 配置 | 设置页 | 无 | feasible |
| NFR-001 | 系统内生 | §3 日志契约 + `logs/` JSONL | `logs/` + db 索引 | API-032 | 保留 30 天滚动 | feasible |
| NFR-002 | 系统内生 | keyring crate + §6 权限边界 | 钥匙串 | — | — | feasible |
| NFR-003 | 系统内生 | 虚拟列表（TanStack Virtual）+ HARD-005 PoC 验收标准 | — | — | — | feasible · 质量项: HARD-005(PoC) |
| NFR-004 | 系统内生 | §4.3 | `project.db` | — | — | feasible |
| NFR-005 | 系统内生 | §6 出网白名单（Tauri capability） | — | — | — | feasible |
| NFR-006 | 系统内生 | Tauri 官方双平台构建链 | — | — | — | feasible · Windows 实机验证在 BUILD |

**判 cut 的 FR：无。判 HARD 的质量子项均已挂既有 HARD-001/002/004/005/006，无新增 HARD。**

## 附录 B · 现网事实 / 仓内已有实现

| 断言 | 类型 | 证据 | 结论 |
| --- | --- | --- | --- |
| 仓内无任何产品代码/handler | 无实现 | `git ls-files` 仅 docs/orchestrator/管控文件；`grep -r "tauri" --include=*.rs .` 空 | 全部新建 |
| Tauri sidecar/事件/fs-watch/keyring 能力为框架自带或成熟 crate | 已存在（生态） | Tauri v2 官方文档 shell-sidecar/event；`keyring`/`notify` crates（jan 同款用法，调研报告 §2.5） | 复用生态，不自研 |
| 已授权 skill 的规则库文本可 vendor | 已存在（外部） | github.com/mariozhaofan-pixel/*（4 repo）；授权状态 = 口头（ASM-001，BUILD 前书面化） | vendor 快照 + 版本号管理（不用 submodule，防上游变更破坏回归） |
| 供应商 API 行为（轮询间隔/幂等/URL 有效期/余额查询） | 部分未证实 | 附录 C 标注 `unverified` 项 | **确认②前 RAT 实测补齐（DEC-002 触发器）** |

## 附录 C · 外部供应商 API 映射（调研日期 2026-07-16，官方文档实测）

### C1 首发视频通道：火山方舟 Seedance（`ArkVideoAdapter`）

- **认证**：`Authorization: Bearer $ARK_API_KEY`（方舟控制台创建，个人实名即可）。⚠️ Seedance 2.0 系列开通门槛：账户余额 >200 元或已购资源包——设置页 key 校验时须向用户提示。[创建任务 API](https://docs.volcengine.com/docs/82379/1520757)
- **任务模型**：异步。`POST /api/v3/contents/generations/tasks` → `{id}`；`GET .../tasks/{id}` 轮询（官方示例 10s）；**支持列表查询**（`GET .../tasks?filter.status=`，§4.3 崩溃对账的实现依据）；`DELETE` 取消（仅 queued）。状态：`queued/running/succeeded/failed/cancelled/expired`。任务记录仅存 **7 天**、`video_url` 有效期 **24h** → 契约裁定：succeeded 即刻 fetch 落盘（§4.1），URL 视为一次性凭证。
- **模型 ID（滚动更新，配置化不写死）**：`doubao-seedance-2-0-260128`（4k/多模态参考）、`-2-0-fast-260128`、`-2-0-mini-260615`、`-1-5-pro-251215`（官方标注即将下线）。
- **输入映射**：`ratio: 9:16` 全系支持（720p→720×1280）；`duration` 2.0 系 [4,15] 秒；参考图 `content[].role`：`first_frame`/`last_frame`/`reference_image`(1~9 张，仅 2.0)；图片可 URL/Base64（单图 <30MB，请求体 ≤64MB）；`generate_audio`、`return_last_frame`（尾帧串联跨镜连续性——take 结果对象的 `extras.last_frame` 来源）、`watermark`(默认 true，**适配层默认显式置 false**)。⚠️ **2.0 拒绝真人脸参考图**（`InputImageSensitiveContentDetected.PrivacyInformation`）——资产参考图生成需提示；漫剧风格化画风天然规避。
- **计费**：按 token 后付费，**审核失败不计费**；预估公式 `(时长×宽×高×24)/1024 × 单价`，实收以 `usage.completion_tokens` 回填（§4.3 账本双轨的依据）。参考价：2.0 720p 5s ≈ ¥4.97；1.5pro 720p 5s 有声 ≈ ¥1.73。[价格页](https://docs.volcengine.com/docs/82379/1544106)
- **限流（个人）**：RPM 180 / **并发 3**（4k 并发 1）→ 队列默认并发 = min(3, 用户配置)。
- **幂等**：❌ 创建接口无幂等键（官方文档全文无）→ §4.3 本地 intent 账本 + 列表查询对账为唯一可靠方案（设计确认）。
- **错误码映射**（→ §4.2 统一码）：`AuthenticationError`→AUTH；`ModelAccountRpmRateLimitExceeded/QuotaExceeded/ServerOverloaded/RequestBurstTooFast`(429)→RATE；`AccountOverdueError/OperationDenied.ServiceOverdue`→BALANCE；`*SensitiveContentDetected*`（提交时 400 同步报 / 运行中 `status=failed + error.code`）→CONTENT；`Missing/InvalidParameter`→PARAM；`InternalServiceError`(500)→TRANSIENT。[错误码全表](https://docs.volcengine.com/docs/82379/1299023)
- **余额查询**：存在但在费用中心体系（`QueryBalanceAcct`，需 AK/SK V4 签名，与方舟 Key 非同一凭证）→ 裁定：余额查询为 optional capability，默认用 BALANCE 错误码被动告警 + 本地账本（附录 A FR-009 行的代偿依据）。

### C2 首发图片通道：火山方舟 Seedream（`ArkImageAdapter`）

- 同一 Bearer Key；**同步接口** `POST /api/v3/images/generations`（无轮询，队列层按同步任务处理，超时重试=重新生成）。[API 参考](https://docs.volcengine.com/docs/82379/1541523)
- 模型：`doubao-seedream-5-0-pro-260628`（≤10 参考图，单图）、`-5-0-260128`/`-4-5-251128`（支持**组图** `sequential_image_generation: auto`，一次 ≤15 张，元素级容错）——**四格角色板（FR-005）的直接实现通道**：组图 + 多参考图 = 一次调用出一致性四格。
- 尺寸：支持精确像素（9:16 → `1080x1920`）；计费按成功张数（5.0pro ¥0.30-0.60/张，4.0 ¥0.20/张），失败张不计费；限流 500 IPM。
- 即梦独立 CV 通道（AK/SK V4 签名、异步）**不接**：同底座、契约更繁、SK 权限过大不适合 BYO-key 桌面场景。[即梦文档](https://www.volcengine.com/docs/85621/2275082)

### C3 第二通道（可替换性证明，BUILD 期接一家）：**Vidu**（选定）

选择依据：三家次要供应商中一致性能力最强（`reference2video` 1~7 参考图 / subject 模式）、认证简单（`Authorization: Token {key}`，静态）、个人可注册、失败不扣积分、并发 5 自动排队。异步：`POST /ent/v2/{text2video|img2video|start-end2video|reference2video}` → `GET /ent/v2/tasks/{id}/creations`；状态 `created/queueing/processing/success/failed`。计费积分/秒（viduq3-pro 1080p ≈ ¥0.75/秒）。[Vidu 定价](https://platform.vidu.cn/docs/pricing)
落选记录：**可灵**——AK/SK 本地签发 JWT（30min 续签），凭证抽象成本高，官方单价不公开需登录，文档站反爬（446）；**MiniMax 海螺**——5 RPM 极低限流 + 无 9:16 参数（竖版契约盲点）+ 取回多一跳 files/retrieve。二者列为 v2 候选，`ProviderAdapter` 凭证抽象已预留"可再生 token"型（为可灵留门）。

### C4 统一抽象的差异吸收点（BUILD 实现清单）

1. 帧/参考正交化：`frames: {first?, last?}` + `references: []` → 方舟映射到 content[].role、Vidu 映射到不同端点。
2. 状态机归一：`PENDING(queued/created/queueing) → RUNNING(running/processing) → SUCCEEDED/FAILED/CANCELLED/EXPIRED`；无 expired 的供应商映射 FAILED(timeout)。
3. 失败分类映射表随 adapter 声明（§4.2 六类），Vidu 无公开错误码 → 先归 UNKNOWN + 文本透传。
4. 轮询即取回：结果 URL 一律一次性；MiniMax 类多跳取回由 adapter 内部吸收（接口不暴露）。
5. 计价双轨：`estimate`（公式/单价表，随 adapter 版本更新）+ `actual`（usage 回填账本）。

### C5 `unverified` 清单（RAT 实测项，BUILD 首切片第一动作，DEC-002 触发器）

| # | 项 | 影响 |
|---|---|---|
| U1 | 方舟视频免费试用额度数值 | 首次体验成本提示 |
| U2 | 方舟列表查询接口的过滤精度与窗口（对账实现细节） | §4.3 恢复路径 |
| U3 | Seedance 实际轮询最优间隔 / 排队时长量级 | 队列调度参数 |
| U4 | Vidu 结果 URL 精确有效期与审核错误码形态 | fetch 策略/错误映射 |
| U5 | Seedream 组图在"同角色四格"场景的一致性实际效果 | FR-005 方案 A/B（组图 vs 多次单图+参考） |
