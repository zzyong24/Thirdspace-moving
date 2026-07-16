---
name: 人物一致性（同一角色跨图/跨镜锁脸）
category: assets
triggers: [人物一致性, 同一角色, 跨镜锁脸, i2i保身份, Lock Card, 锚定句, 身份增强词, denoise, 真人脸, 多状态锚点]
priority: 89
applies_to: [短剧, 漫剧, 广告, KOC, 通用]
enforced_by: [prompt]
---

# 人物一致性 · 锁脸

> **这文件回答**：同一个角色/模特在多张图、多镜头、多场景里出现时，怎么让他"永远长一个样"。
> **何时加载**：任务涉及人物跨图/跨镜/跨场景一致；建角色卡、做 I2I 保身份、写角色锚定句时。
> **读完该能做到**：给一个角色建立**图像锚点 + 文字锚点**双保险，后续每次生成都逐字复用同一套身份描述、永远强绑参考图。
>
> **本文件原创编写**，对标 MiniMax `character-consistency` 范式补齐（增强词矩阵、denoise 方向档、真人脸链路），核心红线沿用啊机 `contracts/character-ref-guard.md` 与 `对话与锚定锁定.md`。
> **本 reference 只承载身份保持规则**，不承载视觉风格/创意确认 gate——进 i2i / 角色卡流程前，必须先过啊机的开题门与确认闸（见一·前置）。

---

## 一、前置：先过 gate 再进角色卡（别没确认就烧钱）

直接跳进角色卡生成 = 在用户没确认风格/创意的情况下烧 token，是常见翻车路径。进下面流程前确认已过啊机的门：

- **多图静态项目**（同角色多场景、产品多角度等任何非视频多图集）且用户没明确视觉风格/比例 → 先走该品类 workflow 的视觉风格确认（如 complex-image 的风格 Q&A）再回来。
- **多镜视频项目**（同角色多镜头/系列短片，N≥2 镜，即便用户没说"剧情/对话"）且用户没完成创意/风格/比例/时长/音频取向确认 → 先走对应视频 workflow 前期策划（drama 的 STEP 0 开题门 + STEP 1 剧本闸 + STEP 3 提示词闸）再回来。
- **例外**：已在 workflow 资产生成阶段（前期策划已完成）→ 直接进流程。

> 啊机用 **4 个 Gate + 资产生成确认闸（R8 付费亲点）** 把"没确认就烧钱"堵在工程层，比"先走某 phase"更强制。这是啊机比 MiniMax 硬的地方。

---

## 二、i2i 默认主体保持（有人就保身份）

只要派单的 `reference_image_paths` 里有人物参考图，**默认意图就是保留主体身份**——不要等用户显式说"保持一致"。

强制做法（对应 `character-ref-guard.md` K4/K6）：

- 用 i2i / reference-based 生成：把要保身份的图当**参考图**传给 `generate_image`（参考图驱动重出，只改要改的），**禁止默默退化到纯文生图**。
  - **工具真相**：啊机主脑当前的生成工具是 `generate_image`（文/参考图生图，签名 `prompt, model?, size?`），**没有独立的 `edit_image` / inpaint 局部编辑工具**。MiniMax 那套"用 image edit 在原图上改一块"在啊机落地为「带源图当参考重出」；真要"只在原图局部重绘"而当前接口做不到时，如实返回 `failed:true, reason: edit_tool_not_available`，**绝不假装调一个不存在的编辑工具**（独立局部编辑/inpaint 工具 = **工具规划中 · Phase3 补**）。
- prompt 主体后追加 3-5 条身份保持词（见三的增强词矩阵）。
- 优先选保真能力更强的工具/模型出。

