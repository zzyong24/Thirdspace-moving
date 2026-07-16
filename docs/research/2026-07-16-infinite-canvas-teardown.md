# 无限画布 infinite-canvas-workbench 深度拆解（合作迭代准备）

> 日期：2026-07-16 ｜ 拆解对象：`/Users/zyongzhu/Workbase/menggongchang`（只读）
> 性质：从已发布 NSIS 安装包（494,449,805 字节）反格式化恢复的 Electron 桌面 AI 漫剧/短剧制作产品。原品牌「梵子画布/啊机梦工厂」，去耦后更名「无限画布」。
> 本文所有 file:line 均已实读验证；行号基于 `src-recovered/` 反格式化源码（运行版在 `dist-electron/`/`dist/`，行号有差异但内容一致）。

## TL;DR

- **它是什么**：一个"无限画布节点编排 + 内置 AI 总导演 + 一键全自动短剧流水线"三位一体的桌面产品。核心资产是一套 **92 sk_core + 80 tpl + 20 sk_frag + 10 kb 的可落盘、可用户改写的提示词 skill 体系**，和一个 **~68 个 MCP 工具的 OpenCode 子进程大脑**。
- **成熟度**：产品功能面惊人地全（成本护栏/预授信/确认卡/断点续跑/角色锚定都有），但**代码形态是恢复态**——renderer 是单个 23.5 万行的反格式化 bundle，TS 迁移只完成 4/16 个主进程模块，全部硬编码 Windows 路径。
- **合作切入点**：帮它完成 TS 化与 renderer 拆包（工程化），补它没有的审核风险扫描/多 take 管理/真多供应商，以及 macOS 移植。

---

## 1. 架构全貌

### 1.1 进程模型

| 进程/子进程 | 职责 | 入口/关键文件 |
|---|---|---|
| **Main（Electron 39）** | 窗口、IPC 桥（http 代理/fs/工程/媒体/skill 落盘）、安全护栏、子进程管理 | `src-recovered/electron/main.js`（3,116 行，16 模块之首） |
| **Preload** | contextBridge 白名单 API，暴露 `window.fanzi.*`（http/fs/project/media/skill/opencode/blender/motion 共 ~60 个方法） | `src-recovered/electron/preload.js:296`（运行用 `preload.cjs`） |
| **Renderer（React + zustand）** | 无限画布节点编辑器、内置 m3「啊机」总导演 agent、一键全自动管线面板、设置/Skill 库 UI | `src-recovered/renderer/assets/index-CPAyzhTn.js`（235,004 行 / 7.8MB 格式化后） |
| **opencode serve（可选子进程）** | 第二大脑引擎（实验 opt-in），`127.0.0.1:7777` + 一次性随机密码，headless | `src-recovered/electron/opencode-process.js`（900 行） |
| **fanzi MCP server（serve 的 stdio 子进程）** | ~68 个工具：generate_image/video/music、canvas_*、pipeline_*、prompt_*、记忆等 | `opencode-engine/mcp/server.mjs`（598 行）+ 13 个模块共 2,585 行 |
| **Blender 无头 / MoMask** | previz 3D 场景构建（布局 JSON→scene.glb）、文字→动作 BVH→带动画 GLB | `src-recovered/electron/blender-bridge.js:1-14`、`motion-bridge.js:1-17` |
| **FFmpeg（ffmpeg-static，execFile）** | TTS/BGM 混流、场景检测、切片、尾帧提取 | `mux-audio.js`、`video-reclone-media.js`、`extract-last-frame.js` |

双引擎设计：**m3（默认，renderer 内置 agent 主循环）** 与 **opencode（实验）** 可运行时切换，opencode 不可达时自动回退 m3（bundle `index-CPAyzhTn.js:117112` 的 `set_host_mode` 工具描述、`opencode-process.js:12`）。

### 1.2 架构图

