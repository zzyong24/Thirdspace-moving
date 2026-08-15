#!/usr/bin/env node
// 媒措Moving运行适配副本：业务骨架保持作者原文，只替换网络与运行依赖。
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, rename, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runtimeBinary } from "../../../engine/lib/runtime-binaries.mjs";

import {
  DRAMA_GROUP_VIDEO_WRAPPER_ID,
  generateVideo as defaultGenerateVideo,
} from "../../../engine/lib/image-to-video-adapter.mjs";

export const MAX_SUBMISSION_IMAGES = 9;
export const MAX_SUBMISSION_VIDEOS = 3;
export const MAX_SUBMISSION_AUDIO = 3;
export const MAX_REFERENCE_MEDIA_DURATION_SECONDS = 15;
export const DEFAULT_REFERENCE_MEDIA_DURATION_SECONDS = 4.5;

const DEFAULT_CONCURRENCY = 50;
const DEFAULT_MODEL = "sd2.0-720p";
const DEFAULT_ASSET_MODE = "asset";
const DEFAULT_STATUS = "READY_TO_SUBMIT";
const FORCE_GENERATE_AUDIO = true;
const DELIVERY_ASPECT_RATIOS = new Set(["16:9", "4:3", "9:16", "3:4"]);
const VIDEO_ASPECT_RATIO_TOLERANCE = 0.02;
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".m4v"]);
const AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".m4a", ".aac"]);
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const NARRATOR_REFERENCE_SUBTYPE = "旁白说话声音";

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
  if (args.help) {
    printUsage();
    return;
  }
  const projectRoot = path.resolve(requiredArg(args, "project-root"));
  const result = await generateVideoGroups({
    projectRoot,
    episode: requiredArg(args, "episode"),
    groups: parseList(args.groups),
    attempt: firstArg(args, "attempt"),
    model: firstArg(args, "model"),
    aspectRatio:
      firstArg(args, "aspect-ratio") || firstArg(args, "aspectRatio"),
    concurrency: positiveInteger(
      firstArg(args, "concurrency"),
      DEFAULT_CONCURRENCY,
    ),
    dryRun: booleanArg(args, "dry-run"),
    allowMissingPreferredMedia:
      booleanArg(args, "allow-missing-preferred-media") ||
      booleanArg(args, "allowMissingPreferredMedia"),
    confirmedMissingMedia:
      firstArg(args, "confirmed-missing-media") ||
      firstArg(args, "confirmedMissingMedia"),
    wait: true,
    progress: true,
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

export async function generateVideoGroups(options, deps = {}) {
  const projectRoot = path.resolve(requiredOption(options, "projectRoot"));
  const episode = episodeNumber(options.episode);
  const episodeLabelValue = episodeLabel(episode);
  const concurrency = positiveInteger(options.concurrency, DEFAULT_CONCURRENCY);
  const dryRun = Boolean(options.dryRun);
  const wait = true;
  const attempt =
    text(options.attempt) || nextAttemptLabel(projectRoot, episodeLabelValue);
  const runDir = path.join(
    projectRoot,
    ".shotfun",
    "runs",
    "video_generation",
    episodeLabelValue,
    attempt.toLowerCase(),
  );
  const generateVideo = deps.generateVideo || defaultGenerateVideo;
  const videoDimensionProbe =
    deps.videoDimensionProbe || probeVideoDimensions;
  const tasks = prepareGroupVideoTasks({
    projectRoot,
    episode,
    groups: options.groups || [],
    attempt,
    model: options.model,
    aspectRatio: options.aspectRatio,
    runDir,
    durationProbe: deps.durationProbe,
  });
  const preflight = buildVideoGenerationPreflight({
    projectRoot,
    episode,
    tasks,
  });
  const preflightConfirmation = videoPreflightConfirmation(preflight, options);
  if (!preflightConfirmation.allowed) {
    const reportPath = await writeVideoPreflightReport({
      projectRoot,
      preflight,
    });
    return {
      ok: false,
      mode: "video-generation-preflight",
      episode: episodeLabelValue,
      attempt,
      blocked: preflight.hardBlockers.length > 0,
      needsConfirmation:
        preflight.hardBlockers.length === 0 &&
        preflight.preferredMediaWarnings.length > 0,
      confirmationId: preflight.confirmationId,
      reportPath,
      hardBlockers: preflight.hardBlockers,
      preferredMediaWarnings: preflight.preferredMediaWarnings,
      summaryZh: preflight.summaryZh,
      confirmationCommandHint:
        preflight.hardBlockers.length === 0
          ? `确认继续后，重新运行并追加 --confirmed-missing-media ${preflight.confirmationId}`
          : "",
    };
  }

  if (options.progress && tasks.length > 0) {
    console.error(
      `Generating group videos and waiting for local files: ${tasks.length} groups queued, concurrency cap ${concurrency}, starting ${Math.min(
        concurrency,
        tasks.length,
      )} workers. This step can stay quiet for several minutes; do not resubmit while the wrapper is running.`,
    );
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      mode: "batch",
      episode: episodeLabelValue,
      attempt,
      queuedCount: tasks.length,
      requestedConcurrency: concurrency,
      actualConcurrency: Math.min(concurrency, tasks.length),
      preflight: {
        ...preflight,
        confirmationAccepted: preflightConfirmation.acceptedBy,
      },
      tasks: tasks.map(taskSummary),
    };
  }

  await mkdir(runDir, { recursive: true });
  await writeRunManifest({
    projectRoot,
    runDir,
    attempt,
    episode: episodeLabelValue,
    tasks,
  });
  await writeTaskState({
    projectRoot,
    runDir,
    attempt,
    episode: episodeLabelValue,
    tasks,
  });
  await writeStatusFiles({
    projectRoot,
    runDir,
    attempt,
    episode: episodeLabelValue,
    tasks,
  });

  const results = await mapLimit(tasks, concurrency, async (task) => {
    task.status = "RUNNING";
    task.startedAt = new Date().toISOString();
    await writeTaskState({
      projectRoot,
      runDir,
      attempt,
      episode: episodeLabelValue,
      tasks,
    });
    await writeStatusFiles({
      projectRoot,
      runDir,
      attempt,
      episode: episodeLabelValue,
      tasks,
    });

    try {
      const result = await generateVideo(
        {
          ...task.videoOptions,
          generateAudio: FORCE_GENERATE_AUDIO,
          wait,
          dryRun: false,
        },
        { allowDramaGroupVideoGeneration: true },
      );
      task.taskNo = result?.taskNo || "";
      task.status = task.taskNo && !wait ? "SUBMITTED" : "SUCCESS";
      task.completedAt = wait ? new Date().toISOString() : "";
      await writeJsonFile(
        path.join(runDir, `${task.groupId}.result.json`),
        result,
      );

      if (wait) {
        const stagedArtifact = await stageGeneratedVideoArtifact({
          projectRoot,
          result,
          outputPath: task.outputPath,
        });
        const verification = await verifyGeneratedVideoAspectRatio({
          filePath: stagedArtifact.candidatePath,
          expectedAspectRatio: task.aspectRatio,
          videoDimensionProbe,
        });
        if (!verification.ok) {
          const invalidPath = await archiveInvalidAspectVideo({
            projectRoot,
            filePath: stagedArtifact.candidatePath,
            episode: episodeLabelValue,
            groupId: task.groupId,
            dimensions: verification.dimensions,
          });
          const error = new Error(
            `${episodeLabelValue} ${task.groupId} 成片画幅校验失败：期望 ${task.aspectRatio}，实际 ${formatDimensions(
              verification.dimensions,
            )}。错误成片已归档到 ${toProjectRelative(
              projectRoot,
              invalidPath,
            )}，本组未标记成功，也不会自动重新提交付费任务。`,
          );
          error.code = "VIDEO_ASPECT_RATIO_MISMATCH";
          error.invalidArtifactPath = toProjectRelative(
            projectRoot,
            invalidPath,
          );
          error.actualDimensions = verification.dimensions;
          throw error;
        }
        const savedPath = await promoteGeneratedVideoArtifact({
          projectRoot,
          candidatePath: stagedArtifact.candidatePath,
          outputPath: stagedArtifact.outputPath,
          episode: episodeLabelValue,
          groupId: task.groupId,
        });
        task.outputPath = toProjectRelative(projectRoot, savedPath);
        task.outputDimensions = verification.dimensions;
      }
      await writeTaskState({
        projectRoot,
        runDir,
        attempt,
        episode: episodeLabelValue,
        tasks,
      });
      await writeStatusFiles({
        projectRoot,
        runDir,
        attempt,
        episode: episodeLabelValue,
        tasks,
      });
      await writeArtifactsState({
        projectRoot,
        attempt,
        episode: episodeLabelValue,
        tasks,
      });
      return { ok: true, ...taskSummary(task), taskNo: task.taskNo };
    } catch (error) {
      task.status = "FAILED";
      task.error = error?.message || String(error);
      task.invalidArtifactPath = error?.invalidArtifactPath || "";
      task.outputDimensions = error?.actualDimensions || null;
      task.completedAt = new Date().toISOString();
      await writeJsonFile(path.join(runDir, `${task.groupId}.result.json`), {
        ok: false,
        error: task.error,
        task: taskSummary(task),
      });
      await writeTaskState({
        projectRoot,
        runDir,
        attempt,
        episode: episodeLabelValue,
        tasks,
      });
      await writeStatusFiles({
        projectRoot,
        runDir,
        attempt,
        episode: episodeLabelValue,
        tasks,
      });
      return { ok: false, ...taskSummary(task), error: task.error };
    }
  });

  const failures = results.filter((result) => !result.ok);
  await writeRunManifest({
    projectRoot,
    runDir,
    attempt,
    episode: episodeLabelValue,
    tasks,
  });
  await writeStageState({
    projectRoot,
    attempt,
    episode: episodeLabelValue,
    tasks,
  });
  return {
    ok: failures.length === 0,
    mode: "batch",
    episode: episodeLabelValue,
    attempt,
    queuedCount: tasks.length,
    requestedConcurrency: concurrency,
    actualConcurrency: Math.min(concurrency, tasks.length),
    preflight: {
      ...preflight,
      confirmationAccepted: preflightConfirmation.acceptedBy,
    },
    successes: results.filter((result) => result.ok),
    failures,
    runDir: toProjectRelative(projectRoot, runDir),
  };
}

export function prepareGroupVideoTasks({
  projectRoot,
  episode,
  groups = [],
  attempt = "",
  model = "",
  aspectRatio = "",
  runDir = "",
  durationProbe,
}) {
  const normalizedEpisode = episodeNumber(episode);
  const episodeLabelValue = episodeLabel(normalizedEpisode);
  const projectConfig = readProjectConfig(projectRoot);
  const selectedModel =
    text(process.env.SHOTFUN_VIDEO_MODEL) ||
    text(model) ||
    text(projectConfig.videoModel) ||
    text(projectConfig.selectedVideoModel) ||
    DEFAULT_MODEL;
  const selectedAspectRatio =
    resolveDeliveryVideoAspectRatio({ aspectRatio, projectConfig });
  const promptPath = firstExistingProjectPath(projectRoot, [
    `视频片段/视频提示词/${episodeLabelValue} 视频提示词.json`,
    `视频片段/视频提示词/EP ${pad2(normalizedEpisode)} 视频提示词.json`,
    `视频片段/视频提示词/video_group_prompt_part${pad2(normalizedEpisode)}.json`,
    `.shotfun/runs/video_groups/video_group_prompt_part${pad2(normalizedEpisode)}.json`,
  ]);
  if (!promptPath) {
    throw new Error(`没有找到 ${episodeLabelValue} 的视频提示词文件`);
  }
  const groupingPath = firstExistingProjectPath(projectRoot, [
    `视频片段/分组方案/${episodeLabelValue} 视频分组方案.json`,
    `视频片段/分组方案/EP ${pad2(normalizedEpisode)} 视频分组方案.json`,
    `视频片段/分组方案/video_group_part${pad2(normalizedEpisode)}.json`,
    `.shotfun/runs/scene_groups/video_group_part${pad2(normalizedEpisode)}.json`,
  ]);
  if (!groupingPath) {
    throw new Error(`没有找到 ${episodeLabelValue} 的视频分组方案`);
  }
  const storyboardPath = firstExistingProjectPath(projectRoot, [
    `分镜/storyboard-${episodeLabelValue}.json`,
    `分镜/${episodeLabelValue}.json`,
    `assets/script/voice_scenes_out_part${pad2(normalizedEpisode)}.json`,
    `assets/script/storyboard_part${pad2(normalizedEpisode)}.json`,
  ]);
  if (!storyboardPath) {
    throw new Error(`没有找到 ${episodeLabelValue} 的分镜文件`);
  }

  const promptData = readJson(promptPath);
  const grouping = readJson(groupingPath);
  const storyboard = readJson(storyboardPath);
  const sceneMap = new Map(
    storyboardSceneRecords(storyboard).map((shot) => [sceneId(shot), shot]),
  );
  const promptEntries = videoPromptEntries(promptData).filter(([, value]) =>
    isObject(value),
  );
  const groupingEntriesValue = groupingEntries(grouping);
  const selectedGroups = normalizeRequestedGroups(groups);
  const tasks = [];

  for (let index = 0; index < promptEntries.length; index += 1) {
    const [groupKey, promptEntry] = promptEntries[index];
    const groupId = groupIdFor(groupingEntriesValue[index]?.[1], index);
    if (
      selectedGroups.length &&
      !selectedGroups.some(
        (selected) => selected === groupId || selected === groupKey,
      )
    ) {
      continue;
    }
    const groupingValue =
      groupingEntriesValue.find(([key, value], groupIndex) => {
        return key === groupKey || groupIdFor(value, groupIndex) === groupId;
      })?.[1] || groupingEntriesValue[index]?.[1];
    const shotIds = groupShotIds(groupingValue);
    const missingShotIds = shotIds.filter((shotId) => !sceneMap.has(shotId));
    if (missingShotIds.length) {
      throw new Error(
        `${episodeLabelValue} ${groupKey}/${groupId} 找不到分镜：${missingShotIds.join(
          ", ",
        )}`,
      );
    }
    const shots = shotIds.map((shotId) => sceneMap.get(shotId)).filter(Boolean);
    const characterSceneCounts = countCharacterScenes(shots);
    const durationSeconds = Math.round(sumShotDurations(shots));
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new Error(
        `${episodeLabelValue} ${groupKey}/${groupId} 没有可用的分镜时长，不能提交 1 秒默认视频任务`,
      );
    }
    const selection = selectReferenceAssetsForSubmission(
      promptEntryReferenceAssetInfos(promptEntry),
      {
        projectRoot,
        durationProbe,
        characterSceneCounts,
      },
    );
    const referenceAssetInfos = promptEntryReferenceAssetInfos(promptEntry);
    const submittedPrompt = buildSubmittedPrompt(
      promptTextFromPromptEntry(promptEntry),
      selection.selected,
    );
    const promptTextPath = runDir
      ? path.join(runDir, "prompts", `${groupId}.prompt.txt`)
      : "";
    const outputPath = path.join(
      "视频片段",
      "视频",
      episodeLabelValue,
      `${groupId}_${formatDurationForFile(durationSeconds)}s.mp4`,
    );

    const task = {
      id: `${episodeLabelValue}_${groupId}${attempt ? `_${attempt}` : ""}`,
      episode: episodeLabelValue,
      groupKey,
      groupId,
      status: DEFAULT_STATUS,
      model: selectedModel,
      aspectRatio: selectedAspectRatio,
      durationSeconds,
      promptTextPath: promptTextPath
        ? toProjectRelative(projectRoot, promptTextPath)
        : "",
      outputPath,
      referencePlan: selection.summary,
      omittedReferences: selection.omitted,
      submittedPrompt,
      preflight: {
        storyboardPath: toProjectRelative(projectRoot, storyboardPath),
        shotIds,
        shots,
        characters: scopedCharacterNames(shots),
        scenes: scopedSceneNames(shots),
        props: scopedPropNames(shots),
        referenceAssetInfos,
        selectedReferences: selection.selected,
      },
      videoOptions: {
        workflowEntry: DRAMA_GROUP_VIDEO_WRAPPER_ID,
        projectCode: projectRoot,
        model: selectedModel,
        assetMode: DEFAULT_ASSET_MODE,
        assetCacheDir: projectRoot,
        aspectRatio: selectedAspectRatio,
        durationSeconds,
        generateAudio: FORCE_GENERATE_AUDIO,
        wait: true,
        prompt: submittedPrompt,
        ...mediaOptionsForSubmission(selection.selected, projectRoot),
      },
    };
    tasks.push(task);
  }

  if (selectedGroups.length && tasks.length !== selectedGroups.length) {
    const resolved = new Set(
      tasks.flatMap((task) => [task.groupId, task.groupKey]),
    );
    const missing = selectedGroups.filter((group) => !resolved.has(group));
    if (missing.length) {
      throw new Error(
        `这些视频组没有在 ${episodeLabelValue} 提示词中找到：${missing.join(", ")}`,
      );
    }
  }

  return tasks;
}

