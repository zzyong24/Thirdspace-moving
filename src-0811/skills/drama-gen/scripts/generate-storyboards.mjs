#!/usr/bin/env node
// 媒措Moving运行适配副本：业务骨架保持作者原文，只替换网络与运行依赖。
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runChatTask as defaultRunChatTask } from "../../../engine/lib/storyboard-chat-task.mjs";
import {
  atomicWriteJson,
  modelJsonErrorDetails,
  parseModelJsonResult,
} from "../../../engine/lib/xiaofan-model-json-result.js";

export const DEFAULT_CONCURRENCY = 15;
export const DIALOGUE_LONG_CHARACTER_THRESHOLD = 25;
export const DIALOGUE_CHARACTERS_PER_SECOND = 5;
export const DIALOGUE_CHARACTER_GRACE = 3;
export const STORYBOARD_TASK_CODES = {
  zh: {
    standard: "scene_breakdown_cn_ref2v",
    fast: "scene_breakdown_cn_ref2v_tk",
  },
  en: {
    standard: "llm_scene_breakdown_ref2v_en",
    fast: "llm_scene_breakdown_ref2v_tk_en",
  },
};

const SCRIPT_DIR = "剧本";
const LEGACY_SCRIPT_DIR = "assets/pre_clipped";
const STORYBOARD_DIR = "分镜";
const LEGACY_STORYBOARD_DIR = "assets/script";
const RUN_DIR = ".shotfun/runs/storyboard_generation";
const ASSET_PATHS = {
  characters: ["资产/角色/角色定义.json", "assets/script/step1_out.json"],
  scenes: ["资产/场景/场景定义.json", "assets/script/sets.json"],
  props: ["资产/道具/道具定义.json", "assets/script/props.json"],
};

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
  const result = await generateDramaStoryboards({
    projectRoot: requiredArg(args, "project-root"),
    projectCode: firstArg(args, "project-code"),
    episodes: parseEpisodeList(firstArg(args, "episodes")),
    episode: positiveInteger(firstArg(args, "episode"), 0),
    scriptFile: firstArg(args, "script-file") || firstArg(args, "source-file"),
    scopeLabel: firstArg(args, "scope-label") || firstArg(args, "scope"),
    scopeInstruction:
      firstArg(args, "scope-instruction") || firstArg(args, "instruction"),
    outputPath: firstArg(args, "output-path"),
    scriptLanguage: firstArg(args, "script-language"),
    rhythmMode:
      firstArg(args, "rhythm-mode") || firstArg(args, "rhythm") || "premium",
    concurrency: positiveInteger(
      firstArg(args, "concurrency"),
      DEFAULT_CONCURRENCY,
    ),
    force: booleanArg(args, "force"),
    dryRun: booleanArg(args, "dry-run"),
    writeLegacy: booleanArg(args, "write-legacy"),
    progress: args.progress !== "0" && args.progress !== "false",
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.failures?.length) process.exitCode = 1;
}

export async function generateDramaStoryboards(options, deps = {}) {
  const projectRoot = path.resolve(requiredOption(options, "projectRoot"));
  const requestedEpisodes = normalizeRequestedEpisodes(options);
  const customDiscovery = discoverCustomStoryboardJob({
    projectRoot,
    scriptFile: options.scriptFile || options.sourceFile,
    scopeLabel: options.scopeLabel || options.scope,
    scopeInstruction: options.scopeInstruction || options.instruction,
    outputPath: options.outputPath,
    episode: options.episode,
    force: Boolean(options.force),
  });
  const discovery =
    customDiscovery ||
    discoverStoryboardJobs({
      projectRoot,
      episodes: requestedEpisodes,
      force: Boolean(options.force),
    });
  const jobs = discovery.jobs;
  const limit = Math.max(
    1,
    positiveInteger(options.concurrency, DEFAULT_CONCURRENCY),
  );

  if (!jobs.length) {
    const reviewEpisodes = storyboardReviewEpisodes({
      requestedEpisodes,
      successes: [],
      skipped: discovery.skipped,
    });
    return {
      ok: discovery.failures.length === 0,
      mode: "storyboard-generation",
      projectRoot,
      requestedEpisodes: customDiscovery ? [] : requestedEpisodes,
      customScope: discovery.customScope || null,
      actualConcurrency: 0,
      successes: [],
      skipped: discovery.skipped,
      failures: discovery.failures,
      storyboardReview: reviewStoryboardsForProduction({
        projectRoot,
        episodes: reviewEpisodes,
        storyboardTargets: discovery.skipped,
      }),
    };
  }

  if (options.progress !== false) {
    console.error(
      `Generating storyboards concurrently: ${jobs.length} parts queued, max concurrency ${Math.min(
        limit,
        jobs.length,
      )}.`,
    );
  }

  const assets = loadGenerationAssets(projectRoot);
  const scriptLanguage = normalizeScriptLanguage(
    options.scriptLanguage || readProjectScriptLanguage(projectRoot),
  );
  const rhythmMode = normalizeRhythmMode(options.rhythmMode);
  const taskCode = resolveStoryboardTaskCode({ scriptLanguage, rhythmMode });
  const projectCode = options.projectCode || projectRoot;
  const runChatTask = deps.runChatTask || defaultRunChatTask;
  const writeLegacy = Boolean(options.writeLegacy);

  const results = await mapLimit(jobs, limit, async (job) => {
    try {
      const result = await runStoryboardJob({
        projectRoot,
        projectCode,
        job,
        assets,
        taskCode,
        scriptLanguage,
        rhythmMode,
        dryRun: Boolean(options.dryRun),
        writeLegacy,
        runChatTask,
      });
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        episode: episodeLabel(job.episode),
        sourcePath: job.relativePath,
        error: error?.message || String(error),
        ...modelJsonErrorDetails(error),
      };
    }
  });

  const successes = results.filter((result) => result.ok);
  const failures = [
    ...discovery.failures,
    ...results.filter((result) => !result.ok),
  ];
  const reviewEpisodes = storyboardReviewEpisodes({
    requestedEpisodes,
    successes,
    skipped: discovery.skipped,
  });

  return {
    ok: failures.length === 0,
    mode: "storyboard-generation",
    projectRoot,
    projectCode,
    taskCode,
    scriptLanguage,
    rhythmMode,
    requestedEpisodes: customDiscovery ? [] : requestedEpisodes,
    customScope: discovery.customScope || null,
    requestedConcurrency: limit,
    actualConcurrency: Math.min(limit, jobs.length),
    successes,
    skipped: discovery.skipped,
    failures,
    storyboardReview: reviewStoryboardsForProduction({
      projectRoot,
      episodes: reviewEpisodes,
      storyboardTargets: [...successes, ...discovery.skipped],
    }),
  };
}

