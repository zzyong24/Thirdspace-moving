/**
 * ★MoMask 动作生成桥(previz 文字→动作→retarget→GLB·2026-07-05)——桌面主进程侧。
 *
 * 渲染端喂来英文动作描述,这里:
 *  1. 探测本机 MoMask 环境(env FANZI_MOMASK_DIR > D:\ClaudeConfig\tools\momask;
 *     必须同时命中 venv\Scripts\python.exe + momask-codes/gen_t2m.py + 三份权重,任缺一如实回 ok:false;
 *     成功缓存进程内,失败不缓存——用户中途装好无需重启);
 *  2. runMotionGen(promptEn, outDirName):在 momask-codes/ 里跑 python gen_t2m.py --gpu_id 0 --ext <outDirName>
 *     --text_prompt "<promptEn>" --motion_length 0(让 length_estimator 决定长度);
 *     产物落 momask-codes/generation/<outDirName>/animations/0/sample0_repeat0_len*_ik.bvh(HumanML3D 20fps 22 关节);
 *     120s 超时 kill;成功回 { ok:true, bvhPath }。
 *
 * 默认零触发:只有渲染端显式 invoke 'motion:*' 才干活——没装 MoMask 的用户零感知、零回归。
 * 安全:只搬英文动作句 + 产物绝对路径,绝不流转中转站 key / 登录 token。
 * 与 blender-bridge 姿势一致(探测缓存/产物校验/退出码判据/尾 256KB 日志)。
 */
import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// MoMask 生成上限:热启后单段实测 10s 左右,冷启需加载权重可到 40s。给到 180s 兜底
// (VRAM 3.5GB 显卡热启后重复调用也不该超过 20s,超过=卡死,kill 后如实上报)。
const GEN_TIMEOUT_MS = 3 * 60 * 1000;
// 默认约定安装根(与 CLAUDE.md 记忆一致:D:\ClaudeConfig\tools\momask\)
const DEFAULT_MOMASK_ROOT = 'D:\\ClaudeConfig\\tools\\momask';
// 探测结果进程内缓存。★只缓存成功——失败不缓存,便于用户装好后即时重试
let detectCache = null;
/**
 * 探测本机 MoMask 环境:必须命中 venv python + gen_t2m.py + 三份权重(t2m/rvq/length_estimator),缺一如实回 ok:false + 人话 error。
 * 步骤:
 *   ① env FANZI_MOMASK_DIR 优先,缺省=D:\ClaudeConfig\tools\momask
 *   ② 该目录里的 venv\Scripts\python.exe 存在
 *   ③ momask-codes/gen_t2m.py 存在
 *   ④ momask-codes/checkpoints/t2m/{t2m_nlayer8_nhead6_ld384_ff1024_cdp0.1_rvq6ns,tres_nlayer8_ld384_ff1024_rvq6ns_cdp0.2_sw,length_estimator,rvq_nq6_dc512_nc512_noshare_qdp0.2}
 *      四份权重目录都在
 */
