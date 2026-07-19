#!/usr/bin/env node
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_WINDOW_SECONDS = 6;
const SOURCE_SHOTS_SUFFIX = path.join("剧情", "source_shots.json").split(path.sep).join("/");
const PROMPT_DRAFTS_SUFFIX = path.join("提示词", "prompt_drafts.json").split(path.sep).join("/");

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateDialogueDedupeProject(projectRoot, {
    fix: Boolean(args.fix),
    episodeId: args["episode-id"] ? String(args["episode-id"]) : "",
    windowSeconds: Number(args["window-seconds"] ?? DEFAULT_WINDOW_SECONDS),
  });
  const output = JSON.stringify(result, null, 2);
  if (result.ok) {
    console.log(output);
  } else {
    console.error(output);
    process.exitCode = 1;
  }
}

export function validateDialogueDedupeProject(projectRoot, options = {}) {
  const root = path.resolve(projectRoot);
  const ctx = {
    projectRoot: root,
    fix: Boolean(options.fix),
    episodeId: options.episodeId ? normalizeEpisodeId(options.episodeId) : "",
    windowSeconds: finiteNumber(options.windowSeconds, DEFAULT_WINDOW_SECONDS),
    checked: [],
    changedFiles: [],
    errors: [],
    fixes: [],
    sourceShotTimes: new Map(),
  };

  const sourceShotFiles = discoverFiles(root, "source_shots.json")
    .filter((file) => file.endsWith(SOURCE_SHOTS_SUFFIX))
    .filter((file) => matchesEpisode(file, ctx.episodeId));
  const promptDraftFiles = discoverFiles(root, "prompt_drafts.json")
    .filter((file) => file.endsWith(PROMPT_DRAFTS_SUFFIX))
    .filter((file) => matchesEpisode(file, ctx.episodeId));

  if (sourceShotFiles.length === 0 && promptDraftFiles.length === 0) {
    ctx.errors.push({
      error:
        "missing source_shots.json and prompt_drafts.json files for dialogue dedupe validation",
      episodeId: ctx.episodeId || null,
    });
  }

  for (const file of sourceShotFiles) {
    validateSourceShotsFile(ctx, file);
  }
  for (const file of promptDraftFiles) {
    validatePromptDraftsFile(ctx, file);
  }

  return {
    ok: ctx.errors.length === 0,
    checked: ctx.checked,
    changedFiles: ctx.changedFiles,
    summary: {
      sourceShotFiles: sourceShotFiles.length,
      promptDraftFiles: promptDraftFiles.length,
      fixes: ctx.fixes.length,
      errors: ctx.errors.length,
      duplicateWindowSeconds: ctx.windowSeconds,
    },
    fixes: ctx.fixes,
    errors: ctx.errors,
  };
}

function validateSourceShotsFile(ctx, relativePath) {
  const payload = readJson(ctx, relativePath);
  if (!payload) return;
  const shots = getArrayField(payload, [
    "shots",
    "source_shots",
    "sourceShots",
  ]);
  if (!shots) {
    ctx.errors.push({
      file: relativePath,
      error:
        "source_shots.json must contain top-level shots[]; legacy source_shots[]/sourceShots[] is read only for compatibility",
    });
    return;
  }

  const entries = [];
  for (const [shotIndex, shot] of shots.entries()) {
    if (!isRecord(shot)) continue;
    const shotId = sourceShotId(shot, shotIndex);
    const shotStart = numberValue(
      shot.timeRange?.startSeconds,
      shot.startSeconds,
      shot.globalStartTimeSec,
      shot.localStartTimeSec,
    );
    const shotEnd = numberValue(
      shot.timeRange?.endSeconds,
      shot.endSeconds,
      shot.globalEndTimeSec,
      shot.localEndTimeSec,
    );
    ctx.sourceShotTimes.set(shotId, {
      start: shotStart,
      end: shotEnd,
      shotIndex,
    });

    for (const [dialogueIndex, dialogue] of sourceShotDialogueRows(
      shot,
    ).entries()) {
      const entry = dialogueEntry({
        file: relativePath,
        scope: "source_shots",
        shot,
        shotId,
        shotIndex,
        dialogue,
        dialogueIndex,
        shotStart,
        shotEnd,
      });
      if (entry) entries.push(entry);
    }
  }

  const duplicates = findDuplicateEntries(entries, ctx.windowSeconds);
  for (const duplicate of duplicates) {
    reportDuplicate(
      ctx,
      duplicate,
      "source_shots dialogueEvents repeat a nearby line",
    );
    if (ctx.fix) {
      markDialogueAsContinuation(duplicate.entry.dialogue, duplicate.primary, {
        sourceShotsV2: payload?.schemaVersion === "source_shots.v2",
      });
      clearShotAudioDialogueIfDuplicate(
        duplicate.entry.shot,
        duplicate.entry.line,
      );
      ctx.fixes.push({
        file: relativePath,
        sourceShotId: duplicate.entry.shotId,
        duplicateOfSourceShotId: duplicate.primary.shotId,
        line: duplicate.entry.line,
      });
    }
  }

  if (ctx.fix && duplicates.length > 0) {
    writeJson(ctx, relativePath, payload);
  }
}

