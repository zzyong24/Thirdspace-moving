// Electron 主进程:开窗 + 内嵌 codex app-server 客户端(从实测通过的 appserver-test.mjs 移植)。
const { app, BrowserWindow, ipcMain, shell, dialog, Menu, protocol, Tray, nativeImage, Notification } = require("electron");
const { installApplicationMenu } = require("./app-menu.cjs");
// macOS 的复制/粘贴快捷键由原生 Edit roles 提供。保留最小菜单，但不要重新加入
// reload/forceReload/toggleDevTools，避免误刷正在生成的回合或打开调试面板。
installApplicationMenu({ Menu, appName: "媒措Moving" });
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs");
const PACKAGE_SMOKE_MODE = process.argv.includes("--package-smoke");

// Electron derives userData from package metadata by default. Pin it explicitly so
// upgrades keep accounts, projects and settings even if installer branding changes.
// Package smoke uses an isolated profile so an already-running customer app cannot
// consume the single-instance lock and hide the machine-readable smoke receipt.
const STABLE_USER_DATA_DIR = PACKAGE_SMOKE_MODE
  ? path.join(app.getPath("temp"), `meicuo-moving-package-smoke-${process.pid}`)
  : path.join(app.getPath("appData"), "shotfun-rebuild");
if (path.resolve(app.getPath("userData")) !== path.resolve(STABLE_USER_DATA_DIR)) {
  app.setPath("userData", STABLE_USER_DATA_DIR);
}
const {
  DEFAULT_IMAGE_MODEL,
  RELAY_PROVIDER_ID,
  buildThreadParams,
  buildThreadResumeParams,
  isStaleImageModel,
  migrateLegacyImageConfig,
  normalizeModelVerbosity,
  normalizeReasoningEffort,
} = require("./codex-config.cjs");
const { fetchRelayModelCatalog, relayCatalogCacheKey } = require("./relay-model-catalog.cjs");
const { buildMediaWatchSpecs, collectWorkspaceVideos, listMatchingFiles, mediaMime } = require("./media-paths.cjs");
const { resolveWorkspaceLink } = require("./workspace-links.cjs");
const { resolveWorkbenchConfig } = require("./workbench-config.cjs");
const { createLicenseService } = require("./license-service.cjs");
const { prepareLicenseStorage } = require("./license-paths.cjs");
const { createEntitlementBootstrap, createGrowthClient } = require("./entitlement-bootstrap.cjs");
const { createQwenAsrBroker, resolveQwenAsrRoute } = require("./qwen-asr-broker.cjs");
const { createManagedCredentialStore } = require("./managed-credential-store.cjs");
const { intersectSignedModelCatalog, resolveManagedRuntimeAccess: resolveRuntimeAccess } = require("./managed-runtime-access.cjs");
const { createResponsesChatBridge } = require("./responses-chat-bridge.cjs");
const { createManagedMediaBroker, resolveManagedMediaRoute } = require("./managed-media-broker.cjs");
const { createTextReferenceId, presentCodexEvent } = require("./codex-error-presentation.cjs");
const { loadProductIdentity } = require("./product-identity.cjs");
const { importClipboardFileIntoWorkspace, importPathIntoWorkspace } = require("./attachment-import.cjs");
const { buildCodexSpawnSpec } = require("./codex-spawn.cjs");
const { probeCodexRuntime, probeExecutable } = require("./runtime-probe.cjs");
const {
  buildRuntimeModelInstructions,
  runtimeModelSelection,
  runtimeModelSnapshotPath,
} = require("./runtime-model-policy.cjs");
const {
  DEFAULT_UPDATE_FEED_URL,
  downloadUpdateInstaller,
  fetchUpdateManifest,
  launchUpdateInstaller,
} = require("./update-service.cjs");
const {
  auditApplicationPaths,
  buildRuntimeEnvironment,
  resolveApplicationPaths,
  resolveExecutable,
} = require("./runtime-paths.cjs");

// sfmedia:// 自定义协议:画布节点缩略图直读工程内图片(不用把每张图 base64 打进 IPC)。
// URL 形如 sfmedia://<projectId>/<工程相对路径>;handler 里走 safeJoin 防穿越。
protocol.registerSchemesAsPrivileged([{ scheme: "sfmedia", privileges: { stream: true } }]);

let mainWindow = null; // 最近获得焦点的窗口(托盘/兜底锚点用);多窗口时代不再是唯一窗口
let tray = null;
let _quitting = false;
let licenseService = null;
let entitlementService = null;
let qwenAsrBroker = null;
let qwenAsrBrokerAccess = null;
let managedCredentialStore = null;
let managedRuntimeProjection = null;
let preferDirectCodexLaunch = false;
let activeDirectOperations = 0;
// Codex 0.144.5 只会为其内置直连模型族注册传统 function/custom 工具。
// 该值只描述本机工具协议；真正发往上游的 model 始终由 Growth 签名配置决定。
const DIRECT_TOOL_CAPABILITY_MODEL = "gpt-5.5";
function recordTextServiceDiagnostic(rawEvent, presentedError) {
  try {
    const raw = JSON.stringify(rawEvent || {});
    const statusMatch = raw.match(/(?:upstream_status|status)[^0-9]{0,8}(\d{3})/i)
      || raw.match(/unexpected status\s+(\d{3})/i);
    const dir = path.join(app.getPath("userData"), "reports");
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, "text-service-events.jsonl"), `${JSON.stringify({
      at: new Date().toISOString(),
      referenceId: String(presentedError.referenceId || ""),
      category: String(presentedError.code || "TEXT_SERVICE_ERROR"),
      method: String(rawEvent?.method || "").slice(0, 120),
      upstreamStatus: statusMatch ? Number(statusMatch[1]) : null,
    })}\n`, "utf8");
  } catch {}
}
// 对话框锚定到发起它的窗口(多窗口时不再全锚到第一个窗口)
function winOf(e) {
  try { const w = e && e.sender && BrowserWindow.fromWebContents(e.sender); if (w) return w; } catch {}
  return BrowserWindow.getFocusedWindow() || mainWindow;
}
function broadcastAll(channel, payload) {
  for (const w of BrowserWindow.getAllWindows()) {
    try { if (!w.webContents.isDestroyed()) w.webContents.send(channel, payload); } catch {}
  }
}

// 开发态、安装态只允许通过这一份布局解析器定位代码、技能和四个运行内核。
// 禁止每个功能各自拼 resources/app.asar/PATH，否则就会出现“文件已打包但调用不到”。
const APP_PATHS = resolveApplicationPaths({
  isPackaged: app.isPackaged,
  resourcesPath: process.resourcesPath,
  mainDir: __dirname,
});
function resolveEngineDir() { return APP_PATHS.engineDir; }

// codex 可执行解析(启动 与 启动校验 必须共用同一条链,否则装机后校验误报"缺失"):
// cfg.codexExe(用户显式指定)→ 随包 resources/runtime/codex/codex.exe。找不到返回 null。
function resolveCodexExe(cfg) {
  return resolveExecutable("codex", APP_PATHS, {
    customPath: cfg && cfg.codexExe,
    allowPathFallback: false,
  });
}

// 打包发布:随包 ffmpeg/ffprobe(resources/runtime/bin)与 node(resources/runtime/node)优先入 PATH——
// engine 脚本、codex 子 shell(技能里全是 `node xxx.mjs`)、诊断探测全按 PATH 找,这里一次注入全员继承。
// ★客户干净机器没装 Node,不随包带 node.exe 的话技能每条引擎命令都死(客户装机实锤),而旧诊断
//   报的是 Electron 内核版本永远绿——现在 node 必须随包 + 诊断真探 PATH 上的 node。
Object.assign(process.env, buildRuntimeEnvironment(APP_PATHS, process.env));

// node 可执行解析:随包 runtime/node/node.exe 优先;开发机回退 PATH 上的 node。
// 跑引擎脚本一律用它——绝不能用 process.execPath(打包后那是应用本体,当 node 用会拉起第二个应用)。
function resolveNodeExe() {
  return resolveExecutable("node", APP_PATHS);
}

// P1-16:原子写(临时文件 + rename),防写一半崩溃/断电/磁盘满清空注册表/会话/配置。
function atomicWriteFile(p, str) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, str);
  fs.renameSync(tmp, p);
}

// ---- 技能库:扫 skills/<id>/SKILL.md,解析 frontmatter,内容作为 developerInstructions 注入 ----
const SKILLS_DIR = APP_PATHS.skillsDir;
const AUTOPILOT_INSTRUCTIONS_PATH = path.join(SKILLS_DIR, "_shared", "ai-director-autopilot.md");
const WINDOWS_FILE_EDITING_INSTRUCTIONS_PATH = path.join(SKILLS_DIR, "_shared", "windows-safe-file-editing.md");

function parseFrontmatter(md) {
  const m = md.match(/^---\s*[\r\n]([\s\S]*?)[\r\n]---/);
  const out = {};
  if (m) {
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^(\w+)\s*:\s*(.*)$/);
      if (kv) out[kv[1]] = kv[2].trim();
    }
  }
  return out;
}