async function detectMomask() {
    if (detectCache?.ok)
        return detectCache;
    const momaskDir = (process.env.FANZI_MOMASK_DIR || '').trim() || DEFAULT_MOMASK_ROOT;
    if (!existsSync(momaskDir)) {
        return { ok: false, error: `MoMask 根目录不存在:${momaskDir}(设 FANZI_MOMASK_DIR 或装到 D:\\ClaudeConfig\\tools\\momask\\)` };
    }
    const python = path.join(momaskDir, 'venv', 'Scripts', 'python.exe');
    if (!existsSync(python)) {
        return { ok: false, error: `MoMask venv python 缺失:${python}(请按 CLAUDE.md 记忆·D:\\ClaudeConfig\\tools\\momask\\venv 建 venv 并装依赖)` };
    }
    const codesDir = path.join(momaskDir, 'momask-codes');
    const genScript = path.join(codesDir, 'gen_t2m.py');
    if (!existsSync(genScript)) {
        return { ok: false, error: `gen_t2m.py 缺失:${genScript}(git clone MoMask 到 momask-codes/)` };
    }
    const ckptRoot = path.join(codesDir, 'checkpoints', 't2m');
    const need = [
        't2m_nlayer8_nhead6_ld384_ff1024_cdp0.1_rvq6ns',
        'tres_nlayer8_ld384_ff1024_rvq6ns_cdp0.2_sw',
        'length_estimator',
        'rvq_nq6_dc512_nc512_noshare_qdp0.2',
    ];
    for (const n of need) {
        if (!existsSync(path.join(ckptRoot, n))) {
            return { ok: false, error: `MoMask 权重缺失:${n}(去 momask-codes README 的 checkpoints 段下 3 份权重放到 ${ckptRoot})` };
        }
    }
    detectCache = { ok: true, momaskDir, python };
    return detectCache;
}
// ── 无头跑 python(与 blender-bridge runBlender 姿势一致)──
/** spawn + 收 stdout/stderr(尾 256KB 防日志撑内存)+ 超时 kill。 */
function runPython(python, cwd, args, timeoutMs) {
    return new Promise((resolve) => {
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        let done = false;
        const cap = (acc, add) => (acc + add).slice(-262_144);
        const child = spawn(python, args, { cwd, windowsHide: true });
        const timer = setTimeout(() => {
            timedOut = true;
            try {
                child.kill();
            }
            catch { /* 已退出忽略 */ }
        }, timeoutMs);
        const finish = (code) => {
            if (done)
                return;
            done = true;
            clearTimeout(timer);
            resolve({ code, stdout, stderr, timedOut });
        };
        child.stdout?.on('data', (d) => { stdout = cap(stdout, String(d)); });
        child.stderr?.on('data', (d) => { stderr = cap(stderr, String(d)); });
        child.on('error', (e) => { stderr = cap(stderr, `\n[spawn 失败] ${e.message}`); finish(-1); });
        child.on('close', (code) => finish(code));
    });
}
// ── 纯函数:参数组装/产物定位(便于 vitest 直测,不启子进程)──
/**
 * ★纯函数(vitest 直测):从 promptEn/outDirName 组装 gen_t2m.py 参数,含防注入(promptEn 里没 shell 转义位置,argv 走进去),
 *   outDirName 只许纯 [A-Za-z0-9_-],超出=拒。
 *   返回 argv 数组(第一个元素=脚本相对路径,cwd=momask-codes 时可直接用)。
 */
export function buildMotionGenArgs(promptEn, outDirName) {
    if (!promptEn || !promptEn.trim())
        throw new Error('promptEn 为空');
    if (!/^[A-Za-z0-9_-]+$/.test(outDirName))
        throw new Error(`outDirName 非法(只许 A-Za-z0-9_-):${outDirName}`);
    return [
        'gen_t2m.py',
        '--gpu_id', '0',
        '--ext', outDirName,
        '--text_prompt', promptEn.trim(),
        '--motion_length', '0', // 0=让 length_estimator 决定
    ];
}
/**
 * ★纯函数(vitest 直测):按 outDirName 定位 BVH 产物路径。
 *  MoMask 输出规则:generation/<ext>/animations/0/sample0_repeat0_len<N>_ik.bvh(N 由长度估计器给出)。
 *  这里返回目录 + glob 前缀,真跑后遍历 readdir 找到 _ik.bvh 拼实际路径。
 */
export function buildMotionOutputDir(momaskDir, outDirName) {
    return path.join(momaskDir, 'momask-codes', 'generation', outDirName, 'animations', '0');
}
/**
 * ★纯函数(vitest 直测):从产物目录里找 sample0_repeat0_len<N>_ik.bvh(优先 _ik 版,是加过 foot IK 的·脚更干净),
 *  没有 _ik 就退到 sample0_repeat0_len<N>.bvh。返回 null=没有产物(判失败用)。
 *  同时返回 framesN(从文件名 len<N> 抠·N=帧数,HumanML3D 20fps → seconds=N/20)。
 */
