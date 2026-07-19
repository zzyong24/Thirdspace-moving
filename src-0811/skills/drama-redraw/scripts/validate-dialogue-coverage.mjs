#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join(
  "原片分析",
  "全剧",
  "source_episode_index.json",
);
const ASR_RAW_SUFFIX = path.join("台词", "asr_raw.json");
const ASR_STATUS_SUFFIX = path.join("台词", "asr_status.json");
const VIDEO_UNDERSTANDING_SUFFIX = path.join(
  "视频理解",
  "video_understanding.json",
);
const SOURCE_SHOTS_SUFFIX = path.join("剧情", "source_shots.json");
const PROMPT_DRAFTS_SUFFIX = path.join("提示词", "prompt_drafts.json");
const FINAL_PROMPT_DIR_SUFFIX = path.join("提示词", "final");

const DIALOGUE_AUDIO_RE =
  /dialogue|voiceover|voice-over|spoken|speaks|said|says|line|monologue|narration|narrator|旁白|台词|对白|说话|开口|独白|内心|心声/u;
const NO_DIALOGUE_RE =
  /no[- ]dialogue|no[- ]lip[- ]sync|no new dialogue|silent reaction|无台词|无对白|无声反应|静默反应/i;
const PLACEHOLDER_DIALOGUE_RE =
  /speaks a concise natural .+ adaptation preserving the original timing and emotional intent/i;

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateDialogueCoverageProject(projectRoot, {
    episodeId: args["episode-id"] ? String(args["episode-id"]) : "",
  });
  const output = JSON.stringify(result, null, 2);
  if (result.ok) {
    console.log(output);
  } else {
    console.error(output);
    process.exitCode = 1;
  }
}

export function validateDialogueCoverageProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = {
    projectRoot: root,
    episodeId: options.episodeId ? normalizeEpisodeId(options.episodeId) : "",
    checked: [],
    errors: [],
  };
  const episodes = discoverEpisodes(root).filter(
    (episode) => !ctx.episodeId || episode.episodeId === ctx.episodeId,
  );

  if (episodes.length === 0) {
    ctx.errors.push({
      error: "no redraw episodes found for dialogue coverage validation",
      episodeId: ctx.episodeId || null,
    });
  }

  for (const episode of episodes) {
    validateEpisode(ctx, episode);
  }

  return {
    ok: ctx.errors.length === 0,
    checked: ctx.checked,
    summary: {
      episodes: episodes.length,
      errors: ctx.errors.length,
    },
    errors: ctx.errors,
  };
}

function validateEpisode(ctx, episode) {
  const episodeId = episode.episodeId;
  const analysisDir = path.join("原片分析", episodeId);
  const planDir = path.join("转绘方案", episodeId);
  const videoUnderstandingPath = path.join(
    analysisDir,
    VIDEO_UNDERSTANDING_SUFFIX,
  );
  const asrRawPath = path.join(analysisDir, ASR_RAW_SUFFIX);
  const asrStatusPath = path.join(analysisDir, ASR_STATUS_SUFFIX);
  const sourceShotsPath = findSourceShotsPath(ctx.projectRoot, episodeId);
  const promptDraftsPath = path.join(planDir, PROMPT_DRAFTS_SUFFIX);
  const finalPromptDir = path.join(planDir, FINAL_PROMPT_DIR_SUFFIX);

  const hasAudio = episode.hasAudio !== false;
  const vu = readOptionalJson(ctx, videoUnderstandingPath);
  const sourceShotsPayload = sourceShotsPath
    ? readOptionalJson(ctx, sourceShotsPath)
    : null;
  const promptDraftsPayload = readOptionalJson(ctx, promptDraftsPath);

  if (hasAudio) {
    validateAsrPresence(ctx, { episodeId, asrRawPath, asrStatusPath });
  }

  if (!vu || !sourceShotsPayload) return;

  const sourceShots = shotRows(sourceShotsPayload);
  if (!sourceShots) {
    ctx.errors.push({
      episodeId,
      file:
        sourceShotsPath ||
        path.join("原片分析", episodeId, SOURCE_SHOTS_SUFFIX),
      error:
        "source_shots.json must contain top-level shots[]; legacy source_shots[]/sourceShots[] is read only for compatibility",
    });
    return;
  }

  const vuShots = Array.isArray(vu.shots) ? vu.shots : [];
  const dialogueLikeShotIds = dialogueLikeSourceShotIds(vuShots);
  const sourceShotDialogueMap = sourceShotDialogueCounts(sourceShots);
  validateDialogueObservations(ctx, {
    episodeId,
    vu,
    sourceShots,
    sourceShotsPath,
  });
  validateDialogueLikeShots(ctx, {
    episodeId,
    sourceShotsPath,
    dialogueLikeShotIds,
    sourceShotDialogueMap,
  });
  validateDialogueConcentration(ctx, {
    episodeId,
    sourceShots,
    sourceShotsPath,
  });
  validatePlaceholderDialogue(ctx, { episodeId, sourceShots, sourceShotsPath });

  if (promptDraftsPayload) {
    validatePromptDrafts(ctx, {
      episodeId,
      promptDraftsPath,
      promptDraftsPayload,
      dialogueLikeShotIds,
      sourceShotDialogueMap,
    });
  }
  validateFinalPromptFiles(ctx, {
    episodeId,
    root: ctx.projectRoot,
    finalPromptDir,
  });
}

