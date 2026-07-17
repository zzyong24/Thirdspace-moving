---
name: 风格一致性（整项目锁同一视觉系统 / Medium Lock）
category: assets
triggers: [风格一致性, STYLE LOCK, 风格总纲, 单一媒介, medium lock, 防混媒介, 防风格漂移, 风格skill, 整项目一致]
priority: 89
applies_to: [短剧, 漫剧, 广告, MV, 海报, 电商, KOC, 通用]
enforced_by: [prompt]
---

# 风格一致性 · 整项目锁同一视觉系统

> **这文件回答**：一个多资产/多镜头项目，怎么让角色卡、场景卡、关键帧、视频、后续迭代**全程维持同一套视觉系统**，不会这镜写实那镜动漫、这张冷调那张暖调。
> **何时加载**：多 asset / 多镜头 / 多输出项目（单 asset 任务可跳过，由 image agent 自行决定风格）。
> **读完该能做到**：建一组**全局风格锚点**（啊机 STYLE LOCK），逐字复用到每一次生成，并用"单一媒介锁定 + 排除其它媒介"防止画风混进杂质。
>
> **本文件原创编写**，对标 MiniMax `style-consistency` 范式补齐啊机核心缺口（Medium lock + NOT 排除其它媒介 + 单一媒介纪律），并接啊机已有的 STYLE LOCK 五件套与可换的风格 skill 库（反超点）。

---

## 一、何时建全局风格锚点

**多 asset / 多镜头 / 多输出项目必须建一组全局风格锚点**，确保角色卡、场景卡、关键帧、视频镜头、后续迭代都维持同一视觉系统。单 asset 任务（出一张图）可跳过。

啊机的全局风格锚点就是 **STYLE LOCK（风格总纲）**（见 `workflows/drama/reference/FZ-VPS-段级规范.md` 三 + workflow R6"整项目一致性"）：**整项目逐字复用同一块**。MiniMax 的 Style anchor = 啊机的 STYLE LOCK，概念完全对应。

---

## 二、STYLE LOCK 字段（五件套 + 补媒介锁）

啊机 STYLE LOCK 五件套（务必保留，比 MiniMax 把"光"拆得更细）：

```text
【风格总纲 · STYLE LOCK】（整项目逐字复用）
  画风：[目标媒介 + 必要质感/镜头/渲染词]
  色调色彩：[2-3 个具体颜色 + 各自 role，不写空泛的"好看的颜色"]
  光源：[主光方向 + 色温K + 动机光]
  光影：[对比强弱 + 阴影落点]
  质感：[材质/颗粒/介质]
```

**本文件补的一项：给"画风"字段加上"媒介锁 + 排除其它媒介"**（原来啊机"画风"没强制配"NOT 其它媒介"，是混媒介漏洞的来源）：

```text
  画风（含媒介锁）：[目标媒介一句完整陈述]。NOT [禁用媒介1]，NOT [禁用媒介2]，NOT [禁用媒介3]。
```

> 例：`画风（含媒介锁）：真实电影摄影，85mm f/1.4。NOT 动漫，NOT 卡通，NOT 3D渲染，NOT 插画。`
> 加上 NOT 排除项后，模型就不会在写实项目里偷偷掺进 3D/动漫质感——这是 MiniMax 防混媒介的核心，补进啊机"画风"字段。

---

## 三、使用规则（单一媒介纪律，原来缺）

1. **只锁 ONE medium（单一媒介）**：一个项目里**不混用**写实摄影、3D、anime、水彩等主媒介。创意规划阶段就定死一种。
2. **媒介锁必配排除项**：画风字段不能只写正向媒介，**必须配 NOT 禁用媒介**（见二）。
3. **媒介锁是一句完整陈述，逐字复制**到每个 sub-agent 的 `task_description`，不 paraphrase、不拆词。
4. **生成 prompt 时把媒介锁放最后一句，不挪位、不改写**——位置固定能稳定它的权重。
5. **色调/光源/光影/质感**可以放在 prompt 主体，但后续镜头必须**逐字复用同一锚点**，不临场改写。

> 这套"单一媒介 + 逐字复用 + 媒介锁放最后一句"对应啊机 R6"整项目一致性（STYLE LOCK 五件套逐字复用）"，并补上原来缺的"单一媒介红线"和"媒介锁位置"两条工程细节。

---

## 四、媒介锁常用写法（接啊机风格 skill 库，反超点）

