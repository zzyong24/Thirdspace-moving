const fs = require("node:fs");
const path = require("node:path");

const VIDEO_EXT = /\.(mp4|mov|webm|mkv|avi|m4v|mpeg|mpg|ts|mts|m2ts)$/i;
const MIME_EXT = Object.freeze({
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/bmp": ".bmp",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "application/pdf": ".pdf",
  "text/markdown": ".md",
  "text/plain": ".txt",
});

function safeLeafName(rawName, mime, index = 0) {
  let name = path.basename(String(rawName || "")).replace(/[\u0000-\u001f<>:"/\\|?*]/g, "_").replace(/[. ]+$/g, "").trim();
  const fallbackExt = MIME_EXT[String(mime || "").toLowerCase()] || "";
  if (!name || name === "." || name === "..") name = `粘贴附件-${Date.now()}-${index + 1}${fallbackExt}`;
  else if (!path.extname(name) && fallbackExt) name += fallbackExt;
  return name.slice(0, 180);
}

function uniqueDestination(root, sub, originalName) {
  const ext = path.extname(originalName);
  const stem = path.basename(originalName, ext) || "附件";
  let name = originalName;
  let destRel = path.join(sub, name);
  let dest = path.join(root, destRel);
  let n = 1;
  while (fs.existsSync(dest)) {
    name = `${stem}-${n++}${ext}`;
    destRel = path.join(sub, name);
    dest = path.join(root, destRel);
  }
  return { name, destRel, dest };
}

function copyDirectoryRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirectoryRecursive(from, to);
    else if (entry.isFile()) fs.copyFileSync(from, to);
    // 符号链接和其它特殊文件不跟随，避免整夹导入越界或递归环。
  }
}

function importPathIntoWorkspace(root, sourcePath) {
  const src = path.resolve(String(sourcePath || ""));
  const st = fs.statSync(src);
  const base = path.basename(src);
  if (st.isDirectory()) {
    const target = uniqueDestination(root, "上传", safeLeafName(base));
    const srcPrefix = src.endsWith(path.sep) ? src : src + path.sep;
    const destResolved = path.resolve(target.dest);
    if (destResolved === src || destResolved.startsWith(srcPrefix)) throw new Error("不能把文件夹导入到它自己内部，请选择其中的素材文件或其它文件夹");
    try { copyDirectoryRecursive(src, target.dest); }
    catch (error) { try { fs.rmSync(target.dest, { recursive: true, force: true }); } catch {} throw error; }
    return { rel: target.destRel.replace(/\\/g, "/"), name: target.name, kind: "folder" };
  }
  if (!st.isFile()) throw new Error("只支持普通文件或文件夹");
  const safeName = safeLeafName(base);
  const target = uniqueDestination(root, VIDEO_EXT.test(safeName) ? "源片" : "上传", safeName);
  fs.mkdirSync(path.dirname(target.dest), { recursive: true });
  fs.copyFileSync(src, target.dest);
  return { rel: target.destRel.replace(/\\/g, "/"), name: target.name, kind: "file" };
}

function asBuffer(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  throw new Error("剪贴板附件内容无法读取");
}

function importClipboardFileIntoWorkspace(root, item, index = 0) {
  const mime = String(item && item.type || "").toLowerCase();
  const name = safeLeafName(item && item.name, mime, index);
  const data = asBuffer(item && item.data);
  if (!data.length) throw new Error("剪贴板附件是空文件");
  const target = uniqueDestination(root, VIDEO_EXT.test(name) || mime.startsWith("video/") ? "源片" : "上传", name);
  fs.mkdirSync(path.dirname(target.dest), { recursive: true });
  fs.writeFileSync(target.dest, data);
  return { rel: target.destRel.replace(/\\/g, "/"), name: target.name, kind: "file" };
}

module.exports = {
  VIDEO_EXT,
  importClipboardFileIntoWorkspace,
  importPathIntoWorkspace,
  safeLeafName,
};