function listSkills() {
  try {
    return fs
      .readdirSync(SKILLS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => {
        const p = path.join(SKILLS_DIR, d.name, "SKILL.md");
        if (!fs.existsSync(p)) return null;
        const fm = parseFrontmatter(fs.readFileSync(p, "utf8"));
        return { id: d.name, title: fm.title || fm.name || d.name, description: fm.description || "" };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function readSkillInstructions(skillId) {
  // 每个会话都先装入 AI 制片人总控；没选模式时不再退化成“纯聊天”，而是由 universal 自动识别。
  const selectedSkillId = String(skillId || "universal").trim() || "universal";
  const parts = [];
  try { parts.push(fs.readFileSync(WINDOWS_FILE_EDITING_INSTRUCTIONS_PATH, "utf8")); } catch {}
  try { parts.push(fs.readFileSync(AUTOPILOT_INSTRUCTIONS_PATH, "utf8")); } catch {}
  try { parts.push(fs.readFileSync(path.join(SKILLS_DIR, selectedSkillId, "SKILL.md"), "utf8")); } catch {}
  // 非法/已删除的历史 skillId 也必须回落到智能路由，不能给客户一个没有生产规则的 Codex。
  if (parts.length < 2 && selectedSkillId !== "universal") {
    try { parts.push(fs.readFileSync(path.join(SKILLS_DIR, "universal", "SKILL.md"), "utf8")); } catch {}
  }
  return parts.filter(Boolean).join("\n\n---\n\n") || null;
}

// ---- Codex app-server 客户端:spawn codex、JSON-RPC over stdio、事件转发 ----
// ★并行会话架构:一个会话(convId)= 一个 CodexClient = 一个 codex 进程,互不干扰同时跑;
//   事件带 _convId/_projectId 信封广播到全部窗口,各窗口只认自己会话的事件。
class CodexClient {
  constructor(convId, projectId) {
    this.convId = convId || null;       // 归属会话(事件信封)
    this.projectId = projectId || null; // 归属项目(workDir/媒体轮询按它走,不读全局活跃)
    this.child = null;
    this.buf = "";
    this.nextId = 1;
    this.pending = new Map(); // id -> {resolve, reject, timer}
    this.threadId = null;
    this.workDir = null;
    this.turnActive = false; // 是否有回合在飞(sessionStatus 广播/切回会话恢复 running 态)
    this.turnStartedAt = 0; // 主进程权威回合起点；切窗口后前端必须接着计时，不能从 0 重播“思考中”
    this.lastTurnEventAt = 0; // 最近一次 app-server 事件；供新窗口恢复停滞看门狗
    this.lastTurnEventMethod = "";
    this.lastUsedAt = Date.now(); // 空闲会话 LRU:达到进程上限时优先回收最久未使用者
    this.emittedImages = new Set();
    this.imgTimer = null;
    this.responsesChatBridge = null;
    this.managedMediaBroker = null;
    this.startedConfigRev = 0; // 启动这个引擎时用的 config.configRev(codex:start 复用判定 = 与磁盘现值比对)
    this.turnReferenceId = "";
  }
  _status(active) {
    const now = Date.now();
    if (active && !this.turnActive) {
      this.turnStartedAt = now;
      this.lastTurnEventAt = now;
      this.lastTurnEventMethod = "turn/start";
    }
    if (this.turnActive === active) return;
    this.turnActive = active;
    this._emit("codex:sessionStatus", {
      convId: this.convId,
      projectId: this.projectId,
      turnActive: active,
      turnStartedAt: this.turnStartedAt,
      lastEventAt: this.lastTurnEventAt,
      lastEventMethod: this.lastTurnEventMethod,
    });
  }
  // 把攒着的流式增量立即终稿落盘(回合结束/停止时)
  _flushAcc() {
    if (!this._acc) return;
    for (const [iid, a] of this._acc) {
      if (a.timer) { clearTimeout(a.timer); a.timer = null; }
      if (a.text && this.convId && this.projectId) {
        try { setConvMessage(this.projectId, this.convId, { cid: "it_" + iid, role: "assistant", kind: "assistant", text: a.text }); } catch {}
      }
    }
    this._acc.clear();
  }
  // 轮询新旧工作流的图片/视频目录；作者短剧、转绘规范目录也必须能进聊天与画布。
  startMediaWatch() {
    if (this.imgTimer) clearInterval(this.imgTimer);
    const specs = buildMediaWatchSpecs(this.workDir);
    this._mediaSizes = this._mediaSizes || new Map(); // P1-14:上次轮询各文件大小,用于"稳定才发"
    // ★基线扫描:启动时已存在的产物只登记不推送——否则每次开新会话,工作区里的老图老视频
    //   全被当"新产物"刷屏进聊天(装机实测踩过)。只有本次会话之后新落盘的才推。
    for (const s of specs) {
      for (const p of listMatchingFiles(s.dir, s.re)) this.emittedImages.add(p);
    }
    this.imgTimer = setInterval(() => {
      for (const s of specs) {
        for (const p of listMatchingFiles(s.dir, s.re)) {
          const f = path.basename(p);
          if (this.emittedImages.has(p)) continue;
          let st;
          try { st = fs.statSync(p); } catch { continue; }
          if (st.size < s.minSize) continue;
          // P1-14:大小和上一轮相同才算写完,避免把仍在写的大视频提前发出(否则前端显示半截/黑屏)
          const prev = this._mediaSizes.get(p);
          this._mediaSizes.set(p, st.size);
          if (prev !== st.size) continue;
          this.emittedImages.add(p);
          const relPath = path.relative(this.workDir, p).replace(/\\/g, "/"); // P1-14:工程相对路径,不暴露绝对用户名路径
          try {
            if (st.size > s.maxInline) {
              this._emit(s.event, { path: relPath, dataUrl: "" }); // 太大不内联,前端用 IPC 按相对路径加载
            } else {
              const b64 = fs.readFileSync(p).toString("base64");
              this._emit(s.event, { path: relPath, dataUrl: `data:${mediaMime(f, s.kind)};base64,${b64}` });
            }
            // 有些作者脚本不改 artifacts.json；文件稳定落盘本身也要驱动画布立即刷新。
            broadcastAll("shotfun:artifact-ready", { projectId: this.projectId, artifact: { path: relPath, type: s.kind, size: st.size, updatedAt: st.mtimeMs } });
            console.log(`[main] ${s.emoji} 新产物: ${f} (${Math.round(st.size / 1024)}KB)`);
          } catch {}
        }
      }
    }, 1500);
  }
  _emit(channel, payload) {
    // 广播到全部窗口(多窗口并行);对象负载统一附会话信封
    try {
      const p = payload && typeof payload === "object" && !Array.isArray(payload)
        ? { ...payload, _convId: this.convId, _projectId: this.projectId }
        : payload;
      for (const w of BrowserWindow.getAllWindows()) {
        try { if (!w.webContents.isDestroyed()) w.webContents.send(channel, p); } catch {}
      }
    } catch {}
  }
  request(method, params, timeoutMs = 60000) {
    return new Promise((resolve, reject) => {
      if (!this.child) return reject(new Error("codex 未启动"));
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        console.log(`[main] ✗ 请求超时 ${method} id=${id}`);
        reject(new Error(`codex 请求 ${method} 超时`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      console.log(`[main] → ${method} id=${id}`);
      try {
        this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      } catch (e) {
        clearTimeout(timer); this.pending.delete(id);
        console.log(`[main] ✗ stdin 写入失败 ${method}: ${e.message}`);
        reject(new Error("stdin 写入失败: " + e.message));
      }
    });
  }
  notify(method, params = {}) {
    if (!this.child) throw new Error("codex 未启动");
    this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }
  _failPending(error) {
    const err = error instanceof Error ? error : new Error(String(error || "codex 连接已断开"));
    for (const [, pending] of this.pending) {
      try { clearTimeout(pending.timer); pending.reject(err); } catch {}
    }
    this.pending.clear();
  }
  // 服务端→客户端 JSON-RPC 请求(带 id 的 method,如审批请求)必须应答,否则 codex 挂起等待。
  respond(id, result) {
    try { if (this.child) this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n"); } catch (e) { console.log("[main] ✗ respond 写入失败:", e.message); }
  }
  _onLine(line) {
    let v;
    try { v = JSON.parse(line); } catch { console.log("[main] 非JSON行:", line.slice(0, 120)); return; }
    const rawEvent = v;
    v = presentCodexEvent(v, { referenceId: this.turnReferenceId || createTextReferenceId() });
    if (v !== rawEvent && v?.params?.error?.referenceId) recordTextServiceDiagnostic(rawEvent, v.params.error);
    if (v.method && v.id !== undefined) {
      // 服务端请求(审批/需要用户输入):转发给渲染进程渲染审批卡,等 codex:respond 回执
      console.log(`[main]   ← server-request ${v.method} id=${v.id}`);
      this._emit("codex:serverRequest", v);
    } else if (v.method) {
      console.log(`[main]   ← event ${v.method}`);
      const mlow = String(v.method).toLowerCase();
      if (this.turnActive) {
        this.lastTurnEventAt = Date.now();
        this.lastTurnEventMethod = String(v.method).slice(0, 160);
      }
      // ★主进程侧流式落盘:助手文本增量直接攒进存档(cid=it_<itemId>,与前端气泡同 id)——
      //   视图切走/窗口关掉,后台会话照样每 2.5s 写盘;切回来按同 cid 无缝接上,一段不丢。
      if (this.convId && this.projectId && mlow.includes("delta") && /(agent|message|assistant|output_text|content)/.test(mlow) && !/reason|think/.test(mlow)) {
        try {
          const p = v.params || {};
          const iid = String(p.itemId ?? p.item_id ?? (p.item && p.item.id) ?? "__cur");
          const piece = p.delta ?? (p.msg && p.msg.delta) ?? "";
          if (piece) {
            const acc = this._acc || (this._acc = new Map());
            const a = acc.get(iid) || { text: "", timer: null };
            a.text += piece;
            if (!a.timer) a.timer = setTimeout(() => { a.timer = null; try { setConvMessage(this.projectId, this.convId, { cid: "it_" + iid, role: "assistant", kind: "assistant", text: a.text }); } catch {} }, 2500);
            acc.set(iid, a);
          }
        } catch {}
      }
      // 回合终点/错误 → 终稿落盘 + sessionStatus 灭灯(侧栏转圈/切回会话恢复 running 都靠它)
      if (/task_complete|turn.?complete|task_finished|response\.completed|turn.?failed|[._/]error$/i.test(String(v.method))) {
        this._flushAcc();
        this._status(false);
      }
      this._emit("codex:event", v); // 通知转发
    } else if (v.id !== undefined && this.pending.has(v.id)) {
      console.log(`[main]   ← resp id=${v.id} ${v.error ? "ERROR" : "ok"}`);
      const { resolve, reject, timer } = this.pending.get(v.id);
      clearTimeout(timer);
      this.pending.delete(v.id);
      if (v.error) reject(new Error(JSON.stringify(v.error)));
      else resolve(v.result ?? null);
    }
  }
  async start(cfg) {
    this.lastUsedAt = Date.now();
    if (this.child || this.responsesChatBridge || this.managedMediaBroker) this._killTree(); // win32 下 codex 是孙进程,必须树杀防孤儿
    if (this.imgTimer) { clearInterval(this.imgTimer); this.imgTimer = null; }
    this.emittedImages = new Set();
    this.startedConfigRev = Number(cfg && cfg.configRev) || 0; // 记住本次启动用的配置版本(复用判定 + 回给前端存进 conv.threadConfigRev)
    const codexHome = path.join(app.getPath("userData"), "codex-home");
    fs.mkdirSync(codexHome, { recursive: true }); // codex 要求 CODEX_HOME 目录必须存在,否则启动即退出
    // 干掉 codex 自带的内置 .system 技能(imagegen 等会往聊天里漏一大坨英文说明);保留 marker 防重建。只用我们自己的技能。
    for (const s of ["imagegen", "openai-docs", "plugin-creator", "skill-creator", "skill-installer"]) {
      try { fs.rmSync(path.join(codexHome, "skills", ".system", s), { recursive: true, force: true }); } catch {}
    }
    // 正式路径优先使用 Growth 受管凭证；旧中转站登录仅作存量兼容。
    const runtimeAccess = resolveManagedRuntimeAccess(cfg);
    let apiKey = runtimeAccess.apiKey;
    let providerBaseUrl = runtimeAccess.baseUrl;
    cfg = { ...cfg, baseUrl: providerBaseUrl, model: runtimeAccess.model || cfg.model, wireApi: runtimeAccess.wireApi || cfg.wireApi };
    if (!apiKey) throw new Error("当前创作能力尚未准备好，请联网刷新授权后重试");
    if (runtimeAccess.modelError) throw new Error(runtimeAccess.modelError);
    if (!cfg.model || !String(cfg.model).trim()) throw new Error("未配置文本模型:请到 设置 → 模型配置 → 默认模型 填写(例如 yunwu/gpt-5.5)再开始对话");
    let codexModel = cfg.model;
    // 当前 Codex 仅支持 Responses wire；Growth 若签发 openai_chat，则在主进程内启用随机鉴权的
    // 127.0.0.1 协议桥。受管长期 token 只由桥持有，绝不交给 Codex 子进程或 renderer。
    if (runtimeAccess.requiresResponsesChatBridge) {
      this.responsesChatBridge = await createResponsesChatBridge({
        upstreamBaseUrl: runtimeAccess.baseUrl,
        upstreamToken: runtimeAccess.apiKey,
        targetModel: cfg.model,
      });
      providerBaseUrl = this.responsesChatBridge.baseUrl;
      apiKey = this.responsesChatBridge.authToken;
      codexModel = DIRECT_TOOL_CAPABILITY_MODEL;
      cfg = { ...cfg, baseUrl: providerBaseUrl, wireApi: "responses" };
    }
    // 生成引擎路径 + 工作目录(codex 在这里跑命令、落产物)
    const engineDir = resolveEngineDir();
    // ★并行会话:工作目录=会话所属项目(创建时钉死),绝不读全局活跃——否则 A 项目会话后台跑着,
    //   用户切到 B 项目,A 的产物就会落进 B(并行架构的第一杀手)。
    this.workDir = this.projectId ? rootForProject(this.projectId) : getActiveWorkDir();
    fs.mkdirSync(this.workDir, { recursive: true });
    const runtimeModels = runtimeModelSelection(cfg, DEFAULT_CONFIG);
    let managedMediaAccess = null;
    const mediaRoute = resolveManagedMediaRoute(managedRuntimeProjection, runtimeModels.videoModel);
    if (runtimeAccess.managed && mediaRoute) {
      this.managedMediaBroker = createManagedMediaBroker({
        upstreamBaseUrl: mediaRoute.baseURL,
        upstreamToken: runtimeAccess.apiKey,
        quotePaidTasks: async (body) => {
          const ticket = await licenseService.requestConfigTicket();
          const digest = crypto.createHash("sha256")
            .update(JSON.stringify(body || {}))
            .digest("hex");
          return growthClient.createPaidTaskQuote({
            ticket: ticket.configAccessTicket,
            idempotencyKey: `moving-paid-quote:${digest}`,
            body,
          });
        },
      });
      managedMediaAccess = await this.managedMediaBroker.start();
    }
    try {
      atomicWriteFile(runtimeModelSnapshotPath(this.workDir), JSON.stringify({
        ...runtimeModels,
        updatedAt: new Date().toISOString(),
      }, null, 2));
    } catch (error) {
      console.warn(`[main] 写运行时模型快照失败: ${error.message}`);
    }
    // 审批模式(对齐 ShotFun 的权限切换):approval=on-request(agent 跑命令/改文件前弹审批卡)/ 默认 full-auto。
    const approvalOn = cfg.approvalMode === "approval";
    const approvalPolicy = approvalOn ? "on-request" : "never";
    const sandboxMode = approvalOn ? "workspace-write" : "danger-full-access";
    // ★商业铁律(用户拍板 2026-07-16):生成流量只走自家中转站计费,不提供任何第三方端点入口。
    //   旧版"自定义模型带 BaseURL/Key"(cfg.customProvider)已整体拆除;老档残留的 customProvider 一律忽略。
    const tq = (s) => String(s == null ? "" : s).replace(/"/g, ""); // TOML 字符串值剥引号,防 -c 参数注入
    const args = [
      "app-server", "--stdio",
      "-c", 'model_providers.relay.name="Relay"',
      "-c", `model_providers.relay.base_url="${tq(cfg.baseUrl)}"`,
      "-c", 'model_providers.relay.env_key="RELAY_API_KEY"',
      "-c", `model_providers.relay.wire_api="${tq(cfg.wireApi || "responses")}"`,
      "-c", `model_provider="${RELAY_PROVIDER_ID}"`,
      "-c", `model="${tq(codexModel)}"`,
      // Chat 上游不承载 Codex 自带的 tool_search/web_search；显式关闭，避免桥静默丢工具。
      "-c", "features.tool_search=false",
      "-c", "features.web_search=false",
      "-c", 'web_search="disabled"',
      "-c", `model_reasoning_effort="${normalizeReasoningEffort(cfg.reasoningEffort)}"`,
      "-c", `model_verbosity="${normalizeModelVerbosity(cfg.modelVerbosity)}"`,
      "-c", `approval_policy="${approvalPolicy}"`,
      // full-auto 允许 codex 跑命令(出图脚本要联网+写文件);审批模式收紧成 workspace-write,越界动作走审批卡。
      "-c", `sandbox_mode="${sandboxMode}"`,
      "-c", 'shell_environment_policy.inherit="all"',
    ];
    // P1-17:codex 可执行解析——与启动校验共用 resolveCodexExe(cfg.codexExe → 随包 runtime/codex)。
    const codexExe = resolveCodexExe(cfg);
    if (!codexExe) throw new Error("找不到 codex 可执行文件:请在设置里指定,或把 codex 放进 resources/runtime/codex/");
    console.log(`[main] spawn codex: exe=${codexExe}`);
    console.log(`[main]   home=${codexHome} keyLen=${apiKey.length} targetModel=${cfg.model} capabilityProfile=${codexModel} work=${this.workDir}`);
    const spawnEnv = {
      ...process.env,
      CODEX_HOME: codexHome,
      RELAY_API_KEY: apiKey,
      FANZI_BASE_URL: cfg.baseUrl,
      FANZI_KEY: apiKey,
      // 视频引擎使用独立的本机媒体代理。受管上游 token 只留在 Electron 主进程；
      // Codex 子进程只拿随机 loopback bearer，不能读取或转发供应商长期凭据。
      SHOTFUN_VIDEO_BASE_URL: managedMediaAccess?.baseUrl || "",
      SHOTFUN_VIDEO_KEY: managedMediaAccess?.authToken || "",
      SHOTFUN_VIDEO_API_FORMAT: managedMediaAccess?.apiFormat || "",
      SHOTFUN_CHAT_MODEL: runtimeModels.chatModel,
      SHOTFUN_IMAGE_MODEL: runtimeModels.imageModel,
      SHOTFUN_VIDEO_MODEL: runtimeModels.videoModel,
      SHOTFUN_ENGINE_DIR: engineDir,
      SHOTFUN_WORK_DIR: this.workDir,
      SHOTFUN_NODE_EXE: resolveNodeExe(),
      SHOTFUN_PATCH_HELPER: path.join(engineDir, "safe-apply-patch.mjs"),
      // ASR 不复用 OmniHi 长期 Key。引擎只拿随机本机 broker 凭据；Activity ticket 与
      // Growth/Qwen 临时 token 始终留在 Electron 主进程内存。
      SHOTFUN_ASR_BROKER_URL: qwenAsrBrokerAccess?.origin || "",
      SHOTFUN_ASR_BROKER_TOKEN: qwenAsrBrokerAccess?.authToken || "",
      // runs 账本落点(run-ledger.mjs 读它)= 工程根/.shotfun/runs。始终注入,
      // 让引擎脚本的 run 落进工程内,绝不写进 skill 包(拒写包内逻辑靠这个兜底)。
      SHOTFUN_OUTPUT_DIR: path.join(this.workDir, ".shotfun", "runs"),
      // 治 codex 在 Windows 上跑 python 时中文路径变 ??(转绘/源片分析 等)。
      // PYTHONUTF8=1 让 Python 用 UTF-8 认 argv/stdin/文件系统;PYTHONIOENCODING 兜底 IO 编码。
      PYTHONUTF8: "1",
      PYTHONIOENCODING: "utf-8",
    };
    // 启动与环境检测共用同一份 spec。正常 Windows 使用 System32 下 cmd.exe 的绝对路径切 UTF-8；
    // 精简系统或异常 PATH 找不到 cmd 时自动直启 Codex，绝不再报 spawn cmd.exe ENOENT。
    const launch = buildCodexSpawnSpec({ codexExe, args, env: spawnEnv, preferDirect: preferDirectCodexLaunch });
    console.log(`[main] codex launch mode=${launch.mode} command=${launch.command}`);
    this.child = spawn(launch.command, launch.args, launch.options);
    console.log(`[main] spawn pid=${this.child.pid}`);
    this.child.stdout.setEncoding("utf8"); // P2-02:UTF-8 解码,中文/emoji 不因跨 chunk 断成乱码
    this.child.stdout.on("data", (d) => {
      this.buf += d;
      if (this.buf.length > 8 * 1024 * 1024) this.buf = this.buf.slice(-4 * 1024 * 1024); // P2-02:缓冲上限,防超长无换行输出撑爆内存
      let i;
      while ((i = this.buf.indexOf("\n")) >= 0) {
        const l = this.buf.slice(0, i);
        this.buf = this.buf.slice(i + 1);
        if (l.trim()) this._onLine(l);
      }
    });
    this.child.stderr.setEncoding("utf8");
    this.child.stderr.on("data", (d) => {
      console.log(`[main]   STDERR ${d.trim().slice(0, 220)}`);
      this._emit("codex:stderr", d);
    });
    const spawnedChild = this.child;
    spawnedChild.on("exit", (c) => {
      console.log(`[main] ✗ codex 进程退出 code=${c}`);
      this._emit("codex:stderr", `codex 进程退出 ${c}`);
      if (this.child === spawnedChild) {
        this.child = null; // 退出即置空(同代守卫):防对复用 pid 误 taskkill/写死 stdin
        this.threadId = null;
        this._failPending(new Error(`codex 进程已退出(code=${c})`));
        this._flushAcc();
        this._status(false);
      }
    });
    this.child.on("error", (e) => {
      console.log(`[main] ✗ codex 启动错误 ${e.message}`);
      this._emit("codex:stderr", `codex 启动错误 ${e.message}`);
      if (this.child === spawnedChild) this._failPending(new Error(`codex 启动错误:${e.message}`));
    });

    console.log("[main] start(): 发 initialize…");
    const appVer = (readJsonSafe(APP_PATHS.packageJsonPath) || {}).version || "0.0.0";
    await this.request("initialize", { clientInfo: { name: "shotfun-rebuild", version: appVer } });
    this.notify("initialized", {}); // app-server 标准握手:initialize 响应后必须发 initialized 通知
    console.log("[main] start(): initialize 完成,发 thread/start…");
    let devInstructions = readSkillInstructions(cfg.skillId);
    // 技能库给 codex 子进程用的真实路径:打包后 skills/ 在 app.asar.unpacked(子进程读不了 asar 包内,
    // 不给路径它会满盘找技能文件——装机实测一次 1277 步的检索风暴)。
    const skillsDirForChild = SKILLS_DIR;
    if (devInstructions) {
      // 把技能里的占位符换成真实绝对路径(避免 Windows shell 变量展开问题)
      devInstructions = devInstructions
        .split("{{ENGINE_DIR}}").join(engineDir.replace(/\\/g, "/"))
        .split("{{SKILLS_DIR}}").join(skillsDirForChild.replace(/\\/g, "/"))
        .split("{{WORK_DIR}}").join(this.workDir.replace(/\\/g, "/"))
        .split("{{CHAT_MODEL}}").join(runtimeModels.chatModel)
        .split("{{VIDEO_MODEL}}").join(runtimeModels.videoModel)
        .split("{{IMAGE_MODEL}}").join(runtimeModels.imageModel);
    }
    // 作者参考文件是运行时由 Codex 再读取的，文件里的占位符不会经过上面的字符串替换。
    // 因此在最终 developer instructions 末尾再钉一份精确模型合同，禁止旧示例 SKU 覆盖设置页。
    devInstructions = [devInstructions, buildRuntimeModelInstructions(runtimeModels)].filter(Boolean).join("\n\n---\n\n");
    console.log(`[main] 技能: ${cfg.skillId || "(无·纯聊天)"}  指令长度=${devInstructions ? devInstructions.length : 0}`);
    // ★真线程恢复:会话带 threadId 就先试 thread/resume(codex 把线程 rollout 存在 CODEX_HOME/sessions,
    //   恢复=原线程完整上下文含工具态,比 3500 字文本回放强得多);失败/不支持才回退新开线程。
    let resumed = false;
    if (cfg.resumeThreadId) {
      try {
        const resumeParams = buildThreadResumeParams({
          threadId: cfg.resumeThreadId,
          model: codexModel,
          approvalPolicy,
          cwd: this.workDir,
          developerInstructions: devInstructions,
        });
        const rs = await this.request("thread/resume", resumeParams, 20000);
        this.threadId = rs?.thread?.id || cfg.resumeThreadId;
        resumed = true;
        console.log(`[main] ✅ thread/resume 成功 threadId=${this.threadId}`);
      } catch (e) { console.log(`[main] thread/resume 不可用(${(e && e.message) || e}),新开线程`); }
    }
    if (!this.threadId) {
      const threadParams = buildThreadParams({ model: codexModel, approvalPolicy, cwd: this.workDir, developerInstructions: devInstructions });
      const ts = await this.request("thread/start", threadParams);
      this.threadId = ts?.thread?.id;
      if (!this.threadId) throw new Error("thread/start 未返回 thread.id");
    }
    console.log(`[main] ✅ start() 完成 threadId=${this.threadId} resumed=${resumed} configRev=${this.startedConfigRev}`);
    this.startMediaWatch();
    return { threadId: this.threadId, resumed, startedConfigRev: this.startedConfigRev };
  }
  async send(text) {
    if (!this.threadId) throw new Error("codex 尚未启动");
    this.lastUsedAt = Date.now();
    this.turnReferenceId = createTextReferenceId();
    this._status(true); // 回合起飞
    try {
      return await this.request("turn/start", {
        threadId: this.threadId,
        input: [{ type: "text", text, text_elements: [] }],
      });
    } catch (e) { this._status(false); throw e; }
  }
  stop() {
    if (this.imgTimer) { clearInterval(this.imgTimer); this.imgTimer = null; }
    for (const [, p] of this.pending) { try { clearTimeout(p.timer); p.reject(new Error("已停止")); } catch {} }
    this.pending.clear();
    this._flushAcc(); // 被杀前把攒着的半截回复写进存档
    this._killTree();
    this.threadId = null;
    this._status(false);
    console.log(`[main] codex 已停止 conv=${this.convId}`);
  }
  // 杀整棵进程树:win32 下 codex 是 cmd(chcp 包壳)的孙进程,child.kill() 只杀 cmd 会留孤儿 codex(P0-06)。
  _killTree() {
    const bridge = this.responsesChatBridge;
    this.responsesChatBridge = null;
    if (bridge) { try { bridge.close(); } catch {} }
    const mediaBroker = this.managedMediaBroker;
    this.managedMediaBroker = null;
    if (mediaBroker) { try { void mediaBroker.stop(); } catch {} }
    const c = this.child;
    this.child = null;
    if (!c || c.pid == null) return;
    // ★已退出的绝不 taskkill:pid 可能已被系统复用,按裸 pid 树杀会误杀无关进程(exit 后 Node 置 exitCode/signalCode)。
    if (c.exitCode !== null || c.signalCode !== null) return;
    if (process.platform === "win32") {
      try {
        const tk = spawn("taskkill", ["/pid", String(c.pid), "/T", "/F"], { windowsHide: true });
        tk.on("error", () => { try { c.kill(); } catch {} }); // spawn 失败(策略拦截/句柄耗尽)是异步 error,无监听会炸主进程
      } catch { try { c.kill(); } catch {} }
    } else {
      try { c.kill(); } catch {}
    }
  }
}

// ---- 会话引擎池:convId → CodexClient,并行互不干扰;上限防爆内存(每个 codex 进程 ~200MB)----
const sessions = new Map();
const MAX_SESSIONS = 3;
function liveSessionCount() {
  let n = 0;
  for (const c of sessions.values()) if (c.child) n++;
  return n;
}
function stopAllSessions() {
  for (const [id, c] of sessions) { try { c.stop(); } catch {} sessions.delete(id); }
}

// ---- 账号系统:登录中转站(new-api)账号,session cookie + 生成令牌,用户不碰 key ----
// 契约(读 D:\中转站\new-api 源码确认):
//   POST /api/user/login {username,password} → 种 session cookie,data:{id,username,display_name,...}
//   GET  /api/user/self (需 cookie + New-Api-User 头) → data:{quota,used_quota,...}
//   GET  /api/token/?p=1&page_size=N → data.items:[{key,status,...}],生成用 key = "sk-"+key
//   GET  /api/user/topup/info → data:{enable_online_topup,pay_methods,min_topup,...}
//   POST /api/user/pay {amount,payment_method} → xunhu 返回 data.open_url(可直接打开的支付页)
//   GET  /api/status(公开)→ data:{quota_per_unit,price,server_address,...}
// 注意:所有 UserAuth 接口都强制要求 "New-Api-User: <用户id>" 请求头,否则 401。
const AUTH_PATH = path.join(app.getPath("userData"), "auth.json");
let authState = null; // { base, userId, username, displayName, cookies:{name:value}, genToken }

function loadAuth() {
  try { authState = JSON.parse(fs.readFileSync(AUTH_PATH, "utf8")); } catch { authState = null; }
  if (authState && typeof authState === "object") delete authState.genToken;
}
function saveAuth() {
  try {
    if (authState) {
      const { genToken: _memoryOnlyToken, ...persistable } = authState;
      atomicWriteFile(AUTH_PATH, JSON.stringify(persistable, null, 2));
    }
    else fs.rmSync(AUTH_PATH, { force: true });
  } catch {}
}
loadAuth();

// 生成走 https://host/v1,账号/控制台走 https://host/api → 从 baseUrl 去掉尾部 /v1 得到账号 base
function accountBaseFrom(baseUrl) {
  let b = String(baseUrl || "").trim().replace(/\/+$/, "");
  b = b.replace(/\/v1$/i, "");
  return b.replace(/\/+$/, "");
}
function cookieHeader(jar) {
  return Object.entries(jar || {}).map(([k, v]) => `${k}=${v}`).join("; ");
}
function absorbCookies(jar, res) {
  let list = [];
  try {
    if (typeof res.headers.getSetCookie === "function") list = res.headers.getSetCookie();
    else { const sc = res.headers.get("set-cookie"); if (sc) list = [sc]; }
  } catch {}
  for (const c of list) {
    const kv = String(c).split(";")[0];
    const eq = kv.indexOf("=");
    if (eq > 0) jar[kv.slice(0, eq).trim()] = kv.slice(eq + 1).trim();
  }
}
async function accountFetch(base, pathName, { method = "GET", body, jar, userId, timeoutMs = 15000 } = {}) {
  const headers = { "Content-Type": "application/json" };
  const ck = cookieHeader(jar);
  if (ck) headers["Cookie"] = ck;
  if (userId !== undefined && userId !== null) headers["New-Api-User"] = String(userId); // new-api UserAuth 硬性要求
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(base + pathName, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
      signal: ac.signal,
    });
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error(`账号服务请求超时(${timeoutMs}ms):${pathName}`);
    throw e;
  } finally { clearTimeout(timer); }
  if (jar) absorbCookies(jar, res);
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

// /api/status 公开信息缓存:quota_per_unit(默认 500000,即 1 积分)与单价 price(元/积分)
let statusCache = null;
async function fetchStatusInfo(base) {
  if (statusCache && statusCache.base === base) return statusCache;
  let quotaPerUnit = 500000, price = 1, quotaDisplayType = "CNY", serverAddress = "";
  try {
    const r = await accountFetch(base, "/api/status", {});
    const d = (r.data && r.data.data) || {};
    if (Number(d.quota_per_unit) > 0) quotaPerUnit = Number(d.quota_per_unit);
    if (Number(d.price) > 0) price = Number(d.price);
    if (typeof d.quota_display_type === "string" && d.quota_display_type) quotaDisplayType = d.quota_display_type;
    if (typeof d.server_address === "string") serverAddress = d.server_address.replace(/\/+$/, "");
  } catch {}
  statusCache = { base, quotaPerUnit, price, quotaDisplayType, serverAddress };
  return statusCache;
}
// 网页控制台地址:优先服务端配置的 server_address(可能与 API 域不同)
async function consoleBase(base) {
  const st = await fetchStatusInfo(base);
  return st.serverAddress || base;
}

async function fetchLegacySelf() {
  // ★ DEV-ONLY 登录跳过(可逆, env 开关): SHOTFUN_SKIP_LOGIN=1 时伪造"已登录"让 renderer
  //   越过登录页。注意 authState 仍为空 → 真实 relay 调用(模型/生成)仍需真登录(X-08)。
  //   默认(无此 env)行为/Windows 分发完全不变。
  if (process.env.SHOTFUN_SKIP_LOGIN === "1") {
    return {
      loggedIn: true,
      username: "dev", displayName: "开发模式",
      credits: 0, usedQuota: 0,
      user: { id: 0, username: "dev", display_name: "开发模式", quota: 0, used_quota: 0 },
      quotaPerUnit: 1, price: 0, quotaDisplayType: "", creditsPerYuan: 1,
    };
  }
  if (!authState) return { loggedIn: false };
  const { base, cookies, userId } = authState;
  const r = await accountFetch(base, "/api/user/self", { jar: cookies, userId });
  if (!r.data || r.data.success !== true) {
    return { loggedIn: false, message: (r.data && r.data.message) || "登录已过期，请重新登录" };
  }
  saveAuth(); // session cookie 可能被刷新,落盘
  const st = await fetchStatusInfo(base);
  const d = r.data.data || {};
  const quota = Number(d.quota) || 0;
  const usedQuota = Number(d.used_quota) || 0;
  return {
    loggedIn: true,
    // ★扁平字段:前端(侧栏账号胶囊/设置页/充值页)读的是顶层 username/displayName/credits,
    //   与 mock 夹具同形。只给嵌套 user 会让真机显示"未登录/--积分"(装机实测踩过)。
    username: d.username || (authState && authState.username) || "",
    displayName: d.display_name || (authState && authState.displayName) || "",
    credits: st.quotaPerUnit > 0 ? quota / st.quotaPerUnit : 0,
    usedQuota,
    user: {
      id: d.id, username: d.username, display_name: d.display_name || "",
      quota, used_quota: usedQuota,
    },
    quotaPerUnit: st.quotaPerUnit,
    price: st.price,
    quotaDisplayType: st.quotaDisplayType,
    // price 是“每 1 积分需支付多少元”；充值页必须按服务端实时比例展示，禁止写死。
    creditsPerYuan: st.price > 0 ? 1 / st.price : 1,
  };
}

async function fetchSelf() {
  // 媒措Moving 的登录态来自 Activity 权益，不再要求用户额外登录模型中转站。
  // Growth 只向主进程返回签名配置和受管凭证；renderer 只获得脱敏的会员、钱包与模型摘要。
  if (licenseService) {
    const license = await licenseService.checkAccess(false);
    if (license && license.allowed) {
      let entitlement = null;
      let entitlementError = "";
      try {
        // 账户页必须回读 Growth 当前钱包与代理身份，不能被 bundle 的软缓存掩盖；
        // 网络不可用时 bootstrap 仍按已签名缓存的离线规则降级。
        entitlement = await entitlementService.bootstrap({ force: true });
        managedRuntimeProjection = entitlement.bundle || null;
      } catch (error) {
        entitlementError = String(error && error.message || error || "权益配置暂时不可用");
      }
      const availableUnits = entitlement?.wallet?.availableUnits;
      return {
        loggedIn: true,
        managed: true,
        username: "moving",
        displayName: "媒措Moving 用户",
        membership: (license.plan || license.licenseMode) === "TIME"
          ? "年度会员"
          : (license.plan || license.licenseMode) === "PERMANENT"
            ? "永久会员"
            : license.plan || license.licenseMode || "已激活",
        expireAt: license.expireAt || null,
        credits: Number.isSafeInteger(availableUnits) ? availableUnits : null,
        creditUnits: Number.isSafeInteger(availableUnits) ? availableUnits : null,
        walletLinked: entitlement?.wallet?.linked === true,
        channelCenterVisible: entitlement?.wallet?.channelCenterVisible === true,
        entitlementOffline: entitlement?.offline === true,
        entitlementStale: entitlement?.stale === true,
        entitlementError,
        models: Array.isArray(entitlement?.bundle?.models) ? entitlement.bundle.models : [],
        links: entitlement?.bundle?.links || {},
      };
    }
  }
  return fetchLegacySelf();
}

// P1-01:只挑「本 app 专用 + 启用(status===1)」的 token;★绝不回退选禁用/其它 token(禁用的会一直失败;别人的会误用)。
function pickGenToken(items) {
  for (const t of items || []) { if (t && t.key && t.status === 1 && String(t.name || "").startsWith("shotfun-app")) return "sk-" + t.key; }
  for (const t of items || []) { if (t && t.key && t.status === 1) return "sk-" + t.key; } // 次选:任一启用的(不含禁用)
  return ""; // 没有启用的 → 返回空,交给下面创建;绝不选 status≠1 的禁用 token
}
async function ensureGenToken(base, jar, userId) {
  let list = await accountFetch(base, "/api/token/?p=1&page_size=100", { jar, userId });
  let genToken = (list.data && list.data.success) ? pickGenToken(list.data.data && list.data.data.items) : "";
  if (!genToken) {
    const NINETY_DAYS = Math.floor(Date.now() / 1000) + 90 * 24 * 3600; // P1-01:限期 90 天,不再永不过期(泄漏可控)
    const created = await accountFetch(base, "/api/token/", {
      method: "POST",
      body: { name: "shotfun-app", remain_quota: 0, expired_time: NINETY_DAYS, unlimited_quota: true }, // 命名+限期+可撤销;quota 硬限额需产品拍板(太低会中断出片),暂用账户额度
      jar, userId,
    });
    if (created.data && created.data.success) {
      list = await accountFetch(base, "/api/token/?p=1&page_size=100", { jar, userId });
      if (list.data && list.data.success) genToken = pickGenToken(list.data.data && list.data.data.items);
    }
  }
  return genToken;
}

ipcMain.handle("auth:login", async (_e, payload) => {
  try {
    const { baseUrl, username, password } = payload || {};
    const base = accountBaseFrom(baseUrl);
    if (!base) return { success: false, message: "请先填写中转站地址" };
    if (!username || !password) return { success: false, message: "请输入用户名和密码" };
    const jar = {};
    const login = await accountFetch(base, "/api/user/login", {
      method: "POST", body: { username, password }, jar,
    });
    if (!login.data || login.data.success !== true) {
      return { success: false, message: (login.data && login.data.message) || `登录失败(HTTP ${login.status})` };
    }
    if (login.data.data && login.data.data.require_2fa) {
      return { success: false, message: "该账号开启了两步验证，暂不支持在软件内登录，请到网页控制台处理后重试" };
    }
    const u = login.data.data || {};
    const userId = u.id;
    let genToken = "";
    try { genToken = await ensureGenToken(base, jar, userId); } catch {} // 拿不到令牌不影响登录本身
    authState = {
      base, userId,
      username: u.username || username,
      displayName: u.display_name || "",
      cookies: jar,
      genToken,
    };
    clearRelayModelCaches(); // 账号/令牌变化后绝不能沿用上一个客户的可见模型清单
    saveAuth();
    console.log(`[main] 账号登录成功 user=${authState.username} genTokenReady=${!!genToken}`);
    const me = await fetchSelf();
    if (!me.loggedIn) {
      authState = null; saveAuth();
      return { success: false, message: me.message || "登录后获取账号信息失败" };
    }
    return { success: true, ...me, genTokenReady: !!genToken };
  } catch (e) {
    return { success: false, message: "登录请求失败: " + e.message };
  }
});

ipcMain.handle("auth:me", async () => {
  try { return await fetchSelf(); }
  // 网络级失败 ≠ 会话过期:标 transient 让前端重试,别把有本地会话的用户一抖就踢回登录页(装机实测踩过)
  catch (e) { return { loggedIn: false, transient: !!authState, message: "获取账号信息失败: " + e.message }; }
});

ipcMain.handle("auth:logout", async () => {
  try {
    if (authState) await accountFetch(authState.base, "/api/user/logout", { jar: authState.cookies });
  } catch {}
  stopAllSessions(); // P0-06:注销必停全部会话引擎,不留 orphan、不让晚到 send 复活会话
  authState = null;
  clearRelayModelCaches();
  saveAuth();
  console.log("[main] 账号已退出登录");
  return true;
});

// 媒措Moving 的 AI 额度由 Growth 统一管理。每次点击都用 Activity 短票换取一次性
// Growth 门户入口；完整 ticket 和 portal code 都不会进入 renderer 或本地日志。
ipcMain.handle("auth:rechargeUrl", async (_e, payload) => {
  try {
    void payload;
    const license = await requireLicenseAccess("打开 AI 额度中心");
    if (!license.channelRef) return { success: false, message: "当前授权缺少渠道信息，请重新激活" };
    const ticket = await licenseService.requestConfigTicket();
    const created = await growthClient.createAiCreditLink({
      ticket: ticket.configAccessTicket,
      idempotencyKey: `moving-credit-link:${crypto.randomUUID()}`,
    });
    const target = new URL(String(created && created.verificationUrl || ""));
    const growthOrigin = new URL(PRODUCT_IDENTITY.growthOrigin);
    if (
      target.protocol !== "https:" || target.origin !== growthOrigin.origin ||
      !["/credits/connect", "/credits/launch"].includes(target.pathname)
    ) return { success: false, message: "额度中心入口无法验证，请稍后重试" };
    await shell.openExternal(target.toString());
    return { success: true, opened: true, mode: String(created.flow || "portal") };
  } catch (e) {
    return { success: false, message: "打开 AI 额度中心失败: " + e.message };
  }
});

ipcMain.handle("auth:channelCenter", async () => {
  try {
    await requireLicenseAccess("打开渠道中心");
    const entitlement = await entitlementService.bootstrap({ force: true });
    if (entitlement?.wallet?.channelCenterVisible !== true) {
      return { success: false, message: "当前账户没有可用的代理身份" };
    }
    const target = new URL("/app/purchase", PRODUCT_IDENTITY.growthOrigin);
    const growthOrigin = new URL(PRODUCT_IDENTITY.growthOrigin);
    if (
      target.protocol !== "https:" || target.origin !== growthOrigin.origin ||
      target.pathname !== "/app/purchase"
    ) return { success: false, message: "渠道中心入口无法验证" };
    await shell.openExternal(target.toString());
    return { success: true, opened: true };
  } catch (e) {
    return { success: false, message: "打开渠道中心失败: " + e.message };
  }
});

ipcMain.handle("auth:openRegister", async (_e, baseUrl) => {
  try {
    const base = accountBaseFrom(baseUrl) || (authState && authState.base) || "";
    if (!base) return false;
    const url = (await consoleBase(base)) + "/register";
    if (!/^https?:\/\//i.test(url)) return false;
    await shell.openExternal(url);
    return true;
  } catch { return false; }
});

// ---- 配置持久化:存到 userData/config.json,开机回填 ----
const CONFIG_PATH = path.join(app.getPath("userData"), "config.json");
// 修改 AI 制片人/技能总控时递增。config:load 会只迁移一次并提升 configRev，
// 让升级前的旧线程下一条消息自动开新线程并重新注入最新生产规则。
const AGENT_INSTRUCTION_REV = 2;
// ★开箱即用:新装机没有 config.json 也必须能直接对话——默认模型/地址在这兜底,
//   用户不进设置页也能用;设置页改了什么就覆盖什么(空值不覆盖默认)。
// 默认文本模型=gpt-5.6-terra(用户拍板 2026-07-16:普通用户默认 Terra,管理员自用 Sol;
// 实测中转站三个 5.6 全通且比 5.5 便宜 4 倍)。5.6 线路不稳时可在模型下拉切 yunwu/gpt-5.5(稳定备选)。
const DEFAULT_CONFIG = {
  baseUrl: "https://api.fanziai.com/v1",
  model: "gpt-5.6-terra",
  videoModel: "SD2.0-720p-fast",
  imageModel: DEFAULT_IMAGE_MODEL,
  wireApi: "responses",
  reasoningEffort: "low",
  modelVerbosity: "low",
  agentInstructionRev: AGENT_INSTRUCTION_REV,
  configRev: 0,
};
function projectedModelsFor(capability) {
  const rows = Array.isArray(managedRuntimeProjection?.models) ? managedRuntimeProjection.models : [];
  return rows.filter((item) => {
    const kind = String(item?.kind || "").toLowerCase();
    if (capability === "text") return !kind || kind === "default" || kind === "chat" || kind === "text" || kind === "text.generate";
    if (capability === "image") return kind.includes("image");
    if (capability === "video") return kind.includes("video");
    return false;
  });
}
function signedModelOrDefault(value, capability, fallback) {
  const options = projectedModelsFor(capability);
  if (!options.length) return String(value || fallback || "");
  const requested = String(value || "").toLowerCase();
  return (options.find((item) => String(item.model || "").toLowerCase() === requested)
    || options.find((item) => item.isDefault)
    || options[0]).model;
}
function reconcileSignedModelConfig(config) {
  if (!Array.isArray(managedRuntimeProjection?.models) || !managedRuntimeProjection.models.length) return config;
  return {
    ...config,
    model: signedModelOrDefault(config.model, "text", DEFAULT_CONFIG.model),
    imageModel: signedModelOrDefault(config.imageModel, "image", DEFAULT_CONFIG.imageModel),
    videoModel: signedModelOrDefault(config.videoModel, "video", DEFAULT_CONFIG.videoModel),
  };
}
// ★配置版本号 configRev:每次 config:save 由服务端自增(读现存 rev + 1,不用 Date.now → 单调且可测)。
//   引擎启动时记住 startedConfigRev;codex:start 复用判定要求 rev 一致,否则强制起新引擎。
//   于是"改了配置(换大脑/图片模型、审批)但引擎还在跑旧配置"从架构上不可能发生 —— 下一条消息必生效。
function currentConfigRev() {
  try { const c = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")); return Number(c && c.configRev) || 0; } catch { return 0; }
}
ipcMain.handle("config:load", () => {
  let saved = {};
  let configDirty = false;
  try { saved = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) || {}; } catch {}
  // v1.0 不再允许 renderer 配置或读取模型长期 Key；升级时清除旧版本遗留明文。
  if (Object.prototype.hasOwnProperty.call(saved, "apiKey")) {
    delete saved.apiKey;
    configDirty = true;
  }
  // 0.6.4 及更早版本写死的图片 SKU 已从实时目录下线。升级后自动迁移到当前在册兜底,
  // 并提升 configRev,确保仍在运行的老线程不会继续拿旧 {{IMAGE_MODEL}} 指令。
  const migration = migrateLegacyImageConfig(saved);
  if (migration.changed) {
    saved = migration.config;
    configDirty = true;
  }
  if (Number(saved.agentInstructionRev) !== AGENT_INSTRUCTION_REV) {
    saved = {
      ...saved,
      agentInstructionRev: AGENT_INSTRUCTION_REV,
      configRev: (Number(saved.configRev) || 0) + 1,
    };
    configDirty = true;
  }
  if (configDirty) { try { atomicWriteFile(CONFIG_PATH, JSON.stringify(saved, null, 2)); } catch {} }
  const merged = { ...DEFAULT_CONFIG, ...saved };
  // configRev 是数值版本号(合法值含 0),不走"空值回填默认"那套字符串校验,原样取磁盘值。
  for (const k of Object.keys(DEFAULT_CONFIG)) { if (k === "configRev") continue; if (!merged[k] || !String(merged[k]).trim()) merged[k] = DEFAULT_CONFIG[k]; }
  merged.configRev = Number(saved && saved.configRev) || 0;
  return reconcileSignedModelConfig(merged);
});
ipcMain.handle("config:save", (_e, cfg) => {
  try {
    // ★版本号服务端自增:renderer 传什么都以服务端为准(读现存 configRev,没有则 0,保存 +1)。
    const incoming = { ...(cfg || {}) };
    delete incoming.apiKey;
    const model = signedModelOrDefault(incoming.model, "text", DEFAULT_CONFIG.model).trim();
    if (!model) return false;
    const requestedImage = String(incoming.imageModel || DEFAULT_CONFIG.imageModel).trim();
    const next = {
      ...incoming,
      model,
      imageModel: signedModelOrDefault(isStaleImageModel(requestedImage) ? DEFAULT_CONFIG.imageModel : requestedImage, "image", DEFAULT_CONFIG.imageModel),
      videoModel: signedModelOrDefault(incoming.videoModel, "video", DEFAULT_CONFIG.videoModel),
      wireApi: "responses", // Codex 0.141 自定义 provider 只支持 Responses wire
      reasoningEffort: normalizeReasoningEffort(incoming.reasoningEffort),
      modelVerbosity: normalizeModelVerbosity(incoming.modelVerbosity),
      agentInstructionRev: AGENT_INSTRUCTION_REV,
      configRev: currentConfigRev() + 1,
    };
    atomicWriteFile(CONFIG_PATH, JSON.stringify(next, null, 2)); return true;
  } catch { return false; }
});

// ---- 多工程:userData/projects.json 登记表,一工程一目录。默认项目 = 现有 workspace(不动老转绘数据) ----
// 前端(codex)用 project:* IPC 建/切/改/删项目;后端引擎脚本经 SHOTFUN_WORK_DIR 拿到活跃项目根。
const PROJECTS_PATH = path.join(app.getPath("userData"), "projects.json");
const DEFAULT_WORKDIR = path.join(app.getPath("userData"), "workspace");
function loadProjects() {
  // ★读失败 ≠ 第一次使用:安装/杀毒瞬间文件被锁,读挂了就当首次去重建登记表 = 把用户全部项目洗掉。
  //   规则:主档坏了先试 .bak;只有两者都「确实不存在」才建默认档;其余错误一律只在内存兜底,绝不写盘覆盖。
  let hadError = false;
  for (const p of [PROJECTS_PATH, PROJECTS_PATH + ".bak"]) {
    try {
      const r = JSON.parse(fs.readFileSync(p, "utf8"));
      if (r && Array.isArray(r.projects) && r.projects.length) return r;
      hadError = true; // 结构不对也算坏档,继续试下一个
    } catch (e) {
      if (!e || e.code !== "ENOENT") { hadError = true; console.log(`[main] ⚠ 项目登记表读取失败(${p}): ${(e && e.message) || e}`); }
    }
  }
  if (hadError) { console.log("[main] ⚠ 主档与备份都不可用 —— 内存兜底,不覆盖磁盘"); return DEFAULT_REG(); }
  // 两个档都「确实不存在」→ 真·首次:建默认项目指向现有 workspace(★保留老数据·id=default 不可删)
  const reg = DEFAULT_REG();
  try { fs.mkdirSync(DEFAULT_WORKDIR, { recursive: true }); atomicWriteFile(PROJECTS_PATH, JSON.stringify(reg, null, 2)); } catch {}
  return reg;
}
function DEFAULT_REG() {
  return { projects: [{ id: "default", name: "默认项目", dirPath: DEFAULT_WORKDIR, managed: true, projectType: "", workflowSkillPath: "", createdAt: new Date().toISOString() }], activeId: "default" };
}
function saveProjects(reg) {
  try {
    try { if (fs.existsSync(PROJECTS_PATH)) fs.copyFileSync(PROJECTS_PATH, PROJECTS_PATH + ".bak"); } catch {} // 每次保存留上一版备份
    atomicWriteFile(PROJECTS_PATH, JSON.stringify(reg, null, 2)); return true;
  } catch { return false; }
}
// 活跃项目根目录(引擎脚本的 SHOTFUN_WORK_DIR)。默认回退 userData/workspace,与老版本完全一致。
function getActiveWorkDir() {
  const reg = loadProjects();
  const p = reg.projects.find((x) => x.id === reg.activeId) || reg.projects[0];
  const dir = (p && p.dirPath) || DEFAULT_WORKDIR;
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  return dir;
}
function slugify(name) {
  return (String(name || "").trim().replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, "_") || "project").slice(0, 40);
}
ipcMain.handle("project:list", () => loadProjects());
ipcMain.handle("project:create", (_e, opts) => {
  const { name, projectType, workflowSkillPath, dirPath } = opts || {};
  const reg = loadProjects();
  const id = `p_${Date.now().toString(36)}`;
  // ★托管项目根放 userData/projects/(workspace 的兄弟目录)——绝不能放 workspace/ 里面:
  //   那是默认项目的根,P2-11 重叠闸会把所有新建项目全拒掉(装机实测踩过:建什么都静默落回默认项目)。
  const dir = dirPath || path.join(app.getPath("userData"), "projects", `${slugify(name)}_${id}`);
  // P2-11:canonicalize + 拒绝与已有项目相同/父子/重叠的根目录(防两个项目写同一片文件)
  const canon = path.resolve(dir);
  for (const p of reg.projects) {
    const other = path.resolve(p.dirPath);
    if (canon === other || canon.startsWith(other + path.sep) || other.startsWith(canon + path.sep)) {
      return { ok: false, error: `目录与已有项目「${p.name}」相同或重叠,拒绝创建:${p.dirPath}` };
    }
  }
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); } // P2-11:目录建成+可写才算成功
  catch (e) { return { ok: false, error: "创建/写入目录失败:" + e.message }; }
  const proj = { id, name: name || "新项目", dirPath: dir, managed: !dirPath, projectType: projectType || "", workflowSkillPath: workflowSkillPath || "", createdAt: new Date().toISOString() };
  reg.projects.push(proj); reg.activeId = id;
  if (!saveProjects(reg)) return { ok: false, error: "登记表保存失败" };
  return proj;
});
ipcMain.handle("project:switch", (_e, id) => { const reg = loadProjects(); if (reg.projects.some((p) => p.id === id)) { reg.activeId = id; saveProjects(reg); } return loadProjects(); });
ipcMain.handle("project:rename", (_e, opts) => { const { id, name } = opts || {}; const reg = loadProjects(); const p = reg.projects.find((x) => x.id === id); if (p && name) { p.name = name; saveProjects(reg); } return loadProjects(); });
ipcMain.handle("project:delete", (_e, id) => {
  const reg = loadProjects();
  const p = reg.projects.find((x) => x.id === id);
  if (!p) return { ok: false, message: "项目不存在" };
  if (p.id === "default") return { ok: false, message: "默认项目不可删除(保护老数据)" };
  reg.projects = reg.projects.filter((x) => x.id !== id);
  if (reg.activeId === id) reg.activeId = reg.projects[0]?.id || "default";
  saveProjects(reg);
  // ★只从登记表移除,不物理删磁盘目录(避免误删产物);要删文件用户去文件夹自己删。
  return { ok: true, registry: loadProjects() };
});
ipcMain.handle("project:openFolder", (_e, id) => {
  const reg = loadProjects();
  const p = reg.projects.find((x) => x.id === id) || reg.projects.find((x) => x.id === reg.activeId);
  if (p) shell.openPath(p.dirPath);
  return true;
});
ipcMain.handle("project:activeWorkDir", () => getActiveWorkDir());

// ============ 数据层 IPC(前端 codex 读盘/写盘/工程态/会话·前端零直连 fs·命令名照前端交互设计契约)============
// 目录名映射(与 engine/lib/paths.mjs 的 DIR 保持一致;改目录名两处一起改)
const DIRNAMES = {
  sourceVideo: "源片", sourceAnalysis: "源片分析", redrawPlan: "转绘",
  resultAssets: "生成图", resultSegments: "生成视频", resultFinal: "成片",
  script: "剧本", assets: "资产", storyboard: "分镜", videoSegments: "视频片段",
  patchShots: "补镜头", freeGen: "自由生成", compose: "合成", cover: "封面", internal: ".shotfun",
};
const HIDDEN = new Set([".shotfun", "node_modules", ".git"]); // 文件树隐藏(机器态/杂项)
function projPaths(root) {
  const P = (...s) => path.join(root, ...s);
  const out = { root };
  for (const [k, v] of Object.entries(DIRNAMES)) out[k] = P(v);
  out.projectJson = P(".shotfun", "project.json");
  out.stageState = P(".shotfun", "stage_state.json");
  out.artifacts = P(".shotfun", "artifacts.json");
  out.generationTasks = P(".shotfun", "generation_tasks.json");
  out.internalDir = P(".shotfun");
  return out;
}
// 防目录穿越(P0-04):拒 绝对/盘符/UNC/NUL/..;realpath 校验最近存在祖先防 junction/symlink。
// (与 engine/lib/paths.mjs 的 resolveProjectPath 同一套规则;ESM/CJS 边界所致的两处实现,改一处两处一起改。)
function safeJoin(root, rel) {
  if (typeof rel !== "string") throw new Error("路径必须是字符串");
  if (rel.includes("\0")) throw new Error("路径含 NUL");
  if (path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.startsWith("\\\\") || rel.startsWith("//")) throw new Error("拒绝绝对/UNC 路径:" + rel);
  const base = path.resolve(root);
  const p = path.resolve(base, rel);
  if (p !== base && !p.startsWith(base + path.sep)) throw new Error("路径越界:" + rel);
  try {
    const baseReal = fs.realpathSync(base);
    let anc = p;
    while (!fs.existsSync(anc) && anc.length > base.length) anc = path.resolve(anc, "..");
    if (fs.existsSync(anc)) {
      const ancReal = fs.realpathSync(anc);
      if (ancReal !== baseReal && !ancReal.startsWith(baseReal + path.sep)) throw new Error("路径越界(realpath):" + rel);
    }
  } catch (e) { if (/越界/.test(e.message)) throw e; }
  return p;
}
function readJsonSafe(p) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } }

// P0-05:按传入 projectId 定位工程根(不可变上下文),不读全局活跃 → 防切换后晚到的写落错工程。
function rootForProject(projectId) {
  if (!projectId) return getActiveWorkDir(); // 过渡兼容:未传 → 活跃工程(前端应尽快全部带 projectId)
  const reg = loadProjects();
  const p = reg.projects.find((x) => x.id === projectId);
  if (!p) throw new Error("未知 projectId: " + projectId);
  return p.dirPath;
}
const pidOf = (a) => (a && typeof a === "object" ? a.projectId : undefined); // 从 payload 取 projectId

// ============ 转绘批量中心：跨项目总队列（付费范围和并发由智能建议预填，用户最终确认）============
// 队列只接受 projectId，绝不接受 renderer 传来的任意磁盘路径。所有执行都由 rootForProject 再解析。
const DEFAULT_BATCH_CONCURRENCY = 30;
const batchQueue = [];
let runningBatch = null;
function batchFileForProject(projectId) { return path.join(rootForProject(projectId), ".shotfun", "redraw_batch.json"); }
function readBatchFile(projectId) { return readJsonSafe(batchFileForProject(projectId)); }
function patchBatchFile(projectId, patch) {
  const p = batchFileForProject(projectId);
  const current = readJsonSafe(p) || { schemaVersion: "redraw.series-batch.v1", history: [] };
  const next = {
    ...current, ...patch,
    control: { ...(current.control || {}), ...(patch.control || {}) },
    updatedAt: new Date().toISOString(),
  };
  atomicWriteFile(p, JSON.stringify(next, null, 2));
  return next;
}
function batchProject(projectId) {
  const reg = loadProjects();
  const project = reg.projects.find((item) => item.id === projectId);
  if (!project) throw new Error("项目不存在");
  return project;
}
function parseLastJsonLine(text) {
  const lines = String(text || "").trim().split(/\r?\n/).reverse();
  for (const line of lines) { try { return JSON.parse(line); } catch {} }
  return null;
}
function resolveManagedRuntimeAccess(cfg = {}) {
  return resolveRuntimeAccess({
    config: cfg,
    defaults: DEFAULT_CONFIG,
    managedCredential: managedCredentialStore && managedCredentialStore.load("omnihi-main"),
    projection: managedRuntimeProjection,
    accountToken: authState && authState.genToken,
    environmentToken: process.env.RELAY_API_KEY,
    allowDevelopmentFallback: !app.isPackaged && process.env.SHOTFUN_SKIP_LOGIN === "1",
  });
}
function batchEnvironment(root) {
  const cfg = readJsonSafe(CONFIG_PATH) || {};
  const access = resolveManagedRuntimeAccess(cfg);
  return {
    ...process.env,
    FANZI_BASE_URL: access.baseUrl,
    FANZI_KEY: access.apiKey,
    SHOTFUN_WORK_DIR: root,
    SHOTFUN_VIDEO_MODEL: cfg.videoModel || "",
    PYTHONUTF8: "1",
  };
}
function runBatchScript(projectId, action, options = {}, { stream = false } = {}) {
  return new Promise((resolve) => {
    try {
      const project = batchProject(projectId);
      const root = rootForProject(projectId);
      const script = path.join(resolveEngineDir(), "redraw-series-batch.mjs");
      const cfg = readJsonSafe(CONFIG_PATH) || {};
      const args = [script, "--dir", root, "--action", action, "--project-id", projectId, "--project-name", project.name || "", "--app-version", app.getVersion()];
      const model = options.model || cfg.videoModel || "";
      if (model) args.push("--model", model);
      if (options.confirmToken) args.push("--confirm-token", String(options.confirmToken));
      if (options.concurrency) args.push("--concurrency", String(options.concurrency));
      if (options.selection?.mode) args.push("--scope-mode", String(options.selection.mode));
      if (options.selection?.count) args.push("--scope-count", String(options.selection.count));
      const child = spawn(resolveNodeExe(), args, { windowsHide: true, env: batchEnvironment(root) });
      let out = "", err = "";
      child.stdout.on("data", (chunk) => {
        const text = String(chunk); out += text;
        if (stream) broadcastAll("shotfun:batch-event", { type: "log", projectId, action, text: text.slice(-1200) });
      });
      child.stderr.on("data", (chunk) => {
        const text = String(chunk); err += text;
        if (stream) broadcastAll("shotfun:batch-event", { type: "log", projectId, action, text: text.slice(-1200), error: true });
      });
      child.on("error", (error) => resolve({ ok: false, code: -1, message: error.message, child: null }));
      child.on("close", (code) => {
        const parsed = parseLastJsonLine(out);
        resolve(parsed || { ok: code === 0, code, message: (err || out).trim().slice(-1000) });
      });
      if (stream && runningBatch && runningBatch.projectId === projectId) runningBatch.child = child;
    } catch (error) { resolve({ ok: false, message: error.message }); }
  });
}
function batchListPayload() {
  const reg = loadProjects();
  const queuedIds = new Set(batchQueue.map((job) => job.projectId));
  const volatileStatuses = new Set(["queued", "preparing", "running", "pausing"]);
  const projects = reg.projects.map((project) => {
    let state = readBatchFile(project.id);
    if (runningBatch?.projectId === project.id) state = {
      ...(state || {}),
      status: state?.control?.pauseRequested || state?.status === "pausing" ? "pausing" : "running",
      queuePosition: 0,
    };
    else if (queuedIds.has(project.id)) state = { ...(state || {}), status: "queued", queuePosition: batchQueue.findIndex((job) => job.projectId === project.id) + 1 };
    // 队列只在内存中存在。应用异常退出/重启后，磁盘可能还写着“运行中”，但实际上已经
    // 没有对应子进程。只在返回给界面时安全降级为暂停，绝不擅自恢复可能扣费的任务。
    else if (state && volatileStatuses.has(state.status)) state = {
      ...state,
      status: "paused",
      queuePosition: null,
      interrupted: true,
      interruptionMessage: "应用重启或任务进程中断，已安全暂停，等待你手动确认后恢复",
      control: { ...(state.control || {}), pauseRequested: true },
    };
    return { id: project.id, name: project.name, projectType: project.projectType || "", state };
  });
  const states = projects.map((item) => item.state).filter(Boolean);
  return {
    ok: true,
    globalProjectConcurrency: 1,
    defaultTaskConcurrency: DEFAULT_BATCH_CONCURRENCY,
    providerConcurrencyLimited: false,
    runningProjectId: runningBatch?.projectId || null,
    queue: batchQueue.map((job, index) => ({ projectId: job.projectId, action: job.action, position: index + 1 })),
    summary: {
      queuedProjects: batchQueue.length,
      runningProjects: runningBatch ? 1 : 0,
      episodeCount: states.reduce((sum, state) => sum + Number(state?.summary?.episodeCount || 0), 0),
      totalUnits: states.reduce((sum, state) => sum + Number(state?.summary?.totalUnits || 0), 0),
      knownCost: Math.round(states.reduce((sum, state) => sum + Number(state?.summary?.knownCost || 0), 0) * 1000) / 1000,
      hasUnknownCost: states.some((state) => Number(state?.summary?.unknownCostUnits || 0) > 0),
    },
    projects,
  };
}
function pumpBatchQueue() {
  if (runningBatch || !batchQueue.length) return;
  const job = batchQueue.shift();
  runningBatch = { ...job, child: null, startedAt: new Date().toISOString() };
  try { patchBatchFile(job.projectId, { status: "queued", queuePosition: 0 }); } catch {}
  broadcastAll("shotfun:batch-event", { type: "started", projectId: job.projectId, action: job.action });
  runBatchScript(job.projectId, job.action, {
    confirmToken: job.confirmToken,
    concurrency: job.concurrency,
    selection: job.selection,
  }, { stream: true }).then((result) => {
    const finished = runningBatch;
    runningBatch = null;
    broadcastAll("shotfun:batch-event", { type: "finished", projectId: job.projectId, action: job.action, result });
    const diskState = readBatchFile(job.projectId);
    if (!result?.ok && ["queued", "preparing", "running", "pausing"].includes(diskState?.status)) {
      try { patchBatchFile(job.projectId, { status: "partial_failed", lastError: result?.message || "批量任务启动失败" }); } catch {}
    }
    if (finished) setTimeout(pumpBatchQueue, 0);
  });
}
function normalizeBatchRequest(state, request = {}) {
  const remaining = Math.max(0, Math.floor(Number(state?.summary?.remainingUnits ?? (Number(state?.summary?.totalUnits || 0) - Number(state?.summary?.completedUnits || 0))) || 0));
  const requestedMode = String(request?.selection?.mode || "all");
  const mode = ["all", "sample", "custom"].includes(requestedMode) ? requestedMode : "all";
  const rawCount = mode === "all" ? remaining : mode === "sample" ? 2 : Math.max(1, Math.floor(Number(request?.selection?.count) || 1));
  const count = Math.min(remaining, rawCount);
  const rawConcurrency = Math.floor(Number(request?.concurrency));
  const fallback = Math.floor(Number(state?.config?.concurrency)) || DEFAULT_BATCH_CONCURRENCY;
  const concurrency = Math.max(1, Math.min(count || 1, Number.isFinite(rawConcurrency) && rawConcurrency > 0 ? rawConcurrency : fallback));
  return { selection: { mode, count }, concurrency };
}
function enqueueBatch(projectId, action, confirmToken, request = {}) {
  batchProject(projectId);
  if (runningBatch?.projectId === projectId || batchQueue.some((job) => job.projectId === projectId)) {
    return { ok: false, code: "DUPLICATE_BATCH", message: "这个项目已经在运行或排队，不会重复加入" };
  }
  const state = readBatchFile(projectId);
  if (action === "retry" && state?.status === "needs_reconciliation") {
    return { ok: false, code: "NEEDS_RECONCILIATION", message: "存在状态不明任务，请先核对中转站账单和任务号；不会自动重试" };
  }
  const expected = state?.confirmation?.planToken || "";
  if (!confirmToken || confirmToken !== expected) {
    return { ok: false, code: "CONFIRMATION_MISMATCH", message: "计划已变化，请重新干跑并确认范围和费用" };
  }
  if (!state?.summary?.ready) return { ok: false, code: "NOT_READY", message: "项目尚未通过全剧干跑计划" };
  if (!state?.qualityGate?.ok) return { ok: false, code: "QUALITY_GATE_FAILED", message: "分镜、参考图、分镜图或最终视频提示词尚未全部通过" };
  const normalized = normalizeBatchRequest(state, request);
  batchQueue.push({ projectId, action, confirmToken, ...normalized, queuedAt: new Date().toISOString() });
  patchBatchFile(projectId, { status: "queued", queuePosition: batchQueue.length, queuedAt: new Date().toISOString(), requestedExecution: normalized });
  broadcastAll("shotfun:batch-event", { type: "queued", projectId, action, position: batchQueue.length });
  setTimeout(pumpBatchQueue, 0);
  return { ok: true, message: "已加入批量队列", position: batchQueue.length + (runningBatch ? 1 : 0) };
}

ipcMain.handle("batch:list", () => batchListPayload());
ipcMain.handle("batch:scan", async (_e, payload) => {
  const projectId = pidOf(payload);
  if (runningBatch?.projectId === projectId || batchQueue.some((job) => job.projectId === projectId)) return { ok: false, message: "项目正在运行或排队，不能重新扫描源片" };
  return runBatchScript(projectId, "scan");
});
ipcMain.handle("batch:plan", async (_e, payload) => {
  await requireLicenseAccess("创建批量生成计划");
  const projectId = pidOf(payload);
  if (runningBatch?.projectId === projectId || batchQueue.some((job) => job.projectId === projectId)) return { ok: false, message: "项目正在运行或排队，不能重建计划" };
  return runBatchScript(projectId, "plan", { model: payload?.model });
});
ipcMain.handle("batch:enqueue", async (_e, payload) => { await requireLicenseAccess("开始批量生成"); return enqueueBatch(pidOf(payload), "execute", payload?.confirmToken, payload); });
ipcMain.handle("batch:resume", async (_e, payload) => { await requireLicenseAccess("恢复批量生成"); return enqueueBatch(pidOf(payload), "resume", payload?.confirmToken, payload); });
ipcMain.handle("batch:retry", async (_e, payload) => { await requireLicenseAccess("重试批量生成"); return enqueueBatch(pidOf(payload), "retry", payload?.confirmToken, payload); });
ipcMain.handle("batch:pause", async (_e, payload) => {
  const projectId = pidOf(payload);
  const queuedIndex = batchQueue.findIndex((job) => job.projectId === projectId);
  if (queuedIndex >= 0) {
    batchQueue.splice(queuedIndex, 1);
    patchBatchFile(projectId, { status: "paused", queuePosition: null, control: { pauseRequested: true } });
    broadcastAll("shotfun:batch-event", { type: "paused", projectId, queued: true });
    return { ok: true, message: "已从等待队列暂停" };
  }
  return runBatchScript(projectId, "pause");
});
ipcMain.handle("batch:diagnostics", async (_e, payload) => runBatchScript(pidOf(payload), "diagnostics"));
ipcMain.handle("batch:openDiagnostic", (_e, payload) => {
  try {
    const state = readBatchFile(pidOf(payload));
    if (!state?.lastDiagnosticPath) return false;
    shell.showItemInFolder(safeJoin(rootForProject(pidOf(payload)), state.lastDiagnosticPath));
    return true;
  } catch { return false; }
});

// ---- 媒措Moving 商业权益：Activity 管授权，Growth 管签名配置与 AI 钱包。 ----
// 到期/禁用时只阻止新任务，并给批量队列写 pauseRequested；已经提交到上游的在途图片/视频
// 继续收尾，避免用户已经付费的请求被粗暴中断。
let licenseBlockApplied = false;
function applyLicenseBlock(state) {
  if (state?.allowed) { licenseBlockApplied = false; return; }
  if (licenseBlockApplied) return;
  licenseBlockApplied = true;
  const reason = state?.note || "授权已失效，当前在途任务完成后锁定";
  const queued = batchQueue.splice(0, batchQueue.length);
  for (const job of queued) {
    try {
      patchBatchFile(job.projectId, {
        status: "paused", queuePosition: null,
        interruptionMessage: reason,
        control: { pauseRequested: true, pauseRequestedAt: new Date().toISOString(), pauseReason: "license" },
      });
      broadcastAll("shotfun:batch-event", { type: "paused", projectId: job.projectId, queued: true, reason: "license" });
    } catch {}
  }
  if (runningBatch?.projectId) {
    try {
      patchBatchFile(runningBatch.projectId, {
        status: "pausing",
        interruptionMessage: "授权已到期，已提交的任务完成后暂停，不再补交新任务",
        control: { pauseRequested: true, pauseRequestedAt: new Date().toISOString(), pauseReason: "license" },
      });
      broadcastAll("shotfun:batch-event", { type: "pausing", projectId: runningBatch.projectId, reason: "license" });
    } catch {}
  }
}

const licenseStorage = prepareLicenseStorage({
  appDataDir: app.getPath("appData"),
  currentUserDataDir: app.getPath("userData"),
});
const PRODUCT_IDENTITY = loadProductIdentity();
licenseService = createLicenseService({
  statePath: licenseStorage.statePath,
  mirrorPaths: [licenseStorage.mirrorPath],
  activityOrigin: PRODUCT_IDENTITY.activityOrigin,
  activityPublicKeyBase64: PRODUCT_IDENTITY.activityPublicKeyBase64,
  productKey: PRODUCT_IDENTITY.productKey,
  projectKey: PRODUCT_IDENTITY.projectKey,
  appVersion: `${PRODUCT_IDENTITY.productKey}/${app.getVersion()}`,
  onChange: (state) => {
    applyLicenseBlock(state);
    broadcastAll("license:changed", state);
  },
});
const growthClient = createGrowthClient({ origin: PRODUCT_IDENTITY.growthOrigin });
const entitlementCachePath = path.join(app.getPath("userData"), "entitlement", "client-config.json");
managedCredentialStore = createManagedCredentialStore();
async function syncManagedCredential({ ticket, bundle }) {
  const service = Array.isArray(bundle?.extensions)
    ? bundle.extensions.flatMap((entry) => Array.isArray(entry?.payload?.services) ? entry.payload.services : [])
      .find((entry) => entry?.id === "omnihi-main" && entry?.credential?.source === "activation_managed")
    : null;
  if (!service) return { linked: false, availableUnits: null, referenceId: null, channelCenterVisible: false };
  const response = await growthClient.fetchManagedCredential({ ticket, serviceId: "omnihi-main" });
  if (response?.contractVersion !== "growth-managed-model-credential-v1" || response?.serviceId !== "omnihi-main" || response?.credential?.type !== "api_key" || !response?.credential?.token) {
    throw new Error("自动配置返回的内容无法验证，请稍后刷新授权重试");
  }
  managedCredentialStore.save("omnihi-main", response.credential);
  const wallet = response && typeof response.wallet === "object" ? response.wallet : null;
  return {
    linked: wallet?.linked === true,
    availableUnits: Number.isSafeInteger(wallet?.availableUnits) && wallet.availableUnits >= 0 ? wallet.availableUnits : null,
    referenceId: typeof wallet?.referenceId === "string" ? wallet.referenceId : null,
    channelCenterVisible: response?.partnerAccess?.channelCenterVisible === true,
  };
}
entitlementService = createEntitlementBootstrap({
  identity: PRODUCT_IDENTITY,
  clientVersion: app.getVersion(),
  growthOrigin: PRODUCT_IDENTITY.growthOrigin,
  growthPublicKeyBase64: PRODUCT_IDENTITY.growthPublicKeyBase64,
  growthKeyId: PRODUCT_IDENTITY.growthKeyId,
  cachePath: entitlementCachePath,
  licenseStatus: (force) => licenseService.checkAccess(!!force),
  requestConfigTicket: () => licenseService.requestConfigTicket(),
  fetchBundle: (input) => growthClient.fetchBundle(input),
  readWallet: syncManagedCredential,
});
qwenAsrBroker = createQwenAsrBroker({
  growthClient,
  licenseService,
  refreshProjection: async () => {
    const entitlement = await entitlementService.bootstrap({ force: true });
    managedRuntimeProjection = entitlement.bundle || null;
    return managedRuntimeProjection;
  },
});

async function requireLicenseAccess(action) {
  if (!licenseService) throw new Error("授权服务尚未就绪，请重启软件");
  const state = await licenseService.checkAccess(false);
  if (state?.allowed) return state;
  const err = new Error(state?.note || `授权不可用，无法${action || "继续操作"}`);
  err.code = "LICENSE_REQUIRED";
  throw err;
}

ipcMain.handle("license:status", async (_e, force) => licenseService.checkAccess(!!force));
ipcMain.handle("license:activate", async (_e, code) => licenseService.activate(code));
ipcMain.handle("license:refresh", async () => licenseService.checkAccess(true));
ipcMain.handle("license:device", async () => ({ deviceId: await licenseService.getDeviceId() }));
ipcMain.handle("license:clear", async () => {
  await licenseService.clear();
  managedCredentialStore.clear();
  managedRuntimeProjection = null;
  try { fs.rmSync(entitlementCachePath, { force: true }); } catch {}
  return true;
});
ipcMain.handle("entitlement:bootstrap", async (_e, input) => {
  const result = await entitlementService.bootstrap({ force: !!(input && input.force) });
  managedRuntimeProjection = result.bundle || null;
  return result;
});

// 路径契约(带 projectId;兼容旧的直接传字符串 projectId)
ipcMain.handle("get_project_paths", (_e, arg) => projPaths(rootForProject(typeof arg === "object" && arg ? arg.projectId : arg)));
ipcMain.handle("project_resolve_workspace_link", (_e, arg) => {
  try { return resolveWorkspaceLink(rootForProject(pidOf(arg)), arg && arg.path); }
  catch (e) { return { ok: false, message: e.message }; }
});

// 可见目录文件树(隐藏 .shotfun 等)。depth 限制防超大树
ipcMain.handle("project_list_workspace_entries", (_e, opts) => {
  const projectId = pidOf(opts);
  const root = rootForProject(projectId);
  const maxDepth = (opts && opts.maxDepth) || 6;
  let nodeCount = 0; const MAX_NODES = 5000; // P2-01:节点上限,防超大树阻塞主进程
  function walk(dir, rel, depth) {
    let ents = [];
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
    const out = [];
    if (nodeCount >= MAX_NODES) return out;
    for (const e of ents) {
      if (HIDDEN.has(e.name)) continue;
      if (nodeCount >= MAX_NODES) break; // P2-01
      nodeCount++;
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        out.push({ name: e.name, path: childRel, type: "dir", children: depth < maxDepth ? walk(path.join(dir, e.name), childRel, depth + 1) : [] });
      } else {
        let size = 0; try { size = fs.statSync(path.join(dir, e.name)).size; } catch {}
        out.push({ name: e.name, path: childRel, type: "file", size });
      }
    }
    return out.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));
  }
  return { projectId, root, entries: walk(root, "", 0) };
});
// 读工程内文件(兼容旧签名:字符串 rel 或 {projectId, rel})
ipcMain.handle("project_read_workspace_file", (_e, arg) => {
  try {
    const projectId = typeof arg === "object" && arg ? arg.projectId : undefined;
    const rel = typeof arg === "object" && arg ? arg.rel : arg;
    const p = safeJoin(rootForProject(projectId), rel);
    const st = fs.statSync(p);
    const rev = `${Math.round(st.mtimeMs)}-${st.size}`;
    // 图片按 data URL 返回(前端 <img> 直接吃);按 utf8 读图片会得到乱码文本 → "无法预览此图片"(装机实测踩过)
    if (/\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(String(rel || ""))) {
      if (st.size > 15 * 1024 * 1024) return { ok: false, message: "图片过大(>15MB),请在文件夹中查看" };
      const mime = /\.png$/i.test(rel) ? "image/png" : /\.webp$/i.test(rel) ? "image/webp" : /\.gif$/i.test(rel) ? "image/gif" : /\.bmp$/i.test(rel) ? "image/bmp" : /\.avif$/i.test(rel) ? "image/avif" : "image/jpeg";
      return { ok: true, projectId, kind: "image", content: `data:${mime};base64,${fs.readFileSync(p).toString("base64")}`, revision: rev };
    }
    // 视频/音频也给 data URL(视频软件不能在自己工作区里看视频=笑话;≤60MB 与聊天媒体卡同上限)。
    // mkv/avi/m4v 是导入白名单里的(落 源片/),不进媒体分支会被当文本读成乱码——一并收进来(播放器不支持时至少给明确报错)。
    if (/\.(mp4|webm|mov|mkv|avi|m4v|mp3|wav|m4a|aac|flac|ogg)$/i.test(String(rel || ""))) {
      if (st.size > 60 * 1024 * 1024) return { ok: false, message: "媒体过大(>60MB),请在文件夹中打开" };
      const a = /\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(rel);
      const mime = a ? (/\.mp3$/i.test(rel) ? "audio/mpeg" : /\.wav$/i.test(rel) ? "audio/wav" : "audio/mp4")
        : (/\.webm$/i.test(rel) ? "video/webm" : /\.mov$/i.test(rel) ? "video/quicktime" : "video/mp4");
      return { ok: true, projectId, kind: a ? "audio" : "video", content: `data:${mime};base64,${fs.readFileSync(p).toString("base64")}`, revision: rev };
    }
    if (st.size > 8 * 1024 * 1024) return { ok: false, message: "文件过大(>8MB),不做文本读取" }; // P2-01:读取上限
    return { ok: true, projectId, content: fs.readFileSync(p, "utf8"), revision: rev }; // P1-12:带 revision
  } catch (e) { return { ok: false, message: e.message }; }
});
// 写工程内文件(检查器编辑提示词等)。★按 payload.projectId 定位,不用全局活跃(P0-05:切工程后 A 的晚到保存不落到 B)
ipcMain.handle("project_write_workspace_file", (_e, payload) => {
  try {
    const { rel, content, expectedRevision } = payload || {};
    const p = safeJoin(rootForProject(pidOf(payload)), rel);
    // P1-12:乐观锁——给了 expectedRevision 且文件已被外部(如 Codex)改动 → 返回 conflict,不盲覆盖
    if (expectedRevision != null && fs.existsSync(p)) {
      const st = fs.statSync(p);
      const cur = `${Math.round(st.mtimeMs)}-${st.size}`;
      if (cur !== expectedRevision) return { ok: false, conflict: true, currentRevision: cur, message: "文件已被外部更新,拒绝盲写。请重载/比较/另存。" };
    }
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, String(content ?? ""), "utf8");
    const st2 = fs.statSync(p);
    return { ok: true, projectId: pidOf(payload), revision: `${Math.round(st2.mtimeMs)}-${st2.size}` };
  } catch (e) { return { ok: false, message: e.message }; }
});
// ── 附件导入(composer 的 + 按钮 / 拖拽 / 粘贴):文件不限格式，视频落 源片/、其余落 上传/。──
// 系统选择器挑文件/文件夹(在主进程开原生对话框,renderer 不提交任意 src 路径)
ipcMain.handle("project_pick_import", async (e, opts) => {
  const root = rootForProject(pidOf(opts));
  const folder = !!(opts && opts.folder);
  const r = await dialog.showOpenDialog(winOf(e), folder
    ? { title: "选择要整夹导入的文件夹(文件夹选择器不显示单个文件,挑单个文件请用「附加文件」)", buttonLabel: "导入此文件夹", properties: ["openDirectory"] }
    : {
        title: "选择要导入的文件(可多选,所有格式都支持)", buttonLabel: "导入",
        properties: ["openFile", "multiSelections"],
        // 不设置 filters：系统选择器默认直接显示所有文件，.md/脚本/压缩包/无扩展名文件均可选。
      });
  if (r.canceled || !r.filePaths.length) return { ok: true, files: [] };
  const files = [];
  for (const p of r.filePaths) { try { files.push(importPathIntoWorkspace(root, p)); } catch (e) { files.push({ error: e.message, name: path.basename(p) }); } }
  return { ok: true, files };
});
// 单选一张图(转绘画布「换图」用:弹原生选择器,只返回绝对路径,不导入)
ipcMain.handle("pick_image_file", async (e) => {
  const r = await dialog.showOpenDialog(winOf(e), {
    title: "选择新的设定图", buttonLabel: "就用这张", properties: ["openFile"],
    filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "webp"] }, { name: "所有文件", extensions: ["*"] }],
  });
  return r.canceled || !r.filePaths.length ? { ok: false } : { ok: true, path: r.filePaths[0] };
});
// 全局文件搜索(Ctrl+K):按文件名跨全部项目搜(浅层递归·上限保护)
ipcMain.handle("search_project_files", (_e, opts) => {
  const q = String((opts && opts.query) || "").trim().toLowerCase();
  if (!q) return { ok: true, results: [] };
  const reg = loadProjects();
  const results = [];
  const MAX = 60;
  const walk = (dir, rel, depth, proj) => {
    if (results.length >= MAX || depth > 4) return;
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (results.length >= MAX) return;
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const r2 = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r2, depth + 1, proj);
      // 三键匹配(对齐 ShotFun):文件名 / 相对路径 / 项目名 —— 搜项目名或目录名也能命中
      else if ((e.name + " " + r2 + " " + proj.name).toLowerCase().includes(q)) results.push({ projectId: proj.id, projectName: proj.name, rel: r2, name: e.name });
    }
  };
  for (const p of reg.projects) { try { walk(p.dirPath, "", 0, p); } catch {} }
  return { ok: true, results };
});
// 拖拽导入(preload 用 webUtils 把 File 解析成真实路径后传来)
ipcMain.handle("project_import_paths", (_e, opts) => {
  const root = rootForProject(pidOf(opts));
  const files = [];
  for (const p of (opts && opts.paths) || []) {
    try { if (!fs.existsSync(p)) { files.push({ error: "文件不存在", name: path.basename(p) }); continue; } files.push(importPathIntoWorkspace(root, p)); }
    catch (e) { files.push({ error: e.message, name: path.basename(p) }); }
  }
  return { ok: true, files };
});
// 剪贴板截图/内存图片没有磁盘路径：renderer 传原始字节，主进程安全命名后写入工程。
ipcMain.handle("project_import_clipboard_files", (_e, opts) => {
  const root = rootForProject(pidOf(opts));
  const input = Array.isArray(opts && opts.files) ? opts.files.slice(0, 100) : [];
  const files = [];
  let total = 0;
  const maxBytes = 512 * 1024 * 1024;
  for (let i = 0; i < input.length; i++) {
    const item = input[i] || {};
    const size = Number(item.data && (item.data.byteLength ?? item.data.length)) || 0;
    if (size <= 0) { files.push({ error: "剪贴板附件是空文件", name: String(item.name || "剪贴板附件") }); continue; }
    if (total + size > maxBytes) { files.push({ error: "单次粘贴最多 512MB，请直接拖入原文件", name: String(item.name || "剪贴板附件") }); continue; }
    total += size;
    try { files.push(importClipboardFileIntoWorkspace(root, item, i)); }
    catch (e) { files.push({ error: e.message, name: String(item.name || "剪贴板附件") }); }
  }
  return { ok: true, files };
});
ipcMain.handle("project_copy_file_into_workspace", (_e, payload) => {
  try {
    const { src, destRel } = payload || {};
    const dest = safeJoin(rootForProject(pidOf(payload)), destRel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    return { ok: true, path: destRel, projectId: pidOf(payload) };
  } catch (e) { return { ok: false, message: e.message }; }
});
// 工程态索引:一把读齐 .shotfun 四账本(前端右栏刷新源)
ipcMain.handle("project_collect_workspace_index", (_e, opts) => {
  const projectId = pidOf(opts);
  const root = rootForProject(projectId);
  const pp = projPaths(root);
  const project = readJsonSafe(pp.projectJson);
  return {
    projectId,
    project,
    workbenchConfig: resolveWorkbenchConfig(root, project),
    stageState: readJsonSafe(pp.stageState),
    artifacts: readJsonSafe(pp.artifacts),
    generationTasks: readJsonSafe(pp.generationTasks),
  };
});
// 打开工程文件夹(带 projectId)
ipcMain.handle("project_open_workspace_folder", (_e, opts) => { shell.openPath(rootForProject(pidOf(opts))); return true; });
// 画布导航契约:读当前 skill 的 references/canvas-navigation.json
ipcMain.handle("canvas_navigation", (_e, skillId) => {
  try {
    const p = path.join(SKILLS_DIR, skillId, "references", "canvas-navigation.json");
    return { ok: true, navigation: JSON.parse(fs.readFileSync(p, "utf8")) };
  } catch (e) { return { ok: false, message: e.message }; }
});
// P1-13:动态剧集/片段解析(canvas dynamicEpisodes/dynamicSegments 的后端解析,前端不自己扫盘)
ipcMain.handle("project_resolve_canvas_items", (_e, opts) => {
  const root = rootForProject(pidOf(opts));
  const source = opts && opts.source;
  const pp = projPaths(root);
  const epRe = /^(EP\d{1,3})/i;
  const ls = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
  const uniq = (arr) => { const seen = new Set(), out = []; for (const x of arr) if (!seen.has(x.id)) { seen.add(x.id); out.push(x); } return out.sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true })); };
  if (source === "scriptEpisodes") return { source, items: uniq(ls(pp.script).filter((e) => e.isFile() && epRe.test(e.name)).map((e) => ({ id: epRe.exec(e.name)[1].toUpperCase(), file: `剧本/${e.name}` }))) };
  if (source === "redrawPlanEpisodes") return { source, items: uniq(ls(pp.redrawPlan).filter((e) => e.isDirectory() && epRe.test(e.name)).map((e) => ({ id: epRe.exec(e.name)[1].toUpperCase() }))) };
  if (source === "dynamicSegments") {
    const segs = collectWorkspaceVideos(root).map((v) => ({ id: v.rel, path: v.rel, name: v.name }));
    return { source, items: uniq(segs) };
  }
  // 转绘资产成对(读 转绘/asset_registry.json;画布节点=目标资产,副题带源片定位+拍板/出图状态)
  if (source === "redrawAssets") {
    const reg = readJsonSafe(path.join(pp.redrawPlan, "asset_registry.json")) || {};
    const order = { character: 0, scene: 1, prop: 2 };
    const KIND_DIR = { character: "角色", scene: "场景", prop: "道具" };
    // LLM 直写的 registry 可能混入 null 项:跳过坏项,别让整个 IPC 拒绝(其余画布照常)
    const items = (Array.isArray(reg.assets) ? reg.assets : []).filter((a) => a && typeof a === "object").map((a) => {
      const targetName = a.targetName || (a.target && a.target.name) || a.id;
      const srcLabel = (a.source && a.source.label) || "";
      // 探图与管线口径一致:类型子目录 + 扁平(validate-redraw/build-video-group-prompts 同候选)
      const kindDir = KIND_DIR[a.type || "character"] || "角色";
      const imgRel = [path.join("生成图", kindDir, `${a.id}.png`), path.join("生成图", `${a.id}.png`)]
        .find((rel) => { try { return fs.existsSync(path.join(root, rel)); } catch { return false; } }) || null;
      const state = a.userDecision === "approved" ? (imgRel ? "已确认·有图" : "已确认·待出图") : "待拍板";
      return {
        id: a.id, type: a.type || "character", title: targetName,
        subtitle: (srcLabel ? `原:${srcLabel} · ` : "") + state,
        settingImage: imgRel ? imgRel.replace(/\\/g, "/") : null,
        userDecision: a.userDecision || "pending", fixedVoice: !!a.fixedVoice, route: a.route || "",
      };
    }).sort((x, y) => (order[x.type] ?? 9) - (order[y.type] ?? 9) || String(x.id).localeCompare(String(y.id)));
    return { source, items };
  }
  // 短剧资产画布:新契约优先读 storyboard.json.assets，旧项目回落 assets.json。
  if (source === "dramaAssets") {
    const storyboardDoc = readJsonSafe(path.join(pp.storyboard, "storyboard.json"));
    const legacyDoc = readJsonSafe(path.join(pp.storyboard, "assets.json"));
    const doc = storyboardDoc && Array.isArray(storyboardDoc.assets) ? storyboardDoc : legacyDoc;
    const list = Array.isArray(doc) ? doc : (doc && Array.isArray(doc.assets) ? doc.assets : []);
    const order = { character: 0, scene: 1, prop: 2 };
    const KIND_DIR = { character: "角色", scene: "场景", prop: "道具" };
    const items = list.filter((a) => a && typeof a === "object" && a.id).map((a) => {
      const nm = a.name || a.title || a.id;
      const kindDir = KIND_DIR[a.type || "character"] || "角色";
      const imgRel = [
        path.join("生成图", `${a.id}.png`),
        path.join("生成图", `${a.id}.jpg`),
        path.join("生成图", kindDir, `${a.id}.png`),
        path.join("生成图", kindDir, `${a.id}.jpg`),
        path.join("资产", "角色", `${nm}.png`),
      ].find((rel) => { try { return fs.existsSync(path.join(root, rel)); } catch { return false; } }) || null;
      const purpose = a.purposeZh || a.creativeDirectionEn || a.prompt || "";
      return {
        id: a.id, type: a.type || "character", title: nm,
        subtitle: (imgRel ? "已出图" : "待出图") + (purpose ? ` · ${String(purpose).slice(0, 48)}` : ""),
        settingImage: imgRel ? imgRel.replace(/\\/g, "/") : null,
      };
    }).sort((x, y) => (order[x.type] ?? 9) - (order[y.type] ?? 9) || String(x.id).localeCompare(String(y.id)));
    return { source, items };
  }
  return { source, items: [] };
});
// 5 模式卡片数据源:读 project-skill-rules.json(新建项目对话框的模式选择)
ipcMain.handle("project_list_workflow_project_types", () => {
  return readJsonSafe(APP_PATHS.projectSkillRulesPath) || { projectTypes: [] };
});
// 转绘画布四确定性动作:rename/replace-image/regenerate/fixed-voice(不走 chat,直调脚本,失败回滚)
ipcMain.handle("project_run_redraw_canvas_action", async (_e, payload) => {
  await requireLicenseAccess("使用转绘操作");
  activeDirectOperations += 1;
  try {
    return await new Promise((resolve) => {
      try {
        const engineDir = resolveEngineDir();
        const root = rootForProject(payload && payload.projectId); // P0-05:按传入 projectId 定位,不用全局活跃
        const args = ["redraw-canvas-action.mjs", "--dir", root, "--action", (payload && payload.action) || "", "--payload", JSON.stringify((payload && payload.payload) || {})];
        const cfgNow = readJsonSafe(CONFIG_PATH) || {};
        const access = resolveManagedRuntimeAccess(cfgNow);
        // ★用随包 node 跑脚本,不能用 process.execPath——打包后那是应用 exe,会拉起第二个应用而不是跑脚本(客户机实锤)
        const child = spawn(resolveNodeExe(), args.map((a, i) => (i === 0 ? path.join(engineDir, a) : a)), {
          windowsHide: true, env: { ...process.env, FANZI_BASE_URL: access.baseUrl, FANZI_KEY: access.apiKey, SHOTFUN_WORK_DIR: root, SHOTFUN_IMAGE_MODEL: cfgNow.imageModel || DEFAULT_IMAGE_MODEL, PYTHONUTF8: "1" },
        });
        let out = "", err = "";
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.on("error", (e) => resolve({ ok: false, message: e.message }));
        child.on("close", (code) => {
          try { resolve(JSON.parse(out.trim().split("\n").pop())); } // 脚本最后一行输出 {ok,changedFiles,assetPaths,messageForAi}
          catch { resolve({ ok: code === 0, message: err.slice(-300) || out.slice(-300), raw: out.slice(-300) }); }
        });
      } catch (e) { resolve({ ok: false, message: e.message }); }
    });
  } finally {
    activeDirectOperations = Math.max(0, activeDirectOperations - 1);
  }
});
// P2-04:真探可执行版本(带超时),缺失/不可执行/错版本都返回真实失败
function probeExe(cmd, args, options = {}, config = {}) {
  return probeExecutable(cmd, args, options, config);
}
// 运行时诊断(前端 S1 启动校验屏):codex/node/ffmpeg 是否就绪
ipcMain.handle("get_runtime_diagnostics", async () => {
  const cfg = readJsonSafe(CONFIG_PATH) || {};
  const layoutAudit = auditApplicationPaths(APP_PATHS);
  const codexExe = resolveCodexExe(cfg);
  const nodeExe = resolveNodeExe();
  const ffmpegExe = resolveExecutable("ffmpeg", APP_PATHS);
  const ffprobeExe = resolveExecutable("ffprobe", APP_PATHS);
  const probe = async (label, exe, args) => exe
    ? { label, path: exe, ...(await probeExe(exe, args)) }
    : { label, path: "", ok: false, message: "安装包内缺少该文件" };
  const probeCodex = async () => {
    const result = await probeCodexRuntime({ codexExe, env: process.env, buildLaunchSpec: buildCodexSpawnSpec });
    preferDirectCodexLaunch = !!result.preferDirect;
    return result;
  };
  return {
    resources: {
      label: "内置功能文件",
      ok: layoutAudit.codeOk,
      version: layoutAudit.codeOk ? `${APP_PATHS.mode} · engine / skills / config` : undefined,
      message: layoutAudit.codeOk ? undefined : `缺少: ${layoutAudit.codeChecks.filter((item) => !item.ok).map((item) => item.key).join(", ")}`,
    },
    // ★真探引擎实际会用的 node(随包 runtime/node 或 PATH)——旧版报 Electron 内核版本永远绿,
    //   客户干净机器没装 Node 时校验全绿但引擎命令全死(客户装机实锤)。
    node: await probe("Node(引擎运行时)", nodeExe, ["-v"]),
    // 必须复用真实会话启动策略；旧版只直探 codex.exe，会漏掉 cmd.exe ENOENT 而显示假绿。
    codexExe: await probeCodex(),
    ffmpeg: await probe("FFmpeg", ffmpegExe, ["-version"]),
    ffprobe: await probe("FFprobe", ffprobeExe, ["-version"]),
    // 台词听写(仅转绘的听台词用,不拦启动):优先核实 Growth 签名的千问 ASR 路由，
    // 不再拿 OmniHi 的模型目录/whisper-1 制造“云端可用”假绿。
    asr: await (async () => {
      const label = "台词听写(ASR)";
      try {
        const entitlement = await entitlementService.bootstrap({ force: false });
        managedRuntimeProjection = entitlement.bundle || managedRuntimeProjection;
        const route = resolveQwenAsrRoute(managedRuntimeProjection);
        if (route && qwenAsrBrokerAccess?.origin) {
          return { label, ok: true, version: "会员语音转文字已就绪" };
        }
      } catch {}
      for (const py of [process.env.SHOTFUN_PYTHON, process.platform === "win32" ? "python" : "python3"].filter(Boolean)) {
        const local = await probeExe(py, ["-c", "import faster_whisper"]);
        if (local.ok) return { label, ok: true, version: "本机语音转文字" };
      }
      return { label, ok: false, message: "当前会员语音转文字配置尚未同步，且本机没有离线转写组件——只影响「转绘」的听台词，其余功能不受影响" };
    })(),
    appVersion: (readJsonSafe(APP_PATHS.packageJsonPath) || {}).version || "0.1.0",
  };
});

