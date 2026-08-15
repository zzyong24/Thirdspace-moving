# 媒措Moving Page Spec

## Artifact metadata

- Stage：`3-design`
- Status：`passed`
- Task ID：`X-09-DESIGN`
- Upstream：`FR-001..022`、`FLOW-001..012`、`IA-001..010`、`DEC-023/024`
- Visual source：真实 Electron 0.8.11 三栏客户端 + `UI_RULES.md`
- Supported viewports：normal `1440×900`；minimum `1024×700`

## `PAGE-001` 激活与权益入口

- Purpose：让用户安全领取/迁移媒措Moving授权并进入本地项目；不要求用户配置模型密钥。
- Data：`API-001..005/028` 的授权、期限、撤权、签名配置与组合状态。
- Loading：显示“正在核对软件授权”；不闪现输入框。
- Empty：无授权时只提供正式激活码输入与设备码；购买转化在独立官网完成，客户端不提供购买外链。
- Migration：只有旧版本授权密文时，不访问系统钥匙串，显示“软件授权需要重新确认，请重新输入激活码”；成功后迁移到设备绑定本地密文。
- Error：说明是否绑定/过期/撤权/暂时离线，保留安全参考编号和重试；不暴露完整码。
- Ready：显示永久/年度与到期信息，进入首页。
- Copy：客户界面只说软件授权、会员和有效期，不出现授权服务、商业平台、模型供应商或凭据系统名称。
- Back/refresh：激活失败保留非秘密输入；成功后清空输入；返回不重复消费领取凭据。
- Repeat：同领取请求回同结果；连续点击禁用并显示进度。

| Element / action | Binding | Operation | Input/output | Owner | AC |
| --- | --- | --- | --- | --- | --- |
| 领取授权 | existing | `API-001` | claim token + device → signed activation | — | `AC-007` |
| 使用旧激活码 | existing | `API-002` | legacy code + device → signed status | — | `AC-001` |
| 刷新授权 | existing | `API-003/028` | current binding → combined projection | — | `AC-007` |
| 进入客户端 | existing | `API-004/005/028` | short ticket → signed bundle | — | `AC-007` |

| AC | Given | When | Immediate feedback | Settled postcondition | Next action | Back/refresh | TEST |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `AC-007` | 未领取或旧码 | 领取/激活 | 按钮进入核对中 | Activity有效且Growth bundle匹配，或明确零写入失败 | 进入首页/修正输入/重试 | 重放不重复建权益 | `TEST-001` |
`API-015/016` 属于独立购买官网，不绑定到 Electron 页面或 IPC。客户端不得显示“购买软件”按钮，
也不得从 Growth bundle、fallback URL 或 renderer 脚本打开购买站。

## `PAGE-002` 首页与真实对话工作台

- Purpose：保留五类创作入口、项目/会话管理与真实 Agent 对话。
- Data：`API-029..031/051/052`，生成前权益来自 `API-028`。
- Loading/empty：项目加载时保留框架；无项目时引导新建；无会话时可直接选五类入口。
- Error：项目损坏只读保护；模型不可用保留用户输入和项目上下文。
- Model control：聊天框与设置页只能展示 Growth 当前渠道签名配置允许、且供应商实时确认可用的模型；保持渠道配置顺序和默认项。设置页展示每类全部允许模型与默认标识，不展示连接、供应商、凭据或账号完整模型目录。
- Response safety：模型内部思考内容不显示、不落入会话；失败提示说明本次未生成及下一步，并提供每次事件唯一的可复制参考编号。
- Ready：左栏项目与会话、中部对话/五类入口、右侧工作区。
- Back/refresh：切项目前保存当前会话；刷新按 rollout 恢复，不新建 thread。
- Repeat：同 clientMessageId 同文本回同 turn，异文本冲突；运行中再次发送给出明确选择。

| Element / action | Binding | Operation | Input/output | Owner | AC |
| --- | --- | --- | --- | --- | --- |
| 新建/打开/切换项目 | existing | `API-029` | type/root → snapshot | — | `AC-001` |
| 新建/打开会话 | existing | `API-030/051` | project/conv → persisted thread | — | `AC-002` |
| 五类入口 | existing | `API-029/030` | selected type/skill → project conversation | — | `AC-001/003` |
| 发送/附件/文件夹 | existing | `API-030` | text + project refs → real turn | — | `AC-002` |
| 停止生成回复 | existing | `API-052` | turnId → flushed stopped state | — | `AC-002` |
| 项目事实修改 | existing | `API-031` | revision patch → new plan | — | `AC-002` |
| 搜索项目/文件 | existing | `API-029/034` | local index query → selection | — | `AC-004` |
| 批量中心 | existing | `API-032/033` | tasks → progress/recovery | — | `AC-004` |

