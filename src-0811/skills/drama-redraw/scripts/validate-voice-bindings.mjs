#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_EPISODE_INDEX = path.join("原片分析", "全剧", "source_episode_index.json");
const PROMPT_DRAFTS_SUFFIX = path.join("提示词", "prompt_drafts.json");
const FINAL_PROMPT_DIR_SUFFIX = path.join("提示词", "final");
const GENERATION_TASKS = path.join(".shotfun", "generation_tasks.json");
const CHARACTER_CONFIRMATION = path.join("转绘方案", "全剧", "character_confirmation.json");
const ASSET_CONFIRMATION = path.join("转绘方案", "全剧", "asset_confirmation.json");
const SERIES_CHARACTER_REGISTRY = path.join("转绘方案", "全剧", "series_character_registry.json");
const CANONICAL_VOICE_MAPPING = path.join("转绘方案", "全剧", "character_voice_mapping.json");
const LEGACY_VOICE_MAPPING = path.join("资产", "角色", "音色", "character_voice_mapping.json");
const RESULT_VOICE_MAPPING = path.join("结果", "资产", "角色", "音色", "character_voice_mapping.json");

const MAX_AUDIO_REFS = 3;
const MAX_REFERENCE_MEDIA_DURATION_SECONDS = 15;
const DEFAULT_REFERENCE_MEDIA_DURATION_SECONDS = 4.5;
const FIXED_VOICE_SEGMENT_THRESHOLD = 3;

const NO_DIALOGUE_RE =
  /no[- ]dialogue|no[- ]lip[- ]sync|no new dialogue|silent reaction|offscreen continuation|voiceover continuation|无台词|无对白|无声反应|静默反应|无新增对白/u;
