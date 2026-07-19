// 电商带货视频生成编排(工程态·崩溃续跑防重扣)。drama-generate 的电商版:读电商工程的分镜清单
// ecommerce_shots.json → 逐 shot 调 gen-video(shot.productImages 当 --images·英文卖点提示词)→
// 工程态账本(续用不重置)→ 可选拼成片。业务规则逐字照抄 skills/ecommerce/SKILL.md。
//
// ── ecommerce_shots.json 契约(SKILL 未定死形状,这里定一个,注释即事实源)──
//   {
//     "meta": {
//       "productName": "商品名",        // 用于成片文件名(SKILL 铁律5:成片名=商品名,不用任务id/提示词id)
//       "aspectRatio": "9:16",          // 9:16 / 16:9 / 3:4 / 4:3 / 1:1(默认 9:16)
//       "videoModel": "seedance_2_720p",// 可选;--model 覆盖;都没有则默认 seedance_2_720p
//       "title": "可选副名"
//     },
//     "shots": [
//       {
//         "id": "shot_01",              // 稳定唯一 id(续跑/跳过的键)
//         "durationSec": 15,            // 正整数秒(默认建议 15)
//         "productImages": [            // 商品参考图:本地路径(绝对/相对工程根/相对生成图)或 http(s) URL;
//           "生成图/main.png",          //   按序对齐 Seedance 提示词里的 @image1/@image2……,缺图会显警不静默跳
//           "https://.../detail.jpg"
//         ],
//         "promptEn": "Create a 15-second 9:16 ... ecommerce video. ..."  // 英文可拍摄微剧本(<2000 字符)
//       }
//     ]
//   }
// 单条 15s 直接交付即一个 shot;3 段×15s 拼 45s 长版即 3 个 shots + --assemble。
//
// 用法:
//   node ecommerce-generate.mjs --dir <WORK_DIR> [--model seedance_2_720p]
//        [--shots <ecommerce_shots.json 路径>]   # 默认找 分镜/ecommerce_shots.json、其次 <root>/ecommerce_shots.json
//        --confirm            # ★烧钱闸:不给它就默认 dry-run(只报价、绝不提交)。别名 --yes / --go
//        [--dry-run]          # 显式 dry-run(同默认;仅为语义清晰)
//        [--only shot_02]     # 只跑指定 shot(逗号分隔;续取失败 shot 也用它)
//        [--assemble]         # 全部出完后自动拼成片(段间音频淡入淡出治爆音)
//        [--self-test]        # 免费自测(纯逻辑 + 默认 dry-run 子进程冒烟,不联网不烧钱)
// 环境:FANZI_BASE_URL/FANZI_KEY(gen-video 要)、SHOTFUN_WORK_DIR 兜底 --dir。
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { projectPaths } from "./lib/paths.mjs";
import { readGenerationTasks, initGenerationTasks, updateStageState } from "./lib/project-state.mjs";
import { estimateCost, registryInfo } from "./lib/task-registry.mjs";
import { refreshRelayVideoRegistry } from "./lib/live-model-registry.mjs";
import { runtimeSelectedModel } from "./lib/runtime-model-selection.mjs";

const ENG = dirname(fileURLToPath(import.meta.url));
function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }
function hasFlag(n) { return process.argv.includes(`--${n}`); }

const DEFAULT_MODEL = "seedance_2_720p";
const DEFAULT_SECONDS = 15; // SKILL 默认首跑 15 秒
const DEFAULT_ASPECT = "9:16";

// 跑子脚本(默认透传 stdio 让进度直出;capture=true 时抓输出)。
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

// ── 纯逻辑(可测·self-test 与真实主循环共用同一份,保证测的就是跑的)──

// 成片/文件名安全化(SKILL 铁律5:成片名用商品名)。去掉 Windows 非法字符,空则兜底 product。
function sanitizeName(s) {
  return String(s || "").replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").trim() || "product";
}

// 段文件名:<商品名>-NN.mp4(SKILL 阶段五:--dir 自然序拼接靠 -01/-02 编号;idx 为全表序号,--only 不改名)。
function segFileName(productName, idx) {
  return `${sanitizeName(productName)}-${String(idx + 1).padStart(2, "0")}.mp4`;
}