啊机有**可看可换可自定义的风格 skill 库**（4 套：写实电影 / 热血动漫 / 快节奏爽剧 / 古风唯美，各定 STYLE LOCK 五件套，见 `workflows/drama/reference/风格skill写法.md`）——这是 MiniMax 没有的产品化反超点（透明化铁律 R10：风格可看/可换/可自定义）。**保留这套可换性**，并给每套的"画风"字段都补上 NOT 排除项：

| 风格 skill | 画风字段（含媒介锁）写法参考 |
|---|---|
| **写实电影** | `真实电影摄影，85mm f/1.4，浅景深。NOT 动漫，NOT 卡通，NOT 3D，NOT 插画。` |
| **热血动漫** | `现代日系动漫，cel 平涂上色，高饱和原色 + 粉彩点缀，大而有神的眼睛，干净线稿。NOT 写实，NOT 3D，NOT 真人实拍。` |
| **古风唯美（国漫仙侠向）** | `国风仙侠动画，水墨远山，缥缈云雾，汉服衣袂。NOT 写实，NOT 日系动漫，NOT 真人实拍。` |
| **快节奏爽剧（写实向）** | `电影质感写实摄影，明快高对比。NOT 动漫，NOT 3D，NOT 插画。`（节奏在镜头/剪辑层，画风仍单一媒介） |

补充的其它媒介参考（用户自定义新 skill 时可借）：

- **3D**：`风格化 3D 动画渲染，柔和次表面散射，夸张卡通比例。NOT 写实，NOT 真人实拍，NOT 动漫 cel。`
- **韩漫**：`韩系 webtoon manhwa，柔粉彩调，平滑渐变上色。NOT 写实，NOT 3D，NOT 日系 cel。`

> **啊机赢在可换性**（风格是 skill，可看可换可自定义），**MiniMax 赢在每套都配了 NOT 排除项**——本文件把两者合一：保留 skill 库，每套补 NOT 排除项。

---

## 五、防风格漂移（原来部分有，补 off-medium 词表）

- 用**可见细节**描述主体：表情、姿态、视线、光照、服饰——不用空泛形容词。
- **避免 off-medium 词**（用错媒介的词会把画风带偏，原来缺这张表）：

| 当前媒介 | 少用这些 off-medium 词 |
|---|---|
| 写实摄影项目 | `cute` / `chibi` / `Q版` / `卡通比例` |
| 3D 项目 | `film grain` / `shallow DoF 胶片颗粒` / `实拍光晕` |
| 动漫项目 | `pore-level skin texture`（毛孔级肤质） / `照片级皮肤` |

- **色板必须具体**，不写空泛的 `beautiful colors` / `high quality style` / `8K 超写实质量词`（堆质量词在 gpt_image_2 上反招塑料感，见 `model-prompts/gpt-image-2.md`）。
- **风格参考图只取调性**：用户给风格参考图时，**只取 palette / 笔触 / 材质 / 情绪，不复制参考图主体**（这与 `character-features.md` 的 Style ref 隔离一致）。
- **漂移时先查三处**：媒介锁是否漏放在最后一句？NOT 排除项是否缺失？色调/光源等是否被 paraphrase 改写了？

---

## 六、自检清单

- [ ] 多资产项目建了 STYLE LOCK 全局风格锚点（一）
- [ ] 画风字段含**单一媒介 + NOT 排除其它媒介**（二/三）
- [ ] 整项目只锁一种主媒介，没混写实+3D+动漫（三·1）
- [ ] 媒介锁逐字复制进每个 task_description、放 prompt 最后一句不挪位（三·3/4）
- [ ] 色调/光源/光影/质感逐字复用，没临场改写（三·5）
- [ ] 用了风格 skill 库（可换），每套画风都带 NOT 排除项（四）
- [ ] 没堆空泛质量词/8K词；没用 off-medium 词（五）
- [ ] 风格参考图只取调性，没复制其主体（五）

## 七、与其它 reference 的关系

- STYLE LOCK 五件套落在哪个区块 → `workflows/drama/reference/FZ-VPS-段级规范.md` 三
- 可换的风格 skill 库 → `workflows/drama/reference/风格skill写法.md`
- 风格参考图防污染隔离（Style ref 只取调性）→ `references/assets/character-features.md`
- 单角色锁脸（跨风格锁定粒度）→ `references/assets/character-consistency.md` 四
- 视觉参数配方（光/色/构图/材质）→ `references/visual/`（lighting/color/composition/materials）
- 质量词禁忌 → `model-prompts/gpt-image-2.md` / `model-prompts/nano-banana.md`
