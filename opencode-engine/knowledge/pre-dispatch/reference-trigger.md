# Reference 触发评分表（Stage3 · 主脑 Pre-dispatch）

> 主脑（啊机）走完整流程（Class2）时，进 Stage3 用本表给候选 reference 打分 → 砍到 Top-5 再 `read`。
> 目的：防 context 爆炸（一回合最多实读 5 份 reference）+ 防抽象氛围需求漏读视觉库。
> **可编辑**：改触发词 / 档位 / 上限 / 氛围词，直接改本文件即生效（改后重启 opencode 子进程）。

## 怎么用（主脑内部推理，三步）

1. **候选集** = 当前品类 `workflow.md` 的 Required Reads 指针指到的 reference + 全局 `references/visual/` 四件套。（`contracts/` 红线常驻，**不占 Top-5 名额**。）
2. **逐个打分** HIGH / MID / LOW（下表）。命中**氛围词** → 把对应视觉库下限抬到 MID。
3. **排序砍量**：按 HIGH > MID > LOW 排，**实际只 `read` 前 5 个（Top-5 硬上限）**。HIGH 超 5 个：超出的也砍，但回复里**如实说**"因上限未读 X、必要时可补读"，**绝不假装读过**（接 baseline R2 不臆造 + tool-call 留痕）。LOW 一律不读。

## 打分表（触发信号 → reference → 默认档）

| 触发信号（用户原话 / 品类 / 七维结果命中） | 对应 reference | 档 |
|---|---|---|
| 锁脸 / 同一个人 / 角色一致 / 保形 | `contracts/character-ref-guard.md`（红线·常驻不占名额） | HIGH |
| 分镜 / 拆镜头 / 景别 / 运镜 / 分镜表 | 分镜生成 / 视听语言手册 / storyboard-discipline | HIGH |
| seedance / 图生视频 / 视频提示词 / 九字段 | Seedance提示词翻译 / `model-prompts/seedance-2.md` | HIGH |
| veo / 解说漫 / 对白漫 | `model-prompts/veo.md` | HIGH |
| 光 / 影 / 色调 / 配色 / 打光 | `references/visual/lighting.md`、`color.md` | HIGH |
| 构图 / 机位 / 景深 | `references/visual/composition.md` | HIGH |
| 材质 / 质感（具体物体表面） | `references/visual/materials.md` | MID |
| 蒙太奇 / 卡点 / 广告节奏 | montage-theory（**广告/MV 才 HIGH，故事片 LOW**） | 条件 |
| 九宫格 / 表情包 / N 宫格 | n-grid（命中才 HIGH，否则 LOW） | 条件 |
| 海报 / 标题排版 / 中文字 | movie-poster / typography（海报品类 HIGH，否则 LOW） | 条件 |
| 无触发信号 / 跨品类 / 边角 | 任意 | LOW（不读） |

## 氛围词 floor（命中 → 视觉库强制抬到 MID）

用户话里出现这些**抽象氛围词**、但没具体光影触发词时，强制把 `references/visual/` 四件套（lighting/color/composition/materials）下限抬到 **MID**（至少进 Top-5 竞争）——防"抽象需求 → 没具体触发词 → 漏读视觉参数 → 落地成文学比喻翻车"（直接服务可视化参数化铁律）：

> **氛围 / 质感 / 电影感 / 高级 / 高级感 / 大片感 / 调性 / 味道 / 情绪 / 格调 / 故事感 / 高级氛围**

（可编辑：增删上面这行词即改 floor 黑名单。）

## 上限

Top-N 默认 = **5**。改这个数即改 Top-5 上限。
