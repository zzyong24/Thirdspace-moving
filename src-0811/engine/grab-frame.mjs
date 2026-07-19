// 按时间戳抽单帧 CLI。用途:①截「源资产参考帧」(给用户在暂停点A/B 看原片这个人/这个景长这样,及 M5 图生图输入);
//   ②截某 unit 尾帧做段间衔接参考(gen-video --first-image)。
//
// 用法:
//   node grab-frame.mjs --video "<源片.mp4>" --at 12.48 --out "<资产帧/SC001.jpg>" [--scale 720]
// 环境:ffmpeg 走 PATH(不读任何 key)。
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { run } from "./lib/ff.mjs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const video = arg("video");
const atArg = arg("at");
const out = arg("out");
const scale = Number(arg("scale", "720")) || 720;

if (!video || atArg == null || !out) {
  console.error('用法: --video <源片.mp4> --at <秒,如 12.48> --out <输出.jpg> [--scale 720]');
  process.exit(2);
}
const at = Number(atArg);
if (!Number.isFinite(at) || at < 0) { console.error(`--at 必须是非负秒数,收到: ${atArg}`); process.exit(2); }
if (!existsSync(video)) { console.error(`源视频不存在: ${video}`); process.exit(1); }

await mkdir(dirname(resolve(out)), { recursive: true });

// -ss 放在 -i 前 = 快速 seek(关键帧级,足够做参考帧);scale=-2:H 保持长宽比、宽取偶数;-q:v 2 高质量 JPEG。
const r = await run("ffmpeg", [
  "-y",
  "-ss", String(at),
  "-i", video,
  "-frames:v", "1",
  "-vf", `scale=-2:${scale}`,
  "-q:v", "2",
  resolve(out),
]);
if (r.spawnError) { console.error("[grab-frame] 找不到 ffmpeg(请确认已在 PATH 上):", r.err); process.exit(1); }
if (r.code !== 0 || !existsSync(resolve(out))) {
  console.error("[grab-frame] 抽帧失败。ffmpeg 错误(末尾):");
  console.error((r.err || "").split("\n").slice(-8).join("\n"));
  process.exit(1);
}
console.log(`[grab-frame] ✅ 已保存: ${resolve(out)} (@${at}s, 高 ${scale}px)`);
