// 通过 contextBridge 把安全的 codex API 暴露给渲染进程(window.codex)。
const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("codex", {
  loadConfig: () => ipcRenderer.invoke("config:load"),
  saveConfig: (cfg) => ipcRenderer.invoke("config:save", cfg),
  // 账号系统:登录中转站 / 查余额 / 退出 / 软件内充值 / 打开注册页
  login: (p) => ipcRenderer.invoke("auth:login", p),
  me: () => ipcRenderer.invoke("auth:me"),
  logout: () => ipcRenderer.invoke("auth:logout"),
  rechargeUrl: (p) => ipcRenderer.invoke("auth:rechargeUrl", p),
  openChannelCenter: () => ipcRenderer.invoke("auth:channelCenter"),
  openRegister: (baseUrl) => ipcRenderer.invoke("auth:openRegister", baseUrl),
  listSkills: () => ipcRenderer.invoke("codex:listSkills"),
  start: (cfg) => ipcRenderer.invoke("codex:start", cfg),
  send: (convId, text) => ipcRenderer.invoke("codex:send", { convId, text }),
  stop: (opts) => ipcRenderer.invoke("codex:stop", opts),
  sessionStatus: (convId) => ipcRenderer.invoke("codex:sessionStatus", { convId }),
  newWindow: () => ipcRenderer.invoke("window:new"),
  // 审批卡回执(服务端请求必须应答) + 服务端请求订阅
  respondServer: (p) => ipcRenderer.invoke("codex:respond", p),
  onServerRequest: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("codex:serverRequest", h);
    return () => ipcRenderer.removeListener("codex:serverRequest", h);
  },
  onSessionStatus: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("codex:sessionStatus", h);
    return () => ipcRenderer.removeListener("codex:sessionStatus", h);
  },
  // 多工程:新建/切换/改名/删除/打开文件夹(前端项目选择器用;默认项目=老 workspace 不可删)
  listProjects: () => ipcRenderer.invoke("project:list"),
  createProject: (opts) => ipcRenderer.invoke("project:create", opts),
  switchProject: (id) => ipcRenderer.invoke("project:switch", id),
  renameProject: (opts) => ipcRenderer.invoke("project:rename", opts),
  deleteProject: (id) => ipcRenderer.invoke("project:delete", id),
  openProjectFolder: (id) => ipcRenderer.invoke("project:openFolder", id),
  activeWorkDir: () => ipcRenderer.invoke("project:activeWorkDir"),
  onEvent: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("codex:event", h);
    return () => ipcRenderer.removeListener("codex:event", h);
  },
  onStderr: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("codex:stderr", h);
    return () => ipcRenderer.removeListener("codex:stderr", h);
  },
  onImage: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("codex:image", h);
    return () => ipcRenderer.removeListener("codex:image", h);
  },
  onVideo: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("codex:video", h);
    return () => ipcRenderer.removeListener("codex:video", h);
  },
});

