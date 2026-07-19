#!/usr/bin/env node
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".m4v"]);
const AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".m4a", ".aac"]);
const CHARACTER_REFERENCE_VIDEO_SOURCE = "参考视频音色";
const DEFAULT_NARRATOR_NAME = "旁白";
const NARRATOR_REFERENCE_SUBTYPE = "旁白说话声音";
const MAX_REFERENCE_IMAGES = 9;
const MAX_REFERENCE_VIDEOS = 3;
const MAX_REFERENCE_AUDIO = 3;
const DEFAULT_BATCH_CONCURRENCY = 15;
const STYLE_PREFIX = "不要字幕，不要背景音乐";
const VOICE_CONSISTENCY =
  "人物说话音色与参考音频视频完全一致，但台词严格以分镜中的为准，不要重复参考音频视频中的台词。视频全程禁止出现外形、着装、配饰完全一致的人物，禁止生成同款分身、双胞胎效果，同一画面中仅保留单个对应人物，不出现人物重复复刻。";
const REQUIREMENT =
  "要求：注意透视关系，人物、场景、道具比列协调。增加必要的音效和对白。依据需要演绎场景和道具的大小方位和方向，人物要完全一致。人物的心理 OS 要有声音，但是嘴不要动。场景参考图中有多个视角，请你灵活理解。不要让台词结束在最后一秒。要把台词完整说完，之后还有 至少0.5s时间。";

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(error?.stack || error?.message || String(error));
    process.exitCode = 1;
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(requiredArg(args, "project-root"));
  const episodes = resolveRequestedEpisodes(args, projectRoot);
  const writeLegacy = args["no-legacy"] !== "1" && args["no-legacy"] !== "true";
  const concurrency = positiveInteger(
    firstArg(args, "concurrency") ??
      firstArg(args, "video-prompt-build-concurrency"),
    DEFAULT_BATCH_CONCURRENCY,
  );

  const result =
    episodes.length === 1
      ? buildVideoGroupPrompts({
          projectRoot,
          episode: episodes[0],
          writeLegacy,
        })
      : await runBatchWithProgress({
          projectRoot,
          episodes,
          concurrency,
          writeLegacy,
        });
  console.log(JSON.stringify(result, null, 2));
  if (result.failures?.length) {
    process.exitCode = 1;
  }
}

async function runBatchWithProgress({
  projectRoot,
  episodes,
  concurrency,
  writeLegacy,
}) {
  console.error(
    `Building video prompt files concurrently: ${episodes.length} episodes, max concurrency ${Math.min(
      concurrency,
      episodes.length,
    )}.`,
  );
  return buildVideoGroupPromptsBatch({
    projectRoot,
    episodes,
    concurrency,
    writeLegacy,
  });
}

export async function buildVideoGroupPromptsBatch({
  projectRoot,
  episodes,
  concurrency = DEFAULT_BATCH_CONCURRENCY,
  writeLegacy = true,
}) {
  const normalizedEpisodes = uniqueEpisodeNumbers(episodes);
  if (normalizedEpisodes.length === 0) {
    throw new Error("No episodes were provided for batch video prompt build");
  }
  const limit = Math.max(
    1,
    positiveInteger(concurrency, DEFAULT_BATCH_CONCURRENCY),
  );
  const results = await mapLimit(normalizedEpisodes, limit, async (episode) => {
    try {
      const result = await runEpisodeWorker({
        projectRoot,
        episode,
        writeLegacy,
      });
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        episode: episodeLabel(episode),
        error: error?.message || String(error),
      };
    }
  });
  const successes = results.filter((result) => result.ok);
  const failures = results.filter((result) => !result.ok);
  return {
    mode: "batch",
    episodeCount: normalizedEpisodes.length,
    requestedConcurrency: limit,
    actualConcurrency: Math.min(limit, normalizedEpisodes.length),
    successes,
    failures,
  };
}

export function buildVideoGroupPrompts({
  projectRoot,
  episode,
  writeLegacy = true,
}) {
  const groupingPath =
    firstExistingPath(projectRoot, [
      visibleGroupingPath(episode),
      legacySpacedVisibleGroupingPath(episode),
      `视频片段/分组方案/video_group_part${pad2(episode)}.json`,
      `.shotfun/runs/scene_groups/video_group_part${pad2(episode)}.json`,
      `output/scene_groups/video_group_part${pad2(episode)}.json`,
    ]) ?? visibleGroupingPath(episode);
  const storyboardPath =
    firstExistingPath(projectRoot, [
      `分镜/storyboard-EP${pad2(episode)}.json`,
      `分镜/EP${pad2(episode)}.json`,
      `assets/script/voice_scenes_out_part${pad2(episode)}.json`,
      `assets/script/storyboard_part${pad2(episode)}.json`,
    ]) ?? `分镜/EP${pad2(episode)}.json`;

  const grouping = readJson(projectRoot, groupingPath);
  const storyboard = readJson(projectRoot, storyboardPath);
  const projectConfig = readProjectConfig(projectRoot);
  const assetIndex = buildAssetIndex(projectRoot);
  const compatibility = readLatestCompatibilityIndex(projectRoot);
  const assetDefinitions = readAssetDefinitions(projectRoot, compatibility);
  const ignoredAssets = readIgnoredMissingReferenceMap(projectRoot);
  const voiceMapping = readVoiceMapping(projectRoot);
  const narratorVoiceMapping = readNarratorVoiceMapping(projectRoot);
  const wardrobeEntries = readWardrobeEntries(projectRoot, episode);
  assertSuggestedWardrobeReady({
    assetIndex,
    episode,
    storyboard,
    storyboardPath,
    wardrobeEntries,
  });
  const scenesById = new Map(
    storyboardSceneRecords(storyboard).map((scene) => [sceneId(scene), scene]),
  );
  const entries = groupingEntries(grouping);
  const output = {};

  for (const [groupKey, groupValue] of entries) {
    const shotIds = groupShotIds(groupValue);
    const shots = shotIds
      .map((shotId) => scenesById.get(shotId))
      .filter(Boolean);
    if (shots.length !== shotIds.length) {
      const missing = shotIds.filter((shotId) => !scenesById.has(shotId));
      throw new Error(
        `${groupKey} references missing storyboard shots: ${missing.join(", ")}`,
      );
    }
    const referenceAssetInfos = buildReferenceAssetInfos({
      projectRoot,
      episode,
      shots,
      assetIndex,
      assetDefinitions,
      ignoredAssets,
      voiceMapping,
      narratorVoiceMapping,
      wardrobeEntries,
    });
    output[groupKey] = {
      prompt: buildPrompt(projectConfig, referenceAssetInfos, shots),
      reference_asset_infos: referenceAssetInfos,
      updated_at: 0,
    };
  }

  const visibleOutputPath = visibleVideoPromptPath(episode);
  writeJson(projectRoot, visibleOutputPath, output);
  if (writeLegacy) {
    writeJson(
      projectRoot,
      `.shotfun/runs/video_groups/video_group_prompt_part${pad2(episode)}.json`,
      output,
    );
  }
  return {
    episode: episodeLabel(episode),
    groupingPath,
    storyboardPath,
    outputPath: visibleOutputPath,
    groupCount: Object.keys(output).length,
  };
}