```mermaid
flowchart TB
  subgraph RENDERER["Renderer 进程（235k 行 bundle）"]
    UI["无限画布节点编辑器"]
    M3["m3 内置总导演 agent（默认引擎）"]
    PIPE["一键全自动管线面板"]
  end
  subgraph MAIN["Main 进程（16 模块）"]
    IPC["IPC 桥 http:/fs:/project:/media:/pskill:"]
    SEC["安全守卫（SSRF/路径围栏）"]
    HUB["canvas-hub 回环+一次性ticket"]
    OCP["opencode-process 管理器"]
    FFB["FFmpeg 混流/切片"]
    BLB["Blender/MoMask 桥"]
  end
  subgraph CHILD["子进程"]
    OC["opencode serve 127.0.0.1:7777"]
    MCP["fanzi MCP server（~68 工具）"]
    BL["Blender 无头 / MoMask"]
  end
  CLOUD[("中转站 API（OpenAI-compatible 自定义 baseUrl）")]
  UI --> IPC
  M3 --> IPC
  PIPE --> IPC
  IPC --> SEC
  SEC --> CLOUD
  OCP --> OC
  OC --> MCP
  MCP -- "HTTP+ticket 回程" --> HUB
  HUB -- "IPC 派发" --> UI
  MCP -- "generate_* 直连/网关" --> CLOUD
  BLB --> BL
  IPC --> FFB
```

### 1.3 IPC 通道（主进程 ~66 个 handler）

`main.js` 注册的通道按域分组（`grep ipcMain.handle` 共 66 处）：
- `http:request`（main.js:1664）——**渲染端所有出网都经主进程代理**（绕 CORS + 统一 SSRF 检查），15 分钟 undici 超时上限（main.js:113-120）。
- `project:*`（main.js:1895-2041）——工程创建/加载/最近列表/画布读写删。
- `fs:*`（main.js:2043-2243）——通用文件桥，全部先过路径围栏。
- `media:*` / `video-reclone:*`（main.js:1778-1893）——FFmpeg 能力面。
- `pskill:*`（main.js:2404-2509）——提示词 skill 落盘/播种/编辑（详见 §3）。
- `opencode:*`、`blender:*`、`motion:*`、`skill:*`（原生 skill）、`update:*`、`publish:upload`（main.js:2758，遗留原站发布通道）。

### 1.4 安全护栏（实现均已定位）

| 护栏 | 实现 | 要点 |
|---|---|---|
| **SSRF 防护** | `src-recovered/electron/security-guards.js:151` `ssrfDenyReason()`，调用点 `main.js:517` | 私网/环回/链路本地/0.0.0.0 拒；**169.254/16 云元数据段无条件拒**（security-guards.js:169，env 白名单都不放）；用户自配私网端点走 `sec:setPrivateHostAllowlist`（main.js:1668）即时生效 |
| **路径穿越围栏** | `main.js:863` `confineToAllowedRoots()`——固定根+已授权根+最近工程根；**realpath 双侧归一防 symlink/junction 逃逸**（main.js:888-912）；所有 `fs:*` handler 入口强制（main.js:2044 等） | |
| **画布 ID 防穿越** | `src/main/project-paths.ts:3` `SAFE_CANVAS_ID = /^[A-Za-z0-9_-]{1,120}$/`，`safeCanvasPath()`（:11），调用点 main.js:1423 | |
| **skill 路径白名单** | main.js:2358-2374 `safePromptSkillRel()`——只许 `tpl|core|asset|knowledge/<字母数字>.md`，拒 Windows 保留设备名（:2366），拒目录 symlink（:2377-2395） |
| **shell.openPath 黑名单** | security-guards.js:22-68——.exe/.bat/.ps1 等 10 种扩展名 + UNC + 伪协议拒 |
| **下载强制 https** | security-guards.js:78 `isHttpsUrl()`，入口+重定向递归双检查（download-file.js） |
| **窗口导航护栏** | main.js:180-210——新窗口一律拒开；整页导航只放 dev vite 同源与打包首页；https 外链转系统浏览器 |
| **子进程凭据纪律** | opencode-process.js:39-104——父环境凭据正则剥离、key 只进 serve env 不进 IPC、日志 tee 前明文替换脱敏 |
| **付费确认闸** | `opencode-canvas-hub.js:42-47`——回环+随机端口+一次性 ticket；确认看门狗 175s 超时**默认拒绝**（fail-secure，绝不默认放行扣费） |
| 窗口配置 | main.js:173-178：`contextIsolation:true, nodeIntegration:false`，但 **`sandbox:false`**（弱点，见 §5） |

