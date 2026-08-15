---
name: media-download
description: 媒措Moving媒体下载辅助技能。用于把用户明确提供的抖音、TikTok、YouTube或Bilibili链接保存为本地MP4和清单，为转绘、分析或混剪准备源片。
---

# 媒措Moving媒体下载辅助技能

先阅读 `{{SKILLS_DIR}}/_shared/xiaofan-runtime-adapter.md`、`references/author-workflow.md` 和作者引用的项目结构说明。

- 只处理用户明确给出的单条或明确范围链接，不批量爬取。
- 先探测标题、作者、时长、分辨率和预计体积，用户确认是目标视频后再下载。
- 运行前实际检查 `yt-dlp` 和 `ffmpeg`，不得因为作者环境有工具就假定客户电脑一定安装。
- 浏览器 Cookie 只能在用户明确同意后临时读取，禁止导出、落盘或回显。
- 下载后必须用 ffprobe 检查时长、分辨率和音视频流，并抽帧核对内容；失败也写清单。
- 下载本身不调用中转站。用户要求继续做视频理解、ASR或生成时，再进入对应模式及付费确认。

下载产物登记到当前项目源片目录，并交给 `drama-redraw` 继续，不创建新的首页模式。
