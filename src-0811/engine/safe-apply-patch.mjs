#!/usr/bin/env node

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

function fail(message) {
  throw new Error(message);
}

function readPatchInput(argv) {
  const mode = argv[0] || "--stdin";
  if (mode === "--base64-stdin") {
    const encoded = readFileSync(0, "utf8").replace(/\s+/g, "");
    if (!encoded) fail("没有收到 Base64 补丁正文");
    return Buffer.from(encoded, "base64").toString("utf8");
  }
  if (mode === "--stdin") return readFileSync(0, "utf8");
  if (mode === "--patch-file") {
    if (!argv[1]) fail("--patch-file 缺少文件路径");
    return readFileSync(path.resolve(argv[1]), "utf8");
  }
  fail(`不支持的参数: ${mode}`);
}

function normalizePatch(text) {
  return String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function parsePatch(text) {
  const lines = normalizePatch(text).split("\n");
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  if (lines.shift() !== "*** Begin Patch") fail("补丁缺少 *** Begin Patch");
  if (lines.pop() !== "*** End Patch") fail("补丁缺少 *** End Patch");

  const actions = [];
  let index = 0;
  while (index < lines.length) {
    const header = lines[index++];
    let match = /^\*\*\* (Add|Update|Delete) File: (.+)$/.exec(header);
    if (!match) fail(`无法识别补丁指令: ${header}`);
    const action = { type: match[1].toLowerCase(), file: match[2], moveTo: null, body: [] };
    if (action.type === "update" && /^\*\*\* Move to: (.+)$/.test(lines[index] || "")) {
      action.moveTo = /^\*\*\* Move to: (.+)$/.exec(lines[index++])[1];
    }
    while (index < lines.length && !/^\*\*\* (?:Add|Update|Delete) File: /.test(lines[index])) {
      action.body.push(lines[index++]);
    }
    actions.push(action);
  }
  if (!actions.length) fail("补丁中没有文件操作");
  return actions;
}

function resolveWorkspacePath(root, file) {
  if (!file || path.isAbsolute(file)) fail(`补丁路径必须是工作目录内的相对路径: ${file}`);
  const target = path.resolve(root, file);
  const relative = path.relative(root, target);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    fail(`补丁路径越过工作目录: ${file}`);
  }
  return target;
}

function splitFile(text) {
  const source = String(text);
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const finalNewline = /\r?\n$/.test(source);
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  if (finalNewline) lines.pop();
  return { lines, eol, finalNewline };
}

function linesMatch(actual, expected, mode) {
  if (actual.length !== expected.length) return false;
  for (let index = 0; index < actual.length; index += 1) {
    if (mode === "exact" && actual[index] !== expected[index]) return false;
    if (mode === "trimEnd" && actual[index].trimEnd() !== expected[index].trimEnd()) return false;
    if (mode === "trim" && actual[index].trim() !== expected[index].trim()) return false;
  }
  return true;
}

function findChunk(lines, expected, start, requireEof) {
  if (!expected.length) return requireEof ? lines.length : Math.min(start, lines.length);
  for (const mode of ["exact", "trimEnd", "trim"]) {
    const starts = start > 0 ? [start, 0] : [0];
    for (const searchStart of starts) {
      const last = lines.length - expected.length;
      for (let index = searchStart; index <= last; index += 1) {
        if (requireEof && index + expected.length !== lines.length) continue;
        if (linesMatch(lines.slice(index, index + expected.length), expected, mode)) return index;
      }
    }
  }
  return -1;
}

function parseHunks(body) {
  const hunks = [];
  let index = 0;
  while (index < body.length) {
    if (!body[index].startsWith("@@")) fail(`更新补丁缺少 @@ 分段标记: ${body[index]}`);
    index += 1;
    const hunk = { oldLines: [], newLines: [], requireEof: false };
    while (index < body.length && !body[index].startsWith("@@")) {
      const line = body[index++];
      if (line === "*** End of File") {
        hunk.requireEof = true;
        continue;
      }
      const prefix = line[0];
      const value = line.slice(1);
      if (prefix === " ") {
        hunk.oldLines.push(value);
        hunk.newLines.push(value);
      } else if (prefix === "-") {
        hunk.oldLines.push(value);
      } else if (prefix === "+") {
        hunk.newLines.push(value);
      } else {
        fail(`更新补丁行缺少空格、+ 或 - 前缀: ${line}`);
      }
    }
    hunks.push(hunk);
  }
  return hunks;
}

