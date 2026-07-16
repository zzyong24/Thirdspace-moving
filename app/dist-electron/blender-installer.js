/**
 * ★Blender 便携版一键下载器(A-3a)——桌面主进程侧。
 *
 * 用户在「设置 → 引擎」小节点「安装 Blender」按钮 → 本模块从 TUNA 镜像下载 Blender 4.5 LTS
 * windows x64 zip 到临时目录 → Windows 自带 tar.exe(bsdtar,认 zip)解压到 D:\Blender\ → 返回
 * 便携版根路径(与 blender-bridge.ts 探测口径同源)。GNU tar 不认 zip 的老坑由 bsdtar 绕开。
 *
 * 【为什么独立模块】跟 mux-audio / extract-last-frame 同款范式:URL/落盘路径/失败清理三段是
 * 纯逻辑,拆出来配 vitest 直接钉;主进程 handler 只做真下载与真解压 spawn。
 *
 * 【安全】只落 D:\Blender\(用户机器约定 · 不落 C 盘)、只临时用 os.tmpdir() 存下载 zip、
 * 只 spawn tar.exe。任何失败清理"半截目录"(下载临时文件 + 未完成的解压目标)——绝不留半截让
 * blender-bridge 探测误判"已装但坏"。
 */
import path from 'node:path';
/** 期望的 Blender 便携版根目录("D:\\Blender")——与 blender-bridge.ts BLENDER_ROOT 同源。 */
export const BLENDER_ROOT = 'D:\\Blender';
/**
 * TUNA 镜像的 Blender 4.5.11 LTS windows x64 zip 直链。
 * 依据:2026-07-03 progress.md 「TUNA 镜像下 Blender 4.5.11 LTS 便携版 381MB」;
 * TUNA 目录结构:mirrors.tuna.tsinghua.edu.cn/blender/release/Blender<主.次>/blender-<全版>-windows-x64.zip
 */
export const BLENDER_TUNA_URL = 'https://mirrors.tuna.tsinghua.edu.cn/blender/release/Blender4.5/blender-4.5.11-windows-x64.zip';
/** 解压后期望产生的便携版子目录名(zip 内一级目录=blender-4.5.11-windows-x64/blender.exe)。 */
export const BLENDER_EXTRACTED_DIRNAME = 'blender-4.5.11-windows-x64';
/**
 * 组装本次下载的 URL——默认走 TUNA 镜像;测试可注入 override(如替换成 mock URL)。
 * 纯函数,便于单测钉 URL 组合规则不漂移(TUNA 目录路径改了要马上被测试翻红)。
 */
export function buildBlenderDownloadUrl(override) {
    const u = (override ?? BLENDER_TUNA_URL).trim();
    if (!/^https?:\/\//i.test(u))
        throw new Error(`Blender 下载 URL 不合法(必须 http/https):${u}`);
    return u;
}
/** 组装临时 zip 落盘路径(<tmpDir>/fanzi-blender-download/blender-4.5.11-windows-x64.zip)。 */
export function buildBlenderTempZipPath(tmpDir) {
    if (!tmpDir || typeof tmpDir !== 'string')
        throw new Error('tmpDir 必填');
    return path.win32.join(tmpDir, 'fanzi-blender-download', `${BLENDER_EXTRACTED_DIRNAME}.zip`);
}
/** 组装解压根路径(=D:\Blender\,tar.exe -C 用)。 */
export function buildBlenderExtractRoot() {
    return BLENDER_ROOT;
}
/**
 * 解压后 blender.exe 的绝对路径(D:\Blender\blender-4.5.11-windows-x64\blender.exe)。
 * blender-bridge.ts 探测按 D:\Blender\blender-*\blender.exe 版本号最大匹配,一装即被发现。
 */
export function buildBlenderInstalledExePath() {
    return path.win32.join(BLENDER_ROOT, BLENDER_EXTRACTED_DIRNAME, 'blender.exe');
}
/**
 * 失败清理清单——「下载中失败」清临时 zip 目录;「解压中失败」多清一份未完成的
 * D:\Blender\blender-4.5.11-windows-x64\(半截目录会被 blender-bridge 探测误判"已装",
 * 版本号 --version 又跑不动 → ok:true 但用不了)。
 *
 * 单测钉这个清单,防日后加环节忘了清哪一个而回滚成"装了半截"。
 */
export function buildFailureCleanupTargets(tmpDir, phase) {
    const targets = [];
    // 临时 zip 目录:任一失败阶段都清(下载完成后再清也无害,extract 失败尤其要清)
    const zipDir = path.win32.dirname(buildBlenderTempZipPath(tmpDir));
    targets.push(zipDir);
    // 解压中失败 → 多清半截解压目录,防 blender-bridge 探测把它当"已装"
    if (phase === 'extract') {
        targets.push(path.win32.join(BLENDER_ROOT, BLENDER_EXTRACTED_DIRNAME));
    }
    return targets;
}
/**
 * 校验:D:\Blender\ 下是否已存在同版本目录且含 blender.exe——已存在则跳过重复下载,直接回该路径。
 * 纯函数,签名收 existsSync 便于测试用 mock。
 */
export function checkAlreadyInstalled(existsSync) {
    const exe = buildBlenderInstalledExePath();
    return existsSync(exe) ? { installed: true, exe } : { installed: false };
}
