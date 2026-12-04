// 转绘视频生成编排(付费阶段·工程态驱动·崩溃续跑防重扣)。把已建的模块接成一条链:
//   validate-redraw 四闸 → 烧钱确认(--dry-run 只看不跑)→ generation_tasks 账本(续用不重置)
//   → 逐 unit 调 gen-video(注 --state-dir/--unit-id 写工程态):已完成跳过·已提交凭 taskNo 续取·否则新提交。
// 输入 = build-units / 作者流程产出的 generation_units.json；每个 unit 都要追溯 sourceRange，
// 但只有 Class B（或明确批准且要求视频的 Class D）走身份抑制 v2v，Class A/C 不传原片视频。
//
// 用法:
//   node redraw-generate.mjs --dir <WORK_DIR> --episode EP01 [--model SD2.0-720p-fast]
//        [--dry-run]          # 只算计划+烧钱总额,绝不提交
//        [--only unit_03]     # 只跑指定单元(逗号分隔;续取失败单元也用它)
//        [--concurrency 30]   # 本次同时在途数；默认 30，不设软件硬上限，实际不超过选中片段数
//        [--skip-validate]    # 仅 dry-run 调试可用；付费执行禁止绕过质量闸
// 环境:FANZI_BASE_URL/FANZI_KEY(gen-video 要)、ffmpeg(身份抑制源片参考要)、SHOTFUN_WORK_DIR 兜底 --dir。
import { readFile, mkdir } from "node:fs/promises";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { projectPaths, episodePaths, relFromRoot, resolveProjectPath } from "./lib/paths.mjs";
import { readGenerationTasks, initGenerationTasks, updateGenerationTask, updateStageState, registerArtifact } from "./lib/project-state.mjs";
import { applyRelayPricing, estimateCost, registryInfo, validateVideoRequest } from "./lib/task-registry.mjs";
import { fetchRelayPricing } from "./lib/model-access.mjs";
import { probe } from "./lib/ff.mjs";
import { runtimeSelectedModel } from "./lib/runtime-model-selection.mjs";

const ENG = dirname(fileURLToPath(import.meta.url));
function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }
function hasFlag(n) { return process.argv.includes(`--${n}`); }

const root = arg("dir", process.env.SHOTFUN_WORK_DIR);
const ep = arg("episode", "EP01");
const dryRun = hasFlag("dry-run");
const prepareTasksOnly = hasFlag("prepare-tasks");
const skipValidate = hasFlag("skip-validate");
const onlyList = (arg("only", "") || "").split(",").map((s) => s.trim()).filter(Boolean);
const concurrencyInput = Math.floor(Number(arg("concurrency", "30")));
const concurrency = Number.isFinite(concurrencyInput) && concurrencyInput > 0 ? concurrencyInput : 30;
const pollTimeoutSec = Math.max(900, Number.parseInt(arg("poll-timeout", "900"), 10) || 900);
const controlArg = arg("control-file", "");
const controlFile = controlArg ? (resolve(controlArg) === controlArg ? resolve(controlArg) : resolve(root || ".", controlArg)) : "";
if (!root) { console.error("用法: --dir <WORK_DIR> --episode EP01 [--model ...] [--dry-run] [--only unit_03] [--concurrency 30]"); process.exit(2); }
if (skipValidate && !dryRun) { console.error("✗ 付费执行禁止 --skip-validate；ShotFun 提示词质量闸不可绕过"); process.exit(2); }
if (controlFile && controlFile !== resolve(root) && !controlFile.startsWith(resolve(root) + "\\") && !controlFile.startsWith(resolve(root) + "/")) { console.error("✗ control-file 必须位于当前工程内"); process.exit(2); }

const pp = projectPaths(root);
const epp = episodePaths(root, ep);

// 跑子脚本(默认透传 stdio 让进度直出;capture=true 时抓输出)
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

