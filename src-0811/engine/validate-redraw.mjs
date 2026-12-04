// 转绘管线校验器(合并 ShotFunClaw 14 闸中转绘必需的部分,四个 stage)。付费(暂停点D)前必须全绿。
// 失败打印中文原因清单 + exit 1(非 0 = 不许进烧钱阶段);warnings 只提示不拦。
//
// 用法:
//   node validate-redraw.mjs --dir "<WORK_DIR>" --episode EP01 --stage <source-shots|target-shots|units|prompts|all>
// 落盘约定(见 转绘设计.md §6.0):
//   {dir}/转绘/asset_registry.json
//   {dir}/转绘/{EP}/source_shots.json | target_shots.json | generation_units.json
//   {dir}/转绘/{EP}/提示词/final/unit_NN.prompt.txt
//   {dir}/生成图/<assetId>.png
//   {dir}/源片分析/{EP}/analysis_units.json(取源片真实时长)
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { probe } from "./lib/ff.mjs";
import { REDRAW_SOURCE_REFERENCE_VERSION, SHOTFUN_PROMPT_CORE_VERSION, SHOTFUN_TARGET_CONTRACT_VERSION } from "./build-video-group-prompts.mjs";

const SHOTFUN_SOURCE_CONTRACT_VERSION = "shotfun.source-contract.v1";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const dir = arg("dir");
const ep = arg("episode", "EP01");
const stage = arg("stage", "all");
if (!dir) { console.error("用法: --dir <WORK_DIR> --episode EP01 --stage <source-shots|target-shots|units|prompts|all>"); process.exit(2); }

const P = {
  registry: join(dir, "转绘", "asset_registry.json"),
  source: join(dir, "转绘", ep, "source_shots.json"),
  target: join(dir, "转绘", ep, "target_shots.json"),
  units: join(dir, "转绘", ep, "generation_units.json"),
  promptsDir: join(dir, "转绘", ep, "提示词", "final"),
  promptManifest: join(dir, "转绘", ep, "提示词", "prompt_manifest.json"),
  images: join(dir, "生成图"),
  analysisUnits: join(dir, "源片分析", ep, "analysis_units.json"),
  sourceVideo: join(dir, "源片", `${ep}.mp4`),
  vu: join(dir, "源片分析", ep, "视频理解", "video_understanding.json"),
};

async function loadJson(path) {
  if (!existsSync(path)) return { _missing: true };
  try { return JSON.parse(await readFile(path, "utf8")); } catch (e) { return { _parseError: e.message }; }
}
const GAP_TOL = 0.35;        // 相邻镜头允许的最大真空(秒)
const COVER_TOL = 0.75;      // 结尾覆盖源片真实时长的允许差(秒)
const UNIT_MIN = 5, UNIT_MAX = 15;
const valueText = (value) => typeof value === "string" ? value.trim() : "";
const isObject = (value) => Boolean(value && typeof value === "object" && !Array.isArray(value));
const startOf = (shot) => Number(shot?.timeRange?.start ?? shot?.timeRange?.startSeconds);
const endOf = (shot) => Number(shot?.timeRange?.end ?? shot?.timeRange?.endSeconds);

// 取源片真实时长(优先 analysis_units → video_understanding → ffprobe 源片)。取不到返回 null(覆盖检查降级为 warning)。
async function sourceDuration() {
  const au = await loadJson(P.analysisUnits);
  if (!au._missing && !au._parseError && Number(au.durationSeconds)) return Number(au.durationSeconds);
  const vu = await loadJson(P.vu);
  if (!vu._missing && !vu._parseError && Number(vu.durationSeconds)) return Number(vu.durationSeconds);
  if (existsSync(P.sourceVideo)) { const p = await probe(P.sourceVideo); if (p?.duration) return p.duration; }
  return null;
}

