// 单镜头工作流 CLI（能力 P1 #17 · universal 模式「一句话出片」）。
// 忠实移植 ShotFun shotfun-core/scripts/cli/one-shot.js + workflows/single-shot-workflow.js 的编排：
//   一句话 → task-registry 自动选图/视频模型 → gen-image 出设定图 → gen-video 图生视频 → 落盘。
// 只换工具标签/端点/目录到 rebuild 约定，业务规则（选型→图→i2v 两步、成本门禁、dry-run、resume 锚）逐条照抄。
//
// ─── 忠实映射（ShotFun 原件 → 本文件） ─────────────────────────────────────────────
//   single-shot-workflow.js buildSingleShotPlan  → buildPlan()（选图/选视频 + 估价两步计划）
//   selectTaskPreset(category:'image'/'video')   → selectImageModel()/selectVideoModel()（用 rebuild task-registry）
//   estimateCost + withCostGuard                  → 报总价 + 成本门禁（超阈值需 --confirm）
//   dryRun 只落计划不调 API                        → --dry-run（★默认开，烧钱闸）
//   manifest / step sidecar / project index       → run-ledger startWorkflowRun / step / finish
//   text-to-image-service / image-to-video-service→ spawn engine/gen-image.mjs / gen-video.mjs（不改它们）
//   PLANNED_IMAGE_URL 占位 → 图步骤真实产物注入视频步骤 → 先出 setup.png 再喂 gen-video --image
//
// ─── 硬约束 ────────────────────────────────────────────────────────────────────────
//   · 绝不改现有 gen-image/gen-video；只以子进程方式 spawn。
//   · 付费两步（图 + 视频）默认 --dry-run；真跑需显式 --execute。
//   · 状态先于付费落盘：视频步骤提交前 initGenerationTasks（凭 taskNo 续跑防重扣）。
//
// 用法：
//   node one-shot.mjs --prompt "一句话画面描述" --dir <WORK_DIR> [--dry-run] \
//        [--image-model auto] [--video-model auto] [--scene drama] \
//        [--seconds 5] [--aspect-ratio 9:16] [--resolution 720p] [--image-size 1024x1024] \
//        [--image-prompt "覆盖图提示"] [--video-prompt "覆盖视频提示"] [--no-audio] \
//        [--poll-timeout 480] [--out-dir <目录>] [--max-cost 10]
//   真跑（关掉烧钱闸）：加 --execute；估价超阈值再加 --confirm。
//   免费自测（不联网/不花钱）：node one-shot.mjs --self-test
//
// 环境变量：FANZI_BASE_URL、FANZI_KEY（透传给子进程 gen-image/gen-video）。
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveRoot, projectPaths, relFromRoot } from "./lib/paths.mjs";
import { REGISTRY, registryInfo, estimateCost, selectVideoModel, isBad } from "./lib/task-registry.mjs";
import { registerArtifact, writeStateBeforePaid, updateStageState } from "./lib/project-state.mjs";
import { startWorkflowRun } from "./lib/run-ledger.mjs";
import { runtimeSelectedModel } from "./lib/runtime-model-selection.mjs";

// ─────────────────────────── CLI 参数（与 gen-image/gen-video 同风格） ───────────────────────────
function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}
function round2(n) {
  return Math.round(n * 100) / 100;
}
function tsId() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// ─────────────────────────── 图片模型自动选型 ───────────────────────────
// task-registry 里 selectVideoModel 只管视频；图片同源用 REGISTRY 的 recommend 分挑一个，
// 忠实对应 ShotFun selectTaskPreset(category:'image')：硬过滤 KNOWN_BAD，再按场景分排序、平局便宜优先。
function selectImageModel({ scene = "drama" } = {}) {
  const cands = Object.entries(REGISTRY)
    .filter(([id, m]) => m.kind === "image" && !isBad(id))
    .map(([id, m]) => ({ id, m, score: (m.recommend && m.recommend[scene]) || 0, price: m.pricePerCall || 0 }));
  if (!cands.length) return { id: "CX-gpt-image-2", reason: "registry 无图片模型·回退默认 CX-gpt-image-2" };
  cands.sort((a, b) => b.score - a.score || a.price - b.price);
  const win = cands[0];
  return {
    id: win.id,
    displayName: win.m.displayName,
    pricePerCall: win.price,
    reason: `场景=${scene} 推荐分 ${win.score}·候选 ${cands.length} 选优`,
    alternatives: cands.slice(1, 3).map((c) => ({ id: c.id, score: c.score, price: c.price })),
  };
}