// ---- 中转站模型清单(设置页/composer 模型下拉的数据源)----
// 可选择性以“带当前客户令牌的 /v1/models”为唯一事实源；公开 /api/pricing 只补价格/标签。
// 两个接口并行读取，模型 ID 原样保留。缓存按 baseUrl + userId + token 指纹隔离，切换客户绝不串清单。
const _relayModelsCaches = new Map();
const RELAY_MODELS_CACHE_TTL = 600000;
function relayModelsContext() {
  const cfg = readJsonSafe(CONFIG_PATH) || {};
  const access = resolveManagedRuntimeAccess(cfg);
  const base = String(access.baseUrl).replace(/\/v1\/?$/, "");
  const apiKey = access.apiKey;
  const signedModels = Array.isArray(managedRuntimeProjection?.models) ? managedRuntimeProjection.models : [];
  const bundleVersion = Number(managedRuntimeProjection?.bundleVersion) || 0;
  return {
    cfg,
    base,
    apiKey,
    // 只要本地存在 Growth 签名投影，就必须继续按托管客户端处理。
    // 即使客户令牌暂时缺失，也不能降级为直接展示上游完整模型目录。
    managed: access.managed === true || managedRuntimeProjection?.configured === true || signedModels.length > 0,
    signedModels,
    cacheKey: `${relayCatalogCacheKey(base, authState && authState.userId, apiKey)}|bundle:${bundleVersion}`,
  };
}
function clearRelayModelCaches() {
  _relayModelsCaches.clear();
  _relayHealthProbes.clear();
}
function getRelayModelsCache(cacheKey) {
  return _relayModelsCaches.get(cacheKey) || null;
}
function setRelayModelsCache(cacheKey, data) {
  _relayModelsCaches.set(cacheKey, { at: Date.now(), data });
  // 客户端通常只有一个账号；留少量历史键方便短暂重登，同时限制内存增长。
  while (_relayModelsCaches.size > 8) _relayModelsCaches.delete(_relayModelsCaches.keys().next().value);
}
function preserveModelHealth(models, previous) {
  const old = new Map((((previous && previous.models) || [])).map((item) => [item.name, item]));
  return (models || []).map((item) => {
    const before = old.get(item.name);
    if (!before || !before.health) return item;
    return { ...item, health: before.health, healthCheckedAt: before.healthCheckedAt, healthMsg: before.healthMsg };
  });
}
async function loadRelayModels(opts) {
  const force = !!(opts && opts.force);
  const ctx = relayModelsContext();
  const cached = getRelayModelsCache(ctx.cacheKey);
  if (!force && cached && Date.now() - cached.at < RELAY_MODELS_CACHE_TTL) return cached.data;
  try {
    if (ctx.managed && !ctx.signedModels.length) throw new Error("当前渠道尚未发布可用模型");
    const catalog = await fetchRelayModelCatalog({ base: ctx.base, apiKey: ctx.apiKey, timeoutMs: 10000 });
    const at = Date.now();
    const visibleModels = ctx.managed
      ? intersectSignedModelCatalog(ctx.signedModels, catalog.models)
      : catalog.models;
    const data = {
      ok: true,
      at,
      ...catalog,
      source: ctx.managed ? "signed-channel-intersection" : "development-provider-catalog",
      models: preserveModelHealth(visibleModels, cached && cached.data),
    };
    if (data.models.length) setRelayModelsCache(ctx.cacheKey, data);
    return data;
  } catch (e) {
    // 断网/中转站抖动时只回退当前账号自己的旧缓存，不跨账号取任何清单。
    return (cached && cached.data) || { ok: false, error: String((e && e.message) || e), models: [], visibilityVerified: false };
  }
}
ipcMain.handle("models:list", async (_e, opts) => loadRelayModels(opts));

