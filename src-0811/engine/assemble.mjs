// 视频拼接 CLI:用 ffmpeg 把多个镜头 mp4 拼成一条成片。
// 参考原版 ShotFunClaw / 梵子的做法 —— 生成 ffmpeg concat 清单文件,先试零转码直拼;
// 若因编码/分辨率/时基不一致失败,回退到重编码(scale/pad 统一尺寸)。
//
// 用法:
//   node assemble.mjs --inputs "a.mp4,b.mp4,c.mp4" --out "成片.mp4"
//   node assemble.mjs --dir "<目录>" --out "成片.mp4"      # 按文件名(自然序)拼该目录下所有 mp4
//   [可选] --width 1080 --height 1920 --fps 30            # 回退重编码时的统一目标尺寸/帧率(缺省=探测首段,再兜底 1080x1920/30)
//
// ffmpeg / ffprobe 直接走 PATH(本环境已就绪)。本脚本不读任何 key/token。
import { spawn } from "node:child_process";
import { writeFile, mkdir, readdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve, join, extname } from "node:path";
import { tmpdir } from "node:os";
import { runtimeBinary } from "./lib/runtime-binaries.mjs";

// ─────────────────────────── CLI 参数 ───────────────────────────
function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const inputsArg = arg("inputs", "");
const dirArg = arg("dir", "");
const out = arg("out", "");
const forcedW = Number(arg("width", "0")) || 0;
const forcedH = Number(arg("height", "0")) || 0;
const fps = Number(arg("fps", "30")) || 30;
// 段间音频接缝淡入淡出(治 Seedance 跨段音频不连的突兀接缝)。>0 时强制走重编码路径。
const seamFade = Math.max(0, Number(arg("seam-fade", "0")) || 0);

if (!out || (!inputsArg && !dirArg)) {
  console.error('用法: --out <成片.mp4> 且 (--inputs "a.mp4,b.mp4" | --dir <目录>)');
  process.exit(2);
}

// ─────────────────────────── 工具:跑子进程,捕获输出 ───────────────────────────
function run(cmd, args) {
  return new Promise((res) => {
    const p = spawn(runtimeBinary(cmd), args, { windowsHide: true });
    let out = "";
    let err = "";
    if (p.stdout) p.stdout.on("data", (d) => (out += d.toString()));
    if (p.stderr) p.stderr.on("data", (d) => (err += d.toString()));
    p.on("error", (e) => res({ code: -1, out: "", err: e.message, spawnError: true }));
    p.on("close", (code) => res({ code, out, err }));
  });
}