// ─────────────────────────── 两步计划 + 估价（对应 buildSingleShotPlan） ───────────────────────────
// scene：selectVideoModel/selectImageModel 的场景键（redraw/drama/koubo/ecommerce）。
function buildPlan({ prompt, imagePrompt, videoPrompt, imageModel, videoModel, scene, seconds, aspectRatio, resolution }) {
  const configuredImage = runtimeSelectedModel("image", imageModel === "auto" ? "" : imageModel, "");
  const configuredVideo = runtimeSelectedModel("video", videoModel === "auto" ? "" : videoModel, "");
  // ① 图片步骤：--image-model auto → 自动选；否则用户指定直用。
  const imageSel = configuredImage
    ? { id: configuredImage, reason: process.env.SHOTFUN_IMAGE_MODEL ? "软件设置页当前选择" : "用户指定", ...(registryInfo(configuredImage) ? { displayName: registryInfo(configuredImage).displayName } : {}) }
    : selectImageModel({ scene });
  const imageId = imageSel.id;
  const imageInfo = registryInfo(imageId);
  const imageCost = imageInfo ? estimateCost(imageId, { calls: 1 }) : null; // registry 外的图模型价未知

  // ② 视频步骤：i2v（图生视频，用图片参考、非视频参考 → useVideoRef=false）。
  const videoSel = configuredVideo
    ? { id: configuredVideo, reason: process.env.SHOTFUN_VIDEO_MODEL ? "软件设置页当前选择" : "用户指定", ...(registryInfo(configuredVideo) ? { displayName: registryInfo(configuredVideo).displayName } : {}) }
    : selectVideoModel({ needs: {}, scene, useVideoRef: false });
  const videoId = videoSel.id;
  const videoInfo = registryInfo(videoId);
  const videoCost = videoInfo ? estimateCost(videoId, { seconds, useVideoRef: false }) : null;

  const costKnown = imageCost != null && videoCost != null;
  const total = round2((imageCost || 0) + (videoCost || 0));

  return {
    workflow: "one-shot",
    workflowVersion: "2026.07.14",
    prompt,
    scene,
    steps: [
      {
        stepId: "01-image",
        name: "image",
        tool: "gen-image.mjs",
        model: imageId,
        selection: imageSel,
        prompt: imagePrompt || prompt,
        estimatedCost: imageCost,
      },
      {
        stepId: "02-video",
        name: "video",
        tool: "gen-video.mjs",
        model: videoId,
        selection: videoSel,
        prompt: videoPrompt || prompt,
        seconds,
        aspectRatio,
        resolution,
        upstream: ["01-image"],
        estimatedCost: videoCost,
      },
    ],
    cost: { estimated: total, currency: "credits(≈人民币元)", known: costKnown, breakdown: { image: imageCost, video: videoCost } },
  };
}

// ─────────────────────────── 子进程 spawn（不改 gen-image/gen-video，只调用） ───────────────────────────
function runNode(scriptName, args, root) {
  return new Promise((res) => {
    const scriptPath = fileURLToPath(new URL(scriptName, import.meta.url));
    // 透传全部环境变量（FANZI_BASE_URL/FANZI_KEY 等）+ 注入工作根，风格同 asr-audio.mjs。
    const p = spawn(process.execPath, [scriptPath, ...args], {
      windowsHide: true,
      env: { ...process.env, SHOTFUN_WORK_DIR: root },
    });
    let stdout = "", stderr = "";
    p.stdout.on("data", (d) => { const s = d.toString("utf8"); stdout += s; process.stdout.write(s); });
    p.stderr.on("data", (d) => { const s = d.toString("utf8"); stderr += s; process.stderr.write(s); });
    p.on("error", (e) => res({ code: -1, stdout, stderr: e.message }));
    p.on("close", (code) => res({ code, stdout, stderr }));
  });
}

