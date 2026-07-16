# 品牌 / Logo 归属检查（brand-logo-guard）

> **何时读**：任务涉及 **品牌 / logo / 品牌名 / VI / 包装 / 海报 / 招牌 / 印刷物 / 商单** 时读本文件。
> **职责**：派单前把每个品牌元素的**归属**判清楚，派单时把处理动作写进 `task_description`，**生成后读输出图复核可见文字和 logo**。保留甲方品牌资产，剥离第三方品牌元素，不编造缺失 logo。
> **原创声明**：本文翻译采纳行业公开的"品牌物料归属处理"通用流程（四动作分类法 / 输出复核闭环），正文与判据为啊机沉淀，全程映射啊机真实工具。
> **与啊机已有的关系**：啊机 `workflows/ad/reference/产品保真与文案纪律.md §1.2` 管的是 **input 侧**（参考图真伪验证 Gate——搜来的图是不是 AI 假图）；本文管的是 **品牌归属 + output 侧**（参考图里的 logo 归谁、生成后输出图有没有泄漏/丢失/乱码）。两者互补：先过 §1.2 把假图筛掉，再走本文把品牌归属理清、生成后复核。

---

## 真实工具红线（本文全程遵守）

- 出图只用 `generate_image`（model 填 `gpt_image_2` / `gemini-2.5-flash-image` / `nano_banana_pro`）。参考图走提示词内【锚定槽位】文字声明，发送前由引擎按绑定面板导出为 `reference_image_paths`（数组，顺序=声明顺序，声明=实发）。
- 第三方 logo 的剥离**不暴露独立 negative 字段**——啊机默认克制（`agents/image.md`）。剥离走"内嵌 `no X` 短语"缀在单条 prompt 末尾（同 `产品保真与文案纪律.md §1.7` 的 house 写法），由本文**点名授权**作画面卫生类负向用，不另开参数。
- 输出图落画布走 `canvas_create_node` / `canvas_set_node_result`（已自动登记，不手动重复写节点）；复核时读已有节点用 `canvas_get_node` / `canvas_list_nodes`。
- **`create_asset` / 私库注册 / `strip_logo` 之类不是啊机工具，不写**。剥离/复核都靠 prompt 措辞 + 读输出图肉眼/模型核对，没有"自动抹 logo"的工具。

---

## 四步流程

### 1. 确认甲方品牌

派单前必须知道本次物料属于哪个品牌。这一步对接 `agents/orchestrator.md` 阶段 A 硬缺口③「品牌/商单项目缺关键资产→必问」——品牌没确认就是硬缺口，先问再派。

- **用户明示优先**：`给 Brand X 做海报`、`我是 Brand X`。
- **参考图 / 项目名强指向**：可以一句话确认（`这套物料是给 Brand X 做的对吧？`），不强行追问。
- **不知道时先问**（走 `ask_user`，一次问全带推荐）：`本次海报 / 包装 / 视觉物料是给哪个品牌做的？有甲方 logo 素材吗？`

确认后写进 `task_description` **顶部声明行**（啊机原来缺这个落点，本文补上）：

```text
Brand owner: [品牌名]. Preserve own brand assets; strip third-party brand marks from references.
```

> 这行只进 `task_description` 给 image sub-agent 看，**不进 `generate_image` 的画面 prompt 正文**——模型不消费"Brand owner"这种归属元信息，写进画面 prompt 反而干扰主体描述。sub-agent 据它决定每个品牌元素 KEEP/STRIP。

### 2. 标记参考图品牌元素（四动作分类法）

读取每张参考图时，单独列出所有 logo / 品牌名 / 商标 / 包装文字：**位置、内容、归属、处理动作**。这是啊机原来缺的——啊机有 Logo 保真意识（`产品保真与文案纪律.md §1.3` 产品锚定卡保 Logo 位），但没有"对每个品牌元素逐一打标"的动作分类。

处理动作只用四类：

| 动作 | 用法 | 啊机落地 |
|---|---|---|
| `KEEP` | 甲方自有 logo / 品牌位 / 包装识别必须保留 | 走参考图承载（§1.4 prompt 不描述外观，外观由参考图带），prompt 写 `preserve Brand X logo at [位置]` |
| `REPLACE` | 保留版式 / 视觉处理，但替换成新文案 / 新品名 | prompt 写 `keep layout and typographic feel, replace text "[旧]" with "[新]"`；落版字交 `落版与slogan排版规范.md` |
| `STRIP` | 第三方 logo / 竞品品牌 / 未授权商标必须剥离 | prompt 末尾内嵌 `no [第三方名] logo, no competitor brand marks`（点名授权的内嵌负向，不开 negative 字段） |
| `PLACEHOLDER` | 需要品牌位但缺甲方 logo 素材，留占位给后期合成 | prompt 写 `leave a clean [LOGO] placeholder zone at [位置], do not invent a logo`；**绝不让模型编一个相似 logo** |

逐张列表（写进 `task_description`，不进画面 prompt）：

```text
Brand elements:
- Image 1: [位置] [内容] — [甲方 / 第三方 / 不确定] → [KEEP / REPLACE / STRIP / PLACEHOLDER]
- Image 2: ...
```

