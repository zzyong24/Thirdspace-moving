# 漫剧制作流水线桌面 App — 开源项目选型调研报告

- **调研日期**：2026-07-16（所有 GitHub 数据经 `gh api` 实时采集，非印象数据）
- **产品背景**：漫剧（AI 动态漫画/短剧）制作流水线桌面 App，类 Create OS 一体化创作工作台；覆盖国内、海外、电商带货三大场景
- **方法论**：oss-scout（权重固定：匹配度 > 新鲜度 > stars > 维护响应；红旗一票否决；全量归档含否决项）
- **口径说明**：近 30 天 commit 窗口 = 2026-06-16 起（"≥100" 表示单页打满）；issue 解决率 = closed/(open+closed)，GitHub Search API 口径。模型 repo（权重发布型）commit 少属正常，活跃度看权重迭代与 ComfyUI 生态采纳，与工具 repo 分开评估。

---

## 0. 结论速览

| 能力域 | 结论 | 首选 | 备选 |
|---|---|---|---|
| 生成引擎层 | **直接采用**（进程隔离） | ComfyUI（GPL-3.0，独立进程 + HTTP API 调用） | 无实质备选（一家独大） |
| 视频底模 | **直接采用** | Wan2.2（Apache-2.0，动漫 LoRA 生态最强） | Index-AniSora（动漫特化）/ LTX-Video（预览档） |
| 故事→成片编排 | **借鉴自建** | 骨架抄 MoneyPrinterTurbo（MIT），设计抄 wind-comic（MIT） | NarratoAI（MIT，解说/混剪模块） |
| 角色一致性 | **借鉴自建** | ComfyUI 生态（IPAdapter/PuLID/InstantID）+ 商业 API 角色参考 | AIComicBuilder 的 Seedance 接入样例（Apache-2.0） |
| TTS（国内） | **直接采用** | GPT-SoVITS（MIT，4G 显存，克隆微调） | IndexTTS-2（时长/情感控制）、CosyVoice3（零样本） |
| TTS（海外） | **直接采用** | Chatterbox（MIT，英语盲测超 ElevenLabs） | CosyVoice3（多语种最广）、Kokoro-82M（CPU 兜底） |
| 数字人/带货口播 | **直接采用** | LiveTalking（直播）+ MuseTalk（离线出片）——唯一 license 全干净组合 | EchoMimicV3（半身+手势，需自担工程化） |
| 出海翻译 | **采用+借鉴** | KrillinAI（GPL，sidecar 进程调用） | pyvideotrans（引擎备选）；字幕质量流程抄 VideoLingo（Apache-2.0） |
| 桌面壳 | **借鉴自建** | Tauri（参照 jan，Apache-2.0）或 Electron（参照 Comfy-Desktop，MIT）——需 PoC 定夺 | 本地 AI 运行时管理抄 Comfy-Desktop |
| 程序化渲染 | **谨慎** | Remotion 技术最强但 4 人以上公司必须付费 | Motion Canvas（MIT）等替代待评估 |

**两个战略级发现**：
1. **市场空档**：没有任何头部开源项目解决了漫剧核心链路（AI 生成画面 + 角色一致性 + 动态运镜）；"类 Create OS 一体化创作 OS"的开源位置是空白。2026 年涌现的对标项目（Toonflow、Jellyfish、wind-comic、AIComicBuilder、printfilm、ai0-video-creator）全部是 1-3 人团队，无一形成社区壁垒——**窗口期仍在，但也意味着无肩膀可站，核心编排层必须自建**。
2. **共识架构**：这批新项目不约而同采用"本地 ComfyUI 工作流 + 云 API 双轨"架构——国内漫剧工作室的真实作业方式就是复用社区流传的 ComfyUI 工作流，产品化这个习惯是刚需。另外 Wan2.5 起阿里转向 API-only，开源可能停在 2.2 世代，双轨架构也是对冲。

---

## 1. 能力需求清单（评估的尺子）

**必须有**：
1. 剧本→分镜的结构化 LLM 编排（多供应商可插拔）
2. 画面生成双轨接入：本地 ComfyUI 工作流 + 云 API（Seedance/即梦/Vidu 等）
3. 角色一致性方案（漫剧成败关键）
4. TTS 配音：中文优先（克隆能力），海外需英语 + 多语种
5. 字幕生成与对齐
6. FFmpeg 级视频合成编排（时间轴、转场、BGM、卡点）
7. 跨平台桌面壳 + 本地 AI 运行时管理（Python 环境、模型下载、GPU 依赖）
8. license 可商用（团队 >3 人的商业公司口径）

