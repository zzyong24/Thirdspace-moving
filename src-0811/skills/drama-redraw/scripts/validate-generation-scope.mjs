#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join(
  "原片分析",
  "全剧",
  "source_episode_index.json",
);
const SOURCE_SHOTS_SUFFIX = path.join("剧情", "source_shots.json");
const TARGET_SHOTS_SUFFIX = path.join("分镜", "target_shots.json");
const GENERATION_UNITS_SUFFIX = path.join("分段", "generation_units.json");
const PROMPT_DRAFTS_SUFFIX = path.join("提示词", "prompt_drafts.json");
const PROMPT_MANIFEST_SUFFIX = path.join("提示词", "prompt_manifest.json");
const PRE_GENERATION_CONFIRMATION_SUFFIX = path.join(
  "确认",
  "pre_generation_confirmation.md",
);
const GENERATION_TASKS = path.join(".shotfun", "generation_tasks.json");
const MIN_UNIT_DURATION_SECONDS = 4;
const MAX_UNIT_DURATION_SECONDS = 15;

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateGenerationScopeProject(projectRoot, {
    episodeId: args["episode-id"] ? String(args["episode-id"]) : "",
    scope: args.scope ? String(args.scope) : "",
    stage: args.stage ? String(args.stage) : "",
  });
  const output = JSON.stringify(result, null, 2);
  if (result.ok) {
    console.log(output);
  } else {
    console.error(output);
    process.exitCode = 1;
  }
}

export function validateGenerationScopeProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = {
    projectRoot: root,
    checked: [],
    errors: [],
  };
  const allEpisodes = discoverEpisodes(root);
  const expectedEpisodes = expectedEpisodeIds(root, allEpisodes, options);
  const stage = normalizeStage(options.stage);
  const tasksPayload =
    stage === "submit" ? readOptionalJson(ctx, GENERATION_TASKS) : null;
  const tasks = stage === "submit" ? getTasks(tasksPayload) : [];

  if (expectedEpisodes.length === 0) {
    ctx.errors.push({
      error: "no expected episodes found for generation scope validation",
      scope: options.scope || null,
      episodeId: options.episodeId || null,
    });
  }

  const tasksByEpisode = groupTasksByEpisode(tasks);
  for (const episodeId of expectedEpisodes) {
    validateEpisode(ctx, {
      episodeId,
      stage,
      tasks: tasksByEpisode.get(episodeId) ?? [],
    });
  }

  return {
    ok: ctx.errors.length === 0,
    checked: ctx.checked,
    summary: {
      expectedEpisodes: expectedEpisodes.length,
      taskEpisodes: tasksByEpisode.size,
      tasks: tasks.length,
      stage,
      errors: ctx.errors.length,
    },
    expectedEpisodes,
    taskEpisodes: [...tasksByEpisode.keys()].sort(),
    errors: ctx.errors,
  };
}

