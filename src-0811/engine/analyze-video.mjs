// 视频理解 CLI(★转绘核心新脚本)。先做本地切镜检测 → 按镜头密度规划 15–45 秒上下文 owner 单元 →
// 每个后续单元向前带 2 秒重叠 → 基础抽帧理解 → 对接触/手部/道具/多人/不确定动作做 4fps 局部复查 →
// 调 fanziai 多模态模型(/v1/chat/completions,帧图 + 固定理解 prompt)→ 每块出 part JSON →
// 按 owner 范围确定性合并成 video_understanding.json(源事实,不含任何目标字段)。
//
// 用法:
//   node analyze-video.mjs --video "<源片.mp4>" --out-dir "<源片分析/EP01>" [--episode EP01]
//        [--model claude-sonnet-4-6]   # 默认在册多模态(确定吃 image_url);probe-vision 探到更划算的再改
//        [--scale 480] [--scene-threshold 0.25]
//        [--transport inline|upload]   # inline=base64 data URL 进请求体;upload=帧先传公网 URL(超大时自动切)
//        [--units 1,3]                 # 只跑指定 unit(1 基,断点续跑/重跑单块);合并仍读盘上全部 part
//        [--prompt-file <理解prompt.md>]
// 环境:FANZI_BASE_URL、FANZI_KEY。ffmpeg/ffprobe 走 PATH。
import { writeFile, readFile, mkdir, readdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { run, probe } from "./lib/ff.mjs";
import { uploadLocalAsset } from "./lib/upload.mjs";
import { parseModelJson as robustParseJson } from "./lib/json-result.mjs"; // 鲁棒 JSON 解析(fenced/裸对象+修尾逗号/单引号/截断)
import { registerArtifact } from "./lib/project-state.mjs"; // 可选工程态(仅 --state-dir 时写)
import {
  ADAPTIVE_ANALYSIS_VERSION,
  DEFAULT_ANALYSIS_OPTIONS,
  planAdaptiveAnalysisUnits,
  collectDenseReviewRanges,
  batchDenseRanges,
  mergeDenseShotRepairs,
} from "./lib/adaptive-analysis.mjs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const video = arg("video");
const outDir = arg("out-dir");
const episode = arg("episode", "EP01");
const stateDir = arg("state-dir", ""); // 可选工程态:给了就登记视频理解结果 artifact
const model = arg("model", "claude-sonnet-4-6");
const ANALYSIS_PROMPT_VERSION = "shotfun.video-understanding.v3";
const DENSE_REVIEW_PROMPT_VERSION = "shotfun.video-dense-review.v1";
const scale = Math.max(180, Number(arg("scale", "480")) || 480);
const sceneThreshold = Math.min(0.95, Math.max(0.01, Number(arg("scene-threshold", "0.25")) || 0.25));
let transport = arg("transport", "inline");
const promptFile = arg("prompt-file", "");
const onlyUnits = (arg("units", "") || "").split(",").map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n >= 1);

const base = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
const key = process.env.FANZI_KEY || "";

if (!video || !outDir) { console.error("用法: --video <源片.mp4> --out-dir <源片分析/EP01> [--model claude-sonnet-4-6] …"); process.exit(2); }
if (!base || !key) { console.error("缺环境变量 FANZI_BASE_URL / FANZI_KEY"); process.exit(2); }
if (!existsSync(video)) { console.error(`源视频不存在: ${video}`); process.exit(1); }