// ---- 中转站模型健康检测(用户手动触发)----
// 文本模型发 max_tokens:1 的最小探针；图片模型只查带登录令牌的 /v1/models，绝不为检测按钮付费出图。
// 结果 merge 进当前账号自己的模型缓存，每条加 health/healthCheckedAt/healthMsg。
// 节流 5 分钟(force 绕过),仅检查当前选择,总超时 30 秒。
const _relayHealthProbes = new Map();
ipcMain.handle("models:probe", async (_e, opts) => {
  const force = !!(opts && opts.force);
  const now = Date.now();
  const ctx = relayModelsContext();
  const cached = getRelayModelsCache(ctx.cacheKey);
  const probeState = _relayHealthProbes.get(ctx.cacheKey) || { at: 0, running: false };
  if (!force && probeState.at && now - probeState.at < 300000 && cached) return cached.data;
  if (probeState.running) return (cached && cached.data) || { ok: false, error: "健康检测进行中", models: [] };
  const { cfg, base, apiKey } = ctx;
  if (!apiKey) return { ok: false, error: "未登录或生成令牌不可用", models: (cached && cached.data && cached.data.models) || [] };
  // 强刷账号可见性与价格清单；只读取免费接口，不会提交图片或视频任务。
  const cachePayload = await loadRelayModels({ force: true });
  if (!cachePayload || !cachePayload.models || !cachePayload.models.length) return { ok: false, error: "无可探测模型", models: [] };
  // 只探测当前选中的文本/图片/视频模型,避免一次按钮点击给几十个模型发请求。
  const selectedNames = new Set([cfg.model || DEFAULT_CONFIG.model, cfg.imageModel || DEFAULT_CONFIG.imageModel, cfg.videoModel || DEFAULT_CONFIG.videoModel].filter(Boolean));
  const targets = cachePayload.models.filter((m) => selectedNames.has(m.name) && (m.kind === "chat" || m.kind === "image" || m.kind === "video"));
  const results = new Map(); // name -> { health, msg }
  const overallDeadline = Date.now() + 30000;
  // 图片/视频端点是付费调用,不能拿生成请求冒充健康检测。这里只用带用户令牌的 /v1/models
  // 确认账号可见性；视频由站点统一 /v1/videos 提交，不能再用 pricing 的旧 openai 标签误判不可用。
  try {
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 10000);
    let response;
    try { response = await fetch(base + "/v1/models", { signal: ac.signal, headers: { Authorization: `Bearer ${apiKey}` } }); }
    finally { clearTimeout(timer); }
    const body = await response.json().catch(() => ({}));
    const available = new Set((Array.isArray(body && body.data) ? body.data : []).map((item) => item && item.id).filter(Boolean));
    for (const model of targets.filter((item) => item.kind === "image" || item.kind === "video")) {
      results.set(model.name, !available.has(model.name)
        ? { health: "no_channel", msg: "当前账号的 /v1/models 中不可用" }
        : { health: "healthy", msg: model.kind === "video" ? "账号可见·统一视频入口已适配·未执行付费生成" : "账号可用·未执行付费出图" });
    }
  } catch (e) {
    for (const model of targets.filter((item) => item.kind === "image" || item.kind === "video")) results.set(model.name, { health: "unknown", msg: `模型权限检查失败:${(e && e.message) || e}` });
  }
  for (const model of targets.filter((item) => item.kind === "chat" && item.accountVisible === false)) {
    results.set(model.name, { health: "no_channel", msg: "当前账号的 /v1/models 中不可用" });
  }
  async function probeOne(model) {
    const remain = overallDeadline - Date.now();
    if (remain <= 500) { results.set(model.name, { health: "unknown", msg: "总超时" }); return; }
    const perTimeout = Math.min(remain, 15000);
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), perTimeout);
    try {
      const resp = await fetch(base + "/v1/chat/completions", {
        method: "POST", signal: ac.signal,
        headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({ model: model.name, messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
      });
      const status = resp.status;
      let j = null; try { j = await resp.json(); } catch {}
      const errObj = (j && j.error) || null;
      const message = String((errObj && (errObj.message || errObj)) || (j && j.message) || "");
      const code = (errObj && (errObj.code || errObj.type)) || null;
      if (status === 200) results.set(model.name, { health: "healthy", msg: "" });
      else if (status === 401) results.set(model.name, { health: "unknown", msg: message || "登录令牌无效" });
      else if (/额度不足|余额不足|欠费/.test(message) || status === 403 || code === 403 || code === "insufficient_quota") results.set(model.name, { health: "overdue", msg: message || "额度不足" });
      else if (/无可用渠道|model_not_found|模型不存在|no available channels/i.test(message) || status === 503) results.set(model.name, { health: "no_channel", msg: message || "无可用渠道" });
      else results.set(model.name, { health: "unknown", msg: message || `HTTP ${status}` });
    } catch (e) {
      const msg = String((e && e.message) || e);
      results.set(model.name, { health: "unknown", msg: /abort/i.test(msg) ? "请求超时" : msg });
    } finally { clearTimeout(t); }
  }
  _relayHealthProbes.set(ctx.cacheKey, { at: probeState.at || 0, running: true });
  try {
    const queue = targets.filter((item) => item.kind === "chat" && item.accountVisible !== false);
    const workers = Array.from({ length: Math.min(5, Math.max(1, queue.length)) }, async () => {
      while (queue.length) {
        const m = queue.shift(); if (!m) break;
        if (Date.now() >= overallDeadline) { results.set(m.name, { health: "unknown", msg: "总超时" }); continue; }
        await probeOne(m);
      }
    });
    await Promise.all(workers);
  } finally { _relayHealthProbes.set(ctx.cacheKey, { at: probeState.at || 0, running: false }); }
  const checkedAt = Date.now();
  const merged = cachePayload.models.map((m) => {
    const r = results.get(m.name);
    if (!r) return m; // 非探测目标保留原状
    return { ...m, health: r.health, healthCheckedAt: checkedAt, healthMsg: r.msg };
  });
  const data = { ...cachePayload, ok: true, models: merged };
  setRelayModelsCache(ctx.cacheKey, data);
  _relayHealthProbes.set(ctx.cacheKey, { at: checkedAt, running: false });
  return data;
});

