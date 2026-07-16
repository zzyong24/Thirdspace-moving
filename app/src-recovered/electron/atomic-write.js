/**
 * atomic-write —— 从 main.ts 抽出的原子写盘小工具(P0-D2 · 2026-07-05·盲点审查报告)。
 *
 * 拆出的唯一目的:让 vitest 能真起临时目录 + 真调 fs.open/writeFile/sync/close/rename,
 * 断言:①正常路径下 tmp→rename 到 dest 且 dest 内容正确;②sync() 被调用(通过 spy)。
 *
 * 修法说明(与旧版行为差别):
 *   旧:fs.writeFile(tmp, data) + fs.rename(tmp, p) —— 只交 OS 缓冲,断电时 rename 后可能 0 字节
 *   新:fs.open(tmp,'w') → writeFile → sync(强制 flush) → close → rename
 *   env FANZI_NO_FSYNC='1'|'true' → 只跳过 sync(其它路径不变);默认开。
 */
import fs from "node:fs/promises";
import path from "node:path";
const writeQueues = new Map();
/** 是否启用 fsync(默认开;FANZI_NO_FSYNC='1'|'true' 关)。运行时求值——测试可动态设 env。 */
export function fsyncEnabled() {
  return (
    process.env.FANZI_NO_FSYNC !== "1" && process.env.FANZI_NO_FSYNC !== "true"
  );
}
/**
 * 通用原子写盘(带 fsync)。data 可为 string(默认 utf-8)或 Buffer(二进制)。
 * 步骤:mkdir 父目录 → open(tmp,'w') → writeFile → 若 fsyncEnabled 则 sync() → close → rename(tmp, dest)。
 * sync 抛错(极端 FS 不支持)时静默兜底,继续走 close+rename 老路(不劣化 = 与旧版兜底一致)。
 */
export function atomicWriteWithFsync(destPath, data, encoding) {
  const key = path.resolve(destPath).toLowerCase();
  const previous = writeQueues.get(key) ?? Promise.resolve();
  const current = previous
    .catch(() => {})
    .then(() => performAtomicWrite(destPath, data, encoding));
  writeQueues.set(key, current);
  return current.finally(() => {
    if (writeQueues.get(key) === current) writeQueues.delete(key);
  });
}
async function performAtomicWrite(destPath, data, encoding) {
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  const tmp = `${destPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  const fh = await fs.open(tmp, "w");
  try {
    if (typeof data === "string") {
      await fh.writeFile(data, encoding ?? "utf-8");
    } else {
      await fh.writeFile(data);
    }
    if (fsyncEnabled()) {
      try {
        await fh.sync();
      } catch {
        /* 极端 FS/驱动不支持 sync → 走 close+rename 老路(不劣化) */
      }
    }
  } finally {
    await fh.close();
  }
  try {
    await fs.rename(tmp, destPath);
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}
