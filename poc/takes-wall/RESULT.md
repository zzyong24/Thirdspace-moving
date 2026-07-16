# T-020 / HARD-005 PoC 结果 — Tauri 产物墙滚动性能（macOS）

> 验收标准（PRODUCT_SPEC HARD-005）：500 镜 × 各 3 视频 take 的种子项目，产物墙滚动 ≥30fps
> 且 macOS/Windows 行为一致。本机仅 macOS —— Windows 部分记为"待 CI/实机验证"。

## 结论（TL;DR）

- **macOS（WKWebView）初步达标**：两个完整 30s 测量变体（A：全 video 元素；B：封面 img + hover 换 video）
  滚动帧率 avg 58.5–60.0 fps / p95 55.6 fps，远超 30fps 门槛。判定 **通过（初步）**。
- 变体 C（overscan 调优）与 D（滚动中 3 视频同播的最坏情形）**未完成**：测量中途本机进入锁屏/显示器休眠，
  WKWebView 挂起 rAF（实测单帧冻结 121s），且 GUI 会话反复终止 app 进程。按受阻协议停止，留待复跑。
- **无需切换 Electron**：现有数据没有任何接近 30fps 门槛的信号（最差变体 avg 58.5fps），
  Electron 后备方案不触发。

## 测试环境

| 项 | 值 |
|---|---|
| 机器 | macOS（Apple Silicon），Darwin 25.2.0 |
| WebView | WKWebView（UA `AppleWebKit/605.1.15`），rAF 上限 60fps（空转基线实测） |
| 窗口 | 800×568 视口，DPR 2（tauri.conf 默认 800×600 窗口） |
| 构建 | `pnpm tauri dev`（Rust dev profile，未优化——比 release 更保守） |
| 前端 | React 19 + @tanstack/react-virtual 3.14.6 |
| 数据 | 500 镜 × 3 take = 1500 条；4 个 2s 480×864 H.264 mp4（4–146KB）+ 首帧 jpg 循环引用 |
| 媒体加载 | Tauri asset protocol（`convertFileSrc`）—— 与真实产物墙同一条路径 |
| 测量 | 程序化匀速滚动 30s @ 1200px/s，rAF 帧间隔采样；行高 380px，总滚动高度 190,000px |

## 帧率数据（run 1，2026-07-16，完整 30s 测量）

| 组 | 配置 | 帧数 | avg fps | p50 fps | p95 fps | 最长帧 | jank(>33.4ms) | ≥30fps？ |
|---|---|---|---|---|---|---|---|---|
| 基线 | 空转 rAF 2s，不滚动 | 121 | 60.2 | 58.8 | 55.6 | 28ms | 0（0%） | —（环境上限） |
| **A** | 全部 `<video preload=metadata>`，overscan 4 | 1800 | **60.0** | 58.8 | 55.6 | 40ms | 1（0.1%） | **✅** |
| **B** | `<img>` 封面 + hover 换 `<video>`（同屏播放≤3），overscan 4 | 1757 | **58.5** | 58.8 | 55.6 | 363ms | 4（0.2%） | **✅** |
| C | B + overscan 1 | — | 未完成（环境受阻，见下） | | | | | 待复跑 |
| D | C + 滚动中恒有 3 视频在播 | — | 未完成（环境受阻，见下） | | | | | 待复跑 |

- A 的 1800 帧 = 60fps × 30s 整，一帧不掉；24 个可见/预载 `<video>` 元素经 asset protocol
  加载 metadata 对 WKWebView 完全无压力。
- B 的最长帧 363ms 发生在变体切换瞬间（整墙 img 首次解码），滚动过程中 jank 仅 0.2%。
  稳态滚动与 A 无差别。
- 附注：变体 A 在滚动中不播放视频（仅首帧/metadata）；B 的 hover 播放路径已实现
 （FIFO 上限 3 个），但程序化滚动不触发 hover，其滚动数据代表封面态。

## 内存（进程侧采样，performance.memory 在 WKWebView 不可用）

run 1 测量窗口（基线+A+B，35 个 2s 采样）：

| 进程 | min | 中位 | max |
|---|---|---|---|
| manju-studio（app 进程 RSS） | ~93MB | ~93MB | ~112MB |
| WebKit WebContent（渲染进程 RSS，系统内最大者*） | 499MB | 517MB | 582MB |

\* 采样脚本取的是全系统 RSS 最大的 WebContent 进程；测量期间本 app 是唯一大负载 WebView，
数值视为上界近似。500MB 量级对 1500 条视频条目的墙属正常（虚拟滚动下 DOM 内仅 ~30 行）。

## 达标判定

**macOS：达标（初步）。** 已测的两个策略端点（最重的"全 video"与推荐的"img 封面"）均以
接近 rAF 上限的帧率通过，30fps 门槛留有 2 倍裕量。未完成的 C/D 属于参数调优与最坏情形加压，
不影响"是否达标"的方向性结论，但**建议在 BUILD 切片 0 前补跑 D（3 视频同播滚动）**闭环。

**Windows（WebView2）：待验证**，见清单。