// ─────────────────────────── 免费自测（不联网/不花钱）──────────────────────────────
// 只跑「选型 + 估价 + 两步计划」纯计算路径，断言形状正确。对应 dry-run 的核心逻辑但不落盘。
function selfTest() {
  let pass = 0, fail = 0;
  const check = (name, cond) => { if (cond) { pass++; console.log(`  ✅ ${name}`); } else { fail++; console.error(`  ❌ ${name}`); } };
  console.log("[one-shot] 自测：一句话 → 两步计划 + 估价");

  const plan = buildPlan({
    prompt: "一位快递员站在城市街角回头张望",
    imagePrompt: "", videoPrompt: "",
    imageModel: "auto", videoModel: "auto", scene: "drama",
    seconds: 5, aspectRatio: "9:16", resolution: "720p",
  });

  check("有两个步骤(图→视频)", plan.steps.length === 2);
  check("步骤01是 gen-image", plan.steps[0].tool === "gen-image.mjs");
  check("步骤02是 gen-video 且依赖01", plan.steps[1].tool === "gen-video.mjs" && plan.steps[1].upstream.includes("01-image"));
  check("自动选的图模型在 REGISTRY 且是 image", registryInfo(plan.steps[0].model)?.kind === "image");
  check("自动图片模型优先 CX-gpt-image-2", plan.steps[0].model === "CX-gpt-image-2");
  check("自动选的视频模型在 REGISTRY 且是 video", registryInfo(plan.steps[1].model)?.kind === "video");
  check("总价为已知正数", plan.cost.known === true && plan.cost.estimated > 0);
  check("总价=图价+视频价", round2((plan.cost.breakdown.image || 0) + (plan.cost.breakdown.video || 0)) === plan.cost.estimated);

  // 视频秒数×单价：换个秒数总价应线性变化（证明 estimateCost 真按秒算）。
  const plan10 = buildPlan({ prompt: "x", imageModel: "auto", videoModel: "auto", scene: "drama", seconds: 10, aspectRatio: "9:16", resolution: "720p" });
  const vInfo = registryInfo(plan.steps[1].model);
  if (vInfo?.billing === "per_second") {
    check("视频价随秒数线性(5s→10s翻倍)", round2(plan10.cost.breakdown.video) === round2(plan.cost.breakdown.video * 2));
  } else {
    check("视频按次计费·秒数不影响价", plan10.cost.breakdown.video === plan.cost.breakdown.video);
  }

  // 用户指定模型应绕过自动选型。
  const planFixed = buildPlan({ prompt: "x", imageModel: "gpt-image-1.5", videoModel: "SD2.0-720p-fast", scene: "drama", seconds: 5, aspectRatio: "9:16", resolution: "720p" });
  check("用户指定图模型被采用", planFixed.steps[0].model === "gpt-image-1.5");
  check("用户指定视频模型被采用", planFixed.steps[1].model === "SD2.0-720p-fast");

  console.log(`\n[one-shot] 自测结果: ${pass} 过 / ${fail} 挂`);
  console.log(JSON.stringify({ selfTest: true, pass, fail, samplePlan: { models: [plan.steps[0].model, plan.steps[1].model], cost: plan.cost } }, null, 2));
  process.exit(fail === 0 ? 0 : 1);
}

