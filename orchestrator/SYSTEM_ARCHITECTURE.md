# SYSTEM_ARCHITECTURE — 媒措Moving 物理架构

> 本文件只定义代码与数据的物理归属；产品行为以 `PRODUCT_SPEC.md` 为准，跨项目操作细节在 `2-contract` 阶段形成。拓扑变更必须先改本文件和决策记录，再改实现。

## 1. 系统房间

```text
用户
  │
  ▼
媒措Moving renderer（展示/交互，只读组合投影）
  │ preload IPC
  ▼
Electron main（主机能力、安全存储、Activity/Growth 客户端、进程管理）
  ├── Codex app-server / Skills（真实对话与工作流编排）
  ├── Moving engine（图片/视频/媒体任务、恢复、拼接）
  ├── 本地项目目录（创作项目/会话/任务/产物/take 的唯一写者）
  ├── Activity（许可证、设备、期限、撤权、配置短票权威）
  └── Growth（商品、订单、渠道、续费、AI 钱包、签名配置权威）
         ├── OmniHi / ASR 等受管模型服务
         └── 链动小铺（外部收款与发码；首期无可信 Webhook）
```

### 房间与责任

| 房间 | 物理位置 | 责任 | 不拥有 |
| --- | --- | --- | --- |
| Moving renderer | `src-0811/renderer/`（CONTRACT 选定的新可维护 React 源目标）；`src-0811/dist/` 现有无 sourcemap 发行 bundle 仅作迁移期行为 oracle | 页面、对话/任务/产物/权益投影展示、用户意图 | provider 密钥、license 真相、钱包真相、直接主机命令 |
| Electron main / preload | `src-0811/electron/` | IPC、safeStorage、Activity/Growth 安全客户端、Codex/engine 子进程、运行时路径 | 复制 Growth/Activity 数据库、伪造成功状态 |
| Moving engine | `src-0811/engine/` | 图片/视频/音频任务、taskNo 恢复、媒体处理、项目原子写 | Electron UI、商业订单、license 期限 |
| Skills | `src-0811/skills/`, `src-0811/project-skill-rules.json` | `universal` 与四类垂直创作编排、候选方案和工具调用 | 直接修改 Growth/Activity 权威状态 |
| Moving 本地项目 | 用户项目目录；schema/路径在 CONTRACT 固化 | 项目、会话、CreativePlan、GenerationTask、Artifact、TakeSelection | 商品、价格、钱包、设备授权 |
| Growth | `/Users/zyongzhu/Workbase/Thirdspace-growth` | 商品/SKU/计划、订单/续费/退款、渠道批采、AI 钱包、签名模型配置 | 设备运行许可、本地创作事实 |
| Activity | `/Users/zyongzhu/Workbase/Thirdspace-activity` | 激活码、设备绑定、有效期、撤权、配置短票 | 商品价格、渠道收益、AI 钱包、本地创作事实 |
| CreatorOS reference | `/Users/zyongzhu/Workbase/Thirdspace-creator` | 已验证规则与客户端接入模式的参考来源；必要时承载经合同批准的共享客户端能力 | 媒措Moving运行时真相；不是完成媒措Moving旅程的替代证据 |
| OmniHi / 上游模型 | 外部受管服务 | 实际模型能力、任务状态、聚合用量/冻结快照 | 平台钱包、软件授权 |
| 链动小铺 | 外部平台 + 受控人工交付 | 展示、收款、发放预生成码、退款凭据 | Growth支付终态、自动履约和撤权 |

## 2. 依赖与调用规则