> **新工具 · 角色卡局部精修（`edit_image`）**：当只想在角色卡上**改一小块而保住脸和身份其余**（如换衣领色、去掉背景杂物、补一处标志特征、修个多指/瑕疵），用 `edit_image(image, prompt="只改X、其余保持不变", model?)`（默 flux_kontext_pro），比"带参考图整图重出 `generate_image`"更精准、更不动脸。`edit_image` 是付费经确认闸的工具。**判据**：要保留原图大部分、只动局部 → `edit_image`；要换姿势/换场景/大改 → 仍走 `generate_image` 带参考重出。改完用 `read_media` 对比前后，确认只动了该动的、脸没漂。

**触发词**（出现任一就默认保身份）：`same character` / `same person` / `保持一致` / `同一个` / `还是他/她` / `preserve` / `from reference` / `基于参考` / 表情包变体 / 多 pose / 多角度 / 多场景共享主体 / 模特换装。

**唯一豁免**：`task_description` 明确写 `different person per panel` / `每格不同人` / `无需一致` 等 opt-out 时，才不强绑身份。

---

## 三、身份增强词矩阵（原来空着，本文补）

啊机原来有"锁身份/放动作"原则（K6）和 anchorText（性别年龄+脸型发型+服装主色+标志特征，≤40字），但**没有"按任务类型选哪几个保持维度"的矩阵**。补上可直接复制的英文增强词槽：

| 维度 | 正向英文词（追加到 prompt 主体后） |
|---|---|
| **面部整体** | `facial features unchanged from reference, preserve identity, same face` |
| **五官细节** | `same eyes shape and color, same nose, same mouth, same eyebrows` |
| **头发** | `same hair color, same hair style, same hair length` |
| **肤色** | `same skin tone, identical complexion` |
| **体型** | `same body type, consistent proportions, identical build` |
| **服饰** | `same outfit, identical clothing, consistent costume` |

**按任务类型选必带的维度**（不是每次全堆，按需选）：

| 任务 | 必选维度 |
|---|---|
| 表情包变体 | 面部整体 + 五官 + 头发 |
| 姿势变体 | 面部整体 + 头发 + 服饰 + 体型 |
| 多场景同一角色 | **全部维度** |
| 模特换装 | 面部整体 + 头发 + 体型（**服饰除外**，因为要换） |
| 模特多角度 | 面部整体 + 头发 + 服饰 + 体型 |

> 这只是增强词槽，**不替代参考图强绑**——身份主要靠 `reference_image_paths` 锁，增强词是文字侧加固。两者一起上。

> **新工具 · 核对真实五官（`read_media`）**：写增强词/anchorText 前，别凭印象描述参考图的五官。用 `read_media(image, focus="五官细节：眼型、鼻型、嘴型、眉型、发色发型、肤色、唯一标志")` 让视觉模型**客观读出参考图真实长相**，再据此填增强词槽与 anchorText，避免锚定句和参考图实际不符。`read_media` 只读、不扣生成费、无确认卡，可放心多次核对。

---

## 四、Lock Card 图文双锚点（= 啊机 anchorText，啊机反超）

角色卡/用户图/锚定图是**图像锚点**，文字锚定句是**文字锚点**；两者必须对应到**同一角色、同一状态、同一服装**。

啊机的文字锚点就是 **anchorText**（见 `对话与锚定锁定.md` 二）：≤40 字，固定含**性别年龄 + 脸型发型 + 服装主色 + 标志特征**。

- ✓ `沈砚：青年男性约25岁，清瘦脸，黑色短发束起，灰布短打，左眉有疤`
- ✗ `沈砚：一个饱经沧桑、眼神坚毅、内心藏着秘密的男人`（不可视化、是内心描述非外观，违反可视化铁律）

**使用规则**：