export function discoverStoryboardJobs({
  projectRoot,
  episodes = [],
  force = false,
}) {
  const scriptParts = discoverScriptParts(projectRoot);
  const requested = new Set((episodes || []).filter((episode) => episode > 0));
  const targets = requested.size
    ? scriptParts.filter((part) => requested.has(part.episode))
    : scriptParts;
  const foundEpisodes = new Set(scriptParts.map((part) => part.episode));
  const failures = [...requested]
    .filter((episode) => !foundEpisodes.has(episode))
    .map((episode) => ({
      ok: false,
      episode: episodeLabel(episode),
      error: `未找到 ${episodeLabel(episode)} 的剧本分片`,
    }));
  const jobs = [];
  const skipped = [];

  for (const part of targets) {
    const outputPath = path.join(
      projectRoot,
      storyboardRelativePath(part.episode),
    );
    if (existsSync(outputPath) && !force) {
      skipped.push({
        episode: episodeLabel(part.episode),
        sourcePath: part.relativePath,
        outputPath: toProjectRelative(projectRoot, outputPath),
        reason: "storyboard_exists",
      });
      continue;
    }
    jobs.push({
      ...part,
      outputPath,
      outputRelativePath: toProjectRelative(projectRoot, outputPath),
    });
  }

  return { jobs, skipped, failures };
}

export function discoverCustomStoryboardJob({
  projectRoot,
  scriptFile,
  scopeLabel = "",
  scopeInstruction = "",
  outputPath = "",
  episode = 0,
  force = false,
}) {
  const source = normalizeText(scriptFile);
  if (!source) return null;

  const absolutePath = path.isAbsolute(source)
    ? path.resolve(source)
    : path.resolve(projectRoot, source);
  if (!existsSync(absolutePath)) {
    return {
      customScope: normalizeText(scopeLabel) || "custom",
      jobs: [],
      skipped: [],
      failures: [
        {
          ok: false,
          episode: episodeLabel(
            resolveCustomEpisode({ episode, source, scopeLabel }),
          ),
          error: `未找到自定义分镜源文件: ${source}`,
        },
      ],
    };
  }

  const targetEpisode = resolveCustomEpisode({
    episode,
    source,
    scopeLabel,
    sourceText: safeReadText(absolutePath),
  });
  const resolvedOutput = resolveCustomStoryboardOutputPath({
    projectRoot,
    outputPath,
    episode: targetEpisode,
    scopeLabel,
  });
  const customScope = normalizeText(scopeLabel) || path.basename(source);

  if (existsSync(resolvedOutput.absolutePath) && !force) {
    return {
      customScope,
      jobs: [],
      skipped: [
        {
          episode: episodeLabel(targetEpisode),
          sourcePath: toProjectRelativeIfPossible(projectRoot, absolutePath),
          outputPath: resolvedOutput.relativePath,
          reason: "storyboard_exists",
          scopeLabel: customScope,
        },
      ],
      failures: [],
    };
  }

  return {
    customScope,
    jobs: [
      {
        episode: targetEpisode,
        relativePath: toProjectRelativeIfPossible(projectRoot, absolutePath),
        absolutePath,
        outputPath: resolvedOutput.absolutePath,
        outputRelativePath: resolvedOutput.relativePath,
        scopeLabel: customScope,
        scopeInstruction: normalizeText(scopeInstruction),
      },
    ],
    skipped: [],
    failures: [],
  };
}

async function runStoryboardJob({
  projectRoot,
  projectCode,
  job,
  assets,
  taskCode,
  scriptLanguage,
  rhythmMode,
  dryRun,
  writeLegacy,
  runChatTask,
}) {
  const partText = normalizeText(readFileSync(job.absolutePath, "utf8"));
  if (!partText) throw new Error(`剧本分片内容为空: ${job.relativePath}`);
  const shouldWriteLegacy = writeLegacy && !job.scopeLabel;

  const prompt = buildStoryboardGenerationPrompt({
    partFileName: path.basename(job.relativePath),
    partText,
    roleProfiles: assets.roleProfiles,
    sceneNames: assets.sceneNames,
    propNames: assets.propNames,
    scopeLabel: job.scopeLabel,
    scopeInstruction: job.scopeInstruction,
    projectLabel: "参考生视频项目",
  });
  const response = await runChatTask({
    projectCode,
    taskCode,
    content: prompt,
    wait: true,
    dryRun,
    operation: "drama-storyboard",
  });

  if (dryRun) {
    return {
      episode: episodeLabel(job.episode),
      sourcePath: job.relativePath,
      outputPath: job.outputRelativePath,
      promptHash: sha256(prompt),
      request: response.request,
    };
  }

  const responseText = normalizeText(response.text);
  if (!responseText) throw new Error("分镜任务成功但未返回有效文本");
  const parsed = parseModelJsonResult(responseText, {
    projectRoot,
    operation: "storyboard-generation",
    artifactKind: "storyboard",
    taskNo: response.taskNo || "",
    taskCode,
    sourcePath: job.relativePath,
    outputPath: job.outputRelativePath,
    label: "分镜任务返回",
    normalize: (payload) => renumberStoryboardPayload(payload, job.episode),
    validate: validateStoryboardPayload,
  });
  const payload = parsed.payload;

  atomicWriteJson(job.outputPath, payload);

  if (shouldWriteLegacy) {
    const legacyPath = path.join(
      projectRoot,
      `${LEGACY_STORYBOARD_DIR}/voice_scenes_out_part${pad2(job.episode)}.json`,
    );
    atomicWriteJson(legacyPath, payload);
  }

  writeStoryboardRunSidecar(projectRoot, {
    episode: job.episode,
    sourcePath: job.relativePath,
    outputPath: job.outputRelativePath,
    legacyOutputPath: shouldWriteLegacy
      ? `${LEGACY_STORYBOARD_DIR}/voice_scenes_out_part${pad2(job.episode)}.json`
      : "",
    scopeLabel: job.scopeLabel || "",
    scopeInstruction: job.scopeInstruction || "",
    taskCode,
    taskNo: response.taskNo || "",
    scriptLanguage,
    rhythmMode,
    promptHash: sha256(prompt),
    jsonRecovery: parsed.jsonRecovery,
    generatedAt: new Date().toISOString(),
  });

  return {
    episode: episodeLabel(job.episode),
    sourcePath: job.relativePath,
    outputPath: job.outputRelativePath,
    scopeLabel: job.scopeLabel || "",
    taskNo: response.taskNo || "",
    sceneCount: storyboardSceneRecords(payload).length,
    jsonRecovery: parsed.jsonRecovery,
  };
}

