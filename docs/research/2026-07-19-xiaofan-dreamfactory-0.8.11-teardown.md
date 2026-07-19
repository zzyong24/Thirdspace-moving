# 小梵梦工厂 0.8.11 源码拆解 —— 相对 梵子画布 2.5.104 / 恢复版 0.1.0 的架构级重写简报

> 日期：2026-07-19 ｜ 逆向对象：`小梵梦工厂 Setup 0.8.11.zip`（内含 NSIS 安装器 `小梵梦工厂 Setup 0.8.11.exe`，405MB，Windows x64）
> 对比基线：本仓已拆的官方 `梵子画布 2.5.104` 与恢复独立版 `0.1.0`（见 [`2026-07-16-fanzi-2.5.104-vs-recovered.md`](2026-07-16-fanzi-2.5.104-vs-recovered.md)）
> 拆解方法：`7zz`（NSIS→`$PLUGINSDIR/app-64.7z` 403MB→`resources/app.asar` 20MB）+ `@electron/asar extract` + `7zz x app.asar.unpacked/{engine,skills}`。全部产物在 session scratchpad，大二进制（exe/7z/asar 共 ~800MB）用完即删，仅留 117MB 文本。
> file:line 基于 0.8.11 的 `electron/*.cjs`（asar 内运行版）与 `app.asar.unpacked/{engine,skills}/*`。

---

## TL;DR（先读这一条）

**0.8.11 不是 2.5.104 的"新版本"，而是 fanzi 团队对旧节点画布的一次彻底重写（rebuild），代号 `shotfun-rebuild`。** 与上次逆向"2.5.104 与 0.1.0 同源同构"的结论**完全相反**——这次是真·架构级换代。四条硬证据：

1. **package.json 直接自证是 rebuild**：`name: "shotfun-rebuild"`、`version: 0.8.11`、`type: module`、`main: electron/main.cjs`，且**首次显式声明技术栈**：`@xyflow/react`（React Flow v12，画布内核）+ `react@19` + `lucide-react` + `react-markdown` + `remark-gfm`。旧版 package.json 只有 `ffmpeg-static`+`undici` 两个运行时依赖、renderer 是 4.6MB 巨石。

2. **Agent 引擎换代：OpenCode → OpenAI Codex**。旧版靠 `opencode-bin` + `opencode-process.js`；新版捆绑 `resources/runtime/codex/codex.exe`（313MB），主进程 `main.cjs` 明写"内嵌 **codex app-server** 客户端"，走 **JSON-RPC over stdio**、**并行会话**（1 会话=1 codex 进程），并主动禁用 codex 自带的 `.system` 内置技能（imagegen 等）。

3. **产品范式换代：通用无限画布 → 自主 AI 制片人**。首页从"92 导演风格积木自由编排"变成 5 个成品级项目类型（`universal` AI 制片人 / `drama-gen` 短剧 / `drama-redraw` 转绘 / `koubo` 口播 / `ecommerce` 电商），核心承诺"自动理解需求、制定方案、推进到成片，**付费前只确认一次**"。

4. **但后端仍是同一家（api.fanziai.com）**。relay 网关 `api.fanziai.com/v1`、`/license/verify`、`/xiaofan-updates/latest.json`；且 `license-service.cjs` 注释直说"**Keep this byte-for-byte compatible with the old 梵子画布 client**，让旧卡密继续可用"、设备指纹前缀 `fz-`（fanzi）。**⇒ 小梵梦工厂 = 梵子画布的同公司换代产品，不是第三方。**

**对本仓的战略含义（最重要）**：你团队当前的宪法是"只优化不重写 0.1.0（旧节点画布）"。但朋友的公司**已经出货了一个彻底重写版 0.8.11**，且这个重写版**已内建了本仓 BACKLOG 的多个待办**（幂等防重复扣费 C-008、跨平台就绪 C-001、密钥加密 C-002）。**迭代基线是否要从 0.1.0 切到 0.8.11，是一个需要你拍板的方向决策**——详见 §10、§13。

---

## 1. 定性：这是谁的什么

