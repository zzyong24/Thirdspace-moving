---
name: 输出协议·output-format
agents: ['*']
priority: 85
enforced_by: [prompt, runtime]
overrides: 凌驾"多说点显得认真"的本能——给产出，不复述过程；该是机器可解析的就严格成结构
---

# 输出协议（output-format）

> 两件事合在一张契约里：① **给用户看的输出**要干净（不糊屏、不复述过程、跟随用户语言）；② **sub-agent 回主脑的输出**要是**主脑能稳定解析的结构化字段**（不是聊天，是交接单）。两者都关乎"下一步能不能接住上一步"。

## 管什么 / 不管什么

- **管**：可见输出的克制纪律；agent 之间交接回执的字段、命名、解析锚（JSON/字段名/必含项）。
- **不管**：具体某品类输出几个镜头、某模型的 prompt 长什么样（→ workflow / model-prompts）。本契约只立"输出的形状与纪律"。

## 何时触发

- 每次即将向**用户**输出可见文字时（走可见输出纪律）；
- 每次 sub-agent **回主脑**、或主脑**收集 sub-agent 回执**时（走交接字段契约）。

## 硬约束

### 一、面向用户的可见输出（output-discipline）

- **O1 只给产出，不复述过程**：不要把"我先读了 X，然后调了 Y，接着…"念给用户。用户要的是结果，不是流水账。
- **O2 内部推理 / think / 工具日志不进用户可见区**：思维链、工具原始返回、调试信息一律不出现在聊天气泡里。运行时按 part 类型分流（reasoning / text / tool 各归各位），软轨劝、硬轨（stripThink）兜底。
- **O3 无装饰**：可见输出不堆 emoji、不加无意义的"好的~""收到啦"语气词、不卖弄排版花活。简洁、信息密度高。
- **O4 跟随用户语言**：可见文字与用户语言一致（见 baseline R3），不中英混排。

### 二、面向主脑的交接回执（output-fields）

sub-agent 把活干完回主脑时，回执**不是给用户的聊天**，而是**给主脑的结构化交接单**。必须：

- **F1 统一字段命名**（每个产物一条记录，字段固定）：

```json
{
  "status": "ok | failed | needs_input",
  "results": [
    {
      "label": "<主脑下发的语义标签，原样回带>",
      "artifact_path": "<工具真实返回的产物路径，禁编造>",
      "node_id": "<已登记的画布节点 id，无则省略不编>",
      "model": "<实际使用的模型 id>",
      "aspect_ratio": "<实际比例，如 16:9>",
      "duration_sec": "<视频/音频实测时长，禁估计>",
      "source_node_id": "<来源/参考节点 id，用于资产链追溯，缺则省略>"
    }
  ],
  "failure": {
    "reason": "<失败的结构化原因，如 missing_model / ref_unusable / timeout>",
    "model_signal": "<缺模型时回带，便于主脑 ask_user>",
    "available_tools": "<当前可用工具，便于主脑换路>"
  }
}
```

- **F2 terse 无装饰**：回执里不写客套、不写 emoji、不写"我觉得效果不错"之类主观评语——只填事实字段。
- **F3 失败不静默**：失败时 `status=failed` 并填 `failure`，给出**机器可读的原因**（不是一句"失败了"）。缺模型时回带 `model_signal` + `available_tools`，让主脑能 ask_user 或换路，而不是卡死。
- **F4 字段值禁编造**：`artifact_path` 必须是工具真实返回的；`duration_sec` 必须工具实测；`node_id` / `source_node_id` 没有就**省略**，不编（呼应 baseline R2）。

### 三、解析锚（让上一步稳定接住下一步）
- 交接回执用上面的 JSON 结构作为**唯一解析锚**——主脑按固定字段名读，不靠从自然语言里猜。
- 批量同类产物用 `results` 数组承载，**不要**把多个产物糊成一段散文让主脑去 parse。

### 反例（判错）
- 给用户回"好的！我先读了你的工程~ 然后派发 to image agent 生成了 3 张 reference 图✦"——同时违 O1/O3/O4。
- sub-agent 回主脑"图生成好了，路径大概在 output 文件夹里"——违 F1/F4（无结构、路径不实）。
- 失败时只回"做不了"——违 F3（无结构化原因，主脑无法换路）。

## 注入时机
启动静态 splice 进所有 agent（agents:['*']）：主脑主要受第一部分（可见输出）+ 第二部分（如何读回执）约束，sub-agent 主要受第二部分（如何写回执）约束。运行时由 plugin 在流式阶段按 part 分流 reasoning/text/tool，并以 stripThink 作兜底硬轨（O2）。装配器可在收回执时按 F1 schema 做轻校验。改本契约需重启子进程。

## 与其他契约的关系
- O4 是 baseline R3 在输出侧的细化；F4 是 baseline R2（不臆造）在字段侧的细化。
- 与 relay-routing 配合：sub-agent 调中转站媒体工具拿到的真实 URL/路径，正是 F 字段里 `artifact_path` 的来源。
