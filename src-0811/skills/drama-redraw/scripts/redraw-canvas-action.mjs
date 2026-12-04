#!/usr/bin/env node
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

import { validateAssetConfirmationProject } from "./validate-asset-confirmation.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const CONFIRMATION_FILES = {
  assetJson: "转绘方案/全剧/asset_confirmation.json",
  characterJson: "转绘方案/全剧/character_confirmation.json",
  registryJson: "转绘方案/全剧/series_character_registry.json",
  contractJson: "转绘方案/全剧/target_localization_contract.json",
  assetMarkdown: "转绘方案/全剧/资产确认表.md",
  characterMarkdown: "转绘方案/全剧/角色确认表.md",
};
const CONFIRMATION_FILE_LIST = Object.values(CONFIRMATION_FILES);
const CHARACTER_ASSET_DIR = "结果/资产/角色";
const IMAGE_EXTENSIONS = new Set([
  ".avif",
  ".bmp",
  ".gif",
  ".jpeg",
  ".jpg",
  ".png",
  ".webp",
]);
const MARKDOWN_COLUMNS = [
  "资产类型",
  "原片名称",
  "原片定位",
  "目标名称",
  "目标说明",
];
const TARGET_NAME_KEYS = new Set([
  "targetName",
  "targetLocalizedName",
  "localizedName",
  "target_name",
  "target_localized_name",
  "localized_name",
  "目标名称",
]);
const SOURCE_NAME_KEYS = new Set([
  "sourceName",
  "sourceNameOrLabel",
  "source_name",
  "source_name_or_label",
  "originalName",
  "original_name",
  "原片名称",
]);
const CHARACTER_ID_KEYS = new Set(["assetId", "characterId", "id"]);
const PATH_KEYS = new Set([
  "assetPath",
  "canonicalAssetPath",
  "imagePath",
  "mainImagePath",
  "referenceImagePath",
  "uploadedReferencePath",
  "threeViewGenerationReferencePath",
  "localPath",
  "path",
  "filePath",
  "mediaPath",
]);
const PROMPT_KEYS = [
  "main_image_prompt",
  "mainImagePrompt",
  "portrait_prompt",
  "portraitPrompt",
  "image_prompt",
  "imagePrompt",
  "image_generation_prompt",
  "imageGenerationPrompt",
  "promptText",
  "prompt_text",
  "prompt",
  "生成提示词",
  "提示词",
  "visual_prompt",
  "visualPrompt",
  "text",
];

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

async function main() {
  const startedAt = new Date().toISOString();
  const { action, payload, projectRoot } = readInvocation();
  const ctx = createActionContext(projectRoot, action);
  let result;

  try {
    if (action === "rename-character") {
      await renameCharacter(ctx, payload);
    } else if (action === "replace-character-image") {
      await replaceCharacterImage(ctx, payload);
    } else if (action === "regenerate-character-image") {
      await regenerateCharacterImage(ctx, payload);
    } else if (action === "set-character-fixed-voice") {
      await setCharacterFixedVoice(ctx, payload);
    } else {
      throw new Error(`Unsupported redraw canvas action: ${action}`);
    }

    const validation = validateAssetConfirmationProject(ctx.projectRoot);
    if (!validation.ok) {
      throw validationError(validation);
    }

    result = {
      ok: true,
      action,
      changedFiles: [...ctx.changedFiles].sort(),
      assetPaths: [...ctx.assetPaths].sort(),
      messageForAi: actionMessageForAi(action, payload),
      errors: [],
      startedAt,
      completedAt: new Date().toISOString(),
    };
  } catch (error) {
    ctx.rollback();
    result = {
      ok: false,
      action,
      changedFiles: [],
      assetPaths: [],
      messageForAi: null,
      errors: errorToMessages(error),
      startedAt,
      completedAt: new Date().toISOString(),
    };
    process.exitCode = 1;
  }

  console.log(JSON.stringify(result, null, 2));
}

function readInvocation() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] || process.cwd());
  let input = {};
  if (args["input-json"]) {
    input = JSON.parse(readFileSync(path.resolve(args["input-json"]), "utf8"));
  }
  const action = String(args.action || input.action || "").trim();
  const payload = isRecord(input.payload) ? input.payload : {};
  if (!action) throw new Error("Missing redraw canvas action.");
  if (!existsSync(projectRoot) || !statSync(projectRoot).isDirectory()) {
    throw new Error(`Project root does not exist: ${projectRoot}`);
  }
  return { action, payload, projectRoot };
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