// chat/completions 请求体软上限(超过就降档/切 upload)。非视频端点,给 4MB 富余;仍超才 upload。
const MAX_INLINE_BYTES = 4_000_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEFAULT_UNDERSTANDING_PROMPT = `你是专业的短剧视频拆解分析师。下面给你一段短剧视频里【一个时间片段】的高密度等间隔抽帧(按时间先后排列),以及每帧对应的绝对时间戳(相对整片开头,单位秒)。请只根据画面客观描述,输出这一片段的结构化理解。

严格要求:
- 只描述你在帧里真正看到的:人物、场景、动作、走位、镜头。看不清/不确定的写进 uncertainty,不要编。
- 动作不能只写某一帧的静态姿势。必须按【起点状态→动作过程→可见结果/结束状态】记录；拿出、伸手、触碰、抓握、移动、递交、接住、放下、起身、转身、进出画等短动作都不能压缩成静态结果。
- 每个动作 beat 必须写清 actor、动作动词、接触方式、身体重心、手部动作、视线、呼吸/嘴部状态和可见后果。没有接触/手部/对白时明确写“无/不适用”，不能省字段。
- 表演必须写成可见行为：眼神焦点、眼睑、嘴部、呼吸、姿态张力、手势节奏及情绪从什么状态变到什么状态；禁止只写“伤心/冷漠/紧张”等抽象情绪词。
- 逐镜头保留：站位/距离/移动路径/可见可听关系、景别与构图、机位和运镜起终点、光源与色彩、对白/环境音/接触音、切换方式、叙事功能，以及最容易被模型误读的动作。
- 时间戳一律用【绝对秒】(就是给你的帧时间戳所在的时间线),shots 的 start/end 落在本片段时间范围内、首尾相连不留真空。
- 台词来源(重要):很多短剧带烧录硬字幕。请逐帧读出画面中出现的字幕/招牌/可见文字,连同其大致时间戳,放进 dialogue(via:"ocr")与 visibleText。听不到声音,拿不到的台词就据画面推断并标 via:"inferred",宁缺毋滥。
- 人物/场景/道具用简短中文 label 指代(如"女主/穿白大褂的医生""医院走廊""婚戒");shots 里用 characterLabels/sceneLabel/propLabels 引用【完全相同的 label 字符串】,方便跨片段合并和定位道具动作。
- 只输出 JSON,不要任何解释文字、不要 markdown 代码围栏。

JSON 结构(本片段):
{
  "unitSummary": "本片段中文剧情摘要(谁对谁做了什么)",
  "characters": [{"label":"女主","appearance":"外貌/发型/服装客观描述","bestFrameAt": 12.4}],
  "scenes": [{"label":"医院走廊","description":"环境客观描述"}],
  "props": [{"label":"婚戒","description":"关键道具描述"}],
  "visibleText": [{"at": 3.2, "text":"画面里的文字原文", "kind":"sign|subtitle|other"}],
  "shots": [{
    "start": 0.0, "end": 4.2,
    "sceneLabel": "医院走廊",
    "characterLabels": ["女主"],
    "propLabels": ["婚戒"],
    "visualAction": "兼容摘要：客观动作与画面变化，不得替代 actionSequence",
    "actionSequence": {
      "startState": "动作开始前人物/道具的可见状态",
      "beats": [{
        "timing": "相对本镜头的早段/中段/晚段或可见时间范围",
        "actor": "稳定人物 label 或物体",
        "action": "明确物理动词和动作过程",
        "contact": "触碰/抓握/支撑/交接方式；没有就写无",
        "bodyWeight": "重心、受力、姿态变化；不适用就明确写不适用",
        "handAction": "左右手分别做什么；没有手部就写无",
        "gaze": "看向谁/哪里及变化",
        "breathing": "呼吸、嘴部、说话或静默状态",
        "visibleConsequence": "动作造成的可见结果"
      }],
      "endState": "动作结束后人物/道具的明确状态，供下一镜头衔接"
    },
    "blocking": "兼容摘要：站位/距离/朝向/视线",
    "blockingSpatialRelation": "人物与人物、人物与道具、人物与镜头的站位、距离、移动路径、视线、谁能看见/听见谁",
    "performanceState": {
      "objective": "人物此刻可表演的行动目标；无人镜头写不适用",
      "posture": "姿态和肌肉/身体张力",
      "eyes": "视线焦点与眼球变化",
      "eyelids": "眨眼、睁闭、眼睑状态",
      "mouth": "嘴部、唇部、说话/静默状态",
      "breathing": "呼吸节奏及变化",
      "emotionChange": "用可见行为描述前后变化",
      "gestureRhythm": "手势和动作节奏"
    },
    "camera": "兼容摘要：景别/机位/运镜",
    "framingComposition": "景别、主体画面位置、前中后景、景深、构图关系",
    "cameraMovement": "机位高度/角度、稳定方式、运镜类型、速度、起始构图和结束构图",
    "lightingColor": "可见光源、方向、软硬、明暗对比、色温/色彩、环境气氛",
    "dialogue": [{"speaker":"女主", "text":"台词原文(原语言,不要翻译)", "via":"ocr|asr|inferred"}],
    "audioObservation": "对白状态、呼吸、环境声、接触声、脚步、衣料声和其他可见事件对应音效",
    "postProductionTransitions": "入镜/出镜、硬切/叠化/闪切/遮挡转场或连续长镜头",
    "storyFunction": "本镜头改变了什么、为下一镜头交接什么",
    "mustNotMisread": ["具体误读禁令；例如不是静止摆拍、不是手一直压住文件，而是拿出→移动→放下"],
    "uncertainty": "本镜头看不清或存疑之处;没有就空字符串"
  }]
}`;

// 一个 unit 的帧时间戳。必须与抽帧命令 `-ss start -t span -vf fps=frameCount/span` 的真实采样对齐:
//   ffmpeg 的 fps 滤镜配 input-seek 是【左对齐等速采样】——第 0 帧就落在 seek 点(= unit.start),
//   帧 i 的绝对时间 = start + i*(span/plannedCount)。步长用计划帧数(=fps 分母),不用实际吐帧 count:
//   ffmpeg 偶发多吐 1 帧时 count=N+1,用 span/count 会把每帧标早;用固定步长则第 N 帧正好落在 end。
//   (原中点公式 (i+0.5)*span/N 会让声明时间系统性偏晚半个间隔,经真机 ffmpeg 8.1.1 实测证伪,已改。)
function frameTimestamps(unit, count) {
  const span = unit.end - unit.start;
  const plannedCount = Math.max(1, Number(unit.frameCount) || count || 1);
  const step = Number(unit.samplingFps) > 0 ? 1 / Number(unit.samplingFps) : span / plannedCount;
  const ts = [];
  for (let i = 0; i < count; i++) ts.push(+Math.min(unit.start + i * step, unit.end).toFixed(3));
  return ts;
}

// 本地免费切镜检测。失败只会退化为空切镜表，不阻断后续理解。
async function detectSceneCuts(duration) {
  const filter = `select=gt(scene\\,${sceneThreshold.toFixed(3)}),showinfo`;
  const r = await run("ffmpeg", ["-hide_banner", "-loglevel", "info", "-i", video, "-an", "-sn", "-vf", filter, "-f", "null", "-"]);
  if (r.spawnError || r.code !== 0) {
    console.warn(`[analyze] ⚠ 本地切镜检测失败，按无切镜表继续:${(r.err || "").split("\n").slice(-2).join(" ")}`);
    return [];
  }
  const cuts = [];
  const re = /pts_time:\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))/g;
  let m;
  while ((m = re.exec(r.err || ""))) {
    const at = Number(m[1]);
    if (Number.isFinite(at) && at > 0.05 && at < duration - 0.05) cuts.push(+at.toFixed(3));
  }
  return [...new Set(cuts)].sort((a, b) => a - b);
}

