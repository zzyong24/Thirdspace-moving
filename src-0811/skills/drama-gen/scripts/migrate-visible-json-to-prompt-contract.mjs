#!/usr/bin/env node
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { validatePromptJsonContractForFile } from "./validate-prompt-json-contracts.mjs";

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(requiredArg(args, "project-root"));
  const episode = Number.parseInt(args.episode ?? "1", 10);
  const result = migrateVisibleJsonToPromptContract(projectRoot, episode);
  console.log(JSON.stringify(result, null, 2));
}

export function migrateVisibleJsonToPromptContract(projectRoot, episode = 1) {
  const timestamp = compactTimestamp(new Date());
  const backupDir = `.shotfun/runs/prompt_contract_migration/${timestamp}`;
  const changed = [];
  const compatibility = {
    schemaVersion: 1,
    migratedAt: new Date().toISOString(),
    note: "Visible JSON files were migrated to the prompt TXT output contracts. Legacy ids, asset paths, and adapter fields are preserved here for compatibility.",
    assets: {},
    files: [],
  };

  migrateFile({
    projectRoot,
    relativePath: "资产/角色/角色定义.json",
    backupDir,
    changed,
    compatibility,
    transform: migrateCharacters,
  });
  migrateFile({
    projectRoot,
    relativePath: "资产/场景/场景定义.json",
    backupDir,
    changed,
    compatibility,
    transform: migrateScenes,
  });
  migrateFile({
    projectRoot,
    relativePath: "资产/道具/道具定义.json",
    backupDir,
    changed,
    compatibility,
    transform: migrateProps,
  });
  migrateFile({
    projectRoot,
    relativePath: `资产/换装/EP${pad2(episode)}_换装.json`,
    backupDir,
    changed,
    compatibility,
    transform: migrateWardrobe,
  });

  const legacyGroupingPath = `视频片段/分组方案/video_group_part${pad2(episode)}.json`;
  const visibleGroupingPath = `视频片段/分组方案/EP${pad2(episode)} 视频分组方案.json`;
  const legacySpacedVisibleGroupingPath = `视频片段/分组方案/EP ${pad2(episode)} 视频分组方案.json`;
  const visibleVideoPromptPath = `视频片段/视频提示词/EP${pad2(episode)} 视频提示词.json`;
  const legacySpacedVisibleVideoPromptPath = `视频片段/视频提示词/EP ${pad2(episode)} 视频提示词.json`;
  const visibleConfirmationPath = "视频片段/分组方案/分组确认记录.json";
  const legacyVisibleConfirmationPath =
    "视频片段/分组方案/video_group_confirmation.json";
  if (
    existsSync(path.join(projectRoot, legacySpacedVisibleGroupingPath)) &&
    !existsSync(path.join(projectRoot, visibleGroupingPath))
  ) {
    copyVisibleFile({
      projectRoot,
      from: legacySpacedVisibleGroupingPath,
      to: visibleGroupingPath,
      backupDir,
      changed,
      compatibility,
    });
  }
  if (
    existsSync(path.join(projectRoot, legacyGroupingPath)) &&
    !existsSync(path.join(projectRoot, visibleGroupingPath)) &&
    !existsSync(path.join(projectRoot, legacySpacedVisibleGroupingPath))
  ) {
    copyVisibleFile({
      projectRoot,
      from: legacyGroupingPath,
      to: visibleGroupingPath,
      backupDir,
      changed,
      compatibility,
    });
  }
  if (
    existsSync(path.join(projectRoot, legacySpacedVisibleVideoPromptPath)) &&
    !existsSync(path.join(projectRoot, visibleVideoPromptPath))
  ) {
    copyVisibleFile({
      projectRoot,
      from: legacySpacedVisibleVideoPromptPath,
      to: visibleVideoPromptPath,
      backupDir,
      changed,
      compatibility,
    });
  }
  if (
    existsSync(path.join(projectRoot, legacyVisibleConfirmationPath)) &&
    !existsSync(path.join(projectRoot, visibleConfirmationPath))
  ) {
    copyVisibleFile({
      projectRoot,
      from: legacyVisibleConfirmationPath,
      to: visibleConfirmationPath,
      backupDir,
      changed,
      compatibility,
    });
  }
  retireLegacyVisibleFile({
    projectRoot,
    relativePath: legacySpacedVisibleGroupingPath,
    backupDir,
    changed,
    compatibility,
  });
  retireLegacyVisibleFile({
    projectRoot,
    relativePath: legacySpacedVisibleVideoPromptPath,
    backupDir,
    changed,
    compatibility,
  });
  retireLegacyVisibleFile({
    projectRoot,
    relativePath: legacyVisibleConfirmationPath,
    backupDir,
    changed,
    compatibility,
  });
  retireLegacyVisibleFile({
    projectRoot,
    relativePath: legacyGroupingPath,
    backupDir,
    changed,
    compatibility,
  });
  retireLegacyVisibleFile({
    projectRoot,
    relativePath: `视频片段/视频提示词/video_group_prompt_part${pad2(episode)}.json`,
    backupDir,
    changed,
    compatibility,
  });

  if (changed.length > 0) {
    writeJson(
      projectRoot,
      `${backupDir}/compatibility-index.json`,
      compatibility,
    );
    appendAgentContext(
      projectRoot,
      `\n- ${new Date().toISOString().slice(0, 10)}：已将用户可见 JSON 迁移为 prompt TXT 契约结构。旧 wrapper JSON 已备份到 \`${backupDir}\`；新分组命名使用 \`EP${pad2(episode)} 视频分组方案.json\` / \`EP${pad2(episode)} 视频提示词.json\`。\n`,
    );
  }

  return {
    changed,
    backupDir,
    compatibilityPath: changed.length
      ? `${backupDir}/compatibility-index.json`
      : "",
  };
}

