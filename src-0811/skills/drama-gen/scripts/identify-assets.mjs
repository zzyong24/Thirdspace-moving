#!/usr/bin/env node
// 作者 identify-assets 的媒措Moving运行入口：参数兼容后转交 engine/identify-assets.mjs。
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const engineScript = path.join(root, "engine", "identify-assets.mjs");
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const input = process.argv.slice(2);
  const args = [];
  for (let index = 0; index < input.length; index += 1) {
    const item = input[index];
    if (item === "--project-root") args.push("--dir");
    else if (item === "--task-code" || item === "--project-code") { index += 1; continue; }
    else args.push(item);
  }
  const child = spawn(process.execPath, [engineScript, ...args], { stdio: "inherit", env: process.env, windowsHide: true });
  child.on("error", (error) => { console.error(error?.message || String(error)); process.exitCode = 1; });
  child.on("close", (code) => { process.exitCode = code ?? 1; });
}
