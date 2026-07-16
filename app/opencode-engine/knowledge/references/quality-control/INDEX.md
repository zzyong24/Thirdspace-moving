# 质控库索引（references/quality-control/）

> 质控层 = "生成结果不达标/被否决后，怎么按失败类型查修法、把 fix 叠加在原始意图上重生"。同一任务内出现重试/否决时按下表读。
> 流程层（KEEP/CHANGE 协议、指代消解、重试上限）啊机已有，本库补**执行层物料**（按失败类型查 i2i 重生模板）。

## 本目录文件

| 文件 | 管什么 | 什么时候读 |
|---|---|---|
| `iterate.md`（重做与迭代修复）| KEEP/CHANGE 块协议（含句法位置规则）+ 重试上限指向硬轨 + 裁切修复分类表 + **构图失败 i2i 重生表（新建）** + **氛围吞主体修复（新建）** + I2V 首帧 pre-action 设计原则 + 通用失败模式 | 同一任务内重试/否决：被否决、自检不达标、裁切/构图/一致性/主体丢失问题、二次派单 |

## 与外部知识的链路

- **KEEP/CHANGE 流程层 + 指代消解**：`workflows/drama/workflow.md §12` + `agents/orchestrator.md §5`。
- **重试上限硬轨**（语义指纹滑窗 + 步数上限 + 长生成超时兜底）：`contracts/anti-loop.md`。
- **换模型不预构造 fallback / 能力保留铁律**：`agents/orchestrator.md §3` + `model-prompts/README.md`。
- **改已有节点不重复建**：`contracts/canvas-discipline.md` V4/V7。
- **裁切/取景正向规范**：`agents/image.md §5` + `workflows/ecommerce/reference/单图与组图质量标准.md C5`。
- **海报主视觉正向配方**（构图首次设计，非修复）：`workflows/poster/reference/封面与缩略图主视觉配方册.md`。
- **I2V 完整关键帧设计**：`references/directing/图生视频规范.md`。
- **品牌/logo 输出复核**：`references/product/brand-logo-guard.md` 第 4 步。

## 真实工具红线（质控库全文遵守）

本库映射的工具只认啊机真实持有：`generate_image`（model 填 `gpt_image_2` / `gemini-2.5-flash-image` / `nano_banana_pro`）/ `generate_video`（`seedance_2` 音画同出 / `kling_3_silent` 纯画面，首帧走 `firstFrameUrl`）/ `query_video_task` + `canvas_list_nodes` / `canvas_get_node` / `canvas_create_node` / `canvas_set_node_result` / `canvas_update_node` / `canvas_connect_nodes` / `canvas_group_recent` / `canvas_relayout_group` + 文件工具 `read`/`list`/`glob`/`grep`。

- **i2i 重生 = `generate_image` 带参考图**（原图挂【锚定槽位】→ 引擎导出 `reference_image_paths`，声明=实发）。啊机无独立 `image_edit` 工具，编辑=带参考图的重生。
- **改已有 asset = `canvas_update_node`**（传 nodeId 走 PATCH，不新建重复节点）。
- **啊机无 negative 独立字段**：模板里的 `Negative:` 段落地时翻成内嵌 `no X` 短语缀 prompt 末尾，或优先正面化；出视频（seedance/kling）全部正面化，不塞负面段。
- **`strength` / `denoise` 不在知识层暴露**：i2i 变化幅度靠 KEEP/CHANGE 措辞 + 参考图控制，不给数值档（生成参数归网关 `contracts/relay-routing.md`）。
- **音频/剪辑统一工具链未建**：迭代涉及音频重做时，audio 子域（语音/音乐）是啊机完整版（M3）能力，当前 opencode serve 环境只有 `generate_image`/`generate_video`/`query_video_task` + `canvas_*` + 文件工具；遇音频/剪辑后期需求如实告知用户"能力在路上（规划中 Phase3 补）"，不假装有。