// 文件名自然排序:shot_2 < shot_10(而非字典序 shot_10 < shot_2)
function naturalCompare(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

// concat 清单一行:转绝对路径 + 正斜杠(ffmpeg concat 解析器把反斜杠当转义,Windows 下必须换成 /),
// 并转义单引号(path 里若含 ' → '\'' )。
function concatLine(p) {
  const norm = resolve(p).replace(/\\/g, "/");
  return `file '${norm.replace(/'/g, "'\\''")}'`;
}

// ─────────────────────────── 收集有序输入 ───────────────────────────
async function collectInputs() {
  if (inputsArg) {
    return inputsArg
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((p) => resolve(p));
  }
  const entries = await readdir(dirArg, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && extname(e.name).toLowerCase() === ".mp4")
    .map((e) => e.name)
    .sort(naturalCompare)
    .map((name) => resolve(join(dirArg, name)));
}

// ─────────────────────────── ffprobe:尺寸/是否有音轨/时长 ───────────────────────────
async function probe(input) {
  const r = await run("ffprobe", [
    "-v", "error",
    "-show_entries", "stream=codec_type,width,height,duration",
    "-of", "json",
    input,
  ]);
  if (r.spawnError || r.code !== 0) return null;
  try {
    const j = JSON.parse(r.out);
    const streams = j.streams || [];
    const v = streams.find((s) => s.codec_type === "video");
    const a = streams.find((s) => s.codec_type === "audio");
    const dur = Number(v?.duration) || Number(a?.duration) || 0;
    return {
      width: Number(v?.width) || 0,
      height: Number(v?.height) || 0,
      hasAudio: !!a,
      duration: dur,
    };
  } catch {
    return null;
  }
}

// ─────────────────────────── 策略一:零转码直拼(concat demuxer + -c copy) ───────────────────────────
async function tryCopy(inputs, listPath) {
  const list = inputs.map(concatLine).join("\n") + "\n";
  await writeFile(listPath, list, "utf8");
  return run("ffmpeg", [
    "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", listPath,
    "-c", "copy",
    out,
  ]);
}

// ─────────────────────────── 策略二:重编码统一尺寸(filter_complex concat) ───────────────────────────
// 为什么不用「concat demuxer + -vf scale」做回退:concat demuxer 要求各输入编码参数/分辨率一致,
// 分辨率不同时 demux 阶段就报错,-vf 根本轮不到生效。改用 filter_complex 的 concat 滤镜,
// 对每段先 scale+pad 到统一目标尺寸(保持长宽比、黑边填充)再拼 —— 这才是真正能吃下混合尺寸的回退。
async function tryReencode(inputs) {
  const probes = [];
  for (const f of inputs) probes.push(await probe(f));

  // 目标尺寸:显式 --width/--height 优先,否则探测首段,再兜底 1080x1920(9:16 竖屏短剧)。
  const first = probes.find((p) => p && p.width && p.height);
  const W = forcedW || first?.width || 1080;
  const H = forcedH || first?.height || 1920;

  // 探测不到音轨信息时,按「有音轨」处理(本管线 seedance 输出默认带声音)。
  const hasAudio = probes.map((p) => (p ? p.hasAudio : true));
  const durations = probes.map((p) => (p && p.duration ? p.duration : 3));

  const ffInputs = [];
  inputs.forEach((f) => ffInputs.push("-i", f));

  // 缺音轨的段补一条等长静音(anullsrc),保证 concat a=1 各段音轨齐整。
  const silentAudioLabel = {}; // i -> "[k:a]"
  let extraIdx = inputs.length;
  inputs.forEach((f, i) => {
    if (!hasAudio[i]) {
      ffInputs.push("-f", "lavfi", "-t", String(durations[i]), "-i", "anullsrc=channel_layout=stereo:sample_rate=48000");
      silentAudioLabel[i] = `[${extraIdx}:a]`;
      extraIdx++;
    }
  });

  const parts = [];
  const concatFeed = [];
  inputs.forEach((f, i) => {
    parts.push(
      `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,` +
        `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${fps},format=yuv420p[v${i}]`
    );
    if (hasAudio[i]) {
      // 段间接缝:非首段头部淡入、非末段尾部淡出 → 软化跨段音频跳变。
      const fin = seamFade > 0 && i > 0 ? `,afade=t=in:st=0:d=${seamFade}` : "";
      const fout = seamFade > 0 && i < inputs.length - 1 ? `,afade=t=out:st=${Math.max(0, durations[i] - seamFade).toFixed(2)}:d=${seamFade}` : "";
      parts.push(`[${i}:a]aresample=async=1:first_pts=0${fin}${fout}[a${i}]`);
      concatFeed.push(`[v${i}][a${i}]`);
    } else {
      concatFeed.push(`[v${i}]${silentAudioLabel[i]}`);
    }
  });
  parts.push(`${concatFeed.join("")}concat=n=${inputs.length}:v=1:a=1[outv][outa]`);
  const filter = parts.join(";");

  return run("ffmpeg", [
    ...ffInputs,
    "-filter_complex", filter,
    "-map", "[outv]",
    "-map", "[outa]",
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "192k",
    "-movflags", "+faststart",
    "-y",
    out,
  ]);
}

// ─────────────────────────── 主流程 ───────────────────────────
const inputs = await collectInputs();
if (inputs.length === 0) {
  console.error("[assemble] 没找到可拼接的 mp4。");
  process.exit(1);
}
for (const f of inputs) {
  if (!existsSync(f)) {
    console.error(`[assemble] 输入文件不存在: ${f}`);
    process.exit(1);
  }
}
if (inputs.length === 1) {
  console.log("[assemble] ⚠️ 只有 1 段,仍按拼接流程处理(等价于规整输出)。");
}

await mkdir(dirname(resolve(out)), { recursive: true });
const listPath = join(tmpdir(), `assemble-${Date.now()}.txt`);

try {
  if (seamFade > 0) {
    console.log(`[assemble] --seam-fade ${seamFade}s:跳过零转码,直接重编码做段间音频淡入淡出 …`);
  } else {
    console.log(`[assemble] 共 ${inputs.length} 段,先试零转码直拼 …`);
    const copyRes = await tryCopy(inputs, listPath);
    if (copyRes.spawnError) {
      console.error("[assemble] 找不到 ffmpeg(请确认已在 PATH 上):", copyRes.err);
      process.exit(1);
    }
    if (copyRes.code === 0) {
      console.log(`[assemble] ✅ 已合成: ${resolve(out)} (${inputs.length}段) [零转码]`);
      process.exit(0);
    }
    console.log("[assemble] 零转码失败(多半是编码/分辨率/时基不一致),回退重编码统一尺寸 …");
  }

  const reRes = await tryReencode(inputs);
  if (reRes.spawnError) {
    console.error("[assemble] 找不到 ffmpeg(请确认已在 PATH 上):", reRes.err);
    process.exit(1);
  }
  if (reRes.code === 0) {
    console.log(`[assemble] ✅ 已合成: ${resolve(out)} (${inputs.length}段) [重编码]`);
    process.exit(0);
  }

  console.error("[assemble] 拼接失败。ffmpeg 错误(末尾):");
  console.error((reRes.err || "").split("\n").slice(-15).join("\n"));
  process.exit(1);
} catch (e) {
  console.error("[assemble] 异常:", e.message);
  process.exit(1);
} finally {
  await rm(listPath, { force: true }).catch(() => {});
}
