// 语音转写 CLI(听源片音轨拿台词)。抽音频(ffmpeg)→ 转写 → 台词 JSON(带时间戳)。
// 双保险:①本机 faster-whisper(免费·优先)→ ②中转站 /v1/audio/transcriptions(客户干净机自动走这条,
//   需中转站挂转写渠道;模型默认 whisper-1,可用 SHOTFUN_ASR_MODEL 或 --cloud-model 覆盖)。
//
// 用法:
//   node asr-audio.mjs --video "<源片.mp4>" --out "<源片分析/EP01/台词/asr.json>" [--language zh]
//        [--model-dir <faster-whisper CT2模型目录>] [--python <python.exe>] [--initial-prompt "剧情提示"]
//        [--cloud-model whisper-1] [--local-only] [--cloud-only]
// 环境:ffmpeg 走 PATH;云端转写读 FANZI_BASE_URL / FANZI_KEY(主进程注入,与出图同源)。
import { writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { run } from "./lib/ff.mjs";
import { registerArtifact } from "./lib/project-state.mjs"; // 可选工程态(仅 --state-dir 时写)

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const video = arg("video");
const out = arg("out");
const language = arg("language", "zh");
const initialPrompt = arg("initial-prompt", "");
const cloudModel = arg("cloud-model", process.env.SHOTFUN_ASR_MODEL || "whisper-1");
const localOnly = process.argv.includes("--local-only");
const cloudOnly = process.argv.includes("--cloud-only");
const CLOUD_BASE = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
const CLOUD_KEY = process.env.FANZI_KEY || "";
const cloudReady = !!(CLOUD_BASE && CLOUD_KEY) && !localOnly;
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

// 云端转写:OpenAI 兼容 /audio/transcriptions,verbose_json 带分段时间戳。
// 返回与本地 whisper 同形的 {language, prob, segments:[{start,end,text}]};失败抛错(由调用方决定降级)。
async function cloudTranscribe(audioPath) {
  const { readFileSync, statSync } = await import("node:fs");
  const sizeMB = statSync(audioPath).size / 1048576;
  if (sizeMB > 24) throw new Error(`音频 ${sizeMB.toFixed(1)}MB 超转写接口 25MB 上限(超长视频请先分段)`);
  const fd = new FormData();
  fd.append("file", new Blob([readFileSync(audioPath)], { type: "audio/mpeg" }), "audio.mp3");
  fd.append("model", cloudModel);
  fd.append("response_format", "verbose_json");
  if (language) fd.append("language", language);
  if (initialPrompt) fd.append("prompt", initialPrompt);
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 300000); // 长音频转写慢,给 5 分钟
  try {
    const resp = await fetch(`${CLOUD_BASE}/audio/transcriptions`, {
      method: "POST", headers: { Authorization: `Bearer ${CLOUD_KEY}` }, body: fd, signal: ac.signal,
    });
    const raw = await resp.text();
    let j; try { j = JSON.parse(raw); } catch { j = null; }
    if (!resp.ok || !j || j.error) {
      const msg = (j && j.error && (j.error.message || j.error.code)) || raw.slice(0, 200) || `HTTP ${resp.status}`;
      throw new Error(msg);
    }
    const segs = (j.segments || []).map((s) => ({
      start: Math.round((s.start || 0) * 100) / 100,
      end: Math.round((s.end || 0) * 100) / 100,
      text: String(s.text || "").trim(),
    })).filter((s) => s.text);
    if (!segs.length && (j.text || "").trim()) segs.push({ start: 0, end: 0, text: j.text.trim() }); // 个别渠道只回整段文本
    return { language: j.language || language, prob: 1, segments: segs };
  } finally { clearTimeout(timer); }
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

  // 2) 转写:本机 whisper 优先(免费),没装/失败自动降级中转站转写
  let parsed = null, via = "";
  const py = cloudOnly ? "" : await findPython();
  if (py) {
    console.log(`[asr] 本机转写 python=${py} · 模型=${modelDir}`);
    const scriptPath = fileURLToPath(new URL("asr_whisper.py", import.meta.url));
    const pyArgs = [scriptPath, "--audio", wav, "--model-dir", modelDir, "--language", language];
    if (initialPrompt) pyArgs.push("--initial-prompt", initialPrompt);
    const r = await runPy(py, pyArgs);
    if (r.code === 0) {
      try { parsed = JSON.parse(r.stdout.trim().split("\n").pop()); via = "asr"; }
      catch (e) { console.warn("[asr] ⚠ 本机转写输出解析失败: " + e.message); }
    } else console.warn(`[asr] ⚠ 本机转写失败(code ${r.code})`);
  } else if (!cloudOnly) {
    console.log("[asr] 本机没有 faster-whisper,改走中转站转写");
  }
  if (!parsed && cloudReady) {
    console.log(`[asr] 云端转写 ${cloudModel} …(按量计费)`);
    try { parsed = await cloudTranscribe(wav); via = "asr-cloud"; }
    catch (e) { console.error(`[asr] 云端转写失败: ${e.message}`); }
  }
  await rm(wav, { force: true }).catch(() => {});
  if (!parsed) {
    console.error([
      "[asr] 转写失败:本机与云端两条路都不可用。",
      "  ① 本机路:pip install faster-whisper(需 python),或 --python 指定;",
      "  ② 云端路:需要中转站挂转写渠道(模型 " + cloudModel + ")" + (cloudReady ? "——刚才试了没通,多半是渠道未上架" : "——当前缺 FANZI_BASE_URL/FANZI_KEY 环境"),
    ].join("\n"));
    process.exit(1);
  }

  // 3) 落盘(source_shots 合并台词时读这个)
  await mkdir(dirname(resolve(out)), { recursive: true });
  const result = {
    schemaVersion: "asr.v1",
    language: parsed.language, prob: parsed.prob,
    // via 标注来源(asr=本机 whisper / asr-cloud=中转站转写);dialogue 合并进 source_shots 时按时间戳落到对应镜头。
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
