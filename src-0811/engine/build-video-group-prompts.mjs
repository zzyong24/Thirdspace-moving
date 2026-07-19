// 组视频提示词构建器(能力 P0 #27)。忠实移植 ShotFun drama-gen/scripts/build-video-group-prompts.mjs
// 的【核心组装逻辑】,只换工具标签 / 目录到本引擎约定,业务规则逐字照搬(不搬具体剧硬编码 / us-story)。
//
// 干的事:把「分组(generation_units)」的每一段(unit)+「分镜(target_shots)」组装成一份
//   可提交给视频模型的组提示词——
//     · 参考媒体绑定:图片 / 参考视频 / 音频,上限从 task-registry 当前视频模型的
//       caps.refImages / refVideos / refAudio 读(默认 9 图 / 3 视频 / 3 音频);
//     · 仅 Class B（或明确批准且要求视频的 Class D）注入源片动作参考 @video1；A/C 不传原片视频；
//     · 旁白声线(@audioN 旁白说话声音,只参考音色不重复台词);
//     · 目标本地化 + 连续性 + 完整动作/表演/镜头/音频执行脚本 + 固定负向约束;
//     · Seedance 原生 @imageN / @videoN / @audioN 标记(rebuild 参考锚点约定,见 skills/_shared/reference-anchors.md)。
//
// ─── 与 SF 源的适配差异(只换标签 / 目录,不改规则) ─────────────────────────────────
//   · 输入源:SF 是「视频分组方案 + 分镜(名字驱动)」;rebuild 是「generation_units(assets 是资产 id)
//     + target_shots + asset_registry(id→类型/名字)」。因此图片参考严格按 unit.assets 顺序发射
//     (位置 i ↔ @image{i}),对齐 validate-redraw 的绑定契约,不再走 SF 的 asset 文件名匹配。
//   · 参考媒体上限:SF 是常量 9/3/3;这里从 task-registry 当前模型 caps 读(拿不到才回落 9/3/3)。
//   · 音色账本:SF 读 资产/角色/音色/character_voice_mapping.json;rebuild 读
//     生成图/角色/character_voice_mapping.json(gen-character-refs.mjs 产出,同形状,keyed by 角色名)。
//   · 参考标记:SF 用「图1/视频1/音频1」中文 token;rebuild 统一成 @imageN/@videoN/@audioN。
//   · SF 遇缺分镜 throw 整集挂;这里按 unit 收集失败继续产出其余段(如实上报 failures)。
//   · SF 对「分镜声明换装但没图 / 旁白缺音」是硬 throw;rebuild 无该强制store,软化为 warning(不发明硬闸)。
//   · 输出:照抄 SF 的「一个 JSON,键=组 id,值={prompt, reference_asset_infos, updated_at}」;
//     落到 episodePaths 的提示词目录 video_group_prompts.json，并把确定性编译结果写入
//     final/*.prompt.txt；付费请求只允许读取这些带版本标记的审计文件。
//
// 用法:
//   node build-video-group-prompts.mjs --dir "<WORK_DIR>" --episode EP01 [--model seedance_2_720p] [--out <路径.json>]
//   node build-video-group-prompts.mjs --self-test [--tmp <临时目录·禁C盘>]
// 环境:SHOTFUN_WORK_DIR(--dir 缺省时的工程根)。纯本地零网络。

import { existsSync, readFileSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname, basename, extname, isAbsolute, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

import { projectPaths, episodePaths, relFromRoot } from "./lib/paths.mjs";
import { registryInfo } from "./lib/task-registry.mjs";
import { atomicWriteJson } from "./lib/json-result.mjs";
import { runtimeSelectedModel } from "./lib/runtime-model-selection.mjs";

// ─────────────────────────── 常量 ───────────────────────────
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);      // SF 源:14
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".m4v", ".webm"]);       // SF 源:15
const AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".m4a", ".aac"]);        // SF 源:16
const CHARACTER_REFERENCE_VIDEO_SOURCE = "参考视频音色";                    // SF 源:17(= gen-character-refs VIDEO_SOURCE)
const DEFAULT_NARRATOR_NAME = "旁白";                                       // SF 源:18
const NARRATOR_REFERENCE_SUBTYPE = "旁白说话声音";                          // SF 源:19
const DEFAULT_VIDEO_MODEL = "seedance_2_720p";                             // task-registry 里旗舰按秒款
export const SHOTFUN_PROMPT_CORE_VERSION = "shotfun.prompt-core.v1";
export const SHOTFUN_TARGET_CONTRACT_VERSION = "shotfun.target-contract.v1";
export const REDRAW_SOURCE_REFERENCE_VERSION = "shotfun.redraw-reference-class.v2";

// ─────────────────────────── CLI 参数(对齐 build-units/gen-image 的 arg() 风格) ───────────────────────────
function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(name) { return process.argv.includes(`--${name}`); }

// ─────────────────────────── 参考媒体上限(从 task-registry 当前视频模型 caps 读) ───────────────────────────
// SF 源常量 9/3/3 → rebuild 从模型能力表读;拿不到 caps 才回落 9/3/3(与 SF 常量等价)。
function referenceLimits(model) {
  const caps = registryInfo(model)?.caps || {};
  const pick = (v, d) => (Number.isFinite(v) && v >= 0 ? v : d);
  return {
    images: pick(caps.refImages, 9),
    videos: pick(caps.refVideos, 3),
    audio: pick(caps.refAudio, 3),
  };
}