// 轻校验:每 shot 要有 id + promptEn + 正整数 durationSec。返回非法 shot id 列表。
function findBadShots(shots) {
  return shots.filter((s) => !s || !s.id || !s.promptEn || !(Number(s.durationSec) > 0)).map((s) => (s && s.id) || "?");
}

// 生成计划 + 烧钱总额(电商默认 i2v 音画同出·不走 v2v)。
function planShots(shots, model) {
  let total = 0;
  const plan = shots.map((s) => {
    const secs = Number(s.durationSec) || 0;
    const cost = estimateCost(model, { seconds: secs }) || 0;
    total += cost;
    return { id: s.id, secs, cost };
  });
  return { plan, total: Math.round(total * 100) / 100 };
}

// 崩溃恢复路由(与真实主循环唯一事实源):
//   completed + 产物在 → skip;submitted + 有 taskNo → resume;
//   结果不明/已失败但未退款 → block；只有明确未创建任务/已退款才允许 gen。
function decideAction(task, outExists) {
  if (task && task.status === "completed" && outExists) return "skip";
  if (task && task.status === "completed" && !outExists) return "block";
  if (task && task.status === "submitted" && task.taskNo) return "resume";
  if (task && (task.status === "submitting" || task.status === "ambiguous" || (task.status === "failed" && task.retrySafe !== true))) return "block";
  return "gen";
}