export function buildStoryboardGenerationPrompt({
  partFileName,
  partText,
  roleProfiles,
  sceneNames,
  propNames,
  scopeLabel = "",
  scopeInstruction = "",
  projectLabel = "参考生视频项目",
}) {
  const scopeBlock = normalizeText(scopeLabel)
    ? `【用户指定分镜范围】\n${normalizeText(scopeLabel)}\n\n`
    : "";
  const instructionBlock = normalizeText(scopeInstruction)
    ? `【用户补充要求】\n${normalizeText(scopeInstruction)}\n\n`
    : "";
  return (
    `请基于以下${projectLabel}资料，重新输出当前分片的分镜脚本 JSON。\n\n` +
    scopeBlock +
    `【当前分片文件】\n${partFileName}\n\n` +
    `【当前分片原始剧本文本】\n\`\`\`text\n${partText}\n\`\`\`\n\n` +
    instructionBlock +
    `【角色列表（含角色状态背景）】\n${JSON.stringify(roleProfiles)}\n\n` +
    `【场景列表】\n${JSON.stringify(sceneNames)}\n\n` +
    `【道具列表】\n${JSON.stringify(propNames)}\n\n` +
    "请结合角色、场景、道具列表，对当前分片原始剧本进行分镜脚本整理与补全。\n" +
    "要求：\n" +
    "1. 只输出当前分片或用户指定范围对应的 JSON，不要输出解释。\n" +
    "1.1 如果提供了用户指定分镜范围，必须严格只处理该范围，不要把同一集剩余剧情扩展进输出。\n" +
    "2. 保持原有 chapters/scenes 结构可直接保存为 voice_scenes_out_partXX.json。\n" +
    "3. 角色、场景、道具命名尽量与提供列表保持一致。如果列表中找不到，请你为分镜添加新的角色、场景和道具，但要在一整集内保持一致，不要给同一个场景道具变换名称。\n" +
    "4. 角色列表中的 background 代表角色在时代、时空、超能力、身份、状态上的差异；如果出现同名或近似角色，必须结合 background 判断并为当前分镜选择正确状态的角色。\n" +
    "5. 输出到 characters 字段里的角色名称，必须精确匹配角色列表里的 name，不要自行改写。\n" +
    "6. scene_number 按当前分片编号输出，例如 part03 对应 EP03。\n" +
    "7. 输出内容必须是完整、可直接保存的 JSON。"
  );
}

export function resolveStoryboardTaskCode({
  scriptLanguage = "zh",
  rhythmMode = "premium",
} = {}) {
  const language = normalizeScriptLanguage(scriptLanguage);
  const mode = normalizeRhythmMode(rhythmMode);
  const taskCodes = STORYBOARD_TASK_CODES[language];
  return mode === "fast_short_drama" ? taskCodes.fast : taskCodes.standard;
}

export function loadGenerationAssets(projectRoot) {
  const charactersPayload = readFirstJson(projectRoot, ASSET_PATHS.characters);
  const scenesPayload = readFirstJson(projectRoot, ASSET_PATHS.scenes);
  const propsPayload = readFirstJson(projectRoot, ASSET_PATHS.props);

  const roleProfiles = asRecordList(
    listFromPayload(charactersPayload, "characters", "角色"),
  )
    .map((item) => ({
      name: normalizeText(item.name ?? item["名称"] ?? item["名字"]),
      background: normalizeText(
        item.background ??
          item.status ??
          item.description ??
          item.visual_description ??
          item.detail_description,
      ),
    }))
    .filter((item) => item.name);
  const sceneNames = normalizeList(
    listFromPayload(scenesPayload, "scenes", "场景"),
  );
  const fallbackSetNames = normalizeList(
    listFromPayload(scenesPayload, "sets", "场景"),
  );
  const propRecords = listFromPayload(propsPayload, "props", "道具");
  const propNames = normalizeList(
    propRecords.length
      ? propRecords
      : listFromPayload(propsPayload, "prop_assets", "道具"),
  );

  return {
    roleProfiles,
    sceneNames: sceneNames.length ? sceneNames : fallbackSetNames,
    propNames,
  };
}

