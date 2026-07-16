// mux-audio —— 按集拼片音轨混流：把 TTS 逐镜配音 + 可选 BGM 混进已拼好的视频 mp4。
//
// 【为什么独立】main.ts 里的 processMedia 依赖 electron app + confineToAllowedRoots(async, 用 fs realpath),
//   直接扩它没法单测。ffmpeg 参数构造 + 输入校验本身是纯逻辑,拆出来配 vitest。参照 extract-last-frame.ts 同款范式。
//
// 【策略】
//   - filter_complex 走 adelay(逐音轨按 offset 延迟) + amix(所有音轨等权混合, dropout_transition=0 避掉尾巴)。
//   - BGM 用 volume 压到 0.15,apad 补齐到片长,避免 BGM 短于片长 amix 提前收尾;主 TTS 不 apad(它是"点状"占位)。
//   - 视频轨 -c:v copy(不重编码,秒级),音轨用 aac -b:a 192k(体积/兼容折中)。
//   - -shortest 让输出片长 = 视频片长(BGM 更长会被切,TTS 更短由 amix 补 0)。
//
// 【安全】assertConfinedInput 与 extract-last-frame 同款范式:围栏放行才让 spawn ffmpeg。
/** 参数校验:任一字段不合法 → 抛可读中文错。 */
export function validateMuxRequest(req) {
  if (!req || typeof req !== "object") throw new Error("mux 音频:请求体缺失");
  if (typeof req.videoPath !== "string" || !req.videoPath.trim())
    throw new Error("mux 音频:视频路径必填");
  if (typeof req.outputPath !== "string" || !req.outputPath.trim())
    throw new Error("mux 音频:输出路径必填");
  if (!Array.isArray(req.audioTracks) || req.audioTracks.length === 0)
    throw new Error("mux 音频:没有可混合的音轨");
  for (const [i, t] of req.audioTracks.entries()) {
    if (!t || typeof t !== "object")
      throw new Error(`mux 音频:第 ${i + 1} 条音轨结构不合法`);
    if (typeof t.path !== "string" || !t.path.trim())
      throw new Error(`mux 音频:第 ${i + 1} 条音轨缺路径`);
    if (
      typeof t.offsetSec !== "number" ||
      !Number.isFinite(t.offsetSec) ||
      t.offsetSec < 0
    ) {
      throw new Error(
        `mux 音频:第 ${i + 1} 条音轨 offsetSec 不合法(必须为非负数)`,
      );
    }
    if (
      t.volume != null &&
      (!Number.isFinite(t.volume) || t.volume < 0 || t.volume > 4)
    ) {
      throw new Error(`mux 音频:第 ${i + 1} 条音轨 volume 越界(0~4)`);
    }
  }
}
/**
 * 单条音轨的 filter_complex 片段:
 *   `[k:a]adelay=<ms>|<ms>,volume=<v>[,apad][a_i]`
 * - k 从 1 开始(0 是视频输入)。
 * - adelay 用 `all=1` 语义:同一时延应用到所有声道(简写 `<ms>|<ms>` 应对到 2 声道亦稳)。
 * - volume 缺省 1.0。
 * - loop=true(BGM)时补 apad,让音频补齐到片长(amix 会在最长输入结束前不哑)。
 */
export function buildAudioFilterFragment(track, inputIdx, tag) {
  // NaN / 负数 都兜 0——adelay 负值/NaN 会让 ffmpeg 直接 parse 失败,轨轨崩;正常路径校验早已在 validateMuxRequest 里拦下,
  // 这里对 buildAudioFilterFragment 单独被调用(如单测)做防御。
  const raw = track.offsetSec;
  const delayMs = Number.isFinite(raw)
    ? Math.max(0, Math.round(raw * 1000))
    : 0;
  const vol = track.volume != null ? track.volume : 1;
  const filters = [];
  // adelay:同时延给两声道(不做 all=1,兼容更多 ffmpeg 版本;绝大多数 TTS/BGM 是 mono/stereo)。
  filters.push(`adelay=${delayMs}|${delayMs}`);
  filters.push(`volume=${vol}`);
  if (track.loop) filters.push("apad");
  const chain = `[${inputIdx}:a]${filters.join(",")}[${tag}]`;
  return { chain, label: `[${tag}]` };
}
/**
 * 构造完整 ffmpeg 参数(纯函数):
 *   ffmpeg -y -i video -i a1 -i a2 … \
 *     -filter_complex "[1:a]adelay=…,volume=…[a1]; [2:a]adelay=…,volume=…,apad[a2]; [a1][a2]amix=inputs=N:dropout_transition=0[aout]" \
 *     -map 0:v -map [aout] -c:v copy -c:a aac -b:a 192k -shortest <out>
 *
 * 契约与 processMedia 拿到的 MediaProcessResult 无关——本 IPC 直接返回 { ok, path },
 * 让渲染层拿绝对路径继续走 reveal 定位,不需要往返 base64(音频短,视频大,来回搬 = 白折腾内存)。
 */
export function buildMuxAudioArgs(req) {
  validateMuxRequest(req);
  const args = ["-y", "-i", req.videoPath];
  for (const t of req.audioTracks) args.push("-i", t.path);
  const frags = [];
  for (let i = 0; i < req.audioTracks.length; i++) {
    // ffmpeg 输入索引:0=视频、1..=音轨。tag 用 a0/a1... 避免命名冲突。
    frags.push(buildAudioFilterFragment(req.audioTracks[i], i + 1, `a${i}`));
  }
  const chains = frags.map((f) => f.chain).join(";");
  const mixInputs = frags.map((f) => f.label).join("");
  // dropout_transition=0:任一输入结束不做 0.5s 交叉衰减,防止长片末尾突然安静。
  // normalize=0:不按输入数目自动降音量,BGM 已 volume=0.15 压低,不要再削。
  // duration=first + -shortest 会在第一条短 TTS 结束时截短整段视频。
  // 最长音轨混合后 apad 补静音，最终长度始终由视频轨决定。
  const filterComplex = `${chains};${mixInputs}amix=inputs=${frags.length}:duration=longest:dropout_transition=0:normalize=0,apad[aout]`;
  args.push(
    "-filter_complex",
    filterComplex,
    "-map",
    "0:v",
    "-map",
    "[aout]",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    "-shortest",
    req.outputPath,
  );
  return args;
}
/** 围栏契约:主 handler 传 confineToAllowedRoots,测试可注入假 guard。拒绝 → 抛可读中文错。 */
export async function assertMuxPathsConfined(req, guard) {
  const paths = [
    { label: "视频", path: req.videoPath },
    { label: "输出", path: req.outputPath },
    ...req.audioTracks.map((t, i) => ({
      label: `第 ${i + 1} 条音轨`,
      path: t.path,
    })),
  ];
  for (const { label, path } of paths) {
    const ok = await guard(path);
    if (!ok) {
      const hint = path.split(/[\\/]/).pop() || "<path>";
      throw new Error(`mux 音频:${label}路径不在允许根内(拒读:${hint})`);
    }
  }
}