function validateEpisode(ctx, { episodeId, stage, tasks }) {
  const generationUnitsPath = path.join(
    "转绘方案",
    episodeId,
    GENERATION_UNITS_SUFFIX,
  );
  const promptDraftsPath = path.join(
    "转绘方案",
    episodeId,
    PROMPT_DRAFTS_SUFFIX,
  );
  const targetShotsPath = path.join(
    "转绘方案",
    episodeId,
    TARGET_SHOTS_SUFFIX,
  );
  const promptManifestPath = path.join(
    "转绘方案",
    episodeId,
    PROMPT_MANIFEST_SUFFIX,
  );
  const preGenerationConfirmationPath = path.join(
    "转绘方案",
    episodeId,
    PRE_GENERATION_CONFIRMATION_SUFFIX,
  );
  const sourceShotsPath = findSourceShotsPath(ctx.projectRoot, episodeId);
  const generationUnitsPayload = readOptionalJson(ctx, generationUnitsPath);
  const promptDraftsPayload = readOptionalJson(ctx, promptDraftsPath);
  const targetShotsPayload = readOptionalJson(ctx, targetShotsPath);
  const promptManifestPayload = readOptionalJson(ctx, promptManifestPath);
  const sourceShotsPayload = sourceShotsPath
    ? readOptionalJson(ctx, sourceShotsPath)
    : null;

  if (!generationUnitsPayload) {
    ctx.errors.push({
      episodeId,
      file: generationUnitsPath,
      error:
        "expected episode is missing generation_units.json; full-series generation cannot skip it",
      });
    return;
  }
  if (!targetShotsPayload) {
    ctx.errors.push({
      episodeId,
      file: targetShotsPath,
      error:
        "expected episode is missing target_shots.json; generation_units and final prompts must be built from target shots",
    });
  }
  if (!promptManifestPayload) {
    ctx.errors.push({
      episodeId,
      file: promptManifestPath,
      error:
        "expected episode is missing prompt_manifest.json; final prompts must use manifest asset bindings",
    });
  }
  if (!existsSync(path.join(ctx.projectRoot, preGenerationConfirmationPath))) {
    ctx.errors.push({
      episodeId,
      file: preGenerationConfirmationPath,
      error:
        "expected episode is missing pre_generation_confirmation.md; video plan confirmation cannot skip it",
    });
  } else {
    ctx.checked.push(preGenerationConfirmationPath);
  }

  const generationUnits = generationUnitRows(generationUnitsPayload);
  const expectedUnitIds = generationUnitIds(generationUnitsPayload);
  if (expectedUnitIds.length === 0) {
    ctx.errors.push({
      episodeId,
      file: generationUnitsPath,
      error: "generation_units.json has no generation units",
    });
  }
  validateGenerationUnitDurations(ctx, {
      episodeId,
      generationUnitsPath,
      generationUnits,
      targetShotsPayload,
    });
  validateGenerationUnitSubShots(ctx, {
    episodeId,
    generationUnitsPath,
    generationUnits,
  });
  validateSourceShotCoverage(ctx, {
    episodeId,
    sourceShotsPath,
    sourceShotsPayload,
    generationUnitsPath,
    generationUnits,
  });
  validatePromptManifestUnitCoverage(ctx, {
    episodeId,
    promptManifestPath,
    promptManifestPayload,
    expectedUnitIds,
  });
  validatePromptDraftIsNotCanonical(ctx, {
    episodeId,
    promptDraftsPath,
    promptDraftsPayload,
  });

  if (stage !== "submit") return;

  if (tasks.length === 0) {
    ctx.errors.push({
      episodeId,
      file: GENERATION_TASKS,
      error: "expected episode has no submitted generation tasks",
    });
    return;
  }

  const submittedUnitIds = new Set(tasks.map(taskUnitId).filter(Boolean));
  const unitById = new Map(
    generationUnits.map((unit, index) => [generationUnitId(unit, index), unit]),
  );
  for (const unitId of expectedUnitIds) {
    if (submittedUnitIds.has(unitId)) {
      const task = tasks.find((row) => taskUnitId(row) === unitId);
      validateTaskRequestedDuration(ctx, {
        episodeId,
        unitId,
        task,
        unit: unitById.get(unitId),
      });
      continue;
    }
    ctx.errors.push({
      episodeId,
      file: GENERATION_TASKS,
      unitId,
      error:
        "generation task manifest is missing a task for this expected generation unit",
    });
  }
}