const VOICE_REFERENCE_INSTRUCTION_RE =
  /只参考音色|参考音色不要重复|不要重复(?:音频|参考音频|参考音色|其中的台词)|only reference (?:the )?(?:voice|timbre|voice timbre)|do not repeat (?:the )?(?:audio|reference audio|reference line|reference dialogue)/iu;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateVoiceBindingsProject(projectRoot, {
    episodeId: args["episode-id"] ? String(args["episode-id"]) : "",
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

export function validateVoiceBindingsProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = {
    projectRoot: root,
    stage: normalizeStage(options.stage),
    checked: [],
    errors: [],
  };
  const episodes = expectedEpisodeIds(root, options);
  if (episodes.length === 0) {
    ctx.errors.push({
      error: "no redraw episodes found for voice binding validation",
      episodeId: options.episodeId || null,
    });
  }

  const voiceMapping = readVoiceMapping(ctx);
  const characterSegmentIndex = readCharacterSegmentIndex(ctx);
  const tasksPayload = ctx.stage === "submit" ? readOptionalJson(ctx, GENERATION_TASKS) : null;
  const tasksByUnit = groupTasksByUnit(getTasks(tasksPayload));
  const promptUnitSummaries = [];

  for (const episodeId of episodes) {
    const summaries = validateEpisode(ctx, { episodeId, voiceMapping, characterSegmentIndex, tasksByUnit });
    promptUnitSummaries.push(...summaries);
  }

  return {
    ok: ctx.errors.length === 0,
    checked: ctx.checked,
    summary: {
      episodes: episodes.length,
      promptUnits: promptUnitSummaries.length,
      unitsWithDialogue: promptUnitSummaries.filter((unit) => unit.dialogueSpeakerCount > 0).length,
      unitsWithVoiceBindings: promptUnitSummaries.filter((unit) => unit.voiceBindingCount > 0).length,
      requiredVoiceSpeakers: promptUnitSummaries.reduce(
        (count, unit) => count + unit.requiredVoiceSpeakerCount,
        0,
      ),
      optionalVoiceSpeakers: promptUnitSummaries.reduce(
        (count, unit) => count + unit.optionalVoiceSpeakerCount,
        0,
      ),
      stage: ctx.stage,
      errors: ctx.errors.length,
    },
    errors: ctx.errors,
  };
}

function validateEpisode(ctx, { episodeId, voiceMapping, characterSegmentIndex, tasksByUnit }) {
  const planDir = path.join("转绘方案", episodeId);
  const promptDraftsPath = path.join(planDir, PROMPT_DRAFTS_SUFFIX);
  const finalPromptDir = path.join(planDir, FINAL_PROMPT_DIR_SUFFIX);
  const promptDraftsPayload = readOptionalJson(ctx, promptDraftsPath);
  if (!promptDraftsPayload) return [];

  const promptUnits = getPromptUnits(promptDraftsPayload);
  const summaries = [];
  for (const [unitIndex, unit] of promptUnits.entries()) {
    const unitId = promptUnitId(unit, unitIndex);
    const speakers = speakingTargets(unit);
    const bindings = voiceBindings(unit).map((binding) =>
      normalizeVoiceBinding(binding, { voiceMapping }),
    );
    const activeBindings = bindings.filter((binding) => !binding.omissionReason);
    const resolvedBindingKeys = new Set(activeBindings.flatMap(bindingKeys));
    const omittedBindingKeys = new Set(
      bindings.filter((binding) => binding.omissionReason).flatMap(bindingKeys),
    );
    const promptText = promptTextForUnit(ctx, {
      unit,
      planDir,
      finalPromptDir,
      unitId,
    });
    const requiredSpeakers = speakers.filter((speaker) =>
      speakerRequiresFixedVoice(speaker, characterSegmentIndex),
    );

    summaries.push({
      episodeId,
      unitId,
      dialogueSpeakerCount: speakers.length,
      requiredVoiceSpeakerCount: requiredSpeakers.length,
      optionalVoiceSpeakerCount: speakers.length - requiredSpeakers.length,
      voiceBindingCount: activeBindings.length,
    });

    if (speakers.length === 0) {
      validateBindingFilesAndLimits(ctx, {
        episodeId,
        promptDraftsPath,
        unitId,
        bindings: activeBindings,
      });
      continue;
    }

    if (activeBindings.length > MAX_AUDIO_REFS) {
      ctx.errors.push({
        episodeId,
        file: promptDraftsPath,
        unitId,
        audioCount: activeBindings.length,
        maxAudioRefs: MAX_AUDIO_REFS,
        error: "prompt unit has more than 3 active voice/audio bindings; split the unit or record explicit omissions before paid generation",
      });
    }
    if (requiredSpeakers.length > MAX_AUDIO_REFS) {
      ctx.errors.push({
        episodeId,
        file: promptDraftsPath,
        unitId,
        speakerCount: requiredSpeakers.length,
        maxAudioRefs: MAX_AUDIO_REFS,
        error: "prompt unit has more than 3 required fixed-voice speakers; choose the submitted voices explicitly or repack/split the generation unit",
      });
    }

    for (const speaker of requiredSpeakers) {
      if (hasMatchingKey(speaker.keys, resolvedBindingKeys)) continue;
      if (hasMatchingKey(speaker.keys, omittedBindingKeys)) continue;
      ctx.errors.push({
        episodeId,
        file: promptDraftsPath,
        unitId,
        speaker: speaker.label,
        segmentCount: speakerSegmentCount(speaker, characterSegmentIndex),
        minSegmentCountForFixedVoice: FIXED_VOICE_SEGMENT_THRESHOLD + 1,
        error: "recurring dialogue speaker appears in more than 3 segments and is missing a fixed voice binding; add voice_bindings/audio_bindings or record an omissionReason",
      });
    }

    validateBindingFilesAndLimits(ctx, {
      episodeId,
      promptDraftsPath,
      unitId,
      bindings: activeBindings,
    });
    validateReferenceInstruction(ctx, {
      episodeId,
      promptDraftsPath,
      unitId,
      promptText,
      bindings: activeBindings,
    });
    validateNoReferenceIdentityLine(ctx, {
      episodeId,
      promptDraftsPath,
      unitId,
      promptText,
      speakers,
      bindings: activeBindings,
    });

    if (ctx.stage === "submit") {
      validateSubmittedTaskAudio(ctx, {
        episodeId,
        unitId,
        bindings: activeBindings,
        task: tasksByUnit.get(unitId),
      });
    }
  }
  return summaries;
}

function validateBindingFilesAndLimits(ctx, { episodeId, promptDraftsPath, unitId, bindings }) {
  let referenceMediaDurationSeconds = 0;
  for (const [bindingIndex, binding] of bindings.entries()) {
    const ref = binding.audioRef;
    if (!ref) {
      ctx.errors.push({
        episodeId,
        file: promptDraftsPath,
        unitId,
        bindingIndex,
        targetName: binding.targetName || null,
        error: "voice binding is missing an audio path, URL, or Asset:// ref",
      });
      continue;
    }
    const resolved = resolveProjectMediaPath(ctx.projectRoot, ref);
    if (isLocalMediaRef(ref) && !existsSync(resolved)) {
      ctx.errors.push({
        episodeId,
        file: promptDraftsPath,
        unitId,
        bindingIndex,
        audioRef: ref,
        error: "voice binding audio file does not exist",
      });
    }
    const durationSeconds = referenceDurationSeconds(binding);
    if (durationSeconds > MAX_REFERENCE_MEDIA_DURATION_SECONDS) {
      ctx.errors.push({
        episodeId,
        file: promptDraftsPath,
        unitId,
        bindingIndex,
        audioRef: ref,
        durationSeconds,
        maxDurationSeconds: MAX_REFERENCE_MEDIA_DURATION_SECONDS,
        error: "single voice reference is longer than 15 seconds",
      });
    }
    referenceMediaDurationSeconds += durationSeconds;
  }

  if (referenceMediaDurationSeconds > MAX_REFERENCE_MEDIA_DURATION_SECONDS) {
    ctx.errors.push({
      episodeId,
      file: promptDraftsPath,
      unitId,
      referenceMediaDurationSeconds,
      maxDurationSeconds: MAX_REFERENCE_MEDIA_DURATION_SECONDS,
      error: "voice/audio reference duration exceeds the 15 second combined media limit",
    });
  }
}

function validateReferenceInstruction(ctx, { episodeId, promptDraftsPath, unitId, promptText, bindings }) {
  if (bindings.length === 0) return;
  if (VOICE_REFERENCE_INSTRUCTION_RE.test(promptText)) return;
  ctx.errors.push({
    episodeId,
    file: promptDraftsPath,
    unitId,
    error: "promptText/final prompt must state that voice audio is only for timbre and must not be repeated",
  });
}

function validateNoReferenceIdentityLine(ctx, {
  episodeId,
  promptDraftsPath,
  unitId,
  promptText,
  speakers,
  bindings,
}) {
  if (bindings.length === 0) return;
  const labels = unique([
    ...speakers.map((speaker) => speaker.label),
    ...bindings.map((binding) => binding.targetName),
  ]).filter(Boolean);
  for (const label of labels) {
    const escaped = escapeRegExp(label);
    const patterns = [
      new RegExp(`(?:我是|我叫)\\s*${escaped}[。.!！]?`, "iu"),
      new RegExp(`\\bI\\s+am\\s+${escaped}[.!！。]?`, "iu"),
      new RegExp(`\\bMy\\s+name\\s+is\\s+${escaped}[.!！。]?`, "iu"),
    ];
    if (!patterns.some((pattern) => pattern.test(promptText))) continue;
    ctx.errors.push({
      episodeId,
      file: promptDraftsPath,
      unitId,
      targetName: label,
      error: "final prompt appears to contain a character-reference identity line; do not repeat the voice sampling line in production dialogue",
    });
  }
}

function validateSubmittedTaskAudio(ctx, { episodeId, unitId, bindings, task }) {
  if (bindings.length === 0) return;
  if (!task) {
    ctx.errors.push({
      episodeId,
      file: GENERATION_TASKS,
      unitId,
      error: "generation_tasks.json is missing a task for this prompt unit with voice bindings",
    });
    return;
  }
  const submittedAudioRefs = new Set(audioRefsForTask(task, ctx.projectRoot).map((ref) => normalizeMediaRef(ref, ctx.projectRoot)));
  if (submittedAudioRefs.size > MAX_AUDIO_REFS) {
    ctx.errors.push({
      episodeId,
      file: GENERATION_TASKS,
      unitId,
      audioCount: submittedAudioRefs.size,
      maxAudioRefs: MAX_AUDIO_REFS,
      error: "generation task submits more than 3 audio references",
    });
  }
  for (const binding of bindings) {
    const expected = normalizeMediaRef(binding.audioRef, ctx.projectRoot);
    if (!expected || submittedAudioRefs.has(expected)) continue;
    ctx.errors.push({
      episodeId,
      file: GENERATION_TASKS,
      unitId,
      audioRef: binding.audioRef,
      error: "generation task does not submit the audio reference declared in prompt voice_bindings",
    });
  }
}

function readVoiceMapping(ctx) {
  const result = new Map();
  for (const relativePath of [CANONICAL_VOICE_MAPPING, RESULT_VOICE_MAPPING, LEGACY_VOICE_MAPPING]) {
    const payload = readOptionalJson(ctx, relativePath);
    const mapping = payload?.character_voice_mapping || payload?.characterVoiceMapping || payload;
    if (!mapping || typeof mapping !== "object" || Array.isArray(mapping)) continue;
    for (const [name, entry] of Object.entries(mapping)) {
      const targetName = stringValue(entry?.targetName ?? entry?.target_name ?? name);
      const characterId = stringValue(entry?.characterId ?? entry?.character_id);
      const audioPath = stringValue(
        entry?.audio_path ?? entry?.audioPath ?? entry?.audioRef ?? entry?.audio_ref ?? entry?.path,
      );
      const videoPath = stringValue(entry?.video_path ?? entry?.videoPath);
      const durationSeconds = numberOrNull(
        entry?.durationSeconds ?? entry?.duration_seconds ?? entry?.media_duration_seconds,
      );
      const normalized = { targetName, characterId, audioPath, videoPath, durationSeconds };
      for (const key of bindingKeys(normalized)) {
        if (!result.has(key)) result.set(key, normalized);
      }
    }
  }
  return result;
}

function readCharacterSegmentIndex(ctx) {
  const result = new Map();
  for (const relativePath of [CHARACTER_CONFIRMATION, ASSET_CONFIRMATION, SERIES_CHARACTER_REGISTRY]) {
    const payload = readOptionalJson(ctx, relativePath);
    for (const row of characterRows(payload, relativePath)) {
      const segments = effectiveSegmentIdsFromRecord(row);
      const fixedVoiceRequired = fixedVoiceRequiredFromRecord(row);
      if (segments.length === 0 && fixedVoiceRequired === null) continue;
      for (const key of characterRowKeys(row)) {
        const existing = result.get(key) ?? {
          fixedVoiceRequired: null,
          segments: new Set(),
        };
        for (const segmentId of segments) existing.segments.add(segmentId);
        if (fixedVoiceRequired !== null) existing.fixedVoiceRequired = fixedVoiceRequired;
        result.set(key, existing);
      }
    }
  }
  return result;
}

function characterRows(payload, relativePath) {
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!payload || typeof payload !== "object") return [];
  const candidates = [
    payload.characters,
    payload.characterRows,
    payload.character_rows,
    payload.assets,
    payload.assetRows,
    payload.asset_rows,
    payload.rows,
    payload.items,
  ];
  const rows = candidates.find((value) => Array.isArray(value));
  if (Array.isArray(rows)) {
    return rows.filter(isRecord).filter((row) => {
      if (relativePath === ASSET_CONFIRMATION) return rowLooksLikeCharacter(row);
      return true;
    });
  }
  return Object.values(payload).filter(isRecord);
}

