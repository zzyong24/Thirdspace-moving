// 口播模式视频生成编排(工程态·崩溃续跑防重扣)。类比 drama-generate,但口播的 manifest
// 只带「精确台词 + 出镜人图」,提示词由本脚本按口播骨架现搭(台词逐字嵌入,一个字不改)。
// 忠实照抄 skills/koubo/SKILL.md 的业务规则,只换工具标签/端点/目录到 rebuild 约定。
//
// ── koubo_manifest.json 契约(koubo SKILL 未定死 manifest 形状,这里定一个) ─────────────
//   {
//     meta: {
//       videoType: "talking-head" | "voiceover" | "mix",     // 默认 talking-head
//       aspectRatio: "9:16",                                  // 默认 9:16
//       videoModel: "seedance_2_720p",                        // 默认 seedance_2_720p(音画同出)
//       voiceStyle: "calm female Mandarin voice, steady pace", // 可选·固化进每段 prompt
//       anchorImage: "口播/assets/presenter.png",             // 可选·出镜人默认图(shot 未给时用;相对工程根或绝对)
//       title: "口播成片"                                     // 可选·拼片文件名
//     },
//     shots: [
//       { id: "shot-01", durationSec: 12,
//         anchorImage: "...",         // 可选(缺则用 meta.anchorImage)。talking-head / mix口播段必须有,否则拒生成
//         scriptText: "该段精确台词",   // 台词(逐字保真);与 scriptFile 二选一
//         // 可选:videoType(覆盖 meta)、promptEn(整段已写好的英文提示词,给了就原样用不再搭骨架)、
//         //       scriptFile(相对根/绝对的台词文件,scriptText 缺时读它)、images(额外参考图数组)、
//         //       firstImage(段间衔接首帧)、bRoll(voiceover 画面构想)、noAudio(纯画面无声段)
//       }
//     ]
//   }
//   —— 与 SKILL「音画同出、台词逐字保真」对齐:promptEn 缺省时,本脚本按 videoType 搭英文骨架 +
//      把 scriptText 用「」定界符逐字嵌入(定界符用中文角括号,避免台词内含 ASCII 引号截断提示词)。
//      omnihuman(严格口型)当前 gen-video 未接驱动音频会被前置闸拦,别选它(见 SKILL 限制)。
//
// 用法:
//   node koubo-generate.mjs --dir <WORK_DIR> [--model seedance_2_720p]
//        [--dry-run]           # 只算计划+烧钱总额,绝不提交(建议先 dry-run 过闸)
//        [--only shot_03]      # 只跑指定 shot(逗号分隔;续取失败 shot 也用它)
//        [--assemble]          # 全部出完后按段序拼成片(--seam-fade 治段间爆音)
//        [--seam-fade 0.25]    # 拼片段间音频淡入淡出秒数(默认 0.25)
//        [--manifest <路径>]   # 显式 manifest 路径(默认在 工程根/口播/ 下找 koubo_manifest.json,再兜底工程根)
//        [--allow-no-anchor]   # 允许 talking-head 段缺出镜人图仍生成(默认拒绝·忠实 SKILL「缺图停下要」)
//        [--self-test]         # 免费自测:dry-run 不提交 + 崩溃恢复(跳过/续取/新提交)三路(不联网不烧钱)
// 环境:FANZI_BASE_URL/FANZI_KEY(gen-video 要)、SHOTFUN_WORK_DIR 兜底 --dir。
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { projectPaths, DIR } from "./lib/paths.mjs";
import { readGenerationTasks, initGenerationTasks, updateStageState } from "./lib/project-state.mjs";
import { estimateCost, registryInfo } from "./lib/task-registry.mjs";
import { refreshRelayVideoRegistry } from "./lib/live-model-registry.mjs";
import { runtimeSelectedModel } from "./lib/runtime-model-selection.mjs";

const ENG = dirname(fileURLToPath(import.meta.url));
function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }
function hasFlag(n) { return process.argv.includes(`--${n}`); }

// paths.mjs 暂无「口播线」目录键(约束:不改现有文件)。此处作本线的本地单一事实源;
// 将来 promote 进 paths.mjs 的 DIR.koubo 后,只改这一处即可(禁在别处再散写字符串)。
const KOUBO_DIRNAME = "口播";
const MANIFEST_NAME = "koubo_manifest.json";
const DEFAULT_MODEL = "seedance_2_720p"; // 音画同出款(caps.audioOutput),与 gen-video/drama 默认一致

