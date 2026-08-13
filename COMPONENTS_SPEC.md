# 媒措Moving Components Spec

## 文档状态

- Stage：`3-design`
- Status：`passed`
- Task：`X-09-DESIGN`
- Source：`UI_RULES.md`、`PAGE_SPEC.md`、`SERVICE_CONTRACT.md`

## `COMP-001` BrandShell

- Purpose：集中提供“媒措Moving”名称、应用标识、浅色默认主题和品牌 token，不改变真实客户端三栏结构。
- Inputs：`theme`, `windowWidth`, `leftCollapsed`, `rightCollapsed`。
- Outputs：折叠/展开、栏宽调整和主题偏好事件。
- States：normal/minimum viewport、light/dark、left/right collapsed。
- Accessibility：栏位调整器可键盘操作；折叠按钮有中文标签。
- Data：本地表现偏好；不读取商业状态。
- Tests：两档窗口无主动作遮挡；旧品牌字符串和旧官网入口归零。

## `COMP-002` EntitlementSummary

- Purpose：在左栏与账户页投影 Activity 授权、Growth会员和配置新鲜度。
- Inputs：`API-028` 的 `license/bundle/offline/stale`；续费上下文来自 `API-021`。
- Outputs：刷新、激活/领取、续费入口。
- States：checking、active-perpetual、active-annual、expiring、expired、revoked、offline-cache、error。
- Accessibility：状态含文字；到期与撤权不得只以红色表示。
- Data：Activity 是期限/撤权权威，Growth 是商品/续费资格权威。
- Tests：永久版不显示伪续费；撤权后禁止新付费提交；刷新保持当前项目上下文。

## `COMP-003` CreditSummary

- Purpose：显示当前权益唯一钱包的总额、已用、冻结、ASR预占和可用余额，并提供 Growth 入口。
- Inputs：`API-008/010/028`；认领由 `API-007/040` 完成。
- Outputs：刷新余额、认领账户、打开 Growth 充值/兑换页。
- States：unlinked、loading、ready、stale、insufficient、error。
- Accessibility：数字使用 tabular-nums；变化附文字，不用动画颜色单独表达。
- Data：只选择当前 entitlement 的一个 Growth 账户，禁止跨账户相加。
- Tests：无“¥1≈1积分”；软件购买码不能进入充值码入口；重复刷新不产生账务事实。

## `COMP-004` CreativeWorkspaceTabs

- Purpose：保留文件/流程/画布三视图，共享 `API-034` 产物索引。
- Inputs：project snapshot、artifact revision、active selection。
- Outputs：切换视图、刷新、打开文件、定位流程/画布节点。
- States：loading、empty、ready、missing/corrupt、drawer-at-minimum。
- Accessibility：tab 具备 tablist 语义，键盘切换，当前项明确。
- Data：`API-029/034`。
- Tests：刷新后选中项仍在可见集合，或明确清空并给下一步；右栏与画布不显示不同版本产物。

## `COMP-005` GenerationTaskCard

- Purpose：展示真实生成任务从 pending 到 terminal 的状态、失败恢复与参考编号。
- Inputs：`API-032/033` task snapshot、签名模型配置 `API-005`。
- Outputs：提交、恢复、停止、重试前确认、打开产物。
- States：draft、pending、submitted、running、completed、failed、unknown、stopped。
- Accessibility：进度有文字；停止/重试按钮提供清晰后果。
- Data：run ledger 与 provider taskNo；unknown 必须 query-first。
- Tests：重复点击不重复付费提交；失败不显示成功；完成后才进入 `API-034`。

## `COMP-006` TakeSelector

- Purpose：在同一镜头/资产的多个 take 之间对比、采纳与回滚。
- Inputs：subject、candidate takes、selected take、revision。
- Outputs：`API-035` select。
- States：empty、candidates、selected、saving、revision-conflict、artifact-not-ready。
- Accessibility：卡片组选中态有 `aria-pressed/selected`，可键盘比较。
- Data：项目状态扩展，由 `X-07` 实现；未完成前必须显示“规划中”且不能伪保存。
- Tests：B→A→重启仍为A，其他 take 不删除，三视图一致。
