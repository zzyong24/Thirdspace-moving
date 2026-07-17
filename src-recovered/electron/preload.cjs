/**
 * CommonJS preload used by Electron.
 *
 * The app package is ESM (`"type": "module"`), but Electron still loads
 * preload scripts through require(). Keeping this file as .cjs makes the
 * desktop bridge available in packaged builds.
 */
const {
  contextBridge,
  ipcRenderer,
  webUtils,
  clipboard,
  nativeImage,
} = require("electron");

const api = {
  http: {
    request: (req) => ipcRenderer.invoke("http:request", req),
  },
  // ★P1-1(2026-07-05)——SSRF 逃生门:渲染端把本机端点 host:port 集推给主进程(内存态,重启后重推)。
  //   与 preload.ts/window.d.ts 三边对齐,check-preload-sync 是硬闸。169.254 云元数据段主进程侧无条件拒。
  sec: {
    setPrivateHostAllowlist: (list) =>
      ipcRenderer.invoke("sec:setPrivateHostAllowlist", list),
  },
  dialog: {
    openProject: () => ipcRenderer.invoke("dialog:openProject"),
    openImage: () => ipcRenderer.invoke("dialog:openImage"),
    openMedia: (kind) => ipcRenderer.invoke("dialog:openMedia", kind),
    openVideoPath: () => ipcRenderer.invoke("dialog:openVideoPath"),
    openVideoPaths: () => ipcRenderer.invoke("dialog:openVideoPaths"),
    openMediaMany: (kind) => ipcRenderer.invoke("dialog:openMediaMany", kind),
    saveBinary: (req) => ipcRenderer.invoke("dialog:saveBinary", req),
  },
  media: {
    process: (req) => ipcRenderer.invoke("media:process", req),
    // ★梦工厂媒体落本地:下载远程媒体 url 到 D 盘 dream-assets,返回 { ok, path }(本地绝对路径),让创作历史成片不随 url 过期失效。
    persistLocal: (url, kind) =>
      ipcRenderer.invoke("media:persistLocal", url, kind),
    // ★交付端·集维度#15a-2:mux TTS 逐镜配音 + 可选 BGM 到已拼好的 mp4,返回 { ok, path }(有声成片绝对路径)。
    //   参数:{ videoPath, audioTracks:[{path,offsetSec,volume,loop?}], outputPath };围栏与 fs 桥同源。
    //   与 preload.ts / window.d.ts 三边同步——check-preload-sync 是打包硬闸,漂移=打不出包。
    muxAudio: (req) => ipcRenderer.invoke("media:mux-audio", req),
  },
  videoReclone: {
    analyze: (req) => ipcRenderer.invoke("video-reclone:analyze", req),
    clip: (req) => ipcRenderer.invoke("video-reclone:clip", req),
    frame: (req) => ipcRenderer.invoke("video-reclone:frame", req),
  },
  // ★全流程skill化·阶段D「内置skill落盘可改」:管线提示词 skill(.md)释放到 D 盘可写目录,运行时优先读用户目录版(改完重启即生效)。与 preload.ts/window.d.ts 对齐。
  promptSkill: {
    read: (rel) => ipcRenderer.invoke("pskill:read", rel),
    seed: (entries, appVersion) =>
      ipcRenderer.invoke("pskill:seed", entries, appVersion),
    write: (rel, content) => ipcRenderer.invoke("pskill:write", rel, content),
    openDir: () => ipcRenderer.invoke("pskill:openDir"),
  },
  fs: {
    readJson: (p) => ipcRenderer.invoke("fs:readJson", p),
    readBinary: (p) => ipcRenderer.invoke("fs:readBinary", p),
    stat: (p) => ipcRenderer.invoke("fs:stat", p), // 与 preload.ts / window.d.ts 对齐:打包版才有 fanzi.fs.stat,不再是 undefined
    writeJson: (p, data) => ipcRenderer.invoke("fs:writeJson", p, data),
    // ★P0-R2B-D3(2026-07-05·线1):sync 版兜底桥。与 preload.ts / window.d.ts 三边同步(check-preload-sync 硬闸)。
    //   sendSync 阻塞主线程 <100ms 完成原子写(open→write→rename,不 fsync 保 sync 侧 <100ms 硬上限);
    //   围栏与异步 writeJson 同源(fixed roots + consented 内存集,不查 recent-projects 以求 sync 快返)。
    writeJsonSync: (p, data) => {
      try {
        return ipcRenderer.sendSync("fs:writeJsonSync", p, data);
      } catch (e) {
        return { ok: false, error: e && e.message ? e.message : String(e) };
      }
    },
    writeBinary: (p, base64) => ipcRenderer.invoke("fs:writeBinary", p, base64),
    listDir: (p) => ipcRenderer.invoke("fs:listDir", p),
    exists: (p) => ipcRenderer.invoke("fs:exists", p),
    mkdir: (p) => ipcRenderer.invoke("fs:mkdir", p),
    // ★P0-R2B 线3(2026-07-05·PolyHaven 缓存 LRU)受限删桥——主进程双围栏(通用允许根 + 必须落在 userData/previz-assets/polyhaven/<slug> 子路径)
    rmdirIn: (p) => ipcRenderer.invoke("fs:rmdirIn", p),
  },
  // ★P0-R2B-D3 关窗 flush 强化(2026-07-05·线1):主进程 will-quit 拦一次派 'app:will-quit-flush' 给渲染端,
  //   渲染端 flush 完发 willQuitFlushAck → 主进程收到即刻 app.quit()(否则等 500ms 兜底)。
  //   与 preload.ts / window.d.ts 三边同步——check-preload-sync 是打包硬闸,漂移=打不出包。
  appLifecycle: {
    onWillQuitFlush: (cb) => {
      const h = () => {
        try {
          const r = cb();
          if (r && typeof r.then === "function")
            r.catch(() => {
              /* 内部错吞掉 */
            });
        } catch (e) {
          /* 派发回调内部错误不回弹 IPC */
        }
      };
      ipcRenderer.on("app:will-quit-flush", h);
      return () => ipcRenderer.removeListener("app:will-quit-flush", h);
    },
    willQuitFlushAck: () => {
      try {
        ipcRenderer.send("app:will-quit-flush-ack");
      } catch (e) {
        /* 信道断=主进程 500ms 兜底 */
      }
    },
  },
  doc: {
    extractText: (p) => ipcRenderer.invoke("doc:extractText", p), // M7:.docx→纯文本
  },
  app: {
    getUserDataDir: () => ipcRenderer.invoke("app:getUserDataDir"),
    getDeviceId: () => ipcRenderer.invoke("app:getDeviceId"),
    readGlobalSettings: () => ipcRenderer.invoke("app:readGlobalSettings"),
    writeGlobalSettings: (data) =>
      ipcRenderer.invoke("app:writeGlobalSettings", data),
    quit: () => ipcRenderer.invoke("app:quit"),
  },
  update: {
    download: (url) => ipcRenderer.invoke("update:download", url),
    apply: (zipPath) => ipcRenderer.invoke("update:apply", zipPath),
    reveal: (filePath) => ipcRenderer.invoke("update:reveal", filePath),
    onProgress: (cb) => {
      const h = (_e, frac) => {
        try {
          cb(frac);
        } catch (e) {
          /* 忽略 */
        }
      };
      ipcRenderer.on("update:download-progress", h);
      return () => ipcRenderer.removeListener("update:download-progress", h);
    },
  },
  publish: {
    upload: (args) => ipcRenderer.invoke("publish:upload", args),
    // Electron 33 渲染层去掉了 File.path,改用 webUtils 拿真实路径(发布面板上传安装包要用)。
    getPathForFile: (file) => {
      try {
        return webUtils.getPathForFile(file);
      } catch (e) {
        return "";
      }
    },
  },
  project: {
    create: (rootPath, name) =>
      ipcRenderer.invoke("project:create", rootPath, name),
    load: (rootPath) => ipcRenderer.invoke("project:load", rootPath),
    saveCanvas: (rootPath, canvasId, data) =>
      ipcRenderer.invoke("project:saveCanvas", rootPath, canvasId, data),
    loadCanvas: (rootPath, canvasId) =>
      ipcRenderer.invoke("project:loadCanvas", rootPath, canvasId),
    createCanvas: (rootPath, name) =>
      ipcRenderer.invoke("project:createCanvas", rootPath, name),
    listRecent: () => ipcRenderer.invoke("project:listRecent"),
    listAll: () => ipcRenderer.invoke("project:listAll"),
    // ★第三次漂移修复(2026-07-03):这两个桥 2026-06-11 起只进了 preload.ts,而 electron 实际加载的是本 .cjs
    //   → 打包版「填名字即建工程」走兜底、最近工程卡片丢名称/时间(静默降级)。此后两份 API 面由
    //   scripts/check-preload-sync.cjs 在打包链 pre 阶段强校验,漂移=打不出包。
    createInDefaultRoot: (name) =>
      ipcRenderer.invoke("project:createInDefaultRoot", name),
    listRecentDetailed: () => ipcRenderer.invoke("project:listRecentDetailed"),
    removeRecent: (rootPath) =>
      ipcRenderer.invoke("project:removeRecent", rootPath),
    deleteFolder: (rootPath) =>
      ipcRenderer.invoke("project:deleteFolder", rootPath),
  },
  shell: {
    openPath: (p) => ipcRenderer.invoke("shell:openPath", p),
    openExternal: (url) => ipcRenderer.invoke("shell:openExternal", url),
  },
  // 啊机原生 skill 库（M4 物理目录桥）：直读写 <引擎根>/.opencode/skill/<名>/SKILL.md。
  // ★与 preload.ts / window.d.ts 对齐——electron 实际加载本 .cjs，漏加这里 → window.fanzi.skill 为 undefined（降级成「需桌面端引擎」）。
  skill: {
    listNative: () => ipcRenderer.invoke("skill:listNative"),
    writeNative: (dir, content) =>
      ipcRenderer.invoke("skill:writeNative", dir, content),
    removeNative: (dir) => ipcRenderer.invoke("skill:removeNative", dir),
  },
  clipboard: {
    writeText: (t) => {
      try {
        clipboard.writeText(String(t == null ? "" : t));
        return true;
      } catch (e) {
        return false;
      }
    },
    // 原生写图(打包后 navigator.clipboard 非安全上下文常失败的兜底):base64→nativeImage→系统剪贴板
    writeImage: (base64) => {
      try {
        const img = nativeImage.createFromBuffer(
          Buffer.from(String(base64 || ""), "base64"),
        );
        if (img.isEmpty()) return false;
        clipboard.writeImage(img);
        return true;
      } catch (e) {
        return false;
      }
    },
  },
  // ★opencode 引擎桥(M2):ensureServe 起 serve / canvas 画布回程 / confirm 付费确认回程。
  //   ★主管 2026-06-14 真测改正:这三个桥原本只加在了 preload.ts,但 electron 实际加载的是本 .cjs
  //   (main.ts preload=preload.cjs,copy-preload.cjs 拷的也是它)——没同步导致渲染端 window.fanzi.opencode 为 undefined、
  //   opencode 一直 no-ipc 回退。channel 字符串与 opencode-canvas-hub.ts 一致。只在 engine=opencode 路调用,默认 m3 零触发。
  opencode: {
    ensureServe: (opts) => ipcRenderer.invoke("opencode:ensure-serve", opts),
    stopServe: () => ipcRenderer.invoke("opencode:stop"),
  },
  opencodeCanvas: {
    onCanvasOp: (cb) => {
      const h = (_e, op) => {
        try {
          cb(op);
        } catch (e) {
          /* 派发回调内部错误不回弹 IPC */
        }
      };
      ipcRenderer.on("opencode:canvas-op", h);
      return () => ipcRenderer.removeListener("opencode:canvas-op", h);
    },
    sendCanvasOpResult: (result) =>
      ipcRenderer.send("opencode:canvas-op-result", result),
  },
  opencodeConfirm: {
    onConfirmRequest: (cb) => {
      const h = (_e, req) => {
        try {
          cb(req);
        } catch (e) {
          /* 派发回调内部错误不回弹 IPC */
        }
      };
      ipcRenderer.on("opencode:confirm-request", h);
      return () => ipcRenderer.removeListener("opencode:confirm-request", h);
    },
    sendConfirmResult: (result) =>
      ipcRenderer.send("opencode:confirm-result", result),
  },
  // ★Blender 无头桥(与 preload.ts / window.d.ts / desktop/blender-bridge.ts 对齐)。
  //   ★electron 实际加载的是本 .cjs——漏加这里 → window.fanzi.blender 为 undefined(渲染端可选链降级"未检测到")。
  //   ★A-3a:多加 download(TUNA 一键装 Blender 便携版到 D:\Blender\)+ onDownloadProgress(0..1 进度事件)。
  blender: {
    detect: () => ipcRenderer.invoke("blender:detect"),
    buildScene: (args) => ipcRenderer.invoke("blender:buildScene", args),
    download: (req) => ipcRenderer.invoke("blender:download", req),
    onDownloadProgress: (cb) => {
      const h = (_e, frac) => {
        try {
          cb(frac);
        } catch (e) {
          /* 忽略 */
        }
      };
      ipcRenderer.on("blender:download-progress", h);
      return () => ipcRenderer.removeListener("blender:download-progress", h);
    },
    // ★批G①(2026-07-05):直渲视频档逐帧进度(0..1,主进程节流 ≥2% 才推;窗口关闭 sender 销毁桥端 try/catch 吞掉不炸)。
    //   返回反注册函数——与同段 onDownloadProgress 逐字同款范式,渲染端在 finally 里 offProg?.() 反注册防泄漏。
    onBuildProgress: (cb) => {
      const h = (_e, frac) => {
        try {
          cb(frac);
        } catch (e) {
          /* 忽略 */
        }
      };
      ipcRenderer.on("blender:build-progress", h);
      return () => ipcRenderer.removeListener("blender:build-progress", h);
    },
  },
  // ★MoMask 动作生成桥(与 preload.ts / window.d.ts / desktop/motion-bridge.ts 对齐):
  //   electron 实际加载本 .cjs——漏加这里 → window.fanzi.motion 为 undefined(渲染端可选链降级"未检测到")。
  //   与 preload.ts 三边同步——check-preload-sync 是打包硬闸,漂移=打不出包。
  motion: {
    detect: () => ipcRenderer.invoke("motion:detect"),
    generate: (args) => ipcRenderer.invoke("motion:generate", args),
    retarget: (args) => ipcRenderer.invoke("motion:retarget", args),
  },
};

contextBridge.exposeInMainWorld("fanzi", api);
