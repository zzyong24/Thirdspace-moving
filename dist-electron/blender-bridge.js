/**
 * ★Blender 无头桥（previz 3D 场景两档画质 · Blender 档）——桌面主进程侧。
 *
 * 渲染端把布局 JSON + 家具 GLTF 清单递进来，这里：
 *  1. 探测本机 Blender（env FANZI_BLENDER_EXE > D:\Blender\blender-*\blender.exe 版本号最大）；
 *  2. 资产出仓：打包后 dist/3d-assets 在 app.asar 内，Blender（外部进程）读不了 asar →
 *     把用到的 .gltf 连同同目录 .bin + textures/ 整目录拷到 userData/previz-blender-assets/（fs 可直读 asar）；
 *  3. 无头跑 scripts/blender_scene_builder.py（成功 stdout 含 BLENDER_SCENE_DONE）；
 *  4. 回 scene.glb（+ eevee.png 质感样张）绝对路径。
 *
 * 默认零触发：只有渲染端显式 invoke 'blender:*' 才干活——不装 Blender 的用户零感知、零回归。
 * 安全：只搬布局/资产路径，绝不流转中转站 key / 登录 token。
 */
import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Blender 构建全程上限 5 分钟（EEVEE 渲染 + GLB 导出正常 <1 分钟；超时=卡死，kill 后如实上报）。
const BUILD_TIMEOUT_MS = 5 * 60 * 1000;
// ★批F:视频档上限 15 分钟(540×960@12fps·24采样,12-15s 段≈144-180 帧,每帧 1-2s+构建 1 分钟,正常 3-7 分钟)。
const VIDEO_TIMEOUT_MS = 15 * 60 * 1000;
// 便携版约定安装根（用户机器实况：D:\Blender\blender-4.5.11-windows-x64\blender.exe）。
const BLENDER_ROOT = 'D:\\Blender';
// 探测结果进程内缓存。★只缓存成功——失败不缓存,用户中途装好 Blender 无需重启 app 即可重试。
let detectCache = null;
/** 跑 `exe --version` 取 stdout 首行（8s 超时；失败回空串,不阻塞探测——exe 存在即算检测到）。 */
function readVersionFirstLine(exe) {
    return new Promise((resolve) => {
        execFile(exe, ['--version'], { timeout: 8_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
            if (err || !stdout)
                return resolve('');
            resolve(String(stdout).split(/\r?\n/)[0].trim());
        });
    });
}
/** 版本号数组降序比较（[4,5,11] vs [4,2,0] → 前者大）。 */
function cmpVerDesc(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const d = (b[i] ?? 0) - (a[i] ?? 0);
        if (d !== 0)
            return d;
    }
    return 0;
}
/** 按序探测:①env FANZI_BLENDER_EXE ②D:\Blender\blender-*\blender.exe(版本号最大) ③都没有→ok:false。 */
async function detectBlender() {
    if (detectCache?.ok)
        return detectCache;
    let exe = '';
    // ① 环境变量显式指定（优先级最高，便于用户装在别处）
    const envExe = (process.env.FANZI_BLENDER_EXE || '').trim();
    if (envExe && existsSync(envExe))
        exe = envExe;
    // ② D:\Blender 下按目录名版本号取最大
    if (!exe) {
        try {
            const entries = await fs.readdir(BLENDER_ROOT, { withFileTypes: true });
            const cands = [];
            for (const ent of entries) {
                if (!ent.isDirectory())
                    continue;
                const m = /^blender-(\d+(?:\.\d+)*)/i.exec(ent.name);
                if (m)
                    cands.push({ dir: path.join(BLENDER_ROOT, ent.name), ver: m[1].split('.').map(Number) });
            }
            cands.sort((a, b) => cmpVerDesc(a.ver, b.ver));
            for (const c of cands) {
                const p = path.join(c.dir, 'blender.exe');
                if (existsSync(p)) {
                    exe = p;
                    break;
                }
            }
        }
        catch { /* D:\Blender 不存在/不可读 → 落到未检测到,如实回 ok:false */ }
    }
    if (!exe)
        return { ok: false };
    const version = await readVersionFirstLine(exe);
    detectCache = version ? { ok: true, exe, version } : { ok: true, exe };
    return detectCache;
}
// ── 资产出仓（asar → userData 可读缓存）──
/** app 资产根:dev=<仓根>/renderer/public(vite 静态根);prod=asar 内 dist(fs 可直读,Blender 外部进程不行——所以要出仓)。 */
function appAssetRoot() {
    return app.isPackaged ? path.join(__dirname, '../dist') : path.join(__dirname, '../renderer/public');
}
/** builder 脚本路径:dev=<仓根>/scripts/;prod=resources/blender/(package.json extraResources 释出,不进 asar)。 */
function builderScriptPath() {
    return app.isPackaged
        ? path.join(process.resourcesPath, 'blender', 'blender_scene_builder.py')
        : path.join(__dirname, '../scripts/blender_scene_builder.py');
}
/** 单文件出仓:readFile→writeFile 搬运(不用 fs.copyFile——Electron 对 asar 的补丁以 readFile 最稳)。已存在跳过。 */
async function copyFileOut(src, dest) {
    if (existsSync(dest))
        return;
    const buf = await fs.readFile(src);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, buf);
}
/** 目录递归出仓（textures/ 用）。已存在的文件跳过——同资产多次构建零重复 IO。 */
async function copyDirOut(srcDir, destDir) {
    const entries = await fs.readdir(srcDir, { withFileTypes: true });
    for (const ent of entries) {
        const s = path.join(srcDir, ent.name);
        const d = path.join(destDir, ent.name);
        if (ent.isDirectory())
            await copyDirOut(s, d);
        else
            await copyFileOut(s, d);
    }
}
/**
 * 把一个家具资产（形如 '3d-assets/props/.../x.gltf'）从 app 资产根拷到缓存目录下同结构。
 * ★gltf 是"裸引用"格式——必须连同同目录 .bin（几何缓冲）与 textures/ 整目录（贴图）一起出仓，
 *   否则 Blender import_scene.gltf 缺件报错/丢贴图。源缺失不抛——builder 对缺资产会灰盒兜底（与 previz 同构降级）。
 */