function validateSourceShotCoverage(
  ctx,
  {
    episodeId,
    sourceShotsPath,
    sourceShotsPayload,
    generationUnitsPath,
    generationUnits,
  },
) {
  if (!sourceShotsPath || !sourceShotsPayload) {
    ctx.errors.push({
      episodeId,
      file: path.join("转绘方案", episodeId, SOURCE_SHOTS_SUFFIX),
      error:
        "missing source_shots.json; generation_units cannot be accepted until source timeline coverage is complete",
    });
    return;
  }
  const sourceShots = sourceShotRows(sourceShotsPayload);
  if (sourceShots.length === 0) {
    ctx.errors.push({
      episodeId,
      file: sourceShotsPath,
      error: "source_shots.json has no source shot rows",
    });
    return;
  }

  const unitRows = generationUnits
    .map((unit, index) => ({
      id: generationUnitId(unit, index),
      startSeconds: generationUnitStartSeconds(unit),
      endSeconds: generationUnitEndSeconds(unit),
      sourceShotIds: unitSourceShotIds(unit),
    }))
    .sort((a, b) => a.startSeconds - b.startSeconds);

  validateTimelineIntervalsCover(ctx, {
    episodeId,
    file: generationUnitsPath,
    label: "generation_units",
    sourceRows: sourceShots,
    coveringRows: unitRows,
  });

  const coveredSourceShotIds = new Set(
    unitRows.flatMap((unit) => unit.sourceShotIds),
  );
  for (const sourceShot of sourceShots) {
    if (!sourceShot.id || coveredSourceShotIds.has(sourceShot.id)) continue;
    ctx.errors.push({
      episodeId,
      file: generationUnitsPath,
      sourceShotId: sourceShot.id,
      error:
        "source shot is not assigned to any generation unit; rebuild generation_units before continuing",
    });
  }
}

function validateTimelineIntervalsCover(
  ctx,
  { episodeId, file, label, sourceRows, coveringRows },
) {
  const sourceStart = Math.min(
    ...sourceRows.map((row) => row.startSeconds).filter(Number.isFinite),
  );
  const sourceEnd = Math.max(
    ...sourceRows.map((row) => row.endSeconds).filter(Number.isFinite),
  );
  if (!Number.isFinite(sourceStart) || !Number.isFinite(sourceEnd)) {
    ctx.errors.push({
      episodeId,
      file,
      error:
        "source_shots rows must include numeric startSeconds/endSeconds before generation unit coverage can be checked",
    });
    return;
  }
  const ordered = coveringRows.filter(
    (row) =>
      Number.isFinite(row.startSeconds) && Number.isFinite(row.endSeconds),
  );
  if (ordered.length !== coveringRows.length) {
    ctx.errors.push({
      episodeId,
      file,
      error: `${label} contains rows without numeric start/end seconds`,
    });
  }
  let cursor = sourceStart;
  for (const row of ordered) {
    if (row.startSeconds - cursor > 0.35) {
      ctx.errors.push({
        episodeId,
        file,
        startSeconds: round(cursor),
        endSeconds: round(row.startSeconds),
        gapSeconds: round(row.startSeconds - cursor),
        error: `${label} leaves a timeline gap relative to source_shots; rebuild generation_units before continuing`,
      });
    }
    if (row.endSeconds > cursor) cursor = row.endSeconds;
  }
  if (sourceEnd - cursor > 0.35) {
    ctx.errors.push({
      episodeId,
      file,
      startSeconds: round(cursor),
      endSeconds: round(sourceEnd),
      gapSeconds: round(sourceEnd - cursor),
      error: `${label} does not cover the end of source_shots; rebuild generation_units before continuing`,
    });
  }
}

function validateTaskRequestedDuration(ctx, { episodeId, unitId, task, unit }) {
  const plannedDuration = generationUnitDurationSeconds(unit);
  const requestedDuration = numberValue(
    task?.requestedDurationSeconds ??
      task?.requested_duration_seconds ??
      task?.durationSecondsRequested,
  );
  if (!Number.isFinite(plannedDuration)) return;
  const expectedRequestDuration = Math.ceil(plannedDuration);
  if (!Number.isFinite(requestedDuration)) {
    ctx.errors.push({
      episodeId,
      file: GENERATION_TASKS,
      unitId,
      expectedRequestDurationSeconds: expectedRequestDuration,
      error:
        "generation task is missing requestedDurationSeconds; paid requests must use the planned unit duration",
    });
    return;
  }
  if (requestedDuration !== expectedRequestDuration) {
    ctx.errors.push({
      episodeId,
      file: GENERATION_TASKS,
      unitId,
      durationSeconds: round(plannedDuration),
      requestedDurationSeconds: requestedDuration,
      expectedRequestDurationSeconds: expectedRequestDuration,
      error:
        "generation task requested duration does not match the planned unit duration; do not submit fixed 5-second retry scripts",
    });
  }
}