「不确定」归属的元素，按 `read-before-ask` 先自取信息（看参考图、对照品牌调研），仍判不准再 `ask_user` 让用户定归属——**不默认 STRIP（可能误删甲方资产）、也不默认 KEEP（可能泄漏第三方）**。

### 3. 派单分流

`task_description` 必须把每个品牌元素的动作写清楚，让 image sub-agent 据此自写 `generate_image` 的 prompt（主脑不替它写 prompt，见 `agents/orchestrator.md §5` 派单不透传）。

- **甲方品牌（KEEP）**：保留位置、尺寸感、视觉处理。由商品/品牌参考图承载（挂进 `reference_image_paths`），prompt 不堆 logo 外观形容词（违 §1.4 会压制参考图权重）。
- **甲方旧文案（REPLACE）**：保留字体 / 排版感觉，替换为用户指定新文案。中文文案落地由 `gemini-2.5-flash-image` / `nano_banana_pro` 的画内文字能力承载（写实英文字 `gpt_image_2`）。
- **第三方品牌（STRIP）**：prompt 末尾内嵌 `no [具体第三方名] logo, no competitor brand marks, no unauthorized trademarks`。
- **缺甲方 logo（PLACEHOLDER）**：留 `[LOGO]` / `[BRAND MARK]` 占位，**不要编造 logo**（反模式见下）。

派单模板（进 `task_description`）：

```text
Brand owner: [品牌名]
KEEP: [甲方 logo / 包装识别 / 品牌色]
REPLACE: ["旧文案"] -> ["新文案"]
STRIP: [第三方 logo / 竞品字样]
PLACEHOLDER: [无素材的品牌位，留占位]
内嵌负向（缀 prompt 末尾）: no [具体第三方名] logo, no competitor brand marks, no unauthorized trademarks
```

> △ 与 `产品保真与文案纪律.md §1.7①` 的画面卫生基线协同：出**带品牌字/包装字/落版 slogan 的图**时，画面卫生基线里要**删掉 `random overlay text` 一项**（否则把要保留的甲方品牌字一起毙了），只留 `watermark / UI / border` 等杂散项。

### 4. 输出验证（啊机原来缺的 output 复核闭环）

> 这是本文相对啊机的**核心补强**。啊机的 `§1.2` 真伪验证是 **input 侧**（参考图是不是假图），但**没有"生成后读输出图复核 logo 归属"这个 output 环节**。本步补上。

生成后**必须**用 `canvas_get_node` 读回输出图（或就着 sub-agent 回执的产物路径），列出所有可见 logo / 品牌名 / 商标 / 文字，再**对照第 2 步的标记表**逐条检查：

1. **第三方 logo 是否泄漏**——STRIP 的元素有没有还在图里。
2. **甲方品牌位是否丢失或变空**——KEEP / PLACEHOLDER 的位置有没有被模型抹掉。
3. **甲方品牌名 / 中文文字是否错误、乱码、被替换**——画内字渲染翻车（错字/乱码/英文替换中文）是图像模型高频坑。

任一失败 → **重派并加强 KEEP / STRIP / 内嵌负向**（走迭代，见 `references/quality-control/iterate.md`）；连续 2 次失败 → **停止自动重试**（呼应 `contracts/anti-loop.md` 重试上限），向用户汇报：哪个品牌元素没处理对、已尝试的措辞、建议（人工合成 / 补 logo 素材 / 降级方案）。

> 重试上限啊机取 2 次（多处契约一致），到点上抛主脑，主脑 `ask_user` 让用户定方向，不在工具层无限重试。

---

## 反模式

- **把参考图里的第三方 logo 当装饰复制**——第三方品牌混进甲方物料，授权风险。
- **为了避险把所有品牌位清空**——甲方品牌识别也一起消失，物料废了。要的是精准 STRIP 第三方 + KEEP 甲方，不是一刀切。
- **没有读输出图就声称品牌检查通过**——第 4 步不能跳，模型经常悄悄漏掉 STRIP 或抹掉 KEEP，不读输出图发现不了。
- **缺 logo 素材时自行生成一个相似 logo**——编造的 logo 是侵权 + 失真双重翻车，必须留 PLACEHOLDER 占位交后期。

---

## 与其它知识的关系

- **input 侧真伪验证**（参考图是不是 AI 假图）→ `workflows/ad/reference/产品保真与文案纪律.md §1.2`（先过它筛假图，再走本文理归属）。
- **产品锚定卡 / Logo 位文字锚定**→ `产品保真与文案纪律.md §1.3`（KEEP 的甲方 logo 怎么锚定保位）。
- **落版 slogan / 品牌字排版**→ `workflows/ad/reference/落版与slogan排版规范.md`（REPLACE 的文案怎么排）。
- **画面卫生负向基线**（`random overlay text` 何时删）→ `产品保真与文案纪律.md §1.7①`。
- **失败/缺锚上抛复核**→ `references/quality-control/iterate.md`（重派加强 KEEP/STRIP）+ `contracts/anti-loop.md`（重试上限）。
- **品牌缺资产必问**→ `agents/orchestrator.md` 阶段 A 硬缺口③。