function createActionContext(projectRoot, action) {
  const root = path.resolve(projectRoot);
  const snapshots = new Map();
  const changedFiles = new Set();
  const assetPaths = new Set();

  function resolveProjectPath(relativePath) {
    const normalized = normalizeProjectRelativePath(relativePath);
    const absolutePath = path.resolve(root, normalized);
    if (absolutePath !== root && !absolutePath.startsWith(`${root}${path.sep}`)) {
      throw new Error(`Path escapes project root: ${relativePath}`);
    }
    return absolutePath;
  }

  function snapshot(absolutePath) {
    const resolved = path.resolve(absolutePath);
    if (snapshots.has(resolved)) return;
    snapshots.set(resolved, existsSync(resolved) ? readFileSync(resolved) : null);
  }

  function recordChanged(absolutePath) {
    const relative = projectRelativePath(root, absolutePath);
    if (relative) changedFiles.add(relative);
  }

  function writeText(relativePath, content) {
    const absolutePath = resolveProjectPath(relativePath);
    snapshot(absolutePath);
    mkdirSync(path.dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, content, "utf8");
    recordChanged(absolutePath);
  }

  function writeJson(relativePath, value) {
    writeText(relativePath, `${JSON.stringify(value, null, 2)}\n`);
  }

  function copyIntoProject(sourcePath, destRelativePath) {
    const source = path.resolve(String(sourcePath || ""));
    if (!existsSync(source) || !statSync(source).isFile()) {
      throw new Error(`Selected image does not exist: ${sourcePath}`);
    }
    const destination = resolveProjectPath(destRelativePath);
    snapshot(destination);
    mkdirSync(path.dirname(destination), { recursive: true });
    if (path.resolve(source) !== path.resolve(destination)) {
      copyFileSync(source, destination);
    }
    recordChanged(destination);
    assetPaths.add(projectRelativePath(root, destination));
    return projectRelativePath(root, destination);
  }

  function renameProjectFile(oldRelativePath, newRelativePath) {
    const oldPath = resolveProjectPath(oldRelativePath);
    if (!existsSync(oldPath)) return "";
    const newPath = resolveProjectPath(newRelativePath);
    if (path.resolve(oldPath) === path.resolve(newPath)) return projectRelativePath(root, oldPath);
    snapshot(oldPath);
    snapshot(newPath);
    mkdirSync(path.dirname(newPath), { recursive: true });
    renameSync(oldPath, newPath);
    recordChanged(oldPath);
    recordChanged(newPath);
    assetPaths.add(projectRelativePath(root, newPath));
    return projectRelativePath(root, newPath);
  }

  function rollback() {
    for (const [absolutePath, content] of [...snapshots.entries()].reverse()) {
      try {
        if (content === null) {
          if (existsSync(absolutePath)) {
            rmSync(absolutePath, { force: true, recursive: false });
          }
          continue;
        }
        mkdirSync(path.dirname(absolutePath), { recursive: true });
        writeFileSync(absolutePath, content);
      } catch (rollbackError) {
        console.error(
          JSON.stringify({
            ok: false,
            action,
            rollbackPath: absolutePath,
            rollbackError: rollbackError.message,
          }),
        );
      }
    }
  }

  return {
    action,
    assetPaths,
    changedFiles,
    copyIntoProject,
    projectRoot: root,
    renameProjectFile,
    resolveProjectPath,
    rollback,
    writeJson,
    writeText,
  };
}

