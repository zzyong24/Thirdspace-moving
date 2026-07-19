#!/usr/bin/env node
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CHINESE_CHAR_LIMIT = 1500;
export const ENGLISH_WORD_LIMIT = 1000;
export const DEFAULT_LENGTH_SPLIT_TARGET = 900;

const SCRIPT_DIR = "剧本";
const SOURCE_SCRIPT_DIR = "剧本/原剧本";
const LEGACY_SCRIPT_DIR = "assets/pre_clipped";
const ARTIFACT_INDEX_PATH = ".shotfun/artifacts.json";
const ENGLISH_WORD_PATTERN = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
const CHINESE_CHAR_PATTERN = /[\u4e00-\u9fff]/g;
const EPISODE_MARKER_SOURCE = String.raw`(?:第\s*[一二三四五六七八九十百千万两〇零\d]+\s*[集章]|(?:\b(?:Ep|Episode|Chapter)\.?\s*0*\d+\b))`;
const EPISODE_LINE_PATTERN = new RegExp(
  String.raw`(^|\n)[ \t#>*\-\u3000]*(?<marker>${EPISODE_MARKER_SOURCE})(?=$|\n|[ \t\u3000:：\-—_])`,
  "gi",
);
const SCRIPT_SOURCE_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".doc",
  ".docx",
  ".rtf",
]);

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const result = prepareScriptParts(optionsFromArgs(process.argv.slice(2)));
    console.log(JSON.stringify(result, null, 2));
    if (result.status === "needs_length_split_confirmation") {
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export function prepareScriptParts(options) {
  const projectRoot = path.resolve(requiredOption(options, "projectRoot"));
  const importMode = normalizeImportMode(options.mode);
  const startEpisode =
    positiveInteger(options.startEpisode, 0) ||
    (importMode === "append" ? nextScriptPartNumber(projectRoot) : 1);
  const sourceFile = options.sourceFile ? path.resolve(options.sourceFile) : "";
  const textFile = options.textFile
    ? path.resolve(options.textFile)
    : sourceFile;
  const content = normalizeScriptLineEndings(
    readScriptText({ sourceFile, textFile, options }),
  );
  const analysis = analyzeScriptContent(content);
  const episodeParts = splitByEpisodeMarkers(content);
  const splitUnit = splitUnitForAnalysis(analysis);

  if (
    episodeParts.length === 0 &&
    analysis.isOverLimit &&
    !options.splitByLength
  ) {
    return {
      status: "needs_length_split_confirmation",
      reason:
        "Script is over the split threshold but has no explicit episode markers.",
      analysis,
      episodeMarkerCount: 0,
      suggestedSplitUnit: splitUnit,
      suggestedSplitTarget: DEFAULT_LENGTH_SPLIT_TARGET,
    };
  }

  const parts =
    episodeParts.length > 0
      ? episodeParts
      : splitByLengthOrSinglePart(content, {
          shouldSplit: analysis.isOverLimit,
          countUnit: splitUnit,
          targetUnits: DEFAULT_LENGTH_SPLIT_TARGET,
        });
  const splitMode =
    episodeParts.length > 0
      ? "episode"
      : analysis.isOverLimit
        ? "length"
        : "single";

  const scriptDir = path.join(projectRoot, SCRIPT_DIR);
  const sourceDir = path.join(projectRoot, SOURCE_SCRIPT_DIR);
  mkdirSync(scriptDir, { recursive: true });
  mkdirSync(sourceDir, { recursive: true });

  const sourceName = sourceFile
    ? safeFileName(path.basename(sourceFile))
    : safeFileName(options.sourceName || "原剧本.txt");
  const sourcePath =
    importMode === "append"
      ? uniqueSourcePath(sourceDir, sourceName)
      : path.join(sourceDir, sourceName);
  if (importMode === "replace") {
    cleanScriptDirectory({
      scriptDir,
      sourceDir,
      sourcePath,
    });
  }
  writeSourceScript({ sourceFile, sourcePath, content });

  const partRecords = [];
  for (const [index, part] of parts.entries()) {
    const partNumber = startEpisode + index;
    const fileName = scriptPartFileName(partNumber);
    const absolutePath = path.join(scriptDir, fileName);
    writeFileSync(absolutePath, part.text.trim(), "utf8");
    partRecords.push({
      episode: episodeCode(partNumber),
      displayName: episodeDisplayName(partNumber),
      partNumber,
      fileName,
      path: toRelativeProjectPath(projectRoot, absolutePath),
      size: statSync(absolutePath).size,
      sourceMarker: part.sourceMarker || "",
      title: part.title || "",
      unitCount: countScriptUnits(part.text, splitUnit),
      isOverLimit:
        countChineseChars(part.text) > CHINESE_CHAR_LIMIT ||
        countEnglishWords(part.text) > ENGLISH_WORD_LIMIT,
    });
  }

  updateArtifactIndex({
    projectRoot,
    sourcePath: toRelativeProjectPath(projectRoot, sourcePath),
    sourceName,
    sourceSize: statSync(sourcePath).size,
    sourceUploadPath: sourceUploadPath(projectRoot, sourceFile),
    partRecords,
    analysis,
    splitMode,
    importMode,
  });

  return {
    status: "prepared",
    importMode,
    splitMode,
    episodeStart: startEpisode,
    episodeEnd: startEpisode + partRecords.length - 1,
    analysis,
    sourcePath: toRelativeProjectPath(projectRoot, sourcePath),
    parts: partRecords,
  };
}

export function analyzeScriptContent(content) {
  const cleanContent = normalizeScriptLineEndings(content).trim();
  const visibleChars = cleanContent.replace(/\s/g, "").length;
  const chineseCharCount = countChineseChars(cleanContent);
  const englishWordCount = countEnglishWords(cleanContent);
  const countUnit = detectScriptCountUnit(cleanContent);
  const unitCount = countUnit === "word" ? englishWordCount : chineseCharCount;
  const limit = countUnit === "word" ? ENGLISH_WORD_LIMIT : CHINESE_CHAR_LIMIT;
  const isOverLimit =
    chineseCharCount > CHINESE_CHAR_LIMIT ||
    englishWordCount > ENGLISH_WORD_LIMIT;

  return {
    visibleChars,
    chineseCharCount,
    englishWordCount,
    countUnit,
    unitCount,
    limit,
    isOverLimit,
  };
}

export function countChineseChars(content) {
  return content.match(CHINESE_CHAR_PATTERN)?.length ?? 0;
}

export function countEnglishWords(content) {
  return content.match(ENGLISH_WORD_PATTERN)?.length ?? 0;
}

export function detectScriptCountUnit(content) {
  const visibleChars = content.trim().replace(/\s/g, "").length;
  if (visibleChars === 0) return "char";
  const chineseChars = countChineseChars(content);
  return chineseChars < visibleChars * 0.1 ? "word" : "char";
}

export function countScriptUnits(content, countUnit) {
  return countUnit === "word"
    ? countEnglishWords(content)
    : countChineseChars(content);
}

export function findEpisodeMatches(content) {
  EPISODE_LINE_PATTERN.lastIndex = 0;
  return [
    ...normalizeScriptLineEndings(content).matchAll(EPISODE_LINE_PATTERN),
  ].map((match) => {
    const marker = match.groups?.marker ?? "";
    const fullMatch = match[0] ?? marker;
    return {
      index: (match.index ?? 0) + fullMatch.length - marker.length,
      marker,
      episodeNumber: parseEpisodeNumber(marker),
    };
  });
}

export function splitByEpisodeMarkers(content) {
  const normalized = normalizeScriptLineEndings(content).trim();
  if (!normalized) return [];

  const matches = findEpisodeMatches(normalized);
  if (matches.length === 0) return [];

  return matches
    .map((match, index) => {
      const hasLeadingContext =
        index === 0 && normalized.slice(0, match.index).trim();
      const start = hasLeadingContext ? 0 : match.index;
      const end = matches[index + 1]?.index ?? normalized.length;
      const text = normalized.slice(start, end).trim();
      return {
        text,
        sourceMarker: match.marker,
        detectedEpisodeNumber: match.episodeNumber,
        title: episodeTitleFromPartText(text, match.marker),
      };
    })
    .filter((part) => part.text);
}

export function splitByLengthOrSinglePart(
  content,
  { shouldSplit, countUnit, targetUnits },
) {
  const normalized = normalizeScriptLineEndings(content).trim();
  if (!normalized) return [];
  if (!shouldSplit || countScriptUnits(normalized, countUnit) <= targetUnits) {
    return [{ text: normalized }];
  }

  const parts = [];
  let remaining = normalized;
  while (countScriptUnits(remaining, countUnit) > targetUnits) {
    const splitIndex = findLengthSplitIndex(remaining, countUnit, targetUnits);
    const partText = remaining.slice(0, splitIndex).trim();
    if (!partText) break;
    parts.push({ text: partText });
    remaining = remaining.slice(splitIndex).trim();
  }
  if (remaining) parts.push({ text: remaining });
  return parts;
}

export function scriptPartFileName(partNumber) {
  return `${episodeDisplayName(partNumber)}.txt`;
}

function optionsFromArgs(args) {
  const parsed = parseArgs(args);
  return {
    projectRoot: parsed["project-root"],
    sourceFile: parsed["source-file"],
    textFile: parsed["text-file"],
    sourceName: parsed["source-name"],
    mode: parsed.mode,
    startEpisode: parsed["start-episode"],
    splitByLength: truthyArg(parsed["split-by-length"]),
  };
}

function parseArgs(args) {
  const parsed = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = args[index + 1];
    if (!next || next.startsWith("--")) {
      parsed[key] = "true";
      continue;
    }
    parsed[key] = next;
    index += 1;
  }
  return parsed;
}