function validateGenerationUnitDurations(
  ctx,
  { episodeId, generationUnitsPath, generationUnits, targetShotsPayload },
) {
  const targetDuration = numberValue(targetShotsPayload?.durationSeconds);
  for (let index = 0; index < generationUnits.length; index += 1) {
    const unit = generationUnits[index];
    const unitId = generationUnitId(unit, index);
    const durationSeconds = generationUnitDurationSeconds(unit);
    if (!Number.isFinite(durationSeconds)) {
      ctx.errors.push({
        episodeId,
        file: generationUnitsPath,
        unitId,
        error:
          "generation unit is missing numeric durationSeconds; regenerate/repack generation_units.json so every unit is 4-15 seconds before continuing",
      });
      continue;
    }
    if (durationSeconds < MIN_UNIT_DURATION_SECONDS) {
      ctx.errors.push({
        episodeId,
        file: generationUnitsPath,
        unitId,
        durationSeconds,
        minDurationSeconds: MIN_UNIT_DURATION_SECONDS,
        error:
          "generation unit is shorter than the minimum 4 seconds; automatically merge with adjacent compatible content or rebalance generation_units.json before continuing",
      });
    }
    if (durationSeconds > MAX_UNIT_DURATION_SECONDS) {
      ctx.errors.push({
        episodeId,
        file: generationUnitsPath,
        unitId,
        durationSeconds,
        maxDurationSeconds: MAX_UNIT_DURATION_SECONDS,
        error:
          "generation unit is longer than the maximum 15 seconds; automatically split or rebalance generation_units.json before continuing",
      });
    }
    const targetShotIds = unitTargetShotIds(unit);
    if (targetShotIds.length === 0) {
      ctx.errors.push({
        episodeId,
        file: generationUnitsPath,
        unitId,
        error:
          "generation unit is missing targetShotIds; generation_units must be built from target_shots.json",
      });
    }
    if (
      Number.isFinite(targetDuration) &&
      generationUnitEndSeconds(unit) > targetDuration + 0.35
    ) {
      ctx.errors.push({
        episodeId,
        file: generationUnitsPath,
        unitId,
        endSeconds: round(generationUnitEndSeconds(unit)),
        targetDurationSeconds: round(targetDuration),
        error:
          "generation unit extends beyond target_shots duration; rebuild target_shots/generation_units before continuing",
      });
    }
  }
}