async function renameCharacter(ctx, payload) {
  const identity = characterIdentity(payload);
  const newTargetName = stringValue(payload.newTargetName).trim();
  if (!newTargetName) throw new Error("Missing newTargetName for rename-character.");

  const oldTargetName = identity.targetName || identity.sourceName;
  let renamedPath = null;
  if (identity.currentAssetPath && oldTargetName) {
    renamedPath = maybeRenameCharacterImage(ctx, {
      currentAssetPath: identity.currentAssetPath,
      oldTargetName,
      newTargetName,
    });
  }
  const replacements = renamedPath
    ? pathReplacements(identity.currentAssetPath, renamedPath, ctx.projectRoot)
    : [];

  for (const relativePath of [
    CONFIRMATION_FILES.assetJson,
    CONFIRMATION_FILES.characterJson,
    CONFIRMATION_FILES.registryJson,
    CONFIRMATION_FILES.contractJson,
  ]) {
    updateJsonFile(ctx, relativePath, (value) => {
      let changed = false;
      const next = walkJson(value, (record) => {
        if (!matchesCharacterRecord(record, identity)) return record;
        const before = JSON.stringify(record);
        renameCharacterRecord(record, oldTargetName, newTargetName);
        replaceRecordStrings(record, replacements);
        return JSON.stringify(record) === before ? record : markChanged(record);
      });
      changed = next.changed;
      if (replacements.length) {
        const replaced = replaceJsonStrings(next.value, replacements);
        changed = changed || replaced.changed;
        return { changed, value: replaced.value };
      }
      return { changed, value: next.value };
    });
  }

  for (const relativePath of [
    CONFIRMATION_FILES.assetMarkdown,
    CONFIRMATION_FILES.characterMarkdown,
  ]) {
    updateTextFile(ctx, relativePath, (content) => {
      let next = updateMarkdownTargetName(content, {
        newTargetName,
        oldTargetName,
        sourceName: identity.sourceName,
      });
      for (const [from, to] of replacements) {
        next = next.split(from).join(to);
      }
      return next;
    });
  }
}

async function replaceCharacterImage(ctx, payload) {
  const selectedPath = stringValue(payload.selectedPath);
  if (!isImageFilePath(selectedPath)) {
    throw new Error(`Selected file is not a supported image: ${selectedPath}`);
  }
  const identity = characterIdentity(payload);
  const destRel = destinationCharacterImagePath(ctx, {
    currentAssetPath: identity.currentAssetPath,
    sourcePath: selectedPath,
    targetName: identity.targetName || identity.sourceName || "character",
  });
  const copiedRel = ctx.copyIntoProject(selectedPath, destRel);
  updateCharacterImageReferences(ctx, identity, copiedRel);
}

async function regenerateCharacterImage(ctx, payload) {
  const identity = characterIdentity(payload);
  const prompt = stringValue(payload.prompt).trim() || findPromptForCharacter(ctx.projectRoot, identity);
  if (!prompt) {
    throw new Error("No image prompt found for this character. Please edit/save a prompt before regenerating.");
  }

  const generatedOverridePath = stringValue(payload.generatedImagePath);
  let generatedPath = generatedOverridePath;
  if (!generatedPath) {
    const engineDir = process.env.XIAOFAN_ENGINE_DIR || process.env.SHOTFUN_ENGINE_DIR || path.resolve(SCRIPT_DIR, "../../../engine");
    const nodeExe = process.env.XIAOFAN_NODE_EXE || process.env.SHOTFUN_NODE_EXE || process.execPath;
    const ratio = stringValue(payload.aspectRatio) || "1:1";
    const size = ratio === "16:9" ? "2560x1440" : ratio === "9:16" ? "1440x2560" : "1024x1024";
    const tempDir = path.join(ctx.projectRoot, ".xiaofan", "tmp", "canvas-regenerate");
    mkdirSync(tempDir, { recursive: true });
    generatedPath = path.join(tempDir, `character-${Date.now()}.png`);
    const result = spawnSync(nodeExe, [
      path.join(engineDir, "gen-image.mjs"),
      "--prompt", prompt,
      "--out", generatedPath,
      "--model", process.env.XIAOFAN_IMAGE_MODEL || process.env.SHOTFUN_IMAGE_MODEL || stringValue(payload.model) || "CX-gpt-image-2",
      "--size", size,
      "--state-dir", ctx.projectRoot,
      "--artifact-type", "image",
      "--artifact-kind", "character",
    ], { cwd: ctx.projectRoot, env: process.env, encoding: "utf8", windowsHide: true });
    if (result.status !== 0) throw new Error(`媒措Moving图片生成失败: ${String(result.stderr || result.stdout || "unknown").slice(-500)}`);
  }
  if (!generatedPath || !existsSync(generatedPath)) {
    throw new Error("Image regeneration completed but no local image file was downloaded.");
  }

  const destRel = destinationCharacterImagePath(ctx, {
    currentAssetPath: identity.currentAssetPath,
    sourcePath: generatedPath,
    targetName: identity.targetName || identity.sourceName || "character",
  });
  const copiedRel = ctx.copyIntoProject(generatedPath, destRel);
  updateCharacterImageReferences(ctx, identity, copiedRel);
}