export function reviewStoryboardsForProduction({
  projectRoot,
  episodes = [],
  storyboardTargets = [],
} = {}) {
  const normalizedEpisodes = uniqueEpisodeNumbers(
    episodes.length ? episodes : discoverStoryboardEpisodes(projectRoot),
  );
  const reviewTargets = normalizeStoryboardReviewTargets({
    episodes: normalizedEpisodes,
    storyboardTargets,
  });
  const assets = loadGenerationAssets(projectRoot);
  const scriptLanguage = normalizeScriptLanguage(
    readProjectScriptLanguage(projectRoot),
  );
  const ignoredAssets = readIgnoredMissingReferenceMap(projectRoot);
  const known = {
    characters: new Set(assets.roleProfiles.map((item) => nameKey(item.name))),
    scenes: new Set(assets.sceneNames.map(nameKey)),
    props: new Set(assets.propNames.map(nameKey)),
  };
  const episodeReports = reviewTargets.flatMap((target) => {
    const episode = target.episode;
    const storyboardFile = target.storyboardPath
      ? existingReviewFile(projectRoot, target.storyboardPath)
      : firstExistingReviewFile(projectRoot, [
          storyboardRelativePath(episode),
          `${STORYBOARD_DIR}/EP${pad2(episode)}.json`,
          `${LEGACY_STORYBOARD_DIR}/voice_scenes_out_part${pad2(episode)}.json`,
          `${LEGACY_STORYBOARD_DIR}/storyboard_part${pad2(episode)}.json`,
        ]);
    if (!storyboardFile) return [];
    const payload = readJsonOptional(storyboardFile.absolutePath);
    const scenes = storyboardSceneRecords(payload);
    const durationSeconds = roundSeconds(sumStoryboardDuration(scenes));
    const scriptFile = target.scriptPath
      ? existingReviewFile(projectRoot, target.scriptPath)
      : firstExistingReviewFile(projectRoot, [
          `${SCRIPT_DIR}/EP${pad2(episode)}.txt`,
          `${SCRIPT_DIR}/EP${pad2(episode)}_part${pad2(episode)}.txt`,
          `${LEGACY_SCRIPT_DIR}/part${pad2(episode)}.txt`,
        ]);
    const missingAssets = {
      characters: missingStoryboardNames({
        names: scenes.flatMap((scene) =>
          nameList(scene.characters ?? scene.character_list ?? scene["人物"]),
        ),
        knownSet: known.characters,
        ignoredSet: ignoredAssets.character,
        ignoreNarrator: true,
      }),
      scenes: missingStoryboardNames({
        names: scenes.flatMap((scene) =>
          nameList(
            scene.set ??
              scene.sets ??
              scene.scene_set ??
              scene.scene ??
              scene.scene_list ??
              scene["场景"],
          ),
        ),
        knownSet: known.scenes,
        ignoredSet: ignoredAssets.scene,
      }),
      props: missingStoryboardNames({
        names: scenes.flatMap((scene) =>
          nameList(scene.props ?? scene.prop_list ?? scene["道具"]),
        ),
        knownSet: known.props,
        ignoredSet: ignoredAssets.prop,
      }),
    };
    const wardrobeSuggested = storyboardSuggestsWardrobe(payload);
    const wardrobeProcessed =
      hasWardrobeDefinition(projectRoot, episode) ||
      hasEpisodeWardrobeImage(projectRoot, episode);
    const dialogueTiming = reviewStoryboardDialogueTiming({
      scenes,
      scriptLanguage,
    });
    return [
      {
        episode: episodeLabel(episode),
        storyboardPath: storyboardFile.displayPath,
        scriptPath: scriptFile?.displayPath ?? "",
        sceneCount: scenes.length,
        durationSeconds,
        voiceContentCount: scenes.filter((scene) =>
          hasVoiceContent(scene.voice_content),
        ).length,
        pendingNewAssets: missingAssets,
        wardrobe: {
          suggested: wardrobeSuggested,
          processed: wardrobeSuggested ? wardrobeProcessed : false,
          needsReview: wardrobeSuggested && !wardrobeProcessed,
          reason: normalizeText(
            payload?.change_clothing_reason ?? payload?.changeClothingReason,
          ),
        },
        dialogueRetention: scriptFile
          ? compareDialogueRetention({
              scriptText: safeReadText(scriptFile.absolutePath),
              scenes,
            })
          : null,
        dialogueTiming,
      },
    ];
  });
  const medianDurationSeconds = median(
    episodeReports.map((report) => report.durationSeconds).filter(Boolean),
  );
  const durationWarnings = episodeReports
    .filter((report) =>
      storyboardDurationLooksIncomplete({
        durationSeconds: report.durationSeconds,
        medianDurationSeconds,
      }),
    )
    .map((report) => ({
      episode: report.episode,
      durationSeconds: report.durationSeconds,
      medianDurationSeconds,
      reason:
        medianDurationSeconds &&
        report.durationSeconds < medianDurationSeconds * 0.5
          ? "分镜总时长低于当前批次中位数的一半"
          : "分镜总时长低于短剧单集常规下限",
      recommendation: "建议重新生成这一集分镜，避免大模型偶发漏掉剧情。",
    }));
  const pendingNewAssets = episodeReports
    .filter((report) => hasPendingNewAssets(report.pendingNewAssets))
    .map((report) => ({
      episode: report.episode,
      ...report.pendingNewAssets,
    }));
  const pendingWardrobe = episodeReports
    .filter((report) => report.wardrobe.needsReview)
    .map((report) => ({
      episode: report.episode,
      reason: report.wardrobe.reason,
      recommendation: "建议先查看并处理换装，再进入分组、提示词或视频生成。",
    }));
  const dialogueRetentionWarnings = episodeReports
    .filter((report) => report.dialogueRetention?.status === "needs_review")
    .map((report) => ({
      episode: report.episode,
      ...report.dialogueRetention,
    }));
  const dialogueTimingWarnings = episodeReports.flatMap((report) =>
    report.dialogueTiming.shots
      .filter((shot) => shot.status === "needs_extension")
      .map((shot) => ({ episode: report.episode, ...shot })),
  );

  return {
    episodeCount: episodeReports.length,
    episodes: episodeReports,
    pendingNewAssets,
    pendingWardrobe,
    durationWarnings,
    dialogueRetentionWarnings,
    dialogueTimingWarnings,
    userMessageZh: storyboardReviewMessageZh({
      pendingNewAssets,
      pendingWardrobe,
      durationWarnings,
      dialogueRetentionWarnings,
      dialogueTimingWarnings,
    }),
  };
}

export function extractJsonFromText(text) {
  return parseModelJsonResult(text, { label: "分镜任务返回" }).payload;
}

export function renumberStoryboardPayload(payload, episode) {
  if (!isObject(payload)) throw new Error("分镜任务返回不是有效 JSON 对象");
  const nextPayload = cloneJson(payload);
  const chapters = Array.isArray(nextPayload.chapters)
    ? nextPayload.chapters
    : [];
  if (!chapters.length && Array.isArray(nextPayload.scenes)) {
    nextPayload.chapters = [
      {
        chapter_number: episode,
        chapter_title: `第${episode}集`,
        scenes: nextPayload.scenes,
      },
    ];
    delete nextPayload.scenes;
  }

  let currentEpisode = episode;
  for (const chapter of Array.isArray(nextPayload.chapters)
    ? nextPayload.chapters
    : []) {
    if (!isObject(chapter)) continue;
    chapter.chapter_number = currentEpisode;
    const title = normalizeText(chapter.chapter_title);
    chapter.chapter_title = title
      ? title.replace(/第\d+集/g, `第${currentEpisode}集`)
      : `第${currentEpisode}集`;
    const scenes = Array.isArray(chapter.scenes) ? chapter.scenes : [];
    scenes.forEach((scene, sceneIndex) => {
      if (!isObject(scene)) return;
      scene.scene_number = `${episodeLabel(currentEpisode)}_SC${pad2(sceneIndex + 1)}`;
      sanitizeStoryboardSceneRecordForWrite(scene);
    });
    currentEpisode += 1;
  }

  if (!("use_default_clothing" in nextPayload))
    nextPayload.use_default_clothing = "true";
  if (!("change_clothing_reason" in nextPayload))
    nextPayload.change_clothing_reason = "无";
  return nextPayload;
}

export function validateStoryboardPayload(payload) {
  if (!isObject(payload)) throw new Error("分镜 JSON 必须是对象");
  for (const key of [
    "use_default_clothing",
    "change_clothing_reason",
    "chapters",
  ]) {
    if (!(key in payload)) throw new Error(`分镜 JSON 缺少顶层字段: ${key}`);
  }
  const scenes = storyboardSceneRecords(payload);
  if (!scenes.length)
    throw new Error("分镜 JSON 没有 chapters[].scenes[] 内容");
  for (const [index, scene] of scenes.entries()) {
    if (!normalizeText(scene.scene_number)) {
      throw new Error(`第 ${index + 1} 个分镜缺少 scene_number`);
    }
  }
}

