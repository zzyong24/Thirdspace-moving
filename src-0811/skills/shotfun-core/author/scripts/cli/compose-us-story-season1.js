#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve('shotfun-output/projects/us-story-season1/final');
const MANIFEST_PATH = path.join(ROOT, 'manifest.json');
const EPISODE_FROM = Number(process.env.US_STORY_EPISODE_FROM || 4);
const EPISODE_TO = Number(process.env.US_STORY_EPISODE_TO || 19);

async function main() {
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  const groups = Array.isArray(manifest.groups) ? manifest.groups : Object.values(manifest.groups || {});
  const outputs = [];
  for (let episodeNumber = EPISODE_FROM; episodeNumber <= EPISODE_TO; episodeNumber += 1) {
    const episode = `EP${String(episodeNumber).padStart(2, '0')}`;
    const episodeGroups = groups.filter((group) => group.episode === episode).sort((a, b) => a.group.localeCompare(b.group));
    if (!episodeGroups.length) continue;
    const missing = episodeGroups.filter((group) => group.status !== 'SUCCESS' || !group.localPath);
    if (missing.length) {
      console.error(`${episode} skipped, missing groups: ${missing.map((group) => group.group).join(', ')}`);
      continue;
    }

    const episodeDir = path.join(ROOT, episode.toLowerCase());
    await mkdir(episodeDir, { recursive: true });
    const concatPath = path.join(episodeDir, 'concat.txt');
    const list = episodeGroups.map((group) => `file '${path.relative(episodeDir, group.localPath).replaceAll("'", "'\\''")}'`).join('\n') + '\n';
    await writeFile(concatPath, list);

    const fullPath = path.join(episodeDir, `episode-${String(episodeNumber).padStart(2, '0')}-full.mp4`);
    await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatPath, '-c', 'copy', fullPath], episodeDir);
    outputs.push(fullPath);
  }

  console.log(JSON.stringify({ ok: true, outputs }, null, 2));
}

function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: 'inherit' });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited with ${code}`));
    });
    child.on('error', reject);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