function validateGenerationUnitSubShots(ctx, { episodeId, generationUnitsPath, generationUnits }) {
  for (let index = 0; index < generationUnits.length; index += 1) {
    const unit = generationUnits[index];
    const unitId = generationUnitId(unit, index);
    const durationSeconds = generationUnitDurationSeconds(unit);
    const subShots = unitSubShots(unit);
    if (subShots.length === 0) {
      ctx.errors.push({
        episodeId,
        file: generationUnitsPath,
        unitId,
        error:
          "generation unit is missing subShots; final prompts require unit-local sub-shot timings",
      });
      continue;
    }
    let cursor = 0;
    for (let subIndex = 0; subIndex < subShots.length; subIndex += 1) {
      const subShot = subShots[subIndex];
      const local = subShot.localTimeRange ?? subShot.local_time_range ?? {};
      const startSeconds = numberValue(local.startSeconds ?? local.start_seconds);
      const endSeconds = numberValue(local.endSeconds ?? local.end_seconds);
      const subDuration = numberValue(local.durationSeconds ?? local.duration_seconds);
      if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds)) {
        ctx.errors.push({
          episodeId,
          file: generationUnitsPath,
          unitId,
          subShotIndex: subIndex,
          error:
            "subShot is missing numeric localTimeRange.startSeconds/endSeconds",
        });
        continue;
      }
      if (subIndex === 0 && Math.abs(startSeconds) > 0.05) {
        ctx.errors.push({
          episodeId,
          file: generationUnitsPath,
          unitId,
          subShotIndex: subIndex,
          startSeconds,
          error:
            "first subShot localTimeRange must start at 0.00 seconds inside the generation unit",
        });
      }
      if (startSeconds - cursor > 0.35) {
        ctx.errors.push({
          episodeId,
          file: generationUnitsPath,
          unitId,
          subShotIndex: subIndex,
          gapSeconds: round(startSeconds - cursor),
          error:
            "subShot local timings leave a gap inside the generation unit",
        });
      }
      if (endSeconds <= startSeconds) {
        ctx.errors.push({
          episodeId,
          file: generationUnitsPath,
          unitId,
          subShotIndex: subIndex,
          error:
            "subShot localTimeRange endSeconds must be greater than startSeconds",
        });
      }
      if (
        Number.isFinite(subDuration) &&
        Math.abs(subDuration - (endSeconds - startSeconds)) > 0.05
      ) {
        ctx.errors.push({
          episodeId,
          file: generationUnitsPath,
          unitId,
          subShotIndex: subIndex,
          durationSeconds: subDuration,
          expectedDurationSeconds: round(endSeconds - startSeconds),
          error:
            "subShot localTimeRange durationSeconds must equal endSeconds - startSeconds",
        });
      }
      if (Number.isFinite(durationSeconds) && endSeconds > durationSeconds + 0.15) {
        ctx.errors.push({
          episodeId,
          file: generationUnitsPath,
          unitId,
          subShotIndex: subIndex,
          endSeconds,
          durationSeconds,
          error:
            "subShot localTimeRange exceeds generation unit durationSeconds",
        });
      }
      if (endSeconds > cursor) cursor = endSeconds;
    }
    if (Number.isFinite(durationSeconds) && durationSeconds - cursor > 0.35) {
      ctx.errors.push({
        episodeId,
        file: generationUnitsPath,
        unitId,
        endSeconds: round(cursor),
        durationSeconds: round(durationSeconds),
        error:
          "subShot local timings do not cover the full generation unit duration",
      });
    }
  }
}

function validatePromptManifestUnitCoverage(
  ctx,
  { episodeId, promptManifestPath, promptManifestPayload, expectedUnitIds },
) {
  if (!promptManifestPayload) return;
  const promptUnits = promptManifestUnits(promptManifestPayload);
  if (promptUnits.length === 0) {
    ctx.errors.push({
      episodeId,
      file: promptManifestPath,
      error: "prompt_manifest.json has no units",
    });
    return;
  }

  const promptUnitById = new Map(
    promptUnits.map((unit, index) => [
      stringValue(unit.unit_id ?? unit.unitId ?? unit.id) ||
        `unit-${index + 1}`,
      unit,
    ]),
  );
  for (const unitId of expectedUnitIds) {
    const promptUnit = promptUnitById.get(unitId);
    if (!promptUnit) {
      ctx.errors.push({
        episodeId,
        file: promptManifestPath,
        unitId,
        error:
          "prompt_manifest.json is missing a unit for this generation unit",
      });
      continue;
    }
    const promptTextPath = stringValue(
      promptUnit.promptTextPath ?? promptUnit.prompt_text_path,
    );
    if (!promptTextPath) {
      ctx.errors.push({
        episodeId,
        file: promptManifestPath,
        unitId,
        error:
          "prompt manifest unit is missing promptTextPath for the independent final prompt file",
      });
      continue;
    }
    const normalizedPromptTextPath = path.normalize(promptTextPath);
    const absolutePromptTextPath = path.isAbsolute(normalizedPromptTextPath)
      ? normalizedPromptTextPath
      : path.join(ctx.projectRoot, normalizedPromptTextPath);
    if (!existsSync(absolutePromptTextPath)) {
      ctx.errors.push({
        episodeId,
        file: promptTextPath,
        unitId,
        error: "promptTextPath file does not exist",
      });
    } else {
      ctx.checked.push(promptTextPath);
    }
  }
}