function buildReferenceAssetInfos({
  projectRoot,
  episode,
  shots,
  assetIndex,
  assetDefinitions,
  ignoredAssets,
  voiceMapping,
  narratorVoiceMapping,
  wardrobeEntries,
}) {
  const references = [];
  const characterNames = unique(
    shots.flatMap((shot) => nameList(shot.characters ?? shot.character_list)),
  ).filter((name) => !isIgnoredAsset(ignoredAssets, "character", name));
  const sceneNames = unique(
    shots.flatMap((shot) =>
      nameList(shot.set ?? shot.scene ?? shot.scenes ?? shot.scene_list),
    ),
  ).filter((name) => !isIgnoredAsset(ignoredAssets, "scene", name));
  const propNames = unique(
    shots.flatMap((shot) => nameList(shot.props ?? shot.prop_list)),
  ).filter((name) => !isIgnoredAsset(ignoredAssets, "prop", name));
  const speakingCharacters = unique(
    shots.flatMap((shot) => {
      const speaker = text(
        shot.narrator_instructions ?? shot.speaker ?? shot.character,
      );
      const voiceType = text(shot.voice_type);
      const voiceContent = text(shot.voice_content);
      if (
        !speaker ||
        isNone(speaker) ||
        isNone(voiceType) ||
        isNone(voiceContent) ||
        isNarratorName(speaker)
      ) {
        return [];
      }
      return [speaker];
    }),
  );
  const speakingCharacterKeys = new Set(speakingCharacters.map(normalizeKey));
  const characterSceneCounts = countCharacterScenes(shots);
  references.push(
    ...buildNarratorAudioReferences({
      shots,
      assetIndex,
      voiceMapping,
      narratorVoiceMapping,
    }),
  );
  const characterBundles = characterNames.map((characterName, index) => {
    const voice = voiceMapping.get(normalizeKey(characterName));
    const matchedWardrobeEntries = findWardrobeEntriesForCharacterAndShots(
      wardrobeEntries,
      episode,
      characterName,
      shots,
    );
    const missingWardrobeImages = [];
    const wardrobeImageReferences = matchedWardrobeEntries.flatMap((entry) => {
      const wardrobePath = findWardrobeImage(
        assetIndex,
        episode,
        characterName,
        shots,
        entry,
      );
      if (!wardrobePath) {
        missingWardrobeImages.push(entry);
        return [];
      }
      return [
        buildCharacterImageReference({
          characterName,
          voiceSource: voice?.voice_source ?? "",
          wardrobePath,
          wardrobeEntry: entry,
          threeViewPath: "",
          mainPath: "",
        }),
      ].filter(Boolean);
    });
    if (missingWardrobeImages.length > 0) {
      throw new Error(
        `Wardrobe image missing for ${characterName} in ${episodeLabel(
          episode,
        )}: ${missingWardrobeImages
          .map((entry) => `${entry.fromSc}-${entry.toSc}`)
          .join(", ")}. Generate wardrobe images under 资产/换装/${episodeLabel(
          episode,
        )}/ before building video prompts.`,
      );
    }
    if (wardrobeImageReferences.length === 0 && wardrobeEntries.length === 0) {
      const wardrobePath = findWardrobeImage(
        assetIndex,
        episode,
        characterName,
        shots,
      );
      if (wardrobePath) {
        wardrobeImageReferences.push(
          buildCharacterImageReference({
            characterName,
            voiceSource: voice?.voice_source ?? "",
            wardrobePath,
            wardrobeEntry: null,
            threeViewPath: "",
            mainPath: "",
          }),
        );
      }
    }
    const threeViewPath = findCharacterThreeView(assetIndex, characterName);
    const mainPath = findCharacterMainImage(assetIndex, characterName);
    const referenceVideo = findCharacterReferenceVideo(
      assetIndex,
      characterName,
    );
    const audioPath = usableCharacterVoiceAudioPath({
      projectRoot,
      assetIndex,
      characterName,
      voice,
    });
    return {
      name: characterName,
      key: normalizeKey(characterName),
      index,
      sceneCount: characterSceneCounts.get(normalizeKey(characterName)) ?? 0,
      wardrobeImages: wardrobeImageReferences,
      video:
        wardrobeImageReferences.length === 0 &&
        voice?.voice_source === CHARACTER_REFERENCE_VIDEO_SOURCE &&
        referenceVideo
          ? {
              kind: "character",
              name: characterName,
              path: referenceVideo,
              reference_subtype: "角色参考视频",
              media_type: "video",
              requires_asset: true,
              voice_role_name: characterName,
              voice_source: voice.voice_source,
            }
          : null,
      image: buildCharacterImageReference({
        characterName,
        voiceSource: voice?.voice_source ?? "",
        wardrobePath: "",
        wardrobeEntry: null,
        threeViewPath,
        mainPath,
      }),
      audio: audioPath
        ? {
            kind: "character",
            name: characterName,
            path: audioPath,
            reference_subtype: "角色说话声音",
            media_type: "audio",
            requires_asset: false,
            voice_role_name: characterName,
            voice_source: voice?.voice_source ?? "",
          }
        : null,
    };
  });
  const videoRolesToKeep = referenceVideoRoleKeysToKeep(characterBundles);

  for (const bundle of characterBundles) {
    if (bundle.wardrobeImages.length > 0) {
      references.push(...bundle.wardrobeImages);
      if (bundle.audio) {
        references.push({ ...bundle.audio, required: true });
      }
      continue;
    }
    if (bundle.video && videoRolesToKeep.has(bundle.key)) {
      references.push(bundle.video);
      continue;
    }
    if (bundle.image) {
      references.push(bundle.image);
    }
    if (
      bundle.audio &&
      (bundle.video || speakingCharacterKeys.has(bundle.key))
    ) {
      references.push(bundle.audio);
    }
  }

  for (const sceneName of sceneNames) {
    const scene = assetDefinitions.scenes.find((item) =>
      definitionMatches(item, sceneName),
    );
    const scenePath = findSceneImage(assetIndex, episode, sceneName, scene);
    if (scenePath) {
      references.push({
        kind: "scene",
        name: sceneName,
        path: scenePath,
        reference_subtype: "场景参考图",
        media_type: "image",
        requires_asset: true,
      });
    }
  }

  for (const propName of propNames) {
    const prop = assetDefinitions.props.find((item) =>
      definitionMatches(item, propName),
    );
    const propPath = findPropImage(assetIndex, propName, prop);
    if (propPath) {
      references.push({
        kind: "prop",
        name: propName,
        path: propPath,
        reference_subtype: "道具参考图",
        media_type: "image",
        requires_asset: true,
      });
    }
  }

  return normalizeReferenceInfos(
    limitReferenceInfos(uniqueReferenceInfos(references), characterSceneCounts),
  );
}

function usableCharacterVoiceAudioPath({
  projectRoot,
  assetIndex,
  characterName,
  voice,
}) {
  const mappedAudioPath = text(voice?.audio_path ?? voice?.audioPath);
  if (mappedAudioPath && projectFileExists(projectRoot, mappedAudioPath)) {
    return mappedAudioPath;
  }
  return findCharacterVoice(assetIndex, characterName);
}

function projectFileExists(projectRoot, value) {
  const raw = text(value);
  if (!raw) return false;
  const absolutePath = path.isAbsolute(raw)
    ? raw
    : path.resolve(projectRoot, raw);
  return existsSync(absolutePath);
}

function buildNarratorAudioReferences({
  shots,
  assetIndex,
  voiceMapping,
  narratorVoiceMapping,
}) {
  const narratorNames = unique(shots.map(narratorNameFromShot));
  return narratorNames.map((narratorName) => {
    const voice =
      narratorVoiceMapping.get(normalizeKey(narratorName)) ??
      narratorVoiceMapping.get(normalizeKey(DEFAULT_NARRATOR_NAME)) ??
      voiceMapping.get(normalizeKey(narratorName)) ??
      voiceMapping.get(normalizeKey(DEFAULT_NARRATOR_NAME));
    const audioPath =
      voice?.audio_path || findNarratorVoice(assetIndex, narratorName);
    if (!audioPath) {
      throw new Error(
        `Storyboard uses narrator voice "${narratorName}" but no confirmed narrator audio was found. ` +
          `Add one audio file under 资产/旁白/音色/ or record it in 资产/旁白/音色/narrator_voice_mapping.json before building group video prompts.`,
      );
    }
    return {
      kind: "narrator",
      name: narratorName,
      path: audioPath,
      reference_subtype: NARRATOR_REFERENCE_SUBTYPE,
      media_type: "audio",
      requires_asset: false,
      voice_role_name: narratorName,
      voice_source: voice?.voice_source || "旁白音色文件",
      required: true,
    };
  });
}

