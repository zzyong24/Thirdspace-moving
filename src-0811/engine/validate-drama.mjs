// 短剧付费前质量闸：校验结构化 storyboard、版本化 manifest、最终提示词、台词保真和参考图绑定。
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DRAMA_ASSET_CONTRACT_VERSION,
  DRAMA_PROMPT_CORE_VERSION,
  DRAMA_PROMPT_MANIFEST_VERSION,
  DRAMA_SHOT_CONTRACT_VERSION,
  DRAMA_STORYBOARD_SCHEMA_VERSION,
  resolveDramaAssetImage,
  validateDramaStoryboard,
} from "./build-drama-prompts.mjs";
import { projectPaths, resolveProjectPath } from "./lib/paths.mjs";

const SHOT_SECTIONS = [
  "Generation specification:",
  "Reference bindings:",
  "Dramatic objective and continuity:",
  "Camera plan:",
  "Timed motion execution:",
  "Performance direction:",
  "Blocking and spatial continuity:",
  "Lighting, environment and physical dynamics:",
  "Dialogue, lip-sync and sound:",
  "Transition and continuity handoff:",
  "Negative constraints:",
];
const ASSET_SECTIONS = ["Design specification:", "Negative constraints:"];

function text(value) { return value == null ? "" : String(value).trim(); }
function array(value) { return Array.isArray(value) ? value : []; }
function hash(value) { return createHash("sha256").update(value).digest("hex"); }
function countExact(haystack, needle) {
  if (!needle) return 0;
  let count = 0, offset = 0;
  while ((offset = haystack.indexOf(needle, offset)) >= 0) { count += 1; offset += needle.length; }
  return count;
}
function checkSectionOrder(prompt, sections, label, errors) {
  const positions = sections.map((section) => prompt.indexOf(section));
  for (let index = 0; index < sections.length; index += 1) {
    if (positions[index] < 0) errors.push(label + ": 缺提示词区块 " + sections[index]);
    if (index > 0 && positions[index] >= 0 && positions[index - 1] >= 0 && positions[index] <= positions[index - 1]) {
      errors.push(label + ": 提示词区块顺序错误，" + sections[index] + " 必须位于 " + sections[index - 1] + " 之后");
    }
  }
}
function readJson(path, label, errors) {
  if (!existsSync(path)) { errors.push("缺 " + label + ": " + path); return null; }
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { errors.push(label + " 解析失败: " + error.message); return null; }
}
function promptPath(root, relative, label, errors) {
  try { return resolveProjectPath(root, relative); }
  catch (error) { errors.push(label + ": 非法 prompt 路径: " + error.message); return ""; }
}
function checkExactSourceValues(prompt, values, label, errors) {
  for (const [field, value] of values) {
    const expected = text(value);
    if (expected && !prompt.includes(expected)) errors.push(label + ": 编译结果遗漏源字段 " + field);
  }
}

