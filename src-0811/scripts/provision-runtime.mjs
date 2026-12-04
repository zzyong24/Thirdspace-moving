import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runtimeDir = path.join(appDir, "runtime");

function findFile(root, basename) {
  const queue = [root];
  while (queue.length) {
    const current = queue.shift();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) queue.push(full);
      else if (entry.name.toLowerCase() === basename.toLowerCase()) return full;
    }
  }
  return "";
}

function copyExecutable(source, destination) {
  if (!source || !fs.statSync(source).isFile()) throw new Error(`运行时文件不存在: ${source}`);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
  if (process.platform !== "win32") fs.chmodSync(destination, 0o755);
}

const platformPackage = {
  "darwin-arm64": "@openai/codex-darwin-arm64",
  "darwin-x64": "@openai/codex-darwin-x64",
  "win32-x64": "@openai/codex-win32-x64",
}[`${process.platform}-${process.arch}`];
if (!platformPackage) throw new Error(`暂不支持的打包平台: ${process.platform}-${process.arch}`);

const packageRoot = path.dirname(require.resolve(`${platformPackage}/package.json`));
const codexName = process.platform === "win32" ? "codex.exe" : "codex";
const nodeName = process.platform === "win32" ? "node.exe" : "node";
const ffmpegName = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
const ffprobeName = process.platform === "win32" ? "ffprobe.exe" : "ffprobe";

fs.rmSync(runtimeDir, { recursive: true, force: true });
copyExecutable(findFile(packageRoot, codexName), path.join(runtimeDir, "codex", codexName));
copyExecutable(process.execPath, path.join(runtimeDir, "node", nodeName));
copyExecutable(require("ffmpeg-static"), path.join(runtimeDir, "bin", ffmpegName));
copyExecutable(require("ffprobe-static").path, path.join(runtimeDir, "bin", ffprobeName));

const manifest = {
  schemaVersion: 1,
  platform: process.platform,
  arch: process.arch,
  codexVersion: require("@openai/codex/package.json").version,
  nodeVersion: process.version,
  generatedAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(runtimeDir, "runtime-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`runtime ready: ${process.platform}-${process.arch}, Codex ${manifest.codexVersion}, Node ${manifest.nodeVersion}`);