| 项 | 官方 2.5.104 / 恢复版 0.1.0 | **小梵梦工厂 0.8.11** |
|---|---|---|
| package `name` | `fanzi-canvas` / `infinite-canvas-workbench` | **`shotfun-rebuild`** |
| `version` | 2.5.104 / 0.1.0 | **0.8.11** |
| `main` | `dist-electron/main.js` | **`electron/main.cjs`** |
| 声明依赖 | `ffmpeg-static`+`undici`（仅 2 个） | **`@xyflow/react`+`react@19`+`lucide-react`+`react-markdown`+`remark-gfm`** |
| 主二进制 | 梵子画布.exe 188MB | **XiaofanDreamFactory.exe 225MB** |
| 卸载器 | Uninstall 梵子画布 | **Uninstall XiaofanDreamFactory.exe** |
| 后端域名 | `api.fanziai.com`（+ renderer 默认 baseUrl） | **`api.fanziai.com`（未变）** |
| license 产品号 | 梵子画布卡密 | **`xiaofan-dream-factory`**（`license-service.cjs:9`），且**卡密/设备指纹与旧梵子画布字节兼容**（`license-service.cjs:22-24` 注释 + `fz-` 前缀） |
| 内部 serviceName | — | **`xiaofan_dream_factory`**（`codex-config.cjs` buildThreadParams） |

**血缘链（本次逆向确证 + 一处推断）**：
- **确证**：0.8.11 与旧梵子画布同后端（api.fanziai.com）、同公司、故意保持卡密兼容。这是 fanzi 自己的换代。
- **确证**：skill 体系里反复出现"**作者**（author）"这一上游概念，`_shared/` 保存"作者随包 prompts/references/scripts"，`shotfunclaw-adapter.mjs` 主动拦截直连 `shotfun.cn` / `open.shotfun`（"禁止直连旧 ShotFun Provider"）。即：新版把一套**上游 ShotFun 作者能力**适配（rebuild）到了 fanzi 自家 relay 上。
- **推断（待你确认）**：`ShotFun` 是 fanzi 自己更早/国际线的代号，还是真第三方上游——从 `name: shotfun-rebuild` + `小梵(xiaofan)` + api.fanziai.com 同源看，更像同一生态内的"作者引擎→客户端"分层，而非外部第三方。报告其余部分对此保持中性表述。

---

## 2. 架构级变化总览（对比旧版）