**最好有**：唇同步（带货口播）、视频翻译（出海分发）、数字人直播、模板/工作流市场、多平台发布适配（竖屏/封面/中日韩字幕）

**不需要**：模型训练框架、通用聊天客户端功能

---

## 2. 全量对比表（含否决项）

### 2.1 生成引擎层（工具 repo）

| 项目 | Star | 近30天commit | 最近push | 最新release | issue解决率 | License | 结论 |
|---|---|---|---|---|---|---|---|
| Comfy-Org/ComfyUI | 120,979 | ≥100 | 07-16 | v0.28.0 (07-15) | 55.9% | GPL-3.0 | ✅ **采用**（进程隔离） |
| Comfy-Org/ComfyUI-Manager | 15,408 | ≥100 | 07-16 | 随主发行 | 69.6% | GPL-3.0 | ✅ 随 ComfyUI 必带 |
| Comfy-Org/Comfy-Desktop | 222（新迁移） | 72 | 07-16 | v1.0.29 (07-14) | 78.6% | **MIT** | ✅ 打包方案参考 |
| invoke-ai/InvokeAI | 27,621 | 49 | 07-15 | v6.13.6 (07-05) | 90.8%（全场最高） | Apache-2.0 | 🔶 交互层参考（视频弱） |
| AUTOMATIC1111/stable-diffusion-webui | 164,279 | 0 | 2026-03 | v1.10.1 (2025-02) | 69.4% | AGPL-3.0 | ❌ 否决：停滞 17 个月 + AGPL |
| lllyasviel/sd-webui-forge | 12,842 | 0 | 2025-07 | 2024-02 | 42.0% | AGPL-3.0 | ❌ 否决：弃更 + AGPL |

ComfyUI 社区风评：2026 年共识"最快、显存最低、新模型 day-1 支持"；槽点是学习曲线陡、自定义节点依赖地狱（官方以 Manager + 依赖治理应对）、前端大版本升级屡次破坏旧工作流。⚠️ 2026-04 曾有 1000+ 暴露实例被挖矿僵尸网络利用——桌面集成时端口只绑 localhost。

### 2.2 视频生成模型（模型 repo）

| 项目 | Star | 最近push | issue解决率 | License | 结论 |
|---|---|---|---|---|---|
| Wan-Video/Wan2.2 | 16,702 | 2026-03 | 18.2%（模型repo常态） | **Apache-2.0** | ✅ **默认底模**：动漫 LoRA 生态最强、中文原生、12G 量化可跑；生态实际由 ComfyUI/Kijai 社区维护 |
| bilibili/Index-anisora | 2,489 | 07-16（仍在更） | 27.9% | Apache-2.0 | ✅ 动漫特化档位，与 Wan+LoRA 做 A/B；基座（CogVideoX）老一代是短板 |
| Lightricks/LTX-Video | 10,696 | 2026-01 | 61.6% | Apache-2.0（权重另核） | 🔶 快速预览档；LTX-2 权重条款需核 |
| Tencent-Hunyuan/HunyuanVideo(-1.5) | 12,341 / 4,520 | 06-29 / 04-10 | ~41% | ⚠️ 混元社区许可 | 🔶 降档：**license 排除欧盟/英国/韩国**，与出海目标冲突；仅国内可选 |
| MeiGen-AI/InfiniteTalk | 7,455 | 2026-05 | 16.6% | Apache-2.0 | 🔶 电商口播（无限长说话人视频）候选，维护弱 |
| zai-org/CogVideo | 12,879 | 2025-11 | 83.3% | Apache-2.0 | ❌ 否决：落后一代（AniSora 基座的历史价值除外） |
| lllyasviel/FramePack | 17,111 | 2025-10 | 18.3% | Apache-2.0 | ❌ 否决为依赖：单人停更；6G 显存长视频思路已进 ComfyUI 节点 |
| guoyww/AnimateDiff | 12,188 | **2024-07** | 24.3% | Apache-2.0 | ❌ 否决：SD1.5 时代产物，已被取代 |

### 2.3 故事→成片流水线