function validatePromptDraftIsNotCanonical(
  ctx,
  { episodeId, promptDraftsPath, promptDraftsPayload },
) {
  if (!promptDraftsPayload) return;
  const promptUnits = promptDraftUnits(promptDraftsPayload);
  if (promptUnits.some((unit) => stringValue(unit.promptText))) {
    ctx.errors.push({
      episodeId,
      file: promptDraftsPath,
      error:
        "prompt_drafts.json contains promptText; prompt_drafts is legacy/debug only and must not be the source for final paid-generation prompts",
    });
  }
}

function normalizeStage(value) {
  const stage = stringValue(value).toLowerCase();
  if (stage === "plan" || stage === "planning" || stage === "方案")
    return "plan";
  return "submit";
}

function expectedEpisodeIds(root, allEpisodes, options) {
  if (options.episodeId)
    return [normalizeEpisodeId(options.episodeId)].filter(Boolean);
  const scope = stringValue(options.scope).toLowerCase();
  if (
    scope &&
    scope !== "all" &&
    scope !== "series" &&
    scope !== "full-series"
  ) {
    return scope.split(",").map(normalizeEpisodeId).filter(Boolean);
  }
  if (allEpisodes.length > 0)
    return allEpisodes.map((episode) => episode.episodeId);
  return discoverPlanEpisodes(root);
}

function discoverEpisodes(root) {
  const index = readJsonIfExists(path.join(root, SOURCE_EPISODE_INDEX));
  if (Array.isArray(index?.episodes)) {
    return index.episodes
      .map((episode) => ({
        episodeId: normalizeEpisodeId(
          episode.episodeId ?? episode.id ?? episode.sourceNumber,
        ),
      }))
      .filter((episode) => episode.episodeId);
  }
  return [];
}

function discoverPlanEpisodes(root) {
  const planRoot = path.join(root, "转绘方案");
  if (!existsSync(planRoot)) return [];
  return readdirSync(planRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => normalizeEpisodeId(entry.name))
    .filter(Boolean)
    .sort();
}

function generationUnitIds(payload) {
  return generationUnitRows(payload).map(generationUnitId).filter(Boolean);
}

function generationUnitRows(payload) {
  return (
    arrayField(payload, ["generation_units", "generationUnits", "units"]) ||
    (Array.isArray(payload) ? payload : [])
  );
}

function generationUnitId(unit, index) {
  return (
    stringValue(unit?.unit_id ?? unit?.unitId ?? unit?.id) ||
    (Number.isFinite(index) ? `unit-${index + 1}` : "")
  );
}

function generationUnitDurationSeconds(unit) {
  const direct = numberValue(
    unit?.durationSeconds ?? unit?.duration_seconds ?? unit?.duration,
  );
  if (Number.isFinite(direct)) return direct;
  const start = numberValue(
    unit?.startSeconds ??
      unit?.sourceStartSeconds ??
      unit?.start_seconds ??
      unit?.source_start_seconds,
  );
  const end = numberValue(
    unit?.endSeconds ??
      unit?.sourceEndSeconds ??
      unit?.end_seconds ??
      unit?.source_end_seconds,
  );
  if (Number.isFinite(start) && Number.isFinite(end)) return end - start;
  return Number.NaN;
}

function generationUnitStartSeconds(unit) {
  return numberValue(
    unit?.startSeconds ??
      unit?.sourceStartSeconds ??
      unit?.start_seconds ??
      unit?.source_start_seconds,
  );
}

