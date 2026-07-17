// extract-last-frame —— 尾帧续接:ffmpeg 取本地视频的"最后一帧 PNG"。
//
// 【为什么独立】main.ts 的 processMedia 依赖 electron app + confineToAllowedRoots(async, 依赖 fs realpath),
//   直接扩它没法单测。参数构造 + 围栏调用契约本身是纯逻辑,拆出来配 vitest。
//
// 【策略】负偏移 -sseof 取"尾附近"帧而非"精确最后一帧":某些封装(尤其模型生成的 mp4)最后一帧偶发黑/编码残缺,
//   sseof -0.3 稳定退到最后半秒内的有效帧;-update 1 -frames:v 1 -q:v 2 只出 1 张高质量 PNG。
//
// 【安全】拒绝越界路径必须发生在 spawn ffmpeg 之前——ffmpeg 一旦跑起来就意味着读盘。assertConfinedInput 是主
//   handler 与本处的公共契约:接受一个"围栏判定 async 函数"(main.ts 传主进程 confineToAllowedRoots),
//   放行=返回;拒绝=抛可读中文错。这样测试可注入假 guard 覆盖行为,主进程侧零改动。
/** 尾帧提取 ffmpeg 参数构造(纯函数)。sseof 默认 -0.3 秒:退到最后 300ms 内取一帧,避坑某些封装的黑尾帧。 */
export function buildExtractLastFrameArgs(inputPath, outputPath, opts) {
    // sseof 必须为负(向文件末尾偏移);正数或 0 都改回默认 -0.3。传值不合法(NaN/undefined)也回默认。
    const raw = opts?.sseofSeconds;
    const sseof = typeof raw === 'number' && Number.isFinite(raw) && raw < 0 ? raw : -0.3;
    return [
        '-y',
        '-sseof', String(sseof),
        '-i', inputPath,
        '-update', '1', // 单帧输出模式(覆盖同名文件,不做序列)
        '-frames:v', '1', // 只出 1 帧
        '-q:v', '2', // PNG 质量(1-31 越小越好,PNG 实际影响有限,保底高质量)
        outputPath,
    ];
}
/** 围栏契约:主 handler 传主进程的 confineToAllowedRoots,测试可注入假 guard。拒绝 → 抛可读中文错。 */
export async function assertConfinedInput(absPath, guard) {
    if (typeof absPath !== 'string' || !absPath.trim()) {
        throw new Error('尾帧提取:缺少视频路径');
    }
    const ok = await guard(absPath);
    if (!ok) {
        // 不回显完整路径避免日志泄漏,只留可辨识片段(basename)。
        const safeHint = absPath.split(/[\\/]/).pop() || '<path>';
        throw new Error(`尾帧提取:视频路径不在允许根内(拒读:${safeHint})`);
    }
    return absPath;
}