// ═══════════════════════════ 主构建(单集) ═══════════════════════════
// 返回 { outputPath, episode, model, groupCount, groups:{unitId:{prompt,reference_asset_infos,...}}, failures, warnings }
export function buildVideoGroupPrompts({ root, episode, model: modelArg, out }) {
  const pp = projectPaths(root);
  const ep = episodePaths(root, episode);

  // —— 定位输入(canonical episodePaths 优先,回落现行扁平旧位:build-units/validate-redraw 在用) ——
  const targetShotsPath = firstExisting([ep.targetShots, join(pp.redrawPlan, episode, "target_shots.json")]);
  const unitsPath = firstExisting([ep.generationUnits, join(pp.redrawPlan, episode, "generation_units.json")]);
  const registryPath = join(pp.redrawPlan, "asset_registry.json");
  if (!targetShotsPath) throw new Error(`缺 target_shots.json(找过:${[ep.targetShots, join(pp.redrawPlan, episode, "target_shots.json")].map((p) => relFromRoot(root, p)).join(" / ")})`);
  if (!unitsPath) throw new Error(`缺 generation_units.json(找过:${[ep.generationUnits, join(pp.redrawPlan, episode, "generation_units.json")].map((p) => relFromRoot(root, p)).join(" / ")})`);

  const targetShots = readJson(targetShotsPath);
  const unitsDoc = readJson(unitsPath);
  const registry = existsSync(registryPath) ? readJson(registryPath) : { assets: [] };
  const projectConfig = readProjectConfig(pp);
  const localizationContract = readJsonOptional(join(pp.redrawPlan, "localization_contract.json")) || {};

  // 桌面运行时设置 > --model > generation_units 旧值 > 历史兜底。caps 上限据此确定。
  const model = runtimeSelectedModel("video", text(modelArg), text(unitsDoc.videoModel) || DEFAULT_VIDEO_MODEL);
  const limits = referenceLimits(model);

  const shotsById = new Map((Array.isArray(targetShots.shots) ? targetShots.shots : []).filter(isObject).map((s) => [text(s.targetShotId || s.id), s]));
  const assetById = new Map((Array.isArray(registry.assets) ? registry.assets : []).filter(isObject).map((a) => [text(a.id), a]));
  const voiceMapping = readVoiceMapping(pp);                 // 生成图/角色/character_voice_mapping.json(keyed by 角色名)
  const narratorMapping = readNarratorMapping(pp);           // 可选旁白音色账本(无则空)

  const units = Array.isArray(unitsDoc.units) ? unitsDoc.units.filter(isObject) : [];
  const output = {};
  const manifestUnits = [];
  const finalPromptFiles = [];
  const failures = [];
  const warnings = [];

  for (let idx = 0; idx < units.length; idx += 1) {
    const unit = units[idx];
    const unitId = text(unit.unitId || unit.id) || `unit_${String(idx + 1).padStart(2, "0")}`;
    try {
      const shotIds = (unit.targetShotIds || []).map(text).filter(Boolean);
      const shots = shotIds.map((id) => shotsById.get(id)).filter(Boolean);
      const missing = shotIds.filter((id) => !shotsById.has(id));
      if (missing.length) {
        // SF 遇缺 throw 整集;这里如实记为该 unit 失败并跳过,不拖垮其余段。
        failures.push({ unitId, error: `引用了 target_shots 里不存在的镜头:${missing.join(", ")}` });
        continue;
      }
      assertTargetPromptContract(targetShots, shots, unitId);
      assertSourceReferenceContract(unitsDoc, unit, unitId);
      if (unit.sourceVideoRequired === true && limits.videos < 1) {
        throw new Error(`${unitId}: 模型「${model}」不支持视频参考，无法执行转绘原片复刻；禁止静默退化成纯图片生成`);
      }

      const referenceAssetInfos = buildReferenceAssetInfos({
        root, episode, unit, shots, assetById, voiceMapping, narratorMapping, limits, warnings, unitId,
      });
      const sourceMotionReference = referenceAssetInfos.find((ref) => ref.kind === "source-motion");
      if (unit.sourceVideoRequired === true && (!sourceMotionReference || sourceMotionReference.media_type !== "video" || sourceMotionReference.marker !== "@video1")) {
        throw new Error(`${unitId}: 源片动作参考未固定绑定到 @video1，禁止生成`);
      }
      if (unit.sourceVideoRequired !== true && sourceMotionReference) throw new Error(`${unitId}: Class ${unit.refStrategy || unit.referenceClass} 禁止意外绑定源片视频`);
      const prompt = buildPrompt({
        episode, projectConfig, localizationContract, referenceAssetInfos, unit, shots, assetById,
      });
      const promptFile = resolveProjectPath(root, text(unit.promptFile) || relFromRoot(root, ep.promptFinal(unitId)));
      // relFromRoot 同时是路径越界硬闸；付费 prompt 禁止写到工程外。
      const promptFileRel = relFromRoot(root, promptFile);
      mkdirSync(dirname(promptFile), { recursive: true });
      writeFileSync(promptFile, `${prompt.trim()}\n`, "utf8");
      finalPromptFiles.push(promptFile);
      output[unitId] = {
        prompt,
        prompt_core_version: SHOTFUN_PROMPT_CORE_VERSION,
        prompt_file: promptFileRel,
        reference_asset_infos: referenceAssetInfos,
        updated_at: 0,
      };
      manifestUnits.push({
        unitId,
        promptCoreVersion: SHOTFUN_PROMPT_CORE_VERSION,
        sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION,
        sourceVideoRequired: unit.sourceVideoRequired === true,
        referenceClass: text(unit.referenceClass || unit.refStrategy).toUpperCase(),
        sourceRange: { start: Number(unit.sourceRange.start), end: Number(unit.sourceRange.end) },
        promptFile: promptFileRel,
        assets: referenceAssetInfos.map((ref) => ({
          assetId: ref.asset_id || "", kind: ref.kind, targetName: ref.name, marker: ref.marker,
          mediaType: ref.media_type, role: ref.reference_subtype,
          required: ref.required === true,
          path: auditAssetPath(root, ref.path),
        })),
      });
    } catch (error) {
      failures.push({ unitId, error: error?.message || String(error) });
    }
  }

  const outputPath = out ? resolveProjectPath(root, out) : join(dirname(ep.promptManifest), "video_group_prompts.json");
  atomicWriteJson(outputPath, output);
  const promptManifestPath = ep.promptManifest;
  atomicWriteJson(promptManifestPath, {
    schemaVersion: "prompt_manifest.v1",
    promptCoreVersion: SHOTFUN_PROMPT_CORE_VERSION,
    targetContractVersion: SHOTFUN_TARGET_CONTRACT_VERSION,
    sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION,
    episodeId: episode,
    model,
    units: manifestUnits,
  });

  return {
    outputPath, promptManifestPath, finalPromptFiles,
    episode,
    model,
    limits,
    targetShotsPath: relFromRoot(root, targetShotsPath),
    unitsPath: relFromRoot(root, unitsPath),
    groupCount: Object.keys(output).length,
    groups: output,
    failures,
    warnings,
  };
}

// ─────────────────────────── 单 unit 的参考媒体组装(照抄 SF buildReferenceAssetInfos 结构 + rebuild 数据适配) ───────────────────────────
function buildReferenceAssetInfos({ root, episode, unit, shots, assetById, voiceMapping, narratorMapping, limits, warnings, unitId }) {
  const pp = projectPaths(root);
  const ep = episodePaths(root, episode);
  const references = [];

  // ⓪ 只有 Class B / 明确要求视频的 Class D 才绑定身份抑制源片参考；Class A/C 禁止传清晰或模糊原片。
  if (unit.sourceVideoRequired === true) {
    references.push({
      kind: "source-motion",
      name: `${episode} ${unitId} source motion`,
      path: ep.sourceMotionReference(unitId),
      asset_id: `source-motion:${episode}:${unitId}`,
      reference_subtype: "源片动作/表演/镜头复刻参考",
      media_type: "video",
      requires_asset: true,
      required: true,
      description: `Source range ${Number(unit.sourceRange?.start).toFixed(2)}-${Number(unit.sourceRange?.end).toFixed(2)}s`,
    });
  }

  // 每角色在本段出现的镜头数(视频/音频超上限时的保留优先级,照抄 SF countCharacterScenes 语义)。
  const characterSceneCounts = countCharacterScenes(shots, assetById);
  // 本段真正开口说话的角色(有对白且非旁白)——SF speakingCharacters 语义:无视频时靠「是否说话」决定要不要带音频。
  const speakingKeys = speakingCharacterKeys(shots, assetById);

  // ① 旁白音频(SF 源:267 buildNarratorAudioReferences,前置)。有旁白对白 + 旁白音色账本命中才注入。
  references.push(...buildNarratorAudioReferences({ shots, narratorMapping, root, warnings, unitId }));

  // ② 图片参考:严格按 unit.assets 顺序发射(位置 i ↔ @image{i},对齐 validate-redraw 绑定契约)。
  //    角色资产同时准备参考视频 / 音色音频候选(不占 @image 位,单独走 @videoN/@audioN)。
  const videoBundles = [];  // 角色参考视频候选(音色一致性),后按上限保留
  const audioBundles = [];  // 角色音色音频候选
  for (const id of (unit.assets || []).map(text).filter(Boolean)) {
    const asset = assetById.get(id);
    const kind = assetKind(asset, id);
    const name = assetName(asset, id);
    const imgPath = resolveAssetImage(pp, id, kind);
    if (!existsSync(imgPath)) warnings.push(`${unitId}: 设定图缺失 ${relFromRoot(root, imgPath)}(阶段④先出图)`);
    references.push({
      kind,
      name,
      path: imgPath,
      asset_id: id,
      description: text(asset?.target?.descZh ?? asset?.target?.description ?? asset?.description),
      casting_profile: text(asset?.target?.castingProfile ?? asset?.castingProfile),
      reference_subtype: kind === "character" ? "角色参考图" : kind === "scene" ? "场景参考图" : kind === "prop" ? "道具参考图" : "参考图",
      media_type: "image",
      requires_asset: true,
      voice_role_name: kind === "character" ? name : "",
    });

    if (kind !== "character") continue;
    const voice = voiceMapping.get(normalizeKey(name));
    if (!voice) continue;
    // 参考视频(音色一致性):音色账本 voice_source=参考视频音色 且 video 文件在。
    if (voice.voice_source === CHARACTER_REFERENCE_VIDEO_SOURCE && voice.video_path) {
      const vp = resolveProjectPath(root, voice.video_path);
      if (existsSync(vp)) {
        videoBundles.push({
          key: normalizeKey(name), name,
          index: videoBundles.length,
          sceneCount: characterSceneCounts.get(normalizeKey(name)) ?? 0,
          ref: { kind: "character", name, path: vp, reference_subtype: "角色参考视频", media_type: "video", requires_asset: true, voice_role_name: name, voice_source: voice.voice_source },
        });
      }
    }
    // 音色音频:账本 audio_path 在(SF usableCharacterVoiceAudioPath 语义)。
    if (voice.audio_path) {
      const ap = resolveProjectPath(root, voice.audio_path);
      if (existsSync(ap)) {
        audioBundles.push({
          key: normalizeKey(name), name,
          ref: { kind: "character", name, path: ap, reference_subtype: "角色说话声音", media_type: "audio", requires_asset: false, voice_role_name: name, voice_source: voice.voice_source || "" },
        });
      }
    }
  }

  // ③ 角色参考视频:按上限保留(SF referenceVideoRoleKeysToKeep:超上限按出场镜头数→序号→名字排序取前 N)。
  // Class B/D 的 @video1 预留给源片动作参考；Class A/C 的角色音色视频可从 @video1 开始。
  const keepVideoKeys = referenceVideoRoleKeysToKeep(videoBundles, Math.max(0, limits.videos - (unit.sourceVideoRequired === true ? 1 : 0)));
  for (const b of videoBundles) if (keepVideoKeys.has(b.key)) references.push(b.ref);

  // ④ 角色音色音频:SF 规则——有参考视频、或本段真开口说话,才带该角色音频(否则不占音频位)。
  const keptVideoNames = new Set(videoBundles.filter((b) => keepVideoKeys.has(b.key)).map((b) => b.key));
  for (const b of audioBundles) {
    if (keptVideoNames.has(b.key) || speakingKeys.has(b.key)) references.push(b.ref);
  }

  // 去重 → 按上限裁剪 → 归一化(分配 @imageN/@videoN/@audioN 编号 + 最终形状)。
  return normalizeReferenceInfos(limitReferenceInfos(uniqueReferenceInfos(references), characterSceneCounts, limits), limits);
}

