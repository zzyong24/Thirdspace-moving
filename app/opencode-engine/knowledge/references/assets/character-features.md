---
name: 多人物特征隔离（多张参考图防跨图污染）
category: assets
triggers: [多参考图, 防污染, 一张取身份一张取姿势, pose transfer, 姿势迁移, 风格参考, 场景参考, Image1, @标记, 参考图隔离, 特征串图]
priority: 89
applies_to: [短剧, 漫剧, 广告, 电商, KOC, 通用]
enforced_by: [prompt]
---

# 多人物特征隔离 · 防跨图污染

> **这文件回答**：一次生成里给了 ≥2 张参考图（如一张取身份、一张取姿势/风格/场景），怎么让模型**只从每张图取该取的，别把别的图的东西串过来**——别把"姿势参考图"里的手套、衣服、帽子、脸画到"身份参考图"的人身上。
> **何时加载**：N≥2 张人物相关参考图；或一张取身份、一张取姿势/风格/场景/布局时。
> **读完该能做到**：给每张参考图划清"允许取什么、禁止取什么"，写出不串图的 prompt 骨架，并让 @标记/Image序号 准确对到正确的图。
>
> **本文件原创编写**，对标 MiniMax `character-features` 范式补齐啊机第二大整块空缺（对照报告 07 三节判定啊机此处"整文件 0 覆盖"）。
> **边界**：同角色一致性（单角色锁脸）→ `character-consistency.md`；哪些角色/状态该出资产 → `asset-extraction.md`；seedance 多参考的具体派单写法 → `model-prompts/seedance-2.md` 4.8。**本文件只管"每张参考图允许取什么"。**

---

## 一、为什么需要这条（典型翻车）

给两张参考图：Image1 是穿海军蓝 T 恤的男主（取身份），Image2 是一个戴白手套、穿风衣、抱头的姿势参考（只想借这个动作）。结果模型把白手套、风衣画到了男主身上——**把姿势参考图的服装/配饰污染进了身份**。

啊机原来只有"锁身份/放动作"的笼统原则（`character-ref-guard.md` K6），**没有"每类参考图各自允许取什么/禁止取什么"的隔离矩阵**。对"一张取身份一张取姿势"这类高级玩法，啊机原来会翻车。本文件补上整套隔离纪律。

---

## 二、隔离规则矩阵（每类参考图允许取/禁止取）

| 参考图角色 | **允许取** | **禁止取** |
|---|---|---|
| **Identity ref**（人物身份） | 脸、发型、肤色、体型、固有标志（痣/疤/纹身）；服装**仅在用户要求沿用时**取 | 姿势、动作、所在场景 |
| **Pose ref**（姿势动作） | 头部朝向、躯干角度、四肢角度、动作动词 | 服装、配饰、手套、鞋帽、脸、发型、表情 |
| **Style ref**（风格） | 色调、笔触、材质感、光线情绪 | 具体人物、物体、场景内容 |
| **Scene ref**（场景） | 环境、空间结构、背景光线、镜头构图 | 场景图里的人物 / 产品主体 |
| **Color / Layout ref**（配色/布局） | 主辅色、色调；分区、网格、位置关系 | 人物外观、服装、具体物体 |

> 记法：**身份图只给"这个人长什么样"，姿势图只给"摆什么动作"，风格图只给"什么调调"，场景图只给"在哪儿"，配色图只给"什么颜色/怎么排版"。** 每张图越权取的东西就是污染源。

> **新工具 · 先读清每张参考图再划界（`read_media`）**：多图混用最易翻车的是"以为身份图只有脸、其实它身上也有套显眼服装会被串过去"。划"允许取/禁止取"前，对每张参考图各跑一次 `read_media(image, focus="客观描述这张图里有什么：人物外观/服装配饰/姿势/场景/主色调")`，看清它实际携带哪些元素，再据此写禁止取清单（比如姿势图里真有白手套，就一定要在 prompt 里显式排除）。`read_media` 只读不扣费，是防污染的"先侦察后下单"。

---

## 三、@标记 / Image 序号怎么用（用户决策①落地）

外部库里常见 `@Image1` / `@ref` 这种参考标记。在啊机里它的**正确身份是"声明层的对位记号"**，不是"指望模型去读 prompt 里的 @文字"：

- **@标记/ImageN 序号 = 声明哪一槽对应哪张参考图**。prompt 里写 `Image1 = 身份参考、Image2 = 姿势参考`，引擎按这个声明顺序，把**正确的图按序排进派单的 `reference_image_paths`**（第 1 张就是身份图、第 2 张就是姿势图）。这就是啊机的 **R4 声明=实发**（声明顺序 = 参考图发送顺序，见 `资产规划与绑定.md` 四）。
- **用户决策①**：seedance **可以吃 @/Image 序号标记**（按序号对位多参考），**但前提是"引用/上传的图片必须是对的"**——也就是 @Image1 真的指向你声明的那张图。这正是靠"声明顺序=实发顺序 + 绑定面板让槽位可见可控"保证的：**绑定状态可见**，避免"改了之后不知道能不能绑上"的痛点。
- **不要**指望模型去"阅读理解" prompt 里裸写的 @文字当指令——模型读不到文件路径里的 @ 语义。@/ImageN 是**给引擎排序用的对位记号 + 给人读的指代**，真正让模型看到的是按序排好的 `reference_image_paths` + prompt 里"Image1 是身份、Image2 是姿势"这种**自然语言的角色说明**。
- 这与 `model-prompts/seedance-2.md` 不冲突：那里说"别用裸 @Image1 文字标记当魔法指令、要落到 reference_image_paths 字段"——本文说的正是**怎么落**：@/ImageN 决定排序，prompt 用自然语言显式说明每张图的角色。