// shot.productImages → 参考图路径/URL(按序;@imageN 靠这个序对齐,缺图显警不静默跳)。
//   URL 直传(gen-video 会处理);本地路径依次试:绝对 → 相对工程根 → 相对 生成图/。
function resolveProductImages(imgs, root, resultAssetsDir) {
  const out = [];
  for (const raw of imgs || []) {
    const s = String(raw || "").trim();
    if (!s) continue;
    if (/^https?:\/\//i.test(s)) { out.push(s); continue; } // 公网 URL:直传
    if (isAbsolute(s) && existsSync(s)) { out.push(s); continue; }
    const p1 = join(root, s);
    if (existsSync(p1)) { out.push(p1); continue; }
    const p2 = join(resultAssetsDir, s);
    if (existsSync(p2)) { out.push(p2); continue; }
    console.warn(`[ecommerce-generate] ⚠ 商品图不存在: ${s}(@imageN 可能错位,先补图或改路径)`);
  }
  return out;
}

// 定位 ecommerce_shots.json:--shots 优先,其次 分镜/ecommerce_shots.json,再 <root>/ecommerce_shots.json。
function shotsCandidates(root, pp) {
  const explicit = arg("shots", "");
  const list = [];
  if (explicit) list.push(isAbsolute(explicit) ? explicit : join(root, explicit));
  list.push(join(pp.storyboard, "ecommerce_shots.json"));
  list.push(join(root, "ecommerce_shots.json"));
  return list;
}

async function main() {
  const root = arg("dir", process.env.SHOTFUN_WORK_DIR);
  if (!root) { console.error("用法: --dir <WORK_DIR> [--model ...] [--shots ...] --confirm [--only shot_02] [--assemble]"); process.exit(2); }
  const pp = projectPaths(root);

  // 烧钱闸:默认 dry-run,不给 --confirm(或 --yes/--go)绝不提交付费任务。
  const explicitDry = hasFlag("dry-run");
  const confirmed = hasFlag("confirm") || hasFlag("yes") || hasFlag("go");
  const dryRun = explicitDry || !confirmed;
  const doAssemble = hasFlag("assemble");
  const onlyList = (arg("only", "") || "").split(",").map((s) => s.trim()).filter(Boolean);

  // 1) 读 ecommerce_shots.json
  const candidates = shotsCandidates(root, pp);
  const shotsPath = candidates.find((p) => existsSync(p));
  if (!shotsPath) {
    console.error(`缺 ecommerce_shots.json(找过:\n  ${candidates.join("\n  ")})\n先在阶段三写它(契约见本文件头注释)。`);
    process.exit(1);
  }
  let doc;
  try { doc = JSON.parse(await readFile(shotsPath, "utf8")); }
  catch (e) { console.error(`ecommerce_shots.json 解析失败(${shotsPath}): ${e.message}`); process.exit(1); }
  const shots = Array.isArray(doc.shots) ? doc.shots : [];
  if (!shots.length) { console.error("ecommerce_shots.json 里 shots 为空"); process.exit(1); }

  const aspectRatio = doc.meta?.aspectRatio || DEFAULT_ASPECT;
  const productName = sanitizeName(doc.meta?.productName || doc.meta?.title || "product");

  // 轻校验
  const bad = findBadShots(shots);
  if (bad.length) { console.error(`有 ${bad.length} 个 shot 缺 id/promptEn/durationSec(非法),先补全:${bad.join(",")}`); process.exit(1); }
  // 商品可见性提醒(SKILL:商品前 1-3 秒必须可见)——无参考图只警告不硬拦。
  for (const s of shots) if (!(Array.isArray(s.productImages) && s.productImages.length)) console.warn(`[ecommerce-generate] ⚠ ${s.id} 未给 productImages(电商片商品必须可见,建议至少 1 张商品图)`);

  // 2) 模型 + 烧钱闸
  const model = runtimeSelectedModel("video", arg("model", ""), doc.meta?.videoModel || DEFAULT_MODEL);
  const liveModels = await refreshRelayVideoRegistry();
  if (!liveModels.ok) console.warn(`[ecommerce-generate] ⚠ ${liveModels.warning}；真正提交前仍会再次免费预检`);
  const info = registryInfo(model);
  const { plan, total } = planShots(shots, model);
  console.log(`\n── 电商视频生成计划 商品=${productName} 模型=${model}${info ? ` (¥${info.pricePerSecond ?? "?"}/秒)` : "(注册表无此模型,成本未知)"} 画幅=${aspectRatio} ──`);
  for (const p of plan) console.log(`  ${p.id}  ${p.secs}s  ≈¥${p.cost}`);
  console.log(`  ── 合计 ≈ ¥${total}(积分=元)${onlyList.length ? `  [--only ${onlyList.join(",")} 生效]` : ""}`);

  if (dryRun) {
    if (explicitDry) console.log("\n[dry-run] 未提交任何付费任务、未改工程态。");
    else console.log("\n[默认 dry-run·烧钱闸] 未提交任何付费任务。确认价格无误后加 --confirm 真跑(可配 --only 只跑部分)。");
    return;
  }

  // 3) generation_tasks:续用不重置(★保留 taskNo/completed = 崩溃恢复)
  const prev = await readGenerationTasks(root);
  const byId = new Map((prev?.tasks || []).map((t) => [t.unitId, t]));
  const tasks = shots.map((s, idx) => byId.get(s.id) || {
    unitId: s.id, status: "pending", taskNo: null, model,
    requestedDurationSeconds: Number(s.durationSec) || DEFAULT_SECONDS, refStrategy: "A",
    outputPath: `生成视频/${segFileName(productName, idx)}`,
  });
  const gt = await initGenerationTasks(root, { scope: { type: "ecommerce", productName, shots: shots.map((s) => s.id) }, tasks });
  await updateStageState(root, { workflow: "ecommerce", currentStage: "video-generation" });
  const gtById = Object.fromEntries(gt.tasks.map((t) => [t.unitId, t]));

  await mkdir(pp.tmp, { recursive: true });
  await mkdir(pp.resultSegments, { recursive: true });

  // 4) 逐 shot 生成
  let done = 0, skipped = 0, failed = 0;
  for (let idx = 0; idx < shots.length; idx++) {
    const s = shots[idx];
    if (onlyList.length && !onlyList.includes(s.id)) continue;
    const task = gtById[s.id] || {};
    const outPath = join(pp.resultSegments, segFileName(productName, idx));
    const action = decideAction(task, existsSync(outPath));

    if (action === "skip") { console.log(`[skip] ${s.id} 已完成`); skipped++; continue; }

    if (action === "resume") {
      console.log(`[resume] ${s.id} 凭 taskNo=${task.taskNo} 续取(不重新提交)`);
      const r = await runNode("gen-video.mjs", ["--resume-task", task.taskNo, "--out", outPath, "--state-dir", root, "--unit-id", s.id]);
      if (r.code === 0) done++; else { failed++; console.error(`[fail] ${s.id} 续取失败(退出码 ${r.code})`); }
      continue;
    }

    if (action === "block") {
      console.error(`[fail] ${s.id} 上次任务状态=${task.status}，产物缺失或可能已扣费，拒绝自动重交。请按 taskNo 续取或先人工对账。`);
      failed++; continue;
    }

    if (["submit_failed", "refunded", "validation_failed", "preparation_failed"].includes(task.status)) {
      console.log(`[retry-safe] ${s.id} 上次未创建可续取任务(${task.status})，允许重新免费预检后提交。`);
    }

    // 新提交:promptEn 写临时文件走 --prompt-file(避超长 arg)
    const pf = join(pp.tmp, `${s.id}.prompt.txt`);
    await writeFile(pf, String(s.promptEn), "utf8");
    const genArgs = ["--prompt-file", pf, "--out", outPath, "--model", model,
      "--seconds", String(Number(s.durationSec) || DEFAULT_SECONDS), "--aspect-ratio", aspectRatio, "--state-dir", root, "--unit-id", s.id];
    const imgs = resolveProductImages(s.productImages, root, pp.resultAssets);
    if (imgs.length) genArgs.push("--images", imgs.join(","));
    console.log(`[gen] ${s.id} 新提交 ${Number(s.durationSec) || DEFAULT_SECONDS}s${imgs.length ? ` +${imgs.length}参考图` : ""}`);
    const r = await runNode("gen-video.mjs", genArgs);
    if (r.code === 0) done++;
    else { failed++; console.error(`[fail] ${s.id} 退出码 ${r.code}。有 taskNo 只续取；refunded/submit_failed 才可安全重试；ambiguous 请先对账。`); }
  }

  // 5) 可选拼成片(按 shots 顺序拼已存在的段,段间音频淡入淡出治爆音)
  if (doAssemble && !failed) {
    console.log("\n── 拼成片 assemble ──");
    const segPaths = shots.map((s, idx) => join(pp.resultSegments, segFileName(productName, idx))).filter((p) => existsSync(p));
    if (segPaths.length < 2) console.log("[assemble] 段数 <2,单段直接交付,跳过拼接。");
    else {
      await mkdir(pp.resultFinal, { recursive: true });
      const finalOut = join(pp.resultFinal, `${productName}-成片.mp4`);
      const a = await runNode("assemble.mjs", ["--inputs", segPaths.join(","), "--out", finalOut, "--seam-fade", "0.25"]);
      if (a.code === 0) console.log(`✅ 成片: ${finalOut}`); else console.error("拼接失败(可手动 assemble)");
    }
  }

  await updateStageState(root, {
    currentStage: failed ? "video-generation" : "video-generation-done",
    summary: { shots: shots.length, completed: done + skipped, failed },
    nextRequiredAction: failed ? `有 ${failed} 段失败,--only 续取` : (doAssemble ? "成片已拼" : "可拼片 assemble"),
  });
  console.log(`\n── 完成:${done} 生成 / ${skipped} 跳过 / ${failed} 失败 ──`);
  if (failed) process.exit(1);
}

// ─────────────────────────── 免费自测(不联网·不烧钱)───────────────────────────
async function selfTest() {
  let pass = 0, fail = 0;
  const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.error(`  ✗ ${name}`); } };

  // A) 纯逻辑:计划 + 校验 + 路由 + 命名
  const shots = [
    { id: "shot_01", durationSec: 15, productImages: ["main.png"], promptEn: "hook..." },
    { id: "shot_02", durationSec: 10, productImages: ["main.png", "https://x/y.jpg"], promptEn: "proof..." },
  ];
  const { plan, total } = planShots(shots, DEFAULT_MODEL);
  const expect = (estimateCost(DEFAULT_MODEL, { seconds: 15 }) + estimateCost(DEFAULT_MODEL, { seconds: 10 }));
  ok("planShots 逐段成本正确", plan.length === 2 && plan[0].secs === 15);
  ok("planShots 总额=各段之和且>0", total > 0 && Math.abs(total - Math.round(expect * 100) / 100) < 1e-9);
  ok("findBadShots 放行合法 shots", findBadShots(shots).length === 0);
  ok("findBadShots 抓缺 promptEn", findBadShots([{ id: "x", durationSec: 5 }]).length === 1);
  ok("findBadShots 抓 durationSec<=0", findBadShots([{ id: "x", durationSec: 0, promptEn: "p" }]).length === 1);

  // 崩溃恢复路由(与真实主循环共用 decideAction)
  ok("route: completed+产物在 → skip", decideAction({ status: "completed", taskNo: "T1" }, true) === "skip");
  ok("route: completed+产物丢 → block(防重复付费)", decideAction({ status: "completed", taskNo: "T1" }, false) === "block");
  ok("route: submitted+taskNo → resume(防双扣)", decideAction({ status: "submitted", taskNo: "T9" }, false) === "resume");
  ok("route: ambiguous → block(先对账)", decideAction({ status: "ambiguous", taskNo: null }, false) === "block");
  ok("route: refunded → gen(可安全重试)", decideAction({ status: "refunded", retrySafe: true }, false) === "gen");
  ok("route: pending → gen", decideAction({ status: "pending", taskNo: null }, false) === "gen");
  ok("route: 无账本 → gen", decideAction(undefined, false) === "gen");

  ok("segFileName 用商品名+序号补零", segFileName("Glow Serum", 0) === "Glow Serum-01.mp4" && segFileName("p", 9) === "p-10.mp4");
  ok("sanitizeName 去非法字符/兜底", sanitizeName("a/b:c") === "a_b_c" && sanitizeName("  ") === "product");

  // B) resolveProductImages:临时目录里放真文件 + URL 直传 + 缺图丢弃
  const tmpRoot = await mkdtemp(join(tmpdir(), "ecom-selftest-"));
  try {
    const rp = projectPaths(tmpRoot);
    await mkdir(rp.resultAssets, { recursive: true });
    await writeFile(join(tmpRoot, "main.png"), "x", "utf8");        // 相对工程根
    await writeFile(join(rp.resultAssets, "detail.png"), "x", "utf8"); // 相对 生成图/
    const resolved = resolveProductImages(["main.png", "detail.png", "https://cdn/x.jpg", "missing.png"], tmpRoot, rp.resultAssets);
    ok("resolveProductImages 命中 相对根 + 生成图 + URL,丢缺图", resolved.length === 3 && resolved.some((p) => p.endsWith("main.png")) && resolved.includes("https://cdn/x.jpg") && !resolved.some((p) => p.includes("missing")));

    // C) 端到端冒烟:默认(未 --confirm)= dry-run,报价后返回,绝不写 generation_tasks / 不联网
    await mkdir(rp.storyboard, { recursive: true });
    await writeFile(join(rp.storyboard, "ecommerce_shots.json"), JSON.stringify({
      meta: { productName: "Glow Serum", aspectRatio: "9:16", videoModel: DEFAULT_MODEL },
      shots,
    }, null, 2), "utf8");
    const child = await runNode("ecommerce-generate.mjs", ["--dir", tmpRoot], { capture: true });
    const stdout = child.out + child.err;
    ok("默认 dry-run 子进程退出 0", child.code === 0);
    ok("默认 dry-run 打印烧钱闸提示", /默认 dry-run/.test(stdout) && /合计/.test(stdout));
    ok("默认 dry-run 未写 generation_tasks.json(未烧钱)", !existsSync(rp.generationTasks));

    // 显式 --dry-run 同样安全返回
    const child2 = await runNode("ecommerce-generate.mjs", ["--dir", tmpRoot, "--dry-run", "--confirm"], { capture: true });
    ok("显式 --dry-run 压过 --confirm(仍不提交)", child2.code === 0 && /\[dry-run\]/.test(child2.out + child2.err) && !existsSync(rp.generationTasks));
  } finally {
    await rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
  }

  console.log(`\n── self-test: ${pass} 通过 / ${fail} 失败 ──`);
  if (fail) process.exit(1);
}

if (hasFlag("self-test")) {
  selfTest().catch((e) => { console.error("[ecommerce-generate] self-test 异常:", e.message); process.exit(1); });
} else {
  main().catch((e) => { console.error("[ecommerce-generate] 异常:", e.message); process.exit(1); });
}
