# 媒措 AIGC 创意中心相对 Moving 0.8.11 的 Git 差异核查

## 结论

`BlancheTom/meicuo-aigc-creative-center` 不是 `Thirdspace-moving` 的 Git 分支，也不能从提交历史证明是“在 Moving 上修改”。两仓无共同祖先；排除依赖和构建产物后，与 `src-0811` 只有 `package.json` 一个同路径文件，内容也完全不同。它更接近独立重建的短剧专用版，不能直接 merge 或挑提交。

## 核查基线

- 朋友仓首提交：`ac5b354`，当前核查提交：`f658044`。
- Moving 基线：`Thirdspace-moving/src-0811`，当前仓提交 `9134a3f`。
- 方法：只读 clone 到临时目录，核对 `git merge-base`、提交历史、实际源文件、构建和测试；未修改两个工程。

## 朋友描述逐项核实

| 项目 | 结论 | 证据 | 对媒措Moving的处置 |
| --- | --- | --- | --- |
| 软件改名 | 已落代码，但名称是“媒措AIGC创意中心”，内部仍有 `drama-factory` | `f658044 package.json:2-3`; `55cbc13 src/desktop/renderer/index.html:10,26`; `src/desktop/main.mjs:80,587` | 只参考信息架构；目标品牌以用户确认的“媒措Moving”为准 |
| 产品收窄到漫剧/短剧 | 属实 | `src/desktop/renderer/index.html:27,68,224,349`; `src/desktop/creativeConversation.ts:129,674` | 不采用产品范围；媒措Moving保留五类入口 |
| 保留 Agent/Skills | 仅有自定义创作Agent契约，没有Moving的Skills/Codex基础设施 | `src/models/creativeAgentContract.ts`; 仓库无`skills/` | 输出校验可借，不能据此声称Skills已保留 |
| 真实文字对话 | 已实现远程文字模型调用，并拒绝正常创作路径用本地脚本冒充 | `src/models/screenwriterAdapter.ts:384-525`; `src/desktop/main.mjs:801-825` | 借鉴对话决策/修复契约，接入Growth受管配置 |
| 密钥体验 | 默认本地模型；真实模型为桌面BYOK，会要求API Key | `src/models/modelSelectionStore.ts:19-25`; `src/desktop/main.mjs:359-390,814-816`; `README.md:15-17,216-220` | 禁止原样采用，避免重现“为什么还要输入密钥” |
| GPT-5.5优先 | 未实现生产默认/优先；主要出现在测试或人工选择 | 同上；`test/screenwriter-adapter.test.ts` | 模型选择必须来自Growth签名配置，不写死此结论 |
| 右侧产物预览 | 已真实实现对话—右侧作品/文件结构 | `55cbc13 src/desktop/renderer/index.html:241-365`; `src/desktop/projectWorkspaceView.ts:49-60` | 借鉴用户结果与状态，不直接搬纯DOM实现 |
| 无限画布 | 有节点/边、缩放平移和阶段节点 | `b3f009f src/desktop/renderer/canvas-experience.js:1-164`; `d7fd4ee src/desktop/projectWorkspaceView.ts:168-318` | 只借图数据逻辑；Moving已有React Flow浏览画布，不替换前端栈 |
| 项目/线程/任务/素材文件 | 大部分存在 | `d2f94e7 src/desktop/renderer/thread-management.js`; `src/desktop/generationQueueView.ts`; `src/ledger/`; `src/desktop/projectWorkspaceView.ts:113-165` | 用作行为与测试参考 |
| 激活/会员/积分 | 仅激活码和余额展示骨架，支付写死`paymentReady:false` | `1a21a5f src/desktop/accessCenter.ts:56-89`; `src/desktop/main.mjs:247-268,749-782` | 不复用商业实现；Growth/Activity仍是权威 |
| OmniHi文字 | 有真实HTTP适配器，走`/openai/chat/completions` | `f658044 src/models/screenwriterAdapter.ts:443-467` | 协议可参考，但去除用户Key |
| 图片生成 | 有同步/异步提交和续查，模型动态选择，不是默认Image 2 | `6ddcdc9 src/models/imageGenerationAdapter.ts:293-388` | 适配器可作为CONTRACT证据，需重新核验中转契约 |
| Seedance 2.0 | 有提交、轮询、逐镜队列，支持4–15秒，UI常用10/15秒 | `f658044 src/models/omniHiVideoAdapter.ts:8-21,64-123,218-260`; `src/desktop/seedanceShotGeneration.ts:39-97`; `index.html:216-220` | 重点借鉴幂等续查；仓库无真实付费回执，不能认定已联调完成 |

## 可运行性

- 使用 Node 22 时 TypeScript 构建通过，88 个测试文件、516 项测试通过。
- 测试主要注入假响应，不能代替真实模型、会员、积分或出视频回执。
- 默认 Node 25 安装会因 `better-sqlite3` 原生依赖失败，不能直接作为媒措Moving构建基线。

## 复用决定

### 借鉴优先

- 四阶段短剧创作流程与真实对话决策契约。
- 右侧产物的用户反馈和图数据模型。
- OmniHi 图片、Seedance 2.0提交/轮询/幂等续查机制。
- 线程、项目、任务与产物的行为测试场景。

### 明确不采用

- 短剧单一产品壳。
- 桌面BYOK和默认本地模型。
- 激活/积分占位实现。
- 纯DOM前端和画布实现。
- 任何“GPT-5.5 / Image 2 已默认优先”“商业闭环已完成”“真实视频已联调”的自报结论。
