# BUILD 波次规划（write_set 推导 → 分组 → 合并顺序）

依赖图主干：S0 → S3(LLM 地基) → {S4,S5,S11} ；S0 → S6(生成引擎) → {S7,S9,S14}；S8 依赖 S3+S5(+T-021 授权)；S10 依赖 S9；S12 依赖 S8；T-020 PoC 独立、须在 S9 前出结论。

| 波次 | 任务 | write_set（不相交性依据） | 执行方式 |
|---|---|---|---|
| W0 | T-004 S0 Task Zero | 全仓脚手架 | 主线单跑，全体前置 |
| W1 | T-005 S1 项目域 / T-007 S3 LLM 层 / T-020 PoC | `src-tauri/src/project/`+`src/pages/{home,shell}/` ｜ `src-tauri/src/llm/`+`src-tauri/src/logging/` ｜ `poc/` | 3 并行（worktree 隔离），按此顺序 rebase 合入 |
| W2 | T-006 S2 剧本 / T-008 S4 分镜 / T-009 S5 资产 | `…/script/`+`src/pages/script/` ｜ `…/storyboard/`+`src/pages/storyboard/` ｜ `…/assets/`+`src/pages/assets/` | 3 并行；共享 ShotCard 等组件先 hoist 到 W2 开波前的 shared 小任务 |
| W3 | T-010 S6 生成引擎核心 / T-015 S11 助手 | `…/provider/`+`…/queue/`+`src/pages/{queue,settings}/` ｜ `…/assistant/`+`src/panels/assistant/` | 2 并行 |
| W4 | T-011 S7 参考图 / T-012 S8 编译链 / T-013 S9 视频+产物墙 | 资产扩展 ｜ `…/compile/`+`src/pages/prompts/` ｜ `…/provider/ark_video.rs`+`src/pages/takes/` | 3 并行；T-013 需 T-020 结论 |
| W5 | T-014 S10 导出 / T-016 S12 合规 / T-017 S13 设置完善 / T-018 S14 Vidu | 各自独立目录 | 4 并行 |
| 审计 | T-022 product-audit | 只读 | W4 后（约 10 片） |
| 外部 | T-019 RAT（等 key）/ T-021 授权（等截图） | — | 资源到手即插队置顶 |

合并纪律：每波内按表列顺序逐条 rebase → 全量 reconcile + 测试 → 合入 main（单机 merge queue）；跨片共享代码（AsyncState/ShotCard/词表常量）只在 shared 定义一次（UI_RULES §3/§4）。