function checkTimeline(shots, errors, label) {
  const sorted = [...shots].sort((a, b) => startOf(a) - startOf(b));
  for (const s of sorted) {
    const st = startOf(s), en = endOf(s);
    if (!Number.isFinite(st) || !Number.isFinite(en)) { errors.push(`${label} ${s.id}: timeRange.start/end 非数字`); continue; }
    if (en <= st) errors.push(`${label} ${s.id}: end(${en}) <= start(${st})`);
  }
  for (let i = 1; i < sorted.length; i++) {
    const prevEnd = endOf(sorted[i - 1]);
    const curStart = startOf(sorted[i]);
    const gap = curStart - prevEnd;
    if (gap > GAP_TOL) errors.push(`${label} ${sorted[i - 1].id}→${sorted[i].id}: 时间轴真空 ${gap.toFixed(2)}s(>${GAP_TOL}s)`);
    if (gap < -GAP_TOL) errors.push(`${label} ${sorted[i - 1].id}→${sorted[i].id}: 时间轴重叠 ${(-gap).toFixed(2)}s`);
  }
  return sorted;
}

function validateShotfunDetail(shot, errors, label) {
  const id = shot?.id ?? shot?.targetShotId ?? shot?.sourceShotId ?? "?";
  const seq = shot?.actionSequence;
  if (!isObject(seq) || !valueText(seq.startState) || !valueText(seq.endState) || !Array.isArray(seq.beats) || !seq.beats.length) {
    errors.push(`${label} ${id}: actionSequence 必须有 startState + beats[] + endState(动作起点/过程/结束)`);
  } else {
    const beatKeys = ["timing", "actor", "action", "contact", "bodyWeight", "handAction", "gaze", "breathing", "visibleConsequence"];
    for (let i = 0; i < seq.beats.length; i++) {
      const beat = seq.beats[i];
      const missing = beatKeys.filter((key) => !valueText(beat?.[key]));
      if (missing.length) errors.push(`${label} ${id}: actionSequence.beats[${i}] 缺 ${missing.join("/")}`);
    }
  }
  const performanceKeys = ["objective", "posture", "eyes", "eyelids", "mouth", "breathing", "emotionChange", "gestureRhythm"];
  const performanceMissing = performanceKeys.filter((key) => !valueText(shot?.performanceState?.[key]));
  if (!isObject(shot?.performanceState) || performanceMissing.length) errors.push(`${label} ${id}: performanceState 缺 ${performanceMissing.join("/") || "完整对象"}`);
  for (const key of ["blockingSpatialRelation", "framingComposition", "cameraMovement", "lightingColor", "audioObservation", "postProductionTransitions", "storyFunction"]) {
    if (!valueText(shot?.[key])) errors.push(`${label} ${id}: 缺 ${key}`);
  }
  if (!Array.isArray(shot?.mustNotMisread) || !shot.mustNotMisread.some(valueText)) errors.push(`${label} ${id}: mustNotMisread 为空(没有防动作误读指令)`);

  const detailText = JSON.stringify({ actionSequence: shot?.actionSequence, performanceState: shot?.performanceState });
  const duration = endOf(shot) - startOf(shot);
  if (duration >= 3 && /barely\s+moves?|hardly\s+moves?|completely\s+still|hold(?:s|ing)?\s+still|static\s+pose|几乎不动|保持静止|完全静止|像图片一样不动/i.test(detailText)) {
    errors.push(`${label} ${id}: ${duration.toFixed(1)}s 人物动作含“几乎不动/保持静止”静态化指令；必须改成可见微动作或完整动作链`);
  }
}

