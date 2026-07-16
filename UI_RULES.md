# UI_RULES — manju-studio 设计系统（canonical）

- Stage: `3-design` | Status: `draft` | Upstream: PRODUCT_SPEC IA 章 + SERVICE_CONTRACT §5/§6
- 技术基座：React 19 + Tailwind v4 + Radix primitives；图标**单一族 lucide-react**（禁止混用第二 icon 族）；表格/虚拟列表 TanStack Table/Virtual。

## 1. 主题与 tokens

创作工具用深色工作台主题（行业心智：剪映/梵子/DaVinci），亮色为 v2 可选项，tokens 从第一天双轨定义但只交付 dark。

```css
--bg-app: #0d0f14;        /* 全局底 */
--bg-surface: #151821;    /* 卡片/面板 */
--bg-raised: #1c202c;     /* 抽屉/弹层 */
--border: #2a2f3d;
--text-primary: #e8eaf0;  --text-secondary: #9aa1b4;  --text-disabled: #5b6172;
--accent: #4f7cff;        /* 主操作/选中态 */
--accent-hover: #6b91ff;
--ok: #3ecf8e;  --warn: #f5a623;  --danger: #f0565a;
--cost: #d8b45a;          /* 花费/预算专用色——钱的颜色全站唯一 */
--radius-card: 10px; --radius-ctl: 6px;
--font: "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif;  /* 中文优先 */
--mono: "JetBrains Mono", monospace;  /* 镜号/ID/花费数字 */
```

字号阶梯：12/13(正文)/14(强调)/16(节标题)/20(页标题)。行高 1.6（中文）。

## 2. 布局骨架（IA-002 的实现规则）

- 左侧**流水线阶段导航**（固定 200px）：剧本→资产→分镜→提示词→生成→导出，每项带完成度徽标（未开始/进行中/已完成/有告警）；底部固定 设置。
- 右侧**AI 助手面板**（可折叠，320px）：全局常驻（IA-011），不随页面切换丢会话。
- 中央内容区：单页滚动或虚拟列表；宽度 >1440 时内容区最大 1200px 居中。
- 全局顶栏：项目名 + 生成任务小组件（运行中数量/花费累计，点击跳 IA-007）+ 预算余量条。

## 3. 组件规约（跨页共用，单一定义）

| 组件 | 规约 |
|---|---|
| ShotCard（镜卡） | 全站唯一的镜展示单元：镜号(mono) + 景别/时长徽标 + 状态点；提示词工作台/分镜表/产物墙共用同一头部 |
| PromptCardEditor | 双通道 tab（图片/视频）+ 版本历史下拉 + 来源徽标（compile/polish/review/manual 四色固定） |
| TakeGrid | 产物对比网格：勾选=选用（唯一），重 roll 按钮带**单条预估花费**（--cost 色） |
| BudgetBar | 预算护栏可视化：账本已花 + 运行中预估 / cap；≥80% warn 色，触顶 danger + 全队列暂停横幅 |
| RiskBadge | 合规风险徽标（FR-014）：low/mid/high 三档，全站同色（warn/danger） |
| AsyncState | 统一异步三态封装：loading(骨架屏)/empty(引导文案+主 CTA)/error(错误码映射文案+重试)——**所有数据区块必须包一层，禁止裸内容** |
| ConfirmDiff | 助手写确认（API-028）：结构化 diff 视图，逐条勾选应用 |

## 4. 状态词汇表（product-integrity 共享词汇，唯一定义处）

- 任务状态中文文案：`排队中/生成中/已完成/失败/已取消/已过期`（对应契约 PENDING/RUNNING/SUCCEEDED/FAILED/CANCELLED/EXPIRED，全站不得出现第二套同义词）。
- 资产状态：`草稿/已锁定`。分镜状态：`草稿/定稿`。提示词来源：`编译/润色/审核/手改`。
- 时间格式：今天内 `HH:mm`，跨天 `MM-dd HH:mm`；花费格式 `¥0.00`（两位小数，mono）。

## 5. 错误展示规约（契约 §5 的 UI 侧）

每个 `AppError.code` 映射到四种展示形态之一（PAGE_SPEC 附全枚举清单）：
1. **inline 字段错**（E_VALIDATION/E_PROVIDER_PARAM）：表单项下方红字；
2. **区块 ErrorState**（E_FS_*/E_NOT_PROJECT/E_SCHEMA_*）：AsyncState error 态 + 修复指引；
3. **任务级错误**（E_PROVIDER_*）：任务行内徽标 + 详情抽屉（含供应商原始错误与日志链接 API-032）；
4. **全局横幅**（E_BUDGET_EXCEEDED/E_PROVIDER_BALANCE：queue 暂停横幅；E_KEYRING：跳设置）。
禁止裸 toast "未知错误"；CONTENT 类错误必须展示供应商给出的原因并联动 RiskBadge。

## 6. 可达性与降噪

- 全键盘可达（表格行操作有快捷键：J/K 移动、Enter 详情、Space 选用）。
- 破坏性操作（覆盖导入、取消整批、回滚版本）二次确认；确认弹窗必须写明后果与费用影响。
- 动画 ≤150ms；生成中不用无限 spinner，用"排队位次/预计等待"（契约 §4.3 降级路径的两种展示态都要实现）。