| 规则 ID | 规则 | 执行/验证 |
| --- | --- | --- |
| `R1` | renderer 只经 preload 暴露的窄 IPC 调用主进程，不直接 import Electron/Node 主机能力 | `boundaries.config.json` 扫描 `src-0811/dist` 的直接主机 import |
| `R2` | engine 不 import Electron；主机与商业集成由 main 注入参数/受限客户端 | `boundaries.config.json` 扫描 `src-0811/engine` |
| `R3` | Growth、Activity 与 Moving 通过版本化服务合同和票据通信；客户端不得直连或写两者数据库 | CONTRACT 操作表 + 集成测试 + program receipt |
| `R4` | Activity 先证明当前设备权益，再签发短票；Growth 校验短票后返回产品/渠道范围内的签名配置与钱包投影 | 合同负例：坏签名、过期、跨产品、跨渠道、版本倒退均 fail closed |
| `R5` | 上游模型凭证只在受保护进程短时存在；renderer、项目文件、日志、导出包和回执不含密钥 | 秘密扫描 + 打包态旅程 |
| `R6` | 链动首期不存在可信 Webhook；只有 Growth 核销或受控人工证据可推进本地显示 | 合同状态机 + program 负例 |

## 3. 单写者与组合投影

| 数据 | 唯一权威/写者 | Moving 如何消费 |
| --- | --- | --- |
| 创作项目、会话、方案、任务、产物、take | Moving 本地项目服务 | renderer 通过 IPC 读取同一索引；Skills/engine 经受控项目接口写入 |
| 软件商品、订单、续费、退款、渠道、AI 钱包 | Growth | 读取签名配置/钱包投影；不得本地创建第二份可写会员或余额 |
| 激活码、设备、期限、撤权 | Activity | 读取当前授权投影；不得本地延长/缩短期限 |
| provider 实际用量/冻结 | OmniHi 等上游，Growth 聚合 | 界面展示 Growth 组合结果，不伪造逐任务钱包流水 |
| 链动付款/人工退款凭据 | 链动 + 受控操作员 | 必须经 Growth/Activity 既定动作形成权威结果后刷新 |

跨项目事务采用“各权威系统单写 + 幂等 lineage/事件/回读”，不使用客户端跨库事务。任何未知终态先隔离和 lookup，再决定重试。

## 4. 当前基线与重构约束

- `src-0811/dist` 是约 859KB 的压缩发行 bundle、无 sourcemap；它可运行，但不是长期可维护前端源码。`HARD-001` 必须在 CONTRACT 选择“取得源码”或“可复现重建并保持能力”的路径。
- `HARD-001` 的 CONTRACT 路径已选定：在 `src-0811/renderer/` 建立可维护 React 源，复用现有 preload、Electron main、engine 与 Skills；现有 `dist/` 只作为行为/视觉对照，不直接长期打补丁。首个 UI BUILD 切片必须先证明五入口、项目打开和现有 IPC 能力不丢失。
- Growth 软件零售采用一个配置驱动 `SoftwareRetailProgram` 泛化现有 CreatorOS 服务；`storeSlug=moving` 与独立商品绑定，旧 CreatorOS 路由保留兼容 alias，不复制第二套订单/码池。
- 现有画布是 React Flow 的流程/资产/产物浏览器，具备缩放/平移/视口保存，但节点不可任意拖拽连线。本计划完善浏览与真实产物联动，不引入通用节点编辑域。
- `GenerationTask` 已有 taskNo/原子状态基线；多 take 需要在同一任务/产物账本上扩展，禁止另建平行真相。
- 现有引擎把部分“积分”近似成人民币成本；目标 Growth 采用 units 与聚合用量。界面和合同必须先统一语义，再接商业状态。
- 当前 `boundary-scan` 可执行覆盖 R1/R2，基线 0 条；R3–R6 需要 CONTRACT 和跨项目验收转成可执行合同门。

## 5. 发布拓扑

- 产品形态：Windows x64 与 macOS Apple Silicon 桌面发行物；两端使用相同项目格式和同一版本服务合同。
- 商业拓扑：Moving、Growth、Activity 为运行时参与者；CreatorOS 仅是规则/实现参考，不得用 CreatorOS 通过替代媒措Moving通过。
- 完成权威：各仓局部测试只证明组件；同一 release set 的 `program-gate` 必须覆盖激活、AI积分、`universal`、四类垂直创作、续费/退款，并保存无秘密回执。