// 从模型回答里剥出 JSON(容忍 ```json 围栏 / 前后废话)。
function parseModelJson(text) {
  if (!text) return null;
  // 委托给鲁棒解析器(engine/lib/json-result.mjs):比原简版多修尾逗号/单引号/截断补闭合,
  // 治"模型返回带小瑕疵 JSON → 整块理解 0 结果"。保持"返回解析值或 null"的调用契约不变。
  const r = robustParseJson(text);
  if (!r || !r.ok) return null;
  if (r.risk === "high") { console.warn("[analyze] ⚠ P2-09:模型 JSON 高风险修复,不采用(当解析失败→重试该 unit)"); return null; } // 生产默认拒绝高风险修复
  return r.data;
}
function extractReply(body) {
  const msg = body?.choices?.[0]?.message;
  if (typeof msg?.content === "string") return msg.content;
  if (Array.isArray(msg?.content)) return msg.content.map((p) => (typeof p === "string" ? p : p?.text || "")).join("");
  return body?.choices?.[0]?.text || "";
}

async function callModel(contentParts, timeoutMs = 180000, maxTokens = 12000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const resp = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "user", content: contentParts }], max_tokens: maxTokens, temperature: 0.1 }),
      signal: ac.signal,
    });
    const text = await resp.text();
    let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { ok: resp.ok, status: resp.status, body: parsed };
  } catch (e) {
    return { ok: false, status: 0, body: null, error: e.name === "AbortError" ? `超时 ${timeoutMs}ms` : `${e.name}: ${e.message}` };
  } finally { clearTimeout(timer); }
}

// 抽一个 unit 的帧 → 返回 [{file, at}]。
async function extractFrames(unit, unitFrameDir) {
  await mkdir(unitFrameDir, { recursive: true });
  // 清掉旧帧(重跑该 unit 时)
  for (const f of (await readdir(unitFrameDir).catch(() => []))) if (/^f_\d+\.jpg$/i.test(f)) await rm(join(unitFrameDir, f), { force: true });
  const span = Math.max(0.2, unit.end - unit.start);
  const frameCount = Math.max(1, Number(unit.frameCount) || 1);
  const fps = Number(unit.samplingFps) > 0 ? Number(unit.samplingFps) : frameCount / span;
  const r = await run("ffmpeg", [
    "-y", "-ss", String(unit.start), "-t", String(span), "-i", video,
    "-vf", `fps=${fps.toFixed(6)},scale=-2:${scale}`, "-q:v", "5",
    join(unitFrameDir, "f_%03d.jpg"),
  ]);
  if (r.spawnError) throw new Error(`找不到 ffmpeg: ${r.err}`);
  const files = (await readdir(unitFrameDir)).filter((f) => /^f_\d+\.jpg$/i.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!files.length) throw new Error(`unit ${unit.index} 抽帧为空:\n${(r.err || "").split("\n").slice(-6).join("\n")}`);
  const ts = frameTimestamps(unit, files.length);
  return files.map((file, i) => ({ file: join(unitFrameDir, file), at: ts[i] }));
}

// 把帧组装成 content parts(inline base64 或 upload URL,带软上限自动降档)。
async function buildContentParts(unit, frames, systemPrompt) {
  const header = `【时间片段】unit ${unit.index}: 分析上下文 ${unit.start.toFixed(2)}s – ${unit.end.toFixed(2)}s；本单元负责(owner) ${unit.ownerStart.toFixed(2)}s – ${unit.ownerEnd.toFixed(2)}s；以上均为整片绝对时间线。共 ${frames.length} 帧，时间戳依次为: ${frames.map((f) => f.at.toFixed(2)).join(", ")}。上下文重叠用于理解动作衔接；请完整分析所见镜头，合并时由程序按 owner 范围去重。请按上面 JSON 结构只输出本片段的 JSON。`;
  return buildImageContentParts(frames, `${systemPrompt}\n\n${header}`, `unit ${unit.index}`);
}