function runAbsoluteNode(scriptPath, args, { capture = false } = {}) {
  return new Promise((res) => {
    const p = spawn(process.execPath, [scriptPath, ...args], {
      windowsHide: true, env: process.env, stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let out = "", err = "";
    if (capture) { p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d)); }
    p.on("error", (e) => res({ code: -1, out, err: e.message }));
    p.on("close", (code) => res({ code, out, err }));
  });
}

function bindingPath(binding) {
  return binding?.assetPath || binding?.path || binding?.audioPath || binding?.audioFile || binding?.audioRef || binding?.videoPath || "";
}

function bindingMediaType(binding) {
  const explicit = String(binding?.mediaType || binding?.media_type || "").toLowerCase();
  if (explicit) return explicit;
  const token = String(binding?.token || binding?.marker || "").toLowerCase();
  if (token.startsWith("@audio")) return "audio";
  if (token.startsWith("@video")) return "video";
  return "image";
}

function resolveBindingPaths(unit, manifestUnit, mediaType) {
  const rows = [
    ...(Array.isArray(manifestUnit?.bindings) ? manifestUnit.bindings : []),
    ...(Array.isArray(manifestUnit?.assets) ? manifestUnit.assets : []),
    ...(Array.isArray(unit?.voice_bindings) ? unit.voice_bindings : []),
    ...(Array.isArray(unit?.audio_bindings) ? unit.audio_bindings : []),
  ];
  return [...new Set(rows.filter((row) => bindingMediaType(row) === mediaType).map(bindingPath).filter(Boolean).map((p) => join(root, p)))].filter((p) => existsSync(p));
}

// unit.assets(id 列表)→ 生成图 PNG 路径(按序;@imageN 靠这个序对齐,缺图要显警不能静默跳)。
// ★候选含扁平 生成图/<id>.png:那是 SKILL 阶段④ 的契约落点(validate 付费闸也认),只扫子目录会漏掉
//   契约位图 → @imageN 少图错位(审查点出的缺口)。
function resolveAssetImages(assets) {
  const kinds = ["character", "scene", "prop"];
  const imgs = [];
  for (const id of assets || []) {
    let found = null;
    const flat = join(pp.resultAssets, `${id}.png`);
    if (existsSync(flat)) found = flat;
    else for (const k of kinds) { const p = join(pp.assetDir(k), `${id}.png`); if (existsSync(p)) { found = p; break; } }
    if (found) imgs.push(found);
    else console.warn(`[redraw-generate] ⚠ 资产 ${id} 无设定图(@imageN 可能错位,建议先补图或过 validate)`);
  }
  return imgs;
}

function sourceVideoForEpisode() {
  const candidates = [];
  try {
    const index = JSON.parse(readFileSync(pp.sourceEpisodeIndex, "utf8"));
    const item = (index.episodes || []).find((row) => String(row?.episodeId).toUpperCase() === String(ep).toUpperCase());
    if (item?.sourceVideo) candidates.push(resolveProjectPath(root, String(item.sourceVideo)));
  } catch {}
  candidates.push(join(root, "原片", ep, "source.mp4"), join(root, "原片", `${ep}.mp4`), join(pp.sourceVideo, `${ep}.mp4`));
  for (const p of candidates) if (existsSync(p)) return p;
  const nested = join(root, "原片", ep);
  if (existsSync(nested)) {
    const file = readdirSync(nested).find((name) => /\.mp4$/i.test(name));
    if (file) return join(nested, file);
  }
  return candidates[0];
}

// Class B/D 才把对应源片段去音、去字、降采样和强模糊，生成身份抑制动作参考。
async function ensureRedactedClip(u) {
  const unitId = u.unitId || u.id;
  const src = sourceVideoForEpisode();
  if (!existsSync(src)) throw new Error(`${unitId} 的源片不存在(${src})，拒绝退化为无源片参考`);
  const sr = u.sourceRange || {};
  if (!Number.isFinite(+sr.start) || !Number.isFinite(+sr.end) || +sr.end <= +sr.start) {
    throw new Error(`${unitId} sourceRange 非法，拒绝跳过动作参考`);
  }
  const clip = epp.sourceMotionReference(unitId);
  await mkdir(dirname(clip), { recursive: true });
  const r = await runNode("redact-clip.mjs", ["--video", src, "--start", String(sr.start), "--end", String(sr.end), "--out", clip], { capture: true });
  if (r.code !== 0 || !existsSync(clip)) throw new Error(`${unitId} 身份抑制动作参考生成失败(${(r.err || "").slice(-180)})，拒绝退化提交`);
  return clip;
}