async function setCharacterFixedVoice(ctx, payload) {
  const identity = characterIdentity(payload);
  const fixedVoiceRequired = booleanValueOrNull(payload.fixedVoiceRequired);
  if (fixedVoiceRequired === null) {
    throw new Error("Missing fixedVoiceRequired for set-character-fixed-voice.");
  }

  for (const relativePath of [
    CONFIRMATION_FILES.assetJson,
    CONFIRMATION_FILES.characterJson,
    CONFIRMATION_FILES.registryJson,
    CONFIRMATION_FILES.contractJson,
  ]) {
    updateJsonFile(ctx, relativePath, (value) => {
      const next = walkJson(value, (record) => {
        if (!matchesCharacterRecord(record, identity)) return record;
        if (record.fixedVoiceRequired === fixedVoiceRequired) return record;
        record.fixedVoiceRequired = fixedVoiceRequired;
        return markChanged(record);
      });
      return { changed: next.changed, value: next.value };
    });
  }
}

function updateCharacterImageReferences(ctx, identity, newImageRel) {
  const replacements = identity.currentAssetPath
    ? pathReplacements(identity.currentAssetPath, newImageRel, ctx.projectRoot)
    : [];

  for (const relativePath of [
    CONFIRMATION_FILES.assetJson,
    CONFIRMATION_FILES.characterJson,
    CONFIRMATION_FILES.registryJson,
    CONFIRMATION_FILES.contractJson,
  ]) {
    updateJsonFile(ctx, relativePath, (value) => {
      let changed = false;
      const next = walkJson(value, (record) => {
        if (!matchesCharacterRecord(record, identity)) return record;
        const before = JSON.stringify(record);
        applyCharacterImagePath(record, newImageRel);
        replaceRecordStrings(record, replacements);
        return JSON.stringify(record) === before ? record : markChanged(record);
      });
      changed = next.changed;
      if (replacements.length) {
        const replaced = replaceJsonStrings(next.value, replacements);
        changed = changed || replaced.changed;
        return { changed, value: replaced.value };
      }
      return { changed, value: next.value };
    });
  }
}

function updateJsonFile(ctx, relativePath, updater) {
  const absolutePath = ctx.resolveProjectPath(relativePath);
  if (!existsSync(absolutePath)) return;
  const value = JSON.parse(readFileSync(absolutePath, "utf8"));
  const result = updater(value);
  if (result?.changed) ctx.writeJson(relativePath, result.value);
}

function updateTextFile(ctx, relativePath, updater) {
  const absolutePath = ctx.resolveProjectPath(relativePath);
  if (!existsSync(absolutePath)) return;
  const content = readFileSync(absolutePath, "utf8");
  const next = updater(content);
  if (next !== content) ctx.writeText(relativePath, next);
}

function renameCharacterRecord(record, oldTargetName, newTargetName) {
  for (const key of Object.keys(record)) {
    if (TARGET_NAME_KEYS.has(key)) {
      if (!oldTargetName || sameName(record[key], oldTargetName)) {
        record[key] = newTargetName;
      }
    }
    if (key === "name" && sameName(record[key], oldTargetName)) {
      record[key] = newTargetName;
    }
  }
}

function applyCharacterImagePath(record, imagePath) {
  if (record.assetType === "character" || "canonicalAssetPath" in record) {
    record.canonicalAssetPath = imagePath;
  }
  if ("uploadedReferencePaths" in record || record.assetType === "character") {
    record.uploadedReferencePaths = [imagePath];
  }
  if ("uploadedReferencePath" in record || "targetLocalizedName" in record) {
    record.uploadedReferencePath = imagePath;
  }
  if ("uploadedReferenceCompliance" in record) {
    record.uploadedReferenceCompliance =
      "targetLocalizedName" in record
        ? "non_compliant_single_reference"
        : "compliant_production_asset";
  }
  if ("userDecision" in record) record.userDecision = "user_upload";
  for (const key of [
    "imagePath",
    "mainImagePath",
    "referenceImagePath",
    "assetPath",
    "localPath",
  ]) {
    if (key in record) record[key] = imagePath;
  }
}

function replaceRecordStrings(record, replacements) {
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === "string") {
      record[key] = replaceString(value, replacements);
    } else if (Array.isArray(value)) {
      record[key] = value.map((item) =>
        typeof item === "string" ? replaceString(item, replacements) : item,
      );
    }
  }
}