| AC | Given | When | Immediate feedback | Settled postcondition | Next action | Back/refresh | TEST |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `AC-001` | 首页 | 选择任一创作入口 | 入口选中并创建/打开上下文 | 项目类型与Skill一致 | 输入材料开始创作 | 返回首页保持项目 | `TEST-002` |
| `AC-002` | 有效会话 | 发送并再次修改 | 真实流式回复/停止态 | revision与thread持久化，重启可恢复 | 继续修改或生成 | 刷新不换thread | `TEST-002` |
| `AC-003` | 有真实素材 | 推进垂直流程 | 当前步骤与材料缺口可见 | 至少一个真实视频产物完成 | 查看工作区/导出 | 切页不丢任务 | `TEST-002` |

## `PAGE-003` 产物、流程、画布、任务、多take与导出

- Purpose：用同一索引查看文件/流程/画布，恢复任务，选择 take 并导出剪映素材包。
- Data：`API-032..037`。
- Loading：按 revision 增量加载；保留现有选择但标“正在刷新”。
- Empty：给出“先在对话中生成/导入素材”的下一步。
- Error：文件缺失/损坏、任务 unknown、风险规则不可用分别说明影响与恢复动作。
- Ready：文件、流程、画布三 tab；任务状态与产物一致。
- Back/refresh：`clear` 策略——过滤/刷新后选中项不在可见集合则同时清空 detail，并显示下一步。
- Repeat：submit/select/export 依幂等与 revision 防重复。

| Element / action | Binding | Operation | Input/output | Owner | AC |
| --- | --- | --- | --- | --- | --- |
| 文件/流程/画布切换 | existing | `API-034` | same artifact revision → three views | — | `AC-004` |
| 导入/打开/刷新文件 | existing | `API-029/034` | project-relative path/index | — | `AC-004` |
| 提交生成 | existing | `API-032` | intent/inputHash/model → run | — | `AC-004` |
| 恢复/停止/查询任务 | existing | `API-033` | run/taskNo/action → snapshot | — | `AC-004` |
| 选择/回滚 take | planned + visible “规划中” | `API-035` | take + revision → selected | `X-07` | `AC-005` |
| 发布风险检查 | planned + visible “规划中” | `API-036` | targets/rule pack → report | `X-06` | `AC-006` |
| 导出剪映素材包 | existing | `API-037` | selected subjects/destination → package | — | `AC-011` |

| AC | Given | When | Immediate feedback | Settled postcondition | Next action | Back/refresh | TEST |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `AC-004` | task/artifact存在 | 恢复或刷新 | 查询现有taskNo，不新提 | completed才进入统一索引；unknown保持隔离 | 打开产物/修复失败 | refresh保持有效选择 | `TEST-003` |
| `AC-005` | 三个take | B后切A | 选中保存中 | selectedId=A且三视图一致，其他take保留 | 导出/继续比较 | 重开仍是A | `TEST-003` |
| `AC-011` | 选用完整 | 导出 | 校验进度 | 临时写入校验后原子完成 | 打开目录/导入剪映 | 重导不删源文件 | `TEST-003` |

Master-detail invariant：

```text
selectedId == null || visibleIds.includes(selectedId)
detail == null || detail.id == selectedId
```

## `PAGE-004` 账户、会员、积分、渠道与设置

- Purpose：在现有设置/左栏位置组合展示软件授权、会员和AI额度，并把充值、续费、渠道操作导向对应入口；不向客户解释内部系统分工。
- Data：`API-005..014/021/022/028/040/048/049`。
- Loading：账户、授权、钱包独立加载，未完成项不显示0冒充真实值。
- Empty：钱包未认领给认领码流程；非代理不显示渠道中心。
- Error：刷新失败保留上次安全快照并标 stale；说明本次没有产生新扣费。
- Ready：会员期限、钱包五项数值、模型能力、运行环境与版本。
- Back/refresh：从额度中心回来主动刷新；保持设置当前 tab。
- Repeat：刷新只读；链接/续费/支付按幂等键，不因重复点击重复订单。