function rowLooksLikeCharacter(row) {
  const raw = [
    row.assetType,
    row.asset_type,
    row.assetKind,
    row.asset_kind,
    row.kind,
    row.category,
    row.type,
  ]
    .map(stringValue)
    .join(" ")
    .toLowerCase();
  if (!raw) return true;
  return /character|role|person|角色|人物/.test(raw);
}

function characterRowKeys(row) {
  return unique([
    normalizeKey(row.targetName),
    normalizeKey(row.target_name),
    normalizeKey(row.targetLocalizedName),
    normalizeKey(row.target_localized_name),
    normalizeKey(row.localizedName),
    normalizeKey(row.localized_name),
    normalizeKey(row.name),
    normalizeKey(row.assetName),
    normalizeKey(row.asset_name),
    normalizeKey(row.characterName),
    normalizeKey(row.character_name),
    normalizeKey(row.sourceName),
    normalizeKey(row.source_name),
    normalizeKey(row.sourceNameOrLabel),
    normalizeKey(row.source_name_or_label),
    normalizeKey(row.characterId),
    normalizeKey(row.character_id),
    normalizeKey(row.targetCharacterId),
    normalizeKey(row.target_character_id),
    normalizeKey(row.sourceCharacterId),
    normalizeKey(row.source_character_id),
    normalizeKey(row.assetId),
    normalizeKey(row.asset_id),
    normalizeKey(row.id),
    normalizeKey(row.canonicalAssetPath),
    normalizeKey(row.canonical_asset_path),
  ]);
}

