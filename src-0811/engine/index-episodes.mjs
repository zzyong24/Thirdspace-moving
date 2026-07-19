// 扫工程发现剧集 → 写 源片分析/全剧/source_episode_index.json(落盘 P1)。
// 这是 canvas dynamicEpisodes 的「剧集权威清单」:前端不用自己扫盘,读这个文件就知道有哪些集、多长。
//   转绘模式:扫 源片/EPxx.mp4(有视频·ffprobe 取时长)或 转绘/EPxx/ 文件夹(无视频兜底)。
//   短剧模式:扫 剧本/EPxx.txt。
// 用法: node index-episodes.mjs --dir <WORK_DIR> [--mode redraw|drama] [--out <路径>]
// 环境:SHOTFUN_WORK_DIR 兜底 --dir;ffmpeg(取视频时长,可选)。纯本地零网络。
import { readdir, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { projectPaths } from "./lib/paths.mjs";
import { probe } from "./lib/ff.mjs";
import { scanSourceEpisodes } from "./lib/redraw-batch-state.mjs";

function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }

const root = arg("dir", process.env.SHOTFUN_WORK_DIR);
if (!root) { console.error("用法: --dir <WORK_DIR> [--mode redraw|drama] [--out ...]"); process.exit(2); }
const mode = arg("mode", "redraw");
const pp = projectPaths(root);
const outPath = arg("out", pp.sourceEpisodeIndex);

const EP_RE = /^(EP\d{1,3})/i;
async function lsNames(dir) { try { return await readdir(dir, { withFileTypes: true }); } catch { return []; } }

async function discover() {
  const eps = new Map(); // episodeId → { episodeId, sourceVideo?, durationSeconds? }
  if (mode === "drama") {
    // 剧本/EPxx.txt
    for (const d of await lsNames(pp.script)) {
      if (d.isFile()) { const m = EP_RE.exec(d.name); if (m) eps.set(m[1].toUpperCase(), { episodeId: m[1].toUpperCase(), scriptFile: `剧本/${d.name}` }); }
    }
  } else {
    // 转绘:已有 EPxx 保留编号；其它视频按自然文件名自动映射到空闲 EPxx，不重命名源文件。
    const indexed = await scanSourceEpisodes(root);
    for (const episode of indexed.episodes || []) eps.set(episode.episodeId, episode);
    for (const d of await lsNames(pp.redrawPlan)) {
      if (d.isDirectory()) { const m = EP_RE.exec(d.name); if (m && !eps.has(m[1].toUpperCase())) eps.set(m[1].toUpperCase(), { episodeId: m[1].toUpperCase() }); }
    }
  }
  return [...eps.values()].sort((a, b) => a.episodeId.localeCompare(b.episodeId, undefined, { numeric: true }));
}

const episodes = await discover();
const doc = { schemaVersion: "source_episode_index.v1", mode, episodes, updatedAt: new Date().toISOString() };
await mkdir(dirname(outPath), { recursive: true });
await writeFile(outPath, JSON.stringify(doc, null, 2), "utf8");
console.log(`[index-episodes] ✅ ${episodes.length} 集 → ${outPath}`);
for (const e of episodes) console.log(`  ${e.episodeId}${e.sourceVideo ? ` (${e.sourceVideo}${e.durationSeconds != null ? ` ${e.durationSeconds}s` : ""})` : e.scriptFile ? ` (${e.scriptFile})` : ""}`);
