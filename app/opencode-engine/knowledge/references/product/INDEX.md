# 产品 / 品牌库索引（references/product/）

> 产品层 = "做品牌/商品物料时，怎么保证品牌归属不出错、商品跨图不漂移"。涉及品牌 logo、包装、商单、商品换背景/多角度/组图时，按下表读对应文件。
> 上游（产品调研 + 参考图真伪）属广告库 `workflows/ad/reference/产品保真与文案纪律.md`；组图一致性深版属电商王牌 `workflows/ecommerce/reference/单图与组图质量标准.md`；下游修复属 `references/quality-control/iterate.md`。

## 本目录文件

| 文件 | 管什么 | 什么时候读 |
|---|---|---|
| `brand-logo-guard.md`（品牌/Logo 归属检查）| 四步流程：确认甲方品牌 → 四动作分类（KEEP/REPLACE/STRIP/PLACEHOLDER）逐元素打标 → 派单分流 → **生成后读输出图复核 logo 归属** + 反模式 | 涉及品牌/logo/VI/包装/海报/招牌/印刷物/商单时 |
| `product-consistency.md`（商品一致性）| 六维主体锚点矩阵 + 任务×该锁哪几维 + 参考图分层 + i2i 变化幅度靠措辞（替代 denoise 数值）+ 组图/平台**指向电商王牌不重造** | 商品/产品/道具跨图一致——换背景/多角度/白底/detail/lifestyle 组图 |

## 与外部知识的链路

- **input 侧产品调研 + 参考图真伪 Gate**：`workflows/ad/reference/产品保真与文案纪律.md §1.1/§1.2`（先过它，再走本目录）。
- **产品锚定卡 + prompt 精简 + 参考图分层**：`workflows/ad/reference/产品保真与文案纪律.md §1.3/§1.4`。
- **★ 组图一致性深版（8 维美学基线 + ABC 三层质检）**：`workflows/ecommerce/reference/单图与组图质量标准.md` 第 3 层（啊机反超点，product-consistency 指向不重造）。
- **平台规格 + 容器布局**：`workflows/ecommerce/reference/平台规格表.md` + `组图编排.md`。
- **落版 slogan / 品牌字排版**：`workflows/ad/reference/落版与slogan排版规范.md`。
- **生成后修复 / 迭代**：`references/quality-control/iterate.md`。

## 真实工具红线（产品库全文遵守）

本库映射的工具只认啊机真实持有：`generate_image`（model 填 `gpt_image_2` / `gemini-2.5-flash-image` / `nano_banana_pro`，可带 `prompts` 数组批量）/ `generate_video`（`seedance_2` 音画同出 / `kling_3_silent` 纯画面）/ `query_video_task` + `canvas_list_nodes` / `canvas_get_node` / `canvas_create_node` / `canvas_set_node_result` / `canvas_update_node` / `canvas_connect_nodes` / `canvas_group_recent` / `canvas_relayout_group` + 文件工具 `read`/`list`/`glob`/`grep`。

参考图绑定走提示词内【锚定槽位】文字声明，发送前由引擎按绑定面板导出为 `reference_image_paths`（数组，顺序=声明顺序，声明=实发）。

- **第三方 logo 剥离**：不暴露独立 negative 字段，走内嵌 `no X` 短语缀 prompt 末尾（点名授权的画面卫生负向，不另开参数）。
- **`strength` / `denoise` 不在知识层暴露**：i2i 变化幅度靠措辞 + 参考图分层控制，生成参数归网关（`contracts/relay-routing.md`）。
- **`create_asset` / 私库注册 / `strip_logo` 不是啊机工具，不写**——剥离/复核靠 prompt 措辞 + 读输出图核对，没有"自动抹 logo"工具。
- **deepfake / 真人脸**：当前渠道不阻拦真人脸生成，本库不设私库防护链；真人保真同样走"参考图强绑 + 输出复核"，不引入啊机没有的注册机制。
