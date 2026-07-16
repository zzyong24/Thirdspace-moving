---
name: 字幕烧录·subtitle-burn
agents: [editing]
priority: 81
enforced_by: [prompt]
overrides: editing owns "how"——本契约凌驾主脑 task_description 里对 SRT/FontSize/字体的指定，防上游把已知 PlayRes 放大 bug 引回
---

# 字幕烧录（subtitle-burn）

> editing 烧字幕时**样式从输出尺寸公式化推导、永不硬编码**，**只走显式 PlayRes 的 .ass 路径**，多场景合并后必须用真值 timing——杜绝字幕变形/超屏/失同步。

## 管什么 / 不管什么

- **管**：字幕怎么烧进成片——样式按尺寸推导、ASS 路径强制、timing 来源、断行规则。editing 域内的硬规则。
- **不管**：要不要加字幕、字幕文案内容、用什么字（→ 主脑 what 层）；视频拼接/混音本身（→ merge_videos/embed_audio 各自纪律）；ASR 工具是否存在的实现细节（→ 见硬约束 4 的校核降级）。

## 何时触发

editing 在 final-cut 阶段对已装配视频烧录字幕之前，**必须**显式自检：
- 即将根据输出分辨率定字幕样式之前（不许硬编码 FontSize/Margin）；
- 即将选烧录管线之前（必须 .ass，禁 srt:force_style）；
- 视频经 concat/xfade/amix/lip-sync 合并后取字幕时间戳之前（必须用真值，禁直接拼 per-scene 时间戳）。

## 硬约束（编号条目）

1. **样式从输出尺寸推导，永不硬编码** FontSize/MarginV/Alignment。公式与 ASS 模板见 `references/subtitle-formulas.md`，本契约只留硬规则与口径。
2. **公式口径**（H=高、W=宽，CJK 基准）：
   - FontSize = round(H/20)
   - MarginL/R = round(W*0.07)；MarginV = round(H*0.05)
   - MaxLineChars = floor((W − ML − MR) / (FontSize*1.2))（英文再 ÷0.6）
   - 位置→ASS Alignment：bottom=2 / top=8 / middle=5
3. **ASS 路径强制**：烧录走显式带 PlayResX/PlayResY 的 `.ass` 文件。**禁 `subtitles=foo.srt:force_style`**——其内部 SRT→ASS 会强制 PlayRes 384×288，竖屏放大约 4.4×，`original_size` 也救不回，字幕必变形超屏。
4. **timing 来源（二选一，不混用）**：
   - 单场景未合并→可用 per-scene 字幕时间戳。
   - **多场景/合并后（concat/xfade/amix/lip-sync）→必须对已装配视频取真值 timing**（per-scene 时间戳在 xfade 后漂移会超 0.08s 失同步底线）。**真值来源须先校核引擎能力**：若引擎 editing 域有 ASR 取真值能力则用之；**若无 ASR 工具，则降级为单路径——由主脑提供 cue timing，editing 直写进 .ass**，绝不在合并后盲用 per-scene 时间戳。
5. **断行**：CJK 每条 8–15 字、英文 7–12 词；超 MaxLineChars 在语义边界手动插换行，**不靠 ffmpeg 自动换行**。

## 注入时机

已在 `opencode.json` instructions 注册·启动期注入（按 frontmatter `agents:[editing]` splice 进 editing 的 system prompt）·改后重启 opencode 子进程。

## 与其他契约的关系

- **editing owns "how"（核心 precedence）**：即使主脑 `task_description` 指定「用 SRT / FontSize=42–48 / 某字体」，**本契约覆盖之**——orchestrator 管 what、editing 管 how，禁止把已知 PlayRes bug 引回。本（81）在此面硬压 task_description。
- 与 **audio-approach (G3, 82)** 同属「editing owns how」族：G3 管已含 BGM 禁叠、本契约管字幕怎么烧，互不重叠。
- 在 baseline (100) 之下，受 R4 落盘纪律约束（.ass 与成片只写项目 session/D 盘工作目录）。editing 烧录所用 `merge_videos`/`embed_audio`/`probe_media` 均为引擎真工具。