| Element / action | Binding | Operation | Input/output | Owner | AC |
| --- | --- | --- | --- | --- | --- |
| 查看/刷新授权会员 | existing | `API-003/021/028` | current entitlement → combined state | — | `AC-007/010` |
| 认领AI积分账户 | existing | `API-007/040` | link code → account | — | `AC-007` |
| 查看/刷新余额 | existing | `API-008/010` | current account → aggregate projection | — | `AC-007` |
| 充值/兑换AI积分 | existing external Growth | `API-009` | code → ledger entry；client returns refresh | — | `AC-008` |
| 续费年度会员 | existing external Growth | `API-021/022/048/049` | renewal context/order/payment | — | `AC-010` |
| 渠道中心（仅代理） | existing external Growth | `API-012/013/014` | options/order/inventory | — | `AC-009` |
| 模型配置与检测 | existing | `API-005/006/028` | signed bundle/managed service → safe projection | — | `AC-007` |
| 主题/个性化 | static local preference | — | UI preference only | — | `AC-001` |
| 软件更新 | planned + visible “更新服务配置中” | — | signed package/update receipt | `X-03/HARD-007` | `AC-011` |
| 脱敏诊断导出 | planned + visible “规划中” | — | safe support package | `HARD-009` | `AC-012` |

| AC | Given | When | Immediate feedback | Settled postcondition | Next action | Back/refresh | TEST |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `AC-007` | 当前权益 | 刷新/认领 | 独立区域加载 | 只显示当前entitlement唯一账户与Activity期限 | 充值/创作/修复认领 | 返回保持tab并刷新 | `TEST-004` |
| `AC-008` | Growth页面 | 核销充值码 | 平台显示处理中 | 唯一钱包增加，Moving回读一致 | 返回创作 | 重复核销同结果 | `TEST-004` |
| `AC-009` | 有/无代理身份 | 打开账户 | 代理才显示渠道中心 | 价格/库存以Growth锁定值为准，零佣金 | 批采/查看库存 | 返回刷新身份 | `TEST-004` |
| `AC-010` | 年度/永久权益 | 查看续费 | 年度显示资格；永久不显示伪价格 | 支付后Activity期限唯一顺延 | 返回客户端刷新 | 重复不新增lineage | `TEST-004` |

## Machine-checkable journey contracts

```frontend-journey-contract
{
  "schema": "frontend-journey-contract/v2",
  "task_id": "X-09-DESIGN",
  "copy_guard": { "forbid_internal_ids": true },
  "watched_paths": ["src-0811/electron", "src-0811/engine", "src-0811/dist"],
  "required_checks": [
    { "id": "AC-001", "test_id": "TEST-002" },
    { "id": "AC-002", "test_id": "TEST-002" },
    { "id": "AC-004", "test_id": "TEST-003" },
    { "id": "AC-007", "test_id": "TEST-004" },
    { "id": "AC-008", "test_id": "TEST-004" },
    { "id": "AC-010", "test_id": "TEST-004" }
  ],
  "required_conditions": ["loading", "empty", "error", "back", "refresh", "repeat"],
  "viewports": [{"width":1440,"height":900},{"width":1024,"height":700}],
  "coherence_groups": [{
    "id": "artifact-workspace",
    "pattern": "master-detail",
    "control": "workspace-filter",
    "collection": "artifact-list",
    "selection": "selected-artifact",
    "detail": "artifact-detail",
    "transition": "filter-or-refresh",
    "policy": "clear",
    "check_ids": {
      "collection_matches_control": "AC-004",
      "selection_valid_or_empty": "AC-004",
      "detail_matches_selection_or_empty": "AC-004",
      "next_action_when_empty": "AC-004"
    }
  }]
}
```

## Acceptance and telemetry

- AC ownership：沿用 `PRODUCT_SPEC.md` 的 `AC-001..012`；`TEST-001..004` 负责桌面端组合旅程。
- 观测：授权/钱包/对话/生成/导出失败仅记录安全摘要和 referenceId；不记录密钥、完整卡密或用户原文。
- Accepted risk：无。`API-035/036` 与更新/诊断在其 owner 完成前必须诚实标“规划中”，不能伪接线。
- Customer-copy guard：可见文本不得含 `Activity`、`Growth`、`OmniHi`、`API Key`、`provider`、`token`、“受管凭据”“签名下发”或“期限以 Activity 为准”；这些名称只允许存在于内部合同、代码标识和脱敏日志。