function validateAsrPresence(ctx, { episodeId, asrRawPath, asrStatusPath }) {
  const asrRaw = readOptionalJson(ctx, asrRawPath);
  const asrStatus = readOptionalJson(ctx, asrStatusPath);

  if (!asrRaw) {
    ctx.errors.push({
      episodeId,
      file: asrRawPath,
      error: "episode has audio but missing ShotFun cloud ASR raw output",
    });
  } else if (countAsrSentences(asrRaw) === 0) {
    ctx.errors.push({
      episodeId,
      file: asrRawPath,
      error:
        "ShotFun cloud ASR raw output contains no sentence-level transcript",
    });
  }

  if (!asrStatus) {
    ctx.errors.push({
      episodeId,
      file: asrStatusPath,
      error: "episode has audio but missing ASR status file",
    });
  } else if (!asrStatusLooksSuccessful(asrStatus)) {
    ctx.errors.push({
      episodeId,
      file: asrStatusPath,
      error: "ASR status is not successful",
      status: summarizeStatus(asrStatus),
    });
  }
}

function validateDialogueObservations(
  ctx,
  { episodeId, vu, sourceShots, sourceShotsPath },
) {
  const observationCount = Array.isArray(vu.dialogueObservations)
    ? vu.dialogueObservations.filter((row) => stringValue(row?.text)).length
    : 0;
  if (observationCount === 0) return;

  const dialogueRowCount = sourceShots.reduce(
    (total, shot) =>
      total + dialogueRows(shot).filter(hasConcreteDialogue).length,
    0,
  );
  if (dialogueRowCount === 0) {
    ctx.errors.push({
      episodeId,
      file: sourceShotsPath,
      error:
        "video_understanding has dialogueObservations but source_shots has no concrete dialogueEvents rows",
      dialogueObservations: observationCount,
    });
  }
}

function validateDialogueLikeShots(
  ctx,
  { episodeId, sourceShotsPath, dialogueLikeShotIds, sourceShotDialogueMap },
) {
  for (const shotId of dialogueLikeShotIds) {
    if ((sourceShotDialogueMap.get(shotId) ?? 0) > 0) continue;
    ctx.errors.push({
      episodeId,
      file: sourceShotsPath,
      sourceShotId: shotId,
      error:
        "video_understanding marks this shot as dialogue/voiceover-like but source_shots has no concrete dialogueEvents; do not silently render it as no-dialogue",
    });
  }
}