function videoPromptEntries(payload) {
  if (Array.isArray(payload)) {
    return payload.map((value, index) => [
      promptEntryGroupKey(value, index),
      value,
    ]);
  }
  if (!isObject(payload)) return [];
  if (Array.isArray(payload.groups)) {
    return payload.groups.map((value, index) => [
      promptEntryGroupKey(value, index),
      value,
    ]);
  }
  return Object.entries(payload);
}

function promptEntryGroupKey(value, index) {
  if (!isObject(value)) return String(index + 1);
  return (
    text(value.groupId) ||
    text(value.group_id) ||
    text(value.groupName) ||
    text(value.group_name) ||
    text(value.name) ||
    String(index + 1)
  );
}

function promptTextFromPromptEntry(value) {
  if (!isObject(value)) return "";
  return (
    text(value.prompt) ||
    text(value.description) ||
    text(value.describe) ||
    text(value.finalPromptText) ||
    text(value.final_prompt_text) ||
    text(value.finalPrompt) ||
    text(value.final_prompt) ||
    text(value.generationPrompt) ||
    text(value.generation_prompt) ||
    text(value.videoGenerationPrompt) ||
    text(value.video_generation_prompt) ||
    text(value.group_prompt) ||
    text(value.groupPrompt) ||
    text(value.video_prompt) ||
    text(value.videoPrompt) ||
    text(value.text) ||
    text(value.promptText) ||
    text(value.提示词) ||
    text(value.视频提示词) ||
    text(value.描述) ||
    text(value.画面描述) ||
    text(value.视频描述)
  );
}

function promptEntryReferenceAssetInfos(value) {
  if (!isObject(value)) return [];
  const references =
    value.reference_asset_infos ||
    value.referenceAssetInfos ||
    value.reference_assets ||
    value.referenceAssets ||
    value.references;
  return Array.isArray(references) ? references : [];
}

