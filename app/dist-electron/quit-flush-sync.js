/**
 * quit-flush-sync —— 从 main.ts 抽出的 sync 版兜底工具(P0-R2B-D3 · 2026-07-05·线1)。
 *
 * 拆出的唯一目的:让 vitest 能真起临时目录 + 真调 fs.writeFileSync/renameSync 打行为钉,
 * 避免 vitest import main.ts 触发 electron 顶层 import 炸(与 atomic-write.ts /
 * security-guards.ts / download-file.ts 抽法完全同款)。
 *
 * 使命:渲染进程被 Electron 关窗流程 kill 前(通常 100ms 内)完成"最后一份快照"落盘。
 *   sendSync 必须同步返回,不能 await——用 node fs 同步 API:mkdirSync → writeFileSync(tmp) → renameSync(tmp→dst)。
 *
 * 与 async 路径(atomicWriteWithFsync/confineToAllowedRoots)的差别:
 *   ① sync 不做 fsync(sync 侧 <100ms 硬上限,不能被 fsync 拖到主线程 UI 假死);
 *      接受"断电时 rename 后 0 字节"的 P0-D2 已知窗口——与 FANZI_NO_FSYNC=1 一致的降级,但更狭窄(仅退出前那 1 次)。
 *   ② sync 版围栏只查 fixed + consented,async 版还查 recent-projects.json + realpath 复核 symlink;
 *      sendSync 100ms 内起飞的关窗现场,读盘再 JSON.parse 会把 sync 硬上限吃穿。
 *   ③ 合法根内的 junction/symlink 逃逸=需要双向 realpath,sync 侧接受这个边界(合法根本来就是可信路径)。
 */
import fs from 'node:fs';
import path from 'node:path';
/**
 * sync 版原子写:mkdirSync 父目录 → writeFileSync(tmp) → renameSync(tmp→dst)。
 * data 会 JSON.stringify(indent=2, utf-8) —— 与 writeJsonAtomic 主用途(auto-pipeline.json)口径一致。
 * 不 fsync;调用点保证只在退出前那一次触发。
 */
export function writeJsonAtomicSync(destPath, data) {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    const tmp = `${destPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    try {
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
        fs.renameSync(tmp, destPath);
    }
    finally {
        try {
            fs.rmSync(tmp, { force: true });
        }
        catch { }
    }
}
/**
 * sync 版路径归一(与 main.ts 里 normForCompare 逻辑同款,内部化到本模块以便测试)。
 * Windows 大小写不敏感 + 统一分隔符 + 末尾去分隔符。
 */
export function normForCompareSync(p) {
    return path.resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}
/**
 * sync 版围栏(纯函数):把候选允许根集合传进来(由 main.ts 侧组装:fixedAllowedRoots + consentedFsRoots 内存集)。
 * 抽成纯函数便于 vitest 直接下手:build 一个 tmpdir → 传给 allowedRoots → 断言 within/outside。
 *
 * 判定规则(与 main.ts 里 confineToAllowedRoots 的同步子集一致):
 *   ① absPath 非字符串/空串 → 拒;
 *   ② path.resolve 失败 → 拒;
 *   ③ 归一后 target === root 或落在 root 子树内(path.relative 不以 .. 开头也不是绝对路径)→ 放行;
 *   ④ 都不命中 → 拒。
 */
export function confineToAllowedRootsSync(absPath, allowedRoots) {
    if (typeof absPath !== 'string' || !absPath.trim())
        return false;
    let resolved;
    try {
        resolved = path.resolve(absPath);
    }
    catch {
        return false;
    }
    const t = normForCompareSync(resolved);
    for (const raw of allowedRoots) {
        if (typeof raw !== 'string' || !raw)
            continue;
        const root = normForCompareSync(raw);
        if (!root)
            continue;
        if (t === root)
            return true;
        const rel = path.relative(root, t);
        if (rel && !rel.startsWith('..') && !path.isAbsolute(rel))
            return true;
    }
    return false;
}
export function createWillQuitFlushMachine() {
    let requested = false;
    let quitted = false;
    return {
        onWillQuit() {
            if (requested)
                return { intercept: false, sendFlush: false };
            requested = true;
            return { intercept: true, sendFlush: true };
        },
        onAck() {
            if (!requested || quitted)
                return { shouldQuitNow: false };
            quitted = true;
            return { shouldQuitNow: true };
        },
        onTimeout() {
            if (!requested || quitted)
                return { shouldQuitNow: false };
            quitted = true;
            return { shouldQuitNow: true };
        },
        // 便于测试探查内部
        _state() { return { requested, quitted }; },
    };
}