function validateDialogueConcentration(
  ctx,
  { episodeId, sourceShots, sourceShotsPath },
) {
  const concreteByShot = sourceShots.map(
    (shot) => dialogueRows(shot).filter(hasConcreteDialogue).length,
  );
  const total = concreteByShot.reduce((sum, count) => sum + count, 0);
  if (total < 4 || concreteByShot.length < 6) return;
  const firstTwo = concreteByShot
    .slice(0, 2)
    .reduce((sum, count) => sum + count, 0);
  const latterHalf = concreteByShot
    .slice(Math.floor(concreteByShot.length / 2))
    .reduce((sum, count) => sum + count, 0);
  if (firstTwo / total >= 0.8 && latterHalf === 0) {
    ctx.errors.push({
      episodeId,
      file: sourceShotsPath,
      error:
        "dialogueEvents are concentrated in the opening shots while the latter half has no dialogue; ASR/global-time alignment is likely broken",
      totalDialogueRows: total,
      firstTwoDialogueRows: firstTwo,
    });
  }
}

function validatePlaceholderDialogue(
  ctx,
  { episodeId, sourceShots, sourceShotsPath },
) {
  for (const [shotIndex, shot] of sourceShots.entries()) {
    for (const [dialogueIndex, dialogue] of dialogueRows(shot).entries()) {
      const targetText = stringValue(dialogue.targetText ?? dialogue.text);
      if (!PLACEHOLDER_DIALOGUE_RE.test(targetText)) continue;
      ctx.errors.push({
        episodeId,
        file: sourceShotsPath,
        sourceShotId: sourceShotId(shot, shotIndex),
        dialogueIndex,
        error:
          "dialogueEvents/dialogue rows contain placeholder target dialogue instead of a real localized line",
        targetText,
      });
    }
  }
}

function validatePromptDrafts(
  ctx,
  {
    episodeId,
    promptDraftsPath,
    promptDraftsPayload,
    dialogueLikeShotIds,
    sourceShotDialogueMap,
  },
) {
  const promptUnits = getPromptUnits(promptDraftsPayload);
  if (promptUnits.length === 0) return;
  for (const [unitIndex, unit] of promptUnits.entries()) {
    const unitId =
      stringValue(unit.unit_id) ||
      stringValue(unit.unitId) ||
      `unit-${unitIndex + 1}`;
    const promptText = stringValue(unit.promptText);
    if (PLACEHOLDER_DIALOGUE_RE.test(promptText)) {
      ctx.errors.push({
        episodeId,
        file: promptDraftsPath,
        unitId,
        error: "prompt contains placeholder target dialogue text",
      });
    }
    for (const subShot of getSubShots(unit)) {
      const shotId =
        stringValue(subShot.source_shot_id) ||
        stringValue(subShot.sourceShotId);
      if (!shotId) continue;
      const dialogueText = stringifyDialogueRows(subShot);
      const concreteCount = sourceShotDialogueMap.get(shotId) ?? 0;
      if (concreteCount > 0 && NO_DIALOGUE_RE.test(dialogueText)) {
        ctx.errors.push({
          episodeId,
          file: promptDraftsPath,
          unitId,
          sourceShotId: shotId,
          error:
            "prompt marks a source shot with concrete dialogueEvents as no-dialogue/no-lip-sync",
        });
      }
      if (
        dialogueLikeShotIds.has(shotId) &&
        concreteCount === 0 &&
        NO_DIALOGUE_RE.test(dialogueText)
      ) {
        ctx.errors.push({
          episodeId,
          file: promptDraftsPath,
          unitId,
          sourceShotId: shotId,
          error:
            "prompt renders a dialogue/voiceover-like source shot as no-dialogue before dialogue alignment is resolved",
        });
      }
      if (PLACEHOLDER_DIALOGUE_RE.test(dialogueText)) {
        ctx.errors.push({
          episodeId,
          file: promptDraftsPath,
          unitId,
          sourceShotId: shotId,
          error: "prompt contains placeholder target dialogue text",
        });
      }
    }
  }
}