function episodeIdsFromRecord(row) {
  const episodeFields = [
    "sourceEpisodeIds",
    "source_episode_ids",
    "sourceEpisodes",
    "source_episodes",
    "episodeIds",
    "episode_ids",
    "episodes",
    "episode",
    "episodeId",
    "episode_id",
    "episodeCode",
    "episode_code",
  ];
  return unique(episodeFields.flatMap((field) => episodeIdsFromUnknown(row[field])));
}

function effectiveSegmentIdsFromRecord(row) {
  const segments = segmentIdsFromRecord(row);
  const episodes = episodeIdsFromRecord(row);
  if (segments.length >= episodes.length) return segments;
  return unique([...segments, ...episodes]);
}

function fixedVoiceRequiredFromRecord(row) {
  for (const key of [
    "fixedVoiceRequired",
    "fixed_voice_required",
    "requireFixedVoice",
    "require_fixed_voice",
    "voiceBindingRequired",
    "voice_binding_required",
    "needsFixedVoice",
    "needs_fixed_voice",
    "固定音色",
    "是否固定音色",
    "需要固定音色",
  ]) {
    if (key in row) return booleanValueOrNull(row[key]);
  }
  return null;
}

function segmentIdsFromRecord(row) {
  const explicitSegmentFields = [
    "sourceSegmentIds",
    "source_segment_ids",
    "segmentIds",
    "segment_ids",
    "segments",
    "segment",
    "segmentId",
    "segment_id",
    "unitIds",
    "unit_ids",
    "unitId",
    "unit_id",
    "generationUnitIds",
    "generation_unit_ids",
    "generationUnitId",
    "generation_unit_id",
    "sourceShotIds",
    "source_shot_ids",
    "sourceShotId",
    "source_shot_id",
    "出现片段",
    "片段",
  ];
  const timestampFields = [
    "sourceEvidenceTimestamps",
    "source_evidence_timestamps",
    "sourceTimestamps",
    "source_timestamps",
    "evidenceTimestamps",
    "evidence_timestamps",
    "timestamps",
    "timecodes",
    "appearances",
    "sourceAppearances",
    "source_appearances",
    "出现时间",
  ];
  return unique([
    ...explicitSegmentFields.flatMap((field) => segmentIdsFromUnknown(row[field], true)),
    ...timestampFields.flatMap((field) => segmentIdsFromUnknown(row[field], false)),
  ]);
}