// 跑子脚本(默认透传 stdio 让进度直出;capture=true 时抓输出)——与 drama/redraw 同款。
function runNode(script, args, { capture = false } = {}) {
  return new Promise((res) => {
    const p = spawn(process.execPath, [join(ENG, script), ...args], {
      windowsHide: true, env: process.env, stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let out = "", err = "";
    if (capture) { p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d)); }
    p.on("error", (e) => res({ code: -1, out, err: e.message }));
    p.on("close", (code) => res({ code, out, err }));
  });
}

// 秒数 clamp:口播 5–15s 硬区间(SKILL 铁律;gen-video 也按模型范围 clamp,这里估价用同区间保持一致)。
function clampSecs(n) { return Math.min(15, Math.max(5, Math.round(Number(n) || 5))); }

// 画幅措辞(给英文提示词用)
function aspectPhrase(ar) {
  const [w, h] = String(ar || "9:16").split(":").map(Number);
  if (w > h) return `Horizontal ${ar}`;
  if (w < h) return `Vertical ${ar}`;
  return `Square ${ar}`;
}

// 参考图解析:绝对/相对(相对工程根)→ 存在则返回绝对路径,否则(可选)显警。
function resolveImage(root, val, label, { quiet = false } = {}) {
  if (!val) return "";
  const raw = String(val).trim();
  if (!raw) return "";
  const abs = isAbsolute(raw) ? raw : join(root, raw);
  if (existsSync(abs)) return abs;
  if (existsSync(raw)) return raw;
  if (!quiet) console.warn(`[koubo-generate] ⚠ ${label} 参考图不存在(${abs}),该段将不带此参考图`);
  return "";
}

// 判定「口播段(人开口说话·需出镜人图)」:talking-head 恒是;mix 里带台词且非无声段也是;voiceover 旁白不露脸不算。
function isPresenterSpeaking(shot, meta) {
  const vt = shot.videoType || meta.videoType || "talking-head";
  const speaks = !shot.noAudio && !!String(shot.scriptText || "").trim();
  return vt === "talking-head" || (vt === "mix" && speaks);
}

// 提示词现搭:优先 shot.promptEn(作者已写好);否则按 videoType 搭骨架 + 台词逐字嵌入。
// 忠实 SKILL 阶段4模板:禁止只给风格描述,必须内嵌该段精确台词,并声明「一字不增删」。
function buildPrompt(shot, meta, hasImage) {
  if (shot.promptEn && String(shot.promptEn).trim()) return String(shot.promptEn).trim();
  const vt = shot.videoType || meta.videoType || "talking-head";
  const voice = (meta.voiceStyle && String(meta.voiceStyle).trim()) || "calm steady Mandarin voice";
  const ar = aspectPhrase(meta.aspectRatio || "9:16");
  const script = String(shot.scriptText || "").trim();
  if (vt === "voiceover") {
    const broll = (shot.bRoll && String(shot.bRoll).trim()) ||
      "Cinematic B-roll footage relevant to the narration, smooth natural camera movement";
    const ref = hasImage ? "@image1 is the reference frame; animate it with subtle, natural motion. " : "";
    return `${ref}${broll}. A ${voice} reads this exact Chinese script verbatim, no words added or removed: 「${script}」. ${ar} short-video framing. No subtitles, no on-screen text.`;
  }
  // talking-head / mix口播段
  const ref = hasImage
    ? "@image1 is the presenter. The same person from @image1 "
    : "The presenter ";
  return `${ref}faces the camera in a clean, softly lit studio, medium close-up, natural creator delivery with subtle hand gestures. The presenter speaks this exact Chinese script verbatim, in a ${voice}, no words added or removed: 「${script}」. Lip movement matches the speech. ${ar} short-video framing. No subtitles, no on-screen text.`;
}

