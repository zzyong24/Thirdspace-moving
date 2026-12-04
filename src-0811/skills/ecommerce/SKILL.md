---
name: ecommerce
description: 媒措Moving电商短视频生产内核。用于从1–9张商品图分析证据、确认卖点和合规边界、推荐Seedance创意模板、生成完整英文视频提示词、批量生成和针对成片改稿。
---

# 媒措Moving电商视频生产内核

先阅读 `{{SKILLS_DIR}}/_shared/xiaofan-runtime-adapter.md` 和 `references/author-workflow.md`。选择模板前读 `references/seedance-template-taxonomy.md`；写最终提示词前读 `references/prompt-generation-rules.md`；提交视频前读 `references/xiaofan-video-generation-rules.md`；修改成片前读 `references/video-revision-rules.md`。

## 固定流程

1. 检查1–9张商品图，区分可见事实、合理推断、用户提供和禁止使用的卖点。
2. 基于商品图可见证据自动选定一个主卖点，记录2–4个备选；只有证据冲突或涉及无法验证的承诺时才询问用户。
3. 自动选定一个主创意并给出最多两个备选；时长、比例和数量采用发布场景的专业默认，用户已有要求时服从用户要求。
4. 按作者规则写可拍摄、带时间节拍的完整英文 Seedance 提示词；默认首1–2秒强钩子、真实UGC、自然微动作和口语对白，不生成屏幕字幕/价格标签/漂浮文字。
5. 质量、模型、价格和余额检查通过后，用一份合并方案请求一次付费确认；确认后每条提示词提交一个视频任务，原商品图按顺序作为参考，批量任务并发、可续取并自动推进到成片。
6. 返回成功视频、任务状态和对应提示词；部分失败时先保留成功项。

作者自带 Python helper 仍使用旧网络服务，已归档为原实现参考，禁止直接执行。实际生成使用媒措Moving `ecommerce-generate.mjs`、`gen-video.mjs` 和中转站实时可用模型。

零付费预检：`node "{{ENGINE_DIR}}/ecommerce-generate.mjs" --dir "{{WORK_DIR}}"`。只有用户确认最终数量、时长、比例、模型和报价后，才在同一命令追加 `--confirm`；需要自动拼成片时再追加 `--assemble`。

不得发明图片中看不到的材质、认证、医学效果、量化性能和品牌承诺。任何付费生成都必须在卖点、创意、数量、时长和比例确认后进行。
