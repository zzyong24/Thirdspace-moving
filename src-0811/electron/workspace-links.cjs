const path = require("node:path");

function decodePath(value) {
  const raw = String(value || "").trim();
  try { return decodeURI(raw); } catch { return raw; }
}

function splitFileLocation(value) {
  let file = String(value || "");
  let line = null;
  let column = null;
  const hashMatch = /#L(\d+)(?:C(\d+))?$/i.exec(file);
  const colonMatch = hashMatch ? null : /:(\d+)(?::(\d+))?$/.exec(file);
  const match = hashMatch || colonMatch;
  if (match) {
    file = file.slice(0, match.index);
    line = Math.max(1, Number(match[1]) || 1);
    column = match[2] ? Math.max(1, Number(match[2]) || 1) : null;
  }
  return { file, line, column };
}

function withLocation(result, location) {
  if (!result?.ok || !location.line) return result;
  return { ...result, line: location.line, ...(location.column ? { column: location.column } : {}) };
}

// Markdown 会把 Windows 的 C:/... 规范化成 /C:/...；仅当绝对路径确实位于当前项目内时才转相对路径。
function resolveWorkspaceLink(root, input) {
  const location = splitFileLocation(decodePath(input));
  let raw = location.file.replace(/^file:\/\/+?/i, "");
  const winAbsolute = /^\/?[a-zA-Z]:[\\/]/.test(raw);
  if (winAbsolute) {
    raw = raw.replace(/^\/(?=[a-zA-Z]:[\\/])/, "").replace(/\//g, "\\");
    const base = path.win32.resolve(String(root || ""));
    const target = path.win32.resolve(raw);
    const rel = path.win32.relative(base, target);
    if (!rel || rel === ".") return { ok: false, message: "这个链接指向项目目录，不是可预览文件" };
    if (rel === ".." || rel.startsWith("..\\") || path.win32.isAbsolute(rel)) return { ok: false, message: "这个文件不在当前项目内，无法从右栏打开" };
    return withLocation({ ok: true, rel: rel.replace(/\\/g, "/") }, location);
  }

  if (raw.startsWith("/") && String(root || "").startsWith("/")) {
    const base = path.posix.resolve(String(root));
    const target = path.posix.resolve(raw);
    const rel = path.posix.relative(base, target);
    if (!rel || rel === ".") return { ok: false, message: "这个链接指向项目目录，不是可预览文件" };
    if (rel === ".." || rel.startsWith("../") || path.posix.isAbsolute(rel)) return { ok: false, message: "这个文件不在当前项目内，无法从右栏打开" };
    return withLocation({ ok: true, rel }, location);
  }

  const rel = raw.replace(/^\.\//, "").replace(/\\/g, "/");
  if (!rel || rel.startsWith("/") || rel === ".." || rel.startsWith("../") || rel.includes("/../")) return { ok: false, message: "文件路径无效" };
  return withLocation({ ok: true, rel }, location);
}

module.exports = { resolveWorkspaceLink };
