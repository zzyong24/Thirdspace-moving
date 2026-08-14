// 语音转写 CLI(听源片音轨拿台词)。抽音频(ffmpeg)→ 转写 → 台词 JSON(带时间戳)。
// 正式链路:① Growth 按次授权的千问 qwen3-asr-flash(<=5分钟、<=10MB) → ②本机
// faster-whisper 安全回退。ASR 不复用 OmniHi 长期 Key，也不再调用旧兼容转写端点。
//
// 用法:
//   node asr-audio.mjs --video "<源片.mp4>" --out "<源片分析/EP01/台词/asr.json>" [--language zh]
//        [--model-dir <faster-whisper CT2模型目录>] [--python <python.exe>] [--initial-prompt "剧情提示"]
//        [--local-only] [--cloud-only] [--paid-attempt 1]
// 环境:ffmpeg 走 PATH;云端转写只读 Electron 主进程随机生成的 loopback broker 地址和口令。
import { writeFile, mkdir, readFile, rm } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { run } from "./lib/ff.mjs";
import { registerArtifact } from "./lib/project-state.mjs"; // 可选工程态(仅 --state-dir 时写)
import { createStableAsrIdempotencyKey, requestManagedAsr } from "./lib/qwen-asr-broker-client.mjs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const video = arg("video");
const out = arg("out");
const language = arg("language", "zh");
const initialPrompt = arg("initial-prompt", "");
const localOnly = process.argv.includes("--local-only");
const cloudOnly = process.argv.includes("--cloud-only");
const paidAttempt = Math.max(1, Number.parseInt(arg("paid-attempt", "1"), 10) || 1);
const brokerOrigin = String(process.env.SHOTFUN_ASR_BROKER_URL || "");
const brokerToken = String(process.env.SHOTFUN_ASR_BROKER_TOKEN || "");
const cloudReady = !!(brokerOrigin && brokerToken) && !localOnly;
const stateDir = arg("state-dir", ""); // 可选工程态:给了就写 asr_status.json + 登记台词 artifact
const episode = arg("episode", "EP01");
if (!video || !out) { console.error("用法: --video <源片.mp4> --out <台词/asr.json> [--language zh] [--model-dir <CT2模型>] [--python <python>]"); process.exit(2); }
if (!existsSync(video)) { console.error(`源视频不存在: ${video}`); process.exit(1); }

// 本机模型路径只能来自用户参数/环境变量，禁止引用开发者电脑目录。
// 未指定时交给 faster-whisper 按模型名解析；没有本机运行环境则自动走云端转写。
let modelDir = arg("model-dir", process.env.SHOTFUN_ASR_MODEL_DIR || "medium");

// 找一个带 faster_whisper 的 python。
const PY_CANDIDATES = [arg("python", ""), process.env.SHOTFUN_PYTHON, process.platform === "win32" ? "python" : "python3"].filter(Boolean);
function tryPython(py) {
  return new Promise((res) => {
    const p = spawn(py, ["-c", "import faster_whisper"], { windowsHide: true });
    p.on("error", () => res(false));
    p.on("close", (code) => res(code === 0));
  });
}
async function findPython() {
  for (const py of PY_CANDIDATES) if (await tryPython(py)) return py;
  return "";
}

async function audioDurationSeconds(audioPath) {
  const probe = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", audioPath]);
  if (probe.spawnError || probe.code !== 0) throw new Error("无法读取音频时长");
  const duration = Number.parseFloat(String(probe.out || "").trim());
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("无法读取音频时长");
  return Math.max(1, Math.ceil(duration));
}

// 云端转写经随机 loopback broker 进入 Electron 主进程。主进程完成 Activity v3 短票、
// Growth 一次性 lease 和 Qwen 直连；引擎永远看不到 Activity ticket 或 Qwen 临时 token。
async function cloudTranscribe(audioPath, durationSeconds) {
  const audioBytes = await readFile(audioPath);
  const idempotencyKey = createStableAsrIdempotencyKey({ audioBytes, outPath: resolve(out), paidAttempt });
  const value = await requestManagedAsr({
    brokerOrigin,
    brokerToken,
    audioPath: resolve(audioPath),
    durationSeconds,
    language,
    idempotencyKey,
  });
  return {
    language: value.language || language,
    prob: 1,
    segments: [{ start: 0, end: durationSeconds, text: value.text }],
    chargedUnits: value.chargedUnits,
    leaseRef: value.leaseRef,
  };
}