async function main() {
  // 1) 读 generation_units(build-units 产出)。build-units 现写扁平 转绘/EPxx/generation_units.json,
  //    落盘规范想放 转绘/EPxx/分段/ —— 两处都找(P1 待统一到 paths.mjs 后可去掉兼容)。
  const canonicalUnitsPath = join(root, "转绘方案", ep, "分段", "generation_units.json");
  const guCandidates = [canonicalUnitsPath, epp.generationUnits, join(pp.redrawPlan, ep, "generation_units.json")];
  const guPath = guCandidates.find((p) => existsSync(p));
  if (!guPath) { console.error(`缺 generation_units.json(找过 ${guCandidates.join(" 和 ")})\n先跑: node build-units.mjs --dir "${root}" --episode ${ep}`); process.exit(1); }
  const unitsDoc = JSON.parse(await readFile(guPath, "utf8"));
  const units = Array.isArray(unitsDoc.units) ? unitsDoc.units : [];
  if (!units.length) { console.error("generation_units 里 units 为空"); process.exit(1); }
  const authorLayout = guPath === canonicalUnitsPath;
  const authorPromptManifestPath = join(root, "转绘方案", ep, "提示词", "prompt_manifest.json");
  const authorPromptManifest = authorLayout && existsSync(authorPromptManifestPath)
    ? JSON.parse(await readFile(authorPromptManifestPath, "utf8"))
    : { units: [] };
  const authorManifestByUnit = new Map((authorPromptManifest.units || []).map((u) => [String(u.unitId || u.id || ""), u]));
  const model = runtimeSelectedModel("video", arg("model", ""), unitsDoc.videoModel || "SD2.0-720p-fast");

  // 2/3) 作者新结构走原版渲染器与机械校验；旧项目继续走媒措Moving兼容编译器。
  if (authorLayout) {
    const scripts = join(ENG, "..", "skills", "drama-redraw", "scripts");
    const authorChecks = [
      ["render-final-prompts.mjs", ["--project-root", root, "--episode-id", ep]],
      ["validate-prompt-manifest.mjs", ["--project-root", root, "--episode-id", ep]],
      ["validate-final-prompts.mjs", ["--project-root", root, "--episode-id", ep]],
      ["validate-generation-scope.mjs", ["--project-root", root, "--episode-id", ep, "--stage", "plan"]],
      ["validate-voice-bindings.mjs", ["--project-root", root, "--episode-id", ep, "--stage", "plan"]],
    ];
    if (!skipValidate) for (const [script, args] of authorChecks) {
      console.log(`── 作者校验 ${script} ──`);
      const result = await runAbsoluteNode(join(scripts, script), args);
      if (result.code !== 0) { console.error(`❌ ${script} 未通过，拒绝进入付费生成`); process.exit(1); }
    }
  } else {
    console.log(`── 编译 ShotFun 提示词核心(${model})──`);
    const compiled = await runNode("build-video-group-prompts.mjs", ["--dir", root, "--episode", ep, "--model", model]);
    if (compiled.code !== 0) { console.error("❌ ShotFun 提示词编译失败，拒绝生成；先补全 target_shots 动作/表演契约"); process.exit(1); }
    if (!skipValidate) {
      console.log("── 校验 validate-redraw(兼容项目)──");
      const v = await runNode("validate-redraw.mjs", ["--dir", root, "--episode", ep]);
      if (v.code !== 0) { console.error("❌ 校验未过,拒绝生成(修完再来;仅调试可 --skip-validate)"); process.exit(1); }
      console.log("✅ 校验全绿");
    }
  }

  // 4) 模型 + 烧钱闸
  let usedLivePrice = false;
  if (process.env.FANZI_PRICING_SNAPSHOT_JSON) {
    try {
      usedLivePrice = applyRelayPricing(JSON.parse(process.env.FANZI_PRICING_SNAPSHOT_JSON)).includes(model);
    } catch (e) {
      console.warn(`[redraw-generate] 批量价格快照无法读取，将重新查询中转站：${e?.message || e}`);
    }
  }
  if (!usedLivePrice && process.env.FANZI_BASE_URL) {
    try {
      const pricing = await fetchRelayPricing({ base: process.env.FANZI_BASE_URL, timeoutMs: 8000 });
      usedLivePrice = applyRelayPricing(pricing).includes(model);
    } catch (e) {
      console.warn(`[redraw-generate] ⚠ 实时价格暂时不可查，当前仅显示离线兜底价；真正提交前仍会再次免费预检：${e?.message || e}`);
    }
  }
  const info = registryInfo(model);
  if (!info) { console.error(`✗ P1-04:未知模型「${model}」(注册表无价目),拒绝执行——不按 0 价跑。请换 task-registry 里在册的模型。`); process.exit(1); }
  const hasKnownPrice = info.billing === "per_second"
    ? Number.isFinite(Number(info.pricePerSecond))
    : info.billing === "per_call" && Number.isFinite(Number(info.pricePerCall));
  if (!hasKnownPrice) { console.error(`✗ 模型「${model}」当前价格未知，拒绝提交付费任务。请恢复中转站价格连接后重新干跑确认。`); process.exit(1); }
  let total = 0;
  const incompatibilities = [];
  const selectedUnits = onlyList.length ? units.filter((u) => onlyList.includes(u.unitId || u.id)) : units;
  if (!selectedUnits.length) { console.error(`--only 没有匹配任何单元: ${onlyList.join(",")}`); process.exit(2); }
  const plan = selectedUnits.map((u) => {
    const unitId = u.unitId || u.id;
    const manifestUnit = authorManifestByUnit.get(unitId);
    const secs = Number(u.durationSeconds ?? u.seconds) || 0;
    const refImages = authorLayout ? resolveBindingPaths(u, manifestUnit, "image").length : resolveAssetImages(u.assets).length;
    const refAudio = authorLayout ? resolveBindingPaths(u, manifestUnit, "audio").length : 0;
    const refVideos = u.sourceVideoRequired === true ? 1 : 0;
    const validation = validateVideoRequest(model, { seconds: secs, refImages, refVideos, refAudio, resolution: info.caps?.resolutions?.[0] || "" });
    if (!validation.ok) incompatibilities.push(`${u.unitId || u.id}: ${validation.errors.join("；")}`);
    const cost = estimateCost(model, { seconds: secs, useVideoRef: refVideos > 0 }) || 0;
    total += cost;
    return { id: unitId, secs, refStrategy: u.referenceClass || u.refStrategy || "A", refImages, refVideos, refAudio, sourceVideoPath: refVideos ? epp.sourceMotionReference(unitId) : null, cost };
  });
  if (incompatibilities.length) {
    console.error(`✗ 当前模型与任务不兼容，已在上传素材/付费提交前停止：\n  ${incompatibilities.join("\n  ")}\n请重新分段或换兼容模型；软件不会截短时长、删参考图或改提示词。`);
    process.exit(1);
  }
  const unitPrice = info.billing === "per_second" ? `¥${info.pricePerSecond ?? "?"}/秒` : `¥${info.pricePerCall ?? "?"}/次`;
  console.log(`\n── 生成计划 EP=${ep} 模型=${model} (${unitPrice}${usedLivePrice ? "·中转站实时价" : "·离线兜底价"}${info.videoRefMultiplier ? `·v2v×${info.videoRefMultiplier}` : ""}) ──`);
  for (const p of plan) console.log(`  ${p.id}  ${p.secs}s  Class ${p.refStrategy}  +${p.refImages}参考图 +${p.refAudio}参考音频${p.refVideos ? " +1身份抑制动作参考" : " +不传原片视频"}  ≈¥${p.cost}`);
  console.log(`  ── 合计 ≈ ¥${Math.round(total * 100) / 100}(积分=元)${onlyList.length ? `  [--only ${onlyList.join(",")} 生效,实际只跑选中单元]` : ""}`);

  if (dryRun && !prepareTasksOnly) { console.log("\n[dry-run] 未提交任何付费任务；只更新了可审计的 final prompt/manifest。确认无误后去掉 --dry-run 真跑。"); return; }

  // 5) generation_tasks 账本:集级 taskKey(episodeId::unitId·P0-03)+ 保留别集任务 + 续用不重置(崩溃恢复)
  const taskKey = (u) => `${ep}::${u.unitId || u.id}`;
  const prev = await readGenerationTasks(root);
  const prevTasks = prev?.tasks || [];
  const keyOfTask = (t) => t.taskKey || (String(t.unitId || "").includes("::") ? t.unitId : `${t.episodeId || ep}::${t.unitId}`);
  const prevByKey = new Map(prevTasks.map((t) => [keyOfTask(t), t]));
  const otherEpTasks = prevTasks.filter((t) => String(t.episodeId || "").toUpperCase() !== String(ep).toUpperCase()); // ★保留别集任务(跑 EP02 不抹 EP01)
  const thisEpTasks = units.map((u) => {
    const unitId = u.unitId || u.id;
    const manifestUnit = authorManifestByUnit.get(unitId);
    const audioFiles = authorLayout ? resolveBindingPaths(u, manifestUnit, "audio").map((p) => relFromRoot(root, p)) : [];
    return ({
    ...(prevByKey.get(taskKey(u)) || { status: "pending", taskNo: null }),
    taskKey: taskKey(u), unitId, episodeId: ep, model,
    requestedDurationSeconds: Math.ceil(Number(u.durationSeconds ?? u.seconds) || 0), targetShotIds: u.targetShotIds || [],
    refStrategy: u.referenceClass || u.refStrategy || "A", sourceVideoRequired: u.sourceVideoRequired === true, sourceRange: u.sourceRange,
    sourceReferencePolicyVersion: u.sourceReferencePolicyVersion,
    sourceReferencePath: u.sourceVideoRequired === true ? relFromRoot(root, epp.sourceMotionReference(u.unitId || u.id)) : null,
    promptTextPath: u.promptTextPath || manifestUnit?.promptTextPath || u.promptFile,
    outputPath: u.outputPath || u.out || `结果/视频片段/${ep}/${unitId}.mp4`,
    audioFiles,
  });
  });
  const allEpisodes = [...new Set([...otherEpTasks.map((t) => t.episodeId).filter(Boolean), ep])];
  const gt = await initGenerationTasks(root, { scope: { type: "episodes", episodes: allEpisodes }, tasks: [...otherEpTasks, ...thisEpTasks] });
  await updateStageState(root, { workflow: "drama-localization-redraw", target: ep, currentStage: "video-generation" });
  const gtByKey = Object.fromEntries(gt.tasks.map((t) => [t.taskKey || `${t.episodeId || ep}::${t.unitId}`, t]));

  if (authorLayout && !skipValidate) {
    const scripts = join(ENG, "..", "skills", "drama-redraw", "scripts");
    for (const script of ["validate-generation-scope.mjs", "validate-voice-bindings.mjs"]) {
      const result = await runAbsoluteNode(join(scripts, script), ["--project-root", root, "--episode-id", ep, "--stage", "submit"]);
      if (result.code !== 0) { console.error(`❌ ${script} submit 校验未通过，未提交任何付费任务`); process.exit(1); }
    }
  }

  if (prepareTasksOnly) {
    console.log(`[prepare-tasks] ${ep} 已写入 ${thisEpTasks.length} 个任务；未提交任何付费请求`);
    return;
  }

  // 6) 用户确认的并发任务池：不设软件硬上限；实际 worker 数不会超过本次选中片段数。
  //    project-state.mjs 的工程锁保证并发账本更新不丢 taskNo/产物。
  async function processUnit(u) {
    const task = gtByKey[taskKey(u)] || {};
    const unitId = u.unitId || u.id;
    const unitOut = u.outputPath || u.out || `结果/视频片段/${ep}/${unitId}.mp4`;
    const manifestUnit = authorManifestByUnit.get(unitId);
    const unitPrompt = u.promptTextPath || manifestUnit?.promptTextPath || u.promptFile || `转绘方案/${ep}/提示词/final/${unitId}.prompt.txt`;
    const outPath = join(root, unitOut);
    const promptPath = join(root, unitPrompt);

    // 产物存在但账本仍 submitted/pending(例如手动续取时没带工程态参数)→ 免费 ffprobe 后校正 completed。
    if (existsSync(outPath)) {
      try {
        const meta = await probe(outPath);
        if (meta && Number(meta.duration) > 0) {
          await updateGenerationTask(root, taskKey(u), { status: "completed", outputPath: unitOut, reconciledAt: new Date().toISOString(), note: "检测到有效本地产物，自动校正账本" });
          await registerArtifact(root, { type: "video", kind: "segment", label: taskKey(u), path: outPath, stage: "video-generation", status: "ready" });
          console.log(`[reconcile] ${unitId} 已有有效视频(${Number(meta.duration).toFixed(1)}s)，账本已校正 completed`);
          return "skipped";
        }
        throw new Error("ffprobe 没有读到有效时长");
      } catch (e) {
        console.error(`[fail] ${unitId} 输出路径已有无效/损坏文件(${outPath})：${e.message}。为保护文件不自动覆盖，请人工移走后再跑。`);
        return "failed";
      }
    }

    // 已完成:产物在→跳过;★产物丢失→只能重下载/人工恢复,不自动重生成(P0-01 防重扣)
    if (task.status === "completed") {
      console.error(`[fail] ${unitId} 账本=completed 但产物丢失(${outPath})。只能重下载/人工恢复,不自动重生成(防重扣)。`);
      return "failed";
    }

    // 已提交 + 有 taskNo → 凭 taskNo 续取,★绝不重新提交(防双扣)
    if (task.status === "submitted" && task.taskNo) {
      console.log(`[resume] ${unitId} 凭 taskNo=${task.taskNo} 续取(不重新提交)`);
      const r = await runNode("gen-video.mjs", ["--resume-task", task.taskNo, "--out", outPath, "--state-dir", root, "--unit-id", taskKey(u), "--poll-timeout", String(pollTimeoutSec)]);
      if (r.code === 0) return "done";
      console.error(`[fail] ${unitId} 续取失败(退出码 ${r.code})`);
      return "failed";
    }

    // ★P0-01:submitting/ambiguous = 上次提交结果不明(可能已扣费)→ 绝不自动重交
    if (task.status === "submitting" || task.status === "ambiguous" || (task.status === "submitted" && !task.taskNo) || (task.status === "failed" && task.retrySafe !== true)) {
      console.error(`[fail] ${unitId} 上次提交结果不明(${task.status}·可能已扣费)。**不自动重交**。人工对账:确认没扣费再删该 unit 任务重跑;有 taskNo 就手动 --resume-task 续取。`);
      return "failed";
    }

    if (["submit_failed", "refunded", "validation_failed", "preparation_failed"].includes(task.status)) {
      console.log(`[retry-safe] ${unitId} 上次未创建可续取任务(${task.status})，本次允许安全重试；仍会重新执行免费预检。`);
    }

    // 新提交:组参数(提示词从文件读,避免超长 arg)
    if (!existsSync(promptPath)) { console.error(`[fail] ${unitId} 缺确定性 final 提示词 ${promptPath}`); return "failed"; }
    const genArgs = ["--prompt-file", promptPath, "--out", outPath, "--model", model,
      "--seconds", String(Number(u.durationSeconds ?? u.seconds) || 5), "--state-dir", root, "--unit-id", taskKey(u), "--poll-timeout", String(pollTimeoutSec)];
    const imgs = authorLayout ? resolveBindingPaths(u, manifestUnit, "image") : resolveAssetImages(u.assets);
    if (imgs.length) genArgs.push("--images", imgs.join(","));
    const audios = authorLayout ? resolveBindingPaths(u, manifestUnit, "audio") : [];
    if (audios.length) genArgs.push("--audios", audios.join(","));
    if (u.sourceVideoRequired === true) {
      try {
        const clip = await ensureRedactedClip(u);
        genArgs.push("--video", clip);
      } catch (error) {
        await updateGenerationTask(root, taskKey(u), {
          status: "preparation_failed", retrySafe: true, taskNo: null,
          sourceVideoRequired: true, sourceRange: u.sourceRange,
          sourceReferencePolicyVersion: u.sourceReferencePolicyVersion,
          error: error?.message || String(error), failedAt: new Date().toISOString(),
        });
        console.error(`[fail] ${unitId} 源片动作参考准备失败：${error?.message || error}。未调用付费模型，可安全重试。`);
        return "failed";
      }
    }
    console.log(`[gen] ${unitId} 新提交 ${Number(u.durationSeconds ?? u.seconds) || 5}s Class ${u.referenceClass || u.refStrategy || "A"}${imgs.length ? ` +${imgs.length}参考图` : ""}${u.sourceVideoRequired === true ? " +1身份抑制动作参考" : " +不传原片视频"}`);
    const r = await runNode("gen-video.mjs", genArgs);
    if (r.code === 0) return "done";
    console.error(`[fail] ${unitId} 退出码 ${r.code}。请看 generation_tasks 状态：有 taskNo 只续取；refunded/submit_failed 才可安全重试；ambiguous 请先对账。`);
    return "failed";
  }

  let cursor = 0;
  const results = [];
  let paused = false;
  function pauseRequested() {
    if (!controlFile || !existsSync(controlFile)) return false;
    try { return JSON.parse(readFileSync(controlFile, "utf8"))?.control?.pauseRequested === true; }
    catch { return false; }
  }
  async function worker(workerId) {
    while (true) {
      if (pauseRequested()) { paused = true; return; }
      const index = cursor++;
      if (index >= selectedUnits.length) return;
      const u = selectedUnits[index];
      console.log(`[queue ${workerId}] 开始 ${u.unitId || u.id} (${index + 1}/${selectedUnits.length})`);
      try { results[index] = await processUnit(u); }
      catch (e) { results[index] = "failed"; console.error(`[fail] ${u.unitId || u.id} 异常: ${e.message}`); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, selectedUnits.length) }, (_, i) => worker(i + 1)));
  const done = results.filter((v) => v === "done").length;
  const skipped = results.filter((v) => v === "skipped").length;
  const failed = results.filter((v) => v === "failed").length;

  // 收尾:阶段状态 + 汇总
  await updateStageState(root, {
    currentStage: paused ? "video-generation-paused" : failed ? "video-generation" : "video-generation-done",
    summary: { generationTasks: selectedUnits.length, completed: done + skipped, failed, paused, concurrency, pollTimeoutSec },
    nextRequiredAction: paused ? "批次已暂停，可从批量中心恢复" : failed ? `有 ${failed} 段失败,--only 续取或查错` : "全部生成,可拼片 assemble",
  });
  console.log(`\n── 完成:${done} 生成 / ${skipped} 跳过 / ${failed} 失败${paused ? " / 已暂停" : ""} ──`);
  if (paused) { process.exitCode = 75; return; }
  if (failed) process.exit(1);
}

main().catch((e) => { console.error("[redraw-generate] 异常:", e.message); process.exit(1); });
