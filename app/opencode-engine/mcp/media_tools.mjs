// media_tools.mjs —— 本地媒体探测工具组（probe_media）。
//
// 【性质：纯本地、零出网中转站、零扣费、零 API_KEY】
//   只 spawn 本机 ffprobe 读一个视频/音频的真实元数据（时长/分辨率/帧率/有无音轨/编码）。
//   与 generate_*（出网+扣费）、canvas_*（写画布 hub）彻底分文件；本文件只 import node:child_process。
//
// 【为什么必须有这只手】
//   知识库多处硬契约要求「时长从真实素材取」「网关拒绝缺真实时长的合成模板调用」，
//   但大脑此前**没有任何拿真实时长的工具**——只能凭估计填，违契约。probe_media 补上这只手：
//   凡「按真实时长拼接/卡点/合成」的活，先 probe_media 拿到 duration_sec，再干活。
//
// 【永不死等 / fail-secure】ffprobe 未装/超时/读不动 → 返回 { ok:false, reason:'人话' }，绝不抛异常卡死大脑。

import { spawn } from 'node:child_process';
import { z } from 'zod';

const log = (...a) => process.stderr.write('[fanzi-mcp:media] ' + a.join(' ') + '\n');

/** 把回执包成 MCP content（与 server.mjs / canvas_tools.mjs 同构）。 */
function asContent(obj) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

/**
 * 跑一次 ffprobe，**永不抛**：成功 resolve({ ok:true, json })，任何失败 resolve({ ok:false, reason })。
 * target 可以是公网 URL（ffprobe 直接读 http(s)，只取头部 moov，不全量下载）或本地文件路径。
 */
function runFfprobe(target, timeoutMs = 30000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    let proc;
    try {
      proc = spawn('ffprobe', ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', target], { windowsHide: true });
    } catch (e) {
      return done({ ok: false, reason: 'ffprobe 启动失败：' + e.message + '（本机可能未装 ffprobe）' });
    }
    let out = '', err = '';
    const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} done({ ok: false, reason: 'ffprobe 超时（素材太大或链接读不动）' }); }, timeoutMs);
    proc.stdout.on('data', (c) => {
      out += c;
      if (out.length > 4_000_000) { try { proc.kill('SIGKILL'); } catch {} } // 防异常超大输出撑爆内存
    });
    proc.stderr.on('data', (c) => { err += c; });
    proc.on('error', (e) => { clearTimeout(timer); done({ ok: false, reason: 'ffprobe 执行失败：' + e.message }); });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return done({ ok: false, reason: 'ffprobe 退出码 ' + code + (err ? '：' + err.slice(0, 200) : '') });
      let json = null;
      try { json = JSON.parse(out); } catch { return done({ ok: false, reason: 'ffprobe 输出解析失败（非 JSON）' }); }
      done({ ok: true, json });
    });
  });
}

/** 把 ffprobe 的原始 format/streams 收敛成大脑好用的精简字段。 */
function summarize(j) {
  const fmt = j.format || {};
  const streams = Array.isArray(j.streams) ? j.streams : [];
  const v = streams.find((s) => s.codec_type === 'video');
  const a = streams.find((s) => s.codec_type === 'audio');
  let dur = fmt.duration !== undefined ? Number(fmt.duration) : undefined;
  if ((dur === undefined || Number.isNaN(dur)) && v?.duration !== undefined) dur = Number(v.duration);
  if ((dur === undefined || Number.isNaN(dur)) && a?.duration !== undefined) dur = Number(a.duration);
  let fps;
  if (v?.avg_frame_rate && v.avg_frame_rate !== '0/0') {
    const [n, d] = v.avg_frame_rate.split('/').map(Number);
    if (d) fps = Math.round((n / d) * 100) / 100;
  }
  return {
    duration_sec: typeof dur === 'number' && !Number.isNaN(dur) ? Math.round(dur * 1000) / 1000 : undefined,
    width: v?.width,
    height: v?.height,
    fps,
    has_video: !!v,
    has_audio: !!a,
    video_codec: v?.codec_name,
    audio_codec: a?.codec_name,
    size_bytes: fmt.size !== undefined ? Number(fmt.size) : undefined,
  };
}

/**
 * 复用入口（供 editing_tools 等内部直接调用，不经 MCP 协议层）：探测一个媒体，返回精简结果。
 * @returns {Promise<{ ok:true, duration_sec?:number, width?:number, height?:number, fps?:number, has_video:boolean, has_audio:boolean, video_codec?:string, audio_codec?:string, size_bytes?:number } | { ok:false, reason:string }>}
 */
export async function probeMedia(target) {
  if (!target || typeof target !== 'string') return { ok: false, reason: '缺少媒体地址/路径' };
  const r = await runFfprobe(target);
  if (!r.ok) return { ok: false, reason: r.reason };
  return { ok: true, ...summarize(r.json) };
}

/**
 * 在给定 MCP server 上注册本地媒体探测工具。形态与 server.mjs / canvas_tools.mjs 的 registerTool 完全同构。
 */
export function registerMediaTools(server) {
  server.registerTool(
    'probe_media',
    {
      title: 'Probe media real metadata (ffprobe)',
      description:
        '读一个视频/音频的【真实】元数据：duration_sec（真实时长·秒）/分辨率/帧率/有无音轨/编码。' +
        '用本机 ffprobe，支持公网 URL（如 generate_video 出的链接）或本地文件路径。只读、不出网中转站、不扣费。' +
        '凡是要「按真实时长拼接/卡点/做合成」的活，先用它拿到真实 duration_sec，别凭估计填——合成网关会拒绝缺真实时长的调用。',
      inputSchema: {
        url: z.string().describe('视频/音频的公网 URL 或本地文件路径'),
      },
    },
    async ({ url }) => {
      if (!url || typeof url !== 'string') return asContent({ ok: false, reason: '缺少 url（要探测的视频/音频地址或路径）。' });
      const r = await runFfprobe(url);
      if (!r.ok) { log('probe_media FAIL: ' + r.reason); return asContent({ ok: false, url, reason: r.reason }); }
      const s = summarize(r.json);
      log('probe_media OK: dur=' + s.duration_sec + 's ' + (s.width || '?') + 'x' + (s.height || '?') + ' audio=' + s.has_audio);
      return asContent({ ok: true, url, ...s });
    },
  );

  log('media tools registered (local ffprobe, no network, no billing): probe_media');
}