async function buildImageContentParts(frames, promptText, label) {
  let useUpload = transport === "upload";
  // 先按当前策略估算 inline 体积
  const bufs = await Promise.all(frames.map((f) => readFile(f.file)));
  const inlineBytes = bufs.reduce((s, b) => s + Math.ceil((b.byteLength * 4) / 3) + 40, 0);
  if (!useUpload && inlineBytes > MAX_INLINE_BYTES) {
    console.warn(`[analyze] ${label} inline 约 ${(inlineBytes / 1e6).toFixed(1)}MB 超 ${(MAX_INLINE_BYTES / 1e6)}MB → 自动切 upload 传输`);
    useUpload = true;
  }
  const imageParts = [];
  for (let i = 0; i < frames.length; i++) {
    if (useUpload) {
      const url = await uploadLocalAsset(frames[i].file, { base, key });
      imageParts.push({ type: "image_url", image_url: { url } });
    } else {
      imageParts.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${bufs[i].toString("base64")}` } });
    }
  }
  return [{ type: "text", text: promptText }, ...imageParts];
}

const FORCE_REANALYZE = process.argv.includes("--force"); // P1-05:--force 才强制重跑已完成单元
const requiredText = (value) => typeof value === "string" && value.trim().length > 0;
const requiredObjectText = (value, keys) => value && typeof value === "object" && !Array.isArray(value) && keys.every((key) => requiredText(value[key]));
function shotDetailErrors(sh, index) {
  const at = `shots[${index}]`;
  const errors = [];
  const start = Number(sh?.start ?? sh?.timeRange?.start ?? sh?.timeRange?.startSeconds);
  const end = Number(sh?.end ?? sh?.timeRange?.end ?? sh?.timeRange?.endSeconds);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) errors.push(`${at}.start/end 无效`);
  const seq = sh?.actionSequence;
  if (!seq || typeof seq !== "object" || Array.isArray(seq)) errors.push(`${at}.actionSequence 缺对象`);
  else {
    if (!requiredText(seq.startState)) errors.push(`${at}.actionSequence.startState 为空`);
    if (!requiredText(seq.endState)) errors.push(`${at}.actionSequence.endState 为空`);
    if (!Array.isArray(seq.beats) || !seq.beats.length) errors.push(`${at}.actionSequence.beats 为空`);
    else for (let i = 0; i < seq.beats.length; i++) {
      const beat = seq.beats[i];
      const keys = ["timing", "actor", "action", "contact", "bodyWeight", "handAction", "gaze", "breathing", "visibleConsequence"];
      if (!requiredObjectText(beat, keys)) errors.push(`${at}.actionSequence.beats[${i}] 缺完整动作/接触/重心/手部/视线/呼吸/结果`);
    }
  }
  const performanceKeys = ["objective", "posture", "eyes", "eyelids", "mouth", "breathing", "emotionChange", "gestureRhythm"];
  if (!requiredObjectText(sh?.performanceState, performanceKeys)) errors.push(`${at}.performanceState 不完整`);
  for (const key of ["blockingSpatialRelation", "framingComposition", "cameraMovement", "lightingColor", "audioObservation", "postProductionTransitions", "storyFunction"]) {
    if (!requiredText(sh?.[key])) errors.push(`${at}.${key} 为空`);
  }
  if (!Array.isArray(sh?.mustNotMisread) || !sh.mustNotMisread.some(requiredText)) errors.push(`${at}.mustNotMisread 为空`);
  return errors;
}
function partDetailErrors(json) {
  if (!json || !Array.isArray(json.shots) || !json.shots.length) return ["缺 shots"];
  return json.shots.flatMap(shotDetailErrors);
}
function partRangeErrors(json, unit) {
  return (Array.isArray(json?.shots) ? json.shots : []).flatMap((shot, index) => {
    const start = Number(shot?.start ?? shot?.timeRange?.start ?? shot?.timeRange?.startSeconds);
    const end = Number(shot?.end ?? shot?.timeRange?.end ?? shot?.timeRange?.endSeconds);
    return Number.isFinite(start) && Number.isFinite(end) && start >= unit.start - 0.5 && end <= unit.end + 0.5 ? [] : [`shots[${index}] 未使用本 unit 绝对时间`];
  });
}
const shotStart = (shot) => Number(shot?.start ?? shot?.timeRange?.start ?? shot?.timeRange?.startSeconds);
const shotEnd = (shot) => Number(shot?.end ?? shot?.timeRange?.end ?? shot?.timeRange?.endSeconds);
const shotMidpoint = (shot) => (shotStart(shot) + shotEnd(shot)) / 2;
const overlapsRange = (shot, range) => shotEnd(shot) > range.start && shotStart(shot) < range.end;
const sameAt = (a, b) => Math.abs(Number(a) - Number(b)) < 0.002;

function unitPlanMeta(unit) {
  return {
    start: unit.start, end: unit.end,
    ownerStart: unit.ownerStart, ownerEnd: unit.ownerEnd,
    overlapBeforeSeconds: unit.overlapBeforeSeconds,
    density: unit.density, baselineFps: unit.baselineFps,
    frameCount: unit.frameCount, cutTimes: unit.cutTimes,
  };
}

function stampBasePart(json, unit) {
  return {
    ...json,
    _unit: unit.index,
    _range: { start: unit.start, end: unit.end },
    _ownerRange: { start: unit.ownerStart, end: unit.ownerEnd },
    _promptVersion: ANALYSIS_PROMPT_VERSION,
    _adaptiveAnalysisVersion: ADAPTIVE_ANALYSIS_VERSION,
    _analysisPlan: unitPlanMeta(unit),
  };
}

function isBaseCompatible(part, unit) {
  return part?._promptVersion === ANALYSIS_PROMPT_VERSION
    && part?._adaptiveAnalysisVersion === ADAPTIVE_ANALYSIS_VERSION
    && Number(part?._unit) === unit.index
    && sameAt(part?._range?.start, unit.start)
    && sameAt(part?._range?.end, unit.end)
    && sameAt(part?._ownerRange?.start, unit.ownerStart)
    && sameAt(part?._ownerRange?.end, unit.ownerEnd)
    && Number(part?._analysisPlan?.frameCount) === unit.frameCount
    && partDetailErrors(part).length === 0;
}

function isFinalReusable(part, unit) {
  return isBaseCompatible(part, unit) && ["complete", "not-needed"].includes(part?._denseReview?.status);
}

function isShotOwnedByUnit(shot, unit) {
  const midpoint = shotMidpoint(shot);
  return Number.isFinite(midpoint) && midpoint >= unit.ownerStart && midpoint < unit.ownerEnd;
}

async function readJsonIfValid(path) {
  if (!existsSync(path)) return null;
  try { return JSON.parse(await readFile(path, "utf8")); } catch { return null; }
}

async function analyzeBaseUnit(unit, frameRootDir, basePartsDir, systemPrompt) {
  const fileName = `part-${String(unit.index).padStart(3, "0")}.json`;
  const basePath = join(basePartsDir, fileName);
  if (!FORCE_REANALYZE) {
    const cached = await readJsonIfValid(basePath);
    if (isBaseCompatible(cached, unit)) {
      console.log(`[analyze] ⏭ unit ${unit.index} 复用基础理解缓存，不重复付费`);
      return cached;
    }
  }

  const unitFrameDir = join(frameRootDir, `unit-${String(unit.index).padStart(3, "0")}`, "base");
  const frames = await extractFrames(unit, unitFrameDir);
  const content = await buildContentParts(unit, frames, systemPrompt);
  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await callModel(content);
    if (!r.ok) { lastErr = r.error || `HTTP ${r.status}: ${JSON.stringify(r.body).slice(0, 200)}`; await sleep(Math.min(3000 * attempt, 12000)); continue; }
    const json = parseModelJson(extractReply(r.body));
    if (json && Array.isArray(json.shots)) {
      const detailErrors = [...partDetailErrors(json), ...partRangeErrors(json, unit)];
      if (detailErrors.length) {
        lastErr = `动作理解结构不完整: ${detailErrors.slice(0, 4).join("；")}`;
        console.warn(`[analyze] unit ${unit.index} 第 ${attempt} 次基础结果被质量闸拒绝: ${lastErr}`);
        await sleep(2000);
        continue;
      }
      const stamped = stampBasePart(json, unit);
      await writeFile(basePath, JSON.stringify(stamped, null, 2), "utf8");
      console.log(`[analyze] ✓ unit ${unit.index} 基础理解 ${json.shots.length} 镜头，已先落独立缓存`);
      return stamped;
    }
    lastErr = "模型没返回可解析的 JSON(或缺 shots)";
    await sleep(2000);
  }
  throw new Error(`unit ${unit.index} 基础分析失败: ${lastErr}`);
}

async function extractDenseBatchFrames(unit, ranges, denseFrameDir) {
  const frames = [];
  for (let i = 0; i < ranges.length; i++) {
    const range = ranges[i];
    const rangeUnit = {
      index: unit.index,
      start: range.start,
      end: range.end,
      samplingFps: DEFAULT_ANALYSIS_OPTIONS.denseReviewFps,
      frameCount: Math.max(1, Math.ceil((range.end - range.start) * DEFAULT_ANALYSIS_OPTIONS.denseReviewFps)),
    };
    const rangeDir = join(denseFrameDir, `range-${String(i + 1).padStart(2, "0")}`);
    frames.push(...await extractFrames(rangeUnit, rangeDir));
  }
  return frames.sort((a, b) => a.at - b.at);
}

function denseReviewPrompt(unit, ranges, frames, basePart) {
  const relevantShots = (basePart.shots || []).filter((shot) => ranges.some((range) => overlapsRange(shot, range)));
  return `你是短剧源片动作连续性复查员。这不是重写剧情，而是利用 4fps 高密度帧修正基础分析漏掉的短动作、接触和表演变化。

复查范围(整片绝对秒):${JSON.stringify(ranges)}
本 unit owner 范围:${unit.ownerStart.toFixed(3)}-${unit.ownerEnd.toFixed(3)}s
帧时间戳:${frames.map((frame) => frame.at.toFixed(3)).join(", ")}
基础分析待复查镜头:${JSON.stringify(relevantShots)}

硬要求:
- 只输出复查范围内修正后的完整 shots；所有 start/end 必须是整片绝对时间，不能改成局部 0 秒起算。
- 每个镜头必须保留完整字段:sceneLabel、characterLabels、propLabels、visualAction、blocking、blockingSpatialRelation、camera、framingComposition、cameraMovement、lightingColor、dialogue、audioObservation、postProductionTransitions、storyFunction、mustNotMisread、uncertainty。
- actionSequence 必须写 startState → beats → endState；每个 beat 必须有 timing、actor、action、contact、bodyWeight、handAction、gaze、breathing、visibleConsequence。
- performanceState 必须有 objective、posture、eyes、eyelids、mouth、breathing、emotionChange、gestureRhythm。
- 重点核对手从哪里开始、接触何物、抓握/交接/放开顺序、身体受力和重心、视线/眼睑/嘴部/呼吸变化、人物进出画、道具最终位置。看不清写 uncertainty，不得脑补。
- 起点、过程、可见结果都要写清；禁止把前两三秒写成静止摆拍，禁止用抽象情绪词替代可见表演。
- 只输出 JSON，不要 markdown。结构:{"shots":[完整镜头对象...]}
Prompt-Version:${DENSE_REVIEW_PROMPT_VERSION}`;
}

function denseRepairErrors(json, ranges, unit) {
  const errors = partDetailErrors(json);
  if (!Array.isArray(json?.shots)) return errors;
  for (let i = 0; i < json.shots.length; i++) {
    const shot = json.shots[i];
    const start = shotStart(shot), end = shotEnd(shot), midpoint = shotMidpoint(shot);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) errors.push(`shots[${i}] 时间无效`);
    else if (start < unit.start - 0.05 || end > unit.end + 0.05) errors.push(`shots[${i}] 超出 unit 绝对时间范围`);
    if (!ranges.some((range) => midpoint >= range.start && midpoint <= range.end)) errors.push(`shots[${i}] 不属于复查范围`);
  }
  for (const range of ranges) {
    const covering = json.shots.filter((shot) => overlapsRange(shot, range));
    if (!covering.length) errors.push(`复查范围 ${range.start}-${range.end}s 无返回镜头`);
    else {
      const coveredStart = Math.min(...covering.map(shotStart));
      const coveredEnd = Math.max(...covering.map(shotEnd));
      if (coveredStart > range.start + 0.6 || coveredEnd < range.end - 0.6) errors.push(`复查范围 ${range.start}-${range.end}s 覆盖不完整`);
    }
  }
  return errors;
}

async function analyzeDenseBatch(unit, batchIndex, ranges, basePart, denseFrameRoot) {
  const batchDir = join(denseFrameRoot, `batch-${String(batchIndex).padStart(2, "0")}`);
  const frames = await extractDenseBatchFrames(unit, ranges, batchDir);
  const prompt = denseReviewPrompt(unit, ranges, frames, basePart);
  const content = await buildImageContentParts(frames, prompt, `unit ${unit.index} dense ${batchIndex}`);
  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await callModel(content, 180000, 10000);
    if (!r.ok) { lastErr = r.error || `HTTP ${r.status}: ${JSON.stringify(r.body).slice(0, 200)}`; await sleep(Math.min(3000 * attempt, 12000)); continue; }
    const json = parseModelJson(extractReply(r.body));
    const errors = denseRepairErrors(json, ranges, unit);
    if (!errors.length) return json;
    lastErr = `局部复查结构不完整:${errors.slice(0, 4).join("；")}`;
    console.warn(`[analyze] unit ${unit.index} dense ${batchIndex} 第 ${attempt} 次被质量闸拒绝:${lastErr}`);
    await sleep(2000);
  }
  throw new Error(lastErr || "局部复查没有返回有效 JSON");
}

async function analyzeUnit(unit, frameRootDir, partsDir, basePartsDir, systemPrompt) {
  const fileName = `part-${String(unit.index).padStart(3, "0")}.json`;
  const partPath = join(partsDir, fileName);
  if (!FORCE_REANALYZE) {
    const cached = await readJsonIfValid(partPath);
    if (isFinalReusable(cached, unit)) {
      console.log(`[analyze] ⏭ unit ${unit.index} 已完成自适应理解和局部复查，跳过(省钱)`);
      return cached;
    }
  }

  const basePart = await analyzeBaseUnit(unit, frameRootDir, basePartsDir, systemPrompt);
  const ownerPart = { ...basePart, shots: (basePart.shots || []).filter((shot) => isShotOwnedByUnit(shot, unit)) };
  const denseRanges = collectDenseReviewRanges(ownerPart, unit);
  const replacementRanges = collectDenseReviewRanges(ownerPart, unit, { paddingSeconds: 0 });
  if (!denseRanges.length) {
    const finalPart = { ...basePart, _denseReview: { version: DENSE_REVIEW_PROMPT_VERSION, status: "not-needed", fps: DEFAULT_ANALYSIS_OPTIONS.denseReviewFps, ranges: [], batches: [] } };
    await writeFile(partPath, JSON.stringify(finalPart, null, 2), "utf8");
    console.log(`[analyze] ✓ unit ${unit.index} 无需局部加密复查`);
    return finalPart;
  }

  const batches = batchDenseRanges(denseRanges);
  const repairs = [], succeededRanges = [], batchMeta = [];
  const denseFrameRoot = join(frameRootDir, `unit-${String(unit.index).padStart(3, "0")}`, "dense");
  for (let i = 0; i < batches.length; i++) {
    try {
      const repair = await analyzeDenseBatch(unit, i + 1, batches[i], basePart, denseFrameRoot);
      repairs.push(repair);
      succeededRanges.push(...batches[i]);
      batchMeta.push({ index: i + 1, status: "complete", ranges: batches[i], shotCount: repair.shots.length });
      console.log(`[analyze] ✓ unit ${unit.index} 局部复查 ${i + 1}/${batches.length}`);
    } catch (e) {
      batchMeta.push({ index: i + 1, status: "failed", ranges: batches[i], error: e.message });
      console.warn(`[analyze] ⚠ unit ${unit.index} 局部复查 ${i + 1}/${batches.length} 失败，保留基础分析且不重复支付主分析:${e.message}`);
    }
  }
  const failedCount = batchMeta.filter((batch) => batch.status === "failed").length;
  // 一个长动作可能被拆进多个 dense batch；任一批失败时不做局部拼接，避免基础镜头与修复镜头重叠或留下时间洞。
  // 已完成的基础分析仍完整落盘，下次只会重试 dense，不会重复支付主分析。
  const merged = failedCount === 0 ? mergeDenseShotRepairs(basePart, repairs, replacementRanges) : { ...basePart };
  merged._denseReview = {
    version: DENSE_REVIEW_PROMPT_VERSION,
    status: failedCount === 0 ? "complete" : failedCount === batchMeta.length ? "failed" : "partial",
    fps: DEFAULT_ANALYSIS_OPTIONS.denseReviewFps,
    ranges: denseRanges,
    replacementRanges,
    reviewedRanges: succeededRanges,
    repairedShotCount: failedCount === 0 ? repairs.reduce((sum, repair) => sum + repair.shots.length, 0) : 0,
    batches: batchMeta,
  };
  await writeFile(partPath, JSON.stringify(merged, null, 2), "utf8");
  console.log(`[analyze] ✓ unit ${unit.index} 完成:${merged.shots.length} 镜头，dense ${batchMeta.length - failedCount}/${batchMeta.length}`);
  return merged;
}

// ── 确定性合并:读盘上全部 part → 按 label 归并 + 全局分配 id ──
const norm = (s) => (s || "").trim().replace(/\s+/g, " ");
function mergeAll(parts, meta) {
  const charMap = new Map(); // label → {id,label,appearance,bestFrameAt,seenIn:Set}
  const sceneMap = new Map();
  const propMap = new Map();
  const textList = [];
  let sc = 0, ss = 0, sp = 0, vt = 0;
  const summaries = [];
  const allShots = [];

  // ★Bug⑧修:模型返回的畸形 part(把数组字段写成字符串/对象)不能让整轮合并崩。统一用 arr() 强制成数组再迭代。
  const arr = (x) => (Array.isArray(x) ? x : []);
  for (const p of arr(parts).sort((a, b) => (a._unit || 0) - (b._unit || 0))) {
    const ownerStart = Number(p?._ownerRange?.start ?? p?._range?.start ?? 0);
    const ownerEnd = Number(p?._ownerRange?.end ?? p?._range?.end ?? meta.duration);
    if (p && p.unitSummary) summaries.push(`【${ownerStart.toFixed(0)}-${ownerEnd.toFixed(0)}s】${p.unitSummary}`);
    for (const c of arr(p && p.characters)) {
      if (!c || typeof c !== "object") continue;
      const k = norm(c.label); if (!k) continue;
      if (!charMap.has(k)) charMap.set(k, { id: `SC${String(++sc).padStart(3, "0")}`, label: c.label, appearance: c.appearance || "", bestFrameAt: Number(c.bestFrameAt) || undefined, seenIn: new Set() });
      else { const e = charMap.get(k); if ((c.appearance || "").length > (e.appearance || "").length) e.appearance = c.appearance; }
    }
    for (const s of arr(p && p.scenes)) { if (!s || typeof s !== "object") continue; const k = norm(s.label); if (k && !sceneMap.has(k)) sceneMap.set(k, { id: `SS${String(++ss).padStart(3, "0")}`, label: s.label, description: s.description || "" }); }
    for (const pr of arr(p && p.props)) { if (!pr || typeof pr !== "object") continue; const k = norm(pr.label); if (k && !propMap.has(k)) propMap.set(k, { id: `SP${String(++sp).padStart(3, "0")}`, label: pr.label, description: pr.description || "" }); }
    for (const t of arr(p && p.visibleText)) {
      const at = Number(t?.at);
      if (t && t.text && Number.isFinite(at) && at >= ownerStart && at < ownerEnd) textList.push({ id: `VT${String(++vt).padStart(3, "0")}`, at, text: t.text, kind: t.kind || "other" });
    }
    for (const sh of arr(p && p.shots)) {
      const midpoint = shotMidpoint(sh);
      if (sh && typeof sh === "object" && Number.isFinite(midpoint) && midpoint >= ownerStart && midpoint < ownerEnd) allShots.push(sh);
    }
  }

  // 镜头:按 start 排序,全局编号,label→id 重映射
  allShots.sort((a, b) => (Number(a.start) || 0) - (Number(b.start) || 0));
  const shots = allShots.map((sh, i) => {
    const id = `${meta.episodeId}_S${String(i + 1).padStart(3, "0")}`;
    const sceneId = sceneMap.get(norm(sh.sceneLabel))?.id || "";
    const characterIds = arr(sh.characterLabels).map((l) => charMap.get(norm(l))?.id).filter(Boolean);
    const propIds = arr(sh.propLabels).map((l) => propMap.get(norm(l))?.id).filter(Boolean);
    for (const cid of characterIds) { const c = [...charMap.values()].find((x) => x.id === cid); if (c) c.seenIn.add(id); }
    return {
      id, timeRange: { start: Number(sh.start) || 0, end: Number(sh.end) || 0 },
      sceneId, characterIds, propIds,
      visualAction: sh.visualAction || "", actionSequence: sh.actionSequence || null,
      blocking: sh.blocking || "", blockingSpatialRelation: sh.blockingSpatialRelation || sh.blocking || "",
      performanceState: sh.performanceState || null,
      camera: sh.camera || "", framingComposition: sh.framingComposition || sh.camera || "",
      cameraMovement: sh.cameraMovement || sh.camera || "", lightingColor: sh.lightingColor || "",
      dialogue: arr(sh.dialogue).filter((d) => d && typeof d === "object").map((d) => ({ speaker: charMap.get(norm(d.speaker))?.id || d.speaker || "", text: d.text || "", via: d.via || "inferred" })),
      audioObservation: sh.audioObservation || "", postProductionTransitions: sh.postProductionTransitions || "",
      storyFunction: sh.storyFunction || "", mustNotMisread: arr(sh.mustNotMisread).filter(requiredText),
      uncertainty: sh.uncertainty || "",
    };
  });

  return {
    schemaVersion: "video_understanding.v2", promptVersion: ANALYSIS_PROMPT_VERSION, adaptiveAnalysisVersion: ADAPTIVE_ANALYSIS_VERSION,
    episodeId: meta.episodeId, model,
    durationSeconds: meta.duration, aspectRatio: meta.aspectRatio, sourceLanguage: meta.sourceLanguage || "unknown",
    overallSummary: summaries.join(" "),
    sourceCharacters: [...charMap.values()].map((c) => ({ id: c.id, label: c.label, appearance: c.appearance, bestFrameAt: c.bestFrameAt, seenIn: [...c.seenIn] })),
    sourceScenes: [...sceneMap.values()],
    coreProps: [...propMap.values()],
    visibleText: textList,
    shots,
  };
}

async function main() {
  const p = await probe(video);
  if (!p || !p.duration) { console.error("ffprobe 读不出时长(视频损坏?)"); process.exit(1); }
  const aspectRatio = p.width && p.height ? (p.width >= p.height ? "16:9" : "9:16") : "unknown";
  console.log(`[analyze] 本地免费切镜检测(scene>${sceneThreshold.toFixed(2)})…`);
  const cutTimes = await detectSceneCuts(p.duration);
  const units = planAdaptiveAnalysisUnits(p.duration, cutTimes);
  const densitySummary = units.reduce((out, unit) => ({ ...out, [unit.density]: (out[unit.density] || 0) + 1 }), {});
  console.log(`[analyze] ${episode} 时长 ${p.duration.toFixed(1)}s ${p.width}x${p.height} → ${units.length} 个自适应 unit(15–45s owner、前向2s重叠、${cutTimes.length}个切镜、密度 ${JSON.stringify(densitySummary)}、${scale}p),模型 ${model}`);

  const frameRootDir = join(outDir, "抽帧");
  const partsDir = join(outDir, "视频理解", "parts");
  const basePartsDir = join(partsDir, "base");
  await mkdir(partsDir, { recursive: true });
  await mkdir(basePartsDir, { recursive: true });
  const systemPrompt = promptFile && existsSync(promptFile) ? await readFile(promptFile, "utf8") : DEFAULT_UNDERSTANDING_PROMPT;

  const toRun = onlyUnits.length ? units.filter((u) => onlyUnits.includes(u.index)) : units;
  if (onlyUnits.length) console.log(`[analyze] 只跑 unit: ${onlyUnits.join(",")}(其余复用盘上已有 part)`);

  // analysis_units.json(确定性:owner 边界、重叠、切镜密度、逐单元真实帧数与时间戳)
  const analysisUnits = {
    schemaVersion: "analysis_units.v2",
    promptVersion: ANALYSIS_PROMPT_VERSION,
    adaptiveAnalysisVersion: ADAPTIVE_ANALYSIS_VERSION,
    denseReviewPromptVersion: DENSE_REVIEW_PROMPT_VERSION,
    episodeId: episode,
    durationSeconds: p.duration,
    scale,
    sceneDetection: { method: "ffmpeg.select.scene", threshold: sceneThreshold, cutTimes },
    options: DEFAULT_ANALYSIS_OPTIONS,
    units: units.map((u) => ({ ...u, frameAt: frameTimestamps(u, u.frameCount) })),
  };
  await writeFile(join(outDir, "analysis_units.json"), JSON.stringify(analysisUnits, null, 2), "utf8");

  for (const u of toRun) await analyzeUnit(u, frameRootDir, partsDir, basePartsDir, systemPrompt);

  // 合并盘上当前规划对应的有效 part；旧版本或旧边界缓存不会混入。
  const partFiles = (await readdir(partsDir)).filter((f) => /^part-\d+\.json$/i.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!partFiles.length) { console.error("没有任何 part JSON,合并中止"); process.exit(1); }
  const parts = [];
  const unitByIndex = new Map(units.map((unit) => [unit.index, unit]));
  for (const f of partFiles) {
    try {
      const part = JSON.parse(await readFile(join(partsDir, f), "utf8"));
      const unit = unitByIndex.get(Number(part?._unit));
      if (!unit || !isBaseCompatible(part, unit)) { console.warn(`[analyze] 跳过旧版本/旧边界 part ${f}`); continue; }
      parts.push(part);
    } catch (e) { console.warn(`[analyze] 跳过损坏 part ${f}: ${e.message}`); }
  }
  if (!parts.length) { console.error("没有与当前自适应规划匹配的 part JSON,合并中止"); process.exit(1); }
  const vu = mergeAll(parts, { episodeId: episode, duration: p.duration, aspectRatio, sourceLanguage: "unknown" });

  // 覆盖率提示(禁 15s 钳制的直觉检查)
  const lastEnd = vu.shots.length ? vu.shots[vu.shots.length - 1].timeRange.end : 0;
  const outFile = join(outDir, "视频理解", "video_understanding.json");
  await writeFile(outFile, JSON.stringify(vu, null, 2), "utf8");
  console.log(`[analyze] ✅ 合并完成: ${resolve(outFile)}`);
  // 工程态:登记视频理解结果(有 --state-dir 才写·非致命)
  if (stateDir) {
    try { await registerArtifact(stateDir, { type: "analysis", kind: "video_understanding", label: `${episode} 视频理解(${vu.shots.length}镜头)`, path: resolve(outFile), stage: "video-understanding", status: "ready" }); }
    catch (e) { console.warn(`[analyze] ⚠ 写工程态失败(不影响理解): ${e.message}`); }
  }
  console.log(`[analyze]   镜头 ${vu.shots.length} · 角色 ${vu.sourceCharacters.length} · 场景 ${vu.sourceScenes.length} · 道具 ${vu.coreProps.length} · 可见文字 ${vu.visibleText.length}`);
  console.log(`[analyze]   时间覆盖 0–${lastEnd.toFixed(1)}s / 源片 ${p.duration.toFixed(1)}s ${lastEnd < p.duration - 1 ? "⚠ 尾部可能漏(检查)" : "✓"}`);
  if (parts.length < units.length) console.log(`[analyze]   ⚠ 只合并了 ${parts.length}/${units.length} 个当前版本 unit,缺的 unit 用 --units 补跑`);
}

main().catch((e) => { console.error("[analyze] 异常:", e.message); process.exit(1); });