function migrateFile({
  projectRoot,
  relativePath,
  backupDir,
  changed,
  compatibility,
  transform,
}) {
  const absolutePath = path.join(projectRoot, relativePath);
  if (!existsSync(absolutePath)) return;
  const original = readJson(absolutePath);
  const migrated = transform(original, compatibility, relativePath);
  if (!migrated || JSON.stringify(original) === JSON.stringify(migrated))
    return;
  assertPromptContract(relativePath, migrated);
  backupFile(projectRoot, relativePath, backupDir);
  writeJson(projectRoot, relativePath, migrated);
  changed.push(relativePath);
  compatibility.files.push({
    path: relativePath,
    backupPath: `${backupDir}/${safeBackupName(relativePath)}`,
  });
}

function assertPromptContract(relativePath, payload) {
  const result = validatePromptJsonContractForFile(relativePath, payload);
  if (!result.checked || result.errors.length === 0) return;
  const preview = result.errors.slice(0, 8).join("; ");
  throw new Error(
    `Migrated ${relativePath} does not satisfy the prompt JSON contract: ${preview}`,
  );
}

function copyVisibleFile({
  projectRoot,
  from,
  to,
  backupDir,
  changed,
  compatibility,
}) {
  const fromAbs = path.join(projectRoot, from);
  backupFile(projectRoot, from, backupDir);
  const toAbs = path.join(projectRoot, to);
  mkdirSync(path.dirname(toAbs), { recursive: true });
  copyFileSync(fromAbs, toAbs);
  changed.push(to);
  compatibility.files.push({
    path: from,
    backupPath: `${backupDir}/${safeBackupName(from)}`,
    migratedPath: to,
  });
}

function retireLegacyVisibleFile({
  projectRoot,
  relativePath,
  backupDir,
  changed,
  compatibility,
}) {
  const absolutePath = path.join(projectRoot, relativePath);
  if (!existsSync(absolutePath)) return;
  const backupPath = path.join(
    projectRoot,
    backupDir,
    safeBackupName(relativePath),
  );
  mkdirSync(path.dirname(backupPath), { recursive: true });
  copyFileSync(absolutePath, backupPath);
  unlinkSync(absolutePath);
  changed.push(`${relativePath} (retired)`);
  compatibility.files.push({
    path: relativePath,
    backupPath: `${backupDir}/${safeBackupName(relativePath)}`,
    retiredFromVisibleFolder: true,
  });
}

