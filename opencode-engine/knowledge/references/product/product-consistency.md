# 商品一致性（product-consistency）

> **何时读**：任务涉及 **商品 / 产品 / 道具跨图一致** 时读——电商换背景、产品多角度、白底图、detail 组图、lifestyle 组图、产品广告镜跨镜复用。
> **职责**：让同一个商品在多张图 / 多个镜头里**形状不变、颜色不漂、logo 不移、材质不换**。给可机械匹配的"主体锚点维度矩阵"+"任务该锁哪几维"。
> **原创声明**：本文翻译采纳行业公开的"商品跨图一致性"通用范式（六维锚点 / 任务×维度矩阵 / 组图锁），正文与判据为啊机沉淀，全程映射啊机真实工具。
> **★ 啊机王牌指针**：组图一致性这一层**啊机比标杆做得更深**——8 维美学基线 + 缩略图测试 + 轴碰撞 + ABC 三层跨图质检在 `workflows/ecommerce/reference/单图与组图质量标准.md` 第 3 层。本文**不重造组图锁**，只补"单商品主体锚点维度矩阵"这块啊机缺的可机械匹配词表，组图直接指向电商王牌文件。

---

## 真实工具红线（本文全程遵守）

- 出图只用 `generate_image`（model 填 `gpt_image_2` / `gemini-2.5-flash-image` / `nano_banana_pro`，一次可带 `prompts` 数组做组图批量）。
- 商品参考图走【锚定槽位】文字声明，引擎导出为 `reference_image_paths`（声明=实发）。**商品一致性首要靠参考图承载**——啊机比"文字锚点为主"更激进：`产品保真与文案纪律.md §1.4` 铁律「产品镜 prompt 不写产品外观，全靠参考图」。
- 组图落画布、跨图编排走 `canvas_create_node` / `canvas_connect_nodes` / `canvas_group_recent`。
- 产品镜出视频（少用，产品一致性优先静态图）：`generate_video`（`seedance_2` / `kling_3_silent`），`reference_image_paths` 永远带产品资料卡（防跨镜漂移）。
- **`strength` / `denoise` 不是啊机暴露给知识层的参数**——啊机把生成参数当工程参数归网关（`contracts/relay-routing.md`），知识层不写数值档位。i2i 强度由网关 / 模型默认承载，知识层通过**参考图分层 + prompt 措辞**控制变化幅度（见下「i2i 变化幅度控制」）。

---

## 一、商品主体一致性锚点（六维矩阵）

> 啊机缺的就是这张"按任务选哪几维"的可机械匹配表。啊机原来只有原则性表述（`产品保真.md §1.3` 产品锚定卡），本文补上维度矩阵。**注意啊机路线**：这些锚点词**首选由参考图承载**（§1.4），prompt 极简；只有参考图缺失或要强调某维时，才把对应锚点词写进 prompt。

| 维度 | Prompt 锚点（参考图缺该维时才写） |
|---|---|
| 形状 | `same product shape, identical silhouette` |
| 颜色 | `same product color, exact color reproduction` |
| 包装 | `same packaging, identical brand label` |
| 品牌标识 | `same logo placement, identical brand markings` |
| 材质 | `same material texture, identical surface finish` |
| 尺寸比例 | `same product proportions, identical size relations` |

**任务 × 该锁哪几维**：

| 任务 | 锁定维度 |
|---|---|
| 商品换背景 | 形状 + 颜色 + 包装 + 品牌标识 |
| 商品多角度 | 全部维度 |
| 商品换场景 / lifestyle | 全部维度 + `no design modifications` |
| 商品系列套图 | 形状 + 颜色 + 品牌标识 + 材质 |

通用增强语（参考图够强时不必写，只在参考图弱 / 模型漂移时补）：

```text
no design modifications, identical product details across all views,
preserve all branding elements
```

