// 批量前处理(A10 批量·两种模式通用)。给一批视频的清单,逐个自动跑【看懂源片 analyze-video + 听台词 asr-audio】,
// 失败隔离(一个坏不拖累其余)、出状态报告 batch-status.json,把原料备齐给 codex 后续批量做 LLM 阶段+出片。
//   · 同剧多集模式:manifest 里多个 EPxx 共用一个 WORK_DIR,资产在阶段③由 codex 复用(见 SKILL 批量段)。
//   · 不同视频模式:每个视频给不同 episode(或不同 WORK_DIR),各自独立。
//
// 用法:
//   node batch-prep.mjs --manifest <manifest.json> --work-dir <WORK_DIR> [--model claude-sonnet-4-6] [--skip-asr] [--skip-analyze] [--only EP02,EP03]
//   manifest.json = [{ "video":"D:/.../ep1.mp4", "episode":"EP01", "targetMarket":"韩国短剧" }, ...]
// 环境:FANZI_BASE_URL/FANZI_KEY(analyze 要)、ffmpeg/python+faster-whisper(asr 要)。⚠ analyze 按视频计费(小额)。
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(n) { return process.argv.includes(`--${n}`); }

const manifestPath = arg("manifest");
const workDir = arg("work-dir");
const model = arg("model", "claude-sonnet-4-6");
const skipAsr = hasFlag("skip-asr");
const skipAnalyze = hasFlag("skip-analyze");
const only = (arg("only", "") || "").split(",").map((s) => s.trim()).filter(Boolean);
if (!manifestPath || !workDir) { console.error('用法: --manifest <json> --work-dir <WORK_DIR> [--model ...] [--skip-asr] [--skip-analyze] [--only EP02,EP03]'); process.exit(2); }
if (!existsSync(manifestPath)) { console.error(`manifest 不存在: ${manifestPath}`); process.exit(1); }

const ENG = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
if (!Array.isArray(manifest) || !manifest.length) { console.error("manifest 应为非空数组"); process.exit(1); }

function runNode(script, args) {
  return new Promise((res) => {
    const p = spawn(process.execPath, [join(ENG, script), ...args], { windowsHide: true, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    p.stdout.on("data", (d) => process.stdout.write(d)); // 透传子脚本进度
    p.stderr.on("data", (d) => { err += d.toString(); process.stderr.write(d); });
    p.on("error", (e) => res({ code: -1, err: e.message }));
    p.on("close", (code) => res({ code, err }));
  });
}

const results = [];
for (const item of manifest) {
  const ep = item.episode || "EP01";
  if (only.length && !only.includes(ep)) { console.log(`[batch] 跳过 ${ep}(不在 --only)`); continue; }
  const video = item.video;
  const status = { episode: ep, video, targetMarket: item.targetMarket || "", stages: {} };
  console.log(`\n════════ 批量 ${ep} :: ${video} ════════`);
  try {
    if (!video || !existsSync(video)) throw new Error(`源片不存在: ${video}`);
    // 1) 拷进 源片/EPxx.mp4
    const dest = join(workDir, "源片", `${ep}.mp4`);
    await mkdir(dirname(dest), { recursive: true });
    if (resolve(video) !== resolve(dest)) await copyFile(video, dest);
    const outDir = join(workDir, "源片分析", ep);

    // 2) 视频理解(付费·小额)
    if (!skipAnalyze) {
      const r = await runNode("analyze-video.mjs", ["--video", dest, "--out-dir", outDir, "--episode", ep, "--model", model]);
      status.stages.analyze = r.code === 0 ? "ok" : `fail(${r.code})`;
      if (r.code !== 0) throw new Error("analyze-video 失败:" + (r.err || "").split("\n").slice(-2).join(" "));
    } else status.stages.analyze = "skip";

    // 3) 听台词(本地 whisper·免费)
    if (!skipAsr) {
      const r = await runNode("asr-audio.mjs", ["--video", dest, "--out", join(outDir, "台词", "asr.json"), "--language", "zh"]);
      status.stages.asr = r.code === 0 ? "ok" : `fail(${r.code})`;
      // asr 失败不致命(可能无音轨),记录但继续
    } else status.stages.asr = "skip";

    status.ok = true;
    console.log(`[batch] ✅ ${ep} 前处理完成`);
  } catch (e) {
    status.ok = false;
    status.error = e.message;
    console.error(`[batch] ❌ ${ep} 失败(隔离,不影响其余):${e.message}`);
  }
  results.push(status);
}

// 状态报告(codex 据此做后续 LLM 阶段+出片)
const statusPath = join(workDir, "batch-status.json");
await mkdir(dirname(statusPath), { recursive: true });
await writeFile(statusPath, JSON.stringify({ schemaVersion: "batch-status.v1", workDir, model, generatedFor: results.map((r) => r.episode), results }, null, 2), "utf8");
const okN = results.filter((r) => r.ok).length;
console.log(`\n════════ 批量前处理完成:${okN}/${results.length} 成功 ════════`);
console.log(`状态报告:${statusPath}`);
for (const r of results) console.log(`  ${r.ok ? "✅" : "❌"} ${r.episode}  analyze=${r.stages.analyze} asr=${r.stages.asr}${r.error ? " · " + r.error : ""}`);
console.log(`\n下一步:codex 按 batch-status.json 里 ok 的集,逐集做 契约→资产→设定图→分镜→build-units→出片(同剧多集在阶段③复用 asset_registry;不同视频各自独立)。`);
