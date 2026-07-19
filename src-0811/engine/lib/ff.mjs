// 共享 ffmpeg / ffprobe 封装(从 assemble.mjs 的 run()/probe() 抽出,供 grab-frame / analyze-video / probe-vision 共用)。
// 硬规则:ffmpeg / ffprobe 直接走 PATH(本环境已就绪,assemble.mjs 已证明)。本模块不读任何 key/token。
//
// 忠实性:run()/probe() 逻辑与 assemble.mjs 一致(捕获 stdout/stderr、spawnError 归一、windowsHide)。
// assemble.mjs 暂保留自己的内联副本不动(它已 live 验过,避免回归);后续可在 review 下改成 import 本模块去重。
import { spawn } from "node:child_process";
import { runtimeBinary } from "./runtime-binaries.mjs";

// 跑子进程,捕获输出。找不到可执行文件 → { spawnError:true, code:-1 }(不抛)。
export function run(cmd, args) {
  return new Promise((res) => {
    const p = spawn(runtimeBinary(cmd), args, { windowsHide: true });
    let out = "";
    let err = "";
    if (p.stdout) p.stdout.on("data", (d) => (out += d.toString()));
    if (p.stderr) p.stderr.on("data", (d) => (err += d.toString()));
    p.on("error", (e) => res({ code: -1, out: "", err: e.message, spawnError: true }));
    p.on("close", (code) => res({ code, out, err }));
  });
}

// ffprobe:取首个视频/音频流的尺寸、是否有音轨、时长(秒)。失败返回 null。
export async function probe(input) {
  const r = await run("ffprobe", [
    "-v", "error",
    "-show_entries", "stream=codec_type,width,height,duration:format=duration",
    "-of", "json",
    input,
  ]);
  if (r.spawnError || r.code !== 0) return null;
  try {
    const j = JSON.parse(r.out);
    const streams = j.streams || [];
    const v = streams.find((s) => s.codec_type === "video");
    const a = streams.find((s) => s.codec_type === "audio");
    // 时长优先级:视频流 > 音频流 > 容器 format(有些 mp4 流上没写 duration,只在 format 上有)。
    const dur = Number(v?.duration) || Number(a?.duration) || Number(j.format?.duration) || 0;
    return {
      width: Number(v?.width) || 0,
      height: Number(v?.height) || 0,
      hasVideo: !!v,
      hasAudio: !!a,
      duration: dur,
    };
  } catch {
    return null;
  }
}

// 确认 ffmpeg/ffprobe 在 PATH 上(取版本首行)。返回 { ffmpeg:bool, ffprobe:bool }。
export async function ensureFfmpeg() {
  const a = await run("ffmpeg", ["-version"]);
  const b = await run("ffprobe", ["-version"]);
  return { ffmpeg: !a.spawnError && a.code === 0, ffprobe: !b.spawnError && b.code === 0 };
}
