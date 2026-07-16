/**
 * 无限画布 — Electron 主进程
 *
 * 职责：
 *  1. 启动 BrowserWindow，dev 模式连 vite，prod 加载 dist/index.html
 *  2. IPC handler 'http:request' — 代理 Renderer 的所有 HTTP 请求（绕开 CORS）
 *  3. IPC handler 'fs:*' — 工程文件读写 + 用户主目录 settings.json
 *
 * 安全：
 *  - apiKey 永不写日志（只在内存 / settings.json）
 *  - preload 用 contextBridge 暴露白名单 API，避免 nodeIntegration
 */
import { app, BrowserWindow, Menu, ipcMain, dialog, shell, session, protocol } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { createReadStream, existsSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import http from 'node:http';
import zlib from 'node:zlib';
import ffmpegStatic from 'ffmpeg-static';
import { Agent, setGlobalDispatcher } from 'undici';
// opencode 引擎进程管理（独立模块，main.ts 只调它）。默认不 spawn——只被 opencode:* IPC 触发。
import { ensureServe as ensureOpencodeServe, stopServe as stopOpencodeServe, engineRoot as opencodeEngineRoot } from './opencode-process.js';
// ★M2c·画布写入跨进程 hub（独立模块，main.ts 只调它）。默认不启动——只在 engine=opencode 起 serve 时懒启。
//   付费确认通道(M2a)将复用同一 hub(同端口、按 path 区分),不开两个口子。
import { ensureCanvasHub, stopCanvasHub, resolveCanvasOpResult, CANVAS_OP_RESULT_CHANNEL, 
// ★M2a·付费确认回程（复用同一 hub，按 path 区分；命门闸的主进程侧回执入口）。
resolveConfirmResult, CONFIRM_RESULT_CHANNEL, } from './opencode-canvas-hub.js';
// ★提示词 MCP 第1期·发现文件路径解析(userData 默认 / env FANZI_MCP_BRIDGE_FILE 覆盖)。
import { resolveBridgeFilePath } from './mcp-bridge-file.js';
// ★Blender 无头桥(previz 两档画质·Blender 档,独立模块):探测本机 Blender + 布局 JSON→scene.glb。默认零触发。
import { registerBlenderBridge } from './blender-bridge.js';
// ★MoMask 动作生成桥(2026-07-05):文字→BVH + Blender retarget→带动画 GLB。默认零触发,与 blender-bridge 姿势一致。
import { registerMotionBridge } from './motion-bridge.js';
// ★尾帧续接·ffmpeg 提取本地视频最后一帧(纯函数模块,便于单测参数构造 + 围栏契约)。
import { buildExtractLastFrameArgs, assertConfinedInput } from './extract-last-frame.js';
import { assertClipRange, buildClipArgs, buildFrameArgs, buildSceneDetectArgs, buildTranscodeClipArgs, parseSceneDetectOutput, } from './video-reclone-media.js';
// ★交付端·集维度#15a-2:mux 音频(TTS 逐镜配音 + 可选 BGM)。纯函数模块,便于单测 ffmpeg 参数生成。
import { buildMuxAudioArgs, assertMuxPathsConfined } from './mux-audio.js';
// ★A-3a:Blender 便携版一键下载器(TUNA 镜像→bsdtar 解压 D:\Blender\)。纯函数模块 URL/路径/清理,便于单测钉。
import { buildBlenderDownloadUrl, buildBlenderTempZipPath, buildBlenderExtractRoot, buildBlenderInstalledExePath, buildFailureCleanupTargets, checkAlreadyInstalled, } from './blender-installer.js';
// ★P0 止血刀(2026-07-05·盲点审查报告)——纯函数守卫(shell:openPath 黑名单 / downloadToFile https 强制 /
//   http:request SSRF 拒判 / settings.json 敏感段加密前缀),放独立模块以便 vitest 直接下手写行为钉。
import { shellOpenPathDenyReason, ssrfDenyReason, ENCRYPTED_TOKEN_PREFIX, isEncryptedToken, } from './security-guards.js';
// ★safeStorage(P0-B1):Electron 内置 OS 级凭据加密(Windows DPAPI / macOS Keychain / Linux libsecret)。
//   静态 import 保证 tsc --noEmit 覆盖到符号;实际使用点在 app 就绪后调 isEncryptionAvailable() 兜底。
import { safeStorage } from 'electron';
// ★P0-B3(2026-07-05·盲点审查报告)——downloadToFile 抽到独立模块,便于 vitest 起真 https 服务打行为钉。
//   模块内部与旧版逐字一致,仅两处修法:入口 + 递归两处 isHttpsUrl 强制、redirects 上限 5→3。
import { downloadToFile } from './download-file.js';
// ★P0-D2(2026-07-05·盲点审查报告)——原子写(带 fsync)抽到独立模块,便于 vitest 真调 fs.open/sync/rename 打行为钉。
//   FANZI_NO_FSYNC='1'|'true' 关(默认开);sync() 异常兜底走 close+rename 老路(不劣化)。
import { atomicWriteWithFsync } from './atomic-write.js';
import { prepareSettingsForRead, prepareSettingsForWrite } from './settings-store.js';
import { safeCanvasPath, sanitizeProjectDirectoryName } from './project-paths.js';
// ★P0-R2B-D3(2026-07-05·线1)——sync 版原子写 + sync 版围栏抽到独立模块,便于 vitest 真起 tmp 目录打行为钉。
//   sync 版差别见 desktop/quit-flush-sync.ts 顶部注释;sync handler 位置见下方 fs:writeJsonSync。
import { writeJsonAtomicSync, confineToAllowedRootsSync, createWillQuitFlushMachine } from './quit-flush-sync.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// LLM 长文生成（拆分镜/双通道等输出可达数万字、耗时数分钟）不流式时要等整段才回首字节，
// undici 默认 headersTimeout/bodyTimeout 仅 5 分钟会把它掐成 "fetch failed"。这里调高到 15 分钟，
// 真正的超时仍由每个请求的 AbortController(timeoutMs) 控制。
try {
    setGlobalDispatcher(new Agent({ headersTimeout: 900_000, bodyTimeout: 900_000, connectTimeout: 30_000 }));
}
catch {
    /* 极端情况下 undici 不可用则忽略，退回默认行为 */
}
const isDev = process.env.NODE_ENV === 'development';
// fs:readBinary 大文件预检阈值(8MB)。超过=不读盘、回 { tooLarge, sizeBytes },守 40GB 内存红线
//   (整文件读入 + toString('base64') ≈ 1.33x;50MB 大图/几十 MB 大 log 会尖峰)。图片/文本统一同阈值。
const FS_READ_BINARY_MAX_BYTES = 8 * 1024 * 1024;
// 自定义安全协议 fanzi-media://:把已下载到工程 assets 的本地图片/视频提供给渲染层显示。
// 必须在 app ready 之前声明为「特权 + 安全」协议——否则从 dev 的 http://127.0.0.1(Chromium 视为安全上下文)
// 或打包后的 file:// 加载即梦等模型返回的 http:// 视频地址,会被当成「不安全混合内容」拦掉而看不见。
try {
    protocol.registerSchemesAsPrivileged([
        { scheme: 'fanzi-media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, bypassCSP: true } },
        // ★3D资产协议:打包后页面走 file://,而 3D 资产全用绝对路径(/3d-assets/...)→ file:// 下 fetch/XHR/GLTFLoader
        //   会把 / 解析到磁盘根 + 被 Chromium 拦掉 → manifest 永远"加载中"、GLB 假人回退方块(真机实证)。这里新增一个与
        //   fanzi-media 同款「特权 + 安全」协议 fanzi-asset://,把 fanzi-asset://app/3d-assets/<rest> 映射到 app.asar 内
        //   dist/3d-assets/<rest>(Electron 的 fs 能直接读 asar 内文件)。dev 完全不用它(渲染端 asset3dUrl 在 DEV 下仍返回
        //   /3d-assets/... 由 vite 在 / 提供)。standard:true 让相对子资源(gltf 的 .bin/贴图)按本协议规则相对解析。
        { scheme: 'fanzi-asset', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, bypassCSP: true } },
    ]);
}
catch {
    /* 已注册或环境不支持则忽略 */
}
let mainWindow = null;
function createWindow() {
    // 开发模式(electron .)也用自定义图标——否则 dev 窗口显示 Electron 默认图标,易误以为"图标丢了"。
    // 打包后 build/ 不进 asar(用 existsSync 守卫)、且 exe 图标由 electron-builder 内嵌,这里取不到也不影响。
    const winIcon = path.join(__dirname, '../build/icon.png');
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        title: '无限画布 v' + app.getVersion(),
        ...(existsSync(winIcon) ? { icon: winIcon } : {}),
        backgroundColor: '#0a0a0f',
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
        },
    });
    // ★安全(2026-07-03 抢修)·窗口导航护栏:本窗口带 preload 桥(fs/http/dialog 等 IPC 能力面),页面里会渲染
    //   模型返回/用户粘贴的任意富文本链接——一旦被诱导 window.open 或整页跳去外站,外站页面就骑在这套能力面上。
    //   规则:① 新窗口一律拒开(子窗口继承渲染能力面,app 内永不承载第二个页面);② 整页导航只放行「dev 的
    //   vite 页面(同 origin,覆盖 HMR 全量刷新/location.reload)」与「打包后的 file:// 首页(dist/index.html,
    //   带 hash/query 也算同页)」;③ 被拦下的目标若是 https 则转交系统默认浏览器,http/file/伪协议一律吞掉
    //   (不外开——防 file: 落地执行与自定义 scheme 钓鱼)。
    const devServerUrl = process.env.FANZI_DEV_URL || 'http://127.0.0.1:5179';
    const devOrigin = (() => { try {
        return new URL(devServerUrl).origin;
    }
    catch {
        return '';
    } })();
    const indexHtmlNorm = normForCompare(path.join(__dirname, '../dist/index.html'));
    const isInAppNavigation = (rawUrl) => {
        try {
            const u = new URL(rawUrl);
            if (isDev && devOrigin && u.origin === devOrigin)
                return true; // dev 分支:vite 页面(刷新/HMR 都命中)
            // 打包分支:只认 app 自己的首页文件。用 fileURLToPath+normForCompare 比路径而非比字符串——
            // Windows 大小写/分隔符/中文安装路径的百分号编码差异都归一,避免误拦自家 file:// 刷新。
            if (u.protocol === 'file:')
                return normForCompare(fileURLToPath(u)) === indexHtmlNorm;
        }
        catch { /* URL 解析失败按外链拦 */ }
        return false;
    };
    // ★审批复审修:①http 也允许外开(系统浏览器不骑 preload 能力面,原 https-only 把「点此重开」类逃生口炸了);
    //   ②fanzi-media:// 的 window.open(生成记录面板「打开」按钮等)→ 围栏校验通过后交系统播放器 shell.openPath,
    //   不进 app 窗口、能力面不外泄——原一律 deny 让这些入口点了没反应。file:/伪协议仍吞掉。
    const openExternalIfWeb = (rawUrl) => {
        if (/^https?:\/\//i.test(rawUrl))
            shell.openExternal(rawUrl).catch(() => { });
    };
    const openFanziMediaExternally = (rawUrl) => {
        if (!rawUrl.startsWith('fanzi-media://'))
            return false;
        try {
            const p = new URL(rawUrl).searchParams.get('p');
            if (p) {
                void confineToAllowedRoots(p).then((ok) => {
                    if (ok)
                        shell.openPath(path.normalize(p)).catch(() => { });
                    else
                        console.warn(`[nav-guard] 拒绝越界媒体外开:${p}`);
                });
            }
        }
        catch { /* 解析失败=吞掉 */ }
        return true;
    };
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (!openFanziMediaExternally(url))
            openExternalIfWeb(url);
        return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, url) => {
        if (isInAppNavigation(url))
            return;
        event.preventDefault();
        console.warn(`[nav-guard] 拦截窗口内整页导航:${url}(http/https 已转系统浏览器,fanzi-media 转系统播放器,其余忽略)`);
        if (!openFanziMediaExternally(url))
            openExternalIfWeb(url);
    });
    if (isDev) {
        mainWindow.loadURL(devServerUrl);
    }
    else {
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }
    // 去掉原生英文菜单栏(File/Edit/View…);软件用自己的界面顶栏。dev 下保留 F12 / Ctrl+Shift+I 开 devtools 调试。
    mainWindow.setMenu(null);
    if (isDev) {
        mainWindow.webContents.on('before-input-event', (_e, input) => {
            if (input.type === 'keyDown' && (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i'))) {
                mainWindow?.webContents.toggleDevTools();
            }
        });
    }
    // ★P0-R2B-D3 反审批修(2026-07-05·线1)——把 flush-on-close 拦截点挂在窗口上,不再挂 will-quit。
    //   原因见 attachWillQuitFlushToWindow 顶部注释:will-quit 只在 window-all-closed 之后触发,那时 mainWindow 已 null,
    //   handler 早退 → 从没派过 'app:will-quit-flush' → 渲染端订阅永远收不到 → 500ms drain 窗口从不存在 → P0-D3 病灶
    //   原样保留。拦截点前置到窗口 'close'(唯一能覆盖"点 X"的钩子)。
    attachWillQuitFlushToWindow(mainWindow);
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}
// 便携版没有安装器 → 首次启动在桌面建一个快捷方式(已存在则不动),方便普通用户找到/打开。
function ensureDesktopShortcut() {
    if (!app.isPackaged || process.platform !== 'win32')
        return;
    try {
        const exePath = app.getPath('exe');
        const lnk = path.join(app.getPath('desktop'), '无限画布.lnk');
        const cmd = `if (-not (Test-Path -LiteralPath ${psStr(lnk)})) { $s=(New-Object -ComObject WScript.Shell).CreateShortcut(${psStr(lnk)}); $s.TargetPath=${psStr(exePath)}; $s.WorkingDirectory=${psStr(path.dirname(exePath))}; $s.IconLocation=${psStr(exePath)}; $s.Save() }`;
        spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', cmd], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    }
    catch { /* 建快捷方式失败不影响使用,忽略 */ }
}
// ★MCP 桥【解耦】:app 一就绪就独立起画布 hub + 写发现文件,不再依赖"启动 opencode 助手"。
//   ensureCanvasHub 幂等:opencode 那条若也起会复用同一 hub(不重复起、不冲突);before-quit 已 stopCanvasHub() 删发现文件。
//   这样外部 Claude/Codex 的 MCP 始终能连,绝不因 opencode 起不来/回退 m3 而连不上。
function startStandaloneMcpBridge() {
    let bridgeFilePath;
    try {
        bridgeFilePath = resolveBridgeFilePath(app.getPath('userData'));
    }
    catch (e) {
        console.warn('[mcp-bridge] 解析发现文件路径失败:', e?.message || e);
        return;
    }
    ensureCanvasHub({
        getWebContents: () => mainWindow?.webContents ?? null,
        bridgeFilePath,
        bridgeMeta: { appVersion: app.getVersion(), appName: app.getName() },
    }).then(() => {
        console.log(`[mcp-bridge] 独立启动 ✓ 发现文件:${bridgeFilePath}(app 运行时存在·关闭自动删除)`);
        writeMcpSetupHint(bridgeFilePath);
    }).catch((e) => {
        console.warn('[mcp-bridge] 独立启动失败(不影响 app 其它功能):', e?.message || e);
    });
}
// 把【发现文件路径 + 可直接粘贴的 .mcp.json】写到 userData/fanzi-mcp-setup.txt,让用户能明确找到 MCP 连接配置(app 菜单栏已禁,故用文件呈现)。
function writeMcpSetupHint(bridgeFilePath) {
    try {
        const serverMjs = app.isPackaged
            ? path.join(process.resourcesPath, 'opencode-engine', 'mcp', 'server.mjs')
            : path.join(__dirname, '..', 'opencode-engine', 'mcp', 'server.mjs');
        const cfg = { mcpServers: { fanzi: { command: 'node', args: [serverMjs], env: { FANZI_MCP_BRIDGE_FILE: bridgeFilePath } } } };
        const txt = [
            '啊机 MCP 桥 · 外部 Claude Code/Codex 连接说明(本文件每次启动自动刷新)',
            '',
            '发现文件(app 运行时存在·关闭 app 自动删除):',
            `  ${bridgeFilePath}`,
            '',
            'MCP server 入口:',
            `  ${serverMjs}`,
            '',
            '把下面这段放进你的 Claude Code/Codex 的 .mcp.json(已有则合并 mcpServers):',
            JSON.stringify(cfg, null, 2),
            '',
            '步骤:1) 保持本 app 开着 2) 放好上面配置 3) 重启你的 Claude Code/Codex 4) 调 fanzi_get_context 验通。',
            '说明:MCP 桥已与 opencode 助手解耦——不论是否启动 opencode,本桥随 app 自动就绪。',
        ].join('\n');
        const hintPath = path.join(app.getPath('userData'), 'fanzi-mcp-setup.txt');
        writeFileSync(hintPath, txt, 'utf8');
        console.log(`[mcp-bridge] 连接说明已写:${hintPath}`);
    }
    catch (e) {
        console.warn('[mcp-bridge] 写连接说明失败(不影响桥本身):', e?.message || e);
    }
}
// ★P0-D4 单实例锁(2026-07-05·盲点审查报告)——第二个 App 实例可静默炸档:两条独立 doSaveAutoSnapshot 各读旧档、
//   各改各写,后写覆盖先写;防回退守卫在"同一进程内串行"上有效,跨进程完全失效。
//   requestSingleInstanceLock 拿不到=已有一个进程在跑本 App:第二实例直接 quit 让位;
//   老实例监听 second-instance 事件(第二次双击图标/命令行启动都会走它)聚焦已有窗口。
//   放在 app.whenReady 之前:锁必须在窗口创建前拿到,否则第二实例会新建窗口又抢焦点,SIL 就废了。
if (!app.requestSingleInstanceLock()) {
    app.quit();
}
else {
    app.on('second-instance', () => {
        // 第二实例来了 → 我(第一实例)聚焦已有窗口(还原/上前/激活)。多窗口时选主窗口。
        const wc = mainWindow;
        if (wc && !wc.isDestroyed()) {
            if (wc.isMinimized())
                wc.restore();
            wc.show();
            wc.focus();
        }
    });
}
app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // 全局去掉默认英文菜单栏(File/Edit/View/Window/Help)
    // fanzi-media:// 的实际处理:解码查询参数 p(本地绝对路径)→ 以本地文件响应(自动支持 Content-Type / Range 拖进度条 / 流式)。
    //   ★安全(2026-07-03 抢修):p 此前全盘裸读——渲染层一个 <img src="fanzi-media://media/?p=C:\Users\...\.ssh\id_rsa">
    //     就能旁路 fs 桥的 confineToAllowedRoots 围栏探读整盘。现直接复用 fs 桥同一个 confineToAllowedRoots 裁决
    //     (不另抄一份规则,fs 桥将来扩/收允许根这里自动跟着走):fs:readBinary 能读到的媒体这里必能播,读不到的这里也不该播。
    //     围栏放行 = 固定 App 根(userData/temp/os.tmpdir/缓存根/引擎根)+ 最近打开过的工程根(recent-projects.json,
    //     用户任选盘符的工程目录如 D:\.ai视频\泰剧13 在打开时即入列)+ 本次会话经原生对话框显式选过的路径——
    //     覆盖全部现有媒体来源(工程 assets/ffmpeg temp/dream-assets 缓存/用户选的素材),正常播放零误杀。
    //     confineToAllowedRoots 是 async 而 registerFileProtocol 是回调式——Electron 25+ 该 API 内部即 protocol.handle
    //     的兼容壳(callback 挂在 Promise resolve 上),异步调 callback 是受支持的,且保住 {path} 形态原生的 Range/流式,
    //     不必换 protocol.handle 冒视频拖进度条回归的险。
    try {
        protocol.registerFileProtocol('fanzi-media', (request, callback) => {
            void (async () => {
                try {
                    // URLSearchParams.get 已自动解一次百分号编码,这里不要再 decodeURIComponent(否则中文/含%路径会被二次解码损坏)。
                    const p = new URL(request.url).searchParams.get('p');
                    if (p && (await confineToAllowedRoots(p))) {
                        callback({ path: p });
                    }
                    else {
                        // 越界/空路径 → 回空(渲染层表现为加载失败,等效 404),并留痕(warnFsDenied 同路径只 warn 一次防刷屏)。
                        if (p)
                            warnFsDenied('media:fanzi-media', p);
                        callback({ path: '' });
                    }
                }
                catch {
                    callback({ path: '' });
                }
            })();
        });
    }
    catch {
        /* 忽略重复注册 */
    }
    // fanzi-asset:// 的实际处理:把 fanzi-asset://app/<资产树>/<rest> 映射到打包内 dist/<资产树>/<rest>。
    //   __dirname 打包后 = app.asar/dist-electron(main.js 落此),故资产根 = path.join(__dirname,'../dist/<树>')。
    //   ★安全:解码 %、规范化、夹紧在对应资产树内,拒绝 .. 穿越/逃出根。
    //   ★previz 视觉升级(2026-07-03):根从写死 3d-assets 通用化为白名单 {3d-assets, previz-anim}——
    //     previz 的 Mixamo 白模/动画 FBX 走 fanzi-asset://app/previz-anim/<rest>;未知首段回退 3d-assets(旧行为逐字兼容)。
    try {
        const assetRoots = {
            '3d-assets': path.resolve(path.join(__dirname, '../dist/3d-assets')),
            'previz-anim': path.resolve(path.join(__dirname, '../dist/previz-anim')),
        };
        protocol.registerFileProtocol('fanzi-asset', (request, callback) => {
            try {
                const u = new URL(request.url);
                // host 固定为 'app'(fanzi-asset://app/<树>/...);pathname 形如 /<树>/<rest>。
                let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
                const seg = (rel.split('/')[0] || '').toLowerCase();
                const rootKey = assetRoots[seg] ? seg : '3d-assets';
                if (assetRoots[seg])
                    rel = rel.slice(seg.length + 1);
                const assetRoot = assetRoots[rootKey];
                const target = path.resolve(assetRoot, rel);
                // 夹紧:target 必须等于该资产根或在其子树内,否则拒(防 ../ 逃逸到 asar 内其它文件)。
                const relCheck = path.relative(assetRoot, target);
                if (relCheck === '' || (!relCheck.startsWith('..') && !path.isAbsolute(relCheck))) {
                    callback({ path: target });
                }
                else {
                    callback({ path: '' });
                }
            }
            catch {
                callback({ path: '' });
            }
        });
    }
    catch {
        /* 忽略重复注册 */
    }
    // 放行麦克风(啊机语音输入要 getUserMedia 录音);其它权限默认拒。
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
        callback(permission === 'media'); // 'media' 覆盖麦克风/摄像头;录音用麦克风
    });
    registerIpcHandlers();
    attachWillQuitFlushAckHandler(); // ★P0-R2B-D3 反审批修(2026-07-05·线1)——ack handler 拆出;拦截点已下移到 createWindow 内窗口 'close'
    createWindow();
    ensureDesktopShortcut();
    startStandaloneMcpBridge(); // ★MCP 桥随 app 自动起(独立于 opencode 助手)
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0)
            createWindow();
    });
});
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin')
        app.quit();
});
// App 退出时杀掉 opencode serve 子进程防僵尸。stopServe() 幂等：没起过 serve 时是空操作（零回归）。
// ★M2c：同步关掉画布 hub（关 server + 清未决回执）。stopCanvasHub 幂等，没起过时空操作（零回归）。
app.on('before-quit', () => {
    stopOpencodeServe();
    stopCanvasHub();
});
// ★P0-E2(2026-07-05·盲点审查报告)——http:request SSRF 拒判(谨慎档,零误伤优先):
//   历史:主进程侧 URL 完全由渲染端指定,恶意工程 JSON / 被诱导的 AI 助手可让主进程去打
//         http://127.0.0.1:6379(本机 Redis)/ http://169.254.169.254/latest/meta-data/(云元数据 IAM 泄露)。
//   修法:只拦"私网/环回/链路本地/云元数据"目标,公网 http/https 一律放(用户自配中转站域名不可预知,
//         不做白名单以免误伤)。域名 DNS 绕过(域名解析指回内网)登记为已知边界,不在本刀修。
//   例外:主进程自己拉起的 opencode serve 端口——先 grep 渲染端有无走 http:request 打本机 opencode 的现行流量:
//         renderer/src/ai/opencode/bridge.ts 用直接 fetch(this.base()+path) 而非 window.fanzi.http.request,
//         故实际零合法流量到 127.0.0.1 via http:request。例外仍写上以防将来接线,严格三条件:host===127.0.0.1
//         + 端口===opencode DEFAULT_PORT(7777,或 env OPENCODE_PORT/FANZI_OPENCODE_PORT 覆盖后的值)+ 协议 http。
//   fail-open:URL 无法解析/协议非 http(s) → 交由 fetch 自己报错,不由 SSRF 层挡(格式错误 ≠ SSRF)。
function opencodeAllowExceptionForSsrf() {
    const raw = process.env.OPENCODE_PORT || process.env.FANZI_OPENCODE_PORT || '7777';
    const n = /^\d{1,5}$/.test(raw) ? Number(raw) : 7777;
    return { host: '127.0.0.1', port: n >= 1 && n <= 65535 ? n : 7777 };
}
// ★P1-1(2026-07-05·对抗审批 P1)——SSRF 逃生门:啊机外部工具/providers 走 http:request 打本机端点。
//   两档:① env FANZI_ALLOW_PRIVATE_HTTP=1 整个私网段放(云元数据 169.254 段除外);
//        ② 渲染端通过 sec:setPrivateHostAllowlist 桥把用户已配的 endpoint host:port 集推给主进程。
//   零落盘、纯内存态(下次启动重推)、169.254 云元数据无条件拒(env 开也不放、白名单里有也不放)。
function envAllowPrivateHttp() {
    const v = process.env.FANZI_ALLOW_PRIVATE_HTTP;
    return v === '1' || (typeof v === 'string' && /^(true|yes|on)$/i.test(v.trim()));
}
let privateHostAllowlist = new Set();
/** 设置用户已授权的本机端点白名单(host:port 或 host,小写)。渲染端在启动 + 用户改 external tools/providers 时推送。 */
function setPrivateHostAllowlist(list) {
    const s = new Set();
    if (Array.isArray(list)) {
        for (const item of list) {
            if (typeof item === 'string' && item.trim())
                s.add(item.trim().toLowerCase());
        }
    }
    privateHostAllowlist = s;
}
async function doHttpRequest(req) {
    const t0 = Date.now();
    const timeoutMs = Math.max(1000, Math.min(900_000, req.timeoutMs ?? 60_000));
    // ★P0-E2 SSRF 拒判(进入 fetch 前,零成本):公网放/私网(含云元数据 169.254.169.254 / 环回 127/8 / RFC1918)拒。
    //   命中即回一个 status:0 + error 的假响应——沿用现有 doHttpRequest 的错误形状(不 throw 崩渲染端)。
    // ★P1-1 逃生门:env FANZI_ALLOW_PRIVATE_HTTP=1 或 host 在用户白名单里 → 放(云元数据段 169.254 永远拒)。
    const ssrfReason = ssrfDenyReason(req?.url, opencodeAllowExceptionForSsrf(), {
        envAllowPrivate: envAllowPrivateHttp(),
        userAllowedPrivateHosts: privateHostAllowlist,
    });
    if (ssrfReason) {
        return {
            ok: false,
            status: 0,
            headers: {},
            body: null,
            bodyType: 'text',
            durationMs: Date.now() - t0,
            error: ssrfReason,
        };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const init = {
            method: req.method,
            headers: req.headers,
            signal: controller.signal,
        };
        if (req.multipart && req.method !== 'GET') {
            const form = new FormData();
            for (const [key, value] of Object.entries(req.multipart.fields ?? {})) {
                form.append(key, value);
            }
            for (const file of req.multipart.files ?? []) {
                const bytes = Buffer.from(file.base64, 'base64');
                form.append(file.fieldName, new Blob([bytes], { type: file.mime }), file.filename);
            }
            const headers = { ...(req.headers ?? {}) };
            delete headers['Content-Type'];
            delete headers['content-type'];
            init.headers = headers;
            init.body = form;
        }
        else if (req.body !== undefined && req.method !== 'GET') {
            const bodyHeader = (req.headers ?? {})['Content-Type'] ?? (req.headers ?? {})['content-type'];
            if (bodyHeader && bodyHeader.includes('application/json')) {
                init.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
            }
            else if (typeof req.body === 'string') {
                init.body = req.body;
            }
            else {
                init.body = JSON.stringify(req.body);
                init.headers = { ...(init.headers ?? {}), 'Content-Type': 'application/json' };
            }
        }
        const resp = await fetch(req.url, init);
        const headers = {};
        resp.headers.forEach((v, k) => (headers[k] = v));
        const wantBinary = req.responseType === 'binary'
            || /^image\/|^video\/|^audio\/|application\/octet-stream/.test(headers['content-type'] ?? '');
        let body;
        let bodyType;
        if (wantBinary) {
            const buf = Buffer.from(await resp.arrayBuffer());
            body = { base64: buf.toString('base64'), mime: headers['content-type'] ?? 'application/octet-stream', sizeBytes: buf.byteLength };
            bodyType = 'binary';
        }
        else if (req.responseType === 'text') {
            body = await resp.text();
            bodyType = 'text';
        }
        else {
            const text = await resp.text();
            try {
                body = JSON.parse(text);
                bodyType = 'json';
            }
            catch {
                body = text;
                bodyType = 'text';
            }
        }
        return {
            ok: resp.ok,
            status: resp.status,
            headers,
            body,
            bodyType,
            durationMs: Date.now() - t0,
        };
    }
    catch (e) {
        const err = e;
        return {
            ok: false,
            status: 0,
            headers: {},
            body: null,
            bodyType: 'text',
            durationMs: Date.now() - t0,
            error: err.name === 'AbortError' ? `Timeout after ${timeoutMs}ms` : `${err.name}: ${err.message}`,
        };
    }
    finally {
        clearTimeout(timer);
    }
}
// ============================================================
// IPC: 工程文件系统
// 工程根目录由 Renderer 给（用户在 UI 里选过 / 新建过）
// ============================================================
function userDataDir() {
    return app.getPath('userData');
}
// 跨平台缓存/产物根：FANZI_CACHE_ROOT 优先；Windows 缺省仍走 D 盘（不落 C 盘铁律），
//   非 Windows（mac/linux）无 D 盘概念，落 userData 下同名子目录，拿不到再兜底系统 temp。
function defaultCacheRoot() {
    if (process.env.FANZI_CACHE_ROOT)
        return process.env.FANZI_CACHE_ROOT;
    if (process.platform === 'win32')
        return 'D:/fanzi-opencode-cache';
    try {
        return path.join(app.getPath('userData'), 'fanzi-opencode-cache');
    }
    catch { /* 早于 ready → 兜底 temp */ }
    return path.join(os.tmpdir(), 'fanzi-opencode-cache');
}
async function ensureDir(p) {
    await fs.mkdir(p, { recursive: true });
}
async function readJsonSafe(p) {
    try {
        const text = await fs.readFile(p, 'utf-8');
        return JSON.parse(text);
    }
    catch {
        return null;
    }
}
// ★P0-D2(2026-07-05·盲点审查报告)——三个 atomic 写盘函数补 fsync:
//   历史:fs.writeFile + fs.rename 只把数据交给 OS 缓冲——NTFS 保 rename 前 tmp 名的 metadata 顺序,
//   但 file data 的持久化不保证在 rename 前完成。Windows 更新蓝屏/断电时=「auto-pipeline.json 是一个 0 字节或
//   全 0 的合法 rename 后文件」,几十条已生成成果无留证。修法:open→write→sync→close→rename;FANZI_NO_FSYNC 关。
//   auto-pipeline.json 频写率 ~400ms/次,SSD 上 fsync <10ms 可接受;极端环境(网盘/NAS)可 env 关闭。
//   实现在 desktop/atomic-write.ts(便于 vitest 打行为钉);此处三个薄壳保持既有函数名 + 签名,不影响调用点。
async function writeJsonAtomic(p, data) {
    await atomicWriteWithFsync(p, JSON.stringify(data, null, 2), 'utf-8');
}
// ★P0-R2B-D3(2026-07-05·线1)——sync 版原子写 + sync 版围栏抽独立模块 desktop/quit-flush-sync.ts。
//   拆出的唯一目的:让 vitest 能真起临时目录 + 真调 fs.writeFileSync/renameSync 打行为钉,避免 vitest import main.ts
//   触发 electron 顶层 import 炸(与 atomic-write.ts / security-guards.ts / download-file.ts 拆法完全同款)。
//   sync 版行为与 async 版差别:
//     ① sync 只在下面 fs:writeJsonSync sendSync handler 里被调用;async 在 handle/常规业务里被调用。
//     ② sync 不做 fsync(sync 侧 <100ms 硬上限,不能被 fsync 拖到主线程 UI 假死),接受"断电时 rename 后 0 字节"的
//         P0-D2 已知窗口——与 async 路径的 FANZI_NO_FSYNC=1 一致的降级,但更狭窄(仅退出前那 1 次)。
//     ③ sync 围栏用 fixed + consented 内存集,async 还查 recent-projects.json + realpath。
//         工程打开时 project:load 已 registerConsentedPath(rootPath,'dir') → auto-pipeline.json 落点必命中围栏。
// ★P0-R2B-D3(2026-07-05·线1)——window close 一次性拦截 + 500ms 兜底 + ack 提前退。
//   ★R2B 反审批修(2026-07-05):拦截点从 app.on('will-quit') 移到 mainWindow.on('close')。
//     根因:Electron 里 will-quit 只在"所有窗口已关闭"之后触发——Windows 点 X → mainWindow 'closed'(main.ts:206
//     置 null) → 'window-all-closed'(main.ts:372 app.quit()) → 'before-quit' → 'will-quit'。
//     旧刀走到 handler 时 mainWindow 恒为 null → 早退 → 从没派过 'app:will-quit-flush' → 状态机是死代码。
//     修法:拦截点前置到 window 'close'(唯一能覆盖"点 X"的钩子,菜单/托盘 app.quit() 也会先触发窗口 close)。
//     状态机 createWillQuitFlushMachine 语义原样复用(首次拦=intercept/幂等)。
//   状态机 + 接线:
//     ① 首次 mainWindow 'close':preventDefault + 记录 requested=true + webContents.send('app:will-quit-flush')
//        + setTimeout(500ms, win.destroy()) 记住定时器 id;
//     ② 渲染端收到 'app:will-quit-flush' → 先同步跑 fs:writeJsonSync 写最新快照(P2 掏空 drain 窗口修法·见渲染端)
//        → await flushRunLog → send 'app:will-quit-flush-ack';
//     ③ 主进程 ipcMain.on('app:will-quit-flush-ack') 收到 → clearTimeout + mainWindow.destroy();
//        destroy 触发 'closed'(main.ts:206 置 null) → 'window-all-closed'(372) → 自然走 app.quit() 完整退出流程;
//     ④ 二次 close(destroy 触发)→ requested 已 true → 状态机不拦、close 走默认 → destroy 关窗;
//     ⑤ macOS 上"点 X"关窗不 quit → 现存流程原样(window-all-closed 里只在非 darwin 才 quit),此刀只处理
//        "关窗前刷最后一帧盘"这一件事,不改 macOS 是否退 app 的策略。
//   诚实边界:
//     · mainWindow 已 destroyed → 状态机 onClose 一样能跑,但没 wc 可 send → 直接 destroy 兜底(无渲染端可等);
//     · ack 在 destroy 之后迟到 → 状态机 quitted=true → shouldQuitNow=false → 保幂等,不重复 destroy;
//     · 二次 close(destroy 后)→ 状态机 requested=true → 不再拦、放行默认关闭;
//     · 500ms 与 renderer 侧 persistDebounced 400ms 尾窗口同频,给 saveAutoSnapshot 合批链留 drain 空间。
let willQuitQuitTimer = null;
const willQuitFlushMachine = createWillQuitFlushMachine();
function attachWillQuitFlushToWindow(win) {
    win.on('close', (event) => {
        const dec = willQuitFlushMachine.onWillQuit();
        if (!dec.intercept)
            return; // 二次进来(destroy 触发的 close)=已在退出通道,不再拦、放行默认关闭
        event.preventDefault(); // 拦一次,给渲染端 flush 窗口
        const wc = win.webContents;
        if (!wc || wc.isDestroyed()) {
            // 无渲染端可等 → 立刻兜底 destroy(状态机走 timeout 分支,避免 500ms 无用等待)
            if (willQuitFlushMachine.onTimeout().shouldQuitNow) {
                try {
                    win.destroy();
                }
                catch { /* 已 destroy 忽略 */ }
            }
            return;
        }
        if (dec.sendFlush) {
            try {
                wc.send('app:will-quit-flush');
            }
            catch { /* send 失败=渲染端已关,让 500ms 兜底触发 destroy */ }
        }
        willQuitQuitTimer = setTimeout(() => {
            willQuitQuitTimer = null;
            if (willQuitFlushMachine.onTimeout().shouldQuitNow) {
                try {
                    win.destroy();
                }
                catch { /* 已 destroy 忽略 */ }
            }
        }, 500);
    });
}
function attachWillQuitFlushAckHandler() {
    ipcMain.on('app:will-quit-flush-ack', () => {
        // ack 到达:让状态机判定该不该真退(未进入等待窗口/已提前退过 → 拒动作,防被伪造/迟到 ack 拉退)。
        if (!willQuitFlushMachine.onAck().shouldQuitNow)
            return;
        if (willQuitQuitTimer) {
            clearTimeout(willQuitQuitTimer);
            willQuitQuitTimer = null;
        }
        // ack 通道只关窗、不直接 app.quit()——destroy 触发 'closed' → 'window-all-closed'(非 darwin 上 app.quit())→
        // 完整走既有退出流程(before-quit 里 stopOpencodeServe/stopCanvasHub 仍会跑,零回归)。
        try {
            mainWindow?.destroy();
        }
        catch { /* 已 destroy 忽略 */ }
    });
}
// ============================================================
// ★安全:通用 fs:* IPC 路径围栏(B22 评审 blocker)
// ------------------------------------------------------------
// 背景:fs:readBinary/listDir/stat/exists/readJson 这组通用句柄此前对渲染端传来的「任意绝对路径」零围栏,
//   主进程会照单读盘——配合 B22 的「可点文件浏览器 + 点文件读 base64」=把裸奔读盘面变成产品入口,
//   能读到 C:\Users\…\.ssh、AppData token、整盘任意文件。skill 句柄(safeSkillDir/safePromptSkillRel)
//   早已有 resolve+relative+!startsWith('..') 围栏范式,这里给通用 fs 句柄补同款纵深防御。
//
// 设计(务必不误伤现有合法读盘):允许根 = ①固定 App 自有根集合 + ②用户经原生对话框「显式选过」的路径
//   (dialog:openProject / openImage / openMedia(Many) / saveBinary 返回的绝对路径——原生 OS 选择器
//   本身=用户对该路径的明确授权)。前者覆盖工程内/userData/缓存/引擎/temp 的所有既有调用方;
//   后者覆盖「导入现成素材文件夹(assetImporter 走 dialog.openProject)」「选参考图/参考素材」等用户主动选的根外路径。
//   渲染端传来的 root 一律不可信,守卫只在主进程裁决。
// 用户经原生对话框显式选过的路径(及其作为根的子树)——运行期允许集。
// ★审批复审修:同时落盘 userData/consented-fs-roots.json(去重·封顶200)——此前只存内存,重启后
//   「从任意目录挂的本地媒体」(如 previz 挂本地视频存了绝对路径)全被围栏拒载,媒体裂图。
const consentedFsRoots = new Set();
function consentedRootsPath() { return path.join(app.getPath('userData'), 'consented-fs-roots.json'); }
async function persistedConsentedRoots() {
    try {
        const cur = (await readJsonSafe(consentedRootsPath()));
        if (!Array.isArray(cur))
            return [];
        return cur.filter((p) => typeof p === 'string' && !!p.trim());
    }
    catch {
        return [];
    }
}
async function persistConsentedRoot(normRoot) {
    try {
        const cur = await persistedConsentedRoots();
        if (cur.includes(normRoot))
            return;
        await writeJsonAtomic(consentedRootsPath(), [normRoot, ...cur].slice(0, 200));
    }
    catch { /* 落盘失败不影响本次会话(内存集仍生效) */ }
}
function normForCompare(p) {
    // Windows 大小写不敏感 + 统一分隔符;末尾去分隔符。用于围栏比较的规范化。
    return path.resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}