function validatePromptDraftsFile(ctx, relativePath) {
  const payload = readJson(ctx, relativePath);
  if (!payload) return;
  const promptUnits = getPromptUnits(payload);
  if (promptUnits.length === 0) {
    ctx.errors.push({
      file: relativePath,
      error:
        "prompt_drafts.json must contain prompt_units[], units[], or a prompt unit object",
    });
    return;
  }

  const entries = [];
  for (const [unitIndex, unit] of promptUnits.entries()) {
    if (!isRecord(unit)) continue;
    const unitId =
      stringValue(unit.unit_id) ||
      stringValue(unit.unitId) ||
      stringValue(unit.generationId) ||
      `unit-${unitIndex + 1}`;
    const subShots = getSubShots(unit);
    for (const [subShotIndex, subShot] of subShots.entries()) {
      if (!isRecord(subShot)) continue;
      const shotId =
        stringValue(subShot.source_shot_id) ||
        stringValue(subShot.sourceShotId) ||
        `subshot-${subShotIndex + 1}`;
      const timing = ctx.sourceShotTimes.get(shotId) ?? {};
      const shotStart = numberValue(
        timing.start,
        subShot.localStartSeconds,
        subShot.local_start_seconds,
      );
      const shotEnd = numberValue(
        timing.end,
        subShot.localEndSeconds,
        subShot.local_end_seconds,
      );
      const dialogueRows = promptSubShotDialogueRows(subShot);
      for (const [dialogueIndex, dialogue] of dialogueRows.entries()) {
        const entry = dialogueEntry({
          file: relativePath,
          scope: "prompt_drafts",
          unit,
          unitId,
          shot: subShot,
          shotId,
          shotIndex: timing.shotIndex ?? subShotIndex,
          dialogue,
          dialogueIndex,
          shotStart,
          shotEnd,
        });
        if (entry) entries.push(entry);
      }
    }
  }

  const duplicates = findDuplicateEntries(entries, ctx.windowSeconds);
  for (const duplicate of duplicates) {
    reportDuplicate(
      ctx,
      duplicate,
      "prompt_drafts dialogue repeats a nearby line",
    );
    if (ctx.fix) {
      markDialogueAsContinuation(duplicate.entry.dialogue, duplicate.primary);
      clearPromptSubShotDialogueIfDuplicate(
        duplicate.entry.shot,
        duplicate.entry.line,
      );
      replaceDuplicatePromptTextOccurrences(
        duplicate.entry.unit,
        duplicate.entry.line,
      );
      ctx.fixes.push({
        file: relativePath,
        unitId: duplicate.entry.unitId,
        sourceShotId: duplicate.entry.shotId,
        duplicateOfSourceShotId: duplicate.primary.shotId,
        line: duplicate.entry.line,
      });
    }
  }

  const promptTextErrors = findPromptTextDuplicateErrors(promptUnits);
  ctx.errors.push(
    ...promptTextErrors.map((error) => ({ file: relativePath, ...error })),
  );

  if (ctx.fix && (duplicates.length > 0 || promptTextErrors.length > 0)) {
    writeJson(ctx, relativePath, payload);
  }
}