// 旁白音频参考(SF buildNarratorAudioReferences)。rebuild:有旁白对白 + 旁白音色账本命中才注入(缺则 warning,不 throw)。
function buildNarratorAudioReferences({ shots, narratorMapping, root, warnings, unitId }) {
  const names = unique(shots.map(narratorNameFromShot).filter(Boolean));
  const out = [];
  for (const narratorName of names) {
    const voice =
      narratorMapping.get(normalizeKey(narratorName)) ??
      narratorMapping.get(normalizeKey(DEFAULT_NARRATOR_NAME));
    const rawPath = voice?.audio_path || voice?.audioPath;
    if (!rawPath) { warnings.push(`${unitId}: 分镜有旁白「${narratorName}」但旁白音色账本未命中(生成图/角色/narrator_voice_mapping.json),本段不注入旁白音频`); continue; }
    const ap = resolveProjectPath(root, rawPath);
    if (!existsSync(ap)) { warnings.push(`${unitId}: 旁白「${narratorName}」音频文件缺失 ${relFromRoot(root, ap)}`); continue; }
    out.push({
      kind: "narrator", name: narratorName, path: ap,
      reference_subtype: NARRATOR_REFERENCE_SUBTYPE, media_type: "audio",
      requires_asset: false, voice_role_name: narratorName,
      voice_source: voice?.voice_source || "旁白音色文件", required: true,
    });
  }
  return out;
}

// ─────────────────────────── ShotFun 确定性提示词编译器 ───────────────────────────
// 不允许聊天模型自由手写最终 prompt。输入只来自 target_shots + generation_units + manifest bindings；
// 编译顺序固定为 overview → Reference bindings → Continuity → local-time script → negative constraints。
function buildPrompt({ episode, projectConfig, localizationContract, referenceAssetInfos, unit, shots, assetById }) {
  const target = isObject(localizationContract?.target) ? localizationContract.target : {};
  const targetLanguage = text(target.language) || "target language";
  const targetLocale = text(target.market ?? target.locale) || "target-market short drama";
  const visualStyle = text(target.visualStyle) || styleText(projectConfig) || "live-action realistic short-drama redraw";
  const aspect = text(target.aspectRatio) || "source aspect ratio";
  const generationId = `${episode}::${text(unit.id)}`;
  const characterNames = unique(shots.flatMap((shot) => characterIdsOf(shot)).map((id) => targetName(assetById, id)));
  const continuity = renderContinuity(unit, shots, assetById);
  const dialogueSeen = new Set();
  const execution = compileLocalBlocks(unit, shots).map(({ start, end, shot }) =>
    `${formatSeconds(start)}-${formatSeconds(end)}s: ${renderShotExecution({ shot, targetLanguage, assetById, dialogueSeen })}`
  );

  const lines = [
    `Prompt-Core-Version: ${SHOTFUN_PROMPT_CORE_VERSION}`,
    `Seedance 2.0 ${targetLanguage}/${targetLocale} localization of ${generationId}.`,
    "",
    "Target localization:",
    `Target locale: ${targetLocale}.`,
    `Target language: ${targetLanguage}.`,
    `Frame and style: ${aspect}; ${visualStyle}.`,
    "Use target-localized character names only. All recurring characters must match their confirmed target reference sheets; never borrow identity from source actors or unbound references.",
    "",
    "Reference bindings:",
    ...referenceAssetInfos.flatMap(renderReferenceBinding),
    "",
    "Continuity:",
    continuity,
    `Foreground character count rule: exactly ${characterNames.length} named foreground character${characterNames.length === 1 ? "" : "s"} in this unit (${characterNames.join(", ") || "none"}); do not add, duplicate, merge, or replace characters.`,
    "Shot-language replication rule: preserve each target shot's shot size, camera height and angle, camera movement, composition, depth of field, lighting direction and quality, atmosphere, color palette, transition style, and cut rhythm. Do not replace hard cuts or reaction timing with a generic smooth montage.",
    "Critical audio rule: use exactly one dialogue mode per sub-shot. Generate only the specified target-language line. Silent listeners never lip-sync. When no dialogue is specified, use breathing, footsteps, clothing movement, contact sounds, and room ambience only. No background music.",
    "",
    "Detailed local-time execution script:",
    ...execution,
    "",
    "Negative constraints:",
    "No subtitles, no captions, no lower-third text, no title cards, no floating text, no karaoke lyrics, no labels, no text overlays, no decorative text effects, no generated written words, no readable labels, no logos, no watermarks. No background music, no BGM, no music bed. No wrong-language speech, no copied source dialogue, no source-language names or romanization, no extra lines, no new characters, no duplicate people, no changed blocking, no teleporting, no source actor face, no source actor resemblance, no source-market casting, no generic montage that loses the specified cut rhythm. Preserve faces, hands, wardrobe, prop geometry, scene geography, eyelines, and continuity across cuts.",
  ];
  return lines.join("\n");
}

function assertTargetPromptContract(targetShots, shots, unitId) {
  if (text(targetShots?.promptContractVersion) !== SHOTFUN_TARGET_CONTRACT_VERSION) {
    throw new Error(`${unitId}: target_shots 缺 promptContractVersion=${SHOTFUN_TARGET_CONTRACT_VERSION}`);
  }
  const errors = [];
  for (const shot of shots) {
    const id = text(shot.id ?? shot.targetShotId) || "?";
    const seq = shot.actionSequence;
    if (!isObject(seq) || !text(seq.startState) || !text(seq.endState) || !Array.isArray(seq.beats) || !seq.beats.length) {
      errors.push(`${id}.actionSequence 缺起点/过程/结束`);
    } else {
      const beatKeys = ["timing", "actor", "action", "contact", "bodyWeight", "handAction", "gaze", "breathing", "visibleConsequence"];
      seq.beats.forEach((beat, i) => {
        if (!isObject(beat) || beatKeys.some((key) => !text(beat[key]))) errors.push(`${id}.actionSequence.beats[${i}] 不完整`);
      });
    }
    const performanceKeys = ["objective", "posture", "eyes", "eyelids", "mouth", "breathing", "emotionChange", "gestureRhythm"];
    if (!isObject(shot.performanceState) || performanceKeys.some((key) => !text(shot.performanceState[key]))) errors.push(`${id}.performanceState 不完整`);
    for (const key of ["blockingSpatialRelation", "framingComposition", "cameraMovement", "lightingColor", "audioObservation", "postProductionTransitions", "storyFunction"]) {
      if (!text(shot[key])) errors.push(`${id}.${key} 为空`);
    }
    if (!Array.isArray(shot.mustNotMisread) || !shot.mustNotMisread.some((item) => text(item))) errors.push(`${id}.mustNotMisread 为空`);
  }
  if (errors.length) throw new Error(`${unitId}: ShotFun 目标分镜契约不完整：${errors.slice(0, 8).join("；")}`);
}