| 项目 | Star | 近30天commit | 最近push | issue解决率 | License | 结论 |
|---|---|---|---|---|---|---|
| harry0703/MoneyPrinterTurbo | 97,801 | 46 | 07-16 | ≈100% | MIT | ✅ **后端骨架首选参考**：任务编排/多LLM抽象/TTS/字幕/合成；素材检索环节整体换成 AI 生成 |
| linyqh/NarratoAI | 10,311 | 40 | 07-16 | ≈99% | MIT | ✅ 解说/混剪模块参考，直接覆盖"短剧解说带货"场景；注意官方有商业托管版 |
| ChrisChen667788/wind-comic | 320 | 100+ | 07-13 | — | MIT | 🔶 **概念对标最贴**：多 Agent 分工 + style/character bible + 多引擎竞速 + 唇同步管线；单人项目、README 营销味重，当"产品规格书"读，代码需实测 |
| LingyiChen-AI/AIComicBuilder | 1,657 | 0 | 2026-04 | 弃坑迹象 | Apache-2.0 | 🔶 摘取分镜/角色提取 agent prompt + Seedance 接入代码；不依赖其存续 |
| RayVentura/ShortGPT | 7,701 | 0 | **2025-02** | 40% | MIT | ❌ 否决：弃坑（作者转商业版）；仅 JSON 声明式剪辑思路可看 |
| alecm20/story-flicks | 2,439 | 0 | 2025-03 | 56% | 🚩 **无 LICENSE** | ❌ 否决：无 license 不可用 + 停更；"分段生图翻页"仅最小原型思路 |
| jbilcke-hf/ai-comic-factory | 1,337 | — | **archived** | — | Apache-2.0 | ❌ 否决：官方归档；分格 JSON 数据结构可参考 |
| HVision-NKU/StoryDiffusion | 6,441 | 0 | **2024-09** | 24% | Apache-2.0 | ❌ 否决为依赖：研究代码停滞；一致性走 ComfyUI 生态/商业 API |
| yuanzhongqiao/printfilm | 2,791 | 0 | 2026-06 | 无人回 | 🚩 无 license | ❌ 否决：商业导流仓库 + star 含金量存疑；仅工作流分阶段 UI 截图研究 |
| ajoesoft/ai0-video-creator | 13 | 34 | 07-14 | — | 🚩 BSL 1.1 | ❌ 不可抄码；**产品形态最直接对标**（Tauri + 本地 ComfyUI + 云 API + SQLite），精读其 Architecture.md 做竞品拆解 |

### 2.4 数字人 / TTS / 带货

| 项目 | Star | 最近push | issue解决率 | License（商用） | 结论 |
|---|---|---|---|---|---|
| RVC-Boss/GPT-SoVITS | 59,847 | 07-13 | 62% | MIT ✅ | ✅ **国内 TTS 首选**：4G 显存、中文最强、1 分钟克隆；需包装"一键训练" |
| index-tts/index-tts | 21,923 | 07-14 | 36% | B站条款（MAU<1亿 免费）✅ | ✅ IndexTTS-2 **时长可控**（卡点刚需）+ 情感控制 |
| FunAudioLLM/CosyVoice | 22,213 | 2026-05 | 54% | Apache-2.0 ✅ | ✅ 多语种最广（9 语系 18+ 方言），零样本傻瓜模式；流式推理慢是已知缺陷（官方 issue #755） |
| resemble-ai/chatterbox | 25,540 | 2026-06 | 18% | MIT ✅ | ✅ **海外首选**：Turbo 英语盲测 65.3% 优于 ElevenLabs；Multilingual V3 23+ 语 |
| SWivid/F5-TTS | 14,956 | 07-05 | **95%** | MIT（⚠️ Base 权重 CC-BY-NC） | 🔶 快速出片备选；商用须换社区商用权重并核实 |
| hexgrad/kokoro (82M) | — | — | — | Apache-2.0 ✅ | 🔶 CPU 兜底（无独显用户） |
| 2noise/ChatTTS | 39,627 | 2026-04 | 91% | 🚩 AGPL + 权重禁商用 | ❌ 否决：双重封死 |
| fishaudio/fish-speech | 31,284 | 2026-06 | 99%（bot 关单有水分） | 🚩 2026-03 起商用需购买授权 | ❌ 否决：引流开源 |
| nari-labs/dia | 19,341 | 2025-11 | 62% | Apache-2.0 | ❌ 否决：English only + 停更 8 个月 |
| lipku/LiveTalking | 8,415 | 07-05 | 28%（作者活跃） | Apache-2.0 ✅ | ✅ **直播带货实时口播首选**：实时流+推流+打断，自称广泛商用；3060+/3080Ti+ 起步 |
| TMElyralab/MuseTalk | 6,179 | 2025-09 | 57% | MIT + 权重明示可商用 ✅ | ✅ 离线批量口播核心组件；维护趋停是风险 |
| antgroup/echomimic_v2/v3 | 4,615/981 | 2026-02/03 | ~60% | Apache-2.0 | 🔶 半身+手势表现力强（12G 显存），离线出片进阶选项；4-5 个月无 commit |
| duixcom/Duix-Avatar (HeyGem) | 14,019 | 2026-04 | **20%** | 🚩 MAU>1000 需其单方面裁量授权 + 核心闭源 | ❌ 否决为依赖：伪开源；仅对标体验 |
| xszyou/Fay | 13,087 | 2026-06 | 21% | 🚩 GPL-3.0 | ❌ 否决：定位（客服中枢）不符 + GPL |
| OpenTalker/SadTalker | 13,952 | **2024-06** | 28% | Apache-2.0 | ❌ 否决：停更 2 年，效果被全面超越 |
| Kedreamix/Linly-Talker | 3,390 | 2026-02 | 80% | MIT | ❌ 否决：demo 级缝合 |