export function selectReferenceAssetsForSubmission(references, options = {}) {
  const projectRoot = options.projectRoot
    ? path.resolve(options.projectRoot)
    : process.cwd();
  const characterSceneCounts = options.characterSceneCounts || new Map();
  const normalized = (references || [])
    .map((reference, index) =>
      normalizeReferenceForSubmission(reference, index, projectRoot),
    )
    .filter((reference) => reference.mediaType && reference.path);

  const images = normalized.filter(
    (reference) => reference.mediaType === "image",
  );
  const videos = normalized
    .filter((reference) => reference.mediaType === "video")
    .sort((left, right) =>
      compareByRolePriority(left, right, characterSceneCounts),
    );
  const audio = normalized.filter(
    (reference) => reference.mediaType === "audio",
  );
  const omitted = [];
  const selectedImages = images.slice(0, MAX_SUBMISSION_IMAGES);
  omitted.push(
    ...images
      .slice(MAX_SUBMISSION_IMAGES)
      .map((reference) => omitReason(reference, "超过 9 个图片参考上限")),
  );

  const selectedVideos = [];
  const selectedAudio = [];
  let mediaDurationSeconds = 0;

  const requiredAudio = audio.filter((reference) => reference.required);
  if (requiredAudio.length > MAX_SUBMISSION_AUDIO) {
    throw new Error(
      `必需音频参考有 ${requiredAudio.length} 个，超过平台 3 个音频上限`,
    );
  }
  for (const reference of requiredAudio) {
    const durationSeconds = referenceDurationSeconds(reference, options);
    if (durationSeconds > MAX_REFERENCE_MEDIA_DURATION_SECONDS) {
      throw new Error(
        `${reference.name || reference.path} 的参考音频时长超过 15 秒`,
      );
    }
    mediaDurationSeconds = addReferenceDurationOrThrow({
      reference,
      durationSeconds,
      current: mediaDurationSeconds,
    });
    selectedAudio.push({ ...reference, durationSeconds });
  }

  for (const reference of videos) {
    const durationSeconds = referenceDurationSeconds(reference, options);
    if (selectedVideos.length >= MAX_SUBMISSION_VIDEOS) {
      omitted.push(omitReason(reference, "超过 3 个参考视频上限"));
      continue;
    }
    if (durationSeconds > MAX_REFERENCE_MEDIA_DURATION_SECONDS) {
      omitted.push(omitReason(reference, "单个参考视频超过 15 秒"));
      continue;
    }
    if (
      mediaDurationSeconds + durationSeconds >
      MAX_REFERENCE_MEDIA_DURATION_SECONDS
    ) {
      omitted.push(omitReason(reference, "视频和音频参考总时长超过 15 秒"));
      continue;
    }
    mediaDurationSeconds += durationSeconds;
    selectedVideos.push({ ...reference, durationSeconds });
  }

  const optionalAudio = audio
    .filter((reference) => !reference.required)
    .sort((left, right) =>
      compareByRolePriority(left, right, characterSceneCounts),
    );
  for (const reference of optionalAudio) {
    const durationSeconds = referenceDurationSeconds(reference, options);
    if (selectedAudio.length >= MAX_SUBMISSION_AUDIO) {
      omitted.push(omitReason(reference, "超过 3 个音频参考上限"));
      continue;
    }
    if (durationSeconds > MAX_REFERENCE_MEDIA_DURATION_SECONDS) {
      omitted.push(omitReason(reference, "单个参考音频超过 15 秒"));
      continue;
    }
    if (
      mediaDurationSeconds + durationSeconds >
      MAX_REFERENCE_MEDIA_DURATION_SECONDS
    ) {
      omitted.push(omitReason(reference, "视频和音频参考总时长超过 15 秒"));
      continue;
    }
    mediaDurationSeconds += durationSeconds;
    selectedAudio.push({ ...reference, durationSeconds });
  }

  const selected = retokenizeReferences([
    ...selectedVideos,
    ...selectedAudio,
    ...selectedImages,
  ]);
  return {
    selected,
    omitted,
    summary: {
      imageCount: selected.filter(
        (reference) => reference.mediaType === "image",
      ).length,
      videoCount: selected.filter(
        (reference) => reference.mediaType === "video",
      ).length,
      audioCount: selected.filter(
        (reference) => reference.mediaType === "audio",
      ).length,
      referenceMediaDurationSeconds: roundSeconds(mediaDurationSeconds),
      limits: {
        maxImages: MAX_SUBMISSION_IMAGES,
        maxVideos: MAX_SUBMISSION_VIDEOS,
        maxAudio: MAX_SUBMISSION_AUDIO,
        maxVideoAndAudioDurationSeconds: MAX_REFERENCE_MEDIA_DURATION_SECONDS,
      },
    },
  };
}

export function buildVideoGenerationPreflight({ projectRoot, episode, tasks }) {
  const normalizedEpisode = episodeNumber(episode);
  const episodeLabelValue = episodeLabel(normalizedEpisode);
  const assetIndex = buildAssetIndex(projectRoot);
  const assetDefinitions = readAssetDefinitions(projectRoot);
  const ignoredAssets = readIgnoredMissingReferenceMap(projectRoot);
  const voiceMapping = readCharacterVoiceMapping(projectRoot);
  const wardrobeEntries = readWardrobeEntries(projectRoot, normalizedEpisode);
  const scopedShots = tasks.flatMap((task) =>
    Array.isArray(task.preflight?.shots) ? task.preflight.shots : [],
  );
  const scopedCharacters = collectScopedNames(tasks, "characters").filter(
    ({ name }) =>
      !isNarratorName(name) &&
      !isIgnoredAsset(ignoredAssets, "character", name),
  );
  const scopedScenes = collectScopedNames(tasks, "scenes").filter(
    ({ name }) => !isIgnoredAsset(ignoredAssets, "scene", name),
  );
  const scopedProps = collectScopedNames(tasks, "props").filter(
    ({ name }) => !isIgnoredAsset(ignoredAssets, "prop", name),
  );
  const hardBlockers = [];
  const preferredMediaWarnings = [];

  hardBlockers.push(
    ...missingSelectedReferenceBlockers({ projectRoot, tasks }),
  );
  hardBlockers.push(
    ...missingAssetDefinitionOrImageBlockers({
      assetIndex,
      assetDefinitions,
      scopedCharacters,
      scopedScenes,
      scopedProps,
      episode: normalizedEpisode,
    }),
  );
  hardBlockers.push(
    ...missingWardrobeBlockers({
      projectRoot,
      assetIndex,
      episode: normalizedEpisode,
      tasks,
      scopedCharacters,
      scopedShots,
      wardrobeEntries,
    }),
  );

  for (const character of scopedCharacters) {
    const missing = [];
    if (!findCharacterTurnaround(assetIndex, character.name)) {
      missing.push("三视图");
    }
    if (!findCharacterReferenceVideo(assetIndex, character.name)) {
      missing.push("参考视频");
    }
    if (
      !hasUsableCharacterVoice({
        projectRoot,
        assetIndex,
        voiceMapping,
        name: character.name,
      })
    ) {
      missing.push("音色");
    }
    if (missing.length) {
      preferredMediaWarnings.push({
        kind: "missing_preferred_character_media",
        assetKind: "character",
        name: character.name,
        missing,
        groups: [...character.groups],
        message: `${character.name} 缺 ${missing.join(" / ")}`,
      });
    }
  }

  const confirmationId = preflightConfirmationId({
    episode: episodeLabelValue,
    groups: tasks.map((task) => task.groupId),
    hardBlockers,
    preferredMediaWarnings,
  });
  return {
    ok: hardBlockers.length === 0 && preferredMediaWarnings.length === 0,
    episode: episodeLabelValue,
    groups: tasks.map((task) => task.groupId),
    confirmationId,
    hardBlockers,
    preferredMediaWarnings,
    summaryZh: videoPreflightSummaryZh({
      hardBlockers,
      preferredMediaWarnings,
    }),
  };
}

function videoPreflightConfirmation(preflight, options) {
  if (preflight.hardBlockers.length > 0) {
    return { allowed: false, acceptedBy: "" };
  }
  if (preflight.preferredMediaWarnings.length === 0) {
    return { allowed: true, acceptedBy: "" };
  }
  if (options.allowMissingPreferredMedia) {
    return {
      allowed: true,
      acceptedBy: "allow-missing-preferred-media",
    };
  }
  if (text(options.confirmedMissingMedia) === preflight.confirmationId) {
    return {
      allowed: true,
      acceptedBy: `confirmed-missing-media:${preflight.confirmationId}`,
    };
  }
  return { allowed: false, acceptedBy: "" };
}

async function writeVideoPreflightReport({ projectRoot, preflight }) {
  const reportPath = path.join(
    projectRoot,
    ".shotfun",
    "runs",
    "video_generation_preflight",
    `${preflight.episode}_${preflight.confirmationId}.json`,
  );
  await writeJsonFile(reportPath, {
    ...preflight,
    generatedAt: new Date().toISOString(),
  });
  return toProjectRelative(projectRoot, reportPath);
}

function missingSelectedReferenceBlockers({ projectRoot, tasks }) {
  const blockers = [];
  for (const task of tasks) {
    const references = Array.isArray(task.preflight?.selectedReferences)
      ? task.preflight.selectedReferences
      : [];
    for (const reference of references) {
      if (!referenceRequiresLocalFile(reference)) continue;
      if (existsSync(reference.resolvedPath)) continue;
      blockers.push({
        kind: "missing_selected_reference_file",
        name: reference.name || path.basename(reference.path),
        path: toProjectRelative(projectRoot, reference.resolvedPath),
        mediaType: reference.mediaType,
        groupId: task.groupId,
        message: `${task.groupId} 引用的${mediaLabel(reference.mediaType)}不存在：${reference.path}`,
      });
    }
  }
  return blockers;
}

