# 短剧提示词生产契约 v1

> 适用于 drama-gen、drama-oneshot、storyboard-designer。写 storyboard 前必须完整读取本文件。
> 最终图片/视频提示词只能由 engine/build-drama-prompts.mjs 编译；禁止把聊天模型临时写的几句 promptEn 直接交给付费模型。

## 1. 不可变来源与版本

- 用户提供或确认后的剧本是唯一事实源。不得静默增删情节、改写台词、调换场景顺序。
- 只允许为模型适配做技术拆分：把内容拆成 4–15 秒镜头，并补齐可见动作、镜头、光影、声音和连续性字段。
- storyboard 顶层固定写：
  - schemaVersion = shotfun.drama-storyboard.v1
  - shotContractVersion = shotfun.drama-shot-contract.v1
  - assetContractVersion = shotfun.drama-asset-contract.v1
- 旧 promptEn 字段禁止出现。最终 prompt 由确定性编译器落到 分镜/提示词/版本/<hash>/，源 storyboard 变化会产生新版本，不覆盖旧版本。

## 2. 资产不是一两句描述

每个资产共通必填：

- id：稳定 ID，仅字母/数字/下划线/中横线/中文。
- type：character / scene / prop。
- name：用户可读名称。
- sourceEvidenceZh：至少 1 条剧本原文/场次证据，先有证据再做视觉推导。
- purposeZh：它服务哪些镜头、锁定什么连续性。
- creativeDirectionEn：保留创作设定，不压缩、不改写成模板套话。
- design：按类型填写所有字段。
- negativeConstraintsEn：至少 3 条本资产专属错误规避。

### character.design 必填

- ageAndBackground：年龄、国家/地区、阶层/职业/生活背景。
- bodyAndFace：身高体型、脸型、骨相、五官和可识别不对称。
- skinAndHair：真实皮肤、毛孔/皱纹/疲态、发色长度与结构。
- wardrobe：时代正确的服装、材质、剪裁、颜色、鞋。
- lifeTraces：劳动、生活、磨损、污渍、伤痕等可见痕迹。
- expressionAndPose：中性闭嘴、标准站姿、手臂自然下垂。
- composition：16:9 横向四栏；头像、正面全身、90度侧面全身、背面全身。
- lightingAndBackground：均匀中性光、纯净中灰背景。
- continuityLocks：明确跨格/跨镜不可变化的脸、体型、发型、服装和鞋。

角色资产只写角色本体，不加场景、动作、道具或多人互动。

### scene.design 必填

- placeEraRegion
- spatialLayout
- architectureAndMaterials
- lighting
- weatherAndAtmosphere
- livedInDetails
- composition
- continuityLocks

场景必须是 1:1 的 2x2 四角度空场参考板：建立全景、主入口、固定特征、反向视角。四格空间、陈设、主光方向一致；禁止人物、动物、身体部位。

### prop.design 必填

- objectEraFunction
- materialColorShape
- sizeAndMechanics
- wearAndUseTraces
- contentDetails
- composition
- lighting
- continuityLocks

道具必须是 1:1 独立白底物体：写清尺寸、形状、材料、颜色、部件、磨损、内容细节。禁止手、人物、桌面、房间、使用动作和商品广告布光。

## 3. 每个 4–15 秒镜头的完整骨架

每个 shot 必填：

- id、contractVersion、durationSec、assets、characterCount。
- sourceScriptRefs：至少 1 条剧本原文、场次或已确认节拍证据。
- visualZh：供用户验收的中文画面说明。
- storyBeatEn：本镜新增的剧情信息，不能只有氛围。
- startStateEn / endStateEn：动作前后真实状态。
- continuityInEn / continuityOutEn：人物位置、朝向、手持物、光向、出入画。
- actionBeats：连续覆盖 0 到 durationSec；每 5 秒至少一个自然动作窗口。
- performance：目标、情绪起点/变化、手势节奏、反应时机。
- blocking：站位、空间关系、视线、接触和道具。
- camera：景别、构图、机位、镜头/景深、唯一主运镜、运镜终点、焦点变化。
- lighting：光源方向、色温、对比阴影、空气、环境动态。
- audio：台词模式、逐字台词与口型、环境声、拟音、音效、音乐策略。
- transition：入镜、出镜、下一镜连续性交接。
- negativeConstraintsEn：至少 5 条镜头专属错误规避。