function sanitizeStoryboardSceneRecordForWrite(sceneRecord) {
  delete sceneRecord.scene_id;
  delete sceneRecord.sceneId;
  const voiceTranslate = normalizeText(sceneRecord.voice_content_translate);
  if (voiceTranslate && voiceTranslate !== "无") {
    sceneRecord.voice_content_translate = voiceTranslate;
  } else {
    delete sceneRecord.voice_content_translate;
  }
}

function storyboardReviewEpisodes({ requestedEpisodes, successes, skipped }) {
  return uniqueEpisodeNumbers([
    ...requestedEpisodes,
    ...successes.flatMap((result) => inferEpisodeNumber(result.episode)),
    ...skipped.flatMap((result) => inferEpisodeNumber(result.episode)),
  ]);
}

function normalizeStoryboardReviewTargets({ episodes, storyboardTargets }) {
  const explicitTargets = (
    Array.isArray(storyboardTargets) ? storyboardTargets : []
  ).flatMap((target) => {
    if (!isObject(target)) return [];
    const storyboardPath = normalizeText(
      target.storyboardPath ?? target.outputPath,
    );
    const scriptPath = normalizeText(target.scriptPath ?? target.sourcePath);
    const episode =
      positiveInteger(target.episode, 0) ||
      inferEpisodeNumber(storyboardPath) ||
      inferEpisodeNumber(scriptPath);
    return episode && storyboardPath
      ? [{ episode, storyboardPath, scriptPath }]
      : [];
  });
  if (explicitTargets.length) return explicitTargets;
  return episodes.map((episode) => ({
    episode,
    storyboardPath: "",
    scriptPath: "",
  }));
}

function discoverStoryboardEpisodes(projectRoot) {
  return [
    ...discoverEpisodesInDir(projectRoot, STORYBOARD_DIR, [
      /^storyboard-EP0*(\d+)\.json$/i,
      /^EP0*(\d+)\.json$/i,
    ]),
    ...discoverEpisodesInDir(projectRoot, LEGACY_STORYBOARD_DIR, [
      /^voice_scenes_out_part0*(\d+)\.json$/i,
      /^storyboard_part0*(\d+)\.json$/i,
    ]),
  ];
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

function existingReviewFile(projectRoot, candidate) {
  const requestedPath = normalizeText(candidate);
  if (!requestedPath) return null;
  const absolutePath = path.isAbsolute(requestedPath)
    ? path.resolve(requestedPath)
    : path.resolve(projectRoot, requestedPath);
  if (!existsSync(absolutePath)) return null;
  return {
    absolutePath,
    displayPath: toProjectRelativeIfPossible(projectRoot, absolutePath),
  };
}

function firstExistingReviewFile(projectRoot, candidates) {
  for (const candidate of candidates) {
    const file = existingReviewFile(projectRoot, candidate);
    if (file) return file;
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
    const payload = readJsonOptional(path.join(projectRoot, relativePath));
    if (!isObject(payload)) continue;
    for (const kind of ["character", "scene", "prop"]) {
      for (const name of nameList(payload[kind])) {
        const key = nameKey(name);
        if (key) ignored[kind].add(key);
      }
    }
  }
  return ignored;
}

function missingStoryboardNames({
  names,
  knownSet,
  ignoredSet,
  ignoreNarrator = false,
}) {
  const result = [];
  const seen = new Set();
  for (const name of nameList(names)) {
    const key = nameKey(name);
    if (
      !key ||
      seen.has(key) ||
      knownSet.has(key) ||
      ignoredSet.has(key) ||
      isNoneName(name) ||
      (ignoreNarrator && isNarratorName(name))
    ) {
      continue;
    }
    seen.add(key);
    result.push(name);
  }
  return result;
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
    const reason = normalizeText(
      record.change_clothing_reason ??
        record.changeClothingReason ??
        record.wardrobe_reason ??
        record.wardrobeReason,
    );
    if (!reason || isNoneName(reason)) return false;
    if (isTruthy(defaultClothingFlag)) {
      return wardrobeReasonSuggestsWork(reason);
    }
    return true;
  });
}