密钥存储：曾有 safeStorage `enc1:` 加密方案（security-guards.js:198-208），恢复过程中按要求**改为透明 JSON 明文保存**（docs/RECOVERY_STATUS.md:24）——是当前的已知取舍。

### 1.5 数据流图（用户操作 → 成片落盘）

```mermaid
flowchart LR
  A["用户：粘贴小说/剧本 或 一句话"] --> B["剧本步（LLM 改写/分集）"]
  B --> C["资产锚定：角色三视图/场景/道具 参考图"]
  C --> D["分镜步（逐镜 shot 表）"]
  D --> E["双通道提示词编译（每镜 图片提示词+视频提示词 JSON）"]
  E --> F{"确认卡/预算闸<br/>预授信额度内自动放行"}
  F -- "用户点确认" --> G["生成：分镜图（图生图带参考图）→ 视频（seedance/vidu/kling/veo）"]
  G --> H["media:persistLocal 落盘工程 assets/<br/>fanzi-media:// 协议回显"]
  H --> I["节点回填画布 canvases/*.json 原子写"]
  I --> J["TTS 逐镜配音 + BGM → FFmpeg 混流拼接"]
  J --> K["成片导出 / 余额不足则停+resume_pipeline 续跑"]
```

---

## 2. 功能模块地图（当产品拆）

### 2.1 三个工作界面

1. **无限画布**（默认主界面）：双击/右键加节点（bundle:233660），节点类型：`input`（素材导入）/`llm`（文本）/`imageGenerate`/`videoGenerate`/`audioGenerate`/`panorama`（全景）/`previz`（3D 预演）/`storyboard`；连线传参、编组、画布插件（bundle:230693-230769 展示了"画布插件装载到图节点"的 remix 流）。
2. **一键全自动管线**（规整短剧专用）：八步流水线「剧本→资产→分镜→提示词→资产图→分镜图→视频→落画布」（bundle:110338），有 Gate 确认点、进度页（bundle:18303）。
3. **对话式总导演（啊机）**：首页把一句话交给 agent，agent 驱动面板与画布（bundle:16757）；带 kickoff 问卷（风格/画幅/节奏/预算 → 自动翻译为参数，bundle:114573）。

### 2.2 功能面清单与成熟度

| 功能面 | 成熟度 | 证据 |
|---|---|---|
| 工程/画布管理（目录+JSON，原子写+退出刷盘） | 高 | main.js:1895-2041、quit-flush-sync.js |
| 剧本导入（.docx 提取）/AI 改写/分集/钩子标题 | 高 | main.js:2244；sk_core_script_* 8 篇 |
| 分镜生成（panel/multishot 两种拆法）| 高 | sk_core_storyboard 系列 + bundle:114573 |
| 角色/场景/道具资产 + 三视图/多视角设定图 | 高 | bundle:32099-32107（asset_02 三视图、asset_10 场景多视角） |
| 双通道提示词（逐镜 图片+视频 提示词 JSON 契约） | 高（核心概念） | bundle:114924 |
| 图/视频/音乐/TTS 生成 + 数字人口播（OmniHuman 对口型） | 高 | bundle:12367；MCP generate_music（server.mjs:463） |
| 成本护栏：确认卡 + 预算上限 + 预授信 + 余额不足停 + 断点续跑 | 高（同类少见） | bundle:115305（budget）、:115342（预授信）、:43833（resume_pipeline） |
| A/B 多模型对比出图（临时草稿，可采纳） | 中 | bundle:115475 |
| 视频二创/翻拍（场景检测→切片→逐段重打） | 中 | video-reclone-media.js、main.js:1779-1841 |
| 3D previz（Blender 场景两档画质 + MoMask 文字生成动作） | 中（依赖本机安装） | blender-bridge.js、motion-bridge.js、blender-installer.js |
| 提示词灵感库（14,525 条 / 11 类：头像/海报/电商/游戏资产…） | 高 | `assets/manifest-DyKQfwVI.js`（totalPrompts 14525） |
| Skill 库 UI（用户可见可改可 diff 对比内置版） | 高 | main.js:2404-2509 |
| 记忆系统（角色锚/导演规则/角色状态 remember_*） | 中 | MCP 工具 remember_character_anchor 等 |
| 泰剧/vlog/通用等品类包 | 中 | sk_core_thai_*（12 篇）、vlog_*（6 篇） |
| 平台审核/敏感词扫描 | **无** | grep「违禁/敏感词/审核风险」0 命中 |