// ---- 会话持久化:每工程 .shotfun/conversations.json(按 projectId 定位·P0-05)----
function convPath(projectId) { return path.join(rootForProject(projectId), ".shotfun", "conversations.json"); }
// ★同项目登记表:读失败(锁/损坏)≠ 空档——若把失败当空,随后一次 create/append 保存就把整个会话史洗掉。
//   主档坏了试 .bak;非 ENOENT 的失败返回内存空档但 _tainted 标记,save 时拒写防覆盖。
function loadConvs(projectId) {
  const p = convPath(projectId);
  let hadError = false;
  for (const f of [p, p + ".bak"]) {
    try { const r = JSON.parse(fs.readFileSync(f, "utf8")); if (r && Array.isArray(r.conversations)) return r; hadError = true; }
    catch (e) {
      if (!e || e.code !== "ENOENT") { hadError = true; console.log(`[main] ⚠ 会话存档读取失败(${f}): ${(e && e.message) || e}`); }
    }
  }
  if (hadError) return { conversations: [], _tainted: true }; // 坏读只读兜底,saveConvs 会拒写防洗档
  return { conversations: [] };
}
function saveConvs(projectId, d) {
  if (d && d._tainted) return false; // 建立在坏读上的状态绝不落盘(防洗档)
  try {
    const p = convPath(projectId);
    try { if (fs.existsSync(p)) fs.copyFileSync(p, p + ".bak"); } catch {}
    atomicWriteFile(p, JSON.stringify(d, null, 2)); return true;
  } catch { return false; }
}
ipcMain.handle("conversation_list", (_e, opts) => loadConvs(pidOf(opts)));
const freshId = (prefix) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`; // 加随机尾防同毫秒撞 id(建会话+立即分叉实测可撞)
ipcMain.handle("conversation_create", (_e, opts) => {
  const pid = pidOf(opts); const d = loadConvs(pid);
  const c = { id: freshId("c"), projectId: pid, title: (opts && opts.title) || "新会话", skillId: (opts && opts.skillId) || "", pinned: false, archived: false, createdAt: new Date().toISOString(), messages: [] };
  d.conversations.unshift(c); saveConvs(pid, d); return c;
});
ipcMain.handle("conversation_update", (_e, opts) => {
  const pid = pidOf(opts); const { id, patch } = opts || {}; const d = loadConvs(pid); const c = d.conversations.find((x) => x.id === id);
  if (c) { Object.assign(c, patch || {}); saveConvs(pid, d); } return c || null;
});
ipcMain.handle("conversation_delete", (_e, opts) => {
  const pid = pidOf(opts); const id = typeof opts === "object" && opts ? opts.id : opts; const d = loadConvs(pid); d.conversations = d.conversations.filter((x) => x.id !== id); saveConvs(pid, d); return { ok: true };
});
ipcMain.handle("conversation_append_message", (_e, opts) => {
  const pid = pidOf(opts); const { id, message } = opts || {}; const d = loadConvs(pid); const c = d.conversations.find((x) => x.id === id);
  if (c) { (c.messages = c.messages || []).push({ ...message, at: new Date().toISOString() }); saveConvs(pid, d); } return { ok: !!c };
});
// ★崩溃防丢核心:按 cid(前端消息 id)upsert——生成过程中每隔几秒把半截助手回复写进存档,
//   同 cid 再写=覆盖更新,不重复;卡死/崩溃/直接关窗,最多丢最后几秒的增量(旧版要等回合结束才写,
//   卡死一关全没,用户丢了整晚的记录·实锤根治)。
function setConvMessage(pid, id, message) {
  if (!message || message.cid == null) return { ok: false, message: "缺 cid" };
  const d = loadConvs(pid); const c = d.conversations.find((x) => x.id === id);
  if (!c) return { ok: false, message: "会话不存在" };
  c.messages = c.messages || [];
  const i = c.messages.findIndex((m) => m && m.cid === message.cid);
  if (i >= 0) c.messages[i] = { ...c.messages[i], ...message };
  else c.messages.push({ ...message, at: new Date().toISOString() });
  return { ok: saveConvs(pid, d) };
}
ipcMain.handle("conversation_set_message", (_e, opts) => setConvMessage(pidOf(opts), (opts || {}).id, (opts || {}).message));

// 分叉会话(对齐 ShotFun):复制历史开新线程试另一个方向;新会话不带 threadId(下次发送按回放/新线程走)
ipcMain.handle("conversation_fork", (_e, opts) => {
  const pid = pidOf(opts); const { id } = opts || {}; const d = loadConvs(pid);
  const src = d.conversations.find((x) => x.id === id);
  if (!src) return null;
  const c = {
    ...src,
    id: freshId("c"),
    title: (src.title || "会话") + "(分叉)",
    pinned: false, archived: false, createdAt: new Date().toISOString(),
    messages: JSON.parse(JSON.stringify(src.messages || [])),
  };
  delete c.threadId; // 新线程,靠历史回放接上下文
  d.conversations.unshift(c); saveConvs(pid, d); return c;
});

// ---- 从引擎滚动档恢复会话(内置版救援):codex 把每次会话全程记在 CODEX_HOME/sessions 的 rollout jsonl 里,
//      按 cwd 对回项目、按创建时间归并到会话,只在"能恢复的条数 > 现存条数"时写回(先备份)。
//      这是 2026-07-16 记录丢失事故的后悔药,做进应用让用户自助(设置→系统→恢复)。----
function parseRolloutFile(p) {
  const msgs = []; let cwd = null;
  let raw; try { raw = fs.readFileSync(p, "utf8"); } catch { return { cwd, msgs }; }
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let o; try { o = JSON.parse(line); } catch { continue; }
    const pl = o.payload || {};
    if (o.type === "session_meta" || o.type === "turn_context") cwd = pl.cwd || (pl.meta && pl.meta.cwd) || cwd;
    if (o.type === "response_item" && pl.type === "message") {
      const role = pl.role;
      if (role !== "user" && role !== "assistant") continue;
      let text = (Array.isArray(pl.content) ? pl.content : []).map((c) => (c && c.text) || "").join("");
      if (role === "user") {
        if (/^<environment_context>|^<permissions|^<user_instructions>|^<ENVIRONMENT/.test(text)) continue;
        const m = text.match(/\[历史结束\]\s*\n+用户现在说:\s*\n?/);
        if (m) text = text.slice(m.index + m[0].length);
        else if (text.startsWith("[会话历史回放")) continue;
      }
      text = String(text || "").trim();
      if (!text) continue;
      const last = msgs[msgs.length - 1];
      if (last && last.role === role && last.text === text) continue; // 回放注入的重复相邻去重
      msgs.push({ role, text });
    }
  }
  return { cwd, msgs };
}
ipcMain.handle("recover_from_rollouts", () => {
  try {
    const sessionsDir = path.join(app.getPath("userData"), "codex-home", "sessions");
    const files = [];
    (function walk(d) {
      let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of es) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.jsonl$/.test(e.name)) files.push(p); }
    })(sessionsDir);
    files.sort();
    // rollout 文件名时间是本地时间 → 转 ISO 与 conv.createdAt 对齐
    const isoOf = (f) => {
      const m = path.basename(f).match(/rollout-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})/);
      if (!m) return "";
      try { return new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}`).toISOString(); } catch { return ""; }
    };
    const sessions = files.map((f) => ({ f, t0: isoOf(f), ...parseRolloutFile(f) })).filter((s) => s.msgs.length);
    const reg = loadProjects();
    const norm = (p) => { try { return path.resolve(String(p || "")).toLowerCase(); } catch { return ""; } };
    const report = [];
    for (const proj of reg.projects) {
      const projSessions = sessions.filter((s) => norm(s.cwd) === norm(proj.dirPath));
      if (!projSessions.length) continue;
      const d = loadConvs(proj.id);
      if (d._tainted) continue; // 坏读兜底状态绝不当恢复基线
      const convsSorted = [...d.conversations].sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
      const assign = new Map(); // convId → sessions
      for (const s of projSessions) {
        let best = null;
        for (const c of convsSorted) if ((c.createdAt || "") <= (s.t0 || "")) best = c; // 归并到创建时间不晚于该次运行的最近会话
        if (!best && convsSorted.length) best = convsSorted[0];
        if (best) { if (!assign.has(best.id)) assign.set(best.id, []); assign.get(best.id).push(s); }
      }
      let changed = false;
      for (const c of d.conversations) {
        const ss = assign.get(c.id) || [];
        if (!ss.length) continue;
        const merged = [];
        for (const s of ss) for (const m of s.msgs) {
          const last = merged[merged.length - 1];
          if (last && last.role === m.role && last.text === m.text) continue;
          merged.push(m);
        }
        if (merged.length > (Array.isArray(c.messages) ? c.messages.length : 0)) {
          c.messages = merged.map((m) => ({ role: m.role, kind: m.role, text: m.text, at: "recovered" }));
          changed = true;
          report.push({ project: proj.name, title: c.title || "", count: merged.length });
        }
      }
      if (changed) {
        try { if (fs.existsSync(convPath(proj.id))) fs.copyFileSync(convPath(proj.id), convPath(proj.id) + ".pre-recover.bak"); } catch {}
        saveConvs(proj.id, d);
      }
    }
    return { ok: true, recovered: report };
  } catch (e) { return { ok: false, message: e.message }; }
});