// 读 manifest(候选路径 + 校验 + scriptFile→scriptText 归一)。
async function loadManifest(root, explicitPath) {
  const candidates = [
    explicitPath,
    join(root, KOUBO_DIRNAME, MANIFEST_NAME),
    join(root, MANIFEST_NAME),
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`缺 ${MANIFEST_NAME}(找过:${candidates.join(" | ")})。先按 skills/koubo/SKILL.md 阶段0/1 写它。`);
  let doc;
  try { doc = JSON.parse(await readFile(found, "utf8")); }
  catch (e) { throw new Error(`${found} 解析失败:${e.message}`); }
  const shots = Array.isArray(doc.shots) ? doc.shots : [];
  if (!shots.length) throw new Error(`${found} 里 shots 为空`);
  // scriptFile → scriptText(台词也可放独立文件,如 SKILL 的 口播/script/shot-XX.txt)
  for (const s of shots) {
    if (s && !String(s.scriptText || "").trim() && s.scriptFile) {
      const sf = isAbsolute(s.scriptFile) ? s.scriptFile : join(root, s.scriptFile);
      if (existsSync(sf)) s.scriptText = await readFile(sf, "utf8");
      else console.warn(`[koubo-generate] ⚠ ${s.id || "?"} scriptFile 不存在:${sf}`);
    }
  }
  return { manifest: doc, manifestPath: found };
}

