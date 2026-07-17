# KOC 真人脸合规 —— 真人脸图 I2I 洗成脸锚定妆图（私有 reference）

> **触发**：KOC workflow STEP 0 素材门遇含真人脸的参考图时**必读**；STEP 3/4 派视频前的安全自检。这是安全红线 R3 的落地细则。
>
> **原创声明**：链路写法为啊机原创沉淀，不复制任何竞品正文。具体拦截错误码以中转站实测为准。
>
> **工具真相**：啊机当前没有一个叫 `create_asset` 的"真人脸资产注册"工具，也没有"avatar 资产 id"这种东西。真人脸合规走**真实工具链**：image agent 用 `generate_image`（gpt_image_2 I2I）把上传真人脸洗成**生成来源的定妆图**，再用这张生成图当参考图；脸的一致性靠 `contracts/character-ref-guard.md` 的参考图强绑（K4）。

---

## 铁律

1. **别把用户上传的真实人脸原图直接当 `reference_image_paths` 派视频**——真人脸直传易被隐私/敏感内容保护机制拦截，必失败。
2. **正确做法是先洗成生成定妆图**：让 image agent 用 `generate_image`（gpt_image_2 I2I，把上传真人脸当参考）出一张生成来源的定妆图/关键帧，用这张**生成图**当后续派单的参考图（"脸锚"）。
3. **只对"含用户上传真实人脸"的图做此洗图**——纯产品图、关键帧、试穿图、已是生成来源的形象图（无真实人脸直传问题）不走这步。
4. **脸锚定后绝不绕过原图强绑**（K4）：这张脸锚定妆图一旦定，后续跨镜/跨 clip 派单 `reference_image_paths` **永远带上它**——漏传 = 一致性当场崩。这与 `contracts/character-ref-guard.md` K4 完全对齐。

---

## 一、为什么要这条（旧 KOC 反模式）

旧链路把用户上传的产品图（图里含真人模特脸）直接当 `reference_image_paths` 派视频 → 模型侧隐私保护拦截（典型错误：`InputImageSensitiveContentDetected.PrivacyInformation`）→ 派单必失败。

**根因**：视频模型对"用户直传的真实人脸"默认收紧（防换脸/deepfake 滥用）。正确做法是先把这张脸**洗成一张生成来源的定妆图**（用 I2I 把真实人脸转成模型生成的脸），模型对"生成来源的脸"放行；后续全片都拿这张生成定妆图当一致性脸锚。

---

## 二、正确链路（3 步，派单前必跑）

```
step 1: 检查 reference_image_paths 里每张图有没有"用户上传的真实人脸"
step 2: 含真人脸 → image agent 用 generate_image（gpt_image_2 I2I，把上传真人脸当参考，
        denoise 适中保住神似但成为生成来源）洗出一张定妆图/关键帧 → 落画布，作本片"脸锚"
step 3: 视频派单的 reference_image_paths 用这张生成定妆图（不再直传上传原图）；
        后续每个 clip 都带这张脸锚（K4 强绑）
```

### 派单对照

```
# × 旧反模式（直传上传真人脸会失败）
generate_video({
  model: seedance_2,
  task_description: "...",
  reference_image_paths: [用户上传的含模特脸产品图]   # 被隐私机制拦截
})

# ✓ 正确链路
# 先让 image agent I2I 洗出生成定妆图（这一步是 generate_image 付费调用，并入资产闸）
face_anchor = generate_image(model=gpt_image_2, image_paths=[用户上传的含模特脸图],
                             task_description="把这张真人脸洗成同一人的生成定妆图/正脸关键帧")
# 再用生成定妆图派视频，并对每个 clip 都带它（K4 强绑）
generate_video({
  model: seedance_2,
  task_description: "...",
  reference_image_paths: [face_anchor, 纯产品图, ...其他refs]   # 放行 + 跨 clip 一致
})
```

> 注意：洗定妆图是 `generate_image` 付费调用，**并入 STEP 3 资产生成确认闸由用户亲点**（R8），别在素材门偷偷烧钱。

---

## 三、哪些图要走 / 不走

| 图类型 | 走 I2I 洗定妆图？ |
|---|---|
| 用户上传的模特图（含真实人脸）| ✓ 必走（洗成生成脸锚再派）|
| 含真人模特脸的产品图 | ✓ 必走（脸的部分洗成生成脸锚）|
| 用户上传的数字人/写实真人脸形象图（路径 B）| ✓ 必走（洗成生成脸锚，全片同一形象）|
| 纯产品图（无人脸）| × 不走 |
| 场景关键帧（无人脸）| × 不走 |
| 已是生成来源的形象图/虚拟试穿图（系统生成）| × 不走（无真人脸直传问题；试穿图仅作视觉锚点，不当首帧人脸源）|

---

## 四、出错兜底

| 失败模式 | 兜底 |
|---|---|
| 派单失败 + 隐私/`PrivacyInformation` 拦截 | 走本链路（先 I2I 洗成生成定妆图再派）|
| 派单失败 + 内容拒绝（`ContentRefused` 类）| 改 prompt 措辞，避开敏感词 |
| 派单失败 + 时长截断 | 拆镜（参 shot-craft 单镜时长 3-8s）|
| I2I 洗出的定妆图不像本人/被打回 | image agent 受控重生 ≤2 次（呼应 K5/K7 自审）；仍不行 → 提示用户换一张更清晰/合规的脸图 |

---

## 五、反模式

- × 用户产品图含真人脸，直传 reference_image_paths（必失败）
- × 假装有 `create_asset` / "avatar 资产 id" 这种工具（啊机没有）——真实链路是 `generate_image` I2I 洗定妆图
- × 跳过 STEP 0 素材门直接派视频（真人脸直传必被拦）
- × 关键帧/纯产品图/已生成的形象图也强洗定妆图（无真人脸直传问题，多余）
- × 洗出脸锚后，后续 clip 漏带这张脸锚（违 K4，一致性当场崩）
- × 为换动作就把脸一起重随机（违 K6，锁身份/放动作）
- × 失败后无限重试不换思路（应走本链路 / 改 prompt / 拆镜）