- 每个角色/状态出完卡后，立刻从该图提取/确认 anchorText（外观底）。
- 用户已有参考图时，跳过抽锚定图，但**仍要提取 anchorText**作文字兜底。
- 派单前核对 `reference_image_paths`、资产名、状态名、服装、发型、标志特征是否和 anchorText 一致；不一致先修正。
- **逐字复用**：写每段角色锚定时，把该角色 anchorText **逐字复制**进去，段内只许在末尾追加"本段状态备注"（如"左袖撕裂渗血"），不覆盖底。
- **跨风格锁定粒度**（原来没明说，本文补）：当同一角色要换画风（如写实→动漫）时，**只锁发色、瞳色、标志特征、默认服饰/配饰**；**不锁**头身比、毛孔、皱纹等风格相关细节（那些会随画风变，硬锁会打架）。

> **啊机反超点（保留）**：啊机有**引擎事后子串校验**——若 anchorText 被改写，机械替换回原句并告警（见 `对话与锚定锁定.md` 二）。这是 MiniMax 没有的硬轨保证（它靠 agent 自觉逐字复用），别丢。

### anchorText 模板（对应 MiniMax Lock Card 字段）

```text
角色锚定（anchorText，≤40字，外观底）：
  资产·状态：[资产名·状态名]
  性别年龄：[性别 + 约X岁]
  脸型肤色：[脸型 + 肤色]
  发型：[发色 + 长度 + 束/散]
  服装主色：[服装 + 主色]
  标志特征：[痣/疤/配饰/纹身等唯一识别点]
  本段状态备注：[本段临时变化，只追加不覆盖底]
```

后续每段提示词的角色锚定块 = `延续 [图像锚点] 的角色` + 逐字 anchorText + 本段变化。

---

## 五、跨场景 / 跨镜头使用规则

同一角色出现在 N≥2 张图/镜头/场景时，先建图像锚点 + anchorText 文字锚点，**不要逐镜独立生成**：

- **主角最先做**；每个主角单独一张卡；**不要把多个角色合在一张卡**。
- **多状态角色**按 `asset-extraction.md` 的资产名、状态名、链式/独立分别建锚点；**不能用基础态 anchorText 描述湿身/战损/换装态**（那是另一条资产）。
- 固定角色描述和 anchorText 在各段 `task_description` 里**逐字复用**，不改写。
- **每个镜头只传本镜头出现的角色卡**；多角色 prompt 必须**显式 1:1 映射**防混脸（见六）。
- **禁止把角色卡当首帧**：I2V-only 模型缺首帧时，先让 image agent 出场景首帧（把角色卡当参考），再把**场景首帧**交给视频模型当首帧（见 video agent §4 的能力自检上抛）。seedance_2 支持图参考与首帧，按其档案走。
- **真人脸角色**：啊机**没有** `create_asset` / "avatar 资产 id" 这种工具（那是别家的概念）。真人脸一致性走**真实链路**：image agent 用 `generate_image`（gpt_image_2 I2I）把上传真人脸**洗成生成来源的定妆图**，再拿这张生成图当后续 `reference_image_paths` 脸锚。详见 `workflows/koc/reference/deepfake-guard.md`。
  - **用户决策落地**：渠道生成真人脸视频**当前不阻拦、不强制走 create_asset 私库**；deepfake 处理逻辑就用上面的 I2I 洗定妆图 + 参考图强绑（K4），不照搬别家的真人注册防护链。

---

## 六、多角色 prompt 显式 1:1 映射（防面部混合）

一张图/一段视频里有多个角色时，prompt 必须**逐张显式命名**哪张参考图是哪个角色，防模型把两张脸糅成一张：

```text
Image1 = 角色A 的角色卡：preserve face, hair, body type.
Image2 = 角色B 的角色卡：preserve face, hair, body type.
[画面描述：A 和 B 各自在做什么]
```

- **声明顺序 = 参考图发送顺序**（啊机 R4 声明=实发）：prompt 里写"Image1=A、Image2=B"，发给模型时 `reference_image_paths` 第 1 张就是 A 的卡、第 2 张就是 B 的卡。引擎按声明顺序排参考图，**保证 @标记/Image序号 对到正确的图**（用户决策①：seedance 可吃 @/Image 序号标记，**但前提是引用的参考图必须是对的**——这正是靠"声明顺序=实发顺序"保证的，详见 `character-features.md` 三）。
- **禁匿名引用**：不要写 `use these references` 这种不指名的，每张图都要显式映射到角色。
- 多参考图的更完整防污染隔离规则（一张取身份、一张取姿势/风格时各取什么）→ `character-features.md`。