| 维度 | 旧 2.5.104 / 0.1.0 | 新 0.8.11 | 性质 |
|---|---|---|---|
| `app.asar` 体积 | **518MB** | **20MB** | 内容外置到 `app.asar.unpacked/{engine,skills}` |
| renderer bundle | `index-CPAyzhTn.js` **4.6MB**（235k 行巨石） | `index-DIOpOktg.js` **859KB** minified，无 sourcemap | 精简 5.4×；skills/知识全外置 |
| 前端栈 | 未声明（Vite 产物，React 隐式） | **显式 React 19 + @xyflow/react(React Flow v12)** | 现代化重写 |
| Agent 引擎 | OpenCode（opencode-bin + opencode-process.js） | **OpenAI Codex**（runtime/codex/codex.exe 313MB，app-server/JSON-RPC） | 引擎换代 |
| 主进程 | 单体 `main.js` 143KB + 16 散模块 | `main.cjs` 134KB + **17 个聚焦 `.cjs` 模块**（codex-*/runtime-*/relay-*/license-*） | 模块化重构 |
| 运行时布局 | opencode-bin / node-bin / blender 散落 | 统一 `resources/runtime/{bin,codex,node}` | 规整 |
| 媒体二进制 | 仅 ffmpeg.exe | **ffmpeg.exe + ffprobe.exe** | 补齐 probe |
| 3D / Blender / 动捕 | 完整 Blender + momask 集成 | **整条移除**（blender/momask/motion 全 0 命中） | 砍功能，聚焦 2D |
| 变现网关 | `api.fanziai.com` + HS256 JWT `license.creditToken` 积分网关 | **relay = new-api 聚合网关**（/v1/models + /api/pricing，按秒/按次/按量计费） | 换实现，同模式 |
| 模型档 | gpt-image-2 / kling / nano-banana / seedance-2 / veo / seedream | **gpt-image2 / nano2 / seedream5 / z-image / seedance sd2.0 / kling_3_omni / wan_2_6 / vidu_q3 / sora_2 / omnihuman_1_5 / gemini-3.5-flash…** | 全面升级到最新款 |
| skill 体系 | 92 sk_core + 44 opencode skill（导演风格为轴） | **21 SKILL.md + 59 engine 工具**（制片流水线为轴） | 重组、瘦身 |
| 跨平台 | 满屏 `D:/` 真实硬编码 | **只剩 1 处注释级 `D:\`；runtime-paths 平台抽象已就绪** | 大幅改善 |
| 密钥/授权 | providers[*].apiKey **明文**；仅 license 段 enc1: | **license 卡密走 safeStorage 加密**；变现改卡密+relay token（BYO-key 退场） | 安全面收窄 |

---

## 3. Agent 引擎：OpenCode → OpenAI Codex（最大的一处换代）

**证据（`electron/main.cjs`）：**
- `:1` 注释：**"内嵌 codex app-server 客户端（从实测通过的 appserver-test.mjs 移植）"**
- `:159-160` **"Codex app-server 客户端：spawn codex、JSON-RPC over stdio、事件转发"**；**"★并行会话架构：一个会话(convId)=一个 CodexClient=一个 codex 进程，互不干扰同时跑"**
- `:272 / :282 / :293` 收发 `{jsonrpc:"2.0", id, method, params}`；服务端→客户端请求（如审批）必须应答否则挂起
- `:342` win32 下 codex 是**孙进程**，用 `_killTree()` 树杀防孤儿
- `:347` 要求 `CODEX_HOME` 目录先存在（否则启动即退出）
- `:348` **"干掉 codex 自带的内置 `.system` 技能（imagegen 等会往聊天里漏一大坨英文说明）；只用我们自己的技能"**

**`electron/codex-config.cjs` 揭示的是 Codex thread 协议：**
- `RELAY_PROVIDER_ID = "relay"`、`DEFAULT_IMAGE_MODEL = "CX-gpt-image-2"`
- `REASONING_EFFORTS = {minimal, low, medium, high, xhigh}`、`MODEL_VERBOSITIES = {low, medium, high}`（GPT-5/Codex 风格 reasoning effort）
- `buildThreadParams({model, modelProvider:"relay", approvalPolicy, cwd, developerInstructions, serviceName:"xiaofan_dream_factory"})` + `buildThreadResumeParams({threadId, …})`（会话恢复）
- 旧图片配置迁移：`gpt-image-2*` / 旧默认 `gpt-image-1.5` → `CX-gpt-image-2`

**`electron/codex-spawn.cjs`（拉起细节）：** Windows 下用 `cmd.exe /d /s /c "<chcp 65001>nul && codex.exe …>"`（UTF-8 代码页修复中文）+ `windowsVerbatimArguments`；`platform!=="win32"` 直接 direct spawn（已有非 Windows 分支）。

> **结论**：`codex.exe` = OpenAI 开源的 **Codex CLI**（Rust），通过其 `app-server` 子命令以 JSON-RPC-over-stdio 驱动。fanzi 把它当作"多路并行的对话内核"，配一个自定义 `relay` provider（指向 api.fanziai.com）、自家 skills、和 `engine/*.mjs` 工具集。**Codex CLI 有官方 mac/linux 构建**——这对跨平台是重大利好（见 §7）。

---

## 4. 变现内核：relay = new-api 聚合网关

**`electron/relay-model-catalog.cjs`（"中转站模型目录的纯逻辑"）：**
- 事实源：带客户令牌的 `GET {base}/v1/models`（账号可见性）+ `GET {base}/api/pricing`（价格/标签/接口类型）。字段 `model_name / model_price / model_ratio / quota_type / supported_endpoint_types / tags` —— **这就是国内流行的开源 LLM 中转面板 `new-api`（one-api 衍生）的 schema**。
- **作者注释坐实**：`main.cjs:563` **"契约（读 `D:\中转站\new-api` 源码确认）"** —— 作者本机就有 new-api 源码，relay 后端即 new-api 实例。
- 计费三态：`¥X/秒`（视频按秒）、`¥X/次`（按次/按条，或 `quota_type===1`）、`按量·Nx`（token ratio）。
- `classifyRelayModel` 覆盖的模型族（可见其"万能中转"野心）：`seedance/sd2/sora/kling/veo/wan/hailuo/runway/luma/vidu/omnihuman/pixverse/pika/cogvideo/hunyuanvideo`（视频）、`gpt-image/dall-e/flux/sdxl/midjourney/seedream/qwen-image/ideogram/nano/banana/imagen`（图片）、`whisper/asr/tts/minimax-speech/music`（音频）。
- 客户端契约：`chat→/v1/chat/completions`、`image→/v1/images/generations`、`video→/v1/videos`（OpenAI 兼容）。

**default base = `https://api.fanziai.com/v1`**（`main.cjs` grep 命中）。这是旧版 `api.fanziai.com` + JWT 积分网关的**继任者**——变现模式一致（充值→按量/按次扣费），实现从"自研 JWT credit gateway"换成"new-api 中转面板"。

---

## 5. 产品形态：5 项目类型 + 22 skill + 59 engine 工具（AI 制片人流水线）

**`project-skill-rules.json` 定义首页 5 个入口**（`schemaVersion: project-skill-rules.v1`）：

| id | 标题 | icon | 走的 skill | 承诺 |
|---|---|---|---|---|
| `universal` | **AI 制片人**（推荐入口） | wand | `universal` | 自动判断类型→检查素材→制定方案→推进成片，**付费前只确认一次** |
| `drama_gen` | 短剧短片 | film | `drama-gen` | 剧本/一句创意→拆分镜→设定图→逐镜出视频→拼成片 |
| `redraw` | 转绘视频 | clapperboard | `drama-redraw` | 源短剧→看懂→资产重铸→目标分镜→重生成（真人↔卡通/韩剧本地化） |
| `talking_head` | 口播视频 | mic | `koubo` | 口播稿→真人/不出镜/混剪，逐字保真音画同出 |
| `ecommerce` | 电商视频 | shopping-bag | `ecommerce` | 商品图→卖点→创意分镜→英文提示词→带货 UGC |

**59 个 `engine/*.mjs` 工具**（Codex 通过 skill 调 `node xxx.mjs`）分层：
- **垂直生成器**（对齐 5 类型）：`drama-generate` / `redraw-generate` / `koubo-generate` / `ecommerce-generate` / `one-shot`
- **流水线阶段**：`identify-assets`（角色/场景/道具识别）、`gen-character-refs`、`build-drama-prompts` / `build-units` / `build-video-group-prompts`、`gen-image` / `gen-image-edit`、`gen-video`、`tts`、`asr-audio`（+`asr_whisper.py`）、`analyze-video` / `probe-vision`、`grab-frame` / `extract-doc` / `ocr`、`subtitle-srt` / `text-overlay`、`assemble`（拼片）、`redact-clip`
- **批量/编排**：`batch-prep` / `batch-run`、`redraw-series-batch` / `redraw-canvas-action`、`run-template`、`index-episodes`、`validate-drama` / `validate-redraw`
- **`engine/lib/`**（共享基建，24 个）：`json-contracts` / `json-result`（结构化输出契约，配 `vendor/jsonrepair` 修 LLM 破 JSON）、`live-model-registry` / `model-access` / `runtime-model-selection`（模型路由）、`relay-chat-task` / `relay-media-profile`（relay 提交）、`run-ledger`（**输入哈希去重账本**）、`project-state` / `redraw-batch-state`、`shotfunclaw-adapter` / `result-adapter`、`ff`（ffmpeg 封装）、`runtime-binaries`、`upload`、`task-registry`、`capability-schema`

---

## 6. skill 体系：Agent Skills(SKILL.md) + "作者/适配"分层契约

**格式**：标准 **Agent Skills**（渐进式披露）——每个 skill 一个带 frontmatter（`name`/`description`）的 `SKILL.md` + `references/`、`scripts/`、`prompts/`、`agents/` 子目录。共 **21 个 SKILL.md、125 个 md、63 .js/46 .mjs/14 .py 脚本、47 png 参考图**。用 `{{SKILLS_DIR}}`、`{{ENGINE_DIR}}`、`{{IMAGE_MODEL}}`、`{{VIDEO_MODEL}}` 模板变量，主进程运行时注入。

**键石 = `_shared/xiaofan-runtime-adapter.md`（小梵运行适配契约）**——这是整个产品策略的浓缩，其权威顺序：
1. `references/author-workflow.md`（**作者业务流程**事实源）
2. 作者随包 `prompts/`+`references/`+`scripts/`（提示词/schema/机械校验）
3. **本适配契约**（只覆盖：旧网络地址、API Key 名、taskCode、CLI 路径、模型目录、工作台路径）
4. `{{ENGINE_DIR}}`（唯一允许提交 relay 任务的运行实现）

> **策略即"只换基础设施、不改作者业务流程/提示词/输出结构/确认门禁/校验/连续性"**——这与你团队把 `梵子画布2.5.104→独立版0.1.0` 做的"独立化补丁"**思路完全同构**，只是这次由 fanzi 官方对上游 ShotFun 作者能力施加。

**契约里的成熟纪律规则**（值得借鉴的 agent 工程）：
- **模型边界**：全部走当前登录账号+relay；禁读/禁传作者旧 API Key；未知视频模型可展示不可付费提交；付费前预检接口类型/时长/参考素材上限。
- **模型选择权威链**：主进程每会话末注入 `RUNTIME_MODEL_SELECTION` + 写 `.shotfun/runtime-model-selection.json`，高于作者示例命令/旧 storyboard/旧 units.videoModel。禁止临时 curl/PowerShell 重复探测 `/v1/models`。
- **幂等**：`run-ledger` 存输入哈希+任务号+状态+结果，"同一成功输入不重复提交"。
- **付费门禁**：`identify-assets`/`batch-run` 默认 dry-run，`--apply-responses`→`--execute` 分级，无人值守+用户确认才 execute。
- **诚实**：错误必须保留真实上游状态/任务号/可恢复动作，禁泛化"模型失败"；下载完成才报成功；不伪造作者隐藏提示词/不直提旧 taskCode（`shotfunclaw-author-coverage.json` 190KB 记录能力缺口）。
- **反幻觉**：路由后必须进入目标 skill 推进，不得凭记忆简化；未执行前不得声称已生成/下载/保存。

---

## 7. 跨平台状态：从"满屏 D 盘硬编码"到"抽象已就绪"（对 mac 移植重大利好）

**旧版**（见上次简报 §2）：main.js 满屏 `D:/fanzi-opencode-cache`、`D:\Blender`、`D:\ClaudeConfig\tools\momask`，官方一行 mac 代码都没有。

**新版**：
- **仅 1 处 `D:` 命中，且在注释里**（`main.cjs:563` "读 D:\中转站\new-api 源码确认"）——**真实代码路径的 D 盘硬编码已清零**。
- **`runtime-paths.cjs` 是为跨平台而生的运行时抽象**：
  - `resolveApplicationPaths()` 的 exe 解析**已平台分支**：`process.platform==="win32" ? "node.exe" : "node"`（codex/ffmpeg/ffprobe 同理）。mac 上会去找 `runtime/{node,codex,bin}/` 下**无 `.exe`** 的裸二进制。
  - `resolveExecutable()` 有 **PATH 回退**（bundled 找不到就用 PATH 上的 `node`/`ffmpeg`/`codex`）。
  - `buildRuntimeEnvironment()` 的 Windows 专属（System32/ComSpec/cmd.exe）全部 `process.platform==="win32"` 守卫；导出 `SHOTFUN_RUNTIME_ROOT/ENGINE_DIR/SKILLS_DIR/NODE_EXE/FFMPEG_EXE/FFPROBE_EXE` + `FFMPEG_PATH/FFPROBE_PATH` 别名。
  - `auditApplicationPaths()` 对 engine/skills/codex/node/ffmpeg/ffprobe 做健康检查。
- `main.cjs` 仅 **2 处 `process.platform`**：`:539` win32 分支 + `:2369` `window-all-closed !== "darwin"`（Electron 样板）。`codex-spawn.cjs`/`runtime-probe.cjs`/`license-*.cjs` 的平台分支也都是"win32 特判 + 非 win32 直通"的健康形态。

> **含义**：**新版 0.8.11 的 mac 移植难度远低于旧版 0.1.0。** 旧版 C-001 要跟满屏 D 盘硬编码搏斗；新版只需：① 把 mac 版 `node/codex/ffmpeg/ffprobe` 二进制 provision 进 `runtime/`；② electron-builder 加 mac target；③ 验证设备指纹（`firstExternalMac` 已用 `os.networkInterfaces`，基本跨平台）。**唯一硬前提是 `codex` 的 mac 构建**——若确为 OpenAI Codex CLI 则官方现成有 darwin 版；若是 fanzi 私有 fork 则需其 mac 产物。**这意味着：若基线切到 0.8.11，你团队在 0.1.0 上做的 mac 移植工作（C-001/C-014/C-015）大部分被上游架构改进作废/大幅简化。**

---

## 8. 安全态：license 卡密加密 + 变现模型收窄

- **`license-service.cjs`**：`DEFAULT_VERIFY_URL=api.fanziai.com/license/verify`、`DEFAULT_PRODUCT=xiaofan-dream-factory`、每 60s 复验、离线宽限 15min、时钟容差 2min。卡密 `code` 走 `safeStorage.encryptString`→base64 落盘为 `encryptedCode`，读回 `decryptString`，`isEncryptionAvailable()` 守卫。`preload.cjs:103`："renderer 只拿脱敏状态；完整卡密由主进程 safeStorage 加密保存"。
- **变现模型变了**：旧版是"BYO providers[*].apiKey（明文）+ 可选积分"；新版是"**卡密/license（加密）+ relay Bearer token 走当前登录账号**"。适配契约明令"禁读/禁传作者旧 API Key"——即**用户不再自带第三方 key**，全部走 fanzi relay 账号。
- **对旧 C-002 的影响**：旧版 C-002（把 safeStorage `enc1:` 从 license 扩到 providers[*].apiKey）在新架构下**基本不适用**——因为新版已无"用户明文 provider apiKey"这一面（改卡密+登录 token，且卡密已加密）。安全债的形态整体收窄。

---

## 9. 被移除的能力（新版主动做减法）

在 skills+engine 全文 grep：`blender`=0、`momask`=0、`motion-capture`=0、`opencode`=1（残留提及）、`三维`=2（次要）。

- **Blender / 3D 场景 / 动作捕捉（momask）整条链被移除**。旧版的 `blender-bridge` / `blender-installer` / `motion-bridge` / 24 导演风格里的 3D 相关全部不在。
- **OpenCode 引擎移除**（被 Codex 取代）。
- 产品聚焦收敛为**纯 2D 图→视频的漫剧/口播/电商/转绘流水线**，砍掉了旧版"大而全"的 3D/动捕分支。

---

## 10. 对本仓 BACKLOG 的逐条影响重估

> 本仓当前在 0.1.0（旧节点画布恢复版）上迭代。若朋友已把主线切到 0.8.11，下列多数任务的前提改变。**在你就"基线是否切换"拍板前（§13），以下为两种情形的影响。**

| 任务 | 0.8.11 逆向发现 | 若继续 0.1.0 基线 | 若切到 0.8.11 基线 |
|---|---|---|---|
| **C-001/C-014/C-015 mac 移植/打包** | 新版 runtime-paths 已平台抽象、D 盘硬编码清零、codex 大概率有 mac 构建 | 继续做，但你是在给"旧架构"补 mac | **大部分作废/极简化**：只需 provision mac 二进制 + builder mac target |
| **C-002 密钥加密** | 新版 license 已 safeStorage 加密；无用户明文 provider key | 仍有效（0.1.0 有明文 apiKey） | **基本作废**（新架构无此面） |
| **C-008 幂等防重复扣费** | 新版 `engine/lib/run-ledger.mjs` 输入哈希去重**已内建** | 仍需自己做 | **已由上游解决** |
| **C-006 平台审核/敏感词扫描** | 新版 skills+engine 仍**无**审核扫描（0 命中） | 差异化仍成立 | 差异化**依然成立**（真空未补） |
| **C-007 镜头多 take 管理** | 新版有 `redraw-batch-state`/`run-ledger`，但未见 take 采纳/回滚 | 差异化成立 | 需在 0.8.11 上复核，多半仍是真空 |
| **C-009 真·多供应商 BYO-key** | 新版**反向收紧**：禁用户自带 key，全走 relay | 差异化成立 | **与新版产品方向冲突**（它故意锁 relay），需重新定位 |
| **C-005 renderer 拆包** | 新版 renderer 已从 4.6MB 巨石降到 859KB + React19/ReactFlow 现代栈 | 仍是 235k 行巨石，值得拆 | **上游已重写，无需拆** |
| **C-003 主进程 TS 收尾** | 新版是模块化 `.cjs`（17 聚焦模块），非 TS 但已解耦 | 仍有效 | 形态不同，需重评 |

**一句话**：**0.8.11 已经"顺手"解决/作废了本仓一半的工程化 backlog（C-001/C-002/C-005/C-008/C-014/C-015），只有功能差异化真空（C-006 审核、C-007 多 take）在新版里依然空白。**

---

## 11. 边界提醒：仍必须排除在"独立版"之外的原站耦合

新版同样是**带账号/卡密/自更新的完整商业版**，以下模块存在于 0.8.11，若做独立版**必须继续排除**：

| 原站耦合（0.8.11 有） | 位置 | 处置 |
|---|---|---|
| relay 变现网关（new-api） | `relay-model-catalog.cjs` + `api.fanziai.com/v1` | ❌ 不倒回；独立版需自备 OpenAI 兼容端点 |
| license 卡密验证（每 60s 复验 + 设备绑定） | `license-service.cjs` + `api.fanziai.com/license/verify` | ❌ 不倒回 |
| 自更新拉装 | `update-service.cjs` + `api.fanziai.com/xiaofan-updates/latest.json`（下载 `.exe` 静默装，同源+HTTPS 强校验，**仅 Windows**） | ❌ 不倒回；独立版走手动/GitHub Releases |

**可借鉴 = 功能实现**（Codex app-server 集成范式、run-ledger 幂等账本、runtime-paths 平台抽象、relay 模型分类/计费逻辑、skill 适配契约的纪律规则、59 个 engine 工具的流水线拆分）；**绝不倒回 = 卡密/relay/自更新的原站管线**。

---

## 12. 逆向与磁盘记录

- 解包链：`7zz x`（zip→`小梵梦工厂 Setup 0.8.11.exe` 405MB）→ `7zz e '$PLUGINSDIR/app-64.7z'`（403MB）→ `7zz e resources/app.asar`（20MB）→ `@electron/asar extract`（asar 全解）→ `7zz x 'resources/app.asar.unpacked/{engine,skills}/*'`。NSIS 两层正常，asar 未加密。
- 全包 `darwin/.dmg/mac-/.dylib` **0 命中**——发行仍纯 Windows x64（`XiaofanDreamFactory.exe` + `runtime/{codex,node,bin}/*.exe` + Win DLL 组）。
- 磁盘纪律：起始 192GB 可用；大二进制（setup exe / app-64.7z / app.asar 共 ~800MB）**用完即删**；结束 scratchpad 仅留 117MB 文本产物（`asar/` 28MB + `unpacked/` 89MB），磁盘可用仍 192GB，未在项目/git 留任何大文件。
- 已知限制：renderer bundle 859KB **minified 无 sourcemap**，变量原名/TS 类型不可无损恢复（React19+ReactFlow 结构可辨，细节不可复原）；`electron/*.cjs` 与 `engine/*.mjs`、`skills/**/*.md` 保留完整中文注释与提示词，恢复质量高。本次未反解 `codex.exe`（313MB）二进制，其"OpenAI Codex CLI"判定基于 app-server/JSON-RPC/reasoning-effort/内置 .system 技能等接口证据，非二进制指纹。

---

_逆向对象文件位于用户微信接收目录，未复制入库；本报告为拆解结论，不含任何原站凭证/卡密/token。_
