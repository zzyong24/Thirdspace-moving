const fs = require("node:fs");
const path = require("node:path");

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|webp)$/i;

// 同时兼容旧版目录、作者短剧目录和转绘规范目录。
const SEGMENT_VIDEO_ROOTS = ["生成视频", "视频片段/视频", "结果/视频片段", "补镜头"];
const FINAL_VIDEO_ROOTS = ["成片", "合成", "结果/成片"];
const IMAGE_ROOTS = ["生成图", "资产", "结果/资产"];
const SKIP_DIRS = new Set(["history", "质检", ".shotfun", "node_modules"]);

function listMatchingFiles(dir, re, depth = 0) {
  if (depth > 8) return [];
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...listMatchingFiles(full, re, depth + 1));
    } else if (entry.isFile() && re.test(entry.name)) {
      out.push(full);
    }
  }
  return out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function collectWorkspaceVideos(root, includeFinal = false) {
  const roots = includeFinal ? [...SEGMENT_VIDEO_ROOTS, ...FINAL_VIDEO_ROOTS] : SEGMENT_VIDEO_ROOTS;
  const seen = new Set();
  const out = [];
  for (const relRoot of roots) {
    for (const absolutePath of listMatchingFiles(path.join(root, ...relRoot.split("/")), VIDEO_EXT_RE)) {
      const rel = path.relative(root, absolutePath).replace(/\\/g, "/");
      if (seen.has(rel)) continue;
      seen.add(rel);
      out.push({ absolutePath, rel, name: path.basename(absolutePath) });
    }
  }
  return out;
}

function buildMediaWatchSpecs(workDir) {
  const image = IMAGE_ROOTS.map((relRoot) => ({
    dir: path.join(workDir, ...relRoot.split("/")), re: IMAGE_EXT_RE, event: "codex:image", kind: "image",
    minSize: 1000, maxInline: 25 * 1024 * 1024, emoji: "🖼",
  }));
  const video = [...SEGMENT_VIDEO_ROOTS, ...FINAL_VIDEO_ROOTS].map((relRoot) => ({
    dir: path.join(workDir, ...relRoot.split("/")), re: VIDEO_EXT_RE, event: "codex:video", kind: "video",
    minSize: 10000, maxInline: 60 * 1024 * 1024, emoji: "🎬",
  }));
  return [...image, ...video];
}

function mediaMime(file, kind) {
  if (kind === "image") return /\.png$/i.test(file) ? "image/png" : /\.webp$/i.test(file) ? "image/webp" : "image/jpeg";
  return /\.webm$/i.test(file) ? "video/webm" : /\.mov$/i.test(file) ? "video/quicktime" : "video/mp4";
}

module.exports = {
  FINAL_VIDEO_ROOTS,
  SEGMENT_VIDEO_ROOTS,
  VIDEO_EXT_RE,
  buildMediaWatchSpecs,
  collectWorkspaceVideos,
  listMatchingFiles,
  mediaMime,
};
