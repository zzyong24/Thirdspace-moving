// 确定性分段脚本(★根治"codex 靠判断分段"反复出错=先4段、后小数)。照 ShotFun 脚本化生成单元的做法:
//   输入 target_shots(目标分镜)+ asset_registry → 按所选模型上限贪心打包整数秒单元，
//   每个转绘单元按作者 Class A/B/C/D 参考策略决定是否绑定源片动作参考，
//   emit sourceRange/assets/整数时间块骨架 → generation_units.json。codex 只负责填提示词英文正文,不再算分段。
//
// 用法:
//   node build-units.mjs --dir "<WORK_DIR>" --episode EP01 [--out <generation_units.json>]
//        [--max-seconds 15] [--min-seconds 5] [--model seedance_2_fast_480p]
// 规则:
//   - 贪心把相邻目标镜头累加进一个单元,累计 >max-seconds 就收口开新单元;
//   - 单元 seconds = round(时间跨度) clamp[min,max];末单元 <min 就并入前一单元;
//   - 转绘定义=复刻源片，只替换人物/场景/语言/风格；原片始终是分析事实源，但正式生成参考按 A/B/C/D 分类；
//   - assets: 每镜头 assetIds(有则用)否则 characterIds+sceneId 的并集;
//   - timeBlocks: 按镜头在单元内的相对时长给整数边界骨架；最终 prompt 由
//     build-video-group-prompts.mjs 确定性编译，禁止人工自由手写。
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { registryInfo } from "./lib/task-registry.mjs";
import { runtimeSelectedModel } from "./lib/runtime-model-selection.mjs";

const REDRAW_SOURCE_REFERENCE_VERSION = "shotfun.redraw-reference-class.v2";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const dir = arg("dir");
const ep = arg("episode", "EP01");
const model = runtimeSelectedModel("video", arg("model", ""), "seedance_2_fast_480p");
const modelInfo = registryInfo(model);
if (!modelInfo || modelInfo.kind !== "video") { console.error(`模型「${model}」缺少已验证的能力表，拒绝按猜测分段`); process.exit(2); }
const modelMax = Number(modelInfo.caps?.maxDurationSec ?? 15);
const modelMin = Number(modelInfo.caps?.minDurationSec ?? 5);
const maxArg = arg("max-seconds", "");
const minArg = arg("min-seconds", "");
const MAX = maxArg ? Number(maxArg) : modelMax;
const MIN = minArg ? Number(minArg) : modelMin;
if (!Number.isFinite(MAX) || !Number.isFinite(MIN) || MAX < MIN || MAX > modelMax || MIN < modelMin) {
  console.error(`分段范围 ${MIN}-${MAX}s 超出模型「${model}」能力 ${modelMin}-${modelMax}s，拒绝静默裁剪`);
  process.exit(2);
}
if (!dir) { console.error("用法: --dir <WORK_DIR> --episode EP01 [--out ...] [--max-seconds 15] [--min-seconds 5]"); process.exit(2); }

const canonicalTargetPath = join(dir, "转绘方案", ep, "分镜", "target_shots.json");
const legacyTargetPath = join(dir, "转绘", ep, "target_shots.json");
const targetPath = existsSync(canonicalTargetPath) ? canonicalTargetPath : legacyTargetPath;
const canonicalLayout = targetPath === canonicalTargetPath;
const registryCandidates = canonicalLayout
  ? [join(dir, "转绘方案", "全剧", "asset_confirmation.json"), join(dir, "转绘方案", "全剧", "series_character_registry.json")]
  : [join(dir, "转绘", "asset_registry.json")];
const registryPath = registryCandidates.find((p) => existsSync(p));
const outPath = arg("out", canonicalLayout
  ? join(dir, "转绘方案", ep, "分段", "generation_units.json")
  : join(dir, "转绘", ep, "generation_units.json"));
if (!existsSync(targetPath)) { console.error(`缺 target_shots: ${targetPath}`); process.exit(1); }