// 记录一个用户经原生对话框选过的路径作为合法根。
//   kind='dir'(选目录,如打开/新建工程、导入素材文件夹):只把该目录树并入(不含其父,避免误放兄弟工程)。
//   kind='file'(选文件,如参考图/参考素材/保存位置):把该文件所在目录并入(覆盖「读同目录兄弟文件」=导入器列同目录图、读同目录剧本)。
function registerConsentedPath(p, kind = 'file') {
    if (typeof p !== 'string' || !p.trim())
        return;
    try {
        const abs = path.resolve(p);
        const norm = kind === 'dir' ? normForCompare(abs) : normForCompare(path.dirname(abs));
        consentedFsRoots.add(norm);
        void persistConsentedRoot(norm); // ★审批复审修:授权跨重启存活(fire-and-forget,失败不影响本次会话)
    }
    catch { /* 非法路径忽略 */ }
}
// 固定 App 自有根集合(每次裁决时实算——userData/缓存/引擎/temp 在运行期才确定,且随环境变量可变)。
//   注意:cacheRoot 的解析逻辑与 opencode-process.ts 的 cacheRoot() 对齐(FANZI_CACHE_ROOT 优先, 缺省 D 盘),
//   这里不 import 那个内部函数,直接按同规则取「常见情况」的根全集(宁可多列、不漏现有合法用法)。
function fixedAllowedRoots() {
    const roots = [];
    const push = (p) => { if (p && typeof p === 'string') {
        try {
            roots.push(normForCompare(p));
        }
        catch { /* 忽略 */ }
    } };
    try {
        push(app.getPath('userData'));
    }
    catch { /* 早于 ready 极少触发 */ } // 草稿/settings/memory/registry/projects/recent
    try {
        push(app.getPath('temp'));
    }
    catch { /* 忽略 */ } // ffmpeg 媒体 temp(os.tmpdir 同处)
    try {
        push(os.tmpdir());
    }
    catch { /* 忽略 */ }
    push(defaultCacheRoot()); // dream-assets / prompt-skills / opencode 缓存（跨平台缺省）
    try {
        push(path.join(app.getPath('userData'), 'opencode-cache'));
    }
    catch { /* 打包态无 D 盘的回落缓存根 */ }
    try {
        push(opencodeEngineRoot());
    }
    catch { /* 引擎根(.opencode/skill 等) */ }
    return roots;
}
// 把「最近项目」列表里的每个工程根也并入允许集——用户开过的工程都是合法读盘根(覆盖切工程后读其文件)。
async function recentProjectRoots() {
    try {
        const current = (await readJsonSafe(recentProjectsPath()));
        if (!Array.isArray(current))
            return [];
        return current.filter((p) => typeof p === 'string' && !!p.trim()).map(normForCompare);
    }
    catch {
        return [];
    }
}
// 核心守卫:absPath 是否落在任一允许根内(含根自身)。越界=拒。防 symlink/junction 逃逸:对存在的目标取 realpath 再比一次。
async function confineToAllowedRoots(absPath) {
    if (typeof absPath !== 'string' || !absPath.trim())
        return false;
    let resolved;
    try {
        resolved = path.resolve(absPath);
    }
    catch {
        return false;
    }
    const allowed = [...fixedAllowedRoots(), ...consentedFsRoots, ...(await recentProjectRoots()), ...(await persistedConsentedRoots())]; // ★审批复审修:并入落盘的历史授权根(跨重启)
    const within = (target) => {
        const t = normForCompare(target);
        for (const root of allowed) {
            if (!root)
                continue;
            if (t === root)
                return true;
            const rel = path.relative(root, t);
            if (rel && !rel.startsWith('..') && !path.isAbsolute(rel))
                return true;
        }
        return false;
    };
    if (!within(resolved))
        return false;
    // 纵深防 symlink/junction 逃逸:目标存在时,把「目标 realpath」对「各允许根的 realpath」再核一遍——
    //   两侧都 realpath,故「合法根的祖先目录恰好是 junction(盘符/系统重定向,如微信 junction)」会在两侧同样归一、不误拒;
    //   而「允许根内被预置链接/junction 指向根外」则 realpath 后逃出所有(已归一的)根 → 拒。realpath 同时识别 symlink 与 junction。
    try {
        const real = normForCompare(await fs.realpath(resolved));
        if (real !== normForCompare(resolved)) {
            const realRoots = [];
            for (const root of allowed) {
                try {
                    realRoots.push(normForCompare(await fs.realpath(root)));
                }
                catch {
                    realRoots.push(root);
                } // 根不存在/无权→用原值(不因复核失败而误放)
            }
            const withinReal = realRoots.some((root) => {
                if (!root)
                    return false;
                if (real === root)
                    return true;
                const rel = path.relative(root, real);
                return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
            });
            if (!withinReal)
                return false;
        }
    }
    catch { /* 不存在/无权 realpath → 以 within(resolved) 结果为准(读时自会失败返回 null/[]/false) */ }
    return true;
}
// 越界统一记一笔(节流:同一路径只 warn 一次,避免刷屏)。
const _warnedDenied = new Set();
function warnFsDenied(channel, absPath) {
    const key = `${channel}::${String(absPath)}`;
    if (_warnedDenied.has(key))
        return;
    _warnedDenied.add(key);
    console.warn(`[fs-guard] 拒绝越界路径访问 ${channel}: ${String(absPath)}（不在允许根集合内）`);
}
function localFileUrl(absPath) {
    if (typeof absPath !== 'string' || !absPath.trim())
        return '';
    try {
        return pathToFileURL(absPath).toString();
    }
    catch {
        return '';
    }
}
function isLargeDataUrl(value) {
    return typeof value === 'string' && value.startsWith('data:') && value.length > 120_000;
}
function scrubLargeDataString(value) {
    return isLargeDataUrl(value) ? '' : value;
}
function sanitizeStoredMaterial(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return value;
    const item = { ...value };
    const fileUrl = localFileUrl(item.absolutePath);
    const hasExternalFile = Boolean(fileUrl);
    if (hasExternalFile) {
        item.base64 = '';
        if (isLargeDataUrl(item.url) || !item.url)
            item.url = item.remoteUrl || fileUrl;
    }
    else {
        item.url = scrubLargeDataString(item.url);
        if (typeof item.base64 === 'string' && item.base64.length > 120_000)
            item.base64 = '';
    }
    return item;
}
function materialRuntimeUrl(value) {
    if (!value || typeof value !== 'object')
        return '';
    const item = value;
    if (typeof item.remoteUrl === 'string' && item.remoteUrl)
        return item.remoteUrl;
    const fileUrl = localFileUrl(item.absolutePath);
    if (fileUrl)
        return fileUrl;
    return typeof item.url === 'string' ? item.url : '';
}
function sanitizeReference(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return value;
    const item = { ...value };
    const fileUrl = localFileUrl(item.absolutePath);
    if (fileUrl && (isLargeDataUrl(item.url) || !item.url))
        item.url = item.remoteUrl || fileUrl;
    if (isLargeDataUrl(item.originalUrl))
        item.originalUrl = '';
    if (isLargeDataUrl(item.url))
        item.url = '';
    return item;
}
function sanitizeNodeData(data) {
    const d = data && typeof data === 'object' && !Array.isArray(data)
        ? { ...data }
        : {};
    if (Array.isArray(d.assets))
        d.assets = d.assets.map(sanitizeStoredMaterial);
    if (Array.isArray(d.upstreamReferences))
        d.upstreamReferences = d.upstreamReferences.map(sanitizeReference);
    if (Array.isArray(d.universalReferences))
        d.universalReferences = d.universalReferences.map(sanitizeReference);
    if (Array.isArray(d.assets) && d.assets.length > 0) {
        const assets = d.assets;
        const primary = assets.find((item) => item.id === d.primaryAssetId) ?? assets[0];
        const primaryUrl = materialRuntimeUrl(primary);
        const outputs = d.outputs && typeof d.outputs === 'object' && !Array.isArray(d.outputs)
            ? { ...d.outputs }
            : {};
        if (primary?.kind === 'image')
            outputs['output-image'] = primaryUrl;
        if (primary?.kind === 'video')
            outputs['output-video'] = primaryUrl;
        if (primary?.kind === 'audio')
            outputs['output-audio'] = primaryUrl;
        d.outputs = outputs;
        d.mediaBase64 = '';
        d.imageBase64 = '';
    }
    if (d.outputs && typeof d.outputs === 'object' && !Array.isArray(d.outputs)) {
        const outputs = { ...d.outputs };
        for (const key of ['output-image', 'output-video', 'output-audio'])
            outputs[key] = scrubLargeDataString(outputs[key]);
        d.outputs = outputs;
    }
    d.videoUrl = scrubLargeDataString(d.videoUrl);
    d.imageUrl = scrubLargeDataString(d.imageUrl);
    d.upstream_upstream_ref_image = scrubLargeDataString(d.upstream_upstream_ref_image);
    d.upstream_upstream_first_frame = scrubLargeDataString(d.upstream_upstream_first_frame);
    d.upstream_upstream_last_frame = scrubLargeDataString(d.upstream_upstream_last_frame);
    return d;
}
function sanitizeCanvasFile(data) {
    const source = data && typeof data === 'object' ? data : {};
    const nodes = Array.isArray(source.nodes)
        ? source.nodes.map((node) => {
            if (!node || typeof node !== 'object')
                return node;
            const item = { ...node };
            item.data = sanitizeNodeData(item.data);
            return item;
        })
        : [];
    const edges = Array.isArray(source.edges) ? source.edges : [];
    return { nodes, edges };
}
async function writeBinaryAtomic(p, base64) {
    // ★P0-D2:同款走 atomic-write.ts(open→write→sync→close→rename;FANZI_NO_FSYNC 关)。
    await atomicWriteWithFsync(p, Buffer.from(base64, 'base64'));
}
function sanitizeFilename(name) {
    return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 120) || 'media';
}
function extensionFromMime(mime) {
    if (mime.includes('png'))
        return '.png';
    if (mime.includes('jpeg') || mime.includes('jpg'))
        return '.jpg';
    if (mime.includes('webm'))
        return '.webm';
    if (mime.includes('quicktime'))
        return '.mov';
    if (mime.includes('mpeg'))
        return '.mp3';
    if (mime.includes('wav'))
        return '.wav';
    if (mime.startsWith('audio/'))
        return '.mp3';
    if (mime.startsWith('video/'))
        return '.mp4';
    return '.bin';
}
function mediaDialogFilters(kind) {
    const filters = {
        image: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
        video: [{ name: '视频', extensions: ['mp4', 'webm', 'mov', 'm4v'] }],
        audio: [{ name: '音频', extensions: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg'] }],
        // ★C7 修(2026-07-05 审B·CONFIRMED-4):'any' 加 glb/gltf ——「◇ 挂载 Blender 动作」与「⊞ 挂载精修场景 GLB」
        //   都走 dialog.openMedia('any'),不加 3D 模型扩展名等于逼用户手输文件名。同类既有场景 GLB 挂载(基线内)照抄了同款死路。
        any: [
            {
                name: '媒体素材',
                extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mov', 'm4v', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'glb', 'gltf'],
            },
        ],
    };
    return filters[kind] ?? filters.any;
}
async function readOpenedMedia(filePath) {
    const buf = await fs.readFile(filePath);
    const mime = guessMime(filePath);
    return {
        path: filePath,
        filename: path.basename(filePath),
        base64: buf.toString('base64'),
        mime,
        sizeBytes: buf.byteLength,
        kind: mediaKindFromMime(mime),
    };
}
function ffmpegPath() {
    const bundled = typeof ffmpegStatic === 'string' && ffmpegStatic
        ? ffmpegStatic.replace('app.asar', 'app.asar.unpacked')
        : '';
    return process.env.FFMPEG_PATH || bundled || 'ffmpeg';
}
function runFfmpeg(args) {
    return new Promise((resolve, reject) => {
        execFile(ffmpegPath(), args, { windowsHide: true, timeout: 900_000 }, (error, _stdout, stderr) => {
            if (error) {
                reject(new Error(`${error.message}${stderr ? `\n${stderr.slice(-1200)}` : ''}`));
                return;
            }
            resolve();
        });
    });
}
async function mediaInputToTempFile(req) {
    if (!req.input)
        throw new Error('缺少可处理的媒体输入');
    const cleanupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fanzi-media-'));
    const filename = sanitizeFilename(req.input.filename || `input${extensionFromMime(req.input.mime || '')}`);
    const inputPath = path.join(cleanupDir, filename);
    if (req.input.base64) {
        await fs.writeFile(inputPath, Buffer.from(req.input.base64, 'base64'));
        return { filePath: inputPath, cleanupDir };
    }
    if (req.input.url?.startsWith('data:')) {
        const match = req.input.url.match(/^data:([^;,]+)?;base64,(.*)$/);
        if (!match)
            throw new Error('无法解析 data URL 素材');
        await fs.writeFile(inputPath, Buffer.from(match[2], 'base64'));
        return { filePath: inputPath, cleanupDir };
    }
    if (req.input.url?.startsWith('http')) {
        const resp = await doHttpRequest({ method: 'GET', url: req.input.url, responseType: 'binary', timeoutMs: 600_000 });
        if (!resp.ok || resp.bodyType !== 'binary') {
            throw new Error(`下载媒体失败：${resp.error ?? `HTTP ${resp.status}`}`);
        }
        const body = resp.body;
        const ext = extensionFromMime(body.mime || req.input.mime || '');
        const httpInputPath = path.join(cleanupDir, sanitizeFilename(req.input.filename || `remote${ext}`));
        await fs.writeFile(httpInputPath, Buffer.from(body.base64, 'base64'));
        return { filePath: httpInputPath, cleanupDir };
    }
    throw new Error('缺少可处理的视频输入');
}
async function processMedia(req) {
    // ★尾帧续接:输入=本地视频绝对路径(必过 fs 围栏),输出=最后一帧 PNG 的 base64。
    //   走独立分支不复用 mediaInputToTempFile:该函数是给 url/base64/dataURL 输入准备"临时落盘"的,
    //   我们这里直接就地读用户已有的本地文件,ffmpeg 只往 temp 写一张小 PNG,不复制原视频。
    //   围栏必须发生在 spawn ffmpeg 之前——ffmpeg 起进程即读盘,越界视频只要跑起来就已泄漏。
    if (req.action === 'extract-last-frame') {
        const inputPath = await assertConfinedInput(req.input?.path, confineToAllowedRoots);
        const cleanupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fanzi-lastframe-'));
        try {
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const filename = `fanzi-last-${stamp}.png`;
            const outPath = path.join(cleanupDir, filename);
            await runFfmpeg(buildExtractLastFrameArgs(inputPath, outPath));
            const buf = await fs.readFile(outPath);
            return { base64: buf.toString('base64'), mime: 'image/png', filename, sizeBytes: buf.byteLength };
        }
        catch (e) {
            const err = e;
            // 上抛可读中文错(渲染端 catch 显示给用户)。ffmpeg 报错原文可能太长/含英文,只留末段线索。
            const detail = (err?.message || '').slice(-400);
            throw new Error(`尾帧提取失败:${detail || err?.name || '未知错误'}`);
        }
        finally {
            void fs.rm(cleanupDir, { recursive: true, force: true });
        }
    }
    if (req.action === 'concat-videos') {
        const inputs = req.inputs ?? [];
        if (inputs.length === 0)
            throw new Error('没有可合成的视频素材');
        const cleanupDirs = [];
        const cleanupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fanzi-concat-'));
        cleanupDirs.push(cleanupDir);
        try {
            const files = [];
            for (const [index, input] of inputs.entries()) {
                const item = await mediaInputToTempFile({
                    action: 'trim-video',
                    input: {
                        ...input,
                        filename: input.filename || `clip-${index + 1}${extensionFromMime(input.mime || 'video/mp4')}`,
                    },
                });
                cleanupDirs.push(item.cleanupDir);
                const trimStart = Math.max(0, Number(input.startSeconds ?? 0));
                const trimDuration = Number(input.durationSeconds);
                const hasTrimDuration = Number.isFinite(trimDuration) && trimDuration > 0;
                if (trimStart > 0 || hasTrimDuration) {
                    const trimmedPath = path.join(cleanupDir, `trim-${index + 1}.mp4`);
                    const copyArgs = ['-y'];
                    if (trimStart > 0)
                        copyArgs.push('-ss', String(trimStart));
                    copyArgs.push('-i', item.filePath);
                    if (hasTrimDuration)
                        copyArgs.push('-t', String(Math.max(0.1, trimDuration)));
                    copyArgs.push('-c', 'copy', '-movflags', '+faststart', trimmedPath);
                    try {
                        await runFfmpeg(copyArgs);
                    }
                    catch {
                        const transcodeArgs = ['-y'];
                        if (trimStart > 0)
                            transcodeArgs.push('-ss', String(trimStart));
                        transcodeArgs.push('-i', item.filePath);
                        if (hasTrimDuration)
                            transcodeArgs.push('-t', String(Math.max(0.1, trimDuration)));
                        transcodeArgs.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', trimmedPath);
                        await runFfmpeg(transcodeArgs);
                    }
                    files.push(trimmedPath);
                }
                else {
                    files.push(item.filePath);
                }
            }
            const listPath = path.join(cleanupDir, 'concat.txt');
            const fileList = files.map((file) => `file '${file.replace(/'/g, "'\\''")}'`).join('\n');
            await fs.writeFile(listPath, fileList, 'utf8');
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const filename = `fanzi-rough-cut-${stamp}.mp4`;
            const outPath = path.join(cleanupDir, filename);
            try {
                await runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', '-movflags', '+faststart', outPath]);
            }
            catch {
                await runFfmpeg([
                    '-y',
                    '-f',
                    'concat',
                    '-safe',
                    '0',
                    '-i',
                    listPath,
                    '-c:v',
                    'libx264',
                    '-preset',
                    'veryfast',
                    '-crf',
                    '20',
                    '-c:a',
                    'aac',
                    '-b:a',
                    '192k',
                    '-movflags',
                    '+faststart',
                    outPath,
                ]);
            }
            const buf = await fs.readFile(outPath);
            return { base64: buf.toString('base64'), mime: 'video/mp4', filename, sizeBytes: buf.byteLength };
        }
        finally {
            for (const dir of cleanupDirs)
                void fs.rm(dir, { recursive: true, force: true });
        }
    }
    const { filePath, cleanupDir } = await mediaInputToTempFile(req);
    try {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        let outPath = '';
        let mime = '';
        let filename = '';
        const seek = Math.max(0, req.timeSeconds ?? 0);
        if (req.action === 'extract-frame') {
            filename = `fanzi-frame-${stamp}.png`;
            outPath = path.join(cleanupDir, filename);
            await runFfmpeg(['-y', '-ss', String(seek), '-i', filePath, '-frames:v', '1', '-f', 'image2', outPath]);
            mime = 'image/png';
        }
        else if (req.action === 'convert-video') {
            // ★previz P2:webm(MediaRecorder 录制)→ mp4(h264+yuv420p,上游视频参考/播放器通吃)。无音轨(previz 灰模无声)。
            filename = `fanzi-conv-${stamp}.mp4`;
            outPath = path.join(cleanupDir, filename);
            await runFfmpeg(['-y', '-i', filePath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '30', '-crf', '20', '-an', '-movflags', '+faststart', outPath]);
            mime = 'video/mp4';
        }
        else if (req.action === 'extract-audio') {
            filename = `fanzi-audio-${stamp}.mp3`;
            outPath = path.join(cleanupDir, filename);
            // TTS音色锚定:可选 startSeconds/durationSeconds(≤10s)从视频裁一小段人声做角色音色锚;
            // 两者都不传时逐字等价旧行为(整段抽取)=零回归。-ss 放 -i 前=快速 seek;裁段时降单声道24k缩小体积、足够音色克隆。
            const aStart = Math.max(0, req.startSeconds ?? 0);
            const aDur = req.durationSeconds;
            const aArgs = ['-y'];
            if (aStart > 0)
                aArgs.push('-ss', String(aStart));
            aArgs.push('-i', filePath, '-vn', '-codec:a', 'libmp3lame', '-q:a', '2');
            if (aDur && aDur > 0)
                aArgs.push('-t', String(Math.min(10, Math.max(0.1, aDur))), '-ac', '1', '-ar', '24000');
            aArgs.push(outPath);
            await runFfmpeg(aArgs);
            mime = 'audio/mpeg';
        }
        else {
            filename = `fanzi-clip-${stamp}.mp4`;
            outPath = path.join(cleanupDir, filename);
            const start = Math.max(0, req.startSeconds ?? 0);
            const duration = Math.max(0.1, req.durationSeconds ?? 3);
            await runFfmpeg(['-y', '-ss', String(start), '-i', filePath, '-t', String(duration), '-c', 'copy', '-movflags', '+faststart', outPath]);
            mime = 'video/mp4';
        }
        const buf = await fs.readFile(outPath);
        return { base64: buf.toString('base64'), mime, filename, sizeBytes: buf.byteLength };
    }
    finally {
        void fs.rm(cleanupDir, { recursive: true, force: true });
    }
}
function canvasPath(rootPath, canvasId) {
    return safeCanvasPath(rootPath, canvasId);
}
function projectPath(rootPath) {
    return path.join(rootPath, 'project.json');
}
function recentProjectsPath() {
    return path.join(userDataDir(), 'recent-projects.json');
}
function createId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
// 稳定设备码:卡密设备绑定用。必须跨"重启/重装/换build/清数据"稳定,否则后端误判"换设备"要求解绑。
// 优先 Windows 注册表 MachineGuid(每个系统安装唯一、重装才变);回退 主机名+平台+架构+首个 MAC。
// 哈希后返回(fz-<sha256前32位>),不外泄原始机器码。
let _stableDeviceId;
async function getStableDeviceId() {
    if (_stableDeviceId)
        return _stableDeviceId;
    let raw = '';
    if (process.platform === 'win32') {
        raw = await new Promise((resolve) => {
            execFile('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { windowsHide: true }, (err, stdout) => {
                if (err || !stdout) {
                    resolve('');
                    return;
                }
                const m = /MachineGuid\s+REG_SZ\s+([0-9A-Fa-f-]+)/.exec(stdout);
                resolve(m?.[1] ?? '');
            });
        });
    }
    if (!raw) {
        const ifaces = os.networkInterfaces();
        let mac = '';
        for (const list of Object.values(ifaces)) {
            for (const ni of list ?? []) {
                if (!ni.internal && ni.mac && ni.mac !== '00:00:00:00:00:00') {
                    mac = ni.mac;
                    break;
                }
            }
            if (mac)
                break;
        }
        raw = `${os.hostname()}|${os.platform()}|${os.arch()}|${mac}`;
    }
    _stableDeviceId = 'fz-' + crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
    return _stableDeviceId;
}
async function loadProjectMeta(rootPath) {
    const meta = await readJsonSafe(projectPath(rootPath));
    if (!meta || typeof meta !== 'object')
        return null;
    const m = meta;
    const contentModel = m.contentModel === 'scene_segments_v1' ? m.contentModel : undefined;
    const rawCanvases = Array.isArray(m.canvases) ? m.canvases : [];
    const canvases = rawCanvases.map((c, i) => {
        if (typeof c === 'string')
            return { id: c, name: `画布 ${i + 1}` };
        const item = c;
        return {
            id: String(item.id ?? createId('canvas')),
            name: String(item.name ?? `画布 ${i + 1}`),
        };
    });
    // 自愈:扫 canvases/ 目录,把磁盘上"有内容、但 project.json 没引用"的画布重新挂回来。
    // 防 project.json 曾被覆盖/损坏导致画布"丢失"(文件其实都还在)。只找回非空画布,空文件跳过免堆垃圾。
    // 无"删画布"接口 → 孤儿只可能来自覆盖,不会误复活已删画布。
    const known = new Set(canvases.map((c) => c.id));
    try {
        const files = await fs.readdir(path.join(rootPath, 'canvases'));
        let recovered = 0;
        for (const f of files) {
            if (!f.toLowerCase().endsWith('.json'))
                continue;
            const id = f.slice(0, -5);
            if (known.has(id))
                continue;
            const data = await readJsonSafe(canvasPath(rootPath, id));
            const nodes = data?.nodes;
            if (Array.isArray(nodes) && nodes.length > 0) {
                recovered += 1;
                canvases.push({ id, name: `恢复画布 ${recovered}` });
                known.add(id);
            }
        }
        if (recovered > 0)
            console.log(`[project] 自愈:为 ${rootPath} 找回 ${recovered} 个孤儿画布`);
    }
    catch { /* 没有 canvases 目录就算了 */ }
    return {
        name: typeof m.name === 'string' ? m.name : path.basename(rootPath),
        createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
        lastOpenedAt: typeof m.lastOpenedAt === 'string' ? m.lastOpenedAt : new Date().toISOString(),
        ...(contentModel ? { contentModel } : {}),
        canvases,
    };
}
function runFfmpegCapture(args) {
    return new Promise((resolve, reject) => {
        execFile(ffmpegPath(), args, { windowsHide: true, timeout: 900_000, maxBuffer: 64 * 1024 * 1024 }, (error, _stdout, stderr) => {
            if (error) {
                reject(new Error(`${error.message}${stderr ? `\n${stderr.slice(-2000)}` : ''}`));
                return;
            }
            resolve(stderr || '');
        });
    });
}
async function assertConfinedOutput(absPath) {
    if (typeof absPath !== 'string' || !absPath.trim())
        throw new Error('视频裁剪:缺少输出路径');
    if (!(await confineToAllowedRoots(absPath))) {
        const safeHint = absPath.split(/[\\/]/).pop() || '<path>';
        throw new Error(`视频裁剪:输出路径不在允许根内(拒写:${safeHint})`);
    }
    return absPath;
}
// 「最近项目」上限放宽到 100(原来 10 → 旧工程被挤出视图)。仍去重、最新置顶,只是不再砍到 10。
const RECENT_PROJECTS_CAP = 100;
async function addRecentProject(rootPath) {
    const current = (await readJsonSafe(recentProjectsPath()));
    const next = [rootPath, ...(Array.isArray(current) ? current.filter((p) => p !== rootPath) : [])].slice(0, RECENT_PROJECTS_CAP);
    await writeJsonAtomic(recentProjectsPath(), next);
}
// 「项目最后修改时间」(只读):优先 project.json 里的 lastOpenedAt(再退 createdAt),
//   都没有/无效则回落 fs.stat project.json 的 mtime,再不行用文件夹 mtime。取不到一律 0(渲染端不显示时间)。
//   纯只读:仅 readJsonSafe + fs.stat,绝不写盘。
async function projectMtimeMs(rootPath) {
    try {
        const meta = (await readJsonSafe(projectPath(rootPath)));
        const iso = (typeof meta?.lastOpenedAt === 'string' && meta.lastOpenedAt)
            || (typeof meta?.createdAt === 'string' && meta.createdAt) || '';
        if (iso) {
            const t = new Date(iso).getTime();
            if (!isNaN(t))
                return t;
        }
    }
    catch { /* 读不到 meta → 下面退 stat */ }
    try {
        return (await fs.stat(projectPath(rootPath))).mtimeMs;
    }
    catch { /* 没有 project.json */ }
    try {
        return (await fs.stat(rootPath)).mtimeMs;
    }
    catch { /* 文件夹也读不到 */ }
    return 0;
}
// ★只读扫描:从「最近项目」推出它们的父目录集合(如 D:\.ai视频),逐个父目录 readdir,
//   凡子文件夹含 project.json 标记 = 一个工程 → 并入。这样被 recent 上限挤掉的旧工程(阿尔法2~5 等)自动重现。
//   纯只读:只 readdir + 判 project.json 存在,绝不删/改/移动任何项目文件。任何父目录读不动 → 静默跳过。
//   返回 [{ rootPath, mtime }]:recent 原最近顺序置顶(各带 mtime 供渲染端显示),新发现旧工程按 mtime 倒序接其后。
async function scanAllProjectRoots(recent) {
    const recentKeys = new Set(); // 已在 recent 里的(保留 recent 原顺序置顶)
    const recentList = [];
    for (const p of recent) {
        if (typeof p !== 'string' || !p.trim())
            continue;
        const key = normForCompare(p);
        if (recentKeys.has(key))
            continue;
        recentKeys.add(key);
        recentList.push(p);
    }
    // 父目录集合:每个 recent 工程的上一级目录(去重)
    const parents = new Map();
    for (const p of recentList) {
        try {
            const parent = path.dirname(p);
            if (parent && parent !== p)
                parents.set(normForCompare(parent), parent);
        }
        catch { /* 路径异常跳过 */ }
    }
    // 逐父目录只读扫描子文件夹,含 project.json 即算工程;非 recent 的新发现项带 mtime 以便按最近修改排序。
    const scanned = new Map();
    for (const parent of parents.values()) {
        let entries;
        try {
            entries = await fs.readdir(parent, { withFileTypes: true });
        }
        catch {
            continue;
        } // 父目录不可读 → 静默跳过(不报错不卡)
        for (const ent of entries) {
            if (!ent.isDirectory())
                continue;
            const childRoot = path.join(parent, ent.name);
            const key = normForCompare(childRoot);
            if (recentKeys.has(key) || scanned.has(key))
                continue;
            try {
                const ok = await readJsonSafe(projectPath(childRoot)); // 只读判标记文件
                if (!ok)
                    continue;
                let mtime = 0;
                try {
                    mtime = (await fs.stat(projectPath(childRoot))).mtimeMs;
                }
                catch { /* 取不到时间按 0 */ }
                scanned.set(key, { rootPath: childRoot, mtime });
            }
            catch { /* 单个子目录判定失败跳过 */ }
        }
    }
    // recent(原最近顺序)置顶,各带 mtime;新发现的旧工程按 mtime 倒序接其后。
    const recentWithMtime = [];
    for (const p of recentList)
        recentWithMtime.push({ rootPath: p, mtime: await projectMtimeMs(p) });
    const rediscovered = Array.from(scanned.values()).sort((a, b) => b.mtime - a.mtime);
    return [...recentWithMtime, ...rediscovered];
}
function registerIpcHandlers() {
    // 1. HTTP proxy
    ipcMain.handle('http:request', async (_e, req) => doHttpRequest(req));
    // ★P1-1(2026-07-05·对抗审批 P1)——SSRF 逃生门:渲染端把用户已配置的本机端点 host:port 集推给主进程。
    //   零落盘、纯内存态(重启后由渲染端重推)。169.254 云元数据段无条件拒(即使在白名单里)。
    //   典型消费者:renderer/src/ai/externalTools.ts(用户配的 endpoint) + providers baseUrl 的 host:port。
    ipcMain.handle('sec:setPrivateHostAllowlist', async (_e, list) => {
        setPrivateHostAllowlist(list);
        return { ok: true, size: privateHostAllowlist.size };
    });
    // 2. 工程对话框
    ipcMain.handle('dialog:openProject', async () => {
        const options = {
            title: '选择或新建工程文件夹',
            properties: ['openDirectory', 'createDirectory'],
        };
        const r = mainWindow
            ? await dialog.showOpenDialog(mainWindow, options)
            : await dialog.showOpenDialog(options);
        if (r.canceled || r.filePaths.length === 0)
            return null;
        // ★安全:用户经原生选择器显式选的目录=对其授权——并入 fs 围栏允许根
        //   (这条同时承载「打开/新建工程」与「导入现成素材文件夹」=assetImporter 走它,故被选的根可被 fs:listDir/readBinary 读)。
        registerConsentedPath(r.filePaths[0], 'dir');
        return r.filePaths[0];
    });
    ipcMain.handle('dialog:openImage', async () => {
        const r = await dialog.showOpenDialog({
            title: '选择图片',
            properties: ['openFile'],
            filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
        });
        if (r.canceled || r.filePaths.length === 0)
            return null;
        registerConsentedPath(r.filePaths[0]); // 用户选的图片→其所在目录并入允许根(后续就地重读同图/同目录素材不被围栏拦)
        const buf = await fs.readFile(r.filePaths[0]);
        return {
            path: r.filePaths[0],
            filename: path.basename(r.filePaths[0]),
            base64: buf.toString('base64'),
            mime: guessMime(r.filePaths[0]),
            sizeBytes: buf.byteLength,
        };
    });
    ipcMain.handle('dialog:openMedia', async (_e, kind = 'any') => {
        const r = await dialog.showOpenDialog({
            title: '选择参考素材',
            properties: ['openFile'],
            filters: mediaDialogFilters(kind),
        });
        if (r.canceled || r.filePaths.length === 0)
            return null;
        registerConsentedPath(r.filePaths[0]); // 用户选的参考素材→并入允许根
        return readOpenedMedia(r.filePaths[0]);
    });
    ipcMain.handle('dialog:openVideoPath', async () => {
        const r = await dialog.showOpenDialog({
            title: '选择原视频（只读取路径，不把整部视频载入内存）',
            properties: ['openFile'],
            filters: mediaDialogFilters('video'),
        });
        if (r.canceled || r.filePaths.length === 0)
            return null;
        const filePath = r.filePaths[0];
        registerConsentedPath(filePath);
        const stat = await fs.stat(filePath);
        return { path: filePath, filename: path.basename(filePath), mime: guessMime(filePath), sizeBytes: stat.size };
    });
    ipcMain.handle('dialog:openVideoPaths', async () => {
        const r = await dialog.showOpenDialog({
            title: 'Select source videos for batch reclone',
            properties: ['openFile', 'multiSelections'],
            filters: mediaDialogFilters('video'),
        });
        if (r.canceled || r.filePaths.length === 0)
            return [];
        const result = [];
        for (const filePath of r.filePaths) {
            registerConsentedPath(filePath);
            const stat = await fs.stat(filePath);
            result.push({ path: filePath, filename: path.basename(filePath), mime: guessMime(filePath), sizeBytes: stat.size });
        }
        return result;
    });
    ipcMain.handle('dialog:openMediaMany', async (_e, kind = 'any') => {
        const r = await dialog.showOpenDialog({
            title: '选择参考素材',
            properties: ['openFile', 'multiSelections'],
            filters: mediaDialogFilters(kind),
        });
        if (r.canceled || r.filePaths.length === 0)
            return [];
        const result = [];
        for (const filePath of r.filePaths) {
            registerConsentedPath(filePath);
            result.push(await readOpenedMedia(filePath));
        }
        return result;
    });
    ipcMain.handle('dialog:saveBinary', async (_e, req) => {
        const r = await dialog.showSaveDialog({
            title: '保存文件',
            defaultPath: req.defaultFilename || 'fanzi-output.bin',
            filters: req.filters ?? [{ name: 'All Files', extensions: ['*'] }],
        });
        if (r.canceled || !r.filePath)
            return null;
        registerConsentedPath(r.filePath); // 用户选的保存位置→并入允许根(保存后渲染端再读它/同目录不被拦)
        await writeBinaryAtomic(r.filePath, req.base64);
        return r.filePath;
    });
    ipcMain.handle('media:process', async (_e, req) => processMedia(req));
    ipcMain.handle('video-reclone:analyze', async (_e, req) => {
        const inputPath = await assertConfinedInput(req?.inputPath, confineToAllowedRoots);
        const stderr = await runFfmpegCapture(buildSceneDetectArgs(inputPath, req?.sceneThreshold ?? 0.35));
        return parseSceneDetectOutput(stderr, req?.minShotDurationSec ?? 1);
    });
    ipcMain.handle('video-reclone:clip', async (_e, req) => {
        try {
            const inputPath = await assertConfinedInput(req?.inputPath, confineToAllowedRoots);
            const outputPath = await assertConfinedOutput(req?.outputPath);
            assertClipRange(req?.startSeconds, req?.durationSeconds);
            await fs.mkdir(path.dirname(outputPath), { recursive: true });
            try {
                await runFfmpeg(buildClipArgs(inputPath, outputPath, req.startSeconds, req.durationSeconds));
            }
            catch {
                await runFfmpeg(buildTranscodeClipArgs(inputPath, outputPath, req.startSeconds, req.durationSeconds));
            }
            return { ok: true, path: outputPath };
        }
        catch (e) {
            const detail = (e?.message || '未知错误').slice(-500);
            return { ok: false, error: `视频裁剪失败:${detail}` };
        }
    });
    ipcMain.handle('video-reclone:frame', async (_e, req) => {
        try {
            const inputPath = await assertConfinedInput(req?.inputPath, confineToAllowedRoots);
            const outputPath = await assertConfinedOutput(req?.outputPath);
            await fs.mkdir(path.dirname(outputPath), { recursive: true });
            await runFfmpeg(buildFrameArgs(inputPath, outputPath, req.timeSeconds));
            return { ok: true, path: outputPath };
        }
        catch (e) {
            const detail = (e?.message || '未知错误').slice(-500);
            return { ok: false, error: `视频抽帧失败:${detail}` };
        }
    });
    // ★交付端·集维度#15a-2:mux 音频(TTS 逐镜配音 + 可选 BGM)。
    //   拿到已拼好的整片 mp4 + 音轨数组(路径+offset+volume),经 ffmpeg filter_complex 混流为「第N集_有声.mp4」。
    //   -c:v copy 不重编码=秒级;-c:a aac 192k 兼容折中;-shortest 让片长=视频轨(BGM 更长会切,TTS 更短由 amix 补 0)。
    //   返回 { ok, path } 让渲染层继续走 reveal;不来回搬 base64(音频短、视频大,IPC 传播浪费内存)。
    //   围栏:视频/音轨/输出三条路径必过 confineToAllowedRoots(与 fs 桥同一裁决)。
    ipcMain.handle('media:mux-audio', async (_e, req) => {
        try {
            // 参数校验(结构 + 数值边界)在 assertMuxPathsConfined 之前跑,防用户传 null.audioTracks 时下面循环访问越界。
            // buildMuxAudioArgs 内部会再兜一次 validateMuxRequest,重复校验对性能无影响、防误。
            await assertMuxPathsConfined(req, confineToAllowedRoots);
            const args = buildMuxAudioArgs(req);
            await runFfmpeg(args);
            return { ok: true, path: req.outputPath };
        }
        catch (e) {
            const err = e;
            const detail = (err?.message || '').slice(-400);
            return { ok: false, error: `mux 音频失败:${detail || err?.name || '未知错误'}` };
        }
    });
    // 共享的建工程主体(project:create 与 project:createInDefaultRoot 复用)。
    // 防数据丢失:若目标文件夹已是工程(project.json 存在),绝不覆盖——改为加载已有工程。
    // 否则对着已有项目文件夹"新建",会冲掉 project.json、把已有画布甩成孤儿(用户感知为"数据没了")。
    async function requireAllowedProjectRoot(rootPath) {
        if (typeof rootPath !== 'string' || !(await confineToAllowedRoots(rootPath)))
            throw new Error('工程目录未获授权，请通过“打开工程”选择目录');
    }
    async function createProjectAt(rootPath, name) {
        await requireAllowedProjectRoot(rootPath);
        registerConsentedPath(rootPath, 'dir');
        const existing = await loadProjectMeta(rootPath);
        if (existing) {
            await addRecentProject(rootPath);
            return { rootPath, meta: existing };
        }
        await ensureDir(path.join(rootPath, 'canvases'));
        await ensureDir(path.join(rootPath, 'assets', 'images'));
        await ensureDir(path.join(rootPath, 'assets', 'videos'));
        const now = new Date().toISOString();
        const firstCanvas = { id: createId('canvas'), name: '画布 1' };
        const meta = {
            name: name.trim() || path.basename(rootPath),
            createdAt: now,
            lastOpenedAt: now,
            contentModel: 'scene_segments_v1',
            canvases: [firstCanvas],
        };
        await writeJsonAtomic(projectPath(rootPath), meta);
        await writeJsonAtomic(canvasPath(rootPath, firstCanvas.id), { nodes: [], edges: [] });
        await addRecentProject(rootPath);
        return { rootPath, meta };
    }
    ipcMain.handle('project:create', async (_e, rootPath, name) => createProjectAt(rootPath, name));
    // 批量1.5·改进1:免弹文件夹对话框的新建——软件数据目录下按名字自动建工程目录。
    // name 留空由渲染端传时间戳;非法字符替换为 _;同名已是工程 → 报错让用户换名(不静默打开,避免误入旧项目)。
    ipcMain.handle('project:createInDefaultRoot', async (_e, name) => {
        const base = path.join(app.getPath('userData'), 'projects');
        await ensureDir(base);
        const safe = sanitizeProjectDirectoryName(name);
        if (!safe)
            throw new Error('项目名为空');
        const rootPath = path.join(base, safe);
        if (await loadProjectMeta(rootPath))
            throw new Error(`已存在同名项目「${safe}」,请换个名字`);
        return createProjectAt(rootPath, safe);
    });
    // 批量1.5·改进2:最近项目带元信息(名称/创建/最后打开时间)。只读,不写盘、不动 recent 顺序。
    //   不再 slice(0,10):recent 上限已放宽,这里返回全部 recent 的元信息。
    ipcMain.handle('project:listRecentDetailed', async () => {
        const current = (await readJsonSafe(recentProjectsPath()));
        const roots = Array.isArray(current) ? current : [];
        const out = [];
        for (const rootPath of roots) {
            const meta = await loadProjectMeta(rootPath).catch(() => null);
            out.push(meta
                ? { rootPath, name: meta.name, createdAt: meta.createdAt, lastOpenedAt: meta.lastOpenedAt }
                : { rootPath });
        }
        return out;
    });
    // ★「我的项目」全量:recent ∪ 父目录扫描结果(只读)。
    //   被 recent 上限挤掉的旧工程(阿尔法2~5 等)从此自动重现。绝不删/改/移动任何项目文件。
    //   扫描失败时静默回落到只返回 recent(不报错不卡)。返回路径列表(渲染端再走 listRecentDetailed 取名字/时间)。
    //   返回 [{ rootPath, mtime }](mtime=最后修改时间,渲染端显示+排序);扫描失败回落只显 recent(各带 mtime)。
    ipcMain.handle('project:listAll', async () => {
        const current = (await readJsonSafe(recentProjectsPath()));
        const recent = Array.isArray(current) ? current.filter((p) => typeof p === 'string' && !!p.trim()) : [];
        try {
            return await scanAllProjectRoots(recent);
        }
        catch {
            // 扫描整体失败 → 回落只显 recent(仍各带 mtime,保持返回结构一致)
            const out = [];
            for (const p of recent)
                out.push({ rootPath: p, mtime: await projectMtimeMs(p).catch(() => 0) });
            return out;
        }
    });
    ipcMain.handle('project:load', async (_e, rootPath) => {
        await requireAllowedProjectRoot(rootPath);
        const meta = await loadProjectMeta(rootPath);
        if (!meta)
            return null;
        // ★安全:已校验为有效工程(含 project.json)→ 并入 fs 围栏允许根,确保「当前打开的工程」目录树读盘不被拦
        //   (与 recent-projects.json 互为冗余:这条让刚打开即生效,不依赖 recent 落盘时机)。
        registerConsentedPath(rootPath, 'dir');
        if (meta.contentModel) {
            meta.lastOpenedAt = new Date().toISOString();
            await writeJsonAtomic(projectPath(rootPath), meta);
        }
        await addRecentProject(rootPath);
        return { rootPath, meta };
    });
    ipcMain.handle('project:saveCanvas', async (_e, rootPath, canvasId, data) => {
        await requireAllowedProjectRoot(rootPath);
        await writeJsonAtomic(canvasPath(rootPath, canvasId), sanitizeCanvasFile(data));
        await addRecentProject(rootPath);
        return true;
    });
    ipcMain.handle('project:loadCanvas', async (_e, rootPath, canvasId) => {
        await requireAllowedProjectRoot(rootPath);
        return sanitizeCanvasFile((await readJsonSafe(canvasPath(rootPath, canvasId))) ?? { nodes: [], edges: [] });
    });
    ipcMain.handle('project:createCanvas', async (_e, rootPath, name) => {
        await requireAllowedProjectRoot(rootPath);
        const meta = await loadProjectMeta(rootPath);
        if (!meta)
            throw new Error('工程不存在或 project.json 无效');
        const canvas = { id: createId('canvas'), name: name.trim() || `画布 ${meta.canvases.length + 1}` };
        meta.canvases.push(canvas);
        meta.lastOpenedAt = new Date().toISOString();
        await writeJsonAtomic(projectPath(rootPath), meta);
        await writeJsonAtomic(canvasPath(rootPath, canvas.id), { nodes: [], edges: [] });
        await addRecentProject(rootPath);
        return { meta, canvas };
    });
    ipcMain.handle('project:listRecent', async () => {
        // 不再 slice(0,10):recent 上限已放宽到 100,返回全部最近工程。
        const current = (await readJsonSafe(recentProjectsPath()));
        return Array.isArray(current) ? current : [];
    });
    // 从「最近项目」列表移除(不删磁盘文件)。返回新列表。
    ipcMain.handle('project:removeRecent', async (_e, rootPath) => {
        const current = (await readJsonSafe(recentProjectsPath()));
        const next = (Array.isArray(current) ? current : []).filter((p) => p !== rootPath);
        await writeJsonAtomic(recentProjectsPath(), next);
        return next;
    });
    // 彻底删除项目文件夹(不可恢复)。安全护栏:仅当路径够深(≥2 段)且确实是含 project.json 的工程时才删,绝不删盘符根/系统目录。
    ipcMain.handle('project:deleteFolder', async (_e, rootPath) => {
        const rp = String(rootPath || '').trim();
        const segs = rp.split(/[\\/]/).filter(Boolean);
        const isProject = Boolean(await readJsonSafe(projectPath(rp)));
        let deleted = false;
        if (rp && segs.length >= 2 && isProject) {
            try {
                await fs.rm(rp, { recursive: true, force: true });
                deleted = true;
            }
            catch { /* 删失败也继续从列表移除 */ }
        }
        const current = (await readJsonSafe(recentProjectsPath()));
        const next = (Array.isArray(current) ? current : []).filter((p) => p !== rp);
        await writeJsonAtomic(recentProjectsPath(), next);
        return { deleted, recent: next };
    });
    // 3. 工程 JSON CRUD
    // ★安全:这组通用 fs 句柄入口先过 confineToAllowedRoots 路径围栏(B22 评审 blocker)——
    //   渲染端传的 absPath 不可信,越界统一拒(按各句柄返回类型回 null/[]/false)+ 记一笔 warn。
    //   写句柄(writeJson/writeBinary/mkdir)沿用既有调用方(autoStore/concat 落 exports、settings 等都在允许根内),
    //   同样过守卫,杜绝渲染端拿写句柄越界落盘。
    ipcMain.handle('fs:readJson', async (_e, absPath) => {
        if (!(await confineToAllowedRoots(absPath))) {
            warnFsDenied('fs:readJson', absPath);
            return null;
        }
        return readJsonSafe(absPath);
    });
    // fs:readBinary:大文件无 size 预检会内存尖峰(整文件读入 + base64≈1.33x;用户机 40GB 红线)。
    //   先 stat 取 size,超阈值(统一 8MB)直接回 { tooLarge:true, sizeBytes } 不读盘,由渲染端提示「文件较大,不就地预览」。
    ipcMain.handle('fs:readBinary', async (_e, absPath) => {
        if (!(await confineToAllowedRoots(absPath))) {
            warnFsDenied('fs:readBinary', absPath);
            return null;
        }
        try {
            const st = await fs.stat(absPath);
            if (st.isFile() && st.size > FS_READ_BINARY_MAX_BYTES) {
                return { tooLarge: true, sizeBytes: st.size, mime: guessMime(absPath) };
            }
        }
        catch {
            return null; // stat 失败(不存在/无权)→ 与原 readFile 失败同样返回 null
        }
        try {
            const buf = await fs.readFile(absPath);
            return { base64: buf.toString('base64'), mime: guessMime(absPath), sizeBytes: buf.byteLength };
        }
        catch {
            return null;
        }
    });
    ipcMain.handle('fs:writeJson', async (_e, absPath, data) => {
        if (!(await confineToAllowedRoots(absPath))) {
            warnFsDenied('fs:writeJson', absPath);
            return false;
        }
        await writeJsonAtomic(absPath, data);
        return true;
    });
    // ★P0-R2B-D3(2026-07-05·线1)——sync 版 writeJson 兜底桥。用途见 confineToAllowedRootsSync/writeJsonAtomicSync 注释。
    //   ipcMain.on + event.returnValue 是 sendSync 的应答形态(不是 handle);ipcMain 里 sync 通道抛错会同步透传给渲染端,
    //   全路径 try/catch 保 sync handler 绝不 throw(否则渲染端 sendSync 抛错触发 fanzi.fs.writeJsonSync 兜底分支)。
    //   越界 → { ok:false, denied:true }(区别于 write 失败的 { ok:false, error })。零回退语义:此通道不做防回退守卫,
    //   常规写全走异步 fs:writeJson,只在退出前作为兜底调用。
    ipcMain.on('fs:writeJsonSync', (event, absPath, data) => {
        try {
            const allowedRoots = [...fixedAllowedRoots(), ...consentedFsRoots];
            if (!confineToAllowedRootsSync(absPath, allowedRoots)) {
                warnFsDenied('fs:writeJsonSync', absPath);
                event.returnValue = { ok: false, denied: true };
                return;
            }
            writeJsonAtomicSync(absPath, data);
            event.returnValue = { ok: true };
        }
        catch (e) {
            event.returnValue = { ok: false, error: e?.message || String(e) };
        }
    });
    ipcMain.handle('fs:writeBinary', async (_e, absPath, base64) => {
        if (!(await confineToAllowedRoots(absPath))) {
            warnFsDenied('fs:writeBinary', absPath);
            return false;
        }
        await writeBinaryAtomic(absPath, base64);
        return true;
    });
    ipcMain.handle('fs:listDir', async (_e, absPath) => {
        if (!(await confineToAllowedRoots(absPath))) {
            warnFsDenied('fs:listDir', absPath);
            return [];
        }
        try {
            const items = await fs.readdir(absPath, { withFileTypes: true });
            return items.map((it) => ({ name: it.name, isDir: it.isDirectory() }));
        }
        catch {
            return [];
        }
    });
    ipcMain.handle('fs:stat', async (_e, absPath) => {
        if (!(await confineToAllowedRoots(absPath))) {
            warnFsDenied('fs:stat', absPath);
            return null;
        }
        try {
            const s = await fs.stat(absPath);
            // ★R2B 反审批修(2026-07-05·线3·P2):补 mtimeMs,让 PolyHaven 缓存 evict 真按访问时间排序(旧接 listDir 只有名字→按 NTFS
            //   字母序删,可能优先删最常用资产;审批钉的雷)。既有旧调用只 { exists,isFile,isDir,sizeBytes } 解构 → 新增字段无回归。
            return { exists: true, isFile: s.isFile(), isDir: s.isDirectory(), sizeBytes: s.size, mtimeMs: s.mtimeMs };
        }
        catch {
            return null;
        }
    });
    ipcMain.handle('fs:exists', async (_e, absPath) => {
        if (!(await confineToAllowedRoots(absPath))) {
            warnFsDenied('fs:exists', absPath);
            return false;
        }
        try {
            await fs.access(absPath);
            return true;
        }
        catch {
            return false;
        }
    });
    ipcMain.handle('fs:mkdir', async (_e, absPath) => {
        // 安全围栏:与其余 7 个 fs 通道一致,只允许在允许根内建目录(防恶意渲染端越界建目录)
        if (!(await confineToAllowedRoots(absPath))) {
            warnFsDenied('fs:mkdir', absPath);
            return false;
        }
        await ensureDir(absPath);
        return true;
    });
    // ★P0-R2B 线3(2026-07-05·PolyHaven 缓存 LRU)——受限删桥 fs:rmdirIn:
    //   历史:previzAssetFetch.checkPolyhavenCacheSize 写了但零调用;downloadPolyhavenGlb 前后无预算判断,
    //         缓存落 userData/previz-assets/polyhaven/(常在 C 盘 userData 或用户所选项目盘),重度用户 1 年可到 10-30GB。
    //   修法:①开一条专用受限删桥,而非放开通用 fs:unlink——桥内**双围栏**:先过 confineToAllowedRoots(与既有 8 桥同款),
    //         再夹紧目标必须落在 userData/previz-assets/polyhaven/<slug>/ 子路径(前缀比较基于 normForCompare,
    //         防大小写/分隔符逃逸);②只删单个 slug 目录内的文件(即 depth<=2 的孙节点),父路径 previz-assets/polyhaven
    //         本身或 userData 根不允许删——纵深防误清整盘;③realpath 复核 symlink/junction 逃逸,与 confineToAllowedRoots 同款。
    //   fail-safe:任一环节失败=返回 false,不阻断产线;真删走 fs.rm({recursive:true})——因单文件多贴图/bin,slug 目录树整删更净;
    //             但递归删仅在被夹紧到「userData/previz-assets/polyhaven/<slug>」这一层才放行,再深也可以(比如 <slug>/textures/x.png)。
    ipcMain.handle('fs:rmdirIn', async (_e, absPath) => {
        if (typeof absPath !== 'string' || !absPath.trim()) {
            warnFsDenied('fs:rmdirIn', absPath);
            return false;
        }
        // 第一道围栏:通用允许根
        if (!(await confineToAllowedRoots(absPath))) {
            warnFsDenied('fs:rmdirIn', absPath);
            return false;
        }
        // 第二道围栏:必须严格落在 userData/previz-assets/polyhaven/ 之下,且不是 polyhaven 根本身
        let root;
        try {
            root = normForCompare(path.join(app.getPath('userData'), 'previz-assets', 'polyhaven'));
        }
        catch {
            return false;
        }
        let target;
        try {
            target = normForCompare(path.resolve(absPath));
        }
        catch {
            return false;
        }
        if (target === root) {
            warnFsDenied('fs:rmdirIn:root', absPath);
            return false;
        } // 拒删 polyhaven 根本身
        const rel = path.relative(root, target);
        if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
            warnFsDenied('fs:rmdirIn:outside', absPath);
            return false;
        }
        // 第三道围栏:realpath 复核 symlink/junction 逃逸(与 confineToAllowedRoots 同款范式)
        try {
            const realTarget = normForCompare(await fs.realpath(path.resolve(absPath)));
            const realRoot = await (async () => { try {
                return normForCompare(await fs.realpath(path.join(app.getPath('userData'), 'previz-assets', 'polyhaven')));
            }
            catch {
                return root;
            } })();
            if (realTarget === realRoot) {
                warnFsDenied('fs:rmdirIn:real-root', absPath);
                return false;
            }
            const relReal = path.relative(realRoot, realTarget);
            if (!relReal || relReal.startsWith('..') || path.isAbsolute(relReal)) {
                warnFsDenied('fs:rmdirIn:real-outside', absPath);
                return false;
            }
        }
        catch { /* realpath 失败(不存在)按 within(rel) 结果放行；rm 自会失败返回 false */ }
        try {
            await fs.rm(path.resolve(absPath), { recursive: true, force: true });
            return true;
        }
        catch (e) {
            console.warn(`[fs:rmdirIn] 删失败 ${absPath}:`, e?.message || e);
            return false;
        }
    });
    // M7-S1:.docx → 纯文本(供导入现成剧本)。返回 {ok,text}/{ok:false,error}。
    ipcMain.handle('doc:extractText', async (_e, absPath) => {
        try {
            return { ok: true, text: await extractDocxText(absPath) };
        }
        catch (e) {
            return { ok: false, error: e.message };
        }
    });
    // 3.5 啊机原生 skill 落盘桥（M4 物理目录）——读写 <引擎根>/.opencode/skill/<名>/SKILL.md。
    //     **主进程锚定引擎根**(opencodeEngineRoot，与 serve 的 cwd 同源)，渲染端只传「目录名 + 内容」，
    //     绝不让渲染端传绝对路径——纵深防路径穿越：目录名只许单层、无分隔符/无 ../无盘符/无控制字符，
    //     且 resolve 后必须仍是 skill 根的直接子目录。这样「App 写进去的 skill」= 「啊机实际扫描的 skill」永不分叉。
    const skillRootDir = () => path.join(opencodeEngineRoot(), '.opencode', 'skill');
    // Windows 保留设备名：写它们会被重定向到字符设备 → 建不成又删不净的「幽灵技能」（含带扩展名形式 CON.txt）。
    const RESERVED_WIN_NAMES = /^(con|prn|aux|nul|com[0-9]|lpt[0-9]|clock\$)(\.|$)/i;
    const safeSkillDir = (dirName) => {
        if (typeof dirName !== 'string')
            return null;
        const raw = dirName.trim();
        if (!raw)
            return null;
        // 字符黑名单：路径分隔符 / 上跳 / NUL / 盘符前缀。
        if (/[\\/]/.test(raw) || raw.includes('..') || raw.includes('\x00') || /^[a-zA-Z]:/.test(raw))
            return null;
        // 尾随空格/点：Windows 静默吞掉 → 「传入名」≠「磁盘名」，造成覆盖/误删碰撞。直接拒。
        if (/[ .]$/.test(raw))
            return null;
        if (RESERVED_WIN_NAMES.test(raw))
            return null;
        const root = skillRootDir();
        const resolved = path.resolve(root, raw);
        const rel = path.relative(root, resolved);
        if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel) || rel.includes(path.sep))
            return null;
        // 纵深：解析后的真实目录名必须逐字等于入参，杜绝任何归一化导致的隐式碰撞。
        if (path.basename(resolved) !== raw)
            return null;
        return resolved;
    };
    // 写/删前拒绝符号链接/junction（纵深防御：防 skill 根内被预置链接指向根外、被跟随写/删到根外）。
    const skillDirIsLink = async (dir) => {
        try {
            return (await fs.lstat(dir)).isSymbolicLink();
        }
        catch {
            return false; // 不存在 = 正常（新建）
        }
    };
    ipcMain.handle('skill:listNative', async () => {
        const root = skillRootDir();
        try {
            const items = await fs.readdir(root, { withFileTypes: true });
            const out = [];
            for (const it of items) {
                if (!it.isDirectory())
                    continue;
                try {
                    const content = await fs.readFile(path.join(root, it.name, 'SKILL.md'), 'utf8');
                    out.push({ dir: it.name, content });
                }
                catch { /* 该目录无 SKILL.md → 跳过(非 skill 目录) */ }
            }
            return out;
        }
        catch {
            return []; // skill 根不存在(引擎未初始化/无目录) → 空，不报错
        }
    });
    ipcMain.handle('skill:writeNative', async (_e, dirName, content) => {
        const dir = safeSkillDir(dirName);
        if (!dir)
            return { ok: false, error: '非法的技能目录名（只能是单层、不含路径分隔符的名字）' };
        if (typeof content !== 'string' || !content.trim())
            return { ok: false, error: '技能内容为空' };
        if (await skillDirIsLink(dir))
            return { ok: false, error: '该技能目录是符号链接，已拒绝（安全）' };
        try {
            await ensureDir(dir);
            await fs.writeFile(path.join(dir, 'SKILL.md'), content, 'utf8');
            return { ok: true, dir: path.basename(dir) };
        }
        catch (e) {
            return { ok: false, error: e?.message || '写入失败' };
        }
    });
    ipcMain.handle('skill:removeNative', async (_e, dirName) => {
        const dir = safeSkillDir(dirName);
        if (!dir)
            return { ok: false, error: '非法的技能目录名' };
        if (await skillDirIsLink(dir))
            return { ok: false, error: '该技能目录是符号链接，已拒绝（安全）' };
        try {
            await fs.rm(dir, { recursive: true, force: true });
            return { ok: true };
        }
        catch (e) {
            return { ok: false, error: e?.message || '删除失败' };
        }
    });
    // ★全流程skill化·阶段D「内置skill落盘可改」:把管线提示词 skill(.md)释放到 D 盘可写目录,运行时优先读用户目录版
    //   (改完重启即生效),版本升级只补新增/不覆盖用户改过的篇。不存 C 盘(走 FANZI_CACHE_ROOT)。安全:rel 只许
    //   tpl|core|asset/<字母数字下划线>.md,resolve 后锁定根内,杜绝路径穿越。
    const promptSkillRoot = () => path.join(defaultCacheRoot(), 'prompt-skills');
    const safePromptSkillRel = (rel) => {
        if (typeof rel !== 'string')
            return null;
        const raw = rel.trim();
        // tpl|core|asset|knowledge/<名>.md(提示词 skill / 知识库);references/<名>.json(B19 灵感库检查更新落盘,名可含连字符)。
        const isMd = /^(tpl|core|asset|knowledge)\/[A-Za-z0-9_]+\.md$/.test(raw);
        const isRef = /^references\/[A-Za-z0-9_-]+\.json$/.test(raw);
        if (!isMd && !isRef)
            return null;
        if (raw.includes('..') || raw.includes('\x00'))
            return null;
        // 审查P2:拒 Windows 保留设备名(tpl/CON.md 等会被重定向到字符设备)——复用 safeSkillDir 同款 RESERVED_WIN_NAMES。
        const base = raw.slice(raw.indexOf('/') + 1).replace(/\.(md|json)$/i, '');
        if (RESERVED_WIN_NAMES.test(base) || /[ .]$/.test(base))
            return null;
        const root = promptSkillRoot();
        const resolved = path.resolve(root, raw);
        const r = path.relative(root, resolved);
        if (r === '' || r.startsWith('..') || path.isAbsolute(r))
            return null;
        return resolved;
    };
    // 审查P1:拒 root 或一级子目录(tpl/core/asset)被做成 symlink/junction——realpath 与原路径不一致即视为链接,
    //   防读写跟随链接落到根目录外。realpath 同时识别 symlink 与 Windows junction(reparse point);不存在=安全(将新建)。
    const promptSkillLinkSafe = async () => {
        const root = promptSkillRoot();
        try {
            const realRoot = await fs.realpath(root);
            if (path.resolve(realRoot) !== path.resolve(root))
                return false;
        }
        catch {
            return true;
        } // root 不存在 → 安全(首次将新建)
        for (const sub of ['tpl', 'core', 'asset', 'knowledge', 'references']) {
            const p = path.join(root, sub);
            try {
                const rp = await fs.realpath(p);
                if (path.resolve(rp) !== path.resolve(p))
                    return false;
            }
            catch { /* 子目录不存在=安全 */ }
        }
        return true;
    };
    const promptSkillSha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
    const writeTextAtomic = async (p, content) => {
        // ★P0-D2:同款走 atomic-write.ts(open→write→sync→close→rename;FANZI_NO_FSYNC 关)。
        //   pskill 母本改动率低(几分钟一次),fsync 开销可忽略;避免用户 IDE 改完 .md 突然断电时丢改动。
        await atomicWriteWithFsync(p, content, 'utf8');
    };
    // 运行时优先读:用户目录版存在→返回其内容;不存在→返回 null(渲染端回退打包内联版)。
    ipcMain.handle('pskill:read', async (_e, rel) => {
        const abs = safePromptSkillRel(rel);
        if (!abs)
            return null;
        if (!(await promptSkillLinkSafe()))
            return null; // 目录被植入链接→当作无用户版,回退打包内联(安全)
        try {
            return await fs.readFile(abs, 'utf8');
        }
        catch {
            return null;
        }
    });
    // 首启/升级播种:渲染端传打包内联的全部 .md;缺→写;在且没被用户改过(现内容sha==上次播种sha)且新版变了→更新;
    //   被用户改过(现内容sha≠上次播种sha)→保留不动。manifest 记每篇上次播种 sha。
    // ★工单#30-4:回传 keptList={rel,userSha,seedSha,seedContent} —— 让渲染端知道「哪些用户改过的篇有新内置版可以对比」,
    //   Skill 库 UI 就能给这些条目加「内置版对比」按钮 line-diff。seedContent 直接一次性带回,避免二次 IPC(kept 通常 <20 篇,payload 可控)。
    //   只在 curSha ≠ manifest[rel] 且 seedSha ≠ manifest[rel](=用户改过 + 新版内置真变了)时才登记,老内置未变则用户版=历史一致,无需提醒。
    ipcMain.handle('pskill:seed', async (_e, entries, appVersion) => {
        if (!Array.isArray(entries))
            return { ok: false, seeded: 0, updated: 0, kept: 0, keptList: [] };
        if (!(await promptSkillLinkSafe()))
            return { ok: false, seeded: 0, updated: 0, kept: 0, keptList: [] }; // 审查P1:目录含链接→拒绝播种
        const root = promptSkillRoot();
        await ensureDir(root);
        if (!(await promptSkillLinkSafe()))
            return { ok: false, seeded: 0, updated: 0, kept: 0, keptList: [] }; // ensureDir 后再查一次(防 root 刚被建成链接)
        const manifestPath = path.join(root, 'manifest.json');
        let manifest = {};
        try {
            const m = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
            if (m && typeof m === 'object')
                manifest = m;
        }
        catch { /* 无 manifest=首次 */ }
        let seeded = 0, updated = 0, kept = 0;
        const keptList = [];
        for (const ent of entries) {
            const abs = safePromptSkillRel(ent?.rel);
            if (!abs || typeof ent?.content !== 'string')
                continue;
            const seedSha = promptSkillSha(ent.content);
            let cur = null;
            try {
                cur = await fs.readFile(abs, 'utf8');
            }
            catch {
                cur = null;
            }
            if (cur == null) {
                await writeTextAtomic(abs, ent.content);
                manifest[ent.rel] = seedSha;
                seeded++;
            }
            else {
                const curSha = promptSkillSha(cur);
                if (curSha === manifest[ent.rel] && seedSha !== manifest[ent.rel]) {
                    await writeTextAtomic(abs, ent.content);
                    manifest[ent.rel] = seedSha;
                    updated++;
                }
                else if (curSha !== manifest[ent.rel]) {
                    kept++;
                    // 只把「新版内置真变了」的篇加进 keptList 让 UI 提醒;老内置未变(seedSha == manifest[rel])的用户改过篇→历史一致,无需再提。
                    // 老缓存无 manifest(manifest[rel] == null)当作首次改动登记:此时把 seedSha 落进 manifest 供下轮判定,但也顺带列入(用户想对比也能对)。
                    if (manifest[ent.rel] == null || seedSha !== manifest[ent.rel]) {
                        keptList.push({ rel: ent.rel, userSha: curSha, seedSha, seedContent: ent.content });
                    }
                    if (manifest[ent.rel] == null)
                        manifest[ent.rel] = seedSha;
                }
                // 否则:未变,跳过
            }
        }
        manifest.__appVersion = appVersion || '';
        try {
            await writeTextAtomic(manifestPath, JSON.stringify(manifest, null, 2));
        }
        catch { /* manifest 写失败无碍下次重播 */ }
        return { ok: true, seeded, updated, kept, root, keptList };
    });
    // 用户在 App 内编辑保存(可选;直接改磁盘文件也行)。
    ipcMain.handle('pskill:write', async (_e, rel, content) => {
        const abs = safePromptSkillRel(rel);
        if (!abs)
            return { ok: false, error: '非法路径' };
        if (typeof content !== 'string')
            return { ok: false, error: '内容非法' };
        if (!(await promptSkillLinkSafe()))
            return { ok: false, error: 'skill 目录含符号链接,已拒绝(安全)' }; // 审查P1
        try {
            await writeTextAtomic(abs, content);
            return { ok: true };
        }
        catch (e) {
            return { ok: false, error: e?.message || '写入失败' };
        }
    });
    // 在文件管理器打开 skill 目录(让用户直接找到并编辑 .md)。
    ipcMain.handle('pskill:openDir', async () => {
        const root = promptSkillRoot();
        try {
            await ensureDir(root);
            await shell.openPath(root);
            return { ok: true, root };
        }
        catch (e) {
            return { ok: false, error: e?.message || '打开失败' };
        }
    });
    // ★梦工厂媒体落本地持久化:把中转站生成的图/视频/音频(url 多带过期签名,几天后失效)下载到 D 盘
    //   dream-assets/,返回本地绝对路径。渲染端把创作历史里的媒体卡 url 改成本地路径→历史成片永不失效。
    //   不存 C 盘(走 FANZI_CACHE_ROOT/DEFAULT 'D:/fanzi-opencode-cache');同 url 按 sha1 去重不重复下载。
    ipcMain.handle('media:persistLocal', async (_e, url, kind) => {
        try {
            if (typeof url !== 'string' || !/^https?:\/\//i.test(url))
                return { ok: false };
            const root = defaultCacheRoot();
            const dir = path.join(root, 'dream-assets');
            await fs.mkdir(dir, { recursive: true });
            // 扩展名:优先 url 路径末段;无则按 kind 兜底(很多中转站 url 不带扩展名)。
            let ext = '';
            try {
                const m = new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i);
                if (m)
                    ext = '.' + m[1].toLowerCase();
            }
            catch { /* 非法 url 兜底 */ }
            if (!ext)
                ext = kind === 'video' ? '.mp4' : kind === 'audio' ? '.mp3' : '.png';
            const name = crypto.createHash('sha1').update(url).digest('hex').slice(0, 16) + ext;
            const dest = path.join(dir, name);
            try {
                const st = await fs.stat(dest);
                if (st.size > 0)
                    return { ok: true, path: dest };
            }
            catch { /* 不存在→下载 */ }
            await downloadToFile(url, dest, () => { });
            const st = await fs.stat(dest);
            if (!st.size) {
                try {
                    await fs.unlink(dest);
                }
                catch { /* 清理失败无碍 */ }
                return { ok: false };
            }
            return { ok: true, path: dest };
        }
        catch (e) {
            return { ok: false, error: e instanceof Error ? e.message : String(e) };
        }
    });
    // 4. 用户设置（全局 settings.json，含 provider apiKey）
    //    路径：%APPDATA%/infinite-canvas/settings.json
    //   ★P0-B1(2026-07-05·盲点审查报告)——settings.json 敏感段 safeStorage 加密(最小档,向后兼容):
    //     历史:license.code + license.creditToken(HS256 JWT)全明文躺在 %APPDATA% 里,拷给另一台机器就能一键搬运
    //           = 一卡多机 / 一 key 多刷。修法:在主进程桥边界透明加解密——渲染端零改动。
    //     加密:落盘前把 license.creditToken(+ license.code)用 Electron safeStorage(Windows DPAPI / macOS Keychain /
    //           Linux libsecret)加密,存 "enc1:" + base64(密文)。
    //     解密:app:readGlobalSettings 返回渲染端前反向剥离前缀 + safeStorage 解密。渲染端读到永远是明文,零改动。
    //     向后兼容:读到明文照常返回并在下次写盘时转加密(下次 saveLicense 触发的整份 writeGlobalSettings 就转)。
    //     Fail-open:safeStorage.isEncryptionAvailable()===false 时保持明文并附非敏感标记 __safeStorageAvailable=false,
    //                供 UI 后续可选提示;但绝不因加密不可用就拒服(锁死用户设置=更严重的回归)。
    const encryptTokenIfPossible = (v) => {
        // 仅对非空 string 加密;非 string(null/undefined)、空 string、已加密串(enc1: 前缀)一律原样返回。
        if (typeof v !== 'string' || !v)
            return v;
        if (isEncryptedToken(v))
            return v; // 已加密(某些边路读回后未 decrypt 就整份回灌时的兜底,防双重加密)
        try {
            if (!safeStorage.isEncryptionAvailable())
                return v; // fail-open:保持明文
            const buf = safeStorage.encryptString(v);
            return ENCRYPTED_TOKEN_PREFIX + buf.toString('base64');
        }
        catch {
            return v; /* 加密异常回退明文(下次写盘再试) */
        }
    };
    const decryptTokenIfPossible = (v) => {
        if (!isEncryptedToken(v))
            return v; // 空/明文/非 string 一律原样(向后兼容明文)
        try {
            if (!safeStorage.isEncryptionAvailable())
                return v; // 主机不可解密(极罕见,如从别的机器拷来 settings)=保留密文
            const b64 = v.slice(ENCRYPTED_TOKEN_PREFIX.length);
            return safeStorage.decryptString(Buffer.from(b64, 'base64'));
        }
        catch {
            return v; /* 解密失败(比如密钥变了 / 密文损坏)=保留密文串,不 throw 也不静默清空 */
        }
    };
    // 递归浅锁:仅处理 settings.license.creditToken 与 settings.license.code 两个"命门"字段。
    //   auth.apiKey / providers[*].apiKey 保持原状(P0-B1 修法只锁最小档:license 段,渲染端零改动;3 天档才扩到全 apiKey)。
    //   不深遍历,零误伤既有字段。
    const transformLicenseFields = (data, transform) => {
        if (!data || typeof data !== 'object')
            return {};
        const out = { ...data };
        const lic = out.license;
        if (lic && typeof lic === 'object' && !Array.isArray(lic)) {
            const l = { ...lic };
            if ('creditToken' in l)
                l.creditToken = transform(l.creditToken);
            if ('code' in l)
                l.code = transform(l.code);
            out.license = l;
        }
        return out;
    };
    ipcMain.handle('app:getUserDataDir', async () => userDataDir());
    ipcMain.handle('app:getDeviceId', async () => getStableDeviceId());
    ipcMain.handle('app:readGlobalSettings', async () => {
        const p = path.join(userDataDir(), 'settings.json');
        const data = (await readJsonSafe(p));
        if (!data)
            return {};
        const out = prepareSettingsForRead(data, decryptTokenIfPossible);
        // 非敏感标记:告诉渲染端"当前主机 safeStorage 可不可用"——只是元信息,不影响 license 字段的读回值。
        // 用户可在设置里根据它决定是否提示"当前机器无法加密敏感段"(P0-B1 说明只是 fail-open 兜底)。
        try {
            out.__safeStorageAvailable = safeStorage.isEncryptionAvailable();
        }
        catch {
            out.__safeStorageAvailable = false;
        }
        return out;
    });
    ipcMain.handle('app:writeGlobalSettings', async (_e, data) => {
        const p = path.join(userDataDir(), 'settings.json');
        // 落盘前:剥掉渲染端可能带回的 __safeStorageAvailable(它是主进程注入的元字段,不该落盘);
        //   把 license.creditToken + license.code 用 safeStorage 加密(明文/已加密/空各自兜底,见 encryptTokenIfPossible)。
        const src = (data && typeof data === 'object' && !Array.isArray(data))
            ? { ...data } : {};
        delete src.__safeStorageAvailable;
        // Local development edition intentionally persists transparent JSON.
        // readGlobalSettings still decrypts legacy enc1 values so an existing
        // installation can migrate them on its next normal save.
        await writeJsonAtomic(p, prepareSettingsForWrite(src));
        return true;
    });
    // 强制更新「退出软件」出口:渲染层点退出 → 主进程整体退出。
    ipcMain.handle('app:quit', async () => { app.quit(); return true; });
    // 4b. 一键自动更新(便携版):① 流式下载新 zip(带进度) ② 应用(解压到同盘 staging→校验主程序→
    //     写 PowerShell 助手:等本程序退出后「目录整体改名换版」(失败回滚)→ 重启)。任何失败都抛错,渲染层回退「前往下载」,绝不破坏现有安装。
    ipcMain.handle('update:download', async (e, url) => {
        if (typeof url !== 'string' || !/^https?:\/\//i.test(url))
            throw new Error('无效下载地址');
        const tmpDir = path.join(os.tmpdir(), 'fanzi-update');
        await fs.rm(tmpDir, { recursive: true, force: true });
        await fs.mkdir(tmpDir, { recursive: true });
        // 用 URL 里的真实文件名,保留 .exe/.zip 扩展名 —— 否则安装包被存成 update.zip,用户没法双击安装。
        let fname = 'update.zip';
        try {
            const n = decodeURIComponent(new URL(url).pathname.split('/').pop() || '');
            if (/\.(zip|exe)$/i.test(n))
                fname = n;
        }
        catch { /* 用默认名 */ }
        const outPath = path.join(tmpDir, fname);
        const wc = e.sender;
        await downloadToFile(url, outPath, (frac) => { try {
            wc.send('update:download-progress', frac);
        }
        catch { /* 忽略 */ } });
        return outPath;
    });
    ipcMain.handle('update:apply', async (_e, zipPath) => {
        if (!app.isPackaged)
            throw new Error('开发环境不支持自动更新(请用打包版测试)');
        const exePath = app.getPath('exe');
        const exeName = path.basename(exePath);
        const appRoot = path.dirname(exePath);
        const parent = path.dirname(appRoot);
        const stamp = Date.now();
        // 每次用「唯一」staging 目录:不再启动就删旧 staging(旧的若被杀毒/残留进程锁住,recursive 删会 ENOTEMPTY,正是换版失败的根因)。
        const staging = path.join(parent, `无限画布_update_staging_${stamp}`);
        const appOld = path.join(parent, `${path.basename(appRoot)}_old_${stamp}`);
        // best-effort 清掉历史残留 staging / *_old_*(删不掉就忽略,绝不阻塞本次更新)。
        try {
            for (const e of await fs.readdir(parent)) {
                if (/^无限画布_update_staging/.test(e) || /_old_\d+$/.test(e)) {
                    await fs.rm(path.join(parent, e), { recursive: true, force: true }).catch(() => { });
                }
            }
        }
        catch { /* 忽略 */ }
        await extractZipTo(zipPath, staging);
        // 校验:解压后主程序在不在。坏包 → 清掉 staging、抛错,不动现有安装。
        try {
            await fs.access(path.join(staging, exeName));
        }
        catch {
            await fs.rm(staging, { recursive: true, force: true }).catch(() => { });
            throw new Error('更新包损坏(缺主程序),已取消,可改用「前往下载」');
        }
        const ps = [
            '$ErrorActionPreference = "Stop"', // 让下面 try/catch 真能捕获 Move 失败(原来用 SilentlyContinue,catch 根本不触发)
            `$appRoot = ${psStr(appRoot)}`,
            `$appOld  = ${psStr(appOld)}`,
            `$staging = ${psStr(staging)}`,
            `$exe     = ${psStr(exeName)}`,
            '$name = [System.IO.Path]::GetFileNameWithoutExtension($exe)',
            '$exePath = Join-Path $appRoot $exe',
            // 等本程序退出(最多 ~60s),退出后文件才解锁。
            'for ($i=0; $i -lt 120; $i++) { if (-not (Get-Process -Name $name -ErrorAction SilentlyContinue)) { break }; Start-Sleep -Milliseconds 500 }',
            'Start-Sleep -Milliseconds 1000',
            // 把旧版目录挪走;杀毒可能短暂锁文件 → 重试最多 ~20s。
            '$moved = $false',
            'for ($r=0; $r -lt 20; $r++) { try { Move-Item -LiteralPath $appRoot -Destination $appOld -Force; $moved = $true; break } catch { Start-Sleep -Milliseconds 1000 } }',
            'if ($moved) {',
            '  try {',
            '    Move-Item -LiteralPath $staging -Destination $appRoot -Force',
            '    Start-Process -FilePath $exePath',
            '    Start-Sleep -Milliseconds 1500',
            '    Remove-Item -LiteralPath $appOld -Recurse -Force -ErrorAction SilentlyContinue',
            '  } catch {',
            '    if (-not (Test-Path -LiteralPath $appRoot)) { Move-Item -LiteralPath $appOld -Destination $appRoot -Force -ErrorAction SilentlyContinue }', // 回滚旧版
            '    Start-Process -FilePath $exePath',
            '  }',
            '} else {',
            '  Start-Process -FilePath $exePath', // 始终锁着换不了版 → 启动旧版,不动现有安装(用户改用「前往下载」)
            '}',
        ].join('\r\n');
        const psPath = path.join(parent, `fanzi_update_apply_${stamp}.ps1`);
        await fs.writeFile(psPath, '﻿' + ps, 'utf8'); // UTF-8 BOM:让 PowerShell 正确解析中文路径
        const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', psPath], { detached: true, stdio: 'ignore', windowsHide: true });
        child.unref();
        setTimeout(() => app.quit(), 600);
        return true;
    });
    // 4c. 在资源管理器里高亮已下载的更新包(可靠更新流:下载完让用户手动解压替换,不走会闪退的自动换版/重启)。
    ipcMain.handle('update:reveal', async (_e, filePath) => {
        try {
            if (typeof filePath === 'string' && filePath) {
                shell.showItemInFolder(filePath);
                return true;
            }
        }
        catch { /* 忽略 */ }
        return false;
    });
    // 软件内一键发布(站长用):流式把安装包 .exe/.zip 从磁盘直接推到服务器 /api/app/upload(大文件不经 IPC,管理员密钥鉴权)。
    ipcMain.handle('publish:upload', async (_e, args) => {
        const { zipPath, uploadUrl, secret, filename } = args ?? {};
        if (!zipPath || !uploadUrl || !secret || !filename)
            throw new Error('上传参数不全');
        const st = await fs.stat(zipPath);
        const boundary = '----FanziPublish' + crypto.randomBytes(8).toString('hex');
        const uploadContentType = /\.exe$/i.test(filename) ? 'application/octet-stream' : 'application/zip';
        const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="filename"\r\n\r\n${filename}\r\n` +
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${uploadContentType}\r\n\r\n`, 'utf8');
        const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
        const u = new URL(uploadUrl);
        const lib = u.protocol === 'https:' ? https : http;
        return await new Promise((resolve, reject) => {
            const req = lib.request(u, {
                method: 'POST',
                headers: {
                    'Content-Type': `multipart/form-data; boundary=${boundary}`,
                    'Content-Length': head.length + st.size + tail.length,
                    'X-Fanzi-Publish-Secret': secret,
                },
                timeout: 600_000,
            }, (res) => {
                let data = '';
                res.on('data', (c) => (data += c));
                res.on('end', () => { let body = data; try {
                    body = JSON.parse(data);
                }
                catch { /* 非JSON原样 */ } resolve({ status: res.statusCode ?? 0, body }); });
            });
            req.on('error', reject);
            req.on('timeout', () => req.destroy(new Error('上传超时')));
            req.write(head);
            const rs = createReadStream(zipPath);
            rs.on('error', (e) => { req.destroy(e); reject(e); });
            rs.on('end', () => req.end(tail));
            rs.pipe(req, { end: false });
        });
    });
    // 5. 在系统资源管理器打开路径
    //   ★P0-E1(2026-07-05·盲点审查报告):此前对渲染端传来的任意路径裸奔 shell.openPath——
    //     Windows 上 openPath 等价于双击文件,.exe/.bat/.cmd/.ps1/.lnk 会直接被 shell 执行,
    //     恶意工程 JSON/AI 助手/被诱导的 markdown 链接=渲染端任意代码执行。
    //   三档守卫(fail-open 纪律:合法现行流量零误伤——现有用例:media 面板打开视频文件、pskill:openDir 打开 D:\缓存目录):
    //     ① shellOpenPathDenyReason:UNC + 伪协议 + 扩展名黑名单(.exe/.bat/.cmd/.ps1/.msi/.hta/.js/.vbs/.scr/.lnk);
    //     ② confineToAllowedRoots:复用 fs 桥同一裁决器(允许根=userData/缓存/引擎/temp + 最近工程 + 原生对话框选过的路径);
    //     ③ 拒绝时返回人话拒因字符串(shell.openPath 语义:失败返回错误串、成功返回空串)——不 throw,避免崩渲染端。
    //   证据:pskill:openDir(1690)/更新 reveal(1810)走 shell.openPath/showItemInFolder 打开缓存目录,均落入 fixedAllowedRoots ✓
    ipcMain.handle('shell:openPath', async (_e, p) => {
        // ① 扩展名/UNC/伪协议黑名单(纯函数,便于单测)
        const denyReason = shellOpenPathDenyReason(p);
        if (denyReason) {
            warnFsDenied('shell:openPath', p);
            return denyReason;
        }
        // ② 路径围栏(复用 fs 桥同一异步裁决器)
        if (!(await confineToAllowedRoots(p))) {
            warnFsDenied('shell:openPath', p);
            return '拒绝打开越界路径(不在允许根集合内)';
        }
        // 通过 → 走 Electron 原生 shell.openPath(内部 catch 由 Electron 兜);外层 async 不 throw 保护渲染端。
        try {
            return await shell.openPath(p);
        }
        catch (e) {
            return `打开失败:${e?.message || '未知错误'}`;
        }
    });
    // 5b. 在系统默认浏览器打开外部链接(充值页等)。只放行 http/https。
    ipcMain.handle('shell:openExternal', async (_e, url) => {
        if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
            await shell.openExternal(url);
            return true;
        }
        return false;
    });
    // 6. opencode 引擎进程（opencode 版 M1）。**默认绝不触发**——只有渲染端 engine=opencode 时才 invoke。
    //    engine=m3（默认）下这两个 handler 永不被调用 → 不 spawn 任何东西 → 生产逐字零回归。
    //    返回值只含 { url, password }（serve 连接信息），**绝不含中转站 key**。
    ipcMain.handle('opencode:ensure-serve', async (_e, opts) => {
        // ★M2c：先确保画布 hub 在跑（本机回环端点，给 MCP canvas_* 落渲染端 store 用），拿到 url+ticket；
        //   再 spawn serve 时把它们经 serve env 注入（serve 透传给 MCP 子进程）。hub 起不来不阻塞 serve——
        //   只是 canvas_* 工具会优雅回失败，文本/媒体路径不受影响（永不死等）。
        let canvasHub;
        try {
            // ★提示词 MCP 第1期·发现文件:把 hub url/ticket 落稳定位置(userData 或 env FANZI_MCP_BRIDGE_FILE 覆盖),
            //   让用户在 Claude Code/Codex 里自配的【外部】MCP server 能读它发现 hub(内置子进程仍靠 env,不依赖本文件)。
            const bridgeFilePath = resolveBridgeFilePath(app.getPath('userData'));
            canvasHub = await ensureCanvasHub({
                getWebContents: () => mainWindow?.webContents ?? null,
                bridgeFilePath,
                bridgeMeta: { appVersion: app.getVersion(), appName: app.getName() },
            });
            console.log(`[opencode] 提示词 MCP 发现文件已写:${bridgeFilePath}(外部 MCP server 配 FANZI_MCP_BRIDGE_FILE 指向它即可发现 hub)`);
        }
        catch (e) {
            console.warn('[opencode] 画布 hub 启动失败（canvas_* 将不可用，不影响文本/媒体）：', e?.message || e);
        }
        // ★M2d·prod 积分网关令牌注入链（单向：渲染端→主进程→serve env，永不回流）：
        //   渲染端卡密验证拿到的 creditToken（用户登录令牌）随本次 invoke 传上来，主进程**只把它注入 serve 子进程 env**
        //   （MCP server.mjs 据此带 Bearer 打网关）。这是**单向**的：creditToken 进了 serve env 后，
        //   主进程不回灌渲染端、不写日志、不进返回值——下面 ensureOpencodeServe 的返回仍只含 { url, password }。
        //   缺 creditToken（dev 联调/未登录）时不注入 → server.mjs 走 dev 缺省或 fail-secure，绝不无令牌扣费。
        const token = typeof opts?.creditToken === 'string' ? opts.creditToken.trim() : '';
        const gateway = token ? { creditToken: token, gatewayUrl: opts?.gatewayUrl } : undefined;
        // 按需 lazy spawn opencode serve；已在跑则复用。返回的 password 是本次进程一次性随机密码。
        return ensureOpencodeServe(canvasHub, gateway); // { url: 'http://127.0.0.1:7777', password }（不含 hub ticket / 不含 creditToken）
    });
    ipcMain.handle('opencode:stop', async () => {
        stopOpencodeServe();
        stopCanvasHub();
        return true;
    });
    // ★M2c·画布回程回执：渲染端 dispatcher 执行完画布指令后，经此单向 IPC 把回执回灌 hub（按 opId resolve）。
    //   仅 engine=opencode 路会产生；engine=m3（默认）下渲染端永不发 → 此监听器永不被触发（零回归）。
    ipcMain.on(CANVAS_OP_RESULT_CHANNEL, (_e, result) => {
        try {
            resolveCanvasOpResult(result);
        }
        catch { /* 回执无效/迟到：忽略，幂等 */ }
    });
    // ★M2a·付费确认回执：渲染端 confirmGate 收到用户亲点后，经此单向 IPC 把 { confirmId, approved } 回灌 hub
    //   （按 confirmId resolve 阻塞中的 MCP handler）。仅 engine=opencode 路产生；engine=m3（默认）下渲染端永不发 → 零回归。
    ipcMain.on(CONFIRM_RESULT_CHANNEL, (_e, result) => {
        try {
            resolveConfirmResult(result);
        }
        catch { /* 回执无效/迟到：忽略，幂等 */ }
    });
    // 7. ★Blender 无头桥('blender:detect' / 'blender:buildScene',实现见 desktop/blender-bridge.ts)。默认零触发。
    registerBlenderBridge(ipcMain);
    // 7.5 ★MoMask 动作生成桥('motion:detect' / 'motion:generate' / 'motion:retarget',实现见 desktop/motion-bridge.ts)。
    //   默认零触发——没装 momask 环境的用户走「设置未装」提示;段卡「▷ 文字生成动作」按钮走本组三通道:
    //   ① detect 探测(env FANZI_MOMASK_DIR>D:\ClaudeConfig\tools\momask 三份权重都在)
    //   ② generate 跑 gen_t2m.py 出 BVH(热启 10s/段·冷启 40s)
    //   ③ retarget 走 Blender 无头把 BVH→UAL 白模 GLB(rest pose 补偿 + 20→24fps 重采样)。
    registerMotionBridge(ipcMain);
    // 8. ★A-3a·Blender 便携版一键下载(设置页「引擎」小节按钮触发):
    //   TUNA 镜像 → 临时目录 → Windows 自带 tar.exe(bsdtar 认 zip)解压 → D:\Blender\blender-4.5.11-windows-x64\。
    //   失败必清「半截目录」(临时 zip + 未完成解压目录),否则 blender-bridge 探测把它当"已装"→装完却用不了。
    //   参数/URL/落盘路径/清理清单在 blender-installer.ts 拆纯函数便单测;这里只做真下载(带进度)+真 spawn tar.exe。
    ipcMain.handle('blender:download', async (e, req) => {
        const wc = e.sender;
        const tmpDir = os.tmpdir();
        let phase = 'download';
        try {
            // a) 已装同版本 → 直接返回(用户重复点安装不重复走 380MB 下载)
            const chk = checkAlreadyInstalled(existsSync);
            if (chk.installed && chk.exe) {
                return { ok: true, exe: chk.exe, alreadyInstalled: true };
            }
            // b) 组装 URL / 临时 zip / 解压根
            const url = buildBlenderDownloadUrl(req?.overrideUrl);
            const zipPath = buildBlenderTempZipPath(tmpDir);
            const zipDir = path.dirname(zipPath);
            await fs.mkdir(zipDir, { recursive: true });
            await fs.mkdir(buildBlenderExtractRoot(), { recursive: true });
            // c) 流式下载(带进度回推,复用 downloadToFile 的重定向跟随/超时/HTTP 码校验)
            await downloadToFile(url, zipPath, (frac) => {
                try {
                    wc.send('blender:download-progress', frac);
                }
                catch { /* 忽略回推失败,不阻断下载 */ }
            });
            // d) bsdtar 解压——Windows 10 1803+ 自带 tar.exe(bsdtar),认 zip;GNU tar 不认 zip 的老坑由 bsdtar 绕开。
            //    -x=解压 / -f zip / -C 目标根;失败即抛。
            phase = 'extract';
            const tarExe = process.env.SystemRoot
                ? path.join(process.env.SystemRoot, 'System32', 'tar.exe')
                : 'C:\\Windows\\System32\\tar.exe';
            await execFileP(tarExe, ['-xf', zipPath, '-C', buildBlenderExtractRoot()]);
            // e) 校验:blender.exe 真产出了
            const exe = buildBlenderInstalledExePath();
            if (!existsSync(exe)) {
                throw new Error(`解压完成但 blender.exe 未找到(期望位置:${exe})——zip 结构可能变了(TUNA 镜像目录名/版本号)`);
            }
            phase = 'done';
            // f) 清临时 zip(下载完成后不再需要;失败路径由 catch 清)
            try {
                await fs.rm(path.dirname(zipPath), { recursive: true, force: true });
            }
            catch { /* 清不掉不影响结果 */ }
            return { ok: true, exe };
        }
        catch (err) {
            // 失败清理:按 phase 清"半截目录"——下载失败清临时 zip;解压失败多清一份未完成的 D:\Blender\blender-* 半截包。
            // 绝不让 blender-bridge 探测把"半截目录"当"已装但坏"(--version 又跑不了 → ok:true 但用不了)。
            const targets = buildFailureCleanupTargets(tmpDir, phase);
            for (const t of targets) {
                try {
                    await fs.rm(t, { recursive: true, force: true });
                }
                catch { /* 清不掉记账,不影响报错 */ }
            }
            const detail = (err?.message || String(err)).slice(-400);
            return { ok: false, error: `Blender 下载失败(${phase === 'download' ? '下载中' : phase === 'extract' ? '解压中' : '收尾'}):${detail}` };
        }
    });
}
// ── 自动更新辅助 ──
function psStr(s) { return "'" + s.replace(/'/g, "''") + "'"; } // PowerShell 单引号字面量(转义内部单引号)
function execFileP(cmd, args) {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err) => (err ? reject(err) : resolve()));
    });
}
// M7-S1:从 .docx(本质是 zip)抽纯文本——Node 内置 zlib 直接 inflateRaw word/document.xml,无落盘(不碰C盘)、无新依赖。
// 已在真实客户 docx 验证(D:\Temp\m7-docx-proto.cjs:38319字/30集/中文正确)。走中央目录定位(local header 的 size 可能因 data descriptor 为0不可靠)。
async function extractDocxText(absPath) {
    const buf = await fs.readFile(absPath);
    // 1) 从尾部回扫 EOCD(End Of Central Directory, sig 0x06054b50;含注释最多回扫 ~64KB)
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65536); i--) {
        if (buf.readUInt32LE(i) === 0x06054b50) {
            eocd = i;
            break;
        }
    }
    if (eocd < 0)
        throw new Error('不是有效的 .docx(找不到 zip 目录)');
    const cdCount = buf.readUInt16LE(eocd + 10);
    let cdOff = buf.readUInt32LE(eocd + 16);
    // 2) 遍历中央目录找 word/document.xml(中央目录 size/offset 才可靠)
    let target = null;
    for (let n = 0; n < cdCount; n++) {
        if (buf.readUInt32LE(cdOff) !== 0x02014b50)
            break;
        const method = buf.readUInt16LE(cdOff + 10);
        const compSize = buf.readUInt32LE(cdOff + 20);
        const nameLen = buf.readUInt16LE(cdOff + 28);
        const extraLen = buf.readUInt16LE(cdOff + 30);
        const commentLen = buf.readUInt16LE(cdOff + 32);
        const localOff = buf.readUInt32LE(cdOff + 42);
        const name = buf.toString('utf8', cdOff + 46, cdOff + 46 + nameLen);
        if (name === 'word/document.xml') {
            target = { method, compSize, localOff };
            break;
        }
        cdOff += 46 + nameLen + extraLen + commentLen;
    }
    if (!target)
        throw new Error('docx 内找不到 word/document.xml');
    // 3) local header 定位数据起点
    if (buf.readUInt32LE(target.localOff) !== 0x04034b50)
        throw new Error('docx local header 损坏');
    const lNameLen = buf.readUInt16LE(target.localOff + 26);
    const lExtraLen = buf.readUInt16LE(target.localOff + 28);
    const dataStart = target.localOff + 30 + lNameLen + lExtraLen;
    const comp = buf.subarray(dataStart, dataStart + target.compSize);
    const xmlBuf = target.method === 0 ? comp : zlib.inflateRawSync(comp);
    const xml = xmlBuf.toString('utf8');
    // 4) XML→文本:</w:p> 当换行,<w:t> 取文本,解 XML 实体
    const lines = [];
    for (const p of xml.split('</w:p>')) {
        const texts = [...p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => m[1]);
        const line = texts.join('')
            .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
        if (line.trim())
            lines.push(line);
    }
    return lines.join('\n');
}
async function extractZipTo(zip, dest) {
    await fs.mkdir(dest, { recursive: true });
    try {
        await execFileP('tar', ['-xf', zip, '-C', dest]);
        return;
    }
    catch { /* tar(Win10 1803+)不可用 → 回退 PowerShell */ }
    await execFileP('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `Expand-Archive -LiteralPath ${psStr(zip)} -DestinationPath ${psStr(dest)} -Force`]);
}
// ★P0-B3(2026-07-05·盲点审查报告)——downloadToFile 已抽到 ./download-file.ts(便于 vitest 起真 https 服务打行为钉)。
//   模块内部逐字对齐旧版,唯一变动:①入口 + 递归两处过 isHttpsUrl(防"https→http 悄悄降级"投毒);②redirects 上限 5→3。
//   本文件不再内联同名函数,顶部已 import { downloadToFile } from './download-file.js'。
function guessMime(p) {
    const ext = path.extname(p).toLowerCase();
    return {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
        '.gif': 'image/gif',
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.mov': 'video/quicktime',
        '.m4v': 'video/x-m4v',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.m4a': 'audio/mp4',
        '.aac': 'audio/aac',
        '.flac': 'audio/flac',
        '.ogg': 'audio/ogg',
    }[ext] ?? 'application/octet-stream';
}
function mediaKindFromMime(mime) {
    if (mime.startsWith('image/'))
        return 'image';
    if (mime.startsWith('video/'))
        return 'video';
    if (mime.startsWith('audio/'))
        return 'audio';
    return 'file';
}