// ─────────────────────────── 核心编排(runVideo/runAssemble 可注入,便于 --self-test) ───────────────────────────
async function runKoubo(opts) {
  const {
    root, dryRun = false, doAssemble = false, onlyList = [], seamFade = 0.25,
    allowNoAnchor = false, modelOverride = "", manifestPath = "",
    runVideo = (a) => runNode("gen-video.mjs", a),
    runAssemble = (a) => runNode("assemble.mjs", a),
  } = opts;

  const pp = projectPaths(root);
  const { manifest, manifestPath: mp } = await loadManifest(root, manifestPath);
  const meta = manifest.meta || {};
  const shots = manifest.shots;
  const aspectRatio = meta.aspectRatio || "9:16";

  // 轻校验:每 shot 要有 id + 正整数 durationSec + (promptEn 或 scriptText —— 得有得说的话/提示词)。
  const bad = shots.filter((s) => !s || !s.id || !(Number(s.durationSec) > 0) ||
    !(String(s.promptEn || "").trim() || String(s.scriptText || "").trim()));
  if (bad.length) {
    throw new Error(`manifest 有 ${bad.length} 个 shot 缺 id/durationSec 或既无 promptEn 又无 scriptText:${bad.map((s) => (s && s.id) || "?").join(",")}`);
  }

  const model = runtimeSelectedModel("video", modelOverride, meta.videoModel || DEFAULT_MODEL);
  const info = registryInfo(model);

  // 烧钱闸:段数 × 秒数 × 单价 = 预计总额(SKILL 阶段2硬闸)。omnihuman 会被 gen-video 拦,提前提示。
  let total = 0;
  const plan = shots.map((s) => {
    const raw = Number(s.durationSec) || 0;
    const secs = clampSecs(raw);
    const cost = estimateCost(model, { seconds: secs }) || 0; // 口播无 v2v
    total += cost;
    return { id: s.id, raw, secs, cost, vt: s.videoType || meta.videoType || "talking-head" };
  });
  console.log(`\n── 口播生成计划 模型=${model}${info ? ` (${info.billing === "per_call" ? `¥${info.pricePerCall}/次` : `¥${info.pricePerSecond ?? "?"}/秒`})` : "(注册表无此模型,成本未知)"} 画幅=${aspectRatio} manifest=${mp} ──`);
  for (const p of plan) {
    const note = p.raw && p.raw !== p.secs ? ` (原 ${p.raw}s→clamp ${p.secs}s)` : "";
    console.log(`  ${p.id}  ${p.secs}s  ${p.vt}  ≈¥${p.cost}${note}`);
  }
  console.log(`  ── 合计 ≈ ¥${Math.round(total * 100) / 100}(积分=元)${onlyList.length ? `  [--only ${onlyList.join(",")} 生效]` : ""}`);
  if (/omnihuman/i.test(model)) {
    console.warn(`[koubo-generate] ⚠ 模型 ${model}(严格口型数字人)当前 gen-video 未接驱动音频会被前置闸拦截。请换音画同出款(如 ${DEFAULT_MODEL} / doubao-seedance-1-5-pro_720p)。`);
  }

  if (dryRun) {
    console.log("\n[dry-run] 未提交任何付费任务、未改工程态。确认无误后去掉 --dry-run 真跑。");
    return { dryRun: true, done: 0, skipped: 0, failed: 0, planTotal: Math.round(total * 100) / 100, model };
  }

  // 出镜人图硬闸(忠实 SKILL:talking-head/mix口播段缺出镜人图 → 生成前停下要)。
  const missingAnchor = shots
    .filter((s) => isPresenterSpeaking(s, meta) && !resolveImage(root, s.anchorImage || meta.anchorImage, "", { quiet: true }))
    .map((s) => s.id);
  if (missingAnchor.length && !allowNoAnchor) {
    throw new Error(`talking-head/mix口播段缺出镜人图:${missingAnchor.join(",")}。忠实 SKILL「缺出镜人图→生成前停下要」;补齐 anchorImage 后再跑,或 --allow-no-anchor 强制生成(不保脸)。`);
  }

  // generation_tasks:续用不重置(★保留已有 taskNo/completed = 崩溃恢复)。
  const prev = await readGenerationTasks(root);
  const byId = new Map((prev?.tasks || []).map((t) => [t.unitId, t]));
  const tasks = shots.map((s) => byId.get(s.id) || {
    unitId: s.id, status: "pending", taskNo: null, model,
    requestedDurationSeconds: Number(s.durationSec) || 0, refStrategy: "A",
    outputPath: `${DIR.resultSegments}/${s.id}.mp4`,
  });
  const gt = await initGenerationTasks(root, { scope: { type: "koubo", shots: shots.map((s) => s.id) }, tasks });
  await updateStageState(root, { workflow: "koubo-oneshot", currentStage: "video-generation" });
  const gtById = Object.fromEntries(gt.tasks.map((t) => [t.unitId, t]));

  await mkdir(pp.tmp, { recursive: true });
  await mkdir(pp.resultSegments, { recursive: true });

  // 逐 shot 生成
  let done = 0, skipped = 0, failed = 0;
  for (const s of shots) {
    if (onlyList.length && !onlyList.includes(s.id)) continue;
    const task = gtById[s.id] || {};
    const outPath = join(pp.resultSegments, `${s.id}.mp4`);

    // 已完成 + 产物在 → 跳过(崩溃恢复)
    if (task.status === "completed" && existsSync(outPath)) { console.log(`[skip] ${s.id} 已完成`); skipped++; continue; }

    // 已提交 + 有 taskNo → 凭 taskNo 续取,★绝不重新提交(防双扣)
    if (task.status === "submitted" && task.taskNo) {
      console.log(`[resume] ${s.id} 凭 taskNo=${task.taskNo} 续取(不重新提交)`);
      const r = await runVideo(["--resume-task", task.taskNo, "--out", outPath, "--state-dir", root, "--unit-id", s.id]);
      if (r.code === 0) done++; else { failed++; console.error(`[fail] ${s.id} 续取失败(退出码 ${r.code})`); }
      continue;
    }

    if (task.status === "submitting" || task.status === "ambiguous" || (task.status === "failed" && task.retrySafe !== true)) {
      console.error(`[fail] ${s.id} 上次任务状态=${task.status}，可能已扣费，拒绝自动重交。请先按 taskNo 续取或人工对账。`);
      failed++; continue;
    }

    if (["submit_failed", "refunded", "validation_failed", "preparation_failed"].includes(task.status)) {
      console.log(`[retry-safe] ${s.id} 上次未创建可续取任务(${task.status})，允许重新免费预检后提交。`);
    }

    // 新提交:解析参考图 → 搭提示词写临时文件 → 组参数调 gen-video
    const imgs = [];
    const anchor = resolveImage(root, s.anchorImage || meta.anchorImage, `${s.id} 出镜人图`);
    if (anchor) imgs.push(anchor);
    for (const extra of Array.isArray(s.images) ? s.images : []) {
      const p = resolveImage(root, extra, `${s.id} 额外参考图`);
      if (p) imgs.push(p);
    }
    const uniqImgs = [...new Set(imgs)];
    const firstImg = resolveImage(root, s.firstImage, `${s.id} 首帧`);

    const pf = join(pp.tmp, `${s.id}.prompt.txt`);
    await writeFile(pf, buildPrompt(s, meta, uniqImgs.length > 0), "utf8");
    const genArgs = ["--prompt-file", pf, "--out", outPath, "--model", model,
      "--seconds", String(Number(s.durationSec) || 5), "--aspect-ratio", aspectRatio,
      "--state-dir", root, "--unit-id", s.id];
    if (uniqImgs.length) genArgs.push("--images", uniqImgs.join(","));
    if (firstImg) genArgs.push("--first-image", firstImg);
    if (s.noAudio) genArgs.push("--no-audio");

    console.log(`[gen] ${s.id} 新提交 ${Number(s.durationSec) || 5}s ${s.videoType || meta.videoType || "talking-head"}${uniqImgs.length ? ` +${uniqImgs.length}参考图` : ""}${s.noAudio ? " (无声)" : ""}`);
    const r = await runVideo(genArgs);
    if (r.code === 0) done++;
    else { failed++; console.error(`[fail] ${s.id} 退出码 ${r.code}(taskNo 已记工程态·--only ${s.id} 续取不重扣)`); }
  }

  // 可选拼成片(按 manifest 段序显式 --inputs,治 mix 交错顺序;缺段则跳过)
  if (doAssemble) {
    const ordered = shots.map((s) => join(pp.resultSegments, `${s.id}.mp4`)).filter((p) => existsSync(p));
    if (failed) {
      console.warn("[koubo-generate] 有段失败,跳过拼片(先 --only 补齐)");
    } else if (ordered.length < shots.length) {
      console.warn(`[koubo-generate] 还有 ${shots.length - ordered.length} 段未生成,跳过拼片(补齐后再 --assemble)`);
    } else {
      console.log("\n── 拼成片 assemble ──");
      const title = String(meta.title || "口播成片").replace(/[\\/:*?"<>|]/g, "_");
      const finalOut = join(pp.resultFinal, `${title}.mp4`);
      await mkdir(pp.resultFinal, { recursive: true });
      const a = await runAssemble(["--inputs", ordered.join(","), "--out", finalOut, "--seam-fade", String(seamFade)]);
      if (a.code === 0) console.log(`✅ 成片: ${finalOut}`); else console.error("拼接失败(可手动 assemble)");
    }
  }

  await updateStageState(root, {
    currentStage: failed ? "video-generation" : "video-generation-done",
    summary: { shots: shots.length, completed: done + skipped, failed },
    nextRequiredAction: failed ? `有 ${failed} 段失败,--only 续取` : (doAssemble ? "成片已拼" : "可拼片 --assemble"),
  });
  console.log(`\n── 完成:${done} 生成 / ${skipped} 跳过 / ${failed} 失败 ──`);
  return { dryRun: false, done, skipped, failed, planTotal: Math.round(total * 100) / 100, model };
}

// ─────────────────────────── 正式入口 ───────────────────────────
async function main() {
  const root = arg("dir", process.env.SHOTFUN_WORK_DIR);
  if (!root) {
    console.error('用法: --dir <WORK_DIR> [--model seedance_2_720p] [--dry-run] [--only shot_03] [--assemble] [--seam-fade 0.25] [--manifest <路径>] [--allow-no-anchor]');
    process.exit(2);
  }
  const sfRaw = arg("seam-fade", "0.25");
  const seamFade = Number.isFinite(Number(sfRaw)) ? Math.max(0, Number(sfRaw)) : 0.25;
  try {
    const liveModels = await refreshRelayVideoRegistry();
    if (!liveModels.ok) console.warn(`[koubo-generate] ⚠ ${liveModels.warning}；真正提交前仍会再次免费预检`);
    const summary = await runKoubo({
      root,
      dryRun: hasFlag("dry-run"),
      doAssemble: hasFlag("assemble"),
      onlyList: (arg("only", "") || "").split(",").map((s) => s.trim()).filter(Boolean),
      seamFade,
      allowNoAnchor: hasFlag("allow-no-anchor"),
      modelOverride: arg("model", ""),
      manifestPath: arg("manifest", ""),
    });
    if (summary && summary.failed) process.exit(1);
  } catch (e) {
    console.error("[koubo-generate] 异常:", e.message);
    process.exit(1);
  }
}

// ─────────────────────────── 免费自测(--self-test) ───────────────────────────
// 不联网、不烧钱:用注入的 mock runVideo 验证 ①dry-run 不提交不写账本 ②崩溃恢复三路
// (已完成→跳过 / 已提交→凭 taskNo 续取 / 待办→新提交带 --prompt-file+--images) ③台词逐字嵌入。
async function selfTest() {
  const os = await import("node:os");
  const { mkdtemp, writeFile: wf, mkdir: md, rm } = await import("node:fs/promises");
  const tmpRoot = await mkdtemp(join(os.tmpdir(), "koubo-selftest-"));
  const results = [];
  const assert = (name, cond) => { results.push({ name, pass: !!cond }); console.log(`  ${cond ? "✓" : "✗"} ${name}`); };
  try {
    const pp = projectPaths(tmpRoot);
    // 出镜人图占位
    const anchor = join(tmpRoot, KOUBO_DIRNAME, "assets", "presenter.png");
    await md(dirname(anchor), { recursive: true });
    await wf(anchor, "PNG-PLACEHOLDER");
    // manifest(3 段)
    const manifest = {
      meta: { videoType: "talking-head", aspectRatio: "9:16", videoModel: "seedance_2_720p", anchorImage: anchor, title: "自测成片" },
      shots: [
        { id: "shot-01", durationSec: 8, scriptText: "这是第一段测试台词。" },
        { id: "shot-02", durationSec: 8, scriptText: "这是第二段测试台词。" },
        { id: "shot-03", durationSec: 8, scriptText: "这是第三段测试台词。" },
      ],
    };
    await md(join(tmpRoot, KOUBO_DIRNAME), { recursive: true });
    await wf(join(tmpRoot, KOUBO_DIRNAME, MANIFEST_NAME), JSON.stringify(manifest, null, 2), "utf8");

    // —— Test A:dry-run 不提交、不写付费账本 ——
    const callsA = [];
    const sumA = await runKoubo({
      root: tmpRoot, dryRun: true,
      runVideo: (a) => { callsA.push(a); return Promise.resolve({ code: 0 }); },
      runAssemble: () => Promise.resolve({ code: 0 }),
    });
    assert("dry-run 不调用 gen-video", callsA.length === 0);
    assert("dry-run 不写 generation_tasks.json", !existsSync(pp.generationTasks));
    assert("dry-run 报告计划总价>0", !!(sumA && sumA.planTotal > 0));

    // —— Test B:崩溃恢复三路 ——
    // 预置:shot-01 completed(+产物)、shot-02 submitted(taskNo);shot-03 不预置 → 默认 pending
    await md(pp.resultSegments, { recursive: true });
    await wf(join(pp.resultSegments, "shot-01.mp4"), "MP4-DONE");
    await initGenerationTasks(tmpRoot, {
      scope: { type: "koubo" },
      tasks: [
        { unitId: "shot-01", status: "completed", taskNo: "T1", outputPath: `${DIR.resultSegments}/shot-01.mp4` },
        { unitId: "shot-02", status: "submitted", taskNo: "TASK-XYZ" },
      ],
    });
    const callsB = [];
    const sumB = await runKoubo({
      root: tmpRoot, dryRun: false,
      runVideo: (a) => { callsB.push(a); return Promise.resolve({ code: 0 }); },
      runAssemble: () => Promise.resolve({ code: 0 }),
    });
    const calledArgs = (id) => callsB.find((a) => a.includes("--unit-id") && a[a.indexOf("--unit-id") + 1] === id);
    assert("shot-01 已完成→跳过(未调用 gen-video)", !calledArgs("shot-01"));
    const c2 = calledArgs("shot-02");
    assert("shot-02 已提交→凭 taskNo 续取(--resume-task TASK-XYZ)",
      !!(c2 && c2.includes("--resume-task") && c2[c2.indexOf("--resume-task") + 1] === "TASK-XYZ" && !c2.includes("--prompt-file")));
    const c3 = calledArgs("shot-03");
    assert("shot-03 待办→新提交(--prompt-file + --images,无 --resume-task)",
      !!(c3 && c3.includes("--prompt-file") && c3.includes("--images") && !c3.includes("--resume-task")));
    assert("汇总:1 跳过 / 2 生成 / 0 失败", !!(sumB && sumB.skipped === 1 && sumB.done === 2 && sumB.failed === 0));
    // 台词逐字保真:shot-03 提示词文件含台词原文
    const pf3 = join(pp.tmp, "shot-03.prompt.txt");
    const prompt3 = existsSync(pf3) ? await readFile(pf3, "utf8") : "";
    assert("shot-03 提示词逐字嵌入台词", prompt3.includes("这是第三段测试台词。"));

    const passed = results.filter((r) => r.pass).length;
    console.log(`\n[self-test] ${passed}/${results.length} 通过`);
    if (passed !== results.length) process.exit(1);
  } finally {
    await rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
  }
}

if (hasFlag("self-test")) selfTest().catch((e) => { console.error("[koubo-generate] self-test 异常:", e.message); process.exit(1); });
else main();