function missingAssetDefinitionOrImageBlockers({
  assetIndex,
  assetDefinitions,
  scopedCharacters,
  scopedScenes,
  scopedProps,
  episode,
}) {
  const blockers = [];
  for (const character of scopedCharacters) {
    const definition = assetDefinitions.characters.find((item) =>
      definitionMatches(item, character.name),
    );
    if (!definition) {
      blockers.push(newAssetBlocker("character", "角色", character));
      continue;
    }
    if (!findCharacterMainImage(assetIndex, character.name)) {
      blockers.push(
        missingImageBlocker("character", "角色", "主图/参考图", character),
      );
    }
  }
  for (const scene of scopedScenes) {
    const definition = assetDefinitions.scenes.find((item) =>
      definitionMatches(item, scene.name),
    );
    if (!definition) {
      blockers.push(newAssetBlocker("scene", "场景", scene));
      continue;
    }
    if (!findSceneImage(assetIndex, episode, scene.name, definition)) {
      blockers.push(missingImageBlocker("scene", "场景", "场景图", scene));
    }
  }
  for (const prop of scopedProps) {
    const definition = assetDefinitions.props.find((item) =>
      definitionMatches(item, prop.name),
    );
    if (!definition) {
      blockers.push(newAssetBlocker("prop", "道具", prop));
      continue;
    }
    if (!findPropImage(assetIndex, prop.name, definition)) {
      blockers.push(missingImageBlocker("prop", "道具", "道具图", prop));
    }
  }
  return blockers;
}

function missingWardrobeBlockers({
  projectRoot,
  assetIndex,
  episode,
  tasks,
  scopedCharacters,
  scopedShots,
  wardrobeEntries,
}) {
  const blockers = [];
  const storyboardPaths = unique(
    tasks.map((task) => task.preflight?.storyboardPath).filter(Boolean),
  );
  const storyboardSuggestsWork = storyboardPaths.some((relativePath) =>
    storyboardSuggestsWardrobe(
      readJsonIfExists(path.join(projectRoot, relativePath)),
    ),
  );
  if (
    storyboardSuggestsWork &&
    wardrobeEntries.length === 0 &&
    !hasEpisodeWardrobeImage(assetIndex, episode)
  ) {
    blockers.push({
      kind: "unprocessed_wardrobe",
      assetKind: "wardrobe",
      episode: episodeLabel(episode),
      groups: tasks.map((task) => task.groupId),
      message: `${episodeLabel(episode)} 分镜提示有换装处理，但没有找到换装 JSON 或换装图`,
    });
  }

  const scopedCharacterKeys = new Set(
    scopedCharacters.map((item) => normalizeName(item.name)),
  );
  for (const entry of wardrobeEntries) {
    if (!scopedCharacterKeys.has(normalizeName(entry.roleName))) continue;
    if (
      !scopedShots.some((shot) =>
        sceneIdInRange(sceneId(shot), entry.fromSc, entry.toSc, episode),
      )
    ) {
      continue;
    }
    if (findWardrobeImage(assetIndex, episode, entry)) continue;
    blockers.push({
      kind: "missing_wardrobe_image",
      assetKind: "wardrobe",
      name: entry.roleName,
      range: `${entry.fromSc}-${entry.toSc}`,
      sourcePath: entry.sourcePath,
      groups: groupsUsingWardrobe(tasks, entry, episode),
      message: `${entry.roleName} ${entry.fromSc}-${entry.toSc} 缺换装图`,
    });
  }
  return blockers;
}

function referenceRequiresLocalFile(reference) {
  const value = text(reference.path);
  return (
    value &&
    !isAssetRef(value) &&
    !isHttpUrl(value) &&
    reference.resolvedPath &&
    ["image", "video", "audio"].includes(reference.mediaType)
  );
}

function newAssetBlocker(assetKind, label, scoped) {
  return {
    kind: "unprocessed_new_asset",
    assetKind,
    name: scoped.name,
    groups: [...scoped.groups],
    message: `${label}“${scoped.name}”出现在分镜中，但还没有进入资产定义`,
  };
}

function missingImageBlocker(assetKind, label, mediaSlot, scoped) {
  return {
    kind: "missing_required_image",
    assetKind,
    name: scoped.name,
    mediaSlot,
    groups: [...scoped.groups],
    message: `${label}“${scoped.name}”缺${mediaSlot}`,
  };
}

function mediaLabel(mediaType) {
  if (mediaType === "image") return "图片";
  if (mediaType === "video") return "视频";
  if (mediaType === "audio") return "音频";
  return "媒体";
}

function collectScopedNames(tasks, key) {
  const byName = new Map();
  for (const task of tasks) {
    for (const name of nameList(task.preflight?.[key])) {
      const normalized = normalizeName(name);
      if (!normalized) continue;
      if (!byName.has(normalized)) {
        byName.set(normalized, { name, groups: new Set() });
      }
      byName.get(normalized).groups.add(task.groupId);
    }
  }
  return [...byName.values()];
}

function scopedCharacterNames(shots) {
  return unique(
    shots.flatMap((shot) =>
      nameList(shot?.characters ?? shot?.character_list ?? shot?.人物),
    ),
  ).filter((name) => !isNarratorName(name) && !isNone(name));
}

function scopedSceneNames(shots) {
  return unique(
    shots.flatMap((shot) =>
      nameList(
        shot?.set ??
          shot?.sets ??
          shot?.scene_set ??
          shot?.scene ??
          shot?.scene_list ??
          shot?.场景,
      ),
    ),
  ).filter((name) => !isNone(name));
}

function scopedPropNames(shots) {
  return unique(
    shots.flatMap((shot) =>
      nameList(shot?.props ?? shot?.prop_list ?? shot?.道具),
    ),
  ).filter((name) => !isNone(name));
}

function preflightConfirmationId(payload) {
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 16);
}

function videoPreflightSummaryZh({ hardBlockers, preferredMediaWarnings }) {
  if (hardBlockers.length) {
    return [
      `视频提交前检查发现 ${hardBlockers.length} 个硬阻塞，暂不能提交付费视频任务。`,
      ...hardBlockers.slice(0, 12).map((item) => `- ${item.message}`),
    ].join("\n");
  }
  if (preferredMediaWarnings.length) {
    return [
      "必需图片没有阻塞，但存在工作台会标红的非阻塞缺项。",
      ...preferredMediaWarnings.slice(0, 20).map((item) => `- ${item.message}`),
      "这不强制阻止继续生成视频；确认继续后会用现有主图和可用参考提交，但角色一致性和声音稳定性会弱一些。",
    ].join("\n");
  }
  return "视频提交前检查通过：必需参考图、换装图和角色偏好参考媒体均未发现缺项。";
}

export function buildSubmittedPrompt(originalPrompt, selectedReferences) {
  const prompt = text(originalPrompt);
  const referenceLine = composeReferenceLine(selectedReferences);
  const lines = prompt.split(/\r?\n/);
  if (lines[0]?.startsWith("参考信息说明：")) {
    if (referenceLine) {
      lines[0] = referenceLine;
    } else {
      lines.shift();
    }
    return lines.join("\n");
  }
  return [referenceLine, prompt].filter(Boolean).join("\n");
}

function normalizeReferenceForSubmission(reference, index, projectRoot) {
  const mediaType = mediaTypeForReference(reference);
  const rawPath = text(
    reference?.path || reference?.url || reference?.assetRef,
  );
  const resolvedPath = resolveReferencePath(projectRoot, rawPath);
  const isNarrator =
    reference?.kind === "narrator" ||
    reference?.reference_subtype === NARRATOR_REFERENCE_SUBTYPE;
  return {
    ...reference,
    sourceIndex: index,
    name: text(
      reference?.name || reference?.voice_role_name || path.basename(rawPath),
    ),
    path: rawPath,
    resolvedPath,
    mediaType,
    required: Boolean(reference?.required || isNarrator),
    durationSeconds: numberOrNull(
      reference?.durationSeconds ??
        reference?.duration_seconds ??
        reference?.media_duration_seconds ??
        reference?.duration,
    ),
  };
}

function referenceDurationSeconds(reference, options) {
  if (
    Number.isFinite(reference.durationSeconds) &&
    reference.durationSeconds > 0
  ) {
    return reference.durationSeconds;
  }
  const probe = options.durationProbe || probeMediaDurationSeconds;
  const probed = probe(reference.resolvedPath, reference);
  if (Number.isFinite(probed) && probed > 0) return probed;
  return DEFAULT_REFERENCE_MEDIA_DURATION_SECONDS;
}

function addReferenceDurationOrThrow({ reference, durationSeconds, current }) {
  if (current + durationSeconds > MAX_REFERENCE_MEDIA_DURATION_SECONDS) {
    throw new Error(
      `${reference.name || reference.path} 是必需音频，但视频和音频参考总时长会超过 15 秒`,
    );
  }
  return current + durationSeconds;
}

function mediaOptionsForSubmission(selectedReferences, projectRoot) {
  const options = {
    imageFiles: [],
    imageUrls: [],
    imageRefs: [],
    videoFiles: [],
    videoUrls: [],
    videoRefs: [],
    audioFiles: [],
    audioUrls: [],
    audioRefs: [],
  };
  for (const reference of selectedReferences) {
    const bucket = mediaOptionBucket(reference);
    if (!bucket) continue;
    options[bucket].push(
      localFileBucket(bucket) ? reference.resolvedPath : reference.path,
    );
  }
  return Object.fromEntries(
    Object.entries(options).filter(
      ([, value]) => Array.isArray(value) && value.length > 0,
    ),
  );
}

function mediaOptionBucket(reference) {
  const pathValue = text(reference.path);
  const media = reference.mediaType;
  if (!media) return "";
  const refType = isAssetRef(pathValue)
    ? "Refs"
    : isHttpUrl(pathValue)
      ? "Urls"
      : "Files";
  return `${media}${refType}`;
}

function localFileBucket(bucket) {
  return bucket.endsWith("Files");
}

function composeReferenceLine(assetInfos) {
  if (!assetInfos.length) return "";
  return `参考信息说明：${assetInfos.map(referenceSegment).join("；")}`;
}

