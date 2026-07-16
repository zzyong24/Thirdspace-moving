#!/usr/bin/env node
/**
 * T-020 HARD-005 PoC 合成素材生成器。
 * 生成 4 个 2 秒 480×864 H.264 mp4（WKWebView 原生支持）+ 各自首帧 poster jpg，
 * 并写出 manifest.json（绝对路径），供 PoC 页面经 convertFileSrc 加载。
 * 复跑：node poc/takes-wall/gen-media.mjs   （需要本机 ffmpeg）
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const mediaDir = join(here, "media");
mkdirSync(mediaDir, { recursive: true });

// 4 种视觉上可区分的合成源（模拟不同 take 画面）
const sources = [
  { name: "take-a", filter: "testsrc2=size=480x864:rate=24:duration=2" },
  { name: "take-b", filter: "smptebars=size=480x864:rate=24:duration=2" },
  {
    name: "take-c",
    filter:
      "gradients=size=480x864:rate=24:duration=2:c0=0x1e3a8a:c1=0xf59e0b:speed=0.5",
  },
  {
    name: "take-d",
    filter: "rgbtestsrc=size=480x864:rate=24:duration=2",
  },
];

const entries = [];
for (const s of sources) {
  const mp4 = join(mediaDir, `${s.name}.mp4`);
  const poster = join(mediaDir, `${s.name}.jpg`);
  if (!existsSync(mp4)) {
    execFileSync("ffmpeg", [
      "-y",
      "-f", "lavfi",
      "-i", s.filter,
      "-t", "2",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-preset", "fast",
      "-crf", "28",
      "-movflags", "+faststart",
      mp4,
    ], { stdio: "pipe" });
  }
  if (!existsSync(poster)) {
    execFileSync("ffmpeg", [
      "-y", "-i", mp4, "-frames:v", "1", "-q:v", "5", poster,
    ], { stdio: "pipe" });
  }
  entries.push({
    name: s.name,
    video: mp4,
    poster,
    videoBytes: statSync(mp4).size,
    posterBytes: statSync(poster).size,
  });
}

writeFileSync(join(mediaDir, "manifest.json"), JSON.stringify(entries, null, 2));
console.log("生成完成:");
for (const e of entries) {
  console.log(
    `  ${e.name}: video ${(e.videoBytes / 1024).toFixed(0)}KB, poster ${(e.posterBytes / 1024).toFixed(0)}KB`,
  );
}