function migrateCharacters(payload, compatibility, relativePath) {
  if (!isObject(payload) || !Array.isArray(payload.characters)) return null;
  if (
    !("schemaVersion" in payload) &&
    !("episode" in payload) &&
    !("style" in payload)
  )
    return null;
  compatibility.assets.characters = payload.characters.map((character) => ({
    name: text(character.name),
    id: text(character.id),
    role: text(character.role),
    type: text(character.type),
    sourcePath: relativePath,
    personality: text(character.personality),
    continuityNotes: arrayValue(character.continuityNotes),
    negativePrompt: text(character.negativePrompt),
  }));
  const migrated = {
    characters: payload.characters.map((character) => ({
      name: text(character.name),
      is_human_shape:
        text(character.is_human_shape ?? character.isHumanShape) ||
        (text(character.type) === "fantasy_creature" ? "false" : "true"),
      description: text(
        character.description ??
          character.visualDescription ??
          character.appearance,
      ),
      background: text(
        character.background ?? character.personality ?? character.role,
      ),
      full_body_front: text(
        character.full_body_front ??
          character.fullBodyFront ??
          character.visualDescription ??
          character.description,
      ),
      full_body_back: text(
        character.full_body_back ??
          character.fullBodyBack ??
          character.visualDescription ??
          character.description,
      ),
      full_body_side: text(
        character.full_body_side ??
          character.fullBodySide ??
          character.visualDescription ??
          character.description,
      ),
    })),
  };
  assertMigratedCharacterPromptContent(relativePath, migrated);
  return migrated;
}

function assertMigratedCharacterPromptContent(relativePath, payload) {
  const errors = [];
  payload.characters.forEach((character, index) => {
    for (const field of [
      "description",
      "full_body_front",
      "full_body_back",
      "full_body_side",
    ]) {
      if (!text(character[field]))
        errors.push(`characters[${index}].${field} must not be empty`);
    }
  });
  if (!errors.length) return;
  throw new Error(
    `Migrated ${relativePath} does not satisfy the prompt JSON contract: ${errors.slice(0, 8).join("; ")}`,
  );
}

function migrateScenes(payload, compatibility, relativePath) {
  if (!isObject(payload) || !Array.isArray(payload.scenes)) return null;
  if (
    !("schemaVersion" in payload) &&
    !("episode" in payload) &&
    !("style" in payload)
  )
    return null;
  compatibility.assets.scenes = payload.scenes.map((scene) => ({
    name: text(scene.name),
    id: text(scene.id),
    sourcePath: relativePath,
    timeOfDay: text(scene.timeOfDay),
    lighting: text(scene.lighting),
    continuityNotes: arrayValue(scene.continuityNotes),
  }));
  return {
    scenes: payload.scenes.map((scene) => ({
      name: text(scene.name),
      type: promptSceneType(scene),
      status:
        text(scene.status) || text(scene.timeOfDay) || "剧情开始前的静态状态",
      description: text(
        scene.description ?? scene.visualDescription ?? scene.scene_description,
      ),
    })),
  };
}

function migrateProps(payload, compatibility, relativePath) {
  if (!isObject(payload)) return null;
  const records = Array.isArray(payload.prop_assets)
    ? payload.prop_assets
    : Array.isArray(payload.props) &&
        ("schemaVersion" in payload || "episode" in payload)
      ? payload.props
      : null;
  if (!records) return null;
  compatibility.assets.props = records.map((prop) => ({
    name: text(prop.name ?? prop.canonical_name),
    id: text(prop.id ?? prop.prop_id),
    type: text(prop.type ?? prop.category),
    sourcePath: relativePath,
    textContent: prop.textContent ?? null,
    continuityNotes: arrayValue(prop.continuityNotes ?? prop.appearances),
  }));
  return {
    props: records.map((prop) => ({
      name: text(prop.name ?? prop.canonical_name),
      background: promptPropBackground(prop),
      description: promptPropDescription(prop),
    })),
  };
}