> 一句话：**@/Image 序号负责"哪张图排第几"，prompt 自然语言负责"这张图只准取什么"，两者一起防污染。**

---

## 四、Pose Transfer 白名单（"图A的人做图B的动作"）

"让 Image1 的人物做 Image2 的动作"时，从 **Pose ref 只允许写这四类**，其余一律删除或重写：

- **头部朝向**：`looking forward` / `profile left` / `looking down`
- **躯干角度**：`upright` / `leaning forward` / `twisted`
- **四肢角度**：`raised` / `extended forward` / `crossed` / `kneeling` / `seated` / `planted`
- **动作动词**：`running` / `reaching` / `turning` / `sitting` / `holding X`（仅当用户明确要手持某物时）

**出现以下词必须从 pose 描述里删掉或重写**（它们是污染源）：`gloved` / `wearing X` / `hooded` / `booted` / `hat` / 任何服装颜色 / 配饰 / pose ref 里那个人的脸或发型或表情。

> 服装/外观永远从 **Identity ref + 资产表当前状态** 决定，**绝不从 pose ref 抄**。

---

## 五、Prompt 骨架 + 防污染说明

```text
Image1 = identity reference：preserve face, hair, skin tone, body type, signature features.
Image2 = pose reference ONLY：use posture and limb angles only;
         ignore its clothing, accessories, gloves, shoes, headwear, face, expression, hair.
Image3 = [style / scene / color / layout] reference ONLY：[只写该类允许取的项].

Output outfit：[由用户 / 资产表 / 当前状态决定，不从 pose ref 抄].
Pose：[只写四、的白名单字段].
```

- **派单时**：上面 Image1/2/3 的声明顺序 = `reference_image_paths` 里图的实际顺序（R4 声明=实发）。引擎按声明把正确的图按序排好。
- **防污染的正面化措辞**（啊机 seedance 无独立 negative 字段，把"不要什么"翻成"要什么"）：在 prompt 里**正面声明** `output character wears [资产表服装], pose taken only from posture reference`，而不是去写一个 negative 段。
  - 对支持负面字段的图像模型（如部分图像模型走 negative）才用：`clothing from pose reference, accessories from pose reference, face from pose reference, mixed identity, anatomy mixing`——但**这是模型档级别的事**，按 `model-prompts/` 对应模型档是否暴露 negative 决定，不在本文件统一硬塞。
- **自检**：不要写 `use these references` 这种匿名引用；**每张图都显式命名其角色**（身份/姿势/风格/场景/配色），并逐项确认该属性是否来自"允许取"清单。

> **新工具 · 视频段多参考图落地（`generate_video` 的 `reference_images[]`）**：当这套"一张取身份、一张取姿势/场景"的多图玩法用在视频段时，按 Image1/Image2/… 的声明顺序放进 `generate_video(..., reference_images=[身份图, 姿势/场景图])`——`reference_images[]` 第 1 张对 prompt 里的 `@图片1`、第 2 张对 `@图片2`（声明顺序=实发顺序，R4）。本节"每张图只准取什么"的隔离措辞照旧用自然语言写进 prompt（`@图片1` 取身份、`@图片2` 仅取姿势角度、忽略其服装配饰脸），只是承载多图的真实入参从图像侧的参考图驱动换成视频侧的 `reference_images[]`。**别**把 @图片N 当成模型会读的魔法文字标记——它是引擎排序+给人读的对位记号，真正生效的是按序排好的 `reference_images[]` + 自然语言角色说明。

---

## 六、自检清单

- [ ] 每张参考图划清了角色（身份/姿势/风格/场景/配色），没匿名 `use these references`
- [ ] Pose ref 只取了头/躯干/四肢角度 + 动作动词，删掉了它的服装/配饰/脸/发
- [ ] Output 服装来自身份图 + 资产表，**没从 pose ref 抄**
- [ ] @/ImageN 序号声明顺序 = `reference_image_paths` 实发顺序（R4 声明=实发）
- [ ] @标记引用的图确实是对的（绑定状态可见可控，对到正确的图）
- [ ] 风格/场景/配色参考只取了调性/空间/颜色，没复制其主体内容
- [ ] 防污染走正面化措辞，没在 seedance 上硬塞 negative 字段

## 七、与其它 reference 的关系

- 单角色锁脸（一张参考图保身份）→ `references/assets/character-consistency.md`
- 哪些角色/状态该出资产 → `references/assets/asset-extraction.md`
- 锁身份放动作红线 → `contracts/character-ref-guard.md` K6
- 声明=实发（槽位声明顺序=参考图发送顺序）→ `workflows/drama/reference/资产规划与绑定.md` 四
- seedance 多参考派单写法 → `model-prompts/seedance-2.md` 4.7/4.8
- 整项目风格锁定（风格参考只取调性）→ `references/assets/style-consistency.md`
