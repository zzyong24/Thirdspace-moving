#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve('shotfun-output/projects/us-story-ep2-3/final');
const EPISODES = ['ep2', 'ep3'];

async function main() {
  for (const episode of EPISODES) {
    const episodeDir = path.join(ROOT, episode);
    const groupDir = path.join(episodeDir, 'groups');
    const manifest = JSON.parse(await readFile(path.join(ROOT, 'manifest.json'), 'utf8'));
    const groups = manifest.groups.filter((group) => group.episode === episode.toUpperCase()).sort((a, b) => a.group.localeCompare(b.group));
    const concatPath = path.join(episodeDir, 'concat.txt');
    const list = groups.map((group) => `file 'groups/${group.group}.mp4'`).join('\n') + '\n';
    await mkdir(episodeDir, { recursive: true });
    await writeFile(concatPath, list);

    const episodeNo = episode.slice(2).padStart(2, '0');
    const fullPath = path.join(episodeDir, `episode-${episodeNo}-full.mp4`);
    await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', concatPath, '-c', 'copy', fullPath], episodeDir);
    const assPath = path.join(episodeDir, `episode-${episodeNo}.ass`);
    await writeEpisodeAss(assPath, episode, groups);
  }
}

async function writeEpisodeAss(assPath, episode, groups) {
  const dialogues = [];
  const subtitles = buildSubtitles(episode, groups);
  for (const item of subtitles) {
    dialogues.push(`Dialogue: 0,${formatTime(item.start)},${formatTime(item.end)},Default,,0,0,0,,${escapeAss(item.text)}`);
  }
  const content = `[Script Info]
Title: US Story ${episode}
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: 1280
PlayResY: 720

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,PingFang SC,42,&H00FFFFFF,&H000000FF,&HAA000000,&H66000000,0,0,0,0,100,100,0,0,1,2.5,0.8,2,64,64,48,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${dialogues.join('\n')}
`;
  await writeFile(assPath, content);
}

function buildSubtitles(episode, groups) {
  const texts = episode === 'ep2'
    ? [
        '他们在风暴里失去方向。',
        '但也在失去方向时，第一次谈起共同承诺。',
        '没有国王在场，人开始学着自己约束自己。',
        '纸上的签名，像一座脆弱的新城。',
        '寒岸就在眼前，冬天也在眼前。',
        '活下去，比争辩更难。',
        '少数人的承诺，慢慢变成多数人的规矩。',
        '上岸前夜，没人真正睡着。',
        '小船下水，意味着真正的开始。',
        '第一步落在冰冷的泥里。',
        '荒野不是空白，是审判。',
        '明天上岸，历史就不再只是船上的事。',
      ]
    : [
        '第一个冬天，先审判的是寒冷。',
        '枪口和长矛隔着一片雪地。',
        '土地不是空地，谁都知道。',
        '活下来的方法，要向土地学习。',
        '陌生人的帮助，救得了今天，救不了所有明天。',
        '真正的边界，开始出现在心里。',
        '鱼和玉米一起，教会他们怎么种活下去。',
        '一小块面包，也是一种试探。',
        '帮助是真实的，代价也是。',
        '另一边的营火，也是一整个家。',
        '朋友知道什么时候停下。',
        '土地不会忘记被谁标过线。',
      ];
  const duration = 15;
  return texts.map((text, index) => ({
    start: index * duration,
    end: index * duration + duration - 0.1,
    text,
  }));
}

function escapeAss(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/\n/g, '\\N');
}

function formatTime(seconds) {
  const total = Math.max(0, seconds);
  const h = String(Math.floor(total / 3600)).padStart(1, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(Math.floor(total % 60)).padStart(2, '0');
  const cs = String(Math.floor((total - Math.floor(total)) * 100)).padStart(2, '0');
  return `${h}:${m}:${s}.${cs}`;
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