function referenceSegment(asset) {
  const token = tokenLabel(asset.image_token, asset.mediaType);
  const name = asset.name || path.basename(asset.path);
  if (asset.mediaType === "video") {
    return `${token}是（角色：${name}，参考外形、动作状态和音色，但台词严格按本组分镜）`;
  }
  if (asset.mediaType === "audio") {
    const voiceName = asset.voice_role_name || asset.name || name;
    if (
      asset.kind === "narrator" ||
      asset.reference_subtype === NARRATOR_REFERENCE_SUBTYPE
    ) {
      return `${token}是（旁白：${voiceName} 的说话声音，只参考音色不要重复音频中的台词）`;
    }
    return `${token}是（角色：${voiceName} 的说话声音，只参考音色不要重复音频中的台词）`;
  }
  if (asset.kind === "character") return `${token}是（角色：${name}）`;
  if (asset.kind === "scene") return `${token}是（场景：${name}）`;
  if (asset.kind === "prop") return `${token}是（道具：${name}）`;
  return `${token}是（参考图：${name}）`;
}

function tokenLabel(token, mediaType) {
  const match = /^(image|video|audio)_(\d+)$/i.exec(token ?? "");
  const index = Number.parseInt(match?.[2] ?? "1", 10) || 1;
  if ((match?.[1] ?? mediaType) === "video") return `视频${index}`;
  if ((match?.[1] ?? mediaType) === "audio") return `音频${index}`;
  return `图${index}`;
}

function retokenizeReferences(references) {
  const counters = { image: 0, video: 0, audio: 0 };
  return references.map((reference) => {
    counters[reference.mediaType] += 1;
    return {
      ...reference,
      media_type: reference.mediaType,
      reference_media_type: reference.mediaType,
      image_token: `${reference.mediaType === "image" ? "image" : reference.mediaType}_${counters[reference.mediaType]}`,
    };
  });
}

function compareByRolePriority(left, right, characterSceneCounts) {
  const leftCount = characterSceneCounts.get(roleKeyForReference(left)) ?? 0;
  const rightCount = characterSceneCounts.get(roleKeyForReference(right)) ?? 0;
  if (leftCount !== rightCount) return rightCount - leftCount;
  if (left.sourceIndex !== right.sourceIndex)
    return left.sourceIndex - right.sourceIndex;
  return text(left.name).localeCompare(text(right.name));
}

function roleKeyForReference(reference) {
  return normalizeName(reference.voice_role_name || reference.name);
}

function mediaTypeForReference(reference) {
  const explicit = text(
    reference?.media_type || reference?.reference_media_type,
  ).toLowerCase();
  if (["image", "video", "audio"].includes(explicit)) return explicit;
  const extension = path
    .extname(text(reference?.path || reference?.url || ""))
    .toLowerCase();
  if (IMAGE_EXTENSIONS.has(extension)) return "image";
  if (VIDEO_EXTENSIONS.has(extension)) return "video";
  if (AUDIO_EXTENSIONS.has(extension)) return "audio";
  return "";
}

function probeMediaDurationSeconds(filePath) {
  if (
    !filePath ||
    isAssetRef(filePath) ||
    isHttpUrl(filePath) ||
    !existsSync(filePath)
  ) {
    return null;
  }
  const result = spawnSync(
    runtimeBinary("ffprobe"),
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=nw=1:nk=1",
      filePath,
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0) return null;
  return numberOrNull(result.stdout.trim());
}

async function stageGeneratedVideoArtifact({ projectRoot, result, outputPath }) {
  const source = firstVideoArtifact(result);
  if (!source.localPath && !source.url) {
    throw new Error("视频生成结果中没有找到可保存的视频产物");
  }
  const absoluteOutputPath = path.join(projectRoot, outputPath);
  await mkdir(path.dirname(absoluteOutputPath), { recursive: true });
  const candidatePath = path.join(
    path.dirname(absoluteOutputPath),
    `.${path.basename(absoluteOutputPath)}.candidate-${process.pid}-${Date.now()}.mp4`,
  );
  if (source.localPath) {
    const sourcePath = path.resolve(source.localPath);
    await copyFile(sourcePath, candidatePath);
  } else {
    await downloadFile(source.url, candidatePath);
  }
  return { candidatePath, outputPath: absoluteOutputPath };
}

async function promoteGeneratedVideoArtifact({
  projectRoot,
  candidatePath,
  outputPath,
  episode,
  groupId,
}) {
  await archiveExistingGroupVideos({
    projectRoot,
    episode,
    groupId,
  });
  await rename(candidatePath, outputPath);
  return outputPath;
}

async function verifyGeneratedVideoAspectRatio({
  filePath,
  expectedAspectRatio,
  videoDimensionProbe,
}) {
  let dimensions = null;
  try {
    dimensions = await videoDimensionProbe(filePath);
  } catch {
    dimensions = null;
  }
  return {
    ok: videoDimensionsMatchAspectRatio(dimensions, expectedAspectRatio),
    dimensions,
  };
}

export function videoDimensionsMatchAspectRatio(
  dimensions,
  expectedAspectRatio,
  tolerance = VIDEO_ASPECT_RATIO_TOLERANCE,
) {
  const width = Number(dimensions?.width);
  const height = Number(dimensions?.height);
  const expected = parseAspectRatio(expectedAspectRatio);
  if (!(width > 0) || !(height > 0) || !expected) return false;
  const actualRatio = width / height;
  const expectedRatio = expected.width / expected.height;
  return (
    Math.abs(actualRatio - expectedRatio) / expectedRatio <=
    Number(tolerance)
  );
}

function probeVideoDimensions(filePath) {
  const result = spawnSync(
    runtimeBinary("ffprobe"),
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height",
      "-of",
      "json",
      filePath,
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0) return null;
  try {
    const payload = JSON.parse(result.stdout);
    const stream = Array.isArray(payload?.streams) ? payload.streams[0] : null;
    const width = Number(stream?.width);
    const height = Number(stream?.height);
    return width > 0 && height > 0 ? { width, height } : null;
  } catch {
    return null;
  }
}

async function archiveInvalidAspectVideo({
  projectRoot,
  filePath,
  episode,
  groupId,
  dimensions,
}) {
  const historyDir = path.join(projectRoot, "视频片段", "视频", "history");
  await mkdir(historyDir, { recursive: true });
  const sizeLabel = dimensions
    ? `${dimensions.width}x${dimensions.height}`
    : "unverified";
  for (let version = 1; version < 10000; version += 1) {
    const candidate = path.join(
      historyDir,
      `${episode}_${groupId}_invalid-aspect_${sizeLabel}_v${version}.mp4`,
    );
    if (existsSync(candidate)) continue;
    await rename(filePath, candidate);
    return candidate;
  }
  throw new Error(`无法为 ${episode} ${groupId} 的错误画幅成片分配归档路径`);
}

async function archiveExistingGroupVideos({
  projectRoot,
  episode,
  groupId,
}) {
  const episodeDir = path.join(projectRoot, "视频片段", "视频", episode);
  if (!existsSync(episodeDir)) return;
  const historyDir = path.join(projectRoot, "视频片段", "视频", "history");
  await mkdir(historyDir, { recursive: true });
  const prefix = `${groupId}_`;
  for (const file of readdirSync(episodeDir)) {
    if (!file.startsWith(prefix) || path.extname(file).toLowerCase() !== ".mp4")
      continue;
    const source = path.join(episodeDir, file);
    const target = nextHistoryPath(
      historyDir,
      episode,
      groupId,
      path.extname(file),
    );
    await rename(source, target);
  }
}

function nextHistoryPath(historyDir, episode, groupId, extension) {
  for (let version = 1; version < 10000; version += 1) {
    const candidate = path.join(
      historyDir,
      `${episode}_${groupId}_v${version}${extension}`,
    );
    if (!existsSync(candidate)) return candidate;
  }
  throw new Error(`无法为 ${episode} ${groupId} 找到可用历史版本名`);
}

function firstVideoArtifact(result = {}) {
  const artifacts = [
    ...(Array.isArray(result.artifacts) ? result.artifacts : []),
    ...(Array.isArray(result.userArtifacts) ? result.userArtifacts : []),
  ];
  for (const artifact of artifacts) {
    const kind = String(artifact?.kind || "").toLowerCase();
    const localPath = artifact?.localPath || artifact?.path;
    const url = artifact?.url;
    if (kind === "video" && (localPath || url)) return { localPath, url };
  }
  const resultUrls = Array.isArray(result.resultUrls) ? result.resultUrls : [];
  if (resultUrls.length) return { url: resultUrls[0] };
  return {};
}

async function writeRunManifest({
  projectRoot,
  runDir,
  attempt,
  episode,
  tasks,
}) {
  await writeJsonFile(
    path.join(runDir, `${attempt.toLowerCase()}_manifest.json`),
    {
      schemaVersion: 1,
      workflow: "short-drama-group-video-generation",
      episode,
      attempt,
      updatedAt: new Date().toISOString(),
      status: aggregateStatus(tasks),
      tasks: tasks.map(taskSummary),
    },
  );
}

async function writeTaskState({
  projectRoot,
  runDir,
  attempt,
  episode,
  tasks,
}) {
  for (const task of tasks) {
    if (task.promptTextPath) {
      const promptPath = path.join(projectRoot, task.promptTextPath);
      await mkdir(path.dirname(promptPath), { recursive: true });
      await writeFile(promptPath, task.submittedPrompt);
    }
  }

  const statePath = path.join(projectRoot, ".shotfun", "generation_tasks.json");
  const current = readJsonIfExists(statePath) || {};
  const currentTasks = Array.isArray(current.tasks) ? current.tasks : [];
  const ids = new Set(tasks.map((task) => task.id));
  const nextTasks = currentTasks.filter((task) => !ids.has(task.id));
  nextTasks.push(
    ...tasks.map((task) => ({
      id: task.id,
      type: "group_video",
      episode,
      groupId: task.groupId,
      groupKey: task.groupKey,
      status: task.status,
      taskNo: task.taskNo || "",
      model: task.model,
      aspectRatio: task.aspectRatio,
      durationSeconds: task.durationSeconds,
      promptTextPath: task.promptTextPath,
      outputPath: task.outputPath,
      outputDimensions: task.outputDimensions || null,
      invalidArtifactPath: task.invalidArtifactPath || "",
      referencePlan: task.referencePlan,
      omittedReferences: task.omittedReferences,
      error: task.error || "",
      updatedAt: new Date().toISOString(),
      startedAt: task.startedAt || "",
      completedAt: task.completedAt || "",
    })),
  );
  await writeJsonFile(statePath, {
    ...current,
    status: aggregateStatus(tasks),
    updatedAt: new Date().toISOString(),
    tasks: nextTasks,
  });
}