// ---- 账户消耗明细(new-api /api/log/self):累计消耗之外给一页页的用量流水 ----
ipcMain.handle("auth:logs", async (_e, opts) => {
  try {
    if (licenseService) {
      const license = await licenseService.checkAccess(false);
      if (license && license.allowed) {
        return {
          ok: true,
          page: Math.max(1, Number(opts && opts.page) || 1),
          total: 0,
          items: [],
          aggregateOnly: true,
          message: "请在 AI 额度中心查看实时余额与充值记录",
        };
      }
    }
    if (!authState) return { ok: false, message: "未登录" };
    const { base, cookies, userId } = authState;
    const p = Math.max(1, Number(opts && opts.page) || 1);
    const r = await accountFetch(base, `/api/log/self?p=${p}&page_size=20&type=0`, { jar: cookies, userId });
    if (!r.data || r.data.success !== true) return { ok: false, message: (r.data && r.data.message) || `HTTP ${r.status}` };
    const d = r.data.data || {};
    const items = Array.isArray(d.items) ? d.items : Array.isArray(d) ? d : [];
    const st = await fetchStatusInfo(base);
    return {
      ok: true, page: p, total: Number(d.total) || items.length, quotaPerUnit: st.quotaPerUnit,
      items: items.map((it) => ({
        at: it.created_at, model: it.model_name || "", type: it.type,
        quota: Number(it.quota) || 0,
        credits: st.quotaPerUnit > 0 ? (Number(it.quota) || 0) / st.quotaPerUnit : 0,
        promptTokens: it.prompt_tokens, completionTokens: it.completion_tokens, content: it.content || "",
      })),
    };
  } catch (e) { return { ok: false, message: e.message }; }
});