function dialogueEntry({
  file,
  scope,
  unit,
  unitId,
  shot,
  shotId,
  shotIndex,
  dialogue,
  dialogueIndex,
  shotStart,
  shotEnd,
}) {
  if (!isRecord(dialogue)) return null;
  const line = dialogueLine(dialogue);
  if (!line) return null;
  const speaker = normalizeSpeaker(
    dialogue.speakerSourceCharacterId ??
      dialogue.source_character_id ??
      dialogue.sourceCharacterId ??
      dialogue.speaker_id ??
      dialogue.speakerId ??
      dialogue.speaker ??
      dialogue.characterId ??
      dialogue.localizedName,
  );
  const normalizedLine = normalizeDialogueText(line);
  if (!normalizedLine) return null;
  const mode = normalizeLooseString(
    dialogue.dialogue_mode ?? dialogue.dialogueMode ?? dialogue.mode,
  );
  if (isContinuationOrNoDialogue(mode)) return null;
  const start = numberValue(
    dialogue.source_start_seconds,
    dialogue.sourceStartSeconds,
    dialogue.startSeconds,
    dialogue.localStartSeconds,
    dialogue.timeRange?.startSeconds,
    shotStart,
  );
  const end = numberValue(
    dialogue.source_end_seconds,
    dialogue.sourceEndSeconds,
    dialogue.endSeconds,
    dialogue.localEndSeconds,
    dialogue.timeRange?.endSeconds,
    shotEnd,
  );
  return {
    file,
    scope,
    unit,
    unitId,
    shot,
    shotId,
    shotIndex,
    dialogue,
    dialogueIndex,
    line,
    speaker,
    normalizedLine,
    providedDedupeKey: normalizeLooseString(
      dialogue.dedupe_key ?? dialogue.dedupeKey,
    ),
    start,
    end,
  };
}

function findDuplicateEntries(entries, windowSeconds) {
  const duplicates = [];
  const byExactDedupeKey = groupBy(
    entries.filter((entry) => entry.providedDedupeKey),
    (entry) => entry.providedDedupeKey,
  );
  for (const group of byExactDedupeKey.values()) {
    if (group.length < 2) continue;
    const sorted = sortEntries(group);
    const primary = sorted[0];
    for (const entry of sorted.slice(1)) {
      duplicates.push({ entry, primary, reason: "same dedupe_key" });
    }
  }

  const exactDuplicateIds = new Set(
    duplicates.map((item) => entryIdentity(item.entry)),
  );
  const bySpeakerAndText = groupBy(
    entries,
    (entry) => `${entry.speaker}|${entry.normalizedLine}`,
  );
  for (const group of bySpeakerAndText.values()) {
    if (group.length < 2) continue;
    const sorted = sortEntries(group);
    let cluster = [sorted[0]];
    for (const entry of sorted.slice(1)) {
      const previous = cluster[cluster.length - 1];
      if (entriesAreNear(previous, entry, windowSeconds)) {
        cluster.push(entry);
      } else {
        addClusterDuplicates(cluster);
        cluster = [entry];
      }
    }
    addClusterDuplicates(cluster);
  }

  function addClusterDuplicates(cluster) {
    if (cluster.length < 2) return;
    const primary = sortEntries(cluster)[0];
    for (const entry of cluster) {
      if (entry === primary) continue;
      const id = entryIdentity(entry);
      if (exactDuplicateIds.has(id)) continue;
      duplicates.push({
        entry,
        primary,
        reason: "same speaker/text in adjacent or overlapping time range",
      });
      exactDuplicateIds.add(id);
    }
  }

  return duplicates;
}

function findPromptTextDuplicateErrors(promptUnits) {
  const errors = [];
  for (const [unitIndex, unit] of promptUnits.entries()) {
    if (!isRecord(unit)) continue;
    const promptText =
      stringValue(unit.promptText) || stringValue(unit.prompt_text);
    if (!promptText) continue;
    const unitId =
      stringValue(unit.unit_id) ||
      stringValue(unit.unitId) ||
      `unit-${unitIndex + 1}`;
    const seen = new Map();
    const quotedLines = extractQuotedDialogue(promptText);
    for (const line of quotedLines) {
      const normalized = normalizeDialogueText(line);
      if (!normalized || normalized.length < 2) continue;
      const count = (seen.get(normalized) ?? 0) + 1;
      seen.set(normalized, count);
      if (count === 2) {
        errors.push({
          unitId,
          error: "promptText repeats the same quoted dialogue line",
          line,
        });
      }
    }
  }
  return errors;
}

