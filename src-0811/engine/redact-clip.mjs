// 身份抑制动作参考(★逐字照抄 ShotFunClaw:agent-skills/shotfun-drama-localization-pipeline/references/production-procedure.md:1707)。
// ShotFun 原文命令:
//   ffmpeg -y -v error -i "$SOURCE_SEGMENT" -map 0:v:0 -an \
//     -vf "delogo=...,scale=180:320,gblur=sigma=10,scale=720:1280,format=yuv420p" \
//     -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p "$SEGMENT_SOURCE_VISUAL_ONLY"
// 关键手法 = 缩到极小(短边180)→ gblur sigma=10 → 放大回(短边720):缩-放往返把脸糊到"不可恢复",只留运动。
//   去音(-an);保持原帧率(运动/节奏保真);crf 20。用途只给 Seedance 当动作参考(--video-ref)。
// ShotFun 铁律(见 production-procedure.md:1690-1700):脸特写/对白特写/车内/**打电话**/坐着对话/情绪反应
//   → 禁用本 Class B,改 Class A 无视频 或 Class C 多关键帧。本脚本只负责"糊",分类由技能判。
//
// 用法:
//   node redact-clip.mjs --video "<源片.mp4>" --start 0 --end 15 --out "<动作参考/unit_01.mp4>"
//        [--blur 10]          # gblur sigma(ShotFun 原值 10;脸还认得出调大、动作太糊调小)
//        [--delogo x:y:w:h]   # 可选:抹水印/台标区域(ShotFun 命令里的 delogo=...)
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { run, probe } from "./lib/ff.mjs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const video = arg("video");
const start = Number(arg("start", "0"));
const endArg = arg("end", "");
const out = arg("out");
let blur = Number(arg("blur", "10")); // ShotFun 原值 sigma=10
if (!Number.isFinite(blur) || blur < 0 || blur > 100) blur = 10; // P2-10:sigma 范围校验
const delogo = arg("delogo", "");
// P2-10:delogo 必须是 x:y:w:h 四个非负整数,拒绝注入额外 filtergraph(逗号/分号/方括号等)
if (delogo && !/^\d{1,5}:\d{1,5}:\d{1,5}:\d{1,5}$/.test(delogo)) { console.error(`[redact-clip] ✗ P2-10:--delogo 必须是 x:y:w:h 四个整数,拒绝:${delogo}`); process.exit(2); }

if (!video || !out || endArg === "") { console.error("用法: --video <源片.mp4> --start <秒> --end <秒> --out <clip.mp4> [--blur 10] [--delogo x:y:w:h]"); process.exit(2); }
if (!existsSync(video)) { console.error(`源视频不存在: ${video}`); process.exit(1); }
const end = Number(endArg);
if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) { console.error(`--start/--end 非法(start=${start} end=${end})`); process.exit(2); }
const dur = +(end - start).toFixed(3);

// 按画幅定"缩到极小/放大回"的短边(ShotFun 硬编码 180:320→720:1280 是 9:16 竖屏的特例;这里推广:短边 180→720 保比)。
const p = await probe(video);
const portrait = !p || !p.width || !p.height ? true : p.height >= p.width;
// portrait: 短边=宽 → scale=180:-2 ... scale=720:-2;landscape: 短边=高 → scale=-2:180 ... scale=-2:720
const down = portrait ? "scale=180:-2" : "scale=-2:180";
const up = portrait ? "scale=720:-2" : "scale=-2:720";

await mkdir(dirname(resolve(out)), { recursive: true });

// 滤镜链逐字照抄 ShotFun:[delogo→]缩极小→gblur→放大回→yuv420p。
const chain = [];
if (delogo) chain.push(`delogo=${delogo}`);
chain.push(down);
if (blur > 0) chain.push(`gblur=sigma=${blur}`);
chain.push(up, "format=yuv420p");
const vf = chain.join(",");

const r = await run("ffmpeg", [
  "-y", "-v", "error",
  "-ss", String(start), "-t", String(dur), "-i", video,
  "-map", "0:v:0", "-an",
  "-vf", vf,
  "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
  resolve(out),
]);
if (r.spawnError) { console.error("找不到 ffmpeg(请确认在 PATH):", r.err); process.exit(1); }
if (r.code !== 0 || !existsSync(resolve(out))) {
  console.error("[redact-clip] 生成失败。ffmpeg 错误(末尾):");
  console.error((r.err || "").split("\n").slice(-8).join("\n"));
  process.exit(1);
}
console.log(`[redact-clip] ✅ 动作参考(照抄 ShotFun 法): ${resolve(out)} (${start}-${end}s · 缩短边180→gblur${blur}→放大短边720 · 去音 · 原帧率)`);
