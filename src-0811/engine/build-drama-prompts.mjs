// 短剧确定性提示词编译器。
// storyboard.json 只保存可审计的结构化导演意图；最终付费 prompt 必须由本文件编译，禁止手写直交。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { atomicWriteJson } from "./lib/json-result.mjs";
import { assertId, projectPaths, relFromRoot } from "./lib/paths.mjs";
import { registryInfo, validateVideoRequest } from "./lib/task-registry.mjs";

export const DRAMA_STORYBOARD_SCHEMA_VERSION = "shotfun.drama-storyboard.v1";
export const DRAMA_SHOT_CONTRACT_VERSION = "shotfun.drama-shot-contract.v1";
export const DRAMA_ASSET_CONTRACT_VERSION = "shotfun.drama-asset-contract.v1";
export const DRAMA_PROMPT_CORE_VERSION = "shotfun.drama-prompt-core.v1";
export const DRAMA_PROMPT_MANIFEST_VERSION = "shotfun.drama-prompt-manifest.v1";

const ASPECTS = new Set(["9:16", "16:9", "1:1"]);
const ASSET_TYPES = new Set(["character", "scene", "prop"]);
const DIALOGUE_MODES = new Set(["silent", "onscreen-lip-sync", "offscreen", "voiceover"]);
const IMAGE_EXTS = [".png", ".jpg", ".jpeg", ".webp"];
const STATIC_POSE_RE = /\b(?:barely moves?|hardly moves?|completely still|hold(?:s|ing)? still|static pose)\b|几乎不动|保持静止|完全静止/i;

const CHARACTER_FIELDS = [
  "ageAndBackground", "bodyAndFace", "skinAndHair", "wardrobe", "lifeTraces",
  "expressionAndPose", "composition", "lightingAndBackground", "continuityLocks",
];
const SCENE_FIELDS = [
  "placeEraRegion", "spatialLayout", "architectureAndMaterials", "lighting",
  "weatherAndAtmosphere", "livedInDetails", "composition", "continuityLocks",
];
const PROP_FIELDS = [
  "objectEraFunction", "materialColorShape", "sizeAndMechanics", "wearAndUseTraces",
  "contentDetails", "composition", "lighting", "continuityLocks",
];

