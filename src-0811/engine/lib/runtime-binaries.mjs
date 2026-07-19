import { delimiter, dirname, isAbsolute, resolve } from "node:path";
import { existsSync } from "node:fs";

const ENV_KEYS = Object.freeze({
  node: ["SHOTFUN_NODE_EXE"],
  ffmpeg: ["SHOTFUN_FFMPEG_EXE", "FFMPEG_PATH"],
  ffprobe: ["SHOTFUN_FFPROBE_EXE", "FFPROBE_PATH"],
});

function firstConfigured(keys) {
  for (const key of keys || []) {
    const value = String(process.env[key] || "").trim();
    if (!value) continue;
    // Explicit absolute paths must exist. A command name remains valid for PATH fallback.
    if (!isAbsolute(value) || existsSync(value)) return value;
  }
  return "";
}

export function runtimeBinary(name) {
  const key = String(name || "").toLowerCase();
  return firstConfigured(ENV_KEYS[key]) || name;
}

export function runtimePathEntries() {
  const entries = [];
  for (const name of ["node", "ffmpeg", "ffprobe"]) {
    const executable = runtimeBinary(name);
    if (!isAbsolute(executable)) continue;
    const dir = dirname(resolve(executable));
    if (!entries.includes(dir)) entries.push(dir);
  }
  return entries;
}

export function runtimeChildEnvironment(base = process.env) {
  const env = { ...base };
  const existing = String(env.PATH || "").split(delimiter).filter(Boolean);
  const prefix = runtimePathEntries().filter((entry) => !existing.some((old) => resolve(old).toLowerCase() === entry.toLowerCase()));
  env.PATH = [...prefix, ...existing].join(delimiter);
  return env;
}
