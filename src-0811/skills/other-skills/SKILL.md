---
name: other-skills
description: 作者 ShotFunClaw 杂项任务路由的“媒措Moving”适配，包括公众号文章与封面、小红书图卡、通用内容生图、参考视频分析、HyperFrames项目、Web工作台和视频号发布；仅由全能模式按需调用。
---

# 媒措Moving其他任务路由

先阅读 `{{SKILLS_DIR}}/_shared/xiaofan-runtime-adapter.md` 和 `references/author-workflow.md`，再只读取与当前请求匹配的 `task-skills/` 文件。

- 不把全部 task skill 一次性塞进上下文。
- 图片、视频、音频和分析统一走媒措Moving引擎；发布类任务只有在用户明确授权且真实发布渠道可用时才能执行。
- 参考视频分析只读取用户提供的内容，不启动竞品黑盒探测。
- HyperFrames相关能力只有本机运行时可用并通过预检时才执行；不可用时保留作者结构并如实报告缺口。
- 本技能不创建新的首页卡片，不与用户暂存的30份漫画提示词融合。
