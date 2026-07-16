# UI_RULES — manju-studio 设计系统（canonical）

- Stage: `3-design` | Status: `draft`（待总览图人审②） | Upstream: HOUSE_STYLE.md（skill 层默认，DEC-009 沿用）+ SERVICE_CONTRACT §5/§6
- 技术基座：React 19 + Tailwind v4 + shadcn/ui + 自有 token 层（所有 shadcn 语义色映射到 `--manju-*` token，禁止硬编码色值）；图标**单一族 lucide-react**（1.5px 细线，禁止第二 icon 族）；表格/虚拟列表 TanStack Table/Virtual。
- **风格溯源（DEC-009）**：整体沿用 house style「白底紫魂的数据工作台」；v1 曾由 agent 自拍暗色 tokens，经用户否决作废（DEC-008）。项目级覆写仅两处，见 §1 注。

## 1. 主题与 tokens（亮色默认；暗色 token 同构预留，本代只交付亮色）

```css
--brand: #6d4aff;            /* 品牌紫：只做点睛（主按钮/选中态/CTA/图标），大面积永远白/灰 */
--brand-soft: #f2efff;       /* 选中态/高亮区底 */
--bg-canvas: #f8f9fc;        /* 画布 */
--bg-surface: #ffffff;       /* 卡面 */
--border: #e6e8f0;           /* 层次靠边框+底色差，不靠投影 */
--text-primary: #171a25;  --text-secondary: #667085;  --text-tertiary: #98a2b3;
--ok: #12b76a;      --ok-soft: #ecfdf3;
--warn: #f79009;    --warn-soft: #fffaeb;
--danger: #f04438;  --danger-soft: #fef3f2;
--info: #2e90fa;    --info-soft: #eff8ff;
--cost: #b45309;    --cost-soft: #fffbeb;   /* 项目覆写①：花费/预算专用琥珀色（house style 无此角色），tabular-nums */
--radius-control: 8px; --radius-card: 12px; --radius-panel: 16px;
--font: "Noto Sans SC", "PingFang SC", sans-serif;   /* 全局单字体，标题正文同源 */
```

字阶 12/14/16/18/24/32px；**大量 11-13px 小字 + `tabular-nums` 对齐数字**（镜号/金额/统计）。项目覆写②：等宽场景（镜号/ID/金额）用 tabular-nums 而非独立 mono 字体，保持单字体纪律。

**用色纪律**：紫只点睛；状态一律「深色字 + 同色系浅底」徽章（如 成功 = #12b76a 字 on #ecfdf3 底），禁止大色块；阴影近乎无形（卡片 `0 1px 3px @6%`），弹层才 12%。

## 2. 布局骨架（IA-002）

- 左侧栏 **224px**（白卡面 + 右侧 1px 边框）：流水线阶段导航（剧本→资产→分镜→提示词→生成→导出，每项带完成度徽章：已完成 ok-soft / 进行中 brand-soft / 未开始 tertiary / 有告警 warn-soft），底部固定「设置」。
- 页眉 **72px**：项目名（18px semibold）+ 生成任务小组件（运行数 + 累计花费，cost 色 tabular-nums）+ 细预算条。
- 右侧可折叠 AI 助手面板 320px（panel 16px 圆角，独立白卡面）。
- 页边距 24px、区块间距 20px、卡间距 16px；内容区 >1440 居中 max 1200px。

## 3. 组件规约（跨页共用，单一定义）

| 组件 | 规约 |
|---|---|
| ShotCard（镜卡） | 全站唯一镜展示头部：镜号（tabular-nums 加粗）+ 景别/时长徽章（浅底）+ 状态点 |
| PromptCardEditor | 双通道 tab + 版本下拉 + 来源徽章四色固定（编译=info-soft/润色=brand-soft/审核=warn-soft/手改=灰 soft） |
| TakeGrid | 产物对比网格：选用=brand 描边 + 勾徽章（唯一）；重 roll 按钮带单条预估（cost 色） |
| BudgetBar | 已花+运行中预估/上限；≥80% warn，触顶 danger + 全队列暂停横幅 |
| RiskBadge | 合规风险三档（低=info-soft/中=warn-soft/高=danger-soft） |
| AsyncState | 三态封装：loading=骨架屏 / empty=「—」或引导文案+主 CTA（**不摆假数据**）/ error=错误码+修复指引+重试。所有数据区块必须包一层 |
| ConfirmDiff | AI 产物确认门样式：紫顶栏小标 + 内容 + 右下主按钮，候选卡→人点采纳 |

## 4. 状态词汇表（product-integrity 共享词汇，唯一定义处 = `src/shared/vocabulary.ts`）

- 任务状态：`排队中/生成中/已完成/失败/已取消/已过期`；资产：`草稿/已锁定`；分镜：`草稿/定稿`；提示词来源：`编译/润色/审核/手改`；阶段完成度：`未开始/进行中/已完成/有告警`。
- 时间：今天内 `HH:mm`，跨天 `MM-dd HH:mm`；花费 `¥0.00`（两位小数，tabular-nums，cost 色）。

## 5. 错误展示规约（契约 §5 的 UI 侧，四型不变）

1 inline 字段错 / 2 区块 ErrorState / 3 任务级徽章+详情抽屉 / 4 全局横幅——映射清单见 PAGE_SPEC 附录。禁止裸 toast；CONTENT 类错误必须展示供应商原因并联动 RiskBadge。

## 6. 交互纪律（house style 同源）

- 每个区块带 `data-slot` 语义锚，测试与样式锚它不锚 class。
- 诚实 UI 铁律：空态不摆假数据、加载态真加载、禁用按钮必带原因（tooltip）、未接线功能显式「规划中」徽章而非假可点。
- 危险操作（覆盖导入/取消整批/回滚/全部重生）走确认门，写明后果与费用影响。
- 全键盘可达（J/K 移动、Enter 详情、Space 选用）；动画 ≤150ms；生成中用「排队位次/预计等待」不用无限 spinner。