async function copyAssetOut(rel, srcRoot, cacheRoot) {
    const cleanRel = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.split('/').some((seg) => seg === '..')) {
        throw new Error(`非法资产路径（含 .. 或为空）:${rel}`);
    }
    const src = path.join(srcRoot, cleanRel);
    const dest = path.join(cacheRoot, cleanRel);
    if (!existsSync(src)) {
        console.warn(`[blender桥] 资产不存在,跳过(builder 将灰盒兜底):${src}`);
        return;
    }
    await copyFileOut(src, dest);
    if (/\.gltf$/i.test(cleanRel)) {
        const srcDir = path.dirname(src);
        const destDir = path.dirname(dest);
        const entries = await fs.readdir(srcDir, { withFileTypes: true });
        for (const ent of entries) {
            if (ent.isFile() && /\.bin$/i.test(ent.name)) {
                await copyFileOut(path.join(srcDir, ent.name), path.join(destDir, ent.name));
            }
            else if (ent.isDirectory() && ent.name.toLowerCase() === 'textures') {
                await copyDirOut(path.join(srcDir, ent.name), path.join(destDir, ent.name));
            }
        }
    }
}
// ── 无头跑 Blender ──
/** spawn + 收 stdout/stderr（各只留尾 256KB 防长日志撑内存）+ 超时 kill。
 *  ★批G①(2026-07-05):可选 onLine——按行(\n)拆 stdout 回调,跨 chunk 半行用 pending 缓冲住等下一段拼齐。
 *  只完整行才回调(防中途截半破坏 py 侧 'AFPROGRESS 12/144' 一行契约);现有 stdout 累积逻辑不变。 */