export function pickBvhFromDir(entries) {
    // 优先 _ik.bvh
    const ik = entries.find((n) => /^sample0_repeat0_len\d+_ik\.bvh$/.test(n));
    const raw = entries.find((n) => /^sample0_repeat0_len\d+\.bvh$/.test(n));
    const pick = ik || raw;
    if (!pick)
        return null;
    const m = /len(\d+)/.exec(pick);
    const framesN = m ? parseInt(m[1], 10) : 0;
    return { file: pick, framesN };
}
// ── IPC 注册(main.ts registerIpcHandlers 调一次)──
export function registerMotionBridge(ipcMain) {
    // 探测:{ ok, momaskDir?, python?, error? }。结果缓存进程内(只缓存成功)。
    ipcMain.handle('motion:detect', async () => {
        try {
            return await detectMomask();
        }
        catch (e) {
            console.warn('[motion桥] 探测异常:', e?.message || e);
            return { ok: false, error: `探测异常:${e?.message || String(e)}` };
        }
    });
    // 生成:promptEn → sample*_ik.bvh 绝对路径。失败带 error(未装环境/超时/退出码非零/产物缺失)。
    ipcMain.handle('motion:generate', async (_e, args) => {
        try {
            // a) 探测——没环境如实报,不猜 PATH/不静默降级(与 blender-bridge 姿势一致)
            const det = await detectMomask();
            if (!det.ok || !det.momaskDir || !det.python) {
                return { ok: false, error: det.error || '未检测到 MoMask 环境(装到 D:\\ClaudeConfig\\tools\\momask 或设 FANZI_MOMASK_DIR)' };
            }
            // b) 参数校验(纯函数,同步抛)
            const { promptEn, outDirName } = args || {};
            let argv;
            try {
                argv = buildMotionGenArgs(promptEn, outDirName);
            }
            catch (e) {
                return { ok: false, error: e?.message || '参数非法' };
            }
            // c) cwd=momask-codes 跑生成(env 里不塞任何中转站 key,子进程只继承 PATH)
            const cwd = path.join(det.momaskDir, 'momask-codes');
            const r = await runPython(det.python, cwd, argv, GEN_TIMEOUT_MS);
            if (r.timedOut) {
                return { ok: false, error: `MoMask 生成超时(${Math.round(GEN_TIMEOUT_MS / 1000)}s 已 kill)——冷启加载权重需 40s+,此后热启单段 10-15s 正常;超时可能是显卡 VRAM 不足或权重路径错` };
            }
            if (r.code !== 0) {
                const tail = (r.stderr.trim() || r.stdout.trim()).slice(-400);
                return { ok: false, error: `MoMask 生成失败(退出码 ${r.code})${tail ? ':…' + tail : ''}` };
            }
            // d) 定位产物:generation/<outDirName>/animations/0/sample*_ik.bvh
            const outDir = buildMotionOutputDir(det.momaskDir, outDirName);
            if (!existsSync(outDir)) {
                return { ok: false, error: `MoMask 报告完成但产物目录不存在:${outDir}(可能 gen_t2m.py 内部 catch 静默失败——看日志尾部)` };
            }
            const entries = await fs.readdir(outDir);
            const pick = pickBvhFromDir(entries);
            if (!pick) {
                return { ok: false, error: `MoMask 完成但未找到 BVH 产物(目录:${outDir},实际内容:${entries.slice(0, 8).join(', ')})` };
            }
            return { ok: true, bvhPath: path.join(outDir, pick.file), framesN: pick.framesN };
        }
        catch (e) {
            return { ok: false, error: `motion 桥异常:${e?.message || String(e)}` };
        }
    });
    // Blender retarget 桥(BVH + UAL GLB → 带动画 GLB):独立通道,让渲染端"动作生成"与"retarget"解耦(用户可只跑生成看 BVH·或只跑 retarget 挂已有 BVH)。
    // 与 blender:buildScene 姿势一致——探测本机 Blender + 无头跑 scripts/motion_retarget.py。
    // args:{ bvhPath, ualGlbPath, outGlbPath }(全绝对);retarget 内做 rest pose 补偿 + 20→24fps 重采样。
    ipcMain.handle('motion:retarget', async (_e, args) => {
        try {
            const { bvhPath, ualGlbPath, outGlbPath } = args || {};
            if (!bvhPath || !existsSync(bvhPath))
                return { ok: false, error: `bvhPath 不存在:${bvhPath}` };
            if (!ualGlbPath || !existsSync(ualGlbPath))
                return { ok: false, error: `ualGlbPath 不存在:${ualGlbPath}` };
            if (!outGlbPath)
                return { ok: false, error: 'outGlbPath 为空' };
            // 探测 Blender——复用 blender-bridge 的 detect(进程内共享 detectCache 不共享,但这条走独立 spawn)。
            // 这里不重复 blender-bridge detect 逻辑,靠环境变量 FANZI_BLENDER_EXE 或 D:\Blender\blender-*\blender.exe 查。
            const envExe = (process.env.FANZI_BLENDER_EXE || '').trim();
            let blenderExe = envExe && existsSync(envExe) ? envExe : '';
            if (!blenderExe) {
                try {
                    const dirEnts = await fs.readdir('D:\\Blender', { withFileTypes: true });
                    const cands = [];
                    for (const ent of dirEnts) {
                        if (!ent.isDirectory())
                            continue;
                        const m = /^blender-(\d+(?:\.\d+)*)/i.exec(ent.name);
                        if (m)
                            cands.push({ dir: path.join('D:\\Blender', ent.name), ver: m[1].split('.').map(Number) });
                    }
                    cands.sort((a, b) => {
                        for (let i = 0; i < Math.max(a.ver.length, b.ver.length); i++) {
                            const d = (b.ver[i] ?? 0) - (a.ver[i] ?? 0);
                            if (d !== 0)
                                return d;
                        }
                        return 0;
                    });
                    for (const c of cands) {
                        const p = path.join(c.dir, 'blender.exe');
                        if (existsSync(p)) {
                            blenderExe = p;
                            break;
                        }
                    }
                }
                catch { /* D:\Blender 无=下一步报未装 */ }
            }
            if (!blenderExe) {
                return { ok: false, error: '未检测到 Blender(装到 D:\\Blender 或设 FANZI_BLENDER_EXE·「设置→3D 预演」可一键下载便携版)' };
            }
            // 定位 motion_retarget.py:dev 走仓根 scripts/;prod 走 resources/blender/(与 blender_scene_builder.py 同款 extraResources 释出)。
            const script = app.isPackaged
                ? path.join(process.resourcesPath, 'blender', 'motion_retarget.py')
                : path.join(__dirname, '..', 'scripts', 'motion_retarget.py');
            if (!existsSync(script)) {
                return { ok: false, error: `motion_retarget.py 不存在:${script}(打包配置 extraResources 需含 scripts/motion_retarget.py)` };
            }
            const argv = [
                '--background', '--python', script, '--',
                '--bvh', bvhPath,
                '--ual', ualGlbPath,
                '--out', outGlbPath,
            ];
            const r = await runPython(blenderExe, path.dirname(script), argv, GEN_TIMEOUT_MS);
            if (r.timedOut) {
                return { ok: false, error: 'Blender retarget 超过 3 分钟已 kill——通常 <30s,超时可能是显卡驱动/权限问题' };
            }
            if (r.code !== 0 || !r.stdout.includes('MOTION_RETARGET_DONE')) {
                const tail = (r.stderr.trim() || r.stdout.trim()).slice(-400);
                return { ok: false, error: `retarget 失败(退出码 ${r.code},stdout ${r.stdout.includes('MOTION_RETARGET_DONE') ? '含' : '无'} DONE 标记)${tail ? ':…' + tail : ''}` };
            }
            if (!existsSync(outGlbPath)) {
                return { ok: false, error: `retarget 报告完成但 GLB 不存在(期望:${outGlbPath})` };
            }
            return { ok: true, glbPath: outGlbPath };
        }
        catch (e) {
            return { ok: false, error: `retarget 桥异常:${e?.message || String(e)}` };
        }
    });
}