> △ **啊机取舍优先级**：参考图够清晰时，**优先省掉这些锚点词、走 prompt 精简**（§1.4：长文本描述外观会压制参考图权重，让模型出"通用版"产品）。只有参考图缺某维信息、或实测出现漂移，才把对应那一两维的锚点词补进 prompt。**绝不一次性把六维全写满**——那等于在 prompt 里隐性重描外观，违 §1.4。

---

## 二、参考图分层（啊机反超点，MiniMax 没有）

> 啊机的"参考图按景别分层"是 MiniMax 这文件没有的一致性手段（来自 `产品保真与文案纪律.md §1.4`）。换背景/多角度也适用：

| 景别 | 参考图要求 |
|---|---|
| 远景 / 全景 / 中景 | 全景级（产品资料卡），选角度最接近的 |
| 近景 | 全景级或局部级，产品占参考图 ≥40% |
| **特写** | **局部级（该部件特写），禁用全景图**（全景图里部件只占几像素，AI 提不出有效信息→变形） |
| **大特写** | **局部级（微距），禁用全景图** |

产品资料卡（product sheet）：把用户选定的全景级参考图做 i2i 合成一张统一的产品资料卡，作全景/中景镜头的视觉锚点；特写直接引用对应部件的原始特写参考图。详见 `产品保真与文案纪律.md §1.3`。

---

## 三、组图一致性 → 指向啊机王牌（不重造）

> **这一层啊机比 MiniMax 深得多，本文不重写，直接指向电商王牌文件。** MiniMax 的 GROUP SET LOCK（Set type / Surface / Background / Lighting / Color grade / Recurring props，6 维）⊂ 啊机的「美学基线 8 维」。

做电商组图 / 系列套图一致性时，**读 `workflows/ecommerce/reference/单图与组图质量标准.md` 第 3 层**，那里有：

- **3.1 美学基线（组图级锁死 8 维）**：造型方向 / 调色板 / 光线体系 / 色彩分级 / 拍摄条件 / 节奏轴 / 容器布局 / 叙事弧线——比 MiniMax 6 维多「造型方向（北极星）/ 节奏轴 / 容器布局 / 叙事弧线」。
- **3.2 主体身份跨套一致**：商品 / 模特 / 宠物各自该锁哪些维度（含周边穿搭、对称守卫）。
- **3.3 场景语境子集内一致**：细节 / 生活 / 白底子集各自规则，重复道具同物同态同摆位。
- **3.4 节奏：缩略图测试**（眯眼看剪影区分多样性）。
- **3.5 跨图质检 ABC 三层**：A 硬一致性 / B 美学基线协调 / C 多样性——MiniMax 没有这套三层质检。

容器布局（Amazon 7 宫格 / 天猫 PDP / 小红书 9 宫格 / TikTok / Etsy）→ `workflows/ecommerce/reference/组图编排.md`。

**最小组图锁**（非电商场景、不想读整套电商王牌时的轻量版，对齐 MiniMax GROUP SET LOCK，每张 prompt 粘同一段）：

```text
GROUP SET LOCK:
- Set type: [white-background / detail / lifestyle]
- Surface: [背景布 / 桌面 / 地面材质]
- Background: [墙面 / 空间 / 颜色]
- Lighting: [方向 + 色温 + 软硬]
- Color grade: [整体调色]
- Recurring props: [重复道具 + 固定状态；无则 none]
```

使用规则：
- 用户提供场景参考图时，以该图为 canonical：文字描述其背景 / 光线 / 道具，并把参考图附到同组每次 dispatch（挂进每次 `generate_image` 的 `reference_image_paths`）。
- 不引入新墙、新表面、新道具、新调色，除非用户明确要求。
- 重复道具必须同一道具同一状态（杯内液面、植物叶片角度、布料褶皱方向保持一致）。

> 电商项目一律走 8 维美学基线（更深）；非电商的轻量组图用上面的最小锁。

---

## 四、电商平台约束 → 指向啊机王牌（不重造）

