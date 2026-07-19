const fs = require("node:fs");
const path = require("node:path");

const WINDOWS_EXE = Object.freeze({
  codex: "codex.exe",
  node: "node.exe",
  ffmpeg: "ffmpeg.exe",
  ffprobe: "ffprobe.exe",
});

function fileExists(file) {
  try { return !!file && fs.statSync(file).isFile(); } catch { return false; }
}

function directoryExists(dir) {
  try { return !!dir && fs.statSync(dir).isDirectory(); } catch { return false; }
}

function resolveApplicationPaths({ isPackaged = false, resourcesPath = "", mainDir }) {
  if (!mainDir) throw new Error("mainDir is required");
  const codeRoot = path.resolve(mainDir, "..");
  const unpackedRoot = isPackaged
    ? path.join(resourcesPath, "app.asar.unpacked")
    : codeRoot;
  const runtimeRoot = isPackaged
    ? path.join(resourcesPath, "runtime")
    : path.join(codeRoot, "runtime");

  return Object.freeze({
    mode: isPackaged ? "packaged" : "development",
    codeRoot,
    unpackedRoot,
    runtimeRoot,
    engineDir: path.join(unpackedRoot, "engine"),
    skillsDir: path.join(unpackedRoot, "skills"),
    packageJsonPath: path.join(codeRoot, "package.json"),
    projectSkillRulesPath: path.join(codeRoot, "project-skill-rules.json"),
    nodeDir: path.join(runtimeRoot, "node"),
    mediaBinDir: path.join(runtimeRoot, "bin"),
    codexDir: path.join(runtimeRoot, "codex"),
    nodeExe: path.join(runtimeRoot, "node", process.platform === "win32" ? WINDOWS_EXE.node : "node"),
    codexExe: path.join(runtimeRoot, "codex", process.platform === "win32" ? WINDOWS_EXE.codex : "codex"),
    ffmpegExe: path.join(runtimeRoot, "bin", process.platform === "win32" ? WINDOWS_EXE.ffmpeg : "ffmpeg"),
    ffprobeExe: path.join(runtimeRoot, "bin", process.platform === "win32" ? WINDOWS_EXE.ffprobe : "ffprobe"),
  });
}

function resolveExecutable(kind, paths, { customPath = "", allowPathFallback = true } = {}) {
  if (!paths) throw new Error("paths is required");
  if (customPath && fileExists(customPath)) return path.resolve(customPath);
  const bundled = paths[`${kind}Exe`];
  if (fileExists(bundled)) return bundled;
  if (!allowPathFallback) return null;
  if (kind === "node") return "node";
  if (kind === "ffmpeg") return "ffmpeg";
  if (kind === "ffprobe") return "ffprobe";
  if (kind === "codex") return "codex";
  throw new Error(`unknown executable kind: ${kind}`);
}

function prependPathEntries(currentPath, entries) {
  const existing = String(currentPath || "").split(path.delimiter).filter(Boolean);
  const key = (value) => process.platform === "win32" ? path.resolve(value).toLowerCase() : path.resolve(value);
  const seen = new Set(existing.map(key));
  const prefix = [];
  for (const entry of entries) {
    if (!directoryExists(entry)) continue;
    const normalized = key(entry);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    prefix.push(entry);
  }
  return [...prefix, ...existing].join(path.delimiter);
}

function buildRuntimeEnvironment(paths, baseEnv = process.env) {
  const env = { ...baseEnv };
  const windowsRoot = env.SystemRoot || env.SYSTEMROOT || env.WINDIR || env.windir || "C:\\Windows";
  const systemBinDir = process.platform === "win32" ? path.win32.join(windowsRoot, "System32") : "";
  env.PATH = prependPathEntries(env.PATH, [paths.nodeDir, paths.mediaBinDir, systemBinDir]);
  // Codex 后续执行文件命令也会使用系统命令壳；精简 PATH 时显式恢复 ComSpec。
  if (process.platform === "win32") {
    const commandProcessor = path.win32.join(systemBinDir, "cmd.exe");
    if (fileExists(commandProcessor)) env.ComSpec = commandProcessor;
  }
  env.SHOTFUN_RUNTIME_ROOT = paths.runtimeRoot;
  env.SHOTFUN_ENGINE_DIR = paths.engineDir;
  env.SHOTFUN_SKILLS_DIR = paths.skillsDir;
  env.SHOTFUN_NODE_EXE = resolveExecutable("node", paths);
  env.SHOTFUN_FFMPEG_EXE = resolveExecutable("ffmpeg", paths);
  env.SHOTFUN_FFPROBE_EXE = resolveExecutable("ffprobe", paths);
  // Common aliases used by third-party media helpers.
  env.FFMPEG_PATH = env.SHOTFUN_FFMPEG_EXE;
  env.FFPROBE_PATH = env.SHOTFUN_FFPROBE_EXE;
  return env;
}

function auditApplicationPaths(paths) {
  const checks = [
    ["engine", paths.engineDir, directoryExists(paths.engineDir)],
    ["skills", paths.skillsDir, directoryExists(paths.skillsDir)],
    ["package", paths.packageJsonPath, fileExists(paths.packageJsonPath)],
    ["project-rules", paths.projectSkillRulesPath, fileExists(paths.projectSkillRulesPath)],
    ["codex", paths.codexExe, fileExists(paths.codexExe)],
    ["node", paths.nodeExe, fileExists(paths.nodeExe)],
    ["ffmpeg", paths.ffmpegExe, fileExists(paths.ffmpegExe)],
    ["ffprobe", paths.ffprobeExe, fileExists(paths.ffprobeExe)],
  ].map(([key, target, ok]) => ({ key, path: target, ok }));
  const codeChecks = checks.filter((item) => ["engine", "skills", "package", "project-rules"].includes(item.key));
  const runtimeChecks = checks.filter((item) => !codeChecks.includes(item));
  return {
    ok: checks.every((item) => item.ok),
    codeOk: codeChecks.every((item) => item.ok),
    runtimeOk: runtimeChecks.every((item) => item.ok),
    mode: paths.mode,
    checks,
    codeChecks,
    runtimeChecks,
  };
}

module.exports = {
  auditApplicationPaths,
  buildRuntimeEnvironment,
  directoryExists,
  fileExists,
  prependPathEntries,
  resolveApplicationPaths,
  resolveExecutable,
};