function walkJson(value, visitor) {
  let changed = false;
  function walk(node) {
    if (Array.isArray(node)) {
      let arrayChanged = false;
      const next = node.map((item) => {
        const walked = walk(item);
        arrayChanged = arrayChanged || walked !== item || Boolean(walked?.__changed);
        if (isRecord(walked) && walked.__changed) delete walked.__changed;
        return walked;
      });
      changed = changed || arrayChanged;
      return arrayChanged ? next : node;
    }
    if (!isRecord(node)) return node;
    const visited = visitor(node);
    if (visited !== node || visited.__changed) {
      changed = true;
      if (isRecord(visited) && visited.__changed) delete visited.__changed;
      return visited;
    }
    let objectChanged = false;
    const next = {};
    for (const [key, child] of Object.entries(node)) {
      const walked = walk(child);
      objectChanged = objectChanged || walked !== child || Boolean(walked?.__changed);
      if (isRecord(walked) && walked.__changed) delete walked.__changed;
      next[key] = walked;
    }
    changed = changed || objectChanged;
    return objectChanged ? next : node;
  }
  const walked = walk(value);
  return { changed, value: walked };
}

function replaceJsonStrings(value, replacements) {
  let changed = false;
  function walk(node) {
    if (typeof node === "string") {
      const next = replaceString(node, replacements);
      changed = changed || next !== node;
      return next;
    }
    if (Array.isArray(node)) return node.map(walk);
    if (!isRecord(node)) return node;
    const next = {};
    for (const [key, child] of Object.entries(node)) next[key] = walk(child);
    return next;
  }
  return { changed, value: walk(value) };
}

function markChanged(record) {
  record.__changed = true;
  return record;
}

function matchesCharacterRecord(record, identity) {
  if (!isRecord(record)) return false;
  const assetId = normalizeName(identity.assetId);
  const sourceName = normalizeName(identity.sourceName);
  const targetName = normalizeName(identity.targetName);
  const currentAssetPath = normalizePath(identity.currentAssetPath);

  for (const [key, value] of Object.entries(record)) {
    if (CHARACTER_ID_KEYS.has(key) && assetId && normalizeName(value) === assetId) return true;
    if (SOURCE_NAME_KEYS.has(key) && sourceName && normalizeName(value) === sourceName) return true;
    if ((TARGET_NAME_KEYS.has(key) || key === "name") && targetName && normalizeName(value) === targetName) {
      return true;
    }
    if (PATH_KEYS.has(key) && currentAssetPath && normalizePath(value) === currentAssetPath) return true;
  }
  return false;
}

function characterIdentity(payload) {
  return {
    assetId: stringValue(payload.assetId || payload.characterId || payload.id),
    currentAssetPath: stringValue(payload.currentAssetPath || payload.assetPath),
    sourceName: stringValue(payload.sourceName || payload.sourceNameOrLabel),
    targetName: stringValue(
      payload.targetName ||
        payload.targetLocalizedName ||
        payload.localizedName ||
        payload.currentTargetName,
    ),
  };
}

function maybeRenameCharacterImage(ctx, { currentAssetPath, oldTargetName, newTargetName }) {
  const currentRel = projectRelativeInput(currentAssetPath, ctx.projectRoot);
  if (!currentRel) return null;
  const absolutePath = ctx.resolveProjectPath(currentRel);
  if (!existsSync(absolutePath) || !statSync(absolutePath).isFile()) return null;

  const basename = path.basename(currentRel);
  const ext = path.extname(basename);
  const stem = basename.slice(0, basename.length - ext.length);
  const variants = nameVariants(oldTargetName);
  const matchedVariant = variants.find((variant) => stem.includes(variant));
  if (!matchedVariant) return null;

  const nextStem = stem.split(matchedVariant).join(safeFileStem(newTargetName));
  const directory = path.dirname(currentRel);
  const nextRel = uniqueProjectRelativePath(
    ctx.projectRoot,
    normalizeProjectRelativePath(path.join(directory, `${nextStem}${ext}`)),
  );
  return ctx.renameProjectFile(currentRel, nextRel);
}

function destinationCharacterImagePath(ctx, { currentAssetPath, sourcePath, targetName }) {
  const ext = imageExtension(sourcePath);
  const currentRel = projectRelativeInput(currentAssetPath, ctx.projectRoot);
  if (currentRel && normalizePath(currentRel).startsWith(`${CHARACTER_ASSET_DIR}/`)) {
    return currentRel;
  }
  return uniqueProjectRelativePath(
    ctx.projectRoot,
    `${CHARACTER_ASSET_DIR}/${safeFileStem(targetName)}${ext}`,
  );
}