function migrateWardrobe(payload, compatibility, relativePath) {
  if (isObject(payload) && Array.isArray(payload.characterWardrobe)) {
    throw new Error(
      `${relativePath} uses legacy characterWardrobe wrapper records. Regenerate wardrobe JSON from prompts/角色状态服装生成提示词.txt instead of migrating task/image manifest fields into the visible prompt output.`,
    );
  }
  if (!isObject(payload) || !Array.isArray(payload.wardrobeStates)) return null;
  compatibility.assets.wardrobe = payload.wardrobeStates.map((wardrobe) => ({
    name: text(wardrobe.name),
    id: text(wardrobe.id),
    characterId: text(wardrobe.characterId),
    sourcePath: relativePath,
    usedInShots: arrayValue(wardrobe.usedInShots),
    continuityNotes: arrayValue(wardrobe.continuityNotes),
  }));
  return {
    character_wardrobe: payload.wardrobeStates.map((wardrobe) => ({
      name: text(
        wardrobe.characterName ??
          characterNameFromId(compatibility, wardrobe.characterId) ??
          wardrobe.name,
      ),
      from_sc: arrayValue(wardrobe.usedInShots)[0] ?? "无",
      to_sc:
        arrayValue(wardrobe.usedInShots).at(-1) ??
        arrayValue(wardrobe.usedInShots)[0] ??
        "无",
      redesign_reason: text(
        wardrobe.redesign_reason ??
          wardrobe.visualDescription ??
          "默认外观记录",
      ),
      clothing: text(
        wardrobe.clothing ?? wardrobe.visualDescription ?? "无服装变化",
      ),
      reuse_existing: false,
      reuse_source: "",
      image_path: text(wardrobe.image_path ?? wardrobe.imagePath),
    })),
  };
}

function characterNameFromId(compatibility, characterId) {
  const id = text(characterId);
  return (
    compatibility.assets.characters?.find(
      (character) => text(character.id) === id,
    )?.name ?? ""
  );
}

function promptSceneType(scene) {
  const type = text(scene.type);
  const timeOfDay = text(scene.timeOfDay);
  const placeType =
    type === "exterior"
      ? "室外"
      : type === "interior"
        ? "室内"
        : type || "室外";
  return [placeType, timeOfDay, text(scene.name)].filter(Boolean).join("+");
}

function promptPropBackground(prop) {
  const existing = text(prop.background);
  if (/【年代[:：]/.test(existing)) return existing;
  const source = text(
    prop.plot_function ??
      prop.plotFunction ??
      prop.type ??
      prop.category ??
      prop.visualDescription ??
      prop.visual_description ??
      prop.description,
  );
  return `【年代：未知】。${source || "根据源剧情功能生成的关键道具。"}`
    .replace(/\s+/g, " ")
    .trim();
}

function promptPropDescription(prop) {
  const existing = text(
    prop.description ??
      prop.visual_description ??
      prop.visualDescription ??
      prop.plot_function ??
      prop.plotFunction,
  );
  if (
    existing.startsWith("[") &&
    existing.includes("[主体造型]") &&
    existing.includes("[背景]纯白底色")
  ) {
    return existing;
  }
  const name = text(prop.name ?? prop.canonical_name) || "道具";
  const body = existing || name;
  return `[摄影标签: 近景, 居中构图], [主体造型]：${body}。[背景]纯白底色`;
}

function backupFile(projectRoot, relativePath, backupDir) {
  const source = path.join(projectRoot, relativePath);
  const destination = path.join(
    projectRoot,
    backupDir,
    safeBackupName(relativePath),
  );
  mkdirSync(path.dirname(destination), { recursive: true });
  copyFileSync(source, destination);
}

function appendAgentContext(projectRoot, textToAppend) {
  const relativePath = ".shotfun/agent_context.md";
  const absolutePath = path.join(projectRoot, relativePath);
  if (!existsSync(absolutePath)) return;
  writeFileSync(
    absolutePath,
    `${readFileSync(absolutePath, "utf8").trimEnd()}\n${textToAppend}`,
    "utf8",
  );
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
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
      args[key] = "true";
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function requiredArg(args, key) {
  const value = args[key];
  if (!value) throw new Error(`Missing --${key}`);
  return value;
}

function safeBackupName(value) {
  return value.replace(/[\\/]/g, "__");
}

function compactTimestamp(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\..+$/, "Z");
}

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function text(value) {
  return String(value ?? "").trim();
}

function arrayValue(value) {
  return Array.isArray(value) ? value : [];
}

function pad2(value) {
  return String(value).padStart(2, "0");
}