> 啊机有专门的平台规格表 + 5 大平台容器布局 + C1-C10 十条电商判据，比 MiniMax「3 个平台白底/占比」全得多。

做电商图时读 `workflows/ecommerce/reference/平台规格表.md` + `单图与组图质量标准.md` 第 2 层（C1-C10）。MiniMax 的 3 条平台约束已被啊机覆盖且更细：

| 平台 | 额外要求 | 啊机更全在哪 |
|---|---|---|
| 淘宝 / 天猫主图 | 白底 + 产品占比 60-85% + 无水印 | C1 背景-商品和谐对比表 + C4 占比分场景（主图 60-85% / 生活图 40-60%） |
| 亚马逊 | 纯白 RGB(255,255,255) + 产品占 85% | C1 纯白无缝 + 白/奶色商品加接触投影 |
| 京东首图 | 白底 + 产品居中 | C10 平台技术合规 → 平台规格表 |

---

## 五、i2i 变化幅度控制（替代 denoise 数值档位）

> **MiniMax 这文件给了 denoise 0.4-0.6 数值档，啊机刻意不在知识层暴露这个参数**（生成参数归网关 `relay-routing`，i2i 强度由网关/模型默认承载）。这不是漏写，是设计取舍。啊机用**参考图分层 + prompt 措辞**控制变化幅度，达到同样目的：

| 想要的效果 | MiniMax 的 denoise 档 | 啊机的做法（不调数值，调措辞/参考图） |
|---|---|---|
| 背景轻微变化、商品几乎不动 | 0.3-0.4 | prompt 写 `keep product identical, only change background to [新背景]`；商品参考图权重靠"prompt 不重描商品外观"保住（§1.4） |
| 换背景、商品略融入新场景 | 0.5-0.6 | prompt 写 `place the same product in [新场景], match scene lighting and shadow on product`，允许接触阴影/环境光适配 |
| 商品大改 / 变形 | 0.7+（MiniMax 标"不推荐"） | 啊机同样不推荐——商品换背景不应改商品本身；要改商品=重新出图不是 i2i |

> 若网关侧确有需要精调 i2i 强度的场景，那是 `relay-routing` / 网关配置层的事，知识层只负责"该不该让商品变、变多少靠措辞表达"。**未来若啊机把强度参数开放到知识层（规划中），再在此补数值档；当前如实告知用户"强度走默认，变化幅度靠措辞控制"，不假装有数值旋钮。**

---

## 反模式

- **一次把六维锚点全写满 prompt**——隐性重描外观、压制参考图权重，出"通用版"产品（违 §1.4）。参考图够强就省锚点词。
- **特写镜用全景产品图当参考**——部件只占几像素，AI 提不出信息→变形（违参考图分层）。
- **重造组图一致性规则**——啊机电商王牌（8 维 + ABC 三层）已更深，直接指向 `单图与组图质量标准.md`，别在本文复制一份更浅的。
- **凭空给 denoise 数值**——啊机知识层不暴露该参数，给假数值是杜撰；用措辞/参考图分层表达变化幅度。

---

## 与其它知识的关系

- **组图一致性深版（8 维 + ABC 三层质检）**→ `workflows/ecommerce/reference/单图与组图质量标准.md` 第 3 层（★ 啊机反超点，本文指向不重造）。
- **平台规格 + 容器布局**→ `workflows/ecommerce/reference/平台规格表.md` + `组图编排.md`。
- **产品锚定卡 + prompt 精简 + 参考图分层**→ `workflows/ad/reference/产品保真与文案纪律.md §1.3/§1.4`。
- **品牌 / logo 归属**（KEEP/STRIP）→ `references/product/brand-logo-guard.md`。
- **生成参数归网关**（为何不写 denoise 数值）→ `contracts/relay-routing.md`。
- **跨图迭代修复**（一致性翻车后怎么重生）→ `references/quality-control/iterate.md`。