async function writeStatusFiles({
  projectRoot,
  runDir,
  attempt,
  episode,
  tasks,
}) {
  const markdown = [
    `# ${episode} ${attempt} 视频生成状态`,
    "",
    `更新时间：${new Date().toISOString()}`,
    "",
    `状态：${aggregateStatus(tasks)}`,
    "",
    "| Group | 时长 | 状态 | 参考 | 任务号 | 输出 |",
    "| --- | ---: | --- | --- | --- | --- |",
    ...tasks.map((task) => {
      const refs = `${task.referencePlan.videoCount} 视频 / ${task.referencePlan.audioCount} 音频 / ${task.referencePlan.imageCount} 图片，媒体 ${task.referencePlan.referenceMediaDurationSeconds}s`;
      return `| ${task.groupId} | ${task.durationSeconds}s | ${task.status}${task.error ? `: ${task.error}` : ""} | ${refs} | ${task.taskNo || ""} | ${task.outputPath} |`;
    }),
    "",
  ].join("\n");
  await writeFile(path.join(runDir, "generation_task_status.md"), markdown);
  const visiblePath = path.join(
    projectRoot,
    "视频片段",
    "视频",
    episode,
    `${episode}_${attempt}_生成状态.md`,
  );
  await mkdir(path.dirname(visiblePath), { recursive: true });
  await writeFile(visiblePath, markdown);
}

async function writeArtifactsState({ projectRoot, attempt, episode, tasks }) {
  const artifactsPath = path.join(projectRoot, ".shotfun", "artifacts.json");
  const current = readJsonIfExists(artifactsPath) || {};
  const artifacts = Array.isArray(current.artifacts) ? current.artifacts : [];
  const keys = new Set(
    tasks.map((task) => `group_video:${episode}:${task.groupId}`),
  );
  const next = artifacts.filter((artifact) => !keys.has(artifact.id));
  next.push(
    ...tasks
      .filter(
        (task) => task.status === "SUCCESS" || task.status === "SUBMITTED",
      )
      .map((task) => ({
        id: `group_video:${episode}:${task.groupId}`,
        kind: "video",
        stage: "group-video-generation",
        label: `${episode} ${task.groupId}`,
        path: task.outputPath,
        status: task.status,
        attempt,
        dimensions: task.outputDimensions || null,
        updatedAt: new Date().toISOString(),
      })),
  );
  await writeJsonFile(artifactsPath, {
    ...current,
    updatedAt: new Date().toISOString(),
    artifacts: next,
  });
}

async function writeStageState({ projectRoot, attempt, episode, tasks }) {
  const stagePath = path.join(projectRoot, ".shotfun", "stage_state.json");
  const current = readJsonIfExists(stagePath) || {};
  await writeJsonFile(stagePath, {
    ...current,
    currentStage: "group-video-generation",
    status: aggregateStatus(tasks),
    summary: `${episode} ${attempt} 正片视频生成：${tasks.filter((task) => task.status === "SUCCESS").length}/${tasks.length} 完成`,
    updatedAt: new Date().toISOString(),
  });
}

function taskSummary(task) {
  return {
    id: task.id,
    episode: task.episode,
    groupKey: task.groupKey,
    groupId: task.groupId,
    status: task.status,
    model: task.model,
    aspectRatio: task.aspectRatio,
    durationSeconds: task.durationSeconds,
    promptTextPath: task.promptTextPath,
    outputPath: task.outputPath,
    outputDimensions: task.outputDimensions || null,
    invalidArtifactPath: task.invalidArtifactPath || "",
    taskNo: task.taskNo || "",
    referencePlan: task.referencePlan,
    omittedReferences: task.omittedReferences,
    error: task.error || "",
    videoOptions: {
      ...task.videoOptions,
      prompt: undefined,
    },
  };
}

function aggregateStatus(tasks) {
  if (tasks.some((task) => task.status === "FAILED")) return "failed";
  if (tasks.every((task) => task.status === "SUCCESS")) return "completed";
  if (
    tasks.some(
      (task) => task.status === "RUNNING" || task.status === "SUBMITTED",
    )
  )
    return "running";
  return "planned";
}

function groupingEntries(payload) {
  if (Array.isArray(payload)) {
    return payload.map((value, index) => [
      value?.key || value?.groupId || `GROUP${pad2(index + 1)}`,
      value,
    ]);
  }
  if (isObject(payload) && Array.isArray(payload.groups)) {
    return payload.groups.map((value, index) => [
      value?.key ||
        value?.groupId ||
        value?.groupName ||
        `GROUP${pad2(index + 1)}`,
      value,
    ]);
  }
  if (isObject(payload)) return Object.entries(payload);
  return [];
}

function groupShotIds(value) {
  const raw =
    value?.group ||
    value?.shots ||
    value?.shotIds ||
    value?.sceneNumbers ||
    value?.scene_numbers;
  return Array.isArray(raw)
    ? raw.map((item) => text(item)).filter(Boolean)
    : [];
}

function groupIdFor(groupingValue, index) {
  return (
    text(
      groupingValue?.groupId || groupingValue?.group_id || groupingValue?.id,
    ) || `GROUP${pad2(index + 1)}`
  );
}

