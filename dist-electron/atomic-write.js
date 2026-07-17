import fs from 'node:fs/promises';
import path from 'node:path';
const writeQueues = new Map();
export function fsyncEnabled() {
    return process.env.FANZI_NO_FSYNC !== '1' && process.env.FANZI_NO_FSYNC !== 'true';
}
export function atomicWriteWithFsync(destPath, data, encoding) {
    const key = path.resolve(destPath).toLowerCase();
    const previous = writeQueues.get(key) ?? Promise.resolve();
    const current = previous
        .catch(() => undefined)
        .then(() => performAtomicWrite(destPath, data, encoding));
    writeQueues.set(key, current);
    return current.finally(() => {
        if (writeQueues.get(key) === current)
            writeQueues.delete(key);
    });
}
async function performAtomicWrite(destPath, data, encoding) {
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    const tmp = `${destPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    const handle = await fs.open(tmp, 'w');
    try {
        if (typeof data === 'string')
            await handle.writeFile(data, encoding ?? 'utf-8');
        else
            await handle.writeFile(data);
        if (fsyncEnabled()) {
            try {
                await handle.sync();
            }
            catch {
                // Some virtual/network filesystems do not support fsync. Close + rename remains the fallback.
            }
        }
    }
    finally {
        await handle.close();
    }
    try {
        await fs.rename(tmp, destPath);
    }
    finally {
        await fs.rm(tmp, { force: true }).catch(() => undefined);
    }
}
//# sourceMappingURL=atomic-write.js.map