function truthyArg(value) {
  return value === true || value === "1" || value === "true" || value === "yes";
}

function normalizeImportMode(value) {
  return String(value || "replace").toLowerCase() === "append"
    ? "append"
    : "replace";
}

function positiveInteger(value, fallback) {
  const number = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function requiredOption(options, key) {
  const value = options[key];
  if (!value || !String(value).trim()) {
    throw new Error(`Missing required option: ${key}`);
  }
  return String(value);
}

function readScriptText({ sourceFile, textFile, options }) {
  if (options.content) return String(options.content);
  if (textFile) return readFileSync(textFile, "utf8");
  if (sourceFile) return readFileSync(sourceFile, "utf8");
  throw new Error(
    "Missing script text. Provide --source-file, --text-file, or content.",
  );
}

function splitUnitForAnalysis(analysis) {
  if (
    analysis.englishWordCount > ENGLISH_WORD_LIMIT &&
    analysis.chineseCharCount <= CHINESE_CHAR_LIMIT
  ) {
    return "word";
  }
  return analysis.countUnit;
}

function normalizeScriptLineEndings(content) {
  return String(content).replace(/\r\n?/g, "\n");
}

function cleanScriptDirectory({ scriptDir, sourceDir, sourcePath }) {
  cleanScriptPartDirectory(scriptDir, sourcePath);
  cleanSourceScriptDirectory(sourceDir, sourcePath);
}

function cleanScriptPartDirectory(scriptDir, sourcePath) {
  if (!existsSync(scriptDir)) return;
  for (const entry of readdirSync(scriptDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const absolutePath = path.join(scriptDir, entry.name);
    if (path.resolve(absolutePath) === path.resolve(sourcePath)) continue;
    if (
      isScriptPartFileName(entry.name) ||
      isSourceLikeScriptFile(entry.name)
    ) {
      rmSync(absolutePath);
    }
  }
}

function cleanSourceScriptDirectory(sourceDir, sourcePath) {
  if (!existsSync(sourceDir)) return;
  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const absolutePath = path.join(sourceDir, entry.name);
    if (path.resolve(absolutePath) === path.resolve(sourcePath)) continue;
    if (isSourceLikeScriptFile(entry.name)) {
      rmSync(absolutePath);
    }
  }
}

function writeSourceScript({ sourceFile, sourcePath, content }) {
  if (sourceFile && path.resolve(sourceFile) !== path.resolve(sourcePath)) {
    copyFileSync(sourceFile, sourcePath);
    return;
  }
  if (sourceFile) return;
  writeFileSync(sourcePath, content.trim(), "utf8");
}

function isScriptPartFileName(name) {
  return Boolean(episodeNumberFromScriptPartFileName(name));
}

function isSourceLikeScriptFile(name) {
  return SCRIPT_SOURCE_EXTENSIONS.has(path.extname(name).toLowerCase());
}

function findLengthSplitIndex(content, countUnit, targetUnits) {
  let units = 0;
  let targetIndex = content.length;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    if (countUnit === "char") {
      if (CHINESE_CHAR_PATTERN.test(char)) units += 1;
      CHINESE_CHAR_PATTERN.lastIndex = 0;
    } else if (index === 0 || !/[A-Za-z0-9'’-]/.test(content[index - 1])) {
      const word = content
        .slice(index)
        .match(/^[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/);
      if (word) {
        units += 1;
        index += word[0].length - 1;
      }
    }
    if (units >= targetUnits) {
      targetIndex = index + 1;
      break;
    }
  }

  const forwardBreak = findForwardBreak(content, targetIndex);
  if (forwardBreak > 0) return forwardBreak;
  const backwardBreak = findBackwardBreak(content, targetIndex);
  if (backwardBreak > 0) return backwardBreak;
  return targetIndex;
}

function findForwardBreak(content, startIndex) {
  const end = Math.min(content.length, startIndex + 1000);
  for (let index = startIndex; index < end; index += 1) {
    if (isPreferredBreakChar(content[index])) return index + 1;
  }
  return -1;
}

function findBackwardBreak(content, startIndex) {
  const start = Math.max(0, startIndex - 500);
  for (let index = startIndex; index >= start; index -= 1) {
    if (isPreferredBreakChar(content[index])) return index + 1;
  }
  for (let index = startIndex; index >= start; index -= 1) {
    if (/\s/.test(content[index])) return index + 1;
  }
  return -1;
}

function isPreferredBreakChar(char) {
  return char === "\n" || /[。！？!?；;]/.test(char);
}

function episodeTitleFromPartText(text, marker) {
  const markerIndex = text.indexOf(marker);
  if (markerIndex < 0) return "";
  const firstLine = text.slice(markerIndex).split("\n")[0] ?? "";
  return firstLine
    .slice(marker.length)
    .trim()
    .replace(/^[:：\-\s]+/, "");
}

function parseEpisodeNumber(marker) {
  const digit = marker.match(/\d+/);
  if (digit) return Number.parseInt(digit[0], 10);
  const chinese = marker.match(
    /第\s*([一二三四五六七八九十百千万两〇零]+)\s*[集章]/,
  );
  return chinese ? parseChineseInteger(chinese[1]) : null;
}

function parseChineseInteger(value) {
  const map = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  if (value === "十") return 10;
  const tenIndex = value.indexOf("十");
  if (tenIndex >= 0) {
    const left = value.slice(0, tenIndex);
    const right = value.slice(tenIndex + 1);
    const tens = left ? (map[left] ?? 0) : 1;
    const ones = right ? (map[right] ?? 0) : 0;
    return tens * 10 + ones;
  }
  return [...value].reduce((total, char) => total * 10 + (map[char] ?? 0), 0);
}

function updateArtifactIndex({
  projectRoot,
  sourcePath,
  sourceName,
  sourceSize,
  sourceUploadPath,
  partRecords,
  analysis,
  splitMode,
  importMode,
}) {
  const artifactPath = path.join(projectRoot, ARTIFACT_INDEX_PATH);
  mkdirSync(path.dirname(artifactPath), { recursive: true });
  const index = readArtifactIndex(artifactPath);
  const artifacts = Array.isArray(index.artifacts) ? index.artifacts : [];
  const shouldReplace = importMode === "replace";
  const nextArtifacts = shouldReplace
    ? artifacts.filter(
        (artifact) =>
          artifact?.type !== "source_script" &&
          artifact?.type !== "script_part",
      )
    : [...artifacts];
  const importedAt = new Date().toISOString();
  const sourceOrder =
    nextArtifacts.filter((artifact) => artifact?.type === "source_script")
      .length + 1;
  const sourceId = `source_script:${pad3(sourceOrder)}`;
  const episodeStart = partRecords[0]?.partNumber ?? 0;
  const episodeEnd = partRecords.at(-1)?.partNumber ?? 0;
  const sourceArtifact = {
    id: sourceId,
    type: "source_script",
    name: sourceName.replace(/\.[^.]+$/, ""),
    path: sourcePath,
    size: sourceSize,
    importedAt,
    importMode,
    splitMode,
    sourceOrder,
    episodeStart,
    episodeEnd,
    chineseCharCount: analysis.chineseCharCount,
    englishWordCount: analysis.englishWordCount,
    episodeCount: partRecords.length,
    episodeTitles: partRecords
      .filter((part) => part.sourceMarker || part.title)
      .map((part) => ({
        episode: part.partNumber,
        label: part.sourceMarker || part.displayName,
        title: part.title,
      })),
  };
  if (sourceUploadPath) sourceArtifact.sourceUploadPath = sourceUploadPath;

  nextArtifacts.push(sourceArtifact);
  for (const part of partRecords) {
    nextArtifacts.push({
      id: `script_part:${part.episode}`,
      type: "script_part",
      name: part.displayName,
      episode: part.episode,
      partNumber: part.partNumber,
      path: part.path,
      sourcePath,
      sourceScriptId: sourceId,
      size: part.size,
      sourceMarker: part.sourceMarker,
      title: part.title,
      unitCount: part.unitCount,
      isOverLimit: part.isOverLimit,
      importedAt,
    });
  }

  const artifactTypes = ensureArtifactTypes(index.artifactTypes);
  writeFileSync(
    artifactPath,
    `${JSON.stringify(
      {
        schemaVersion: index.schemaVersion ?? 1,
        projectType: index.projectType ?? "drama-gen",
        ...index,
        artifacts: nextArtifacts,
        relationships: Array.isArray(index.relationships)
          ? index.relationships
          : [],
        artifactTypes,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

function readArtifactIndex(artifactPath) {
  if (!existsSync(artifactPath)) {
    return {
      schemaVersion: 1,
      projectType: "drama-gen",
      artifacts: [],
      relationships: [],
      artifactTypes: [],
    };
  }
  return JSON.parse(readFileSync(artifactPath, "utf8"));
}

function ensureArtifactTypes(types) {
  const next = Array.isArray(types) ? [...types] : [];
  for (const type of ["source_script", "script_part"]) {
    if (!next.includes(type)) next.push(type);
  }
  return next;
}

function sourceUploadPath(projectRoot, sourceFile) {
  if (!sourceFile) return "";
  const relativePath = toRelativeProjectPath(projectRoot, sourceFile);
  return relativePath.startsWith(".shotfun/uploads/") ? relativePath : "";
}

function safeFileName(name) {
  const value = String(name || "原剧本.txt")
    .replace(/[\/\\:*?"<>|\u0000-\u001F]/g, "_")
    .trim();
  return value || "原剧本.txt";
}

function uniqueSourcePath(sourceDir, sourceName) {
  const parsed = path.parse(sourceName);
  let candidate = path.join(sourceDir, sourceName);
  let suffix = 2;
  while (existsSync(candidate)) {
    candidate = path.join(sourceDir, `${parsed.name}-${suffix}${parsed.ext}`);
    suffix += 1;
  }
  return candidate;
}

function toRelativeProjectPath(projectRoot, absolutePath) {
  return path
    .relative(projectRoot, path.resolve(absolutePath))
    .replace(/\\/g, "/");
}

function nextScriptPartNumber(projectRoot) {
  const numbers = [
    ...scriptPartNumbersFromDir(path.join(projectRoot, SCRIPT_DIR)),
    ...legacyScriptPartNumbersFromDir(
      path.join(projectRoot, LEGACY_SCRIPT_DIR),
    ),
    ...scriptPartNumbersFromArtifactIndex(projectRoot),
  ];
  const maxPart = numbers.length > 0 ? Math.max(...numbers) : 0;
  return maxPart + 1;
}

function scriptPartNumbersFromDir(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => episodeNumberFromScriptPartFileName(entry.name))
    .filter((part) => part > 0);
}

function legacyScriptPartNumbersFromDir(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const match = /(?:^|[_\-\s])part0*(\d+)\.(?:md|txt)$/i.exec(entry.name);
      return match?.[1] ? Number.parseInt(match[1], 10) : 0;
    })
    .filter((part) => part > 0);
}

function scriptPartNumbersFromArtifactIndex(projectRoot) {
  const artifactPath = path.join(projectRoot, ARTIFACT_INDEX_PATH);
  if (!existsSync(artifactPath)) return [];
  const index = readArtifactIndex(artifactPath);
  const artifacts = Array.isArray(index.artifacts) ? index.artifacts : [];
  return artifacts
    .filter((artifact) => artifact?.type === "script_part")
    .map((artifact) =>
      positiveInteger(
        artifact.partNumber ??
          String(artifact.episode ?? "").replace(/^EP/i, ""),
        0,
      ),
    )
    .filter((part) => part > 0);
}

function episodeNumberFromScriptPartFileName(name) {
  const epOnly = /^EP0*(\d+)\.txt$/i.exec(name);
  if (epOnly?.[1]) return Number.parseInt(epOnly[1], 10);
  const epPart = /^EP0*(\d+)_part0*(\d+)\.txt$/i.exec(name);
  if (epPart?.[1]) return Number.parseInt(epPart[1], 10);
  const legacyPart = /(?:^|[_\-\s])part0*(\d+)\.(?:md|txt)$/i.exec(name);
  return legacyPart?.[1] ? Number.parseInt(legacyPart[1], 10) : 0;
}

function episodeCode(number) {
  return `EP${pad2(number)}`;
}

function episodeDisplayName(number) {
  return `EP${pad2(number)}`;
}

function pad2(number) {
  return String(number).padStart(2, "0");
}

function pad3(number) {
  return String(number).padStart(3, "0");
}