// ─────────────────────────── 主流程 ───────────────────────────
async function main() {
  if (hasFlag("self-test") || hasFlag("selftest")) return selfTest();

  const prompt = arg("prompt");
  if (!prompt) {
    console.error('用法: --prompt "一句话画面" --dir <WORK_DIR> [--dry-run] [--video-model auto] [--image-model auto] [--seconds 5]\n真跑加 --execute；自测用 --self-test');
    process.exit(2);
  }
  const root = resolveRoot(arg("dir", ""));

  // ★烧钱闸：默认 dry-run，只有显式 --execute 才真跑（--dry-run 只是把默认再明写一遍）。
  const dryRun = hasFlag("dry-run") || !hasFlag("execute");
  const scene = arg("scene", "drama");
  const imageModel = arg("image-model", "auto");
  const videoModel = arg("video-model", "auto");
  const seconds = Number(arg("seconds", "5"));
  const aspectRatio = arg("aspect-ratio", "9:16");
  const resolution = arg("resolution", "720p");
  const imageSize = arg("image-size", ""); // 空=交给 gen-image 默认(1024x1024)
  const imagePrompt = arg("image-prompt", "");
  const videoPrompt = arg("video-prompt", "");
  const noAudio = hasFlag("no-audio");
  const pollTimeout = arg("poll-timeout", "480");
  const maxCost = Number(arg("max-cost", "10"));
  const confirm = hasFlag("confirm");

  const plan = buildPlan({ prompt, imagePrompt, videoPrompt, imageModel, videoModel, scene, seconds, aspectRatio, resolution });

  // ─── 报总价（成本门禁的展示部分） ───
  console.log(`[one-shot] 计划：${plan.steps[0].model}(图) → ${plan.steps[1].model}(视频 ${seconds}s ${aspectRatio})`);
  console.log(`[one-shot] 估价：图 ${fmtCost(plan.cost.breakdown.image)} + 视频 ${fmtCost(plan.cost.breakdown.video)} = 合计 ${fmtCost(plan.cost.estimated)}${plan.cost.known ? "" : "（含未知项·实际可能更高）"}`);

  // ─── dry-run：只落计划不花钱不联网 ───
  if (dryRun) {
    console.log("[one-shot] 🧪 dry-run（默认烧钱闸）——不调用任何付费接口。真跑请加 --execute。");
    console.log(JSON.stringify({ ok: true, dryRun: true, root, outDirPreview: join(projectPaths(root).freeGen, "one-shot-<runId>"), plan }, null, 2));
    return;
  }

  // ─── 成本门禁：估价超阈值 / 价未知 → 需 --confirm ───
  if ((!plan.cost.known || plan.cost.estimated > maxCost) && !confirm) {
    const why = !plan.cost.known ? "存在未知价（模型不在 registry）" : `预估 ${fmtCost(plan.cost.estimated)} 超过阈值 ${fmtCost(maxCost)}`;
    console.error(`[one-shot] ⛔ 成本门禁：${why}。确认要花钱请加 --confirm（或调 --max-cost）。`);
    process.exit(3);
  }

  const runId = tsId();
  const outDir = arg("out-dir", "") || join(projectPaths(root).freeGen, `one-shot-${runId}`);
  const imgOut = join(outDir, "setup.png");
  const vidOut = join(outDir, "shot.mp4");
  const unitId = `one_shot_${runId}`;
  await mkdir(outDir, { recursive: true });

  // 审计账本（对应 ShotFun manifest/steps/project index）。
  const run = await startWorkflowRun({ root, workflow: "one-shot", goal: prompt, slug: "one-shot", inputs: { prompt, plan } });
  await run.log({ event: "cost_estimate", estimated: plan.cost.estimated, known: plan.cost.known });
  await updateStageState(root, { currentStage: "one-shot", stagePatch: { id: "one-shot", status: "running", summary: prompt.slice(0, 80) } });

  // ═══ 步骤① 出设定图（spawn gen-image.mjs；--state-dir 让它自登记 artifact） ═══
  await run.log({ event: "step_start", stepId: "01-image", model: plan.steps[0].model });
  const imgArgs = [
    "--prompt", plan.steps[0].prompt,
    "--out", imgOut,
    "--model", plan.steps[0].model,
    "--state-dir", root,
    "--artifact-kind", "reference",
    "--artifact-label", "one-shot 设定图",
  ];
  if (imageSize) imgArgs.push("--size", imageSize);
  const imgRes = await runNode("gen-image.mjs", imgArgs, root);
  if (imgRes.code !== 0 || !existsSync(imgOut)) {
    await run.step("01-image", { taskCode: plan.steps[0].model, status: "failed", inputHash: null });
    await run.finish({ status: "failed" });
    await updateStageState(root, { stagePatch: { id: "one-shot", status: "failed", summary: "出图失败" } });
    console.error(`[one-shot] ❌ 出图失败（gen-image code=${imgRes.code}）。已止步，未提交视频（不浪费视频钱）。`);
    process.exit(1);
  }
  await run.step("01-image", { taskCode: plan.steps[0].model, status: "ok", pricePerCall: plan.cost.breakdown.image, registryId: plan.steps[0].model, resultUrls: [] });
  await run.log({ event: "step_end", stepId: "01-image", status: "ok" });
  console.log(`[one-shot] ✅ 设定图已出：${imgOut}`);

  // ═══ 步骤② 图生视频（先落任务态再付费 → 凭 taskNo 续跑防重扣；spawn gen-video.mjs） ═══
  // 状态先于付费：视频提交前 initGenerationTasks，让 gen-video --unit-id 能回写 taskNo/completed。
  await writeStateBeforePaid(root, {
    stage: "one-shot",
    tasks: {
      scope: { type: "one-shot", runId },
      stage: "submit",
      tasks: [{
        unitId,
        model: plan.steps[1].model,
        requestedDurationSeconds: seconds,
        outputPath: relFromRoot(root, vidOut),
        promptTextPath: null,
      }],
    },
  });

  await run.log({ event: "step_start", stepId: "02-video", model: plan.steps[1].model });
  const vidArgs = [
    "--prompt", plan.steps[1].prompt,
    "--out", vidOut,
    "--model", plan.steps[1].model,
    "--seconds", String(seconds),
    "--aspect-ratio", aspectRatio,
    "--resolution", resolution,
    "--image", imgOut, // ★上游真实设定图注入 i2v（对应 ShotFun PLANNED_IMAGE_URL → 真图替换）
    "--poll-timeout", String(pollTimeout),
    "--state-dir", root,
    "--unit-id", unitId,
  ];
  if (noAudio) vidArgs.push("--no-audio");
  const vidRes = await runNode("gen-video.mjs", vidArgs, root);
  if (vidRes.code !== 0 || !existsSync(vidOut)) {
    await run.step("02-video", { taskCode: plan.steps[1].model, status: "failed", inputHash: null });
    await run.finish({ status: "failed", userArtifacts: [{ type: "image", path: imgOut }] });
    await updateStageState(root, { stagePatch: { id: "one-shot", status: "failed", summary: "出视频失败(图已生成)" } });
    console.error(`[one-shot] ❌ 出视频失败（gen-video code=${vidRes.code}）。设定图仍在：${imgOut}。凭 unitId=${unitId} 可续跑。`);
    process.exit(1);
  }
  await run.step("02-video", { taskCode: plan.steps[1].model, status: "ok", pricePerCall: plan.cost.breakdown.video, registryId: plan.steps[1].model, resultUrls: [] });
  await run.log({ event: "step_end", stepId: "02-video", status: "ok" });

  // 收尾：登记成片 artifact + 阶段完成 + run 汇总。
  await registerArtifact(root, { type: "video", kind: "segment", label: "one-shot 成片", path: vidOut, stage: "one-shot", status: "ready" });
  await updateStageState(root, { stagePatch: { id: "one-shot", status: "completed", summary: "一句话出片完成" } });
  const summary = await run.finish({ status: "ok", userArtifacts: [{ type: "image", path: imgOut }, { type: "video", path: vidOut }] });

  console.log(`[one-shot] 🎬 完成：${vidOut}`);
  console.log(JSON.stringify({ ok: true, runId: summary.runId, root, outDir, image: imgOut, video: vidOut, cost: plan.cost }, null, 2));
}

function fmtCost(v) {
  return v == null ? "¥?" : `¥${round2(v)}`;
}

main().catch((e) => {
  console.error("[one-shot] 异常:", e && e.message ? e.message : String(e));
  process.exit(1);
});
