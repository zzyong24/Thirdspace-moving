// 屏幕文字后期贴字(A4)。Seedance 渲染不了复杂/多语言文字(韩文离婚协议书、英文招牌/文件),
// 转绘后期用 ffmpeg drawtext 把本地化文字烧到成片指定时间段/位置上。用 textfile= 避开转义地狱。
//
// 用法:
//   单条:node text-overlay.mjs --video <in.mp4> --out <out.mp4> --text "이혼합의서" --start 10 --end 12 [--x 100 --y 200 --fontsize 48 --color white --box]
//   多条:node text-overlay.mjs --video <in.mp4> --out <out.mp4> --overlays <overlays.json>
//        overlays.json = [{ "text":"...", "start":10, "end":12, "x":"(w-tw)/2", "y":"h*0.8", "fontsize":48, "color":"white", "box":true }]
//   字体:--font <ttf/ttc>(默认微软雅黑 msyh.ttc·覆盖中文;韩文用 malgun.ttf·英文任意)
// ffmpeg 走 PATH。x/y 支持 ffmpeg 表达式(w/h/tw/th)。
import { writeFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { run } from "./lib/ff.mjs";
import { readFile } from "node:fs/promises";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(n) { return process.argv.includes(`--${n}`); }

const video = arg("video");
const out = arg("out");
const overlaysPath = arg("overlays", "");
if (!video || !out) { console.error('用法: --video <in.mp4> --out <out.mp4> (--text "文字" --start N --end N | --overlays <json>) [--font <ttf>]'); process.exit(2); }
if (!existsSync(video)) { console.error(`视频不存在: ${video}`); process.exit(1); }

// 字体:优先 --font,否则找系统里能覆盖 CJK 的字体。
const FONT_CANDS = [arg("font", ""), "C:/Windows/Fonts/msyh.ttc", "C:/Windows/Fonts/msyhbd.ttc", "C:/Windows/Fonts/malgun.ttf", "C:/Windows/Fonts/simhei.ttf", "C:/Windows/Fonts/arial.ttf"].filter(Boolean);
const font = FONT_CANDS.find((f) => existsSync(f)) || "";
if (!font) console.warn("[text-overlay] ⚠ 没找到字体文件,drawtext 可能用默认字体(中文/韩文可能显示不出)");

let overlays;
if (overlaysPath) {
  overlays = JSON.parse(await readFile(overlaysPath, "utf8"));
} else {
  overlays = [{ text: arg("text", ""), start: Number(arg("start", "0")), end: Number(arg("end", "9999")),
    x: arg("x", "(w-tw)/2"), y: arg("y", "h*0.82"), fontsize: Number(arg("fontsize", "42")), color: arg("color", "white"), box: hasFlag("box") }];
}
overlays = overlays.filter((o) => o && o.text);
// P2-10:校验 x/y 只含 ffmpeg 表达式安全字符、color 白名单/hex、fontsize 范围;拒绝逗号/分号/方括号等注入额外 filtergraph 的字符。
const EXPR_OK = /^[a-z0-9_ ().+\-*/%]+$/i;         // 允许 w h t tw th main_w 等 token + 算术,禁 , ; : [ ] ' " =
const COLOR_OK = /^(#[0-9a-f]{6}|0x[0-9a-f]{6,8}|[a-z]{3,20})$/i;
for (const o of overlays) {
  o.text = String(o.text).replace(/[\r\n]+/g, " ");
  const xs = String(o.x ?? "(w-tw)/2"), ys = String(o.y ?? "h*0.82");
  if (!EXPR_OK.test(xs)) { console.error(`[text-overlay] ✗ P2-10:非法 x 表达式(防注入):${xs}`); process.exit(2); }
  if (!EXPR_OK.test(ys)) { console.error(`[text-overlay] ✗ P2-10:非法 y 表达式:${ys}`); process.exit(2); }
  if (!COLOR_OK.test(String(o.color ?? "white"))) { console.error(`[text-overlay] ✗ P2-10:非法颜色(用颜色名或 #RRGGBB):${o.color}`); process.exit(2); }
  o.fontsize = Math.max(8, Math.min(400, Number(o.fontsize) || 42));
}
if (!overlays.length) { console.error("没有要贴的文字(--text 或 overlays.json 空)"); process.exit(2); }

// ffmpeg drawtext 路径要把 windows 反斜杠+盘符冒号转义;字体路径同理。
function ffPath(p) { return p.replace(/\\/g, "/").replace(/:/g, "\\:"); }

const tmp = join(tmpdir(), `txt-${process.pid}`);
await mkdir(tmp, { recursive: true });
const cleanup = [];
const filters = [];
for (let i = 0; i < overlays.length; i++) {
  const o = overlays[i];
  // 文字写进 textfile,彻底绕开 : ' % 等转义问题;多语言直接 UTF-8。
  const tf = join(tmp, `t${i}.txt`);
  await writeFile(tf, String(o.text), "utf8");
  cleanup.push(tf);
  const parts = [
    `textfile='${ffPath(tf)}'`,
    font ? `fontfile='${ffPath(font)}'` : "",
    `x=${o.x ?? "(w-tw)/2"}`, `y=${o.y ?? "h*0.82"}`,
    `fontsize=${o.fontsize || 42}`, `fontcolor=${o.color || "white"}`,
    o.box ? "box=1:boxcolor=black@0.5:boxborderw=12" : "",
    `enable='between(t\\,${Number(o.start) || 0}\\,${Number(o.end) || 9999})'`,
  ].filter(Boolean);
  filters.push(`drawtext=${parts.join(":")}`);
}
const vf = filters.join(",");

await mkdir(dirname(resolve(out)), { recursive: true });
const r = await run("ffmpeg", ["-y", "-i", video, "-vf", vf, "-c:a", "copy", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", resolve(out)]);
for (const f of cleanup) await rm(f, { force: true }).catch(() => {});
await rm(tmp, { recursive: true, force: true }).catch(() => {});
if (r.spawnError) { console.error("找不到 ffmpeg:", r.err); process.exit(1); }
if (r.code !== 0 || !existsSync(resolve(out))) {
  console.error("[text-overlay] 失败。ffmpeg 错误(末尾):");
  console.error((r.err || "").split("\n").slice(-10).join("\n"));
  process.exit(1);
}
console.log(`[text-overlay] ✅ 贴了 ${overlays.length} 条文字 → ${resolve(out)}(字体 ${font || "默认"})`);