function applyUpdate(original, action) {
  const file = splitFile(original);
  let lines = file.lines;
  let cursor = 0;
  for (const hunk of parseHunks(action.body)) {
    const position = findChunk(lines, hunk.oldLines, cursor, hunk.requireEof);
    if (position < 0) {
      const preview = hunk.oldLines.slice(0, 4).join("\\n");
      fail(`找不到更新位置 ${action.file}: ${preview}`);
    }
    lines = [
      ...lines.slice(0, position),
      ...hunk.newLines,
      ...lines.slice(position + hunk.oldLines.length),
    ];
    cursor = position + hunk.newLines.length;
  }
  const finalNewline = file.finalNewline || action.body.some((line) => line.startsWith("+"));
  return lines.join(file.eol) + (finalNewline ? file.eol : "");
}

function loadVirtual(virtual, target) {
  if (!virtual.has(target)) {
    virtual.set(target, existsSync(target) ? { exists: true, content: readFileSync(target, "utf8") } : { exists: false, content: "" });
  }
  return virtual.get(target);
}

function planChanges(root, actions) {
  const virtual = new Map();
  const report = [];
  for (const action of actions) {
    const source = resolveWorkspacePath(root, action.file);
    const current = loadVirtual(virtual, source);
    if (action.type === "add") {
      if (current.exists) fail(`新增文件已经存在: ${action.file}`);
      const invalid = action.body.find((line) => !line.startsWith("+"));
      if (invalid !== undefined) fail(`新增文件行缺少 + 前缀: ${invalid}`);
      virtual.set(source, { exists: true, content: `${action.body.map((line) => line.slice(1)).join("\n")}\n` });
      report.push({ code: "A", file: action.file });
      continue;
    }
    if (action.type === "delete") {
      if (!current.exists) fail(`删除文件不存在: ${action.file}`);
      if (action.body.some((line) => line.trim())) fail(`删除文件指令包含意外正文: ${action.file}`);
      virtual.set(source, { exists: false, content: "" });
      report.push({ code: "D", file: action.file });
      continue;
    }
    if (!current.exists) fail(`更新文件不存在: ${action.file}`);
    const updated = action.body.length ? applyUpdate(current.content, action) : current.content;
    if (action.moveTo) {
      const destination = resolveWorkspacePath(root, action.moveTo);
      if (loadVirtual(virtual, destination).exists) fail(`移动目标已经存在: ${action.moveTo}`);
      virtual.set(source, { exists: false, content: "" });
      virtual.set(destination, { exists: true, content: updated });
      report.push({ code: "M", file: `${action.file} -> ${action.moveTo}` });
    } else {
      virtual.set(source, { exists: true, content: updated });
      report.push({ code: "M", file: action.file });
    }
  }
  return { virtual, report };
}

function atomicWrite(target, content) {
  mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.shotfun-patch-${process.pid}-${Date.now()}`;
  writeFileSync(temporary, content, "utf8");
  try {
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

function commitChanges(virtual) {
  for (const [target, state] of virtual) {
    if (state.exists) atomicWrite(target, state.content);
  }
  for (const [target, state] of virtual) {
    if (!state.exists && existsSync(target)) rmSync(target, { force: true });
  }
}

try {
  const root = path.resolve(process.cwd());
  const actions = parsePatch(readPatchInput(process.argv.slice(2)));
  const { virtual, report } = planChanges(root, actions);
  commitChanges(virtual);
  console.log("Success. Updated the following files:");
  for (const item of report) console.log(`${item.code} ${item.file}`);
} catch (error) {
  console.error(`Error: ${error && error.message ? error.message : error}`);
  process.exitCode = 1;
}