## 给 T-013 的实现建议（渲染策略）

1. **虚拟滚动**：TanStack Virtual（`useVirtualizer`），按"镜"为行（一行 = 1 镜 × 3 take，
   TakeGrid 布局），固定行高 `estimateSize: () => 380`，`overscan: 4`（实测无压力，无需再压）。
2. **封面策略**：视口内用 `<img>` 显示首帧封面（生成 take 时旁路产出 jpg 封面帧），
   hover/点击才挂 `<video>`，同屏播放 ≤3（FIFO 淘汰）。A 变体证明直接
   `<video preload=metadata>` 也扛得住，但 img 方案内存/句柄占用更低、行为更可控，仍为首选；
   若不想维护封面帧管线，`<video preload=metadata>` + `#t=0.1` 是可接受的替代。
3. **媒体加载**：asset protocol（`convertFileSrc`）直载本地 mp4 无性能问题；
   需在 `tauri.conf.json` 开 `app.security.assetProtocol`（scope 收敛到项目媒体目录）+
   Cargo feature `protocol-asset`（tauri CLI 会自动加）。
4. **参数**：行高 380px（媒体 180×320 @ 9:16 + 标注），滚动容器单一 `overflow-y: auto`。

## Windows（WebView2）待验证清单

- [ ] 同一 PoC 页在 WebView2 下 4 变体 30s 滚动 fps（WebView2 rAF 上限可能 60/144，需记录基线）
- [ ] asset protocol 在 Windows 的路径/权限行为（`https://asset.localhost/` 形态、盘符路径转义）
- [ ] H.264 mp4 在 WebView2 的硬解与 `preload=metadata` 首帧显示行为是否与 WKWebView 一致
- [ ] hover 换 video 的 autoplay 策略（WebView2 默认 autoplay policy 与 WKWebView 不同）
- [ ] 内存：WebView2 渲染进程 RSS 同口径采样（性能管理器/`tasklist`）
- [ ] 高 DPI（125%/150% 缩放）下滚动帧率

## 若不达标的 Electron 切换依据（本次未触发）

- 触发条件（宪法）：PoC 投入 >5 工作日仍 <30fps。本次 macOS 实测 58.5–60fps，不触发。
- 若 Windows WebView2 实测翻车，先试同策略参数收敛（overscan、封面分辨率）；仍 <30fps 再启动
  Electron 壳层切换（Comfy-Desktop 先例，切换面限定壳层）。

## 复跑步骤

```bash
# 0) 前置：本机 ffmpeg；屏幕保持解锁（锁屏会挂起 WKWebView 的 rAF，测量直接冻结）
export PATH="$HOME/.cargo/bin:$PATH"
pnpm install

# 1) 生成合成素材（幂等，~230KB，已随 repo 提交，可跳过）
node poc/takes-wall/gen-media.mjs

# 2) 起结果收集器（必须落盘到仓库外，见"踩坑"第 1 条）
POC_RESULTS_FILE=/tmp/poc-results.ndjson node poc/takes-wall/collector.mjs &

# 3)（可选）内存采样
bash poc/takes-wall/mem-sampler.sh > /tmp/poc-mem.log &

# 4) 起真实 Tauri 窗口；页面 3s 后自动依次跑 基线+A/B/C/D，每变体 30s，约 2.5 分钟
VITE_POC=takes-wall VITE_POC_MEDIA_DIR="$PWD/poc/takes-wall/media" pnpm tauri dev
# 手动模式（自己点"重新跑全部"）：给 devUrl 加 ?manual

# 5) 结果在 /tmp/poc-results.ndjson（同时窗口顶部有实时表格）
```

## 踩坑记录（复跑必读）

1. **收集器不能把结果写进仓库**：页面 POST → 落盘仓库内 → vite watcher 感知 →
   开发时页面被整页 reload，测量循环自杀。`collector.mjs` 已默认支持 `POC_RESULTS_FILE`
   指到仓库外。
2. **锁屏/显示器休眠 = 测量冻结**：WKWebView 挂起 rAF（实测单帧 121s），且本机 GUI 会话
   在锁屏期间多次终止 app 进程（`tauri dev` 正常退出码）。跑测试期间保持屏幕解锁，
   或 `caffeinate -d -u` 起一个用户活跃断言（对已锁定的会话无效）。
3. **WKWebView 无 `performance.memory`**：内存走进程侧采样（`mem-sampler.sh`），
   注意 WebContent 是独立进程，只看 app RSS 会漏掉大头。
4. `tauri dev` 首次会因 `assetProtocol.enable` 自动往 `src-tauri/Cargo.toml` 写入
   `protocol-asset` feature —— 属预期，不是脏改动。

## 原始数据

- `poc/takes-wall/data/run1-run2-raw.ndjson` — run 1 完整测量（基线/A/B）+ run 2 的
  reload 循环诊断日志（mount/pagehide 事件）
- `poc/takes-wall/data/run3-raw.ndjson` — run 3 的 rAF 挂起证据（worstFrameMs=121417）
- `poc/takes-wall/data/run1-run2-mem.log` — 内存采样原始记录
