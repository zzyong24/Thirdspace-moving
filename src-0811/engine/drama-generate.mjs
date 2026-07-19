// 短剧模式视频生成编排(工程态·崩溃续跑防重扣)。转绘 redraw-generate 的短剧版:更简——
// 无 v2v / 无 A-B / 无糊源片,读 分镜/storyboard.json → 确定性编译+硬校验 → 逐 shot 调 gen-video。
// 最终付费 prompt 只读版本化 prompt_manifest，禁止把 storyboard 里的手写 promptEn 直接提交。
//
// 用法:
//   node drama-generate.mjs --dir <WORK_DIR> [--model seedance_2_720p]
//        [--dry-run]         # 只算计划+烧钱总额,绝不提交
//        [--only shot_03]    # 只跑指定 shot(逗号分隔;续取失败 shot 也用它)
//        [--assemble]        # 全部出完后自动拼成片
// 环境:FANZI_BASE_URL/FANZI_KEY(gen-video 要)、SHOTFUN_WORK_DIR 兜底 --dir。
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { projectPaths, resolveProjectPath } from "./lib/paths.mjs";
import { readGenerationTasks, initGenerationTasks, updateStageState } from "./lib/project-state.mjs";
import { estimateCost, registryInfo } from "./lib/task-registry.mjs";
import { refreshRelayVideoRegistry } from "./lib/live-model-registry.mjs";
import { buildDramaPrompts } from "./build-drama-prompts.mjs";
import { validateDramaProject } from "./validate-drama.mjs";
import { runtimeSelectedModel } from "./lib/runtime-model-selection.mjs";

const ENG = dirname(fileURLToPath(import.meta.url));
function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }
function hasFlag(n) { return process.argv.includes(`--${n}`); }

const root = arg("dir", process.env.SHOTFUN_WORK_DIR);
const dryRun = hasFlag("dry-run");
const doAssemble = hasFlag("assemble");
const onlyList = (arg("only", "") || "").split(",").map((s) => s.trim()).filter(Boolean);
if (!root) { console.error("用法: --dir <WORK_DIR> [--model ...] [--dry-run] [--only shot_03] [--assemble]"); process.exit(2); }

const pp = projectPaths(root);
const storyboardPath = join(pp.storyboard, "storyboard.json");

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

// manifest 已把 asset id → @imageN → 文件路径固化；缺任何一张都硬拦，绝不能跳过后让编号错位。
function resolveManifestImages(rootDir, shotEntry) {
  const imgs = [];
  for (const binding of shotEntry?.assets || []) {
    const path = resolveProjectPath(rootDir, binding.imagePath);
    if (!existsSync(path)) throw new Error(`${shotEntry.id}: 缺 ${binding.marker} 对应资产 ${binding.assetId}: ${path}`);
    imgs.push(path);
  }
  return imgs;
}

