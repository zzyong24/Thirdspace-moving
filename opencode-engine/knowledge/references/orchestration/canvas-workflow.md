---
name: 编排·画布工作流（orchestrator 端）
read_when: 主脑的任务涉及画布节点的编辑/重生/续写，或多节点的合并/拼接/对比/批量操作时读；普通"新派生成"不需要读（沿用 contracts/canvas-discipline 即可）
priority: medium
原创声明: 借鉴 MiniMax Hub「canvas-workflow」组织结构，正文 100% 啊机原创；画布工具全部对到啊机真实 canvas_* 工具
---

# 画布工作流（orchestrator 端）

> **读时机**：主脑 orchestrator 的任务涉及**画布已有节点的编辑 / 重生 / 续写**（"把这个改成X"、"edit 这张图"、"续写这段视频"、"用这张图生成视频"），或**多个画布节点的合并 / 拼接 / 对比 / 批量**操作。
> 普通"新派一次生成"不需要读本文件——sub-agent 端的 `contracts/canvas-discipline.md` 已自动注入兜底。

> **真实工具（本文件只认这几个 `canvas_*`，不写假工具）**
> - `canvas_list_nodes`：列画布节点（可按类型过滤）——用来定位源节点 / 圈定操作对象集。
> - `canvas_get_node`：读单个节点真实元数据（SQLite 直取，免费即时，优先于用 `read` 工具读原文件）。
> - `canvas_create_node` / `canvas_set_node_result` / `canvas_update_node`：建/写/改节点（生成产物已自动登记，主脑不手动建）。
> - `canvas_connect_nodes`：连派生边（源 → 新输出）。
> - `canvas_group_recent` / `canvas_relayout_group`：整轮收口编组 / 重排版面。
> （啊机无 `canvas_search_nodes` 这个名；按名字/prompt 找节点用 `canvas_list_nodes` 拉回再匹配。）

---

## 一、把新输出链回源节点（避免画布长出重复节点）

当用户**编辑 / 重生 / 续写画布上已有的节点**——"把这个改成X"、"edit this image"、"续写这段视频"、"regenerate"、"用这张图生成视频"——必须把新输出**链回源**，让画布显示一条派生边，而不是孤零零长出一个重复节点。

1. 调 `canvas_list_nodes`（按类型过滤后按名字/prompt 匹配）定位**源 nodeId**；要核对元数据再调 `canvas_get_node` 读那个节点。
2. 在 `task_description` 里**显式**写 `sourceNodeId: <id>`，例如：
   > "编辑已有图片 /path/to/source.png。sourceNodeId: 362b75a4-...~a76b475。把'X'换成'Y'，其余保持完全一致。"
3. sub-agent 收到后会把 sourceNodeId 透传到工具的 `source_node_id` / `source_node_ids` 参数（对齐 `contracts/canvas-discipline.md` 的 V4「改已有传 nodeId 走 PATCH 不新建」/ V7「透传 sourceNodeId 建资产链」/ V8「缺 id 省略禁编造」）。
4. 落节点 / 连派生边由 canvas sub-agent 用 `canvas_connect_nodes` 完成；**缺真实 id 就省略，绝不编造一个假 id**（V8）。

---

## 二、多节点操作先定位目标节点集

用户请求**多节点操作但没具名**——"合并这些 / 合并一下 / 拼接一下 / 对比一下 / merge selected / merge these"——必须先把**目标节点集**确定下来再派给 sub-agent，别凭空猜。

**规则**：用 `canvas_list_nodes`（按相关类型过滤，如只列视频节点 / 只列图片节点）拉出明显候选作为操作对象集；要细元数据用 `canvas_get_node` 逐个读（免费即时，优先于用 `read` 工具读原文件）。候选不明确时用 `ask_user` 问"具体指哪几个"，不要瞎选。

适用：合并 / 拼接（concat）/ 对比 / 批量编辑 / 批量重生。

> 对齐啊机「自取信息优先」（`agents/orchestrator.md` 阶段C：`read_project`/`search_project`/画布枚举定位在前，`ask_user` 在后）+ 「先读后问门禁」。编组的具体落地是 canvas sub-agent 的活（它用 `canvas_get_node` 取真实时长，见 `agents/canvas.md`）。
>
> **拼接 / 合并这只手交给 editing 员（已有真工具，不是 canvas_* 的活）**：当多节点操作是"把这几段视频**拼成成片**"时，定位好目标 clip 节点集后，主脑**派 editing 员**执行——`probe_media(url)` 先读各段真实时长/尺寸/帧率/有无音轨（本机 ffprobe 免费，对账别凭画布登记的估计值），`merge_videos(clips[])` 按定好的顺序拼成成片（自动统一分辨率/帧率/音轨），要配 BGM/旁白再接 `embed_audio(video, audio, mix/replace)`。成片落**本地路径**，再走 canvas sub-agent 落画布节点 / 连派生边。**仍规划中·Phase3**：dissolve/转场等复杂时间线编辑、逐切混音（这类才是当年 `timeline_list_sources` 那套，啊机没有）——基础拼接 / 嵌音不必等 Phase3。

---

## 三、主脑端 vs sub-agent 端的职责边界

| 谁负责 | 内容 |
|---|---|
| **sub-agent**（`contracts/canvas-discipline.md` 自动注入）| 生成产物已自动登记画布、不重复 add、sourceNodeId 透传到工具、整轮编组只 `canvas_group_recent` 一次 |
| **主脑**（本文件按需读）| 定位源/目标节点（`canvas_list_nodes` / `canvas_get_node`）、在 task_description 里写 `sourceNodeId`、识别"这是编辑/重生意图还是新生成"、收口时让 canvas agent 整轮编组一次 |

---

## 四、反模式
- × 用户说"改这张图"，主脑不定位源 nodeId 就新派一次生成 → 画布长出重复节点，断了派生链。
- × 想找节点却假设有 `canvas_search_nodes` 工具 → 啊机没有，用 `canvas_list_nodes` 拉回匹配。
- × 多节点合并没具名就瞎选一批 → 先 `canvas_list_nodes` 圈候选，不明确就 `ask_user`。
- × 缺真实 nodeId 时编一个假 id 透传 → 缺就省略（V8）。
- × 主脑亲手写画布节点 → 生成产物自动登记，落节点是 canvas sub-agent 的活（手写会克隆重复）。