function countCharacterScenes(shots) {
  const counts = new Map();
  for (const shot of shots) {
    for (const name of nameList(
      shot?.characters ?? shot?.character_list ?? shot?.人物,
    )) {
      const key = normalizeName(name);
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

function nameList(value) {
  if (Array.isArray(value)) return value.flatMap(nameList);
  if (isObject(value)) {
    return [text(value.name ?? value.title ?? value.label ?? value.id)].filter(
      Boolean,
    );
  }
  return text(value)
    .split(/[,\s，、/|]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function unique(values) {
  return [...new Set(values.map(text).filter(Boolean))];
}

function normalizeName(value) {
  return text(value).toLowerCase().replace(/\s+/g, "");
}

function isNone(value) {
  return ["无", "none", "null", "n/a", "na"].includes(normalizeName(value));
}

function storyboardSceneRecords(storyboard) {
  if (Array.isArray(storyboard)) return storyboard.filter(isObject);
  if (Array.isArray(storyboard?.chapters)) {
    return storyboard.chapters.flatMap(storyboardSceneRecords);
  }
  if (Array.isArray(storyboard?.scenes))
    return storyboard.scenes.filter(isObject);
  if (Array.isArray(storyboard?.storyboard))
    return storyboard.storyboard.filter(isObject);
  if (Array.isArray(storyboard?.shots))
    return storyboard.shots.filter(isObject);
  if (Array.isArray(storyboard?.分镜)) return storyboard.分镜.filter(isObject);
  return [];
}

function sceneId(shot) {
  return text(
    shot?.scene_number ||
      shot?.sceneNumber ||
      shot?.shot_id ||
      shot?.shotId ||
      shot?.id ||
      shot?.分镜编号,
  );
}

function sumShotDurations(shots) {
  return shots.reduce((sum, shot) => {
    return (
      sum +
      (numberOrNull(
        shot?.duration ??
          shot?.durationSeconds ??
          shot?.duration_seconds ??
          shot?.时长,
      ) || 0)
    );
  }, 0);
}

function buildAssetIndex(projectRoot) {
  const files = [];
  walkProjectFiles(projectRoot, "", files);
  return files;
}

function walkProjectFiles(projectRoot, relativeDir, files) {
  const absoluteDir = path.join(projectRoot, relativeDir);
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
    ) {
      continue;
    }
    const absolutePath = path.join(projectRoot, relativePath);
    let stats;
    try {
      stats = statSync(absolutePath);
    } catch {
      continue;
    }
    if (stats.isDirectory()) {
      walkProjectFiles(projectRoot, relativePath, files);
      continue;
    }
    files.push(relativePath);
  }
}

function readAssetDefinitions(projectRoot) {
  return {
    characters: assetRecords(
      readFirstJson(projectRoot, [
        "资产/角色/角色定义.json",
        "assets/script/step1_out.json",
      ]),
      "characters",
    ),
    scenes: assetRecords(
      readFirstJson(projectRoot, [
        "资产/场景/场景定义.json",
        "assets/script/sets.json",
      ]),
      "scenes",
    ),
    props: assetRecords(
      readFirstJson(projectRoot, [
        "资产/道具/道具定义.json",
        "assets/script/props.json",
      ]),
      "props",
    ),
  };
}

function readFirstJson(projectRoot, relativePaths) {
  for (const relativePath of relativePaths) {
    const payload = readJsonIfExists(path.join(projectRoot, relativePath));
    if (payload && Object.keys(payload).length) return payload;
  }
  return {};
}

function assetRecords(payload, kind) {
  if (Array.isArray(payload)) return payload.filter(isObject);
  if (!isObject(payload)) return [];
  if (kind === "characters") {
    return objectArray(payload.characters ?? payload.roles ?? payload.items);
  }
  if (kind === "scenes") {
    return objectArray(payload.scenes ?? payload.sets ?? payload.items);
  }
  return objectArray(payload.props ?? payload.prop_assets ?? payload.items);
}

function objectArray(value) {
  return Array.isArray(value) ? value.filter(isObject) : [];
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
    const payload = readJsonIfExists(path.join(projectRoot, relativePath));
    if (!isObject(payload)) continue;
    for (const kind of ["character", "scene", "prop"]) {
      for (const name of nameList(payload[kind])) {
        const key = normalizeName(name);
        if (key) ignored[kind].add(key);
      }
    }
  }
  return ignored;
}

function isIgnoredAsset(ignoredAssets, kind, name) {
  return ignoredAssets[kind]?.has(normalizeName(name)) ?? false;
}

function readCharacterVoiceMapping(projectRoot) {
  const payload = readJsonIfExists(
    path.join(projectRoot, "资产/角色/音色/character_voice_mapping.json"),
  );
  const mapping = isObject(payload?.character_voice_mapping)
    ? payload.character_voice_mapping
    : isObject(payload)
      ? payload
      : {};
  return new Map(
    Object.entries(mapping).flatMap(([name, value]) => {
      if (!isObject(value)) return [];
      return [
        [
          normalizeName(name),
          {
            audioPath: text(value.audio_path ?? value.audioPath ?? value.path),
            videoPath: text(
              value.video_path ??
                value.videoPath ??
                value.reference_video_path ??
                value.referenceVideoPath,
            ),
            voiceSource: text(value.voice_source ?? value.voiceSource),
          },
        ],
      ];
    }),
  );
}

function readWardrobeEntries(projectRoot, episode) {
  const candidates = [
    `资产/换装/EP${pad2(episode)}_换装.json`,
    `资产/换装/wardrobe_part${pad2(episode)}.json`,
    `资产/换装/character_wardrobe_part${pad2(episode)}.json`,
    `assets/script/wardrobe_part${pad2(episode)}.json`,
    `assets/script/character_wardrobe_part${pad2(episode)}.json`,
  ];
  return candidates.flatMap((relativePath) => {
    const payload = readJsonIfExists(path.join(projectRoot, relativePath));
    if (!payload) return [];
    return wardrobePayloadEntries(payload).flatMap((entry) => {
      const normalized = normalizeWardrobeEntry(entry, episode, relativePath);
      return normalized ? [normalized] : [];
    });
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
  const rawName = text(
    entry.name ??
      entry.characterName ??
      entry.character_name ??
      entry.roleName ??
      entry.role_name ??
      entry.character,
  );
  const roleName = stripWardrobeSceneSuffix(rawName);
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
  if (!roleName || !fromSc || !toSc) return null;
  return {
    sourcePath,
    roleName,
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
    imagePathHints: unique([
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
      ...nameList(
        entry.imagePaths ??
          entry.image_paths ??
          entry.referenceImagePaths ??
          entry.reference_image_paths ??
          entry.images,
      ),
    ]),
  };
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
    if (isFalseLike(defaultClothingFlag)) return true;
    const reason = text(
      record.change_clothing_reason ??
        record.changeClothingReason ??
        record.wardrobe_reason ??
        record.wardrobeReason,
    );
    if (isNone(reason)) return false;
    if (isTruthy(defaultClothingFlag)) {
      return wardrobeReasonSuggestsWork(reason);
    }
    return Boolean(reason);
  });
}

function wardrobeReasonSuggestsWork(reason) {
  const raw = text(reason);
  if (!raw) return false;
  const negative =
    /(无需|无明显|无时空|无时间|无身份|无服装变化|均使用默认|维持.*默认|采用默认|保持默认|无需更换)/u.test(
      raw,
    );
  const positive =
    /(use_default_clothing\s*=\s*false|换装|需(?:要)?(?:穿|换|更换)|需要.*服饰|闪回|回忆|战损|旧时服饰|不同服饰|身份状态突变)/iu.test(
      raw,
    );
  return (
    positive && (!negative || /但|然而|不过|闪回|回忆|战损|旧时/u.test(raw))
  );
}

function isFalseLike(value) {
  if (value === false) return true;
  if (typeof value === "number") return value === 0;
  const normalized = text(value).toLowerCase();
  return ["false", "no", "0", "否", "不", "不使用默认服装"].includes(
    normalized,
  );
}

function isTruthy(value) {
  if (value === true) return true;
  if (typeof value === "number") return value !== 0;
  return ["1", "true", "yes", "y", "是"].includes(text(value).toLowerCase());
}

function booleanValue(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const normalized = text(value).toLowerCase();
  if (["1", "true", "yes", "y", "是"].includes(normalized)) return true;
  if (["0", "false", "no", "n", "否"].includes(normalized)) return false;
  return null;
}

function hasEpisodeWardrobeImage(assetIndex, episode) {
  const episodeCode = episodeLabel(episode).toLowerCase();
  return assetIndex.some((file) => {
    if (!IMAGE_EXTENSIONS.has(path.extname(file).toLowerCase())) return false;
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
    return normalizeLookup(path.basename(file)).includes(episodeCode);
  });
}

function findCharacterTurnaround(assetIndex, name) {
  const candidates = characterNameCandidates(name).flatMap((candidate) => [
    candidate,
    `${candidate}_多视图`,
    `${candidate}_三视图`,
    `${candidate}_turnaround`,
    `${candidate}_three_view`,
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
    `${candidate}_音色`,
    `${candidate}_voice`,
  ]);
  return findByDirAndNames(
    assetIndex,
    ["资产/角色/音色", "assets/characters/voices"],
    candidates,
    AUDIO_EXTENSIONS,
  );
}

function hasUsableCharacterVoice({
  projectRoot,
  assetIndex,
  voiceMapping,
  name,
}) {
  const mapped = voiceMapping.get(normalizeName(name));
  if (mapped?.audioPath && projectFileExists(projectRoot, mapped.audioPath)) {
    return true;
  }
  return Boolean(findCharacterVoice(assetIndex, name));
}

function projectFileExists(projectRoot, value) {
  const raw = text(value);
  if (!raw) return false;
  const absolutePath = path.isAbsolute(raw)
    ? path.resolve(raw)
    : path.resolve(projectRoot, raw);
  return existsSync(absolutePath);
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

function findWardrobeImage(assetIndex, episode, entry) {
  if (isDefaultWardrobeReuse(entry)) {
    return (
      findCharacterTurnaround(assetIndex, entry.roleName) ||
      findCharacterMainImage(assetIndex, entry.roleName)
    );
  }
  for (const hint of entry.imagePathHints) {
    const normalizedHint = normalizePath(hint);
    if (!IMAGE_EXTENSIONS.has(path.extname(normalizedHint).toLowerCase())) {
      continue;
    }
    const match = assetIndex.find((file) =>
      pathMatchesHint(file, normalizedHint),
    );
    if (match) return match;
  }
  if (entry.reuseExisting) {
    const sourceRange = wardrobeReuseSourceRange(entry);
    if (sourceRange) {
      const sourceMatch = findByDirAndNames(
        assetIndex,
        wardrobeImageDirs(sourceRange.episode),
        wardrobeEntryNameCandidates({
          ...entry,
          fromSc: sourceRange.fromSc,
          toSc: sourceRange.toSc,
        }),
        IMAGE_EXTENSIONS,
      );
      if (sourceMatch) return sourceMatch;
    }
  }
  return findByDirAndNames(
    assetIndex,
    wardrobeImageDirs(episode),
    wardrobeEntryNameCandidates(entry),
    IMAGE_EXTENSIONS,
  );
}

function groupsUsingWardrobe(tasks, entry, episode) {
  return tasks
    .filter((task) =>
      (task.preflight?.shots || []).some((shot) =>
        sceneIdInRange(sceneId(shot), entry.fromSc, entry.toSc, episode),
      ),
    )
    .map((task) => task.groupId);
}

function findByDirAndNames(assetIndex, dirs, names, extensions) {
  const normalizedDirs = dirs.map((dir) => normalizePath(dir).toLowerCase());
  const normalizedNames = new Set(names.map(normalizeLookup).filter(Boolean));
  return (
    assetIndex.find((file) => {
      const extension = path.extname(file).toLowerCase();
      if (!extensions.has(extension)) return false;
      const dir = normalizePath(path.dirname(file)).toLowerCase();
      if (
        !normalizedDirs.some(
          (candidate) => dir === candidate || dir.startsWith(`${candidate}/`),
        )
      ) {
        return false;
      }
      return normalizedNames.has(
        normalizeLookup(path.basename(file, extension)),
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

function definitionMatches(definition, name) {
  return definitionNameCandidates(definition, "")
    .map(normalizeName)
    .includes(normalizeName(name));
}

function characterNameCandidates(name) {
  return unique([name, safeFileName(name)]);
}

function normalizeWardrobeSceneId(value, fallbackEpisode) {
  const parsed = parseVideoClipSceneId(value, fallbackEpisode);
  return parsed ? `EP${pad2(parsed.partNum)}_SC${pad2(parsed.sceneNum)}` : "";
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
  return null;
}

function wardrobeEntryNameCandidates(entry) {
  const roleCandidates = characterNameCandidates(entry.roleName);
  return unique([
    `${entry.roleName}_${entry.fromSc}_${entry.toSc}`,
    ...roleCandidates.flatMap((candidate) => [
      `${candidate}_${entry.fromSc}_${entry.toSc}`,
      `${candidate}_${safeFileName(entry.fromSc)}_${safeFileName(entry.toSc)}`,
    ]),
  ]);
}

function wardrobeImageDirs(episode) {
  return [
    `资产/换装/EP${pad2(episode)}`,
    "资产/换装",
    `assets/wardrobe/EP${pad2(episode)}`,
    "assets/wardrobe",
  ];
}

function pathMatchesHint(filePath, normalizedHint) {
  const normalizedFile = normalizePath(filePath);
  return (
    normalizedFile === normalizedHint ||
    normalizedHint.endsWith(`/${normalizedFile}`)
  );
}

function wardrobeReuseSourceRange(entry) {
  const scenes = sceneIdsFromText(entry?.reuseSource);
  const first = scenes[0];
  const last = scenes.at(-1) ?? first;
  if (!first || !last || first.partNum !== last.partNum) return null;
  return {
    episode: first.partNum,
    fromSc: `EP${pad2(first.partNum)}_SC${pad2(first.sceneNum)}`,
    toSc: `EP${pad2(last.partNum)}_SC${pad2(last.sceneNum)}`,
  };
}

function sceneIdsFromText(value) {
  const raw = text(value).toUpperCase();
  const scenes = [];
  const seen = new Set();
  for (const match of raw.matchAll(/EP\s*0*(\d+)\s*[_\-\s:]*SC\s*0*(\d+)/gi)) {
    const partNum = Number.parseInt(match[1], 10);
    const sceneNum = Number.parseInt(match[2], 10);
    const key = `${partNum}:${sceneNum}`;
    if (!seen.has(key)) {
      seen.add(key);
      scenes.push({ partNum, sceneNum });
    }
  }
  return scenes;
}

function isDefaultWardrobeReuse(entry) {
  if (!entry?.reuseExisting) return false;
  if (entry.imagePathHints.some(isCharacterImagePath)) return true;
  if (wardrobeReuseSourceRange(entry)) return false;
  const lookup = normalizeLookup(entry.reuseSource);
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

function isCharacterImagePath(filePath) {
  const normalized = normalizePath(filePath).toLowerCase();
  return (
    normalized.startsWith("资产/角色/") ||
    normalized.startsWith("assets/characters/")
  );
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
  ].includes(normalizeName(value));
}

function stripWardrobeSceneSuffix(value) {
  return text(value).replace(/[_\-\s]*EP\s*0*\d+[_\-\s]*SC\s*0*\d+.*$/i, "");
}

function normalizePath(value) {
  return text(value).replace(/\\/g, "/").replace(/^\/+/, "");
}

function normalizeLookup(value) {
  return normalizeName(value).replace(/[_-]/g, "");
}

function safeFileName(value) {
  return text(value)
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, "_");
}

function readProjectConfig(projectRoot) {
  const data =
    readJsonIfExists(path.join(projectRoot, ".shotfun", "project.json")) ||
    readJsonIfExists(path.join(projectRoot, "project.json")) ||
    {};
  return data.projectConfig || data.project_config || data;
}

function resolveDeliveryVideoAspectRatio({ aspectRatio, projectConfig }) {
  const delivery = isObject(projectConfig.delivery)
    ? projectConfig.delivery
    : {};
  const videoDelivery = isObject(projectConfig.videoDelivery)
    ? projectConfig.videoDelivery
    : isObject(projectConfig.video_delivery)
      ? projectConfig.video_delivery
      : {};
  const selected =
    text(aspectRatio) ||
    text(delivery.videoAspectRatio) ||
    text(delivery.video_aspect_ratio) ||
    text(videoDelivery.videoAspectRatio) ||
    text(videoDelivery.video_aspect_ratio) ||
    text(projectConfig.aspectRatio) ||
    text(projectConfig.aspect_ratio);
  if (!selected) {
    throw new Error(
      "项目未设置成片画幅。请先写入 projectConfig.delivery.videoAspectRatio，或显式传入 --aspect-ratio；为避免错误扣费，本次不会提交视频任务。",
    );
  }
  if (!DELIVERY_ASPECT_RATIOS.has(selected)) {
    throw new Error(
      `不支持的短剧成片画幅 ${selected}；只允许 ${Array.from(
        DELIVERY_ASPECT_RATIOS,
      ).join("、")}，本次不会提交视频任务。`,
    );
  }
  return selected;
}

function parseAspectRatio(value) {
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(text(value));
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return width > 0 && height > 0 ? { width, height } : null;
}

function formatDimensions(dimensions) {
  const width = Number(dimensions?.width);
  const height = Number(dimensions?.height);
  return width > 0 && height > 0 ? `${width}x${height}` : "无法读取宽高";
}

function firstExistingProjectPath(projectRoot, candidates) {
  for (const candidate of candidates) {
    const absolute = path.join(projectRoot, candidate);
    if (existsSync(absolute)) return absolute;
  }
  return "";
}

function resolveReferencePath(projectRoot, value) {
  const raw = text(value);
  if (!raw || isAssetRef(raw) || isHttpUrl(raw)) return raw;
  if (path.isAbsolute(raw)) return path.resolve(raw);
  return path.resolve(projectRoot, raw);
}

function normalizeRequestedGroups(groups) {
  return parseList(groups).flatMap(expandRequestedGroupToken);
}

function expandRequestedGroupToken(token) {
  const clean = text(token)
    .replace(/^第/, "")
    .replace(/组$/u, "")
    .replace(/\s+/g, "");
  const rangeMatch =
    /^(?:GROUP)?0*(\d+)(?:-|~|～|到|至|—|–)(?:GROUP)?0*(\d+)$/i.exec(clean);
  if (rangeMatch) {
    const start = Number.parseInt(rangeMatch[1], 10);
    const end = Number.parseInt(rangeMatch[2], 10);
    const step = start <= end ? 1 : -1;
    const groups = [];
    for (let current = start; current !== end + step; current += step) {
      groups.push(`GROUP${pad2(current)}`);
    }
    return groups;
  }
  const match = /^(?:GROUP)?0*(\d+)$/i.exec(clean);
  return match ? [`GROUP${pad2(Number(match[1]))}`] : [token];
}

function nextAttemptLabel(projectRoot, episode) {
  const dir = path.join(
    projectRoot,
    ".shotfun",
    "runs",
    "video_generation",
    episode,
  );
  if (!existsSync(dir)) return "R1";
  const numbers = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => /^r(\d+)$/i.exec(entry.name)?.[1])
    .filter(Boolean)
    .map(Number);
  return `R${Math.max(0, ...numbers) + 1}`;
}

function formatDurationForFile(durationSeconds) {
  if (Number.isInteger(durationSeconds)) return String(durationSeconds);
  return String(durationSeconds)
    .replace(/[^0-9.]/g, "")
    .replace(/\.$/, "");
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function episodeNumber(value) {
  const match = /(\d+)/.exec(String(value || ""));
  const number = Number.parseInt(match?.[1] || "", 10);
  if (!Number.isFinite(number) || number <= 0)
    throw new Error(`Invalid episode: ${value}`);
  return number;
}

function episodeLabel(value) {
  return `EP${pad2(episodeNumber(value))}`;
}

function omitReason(reference, reason) {
  return {
    name: reference.name,
    path: reference.path,
    mediaType: reference.mediaType,
    reason,
  };
}

function roundSeconds(value) {
  return Math.round(value * 1000) / 1000;
}

function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value) {
  return String(value ?? "").trim();
}

function isAssetRef(value) {
  return text(value).startsWith("Asset://");
}

function isHttpUrl(value) {
  return /^https?:\/\//i.test(text(value));
}

function toProjectRelative(projectRoot, value) {
  const relative = path.relative(projectRoot, path.resolve(value));
  return relative && !relative.startsWith("..") ? relative : value;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function readJsonIfExists(file) {
  try {
    if (!existsSync(file) || !statSync(file).isFile()) return null;
    return readJson(file);
  } catch {
    return null;
  }
}

async function writeJsonFile(file, payload) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`);
}

async function downloadFile(url, targetPath) {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`下载视频失败：${response.status} ${response.statusText}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  await writeFile(targetPath, buffer);
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function runNext() {
    const index = nextIndex;
    nextIndex += 1;
    if (index >= items.length) return;
    results[index] = await worker(items[index], index);
    await runNext();
  }
  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, limit), items.length) }, runNext),
  );
  return results;
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      parsed[key] = "true";
      continue;
    }
    if (parsed[key] === undefined) parsed[key] = next;
    else if (Array.isArray(parsed[key])) parsed[key].push(next);
    else parsed[key] = [parsed[key], next];
    index += 1;
  }
  return parsed;
}