const tgt = JSON.parse(await readFile(targetPath, "utf8"));
const reg = registryPath && existsSync(registryPath) ? JSON.parse(await readFile(registryPath, "utf8")) : { assets: [] };
const sourceShotCandidates = [
  join(dir, "原片分析", ep, "剧情", "source_shots.json"),
  join(dir, "转绘", ep, "source_shots.json"),
];
const sourceShotPath = sourceShotCandidates.find((p) => existsSync(p));
const sourceDoc = sourceShotPath ? JSON.parse(await readFile(sourceShotPath, "utf8")) : { shots: [] };
const sourceById = new Map((sourceDoc.shots || []).map((s) => [String(s.sourceShotId || s.id || ""), s]));
const shotStart = (s) => Number(s?.timeRange?.start ?? s?.timeRange?.startSeconds);
const shotEnd = (s) => Number(s?.timeRange?.end ?? s?.timeRange?.endSeconds);
// ★Bug①②修:先剔除 timeRange 缺失/非有限/end<=start 的畸形镜头(降级跳过+上报,不让裸访问崩或让 NaN 穿到 null 时间块)。
const rawShots = (tgt.shots || []).slice();
const shots = rawShots
  .filter((s) => s && s.timeRange && Number.isFinite(shotStart(s)) && Number.isFinite(shotEnd(s)) && shotEnd(s) > shotStart(s))
  .sort((a, b) => shotStart(a) - shotStart(b));
const dropped = rawShots.length - shots.length;
if (dropped > 0) console.warn(`[build-units] ⚠ 丢弃 ${dropped} 个 timeRange 缺失/非法的镜头(缺start/end或end<=start)`);
if (!shots.length) { console.error("target_shots 里没有 timeRange 有效的镜头,无法分段"); process.exit(1); }

function shotAssets(s) {
  if (Array.isArray(s.assetIds) && s.assetIds.length) return s.assetIds;
  const out = [];
  if (s.sceneId) out.push(s.sceneId);
  for (const c of s.characterIds || []) out.push(c);
  for (const scene of s.scene || []) out.push(typeof scene === "string" ? scene : scene?.id);
  for (const c of s.characters || []) out.push(typeof c === "string" ? c : c?.id);
  for (const p of s.props || []) out.push(typeof p === "string" ? p : p?.id);
  // 道具:target_shots 常不列;从 visualAction 文本里匹配 registry 里的 prop 目标名关键词兜底。
  const text = `${s.visualAction || ""} ${JSON.stringify(s.actionSequence || {})} ${s.storyFunction || s.storyBeat || ""}`;
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const wb = (w) => new RegExp(`\\b${esc(w)}\\b`, "i");
  for (const a of reg.assets || []) {
    if (a.type !== "prop") continue;
    const kw = String(a.id || "").split("_").pop();                       // prop_cake_box → box
    const nameWords = (a.target?.name || "").split(/\s+/).filter((w) => w.length >= 4);
    // ★Bug③修:词边界匹配(不用 text.includes 裸子串·避免 "hat" 命中 "that"、"cup" 命中 "occupied");
    // id 末词至少 4 字母才用(3 字母如 hat/car/cup 即便词边界也易撞,交给 name 长词兜)。
    const hit = (kw.length >= 4 && wb(kw).test(text)) || nameWords.some((w) => wb(w).test(text));
    if (hit) out.push(a.id);
  }
  return Array.from(new Set(out.filter(Boolean)));
}

function shotId(s) { return String(s?.targetShotId || s?.id || "").trim(); }
function sourceShotId(s) { return String(s?.sourceShotId || "").trim(); }
function explicitReferenceClass(s) {
  const raw = String(s?.referenceClass || s?.refClass || s?.referenceStrategy || "").toUpperCase();
  const m = raw.match(/(?:CLASS[-_ ]*)?([ABCD])\b/);
  return m?.[1] || "";
}
function shotReferenceClass(s) {
  const explicit = explicitReferenceClass(s);
  if (explicit === "D") return s?.approvedRepairExperiment === true ? "D" : "A";
  if (explicit) return explicit;
  const text = JSON.stringify({
    scene: s?.scene || s?.sceneId,
    action: s?.visualAction,
    blocking: s?.blockingSpatialRelation,
    framing: s?.framingComposition,
    camera: s?.cameraMovement,
    dialogue: s?.dialogueEvents || s?.dialogue,
    story: s?.storyFunction,
  }).toLowerCase();
  const identityRisk = /close[- ]?up|特写|近景|phone.?call|电话|car interior|车内|seated dialogue|坐着|办公室.*对话|客厅.*对话/.test(text);
  if (identityRisk) return Array.isArray(s?.keyframes) && s.keyframes.length >= 2 ? "C" : "A";
  const complexMotion = /fall|catch|lift|carry|assisted walk|enter.*vehicle|handoff|fight|chase|run|wide shot|跌倒|接住|抬起|抱起|搀扶|上车|下车|交接|打斗|追逐|奔跑|多人走位/.test(text);
  return complexMotion ? "B" : "A";
}