function renderReferenceBinding(asset) {
  const marker = asset.marker || tokenMarker(asset.image_token, asset.media_type);
  const name = asset.name || basename(asset.path);
  if (asset.media_type === "video") {
    if (asset.kind === "source-motion") {
      return [
        `${marker} is the required identity-suppressed source-video replication reference.`,
        `Follow ${marker} for the exact shot order, body motion, blocking, prop interaction, performance rhythm, camera movement, cut timing, eyelines, gesture rhythm, body position, expression rhythm, and pacing. Preserve the complete visible action process instead of inventing a new performance. Never use its actor face, ethnicity, hairstyle, costume, skin tone, makeup, original language, original props, original text, signage, subtitles, audio, or original scene design; those must come only from the target @image references and target-localization script.`,
      ];
    }
    return [
      `${marker} is an identity-suppressed motion reference.`,
      `Use ${marker} only for body motion, blocking, camera movement, shot timing, eyelines, gesture rhythm, body position, expression rhythm, and pacing. Never use its actor face, ethnicity, hairstyle, costume, skin tone, makeup, original props, original text, signage, subtitles, audio, or original scene design.`,
    ];
  }
  if (asset.media_type === "audio") {
    const voiceName = asset.voice_role_name || name;
    const role = asset.kind === "narrator" ? "narrator" : "character";
    return [`${marker} is the ${role} ${voiceName}'s speaking voice. Use ${marker} for timbre only; never repeat its words or copy dialogue from the reference.`];
  }
  if (asset.kind === "character") {
    return [
      `${marker} is ${name}.`,
      `Use ${marker} only for ${name}'s face, hairstyle, age, body type, skin tone, wardrobe, and character identity. Do not use it for another character, scene layout, or source-actor identity.`,
    ];
  }
  if (asset.kind === "scene") {
    return [
      `${marker} is the localized scene keyframe for ${name}.`,
      `Use ${marker} only for environment, lighting, props, geography, camera framing, and target-locale scene style. Do not use it for character faces or identity.`,
    ];
  }
  if (asset.kind === "prop") {
    return [
      `${marker} is the localized prop reference for ${name}.`,
      `Use ${marker} only for ${name}'s design, material, scale, and story-specific prop identity. Do not use it for character faces, scene layout, or unrelated props.`,
    ];
  }
  return [`${marker} is the approved reference for ${name}; use it only for that declared reference role.`];
}