function uniqueProjectRelativePath(projectRoot, relativePath) {
  const normalized = normalizeProjectRelativePath(relativePath);
  const absolutePath = path.resolve(projectRoot, normalized);
  if (!existsSync(absolutePath)) return normalized;
  const ext = path.extname(normalized);
  const stem = normalized.slice(0, normalized.length - ext.length);
  for (let index = 1; index < 1000; index += 1) {
    const candidate = `${stem}_${index}${ext}`;
    if (!existsSync(path.resolve(projectRoot, candidate))) return candidate;
  }
  throw new Error(`Unable to create unique asset path for ${relativePath}`);
}

function updateMarkdownTargetName(content, { sourceName, oldTargetName, newTargetName }) {
  const lines = content.split(/\r?\n/);
  let changed = false;
  for (let lineIndex = 0; lineIndex < lines.length - 1; lineIndex += 1) {
    const headers = markdownCells(lines[lineIndex]);
    if (!sameStringArray(headers, MARKDOWN_COLUMNS)) continue;
    let rowIndex = lineIndex + 2;
    while (rowIndex < lines.length && lines[rowIndex].trim().startsWith("|")) {
      const cells = markdownCells(lines[rowIndex]);
      if (cells.length >= MARKDOWN_COLUMNS.length) {
        const row = Object.fromEntries(MARKDOWN_COLUMNS.map((column, index) => [column, cells[index] ?? ""]));
        const isCharacter = normalizeAssetType(row["资产类型"]) === "character";
        const matches =
          isCharacter &&
          ((sourceName && sameName(row["原片名称"], sourceName)) ||
            (oldTargetName && sameName(row["目标名称"], oldTargetName)));
        if (matches && row["目标名称"] !== newTargetName) {
          cells[3] = newTargetName;
          lines[rowIndex] = `| ${cells.join(" | ")} |`;
          changed = true;
        }
      }
      rowIndex += 1;
    }
    lineIndex = rowIndex;
  }
  return changed ? lines.join("\n") : content;
}

function markdownCells(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) return [];
  return trimmed
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function findPromptForCharacter(projectRoot, identity) {
  for (const relativePath of [
    CONFIRMATION_FILES.registryJson,
    CONFIRMATION_FILES.characterJson,
    CONFIRMATION_FILES.assetJson,
    CONFIRMATION_FILES.contractJson,
  ]) {
    const absolutePath = path.resolve(projectRoot, relativePath);
    if (!existsSync(absolutePath)) continue;
    const value = JSON.parse(readFileSync(absolutePath, "utf8"));
    const prompt = findPromptInJson(value, identity);
    if (prompt) return prompt;
  }
  return "";
}

function findPromptInJson(value, identity) {
  let found = "";
  function walk(node) {
    if (found || !node) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (!isRecord(node)) return;
    if (matchesCharacterRecord(node, identity)) {
      for (const key of PROMPT_KEYS) {
        const prompt = stringValue(node[key]).trim();
        if (prompt) {
          found = prompt;
          return;
        }
      }
    }
    for (const child of Object.values(node)) walk(child);
  }
  walk(value);
  return found;
}

function pathReplacements(oldPathInput, newRel, projectRoot) {
  const oldRel = projectRelativeInput(oldPathInput, projectRoot);
  const replacements = [];
  if (oldRel) replacements.push([oldRel, newRel]);
  const oldRaw = stringValue(oldPathInput);
  if (oldRaw && oldRaw !== oldRel) replacements.push([normalizePath(oldRaw), newRel]);
  return replacements;
}

function projectRelativeInput(input, projectRoot) {
  const value = stringValue(input).trim();
  if (!value) return "";
  const normalized = normalizePath(value);
  if (path.isAbsolute(value)) {
    const absolutePath = path.resolve(value);
    const root = path.resolve(projectRoot);
    if (absolutePath === root || absolutePath.startsWith(`${root}${path.sep}`)) {
      return normalizePath(path.relative(root, absolutePath));
    }
    return "";
  }
  if (normalized.startsWith("../") || normalized.includes("/../")) return "";
  return normalized.replace(/^\/+/, "");
}