function firstArg(args, key) {
  const value = args[key];
  return Array.isArray(value) ? value[0] : value;
}

function requiredArg(args, key) {
  const value = firstArg(args, key);
  if (!value) throw new Error(`Missing required --${key}`);
  return value;
}

function requiredOption(options, key) {
  const value = options?.[key];
  if (!value) throw new Error(`Missing required option: ${key}`);
  return value;
}

function booleanArg(args, key) {
  const value = firstArg(args, key);
  return value === "true" || value === "1" || value === true;
}

function positiveInteger(value, fallback) {
  const number = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function parseList(value) {
  if (Array.isArray(value)) return value.flatMap(parseList);
  return String(value || "")
    .split(/[,\s，、]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function printUsage() {
  console.log(`Usage:
  node agent-skills/drama-gen/scripts/generate-video-groups.mjs \\
    --project-root <project> \\
    --episode EP01 \\
    [--groups GROUP01,GROUP02 or GROUP01-GROUP05] \\
    [--attempt R5] \\
    [--model sd2.0-720p] \\
    [--aspect-ratio 9:16] \\
    [--concurrency 50] \\
    [--confirmed-missing-media <preflight-confirmation-id>] \\
    [--allow-missing-preferred-media] \\
    [--wait] \\
    [--dry-run]

Submits short-drama group video tasks from 视频片段/视频提示词/EPXX 视频提示词.json.
It always waits for terminal task results and local video files in production.
Long-running video tasks may stay quiet for several minutes; keep waiting for this wrapper instead of resubmitting.
It enforces 9 image refs, 3 video refs, 3 audio refs, 15s total video+audio refs, hard asset-image blockers, and a confirmation gate for missing non-blocking character 三视图/参考视频/音色.`);
}