function assertSourceReferenceContract(unitsDoc, unit, unitId) {
  const topVersion = text(unitsDoc?.sourceReferencePolicyVersion);
  const unitVersion = text(unit?.sourceReferencePolicyVersion);
  const accepted = new Set([REDRAW_SOURCE_REFERENCE_VERSION, "shotfun.redraw-source-reference.v1"]);
  if (!accepted.has(topVersion) || !accepted.has(unitVersion)) {
    throw new Error(`${unitId}: 缺 ${REDRAW_SOURCE_REFERENCE_VERSION}；转绘单元必须重跑 build-units 后声明 A/B/C/D 参考分类`);
  }
  const cls = text(unit?.referenceClass || unit?.refStrategy).toUpperCase();
  if (!/[ABCD]/.test(cls)) throw new Error(`${unitId}: 缺 A/B/C/D 参考分类`);
  if (cls === "B" && unit?.sourceVideoRequired !== true) throw new Error(`${unitId}: Class B 必须 sourceVideoRequired=true`);
  if ((cls === "A" || cls === "C") && unit?.sourceVideoRequired === true) {
    throw new Error(`${unitId}: Class ${cls} 不得绑定源片视频`);
  }
  const start = Number(unit?.sourceRange?.start), end = Number(unit?.sourceRange?.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw new Error(`${unitId}: sourceRange 无效，无法截取源片参考`);
}

function renderContinuity(unit, shots, assetById) {
  const c = isObject(unit.continuity) ? unit.continuity : {};
  const first = shots[0] || {};
  const last = shots[shots.length - 1] || {};
  const startState = replaceAssetIds(text(c.startFrameDescription) || text(first.actionSequence?.startState), assetById);
  const endState = replaceAssetIds(text(c.endFrameDescription) || text(last.actionSequence?.endState), assetById);
  const previous = replaceAssetIds(text(c.previousUnitEndFrameDescription), assetById);
  const mode = text(c.modeFromPrevious) || (unit.id === "unit_01" ? "new-scene-start" : "prompt-state-lock");
  if (mode === "hard-cut" || mode === "source-hard-cut") {
    return `Continuity mode: hard cut. Previous ending context: ${previous || "previous unit state recorded in the ledger"}. Cut cleanly to this start state: ${startState}. Do not dissolve, morph, or interpolate. End this unit at: ${endState}.`;
  }
  if (mode === "new-scene-start") return `Continuity mode: new start. Begin exactly at: ${startState}. End exactly at: ${endState}. Preserve character identities, wardrobe, prop positions, scene geography, lighting, camera phase, and emotional state unless a local-time block explicitly changes them.`;
  return `Continuity mode: prompt-state-lock. Previous ending state: ${previous || startState}. First frame starts from the same visual state: ${startState}. Preserve identities, seated/standing positions, eyelines, scene geography, lighting, wardrobe, prop positions, camera angle, open motion, and emotional state; do not reset or teleport. End at: ${endState}.`;
}

function compileLocalBlocks(unit, shots) {
  const seconds = Number(unit.seconds);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`${unit.id}: seconds 非法`);
  const byId = new Map(shots.map((shot) => [text(shot.id ?? shot.targetShotId), shot]));
  const sourceBlocks = Array.isArray(unit.timeBlocks) ? unit.timeBlocks.filter(isObject) : [];
  const blocks = sourceBlocks.length ? sourceBlocks : [{ start: 0, end: seconds, targetShotIds: shots.map((shot) => text(shot.id ?? shot.targetShotId)) }];
  const out = [];
  for (const block of blocks) {
    const start = Number(block.start), end = Number(block.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw new Error(`${unit.id}: timeBlock 时间非法`);
    const ids = (block.targetShotIds || (block.targetShotId ? [block.targetShotId] : [])).map(text).filter(Boolean);
    const blockShots = ids.map((id) => byId.get(id)).filter(Boolean);
    if (!blockShots.length) throw new Error(`${unit.id}: timeBlock ${start}-${end}s 没有可编译 target shot`);
    const weights = blockShots.map((shot) => Math.max(0.01, shotDuration(shot)));
    const weightTotal = weights.reduce((sum, value) => sum + value, 0);
    let cursor = start;
    for (let i = 0; i < blockShots.length; i++) {
      const next = i === blockShots.length - 1 ? end : cursor + ((end - start) * weights[i]) / weightTotal;
      out.push({ start: cursor, end: next, shot: blockShots[i] });
      cursor = next;
    }
  }
  return out;
}

function renderShotExecution({ shot, targetLanguage, assetById, dialogueSeen }) {
  const chars = unique(characterIdsOf(shot).map((id) => targetName(assetById, id)));
  const seq = shot.actionSequence;
  const beats = seq.beats.map((beat, i) =>
    `beat ${i + 1} (${replaceAssetIds(beat.timing, assetById)}): ${replaceAssetIds(beat.actor, assetById)} ${replaceAssetIds(beat.action, assetById)}; contact=${replaceAssetIds(beat.contact, assetById)}; body weight=${replaceAssetIds(beat.bodyWeight, assetById)}; hands=${replaceAssetIds(beat.handAction, assetById)}; gaze=${replaceAssetIds(beat.gaze, assetById)}; breath/mouth=${replaceAssetIds(beat.breathing, assetById)}; visible consequence=${replaceAssetIds(beat.visibleConsequence, assetById)}`
  ).join("; ");
  const p = shot.performanceState;
  const dialogue = renderDialogue(shot, targetLanguage, assetById, dialogueSeen);
  return [
    `Story purpose: ${replaceAssetIds(shot.storyFunction, assetById)}.`,
    `Foreground: exactly ${chars.length} named character${chars.length === 1 ? "" : "s"}${chars.length ? ` (${chars.join(", ")})` : ""}.`,
    `Action chain — start: ${replaceAssetIds(seq.startState, assetById)}; ${beats}; end: ${replaceAssetIds(seq.endState, assetById)}.`,
    `Blocking/spatial relation: ${replaceAssetIds(shot.blockingSpatialRelation, assetById)}.`,
    `Performance: objective=${replaceAssetIds(p.objective, assetById)}; posture=${replaceAssetIds(p.posture, assetById)}; eyes=${replaceAssetIds(p.eyes, assetById)}; eyelids=${replaceAssetIds(p.eyelids, assetById)}; mouth=${replaceAssetIds(p.mouth, assetById)}; breathing=${replaceAssetIds(p.breathing, assetById)}; emotional change=${replaceAssetIds(p.emotionChange, assetById)}; gesture rhythm=${replaceAssetIds(p.gestureRhythm, assetById)}.`,
    dialogue,
    `Framing/composition: ${replaceAssetIds(shot.framingComposition, assetById)}. Camera: ${replaceAssetIds(shot.cameraMovement, assetById)}. Lighting/color/atmosphere: ${replaceAssetIds(shot.lightingColor, assetById)}.`,
    `Props and visible text: preserve approved prop interactions; no readable generated text unless explicitly whitelisted. Audio/Foley/SFX: ${replaceAssetIds(shot.audioObservation, assetById)}; no background music. Transition: ${replaceAssetIds(shot.postProductionTransitions, assetById)}.`,
    `Must not misread: ${shot.mustNotMisread.map((item) => replaceAssetIds(item, assetById)).join("; ")}.`,
  ].join(" ");
}

function renderDialogue(shot, targetLanguage, assetById, seen) {
  const entries = Array.isArray(shot.dialogueEvents) ? shot.dialogueEvents : (Array.isArray(shot.dialogue) ? shot.dialogue : []);
  const rendered = [];
  for (const entry of entries) {
    const mode = normalizeKey(entry.dialogueMode ?? entry.mode ?? (text(entry.targetText ?? entry.textTarget ?? entry.text) ? "onscreen_dialogue" : "no_dialogue"));
    const line = text(entry.targetText ?? entry.textTarget ?? entry.text);
    if (!line || ["none", "no_dialogue", "nodialogue"].includes(mode)) continue;
    const speakerId = text(entry.speakerTargetCharacterId ?? entry.speaker);
    const speaker = targetName(assetById, speakerId) || speakerId || DEFAULT_NARRATOR_NAME;
    const range = `${text(shot.sourceShotId)}:${timeStart(shot)}-${timeEnd(shot)}`;
    const key = `${normalizeKey(speaker)}|${normalizeKey(line)}|${range}`;
    if (seen.has(key)) { rendered.push("Offscreen continuation, no new dialogue; visible listeners remain silent and do not lip-sync."); continue; }
    seen.add(key);
    const escaped = line.replaceAll('"', "'");
    if (["voiceover", "inner_monologue", "os", "narration", "narrator"].includes(mode)) rendered.push(`${speaker} voiceover in ${targetLanguage}: "${escaped}". Voiceover present; no visible lip-sync or mouth-speaking action.`);
    else if (["offscreen_dialogue", "offscreen", "overheard_dialogue"].includes(mode)) rendered.push(`${speaker} says offscreen exactly in ${targetLanguage}: "${escaped}". Onscreen listeners hear the line but remain silent with no lip-sync.`);
    else rendered.push(`${speaker} says exactly in ${targetLanguage}: "${escaped}" with clear natural lip-sync; only ${speaker} may lip-sync.`);
  }
  return rendered.length ? `Dialogue mode: ${rendered.join(" ")}` : "Dialogue mode: no dialogue, no lip-sync, no mouth-speaking action; use only breathing, footsteps, clothing movement, contact sounds, and ambience.";
}

function characterIdsOf(shot) {
  const values = Array.isArray(shot.characterIds) ? shot.characterIds : (Array.isArray(shot.characters) ? shot.characters : []);
  return values.map(text).filter(Boolean);
}
function targetName(assetById, id) { return assetName(assetById.get(text(id)), text(id)); }
function replaceAssetIds(value, assetById) {
  let out = text(value);
  for (const [id, asset] of [...assetById.entries()].sort((a, b) => b[0].length - a[0].length)) {
    if (!id) continue;
    out = out.replace(new RegExp(escapeRegExp(id), "g"), assetName(asset, id));
  }
  return out;
}
function escapeRegExp(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function timeStart(shot) { return Number(shot?.timeRange?.start ?? shot?.timeRange?.startSeconds ?? 0); }
function timeEnd(shot) { return Number(shot?.timeRange?.end ?? shot?.timeRange?.endSeconds ?? 0); }
function shotDuration(shot) { return Math.max(0.01, timeEnd(shot) - timeStart(shot)); }
function formatSeconds(value) { return Number(value).toFixed(2); }

// SF tokenLabel → rebuild @imageN/@videoN/@audioN(参考锚点约定)。
function tokenMarker(token, mediaType) {
  const match = /^(image|video|audio)_(\d+)$/i.exec(token ?? "");
  const index = Number.parseInt(match?.[2] ?? "1", 10) || 1;
  const kind = (match?.[1] ?? mediaType) || "image";
  if (kind === "video") return `@video${index}`;
  if (kind === "audio") return `@audio${index}`;
  return `@image${index}`;
}

// ─────────────────────────── 归一化 / 去重 / 上限裁剪(SF normalize/limit/unique,逐字照抄逻辑) ───────────────────────────
function normalizeReferenceInfos(references, limits) {
  const counters = { image: 0, video: 0, audio: 0 };
  return references.flatMap((reference) => {
    const mediaType = mediaTypeForPath(reference.path, reference.media_type);
    if (!mediaType) return [];
    counters[mediaType] += 1;
    const image_token = `${mediaType === "image" ? "image" : mediaType}_${counters[mediaType]}`;
    return [{
      kind: reference.kind || "other",
      name: reference.name || basename(reference.path),
      path: reference.path,
      asset_id: reference.asset_id || "",
      reference_subtype: reference.reference_subtype || "",
      media_type: mediaType,
      image_token,
      marker: tokenMarker(image_token, mediaType),
      requires_asset: typeof reference.requires_asset === "boolean" ? reference.requires_asset : (mediaType === "image" || mediaType === "video"),
      voice_role_name: reference.voice_role_name || "",
      voice_source: reference.voice_source || "",
      description: reference.description || "",
      casting_profile: reference.casting_profile || "",
      required: reference.required === true,
    }];
  });
}

function limitReferenceInfos(references, characterSceneCounts, limits) {
  const audioRolesToKeep = audioRoleKeysToKeep(references, characterSceneCounts, limits.audio);
  const counts = { image: 0, video: 0 };
  return references.filter((reference) => {
    const mediaType = mediaTypeForPath(reference.path, reference.media_type);
    if (!mediaType) return false;
    if (mediaType === "audio") {
      const roleKey = normalizeKey(reference.voice_role_name || reference.name);
      return !roleKey || audioRolesToKeep.has(roleKey);
    }
    counts[mediaType] += 1;
    if (mediaType === "image") return counts.image <= limits.images;
    if (mediaType === "video") return counts.video <= limits.videos;
    return true;
  });
}

function audioRoleKeysToKeep(references, characterSceneCounts, maxAudio) {
  const audioEntries = references
    .map((reference, index) => ({ reference, index, roleKey: normalizeKey(reference.voice_role_name || reference.name) }))
    .filter(({ reference, roleKey }) => mediaTypeForPath(reference.path, reference.media_type) === "audio" && roleKey);
  if (audioEntries.length <= maxAudio) return new Set(audioEntries.map((e) => e.roleKey));
  const requiredEntries = audioEntries.filter((e) => e.reference.required);
  const optionalSlots = Math.max(0, maxAudio - requiredEntries.length);
  const optionalEntries = audioEntries.filter((e) => !e.reference.required);
  return new Set([
    ...requiredEntries.slice(0, maxAudio),
    ...optionalEntries
      .sort((left, right) => {
        const l = characterSceneCounts.get(left.roleKey) ?? 0;
        const r = characterSceneCounts.get(right.roleKey) ?? 0;
        if (l !== r) return r - l;
        if (left.index !== right.index) return left.index - right.index;
        return left.roleKey.localeCompare(right.roleKey);
      })
      .slice(0, optionalSlots),
  ].map((e) => e.roleKey));
}

function referenceVideoRoleKeysToKeep(videoBundles, maxVideos) {
  const bundles = videoBundles.filter((b) => b.key);
  if (bundles.length <= maxVideos) return new Set(bundles.map((b) => b.key));
  return new Set([...bundles]
    .sort((left, right) => {
      if (left.sceneCount !== right.sceneCount) return right.sceneCount - left.sceneCount;
      if (left.index !== right.index) return left.index - right.index;
      return left.name.localeCompare(right.name);
    })
    .slice(0, maxVideos)
    .map((b) => b.key));
}

function uniqueReferenceInfos(references) {
  const seen = new Set();
  return references.filter((reference) => {
    const key = `${reference.kind}:${reference.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ─────────────────────────── 分镜 / 角色 语义(SF countCharacterScenes / narrator 判定,rebuild 适配) ───────────────────────────
// 角色出场镜头数:rebuild 的 characterIds 是资产 id,按「id→名字」归一后计数(与音色账本 keyed by 名字对齐)。
function countCharacterScenes(shots, assetById) {
  const counts = new Map();
  for (const shot of shots) {
    for (const id of unique(characterIdsOf(shot).map(text))) {
      const key = normalizeKey(assetName(assetById.get(id), id));
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

// 本段真正开口说话的角色 key(有对白 mode≠none/旁白 且目标台词非空)。dialogue.speaker 可能是资产 id 或名字。
function speakingCharacterKeys(shots, assetById) {
  const keys = new Set();
  for (const shot of shots) {
    const entries = Array.isArray(shot.dialogueEvents) ? shot.dialogueEvents : (Array.isArray(shot.dialogue) ? shot.dialogue : []);
    for (const d of entries) {
      if (!isObject(d)) continue;
      const mode = text(d.dialogueMode ?? d.mode);
      const line = text(d.targetText ?? d.textTarget ?? d.text);
      if (!line || isNone(mode) || isNarratorMode(mode)) continue;
      const speaker = text(d.speakerTargetCharacterId ?? d.speaker);
      if (!speaker || isNarratorName(speaker)) continue;
      // speaker 若是资产 id → 归一到名字;否则原样当名字。
      const name = assetById.has(speaker) ? assetName(assetById.get(speaker), speaker) : speaker;
      const key = normalizeKey(name);
      if (key) keys.add(key);
    }
  }
  return keys;
}

// 从一个镜头推断旁白名(SF narratorNameFromShot 语义):dialogue 里 mode 为旁白类 / speaker 为旁白名。
function narratorNameFromShot(shot) {
  const entries = Array.isArray(shot?.dialogueEvents) ? shot.dialogueEvents : (Array.isArray(shot?.dialogue) ? shot.dialogue : []);
  for (const d of entries) {
    if (!isObject(d)) continue;
    const line = text(d.targetText ?? d.textTarget ?? d.text);
    if (!line) continue;
    const speaker = text(d.speakerTargetCharacterId ?? d.speaker);
    const mode = text(d.dialogueMode ?? d.mode);
    if (isNarratorName(speaker)) return canonicalNarratorName(speaker);
    if ((!speaker || isNone(speaker)) && isNarratorMode(mode)) return DEFAULT_NARRATOR_NAME;
  }
  return "";
}

// ─────────────────────────── 音色账本 / 工程配置读取(rebuild 目录) ───────────────────────────
// 生成图/角色/character_voice_mapping.json —— gen-character-refs.mjs 产出(keyed by 角色名)。
function readVoiceMapping(pp) {
  const path = join(pp.assetDir("character"), "character_voice_mapping.json");
  const payload = readJsonOptional(path);
  const mapping = isObject(payload?.character_voice_mapping) ? payload.character_voice_mapping : (isObject(payload) ? payload : {});
  const out = new Map();
  for (const [name, value] of Object.entries(mapping)) {
    if (!isObject(value)) continue;
    out.set(normalizeKey(name), {
      voice_source: text(value.voice_source ?? value.voiceSource),
      video_path: text(value.video_path ?? value.videoPath ?? value.reference_video_path ?? value.referenceVideoPath),
      audio_path: text(value.audio_path ?? value.audioPath ?? value.path),
    });
  }
  return out;
}

// 可选旁白音色账本(rebuild 无强制 store;候选:生成图/角色/narrator_voice_mapping.json、转绘/narrator_voice_mapping.json)。
function readNarratorMapping(pp) {
  const candidates = [
    join(pp.assetDir("character"), "narrator_voice_mapping.json"),
    join(pp.redrawPlan, "narrator_voice_mapping.json"),
  ];
  const out = new Map();
  for (const path of candidates) {
    const payload = readJsonOptional(path);
    if (!payload) continue;
    const mapping = isObject(payload?.narrator_voice_mapping) ? payload.narrator_voice_mapping : (isObject(payload) ? payload : {});
    for (const [name, value] of Object.entries(mapping)) {
      if (!isObject(value)) continue;
      out.set(normalizeKey(name), {
        voice_source: text(value.voice_source ?? value.voiceSource),
        audio_path: text(value.audio_path ?? value.audioPath ?? value.path),
      });
    }
  }
  return out;
}

function readProjectConfig(pp) {
  const payload = readJsonOptional(pp.projectJson);
  return isObject(payload?.projectConfig) ? payload.projectConfig : {};
}
function styleText(projectConfig) {
  const visualStyle = projectConfig.visualStyle;
  if (isObject(visualStyle)) return text(visualStyle.description) || text(visualStyle.name);
  return text(visualStyle);
}

// ─────────────────────────── 资产 / 路径解析 ───────────────────────────
function assetKind(asset, id) {
  const t = text(asset?.type).toLowerCase();
  if (t === "character" || t === "scene" || t === "prop") return t;
  const s = text(id).toLowerCase();
  if (s.startsWith("char")) return "character";
  if (s.startsWith("scene")) return "scene";
  if (s.startsWith("prop")) return "prop";
  return "other";
}
function assetName(asset, id) {
  return text(asset?.target?.name ?? asset?.name ?? id);
}
// 设定图:约定扁平 生成图/<id>.png(reference-anchors §2 / validate-redraw);回落类别子目录 + 其它扩展名。
function resolveAssetImage(pp, id, kind) {
  const flat = join(pp.resultAssets, `${id}.png`);
  if (existsSync(flat)) return flat;
  if (kind && kind !== "other") {
    const sub = join(pp.assetDir(kind), `${id}.png`);
    if (existsSync(sub)) return sub;
  }
  for (const ext of [".jpg", ".jpeg", ".webp"]) {
    const p = join(pp.resultAssets, `${id}${ext}`);
    if (existsSync(p)) return p;
  }
  return flat; // 缺图也返回约定路径(保持 @imageN 对齐),调用方已 warning
}
function resolveProjectPath(root, p) {
  const raw = text(p);
  if (!raw) return raw;
  return isAbsolute(raw) ? raw : resolve(root, raw);
}
function auditAssetPath(root, p) {
  try { return relFromRoot(root, p); }
  catch { return resolve(p); } // 用户显式外部参考只记绝对审计路径；final prompt 本身仍严格限制在工程内
}

function mediaTypeForPath(filePath, explicit = "") {
  const normalized = text(explicit).toLowerCase();
  if (["image", "video", "audio"].includes(normalized)) return normalized;
  const ext = extname(filePath).toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return "image";
  if (VIDEO_EXTENSIONS.has(ext)) return "video";
  if (AUDIO_EXTENSIONS.has(ext)) return "audio";
  return "";
}

// ─────────────────────────── 通用小工具(SF 源尾部逐字) ───────────────────────────
function firstExisting(paths) { return paths.find((p) => p && existsSync(p)) || ""; }
function readJson(path) { return JSON.parse(readFileSync(path, "utf8")); }
function readJsonOptional(path) { if (!existsSync(path)) return null; try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; } }
function isObject(value) { return Boolean(value && typeof value === "object" && !Array.isArray(value)); }
function text(value) { return String(value ?? "").trim(); }
function unique(values) { return Array.from(new Set(values.map(text).filter(Boolean))); }
function normalizeKey(value) { return text(value).toLowerCase().replace(/\s+/g, ""); }
function isNone(value) { return ["无", "none", "null", "n/a", "na", ""].includes(normalizeKey(value)); }
function isNarratorName(value) {
  return ["旁白", "narrator", "voiceover", "vo", "v.o.", "画外音", "解说"].includes(normalizeKey(value));
}
function isNarratorMode(value) {
  return ["os", "旁白", "narration", "narrator", "voiceover", "vo", "v.o."].includes(normalizeKey(value));
}
function canonicalNarratorName(value) {
  const raw = text(value);
  const normalized = normalizeKey(raw);
  if (["narrator", "voiceover", "vo", "v.o."].includes(normalized)) return DEFAULT_NARRATOR_NAME;
  return raw || DEFAULT_NARRATOR_NAME;
}

// ═══════════════════════════ CLI ═══════════════════════════
function runCli() {
  if (hasFlag("self-test")) { runSelfTest(); return; }
  const dir = arg("dir") || process.env.SHOTFUN_WORK_DIR;
  const episode = arg("episode", "EP01");
  if (!dir) {
    console.error('用法: node build-video-group-prompts.mjs --dir "<WORK_DIR>" --episode EP01 [--model seedance_2_720p] [--out <路径.json>]\n或自测: node build-video-group-prompts.mjs --self-test');
    process.exit(2);
  }
  let result;
  try {
    result = buildVideoGroupPrompts({ root: dir, episode, model: arg("model", ""), out: arg("out", "") });
  } catch (e) {
    console.error(`[build-video-group-prompts] 失败: ${e?.message || e}`);
    process.exit(1);
  }
  console.log(`[build-video-group-prompts] ✅ ${result.groupCount} 组 → ${result.outputPath}`);
  console.log(`  模型 ${result.model} · 参考上限 ${result.limits.images}图/${result.limits.videos}视频/${result.limits.audio}音频`);
  console.log(`  分镜 ${result.targetShotsPath} · 分组 ${result.unitsPath}`);
  for (const [id, g] of Object.entries(result.groups)) {
    const refs = g.reference_asset_infos;
    const byType = refs.reduce((m, r) => ((m[r.media_type] = (m[r.media_type] || 0) + 1), m), {});
    console.log(`  ${id}: 参考 ${refs.length}(${byType.image || 0}图/${byType.video || 0}视频/${byType.audio || 0}音频)`);
  }
  for (const w of result.warnings) console.warn(`  ⚠ ${w}`);
  for (const f of result.failures) console.error(`  ✗ ${f.unitId}: ${f.error}`);
  if (result.failures.length) process.exit(1);
}

// ─────────────────────────── 免费冒烟自测(零网络·纯本地) ───────────────────────────
function runSelfTest() {
  let pass = 0, fail = 0;
  const check = (name, cond, detail) => {
    if (cond) { pass += 1; console.log(`  ✅ ${name}`); }
    else { fail += 1; console.error(`  ❌ ${name}${detail ? ` → ${detail}` : ""}`); }
  };
  const tmpRoot = arg("tmp", join(process.env.SCRATCHPAD_DIR || tmpdir(), `bvgp-selftest-${process.pid}`));
  const ep = "EP01";
  const W = (rel, obj) => { const abs = join(tmpRoot, rel); mkdirSync(dirname(abs), { recursive: true }); writeFileSync(abs, typeof obj === "string" ? obj : JSON.stringify(obj, null, 2), "utf8"); };
  const touch = (rel) => { const abs = join(tmpRoot, rel); mkdirSync(dirname(abs), { recursive: true }); writeFileSync(abs, "x"); };

  console.log("[build-video-group-prompts self-test]");
  try {
    // 资产账本:2 角色 + 1 场景 + 1 道具
    W("转绘/asset_registry.json", { assets: [
      { id: "char_lin", type: "character", target: { name: "林小满" } },
      { id: "char_lu", type: "character", target: { name: "陆沉" } },
      { id: "scene_cafe", type: "scene", target: { name: "咖啡馆" } },
      { id: "prop_phone", type: "prop", target: { name: "手机" } },
    ]});
    // 设定图(扁平 生成图/<id>.png)
    for (const id of ["char_lin", "char_lu", "scene_cafe", "prop_phone"]) touch(`生成图/${id}.png`);
    // 音色账本:林小满有参考视频 + 音频(音色一致性 + 说话音频)
    touch("生成图/角色/林小满/ref_video.mp4");
    touch("生成图/角色/林小满/voice.wav");
    W("生成图/角色/character_voice_mapping.json", { character_voice_mapping: {
      "林小满": { voice_source: "参考视频音色", video_path: "生成图/角色/林小满/ref_video.mp4", audio_path: "生成图/角色/林小满/voice.wav", updated_at: "t" },
    }});
    // 旁白账本
    touch("生成图/角色/旁白.wav");
    W("生成图/角色/narrator_voice_mapping.json", { narrator_voice_mapping: {
      "旁白": { voice_source: "旁白音色文件", audio_path: "生成图/角色/旁白.wav" },
    }});
    // 工程配置:风格
    W(".shotfun/project.json", { projectConfig: { visualStyle: { description: "polished Western K-drama look" } } });
    // 分镜:2 镜(林小满说话 + 旁白 OS)，使用完整 ShotFun 目标分镜契约。
    const shotCore = (actor, action, endState) => ({
      actionSequence: { startState: `${actor} 在动作起点`, beats: [{ timing: "本镜头中段", actor, action, contact: "按剧情接触道具；无接触时明确为无", bodyWeight: "重心随动作自然转移", handAction: "双手动作明确且不互换", gaze: "视线跟随动作目标", breathing: "自然呼吸，按对白模式控制嘴部", visibleConsequence: endState }], endState },
      blockingSpatialRelation: `${actor} 与场景、道具、镜头的距离和视线明确，谁能看见/听见谁不含糊`,
      performanceState: { objective: "完成本镜头动作目标", posture: "自然姿态并随动作转移重心", eyes: "视线有明确焦点", eyelids: "自然眨眼", mouth: "按对白模式说话或保持静默", breathing: "自然呼吸可见", emotionChange: "表情随动作结果发生可见变化", gestureRhythm: "手势有起承转合，不循环" },
      framingComposition: "中景，主体和关键道具均清晰入画，前中后景关系明确",
      cameraMovement: "平视稳定机位，从动作起点构图到动作结束构图，运镜有明确终点",
      lightingColor: "室内实际灯光从画面左前方照明，暖色主光与自然阴影",
      audioObservation: "房间环境声、衣料声、脚步或道具接触声与动作同步",
      postProductionTransitions: "镜头动作完成后硬切，不在动作中间切断",
      storyFunction: "推进人物关系并为下一镜头建立状态",
      mustNotMisread: ["不得把完整动作压缩成静止摆拍", "不得循环同一手势"],
    });
    W(`转绘/${ep}/target_shots.json`, { schemaVersion: "target_shots.v1", promptContractVersion: SHOTFUN_TARGET_CONTRACT_VERSION, shots: [
      { id: "t1", sourceShotId: "s1", timeRange: { start: 0, end: 6 }, visualAction: "Lin walks in", characterIds: ["char_lin"], sceneId: "scene_cafe", assetIds: ["scene_cafe", "char_lin"],
        ...shotCore("char_lin", "推门、迈步进入并在桌边停下", "char_lin 已在桌边站稳"),
        dialogue: [{ speaker: "char_lin", textTarget: "Hello.", mode: "dialogue" }] },
      { id: "t2", sourceShotId: "s2", timeRange: { start: 6, end: 12 }, visualAction: "Lu answers phone", characterIds: ["char_lu"], sceneId: "scene_cafe", assetIds: ["scene_cafe", "char_lu", "prop_phone"],
        ...shotCore("char_lu", "伸手拿起 prop_phone、移到耳边并听", "char_lu 握住 prop_phone 贴近耳边"),
        dialogue: [{ speaker: "旁白", textTarget: "She hesitated.", mode: "os" }] },
    ]});
    // 分组:一段吃两镜,assets 并集顺序 = scene_cafe, char_lin, char_lu, prop_phone
    W(`转绘/${ep}/generation_units.json`, { schemaVersion: "generation_units.v1", sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION, episodeId: ep, videoModel: "seedance_2_720p", units: [
      { id: "unit_01", targetShotIds: ["t1", "t2"], seconds: 12, refStrategy: "B",
        sourceVideoRequired: true, sourceVideoMode: "identity-suppressed", sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION,
        sourceRange: { start: 0, end: 12 },
        assets: ["scene_cafe", "char_lin", "char_lu", "prop_phone"],
        timeBlocks: [{ start: 0, end: 6, targetShotIds: ["t1"] }, { start: 6, end: 12, targetShotIds: ["t2"] }] },
    ]});

    const result = buildVideoGroupPrompts({ root: tmpRoot, episode: ep });
    const g = result.groups.unit_01;
    check("1 产出 1 组", result.groupCount === 1 && g, JSON.stringify({ n: result.groupCount }));
    check("2 无失败", result.failures.length === 0, JSON.stringify(result.failures));
    check("3 输出文件落盘", existsSync(result.outputPath));

    const refs = g?.reference_asset_infos || [];
    const images = refs.filter((r) => r.media_type === "image");
    const videos = refs.filter((r) => r.media_type === "video");
    const audios = refs.filter((r) => r.media_type === "audio");
    // 4 图片按 unit.assets 顺序 → @image1..@image4 对齐
    check("4 @imageN 按 assets 顺序", images.length === 4 &&
      images[0].asset_id === "scene_cafe" && images[0].marker === "@image1" &&
      images[1].asset_id === "char_lin" && images[1].marker === "@image2" &&
      images[3].marker === "@image4", JSON.stringify(images.map((r) => [r.asset_id, r.marker])));
    // 5 源片动作参考固定 @video1；角色音色视频从 @video2 开始。
    check("5 源片 @video1 + 角色视频 @video2", videos.length === 2 &&
      videos[0].kind === "source-motion" && videos[0].marker === "@video1" &&
      videos[1].kind === "character" && videos[1].marker === "@video2" &&
      g.prompt.includes("@video1 is the required identity-suppressed source-video replication reference") &&
      g.prompt.includes("Never use its actor face"),
      JSON.stringify({ videos, hasRule: g.prompt.includes("source-video replication reference") }));
    // 6 旁白音频 + 林小满说话音频都在(audio 上限 3 内),音色-only 话术正确
    check("6 旁白 + 角色音频注入", audios.length === 2 &&
      audios.some((a) => a.kind === "narrator") &&
      g.prompt.includes("Use @audio") && g.prompt.includes("for timbre only"),
      JSON.stringify(audios.map((a) => [a.kind, a.marker])));
    // 7 固定版本 + 五段固定顺序 + 目标风格
    const order = ["Target localization:", "Reference bindings:", "Continuity:", "Detailed local-time execution script:", "Negative constraints:"].map((s) => g.prompt.indexOf(s));
    check("7 Prompt-Core 版本/固定结构", g.prompt.startsWith(`Prompt-Core-Version: ${SHOTFUN_PROMPT_CORE_VERSION}`) &&
      order.every((n) => n >= 0) && order.every((n, i) => i === 0 || n > order[i - 1]) &&
      g.prompt.includes("polished Western K-drama look"), JSON.stringify(order));
    // 8 参考绑定 + 完整动作/表演/重心/手部/误读禁令
    check("8 完整 ShotFun 执行脚本", g.prompt.includes("@image1 is the localized scene keyframe for 咖啡馆") &&
      g.prompt.includes("Action chain — start:") && g.prompt.includes("body weight=") &&
      g.prompt.includes("hands=") && g.prompt.includes("Must not misread:"), g.prompt.slice(0, 240));
    // 9 无 NaN/undefined 脏值
    check("9 无脏值", !/\b(NaN|undefined)\b/.test(g.prompt));
    const manifest = JSON.parse(readFileSync(result.promptManifestPath, "utf8"));
    check("9b final prompt + manifest 源片契约落盘", existsSync(join(tmpRoot, `转绘/${ep}/提示词/final/unit_01.prompt.txt`)) &&
      manifest.sourceReferencePolicyVersion === REDRAW_SOURCE_REFERENCE_VERSION &&
      manifest.units[0]?.assets?.some((a) => a.kind === "source-motion" && a.marker === "@video1" && a.required === true));
    // 10 参考上限从 task-registry 读(seedance_2_720p = 9/3/3)
    check("10 上限来自 task-registry", result.limits.images === 9 && result.limits.videos === 3 && result.limits.audio === 3,
      JSON.stringify(result.limits));

    // 11 模型不支持视频参考时必须硬失败，不能把源片 @video1 静默裁掉。
    const low = buildVideoGroupPrompts({ root: tmpRoot, episode: ep, model: "kling_3_omni", out: `转绘/${ep}/提示词/low.json` });
    check("11 refVideos=0 模型被硬拦",
      low.limits.videos === 0 && low.groupCount === 0 && low.failures.some((f) => /不支持视频参考/.test(f.error)),
      JSON.stringify({ limits: low.limits, failures: low.failures }));

    // 12 缺镜头 → 记 failure 但不崩,其余仍产出
    W(`转绘/${ep}/generation_units.json`, { schemaVersion: "generation_units.v1", sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION, episodeId: ep, videoModel: "seedance_2_720p", units: [
      { id: "unit_bad", targetShotIds: ["t1", "t_missing"], seconds: 6, refStrategy: "B", sourceVideoRequired: true, sourceVideoMode: "identity-suppressed", sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION, sourceRange: { start: 0, end: 6 }, assets: ["char_lin"], timeBlocks: [] },
      { id: "unit_ok", targetShotIds: ["t2"], seconds: 6, refStrategy: "B", sourceVideoRequired: true, sourceVideoMode: "identity-suppressed", sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION, sourceRange: { start: 6, end: 12 }, assets: ["char_lu"], timeBlocks: [] },
    ]});
    const r2 = buildVideoGroupPrompts({ root: tmpRoot, episode: ep, out: `转绘/${ep}/提示词/r2.json` });
    check("12 缺镜头如实上报+其余产出", r2.failures.length === 1 && r2.failures[0].unitId === "unit_bad" &&
      r2.groups.unit_ok && !r2.groups.unit_bad, JSON.stringify(r2.failures));
  } catch (e) {
    check("自测运行未抛异常", false, e?.stack || e?.message || String(e));
  } finally {
    try { rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* 忽略清理失败 */ }
  }

  console.log(`[build-video-group-prompts self-test] ${pass} 过 / ${fail} 挂`);
  process.exit(fail ? 1 : 0);
}

// 直接运行本文件才执行 CLI(被 import 时零副作用)。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