function normalizeProjectRelativePath(value) {
  const normalized = normalizePath(value)
    .replace(/^\/+/, "")
    .split("/")
    .filter((part) => part && part !== ".")
    .join("/");
  if (!normalized || normalized === ".") return "";
  if (normalized.startsWith("../") || normalized.includes("/../")) {
    throw new Error(`Invalid project relative path: ${value}`);
  }
  return normalized;
}

function projectRelativePath(root, absolutePath) {
  const relative = path.relative(root, path.resolve(absolutePath));
  if (!relative || relative.startsWith("..")) return "";
  return normalizePath(relative);
}

function imageExtension(filePath) {
  const ext = path.extname(String(filePath || "")).toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return ext;
  return ".png";
}

function isImageFilePath(filePath) {
  const value = stringValue(filePath);
  return Boolean(value) && IMAGE_EXTENSIONS.has(path.extname(value).toLowerCase());
}

function safeFileStem(value) {
  const source = stringValue(value).normalize("NFKC").trim() || "character";
  const safe = source
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return safe || "character";
}

function nameVariants(value) {
  const safe = safeFileStem(value);
  return [
    stringValue(value),
    safe,
    safe.replaceAll("_", "-"),
    safe.replaceAll("_", ""),
  ].filter(Boolean);
}

function normalizeName(value) {
  return stringValue(value).normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function sameName(left, right) {
  return Boolean(normalizeName(left) && normalizeName(left) === normalizeName(right));
}

function normalizePath(value) {
  return stringValue(value).trim().replaceAll("\\", "/");
}

function normalizeAssetType(value) {
  const normalized = normalizeName(value);
  if (normalized === "角色" || normalized === "character" || normalized === "characters") return "character";
  if (normalized === "场景" || normalized === "scene" || normalized === "scenes") return "scene";
  if (normalized === "道具" || normalized === "prop" || normalized === "props") return "prop";
  return normalized;
}

function replaceString(value, replacements) {
  let next = value;
  for (const [from, to] of replacements) {
    if (!from || from === to) continue;
    next = next.split(from).join(to);
  }
  return next;
}

function validationError(validation) {
  const messages = validation.errors?.length
    ? validation.errors.map((entry) => {
        if (typeof entry === "string") return entry;
        const location = [entry.file, entry.line].filter(Boolean).join(":");
        return `${location ? `${location} ` : ""}${entry.error || JSON.stringify(entry)}`;
      })
    : ["asset confirmation validation failed"];
  const error = new Error(`Asset confirmation validation failed:\n${messages.join("\n")}`);
  error.details = validation;
  return error;
}

function errorToMessages(error) {
  if (!error) return ["Unknown redraw canvas action error."];
  const messages = [error.message || String(error)];
  if (error.details?.errors?.length) {
    messages.push(
      ...error.details.errors.map((entry) =>
        typeof entry === "string"
          ? entry
          : `${[entry.file, entry.line].filter(Boolean).join(":")} ${entry.error || JSON.stringify(entry)}`.trim(),
      ),
    );
  }
  return [...new Set(messages)].filter(Boolean);
}

function actionMessageForAi(action, payload) {
  if (action === "rename-character") {
    return `我已完成修改转绘角色名动作，已同步项目文件，请知悉，不需要执行任何操作。`;
  }
  if (action === "replace-character-image") {
    return `我已完成替换转绘角色图片动作，已同步项目文件，请知悉，不需要执行任何操作。`;
  }
  if (action === "regenerate-character-image") {
    return `我已完成重新生成转绘角色图片动作，已同步项目文件，请知悉，不需要执行任何操作。`;
  }
  if (action === "set-character-fixed-voice") {
    const required = booleanValueOrNull(payload?.fixedVoiceRequired);
    return `我已完成${required ? "设为固定音色" : "设为不固定音色"}动作，已同步项目文件，请知悉，不需要执行任何操作。`;
  }
  const label = stringValue(payload?.label) || action;
  return `我已完成 ${label} 动作，已同步项目文件，请知悉，不需要执行任何操作。`;
}

function projectCodeFromRoot(projectRoot) {
  return path.basename(projectRoot).replace(/[^\p{L}\p{N}_-]+/gu, "-") || "redraw-project";
}

function pathToFileUrl(absolutePath) {
  const resolved = path.resolve(absolutePath);
  const pathname = resolved.split(path.sep).map(encodeURIComponent).join("/");
  return `file://${resolved.startsWith(path.sep) ? "" : "/"}${pathname}`;
}

function sameStringArray(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function stringValue(value) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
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

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