### 2.5 出海翻译 / 桌面形态

| 项目 | Star | 近30天commit | issue解决率 | License | 技术栈 | 结论 |
|---|---|---|---|---|---|---|
| krillinai/KrillinAI | 10,504 | 7 | 80% | GPL-3.0 | Go 单二进制 | ✅ **出海场景最贴**：竖屏适配/封面生成/CLI 分阶段 Agent 友好；sidecar 进程隔离调用 |
| jianchang512/pyvideotrans | 18,338 | **76** | **98.8%** | GPL-3.0 | Python+PySide6 | ✅ 工程成熟度第一，功能矩阵基准/备选引擎 |
| Huanshere/VideoLingo | 17,737 | 2 | 60.4% | **Apache-2.0** | Python+Streamlit | ✅ 唯一可抄码：三步 LLM 翻译链 + Netflix 单行字幕规范抄进自研模块；不做运行时依赖（维护放缓） |
| WEIFENG2333/VideoCaptioner | 15,335 | 0 | 84% | GPL-3.0 | PyQt | 🔶 字幕精修交互抄作业 |
| shang-zhu/violin | 989 | 0 | — | MIT | Python | 🔶 "翻译 pipeline as Agent skill" 范式参考 |
| InsiderX-Pro/video-translator | 939 | — | — | — | — | ❌ 否决：🚩 疑似刷星（2 fork）、包壳闭源付费 API |
| OpenCut-app/OpenCut | 73,526 | 7 | **27.6%** | MIT | Web-first (Next.js) | 🔶 时间轴/多轨 UI 代码可参考；工程上是反面教材（一年即重写） |
| CherryHQ/cherry-studio | 48,652 | ≥100 | 91.4% | 🚩 AGPL + 商业双轨 | Electron | 🔶 产品形态/变现模式模板；**代码不可抄** |
| janhq/jan | 43,588 | ≥100 | 91.5% | Apache-2.0 | **Tauri**（从 Electron 迁移） | ✅ Tauri 大型 AI 桌面头号样本，可自由借鉴 |
| remotion-dev/remotion | 53,391 | ≥100 | 95.8% | 🚩 自定义（>3 人公司付费） | React 渲染引擎 | 🔶 技术最强的"React→确定性视频"引擎；要么买 Company License 要么用 Motion Canvas (MIT) |
| HBAI-Ltd/Toonflow-app | 11,557 | 5 | 关单100%（主线疑闭源） | Apache-2.0 | 跨平台桌面 | ✅ **必拆对标**：与我们几乎同题（小说→编剧→分镜→一致性→视频），可合法借鉴 |
| Forget-C/Jellyfish | 5,433 | 0 | — | Apache-2.0 | — | 🔶 第二对标；3 个月未更，拆其分镜数据结构 + 一致性管理设计 |
| openreelio/openreelio | 52 | — | — | — | Tauri | 🔶 pre-alpha，仅证明赛道空白 |

---

## 3. 红旗与风险预案

**License 红线备忘**（团队 >3 人商业公司口径）：
- 🚩 **完全不可用**：story-flicks / printfilm / cleversnail（无 LICENSE）、ChatTTS（AGPL+权重禁商用）、fish-speech（商用需购授权）、HeyGem（MAU>1000 单方面裁量）、ai0-video-creator（BSL 1.1）
- 🚩 **代码不可抄，可看**：Cherry Studio（AGPL）、A1111/Forge（AGPL）
- ⚠️ **进程隔离可用**：ComfyUI / ComfyUI-Manager / KrillinAI / pyvideotrans / VideoCaptioner（GPL-3.0 → sidecar 进程 + API 边界，不代码级链接、不静态打包）
- ⚠️ **付费门槛**：Remotion（>3 人公司须买 Company License，按席位）
- ⚠️ **地域排除**：HunyuanVideo 系（欧盟/英国/韩国不可用）——与出海目标直接冲突
- ⚠️ **权重与代码 license 分离**：F5-TTS（Base 权重 CC-BY-NC）、LTX-Video（LTX-2 权重条款待核）——凡模型必须单独核权重页
- ✅ **可自由借鉴代码**：MoneyPrinterTurbo、NarratoAI、wind-comic、OpenCut、Comfy-Desktop、violin、jan（MIT/Apache）、VideoLingo、AIComicBuilder、Toonflow、Jellyfish、AniSora、Wan、CosyVoice、MuseTalk、LiveTalking、Chatterbox、GPT-SoVITS