function reportDuplicate(ctx, duplicate, error) {
  if (ctx.fix) return;
  ctx.errors.push({
    file: duplicate.entry.file,
    error,
    reason: duplicate.reason,
    line: duplicate.entry.line,
    speaker: duplicate.entry.speaker,
    sourceShotId: duplicate.entry.shotId,
    duplicateOfSourceShotId: duplicate.primary.shotId,
    action: ctx.fix
      ? "fixed by marking the later entry as offscreen_continuation_no_new_dialogue"
      : "run with --fix or repair prompt/source shots",
  });
}

function markDialogueAsContinuation(dialogue, primary, options = {}) {
  if (!isRecord(dialogue)) return;
  const previousKey =
    stringValue(primary.dialogue?.dedupe_key) ||
    stringValue(primary.dialogue?.dedupeKey) ||
    `${primary.speaker}|${primary.normalizedLine}`;
  if (options.sourceShotsV2) {
    dialogue.dialogueMode = "offscreen_continuation_no_new_dialogue";
    if (Object.hasOwn(dialogue, "observedText")) dialogue.observedText = "";
    if (!Array.isArray(dialogue.uncertainty)) dialogue.uncertainty = [];
    dialogue.uncertainty.push(
      `duplicate nearby dialogue moved to ${primary.shotId}; no new dialogue in this source shot`,
    );
    return;
  }
  dialogue.dialogue_mode = "offscreen_continuation_no_new_dialogue";
  dialogue.dialogueMode = "offscreen_continuation_no_new_dialogue";
  dialogue.continuation_of_dedupe_key = previousKey;
  dialogue.duplicate_of_source_shot_id = primary.shotId;
  dialogue.no_new_dialogue = true;
  for (const key of [
    "line",
    "text",
    "target_text",
    "targetText",
    "target_dialogue",
    "targetDialogue",
    "source_text",
    "sourceText",
  ]) {
    if (Object.hasOwn(dialogue, key)) dialogue[key] = "";
  }
  if (!Object.hasOwn(dialogue, "line")) dialogue.line = "";
}

function clearShotAudioDialogueIfDuplicate(shot, line) {
  if (!isRecord(shot?.audio)) return;
  const current = stringValue(shot.audio.dialogue);
  if (!current) return;
  if (normalizeDialogueText(current).includes(normalizeDialogueText(line))) {
    shot.audio.dialogue = "offscreen continuation, no new dialogue";
  }
}

function clearPromptSubShotDialogueIfDuplicate(subShot, line) {
  if (!isRecord(subShot)) return;
  const normalizedLine = normalizeDialogueText(line);
  for (const key of [
    "target_dialogue",
    "targetDialogue",
    "dialogueText",
    "dialogue_text",
  ]) {
    if (
      Object.hasOwn(subShot, key) &&
      normalizeDialogueText(subShot[key]).includes(normalizedLine)
    ) {
      subShot[key] = "";
    }
  }
  for (const key of ["exactTargetDialogue", "exact_target_dialogue"]) {
    if (
      Object.hasOwn(subShot, key) &&
      normalizeDialogueText(subShot[key]).includes(normalizedLine)
    ) {
      subShot[key] = removeDialogueLineFromSlashList(
        stringValue(subShot[key]),
        line,
      );
    }
  }
}

function replaceDuplicatePromptTextOccurrences(unit, line) {
  if (!isRecord(unit)) return;
  for (const key of ["promptText", "prompt_text"]) {
    const promptText = stringValue(unit[key]);
    if (!promptText) continue;
    unit[key] = replaceAfterFirstExactOccurrence(
      promptText,
      line,
      "offscreen continuation, no new dialogue",
    );
  }
}