function validateFinalPromptFiles(ctx, { episodeId, root, finalPromptDir }) {
  const absoluteDir = path.join(root, finalPromptDir);
  if (!existsSync(absoluteDir)) return;
  const files = readdirSync(absoluteDir).filter((name) =>
    name.endsWith(".prompt.txt"),
  );
  for (const fileName of files) {
    const relativePath = path.join(finalPromptDir, fileName);
    const content = readFile(ctx, relativePath);
    if (!content) continue;
    if (PLACEHOLDER_DIALOGUE_RE.test(content)) {
      ctx.errors.push({
        episodeId,
        file: relativePath,
        error: "final prompt contains placeholder target dialogue text",
      });
    }
  }
}

function discoverEpisodes(root) {
  const index = readJsonIfExists(path.join(root, SOURCE_EPISODE_INDEX));
  if (Array.isArray(index?.episodes)) {
    return index.episodes
      .map((episode) => ({
        episodeId: normalizeEpisodeId(
          episode.episodeId ?? episode.id ?? episode.sourceNumber,
        ),
        hasAudio: episode.hasAudio,
      }))
      .filter((episode) => episode.episodeId);
  }

  const analysisRoot = path.join(root, "原片分析");
  if (!existsSync(analysisRoot)) return [];
  return readdirSync(analysisRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => normalizeEpisodeId(entry.name))
    .filter(Boolean)
    .map((episodeId) => ({ episodeId, hasAudio: true }));
}

function dialogueLikeSourceShotIds(vuShots) {
  const ids = new Set();
  for (const [index, shot] of vuShots.entries()) {
    const text = normalizeLooseString([
      shot?.audio,
      shot?.audioObservation,
      shot?.audioSfxMusic,
      shot?.audio_sfx_music,
      shot?.visual_action,
      shot?.visualAction,
      shot?.sourceVisualAction,
      ...(Array.isArray(shot?.dialogueEvents) ? shot.dialogueEvents : []),
    ]);
    if (!isDialogueLikeText(text)) continue;
    ids.add(sourceShotId(shot, index));
  }
  return ids;
}

function isDialogueLikeText(text) {
  return DIALOGUE_AUDIO_RE.test(text) && !NO_DIALOGUE_RE.test(text);
}

function sourceShotDialogueCounts(sourceShots) {
  const result = new Map();
  for (const [index, shot] of sourceShots.entries()) {
    result.set(
      sourceShotId(shot, index),
      dialogueRows(shot).filter(hasConcreteDialogue).length,
    );
  }
  return result;
}

function sourceShotId(shot, index) {
  return (
    stringValue(shot?.source_shot_id) ||
    stringValue(shot?.sourceShotId) ||
    stringValue(shot?.sourceShotID) ||
    (Number.isFinite(Number(shot?.shot_number))
      ? `shot_${String(Number(shot.shot_number)).padStart(4, "0")}`
      : Number.isFinite(Number(shot?.shotNumber))
        ? `shot_${String(Number(shot.shotNumber)).padStart(4, "0")}`
        : `shot_${String(index + 1).padStart(4, "0")}`)
  );
}

function countAsrSentences(payload) {
  let count = 0;
  const visit = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!isRecord(value)) return;
    if (
      Number.isFinite(
        Number(value.begin_time ?? value.beginTime ?? value.startSeconds),
      ) &&
      Number.isFinite(
        Number(value.end_time ?? value.endTime ?? value.endSeconds),
      ) &&
      stringValue(value.text)
    ) {
      count += 1;
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(payload);
  return count;
}

function asrStatusLooksSuccessful(status) {
  const values = [
    status.ok,
    status.success,
    status.status,
    status.task?.status,
    status.resultPayload?.success,
  ];
  return values.some((value) => {
    if (value === true) return true;
    const text = stringValue(value).toLowerCase();
    return [
      "ok",
      "success",
      "succeeded",
      "completed",
      "ready",
      "transcript_available",
      "transcript_available_srt_empty",
    ].includes(text);
  });
}