async function main() {
  // 1) 读 storyboard.json
  if (!existsSync(storyboardPath)) { console.error(`缺 storyboard.json: ${storyboardPath}\n先在阶段①拆分镜写它。`); process.exit(1); }
  const sb = JSON.parse(await readFile(storyboardPath, "utf8"));
  const shots = Array.isArray(sb.shots) ? sb.shots : [];
  if (!shots.length) { console.error("storyboard.json 里 shots 为空"); process.exit(1); }
  const unknownOnly = onlyList.filter((id) => !shots.some((shot) => shot?.id === id));
  if (unknownOnly.length) { console.error(`--only 包含不存在的镜头: ${unknownOnly.join(", ")}`); process.exit(2); }
  const aspectRatio = sb.meta?.aspectRatio || "9:16";

  // 这里只做任务路由所需的最小读取；新付费提交会在下面经过完整结构契约、编译器和独立校验器。
  const bad = shots.filter((s) => !s || !s.id || !(Number(s.durationSec) > 0));
  if (bad.length) { console.error(`storyboard 有 ${bad.length} 个 shot 缺 id/durationSec(非法),先补全:${bad.map((s) => s?.id || "?").join(",")}`); process.exit(1); }

  // 2) 模型 + 烧钱闸
  const model = runtimeSelectedModel("video", arg("model", ""), sb.meta?.videoModel || "seedance_2_720p");
  const liveModels = await refreshRelayVideoRegistry();
  if (!liveModels.ok) console.warn(`[drama-generate] ⚠ ${liveModels.warning}；真正提交前仍会再次免费预检`);
  const info = registryInfo(model);
  if (!info) { console.error(`✗ P1-04:未知模型「${model}」(注册表无价目),拒绝执行——不按 0 价跑。请换 task-registry 里在册的模型。`); process.exit(1); }
  let total = 0;
  const plan = shots.map((s) => {
    const secs = Number(s.durationSec) || 0;
    const cost = estimateCost(model, { seconds: secs }) || 0; // 短剧不用 v2v
    total += cost;
    return { id: s.id, secs, cost };
  });
  console.log(`\n── 短剧生成计划 模型=${model}${info ? ` (¥${info.pricePerSecond ?? "?"}/秒)` : "(注册表无此模型,成本未知)"} 画幅=${aspectRatio} ──`);
  for (const p of plan) console.log(`  ${p.id}  ${p.secs}s  ≈¥${p.cost}`);
  console.log(`  ── 合计 ≈ ¥${Math.round(total * 100) / 100}(积分=元)${onlyList.length ? `  [--only ${onlyList.join(",")} 生效]` : ""}`);

  // 3) 先读取旧任务，保证已有 taskNo 永远优先续取，不因新提示词契约而自动重交。
  const prev = await readGenerationTasks(root);
  const byId = new Map((prev?.tasks || []).map((t) => [t.unitId, t]));
  const tasks = shots.map((s) => byId.get(s.id) || {
    unitId: s.id, status: "pending", taskNo: null, model,
    requestedDurationSeconds: Number(s.durationSec) || 0, refStrategy: "A",
    outputPath: `生成视频/${s.id}.mp4`,
  });

  const selectedShots = shots.filter((s) => !onlyList.length || onlyList.includes(s.id));
  const needsNewSubmission = selectedShots.some((s) => {
    const task = byId.get(s.id);
    const outPath = join(pp.resultSegments, `${s.id}.mp4`);
    if (task?.status === "completed" && existsSync(outPath)) return false;
    if (task?.status === "submitted" && task.taskNo) return false;
    if (task?.status === "submitting" || task?.status === "ambiguous" || (task?.status === "failed" && task.retrySafe !== true)) return false;
    return true;
  });

  let compiled = null;
  let promptEntries = new Map();
  if (dryRun || needsNewSubmission) {
    try {
      compiled = buildDramaPrompts({ root, model });
      const checked = validateDramaProject({ root, model, requireGeneratedAssets: !dryRun, onlyShotIds: onlyList });
      for (const warning of checked.warnings) console.warn(`[drama-preflight] ⚠ ${warning}`);
      if (!checked.ok) throw new Error(`付费前短剧校验失败:\n- ${checked.errors.join("\n- ")}`);
      promptEntries = new Map(compiled.manifest.shots.map((entry) => [entry.id, entry]));
      console.log(`[drama-preflight] ✅ ${compiled.manifest.promptCoreVersion} / ${compiled.manifest.versionId} 编译及校验通过`);
    } catch (error) {
      console.error(`[drama-preflight] ✗ ${error.message}`);
      process.exit(1);
    }
  }

  if (dryRun) { console.log("\n[dry-run] 提示词契约与最终编译版本已通过；未提交任何付费任务、未改工程态。确认无误后去掉 --dry-run 真跑。"); return; }

  // 4) generation_tasks:续用不重置(保留 taskNo/completed = 崩溃恢复)
  const gt = await initGenerationTasks(root, { scope: { type: "drama", shots: shots.map((s) => s.id) }, tasks });
  await updateStageState(root, { workflow: "drama-oneshot", currentStage: "video-generation" });
  const gtById = Object.fromEntries(gt.tasks.map((t) => [t.unitId, t]));

  await mkdir(pp.tmp, { recursive: true });
  await mkdir(pp.resultSegments, { recursive: true });

  // 5) 逐 shot 生成
  let done = 0, skipped = 0, failed = 0;
  for (const s of shots) {
    if (onlyList.length && !onlyList.includes(s.id)) continue;
    const task = gtById[s.id] || {};
    const outPath = join(pp.resultSegments, `${s.id}.mp4`);

    if (task.status === "completed" && existsSync(outPath)) { console.log(`[skip] ${s.id} 已完成`); skipped++; continue; }

    if (task.status === "submitted" && task.taskNo) {
      console.log(`[resume] ${s.id} 凭 taskNo=${task.taskNo} 续取(不重新提交)`);
      const r = await runNode("gen-video.mjs", ["--resume-task", task.taskNo, "--out", outPath, "--state-dir", root, "--unit-id", s.id]);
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

    // 新提交只允许使用编译器产出的版本化 prompt；旧手写 promptEn 永不进入付费请求。
    const promptEntry = promptEntries.get(s.id);
    if (!promptEntry) { failed++; console.error(`[fail] ${s.id} 缺已校验 prompt manifest 条目，拒绝提交`); continue; }
    const pf = resolveProjectPath(root, promptEntry.promptFile);
    const genArgs = ["--prompt-file", pf, "--out", outPath, "--model", model,
      "--seconds", String(Number(s.durationSec) || 5), "--aspect-ratio", aspectRatio, "--state-dir", root, "--unit-id", s.id];
    let imgs;
    try { imgs = resolveManifestImages(root, promptEntry); }
    catch (error) { failed++; console.error(`[fail] ${error.message}`); continue; }
    if (imgs.length) genArgs.push("--images", imgs.join(","));
    console.log(`[gen] ${s.id} 新提交 ${Number(s.durationSec) || 5}s${imgs.length ? ` +${imgs.length}参考图` : ""}`);
    const r = await runNode("gen-video.mjs", genArgs);
    if (r.code === 0) done++;
    else { failed++; console.error(`[fail] ${s.id} 退出码 ${r.code}。有 taskNo 只续取；refunded/submit_failed 才可安全重试；ambiguous 请先对账。`); }
  }

  // 6) 可选拼成片
  if (doAssemble && !failed) {
    console.log("\n── 拼成片 assemble ──");
    const finalOut = join(pp.resultFinal, `${(sb.meta?.title || "成片").replace(/[\\/:*?"<>|]/g, "_")}.mp4`);
    await mkdir(pp.resultFinal, { recursive: true });
    const a = await runNode("assemble.mjs", ["--dir", pp.resultSegments, "--out", finalOut]);
    if (a.code === 0) console.log(`✅ 成片: ${finalOut}`); else console.error("拼接失败(可手动 assemble)");
  }

  await updateStageState(root, {
    currentStage: failed ? "video-generation" : "video-generation-done",
    summary: { shots: shots.length, completed: done + skipped, failed },
    nextRequiredAction: failed ? `有 ${failed} 段失败,--only 续取` : (doAssemble ? "成片已拼" : "可拼片 assemble"),
  });
  console.log(`\n── 完成:${done} 生成 / ${skipped} 跳过 / ${failed} 失败 ──`);
  if (failed) process.exit(1);
}

main().catch((e) => { console.error("[drama-generate] 异常:", e.message); process.exit(1); });