function narratorNameFromShot(shot) {
  const speaker = text(
    shot.narrator_instructions ?? shot.speaker ?? shot.character,
  );
  const voiceType = text(shot.voice_type);
  const voiceContent = text(shot.voice_content);
  if (isNone(voiceType) || isNone(voiceContent)) return "";
  if (isNarratorName(speaker)) return canonicalNarratorName(speaker);
  if ((!speaker || isNone(speaker)) && isNarratorVoiceType(voiceType)) {
    return DEFAULT_NARRATOR_NAME;
  }
  return "";
}

function buildCharacterImageReference({
  characterName,
  voiceSource,
  wardrobePath,
  wardrobeEntry,
  threeViewPath,
  mainPath,
}) {
  const characterPath = wardrobePath || threeViewPath || mainPath;
  if (!characterPath) return null;
  const wardrobeName = wardrobeEntry
    ? wardrobeAssetNameFromEntry(wardrobeEntry)
    : characterName;
  return {
    kind: "character",
    name: wardrobePath ? wardrobeName : characterName,
    path: characterPath,
    reference_subtype: wardrobePath
      ? wardrobeReferenceSubtype(characterPath)
      : threeViewPath
        ? "角色三视图"
        : "角色主图",
    media_type: "image",
    requires_asset: true,
    voice_role_name: characterName,
    voice_source: voiceSource,
    wardrobe_base_role_name: wardrobePath ? characterName : "",
    wardrobe_from_sc: wardrobeEntry?.fromSc ?? "",
    wardrobe_to_sc: wardrobeEntry?.toSc ?? "",
  };
}

