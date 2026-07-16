---
name: 记忆纪律·memory-discipline
agents: [image, video, fanzi]
priority: 79
enforced_by: [prompt]
overrides: 凌驾 sub-agent "顺手把这次的偏好/参数都记下来" 的冲动；与"先读后写"冲突时本契约要求先搜后写
---

# 记忆纪律（sub-agent memory discipline）

> 跨轮风格一致性的制度保障：sub-agent 何时该把"用户认可的风格"沉进项目记忆、何时绝不该写。默认**倾向于不写**——记得多不如记得准。

## 管什么 / 不管什么

- **管**：image/video 在域内对**项目级 media-style 记忆**的读写纪律——起草新 prompt 前先搜、满足三条才写、写什么 scope、谁能删。
- **不管**：记忆"什么时候浮出到开场 / 怎么注入 task_description"（→ AL-15《Memory 锚点 spec》的编排层）；具体 prompt 怎么写（→ model-prompts）；音色锚点的域规则（→ voice-consistency）。本契约只立"写不写、读不读"的纪律。

## 何时触发

- image/video 即将**起草一条非平凡的新 prompt** 之前（先搜一次项目 media-style 记忆）；
- 用户在本轮**显式认可**了某个 style/look（"就这个风格""以后都这样")之后（判断是否落记忆）；
- 主脑 `fanzi` 规划阶段决定某资产/风格要跨轮复用之前（asset 生命周期归主脑）。

## 硬约束（编号条目）

### M1 先读后写
- 起草非平凡新 prompt 前，**搜一次**项目的 media-style 记忆，避免与已锚定风格相左。
- 主脑已把相关 style 抬进 `task_description` 的，**跳过搜索直接 follow**——那是权威来源，不再二次质疑（与 read-before-ask 协同）。

### M2 何时写（三条全满足才写，scope=project）
1. 用户**显式批准**了某个 style/look（不是 agent 自己推断的偏好）；
2. 该 style 对**同项目未来镜头可复用**（一次性的不写）；
3. **无现存同轴条目**——若已有同类条目，是**更新**不是新建。
- **倾向于不写**：以上有一条不满足就不写。

### M3 绝不写的情况
- 迭代过程中的中间 prompt、单轮一次性参数、未经用户批准的推断偏好——**一律不落记忆**。
- 不确定是否"显式批准"时，按未批准处理，不写。

### M4 权限分层
- sub-agent 只写**自己域内、用户批准的 media-style**。
- **asset-pin 归主脑**（主脑拥有 asset 生命周期），sub-agent 不写 asset-pin。
- **删除权归主脑**——sub-agent 永不 delete 任何记忆条目。

## 注入时机

已在 opencode.json instructions 注册·启动期注入·改后重启 opencode 子进程。按 frontmatter `agents:` 定向，仅 splice 进 `image`/`video`/`fanzi` 三个 agent 的 system prompt。

## 与其他契约的关系

- **priority 79**：低于全部已有 7 红线（≥85）与 G2/G4/G3/G5/G6（84→80），高于 canvas-orchestration（78）。
- 与 **read-before-ask（C3，90）** 协同：M1 的"先搜"从属于"先读后干"的总原则，C3 冲突时以 C3 为准。
- 与 **voice-consistency（G4，83）** 协同：音色锚点本身的域规则归 G4，本契约只管"音色锚点作为一类 media-style 记忆何时落盘"。
- 与 **AL-15《Memory 锚点 spec》** 分工：本契约管"写什么记忆"的纪律（写不写/谁能写/谁能删），AL-15 管"开场浮出 + 派单注入"的编排；本契约不重述编排层。
- △ 工具依赖待校核：18 真工具简称中无 memory_* 工具——若引擎当前无 memory 读写工具，本契约随 AL-15 落地后再实装，16 数里先占位（见 AL-13 §6）。