function generationUnitEndSeconds(unit) {
  return numberValue(
    unit?.endSeconds ??
      unit?.sourceEndSeconds ??
      unit?.end_seconds ??
      unit?.source_end_seconds,
  );
}

function unitSourceShotIds(unit) {
  const values =
    arrayField(unit, [
      "source_shot_ids",
      "sourceShotIds",
      "sourceShots",
      "source_shots",
    ]) || (unit?.sourceShotId ? [unit.sourceShotId] : []);
  return values
    .map((value) => {
      if (typeof value === "object" && value)
        return stringValue(
          value.source_shot_id ?? value.sourceShotId ?? value.id,
        );
      return stringValue(value);
    })
    .filter(Boolean);
}

function unitTargetShotIds(unit) {
  const values =
    arrayField(unit, [
      "target_shot_ids",
      "targetShotIds",
      "targetShots",
      "target_shots",
    ]) || (unit?.targetShotId ? [unit.targetShotId] : []);
  return values
    .map((value) => {
      if (typeof value === "object" && value)
        return stringValue(
          value.target_shot_id ?? value.targetShotId ?? value.id,
        );
      return stringValue(value);
    })
    .filter(Boolean);
}

function unitSubShots(unit) {
  return arrayField(unit, ["subShots", "sub_shots", "subshots"]) || [];
}

function sourceShotRows(payload) {
  const rows =
    arrayField(payload, ["shots", "source_shots", "sourceShots"]) ||
    (Array.isArray(payload) ? payload : []);
  return rows.map((row, index) => ({
    id:
      stringValue(
        row.source_shot_id ?? row.sourceShotId ?? row.shot_id ?? row.id,
      ) || `source-shot-${index + 1}`,
    startSeconds: numberValue(
      row.timeRange?.startSeconds ??
        row.startSeconds ??
        row.sourceStartSeconds ??
        row.start_seconds ??
        row.source_start_seconds,
    ),
    endSeconds: numberValue(
      row.timeRange?.endSeconds ??
        row.endSeconds ??
        row.sourceEndSeconds ??
        row.end_seconds ??
        row.source_end_seconds,
    ),
  }));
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

function getTasks(payload) {
  if (Array.isArray(payload?.tasks)) return payload.tasks;
  if (Array.isArray(payload?.videoTasks)) return payload.videoTasks;
  if (Array.isArray(payload)) return payload;
  return [];
}

function promptDraftUnits(payload) {
  if (Array.isArray(payload?.prompt_units)) return payload.prompt_units;
  if (Array.isArray(payload?.promptUnits)) return payload.promptUnits;
  if (Array.isArray(payload?.units)) return payload.units;
  if (Array.isArray(payload)) return payload;
  return [];
}

function promptManifestUnits(payload) {
  if (Array.isArray(payload?.units)) return payload.units;
  if (Array.isArray(payload?.prompt_units)) return payload.prompt_units;
  if (Array.isArray(payload?.promptUnits)) return payload.promptUnits;
  if (Array.isArray(payload)) return payload;
  return [];
}

function groupTasksByEpisode(tasks) {
  const result = new Map();
  for (const task of tasks) {
    const episodeId = normalizeEpisodeId(
      task?.episodeId ?? task?.episode_id ?? task?.episode,
    );
    if (!episodeId) continue;
    const rows = result.get(episodeId) ?? [];
    rows.push(task);
    result.set(episodeId, rows);
  }
  return result;
}

function taskUnitId(task) {
  return stringValue(task?.unitId ?? task?.unit_id ?? task?.taskId ?? task?.id);
}

function readOptionalJson(ctx, relativePath) {
  const absolutePath = path.join(ctx.projectRoot, relativePath);
  if (!existsSync(absolutePath)) return null;
  ctx.checked.push(relativePath);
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

function stringValue(value) {
  return typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";
}

function numberValue(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Number(value);
  return Number.NaN;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
