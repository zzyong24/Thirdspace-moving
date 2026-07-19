# 参考图锚点绑定约定

> 所有短剧编排技能必须遵守。完整 storyboard 结构见 `drama-prompt-contract.md`。

## 1. 唯一顺序

- `storyboard.assets[]` 声明全剧资产，每个资产使用稳定 id。
- `shot.assets[]` 只列本镜真正出现或必须锁定的角色、场景、道具。
- 顺序固定为：角色（按出场/重要度）→ 场景 → 道具。
- `shot.assets = ["char_A", "char_B", "scene_X"]` 就代表上传顺序也是角色 A、角色 B、场景 X。
- 不得重复 id，不得引用不存在的资产。

## 2. 一个资产 id 对应一张已验收设定图

设定图文件名必须使用资产 id：

```text
{{WORK_DIR}}/生成图/<资产id>.png
```

编译器也兼容 `生成图/角色`、`生成图/场景`、`生成图/道具` 子目录，以及 png/jpg/jpeg/webp。

## 3. 第 N 张图片固定对应 @imageN

| 图片数组位置 | 提示词标记 | 示例 |
|---|---|---|
| 第 1 张 | `@image1` | char_A（林小满） |
| 第 2 张 | `@image2` | char_B（陆沉） |
| 第 3 张 | `@image3` | scene_X（咖啡馆） |

最终提示词必须显式声明：

```text
@image1 = char_A (character, 林小满). Use only this image for her identity.
@image2 = char_B (character, 陆沉). Use only this image for his identity.
@image3 = scene_X (scene, 咖啡馆). Use only this image for location geometry.
Never swap marker roles.
```

`<<<image_N>>>`、`<image_N>` 是旧锚点，全部禁止。

## 4. 付费前硬拦

`build-drama-prompts.mjs` 把 asset id、`@imageN`、文件路径和提示词哈希固化到 `分镜/提示词/prompt_manifest.json`。

`drama-generate.mjs` 真正提交前逐项检查：

- shot.assets 顺序与 manifest 完全一致；
- 每张图存在；
- 每个 `@imageN` 都在提示词中绑定；
- 没有越界编号；
- 参考图数量不超过所选模型能力；
- 最终 prompt 版本和哈希未被手改。

缺一张图就拒绝提交，绝不“提醒后跳过”，因为跳过会让后面所有 `@imageN` 错位。

## 5. 首尾帧不占普通图片编号

`--first-image` / `--last-image` 使用专用字段，不进入普通 images 数组，所以不占 `@imageN`。

- 使用 `--first-image` 时，`@image1` 仍指 `--images` 的第一张。
- 若确实要让上一镜末帧成为 `@image1`，必须把它作为普通 `--images` 第一项，并同步调整后续全部编号。
- 短剧默认优先用 storyboard 的 start/end state 与 continuity handoff 接镜；只有连续性极强且模型/任务明确支持时才额外传上一镜视频或首帧。

## 6. 只走编译后的文件

```text
node "{{ENGINE_DIR}}/build-drama-prompts.mjs" --dir "{{WORK_DIR}}" --model {{VIDEO_MODEL}}
node "{{ENGINE_DIR}}/validate-drama.mjs" --dir "{{WORK_DIR}}" --model {{VIDEO_MODEL}} --require-assets
node "{{ENGINE_DIR}}/drama-generate.mjs" --dir "{{WORK_DIR}}" --model {{VIDEO_MODEL}} --assemble
```

禁止手动把 storyboard 中的临时文字作为 `--prompt` 提交。视频生成只能读取 manifest 指向的版本化 prompt 文件。
