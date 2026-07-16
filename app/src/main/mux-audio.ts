export interface AudioTrack {
  path: string;
  offsetSec: number;
  volume?: number;
  loop?: boolean;
}

export interface MuxAudioRequest {
  videoPath: string;
  outputPath: string;
  audioTracks: AudioTrack[];
}

export interface AudioFilterFragment {
  chain: string;
  label: string;
}

export function validateMuxRequest(req: MuxAudioRequest): void {
  if (!req || typeof req !== 'object') throw new Error('mux 音频:请求体缺失');
  if (typeof req.videoPath !== 'string' || !req.videoPath.trim()) throw new Error('mux 音频:视频路径必填');
  if (typeof req.outputPath !== 'string' || !req.outputPath.trim()) throw new Error('mux 音频:输出路径必填');
  if (!Array.isArray(req.audioTracks) || req.audioTracks.length === 0) throw new Error('mux 音频:没有可混合的音轨');
  for (const [index, track] of req.audioTracks.entries()) {
    if (!track || typeof track !== 'object') throw new Error(`mux 音频:第 ${index + 1} 条音轨结构不合法`);
    if (typeof track.path !== 'string' || !track.path.trim()) throw new Error(`mux 音频:第 ${index + 1} 条音轨缺路径`);
    if (typeof track.offsetSec !== 'number' || !Number.isFinite(track.offsetSec) || track.offsetSec < 0) {
      throw new Error(`mux 音频:第 ${index + 1} 条音轨 offsetSec 不合法(必须为非负数)`);
    }
    if (track.volume != null && (!Number.isFinite(track.volume) || track.volume < 0 || track.volume > 4)) {
      throw new Error(`mux 音频:第 ${index + 1} 条音轨 volume 越界(0~4)`);
    }
  }
}

export function buildAudioFilterFragment(track: AudioTrack, inputIdx: number, tag: string): AudioFilterFragment {
  const delayMs = Number.isFinite(track.offsetSec) ? Math.max(0, Math.round(track.offsetSec * 1000)) : 0;
  const volume = track.volume ?? 1;
  const filters = [`adelay=${delayMs}|${delayMs}`, `volume=${volume}`];
  if (track.loop) filters.push('apad');
  return { chain: `[${inputIdx}:a]${filters.join(',')}[${tag}]`, label: `[${tag}]` };
}

export function buildMuxAudioArgs(req: MuxAudioRequest): string[] {
  validateMuxRequest(req);
  const args = ['-y', '-i', req.videoPath];
  for (const track of req.audioTracks) args.push('-i', track.path);
  const fragments = req.audioTracks.map((track, index) => buildAudioFilterFragment(track, index + 1, `a${index}`));
  const chains = fragments.map((fragment) => fragment.chain).join(';');
  const mixInputs = fragments.map((fragment) => fragment.label).join('');
  const filterComplex = `${chains};${mixInputs}amix=inputs=${fragments.length}:duration=longest:dropout_transition=0:normalize=0,apad[aout]`;
  args.push(
    '-filter_complex', filterComplex,
    '-map', '0:v', '-map', '[aout]',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
    '-movflags', '+faststart', '-shortest', req.outputPath
  );
  return args;
}

export async function assertMuxPathsConfined(
  req: MuxAudioRequest,
  guard: (candidate: string) => boolean | Promise<boolean>
): Promise<void> {
  const paths = [
    { label: '视频', path: req.videoPath },
    { label: '输出', path: req.outputPath },
    ...req.audioTracks.map((track, index) => ({ label: `第 ${index + 1} 条音轨`, path: track.path }))
  ];
  for (const item of paths) {
    if (!(await guard(item.path))) {
      const hint = item.path.split(/[\\/]/).pop() || '<path>';
      throw new Error(`mux 音频:${item.label}路径不在允许根内(拒读:${hint})`);
    }
  }
}