function replaceAfterFirstExactOccurrence(text, needle, replacement) {
  if (!needle) return text;
  let index = text.indexOf(needle);
  if (index < 0) return text;
  index += needle.length;
  let output = text.slice(0, index);
  let rest = text.slice(index);
  while (true) {
    const next = rest.indexOf(needle);
    if (next < 0) {
      output += rest;
      break;
    }
    output += rest.slice(0, next) + replacement;
    rest = rest.slice(next + needle.length);
  }
  return output;
}

function entriesAreNear(a, b, windowSeconds) {
  const aStart = finiteNumber(a.start, NaN);
  const aEnd = finiteNumber(a.end, aStart);
  const bStart = finiteNumber(b.start, NaN);
  const bEnd = finiteNumber(b.end, bStart);
  if (Number.isFinite(aStart) && Number.isFinite(bStart)) {
    const distance = Math.max(
      0,
      Math.max(aStart, bStart) - Math.min(aEnd, bEnd),
    );
    return distance <= windowSeconds;
  }
  return Math.abs((a.shotIndex ?? 0) - (b.shotIndex ?? 0)) <= 1;
}

function getPromptUnits(payload) {
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return [];
  for (const key of ["prompt_units", "promptUnits", "units"]) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  if (
    payload.promptText ||
    payload.prompt_text ||
    payload.subShots ||
    payload.sub_shots
  )
    return [payload];
  return [];
}

function getSubShots(unit) {
  if (!isRecord(unit)) return [];
  for (const key of ["subShots", "sub_shots", "shots"]) {
    if (Array.isArray(unit[key])) return unit[key];
  }
  return [];
}

function promptSubShotDialogueRows(subShot) {
  if (!isRecord(subShot)) return [];
  if (Array.isArray(subShot.dialogue)) return subShot.dialogue;
  if (Array.isArray(subShot.dialogues)) return subShot.dialogues;
  const rows = [];
  for (const key of [
    "exactTargetDialogue",
    "exact_target_dialogue",
    "target_dialogue",
    "targetDialogue",
    "dialogueText",
    "dialogue_text",
  ]) {
    const value = stringValue(subShot[key]);
    if (!value) continue;
    rows.push(...splitDialogueText(value).map((line) => ({ line })));
  }
  return rows;
}

function splitDialogueText(value) {
  const text = stringValue(value);
  if (!text || isContinuationOrNoDialogue(normalizeLooseString(text)))
    return [];
  return text
    .split(/\s+(?:\/|；|;)\s+/u)
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !isContinuationOrNoDialogue(normalizeLooseString(part)));
}

function removeDialogueLineFromSlashList(value, line) {
  const normalizedLine = normalizeDialogueText(line);
  const kept = splitDialogueText(value).filter(
    (part) => normalizeDialogueText(part) !== normalizedLine,
  );
  return kept.length > 0
    ? kept.join(" / ")
    : "offscreen continuation, no new dialogue";
}

function extractQuotedDialogue(text) {
  const matches = [];
  const regexes = [
    /"([^"\n]{1,240})"/g,
    /“([^”\n]{1,240})”/g,
    /'([^'\n]{1,240})'/g,
  ];
  for (const regex of regexes) {
    for (const match of text.matchAll(regex)) {
      const line = match[1]?.trim();
      if (line && looksLikeDialogue(line)) matches.push(line);
    }
  }
  return matches;
}

function looksLikeDialogue(line) {
  const normalized = normalizeDialogueText(line);
  if (normalized.length < 2) return false;
  return /[\p{Letter}\p{Number}]/u.test(normalized);
}

function dialogueLine(dialogue) {
  const raw = stringValue(
    dialogue.observedText ??
      dialogue.target_text ??
      dialogue.targetText ??
      dialogue.target_dialogue ??
      dialogue.targetDialogue ??
      dialogue.line ??
      dialogue.text ??
      dialogue.source_text ??
      dialogue.sourceText ??
      dialogue.dialogue,
  );
  return stripSpeakerPrefix(raw);
}

function sourceShotDialogueRows(shot) {
  if (!isRecord(shot)) return [];
  if (Array.isArray(shot.dialogueEvents)) return shot.dialogueEvents;
  if (Array.isArray(shot.dialogue_timing)) return shot.dialogue_timing;
  if (Array.isArray(shot.dialogueTiming)) return shot.dialogueTiming;
  return [];
}