function countCharacterScenes(shots) {
  const counts = new Map();
  for (const shot of shots) {
    const names = unique(nameList(shot.characters ?? shot.character_list));
    for (const name of names) {
      const key = normalizeKey(name);
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

function referenceVideoRoleKeysToKeep(characterBundles) {
  const videoBundles = characterBundles.filter(
    (bundle) => bundle.video && bundle.key,
  );
  if (videoBundles.length <= MAX_REFERENCE_VIDEOS) {
    return new Set(videoBundles.map((bundle) => bundle.key));
  }
  return new Set(
    [...videoBundles]
      .sort((left, right) => {
        if (left.sceneCount !== right.sceneCount)
          return right.sceneCount - left.sceneCount;
        if (left.index !== right.index) return left.index - right.index;
        return left.name.localeCompare(right.name);
      })
      .slice(0, MAX_REFERENCE_VIDEOS)
      .map((bundle) => bundle.key),
  );
}

function buildPrompt(projectConfig, referenceAssetInfos, shots) {
  const lines = [
    composeReferenceLine(referenceAssetInfos),
    referenceAssetInfos.some(
      (asset) => asset.media_type === "audio" || asset.media_type === "video",
    )
      ? `${STYLE_PREFIX}，${VOICE_CONSISTENCY}`
      : STYLE_PREFIX,
    styleText(projectConfig) ? `画面风格：${styleText(projectConfig)}` : "",
    REQUIREMENT,
    JSON.stringify(shots.length === 1 ? shots[0] : shots, null, 2),
  ].filter(Boolean);
  return lines.join("\n");
}

function composeReferenceLine(assetInfos) {
  if (assetInfos.length === 0) return "";
  return `参考信息说明：${assetInfos.map(referenceSegment).join("；")}`;
}

function referenceSegment(asset) {
  const token = tokenLabel(asset.image_token, asset.media_type);
  const name = asset.name || path.basename(asset.path);
  if (asset.media_type === "video") {
    return `${token}是（角色：${name}，角色音色要与${token}保持一致，但台词不要用${token}中的）`;
  }
  if (asset.media_type === "audio") {
    const voiceName = asset.voice_role_name || name;
    if (
      asset.kind === "narrator" ||
      asset.reference_subtype === NARRATOR_REFERENCE_SUBTYPE
    ) {
      return `${token}是（旁白：${voiceName} 的说话声音，只参考音色不要重复音频中的台词。）`;
    }
    return `${token}是（角色：${voiceName} 的说话声音，只参考音色不要重复音频中的台词。）`;
  }
  if (asset.kind === "character") {
    return `${token}是（角色：${name}）`;
  }
  if (asset.kind === "scene") {
    return `${token}是（场景：${name}）`;
  }
  if (asset.kind === "prop") {
    return `${token}是（道具：${name}）`;
  }
  return `${token}是（参考图：${name}）`;
}

function tokenLabel(token, mediaType) {
  const match = /^(image|video|audio)_(\d+)$/i.exec(token ?? "");
  const index = Number.parseInt(match?.[2] ?? "1", 10) || 1;
  if ((match?.[1] ?? mediaType) === "video") return `视频${index}`;
  if ((match?.[1] ?? mediaType) === "audio") return `音频${index}`;
  return `图${index}`;
}

function normalizeReferenceInfos(references) {
  const counters = { image: 0, video: 0, audio: 0 };
  return references.flatMap((reference) => {
    const mediaType = mediaTypeForPath(reference.path, reference.media_type);
    if (!mediaType) return [];
    counters[mediaType] += 1;
    return [
      {
        kind: reference.kind || "other",
        name: reference.name || path.basename(reference.path),
        path: reference.path,
        reference_type: reference.reference_type || "",
        reference_subtype: reference.reference_subtype || "",
        media_type: mediaType,
        reference_media_type: mediaType,
        image_token: `${mediaType === "image" ? "image" : mediaType}_${counters[mediaType]}`,
        requires_asset:
          typeof reference.requires_asset === "boolean"
            ? reference.requires_asset
            : mediaType === "image" || mediaType === "video",
        voice_role_name: reference.voice_role_name || "",
        voice_source: reference.voice_source || "",
        wardrobe_base_role_name: reference.wardrobe_base_role_name || "",
        wardrobe_from_sc: reference.wardrobe_from_sc || "",
        wardrobe_to_sc: reference.wardrobe_to_sc || "",
      },
    ];
  });
}

function limitReferenceInfos(references, characterSceneCounts = new Map()) {
  const audioRolesToKeep = audioRoleKeysToKeep(
    references,
    characterSceneCounts,
  );
  const counts = { image: 0, video: 0 };
  return references.filter((reference) => {
    const mediaType = mediaTypeForPath(reference.path, reference.media_type);
    if (!mediaType) return false;
    if (mediaType === "audio") {
      const roleKey = normalizeKey(reference.voice_role_name || reference.name);
      return !roleKey || audioRolesToKeep.has(roleKey);
    }
    counts[mediaType] += 1;
    if (mediaType === "image") return counts[mediaType] <= MAX_REFERENCE_IMAGES;
    if (mediaType === "video") return counts[mediaType] <= MAX_REFERENCE_VIDEOS;
    return true;
  });
}

function audioRoleKeysToKeep(references, characterSceneCounts) {
  const audioEntries = references
    .map((reference, index) => ({
      reference,
      index,
      roleKey: normalizeKey(reference.voice_role_name || reference.name),
    }))
    .filter(
      ({ reference, roleKey }) =>
        mediaTypeForPath(reference.path, reference.media_type) === "audio" &&
        roleKey,
    );
  if (audioEntries.length <= MAX_REFERENCE_AUDIO) {
    return new Set(audioEntries.map((entry) => entry.roleKey));
  }
  const requiredEntries = audioEntries.filter(
    (entry) => entry.reference.required,
  );
  const optionalSlots = Math.max(
    0,
    MAX_REFERENCE_AUDIO - requiredEntries.length,
  );
  const optionalEntries = audioEntries.filter(
    (entry) => !entry.reference.required,
  );
  return new Set(
    [
      ...requiredEntries.slice(0, MAX_REFERENCE_AUDIO),
      ...optionalEntries
        .sort((left, right) => {
          const leftCount = characterSceneCounts.get(left.roleKey) ?? 0;
          const rightCount = characterSceneCounts.get(right.roleKey) ?? 0;
          if (leftCount !== rightCount) return rightCount - leftCount;
          if (left.index !== right.index) return left.index - right.index;
          return left.roleKey.localeCompare(right.roleKey);
        })
        .slice(0, optionalSlots),
    ].map((entry) => entry.roleKey),
  );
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

function readAssetDefinitions(projectRoot, compatibility = null) {
  return {
    characters: mergeCompatibilityIds(
      assetRecords(
        readJsonOptional(projectRoot, "资产/角色/角色定义.json"),
        "characters",
      ),
      compatibility?.assets?.characters,
    ),
    scenes: mergeCompatibilityIds(
      assetRecords(
        readJsonOptional(projectRoot, "资产/场景/场景定义.json"),
        "scenes",
      ),
      compatibility?.assets?.scenes,
    ),
    props: mergeCompatibilityIds(
      assetRecords(
        readJsonOptional(projectRoot, "资产/道具/道具定义.json"),
        "props",
      ),
      compatibility?.assets?.props,
    ),
  };
}

function mergeCompatibilityIds(records, compatibilityRecords) {
  if (
    !Array.isArray(compatibilityRecords) ||
    compatibilityRecords.length === 0
  ) {
    return records;
  }
  return records.map((record) => {
    const name = text(record.name ?? record.canonical_name);
    const match = compatibilityRecords.find(
      (item) => normalizeKey(item?.name) === normalizeKey(name),
    );
    if (!match) return record;
    return {
      ...record,
      id: record.id ?? match.id,
      legacy_id: match.id,
      aliases: unique([...nameList(record.aliases), text(match.id)]),
    };
  });
}

function readLatestCompatibilityIndex(projectRoot) {
  const migrationRoot = path.join(
    projectRoot,
    ".shotfun/runs/prompt_contract_migration",
  );
  if (!existsSync(migrationRoot)) return null;
  let candidates = [];
  try {
    candidates = readdirSync(migrationRoot)
      .map((entry) =>
        path.join(
          ".shotfun/runs/prompt_contract_migration",
          entry,
          "compatibility-index.json",
        ),
      )
      .filter((relativePath) =>
        existsSync(path.join(projectRoot, relativePath)),
      )
      .sort();
  } catch {
    return null;
  }
  const latest = candidates.at(-1);
  return latest ? readJsonOptional(projectRoot, latest) : null;
}

function assetRecords(payload, kind) {
  if (Array.isArray(payload)) return payload.filter(isObject);
  if (!isObject(payload)) return [];
  if (kind === "characters")
    return arrayValue(payload.characters ?? payload.roles ?? payload.items);
  if (kind === "scenes")
    return arrayValue(payload.scenes ?? payload.sets ?? payload.items);
  return arrayValue(payload.props ?? payload.prop_assets ?? payload.items);
}

function readVoiceMapping(projectRoot) {
  const payload = readJsonOptional(
    projectRoot,
    "资产/角色/音色/character_voice_mapping.json",
  );
  const mapping = isObject(payload?.character_voice_mapping)
    ? payload.character_voice_mapping
    : {};
  return new Map(
    Object.entries(mapping).flatMap(([name, value]) => {
      if (!isObject(value)) return [];
      return [
        [
          normalizeKey(name),
          {
            voice_source: text(value.voice_source ?? value.voiceSource),
            audio_path: text(value.audio_path ?? value.audioPath ?? value.path),
            reference_video_path: text(
              value.reference_video_path ?? value.referenceVideoPath,
            ),
          },
        ],
      ];
    }),
  );
}

function readNarratorVoiceMapping(projectRoot) {
  const payload = readJsonOptional(
    projectRoot,
    "资产/旁白/音色/narrator_voice_mapping.json",
  );
  const mapping = isObject(payload?.narrator_voice_mapping)
    ? payload.narrator_voice_mapping
    : isObject(payload)
      ? payload
      : {};
  return new Map(
    Object.entries(mapping).flatMap(([name, value]) => {
      if (!isObject(value)) return [];
      return [
        [
          normalizeKey(name),
          {
            voice_source: text(value.voice_source ?? value.voiceSource),
            audio_path: text(value.audio_path ?? value.audioPath ?? value.path),
            voice_platform: text(value.voice_platform ?? value.voicePlatform),
            voice_name: text(value.voice_name ?? value.voiceName),
            voice_id: text(value.voice_id ?? value.voiceId),
          },
        ],
      ];
    }),
  );
}

function readWardrobeEntries(projectRoot, episode) {
  const candidates = unique([
    `资产/换装/EP${pad2(episode)}_换装.json`,
    `资产/换装/wardrobe_part${pad2(episode)}.json`,
    `资产/换装/character_wardrobe_part${pad2(episode)}.json`,
    `assets/script/wardrobe_part${pad2(episode)}.json`,
    `assets/script/character_wardrobe_part${pad2(episode)}.json`,
    `assets/script/wardrobe_part${episode}.json`,
    `assets/script/character_wardrobe_part${episode}.json`,
  ]);
  return candidates.flatMap((relativePath) => {
    const payload = readJsonOptional(projectRoot, relativePath);
    if (!payload) return [];
    return wardrobePayloadEntries(payload).flatMap((entry) => {
      const normalized = normalizeWardrobeEntry(entry, episode, relativePath);
      return normalized ? [normalized] : [];
    });
  });
}

function assertSuggestedWardrobeReady({
  assetIndex,
  episode,
  storyboard,
  storyboardPath,
  wardrobeEntries,
}) {
  if (!storyboardSuggestsWardrobe(storyboard)) return;
  if (wardrobeEntries.length > 0) return;
  if (hasEpisodeWardrobeImage(assetIndex, episode)) return;

  throw new Error(
    `${episodeLabel(
      episode,
    )} storyboard suggests wardrobe processing (${storyboardPath}) but no wardrobe JSON or wardrobe image was found. Run Process Wardrobe and generate wardrobe images before building video prompts.`,
  );
}

function storyboardSuggestsWardrobe(payload) {
  const records = [payload, ...storyboardSceneRecords(payload)];
  return records.some((record) => {
    if (!isObject(record)) return false;
    const defaultClothingFlag =
      record.use_default_clothing ??
      record.useDefaultClothing ??
      record.use_default_clothes ??
      record.useDefaultClothes;
    if (isFalseLike(defaultClothingFlag)) {
      return true;
    }
    if (isTruthy(defaultClothingFlag)) return false;
    const reason = text(
      record.change_clothing_reason ??
        record.changeClothingReason ??
        record.wardrobe_reason ??
        record.wardrobeReason,
    );
    return Boolean(reason) && !isNone(reason);
  });
}

function isFalseLike(value) {
  if (value === false) return true;
  if (typeof value === "number") return value === 0;
  const normalized = text(value).toLowerCase();
  return ["false", "no", "0", "否", "不", "不使用默认服装"].includes(
    normalized,
  );
}

function hasEpisodeWardrobeImage(assetIndex, episode) {
  const episodeCode = episodeLabel(episode).toLowerCase();
  return assetIndex.some((file) => {
    if (!IMAGE_EXTENSIONS.has(path.extname(file).toLowerCase())) return false;
    const normalizedFile = normalizePath(file).toLowerCase();
    const normalizedDir = normalizePath(path.dirname(file)).toLowerCase();
    if (
      normalizedDir === `资产/换装/${episodeCode}` ||
      normalizedDir.startsWith(`资产/换装/${episodeCode}/`) ||
      normalizedDir === `assets/wardrobe/${episodeCode}` ||
      normalizedDir.startsWith(`assets/wardrobe/${episodeCode}/`)
    ) {
      return true;
    }
    if (normalizedDir !== "资产/换装" && normalizedDir !== "assets/wardrobe") {
      return false;
    }
    return normalizeLookup(path.basename(normalizedFile)).includes(episodeCode);
  });
}

function wardrobePayloadEntries(payload) {
  if (Array.isArray(payload)) return payload.filter(isObject);
  if (!isObject(payload)) return [];
  for (const key of [
    "character_wardrobe",
    "wardrobeStates",
    "wardrobes",
    "items",
  ]) {
    if (Array.isArray(payload[key])) return payload[key].filter(isObject);
  }
  return [];
}

function normalizeWardrobeEntry(entry, episode, sourcePath) {
  const usedInShots = nameList(
    entry.usedInShots ??
      entry.used_in_shots ??
      entry.shotIds ??
      entry.shots ??
      entry.sceneIds ??
      entry.scenes,
  );
  const name = text(
    entry.name ??
      entry.characterName ??
      entry.character_name ??
      entry.roleName ??
      entry.role_name ??
      entry.character,
  );
  const baseRoleName = stripWardrobeSceneSuffix(name);
  const fromRaw = text(
    entry.from_sc ??
      entry.fromScene ??
      entry.from_scene ??
      entry.start_sc ??
      entry.startScene ??
      usedInShots[0],
  );
  const toRaw = text(
    entry.to_sc ??
      entry.toScene ??
      entry.to_scene ??
      entry.end_sc ??
      entry.endScene ??
      usedInShots.at(-1) ??
      fromRaw,
  );
  const fromSc = normalizeWardrobeSceneId(fromRaw, episode);
  const toSc = normalizeWardrobeSceneId(toRaw || fromRaw, episode);
  if (!baseRoleName || !fromSc || !toSc) return null;
  return {
    sourcePath,
    roleName: baseRoleName,
    fromSc,
    toSc,
    reuseExisting:
      booleanValue(entry.reuse_existing ?? entry.reuseExisting) ?? false,
    reuseSource: text(
      entry.reuse_source ??
        entry.reuseSource ??
        entry.source_wardrobe ??
        entry.sourceWardrobe,
    ),
    imagePathHints: imagePathHintsFromWardrobeEntry(entry),
  };
}

function imagePathHintsFromWardrobeEntry(entry) {
  return unique([
    text(
      entry.imagePath ??
        entry.image_path ??
        entry.assetPath ??
        entry.asset_path ??
        entry.referenceImagePath ??
        entry.reference_image_path ??
        entry.outputPath ??
        entry.output_path ??
        entry.localPath ??
        entry.local_path ??
        entry.path,
    ),
    ...stringValues(
      entry.imagePaths ??
        entry.image_paths ??
        entry.referenceImagePaths ??
        entry.reference_image_paths ??
        entry.images ??
        entry.image_entries,
    ),
  ]);
}

function stringValues(value) {
  if (typeof value === "string") return [text(value)].filter(Boolean);
  if (Array.isArray(value)) return value.flatMap(stringValues);
  if (isObject(value)) {
    return [
      text(
        value.path ??
          value.imagePath ??
          value.image_path ??
          value.assetPath ??
          value.asset_path ??
          value.url,
      ),
    ].filter(Boolean);
  }
  return [];
}

function normalizeWardrobeSceneId(value, fallbackEpisode) {
  const parsed = parseVideoClipSceneId(value, fallbackEpisode);
  if (!parsed) return "";
  return `EP${pad2(parsed.partNum)}_SC${pad2(parsed.sceneNum)}`;
}

function findWardrobeEntriesForCharacterAndShots(
  wardrobeEntries,
  episode,
  characterName,
  shots,
) {
  return wardrobeEntries.filter(
    (entry) =>
      wardrobeEntryMatchesCharacter(entry, characterName) &&
      shots.some((shot) =>
        sceneIdInRange(sceneId(shot), entry.fromSc, entry.toSc, episode),
      ),
  );
}

function wardrobeEntryMatchesCharacter(entry, characterName) {
  const characterKey = normalizeKey(characterName);
  if (!characterKey) return false;
  return wardrobeRoleNameCandidates(entry).some(
    (candidate) => normalizeKey(candidate) === characterKey,
  );
}

function wardrobeRoleNameCandidates(entry) {
  return unique([entry.roleName, stripWardrobeSceneSuffix(entry.roleName)]);
}

function sceneIdInRange(sceneIdValue, fromSc, toSc, fallbackEpisode) {
  const current = parseVideoClipSceneId(sceneIdValue, fallbackEpisode);
  const from = parseVideoClipSceneId(fromSc, fallbackEpisode);
  const to = parseVideoClipSceneId(toSc, fallbackEpisode);
  if (!current || !from || !to) return false;
  if (current.partNum !== from.partNum || current.partNum !== to.partNum) {
    return false;
  }
  const low = Math.min(from.sceneNum, to.sceneNum);
  const high = Math.max(from.sceneNum, to.sceneNum);
  return current.sceneNum >= low && current.sceneNum <= high;
}

function parseVideoClipSceneId(value, fallbackEpisode) {
  const raw = text(value).toUpperCase();
  if (!raw) return null;
  const epScMatch = /EP\s*0*(\d+).*?SC\s*0*(\d+)/i.exec(raw);
  if (epScMatch) {
    return {
      partNum: Number.parseInt(epScMatch[1], 10),
      sceneNum: Number.parseInt(epScMatch[2], 10),
    };
  }
  const scMatch = /^SC\s*0*(\d+)$/i.exec(raw);
  if (scMatch) {
    return {
      partNum: Number.parseInt(fallbackEpisode, 10),
      sceneNum: Number.parseInt(scMatch[1], 10),
    };
  }
  const numberMatch = /^0*(\d+)$/.exec(raw);
  if (numberMatch) {
    return {
      partNum: Number.parseInt(fallbackEpisode, 10),
      sceneNum: Number.parseInt(numberMatch[1], 10),
    };
  }
  return null;
}

function readIgnoredMissingReferenceMap(projectRoot) {
  const ignored = {
    character: new Set(),
    scene: new Set(),
    prop: new Set(),
  };
  for (const relativePath of [
    ".shotfun/runs/storyboard_missing_reference_ignores.json",
    "assets/script/storyboard_missing_reference_ignores.json",
  ]) {
    const payload = readJsonOptional(projectRoot, relativePath);
    if (!isObject(payload)) continue;
    for (const kind of ["character", "scene", "prop"]) {
      for (const name of nameList(payload[kind])) {
        const key = normalizeKey(name);
        if (key) ignored[kind].add(key);
      }
    }
  }
  return ignored;
}

function isIgnoredAsset(ignoredAssets, kind, name) {
  return ignoredAssets[kind]?.has(normalizeKey(name)) ?? false;
}

function buildAssetIndex(projectRoot) {
  const files = [];
  walk(projectRoot, "", files);
  return files;
}

function walk(root, relativeDir, files) {
  const absoluteDir = path.join(root, relativeDir);
  let entries = [];
  try {
    entries = readdirSync(absoluteDir);
  } catch {
    return;
  }
  for (const entry of entries) {
    const relativePath = normalizePath(path.join(relativeDir, entry));
    if (
      relativePath.startsWith(".shotfun/db/") ||
      relativePath.startsWith(".shotfun/cache/")
    )
      continue;
    const absolutePath = path.join(root, relativePath);
    let stats;
    try {
      stats = statSync(absolutePath);
    } catch {
      continue;
    }
    if (stats.isDirectory()) {
      walk(root, relativePath, files);
    } else {
      files.push(relativePath);
    }
  }
}

function findCharacterThreeView(assetIndex, name) {
  const candidates = characterNameCandidates(name).flatMap((candidate) => [
    candidate,
    `${candidate}_多视图`,
    `${candidate}_三视图`,
    `${candidate}_three_view`,
    `${candidate}_three_views`,
    `${candidate}_3view`,
  ]);
  return findByDirAndNames(
    assetIndex,
    ["资产/角色/多视图", "assets/characters/multi-view"],
    candidates,
    IMAGE_EXTENSIONS,
  );
}

function findCharacterMainImage(assetIndex, name) {
  const candidates = characterNameCandidates(name).flatMap((candidate) => [
    candidate,
    `${candidate}_主参考`,
    `character_${candidate}`,
  ]);
  return findByDirAndNames(
    assetIndex,
    ["资产/角色", "assets/characters"],
    candidates,
    IMAGE_EXTENSIONS,
  );
}

function findCharacterReferenceVideo(assetIndex, name) {
  return findByDirAndNames(
    assetIndex,
    ["资产/角色/视频参考", "assets/characters/videos"],
    characterNameCandidates(name),
    VIDEO_EXTENSIONS,
  );
}

function findCharacterVoice(assetIndex, name) {
  const candidates = characterNameCandidates(name).flatMap((candidate) => [
    candidate,
    `${candidate}_from_ref_video`,
  ]);
  return findByDirAndNames(
    assetIndex,
    ["资产/角色/音色", "assets/characters/voices"],
    candidates,
    AUDIO_EXTENSIONS,
  );
}

function findNarratorVoice(assetIndex, name) {
  const candidates = unique([
    name,
    DEFAULT_NARRATOR_NAME,
    "narrator",
    "voiceover",
    "vo",
    `${name}_音色`,
    `${name}_voice`,
    `${DEFAULT_NARRATOR_NAME}_音色`,
    "narrator_voice",
    "voiceover_voice",
  ]).flatMap(characterNameCandidates);
  return findByDirAndNames(
    assetIndex,
    ["资产/旁白/音色", "assets/narrator/voices"],
    candidates,
    AUDIO_EXTENSIONS,
  );
}

function findExplicitWardrobeImage(assetIndex, wardrobeEntry) {
  if (!wardrobeEntry) return "";
  return (
    wardrobeEntry.imagePathHints.flatMap((hint) => {
      const normalizedHint = normalizePath(hint);
      if (!IMAGE_EXTENSIONS.has(path.extname(normalizedHint).toLowerCase())) {
        return [];
      }
      if (isWardrobeHistoryPath(normalizedHint)) return [];
      const match = assetIndex.find(
        (file) =>
          pathMatchesHint(file, normalizedHint) && !isWardrobeHistoryPath(file),
      );
      return match ? [match] : [];
    })[0] ?? ""
  );
}

function pathMatchesHint(filePath, normalizedHint) {
  const normalizedFile = normalizePath(filePath);
  return (
    normalizedFile === normalizedHint ||
    normalizedHint.endsWith(`/${normalizedFile}`)
  );
}

function wardrobeEntryNameCandidates(wardrobeEntry) {
  const roleCandidates = characterNameCandidates(wardrobeEntry.roleName);
  const rangeNames = roleCandidates.flatMap((candidate) => [
    `${candidate}_${wardrobeEntry.fromSc}_${wardrobeEntry.toSc}`,
    `${candidate}_${safeFileName(wardrobeEntry.fromSc)}_${safeFileName(
      wardrobeEntry.toSc,
    )}`,
  ]);
  return unique([
    wardrobeAssetNameFromEntry(wardrobeEntry),
    safeFileName(wardrobeAssetNameFromEntry(wardrobeEntry)),
    ...rangeNames,
  ]);
}

function wardrobeAssetNameFromEntry(wardrobeEntry) {
  return `${wardrobeEntry.roleName}_${wardrobeEntry.fromSc}_${wardrobeEntry.toSc}`;
}

function wardrobeReferenceSubtype(filePath) {
  const lookup = normalizeLookup(filePath);
  if (isCharacterThreeViewPath(filePath)) return "角色三视图";
  if (isCharacterImagePath(filePath)) return "角色主图";
  return lookup.includes("handdraw") || lookup.includes("手绘")
    ? "换装手绘图"
    : "换装三视图";
}

function findWardrobeImage(
  assetIndex,
  episode,
  characterName,
  shots,
  wardrobeEntry = null,
) {
  if (isDefaultWardrobeReuse(wardrobeEntry)) {
    return findDefaultWardrobeImage(assetIndex, wardrobeEntry);
  }

  const explicitPath = findExplicitWardrobeImage(assetIndex, wardrobeEntry);
  if (explicitPath) return explicitPath;

  if (wardrobeEntry?.reuseExisting) {
    const reuseSourcePath = findReuseSourceWardrobeImage(
      assetIndex,
      wardrobeEntry,
    );
    if (reuseSourcePath) return reuseSourcePath;
  }

  const dirs = wardrobeImageDirs(episode);
  if (wardrobeEntry) {
    return findByDirAndNames(
      activeWardrobeAssetIndex(assetIndex),
      dirs,
      wardrobeEntryNameCandidates(wardrobeEntry),
      IMAGE_EXTENSIONS,
    );
  }

  const shotIds = shots.map(sceneId);
  const fallbackCandidates = characterNameCandidates(characterName).flatMap(
    (candidate) => {
      const groupRange =
        shotIds.length > 0
          ? `${candidate}_${shotIds[0]}_${shotIds.at(-1)}`
          : "";
      return [
        candidate,
        groupRange,
        ...shotIds.flatMap((shotId) => [`${candidate}_${shotId}`, groupRange]),
      ];
    },
  );
  return findByDirAndNames(
    activeWardrobeAssetIndex(assetIndex),
    dirs,
    fallbackCandidates,
    IMAGE_EXTENSIONS,
  );
}

function findDefaultWardrobeImage(assetIndex, wardrobeEntry) {
  const roleName = wardrobeEntry?.roleName ?? "";
  return (
    findCharacterThreeView(assetIndex, roleName) ||
    findExplicitCharacterImage(assetIndex, wardrobeEntry) ||
    findCharacterMainImage(assetIndex, roleName)
  );
}

function findExplicitCharacterImage(assetIndex, wardrobeEntry) {
  if (!wardrobeEntry) return "";
  return (
    wardrobeEntry.imagePathHints.flatMap((hint) => {
      const normalizedHint = normalizePath(hint);
      if (!IMAGE_EXTENSIONS.has(path.extname(normalizedHint).toLowerCase())) {
        return [];
      }
      if (!isCharacterImagePath(normalizedHint)) return [];
      const match = assetIndex.find(
        (file) =>
          pathMatchesHint(file, normalizedHint) &&
          isCharacterImagePath(file) &&
          !isWardrobeHistoryPath(file),
      );
      return match ? [match] : [];
    })[0] ?? ""
  );
}

function findReuseSourceWardrobeImage(assetIndex, wardrobeEntry) {
  const sourceRange = wardrobeReuseSourceRange(wardrobeEntry);
  if (!sourceRange) return "";
  return findByDirAndNames(
    activeWardrobeAssetIndex(assetIndex),
    wardrobeImageDirs(sourceRange.episode),
    wardrobeEntryNameCandidates({
      ...wardrobeEntry,
      fromSc: sourceRange.fromSc,
      toSc: sourceRange.toSc,
    }),
    IMAGE_EXTENSIONS,
  );
}

function wardrobeReuseSourceRange(wardrobeEntry) {
  const scenes = sceneIdsFromText(wardrobeEntry?.reuseSource);
  if (scenes.length === 0) return null;
  const first = scenes[0];
  const last = scenes.at(-1) ?? first;
  if (!first || !last || first.partNum !== last.partNum) return null;
  return {
    episode: first.partNum,
    fromSc: formatSceneId(first),
    toSc: formatSceneId(last),
  };
}

function isDefaultWardrobeReuse(wardrobeEntry) {
  if (!wardrobeEntry?.reuseExisting) return false;
  if (wardrobeEntry.imagePathHints.some(isCharacterImagePath)) return true;
  if (wardrobeReuseSourceRange(wardrobeEntry)) return false;
  const lookup = normalizeLookup(wardrobeEntry.reuseSource);
  return [
    "default",
    "base",
    "normal",
    "original",
    "默认",
    "基础",
    "原始",
    "角色默认",
    "角色定义",
  ].some((token) => lookup.includes(normalizeLookup(token)));
}

function sceneIdsFromText(value) {
  const raw = text(value).toUpperCase();
  const scenes = [];
  const seen = new Set();
  const addScene = (partNum, sceneNum) => {
    if (!Number.isFinite(partNum) || !Number.isFinite(sceneNum)) return;
    const key = `${partNum}:${sceneNum}`;
    if (seen.has(key)) return;
    seen.add(key);
    scenes.push({ partNum, sceneNum });
  };
  const pattern = /EP\s*0*(\d+)\s*[_\-\s:]*SC\s*0*(\d+)/gi;
  for (const match of raw.matchAll(pattern)) {
    const partNum = Number.parseInt(match[1] ?? "", 10);
    const sceneNum = Number.parseInt(match[2] ?? "", 10);
    addScene(partNum, sceneNum);
  }

  const contextEpisode =
    scenes[0]?.partNum ??
    Number.parseInt(/EP\s*0*(\d+)/i.exec(raw)?.[1] ?? "", 10);
  if (Number.isFinite(contextEpisode)) {
    const scPattern = /SC\s*0*(\d+)/gi;
    for (const match of raw.matchAll(scPattern)) {
      const sceneNum = Number.parseInt(match[1] ?? "", 10);
      addScene(contextEpisode, sceneNum);
    }
  }
  return scenes;
}

function formatSceneId({ partNum, sceneNum }) {
  return `EP${pad2(partNum)}_SC${pad2(sceneNum)}`;
}

function activeWardrobeAssetIndex(assetIndex) {
  return assetIndex.filter((file) => !isWardrobeHistoryPath(file));
}

function isWardrobeHistoryPath(filePath) {
  const normalized = normalizePath(filePath).toLowerCase();
  return (
    normalized.startsWith("资产/换装/history/") ||
    normalized.startsWith("assets/wardrobe/history/")
  );
}

function isCharacterThreeViewPath(filePath) {
  const normalized = normalizePath(filePath).toLowerCase();
  return (
    normalized.startsWith("资产/角色/多视图/") ||
    normalized.startsWith("assets/characters/multi-view/") ||
    [
      "turnaround",
      "multi-view",
      "multiview",
      "three-view",
      "threeview",
      "三视图",
      "多视图",
    ].some((token) => normalized.includes(token.toLowerCase()))
  );
}

function isCharacterImagePath(filePath) {
  const normalized = normalizePath(filePath).toLowerCase();
  return (
    normalized.startsWith("资产/角色/") ||
    normalized.startsWith("assets/characters/")
  );
}

function wardrobeImageDirs(episode) {
  return [
    `资产/换装/EP${pad2(episode)}`,
    "资产/换装",
    `assets/wardrobe/EP${pad2(episode)}`,
    "assets/wardrobe",
  ];
}

function findSceneImage(assetIndex, episode, sceneName, sceneDefinition) {
  const candidates = definitionNameCandidates(
    sceneDefinition,
    sceneName,
  ).flatMap((candidate) => [candidate, `scene_${candidate}`]);
  return findByDirAndNames(
    assetIndex,
    [
      `资产/场景/EP${pad2(episode)}`,
      "资产/场景",
      "assets/scene",
      "assets/scenes",
    ],
    candidates,
    IMAGE_EXTENSIONS,
  );
}

function findPropImage(assetIndex, propName, propDefinition) {
  const candidates = definitionNameCandidates(propDefinition, propName).flatMap(
    (candidate) => [candidate, `prop_${candidate}`],
  );
  return findByDirAndNames(
    assetIndex,
    ["资产/道具", "assets/props", "assets/prop"],
    candidates,
    IMAGE_EXTENSIONS,
  );
}

function findByDirAndNames(assetIndex, dirs, names, extensions) {
  const normalizedDirs = dirs.map((dir) => normalizePath(dir).toLowerCase());
  const normalizedNames = new Set(names.map(normalizeLookup).filter(Boolean));
  return (
    assetIndex.find((file) => {
      const normalizedFile = normalizePath(file);
      const extension = path.extname(normalizedFile).toLowerCase();
      if (!extensions.has(extension)) return false;
      const dir = normalizePath(path.dirname(normalizedFile)).toLowerCase();
      if (
        !normalizedDirs.some(
          (candidate) => dir === candidate || dir.startsWith(`${candidate}/`),
        )
      )
        return false;
      return normalizedNames.has(
        normalizeLookup(path.basename(normalizedFile, extension)),
      );
    }) ?? ""
  );
}

function definitionNameCandidates(definition, fallbackName) {
  return unique([
    fallbackName,
    text(definition?.id),
    text(definition?.name),
    text(definition?.canonical_name),
    text(definition?.prop_id),
    ...nameList(definition?.aliases),
  ]);
}

function characterNameCandidates(name) {
  return unique([name, safeFileName(name)]);
}

function definitionMatches(definition, name) {
  return definitionNameCandidates(definition, "")
    .map(normalizeKey)
    .includes(normalizeKey(name));
}

function readProjectConfig(projectRoot) {
  const payload = readJsonOptional(projectRoot, ".shotfun/project.json");
  return isObject(payload?.projectConfig) ? payload.projectConfig : {};
}

function styleText(projectConfig) {
  const visualStyle = projectConfig.visualStyle;
  if (isObject(visualStyle))
    return text(visualStyle.description) || text(visualStyle.name);
  return text(visualStyle);
}

function storyboardSceneRecords(payload) {
  if (Array.isArray(payload)) return payload.filter(isObject);
  if (!isObject(payload)) return [];
  if (Array.isArray(payload.scenes)) return payload.scenes.filter(isObject);
  if (Array.isArray(payload.chapters)) {
    return payload.chapters.flatMap((chapter) =>
      Array.isArray(chapter?.scenes) ? chapter.scenes.filter(isObject) : [],
    );
  }
  return [];
}

function groupingEntries(payload) {
  if (Array.isArray(payload))
    return payload.map((value, index) => [String(index + 1), value]);
  if (isObject(payload) && Array.isArray(payload.groups)) {
    return payload.groups.map((value, index) => [
      text(value?.groupId ?? value?.groupName ?? value?.name) ||
        String(index + 1),
      value,
    ]);
  }
  if (isObject(payload)) return Object.entries(payload);
  return [];
}

function groupShotIds(value) {
  if (Array.isArray(value)) return value.map(text).filter(Boolean);
  if (!isObject(value)) return [];
  return nameList(
    value.group ??
      value.shots ??
      value.shotIds ??
      value.sceneIds ??
      value.scenes,
  );
}

function sceneId(scene) {
  return text(
    scene.scene_number ?? scene.scene_id ?? scene.id ?? scene.shot_id,
  ).toUpperCase();
}

function mediaTypeForPath(filePath, explicit = "") {
  const normalized = text(explicit).toLowerCase();
  if (["image", "video", "audio"].includes(normalized)) return normalized;
  const extension = path.extname(filePath).toLowerCase();
  if (IMAGE_EXTENSIONS.has(extension)) return "image";
  if (VIDEO_EXTENSIONS.has(extension)) return "video";
  if (AUDIO_EXTENSIONS.has(extension)) return "audio";
  return "";
}

function visibleGroupingPath(episode) {
  return `视频片段/分组方案/${episodeLabel(episode)} 视频分组方案.json`;
}

function legacySpacedVisibleGroupingPath(episode) {
  return `视频片段/分组方案/EP ${pad2(episode)} 视频分组方案.json`;
}

function visibleVideoPromptPath(episode) {
  return `视频片段/视频提示词/${episodeLabel(episode)} 视频提示词.json`;
}

function episodeLabel(episode) {
  return `EP${pad2(episode)}`;
}

function firstExistingPath(projectRoot, candidates) {
  return (
    candidates.find((candidate) =>
      existsSync(path.join(projectRoot, candidate)),
    ) ?? ""
  );
}

function readJson(projectRoot, relativePath) {
  const absolutePath = path.join(projectRoot, relativePath);
  return JSON.parse(readFileSync(absolutePath, "utf8"));
}

function readJsonOptional(projectRoot, relativePath) {
  const absolutePath = path.join(projectRoot, relativePath);
  if (!existsSync(absolutePath)) return null;
  return JSON.parse(readFileSync(absolutePath, "utf8"));
}

function writeJson(projectRoot, relativePath, value) {
  const absolutePath = path.join(projectRoot, relativePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      pushArg(args, key, "true");
    } else {
      pushArg(args, key, next);
      index += 1;
    }
  }
  return args;
}

function pushArg(args, key, value) {
  if (args[key] === undefined) {
    args[key] = value;
    return;
  }
  if (Array.isArray(args[key])) {
    args[key].push(value);
    return;
  }
  args[key] = [args[key], value];
}

function requiredArg(args, key) {
  const value = firstArg(args, key);
  if (!value) throw new Error(`Missing --${key}`);
  return value;
}

function firstArg(args, key) {
  const value = args[key];
  return Array.isArray(value) ? value[0] : value;
}

function argValues(args, key) {
  const value = args[key];
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function resolveRequestedEpisodes(args, projectRoot) {
  if (isTruthy(firstArg(args, "all-existing"))) {
    const episodes = discoverBuildableEpisodes(projectRoot);
    if (episodes.length === 0) {
      throw new Error(
        "--all-existing did not find any episodes with both grouping and storyboard files",
      );
    }
    return episodes;
  }

  const specs = [
    ...argValues(args, "episode"),
    ...argValues(args, "part"),
    ...argValues(args, "episodes"),
    ...argValues(args, "parts"),
  ];
  if (specs.length === 0) return [1];
  return uniqueEpisodeNumbers(specs.flatMap(parseEpisodeSpec));
}

function parseEpisodeSpec(value) {
  const raw = text(value);
  if (!raw) return [];
  return raw
    .split(/[,\s，、]+/)
    .flatMap((token) => parseEpisodeToken(token))
    .filter((episode) => episode > 0);
}

function parseEpisodeToken(token) {
  const range = /^(?:EP)?0*(\d+)(?:-|~|至|到)(?:EP)?0*(\d+)$/i.exec(token);
  if (range) {
    const start = Number.parseInt(range[1], 10);
    const end = Number.parseInt(range[2], 10);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return [];
    const step = start <= end ? 1 : -1;
    const result = [];
    for (let value = start; value !== end + step; value += step) {
      result.push(value);
    }
    return result;
  }
  const match = /^(?:EP)?0*(\d+)$/i.exec(token);
  if (!match) {
    throw new Error(`Invalid episode value: ${token}`);
  }
  return [Number.parseInt(match[1], 10)];
}

function uniqueEpisodeNumbers(values) {
  const episodes = [];
  const seen = new Set();
  for (const value of values) {
    const episode = Number.parseInt(value, 10);
    if (!Number.isFinite(episode) || episode <= 0) {
      throw new Error(`Episode must be a positive number: ${value}`);
    }
    if (seen.has(episode)) continue;
    seen.add(episode);
    episodes.push(episode);
  }
  return episodes;
}

function discoverBuildableEpisodes(projectRoot) {
  const groupingEpisodes = new Set([
    ...discoverEpisodesInDir(projectRoot, "视频片段/分组方案", [
      /^EP\s*0*(\d+)\s*视频分组方案\.json$/i,
      /^video_group_part0*(\d+)\.json$/i,
    ]),
    ...discoverEpisodesInDir(projectRoot, ".shotfun/runs/scene_groups", [
      /^video_group_part0*(\d+)\.json$/i,
    ]),
    ...discoverEpisodesInDir(projectRoot, "output/scene_groups", [
      /^video_group_part0*(\d+)\.json$/i,
    ]),
  ]);
  const storyboardEpisodes = new Set([
    ...discoverEpisodesInDir(projectRoot, "分镜", [
      /^storyboard-EP0*(\d+)\.json$/i,
      /^EP0*(\d+)\.json$/i,
    ]),
    ...discoverEpisodesInDir(projectRoot, "assets/script", [
      /^voice_scenes_out_part0*(\d+)\.json$/i,
      /^storyboard_part0*(\d+)\.json$/i,
    ]),
  ]);
  return [...groupingEpisodes]
    .filter((episode) => storyboardEpisodes.has(episode))
    .sort((left, right) => left - right);
}

function discoverEpisodesInDir(projectRoot, relativeDir, patterns) {
  const absoluteDir = path.join(projectRoot, relativeDir);
  if (!existsSync(absoluteDir)) return [];
  return readdirSync(absoluteDir)
    .flatMap((fileName) => {
      for (const pattern of patterns) {
        const match = pattern.exec(fileName);
        if (match) return [Number.parseInt(match[1], 10)];
      }
      return [];
    })
    .filter((episode) => Number.isFinite(episode) && episode > 0);
}

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isTruthy(value) {
  return ["1", "true", "yes", "y"].includes(text(value).toLowerCase());
}

function booleanValue(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const normalized = text(value).toLowerCase();
  if (["1", "true", "yes", "y", "是"].includes(normalized)) return true;
  if (["0", "false", "no", "n", "否"].includes(normalized)) return false;
  return null;
}

async function runEpisodeWorker({ projectRoot, episode, writeLegacy }) {
  const scriptPath = fileURLToPath(import.meta.url);
  const args = [
    scriptPath,
    "--project-root",
    projectRoot,
    "--episode",
    String(episode),
  ];
  if (!writeLegacy) args.push("--no-legacy");
  const { stdout, stderr } = await runProcess(process.execPath, args);
  try {
    return JSON.parse(stdout);
  } catch (error) {
    throw new Error(
      `Episode ${episodeLabel(episode)} worker returned invalid JSON: ${
        error?.message || error
      }\n${stderr || stdout}`,
    );
  }
}

function runProcess(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      reject(
        new Error(
          `Worker exited with code ${code}${stderr ? `: ${stderr}` : ""}`,
        ),
      );
    });
  });
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return results;
}