### actionBeats 每块必填

- startSec / endSec：连续的节奏窗口；不是要求模型逐帧卡秒。
- subject
- action
- bodyMechanics：重心、受力、脚步和身体先后顺序。
- hands：左右手分别做什么。
- gaze：视线目标和改变时机。
- breathMouth：呼吸、嘴部、开口前后状态。
- interaction：人与物/人与人的接触关系。
- visibleResult：动作带来的可见结果和结束状态。

15 秒通常写 3 个动作窗口，10 秒写 2 个，4–5 秒写 1 个。窗口必须从 0 连续覆盖到结尾；不要逐帧堆指令，也不能只写一句动作概述。

开头第一帧立即存在呼吸、视线、重心、手部或环境微动。禁止“保持静止”“几乎不动”“先静止 1–3 秒”等会生成静态图片感的写法。

### performance 必填

- objective
- emotionStart
- emotionShift
- gestureRhythm
- reactionTiming

情绪必须转成可见表演，例如目光避让、肩膀下沉、手指收紧、吸气停顿；不能只写“悲伤、震惊、压抑”。

### camera 必填

- shotSize
- composition
- heightAndAngle
- lensAndDepth
- movement
- endpoint
- focusBehavior

每个镜头只设一种主运镜。提示词顺序固定为：摄像机 → 主体动作 → 空间关系 → 光影动态 → 音频。

### audio 必填

- dialogueMode：silent / onscreen-lip-sync / offscreen / voiceover。
- dialogue：非 silent 时逐条填写 speaker、language、text、startSec、endSec、deliveryEn、mouthEn。
- ambienceEn
- foleyEn
- sfxEn
- musicEn

台词 text 必须逐字来自确认剧本，在最终提示词中恰好出现一次；不翻译、不润色、不重复。无台词者不得口型跟读。

## 4. storyboard.json 骨架

以下字段不得删减；内容必须根据本剧真实填写，不能照抄占位词：