function segmentIdsFromUnknown(value, allowBareNumbers, depth = 0) {
  if (value === undefined || value === null || depth > 3) return [];
  if (typeof value === "number") {
    return allowBareNumbers ? [`SEG${String(value).padStart(2, "0")}`] : [];
  }
  if (typeof value === "string") {
    return segmentIdsFromText(value, allowBareNumbers);
  }
  if (Array.isArray(value)) {
    return unique(value.flatMap((item) => segmentIdsFromUnknown(item, allowBareNumbers, depth + 1)));
  }
  if (!isRecord(value)) return [];
  const direct = [
    value.segmentId,
    value.segment_id,
    value.segment,
    value.segmentKey,
    value.segment_key,
    value.unitId,
    value.unit_id,
    value.generationUnitId,
    value.generation_unit_id,
    value.sourceShotId,
    value.source_shot_id,
  ].flatMap((field) => segmentIdsFromUnknown(field, true, depth + 1));
  if (direct.length > 0) return unique(direct);

  const episode = normalizeEpisodeId(value.episodeId ?? value.episode_id ?? value.episode ?? "");
  const start = stringValue(value.start ?? value.startTime ?? value.start_time ?? value.startSeconds ?? value.start_seconds);
  const end = stringValue(value.end ?? value.endTime ?? value.end_time ?? value.endSeconds ?? value.end_seconds);
  const timestamp = stringValue(value.timestamp ?? value.timecode ?? value.timeRange ?? value.time_range);
  const range = timestamp || [start, end].filter(Boolean).join("-");
  if (range) return [unique([episode, range]).join(" ")];
  return [];
}

function segmentIdsFromText(value, allowBareNumbers) {
  const text = stringValue(value);
  if (!text) return [];
  const segments = [];
  const parts = text.split(/[\n\r,，、；;|]+/).map((part) => part.trim()).filter(Boolean);
  for (const part of parts.length > 0 ? parts : [text]) {
    if (/\d{1,2}:\d{2}/.test(part)) {
      segments.push(part);
      continue;
    }
    if (
      /\bEP\s*[-_ ]?0*\d{1,4}\b/i.test(part) &&
      /\d+(?:\.\d+)?\s*[-~–—]\s*\d+(?:\.\d+)?/.test(part)
    ) {
      segments.push(part);
      continue;
    }
    const explicitMatches = [
      ...part.matchAll(/\bEP\s*[-_ ]?0*(\d{1,4})\s*[-_ ]?(?:U|GU|UNIT|SEG|SEGMENT|片段)\s*[-_ ]?0*(\d{1,4})\b/giu),
    ];
    if (explicitMatches.length > 0) {
      for (const match of explicitMatches) {
        segments.push(`EP${String(Number(match[1])).padStart(2, "0")}-SEG${String(Number(match[2])).padStart(2, "0")}`);
      }
      continue;
    }
    const segmentMatches = [...part.matchAll(/\b(?:U|GU|UNIT|SEG|SEGMENT)\s*[-_ ]?0*(\d{1,4})\b/giu)];
    if (segmentMatches.length > 0) {
      for (const match of segmentMatches) segments.push(`SEG${String(Number(match[1])).padStart(2, "0")}`);
      continue;
    }
    const chineseMatches = [...part.matchAll(/片段\s*0*(\d{1,4})/gu)];
    if (chineseMatches.length > 0) {
      for (const match of chineseMatches) segments.push(`SEG${String(Number(match[1])).padStart(2, "0")}`);
      continue;
    }
    if (allowBareNumbers && /^\d{1,4}$/.test(part)) {
      segments.push(`SEG${String(Number(part)).padStart(2, "0")}`);
    }
  }
  return unique(segments);
}