---

## 3. skill / 知识库三层体系（最有价值的资产）

### 3.1 三层结构

| 层 | 数量 | 是什么 | 样本 |
|---|---|---|---|
| **sk_core_**（prompt 正文） | 92 | 流水线每一步的 system prompt 母本，按「槽位」挂载 | `sk_core_img_shot_anchor`：一句话画风锚——"本项目题材{{theme}}，本镜必须与全片同一套画风，严禁单镜偏离"（assets/sk_core_img_shot_anchor-DqHH0OZH.js） |
| **sk_frag_**（分支片段） | 20 | 可插拔的条件分支：锁脸（face_clear/face_occluded）、资产锚（asset_anchor）、一致性（consistency）、反推提示词的语言/用途/详略 3 组开关 | 见 assets/sk_frag_* 列表 |
| **tpl_**（模板） | 80 | 版式/协议级模板，如「短剧分镜看板提示词 JSON」生成模板（tpl_001：强约束只输出 `{"video_prompt":""}` 单字段 JSON） |
| **kb_**（知识条目） | 10 | 讲"为什么这么排"的方法论，带 YAML frontmatter（name/category/triggers/priority/applies_to），如 `kb_workflow_short_drama`：短剧全链路 + 6 条执行铁律（R1 统一风格、R2 `(名称｜reference)` 记号原样保留、R3 前 3 秒钩子…） |

**槽位机制**：renderer 内有槽位注册表（bundle:32880-32940），每个管线步骤一个槽（如 `img_character`→默认 `sk_core_img_character` + 4 分支 fragment；`img_shot_anchor`→"仅未填统一风格时生效"），品类包（泰剧/vlog）按同槽位同锚点尾巴覆写母本。

### 3.2 用户可见可改（pskill 播种系统，设计最精巧处）

- 首启把全部内联 .md **播种到可写目录** `FANZI_CACHE_ROOT/prompt-skills/{tpl,core,asset,knowledge,references}`（main.js:2353-2356，默认 `D:/fanzi-opencode-cache`——Windows 硬编码）。
- 运行时**优先读用户目录版**，不存在回退打包内联版（main.js:2404-2413）；改完重启生效。
- 升级策略用 **sha manifest 三态判定**（main.js:2419-2483）：缺→写；未被用户改且新版变了→更新；**用户改过→保留**，且回传 `keptList{userSha,seedSha,seedContent}` 让 UI 提供「内置版对比」line-diff。
- `pskill:openDir`（main.js:2500）直接在文件管理器打开目录让用户手改。

### 3.3 OpenCode 侧的平行知识体系