function nameList(value) {
  if (typeof value === "string")
    return value
      .split(/[、,，\n]/)
      .map((item) => item.trim())
      .filter(Boolean);
  if (Array.isArray(value)) return value.flatMap(nameList);
  if (isObject(value))
    return [text(value.name ?? value.title ?? value.label ?? value.id)].filter(
      Boolean,
    );
  return [];
}

function arrayValue(value) {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function text(value) {
  return String(value ?? "").trim();
}

function unique(values) {
  return Array.from(new Set(values.map(text).filter(Boolean)));
}

function normalizePath(value) {
  return text(value).replace(/\\/g, "/").replace(/^\/+/, "");
}

function normalizeKey(value) {
  return text(value).toLowerCase().replace(/\s+/g, "");
}

function normalizeLookup(value) {
  return normalizeKey(value).replace(/[_-]/g, "");
}

function safeFileName(value) {
  return text(value)
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, "_");
}

function stripWardrobeSceneSuffix(value) {
  return text(value).replace(/[_\-\s]*EP\s*0*\d+[_\-\s]*SC\s*0*\d+.*$/i, "");
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function isNone(value) {
  return ["无", "none", "null", "n/a", "na"].includes(normalizeKey(value));
}

function isNarratorName(value) {
  return [
    "旁白",
    "narrator",
    "voiceover",
    "vo",
    "v.o.",
    "画外音",
    "解说",
  ].includes(normalizeKey(value));
}

function isNarratorVoiceType(value) {
  return ["旁白", "narrator", "voiceover", "vo", "v.o."].includes(
    normalizeKey(value),
  );
}

function canonicalNarratorName(value) {
  const raw = text(value);
  const normalized = normalizeKey(raw);
  if (["narrator", "voiceover", "vo", "v.o."].includes(normalized))
    return DEFAULT_NARRATOR_NAME;
  return raw || DEFAULT_NARRATOR_NAME;
}