export function validateDramaProject({ root, model, requireGeneratedAssets = false, onlyShotIds = [] } = {}) {
  const errors = [], warnings = [];
  if (!root) return { ok: false, errors: ["validateDramaProject 缺 root"], warnings };
  const pp = projectPaths(root);
  const storyboardPath = join(pp.storyboard, "storyboard.json");
  const storyboard = readJson(storyboardPath, "storyboard.json", errors);
  const manifest = readJson(pp.dramaPromptManifest, "短剧 prompt_manifest.json（请先运行 build-drama-prompts）", errors);
  if (!storyboard || !manifest) return { ok: false, errors, warnings, storyboard, manifest };

  const structure = validateDramaStoryboard(storyboard, { model });
  errors.push(...structure.errors);
  warnings.push(...structure.warnings);

  const rawStoryboard = readFileSync(storyboardPath, "utf8");
  const storyboardHash = hash(rawStoryboard);
  const versions = [
    ["schemaVersion", DRAMA_PROMPT_MANIFEST_VERSION],
    ["promptCoreVersion", DRAMA_PROMPT_CORE_VERSION],
    ["shotContractVersion", DRAMA_SHOT_CONTRACT_VERSION],
    ["assetContractVersion", DRAMA_ASSET_CONTRACT_VERSION],
    ["storyboardSchemaVersion", DRAMA_STORYBOARD_SCHEMA_VERSION],
  ];
  for (const [field, expected] of versions) if (text(manifest[field]) !== expected) errors.push("manifest." + field + " 必须为 " + expected);
  if (text(manifest.storyboardSha256) !== storyboardHash) errors.push("manifest 与当前 storyboard.json 不一致，必须重新编译，禁止提交旧提示词");
  if (text(model) && text(manifest.model) !== text(model)) errors.push("manifest.model=" + text(manifest.model) + " 与本次模型 " + text(model) + " 不一致，必须按本次模型重新编译");

  const manifestAssets = new Map(array(manifest.assets).map((entry) => [text(entry?.id), entry]));
  const manifestShots = new Map(array(manifest.shots).map((entry) => [text(entry?.id), entry]));
  const requiredShotIds = new Set(array(onlyShotIds).map(text).filter(Boolean));
  if (manifestAssets.size !== storyboard.assets.length) errors.push("manifest 资产数量与 storyboard 不一致");
  if (manifestShots.size !== storyboard.shots.length) errors.push("manifest 镜头数量与 storyboard 不一致");

  for (const asset of storyboard.assets) {
    const label = "资产 " + asset.id;
    const entry = manifestAssets.get(asset.id);
    if (!entry) { errors.push(label + ": manifest 缺记录"); continue; }
    const file = promptPath(root, entry.promptFile, label, errors);
    if (!file || !existsSync(file)) { errors.push(label + ": 最终图片提示词文件缺失 " + file); continue; }
    const prompt = readFileSync(file, "utf8");
    if (hash(prompt) !== text(entry.promptSha256)) errors.push(label + ": 图片提示词哈希不符，文件可能被手改，必须重新编译");
    if (hash(JSON.stringify(asset.sourceEvidenceZh)) !== text(entry.sourceEvidenceSha256)) errors.push(label + ": 剧本证据哈希与 manifest 不一致");
    if (!prompt.startsWith("Prompt-Core-Version: " + DRAMA_PROMPT_CORE_VERSION + "\n")) errors.push(label + ": 缺提示词核心版本头");
    if (!prompt.includes("Asset-Contract-Version: " + DRAMA_ASSET_CONTRACT_VERSION)) errors.push(label + ": 缺资产契约版本头");
    checkSectionOrder(prompt, ASSET_SECTIONS, label, errors);
    const designValues = Object.entries(asset.design || {}).map(([field, value]) => ["design." + field, value]);
    checkExactSourceValues(prompt, [
      ["creativeDirectionEn", asset.creativeDirectionEn],
      ["purposeZh", asset.purposeZh],
      ...designValues,
      ...array(asset.negativeConstraintsEn).map((value, index) => ["negativeConstraintsEn[" + index + "]", value]),
    ], label, errors);
    if (!/No subtitles, no captions, no logos, no watermarks/i.test(prompt)) errors.push(label + ": 图片提示词缺干净画面负向约束");
  }

  for (const shot of storyboard.shots) {
    const label = "镜头 " + shot.id;
    const entry = manifestShots.get(shot.id);
    if (!entry) { errors.push(label + ": manifest 缺记录"); continue; }
    const file = promptPath(root, entry.promptFile, label, errors);
    if (!file || !existsSync(file)) { errors.push(label + ": 最终视频提示词文件缺失 " + file); continue; }
    const prompt = readFileSync(file, "utf8");
    if (hash(prompt) !== text(entry.promptSha256)) errors.push(label + ": 视频提示词哈希不符，禁止提交被手改的未审计版本");
    if (hash(JSON.stringify(shot.sourceScriptRefs)) !== text(entry.sourceScriptRefsSha256)) errors.push(label + ": 剧本来源哈希与 manifest 不一致");
    if (!prompt.startsWith("Prompt-Core-Version: " + DRAMA_PROMPT_CORE_VERSION + "\n")) errors.push(label + ": 缺提示词核心版本头");
    if (!prompt.includes("Shot-Contract-Version: " + DRAMA_SHOT_CONTRACT_VERSION)) errors.push(label + ": 缺镜头契约版本头");
    checkSectionOrder(prompt, SHOT_SECTIONS, label, errors);

    const entryAssets = array(entry.assets);
    if (entryAssets.length !== shot.assets.length) errors.push(label + ": manifest 参考图数与 shot.assets 不一致");
    const referencedNumbers = [...prompt.matchAll(/@image(\d+)/gi)].map((match) => Number(match[1]));
    for (let index = 0; index < shot.assets.length; index += 1) {
      const expectedMarker = "@image" + (index + 1);
      const binding = entryAssets[index];
      if (text(binding?.assetId) !== shot.assets[index] || text(binding?.marker) !== expectedMarker) {
        errors.push(label + ": 第 " + (index + 1) + " 张参考图 manifest 绑定错位");
      }
      if (!prompt.includes(expectedMarker + " = " + shot.assets[index])) errors.push(label + ": 最终提示词缺绑定 " + expectedMarker + " = " + shot.assets[index]);
      const asset = storyboard.assets.find((item) => item.id === shot.assets[index]);
      const image = asset ? resolveDramaAssetImage(root, asset) : "";
      if (requireGeneratedAssets && (!requiredShotIds.size || requiredShotIds.has(shot.id)) && (!image || !existsSync(image))) {
        errors.push(label + ": 付费前缺参考图 " + image + "，禁止跳过后导致 @imageN 错位");
      }
    }
    for (const number of referencedNumbers) if (number < 1 || number > shot.assets.length) errors.push(label + ": 提示词出现越界引用 @image" + number);

    checkExactSourceValues(prompt, [
      ["storyBeatEn", shot.storyBeatEn],
      ["startStateEn", shot.startStateEn],
      ["endStateEn", shot.endStateEn],
      ["continuityInEn", shot.continuityInEn],
      ["continuityOutEn", shot.continuityOutEn],
      ...Object.entries(shot.performance || {}).map(([field, value]) => ["performance." + field, value]),
      ...Object.entries(shot.blocking || {}).map(([field, value]) => ["blocking." + field, value]),
      ...Object.entries(shot.camera || {}).map(([field, value]) => ["camera." + field, value]),
      ...Object.entries(shot.lighting || {}).map(([field, value]) => ["lighting." + field, value]),
      ...Object.entries(shot.transition || {}).map(([field, value]) => ["transition." + field, value]),
      ...array(shot.actionBeats).flatMap((beat, beatIndex) => Object.entries(beat)
        .filter(([field]) => !["startSec", "endSec"].includes(field))
        .map(([field, value]) => ["actionBeats[" + beatIndex + "]." + field, value])),
      ...array(shot.negativeConstraintsEn).map((value, index) => ["negativeConstraintsEn[" + index + "]", value]),
    ], label, errors);

    for (let index = 0; index < array(shot.audio?.dialogue).length; index += 1) {
      const line = shot.audio.dialogue[index];
      const occurrences = countExact(prompt, text(line.text));
      if (occurrences !== 1) errors.push(label + ": 台词「" + text(line.text).slice(0, 30) + "」在最终提示词出现 " + occurrences + " 次，必须恰好一次");
    }
    if (!/No frozen opening pose, no static-photo motion, no idle first seconds/i.test(prompt)) errors.push(label + ": 缺开场立即有微动作约束");
    if (!/No subtitles, captions, title cards/i.test(prompt)) errors.push(label + ": 缺字幕/文字负向约束");
    if (/<<<image_/i.test(prompt)) errors.push(label + ": 仍含旧锚点 <<<image_N>>>，必须统一为 @imageN");
  }

  return { ok: errors.length === 0, errors, warnings, storyboard, manifest };
}

function arg(name, fallback) {
  const index = process.argv.indexOf("--" + name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const result = validateDramaProject({
    root: arg("dir", process.env.SHOTFUN_WORK_DIR),
    model: arg("model", ""),
    requireGeneratedAssets: process.argv.includes("--require-assets"),
  });
  for (const warning of result.warnings) console.warn("⚠ " + warning);
  if (!result.ok) {
    for (const error of result.errors) console.error("✗ " + error);
    console.error("\n✗ 共 " + result.errors.length + " 项硬错误，禁止进入付费生成。");
    process.exit(1);
  }
  console.log("✅ 短剧提示词、台词、参考图绑定和版本审计全部通过");
}
