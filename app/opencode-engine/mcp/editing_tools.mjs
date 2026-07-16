// editing_tools.mjs —— 本地剪辑工具组（merge_videos 等）。
//
// 【性质：纯本地、零出网中转站、零扣费、零 API_KEY】
//   只 spawn 本机 ffmpeg，把【已经生成好的】视频片段（本地路径或公网 URL）拼成一条成片。
//   与 generate_*（出网+扣费）、canvas_*（写画布 hub）彻底分文件；本文件只 import node:child_process/fs/os/path。
//   绝不生成画面、绝不花钱——拼接是对已有真实素材的本地后期，物理上没有扣费能力。
//
// 【为什么必须有这只手】
//   知识库的"成片/拼接/卡点"环节此前引用了 merge_videos/timeline_* 等啊机没有的工具（已被防杜撰 sweep 标为规划中）。
//   本文件把"拼接"这只手真接上：先用 probe 拿每段真实尺寸/音轨，再 ffmpeg 统一缩放+音轨后 concat。
//
// 【永不死等 / fail-secure】ffmpeg 缺失/超时/失败 → 返回 { ok:false, reason:'人话' }，绝不抛异常卡死大脑。

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { probeMedia } from './media_tools.mjs';

const log = (...a) => process.stderr.write('[fanzi-mcp:editing] ' + a.join(' ') + '\n');
function asContent(obj) { return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] }; }

/** 成片输出目录：默认 D 盘 tmpdir 下 fanzi-renders（绝不 C 盘）；可用 FANZI_RENDER_DIR 覆盖。 */
function renderDir() {
  const dir = (process.env.FANZI_RENDER_DIR || '').trim() || join(tmpdir(), 'fanzi-renders');
  try { if (!existsSync(dir)) mkdirSync(dir, { recursive: true }); } catch {}
  return dir;
}

/** 跑一次 ffmpeg，**永不抛**：成功 resolve({ ok:true })，失败 resolve({ ok:false, reason })。 */
function runFfmpeg(args, timeoutMs = 240000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    let proc;
    try {
      proc = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { windowsHide: true });
    } catch (e) {
      return done({ ok: false, reason: 'ffmpeg 启动失败：' + e.message + '（本机可能未装 ffmpeg）' });
    }
    let err = '';
    const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} done({ ok: false, reason: 'ffmpeg 超时（片段太多/太长）' }); }, timeoutMs);
    proc.stderr.on('data', (c) => { err += c; if (err.length > 200000) err = err.slice(-100000); });
    proc.on('error', (e) => { clearTimeout(timer); done({ ok: false, reason: 'ffmpeg 执行失败：' + e.message }); });
    proc.on('close', (code) => { clearTimeout(timer); done(code === 0 ? { ok: true } : { ok: false, reason: 'ffmpeg 退出码 ' + code + (err ? '：' + err.slice(-300) : '') }); });
  });
}

let _seq = 0;
function outName(prefix) { _seq += 1; return (prefix || 'out') + '_' + Date.now() + '_' + _seq + '.mp4'; }
/** 协议白名单（让 ffmpeg 能直接读 http(s) URL 输入）。 */
const PROTO = ['-protocol_whitelist', 'file,http,https,tcp,tls,crypto'];