function wardrobeReasonSuggestsWork(reason) {
  const raw = normalizeText(reason);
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

function hasWardrobeDefinition(projectRoot, episode) {
  return [
    `资产/换装/EP${pad2(episode)}_换装.json`,
    `资产/换装/wardrobe_part${pad2(episode)}.json`,
    `资产/换装/character_wardrobe_part${pad2(episode)}.json`,
    `assets/script/wardrobe_part${pad2(episode)}.json`,
    `assets/script/character_wardrobe_part${pad2(episode)}.json`,
  ].some((relativePath) => existsSync(path.join(projectRoot, relativePath)));
}

function hasEpisodeWardrobeImage(projectRoot, episode) {
  const dirs = [
    `资产/换装/EP${pad2(episode)}`,
    "资产/换装",
    `assets/wardrobe/EP${pad2(episode)}`,
    "assets/wardrobe",
  ];
  const episodeToken = `ep${pad2(episode)}`;
  return dirs.some((relativeDir) => {
    const absoluteDir = path.join(projectRoot, relativeDir);
    if (!existsSync(absoluteDir)) return false;
    return readdirSync(absoluteDir).some((fileName) => {
      const extension = path.extname(fileName).toLowerCase();
      if (![".png", ".jpg", ".jpeg", ".webp"].includes(extension)) return false;
      if (relativeDir.endsWith(`EP${pad2(episode)}`)) return true;
      return fileName.toLowerCase().includes(episodeToken);
    });
  });
}

function compareDialogueRetention({ scriptText, scenes }) {
  const scriptDialogueEntries = extractScriptDialogueEntries(scriptText);
  const scriptDialogue = scriptDialogueEntries.map((entry) => entry.text);
  const storyboardVoice = scenes
    .map((scene) => normalizeText(scene.voice_content))
    .filter(hasVoiceContent);
  const voiceText = normalizeForDialogueCompare(storyboardVoice.join(""));
  const missingEntries = scriptDialogueEntries.filter((entry) => {
    const normalized = normalizeForDialogueCompare(entry.text);
    if (!normalized) return false;
    return !voiceText.includes(normalized);
  });
  const missing = missingEntries.map((entry) => entry.text);
  return {
    status: missing.length ? "needs_review" : "no_obvious_missing",
    scriptDialogueCount: scriptDialogue.length,
    storyboardVoiceContentCount: storyboardVoice.length,
    missingDialogueCount: missing.length,
    missingDialogueSamples: missing.slice(0, 8),
    missingDialogueEntries: missingEntries,
    recommendation: missing.length
      ? "请按剧本顺序和说话人复核缺失候选；先提出字段级修复方案并等待用户确认，无法可靠落位时再建议重做对应分镜。"
      : "未发现明显台词缺失；如要更严格，可人工复核 voice_content。",
  };
}

function extractScriptDialogueEntries(value) {
  return normalizeText(value)
    .split(/\r?\n/)
    .flatMap((line, lineIndex) => {
      const trimmed = normalizeText(line);
      if (!trimmed || trimmed.startsWith("△") || trimmed.startsWith("---")) {
        return [];
      }
      const match =
        /^([^：:\n]{1,40}?)(?:【[^】]*】)?(?:（[^）]*）)?\s*[:：]\s*(.+)$/u.exec(
          trimmed,
        );
      const speaker = normalizeText(match?.[1]);
      const dialogue = normalizeText(match?.[2]);
      return dialogue
        ? [
            {
              lineNumber: lineIndex + 1,
              speaker,
              text: dialogue,
            },
          ]
        : [];
    });
}

export function reviewStoryboardDialogueTiming({
  scenes = [],
  scriptLanguage = "zh",
} = {}) {
  if (normalizeScriptLanguage(scriptLanguage) !== "zh") {
    return {
      status: "not_applicable",
      reason: "25 字与每秒 5 字规则仅用于中文台词",
      thresholdCharacters: DIALOGUE_LONG_CHARACTER_THRESHOLD,
      charactersPerSecond: DIALOGUE_CHARACTERS_PER_SECOND,
      graceCharacters: DIALOGUE_CHARACTER_GRACE,
      overlongShotCount: 0,
      insufficientDurationCount: 0,
      shots: [],
    };
  }

  const shots = scenes.flatMap((scene, sceneIndex) => {
    const voiceContent = normalizeText(scene?.voice_content);
    if (!hasVoiceContent(voiceContent)) return [];
    const characterCount = spokenCharacterCount(voiceContent);
    if (characterCount <= DIALOGUE_LONG_CHARACTER_THRESHOLD) return [];
    const durationSeconds = storyboardSceneDurationSeconds(scene);
    const nominalCapacity = durationSeconds
      ? roundSeconds(durationSeconds * DIALOGUE_CHARACTERS_PER_SECOND)
      : 0;
    const allowedCapacity = durationSeconds
      ? nominalCapacity + DIALOGUE_CHARACTER_GRACE
      : 0;
    const needsExtension = !durationSeconds || characterCount > allowedCapacity;
    const suggestedDurationSeconds = needsExtension
      ? Math.max(
          1,
          Math.ceil(
            (characterCount - DIALOGUE_CHARACTER_GRACE) /
              DIALOGUE_CHARACTERS_PER_SECOND,
          ),
        )
      : durationSeconds;
    return [
      {
        sceneIndex,
        sceneNumber:
          normalizeText(
            scene?.scene_number ?? scene?.scene_id ?? scene?.sceneId,
          ) || `SC${pad2(sceneIndex + 1)}`,
        narratorInstructions: normalizeText(scene.narrator_instructions),
        voiceType: normalizeText(scene.voice_type),
        emotion: normalizeText(scene.emotion),
        voiceContent,
        characterCount,
        durationSeconds,
        nominalCapacity,
        allowedCapacity,
        suggestedDurationSeconds,
        status: needsExtension ? "needs_extension" : "within_tolerance",
        reason: needsExtension
          ? `台词超过 ${DIALOGUE_LONG_CHARACTER_THRESHOLD} 字，且超过当前时长按每秒 ${DIALOGUE_CHARACTERS_PER_SECOND} 字加 ${DIALOGUE_CHARACTER_GRACE} 字容差后的容量`
          : `台词超过 ${DIALOGUE_LONG_CHARACTER_THRESHOLD} 字，但仍在当前时长的 ${DIALOGUE_CHARACTER_GRACE} 字容差内`,
      },
    ];
  });

  const insufficientDurationCount = shots.filter(
    (shot) => shot.status === "needs_extension",
  ).length;
  return {
    status: insufficientDurationCount ? "needs_review" : "ok",
    thresholdCharacters: DIALOGUE_LONG_CHARACTER_THRESHOLD,
    charactersPerSecond: DIALOGUE_CHARACTERS_PER_SECOND,
    graceCharacters: DIALOGUE_CHARACTER_GRACE,
    overlongShotCount: shots.length,
    insufficientDurationCount,
    shots,
  };
}

function spokenCharacterCount(value) {
  return Array.from(normalizeText(value)).filter((character) =>
    /[\p{L}\p{N}]/u.test(character),
  ).length;
}

function storyboardSceneDurationSeconds(scene) {
  const duration = Number(
    scene?.duration ??
      scene?.durationSeconds ??
      scene?.duration_seconds ??
      scene?.["时长"],
  );
  return Number.isFinite(duration) && duration > 0
    ? roundSeconds(duration)
    : null;
}

function normalizeForDialogueCompare(value) {
  return normalizeText(value)
    .replace(/【[^】]*】/g, "")
    .replace(/[（(][^)）]*[)）]/g, "")
    .replace(/[，。！？、,.!?…~～\s"'“”‘’：:；;]/g, "");
}

function hasVoiceContent(value) {
  const text = normalizeText(value);
  return Boolean(text) && !isNoneName(text);
}

function sumStoryboardDuration(scenes) {
  return scenes.reduce(
    (sum, scene) =>
      sum +
      (Number(
        scene.duration ??
          scene.durationSeconds ??
          scene.duration_seconds ??
          scene["时长"],
      ) || 0),
    0,
  );
}

function storyboardDurationLooksIncomplete({
  durationSeconds,
  medianDurationSeconds,
}) {
  if (!durationSeconds) return true;
  if (durationSeconds < 45) return true;
  return (
    Boolean(medianDurationSeconds) &&
    durationSeconds < medianDurationSeconds * 0.5
  );
}

function hasPendingNewAssets(value) {
  return Boolean(
    value.characters.length || value.scenes.length || value.props.length,
  );
}

function storyboardReviewMessageZh({
  pendingNewAssets,
  pendingWardrobe,
  durationWarnings,
  dialogueRetentionWarnings,
  dialogueTimingWarnings,
}) {
  const lines = ["分镜后检查："];
  if (pendingNewAssets.length) {
    lines.push(
      `- 新资产：${pendingNewAssets
        .map((item) => item.episode)
        .join("、")} 有分镜新增角色/场景/道具，建议先查看「处理新资产」。`,
    );
  }
  if (pendingWardrobe.length) {
    lines.push(
      `- 换装：${pendingWardrobe
        .map((item) => item.episode)
        .join("、")} 有换装提示，建议先查看「处理换装」。`,
    );
  }
  if (durationWarnings.length) {
    lines.push(
      `- 分镜完整性：${durationWarnings
        .map((item) => `${item.episode} ${item.durationSeconds}s`)
        .join("、")} 明显偏短，建议重做对应分镜。`,
    );
  }
  if (dialogueRetentionWarnings.length) {
    lines.push(
      `- 台词保留：${dialogueRetentionWarnings
        .map((item) => item.episode)
        .join(
          "、",
        )} 有原剧本台词未在 voice_content 中明显命中，需要按说话人和剧本顺序复核。`,
    );
  }
  if (dialogueTimingWarnings.length) {
    const visibleWarnings = dialogueTimingWarnings.slice(0, 8);
    const remainingCount =
      dialogueTimingWarnings.length - visibleWarnings.length;
    lines.push(
      `- 台词时长：${visibleWarnings
        .map(
          (item) =>
            `${item.sceneNumber} ${item.characterCount}字/${item.durationSeconds ?? 0}s，建议 ${item.suggestedDurationSeconds}s`,
        )
        .join(
          "、",
        )}${remainingCount > 0 ? `，另有 ${remainingCount} 镜` : ""}。`,
    );
  }
  if (lines.length === 1) {
    lines.push(
      "- 新资产、换装、异常短时长、台词保留和中文台词时长未发现明显问题。",
    );
  }
  return lines.join("\n");
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[middle];
  return roundSeconds((sorted[middle - 1] + sorted[middle]) / 2);
}

function roundSeconds(value) {
  return Math.round(value * 1000) / 1000;
}

function nameList(value) {
  if (Array.isArray(value)) return value.flatMap(nameList);
  if (isObject(value)) {
    return [
      normalizeText(value.name ?? value.title ?? value.label ?? value.id),
    ].filter(Boolean);
  }
  return normalizeText(value)
    .split(/[,\s，、/|]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function nameKey(value) {
  return normalizeText(value).toLowerCase().replace(/\s+/g, "");
}

function isNoneName(value) {
  return ["无", "none", "null", "n/a", "na"].includes(nameKey(value));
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
  ].includes(nameKey(value));
}

function isFalseLike(value) {
  if (value === false) return true;
  if (typeof value === "number") return value === 0;
  const normalized = normalizeText(value).toLowerCase();
  return ["false", "no", "0", "否", "不", "不使用默认服装"].includes(
    normalized,
  );
}

function isTruthy(value) {
  if (value === true) return true;
  if (typeof value === "number") return value !== 0;
  return ["1", "true", "yes", "y", "是"].includes(
    normalizeText(value).toLowerCase(),
  );
}

function discoverScriptParts(projectRoot) {
  const canonical = discoverScriptPartsInDir(projectRoot, SCRIPT_DIR, [
    /^EP0*(\d+)\.txt$/i,
    /^EP0*(\d+)_part0*(\d+)\.txt$/i,
    /(?:^|[_\-\s])part0*(\d+)\.txt$/i,
  ]);
  if (canonical.length) return dedupeScriptPartsByEpisode(canonical);
  return dedupeScriptPartsByEpisode(
    discoverScriptPartsInDir(projectRoot, LEGACY_SCRIPT_DIR, [
      /(?:^|[_\-\s])part0*(\d+)\.txt$/i,
    ]),
  );
}

function discoverScriptPartsInDir(projectRoot, relativeDir, patterns) {
  const dir = path.join(projectRoot, relativeDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .flatMap((fileName) => {
      for (const [priority, pattern] of patterns.entries()) {
        const match = pattern.exec(fileName);
        if (!match) continue;
        const episode = Number.parseInt(match[1] || "0", 10);
        if (!episode) continue;
        const relativePath = `${relativeDir}/${fileName}`;
        return [
          {
            episode,
            relativePath,
            absolutePath: path.join(projectRoot, relativePath),
            priority,
          },
        ];
      }
      return [];
    })
    .sort(
      (left, right) =>
        left.episode - right.episode ||
        left.priority - right.priority ||
        left.relativePath.localeCompare(right.relativePath, undefined, {
          numeric: true,
          sensitivity: "base",
        }),
    )
    .map(({ priority: _priority, ...part }) => part);
}

function dedupeScriptPartsByEpisode(parts) {
  const byEpisode = new Map();
  for (const part of parts) {
    if (!byEpisode.has(part.episode)) byEpisode.set(part.episode, part);
  }
  return Array.from(byEpisode.values());
}

function normalizeRequestedEpisodes(options) {
  const episodes = [];
  if (Array.isArray(options.episodes)) episodes.push(...options.episodes);
  if (Number(options.episode) > 0) episodes.push(Number(options.episode));
  return uniqueEpisodeNumbers(episodes);
}

function readProjectScriptLanguage(projectRoot) {
  const candidates = [
    ".shotfun/project.json",
    ".shotfun/project_config.json",
    "project.json",
  ];
  for (const relativePath of candidates) {
    const payload = readJsonOptional(path.join(projectRoot, relativePath));
    const language =
      payload?.projectConfig?.scriptLanguage ??
      payload?.projectConfig?.script_language ??
      payload?.scriptLanguage ??
      payload?.script_language;
    if (normalizeText(language)) return language;
  }
  return "中文剧本";
}

function normalizeScriptLanguage(value) {
  const normalized = normalizeText(value).toLowerCase();
  if (
    normalized === "en" ||
    normalized.includes("english") ||
    normalized.includes("英文") ||
    normalized.includes("en-us")
  ) {
    return "en";
  }
  return "zh";
}

function normalizeRhythmMode(value) {
  return normalizeText(value) === "fast_short_drama"
    ? "fast_short_drama"
    : "premium";
}

function readFirstJson(projectRoot, relativePaths) {
  for (const relativePath of relativePaths) {
    const payload = readJsonOptional(path.join(projectRoot, relativePath));
    if (payload && Object.keys(payload).length) return payload;
  }
  return {};
}

function readJsonOptional(absolutePath) {
  if (!existsSync(absolutePath)) return {};
  try {
    return JSON.parse(readFileSync(absolutePath, "utf8"));
  } catch {
    return {};
  }
}

function listFromPayload(payload, primaryKey, fallbackKey) {
  if (Array.isArray(payload)) return payload;
  if (isObject(payload)) {
    if (Array.isArray(payload[primaryKey])) return payload[primaryKey];
    if (Array.isArray(payload[fallbackKey])) return payload[fallbackKey];
    if (Array.isArray(payload.items)) return payload.items;
  }
  return [];
}

function normalizeList(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (isObject(item))
        return normalizeText(
          item.name ?? item.canonical_name ?? item["名称"] ?? item["名字"],
        );
      return normalizeText(item);
    })
    .filter(Boolean);
}

function asRecordList(value) {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

function storyboardSceneRecords(payload) {
  if (!isObject(payload)) return [];
  if (Array.isArray(payload.scenes)) return payload.scenes.filter(isObject);
  if (!Array.isArray(payload.chapters)) return [];
  return payload.chapters.flatMap((chapter) =>
    isObject(chapter) && Array.isArray(chapter.scenes)
      ? chapter.scenes.filter(isObject)
      : [],
  );
}

function writeStoryboardRunSidecar(projectRoot, payload) {
  const runDir = path.join(projectRoot, RUN_DIR);
  mkdirSync(runDir, { recursive: true });
  writeFileSync(
    path.join(runDir, storyboardRunSidecarName(payload)),
    `${JSON.stringify(payload, null, 2)}\n`,
    "utf8",
  );
}

function storyboardRunSidecarName(payload) {
  const scope = sanitizeFileSegment(payload.scopeLabel);
  return scope
    ? `${episodeLabel(payload.episode)}_${scope}.json`
    : `${episodeLabel(payload.episode)}.json`;
}

async function mapLimit(items, limit, worker) {
  const results = [];
  let nextIndex = 0;
  const actualLimit = Math.max(1, Math.min(limit, items.length));
  async function runWorker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: actualLimit }, runWorker));
  return results;
}