function sourceShotId(shot, index) {
  return (
    stringValue(shot?.sourceShotId) ||
    stringValue(shot?.source_shot_id) ||
    stringValue(shot?.id) ||
    `shot-${index + 1}`
  );
}

function stripSpeakerPrefix(value) {
  return String(value ?? "")
    .replace(/^\s*[^:：]{1,80}\s*[:：]\s*/u, "")
    .trim();
}

function normalizeDialogueText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(
      /[\s"'“”‘’`，。！？、,.!?;:：；（）()[\]{}<>《》【】\-—_~·…]/gu,
      "",
    )
    .trim();
}

function normalizeSpeaker(value) {
  const text = normalizeLooseString(value);
  return text || "unknown_speaker";
}

function normalizeLooseString(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toLowerCase();
}

function isContinuationOrNoDialogue(mode) {
  return (
    mode.includes("no_dialogue") ||
    mode.includes("no dialogue") ||
    mode.includes("no_new_dialogue") ||
    mode.includes("no new dialogue") ||
    mode.includes("continuation")
  );
}

function sortEntries(entries) {
  return [...entries].sort((a, b) => {
    const timeDelta =
      finiteNumber(a.start, Infinity) - finiteNumber(b.start, Infinity);
    if (timeDelta !== 0) return timeDelta;
    const shotDelta = (a.shotIndex ?? 0) - (b.shotIndex ?? 0);
    if (shotDelta !== 0) return shotDelta;
    return (a.dialogueIndex ?? 0) - (b.dialogueIndex ?? 0);
  });
}

function entryIdentity(entry) {
  return `${entry.file}|${entry.unitId ?? ""}|${entry.shotId}|${entry.dialogueIndex}`;
}

function groupBy(values, keyFn) {
  const groups = new Map();
  for (const value of values) {
    const key = keyFn(value);
    const group = groups.get(key) ?? [];
    group.push(value);
    groups.set(key, group);
  }
  return groups;
}

function discoverFiles(root, fileName) {
  if (!existsSync(root)) return [];
  const results = [];
  walk(root, results, fileName, 0);
  return results
    .map((absolutePath) => projectRelativePath(root, absolutePath))
    .filter(Boolean)
    .sort();
}

function walk(directory, results, fileName, depth) {
  if (depth > 8) return;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, results, fileName, depth + 1);
    } else if (entry.isFile() && entry.name === fileName) {
      results.push(fullPath);
    }
  }
}

function matchesEpisode(relativePath, episodeId) {
  if (!episodeId) return true;
  return relativePath
    .split(/[\\/]/)
    .some((part) => normalizeEpisodeId(part) === episodeId);
}

function normalizeEpisodeId(value) {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/^EPISODE[-_ ]?/, "EP")
    .replace(/^第(\d+)集$/, (_, n) => `EP${String(n).padStart(2, "0")}`);
}

function readJson(ctx, relativePath) {
  ctx.checked.push(relativePath);
  const fullPath = path.join(ctx.projectRoot, relativePath);
  if (!existsSync(fullPath)) {
    ctx.errors.push({ file: relativePath, error: "missing file" });
    return null;
  }
  try {
    return JSON.parse(readFileSync(fullPath, "utf8"));
  } catch (error) {
    ctx.errors.push({
      file: relativePath,
      error: `invalid JSON: ${error.message}`,
    });
    return null;
  }
}

function writeJson(ctx, relativePath, payload) {
  const fullPath = path.join(ctx.projectRoot, relativePath);
  writeFileSync(fullPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  ctx.changedFiles.push(relativePath);
}

function getArrayField(payload, keys) {
  if (!isRecord(payload)) return null;
  for (const key of keys) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return null;
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value) {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  return "";
}

function numberValue(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return undefined;
}

function finiteNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const next = argv[index + 1];
    if (next && !next.startsWith("--")) {
      args[key] = next;
      index += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function projectRelativePath(root, absolutePath) {
  return path.relative(root, absolutePath).split(path.sep).join("/");
}