function text(value) { return value == null ? "" : String(value).trim(); }
function array(value) { return Array.isArray(value) ? value : []; }
function hash(value) { return createHash("sha256").update(value).digest("hex"); }
function formatSeconds(value) {
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
function addMissing(errors, object, fields, label) {
  for (const field of fields) if (text(object?.[field]).length < 8) errors.push(label + ": " + field + " 缺失或过于潦草");
}
function duplicateIds(items) {
  const seen = new Set(), dup = new Set();
  for (const item of items) {
    const id = text(item?.id);
    if (seen.has(id)) dup.add(id);
    seen.add(id);
  }
  return [...dup];
}

export function validateDramaStoryboard(storyboard, { model } = {}) {
  const errors = [], warnings = [];
  if (!storyboard || typeof storyboard !== "object" || Array.isArray(storyboard)) {
    return { ok: false, errors: ["storyboard.json 必须是对象"], warnings };
  }
  if (text(storyboard.schemaVersion) !== DRAMA_STORYBOARD_SCHEMA_VERSION) errors.push("schemaVersion 必须为 " + DRAMA_STORYBOARD_SCHEMA_VERSION);
  if (text(storyboard.shotContractVersion) !== DRAMA_SHOT_CONTRACT_VERSION) errors.push("shotContractVersion 必须为 " + DRAMA_SHOT_CONTRACT_VERSION);
  if (text(storyboard.assetContractVersion) !== DRAMA_ASSET_CONTRACT_VERSION) errors.push("assetContractVersion 必须为 " + DRAMA_ASSET_CONTRACT_VERSION);

  const meta = storyboard.meta || {};
  const aspect = text(meta.aspectRatio);
  if (!ASPECTS.has(aspect)) errors.push("meta.aspectRatio 只允许 9:16 / 16:9 / 1:1");
  for (const field of ["title", "style", "realism", "language", "locale"]) {
    if (text(meta[field]).length < 2) errors.push("meta." + field + " 缺失");
  }

  const assets = array(storyboard.assets);
  const shots = array(storyboard.shots);
  if (!shots.length) errors.push("shots 不能为空");
  for (const id of duplicateIds(assets)) errors.push("资产 id 重复: " + id);
  for (const id of duplicateIds(shots)) errors.push("镜头 id 重复: " + id);
  const assetById = new Map(assets.map((asset) => [text(asset?.id), asset]));

  for (let index = 0; index < assets.length; index += 1) {
    const asset = assets[index] || {};
    const label = "资产 " + (text(asset.id) || "#" + (index + 1));
    try { assertId(text(asset.id), "asset id"); } catch (error) { errors.push(label + ": " + error.message); }
    if (!ASSET_TYPES.has(text(asset.type))) errors.push(label + ": type 只允许 character / scene / prop");
    if (text(asset.name).length < 1) errors.push(label + ": name 缺失");
    if (array(asset.sourceEvidenceZh).length < 1 || array(asset.sourceEvidenceZh).some((item) => text(item).length < 4)) {
      errors.push(label + ": sourceEvidenceZh 至少需要 1 条有效剧本证据");
    }
    if (text(asset.purposeZh).length < 6) errors.push(label + ": purposeZh 必须说明用途和连续性目标");
    if (text(asset.creativeDirectionEn).length < 20) errors.push(label + ": creativeDirectionEn 过短，必须保留真实创作设定");
    if (text(asset.promptEn)) errors.push(label + ": 禁止旧式手写 promptEn；请改用 creativeDirectionEn + design 结构，由编译器生成最终提示词");
    const design = asset.design || {};
    if (asset.type === "character") addMissing(errors, design, CHARACTER_FIELDS, label + ".design");
    if (asset.type === "scene") addMissing(errors, design, SCENE_FIELDS, label + ".design");
    if (asset.type === "prop") addMissing(errors, design, PROP_FIELDS, label + ".design");
    if (array(asset.negativeConstraintsEn).length < 3 || array(asset.negativeConstraintsEn).some((item) => text(item).length < 4)) {
      errors.push(label + ": negativeConstraintsEn 至少需要 3 条有效约束");
    }
  }

  const sourceDialogue = new Map();
  for (let index = 0; index < shots.length; index += 1) {
    const shot = shots[index] || {};
    const id = text(shot.id) || "#" + (index + 1);
    const label = "镜头 " + id;
    try { assertId(text(shot.id), "shot id"); } catch (error) { errors.push(label + ": " + error.message); }
    if (text(shot.contractVersion) !== DRAMA_SHOT_CONTRACT_VERSION) errors.push(label + ": contractVersion 必须为 " + DRAMA_SHOT_CONTRACT_VERSION);
    if (text(shot.promptEn)) errors.push(label + ": 禁止旧式手写 promptEn；最终提示词只能由结构化字段编译");
    const duration = Number(shot.durationSec);
    if (!Number.isInteger(duration) || duration < 4 || duration > 15) errors.push(label + ": durationSec 必须是 4-15 的整数秒");
    if (text(shot.visualZh).length < 8) errors.push(label + ": visualZh 过短，无法供用户验收画面意图");
    if (array(shot.sourceScriptRefs).length < 1 || array(shot.sourceScriptRefs).some((item) => text(item).length < 4)) {
      errors.push(label + ": sourceScriptRefs 至少需要 1 条剧本原文/场次证据");
    }
    for (const field of ["storyBeatEn", "startStateEn", "endStateEn", "continuityInEn", "continuityOutEn"]) {
      if (text(shot[field]).length < 8) errors.push(label + ": " + field + " 缺失或过于潦草");
    }

    const refs = array(shot.assets).map(text).filter(Boolean);
    if (new Set(refs).size !== refs.length) errors.push(label + ": assets 有重复 id，会造成 @imageN 错位");
    for (const ref of refs) if (!assetById.has(ref)) errors.push(label + ": assets 引用了不存在的资产 " + ref);
    const namedCharacters = refs.filter((ref) => assetById.get(ref)?.type === "character");
    if (!Number.isInteger(Number(shot.characterCount)) || Number(shot.characterCount) !== namedCharacters.length) {
      errors.push(label + ": characterCount 必须等于本镜绑定的角色资产数 " + namedCharacters.length);
    }

    const beats = array(shot.actionBeats);
    const minBeats = Number.isFinite(duration) ? Math.max(1, Math.ceil(duration / 5)) : 1;
    if (beats.length < minBeats) errors.push(label + ": " + duration + " 秒至少需要 " + minBeats + " 个动作时间块，不能只写一句概述");
    let previousEnd = 0;
    for (let beatIndex = 0; beatIndex < beats.length; beatIndex += 1) {
      const beat = beats[beatIndex] || {};
      const beatLabel = label + " actionBeats[" + beatIndex + "]";
      const start = Number(beat.startSec), end = Number(beat.endSec);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) errors.push(beatLabel + ": startSec/endSec 非法");
      if (Math.abs(start - previousEnd) > 0.03) errors.push(beatLabel + ": 时间块不连续，应从 " + formatSeconds(previousEnd) + "s 开始");
      previousEnd = end;
      addMissing(errors, beat, ["subject", "action", "bodyMechanics", "hands", "gaze", "breathMouth", "interaction", "visibleResult"], beatLabel);
      if (STATIC_POSE_RE.test(Object.values(beat).map(text).join(" "))) errors.push(beatLabel + ": 含静止人物指令，会生成像图片一样不动的视频");
    }
    if (Number.isFinite(duration) && beats.length && Math.abs(previousEnd - duration) > 0.03) {
      errors.push(label + ": 动作时间块只覆盖到 " + formatSeconds(previousEnd) + "s，必须覆盖完整 " + duration + "s");
    }

    addMissing(errors, shot.performance, ["objective", "emotionStart", "emotionShift", "gestureRhythm", "reactionTiming"], label + ".performance");
    addMissing(errors, shot.blocking, ["positions", "spatialRelations", "eyelines", "contactAndProps"], label + ".blocking");
    addMissing(errors, shot.camera, ["shotSize", "composition", "heightAndAngle", "lensAndDepth", "movement", "endpoint", "focusBehavior"], label + ".camera");
    addMissing(errors, shot.lighting, ["sourceAndDirection", "colorTemperature", "contrastAndShadows", "atmosphere", "environmentDynamics"], label + ".lighting");
    addMissing(errors, shot.transition, ["entry", "exit", "continuityHandoff"], label + ".transition");

    const audio = shot.audio || {};
    const mode = text(audio.dialogueMode);
    if (!DIALOGUE_MODES.has(mode)) errors.push(label + ": audio.dialogueMode 非法");
    addMissing(errors, audio, ["ambienceEn", "foleyEn", "sfxEn", "musicEn"], label + ".audio");
    const dialogue = array(audio.dialogue);
    if (mode === "silent" && dialogue.length) errors.push(label + ": silent 模式不得包含 dialogue");
    if (mode !== "silent" && !dialogue.length) errors.push(label + ": 非 silent 模式必须有逐字 dialogue");
    const dialogueSeen = new Set();
    for (let lineIndex = 0; lineIndex < dialogue.length; lineIndex += 1) {
      const line = dialogue[lineIndex] || {};
      const lineLabel = label + " dialogue[" + lineIndex + "]";
      for (const field of ["speaker", "language", "text", "deliveryEn", "mouthEn"]) {
        if (text(line[field]).length < 2) errors.push(lineLabel + ": " + field + " 缺失");
      }
      const start = Number(line.startSec), end = Number(line.endSec);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > duration) errors.push(lineLabel + ": 台词时间范围非法");
      const key = text(line.speaker).toLowerCase() + "|" + text(line.text).replace(/\s+/g, "").toLowerCase();
      if (dialogueSeen.has(key)) errors.push(lineLabel + ": 同一镜头同一句台词重复");
      dialogueSeen.add(key);
      const firstShot = sourceDialogue.get(key);
      if (firstShot && firstShot !== id) warnings.push("台词疑似跨镜重复: " + id + " 与 " + firstShot + " 都有「" + text(line.text).slice(0, 30) + "」");
      else sourceDialogue.set(key, id);
    }
    if (array(shot.negativeConstraintsEn).length < 5) errors.push(label + ": negativeConstraintsEn 至少需要 5 条镜头专属约束");
  }

  const selectedModel = text(model) || text(meta.videoModel);
  const selectedModelInfo = registryInfo(selectedModel);
  const maxImages = selectedModelInfo?.caps?.refImages;
  if (Number.isFinite(maxImages)) {
    for (const shot of shots) {
      if (array(shot.assets).length > maxImages) errors.push("镜头 " + text(shot.id) + ": 参考图 " + shot.assets.length + " 张，超过模型 " + selectedModel + " 上限 " + maxImages);
    }
  }
  if (selectedModelInfo?.kind === "video") {
    for (const shot of shots) {
      const capability = validateVideoRequest(selectedModel, {
        seconds: Number(shot.durationSec),
        refImages: array(shot.assets).length,
      });
      for (const error of capability.errors) errors.push("镜头 " + text(shot.id) + ": 模型 " + selectedModel + " 不兼容：" + error);
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}

function assetFields(asset) {
  if (asset.type === "character") return CHARACTER_FIELDS;
  if (asset.type === "scene") return SCENE_FIELDS;
  return PROP_FIELDS;
}
function assetTypeDirection(type) {
  if (type === "character") return "Create one horizontal four-panel character continuity board: head-and-shoulders identity close-up, exact front full body, exact 90-degree side full body, exact back full body. Same neutral face, identity, body, hairstyle, wardrobe and shoes in every panel; arms relaxed at the sides; no props or scene.";
  if (type === "scene") return "Create one 2x2 four-angle location continuity board: wide establishing view, main-entry view, important fixed-feature view and reverse view. Preserve identical geography, entrances, exits, fixed objects, materials, light direction and color across all panels; absolutely no people or animals.";
  return "Create one isolated close-up prop continuity reference on a clean white background, showing usable geometry, scale, materials, moving/functional parts and real wear; no hand, person, room, table or commercial product-ad styling.";
}
function assetAspect(type) {
  return type === "character" ? "16:9 horizontal" : "1:1 square";
}
function assetTypeNegative(type) {
  if (type === "character") return "no plastic skin, no beauty retouching, no fashion-model pose, no inconsistent face, no extra fingers, no cropped feet";
  if (type === "scene") return "no fantasy architecture, no impossible layout, no spotless render, no tourist postcard, no unexplained people";
  return "no brand-new showroom look, no glossy advertisement, no wrong-era design, no distorted geometry, no unreadable invented text";
}
function buildAssetPrompt(asset, storyboard) {
  const meta = storyboard.meta;
  const design = asset.design;
  const lines = [
    "Prompt-Core-Version: " + DRAMA_PROMPT_CORE_VERSION,
    "Asset-Contract-Version: " + DRAMA_ASSET_CONTRACT_VERSION,
    "Asset-ID: " + asset.id,
    "Asset-Type: " + asset.type,
    "Aspect ratio: " + assetAspect(asset.type) + ". Still-image reference for later video continuity.",
    "Project visual direction: " + meta.style + ". " + meta.realism + ".",
    "Creative direction: " + text(asset.creativeDirectionEn),
    "Production purpose: " + text(asset.purposeZh),
    "Type-specific production rule: " + assetTypeDirection(asset.type),
    "Design specification:",
    ...assetFields(asset).map((field) => field + ": " + text(design[field]) + "."),
    "Continuity requirement: this asset must remain visually identical whenever its ID is referenced; do not improvise identity, costume, layout, materials, scale, era or condition.",
    "Negative constraints:",
    assetTypeNegative(asset.type) + ".",
    ...array(asset.negativeConstraintsEn).map((item) => text(item).replace(/[.\s]+$/, "") + "."),
    "No subtitles, no captions, no logos, no watermarks, no decorative text, no AI-generated look.",
  ];
  return lines.join("\n");
}

function buildReferenceBindings(shot, assetById) {
  if (!shot.assets.length) return ["No image reference is bound; this is an intentional environment/insert shot."];
  return shot.assets.map((assetId, index) => {
    const asset = assetById.get(assetId);
    return "@image" + (index + 1) + " = " + assetId + " (" + asset.type + ", " + asset.name + "). Use only this image for that identity/design; never swap marker roles.";
  });
}
function buildBeatLine(beat) {
  return formatSeconds(beat.startSec) + "-" + formatSeconds(beat.endSec) + "s: Subject=" + text(beat.subject) +
    "; Action=" + text(beat.action) +
    "; Body mechanics and weight=" + text(beat.bodyMechanics) +
    "; Hands=" + text(beat.hands) +
    "; Gaze=" + text(beat.gaze) +
    "; Breath/mouth=" + text(beat.breathMouth) +
    "; Contact/interaction=" + text(beat.interaction) +
    "; Visible consequence/end state=" + text(beat.visibleResult) + ".";
}
function buildDialogueLines(audio) {
  if (audio.dialogueMode === "silent") return ["Dialogue mode: silent. No one speaks and no mouth performs speech; use only specified physical and environmental sound."];
  return [
    "Dialogue mode: " + audio.dialogueMode + ". Generate each line exactly once, verbatim, in its specified time range. Do not paraphrase, translate, add or repeat words. Silent listeners do not lip-sync.",
    ...audio.dialogue.map((line) => formatSeconds(line.startSec) + "-" + formatSeconds(line.endSec) + "s: " + text(line.speaker) + " says exactly once in " + text(line.language) + ": {" + text(line.text) + "} Delivery=" + text(line.deliveryEn) + "; Mouth/lip-sync=" + text(line.mouthEn) + "."),
  ];
}
function buildShotPrompt(shot, storyboard, assetById) {
  const meta = storyboard.meta;
  const p = shot.performance, b = shot.blocking, c = shot.camera, l = shot.lighting, a = shot.audio, t = shot.transition;
  const characterNames = shot.assets.map((id) => assetById.get(id)).filter((asset) => asset?.type === "character").map((asset) => asset.name);
  const lines = [
    "Prompt-Core-Version: " + DRAMA_PROMPT_CORE_VERSION,
    "Shot-Contract-Version: " + DRAMA_SHOT_CONTRACT_VERSION,
    "Shot-ID: " + shot.id,
    "Generation specification:",
    "Seedance 2.0 reference-to-video; " + meta.aspectRatio + "; duration " + shot.durationSec + " seconds; language " + meta.language + "; locale " + meta.locale + ".",
    "Visual style: " + meta.style + ". Realism: " + meta.realism + ".",
    "Reference bindings:",
    ...buildReferenceBindings(shot, assetById),
    "Dramatic objective and continuity:",
    "Story beat: " + shot.storyBeatEn + ". Start state: " + shot.startStateEn + ". End state: " + shot.endStateEn + ".",
    "Continuity in: " + shot.continuityInEn + ". Continuity out: " + shot.continuityOutEn + ".",
    "Foreground character count: exactly " + shot.characterCount + " named character(s)" + (characterNames.length ? " (" + characterNames.join(", ") + ")" : "") + "; do not add, duplicate, merge or replace foreground characters.",
    "Camera plan:",
    "Use one primary camera move only. Shot size=" + c.shotSize + "; Composition=" + c.composition + "; Height/angle=" + c.heightAndAngle + "; Lens/depth=" + c.lensAndDepth + "; Movement=" + c.movement + "; Camera endpoint=" + c.endpoint + "; Focus behavior=" + c.focusBehavior + ".",
    "Timed motion execution:",
    "The time ranges are editorial pacing windows, not frame-accurate commands. Preserve their order, begin visible micro-movement immediately, and let each physical action complete naturally inside its window.",
    ...shot.actionBeats.map(buildBeatLine),
    "Performance direction:",
    "Objective=" + p.objective + "; Emotion start=" + p.emotionStart + "; Emotion shift=" + p.emotionShift + "; Gesture rhythm=" + p.gestureRhythm + "; Reaction timing=" + p.reactionTiming + ".",
    "Blocking and spatial continuity:",
    "Positions=" + b.positions + "; Spatial relations=" + b.spatialRelations + "; Eyelines=" + b.eyelines + "; Contact and props=" + b.contactAndProps + ".",
    "Lighting, environment and physical dynamics:",
    "Source/direction=" + l.sourceAndDirection + "; Color temperature=" + l.colorTemperature + "; Contrast/shadows=" + l.contrastAndShadows + "; Atmosphere=" + l.atmosphere + "; Environment dynamics=" + l.environmentDynamics + ".",
    "Dialogue, lip-sync and sound:",
    ...buildDialogueLines(a),
    "Ambience=<" + a.ambienceEn + ">; Foley=<" + a.foleyEn + ">; SFX=<" + a.sfxEn + ">; Music=" + a.musicEn + ".",
    "Transition and continuity handoff:",
    "Entry=" + t.entry + "; Exit=" + t.exit + "; Handoff=" + t.continuityHandoff + ".",
    "Negative constraints:",
    ...shot.negativeConstraintsEn.map((item) => text(item).replace(/[.\s]+$/, "") + "."),
    "No frozen opening pose, no static-photo motion, no idle first seconds, no missing micro-movements. No subtitles, captions, title cards, floating text, logos or watermarks. No wrong dialogue, duplicate dialogue, extra characters, identity drift, face morphing, extra fingers, broken contact, teleporting props, impossible body physics, random camera movement, discontinuous lighting or AI-generated look.",
  ];
  return lines.join("\n");
}

export function resolveDramaAssetImage(root, asset) {
  const pp = projectPaths(root);
  const folders = [pp.resultAssets, pp.assetDir(asset.type)];
  for (const folder of folders) {
    for (const extension of IMAGE_EXTS) {
      const candidate = join(folder, asset.id + extension);
      if (existsSync(candidate)) return candidate;
    }
  }
  return join(pp.resultAssets, asset.id + ".png");
}

export function buildDramaPrompts({ root, model } = {}) {
  if (!root) throw new Error("buildDramaPrompts 缺 root");
  const pp = projectPaths(root);
  const storyboardPath = join(pp.storyboard, "storyboard.json");
  if (!existsSync(storyboardPath)) throw new Error("缺 storyboard.json: " + storyboardPath);
  const raw = readFileSync(storyboardPath, "utf8");
  const storyboard = JSON.parse(raw);
  const validation = validateDramaStoryboard(storyboard, { model });
  if (!validation.ok) throw new Error("短剧提示词输入契约不通过:\n- " + validation.errors.join("\n- "));

  const storyboardSha256 = hash(raw);
  const versionId = "v1-" + storyboardSha256.slice(0, 12);
  const assetDir = pp.dramaAssetPromptDir(versionId);
  const videoDir = pp.dramaVideoPromptDir(versionId);
  mkdirSync(assetDir, { recursive: true });
  mkdirSync(videoDir, { recursive: true });
  const assetById = new Map(storyboard.assets.map((asset) => [asset.id, asset]));
  const assetEntries = [];
  const shotEntries = [];

  for (const asset of storyboard.assets) {
    const prompt = buildAssetPrompt(asset, storyboard).trim() + "\n";
    const promptPath = join(assetDir, asset.id + ".prompt.txt");
    writeFileSync(promptPath, prompt, "utf8");
    assetEntries.push({
      id: asset.id, type: asset.type, name: asset.name,
      promptFile: relFromRoot(root, promptPath), promptSha256: hash(prompt),
      sourceEvidenceSha256: hash(JSON.stringify(asset.sourceEvidenceZh)),
    });
  }
  for (const shot of storyboard.shots) {
    const prompt = buildShotPrompt(shot, storyboard, assetById).trim() + "\n";
    const promptPath = join(videoDir, shot.id + ".prompt.txt");
    writeFileSync(promptPath, prompt, "utf8");
    shotEntries.push({
      id: shot.id, durationSec: shot.durationSec,
      promptFile: relFromRoot(root, promptPath), promptSha256: hash(prompt),
      sourceScriptRefsSha256: hash(JSON.stringify(shot.sourceScriptRefs)),
      dialogueSha256: hash(JSON.stringify(shot.audio.dialogue)),
      assets: shot.assets.map((assetId, index) => {
        const asset = assetById.get(assetId);
        return {
          assetId, type: asset.type, marker: "@image" + (index + 1),
          imagePath: relFromRoot(root, resolveDramaAssetImage(root, asset)),
        };
      }),
    });
  }

  const manifest = {
    schemaVersion: DRAMA_PROMPT_MANIFEST_VERSION,
    promptCoreVersion: DRAMA_PROMPT_CORE_VERSION,
    shotContractVersion: DRAMA_SHOT_CONTRACT_VERSION,
    assetContractVersion: DRAMA_ASSET_CONTRACT_VERSION,
    storyboardSchemaVersion: DRAMA_STORYBOARD_SCHEMA_VERSION,
    storyboardPath: relFromRoot(root, storyboardPath),
    storyboardSha256,
    versionId,
    versionDir: relFromRoot(root, pp.dramaPromptVersionDir(versionId)),
    model: text(model) || text(storyboard.meta.videoModel),
    aspectRatio: storyboard.meta.aspectRatio,
    assets: assetEntries,
    shots: shotEntries,
  };
  mkdirSync(dirname(pp.dramaPromptManifest), { recursive: true });
  atomicWriteJson(pp.dramaPromptManifest, manifest);
  return { storyboard, storyboardPath, manifest, manifestPath: pp.dramaPromptManifest, validation };
}

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  try {
    const result = buildDramaPrompts({ root: arg("dir", process.env.SHOTFUN_WORK_DIR), model: arg("model", "") });
    console.log("✅ 短剧提示词已编译: " + result.manifestPath);
    console.log("   版本: " + result.manifest.versionId + "，资产 " + result.manifest.assets.length + " 个，镜头 " + result.manifest.shots.length + " 个");
    for (const warning of result.validation.warnings) console.warn("⚠ " + warning);
  } catch (error) {
    console.error("[build-drama-prompts] " + (error?.message || error));
    process.exit(1);
  }
}