function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!arg.startsWith("--")) throw new Error(`Unknown argument: ${arg}`);
    const key = arg.slice(2);
    if (["force", "dry-run", "write-legacy"].includes(key)) {
      options[key] = "true";
    } else {
      const value = args[index + 1];
      if (!value || value.startsWith("--"))
        throw new Error(`Missing value for ${arg}`);
      options[key] = value;
      index += 1;
    }
  }
  return options;
}

function firstArg(args, key) {
  return args?.[key] ?? "";
}

function requiredArg(args, key) {
  const value = firstArg(args, key);
  if (!normalizeText(value)) throw new Error(`Missing required --${key}`);
  return value;
}

function requiredOption(options, key) {
  const value = options?.[key];
  if (!normalizeText(value)) throw new Error(`Missing required option: ${key}`);
  return value;
}

function booleanArg(args, key) {
  return args?.[key] === "true" || args?.[key] === "1";
}

function parseEpisodeList(value) {
  const raw = normalizeText(value);
  if (!raw) return [];
  return uniqueEpisodeNumbers(
    raw.split(/[,\s]+/).flatMap((token) => {
      const rangeMatch = /^(\d+)-(\d+)$/.exec(token);
      if (rangeMatch) {
        const start = Number.parseInt(rangeMatch[1], 10);
        const end = Number.parseInt(rangeMatch[2], 10);
        return Array.from(
          { length: Math.max(0, end - start + 1) },
          (_, index) => start + index,
        );
      }
      return [Number.parseInt(token.replace(/^EP/i, ""), 10)];
    }),
  );
}

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function uniqueEpisodeNumbers(values) {
  return [
    ...new Set(
      values.map(Number).filter((value) => Number.isFinite(value) && value > 0),
    ),
  ].sort((left, right) => left - right);
}