export function registerEditingTools(server) {
  server.registerTool(
    'merge_videos',
    {
      title: 'Merge video clips into one (ffmpeg, local)',
      description:
        '把多个【已经生成好的】视频片段（本地路径或公网 URL，按给定顺序）拼接成一条成片。用本机 ffmpeg，不出网中转站、不扣费。' +
        '自动按第一段分辨率统一缩放（保比例补黑边）、统一帧率/音轨（都有声→带声拼，有缺声→只拼视频）。' +
        '返回成片本地路径 output_path + 真实时长 duration_sec。注意：片段必须是真实可达的已生成视频；本工具不生成画面、不花钱。',
      inputSchema: {
        clips: z.array(z.string()).min(2).describe('按顺序排列的视频片段地址列表（本地路径或 http(s) URL），至少 2 段'),
        output_name: z.string().optional().describe('成片文件名（可选，默认自动命名 merge_*.mp4）'),
      },
    },
    async ({ clips, output_name }) => {
      if (!Array.isArray(clips) || clips.length < 2) return asContent({ ok: false, reason: '至少要 2 段视频才能拼接。' });
      // 1) 逐段探测：拿真实尺寸/帧率/有无音轨，同时校验每段都真实可达（读不到=拒绝，绝不凭空拼）。
      const metas = [];
      for (let i = 0; i < clips.length; i++) {
        const m = await probeMedia(clips[i]);
        if (!m.ok || !m.has_video) {
          return asContent({ ok: false, reason: `第 ${i + 1} 段读不到或不是视频：${clips[i]}（${m.reason || '无视频流'}）。先确认每段都是真实可达的视频。` });
        }
        metas.push(m);
      }
      const W = metas[0].width, H = metas[0].height;
      if (!W || !H) return asContent({ ok: false, reason: '第 1 段拿不到分辨率，无法定基准尺寸。' });
      const fps = Math.max(1, Math.round(metas[0].fps || 24));
      const allAudio = metas.every((m) => m.has_audio);

      // 2) 组 filter_complex：每段缩放到 WxH(保比例+补黑边)+统一 SAR/帧率，有声再统一采样率/声道，最后 concat。
      const parts = [];
      const labels = [];
      for (let i = 0; i < clips.length; i++) {
        parts.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps}[v${i}]`);
        if (allAudio) {
          parts.push(`[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`);
          labels.push(`[v${i}][a${i}]`);
        } else {
          labels.push(`[v${i}]`);
        }
      }
      const concat = `${labels.join('')}concat=n=${clips.length}:v=1:a=${allAudio ? 1 : 0}[outv]${allAudio ? '[outa]' : ''}`;
      const filter = parts.join(';') + ';' + concat;

      const safeName = output_name && /^[\w\-.]+\.mp4$/i.test(output_name) ? output_name : outName('merge');
      const out = join(renderDir(), safeName);
      const inputs = [];
      for (const c of clips) inputs.push('-i', c);
      const map = allAudio ? ['-map', '[outv]', '-map', '[outa]'] : ['-map', '[outv]'];
      const args = [
        '-protocol_whitelist', 'file,http,https,tcp,tls,crypto',
        ...inputs,
        '-filter_complex', filter,
        ...map,
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast',
        ...(allAudio ? ['-c:a', 'aac'] : []),
        out,
      ];
      log(`merge_videos: ${clips.length} clips ${W}x${H}@${fps} audio=${allAudio} -> ${out}`);
      const r = await runFfmpeg(args);
      if (!r.ok) { log('merge_videos FAIL: ' + r.reason); return asContent({ ok: false, reason: r.reason }); }
      const pm = await probeMedia(out);
      log('merge_videos OK: ' + out + ' dur=' + (pm.ok ? pm.duration_sec : '?'));
      return asContent({
        ok: true,
        output_path: out,
        clip_count: clips.length,
        width: W, height: H, fps,
        has_audio: allAudio,
        duration_sec: pm.ok ? pm.duration_sec : undefined,
        note: '成片已落本地（不出网、未扣费）。要让用户能下载/分享需后续上传或 App 侧导出。',
      });
    },
  );

  server.registerTool(
    'embed_audio',
    {
      title: 'Put an audio track onto a video (ffmpeg, local)',
      description:
        '给一段视频配上音频（旁白/BGM/音效），用本机 ffmpeg，不出网中转站、不扣费。' +
        'mode=replace（默认，用新音频替换原音轨）/ mix（把新音频混到原声之上，原视频得有声；常用于垫 BGM）。' +
        '成片时长以视频为准（音频短了后段静音，长了截断）。返回成片本地路径 output_path。' +
        '音频来源：generate_music（BGM/配乐·已可用，Suno）出的音乐，或本地音频文件；独立旁白 generate_speech 仍规划中。',
      inputSchema: {
        video: z.string().describe('视频地址（本地路径或 http(s) URL）'),
        audio: z.string().describe('要配上的音频地址（本地路径或 http(s) URL）'),
        mode: z.enum(['replace', 'mix']).optional().describe('replace=替换原音轨（默认）；mix=与原声混合（原视频需有声，否则自动降级为 replace）'),
        music_volume: z.number().optional().describe('mix 模式下新音频音量倍数（默认 0.3，适合 BGM 垫底）'),
      },
    },
    async ({ video, audio, mode, music_volume }) => {
      const vm = await probeMedia(video);
      if (!vm.ok || !vm.has_video) return asContent({ ok: false, reason: `视频读不到或不是视频：${video}（${vm.reason || '无视频流'}）。` });
      const am = await probeMedia(audio);
      if (!am.ok || !am.has_audio) return asContent({ ok: false, reason: `音频读不到或没有音轨：${audio}（${am.reason || '无音轨'}）。` });

      let useMode = mode === 'mix' ? 'mix' : 'replace';
      let downgraded = false;
      if (useMode === 'mix' && !vm.has_audio) { useMode = 'replace'; downgraded = true; } // 原视频没声没法混，降级替换
      const vol = typeof music_volume === 'number' && music_volume >= 0 ? music_volume : 0.3;
      const D = vm.duration_sec;
      const out = join(renderDir(), outName('embed'));

      let args;
      if (useMode === 'mix') {
        const filter = `[1:a]volume=${vol}[bg];[0:a][bg]amix=inputs=2:duration=first:dropout_transition=0[aout]`;
        args = [...PROTO, '-i', video, '-i', audio, '-filter_complex', filter, '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', ...(D ? ['-t', String(D)] : []), out];
      } else {
        args = [...PROTO, '-i', video, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', ...(D ? ['-t', String(D)] : []), out];
      }
      log(`embed_audio[${useMode}${downgraded ? '·降级' : ''}] ${video} + ${audio} -> ${out}`);
      const r = await runFfmpeg(args);
      if (!r.ok) { log('embed_audio FAIL: ' + r.reason); return asContent({ ok: false, reason: r.reason }); }
      const pm = await probeMedia(out);
      log('embed_audio OK: ' + out + ' dur=' + (pm.ok ? pm.duration_sec : '?'));
      return asContent({
        ok: true,
        output_path: out,
        mode: useMode,
        ...(downgraded ? { downgraded_reason: '原视频无音轨，mix 自动降级为 replace' } : {}),
        duration_sec: pm.ok ? pm.duration_sec : undefined,
        has_audio: pm.ok ? pm.has_audio : undefined,
        note: '已配音落本地（不出网、未扣费）。要分享需后续上传或 App 侧导出。',
      });
    },
  );

  log('editing tools registered (local ffmpeg, no network, no billing): merge_videos, embed_audio');
}