// window.shotfun:数据层(前端 codex 用·命令名照 docs/前端交互设计-交codex.md 契约·前端零直连 fs)
contextBridge.exposeInMainWorld("shotfun", {
  // P1-09:能力握手——前端按逐项 capability 选 Native/Legacy/Mock,不靠"对象是否存在"误判为完整 Native。
  describeBridge: () => ({
    contractVersion: 1,
    runtime: "native",
    capabilities: {
      auth: true, codex: true, projects: true, conversations: true,
      workspaceRead: true, workspaceWrite: true, workspaceIndex: true,
      canvasNavigation: true, workflowProjectTypes: true, redrawCanvasAction: true,
      artifactEvents: true, runtimeDiagnostics: true, recharge: true,
      modelsConfig: true, // A6:默认模型面板(config:load/save IPC 已通)
      search: true, // 全局文件搜索(search_project_files)
      settings: true, // 系统节:开机启动/托盘/目录(system:* IPC)
      reportSubmit: true, // 问题上报(降级:落本地 userData/reports)
      updater: true, // 官网更新清单检查 + 内置下载 + SHA256 验证 + 一键安装重启
      batchCenter: true, // 多剧/多集批量转绘、暂停续跑、诊断包
      license: true, // 复用官网卡密系统:激活、复验、到期状态
      entitlement: true, // Activity授权 + Growth签名配置/钱包的脱敏组合投影
      scanCodePay: false,
    },
  }),
  // 路径契约 + 工程文件读写/索引(★全部带 projectId·P0-05:前端切工程后晚到的读写不落错工程)
  getProjectPaths: (projectId) => ipcRenderer.invoke("get_project_paths", projectId),
  resolveWorkspaceLink: (projectId, path) => ipcRenderer.invoke("project_resolve_workspace_link", { projectId, path }),
  listWorkspaceEntries: (projectId, opts) => ipcRenderer.invoke("project_list_workspace_entries", { projectId, ...(opts || {}) }),
  readWorkspaceFile: (projectId, rel) => ipcRenderer.invoke("project_read_workspace_file", { projectId, rel }),
  writeWorkspaceFile: (projectId, rel, content, expectedRevision) => ipcRenderer.invoke("project_write_workspace_file", { projectId, rel, content, expectedRevision }),
  copyFileIntoWorkspace: (projectId, src, destRel) => ipcRenderer.invoke("project_copy_file_into_workspace", { projectId, src, destRel }),
  collectWorkspaceIndex: (projectId) => ipcRenderer.invoke("project_collect_workspace_index", { projectId }),
  openWorkspaceFolder: (projectId) => ipcRenderer.invoke("project_open_workspace_folder", { projectId }),
  // 附件导入:系统选择器(文件/文件夹) + 拖拽路径导入 + File→真实路径(Electron 43 无 File.path,必须走 webUtils)
  pickImport: (projectId, folder) => ipcRenderer.invoke("project_pick_import", { projectId, folder }),
  importPaths: (projectId, paths) => ipcRenderer.invoke("project_import_paths", { projectId, paths }),
  importClipboardFiles: (projectId, files) => ipcRenderer.invoke("project_import_clipboard_files", { projectId, files }),
  getPathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch { return ""; } },
  pickImageFile: () => ipcRenderer.invoke("pick_image_file"),
  searchFiles: (query) => ipcRenderer.invoke("search_project_files", { query }),
  canvasNavigation: (skillId) => ipcRenderer.invoke("canvas_navigation", skillId),
  resolveCanvasItems: (projectId, source) => ipcRenderer.invoke("project_resolve_canvas_items", { projectId, source }), // P1-13:动态剧集/片段
  listWorkflowProjectTypes: () => ipcRenderer.invoke("project_list_workflow_project_types"),
  runRedrawCanvasAction: (projectId, action, payload) => ipcRenderer.invoke("project_run_redraw_canvas_action", { projectId, action, payload }),
  runtimeDiagnostics: () => ipcRenderer.invoke("get_runtime_diagnostics"),
  // 软件授权。renderer 只拿脱敏状态；完整卡密由主进程用 safeStorage 加密保存。
  licenseStatus: (force) => ipcRenderer.invoke("license:status", !!force),
  activateLicense: (code) => ipcRenderer.invoke("license:activate", code),
  refreshLicense: () => ipcRenderer.invoke("license:refresh"),
  getLicenseDevice: () => ipcRenderer.invoke("license:device"),
  clearLicense: () => ipcRenderer.invoke("license:clear"),
  openLicensePurchase: () => ipcRenderer.invoke("license:purchase"),
  entitlementBootstrap: (force) => ipcRenderer.invoke("entitlement:bootstrap", { force: !!force }),
  onLicenseChange: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("license:changed", h);
    return () => ipcRenderer.removeListener("license:changed", h);
  },
  // 多工程(与 window.codex 镜像,方便前端统一在 shotfun 命名空间取)
  listProjects: () => ipcRenderer.invoke("project:list"),
  createProject: (opts) => ipcRenderer.invoke("project:create", opts),
  switchProject: (id) => ipcRenderer.invoke("project:switch", id),
  renameProject: (opts) => ipcRenderer.invoke("project:rename", opts),
  deleteProject: (id) => ipcRenderer.invoke("project:delete", id),
  // 会话持久化(带 projectId)
  listConversations: (projectId) => ipcRenderer.invoke("conversation_list", { projectId }),
  createConversation: (projectId, opts) => ipcRenderer.invoke("conversation_create", { projectId, ...(opts || {}) }),
  updateConversation: (projectId, id, patch) => ipcRenderer.invoke("conversation_update", { projectId, id, patch }),
  deleteConversation: (projectId, id) => ipcRenderer.invoke("conversation_delete", { projectId, id }),
  appendMessage: (projectId, id, message) => ipcRenderer.invoke("conversation_append_message", { projectId, id, message }),
  setMessage: (projectId, id, message) => ipcRenderer.invoke("conversation_set_message", { projectId, id, message }),
  // 产物就绪事件(安静生产模式的进度输出面·事件带 projectId)
  armArtifactWatch: (projectId) => ipcRenderer.invoke("artifact_watch_arm", { projectId }),
  onArtifactReady: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("shotfun:artifact-ready", h);
    return () => ipcRenderer.removeListener("shotfun:artifact-ready", h);
  },
  // 分叉会话 / 消耗明细 / 问题上报 / 检查更新 / 系统节 / 目录选择与项目改指向 / 文件定位
  forkConversation: (projectId, id) => ipcRenderer.invoke("conversation_fork", { projectId, id }),
  accountLogs: (page) => ipcRenderer.invoke("auth:logs", { page }),
  submitReport: (payload) => ipcRenderer.invoke("report:submit", payload),
  openReportsFolder: () => ipcRenderer.invoke("report:openFolder"),
  checkUpdate: () => ipcRenderer.invoke("update:check"),
  downloadUpdate: () => ipcRenderer.invoke("update:download"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  onUpdateProgress: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("shotfun:update-progress", h);
    return () => ipcRenderer.removeListener("shotfun:update-progress", h);
  },
  openUpdateUrl: (url) => ipcRenderer.invoke("update:open", url),
  systemGet: () => ipcRenderer.invoke("system:get"),
  systemSet: (patch) => ipcRenderer.invoke("system:set", patch),
  systemOpenPath: (which) => ipcRenderer.invoke("system:openPath", which),
  pickFolder: (title) => ipcRenderer.invoke("pick_folder", { title }),
  setProjectDir: (id, dirPath) => ipcRenderer.invoke("project:setDir", { id, dirPath }),
  revealPath: (projectId, rel) => ipcRenderer.invoke("project_reveal_path", { projectId, rel }),
  recoverFromRollouts: () => ipcRenderer.invoke("recover_from_rollouts"),
  listRelayModels: (force) => ipcRenderer.invoke("models:list", { force: !!force }),
  probeRelayModels: (force) => ipcRenderer.invoke("models:probe", { force: !!force }),
  listBatches: () => ipcRenderer.invoke("batch:list"),
  scanBatch: (projectId) => ipcRenderer.invoke("batch:scan", { projectId }),
  planBatch: (projectId, model) => ipcRenderer.invoke("batch:plan", { projectId, model }),
  enqueueBatch: (projectId, confirmToken, request) => ipcRenderer.invoke("batch:enqueue", { projectId, confirmToken, ...(request || {}) }),
  pauseBatch: (projectId) => ipcRenderer.invoke("batch:pause", { projectId }),
  resumeBatch: (projectId, confirmToken, request) => ipcRenderer.invoke("batch:resume", { projectId, confirmToken, ...(request || {}) }),
  retryBatch: (projectId, confirmToken, request) => ipcRenderer.invoke("batch:retry", { projectId, confirmToken, ...(request || {}) }),
  exportBatchDiagnostics: (projectId) => ipcRenderer.invoke("batch:diagnostics", { projectId }),
  openBatchDiagnostic: (projectId) => ipcRenderer.invoke("batch:openDiagnostic", { projectId }),
  onBatchEvent: (cb) => {
    const h = (_e, v) => cb(v);
    ipcRenderer.on("shotfun:batch-event", h);
    return () => ipcRenderer.removeListener("shotfun:batch-event", h);
  },
});