function storyboardRelativePath(episode) {
  return `${STORYBOARD_DIR}/storyboard-${episodeLabel(episode)}.json`;
}

function resolveCustomStoryboardOutputPath({
  projectRoot,
  outputPath,
  episode,
  scopeLabel,
}) {
  const fallbackScope = sanitizeFileSegment(scopeLabel) || "custom";
  const raw =
    normalizeText(outputPath) ||
    `${STORYBOARD_DIR}/storyboard-${episodeLabel(episode)}_${fallbackScope}.json`;
  if (path.isAbsolute(raw)) {
    const absolutePath = path.resolve(raw);
    return {
      absolutePath,
      relativePath: toProjectRelativeIfPossible(projectRoot, absolutePath),
    };
  }
  const relativePath = raw
    .split(/[\\/]+/)
    .filter(Boolean)
    .join("/");
  if (!relativePath || relativePath.startsWith("..")) {
    throw new Error(`Invalid --output-path: ${raw}`);
  }
  return {
    absolutePath: path.join(projectRoot, relativePath),
    relativePath,
  };
}

function resolveCustomEpisode({
  episode,
  source = "",
  scopeLabel = "",
  sourceText = "",
}) {
  const explicit = positiveInteger(episode, 0);
  if (explicit) return explicit;
  return (
    inferEpisodeNumber(source) ||
    inferEpisodeNumber(scopeLabel) ||
    inferEpisodeNumber(sourceText) ||
    1
  );
}

function inferEpisodeNumber(value) {
  const text = normalizeText(value);
  if (!text) return 0;
  const epMatch = /EP0*(\d+)/i.exec(text);
  if (epMatch) return positiveInteger(epMatch[1], 0);
  const cnMatch = /第\s*(\d+)\s*集/.exec(text);
  if (cnMatch) return positiveInteger(cnMatch[1], 0);
  return 0;
}

function sanitizeFileSegment(value) {
  return normalizeText(value)
    .replace(/[\\/:*?"<>|#%{}[\]^~`]/g, "_")
    .replace(/\s+/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

function safeReadText(absolutePath) {
  try {
    return readFileSync(absolutePath, "utf8");
  } catch {
    return "";
  }
}

function episodeLabel(episode) {
  return `EP${pad2(episode)}`;
}

function pad2(value) {
  return String(Number.parseInt(String(value), 10)).padStart(2, "0");
}

function toProjectRelative(projectRoot, absolutePath) {
  return path.relative(projectRoot, absolutePath).split(path.sep).join("/");
}

function toProjectRelativeIfPossible(projectRoot, absolutePath) {
  const relativePath = toProjectRelative(projectRoot, absolutePath);
  return relativePath.startsWith("..") ? absolutePath : relativePath;
}

function sha256(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeText(value) {
  return String(value ?? "").trim();
}
