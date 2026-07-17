/**
 * Preload — 用 contextBridge 给 Renderer 暴露白名单 API。
 * 永不暴露 ipcRenderer / require / process。
 */
import { contextBridge, ipcRenderer, webUtils, clipboard, nativeImage } from 'electron';
// ★M2c·画布回程 + M2a·付费确认回程通道名（与主进程 hub / 渲染端同一字符串契约，复用常量防漂移）。
import { CANVAS_OP_CHANNEL, CANVAS_OP_RESULT_CHANNEL, CONFIRM_REQUEST_CHANNEL, CONFIRM_RESULT_CHANNEL, } from './opencode-canvas-hub.js';
const api = {
    http: {
        request: (req) => ipcRenderer.invoke('http:request', req),
    },
    // ★P1-1(2026-07-05)——SSRF 逃生门:渲染端启动 + 用户改外部工具/providers 后,把本机端点 host:port 集推给主进程。
    //   主进程内存态(重启后需重推);169.254/16 云元数据段主进程侧无条件拒(白名单里有也没用)。
    sec: {
        setPrivateHostAllowlist: (list) => ipcRenderer.invoke('sec:setPrivateHostAllowlist', list),
    },
    dialog: {
        openProject: () => ipcRenderer.invoke('dialog:openProject'),
        openImage: () => ipcRenderer.invoke('dialog:openImage'),
        openMedia: (kind) => ipcRenderer.invoke('dialog:openMedia', kind),
        openVideoPath: () => ipcRenderer.invoke('dialog:openVideoPath'),
        openVideoPaths: () => ipcRenderer.invoke('dialog:openVideoPaths'),
        openMediaMany: (kind) => ipcRenderer.invoke('dialog:openMediaMany', kind),
        saveBinary: (req) => ipcRenderer.invoke('dialog:saveBinary', req),
    },
    media: {
        process: (req) => ipcRenderer.invoke('media:process', req),
        // ★梦工厂媒体落本地:下载远程媒体 url 到 D 盘 dream-assets,返回 { ok, path }(本地绝对路径),让创作历史成片不随 url 过期失效。
        persistLocal: (url, kind) => ipcRenderer.invoke('media:persistLocal', url, kind),
        // ★交付端·集维度#15a-2:mux TTS 逐镜配音 + 可选 BGM 到已拼好的 mp4,返回 { ok, path }(有声成片绝对路径)。
        //   参数:{ videoPath, audioTracks:[{path,offsetSec,volume,loop?}], outputPath };围栏与 fs 桥同源。
        //   与 preload.cjs / window.d.ts 三边同步——check-preload-sync 是打包硬闸,漂移=打不出包。
        muxAudio: (req) => ipcRenderer.invoke('media:mux-audio', req),
    },
    videoReclone: {
        analyze: (req) => ipcRenderer.invoke('video-reclone:analyze', req),
        clip: (req) => ipcRenderer.invoke('video-reclone:clip', req),
        frame: (req) => ipcRenderer.invoke('video-reclone:frame', req),
    },
    // ★全流程skill化·阶段D「内置skill落盘可改」:把管线提示词 skill(.md)释放到 D 盘可写目录,运行时优先读用户目录版(改完重启即生效)。
    promptSkill: {
        read: (rel) => ipcRenderer.invoke('pskill:read', rel),
        seed: (entries, appVersion) => ipcRenderer.invoke('pskill:seed', entries, appVersion),
        write: (rel, content) => ipcRenderer.invoke('pskill:write', rel, content),
        openDir: () => ipcRenderer.invoke('pskill:openDir'),
    },
    fs: {
        readJson: (p) => ipcRenderer.invoke('fs:readJson', p),
        readBinary: (p) => ipcRenderer.invoke('fs:readBinary', p),
        writeJson: (p, data) => ipcRenderer.invoke('fs:writeJson', p, data),
        // ★P0-R2B-D3(2026-07-05·线1):sync 版兜底桥。渲染进程 beforeunload/kill 前的最后一次落盘不能靠 invoke
        //   (Promise 未 resolve 就被 kill=丢),sendSync 阻塞主线程 <100ms 完成原子写(open→write→rename,不 fsync
        //   保 sync 侧 <100ms 硬上限);围栏与异步 writeJson 同源(fixed roots + consented 内存集,不查 recent-projects
        //   以求 sync 快返)——工程打开时 project:load 已 registerConsentedPath 该工程根,故 auto-pipeline.json 落点必命中。
        //   诚实边界:sync 路径不走防回退守卫/heal(那是 saveAutoSnapshot 层的),仅作"退出前 100ms 内落一份最新快照"用途;
        //   常规写全走 async writeJson 不动。返回 { ok, error?, denied? }——渲染端可决定是否重试或告警。
        writeJsonSync: (p, data) => {
            try {
                return ipcRenderer.sendSync('fs:writeJsonSync', p, data);
            }
            catch (e) {
                return { ok: false, error: e?.message || String(e) };
            }
        },
        writeBinary: (p, base64) => ipcRenderer.invoke('fs:writeBinary', p, base64),
        listDir: (p) => ipcRenderer.invoke('fs:listDir', p),
        stat: (p) => ipcRenderer.invoke('fs:stat', p),
        exists: (p) => ipcRenderer.invoke('fs:exists', p),
        mkdir: (p) => ipcRenderer.invoke('fs:mkdir', p),
        // ★P0-R2B 线3(2026-07-05·PolyHaven 缓存 LRU)受限删桥——主进程双围栏(通用允许根 + 必须落在 userData/previz-assets/polyhaven/<slug> 子路径)
        rmdirIn: (p) => ipcRenderer.invoke('fs:rmdirIn', p),
    },
    // ★P0-R2B-D3 关窗 flush 强化(2026-07-05·线1):主进程 will-quit 拦一次派 'app:will-quit-flush' 给渲染端,
    //   渲染端 flush 完发 willQuitFlushAck → 主进程收到即刻 app.quit()(否则等 500ms 兜底)。
    //   桥缺失=旧打包版没这层→渲染端可选链降级不订阅=行为回落到旧刀 fire-and-forget,零回归。
    //   与 preload.cjs / window.d.ts 三边同步——check-preload-sync 是打包硬闸,漂移=打不出包。
    appLifecycle: {
        onWillQuitFlush: (cb) => {
            const h = () => { try {
                void cb();
            }
            catch { /* 派发回调内部错误不回弹 IPC */ } };
            ipcRenderer.on('app:will-quit-flush', h);
            return () => ipcRenderer.removeListener('app:will-quit-flush', h);
        },
        willQuitFlushAck: () => { try {
            ipcRenderer.send('app:will-quit-flush-ack');
        }
        catch { /* 信道断=主进程 500ms 兜底 */ } },
    },
    doc: {
        extractText: (p) => ipcRenderer.invoke('doc:extractText', p), // M7:.docx→纯文本
    },
    app: {
        getUserDataDir: () => ipcRenderer.invoke('app:getUserDataDir'),
        getDeviceId: () => ipcRenderer.invoke('app:getDeviceId'),
        readGlobalSettings: () => ipcRenderer.invoke('app:readGlobalSettings'),
        writeGlobalSettings: (data) => ipcRenderer.invoke('app:writeGlobalSettings', data),
        quit: () => ipcRenderer.invoke('app:quit'),
    },
    update: {
        download: (url) => ipcRenderer.invoke('update:download', url),
        apply: (zipPath) => ipcRenderer.invoke('update:apply', zipPath),
        reveal: (filePath) => ipcRenderer.invoke('update:reveal', filePath),
        onProgress: (cb) => {
            const h = (_e, frac) => { try {
                cb(frac);
            }
            catch { /* 忽略 */ } };
            ipcRenderer.on('update:download-progress', h);
            return () => ipcRenderer.removeListener('update:download-progress', h);
        },
    },
    publish: {
        upload: (args) => ipcRenderer.invoke('publish:upload', args),
        // Electron 33 渲染层去掉了 File.path,改用 webUtils 拿真实路径(发布面板上传安装包要用)。
        getPathForFile: (file) => { try {
            return webUtils.getPathForFile(file);
        }
        catch {
            return '';
        } },
    },
    project: {
        create: (rootPath, name) => ipcRenderer.invoke('project:create', rootPath, name),
        load: (rootPath) => ipcRenderer.invoke('project:load', rootPath),
        saveCanvas: (rootPath, canvasId, data) => ipcRenderer.invoke('project:saveCanvas', rootPath, canvasId, data),
        loadCanvas: (rootPath, canvasId) => ipcRenderer.invoke('project:loadCanvas', rootPath, canvasId),
        createCanvas: (rootPath, name) => ipcRenderer.invoke('project:createCanvas', rootPath, name),
        listRecent: () => ipcRenderer.invoke('project:listRecent'),
        listAll: () => ipcRenderer.invoke('project:listAll'),
        createInDefaultRoot: (name) => ipcRenderer.invoke('project:createInDefaultRoot', name),
        listRecentDetailed: () => ipcRenderer.invoke('project:listRecentDetailed'),
        removeRecent: (rootPath) => ipcRenderer.invoke('project:removeRecent', rootPath),
        deleteFolder: (rootPath) => ipcRenderer.invoke('project:deleteFolder', rootPath),
    },
    shell: {
        openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
        openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
    },
    // 啊机原生 skill 库（M4 物理目录桥）：直读写 <引擎根>/.opencode/skill/<名>/SKILL.md。
    // 渲染端「Skill 库」页据此让 App 里看到/编辑的技能 = 啊机 serve 实际扫描套用的技能（同一份文件，不再靠注入桥）。
    // 主进程锚定引擎根 + 校验目录名防穿越（见 main.ts skill:*），这里只搬运「目录名 + SKILL.md 文本」。
    skill: {
        listNative: () => ipcRenderer.invoke('skill:listNative'),
        writeNative: (dir, content) => ipcRenderer.invoke('skill:writeNative', dir, content),
        removeNative: (dir) => ipcRenderer.invoke('skill:removeNative', dir),
    },
    // opencode 引擎（opencode 版 M1）。只在渲染端 engine=opencode 时调用——默认不触发。
    // ensureServe 返回 { url, password }（serve 连接信息），**绝不含中转站 key / 登录令牌**。
    // ★M2d：可传 { creditToken } —— prod 积分网关令牌。它**只单向上行**注入 serve env（MCP 据此带 Bearer 打网关），
    //   主进程绝不把它回灌回来，返回值仍只含 { url, password }。dev 联调可不传（走 dev 直连）。
    opencode: {
        ensureServe: (opts) => ipcRenderer.invoke('opencode:ensure-serve', opts),
        stopServe: () => ipcRenderer.invoke('opencode:stop'),
    },
    // ★M2c·画布写入回程：主进程画布 hub 把 opencode 大脑的 canvas_* 意图经 'opencode:canvas-op' 回推渲染端，
    //   渲染端 CanvasWriteDispatcher 执行后经 'opencode:canvas-op-result' 回灌回执（带 opId）。
    //   只在 engine=opencode 路使用——默认 m3 下渲染端不订阅、不发送 → 通道空转、零回归。
    //   这里只搬运画布操作意图/回执，绝不流转中转站 key / 登录 token。
    opencodeCanvas: {
        onCanvasOp: (cb) => {
            const h = (_e, op) => { try {
                cb(op);
            }
            catch { /* 派发回调内部错误不回弹 IPC */ } };
            ipcRenderer.on(CANVAS_OP_CHANNEL, h);
            return () => ipcRenderer.removeListener(CANVAS_OP_CHANNEL, h);
        },
        sendCanvasOpResult: (result) => { ipcRenderer.send(CANVAS_OP_RESULT_CHANNEL, result); },
    },
    // ★M2a·付费确认回程（命门闸的渲染端桥，复用 opencodeCanvas 同款形态）：主进程 hub 把 opencode 大脑要花钱的
    //   generate_* 确认请求经 'opencode:confirm-request' 回推渲染端，渲染端 confirmGate 弹卡、用户亲点后经
    //   'opencode:confirm-result' 带 confirmId 回灌决定。只在 engine=opencode 路使用——默认 m3 下渲染端不订阅、不发。
    //   **只搬运确认意图/决定，绝不流转中转站 key / 登录 token**；无任何"记住"语义（Q1 铁律：扣费每次必亲点）。
    opencodeConfirm: {
        onConfirmRequest: (cb) => {
            const h = (_e, req) => { try {
                cb(req);
            }
            catch { /* 派发回调内部错误不回弹 IPC */ } };
            ipcRenderer.on(CONFIRM_REQUEST_CHANNEL, h);
            return () => ipcRenderer.removeListener(CONFIRM_REQUEST_CHANNEL, h);
        },
        sendConfirmResult: (result) => { ipcRenderer.send(CONFIRM_RESULT_CHANNEL, result); },
    },
    // ★Blender 无头桥(previz 两档画质·Blender 档,与 desktop/blender-bridge.ts 一一对应):
    //   detect 探测本机 Blender(env FANZI_BLENDER_EXE > D:\Blender 最新版);buildScene 布局 JSON→scene.glb(+eevee.png)。
    //   只搬布局/资产路径与产物绝对路径,绝不流转中转站 key / 登录 token。
    //   ★A-3a:多加 download(TUNA 一键装 Blender 便携版到 D:\Blender\)+ onDownloadProgress(0..1 进度事件),
    //   设置页「引擎」小节按钮触发;安装完成后 detect 立即命中(缓存只缓存成功,失败不缓存)。
    blender: {
        detect: () => ipcRenderer.invoke('blender:detect'),
        buildScene: (args) => ipcRenderer.invoke('blender:buildScene', args),
        download: (req) => ipcRenderer.invoke('blender:download', req),
        onDownloadProgress: (cb) => {
            const h = (_e, frac) => { try {
                cb(frac);
            }
            catch { /* 忽略 */ } };
            ipcRenderer.on('blender:download-progress', h);
            return () => ipcRenderer.removeListener('blender:download-progress', h);
        },
        // ★批G①(2026-07-05):直渲视频档逐帧进度(0..1,主进程节流 ≥2% 才推;窗口关闭 sender 销毁桥端 try/catch 吞掉不炸)。
        //   返回反注册函数——与同段 onDownloadProgress 逐字同款范式,渲染端在 finally 里 offProg?.() 反注册防泄漏。
        //   与 preload.cjs / window.d.ts 三边同步——check-preload-sync 是打包硬闸,漂移=打不出包。
        onBuildProgress: (cb) => {
            const h = (_e, frac) => { try {
                cb(frac);
            }
            catch { /* 忽略 */ } };
            ipcRenderer.on('blender:build-progress', h);
            return () => ipcRenderer.removeListener('blender:build-progress', h);
        },
    },
    // ★MoMask 动作生成桥(2026-07-05·与 desktop/motion-bridge.ts 一一对应):
    //   文字→动作产线化的三通道(explore→gen→retarget)。默认零触发,没装 MoMask 环境时 detect 回 ok:false + 人话 error。
    //   只搬英文动作句 + 产物绝对路径,绝不流转中转站 key / 登录 token。桥参数/产物形状与 window.d.ts 三边同步。
    motion: {
        detect: () => ipcRenderer.invoke('motion:detect'),
        generate: (args) => ipcRenderer.invoke('motion:generate', args),
        retarget: (args) => ipcRenderer.invoke('motion:retarget', args),
    },
    clipboard: {
        writeText: (t) => { try {
            clipboard.writeText(String(t == null ? '' : t));
            return true;
        }
        catch {
            return false;
        } },
        // 原生写图(打包后 navigator.clipboard 在非安全上下文常失败的兜底):base64→nativeImage→系统剪贴板
        writeImage: (base64) => { try {
            const img = nativeImage.createFromBuffer(Buffer.from(String(base64 || ''), 'base64'));
            if (img.isEmpty())
                return false;
            clipboard.writeImage(img);
            return true;
        }
        catch {
            return false;
        } },
    },
};
contextBridge.exposeInMainWorld('fanzi', api);