```json
{
  "schemaVersion": "shotfun.drama-storyboard.v1",
  "shotContractVersion": "shotfun.drama-shot-contract.v1",
  "assetContractVersion": "shotfun.drama-asset-contract.v1",
  "meta": {
    "title": "剧名",
    "aspectRatio": "9:16",
    "style": "完整视觉风格",
    "realism": "真实感、镜头质感和物理规律",
    "language": "剧中语言",
    "locale": "目标市场",
    "videoModel": "界面确认的模型 ID"
  },
  "assets": [
    {
      "id": "char_x",
      "type": "character",
      "name": "角色名",
      "sourceEvidenceZh": ["剧本原文/场次证据"],
      "purposeZh": "用途与连续性目标",
      "creativeDirectionEn": "完整创作设定",
      "design": {
        "ageAndBackground": "...",
        "bodyAndFace": "...",
        "skinAndHair": "...",
        "wardrobe": "...",
        "lifeTraces": "...",
        "expressionAndPose": "...",
        "composition": "...",
        "lightingAndBackground": "...",
        "continuityLocks": "..."
      },
      "negativeConstraintsEn": ["...", "...", "..."]
    }
  ],
  "shots": [
    {
      "id": "shot_01",
      "contractVersion": "shotfun.drama-shot-contract.v1",
      "durationSec": 10,
      "assets": ["char_x", "scene_x", "prop_x"],
      "characterCount": 1,
      "sourceScriptRefs": ["剧本原文/场次证据"],
      "visualZh": "...",
      "storyBeatEn": "...",
      "startStateEn": "...",
      "endStateEn": "...",
      "continuityInEn": "...",
      "continuityOutEn": "...",
      "actionBeats": [
        {
          "startSec": 0,
          "endSec": 5,
          "subject": "...",
          "action": "...",
          "bodyMechanics": "...",
          "hands": "...",
          "gaze": "...",
          "breathMouth": "...",
          "interaction": "...",
          "visibleResult": "..."
        },
        {
          "startSec": 5,
          "endSec": 10,
          "subject": "...",
          "action": "...",
          "bodyMechanics": "...",
          "hands": "...",
          "gaze": "...",
          "breathMouth": "...",
          "interaction": "...",
          "visibleResult": "..."
        }
      ],
      "performance": {
        "objective": "...",
        "emotionStart": "...",
        "emotionShift": "...",
        "gestureRhythm": "...",
        "reactionTiming": "..."
      },
      "blocking": {
        "positions": "...",
        "spatialRelations": "...",
        "eyelines": "...",
        "contactAndProps": "..."
      },
      "camera": {
        "shotSize": "...",
        "composition": "...",
        "heightAndAngle": "...",
        "lensAndDepth": "...",
        "movement": "...",
        "endpoint": "...",
        "focusBehavior": "..."
      },
      "lighting": {
        "sourceAndDirection": "...",
        "colorTemperature": "...",
        "contrastAndShadows": "...",
        "atmosphere": "...",
        "environmentDynamics": "..."
      },
      "audio": {
        "dialogueMode": "onscreen-lip-sync",
        "dialogue": [
          {
            "speaker": "角色名",
            "language": "Mandarin Chinese",
            "text": "剧本逐字台词",
            "startSec": 6,
            "endSec": 9,
            "deliveryEn": "...",
            "mouthEn": "..."
          }
        ],
        "ambienceEn": "...",
        "foleyEn": "...",
        "sfxEn": "...",
        "musicEn": "..."
      },
      "transition": {
        "entry": "...",
        "exit": "...",
        "continuityHandoff": "..."
      },
      "negativeConstraintsEn": ["...", "...", "...", "...", "..."]
    }
  ]
}
```

## 5. 参考图与 @imageN

- shot.assets 顺序就是图片上传顺序。
- 第 1 张固定写 @image1，第 N 张写 @imageN。
- 最终提示词必须逐张写明 asset ID、类型和用途。
- 禁止 <<<image_N>>>、<image_N> 等旧锚点。
- 资产图缺失、重复 ID、引用不存在、模型参考图上限不足时，付费前硬拦；绝不跳过缺图后继续提交。

## 6. 编译、验收、生成

```text
node "{{ENGINE_DIR}}/build-drama-prompts.mjs" --dir "{{WORK_DIR}}" --model {{VIDEO_MODEL}}
node "{{ENGINE_DIR}}/validate-drama.mjs" --dir "{{WORK_DIR}}" --model {{VIDEO_MODEL}}
```

编译后：

- 图片提示词：分镜/提示词/版本/<版本>/资产/<资产id>.prompt.txt
- 视频提示词：分镜/提示词/版本/<版本>/视频/<shot-id>.prompt.txt
- 审计清单：分镜/提示词/prompt_manifest.json

视频生成只能运行 drama-generate.mjs；它会再次编译和校验，且只把 manifest 中带版本/哈希的 prompt 文件交给 gen-video。

## 7. 完稿自检

- 原剧本每句台词、动作结果、转折、场景顺序是否都覆盖且未改写？
- 每镜是否有欲望/阻碍/行动/结果中的真实信息增量？
- 删除角色名后仍可套用于任何故事的泛化镜头，判定失败。
- 相邻镜头只是换景别但剧情不推进，判定失败。
- 人物位置、朝向、视线、手持物、服装、场景几何和主光方向是否连续？
- 动作是否从首帧开始有生命迹象，并以可见结果收束？
- 台词是否恰好一次，silent 人物是否无口型？
- 图片提示词是否按角色/场景/道具使用专用模板？
