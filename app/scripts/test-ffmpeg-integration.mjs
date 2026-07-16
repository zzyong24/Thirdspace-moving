import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
// ffmpeg-static 按平台导出不同二进制名：Windows 为 ffmpeg.exe，mac/linux 为 ffmpeg（无扩展名）。
const ffmpegRel = process.platform === 'win32'
  ? 'node_modules/ffmpeg-static/ffmpeg.exe'
  : 'node_modules/ffmpeg-static/ffmpeg';
const ffmpeg = path.join(root, ffmpegRel);
const outputDir = path.join(root, 'artifacts/ffmpeg-integration');
fs.mkdirSync(outputDir, { recursive: true });

function run(args, allowFailure = false) {
  const result = spawnSync(ffmpeg, args, { cwd: root, encoding: 'utf8' });
  if (!allowFailure && result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `ffmpeg exited ${result.status}`);
  }
  return result;
}

const video = path.join(outputDir, 'video.mp4');
const tts = path.join(outputDir, 'tts.wav');
const muxed = path.join(outputDir, 'muxed.mp4');

run(['-y', '-f', 'lavfi', '-i', 'color=c=blue:s=320x240:d=5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
run(['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', tts]);
run([
  '-y', '-i', video, '-i', tts,
  '-filter_complex', '[1:a]adelay=0|0,volume=1[a0];[a0]amix=inputs=1:duration=longest:dropout_transition=0:normalize=0,apad[aout]',
  '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
  '-movflags', '+faststart', '-shortest', muxed
]);

const probe = run(['-hide_banner', '-i', muxed], true);
const match = probe.stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
if (!match) throw new Error('Could not read muxed duration');
const duration = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
if (duration < 4.9 || duration > 5.1) {
  throw new Error(`Muxed video was truncated or extended: ${duration}s`);
}
console.log(`FFmpeg mux integration passed: ${duration.toFixed(2)}s output from 5s video + 1s TTS`);