function episodeIdsFromUnknown(value, depth = 0) {
  if (value === undefined || value === null || depth > 3) return [];
  if (typeof value === "number") return [normalizeEpisodeId(value)];
  if (typeof value === "string") {
    const ids = [];
    for (const match of value.matchAll(/\bEP\s*[-_ ]?0*(\d{1,4})\b/giu)) {
      ids.push(normalizeEpisodeId(match[1]));
    }
    for (const match of value.matchAll(/第\s*0*(\d{1,4})\s*[集话]/gu)) {
      ids.push(normalizeEpisodeId(match[1]));
    }
    if (ids.length > 0) return unique(ids);
    return value
      .split(/[,，、/|；;\s]+/)
      .map((part) => (/^\d{1,4}$/.test(part) ? normalizeEpisodeId(part) : ""))
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return unique(value.flatMap((item) => episodeIdsFromUnknown(item, depth + 1)));
  }
  if (!isRecord(value)) return [];
  return unique([
    ...episodeIdsFromUnknown(value.episodeId, depth + 1),
    ...episodeIdsFromUnknown(value.episode_id, depth + 1),
    ...episodeIdsFromUnknown(value.episode, depth + 1),
    ...episodeIdsFromUnknown(value.sourceEpisodeIds, depth + 1),
    ...episodeIdsFromUnknown(value.source_episode_ids, depth + 1),
  ]);
}

function speakerRequiresFixedVoice(speaker, characterSegmentIndex) {
  const override = speakerFixedVoiceRequiredOverride(speaker, characterSegmentIndex);
  if (override !== null) return override;
  return Boolean(
    speaker.isNarrator ||
      speakerSegmentCount(speaker, characterSegmentIndex) > FIXED_VOICE_SEGMENT_THRESHOLD,
  );
}

function speakerFixedVoiceRequiredOverride(speaker, characterSegmentIndex) {
  let foundFalse = false;
  for (const key of speaker.keys) {
    const entry = characterSegmentIndex.get(key);
    if (!entry || entry.fixedVoiceRequired === null) continue;
    if (entry.fixedVoiceRequired === true) return true;
    foundFalse = true;
  }
  return foundFalse ? false : null;
}

function speakerSegmentCount(speaker, characterSegmentIndex) {
  let count = 0;
  for (const key of speaker.keys) {
    const entry = characterSegmentIndex.get(key);
    if (entry) count = Math.max(count, entry.segments.size);
  }
  return count;
}

function speakingTargets(unit) {
  const targets = new Map();
  for (const row of dialogueRowsForUnit(unit)) {
    if (!hasConcreteDialogue(row)) continue;
    const target = speakingTargetFromDialogue(row);
    if (!target.keys.length) continue;
    const existing = targets.get(target.keys[0]);
    if (existing) {
      existing.keys = unique([...existing.keys, ...target.keys]);
    } else {
      targets.set(target.keys[0], target);
    }
  }
  return [...targets.values()];
}

function speakingTargetFromDialogue(row) {
  const targetName = stringValue(
    row?.targetName ??
      row?.target_name ??
      row?.speakerTargetName ??
      row?.speaker_target_name ??
      row?.speakerName ??
      row?.speaker_name ??
      row?.speaker ??
      row?.characterName ??
      row?.character_name,
  );
  const characterId = stringValue(
    row?.characterId ??
      row?.character_id ??
      row?.targetCharacterId ??
      row?.target_character_id ??
      row?.source_character_id ??
      row?.sourceCharacterId,
  );
  const narrator = isNarratorLabel(targetName) || isNarratorLabel(characterId);
  const label = narrator ? "narrator" : targetName || characterId;
  return {
    label,
    keys: unique([
      narrator ? "narrator" : "",
      normalizeKey(targetName),
      normalizeKey(characterId),
    ]),
    isNarrator: narrator,
  };
}