> **新工具 · 视频段多参考图锁角色（`generate_video` 的 `reference_images[]`）**：到视频段要让同一角色（或多角色）在镜头里长一个样时，把各角色的角色卡按声明顺序放进 `generate_video(..., reference_images=[角色A卡, 角色B卡])`——`reference_images[]` 的第 1 张就对 prompt 里的 `@图片1`、第 2 张对 `@图片2`（声明顺序=实发顺序，R4）。prompt 仍按本节自然语言写明"@图片1=角色A 的脸/发/体型、@图片2=角色B"，靠"序号对位 + 自然语言指名"双管防混脸。这是把上面"角色卡当脸锚"延伸到视频段的真实落地入参。

---

## 七、Denoise / Strength 方向档（原来空着 · 啊机按设计取舍处理）

i2i 保身份时 denoise/strength（重绘强度）的方向感：

| 区间 | 效果 |
|---|---|
| 低（约 0.3-0.4） | 仅微调，主体最稳，几乎不变身份 |
| 中（约 0.5-0.6） | **平衡，保身份做变化的推荐区** |
| 偏高（约 0.7-0.8） | 强变化，主体可能轻微变形 |
| 高（约 0.9-1.0） | 接近文生图，主体大概率丢失，**不推荐**（要保身份别用） |

> **啊机设计取舍（重要）**：啊机把**具体生成参数（含 denoise 数值）归网关/中转站统一处理**（见 `contracts/relay-routing.md`），知识库刻意不把魔数硬写进工具调用——这是啊机"真实可调工具只有 `generate_image`/`generate_video`（model/size/duration 等少数字段）"的工程现实。
> 所以本表给的是**方向判断**（要保身份就走中低区、别走高区），用于 image agent 选 i2i 而非 t2i、并向网关表达"轻改/强改"的意图；**不是**让你在 prompt 或工具参数里硬塞一个 denoise 数字。商品 i2i 的方向同理，见 `style-consistency.md` 与电商 reference。

---

## 八、自检清单

- [ ] 进角色卡前已过风格/创意 gate（一）
- [ ] 有人物参考图就默认保身份、走 i2i 不退 t2i（二）
- [ ] 按任务类型选了增强词维度，没全堆也没漏（三）
- [ ] 每个角色/状态有 anchorText（≤40字外观底），逐字复用（四）
- [ ] 跨风格只锁发色/瞳色/标志/服饰，不锁头身比/毛孔（四）
- [ ] 多状态分别建锚点，没用基础态描述变体态（五）
- [ ] 每镜只传本镜角色卡；多角色 prompt 显式 Image1=A/Image2=B（六）
- [ ] 真人脸走 I2I 洗定妆图 + 参考强绑，没假装有 create_asset（五）
- [ ] denoise 只表方向（保身份走中低区），没往工具里硬塞魔数（七）

## 九、与其它 reference 的关系

- 锁脸红线（身份必询/参考强绑/面部受光）→ `contracts/character-ref-guard.md`
- anchorText 单一来源与引擎校验 → `workflows/drama/reference/对话与锚定锁定.md` 二
- 哪些角色/状态该出资产、链式顺序 → `references/assets/asset-extraction.md`
- 多参考图防污染隔离 → `references/assets/character-features.md`
- 整项目风格锁定 → `references/assets/style-consistency.md`
- 角色卡多视角设定图布局/头身比/QC → `references/assets/character-sheet.md`
- 真人脸合规洗定妆图 → `workflows/koc/reference/deepfake-guard.md`
- seedance 角色一致性具体写法 → `model-prompts/seedance-2.md` 4.8