// ── stage: source-shots ──
async function vSource(errors, warnings) {
  const j = await loadJson(P.source);
  if (j._missing) return errors.push(`缺文件: ${P.source}`);
  if (j._parseError) return errors.push(`source_shots.json 解析失败: ${j._parseError}`);
  if (j.schemaVersion !== "source_shots.v2") errors.push(`source_shots schemaVersion 应为 source_shots.v2,实为 ${j.schemaVersion}`);
  if (j.promptContractVersion !== SHOTFUN_SOURCE_CONTRACT_VERSION) errors.push(`source_shots 缺 promptContractVersion=${SHOTFUN_SOURCE_CONTRACT_VERSION}`);
  if (!Array.isArray(j.shots) || !j.shots.length) return errors.push("source_shots.shots 为空");
  const sorted = checkTimeline(j.shots, errors, "source");
  for (const shot of j.shots) validateShotfunDetail(shot, errors, "source");
  // 禁目标字段残留
  const raw = JSON.stringify(j);
  if (/"target_?[A-Za-z]/.test(raw) || /"promptEn"/.test(raw)) errors.push("source_shots 里出现 target_* / promptEn 字段(源层禁目标内容)");
  // 结尾覆盖源片真实时长(防 15s 钳制)
  const dur = await sourceDuration();
  const lastEnd = sorted.length ? endOf(sorted[sorted.length - 1]) : 0;
  if (dur == null) warnings.push("取不到源片真实时长(analysis_units/vu/源片 都没有),跳过覆盖检查");
  else if (dur - lastEnd > COVER_TOL) errors.push(`source_shots 结尾只到 ${lastEnd.toFixed(1)}s,源片 ${dur.toFixed(1)}s,漏了 ${(dur - lastEnd).toFixed(1)}s(疑似 15s 钳制/丢尾)`);
}

// ── stage: target-shots ──
async function vTarget(errors, warnings) {
  const j = await loadJson(P.target);
  if (j._missing) return errors.push(`缺文件: ${P.target}`);
  if (j._parseError) return errors.push(`target_shots.json 解析失败: ${j._parseError}`);
  if (j.schemaVersion !== "target_shots.v1") errors.push(`target_shots schemaVersion 应为 target_shots.v1,实为 ${j.schemaVersion}`);
  if (j.promptContractVersion !== SHOTFUN_TARGET_CONTRACT_VERSION) errors.push(`target_shots 缺 promptContractVersion=${SHOTFUN_TARGET_CONTRACT_VERSION}`);
  if (!Array.isArray(j.shots) || !j.shots.length) return errors.push("target_shots.shots 为空");

  const reg = await loadJson(P.registry);
  const assetById = new Map();
  if (!reg._missing && !reg._parseError) for (const a of reg.assets || []) assetById.set(a.id, a);
  else errors.push(`缺/坏 asset_registry.json(${P.registry}),无法校验 characterIds/sceneId`);

  const src = await loadJson(P.source);
  const srcIds = new Set(src._missing || src._parseError ? [] : (src.shots || []).map((s) => s.id));

  // 目标时间线 0 起连续
  const sorted = checkTimeline(j.shots, errors, "target");
  const firstStart = sorted.length ? startOf(sorted[0]) : 0;
  if (firstStart > GAP_TOL) errors.push(`target 时间线未从 0 起(首镜 start=${firstStart.toFixed(2)}s)`);

  for (const s of j.shots) {
    validateShotfunDetail(s, errors, "target");
    if (srcIds.size && s.sourceShotId && !srcIds.has(s.sourceShotId)) errors.push(`target ${s.id}: sourceShotId ${s.sourceShotId} 不存在于 source_shots(溯源断裂)`);
    if (!s.sourceShotId) warnings.push(`target ${s.id}: 缺 sourceShotId`);
    // 台词覆盖(A7):该说话的镜头目标台词不能空(否则视频模型没词念)
    const dialogueEntries = Array.isArray(s.dialogueEvents) ? s.dialogueEvents : (s.dialogue || []);
    for (const d of dialogueEntries) {
      const mode = String(d.dialogueMode ?? d.mode ?? "");
      const targetText = String(d.targetText ?? d.textTarget ?? d.text ?? "").trim();
      if (mode && !["none", "no_dialogue", "offscreen_continuation_no_new_dialogue"].includes(mode) && !targetText) errors.push(`target ${s.id}: dialogue mode=${mode} 但目标台词为空——台词没本地化`);
    }
    const cids = [...(s.characterIds || []), ...(s.sceneId ? [s.sceneId] : [])];
    for (const id of cids) {
      const a = assetById.get(id);
      if (assetById.size && !a) errors.push(`target ${s.id}: 引用资产 ${id} 不在 asset_registry`);
      else if (a && a.userDecision === "pending") errors.push(`target ${s.id}: 资产 ${id} 仍 userDecision=pending(未在暂停点B 拍板)`);
    }
  }
  // 台词去重(A7):同一句目标台词出现在多个镜头 = 大概率生成/复制错误(观感为跨段复读)。
  // 剧情允许喊名字等短句重复 → 只对 ≥6 字符的台词查重,且降为 warning(由人判)。
  {
    const seen = new Map(); // 归一化台词 → 首见 shot id
    for (const s of j.shots) {
      const dialogueEntries = Array.isArray(s.dialogueEvents) ? s.dialogueEvents : (s.dialogue || []);
      for (const d of dialogueEntries) {
        const mode = String(d.dialogueMode ?? d.mode ?? "");
        if (["none", "no_dialogue", "offscreen_continuation_no_new_dialogue"].includes(mode)) continue; // 非台词占位文本不参与查重
        const targetText = String(d.targetText ?? d.textTarget ?? d.text ?? "");
        const t = targetText.replace(/\s+/g, "").trim();
        if (t.length < 6) continue;
        const first = seen.get(t);
        if (first && first !== s.id) warnings.push(`台词重复: 「${targetText.trim().slice(0, 30)}」同时出现在 ${first} 和 ${s.id}(疑跨镜头复读,确认是否剧情需要)`);
        else if (!first) seen.set(t, s.id);
      }
    }
  }
  const raw = JSON.stringify(j);
  if (/[Aa]sset:\/\//.test(raw)) errors.push("target_shots 里出现 Asset:// 字面(应为已解析的 asset id)");
  // 源演员/源标签残留(启发式 → warning,避免误伤)
  const vu = await loadJson(P.vu);
  if (!vu._missing && !vu._parseError) {
    for (const c of vu.sourceCharacters || []) {
      if (c.label && raw.includes(`"${c.label}"`)) warnings.push(`target_shots 疑似残留源角色 label「${c.label}」(应只用目标 asset id/目标名)`);
    }
  }
}

// ── stage: units ──
async function vUnits(errors, warnings) {
  const j = await loadJson(P.units);
  if (j._missing) return errors.push(`缺文件: ${P.units}`);
  if (j._parseError) return errors.push(`generation_units.json 解析失败: ${j._parseError}`);
  if (j.schemaVersion !== "generation_units.v1") errors.push(`generation_units schemaVersion 应为 generation_units.v1,实为 ${j.schemaVersion}`);
  if (j.promptCoreVersion !== SHOTFUN_PROMPT_CORE_VERSION) errors.push(`generation_units 缺 promptCoreVersion=${SHOTFUN_PROMPT_CORE_VERSION}(请重跑 build-units)`);
  if (j.targetContractVersion !== SHOTFUN_TARGET_CONTRACT_VERSION) errors.push(`generation_units 缺 targetContractVersion=${SHOTFUN_TARGET_CONTRACT_VERSION}(请重跑 build-units)`);
  const acceptedReferenceVersions = new Set([REDRAW_SOURCE_REFERENCE_VERSION, "shotfun.redraw-source-reference.v1"]);
  if (!acceptedReferenceVersions.has(j.sourceReferencePolicyVersion)) errors.push(`generation_units 缺 sourceReferencePolicyVersion=${REDRAW_SOURCE_REFERENCE_VERSION}(请重跑 build-units)`);
  const units = j.units || [];
  if (!units.length) return errors.push("generation_units.units 为空");
  if (units.some((u) => u.sourceVideoRequired === true) && !existsSync(P.sourceVideo)) errors.push(`存在 Class B/D 视频参考单元，但缺源片视频 ${P.sourceVideo}`);
  const sourceVideoDuration = await sourceDuration();

  const tgt = await loadJson(P.target);
  const targetShotIds = new Set(tgt._missing || tgt._parseError ? [] : (tgt.shots || []).map((s) => s.id));
  const reg = await loadJson(P.registry);
  const assetIds = new Set(reg._missing || reg._parseError ? [] : (reg.assets || []).map((a) => a.id));

  const claimed = new Map(); // targetShotId → 认领它的 unit 数
  let sumSeconds = 0;
  for (const u of units) {
    const uid = u.unitId || u.id || "?";
    if (u.promptCoreVersion !== SHOTFUN_PROMPT_CORE_VERSION) errors.push(`unit ${uid}: promptCoreVersion 不是 ${SHOTFUN_PROMPT_CORE_VERSION}`);
    const sec = Number(u.durationSeconds ?? u.seconds);
    if (!Number.isFinite(sec)) errors.push(`unit ${uid}: durationSeconds/seconds 非数字`);
    else {
      sumSeconds += sec;
      if (!Number.isInteger(sec)) errors.push(`unit ${uid}: seconds=${sec} 不是整数(当前媒措Moving视频模型只吃整数秒,改成整数如 ${Math.round(sec)})`);
      if (sec < UNIT_MIN) errors.push(`unit ${uid}: ${sec}s < ${UNIT_MIN}s(当前模型下限,并入相邻同参考类单元)`);
      if (sec > UNIT_MAX) errors.push(`unit ${uid}: ${sec}s > ${UNIT_MAX}s(超模型上限,拆开)`);
    }
    const rs = String(u.referenceClass ?? u.refStrategy ?? "").trim().toUpperCase();
    if (!/^[ABCD]$/.test(rs)) errors.push(`unit ${uid}: 必须声明 A/B/C/D 参考分类，实为「${u.referenceClass ?? u.refStrategy}」`);
    if (rs === "B" && u.sourceVideoRequired !== true) errors.push(`unit ${uid}: Class B 必须 sourceVideoRequired=true`);
    if ((rs === "A" || rs === "C") && u.sourceVideoRequired === true) errors.push(`unit ${uid}: Class ${rs} 不得绑定源片视频`);
    if (u.sourceVideoRequired === true && u.sourceVideoMode !== "identity-suppressed") errors.push(`unit ${uid}: 视频参考必须为 identity-suppressed`);
    if (!acceptedReferenceVersions.has(u.sourceReferencePolicyVersion)) errors.push(`unit ${uid}: 缺 ${REDRAW_SOURCE_REFERENCE_VERSION}`);
    const sourceStart = Number(u?.sourceRange?.start), sourceEnd = Number(u?.sourceRange?.end);
    if (!Number.isFinite(sourceStart) || !Number.isFinite(sourceEnd) || sourceStart < 0 || sourceEnd <= sourceStart) {
      errors.push(`unit ${uid}: sourceRange 非法，无法追溯对应源片范围`);
    } else if (Number.isFinite(sourceVideoDuration) && sourceEnd > sourceVideoDuration + COVER_TOL) {
      errors.push(`unit ${uid}: sourceRange.end=${sourceEnd}s 超出源片时长 ${sourceVideoDuration.toFixed(2)}s`);
    }
    // ★Bug⑥修:每个 unit 必须至少认领 1 个 target shot(空认领的幽灵单元会白烧钱)。
    if (!(Array.isArray(u.targetShotIds) && u.targetShotIds.length)) errors.push(`unit ${uid}: targetShotIds 为空/缺失(空认领幽灵单元,会白烧钱)`);
    for (const tid of u.targetShotIds || []) {
      claimed.set(tid, (claimed.get(tid) || 0) + 1);
      if (targetShotIds.size && !targetShotIds.has(tid)) errors.push(`unit ${uid}: 认领的 ${tid} 不在 target_shots`);
    }
    for (const aid of u.assets || []) {
      if (assetIds.size && !assetIds.has(aid)) errors.push(`unit ${uid}: assets 引用 ${aid} 不在 asset_registry`);
      // 设定图候选与画布/动作脚本口径一致:扁平(契约位)+ 类型子目录(画布动作/旧数据落点)
      const cands = [join(P.images, `${aid}.png`), join(P.images, "角色", `${aid}.png`), join(P.images, "场景", `${aid}.png`), join(P.images, "道具", `${aid}.png`)];
      if (!cands.some((f) => existsSync(f))) errors.push(`unit ${uid}: 设定图缺失 ${cands[0]}(阶段④先出图)`);
    }
    const promptFile = u.promptTextPath || u.promptFile;
    if (promptFile) { const pf = join(dir, promptFile); if (!existsSync(pf) && !existsSync(promptFile)) errors.push(`unit ${uid}: promptFile 不存在 ${promptFile}`); }
    else errors.push(`unit ${uid}: 缺 promptTextPath/promptFile`);
  }
  // 每个 target shot 被且只被一个 unit 认领
  for (const tid of targetShotIds) { const n = claimed.get(tid) || 0; if (n === 0) errors.push(`target shot ${tid} 没有被任何 unit 认领(漏拍)`); else if (n > 1) errors.push(`target shot ${tid} 被 ${n} 个 unit 重复认领`); }
  for (const tid of claimed.keys()) if (targetShotIds.size && !targetShotIds.has(tid)) {/* 已在上面报过 */}
  // 秒数总和 ≈ 目标总时长
  if (!tgt._missing && !tgt._parseError) {
    const tdur = (tgt.shots || []).reduce((m, s) => Math.max(m, endOf(s) || 0), 0);
    if (tdur && Math.abs(sumSeconds - tdur) > Math.max(2, tdur * 0.15)) warnings.push(`units 秒数合计 ${sumSeconds}s 与目标总时长 ${tdur.toFixed(1)}s 差得多(检查打包)`);
  }
}

// ── stage: prompts ──
async function vPrompts(errors, warnings) {
  const j = await loadJson(P.units);
  if (j._missing || j._parseError) return errors.push("prompts 校验需 generation_units.json 先就绪");
  const manifest = await loadJson(P.promptManifest);
  if (manifest._missing) errors.push(`缺 prompt manifest: ${P.promptManifest}`);
  else if (manifest._parseError) errors.push(`prompt_manifest.json 解析失败: ${manifest._parseError}`);
  else if (![REDRAW_SOURCE_REFERENCE_VERSION, "shotfun.redraw-source-reference.v1"].includes(manifest.sourceReferencePolicyVersion)) errors.push(`prompt_manifest 缺 ${REDRAW_SOURCE_REFERENCE_VERSION}`);
  const manifestUnits = new Map((Array.isArray(manifest.units) ? manifest.units : []).map((u) => [u.unitId, u]));
  const tgt = await loadJson(P.target);
  const targetLang = (await loadJson(join(dir, "转绘", "localization_contract.json")))?.target?.language || "";
  for (const u of j.units || []) {
    const uid = u.unitId || u.id || "?";
    const promptFile = u.promptTextPath || u.promptFile;
    const pfAbs = promptFile ? (existsSync(join(dir, promptFile)) ? join(dir, promptFile) : promptFile) : join(P.promptsDir, `${uid}.prompt.txt`);
    if (!existsSync(pfAbs)) { errors.push(`unit ${uid}: 提示词文件缺失 ${pfAbs}`); continue; }
    const txt = await readFile(pfAbs, "utf8");
    if (!new RegExp(`^Prompt-Core-Version:\\s*${SHOTFUN_PROMPT_CORE_VERSION.replaceAll(".", "\\.")}\\s*$`, "mi").test(txt)) errors.push(`unit ${u.id}: 提示词缺版本标记 ${SHOTFUN_PROMPT_CORE_VERSION}(禁止提交旧/手写 prompt)`);
    if (!/Reference bindings\s*:/i.test(txt)) errors.push(`unit ${u.id}: 提示词缺 "Reference bindings:" 绑定块`);
    const sections = ["Target localization:", "Reference bindings:", "Continuity:", "Detailed local-time execution script:", "Negative constraints:"];
    const positions = sections.map((name) => txt.indexOf(name));
    if (positions.some((p) => p < 0) || positions.some((p, i) => i > 0 && p <= positions[i - 1])) errors.push(`unit ${u.id}: 提示词核心区块缺失或顺序错误(必须 overview→bindings→continuity→time script→negative)`);
    // @imageN 编号 ≤ 该 unit assets 数,且每个 asset 都被引用(Seedance 原生 @imageN 标记)
    const nAssets = (u.assets || []).length;
    const refs = [...txt.matchAll(/@image\s*(\d+)/gi)].map((m) => Number(m[1]));
    for (const n of refs) if (n < 1 || n > nAssets) errors.push(`unit ${u.id}: 提示词里 @image${n} 超出 assets 数(${nAssets})`);
    for (let i = 1; i <= nAssets; i++) if (!refs.includes(i)) errors.push(`unit ${u.id}: 已提交的第 ${i} 张资产(${u.assets[i - 1]})未在提示词绑定 @image${i}`);
    const rs = String(u.referenceClass ?? u.refStrategy ?? "").trim().toUpperCase();
    if (u.sourceVideoRequired === true) {
      if (!/@video\s*1\b/i.test(txt)) errors.push(`unit ${uid}: Class ${rs} 提示词缺源片参考 @video1`);
      for (const requiredText of ["required identity-suppressed source-video replication reference", "exact shot order", "Never use its actor face"])
        if (!txt.includes(requiredText)) errors.push(`unit ${uid}: 源片复刻规则缺「${requiredText}」`);
    } else if (/required identity-suppressed source-video replication reference/i.test(txt)) {
      errors.push(`unit ${uid}: Class ${rs} 不应声明源片视频参考`);
    }

    const manifestUnit = manifestUnits.get(uid);
    if (!manifestUnit) errors.push(`unit ${uid}: prompt_manifest 缺对应单元`);
    else {
      if ((manifestUnit.sourceVideoRequired === true) !== (u.sourceVideoRequired === true)) errors.push(`unit ${uid}: prompt_manifest.sourceVideoRequired 与 generation unit 不一致`);
      if (![REDRAW_SOURCE_REFERENCE_VERSION, "shotfun.redraw-source-reference.v1"].includes(manifestUnit.sourceReferencePolicyVersion)) errors.push(`unit ${uid}: prompt_manifest 缺 ${REDRAW_SOURCE_REFERENCE_VERSION}`);
      const sourceBinding = (Array.isArray(manifestUnit.assets) ? manifestUnit.assets : []).find((a) => a?.kind === "source-motion");
      if (u.sourceVideoRequired === true && (!sourceBinding || sourceBinding.mediaType !== "video" || sourceBinding.marker !== "@video1" || sourceBinding.required !== true)) errors.push(`unit ${uid}: prompt_manifest 必须有 required source-motion video 绑定并固定为 @video1`);
      if (u.sourceVideoRequired !== true && sourceBinding) errors.push(`unit ${uid}: Class ${rs} prompt_manifest 不得带 source-motion video`);
    }
    // 压字负向词
    if (!/no (subtitles|captions|text|watermark)/i.test(txt)) errors.push(`unit ${u.id}: 提示词缺压字负向词(no subtitles/captions/text/watermark)`);
    // 脏值
    if (/\b(NaN|undefined|null)\b/.test(txt)) errors.push(`unit ${u.id}: 提示词含 NaN/undefined/null 脏值`);
    if (/\bchar_[A-Za-z0-9_]+\b/.test(txt)) errors.push(`unit ${u.id}: 提示词里出现裸 asset id(char_XX)，动作主体必须使用目标人物名`);
    if (/barely\s+moves?|hardly\s+moves?|completely\s+still|hold(?:s|ing)?\s+still|static\s+pose|几乎不动|保持静止|完全静止/i.test(txt)) errors.push(`unit ${u.id}: 提示词含人物静态化指令(barely moves/保持静止)，会生成“像图片一样不动”的视频`);

    const detailStart = txt.indexOf("Detailed local-time execution script:");
    const detailEnd = txt.indexOf("Negative constraints:");
    const detail = detailStart >= 0 && detailEnd > detailStart ? txt.slice(detailStart, detailEnd) : "";
    const blockMatches = [...detail.matchAll(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)s:\s*(.+)$/gmi)];
    if (blockMatches.length !== (u.targetShotIds || []).length) errors.push(`unit ${u.id}: 本地时间执行块 ${blockMatches.length} 个，但 targetShotIds 有 ${(u.targetShotIds || []).length} 个；不得把多镜头压成概述`);
    let prevEnd = 0;
    for (const match of blockMatches) {
      const start = Number(match[1]), end = Number(match[2]), body = match[3];
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) errors.push(`unit ${u.id}: 本地时间块 ${match[1]}-${match[2]} 非法`);
      if (Math.abs(start - prevEnd) > 0.03) errors.push(`unit ${u.id}: 本地时间块不连续(${prevEnd.toFixed(2)}→${start.toFixed(2)})`);
      prevEnd = end;
      const requiredTokens = ["Action chain — start:", "beat 1", "body weight=", "hands=", "gaze=", "breath/mouth=", "visible consequence=", "Blocking/spatial relation:", "Performance:", "Framing/composition:", "Camera:", "Lighting/color/atmosphere:", "Dialogue mode:", "Audio/Foley/SFX:", "Transition:", "Must not misread:"];
      const missingTokens = requiredTokens.filter((token) => !body.includes(token));
      if (missingTokens.length) errors.push(`unit ${u.id} ${match[1]}-${match[2]}s: 缺 ShotFun 执行细节 ${missingTokens.slice(0, 5).join("/")}`);
      if (body.length < 500) errors.push(`unit ${u.id} ${match[1]}-${match[2]}s: 执行块仅 ${body.length} 字符，疑似概述而非完整动作脚本`);
      if (/\b(?:a|the|another)\s+(?:man|woman)\b/i.test(body)) errors.push(`unit ${u.id} ${match[1]}-${match[2]}s: 主动作疑使用 man/woman 泛称，必须用目标人物名`);
    }
    const sec = Number(u.seconds);
    if (blockMatches.length && Number.isFinite(sec) && Math.abs(prevEnd - sec) > 0.03) errors.push(`unit ${u.id}: 本地时间脚本只到 ${prevEnd.toFixed(2)}s，未覆盖 unit ${sec}s`);

    const spoken = [...detail.matchAll(/([A-Za-z][^.:]{0,80}) says (?:offscreen )?exactly in [^:]+:\s*"([^"]+)"/gi)].map((m) => `${m[1].trim().toLowerCase()}|${m[2].replace(/\s+/g, "").toLowerCase()}`);
    const duplicateSpoken = spoken.find((key, i) => spoken.indexOf(key) !== i);
    if (duplicateSpoken) errors.push(`unit ${u.id}: 同一人物同一句台词在执行脚本重复出现(${duplicateSpoken.slice(0, 80)})`);
    // 目标语言启发式:泰文/源语残留
    if (/[฀-๿]/.test(txt) && !/thai/i.test(targetLang)) warnings.push(`unit ${u.id}: 提示词含泰文字符,但目标语言是 ${targetLang || "?"}(疑源台词没重写)`);
    if (targetLang && /korean/i.test(targetLang) && !/[가-힣]/.test(txt)) warnings.push(`unit ${u.id}: 目标语言韩语,但提示词里没有韩文台词(检查对白是否已本地化)`);
  }
}

const STAGES = { "source-shots": vSource, "target-shots": vTarget, "units": vUnits, "prompts": vPrompts };

async function main() {
  const toRun = stage === "all" ? Object.keys(STAGES) : [stage];
  if (toRun.some((s) => !STAGES[s])) { console.error(`未知 stage: ${stage}。可选: ${Object.keys(STAGES).join(" | ")} | all`); process.exit(2); }
  let totalErr = 0;
  for (const s of toRun) {
    const errors = [], warnings = [];
    await STAGES[s](errors, warnings);
    console.log(`\n=== stage: ${s} ===`);
    if (!errors.length) console.log("  ✓ 通过");
    for (const e of errors) console.log(`  ✗ ${e}`);
    for (const w of warnings) console.log(`  ⚠ ${w}`);
    totalErr += errors.length;
  }
  if (totalErr) { console.error(`\n❌ 共 ${totalErr} 项硬错误,不许进烧钱阶段(暂停点D)。修完重跑。`); process.exit(1); }
  console.log(`\n✅ 全部通过(${toRun.join(", ")})。`);
}
main().catch((e) => { console.error("[validate-redraw] 异常:", e.message); process.exit(1); });