function voiceBindings(unit) {
  return [
    ...arrayField(unit, ["voice_bindings", "voiceBindings", "audio_bindings", "audioBindings"]),
    ...arrayField(unit, ["audioReferences", "audio_references", "voiceReferences", "voice_references"]),
  ];
}

function normalizeVoiceBinding(binding, { voiceMapping }) {
  const targetName = stringValue(
    binding?.targetName ??
      binding?.target_name ??
      binding?.speaker ??
      binding?.speakerName ??
      binding?.speaker_name ??
      binding?.characterName ??
      binding?.character_name,
  );
  const characterId = stringValue(
    binding?.characterId ??
      binding?.character_id ??
      binding?.targetCharacterId ??
      binding?.target_character_id ??
      binding?.source_character_id ??
      binding?.sourceCharacterId,
  );
  const narrator = Boolean(binding?.isNarrator) || isNarratorLabel(targetName) || isNarratorLabel(characterId);
  const directAudioRef = stringValue(
    binding?.audio_path ??
      binding?.audioPath ??
      binding?.audioFile ??
      binding?.audio_file ??
      binding?.audioRef ??
      binding?.audio_ref ??
      binding?.assetRef ??
      binding?.asset_ref ??
      binding?.url ??
      binding?.path,
  );
  const mappingEntry = firstMappingEntry(voiceMapping, { targetName, characterId, narrator });
  return {
    targetName: narrator ? "narrator" : targetName,
    characterId,
    isNarrator: narrator,
    audioRef: directAudioRef || mappingEntry?.audioPath || "",
    durationSeconds: numberOrNull(
      binding?.durationSeconds ??
        binding?.duration_seconds ??
        binding?.media_duration_seconds ??
        mappingEntry?.durationSeconds,
    ),
    omissionReason: stringValue(
      binding?.omissionReason ?? binding?.omission_reason ?? binding?.omitReason ?? binding?.omit_reason,
    ),
  };
}

function firstMappingEntry(voiceMapping, { targetName, characterId, narrator }) {
  for (const key of unique([narrator ? "narrator" : "", normalizeKey(targetName), normalizeKey(characterId)])) {
    const entry = voiceMapping.get(key);
    if (entry) return entry;
  }
  return null;
}

function promptTextForUnit(ctx, { unit, planDir, finalPromptDir, unitId }) {
  const promptTextPath = stringValue(unit.promptTextPath ?? unit.prompt_text_path);
  if (promptTextPath) {
    const content = readTextIfExists(ctx, promptTextPath);
    if (content) return content;
  }
  const finalPromptPath = path.join(finalPromptDir, `${unitId}.prompt.txt`);
  const finalContent = readTextIfExists(ctx, finalPromptPath);
  if (finalContent) return finalContent;
  const localPromptPath = path.join(planDir, "提示词", "final", `${unitId}.prompt.txt`);
  const localContent = readTextIfExists(ctx, localPromptPath);
  if (localContent) return localContent;
  return stringValue(unit.promptText ?? unit.prompt);
}

function dialogueRowsForUnit(unit) {
  const rows = [];
  rows.push(...dialogueRows(unit));
  for (const subShot of getSubShots(unit)) {
    rows.push(...dialogueRows(subShot));
  }
  return rows;
}

function dialogueRows(value) {
  return [
    ...arrayField(value, ["dialogue_timing", "dialogueTiming", "dialogue"]),
    ...arrayField(value, ["lines", "dialogueLines", "dialogue_lines"]),
  ].filter((row) => row && typeof row === "object");
}

function hasConcreteDialogue(row) {
  const text = stringValue(
    row?.targetText ??
      row?.target_text ??
      row?.text ??
      row?.line ??
      row?.dialogue ??
      row?.sourceText ??
      row?.source_text,
  );
  if (!text || NO_DIALOGUE_RE.test(text)) return false;
  const mode = stringValue(row?.dialogueMode ?? row?.dialogue_mode ?? row?.mode);
  return !NO_DIALOGUE_RE.test(mode);
}

function audioRefsForTask(task, projectRoot) {
  const candidates = [
    task,
    task?.videoOptions,
    task?.video_options,
    task?.mediaOptions,
    task?.media_options,
    task?.inputParams,
    task?.input_params,
    task?.request?.inputParams,
    task?.request?.input_params,
  ].filter(Boolean);
  return candidates.flatMap((candidate) => [
    ...arrayField(candidate, ["audioFiles", "audio_files"]),
    ...arrayField(candidate, ["audioUrls", "audio_urls"]),
    ...arrayField(candidate, ["audioRefs", "audio_refs"]),
  ]).map((ref) => normalizeMediaRef(ref, projectRoot)).filter(Boolean);
}