`opencode-engine/` 是给 opencode 大脑用的另一套（183 个文件）：
- **6 个 agent 人设**（agent/xiaofan.md 为主脑「啊机」+ image/video/storyboard/editing/canvas 子角色）。xiaofan.md 的路由总纲：非规整短剧一律"画布原生直做"，仅规整短剧走 start_pipeline 面板——这是产品哲学的核心表述。
- **44 个 `.opencode/skill/`**：18 个 style_director（诺兰/宫崎骏/王家卫/张艺谋…在 renderer 侧 sk_core）+ 15 个题材导演（言情/复仇/悬疑/职场… `*-director` + director-router 路由）+ 工艺 skill（分镜生成/运镜设计/锁脸速建/Seedance提示词翻译等）。样本「言情导演/SKILL.md」：12 级关系阶段判定→第三元素→情绪链→五镜头导演规划，明确"不出图出片、下游接力"的边界。
- **knowledge/**：contracts/ 16 份红线契约（付费必确认/锁脸/防死循环/画布纪律…，opencode.json instructions 全量注入）+ workflows/ 8 品类剧本骨架 + INDEX.md 知识地图（"读出来的才算数，没读到别编"）。

---

## 4. 生成 / 供应商接入

- **单站中转 + OpenAI-compatible**：原版锁死 `api.fanziai.com`；恢复补丁（scripts/apply-independence-patches.mjs:10-18）把默认改为 `http://127.0.0.1:8000/v1` 并**新增设置页「API 地址」输入框**（:46-60），实现自定义 baseUrl（测试/保存/模型加载/余额查询全走它）。providers 是数组结构（bundle:9392 `[{providerId, baseUrl, apiKey, timeoutSeconds}]`，有 upsert/remove :9458-9463），**多供应商的数据层在、UI 锁单站**。
- **端点约定**：文本 `/chat/completions`（bundle:14977）、图 `/images/generations`（:15166）、视频 `/v1/videos`（Sora-compatible，:13152），kling 有专用 poll 路径（:15458）、Suno 走 `/suno/submit/music`。模型注册表带 `supported_endpoint_types`（:13032）。
- **seedance/vidu 双引擎**：不只是模型 id——**每个品类包都有成对的提示词编译器** `*_video_seedance` / `*_video_vidu`（universal/vlog/thai 三对，见 §3.1 sk_core 清单），即"按目标视频模型编译不同方言的提示词"。实际支持面更宽：seedance 2.0（480/720/1080p+fast）、vidu q2/q3、kling 3、veo 3.1、wan 2.6（bundle 模型 id 实测）。
- **计费/余额**：首页仪表盘「剩余额度」（bundle:17553）；TTS 批量配音遇 402 类错误**全队列停坐**并标记"余额/预算不足,已停"（bundle:39157）；管线停在断点、充值后 `resume_pipeline` 续跑且**已完成产出保留**（bundle:43833）。
- **两条出网路**：dev/默认=用户 sk- key 直连中转站；prod 预留「积分网关 + creditToken」路（gateway_client.mjs:1-24，网关侧冻结/退款，客户端绝不持中央 key）——**设计了但未部署**（opencode-process.js:35-37）。
- **密钥存储**：settings.json 明文 JSON（透明保存是恢复期的显式决定，RECOVERY_STATUS.md:24）；opencode 路的 key 只进子进程 env、日志脱敏前 4 位（opencode-process.js:15-23）。

---

## 5. 代码健康度与技术债

### 5.1 量化现状

| 指标 | 数值 |
|---|---|
| TS 迁移进度 | **4/16 主进程模块**（src/main 共 175 行 TS）vs src-recovered/electron 16 模块 6,618 行 JS；renderer 0% |
| renderer 形态 | 单 bundle 235,004 行（格式化 7.8MB；运行版 dist 4.6MB），**无 sourcemap，变量名不可恢复**（RECOVERY_STATUS.md:57） |
| 测试 | test/ 4 文件 21 个 `test()`（desktop-core 13 + opencode-provider 4 + 各 2）；scripts/ 13 个校验/集成脚本共 1,270 行 |
| verify 链 | `npm run verify` = build:main → check(入口) → check:recovery(基线 2676+16+7145 文件 0 缺失) → check:syntax(262 JS) → check:assets(365 引用) → test:core → test:ffmpeg(真 FFmpeg 5s+1s TTS=5.00s) → test:api-proxy(真 IPC 打 127.0.0.1:8000) → test:opencode(真起子进程) → npm audit（package.json:21） |
| 依赖面 | 运行时仅 2 个：ffmpeg-static + undici（健康）；0 已知漏洞 |
| git | 仅 2 commit（恢复备份性质），最后 2026-07-11 |

### 5.2 dist/dist-electron vs src-recovered 的同步关系（关键认知）

- **运行真相是 `dist/` + `dist-electron/`**；`src-recovered/` 是 prettier 格式化后的"可读镜像"。逐文件 diff 验证：16 个 electron 模块**内容级一致、仅格式差异**（引号/换行风格）。
- `dist-electron` 是**混合产物目录**：4 个 TS 模块由 `tsc -p tsconfig.main.json` 从 src/main 编译进去（有 .d.ts/.js.map），其余 12 个仍是原始恢复运行文件。**测试 import 的是 dist-electron 而非 src-recovered**（test/desktop-core.test.mjs:8-15）——即测试钉的是运行版，镜像可能漂移。
- renderer 的改动方式最脆弱：**靠字符串精确替换补丁脚本同时改 dist 和 src-recovered 两份**（apply-independence-patches.mjs:5-8，pattern 找不到直接 throw），并靠 check-runtime.mjs:26-30 的 bundle 标记校验防补丁丢失。这是"能跑"但不可持续的形态。

### 5.3 坏味道/坑清单

1. **Windows 硬编码遍地**：`D:/fanzi-opencode-cache`（main.js:2355）、`D:\Blender`（blender-bridge.js:29）、`D:\ClaudeConfig\tools\momask`（motion-bridge.js:30）、`ffmpeg.exe` 必检（check-runtime.mjs:12）、APPDATA（configure-api.mjs:18）、npm scripts 用 `set X=`（Windows cmd 语法）。**当前在 macOS 上不可运行**。
2. **密钥明文落盘**（settings.json），safeStorage 通路已写好但被关闭。
3. **`sandbox:false`**（main.js:177）+ preload 能力面大——靠导航护栏兜底，纵深不足。
4. **遗留原站耦合未拆完**：`publish:upload`（main.js:2758，X-Fanzi-Publish-Secret 上传）、`update:download/apply`（main.js:2640-2746 自更新）、登录/充值 UI（bundle:106296"用你的啊机 AI 账号登录"）——RECOVERY_STATUS 下一阶段第 4 条即此。
5. **UI 回归空窗**：Windows 图形捕获失败导致完整 UI 点击回归未做（RECOVERY_STATUS.md:37-38），只有 ui-smoke.mjs（165 行 Playwright 冒烟）。
6. renderer 无 sourcemap → 任何 renderer 改动都是"盲改 bundle"，风险高。

---

## 6. 可迭代点（按可立项粒度）

| # | 迭代项 | 类型 | 难度 | 价值 | 落点 |
|---|---|---|---|---|---|
| 1 | **主进程 TS 迁移收尾**：先迁 3 个纯函数模块 security-guards(208行)/mcp-bridge-file(54行)/quit-flush-sync(100行)——测试已存在（test/desktop-core.test.mjs:11,14,15），零行为改动即可换语言；再啃 opencode-process/canvas-hub；main.js 最后拆 | 重构/工程化 | 中 | 高：让 dist-electron 全部变成编译产物，消灭"混合目录" | src/main/ + tsconfig.main.json |
| 2 | **renderer 反混淆拆包**（RECOVERY 下一阶段 #1）：从 235k 行 bundle 提取 provider client（bundle:13032-16100 区段）、settings store（:9392 起）、管线引擎（:46700 起）为独立 TS 模块，建 vite 工程逐步替换 | 重构 | 高 | 极高：解锁一切 renderer 级功能迭代，废掉字符串补丁脚本 | scripts/apply-independence-patches.mjs 的替换点即拆包地图 |
| 3 | **macOS/跨平台移植**：抽 `FANZI_CACHE_ROOT`/Blender 根/ffmpeg 二进制探测为平台适配层；npm scripts 去 `set X=` 语法；electron-builder 加 dmg target | 补功能 | 中 | 高：合作开发前提（本机就是 mac） | main.js:2355、blender-bridge.js:29、motion-bridge.js:30、check-runtime.mjs:12、package.json:22-27 |
| 4 | **恢复密钥加密**：重启用 safeStorage `enc1:` 通路（代码全在：security-guards.js:198-208 + settings-store 迁移钩子 src/main/settings-store.ts:10-15），设置页加"加密可用"提示 | 修 bug/安全 | 低 | 高：明文 sk- key 是交付给他人用的硬伤 | main.js:2604-2633 读写点 |
| 5 | **真·多供应商 + BYO-key（我们 FR-009）**：providers 数组与 upsert 已在（bundle:9392,9458），把 UI 从单站锁定放开为多站管理 + 按模型路由（agent 工具描述已预留 `模型名@中转站ID` 语法，bundle:115475） | 补功能 | 中 | 高 | 依赖 #2 拆出 settings store |
| 6 | **平台审核风险扫描（我们 FR-014，它完全没有）**：新增"发布前扫描"步——剧本/提示词/成片元数据过敏感词与平台规则；可作为新 kb_qc_* + 独立槽位挂进管线（复用 kb_qc_final_delivery_checklist 的 QC 形态） | 补功能 | 中 | 高：短剧发行刚需，差异化 | prompt-skills/knowledge/ 体系 §3.2 |
| 7 | **镜头多 take 管理（我们 FR-010）**：现状 A/B 对比是临时草稿（bundle:115475"结果不写回项目"）、重跑即覆盖；改为每镜产物 takes 数组 + 采纳/回滚，落工程 assets 目录 | 补功能 | 中 | 中高：重roll 是最高频操作 | 工程 canvases/*.json 数据结构 |
| 8 | **生成幂等防重复扣费加固**：resume_pipeline 已保留已完成产出（bundle:43833），但缺"步骤级幂等键"——同一镜同一提示词重复提交无去重；给每次付费生成落请求指纹，重试先查本地 | 修 bug | 中 | 高：直接省钱，是我们调研强调的差异化 | 管线执行器（bundle:46733 附近双通道步为样板） |
| 9 | **UI 自动化回归补做**（RECOVERY 当前限制）：ui-smoke.mjs 已有 Playwright-Electron 骨架（165 行，REQUIRE_WORKBENCH=1 档），扩为"建工程→加节点→保存→重载"关键路径回归，mac 上无 Windows 捕获问题 | 工程化 | 低 | 中 | scripts/ui-smoke.mjs |
| 10 | **拆遗留原站通道**（RECOVERY 下一阶段 #4）：删/改 publish:upload（main.js:2758）、update:*（main.js:2640-2746）与登录/充值 UI，换 GitHub Releases 类更新或纯手动 | 重构 | 低中 | 中：减攻击面与法务风险 | main.js + bundle 登录组件 |
| 11 | **skill 体系产品化**：pskill 三态播种+diff 已是半成品版本工作台（main.js:2419-2483 keptList），补"提示词版本历史+回滚"（我们 FR-007）即成完整功能；同时把 92+80+20+10 资产导出为独立仓库便于协作维护 | 补功能/体验 | 低中 | 高：把最值钱的资产变成可协作资产 | prompt-skills 目录 + Skill 库 UI |
| 12 | **sandbox 开启 + preload 能力面收敛**：`sandbox:true` 化改造（preload.cjs 已是 CJS 可兼容），fs:* 通用桥按域细分权限 | 安全/工程化 | 中 | 中 | main.js:173-178、preload.cjs |

**优先级建议**（合作第一个月）：#3（能在 mac 跑起来）→ #4（密钥）→ #1（TS 收尾）→ #9（回归护栏）→ 然后并行 #2 拆包与 #6/#7 功能差异化。

---

## 7. 它 vs 我们的 manju-studio 规划

| 我们的 FR | 无限画布 | 证据/说明 |
|---|---|---|
| FR-001 本地项目管理 | ✅ 已有（成熟） | 工程=目录+canvases/*.json，原子写+fsync+退出刷盘（main.js:1895-2041） |
| FR-002 剧本导入编辑 | ✅ 已有 | .docx 提取（main.js:2244）+ push_to_pipeline(novel) + 剧本改写/分集 skill |
| FR-003 AI 分镜生成 | ✅ 已有（成熟） | 八步管线分镜步 + panel/multishot 两种拆法 + 分镜生成 skill |
| FR-004 资产提取库 | ✅ 已有 | 资产节点/资产库/build_global_asset_index |
| FR-005 资产参考图（四格角色板） | ✅ 已有（变体：三视图） | 角色三视图版式 sk_core_img_character + 场景多视角（bundle:32099-32107） |
| FR-006 双通道提示词编译 | ✅ 已有（就是它的核心概念） | 逐镜「图片提示词+视频提示词」JSON 契约（bundle:114924） |
| FR-007 提示词版本工作台 | 🟡 部分 | pskill sha+diff 对比（main.js:2419）、propose/apply_prompt_patches 确认卡；无版本历史/回滚 |
| FR-008 生成任务队列+成本护栏 | ✅ 已有（强于我们设想） | 预算上限自动停 + 预授信分级免弹卡 + 确认卡 + 并发队列（bundle:115305/115342/39137） |
| FR-009 多供应商适配+BYO-key | 🟡 部分 | OpenAI-compatible 自定义 baseUrl（恢复补丁）；数据层多 provider、UI 锁单站（bundle:9392） |
| FR-010 镜头产物多 take 管理 | 🟡 部分 | A/B 对比出图为临时草稿不入库（bundle:115475）；重跑覆盖 |
| FR-011 成片导出（素材包+ffmpeg） | ✅ 已有 | merge_videos/embed_audio + media:mux-audio（main.js:1843）+ 多片拼接成片 skill |
| FR-012 ai-context 文件化（外部 agent 可读写） | 🟡 部分（不同路线） | 走 MCP 发现文件 fanzi-mcp-bridge.json 让外部 Claude Code/Codex 操控画布（mcp-bridge-file.js:14）；无文件契约层 |
| FR-013 内置 AI 助手 | ✅ 已有（强） | 啊机 m3 总导演 + opencode 双引擎 + ~68 MCP 工具 |
| FR-014 平台审核风险扫描 | ❌ 无 | 全 bundle 无敏感词/违禁/审核逻辑 |
| FR-015 全局设置 | ✅ 已有 | settings.json + 设置页（含引擎切换/API 地址） |

**我们调研的四个差异化 vs 它**：成本预算护栏——它已做且更细（预授信分级）；断点幂等防重复扣费——它有断点续跑、缺步骤级幂等去重（可补，#8）；角色一致性锚定——它已做且深（锁脸契约+锚点记忆+consistency_scan+`(名称｜reference)` 记号纪律）；数据主权（文件为真相）——它本就是本地工程目录+JSON。

**合作价值结论**：它的产品能力面覆盖我们 15 FR 中的 10 个且多数更成熟——**不要重造它已有的**。我能补的价值集中在：① 工程化拯救（TS 化、拆包、跨平台、测试）——这是它最缺、也是"恢复态代码"能否长期迭代的生死线；② 4 个真空/半成品功能：审核扫描（FR-014）、多 take（FR-010）、版本工作台（FR-007）、真多供应商（FR-009）；③ 安全收尾（密钥加密、sandbox、拆原站通道）。

---

## 附：关键路径速查

```
src/main/                      # 已 TS 化 4 模块（迁移目标形态）
src-recovered/electron/        # 16 桌面模块可读源（改动需同步 dist-electron 运行版）
src-recovered/renderer/assets/ # 231 资产：index 主 bundle + sk/tpl/kb + 提示词库
dist/ dist-electron/           # 运行真相（勿直接反格式化改写）
opencode-engine/               # 大脑：agent 人设/44 skill/知识契约/MCP server
scripts/  test/                # verify 校验链 + 21 单测 + 4 真集成测试
docs/RECOVERY_STATUS.md        # 恢复状态与"下一阶段"官方清单
```
