import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

export const DRAMA_GROUP_VIDEO_WRAPPER_ID = "drama-gen-generate-video-groups";
const engineDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function generateVideo(options = {}) {
  const projectRoot = path.resolve(options.projectCode || process.env.SHOTFUN_WORK_DIR || process.cwd());
  const prompt = String(options.prompt || "").trim();
  if (!prompt) throw new Error("视频生成缺少完整提示词");
  const model = String(process.env.SHOTFUN_VIDEO_MODEL || options.model || "").trim();
  if (!model) throw new Error("缺视频模型；请在软件设置中配置视频模型");
  const requestId = createHash("sha256").update(JSON.stringify({ model, prompt, durationSeconds: options.durationSeconds, aspectRatio: options.aspectRatio, media: mediaInputs(options) })).digest("hex");
  const runDir = path.join(projectRoot, ".shotfun", "runs", "xiaofan_video_adapter", requestId.slice(0, 20));
  const outputPath = path.join(runDir, "result.mp4");
  const promptPath = path.join(runDir, "prompt.txt");
  const request = { provider: "xiaofan-relay", model, requestId, outputPath, durationSeconds: options.durationSeconds, aspectRatio: options.aspectRatio };
  if (options.dryRun) return { ok: true, dryRun: true, request, taskNo: "", artifacts: [] };
  mkdirSync(runDir, { recursive: true });
  writeFileSync(promptPath, `${prompt}\n`, "utf8");
  const args = [
    path.join(engineDir, "gen-video.mjs"),
    "--prompt-file", promptPath,
    "--out", outputPath,
    "--model", model,
    "--seconds", String(Math.max(1, Math.ceil(Number(options.durationSeconds) || 5))),
    "--aspect-ratio", String(options.aspectRatio || "9:16"),
  ];
  appendMediaArgs(args, "images", [...array(options.imageFiles), ...array(options.imageUrls), ...array(options.imageRefs)]);
  appendMediaArgs(args, "videos", [...array(options.videoFiles), ...array(options.videoUrls), ...array(options.videoRefs)]);
  appendMediaArgs(args, "audios", [...array(options.audioFiles), ...array(options.audioUrls), ...array(options.audioRefs)]);
  if (options.generateAudio === false) args.push("--no-audio");
  const result = await spawnAndCollect(process.execPath, args, { cwd: projectRoot, env: process.env });
  if (result.code !== 0) throw new Error(`媒措Moving视频适配器失败: ${(result.stderr || result.stdout).slice(-1500)}`);
  if (!existsSync(outputPath)) throw new Error("媒措Moving视频任务完成但结果文件未落盘");
  const taskNo = /task_id=([^\s)]+)/.exec(result.stdout)?.[1] || "";
  const artifact = { kind: "video", localPath: outputPath, path: outputPath };
  return { ok: true, taskNo, request, artifacts: [artifact], userArtifacts: [artifact], stdout: result.stdout };
}

function mediaInputs(options) {
  return {
    images: [...array(options.imageFiles), ...array(options.imageUrls), ...array(options.imageRefs)],
    videos: [...array(options.videoFiles), ...array(options.videoUrls), ...array(options.videoRefs)],
    audios: [...array(options.audioFiles), ...array(options.audioUrls), ...array(options.audioRefs)],
  };
}

function appendMediaArgs(args, key, values) {
  const clean = [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
  if (clean.length) args.push(`--${key}`, clean.join(","));
}

function array(value) { return Array.isArray(value) ? value : value ? [value] : []; }

function spawnAndCollect(executable, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { ...options, windowsHide: true });
    let stdout = ""; let stderr = "";
    child.stdout.setEncoding("utf8"); child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}