function groupTasksByUnit(tasks) {
  const result = new Map();
  for (const task of tasks) {
    const unitId = stringValue(task?.unitId ?? task?.unit_id ?? task?.groupId ?? task?.group_id ?? task?.id);
    if (unitId) result.set(unitId, task);
  }
  return result;
}

function getTasks(payload) {
  if (Array.isArray(payload?.tasks)) return payload.tasks;
  if (Array.isArray(payload?.videoTasks)) return payload.videoTasks;
  if (Array.isArray(payload)) return payload;
  return [];
}

function expectedEpisodeIds(root, options) {
  if (options.episodeId) return [normalizeEpisodeId(options.episodeId)].filter(Boolean);
  const index = readJsonIfExists(path.join(root, SOURCE_EPISODE_INDEX));
  if (Array.isArray(index?.episodes)) {
    return index.episodes
      .map((episode) => normalizeEpisodeId(episode.episodeId ?? episode.id ?? episode.sourceNumber))
      .filter(Boolean);
  }
  const planRoot = path.join(root, "转绘方案");
  if (!existsSync(planRoot)) return [];
  return readdirSync(planRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => normalizeEpisodeId(entry.name))
    .filter(Boolean)
    .sort();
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

function promptUnitId(unit, index) {
  return stringValue(unit.unit_id ?? unit.unitId ?? unit.id) || `unit-${index + 1}`;
}

function bindingKeys(binding) {
  return unique([
    binding?.isNarrator ? "narrator" : "",
    normalizeKey(binding?.targetName),
    normalizeKey(binding?.characterId),
  ]);
}

function hasMatchingKey(keys, set) {
  return keys.some((key) => key && set.has(key));
}

function referenceDurationSeconds(binding) {
  if (Number.isFinite(binding.durationSeconds) && binding.durationSeconds > 0) {
    return binding.durationSeconds;
  }
  return DEFAULT_REFERENCE_MEDIA_DURATION_SECONDS;
}

function resolveProjectMediaPath(projectRoot, value) {
  const ref = stringValue(value);
  if (!ref || !isLocalMediaRef(ref)) return ref;
  return path.isAbsolute(ref) ? path.resolve(ref) : path.resolve(projectRoot, ref);
}

function normalizeMediaRef(value, projectRoot) {
  const ref = stringValue(value);
  if (!ref) return "";
  if (!isLocalMediaRef(ref)) return ref;
  const absolute = resolveProjectMediaPath(projectRoot, ref);
  const relative = path.relative(projectRoot, absolute);
  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
    return normalizeSlash(relative);
  }
  return normalizeSlash(absolute);
}

function isLocalMediaRef(value) {
  const ref = stringValue(value);
  return Boolean(ref) && !/^https?:\/\//i.test(ref) && !ref.startsWith("Asset://");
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

function readTextIfExists(ctx, relativeOrAbsolutePath) {
  const absolutePath = path.isAbsolute(relativeOrAbsolutePath)
    ? relativeOrAbsolutePath
    : path.join(ctx.projectRoot, relativeOrAbsolutePath);
  if (!existsSync(absolutePath)) return "";
  ctx.checked.push(path.isAbsolute(relativeOrAbsolutePath) ? relativeOrAbsolutePath : relativeOrAbsolutePath);
  try {
    return readFileSync(absolutePath, "utf8");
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

function isRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

function arrayField(payload, keys) {
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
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

function normalizeStage(value) {
  const stage = stringValue(value).toLowerCase();
  return stage === "submit" || stage === "paid" || stage === "paid-generation" ? "submit" : "plan";
}

function normalizeEpisodeId(value) {
  const text = stringValue(value);
  if (!text) return "";
  const match = text.match(/(\d+)/);
  if (!match) return text.toUpperCase();
  return `EP${String(Number(match[1])).padStart(2, "0")}`;
}

function normalizeKey(value) {
  return stringValue(value).normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

function normalizeSlash(value) {
  return stringValue(value).replaceAll(path.sep, "/");
}

function isNarratorLabel(value) {
  const normalized = normalizeKey(value);
  return ["narrator", "voiceover", "voice-over", "旁白", "画外音"].includes(normalized);
}

function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function stringValue(value) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function booleanValueOrNull(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
  }
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (["true", "yes", "y", "1", "required", "fixed", "固定", "需要", "是"].includes(normalized)) {
    return true;
  }
  if (["false", "no", "n", "0", "optional", "none", "不固定", "无需", "否"].includes(normalized)) {
    return false;
  }
  return null;
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function escapeRegExp(value) {
  return stringValue(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