function runPy(py, args) {
  return new Promise((res) => {
    const p = spawn(py, args, { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    let stdout = "", stderr = "";
    p.stdout.on("data", (d) => (stdout += d.toString("utf8")));
    p.stderr.on("data", (d) => { const s = d.toString("utf8"); stderr += s; process.stderr.write(s); });
    p.on("error", (e) => res({ code: -1, stdout, stderr: e.message }));
    p.on("close", (code) => res({ code, stdout, stderr }));
  });
}

async function main() {
  // 1) 抽音频:单声道 16k mp3(whisper 标准输入,云端/本地共用)
  const wav = join(tmpdir(), `asr-${process.pid}.mp3`);
  const fr = await run("ffmpeg", ["-y", "-i", video, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", wav]);
  if (fr.spawnError) { console.error("找不到 ffmpeg(请确认在 PATH):", fr.err); process.exit(1); }
  if (fr.code !== 0 || !existsSync(wav)) { console.error("抽音频失败:\n" + (fr.err || "").split("\n").slice(-6).join("\n")); process.exit(1); }

  const durationSeconds = await audioDurationSeconds(wav);
  const byteLength = statSync(wav).size;

  // 2) 转写:短音频优先使用会员千问 ASR；确定失败后可回退本机 whisper，但不会再申请第二份授权。
  let parsed = null, via = "";
  let cloudFailure = null;
  const withinManagedLimit = durationSeconds <= 300 && byteLength <= 10_485_760;
  if (cloudReady && withinManagedLimit) {
    console.log("[asr] 会员语音转文字处理中…(本次固定消耗 25,000 AI 额度)");
    try {
      parsed = await cloudTranscribe(wav, durationSeconds);
      via = "asr-qwen";
    } catch (error) {
      cloudFailure = error;
      console.error(`[asr] 会员语音转文字失败: ${error.message}`);
    }
  } else if (!localOnly && !withinManagedLimit) {
    cloudFailure = new Error("音频超过会员语音转文字的 5 分钟或 10MB 限制");
    console.warn(`[asr] ${cloudFailure.message},改走本机转写`);
  } else if (!localOnly && !cloudReady) {
    cloudFailure = new Error("会员语音转文字尚未连接");
  }

  const py = parsed || cloudOnly ? "" : await findPython();
  if (!parsed && py) {
    if (cloudFailure) console.log("[asr] 改走本机转写；不会重复扣除 AI 额度");
    console.log(`[asr] 本机转写 python=${py} · 模型=${modelDir}`);
    const scriptPath = fileURLToPath(new URL("asr_whisper.py", import.meta.url));
    const pyArgs = [scriptPath, "--audio", wav, "--model-dir", modelDir, "--language", language];
    if (initialPrompt) pyArgs.push("--initial-prompt", initialPrompt);
    const r = await runPy(py, pyArgs);
    if (r.code === 0) {
      try { parsed = JSON.parse(r.stdout.trim().split("\n").pop()); via = "asr"; }
      catch (e) { console.warn("[asr] ⚠ 本机转写输出解析失败: " + e.message); }
    } else console.warn(`[asr] ⚠ 本机转写失败(code ${r.code})`);
  } else if (!parsed && !cloudOnly) console.log("[asr] 本机没有 faster-whisper");
  await rm(wav, { force: true }).catch(() => {});
  if (!parsed) {
    console.error([
      "[asr] 转写失败:会员语音转文字与本机回退均不可用。",
      `  ① 会员语音转文字:${cloudFailure ? cloudFailure.message : "未尝试"};`,
      "  ② 本机回退:pip install faster-whisper(需 python),或 --python 指定。",
    ].join("\n"));
    process.exit(1);
  }

  // 3) 落盘(source_shots 合并台词时读这个)
  await mkdir(dirname(resolve(out)), { recursive: true });
  const result = {
    schemaVersion: "asr.v1",
    language: parsed.language, prob: parsed.prob,
    // via 标注来源(asr=本机 whisper / asr-qwen=会员语音转文字)。
    segments: (parsed.segments || []).map((s) => ({ ...s, via })),
  };
  await writeFile(resolve(out), JSON.stringify(result, null, 2), "utf8");
  console.log(`[asr] ✅ ${result.segments.length} 句台词已存: ${resolve(out)}`);
  // 工程态:写 asr_status + 登记台词 artifact(有 --state-dir 才写·非致命)
  if (stateDir) {
    try {
      const statusPath = join(dirname(resolve(out)), "asr_status.json");
      await writeFile(statusPath, JSON.stringify({ schemaVersion: "asr_status.v1", ok: true, episode, count: result.segments.length, rawPath: resolve(out), language: result.language, updatedAt: new Date().toISOString() }, null, 2), "utf8");
      await registerArtifact(stateDir, { type: "transcript", kind: "asr", label: `${episode} 台词(${result.segments.length}句)`, path: resolve(out), stage: "asr", status: "ready" });
    } catch (e) { console.warn(`[asr] ⚠ 写工程态失败(不影响听写): ${e.message}`); }
  }
  if (result.segments.length) console.log(result.segments.map((s) => `  [${s.start}-${s.end}s] ${s.text}`).join("\n"));
}

main().catch((e) => { console.error("[asr] 异常:", e.message); process.exit(1); });