function summarizeStatus(status) {
  return {
    ok: status.ok,
    success: status.success,
    status: status.status,
    taskStatus: status.task?.status,
    error: status.error ?? status.errorMessage ?? status.task?.errorMessage,
  };
}

function dialogueRows(shot) {
  if (Array.isArray(shot?.dialogueEvents)) return shot.dialogueEvents;
  if (Array.isArray(shot?.dialogue_timing)) return shot.dialogue_timing;
  if (Array.isArray(shot?.dialogueTiming)) return shot.dialogueTiming;
  if (Array.isArray(shot?.dialogue)) return shot.dialogue;
  return [];
}

function hasConcreteDialogue(dialogue) {
  const text = stringValue(
    dialogue?.observedText ??
      dialogue?.targetText ??
      dialogue?.text ??
      dialogue?.sourceText,
  );
  return Boolean(text) && !NO_DIALOGUE_RE.test(text);
}

function stringifyDialogueRows(subShot) {
  const rows = [
    ...(Array.isArray(subShot?.dialogueEvents) ? subShot.dialogueEvents : []),
    ...(Array.isArray(subShot?.dialogue_timing) ? subShot.dialogue_timing : []),
    ...(Array.isArray(subShot?.dialogueTiming) ? subShot.dialogueTiming : []),
    ...(Array.isArray(subShot?.dialogue) ? subShot.dialogue : []),
  ];
  return rows.map((row) => JSON.stringify(row)).join("\n");
}

function findSourceShotsPath(root, episodeId) {
  const candidates = [
    path.join("原片分析", episodeId, SOURCE_SHOTS_SUFFIX),
    path.join("转绘方案", episodeId, SOURCE_SHOTS_SUFFIX),
  ];
  return (
    candidates.find((relativePath) =>
      existsSync(path.join(root, relativePath)),
    ) || ""
  );
}

function shotRows(payload) {
  return arrayField(payload, ["shots", "source_shots", "sourceShots"]);
}

function getPromptUnits(payload) {
  if (Array.isArray(payload?.prompt_units)) return payload.prompt_units;
  if (Array.isArray(payload?.promptUnits)) return payload.promptUnits;
  if (Array.isArray(payload?.units)) return payload.units;
  if (Array.isArray(payload)) return payload;
  return [];
}

function getSubShots(unit) {
  if (Array.isArray(unit?.sub_shots)) return unit.sub_shots;
  if (Array.isArray(unit?.subShots)) return unit.subShots;
  return [];
}

function portablePath(value) {
  return String(value ?? "").replace(/\\/g, "/");
}

function readOptionalJson(ctx, relativePath) {
  const absolutePath = path.join(ctx.projectRoot, relativePath);
  if (!existsSync(absolutePath)) return null;
  ctx.checked.push(portablePath(relativePath));
  try {
    return JSON.parse(readFileSync(absolutePath, "utf8"));
  } catch (error) {
    ctx.errors.push({
      file: relativePath,
      error: "invalid JSON",
      detail: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

function readFile(ctx, relativePath) {
  try {
    ctx.checked.push(portablePath(relativePath));
    return readFileSync(path.join(ctx.projectRoot, relativePath), "utf8");
  } catch {
    return "";
  }
}

function readJsonIfExists(absolutePath) {
  if (!existsSync(absolutePath)) return null;
  try {
    return JSON.parse(readFileSync(absolutePath, "utf8"));
  } catch {
    return null;
  }
}

function arrayField(payload, keys) {
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return null;
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function normalizeEpisodeId(value) {
  const text = stringValue(value);
  if (!text) return "";
  const match = text.match(/(\d+)/);
  if (!match) return text.toUpperCase();
  return `EP${String(Number(match[1])).padStart(2, "0")}`;
}

function normalizeLooseString(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => normalizeLooseString(item))
      .join("\n")
      .normalize("NFKC")
      .toLowerCase();
  }
  if (isRecord(value)) {
    return Object.values(value)
      .map((item) => normalizeLooseString(item))
      .join("\n")
      .normalize("NFKC")
      .toLowerCase();
  }
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase();
}

function stringValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