function runBlender(exe, args, timeoutMs, onLine) {
    return new Promise((resolve) => {
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        let done = false;
        // ★半行缓冲:上一 chunk 尾部无 \n 的残余留下次拼(跨 chunk 断行不丢/不误拆)
        let pending = '';
        const cap = (acc, add) => (acc + add).slice(-262_144);
        const child = spawn(exe, args, { windowsHide: true });
        const timer = setTimeout(() => {
            timedOut = true;
            try {
                child.kill();
            }
            catch { /* 已退出则忽略 */ }
        }, timeoutMs);
        const finish = (code) => {
            if (done)
                return;
            done = true;
            clearTimeout(timer);
            resolve({ code, stdout, stderr, timedOut });
        };
        child.stdout?.on('data', (d) => {
            const s = String(d);
            stdout = cap(stdout, s);
            if (onLine) {
                // 拼上上次半行残,按 \n 切;末尾若无 \n=最后一段是半行,压回 pending 等下次
                pending += s;
                const parts = pending.split(/\r?\n/);
                pending = parts.pop() ?? '';
                for (const line of parts) {
                    if (!line)
                        continue; // 空行跳过
                    try {
                        onLine(line);
                    }
                    catch { /* 用户回调抛错不炸 handler */ }
                }
            }
        });
        child.stderr?.on('data', (d) => { stderr = cap(stderr, String(d)); });
        child.on('error', (e) => { stderr = cap(stderr, `\n[spawn 失败] ${e.message}`); finish(-1); });
        child.on('close', (code) => finish(code));
    });
}
// ── IPC 注册（main.ts registerIpcHandlers 里调一次）──
export function registerBlenderBridge(ipcMain) {
    // 探测:{ ok, exe?, version? }。结果缓存进程内（只缓存成功）。
    ipcMain.handle('blender:detect', async () => {
        try {
            return await detectBlender();
        }
        catch (e) {
            console.warn('[blender桥] 探测异常:', e?.message || e);
            return { ok: false };
        }
    });
    // 构建:布局 JSON + 家具清单 → scene.glb(+eevee.png)。
    //   ★批G①(2026-07-05):videoOut 时挂 onLine 解析 py 的 AFPROGRESS 行 → e.sender.send('blender:build-progress', frac)
    //     (frac 0..1;节流 <2% 增量不推;窗口销毁 send 抛错 try/catch 吞掉不炸 handler)。
    ipcMain.handle('blender:buildScene', async (e, args) => {
        try {
            // a) 先探测——没有 Blender 就如实报,不猜 PATH、不静默降级
            const det = await detectBlender();
            if (!det.ok || !det.exe) {
                return { ok: false, error: '未检测到 Blender(装到 D:\\Blender 或设 FANZI_BLENDER_EXE)' };
            }
            if (!args || typeof args.layoutJson !== 'string' || !args.layoutJson.trim()) {
                return { ok: false, error: 'layoutJson 为空——需要 previz 布局 JSON 字符串' };
            }
            // 输出目录名只许纯目录名（防路径穿越;非法字符替换为 _）
            const outName = String(args.outDirName || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\.\./g, '_').trim();
            if (!outName)
                return { ok: false, error: 'outDirName 为空或非法(需为纯目录名)' };
            // b) 资产出仓:asar 内 Blender 读不了 → 拷到 userData 缓存(同结构;.gltf 连带 .bin + textures/;已存在跳过)
            const cacheRoot = path.join(app.getPath('userData'), 'previz-blender-assets');
            await fs.mkdir(cacheRoot, { recursive: true });
            const srcRoot = appAssetRoot();
            for (const rel of Array.isArray(args.furnFiles) ? args.furnFiles : []) {
                await copyAssetOut(rel, srcRoot, cacheRoot);
            }
            // ★W6·线1:withActors=true 时,把 actorFiles(白模 GLB/.gltf)按同款契约拷出,py 侧从布局 JSON actors[].glb 读同名相对路径
            if (args.withActors && Array.isArray(args.actorFiles)) {
                for (const rel of args.actorFiles) {
                    await copyAssetOut(rel, srcRoot, cacheRoot);
                }
            }
            // c) builder 脚本(prod 由 extraResources 释出到 resources/blender/,不进 asar → Blender 可直读)
            const builderPath = builderScriptPath();
            if (!existsSync(builderPath)) {
                return { ok: false, error: `构建脚本不存在:${builderPath}(打包配置 extraResources 可能缺 blender/ 项)` };
            }
            // d) 布局落临时文件 + 输出目录
            const layoutPath = path.join(cacheRoot, `_layout_${Date.now()}.json`);
            await fs.writeFile(layoutPath, args.layoutJson, 'utf-8');
            const outDir = path.join(cacheRoot, 'out', outName);
            await fs.mkdir(outDir, { recursive: true });
            // e) 无头跑(5 分钟超时 kill;成功判据=退出码 0 且 stdout 含 BLENDER_SCENE_DONE)
            //   ★A-3c:blendOut → --save-blend 让 builder 顺带存 scene.blend;失败在 builder 内独立捕获、不影响 GLB/PNG。
            const spawnArgs = [
                '--background', '--python', builderPath, '--',
                '--layout', layoutPath, '--assets', cacheRoot, '--out', outDir,
            ]
                .concat(args.skipRender ? ['--skip-render'] : [])
                .concat(args.blendOut ? ['--save-blend'] : [])
                .concat(args.withActors ? ['--with-actors'] : []) // ★W6·线1:导入演员白模保留 armature
                .concat(args.videoOut ? ['--video'] : []); // ★批F:质感视频档(K 帧+FFMPEG 直出 mp4)
            const timeoutMs = args.videoOut ? VIDEO_TIMEOUT_MS : BUILD_TIMEOUT_MS;
            // ★批G①(2026-07-05):videoOut=true 时才挂 onLine——静帧构建无「逐帧进度」语义,无谓开销。
            //   节流阈值 0.02(2%):~144 帧的段最多推 50 次,足够 25/50/75% 三档 toast 需要,主进程 IPC 不刷屏。
            //   send 抛错(窗口关了 sender 可能已销毁)try/catch 兜住,不能让 IPC 崩了炸整个 handler。
            let lastFrac = -1;
            const onLine = args.videoOut ? (line) => {
                const m = /^AFPROGRESS\s+(\d+)\/(\d+)/.exec(line);
                if (!m)
                    return;
                const cur = Number(m[1]);
                const total = Number(m[2]);
                if (!(total > 0))
                    return; // 防除零
                const frac = Math.max(0, Math.min(1, cur / total));
                if (frac - lastFrac < 0.02)
                    return; // 节流:<2% 增量不推
                lastFrac = frac;
                try {
                    e.sender.send('blender:build-progress', frac);
                }
                catch { /* 窗口已关或 sender 销毁,忽略 */ }
            } : undefined;
            const r = await runBlender(det.exe, spawnArgs, timeoutMs, onLine);
            if (r.timedOut) {
                return { ok: false, error: args.videoOut ? 'Blender 视频渲染超过 15 分钟已终止——段过长或每帧过重,可降 fps/分辨率再试' : 'Blender 构建超过 5 分钟已终止——布局过大或渲染卡死,可试 skipRender 只出 GLB' };
            }
            if (r.code !== 0 || !r.stdout.includes('BLENDER_SCENE_DONE')) {
                const tail = (r.stderr.trim() || r.stdout.trim()).slice(-300);
                return { ok: false, error: `Blender 构建失败(退出码 ${r.code},stdout ${r.stdout.includes('BLENDER_SCENE_DONE') ? '含' : '无'} DONE 标记)${tail ? ':…' + tail : ''}` };
            }
            // ★批F:视频档以 BLENDER_VIDEO_DONE <路径> 哨兵拿实际 mp4 路径(builder 内 glob 兜底过版本行为差异);
            //   videoOut=true 但哨兵缺失=如实失败(视频是本次的主产物,不静默降级成"只有 GLB")。
            let videoPath;
            if (args.videoOut) {
                const m = /BLENDER_VIDEO_DONE (.+)/.exec(r.stdout);
                const p = m?.[1]?.trim();
                if (p && existsSync(p))
                    videoPath = p;
                else
                    return { ok: false, error: `Blender 报告完成但视频产物缺失(stdout ${m ? '有' : '无'} VIDEO_DONE 哨兵)——查 stderr:${r.stderr.trim().slice(-200)}` };
            }
            // f) 校验产物(报告完成≠文件在——以磁盘为准)
            const glbPath = path.join(outDir, 'scene.glb');
            if (!existsSync(glbPath)) {
                return { ok: false, error: `Blender 报告完成但 scene.glb 不存在(输出目录:${outDir})` };
            }
            try {
                await fs.unlink(layoutPath);
            }
            catch { /* 清临时布局失败不影响结果(失败路径故意保留现场便于排查) */ }
            const pngPath = path.join(outDir, 'eevee.png');
            // ★A-3c:.blend 存否是可选(builder 内独立捕获,scene.glb 已是硬产物);按磁盘为准回给渲染端。
            const blendPath = path.join(outDir, 'scene.blend');
            const hasPng = existsSync(pngPath);
            const hasBlend = args.blendOut === true && existsSync(blendPath);
            return {
                ok: true,
                glbPath,
                ...(hasPng ? { pngPath } : {}),
                ...(hasBlend ? { blendPath } : {}),
                ...(videoPath ? { videoPath } : {}), // ★批F:质感视频档 mp4
            };
        }
        catch (e) {
            return { ok: false, error: `Blender 桥异常:${e?.message || String(e)}` };
        }
    });
}