// ── 贪心打包成 ≤MAX 秒单元 ──
const groups = [];
let cur = [];
for (const s of shots) {
  const span = () => (cur.length ? (shotEnd(s) - shotStart(cur[0])) : 0);
  if (cur.length && (span() > MAX || shotReferenceClass(cur[0]) !== shotReferenceClass(s))) { groups.push(cur); cur = []; }
  cur.push(s);
}
if (cur.length) groups.push(cur);
// 末组不足 MIN 秒 → 只在参考分类相同且合并后不超上限时并入前一组。
if (groups.length >= 2) {
  const last = groups[groups.length - 1];
  const prev = groups[groups.length - 2];
  const lastSpan = shotEnd(last[last.length - 1]) - shotStart(last[0]);
  const combined = shotEnd(last[last.length - 1]) - shotStart(prev[0]);
  if (lastSpan < MIN && combined <= MAX && shotReferenceClass(last[0]) === shotReferenceClass(prev[0])) { prev.push(...last); groups.pop(); }
}

// ── 组装 units ──
const units = groups.map((g, i) => {
  const start = shotStart(g[0]), end = shotEnd(g[g.length - 1]);
  const seconds = Math.max(MIN, Math.min(MAX, Math.round(end - start)));
  const refStrategy = shotReferenceClass(g[0]);
  const sourceVideoRequired = refStrategy === "B" || (refStrategy === "D" && g.some((s) => s?.sourceVideoRequired === true));
  const assets = Array.from(new Set(g.flatMap(shotAssets)));
  // ★Bug④修:整数时间块骨架必须【单调、不重叠、每块≥1s、末块到 seconds】。
  // 镜头数 > seconds 时(快切子镜头),把多镜头并进同一块,最多 seconds 块——避免累积四舍五入造成边界重复/吞镜头。
  const nBlocks = Math.max(1, Math.min(g.length, seconds));
  const timeBlocks = [];
  let prev = 0;
  for (let k = 0; k < nBlocks; k++) {
    const s0 = Math.floor((k * g.length) / nBlocks);
    const s1 = k === nBlocks - 1 ? g.length : Math.max(s0 + 1, Math.floor(((k + 1) * g.length) / nBlocks));
    const shotsHere = g.slice(s0, s1);
    const bStart = prev;
    let bEnd = k === nBlocks - 1 ? seconds : Math.round(((k + 1) * seconds) / nBlocks);
    bEnd = Math.min(seconds - (nBlocks - 1 - k), Math.max(bStart + 1, bEnd)); // 保证本块≥1s 且给后续每块留≥1s
    const firstHere = shotsHere[0] || {};
    const actionHint = firstHere.actionSequence
      ? `${firstHere.actionSequence.startState || ""} → ${(firstHere.actionSequence.beats || []).map((b) => b.action).filter(Boolean).join(" → ")} → ${firstHere.actionSequence.endState || ""}`
      : (firstHere.visualAction || "");
    timeBlocks.push({ start: bStart, end: bEnd, targetShotIds: shotsHere.map(shotId), hint: actionHint.slice(0, 160) });
    prev = bEnd;
  }
  const id = `unit_${String(i + 1).padStart(2, "0")}`;
  const previousGroup = i > 0 ? groups[i - 1] : null;
  const previousLast = previousGroup?.[previousGroup.length - 1];
  const currentFirst = g[0];
  const sceneChanged = Boolean(previousLast && currentFirst && previousLast.sceneId && currentFirst.sceneId && previousLast.sceneId !== currentFirst.sceneId);
  const transitionText = String(currentFirst?.postProductionTransitions || "").toLowerCase();
  const hardCut = sceneChanged || /hard\s*cut|硬切|闪切|flash\s*cut/.test(transitionText);
  const continuity = {
    modeFromPrevious: i === 0 ? "new-scene-start" : (hardCut ? "source-hard-cut" : "prompt-state-lock"),
    previousUnitEndFrameDescription: previousLast?.actionSequence?.endState || previousLast?.visualAction || "",
    startFrameDescription: currentFirst?.actionSequence?.startState || currentFirst?.visualAction || "",
    endFrameDescription: g[g.length - 1]?.actionSequence?.endState || g[g.length - 1]?.visualAction || "",
  };
  const sourceRows = g.map((s) => sourceById.get(sourceShotId(s))).filter(Boolean);
  const sourceStart = sourceRows.length ? Math.min(...sourceRows.map(shotStart)) : shotStart(g[0]);
  const sourceEnd = sourceRows.length ? Math.max(...sourceRows.map(shotEnd)) : shotEnd(g[g.length - 1]);
  const subShots = timeBlocks.flatMap((block) => block.targetShotIds.map((targetShotId) => {
    const target = g.find((s) => shotId(s) === targetShotId);
    return {
      targetShotId,
      sourceShotId: sourceShotId(target),
      localTimeRange: { startSeconds: block.start, endSeconds: block.end, durationSeconds: block.end - block.start },
    };
  }));
  const promptFile = canonicalLayout
    ? `转绘方案/${ep}/提示词/final/${id}.prompt.txt`
    : `转绘/${ep}/提示词/final/${id}.prompt.txt`;
  const outputPath = canonicalLayout ? `结果/视频片段/${ep}/${id}.mp4` : `生成视频/${ep}/${id}.mp4`;
  return {
    id, unitId: id, targetShotIds: g.map(shotId), sourceShotIds: g.map(sourceShotId).filter(Boolean),
    seconds, durationSeconds: seconds, assets, refStrategy, referenceClass: refStrategy,
    referenceStrategy: refStrategy === "A" ? "class-a-no-video" : refStrategy === "B" ? "class-b-identity-suppressed-motion" : refStrategy === "C" ? "class-c-multi-keyframe" : "class-d-approved-repair",
    sourceVideoRequired,
    sourceVideoMode: sourceVideoRequired ? "identity-suppressed" : (refStrategy === "C" ? "multi-keyframe" : "none"),
    sourceVideoRole: "motion-performance-camera-timing",
    sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION,
    sourceRange: { start: +sourceStart.toFixed(2), end: +sourceEnd.toFixed(2) },
    subShots,
    timeBlocks, continuity, promptCoreVersion: "shotfun.prompt-core.v1",
    promptFile, promptTextPath: promptFile,
    out: outputPath, outputPath,
    episodeId: ep,                    // P0-03:显式带集,任务身份=(episodeId,unitId)
    taskId: null, status: "ready",
  };
});

const result = { schemaVersion: "generation_units.v1", promptCoreVersion: "shotfun.prompt-core.v1", targetContractVersion: "shotfun.target-contract.v1", sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION, episodeId: ep, videoModel: model, units };
await mkdir(dirname(resolve(outPath)), { recursive: true });
await writeFile(resolve(outPath), JSON.stringify(result, null, 2), "utf8");
console.log(`[build-units] ✅ ${units.length} 段 → ${resolve(outPath)}`);
for (const u of units) console.log(`  ${u.id}: ${u.seconds}s CLASS-${u.refStrategy}${u.sourceVideoRequired ? " +IDENTITY-SUPPRESSED-SOURCE" : " +NO-SOURCE-VIDEO"} | 镜头 ${u.targetShotIds.length} | assets=${u.assets.join(",")} | src ${u.sourceRange.start}-${u.sourceRange.end}`);