// ---- 问题上报(降级实现:fanziai 暂无上报后端 → 脱敏后落本地 userData/reports,提示路径) ----
ipcMain.handle("report:submit", (_e, payload) => {
  try {
    const dir = path.join(app.getPath("userData"), "reports");
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, `report-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    const sanitize = (s) => String(s || "").replace(/sk-[A-Za-z0-9_-]{10,}/g, "sk-***").replace(/(cookie|session)=[^;\s]+/gi, "$1=***");
    // context(含附带的会话消息)整体脱敏:JSON 序列化后过一遍再解析回来,聊天里出现过的令牌不落盘(对抗审查实锤)
    let ctx = null;
    try { ctx = payload && payload.context ? JSON.parse(sanitize(JSON.stringify(payload.context))) : null; } catch { ctx = null; }
    const doc = {
      at: new Date().toISOString(),
      type: (payload && payload.type) || "other",
      description: sanitize(payload && payload.description),
      expected: sanitize((payload && payload.expected) || ""),
      context: ctx,
      appVersion: (readJsonSafe(APP_PATHS.packageJsonPath) || {}).version || "",
      user: (authState && authState.username) || "",
    };
    atomicWriteFile(f, JSON.stringify(doc, null, 2));
    return { ok: true, path: f };
  } catch (e) { return { ok: false, message: e.message }; }
});
ipcMain.handle("report:openFolder", () => {
  const dir = path.join(app.getPath("userData"), "reports");
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  shell.openPath(dir); return true;
});

// ---- 内置更新：媒措Moving GitHub Release 签名清单 → SHA256 → 平台安装包 ----
// 生产默认源不可由 renderer 改写；本地预发布仅允许通过 MOVING_UPDATE_FEED_URL 指向同一 GitHub Release 仓库。
let _updateManifest = null;
let _downloadedUpdate = null;
let _updateDownloadPromise = null;
function currentAppVersion() {
  return app.getVersion() || "1.0.0";
}
function currentUpdateFeed() {
  return String(process.env.MOVING_UPDATE_FEED_URL || DEFAULT_UPDATE_FEED_URL).trim();
}
function updatePublicKeyPem() {
  return fs.readFileSync(path.join(APP_PATHS.codeRoot, "build-assets", "update-public-key.pem"), "utf8");
}
function updateResult(manifest, extra = {}) {
  return {
    ok: true,
    configured: true,
    current: currentAppVersion(),
    latest: manifest.version,
    hasUpdate: manifest.hasUpdate,
    notes: manifest.notes,
    mandatory: manifest.mandatory,
    publishedAt: manifest.publishedAt,
    downloaded: Boolean(_downloadedUpdate && _downloadedUpdate.version === manifest.version && fs.existsSync(_downloadedUpdate.path)),
    ...extra,
  };
}
ipcMain.handle("update:check", async () => {
  try {
    _updateManifest = await fetchUpdateManifest({ feedUrl: currentUpdateFeed(), currentVersion: currentAppVersion(), publicKeyPem: updatePublicKeyPem() });
    return updateResult(_updateManifest);
  } catch (e) { return { ok: false, configured: true, current: currentAppVersion(), message: e.message }; }
});
ipcMain.handle("update:download", async () => {
  try {
    if (_updateDownloadPromise) return await _updateDownloadPromise;
    if (!_updateManifest || !_updateManifest.hasUpdate) {
      _updateManifest = await fetchUpdateManifest({ feedUrl: currentUpdateFeed(), currentVersion: currentAppVersion(), publicKeyPem: updatePublicKeyPem() });
    }
    if (!_updateManifest.hasUpdate) return updateResult(_updateManifest);
    _updateDownloadPromise = downloadUpdateInstaller({
      manifest: _updateManifest,
      tempRoot: path.join(app.getPath("temp"), "MeicuoMoving", "updates"),
      onProgress: (progress) => broadcastAll("shotfun:update-progress", { phase: "downloading", version: _updateManifest.version, ...progress }),
    }).then((result) => {
      _downloadedUpdate = result;
      broadcastAll("shotfun:update-progress", { phase: "downloaded", version: result.version, percent: 100, verified: true });
      return updateResult(_updateManifest, { downloaded: true });
    }).catch((error) => {
      broadcastAll("shotfun:update-progress", { phase: "error", message: error.message });
      throw error;
    }).finally(() => { _updateDownloadPromise = null; });
    return await _updateDownloadPromise;
  } catch (e) { return { ok: false, configured: true, current: currentAppVersion(), message: e.message }; }
});
ipcMain.handle("update:install", async () => {
  try {
    if ([...sessions.values()].some((session) => session && session.turnActive) || runningBatch || batchQueue.length || activeDirectOperations > 0) {
      return { ok: false, busy: true, message: "仍有生成任务正在执行。请等待当前任务结束后再安装，避免中断已扣费任务。" };
    }
    if (!_downloadedUpdate || !fs.existsSync(_downloadedUpdate.path)) return { ok: false, message: "更新包尚未下载完成" };
    const launched = launchUpdateInstaller(_downloadedUpdate.path, { silent: true });
    broadcastAll("shotfun:update-progress", { phase: "installing", version: _downloadedUpdate.version, percent: 100 });
    if (launched.shouldQuit) setTimeout(() => app.quit(), 500);
    return launched;
  } catch (e) { return { ok: false, message: e.message }; }
});
ipcMain.handle("update:open", async (_e, url) => {
  if (/^https?:\/\//i.test(String(url || ""))) { await shell.openExternal(url); return true; }
  return false;
});

// ---- 系统节:开机启动 / 关闭最小化到托盘 / 产物通知 / 目录展示与打开 ----
function getSysConfig() {
  const c = readJsonSafe(CONFIG_PATH) || {};
  let openAtLogin = false;
  try { openAtLogin = !!app.getLoginItemSettings().openAtLogin; } catch {}
  return {
    launchOnStartup: openAtLogin,
    closeToTray: !!c.closeToTray,
    notifyArtifacts: !!c.notifyArtifacts,
    workDir: getActiveWorkDir(),
    userDataDir: app.getPath("userData"),
    projectsDir: path.join(app.getPath("userData"), "projects"),
  };
}
ipcMain.handle("system:get", () => getSysConfig());
ipcMain.handle("system:set", (_e, patch) => {
  const p = patch || {};
  if ("launchOnStartup" in p) { try { app.setLoginItemSettings({ openAtLogin: !!p.launchOnStartup }); } catch {} }
  const c = readJsonSafe(CONFIG_PATH) || {};
  let dirty = false;
  for (const k of ["closeToTray", "notifyArtifacts"]) if (k in p) { c[k] = !!p[k]; dirty = true; }
  if (dirty) { try { atomicWriteFile(CONFIG_PATH, JSON.stringify(c, null, 2)); } catch {} }
  if ("closeToTray" in p) updateTray();
  return getSysConfig();
});
ipcMain.handle("system:openPath", (_e, which) => {
  const s = getSysConfig();
  const dir = which === "userData" ? s.userDataDir : which === "projects" ? s.projectsDir : s.workDir;
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  shell.openPath(dir); return true;
});

// ---- 目录选择器(关联本地文件夹/更换目录用):只挑目录,返回绝对路径,不导入 ----
ipcMain.handle("pick_folder", async (e, opts) => {
  const r = await dialog.showOpenDialog(winOf(e), {
    title: (opts && opts.title) || "选择文件夹", buttonLabel: "选择此文件夹", properties: ["openDirectory"],
    defaultPath: path.join(app.getPath("userData"), "projects"), // 默认落在项目根,不用从 Downloads 一路点过来
  });
  return r.canceled || !r.filePaths.length ? { ok: false } : { ok: true, path: r.filePaths[0] };
});
// 更换项目目录(重新指向,不搬文件):关联被移除的磁盘工程 / 修正指错的目录
ipcMain.handle("project:setDir", (_e, opts) => {
  const { id, dirPath } = opts || {};
  const reg = loadProjects();
  const p = reg.projects.find((x) => x.id === id);
  if (!p) return { ok: false, message: "项目不存在" };
  if (p.id === "default") return { ok: false, message: "默认项目目录不可更换(保护老数据)" };
  const canon = path.resolve(String(dirPath || ""));
  if (!canon || !fs.existsSync(canon)) return { ok: false, message: "目录不存在" };
  for (const o of reg.projects) {
    if (o.id === id) continue;
    const other = path.resolve(o.dirPath);
    if (canon === other || canon.startsWith(other + path.sep) || other.startsWith(canon + path.sep)) return { ok: false, message: `与项目「${o.name}」目录重叠,拒绝` };
  }
  p.dirPath = canon; p.managed = false; saveProjects(reg);
  return { ok: true, registry: loadProjects() };
});
// 在资源管理器里定位文件(文件预览的「打开所在文件夹」)
ipcMain.handle("project_reveal_path", (_e, opts) => {
  try { shell.showItemInFolder(safeJoin(rootForProject(pidOf(opts)), (opts && opts.rel) || "")); return true; }
  catch { return false; }
});

// ---- artifact/ready 事件:多项目并行监视(Map pid→watcher),变化广播全部窗口(事件带 projectId)----
// 多窗口/并行会话时代:不同窗口看不同项目、后台会话往各自项目落产物,每个被打开过的项目都保持布防。
const _artifactWatchers = new Map(); // pid → { watcher, timer }
let _lastArtifactNotify = 0;
function armArtifactWatch(projectId) {
  try {
    if (!projectId || _artifactWatchers.has(projectId)) return;
    const root = rootForProject(projectId);
    const dir = path.join(root, ".shotfun");
    fs.mkdirSync(dir, { recursive: true });
    const entry = { watcher: null, timer: null };
    entry.watcher = fs.watch(dir, (evt, fname) => {
      if (fname !== "artifacts.json") return;
      // P2-03:trailing debounce——等写完(安静 200ms)再读,避免读到 truncate 中途的半个 JSON
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = setTimeout(() => {
        const doc = readJsonSafe(path.join(dir, "artifacts.json"));
        if (doc == null) return; // 读到损坏/半截 → 跳过这次,等下次完整写
        broadcastAll("shotfun:artifact-ready", { projectId, artifacts: doc });
        // 系统通知(设置·系统节开关,默认关):没有任何窗口在前台时提示;30s 冷却防连写刷屏
        try {
          const c = readJsonSafe(CONFIG_PATH) || {};
          const anyFocused = BrowserWindow.getAllWindows().some((w) => w.isFocused());
          if (c.notifyArtifacts && !anyFocused && Notification.isSupported() && Date.now() - _lastArtifactNotify > 30000) {
            _lastArtifactNotify = Date.now();
            const n = new Notification({ title: "媒措Moving", body: "有新产物就绪,回来看看吧" });
            n.on("click", () => { try { const w = BrowserWindow.getAllWindows()[0]; if (w) { w.show(); w.focus(); } } catch {} });
            n.show();
          }
        } catch {}
      }, 200);
    });
    _artifactWatchers.set(projectId, entry);
  } catch {}
}
ipcMain.handle("artifact_watch_arm", (_e, opts) => { armArtifactWatch(pidOf(opts)); return true; }); // 前端切工程/启动后调一次(传 {projectId})

ipcMain.handle("codex:listSkills", () => listSkills());
const _startingConvs = new Set(); // 互斥按会话粒度:同会话禁双启动,不同会话可并行起
ipcMain.handle("codex:start", async (_e, cfg) => {
  await requireLicenseAccess("启动智能创作");
  const convId = (cfg && cfg.convId) || "__default";
  const projectId = (cfg && cfg.projectId) || null;
  if (_startingConvs.has(convId)) throw new Error("这个会话的引擎正在启动中,请稍等");
  _startingConvs.add(convId);
  let c = null;
  try {
    // ★ DEV-ONLY(SHOTFUN_SKIP_LOGIN=1): 用 config 的 baseUrl+apiKey 合成主进程会话,
    //   让下面守卫与引擎(读 authState.genToken)都通。默认无此 env 行为不变。
    if (process.env.SHOTFUN_SKIP_LOGIN === "1" && !authState) {
      const c0 = readJsonSafe(CONFIG_PATH) || {};
      authState = { base: c0.baseUrl || DEFAULT_CONFIG.baseUrl, userId: 0, username: "dev", displayName: "开发模式", cookies: {}, genToken: c0.apiKey || process.env.RELAY_API_KEY || "" };
    }
    let access = resolveManagedRuntimeAccess(cfg || {});
    if (!access.apiKey) {
      const entitlement = await entitlementService.bootstrap({ force: true });
      managedRuntimeProjection = entitlement.bundle || null;
      access = resolveManagedRuntimeAccess(cfg || {});
    }
    if (!access.apiKey) throw new Error("当前创作能力尚未准备好，请联网刷新授权后重试");
    const existing = sessions.get(convId);
    const curRev = currentConfigRev();
    // 同会话已有活引擎(比如另一个窗口开着同一会话)且配置版本一致 → 直接复用,不重启不丢上下文。
    // ★配置版本变了(换大脑/图片模型、审批)绝不复用:哪怕前端没传 forceNew,主进程也强制起新引擎,
    //   从根上杜绝"配置改了引擎还在跑旧配置"。是否 resume 老线程由前端按 threadConfigRev 决定(改了就开新线程,让新 model/新 {{IMAGE_MODEL}} 指令在 thread/start 重新生效)。
    if (existing && existing.child && existing.threadId && !(cfg && cfg.forceNew) && existing.startedConfigRev === curRev) {
      return { threadId: existing.threadId, resumed: true, reused: true, startedConfigRev: existing.startedConfigRev };
    }
    if (existing) { try { existing.stop(); } catch {} sessions.delete(convId); }
    if (liveSessionCount() >= MAX_SESSIONS) {
      // 上限只保护真正并行生成。已完成回合的空闲进程自动按 LRU 回收,不再让用户手动逐个点停止。
      const idle = [...sessions.entries()]
        .filter(([, session]) => session && session.child && !session.turnActive)
        .sort((a, b) => (a[1].lastUsedAt || 0) - (b[1].lastUsedAt || 0))[0];
      if (idle) {
        try { idle[1].stop(); } catch {}
        sessions.delete(idle[0]);
        console.log(`[main] 会话池满,已回收最久空闲会话 ${idle[0]}`);
      }
    }
    if (liveSessionCount() >= MAX_SESSIONS) {
      throw new Error(`并行生成已达上限(${MAX_SESSIONS} 路):等一路完成,或到对应会话点「停止」后再试`);
    }
    c = new CodexClient(convId, projectId);
    const r = await c.start(cfg);
    sessions.set(convId, c); // 仅启动成功才入池
    return r;
  } catch (e) {
    if (c) { try { c.stop(); } catch {} } // ★启动失败清理刚起的进程,不留孤儿
    throw e;
  } finally { _startingConvs.delete(convId); }
});
ipcMain.handle("codex:send", async (_e, payload) => {
  await requireLicenseAccess("发送新的创作任务");
  const convId = (payload && payload.convId) || "__default";
  const text = payload && typeof payload === "object" ? payload.text : payload;
  const c = sessions.get(convId);
  if (!c || !c.child) throw new Error("codex 尚未启动");
  if (!resolveManagedRuntimeAccess(readJsonSafe(CONFIG_PATH) || {}).apiKey) throw new Error("当前会员模型配置已失效，请刷新授权后再发送");
  if (c.turnActive) throw new Error("这个会话的上一条任务仍在后台执行；切换窗口不会重交，请等待完成或先停止任务");
  return await c.send(text);
});
ipcMain.handle("codex:stop", async (_e, opts) => {
  const convId = (opts && opts.convId) || "__default";
  const c = sessions.get(convId);
  if (!c) return { ok: true, mode: "noop" };
  // ★优先温和打断当前回合(进程和上下文都保留,停完可直接接着聊换模型/改指令);
  //   app-server 不认 interrupt 或超时才退回杀进程;opts.force=true(切模型/切审批)直接杀,新配置重启才吃得进。
  if (!(opts && opts.force) && c.threadId) {
    try { await c.request("turn/interrupt", { threadId: c.threadId }, 4000); c._status(false); return { ok: true, mode: "interrupt" }; }
    catch (e) { console.log("[main] turn/interrupt 不可用,退回杀进程:", (e && e.message) || e); }
  }
  try { c.stop(); } catch {}
  sessions.delete(convId);
  return { ok: true, mode: "killed" };
});
// 会话引擎状态(切回会话/新窗口打开时恢复 running 态与"是否已启动")
ipcMain.handle("codex:sessionStatus", (_e, opts) => {
  const c = sessions.get((opts && opts.convId) || "__default");
  return {
    exists: !!(c && c.child && c.threadId),
    turnActive: !!(c && c.turnActive),
    turnStartedAt: Number(c && c.turnStartedAt) || 0,
    lastEventAt: Number(c && c.lastTurnEventAt) || 0,
    lastEventMethod: String(c && c.lastTurnEventMethod || ""),
    liveCount: liveSessionCount(),
    max: MAX_SESSIONS,
  };
});
// 审批卡回执:渲染进程把用户的 批准/拒绝 写回对应会话的 codex(服务端请求必须应答,否则 agent 挂起)
ipcMain.handle("codex:respond", (_e, p) => {
  const c = sessions.get((p && p.convId) || "__default");
  if (c && p && p.id !== undefined) c.respond(p.id, p.result ?? { decision: "denied" });
  return true;
});

// 托盘(系统节「关闭最小化到托盘」):开着时点 × 收进托盘不退出;托盘菜单可打开/退出。
function updateTray() {
  const c = readJsonSafe(CONFIG_PATH) || {};
  if (c.closeToTray && !tray) {
    try {
      const iconPath = [
        path.join(APP_PATHS.codeRoot, "build-assets", "icon.png"),
        path.join(APP_PATHS.codeRoot, "build-assets", "icon.ico"),
      ].find((p) => { try { return fs.existsSync(p); } catch { return false; } });
      // ★没有图标绝不建托盘:空图标托盘点不到,配合"关闭最小化到托盘"会让窗口凭空消失且无法找回(对抗审查实锤)。
      //   close 拦截只在 tray 真实存在时生效(见 createWindow),所以这里直接放弃即安全降级为"点 × 正常退出"。
      if (!iconPath) { console.log("[main] ⚠ 托盘图标缺失,关闭最小化到托盘不启用"); return; }
      tray = new Tray(iconPath);
      tray.setToolTip("媒措Moving");
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: "打开媒措Moving", click: () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } } },
        { label: "退出", click: () => { _quitting = true; app.quit(); } },
      ]));
      tray.on("click", () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } });
    } catch (e) { console.log("[main] 托盘创建失败:", e.message); tray = null; }
  } else if (!c.closeToTray && tray) {
    try { tray.destroy(); } catch {}
    tray = null;
  }
}

let _cspInstalled = false;
function createWindow() {
  const win = new BrowserWindow({
    // 默认给三栏留出可工作的宽度；用户缩到较窄时前端会自动隐藏右工作区，绝不挤坏输入框。
    width: 1280, height: 800, minWidth: 860, minHeight: 560,
    title: "媒措Moving",
    icon: path.join(APP_PATHS.codeRoot, "build-assets", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow = win;
  win.on("focus", () => { mainWindow = win; }); // 兜底锚点=最近聚焦窗口
  // 关闭最小化到托盘(系统节开关):开着且非真退出时,点 × 只是隐藏窗口。
  // ★必须托盘真实存在才拦截——托盘建失败(图标缺失等)时隐藏窗口=应用凭空消失无法找回。
  win.on("close", (e) => {
    try {
      const c = readJsonSafe(CONFIG_PATH) || {};
      if (c.closeToTray && tray && !_quitting) { e.preventDefault(); win.hide(); }
    } catch {}
  });
  win.on("closed", () => { if (mainWindow === win) mainWindow = BrowserWindow.getAllWindows()[0] || null; });
  // P1-15:禁止新开子窗口 + 禁止导航离开应用页(外链只走 shell.openExternal),防钓鱼替换应用页
  win.webContents.setWindowOpenHandler(({ url }) => { try { shell.openExternal(url); } catch {} return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => {
    const cur = win.webContents.getURL();
    const dev = process.env.ELECTRON_DEV_URL || "";
    if (url !== cur && !(dev && url.startsWith(dev))) { e.preventDefault(); try { shell.openExternal(url); } catch {} }
  });
  const devUrl = process.env.ELECTRON_DEV_URL;
  // P1-15:严格 CSP(仅 prod;session 级只装一次,全部窗口共享)。
  if (!devUrl && !_cspInstalled) {
    _cspInstalled = true;
    win.webContents.session.webRequest.onHeadersReceived((details, cb) => {
      cb({ responseHeaders: { ...details.responseHeaders,
        "Content-Security-Policy": ["default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: sfmedia:; media-src 'self' data: blob: sfmedia:; connect-src 'self' https://api.fanziai.com; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-src 'self' data: blob:"] } });
    });
  }
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(APP_PATHS.codeRoot, "dist", "index.html"));
  return win;
}
// 渲染端"新窗口"按钮:同一实例再开一窗(不同窗口可开不同项目/会话,后端同一份,不打架)
ipcMain.handle("window:new", () => { createWindow(); return true; });

// P1-16:单实例锁,防两个实例并发写坏注册表/会话
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // 重复启动=开新窗口(对齐 ShotFun 的"能同时开好几个",但同一实例共享后端,数据不打架)
  app.on("second-instance", () => { createWindow(); });
  app.whenReady().then(async () => {
    if (process.platform === "darwin" && app.dock) {
      try { app.dock.setIcon(path.join(APP_PATHS.codeRoot, "build-assets", "icon.png")); } catch {}
    }
    if (PACKAGE_SMOKE_MODE) {
      const audit = auditApplicationPaths(APP_PATHS);
      const report = {
        marker: "MOVING_PACKAGE_SMOKE_V1",
        ok: audit.ok,
        version: app.getVersion(),
        product: PRODUCT_IDENTITY.productKey,
        platform: process.platform,
        arch: process.arch,
        checks: audit.checks.map((item) => ({ key: item.key, ok: item.ok })),
      };
      console.log(JSON.stringify(report));
      app.exit(audit.ok && report.version === "1.0.0" ? 0 : 2);
      return;
    }
    // sfmedia://<projectId>/<工程相对路径> → 工程内媒体(缩略图/详情预览)。safeJoin 防穿越;只认图片/视频。
    protocol.handle("sfmedia", async (req) => {
      try {
        const u = new URL(req.url);
        const pid = u.hostname; // 项目 id 全小写(p_xxx / default),hostname 小写化无损
        const rel = decodeURIComponent(u.pathname.replace(/^\//, ""));
        if (!/\.(png|jpe?g|gif|webp|bmp|avif|mp4|webm|mov)$/i.test(rel)) return new Response("forbidden", { status: 403 });
        const p = safeJoin(rootForProject(pid), rel);
        // 大小上限:协议 handler 是同步全量读,大视频会阻塞主进程+撑爆内存(缩略图场景 50MB 绰绰有余)
        if (fs.statSync(p).size > 50 * 1024 * 1024) return new Response("too large", { status: 413 });
        const mime = /\.png$/i.test(p) ? "image/png" : /\.webp$/i.test(p) ? "image/webp" : /\.gif$/i.test(p) ? "image/gif"
          : /\.(jpe?g)$/i.test(p) ? "image/jpeg" : /\.bmp$/i.test(p) ? "image/bmp" : /\.avif$/i.test(p) ? "image/avif"
          : /\.webm$/i.test(p) ? "video/webm" : /\.mov$/i.test(p) ? "video/quicktime" : "video/mp4";
        return new Response(fs.readFileSync(p), { headers: { "Content-Type": mime } });
      } catch { return new Response("not found", { status: 404 }); }
    });
    licenseService.start();
    try {
      qwenAsrBrokerAccess = await qwenAsrBroker.start();
    } catch (error) {
      qwenAsrBrokerAccess = null;
      console.warn(`[main] 本机语音服务启动失败:${error.message}`);
    }
    updateTray();
    createWindow();
  });
}
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
// P0-06:退出前必停全部会话引擎,防 orphan
app.on("before-quit", () => { _quitting = true; try { licenseService?.stop(); } catch {} try { void qwenAsrBroker?.stop(); } catch {} stopAllSessions(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