**运营风险预案**：
1. **单人/小团队项目**（wind-comic、pyvideotrans、FramePack 等）：采用前 fork 到自有组织，准备自维护预案。
2. **开源版停更风险**（NarratoAI/VideoLingo/Toonflow 均有商业版引力）：只借鉴不深度绑定，关键模块保持可替换抽象。
3. **模型断供风险**：Wan2.5 起 API-only，开源或停在 2.2 世代 → "本地模型 + 云 API 双轨"架构必须从第一天设计。
4. **安全**：ComfyUI 端口只绑 localhost（2026-04 有暴露实例被僵尸网络利用的先例）。
5. **桌面壳选型**：Tauri 的系统 WebView 跨平台渲染差异对视频类应用是真实风险 → 选型前做 WebCodecs/Canvas 一致性 PoC；若走浏览器渲染管线（Remotion 类），Electron 一致性风险最低。

---

## 4. Spike 验证计划（oss-scout 第 4 道工序，待执行）

1. **ComfyUI API 进程隔离**：桌面壳起 ComfyUI 子进程，通过 HTTP API 提交 Wan2.2 动漫 LoRA 工作流 JSON，验证出片链路与显存占用（目标 12G 量化档）。
2. **角色一致性 A/B**：同一角色设定，ComfyUI(IPAdapter/PuLID) vs AniSora vs 商业 API（Seedance 角色参考）各出 3 镜头，评一致性。
3. **TTS 双场景**：GPT-SoVITS 克隆音色出中文口播 vs Chatterbox Multilingual 出英语口播，测 RTF 与显存。
4. **桌面壳 PoC**：Tauri + WebCodecs 视频预览在 macOS/Windows 的一致性对比 Electron。
5. **对标深拆**：Toonflow-app 与 ai0-video-creator 各跑通一次完整出片，输出竞品拆解笔记。

---

## 5. 调研方法与数据来源

4 个并行子调研（生成引擎生态 / 故事→成片流水线 / 数字人·TTS·带货 / 出海翻译·桌面形态），共覆盖 **50+ 个项目**；GitHub 指标全部 `gh api` 实时采集；社区风评来自知乎/CSDN/掘金/博客园/B站/Reddit/HN/官方 issue 等 40+ 来源（各子报告内附 URL）。子报告全文归档于本次会话记录，关键来源：

- ComfyUI 生态与槽点：[InsiderLLM 对比](https://insiderllm.com/guides/comfyui-vs-automatic1111-vs-fooocus/)、[官方依赖治理](https://blog.comfy.org/p/dependency-resolution-and-custom)、[暴露实例安全事件](https://thehackernews.com/2026/04/over-1000-exposed-comfyui-instances.html)
- Wan2.2 部署与生态：[小显存部署](https://zhuanlan.zhihu.com/p/1999438900393947879)、[KJ 工作流](https://zhuanlan.zhihu.com/p/1935489382107809322)
- HunyuanVideo license 争议：[HN](https://news.ycombinator.com/item?id=43420870)、[issue #206](https://github.com/Tencent-Hunyuan/HunyuanVideo/issues/206)
- MoneyPrinterTurbo 架构分析：[知乎](https://zhuanlan.zhihu.com/p/690435207)、[能力边界分析](https://zhuanlan.zhihu.com/p/1916499709528367601)
- TTS 横评：[四款 TTS B站横评](https://www.bilibili.com/video/BV1QTL3z3Emf/)、[2026 开源 TTS 榜](https://findskill.ai/blog/best-open-source-tts-2026/)、[选型踩坑实录](https://zhuanlan.zhihu.com/p/1913246763546044318)
- HeyGem 伪开源提醒：[CSDN 实测](https://blog.csdn.net/igwork/article/details/147554476)
- Remotion license：[官方文档](https://www.remotion.dev/docs/license)、[remotion.pro](https://www.remotion.pro/license)
- Toonflow 评测：[知乎](https://zhuanlan.zhihu.com/p/2029595870597760824)、[避坑指南](https://blog.upx8.com/Toonflow-AI)
- OpenCut HN 争议：[HN](https://news.ycombinator.com/item?id=44553752)
