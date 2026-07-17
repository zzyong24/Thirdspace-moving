/**
 * opencode serve 子进程管理器（啊机画布 opencode 引擎 · M1 最后一块）
 *
 * 职责（main.ts 只调本模块，改面最小）：
 *   - lazy spawn `opencode serve --hostname 127.0.0.1 --port 7777`（headless）
 *   - 每次启动生成一次性密码 OPENCODE_SERVER_PASSWORD = crypto.randomBytes(24).hex
 *   - 把缓存/数据/配置/临时全部重定向到 D 盘（XDG_* + TMP/TEMP），绝不写 C 盘
 *   - 进程崩溃记录；app quit 杀子进程防僵尸；可重启（重启换新密码）
 *   - start() 返回 { url, password }，供 IPC 告诉渲染端连接信息
 *
 * 默认不 start —— 只被 IPC（opencode:ensure-serve）触发。
 * engine=m3（默认）时本模块的任何代码都不会运行 → 生产逐字零回归。
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * 文本 provider 的 key 怎么来 —— **dev / prod 都注入**（根因修复 2026-06-24 后的准确陈述）：
 *
 *   opencode serve 的文本 provider = opencode.json 里的 fanziai（baseURL=api.fanziai.com，
 *   apiKey={env:FANZIAI_API_KEY}）。**dev 与 prod 两条文本路都**从 settings.json
 *   （providers.fanziai.apiKey；或 FANZIAI_API_KEY env，调试时手动设）读中转站 key，
 *   注入到 **serve 子进程 env 的 FANZIAI_API_KEY**，让大脑能真推理。
 *     · key 只活在 serve 子进程 env —— **绝不进 IPC / 渲染端 / 界面**（ensure-serve 只回 {url,password}）；
 *     · 日志只记**脱敏前 4 位**（maskKeyStatus），明文 key 永不被打印；
 *     · serve 只绑 127.0.0.1 + 一次性随机密码，/config 即便回显 key 也只本机持密码者可读。
 *   ★为什么 prod 也注入（修复背景）：旧设计设想 prod 文本路走「积分网关 baseURL + 登录令牌」，
 *     但 opencode.json 从未改成指向网关、provider 仍指 api.fanziai.com；prod 又不注入 key →
 *     文本调用必 401 → engine.ts 静默回退 m3（用户看到的「opencode 没反应/没区别」）。
 *     故 prod 文本路改为与 dev 同源注入 settings 里的 fanziai key（只改这一处行为，已落地）。
 *
 *   【媒体出网 · 与 App 同账直连】（根因修复 2026-06-25 后的准确陈述）：generate_image/video 等出网，
 *     **默认走与 App 正常出媒体完全相同的一条路——用户自己的 sk- 中转站 key 直连 api.fanziai.com**。
 *     依据：App 的 m3 媒体路（renderer providerClient.generateImage/createVideoTask）就是
 *     `Authorization: Bearer <用户 sk- key>` 直打 api.fanziai.com（store.ts 锁死单站 fanziai），
 *     计费走用户自己的中转站账户，全程没有 creditToken / 积分网关。故 opencode 媒体工具复用上面已注入的
 *     FANZIAI_API_KEY、保持 server.mjs 缺省 dev 路（httpJson 直打 api.fanziai.com）= 同 key·同账·同计费·不双扣。
 *     「积分网关 + creditToken」是设计了但未部署的另一条路（占位 127.0.0.1:8787）；plumbing 完整保留，
 *     仅当显式开 FANZI_OPENCODE_USE_GATEWAY=1（将来真部署网关再开）时才由 buildEnv 注入
 *     FANZI_RELAY_MODE/FANZI_GATEWAY_URL/FANZI_CREDIT_TOKEN 走网关。缺省关 → 走上面的直连同账路。
 *
 * 其它凭据（无论 dev/prod）：一律按 CREDENTIAL_ENV_RE 从父环境剥离，永不带进 serve。
 * 上面显式注入的 FANZIAI_API_KEY / FANZI_CREDIT_TOKEN 名字含凭据信号词、会被该正则命中剥掉，
 * 故都在剥离循环**之后**显式重新写入（与 OPENCODE_SERVER_PASSWORD 同理）；剥离不变量本身仍成立。
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * 安全红线（与 docs/CODEX工单_main进程起opencode_20260613.md 一致）：
 *   - serve 必设密码 + 只绑 127.0.0.1:7777（否则 /config 回显的 provider 配置会被本机其他进程读到）。
 *   - dev 与 prod 注入的中转站 key 都只在 serve 子进程 env，不进 IPC / 渲染端 / 界面，日志只记脱敏前 4 位。
 *   - 文本路（fanziai key）与媒体出网路（积分网关 + creditToken）两条独立，互不影响。
 */
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, readFileSync, appendFileSync, statSync, rmSync } from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app } from 'electron';
// ─────────────────────────────────────────────────────────────────────────────
// 可见诊断日志（让用户不开 DevTools 也能定位「opencode 没反应」的根因）
//   落点：app.getPath('userData')/opencode-debug.log（用户数据目录，跟着 App 走，方便截图/发我们）。
//   ★安全红线：本日志**绝不**写任何明文凭据——中转站 key / creditToken 一律只记「已注入(sk-9…前4位)」或
//     「未注入」；连 key 长度都不细记。serve 子进程 stdout/stderr 也透到这里（serve 自身不打印密码/key）。
//   滚动：超过 LOG_MAX_BYTES 就整文件截断重来（防无限增长爆盘）。所有写入 best-effort，绝不抛、绝不阻塞启动。
// ─────────────────────────────────────────────────────────────────────────────
const LOG_MAX_BYTES = 512 * 1024; // 512KB 上限，超了截断重写
// ─────────────────────────────────────────────────────────────────────────────
// 兜底防泄：已注入 serve 子进程的【凭据明文集合】（模块级）。
//   背景：stdio 改 pipe 后 serve 的 stdout/stderr 被 tee 进 opencode-debug.log。serve 是第三方二进制，
//     万一它在错误路径里 dump 自身 env（含解析后的 FANZIAI_API_KEY / FANZI_CREDIT_TOKEN 明文）→
//     明文 key 会经 tee 落日志。本集合在 buildEnv 注入这些值时登记其明文子串，tee 每行写盘前先把它们
//     替换成脱敏掩码（best-effort，绝不因脱敏报错中断 tee）。这是除「我们自己日志只记脱敏前4位」之外的兜底。
//   只登记**真注入了的非空凭据值**（apiKey/creditToken），不登记密码/网关URL等（密码本就不会被 serve 打印、URL 非敏感）。
const sensitiveValues = new Set();
/** 注入凭据时登记其明文，供 tee 写日志前脱敏（只收非空、去空白后≥8 长度的，避免误伤短串/空串）。 */
function registerSensitiveValue(value) {
    if (!value)
        return;
    const v = value.trim();
    if (v.length >= 8)
        sensitiveValues.add(v);
}
/**
 * 把一行文本里所有【已登记凭据明文】替换成脱敏掩码（如 sk-xxxx…masked）。best-effort：
 * 任何异常都吞掉、原样返回（脱敏失败绝不能中断 tee 落盘）。集合空时直接原样返回（零开销）。
 */
function redactSensitive(line) {
    if (sensitiveValues.size === 0)
        return line;
    try {
        let out = line;
        for (const secret of sensitiveValues) {
            if (secret && out.includes(secret)) {
                const head = secret.slice(0, 4);
                out = out.split(secret).join(`${head}xxxx…masked`);
            }
        }
        return out;
    }
    catch {
        return line; // 脱敏出错（极不可能）也不阻断 tee
    }
}
/** 调试日志文件绝对路径；拿不到 userData（非 electron 上下文/单测）返回 null → 静默不落盘。 */
function debugLogPath() {
    try {
        return path.join(app.getPath('userData'), 'opencode-debug.log');
    }
    catch {
        return null;
    }
}
/** 把脱敏后的凭据状态串成一行：已注入只露前 4 位，未注入明确写「未注入」。绝不写完整值。 */
function maskKeyStatus(label, value) {
    if (!value || !value.trim())
        return `${label}=未注入`;
    const v = value.trim();
    const head = v.slice(0, 4);
    return `${label}=已注入(${head}…前4位)`;
}
/**
 * 追加一行带时间戳的诊断到 opencode-debug.log（best-effort）。
 * 调用方传进来的字符串必须**已脱敏**（本函数不做脱敏，只负责落盘 + 滚动 + 同步透到主进程控制台）。
 */
function debugLog(line) {
    const stamped = `[${new Date().toISOString()}] ${line}`;
    // 同时透到主进程控制台（dev 下方便看），与现状 console.* 诊断并存。
    try {
        console.log('[opencode-debug]', line);
    }
    catch { /* 忽略 */ }
    const p = debugLogPath();
    if (!p)
        return;
    try {
        // 滚动：超上限就先删旧文件（截断重来），避免无限增长。
        try {
            const st = statSync(p);
            if (st.size > LOG_MAX_BYTES)
                rmSync(p, { force: true });
        }
        catch { /* 文件不存在/探不了 → 直接追加 */ }
        appendFileSync(p, stamped + '\n', 'utf8');
    }
    catch {
        /* 落盘失败（权限/磁盘满）不阻塞、不抛——诊断是 best-effort */
    }
}
const HOST = '127.0.0.1';
const DEFAULT_PORT = '7777';
/** 缓存/产物根：必须留在 D 盘，绝不落 C 盘。可用 FANZI_CACHE_ROOT 覆盖。 */
const DEFAULT_CACHE_ROOT = 'D:/fanzi-opencode-cache';
/** dev 缺省 opencode 二进制（spike 已验安装）。生产打包后由 FANZI_OPENCODE_BIN 指定。 */
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
// 跨平台二进制名:win → opencode.exe;mac/linux → opencode(无后缀,opencode-ai 各平台自包含体)。
const OPENCODE_EXE = process.platform === 'win32' ? 'opencode.exe' : 'opencode';
const DEFAULT_BIN_DEV = path.resolve(MODULE_DIR, '..', 'opencode-bin', OPENCODE_EXE);
/**
 * dev 缺省 cwd = **worktree 引擎根**（opencode-engine/，含 opencode.json + mcp/server.mjs[M2] + node_modules）。
 * ★主管 2026-06-14 真测改正:原指向 spike 目录(旧 MCP,无 M2 确认闸/画布/网关),真起 serve 才发现 app 跑的是旧引擎。
 *   改指 worktree 引擎根→serve 用 M2 MCP。二进制仍用 spike 的(DEFAULT_BIN_DEV);可用 FANZI_OPENCODE_CWD 覆盖。
 *   注意:opencode.json 配置校验严格,绝不可含 _note 等野字段(否则 ConfigInvalidError→所有端点 400)。
 */
const DEFAULT_CWD_DEV = path.resolve(MODULE_DIR, '..', 'opencode-engine');
// ── 发版#19:打包态资源解析 ──────────────────────────────────────────────────
// electron-builder extraResources(package.json)把以下三样放进 process.resourcesPath:
//   · opencode-engine/  → resources/opencode-engine  (serve cwd:opencode.json + mcp/ + .opencode/skill)
//   · vendor/opencode/  → resources/opencode-bin      (opencode.exe 自包含 1.17.4)
//   · vendor/node/      → resources/node-bin          (node.exe v24,给 MCP "node ./mcp/server.mjs" 用)
// 这样别的机器(无 dev worktree / 无 spike / 无系统 node)也能起 opencode。
function isPackagedSafe() {
    try {
        return Boolean(app?.isPackaged);
    }
    catch {
        return false;
    } // 非 electron 上下文(单测/CLI)当 dev
}
/** 打包态 resources 下的子目录绝对路径(未打包返回 null)。 */
function packagedResource(sub) {
    if (!isPackagedSafe())
        return null;
    try {
        return path.join(process.resourcesPath, sub);
    }
    catch {
        return null;
    }
}
/** 打包态缺省 opencode 二进制(resources/opencode-bin/opencode[.exe]);未打包=dev 缺省。 */
function defaultBin() {
    return packagedResource(path.join('opencode-bin', OPENCODE_EXE)) ?? DEFAULT_BIN_DEV;
}
/** 打包态缺省 serve cwd(resources/opencode-engine);未打包=worktree 引擎根。 */
function defaultCwd() {
    return packagedResource('opencode-engine') ?? DEFAULT_CWD_DEV;
}
let state = null;
/** 并发保护：多次 ensureServe 在启动窗口内只 spawn 一次。 */
let starting = null;
function port() {
    const p = process.env.OPENCODE_PORT || process.env.FANZI_OPENCODE_PORT || DEFAULT_PORT;
    // 纵深防御：端口来自 env，必须是纯数字。即便已去掉 shell:true（不再有 shell 元字符注入面），
    // 仍拒绝非数字端口，防止经 env 注入污染 args / URL。
    if (!/^\d{1,5}$/.test(p) || Number(p) < 1 || Number(p) > 65535) {
        console.warn(`[opencode] 非法端口 "${p}"，回退默认 ${DEFAULT_PORT}`);
        return DEFAULT_PORT;
    }
    return p;
}
function baseUrl() {
    return `http://${HOST}:${port()}`;
}
/**
 * 解析 opencode 可执行体。
 * 关键：**优先解析为真实自包含 .exe，绕开 .cmd 批处理 + cmd.exe 包裹**。
 * 这样 spawn 出来的 child.pid 就是 opencode 真进程本身（而非 cmd.exe 壳），
 * kill() 能直达真进程，不再留孤儿；同时不需要 shell:true，消除 DEP0190 弃用警告。
 * 推导规则：若配置/默认指向 `<...>/.bin/opencode.cmd`，则改用同包真实体
 * `<...>/opencode-ai/bin/opencode.exe`（见 spike 实测的 .cmd 内容）。
 */
function resolveBin() {
    const configured = process.env.FANZI_OPENCODE_BIN || process.env.OPENCODE_BIN || defaultBin();
    // 非 Windows(mac/linux):二进制无 .exe 后缀、也无 .cmd shim 概念,配置值即真实自包含体,原样用。
    if (process.platform !== 'win32')
        return configured;
    // ── 以下为 Windows 专属:优先解析真实 .exe,绕开 .cmd 批处理 + cmd.exe 壳 ──
    // 已经直接指向 .exe → 原样用(打包态 resources/opencode-bin/opencode.exe 走这条)。
    if (/\.exe$/i.test(configured) && existsSync(configured))
        return configured;
    // 指向 .cmd / 无扩展名的 shim → 尝试推导同包真实 .exe。
    const dir = path.dirname(configured); // 通常是 <root>/node_modules/.bin
    const realExe = path.resolve(dir, '..', 'opencode-ai', 'bin', 'opencode.exe');
    if (existsSync(realExe))
        return realExe;
    // 推导不到（非 .bin 布局等）→ 退回配置值；spawn 失败会走 child.on('error') 优雅降级。
    return configured;
}
/** 是否解析到了真实自包含体（决定能否去掉 shell:true）。win:.exe;mac/linux:存在的可执行文件。 */
function binIsRealExe(bin) {
    if (process.platform === 'win32')
        return /\.exe$/i.test(bin) && existsSync(bin);
    return existsSync(bin);
}
/**
 * 解析 serve 的工作目录。**这就是 opencode 加载 provider 配置（opencode.json）的根**：
 * opencode serve 以 cwd 为项目根读取 ./opencode.json，从而拿到 fanziai 文本 provider
 * （baseURL=api.fanziai.com，apiKey={env:FANZIAI_API_KEY}）+ fanzi MCP。
 * - dev 缺省 = D:/tmp/opencode-spike（spike 实测目录，已含与 scaffold 等价的 opencode.json）。
 * - 自定义/打包：用 FANZI_OPENCODE_CWD 或 OPENCODE_ENGINE_ROOT 指向**含 opencode.json 的引擎根**
 *   （即把 opencode-engine/scaffold/opencode.json 拷到该目录，或直接指向引擎根）。
 * 若 cwd 下缺 opencode.json，serve 会用内置默认（无 fanziai provider）→ 显式 model 调用会失败，
 * 故 doStart 启动前会 warnIfNoProviderConfig 打明确诊断。
 */
function resolveCwd() {
    return process.env.FANZI_OPENCODE_CWD || process.env.OPENCODE_ENGINE_ROOT || defaultCwd();
}
/**
 * 引擎根（= serve 的 cwd，含 opencode.json + `.opencode/skill/`）。供主进程其它模块（如原生 skill 落盘 IPC）
 * 复用同一份解析，保证「App 写进去的原生 skill」和「serve 实际扫描的 skill 目录」永远指同一处，绝不分叉。
 */
export function engineRoot() {
    return resolveCwd();
}
/**
 * 启动前自检：cwd 下是否有 opencode.json（serve 的 provider 配置来源）。缺了就打明确告警——
 * 否则 serve 能起、但没有 fanziai provider，显式 model 调用会报 "unknown provider/model"，难排查。
 * 只诊断不阻塞（用户可能有意用内置 provider）。
 */
function warnIfNoProviderConfig(cwd) {
    if (!existsSync(path.join(cwd, 'opencode.json'))) {
        console.warn(`[opencode] serve cwd "${cwd}" 下未找到 opencode.json —— 文本 provider（fanziai）可能未加载，` +
            '显式 model 调用会失败。请把 opencode-engine/scaffold/opencode.json 拷到该目录，或用 FANZI_OPENCODE_CWD 指向含它的引擎根。');
    }
}
function cacheRoot() {
    if (process.env.FANZI_CACHE_ROOT)
        return process.env.FANZI_CACHE_ROOT;
    // 跨平台:非 Windows(mac/linux)无 D 盘概念,直接落 userData 子目录(拿不到→兜底 temp)。
    if (process.platform !== 'win32') {
        try {
            return path.join(app.getPath('userData'), 'fanzi-opencode-cache');
        }
        catch { /* 拿不到 userData→兜底 temp */ }
        try {
            return path.join(app.getPath('temp'), 'fanzi-opencode-cache');
        }
        catch { /* 全失败→回缺省 */ }
        return DEFAULT_CACHE_ROOT;
    }
    // 发版#19:打包分发态——D 盘在=仍用 D(尊重不存C盘铁律+大缓存留空间),不在=回落 userData 子目录
    // (别的机器没 D 盘也能跑,opencode 首条 prompt 下 ripgrep/写 XDG 不至于炸);未打包(本机 dev)=照旧 D 盘缺省。
    if (isPackagedSafe()) {
        try {
            if (existsSync('D:/'))
                return DEFAULT_CACHE_ROOT;
        }
        catch { /* 探不了就往下回落 */ }
        try {
            return path.join(app.getPath('userData'), 'opencode-cache');
        }
        catch { /* 拿不到 userData→兜底 temp */ }
        try {
            return path.join(app.getPath('temp'), 'fanzi-opencode-cache');
        }
        catch { /* 全失败→回 D 缺省 */ }
    }
    return DEFAULT_CACHE_ROOT;
}
// ─────────────────────────────────────────────────────────────────────────────
// dev / prod 判定 + dev-only 中转站 key 读取（M1 收尾接线）
// ─────────────────────────────────────────────────────────────────────────────
/**
 * 是否处于 **dev 中转站直连模式**（决定要不要把中转站 key 注入 serve env）。
 *
 * 判定（任一为真即 dev 直连，否则 prod-gateway）：
 *   - 显式开关 FANZI_OPENCODE_DEV_RELAY_KEY=1 —— 最高优先，便于本机/调试强制开启或在已打包体上临时验证；
 *   - 未打包（!app.isPackaged）—— 跑在 vite/electron dev 下，本机开发自用。
 * **prod 收口**：只要 app.isPackaged 为真 **且** 未显式开 dev 开关 → 一律 prod-gateway，绝不注入中转站 key。
 *   （正式版的文本 provider 应指向积分网关 baseURL + 登录令牌，由网关侧鉴权扣费——本进程不持有任何中转站凭据。）
 */
function isDevRelayMode() {
    // 1) 显式开关优先（"1"/"true" 视为开；其余值视为关）。
    const flag = (process.env.FANZI_OPENCODE_DEV_RELAY_KEY || '').trim().toLowerCase();
    if (flag === '1' || flag === 'true')
        return true;
    if (flag === '0' || flag === 'false')
        return false; // 显式关：即便未打包也不注入
    // 2) 无显式开关：未打包 = dev 直连；已打包 = prod-gateway。
    let packaged = false;
    try {
        packaged = Boolean(app?.isPackaged);
    }
    catch { /* 非 electron 上下文：当作未打包(dev) */ }
    return !packaged;
}
/** settings.json 路径（与 MCP server 一致）：%APPDATA%/fanzi-canvas/settings.json。 */
function settingsPaths() {
    const appData = process.env.APPDATA || '';
    const candidates = [];
    try {
        candidates.push(path.join(app.getPath('userData'), 'settings.json'));
    }
    catch { }
    candidates.push(path.join(appData, 'infinite-canvas-workbench', 'settings.json'), path.join(appData, 'fanzi-canvas', 'settings.json'));
    return [...new Set(candidates)];
}
/**
 * ★名字里的 "DevOnly" 是历史遗留，**实际 dev + prod 文本路都用它**（根因修复 2026-06-24 起，
 *   见本说明 + 文件头）：函数名暂不改（改名要动多处调用点 + import，超出本次修复范围）。
 *
 * 读中转站文本 key，供 dev 与 prod 两条文本路注入 serve env 的 FANZIAI_API_KEY。
 * 来源优先级：FANZIAI_API_KEY env（若调试时已手动设）→ settings.json 的 providers.fanziai.apiKey。
 * 读不到时返回 undefined（**不抛、不阻塞 serve 启动**）：serve 仍能起，只是文本推理会 401，
 * 由渲染端/用户感知（日志会明确写出原因），而不是让整个引擎拉不起来。
 * 安全：返回值只会被写入 serve 子进程 env，**绝不打印明文、绝不进 IPC/渲染/界面**（日志只记脱敏前 4 位）。
 * 调用点：buildEnv 的 isDevRelayMode() 分支（dev 直连）与 else 分支（prod 文本路）都会调本函数。
 */
function loadProviderConfig() {
    const envKey = process.env.INFINITE_CANVAS_API_KEY || process.env.FANZIAI_API_KEY;
    const envBaseUrl = process.env.INFINITE_CANVAS_API_BASE_URL;
    if (envKey?.trim() || envBaseUrl?.trim())
        return { apiKey: envKey?.trim(), baseUrl: envBaseUrl?.trim() };
    for (const file of settingsPaths()) {
        try {
            const settings = JSON.parse(readFileSync(file, 'utf8'));
            const providers = settings?.providers;
            const preferredId = settings?.defaultProviderId || 'custom-openai';
            const provider = providers?.[preferredId] || providers?.['custom-openai'] || providers?.fanziai;
            if (provider && typeof provider === 'object')
                return { apiKey: typeof provider.apiKey === 'string' ? provider.apiKey.trim() : undefined, baseUrl: typeof provider.baseUrl === 'string' ? provider.baseUrl.trim().replace(/\/$/, '') : undefined };
        }
        catch { }
    }
    return {};
}
function loadRelayKeyDevOnly() {
    return loadProviderConfig().apiKey;
}
/**
 * 打包护栏（发版#19 后=真接打包，仍保留诊断）：打包态正常应解析到 resources/opencode-bin/opencode.exe
 * + resources/opencode-engine。这里在「已打包」时校验三种翻车并打明确告警，便于线上/换机排错：
 *   ① 仍落到 dev 缺省/spike（env 误覆盖等）→ 用户机必无此路径；
 *   ② 解析到的 bin 文件不存在 → vendor/opencode/opencode.exe 没放进 vendor 就打包了（README 漏步）；
 *   ③ engine cwd 下缺 opencode.json → 引擎没真打进包 / extraResources filter 误删。
 * 三者任一都会让 spawn 走 child.on('error') 优雅回退 m3（不崩），但用户侧表现为"opencode 永远连不上"。
 */
function warnIfPackagedDefault(bin, cwd) {
    let packaged = false;
    try {
        packaged = Boolean(app?.isPackaged);
    }
    catch { /* 非 electron 上下文，忽略 */ }
    if (!packaged)
        return;
    const onDevDefault = bin === DEFAULT_BIN_DEV || cwd === DEFAULT_CWD_DEV || /opencode-spike/i.test(bin) || /opencode-spike/i.test(cwd);
    if (onDevDefault) {
        console.warn('[opencode] 打包环境下落到 dev 缺省路径（spike，用户机不存在）——' +
            'FANZI_OPENCODE_BIN/CWD 被误覆盖? opencode 引擎将无法启动并回退 m3。');
        return;
    }
    if (/\.exe$/i.test(bin) && !existsSync(bin)) {
        console.warn(`[opencode] 打包环境下 opencode 二进制不存在：${bin} —— vendor/opencode/opencode.exe 没放进包(见 vendor/opencode/README.txt)? 将回退 m3。`);
    }
    try {
        if (!existsSync(path.join(cwd, 'opencode.json'))) {
            console.warn(`[opencode] 打包环境下引擎根缺 opencode.json：${cwd} —— 引擎未真打进包 / extraResources filter 误删? 文本 provider 不加载,将回退 m3。`);
        }
    }
    catch { /* 探不了不阻塞 */ }
}
/**
 * 任何匹配此模式的父环境变量名都**绝不**带进 serve 子进程（serve 的 /config 会回显）。
 * 这是「中转站 key 永不入 env」不变量的纵深防御：旧实现只删 FANZIAI_API_KEY 一个固定名，
 * 日后若主进程改用别的名字持有 key（OPENAI_API_KEY / RELAY_KEY / NEWAPI_TOKEN / ...），
 * 老黑名单就漏了。这里按**凭据信号词**剥离，与具体叫什么无关。
 * 只匹配真正的凭据信号词（APIKEY/SECRET/TOKEN/PASSWORD/PASSWD/CREDENTIAL）+ 本项目品牌词
 * （FANZIAI/NEWAPI/RELAY_KEY）；**故意不匹配裸 AUTH/OPENAI/ANTHROPIC 等宽词**，免得误剥
 * 纯配置类（如 ANTHROPIC_BASE_URL / *_MODEL，非凭据）。所有真 key 都含 KEY/TOKEN/SECRET，
 * 故无遗漏（已核实 main.ts 全程不把 apiKey 写入 process.env，当前无现存泄漏；此为防御纵深）。
 */
const CREDENTIAL_ENV_RE = /(API_?KEY|APIKEY|SECRET|TOKEN|PASSWORD|PASSWD|_PWD|CREDENTIAL|RELAY_?KEY|FANZIAI|NEWAPI)/i;
/** prod 积分网关缺省基址（本机/内网 8787，env FANZI_GATEWAY_URL 可覆盖；M2d 契约）。 */
const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:8787';
function buildEnv(password, canvasHub, gateway) {
    const root = cacheRoot();
    const dirs = {
        cache: path.join(root, 'xdg-cache'),
        data: path.join(root, 'xdg-data'),
        config: path.join(root, 'xdg-config'),
        tmp: path.join(root, 'tmp'),
    };
    for (const d of Object.values(dirs)) {
        try {
            mkdirSync(d, { recursive: true });
        }
        catch { /* 目录已存在或建不了都不阻塞，spawn 会再报错 */ }
    }
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
        if (v === undefined)
            continue;
        if (CREDENTIAL_ENV_RE.test(k))
            continue; // 凭据类一律不带进 serve（含父环境里的 FANZIAI_API_KEY）
        env[k] = v;
    }
    // serve 必需 / D 盘重定向 —— 在剥离之后显式覆盖（OPENCODE_SERVER_PASSWORD 含 "PASSWORD"
    // 会被上面的正则剥掉，故必须在这里重新写入；这是本进程生成的 serve 密码，非中转站凭据）。
    env.OPENCODE_SERVER_PASSWORD = password;
    env.XDG_CACHE_HOME = dirs.cache;
    env.XDG_DATA_HOME = dirs.data;
    env.XDG_CONFIG_HOME = dirs.config;
    env.TMP = dirs.tmp;
    env.TEMP = dirs.tmp;
    // UTF-8 locale：本机是 Win zh-CN，skill 跑 py/bash 碰中文路径(D盘常有中文目录)易 UnicodeDecodeError。
    //   显式注 C.UTF-8(不选 zh_CN.UTF-8，防 git-bash 未装该 locale 回落) + PYTHONUTF8，从源头防乱码。
    env.LANG = 'C.UTF-8';
    env.LC_ALL = 'C.UTF-8';
    env.PYTHONUTF8 = '1';
    env.PYTHONIOENCODING = 'utf-8';
    // 发版#19(B 方案):打包态把随包 node.exe 目录(resources/node-bin)前插进 PATH——
    // 引擎 opencode.json 的 MCP 用 ["node","./mcp/server.mjs"] 起,用户机没装 node 也能解析到随包 node;
    // 前插=优先于系统 node,版本一致(v24,与 dev 跑 MCP 同版本)。未打包返回 null→不动 PATH,走系统 node。
    const nodeBinDir = packagedResource('node-bin');
    if (nodeBinDir) {
        const sep = process.platform === 'win32' ? ';' : ':';
        // Windows 父环境路径键名常是 'Path';继承时已复制进 env。统一收口到 env.PATH 并删掉 env.Path 防两键打架。
        const prevPath = env.PATH ?? env.Path ?? '';
        env.PATH = nodeBinDir + sep + prevPath;
        if ('Path' in env && env.Path !== env.PATH) {
            delete env.Path;
        }
    }
    const providerConfig = loadProviderConfig();
    env.INFINITE_CANVAS_API_BASE_URL = providerConfig.baseUrl || 'http://127.0.0.1:8000/v1';
    // ── 中转站文本 key 注入：dev-only / prod-gateway 两条路（详见文件头） ──
    // opencode.json 的 fanziai provider 用 apiKey="{env:FANZIAI_API_KEY}" 占位，serve 启动时从 env 取。
    // dev 直连：剥离循环已把父环境的 FANZIAI_API_KEY 删掉，这里**显式重新注入**本机 key，让大脑能推理。
    //           （key 只活在 serve 子进程 env；serve 绑 127.0.0.1+随机密码；此值绝不打印/不进 IPC/不进渲染。）
    // prod 网关：**绝不注入**——正式版 provider 指向积分网关 baseURL + 登录令牌，由网关鉴权扣费。
    //           不写 FANZIAI_API_KEY 时，opencode.json 的 {env:FANZIAI_API_KEY} 解析为空 → 本进程不持有中转站凭据。
    if (isDevRelayMode()) {
        const relayKey = loadRelayKeyDevOnly(); // dev/prod 共用：从 settings.json/env 读，读不到为 undefined（不阻塞）
        if (relayKey) {
            env.FANZIAI_API_KEY = relayKey;
            registerSensitiveValue(relayKey); // 登记明文，供 tee 写盘前脱敏（防 serve 回显 env 泄 key）
            // 仅记一条不含 key 的诊断（key 本身永不打印）。
            console.log('[opencode] dev 中转站直连：已注入文本 provider key 到 serve env（key 不打印）。');
            debugLog('dev 中转站直连：' + maskKeyStatus('FANZIAI_API_KEY', relayKey) + ' → serve env');
        }
        else {
            console.warn('[opencode] dev 模式但未取到中转站 key（settings.json 无 providers.fanziai.apiKey 且 FANZIAI_API_KEY 未设）；' +
                '文本推理会 401。请在桌面端设置好中转站 key 后重试。');
            debugLog('dev 模式但 ' + maskKeyStatus('FANZIAI_API_KEY', undefined) + '（settings.json 无 providers.fanziai.apiKey）→ 文本推理会 401');
        }
    }
    else {
        // ── prod 文本 provider key（根因修复·2026-06-24）──────────────────────────
        // 背景：opencode.json 的 fanziai 文本 provider 仍用 apiKey="{env:FANZIAI_API_KEY}"，baseURL=api.fanziai.com。
        //   旧设计设想 prod 文本路由走「积分网关 baseURL + 登录令牌」，但 opencode.json 从未改成指向网关——
        //   于是 prod 下既不注入 FANZIAI_API_KEY、provider 又仍指 api.fanziai.com → 大脑文本调用必 401 →
        //   engine.ts 收到 session.error/health 失败 → 抛 EngineFallback 静默回退 m3 = 用户看到的「opencode 没反应/没区别」。
        // 修复（additive·只 prod 文本路）：prod 也从用户 settings.json 读 fanziai key 注入 serve env 的 FANZIAI_API_KEY，
        //   让正式版的文本大脑能真推理。这条 key 与 dev 同源（用户本机 settings），同样只活在 serve 子进程 env：
        //   serve 绑 127.0.0.1+随机密码、key 绝不进 IPC/渲染/界面、日志只记脱敏前 4 位。
        //   媒体出网（generate_*）仍走下面的积分网关 + creditToken（与本注入互不影响：MCP 读网关 env，文本 provider 读 key）。
        //   读不到 key（用户没填）→ 不注入、不阻塞 → 文本仍会 401，但现在日志/界面会明确写出原因，不再静默。
        const prodKey = loadRelayKeyDevOnly();
        if (prodKey) {
            env.FANZIAI_API_KEY = prodKey;
            registerSensitiveValue(prodKey); // 登记明文，供 tee 写盘前脱敏（防 serve 回显 env 泄 key）
            console.log('[opencode] prod 文本 provider：已注入用户 settings 的中转站 key 到 serve env（key 不打印）。');
            debugLog('prod 文本 provider：' + maskKeyStatus('FANZIAI_API_KEY', prodKey) + ' → serve env（来源 settings.json providers.fanziai.apiKey）');
        }
        else {
            console.warn('[opencode] prod 模式但 settings.json 无 providers.fanziai.apiKey；文本推理会 401。请在设置里填中转站 key。');
            debugLog('prod 模式但 ' + maskKeyStatus('FANZIAI_API_KEY', undefined) + '（settings.json 无 providers.fanziai.apiKey）→ 文本推理会 401，opencode 会回退 m3');
        }
    }
    // ── 媒体出网（generate_image/video 等）路由：与 App 正常出媒体【同账】（根因修复·2026-06-25） ──
    //
    // ★查清的事实（决定下面的路由）：**App 正常出媒体（m3 路 / providerClient.generateImage·createVideoTask）
    //   走【用户自己的 sk- 中转站 key 直连 api.fanziai.com】**——renderer/store.ts 锁死单站 fanziai
    //   （baseUrl=api.fanziai.com/v1、apiKey=用户 settings.providers.fanziai.apiKey），providerClient 全程
    //   `Authorization: Bearer cfg.apiKey` 直打中转站，**没有任何 creditToken / 积分网关**。用户（sk-9EX key
    //   + 已验卡 + 余额 208）实际就是用这把 sk- 直连、计费走他自己的中转站账户。
    //   「积分网关 + creditToken」是【设计了但未部署】的另一条路（DEFAULT_GATEWAY_URL=127.0.0.1:8787 是占位、
    //   现实里没有这个网关在跑）。
    //
    // ★根因（日志 FANZI_CREDIT_TOKEN=未注入 → opencode 出不了图，但真正的坑不止于此）：
    //   旧逻辑「prod 且拿到 creditToken → FANZI_RELAY_MODE='prod'」会把 MCP server.mjs 的媒体工具切到【网关分支】，
    //   去打不存在的 127.0.0.1:8787 → 必失败；而没拿到 creditToken 时又什么都不注入 → 媒体工具被 fail-secure 拦死。
    //   两种情况 opencode 都出不了媒体。
    //
    // ★修复（additive·与 2.3.8 文本修复同账·最稳）：既然 App 出媒体走【用户 sk- 直连】，让 opencode 媒体工具也走直连——
    //   **不**把 FANZI_RELAY_MODE 翻成 'prod'（那条网关路现实里不存在），让它保持 server.mjs 的安全缺省 'dev'：
    //   server.mjs 的 dev 媒体路（httpJson）正是 `Authorization: Bearer FANZIAI_API_KEY` 直打 api.fanziai.com——
    //   而 FANZIAI_API_KEY 已在上面（dev/prod 文本路）注入 serve env。于是 opencode 的 generate_image/video
    //   与 App 的 m3 媒体路【同一把 sk- key、同一个中转站账户、同一套计费】，既能立刻出媒体、又绝不双扣
    //   （只一次直连中转站，和 App 完全一致）。loop-guard（server.mjs 的确认闸 + 「网络中断别重提」fail-safe）原样保留、未触碰。
    //
    // creditToken / 积分网关 plumbing 完整保留（engine.ts→main.ts→本函数 gateway 参数、gateway_client.mjs），
    //   仅当**显式开 FANZI_OPENCODE_USE_GATEWAY=1**（将来真部署了积分网关再开）时才走网关路；缺省关 = 走上面的直连同账路。
    const useGateway = (process.env.FANZI_OPENCODE_USE_GATEWAY || '').trim().toLowerCase();
    const gatewayOptIn = useGateway === '1' || useGateway === 'true';
    if (!isDevRelayMode() && gatewayOptIn && gateway?.creditToken && gateway.creditToken.trim()) {
        // 显式开网关 + 已拿令牌：才走积分网关（FANZI_RELAY_MODE='prod'），带 Bearer creditToken 打网关。
        //   · FANZI_CREDIT_TOKEN=<登录令牌> 含 "TOKEN" 会被上面剥离循环命中删掉，故剥离之后**显式写入**；
        //     此值**绝不打印/不进 IPC/不进渲染**（仅记脱敏前 4 位）。
        env.FANZI_RELAY_MODE = 'prod';
        env.FANZI_GATEWAY_URL = (gateway.gatewayUrl && gateway.gatewayUrl.trim()) || DEFAULT_GATEWAY_URL;
        env.FANZI_CREDIT_TOKEN = gateway.creditToken.trim();
        registerSensitiveValue(env.FANZI_CREDIT_TOKEN); // 登记令牌明文，供 tee 写盘前脱敏（防 serve 回显 env 泄令牌）
        console.log('[opencode] 媒体出网=积分网关（显式开 FANZI_OPENCODE_USE_GATEWAY）：gatewayUrl=' + env.FANZI_GATEWAY_URL + '；登录令牌已注入 serve env，不打印。');
        debugLog('媒体出网=积分网关（显式开）：gatewayUrl=' + env.FANZI_GATEWAY_URL + '；' + maskKeyStatus('FANZI_CREDIT_TOKEN', gateway.creditToken) + ' → serve env');
    }
    else if (!isDevRelayMode()) {
        // 缺省 prod：媒体走【直连同账】——不翻 FANZI_RELAY_MODE（保持 server.mjs 缺省 dev=直连），
        //   用上面已注入的 FANZIAI_API_KEY 打 api.fanziai.com，与 App 出媒体同账、同计费、不双扣。
        //   creditToken 即便拿到了也不注入（网关未部署/未显式开）——它只在显式开网关时才用，杜绝打死网关。
        console.log('[opencode] 媒体出网=用户 sk- 直连 api.fanziai.com（与 App 同账，复用已注入的 FANZIAI_API_KEY；未开积分网关）。');
        debugLog('媒体出网=用户 sk- 直连（与 App 同账·同计费·不双扣）：复用 ' + maskKeyStatus('FANZIAI_API_KEY', env.FANZIAI_API_KEY) + '；' +
            'FANZI_RELAY_MODE 保持 dev（server.mjs httpJson 直打 api.fanziai.com）；' + maskKeyStatus('FANZI_CREDIT_TOKEN', gateway?.creditToken) + '（不注入·网关未部署/未显式开）');
    }
    // ── M2c·画布写入 hub 连接信息注入（dev/prod 都注入：画布写入零扣费零出网，与付费模式无关） ──
    // opencode.json 的 fanzi MCP 用 {env:FANZI_CANVAS_HUB_URL/TICKET} 占位，serve 启动时从本 env 取并透传给 MCP 子进程。
    // 这两个**不是中转站凭据**，只是本机回环 hub 的地址 + 一次性 ticket（每次起 hub 随机、不落盘），
    // 故在剥离循环之后显式写入（TICKET 名义上不含凭据信号词、不被 CREDENTIAL_ENV_RE 命中，这里显式写为双保险）。
    // canvasHub 缺省（main 未起 hub）时不写 → canvas_* 工具会优雅回失败，不影响文本/媒体路径。
    if (canvasHub?.url && canvasHub?.ticket) {
        env.FANZI_CANVAS_HUB_URL = canvasHub.url;
        env.FANZI_CANVAS_HUB_TICKET = canvasHub.ticket;
    }
    return env;
}
/** TCP 探一下端口是否已被监听（不发 HTTP）。用于 spawn 前判断 7777 是否被孤儿/他人占着。 */
function isPortOpen(p, timeoutMs = 600) {
    return new Promise((resolve) => {
        const sock = new net.Socket();
        let done = false;
        const finish = (open) => {
            if (done)
                return;
            done = true;
            try {
                sock.destroy();
            }
            catch { /* ignore */ }
            resolve(open);
        };
        sock.setTimeout(timeoutMs);
        sock.once('connect', () => finish(true));
        sock.once('timeout', () => finish(false));
        sock.once('error', () => finish(false));
        sock.connect(Number(p), HOST);
    });
}
/**
 * 用「本次密码」对 GET /config 做一次轻量探活，确认 serve 真就绪、且监听端口的就是
 * 持有本密码的本进程（而非旧孤儿 / 他人占用）。
 * - 200/2xx + 401 都说明"有个 serve 在应答"；但只有 2xx 才表示密码匹配 = 是我们这次起的。
 *   401 → 端口被一个用别的密码的 serve（很可能是上一缺陷遗留的孤儿）占着 → 视为失败。
 */
function probeConfig(password, timeoutMs = 800) {
    return new Promise((resolve) => {
        const req = http.request({ host: HOST, port: Number(port()), path: '/config', method: 'GET',
            // opencode serve 鉴权契约 = HTTP Basic，用户名固定 'opencode'、密码=OPENCODE_SERVER_PASSWORD。
            // 不是 Bearer：用 Bearer 会被 serve 判 401，从而误判成端口被孤儿占用。
            headers: { Authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` },
            timeout: timeoutMs }, (res) => {
            const status = res.statusCode || 0;
            res.resume(); // 丢弃 body（绝不读其回显的配置/key）
            if (status >= 200 && status < 300)
                resolve('ok');
            else if (status === 401 || status === 403)
                resolve('wrong-password');
            else
                resolve('unreachable');
        });
        req.on('timeout', () => { req.destroy(); resolve('unreachable'); });
        req.on('error', () => resolve('unreachable'));
        req.end();
    });
}
/** 轮询探活直到就绪或总超时。
 *  ★2026-07-03 诊断修:原 totalMs=4000——但 /config 冷启动(models 缓存冷)实测要 12~63+ 秒才应答,4 秒必判死,
 *  且失败路 killTree 会把正在暖缓存的 serve 杀掉 → 下次又从冷开始 =「永远起不来」死循环(用户体感 opencode 一直用不了的雷之一)。
 *  提到 90s 覆盖实测上限;暖机后(缓存热)仍是 1~2s 就绪,不拖慢正常路径(probe 每 200ms 一次,ok 即返)。 */
async function waitReady(password, totalMs = 90_000) {
    const deadline = Date.now() + totalMs;
    let last = 'unreachable';
    while (Date.now() < deadline) {
        last = await probeConfig(password, 2000); // 冷时单次探针也慢,800ms→2s
        if (last === 'ok')
            return 'ok';
        if (last === 'wrong-password')
            return 'wrong-password'; // 别人占着端口，重试无意义，立即返回
        await delay(200);
    }
    return last;
}
function delay(ms) {
    return new Promise((r) => setTimeout(r, ms));
}
/**
 * 按进程树整体杀（Windows）。spawn 真实 .exe 时 child.pid 即真进程，但 .exe 仍可能派生
 * 子进程（bun runtime / ripgrep 等），故用 taskkill /T 连孙进程一起杀，杜绝孤儿。
 * 同步执行，确保 app `before-quit`（同步事件）里能在进程退出前把树杀干净。
 */
function killTree(pid) {
    if (!pid)
        return;
    try {
        execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
            stdio: 'ignore', timeout: 4000, windowsHide: true,
        });
    }
    catch {
        // 进程可能已自行退出（taskkill 返回非零）——忽略，幂等。
    }
}
/**
 * 确保 serve 在跑：已在跑则直接复用连接信息；否则 lazy spawn。
 * 只被 IPC（opencode:ensure-serve）触发，默认绝不调用。
 */
export function ensureServe(canvasHub, gateway) {
    if (state && !state.child.killed && state.child.exitCode === null) {
        return Promise.resolve(state.conn);
    }
    if (starting)
        return starting;
    starting = doStart(canvasHub, gateway).finally(() => { starting = null; });
    return starting;
}
async function doStart(canvasHub, gateway) {
    const password = crypto.randomBytes(24).toString('hex');
    const conn = { url: baseUrl(), password };
    const bin = resolveBin();
    const cwd = resolveCwd();
    const env = buildEnv(password, canvasHub, gateway); // ★buildEnv 内部已脱敏记录注入了哪些 key（见上）
    let packagedNow = false;
    try {
        packagedNow = Boolean(app?.isPackaged);
    }
    catch { /* 非 electron 上下文 */ }
    // ── 诊断（脱敏）：把这次启动的关键事实落盘，让用户不开 DevTools 也能看清「为什么没反应」。──
    //   spawn 命令是固定的 serve 参数（无任何 key），可原样记；bin/cwd 是路径（非凭据）可记。
    debugLog('—— ensureServe doStart ——');
    debugLog(`packaged=${packagedNow} devRelayMode=${isDevRelayMode()} resolveBin=${bin} resolveCwd=${cwd}`);
    debugLog(`spawn 命令（脱敏·无 key）: "${bin}" serve --hostname ${HOST} --port ${port()}`);
    // 打包护栏（本批不接打包，仅诊断）：落到 dev 缺省 bin/cwd 且已打包 → 必然连不上，打明确告警。
    warnIfPackagedDefault(bin, cwd);
    // provider 配置自检：cwd 下没 opencode.json → 文本 provider 不会加载，打明确诊断（只告警不阻塞）。
    warnIfNoProviderConfig(cwd);
    // ── 端口预探测 ──
    // 若 7777 已被监听，多半是上一缺陷遗留的孤儿（或他人占用）。不能直接 spawn——新 serve 会
    // 绑端口失败、异步退出，老的 150ms 判定会误把坏连接返回给渲染端。
    // 用本次刚生成的随机密码探活：必为 wrong-password/unreachable（孤儿是上一进程的别的密码），
    // 故不存在"误复用"风险。占着就先清掉自己记录的旧进程树，再确认端口已释放才继续 spawn。
    if (await isPortOpen(Number(port()))) {
        if (state?.pid)
            killTree(state.pid); // 清掉本模块记录的上一进程的整棵树（若有）
        state = null;
        if (await isPortOpen(Number(port()))) {
            throw new Error(`opencode serve 端口 ${port()} 已被占用（疑似残留孤儿/他人进程），本次未启动；请关闭占用进程后重试。`);
        }
    }
    // 解析到真实 .exe 时**不用 shell:true**：child.pid 即真进程，kill 直达、无 cmd.exe 壳孤儿，
    // 且消除 Node DEP0190（shell:true + args）弃用警告。仅在退化到 .cmd/shim 时才回落 shell。
    const useShell = !binIsRealExe(bin);
    if (useShell) {
        console.warn('[opencode] 未解析到真实 opencode.exe，回落 shell 模式启动（kill 可能留孤儿，建议配置 FANZI_OPENCODE_BIN 指向 .exe）');
    }
    // ★stdio 改 pipe（原 inherit）：把 serve 的 stdout/stderr 既透到主进程控制台、又 tee 进 opencode-debug.log，
    //   让启动报错（端口冲突/配置非法/provider 加载失败等 serve 自打印的原因）可读盘——serve 自身不打印密码/key，安全。
    const child = spawn(bin, ['serve', '--hostname', HOST, '--port', port()], {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: useShell,
        windowsHide: true,
    });
    // serve 输出 tee：原样透到主进程控制台（保持 inherit 时代的可见性）+ 追加进 debug.log（带 stdout/stderr 标签）。
    const teeServeOutput = (stream, tag) => {
        if (!stream)
            return;
        stream.on('data', (buf) => {
            const txt = buf.toString('utf8');
            try {
                (tag === 'serve-err' ? process.stderr : process.stdout).write(txt);
            }
            catch { /* 忽略 */ }
            // 逐行落盘（去掉尾部空行，避免空帧刷屏）。serve 正常不打印密码/key，但它是第三方二进制，
            //   万一在错误路径 dump 自身 env → 这里写盘前用 redactSensitive 把【已注入凭据明文】(FANZIAI_API_KEY/
            //   FANZI_CREDIT_TOKEN 的值) 替换成掩码再落 debug.log（best-effort，脱敏失败也不中断 tee）。
            for (const line of txt.split(/\r?\n/)) {
                if (line.trim())
                    debugLog(`[${tag}] ${redactSensitive(line)}`);
            }
        });
    };
    teeServeOutput(child.stdout, 'serve-out');
    teeServeOutput(child.stderr, 'serve-err');
    const thisState = { child, conn, pid: child.pid, stopping: false };
    state = thisState;
    debugLog(`serve 已 spawn pid=${child.pid ?? '?'} useShell=${useShell}`);
    // spawn 失败（bin 不存在等）：用一次性 promise 把 error/early-exit 暴露给 await。
    // ★2026-07-03 诊断修:加 settled 标志——原来这个 once('exit') 就绪后仍常驻,serve 正常跑数小时后随 app 退出被 SIGTERM 杀,
    //   也被记成「启动窗口内即退出(起不来)」,把排障带偏(日志实证 06-24 距就绪 2.5 小时的正常退出被记成启动失败)。
    let readySettled = false;
    const spawnFailure = new Promise((_, reject) => {
        child.once('error', (err) => {
            if (state === thisState)
                state = null;
            reject(new Error('opencode serve 启动失败：' + err.message));
        });
        child.once('error', (err) => { debugLog(`serve spawn error: ${err.message}`); });
        child.once('exit', (code, signal) => {
            if (readySettled)
                return; // 就绪后的退出走下方常驻 exit 日志(异常退出/主动停止),别再打"启动窗口内"误导文案
            // 启动窗口内就退出 = 起不来（端口冲突/崩溃）。waitReady 那侧也会超时，这里抢先 reject。
            if (state === thisState && !thisState.stopping)
                state = null;
            debugLog(`serve 启动窗口内即退出 code=${code} signal=${signal}（起不来：端口冲突/崩溃/配置非法，看上面 [serve-err]）`);
            reject(new Error(`opencode serve 启动后即退出 code=${code} signal=${signal}`));
        });
    });
    // 进程存活后挂常驻崩溃日志（与上面一次性 reject 用途区分）。
    child.on('exit', (code, signal) => {
        const wasStopping = state === thisState ? thisState.stopping : true;
        if (state === thisState)
            state = null;
        if (!wasStopping) {
            console.error(`[opencode] serve 异常退出 code=${code} signal=${signal}（下次请求会重新拉起并换新密码）`);
            debugLog(`serve 异常退出（运行中崩溃）code=${code} signal=${signal}`);
        }
    });
    // ── 就绪判定：不靠"进程没秒退"，而是对 /config 带本次密码探活成功才算起来 ──
    try {
        const ready = await Promise.race([
            waitReady(password),
            spawnFailure, // 进程提前 error/exit → 抢先 reject
        ]);
        debugLog(`/config 健康探活结果: ${ready}`);
        if (ready === 'ok') {
            readySettled = true;
            debugLog('serve 就绪 ✓（/config 200，密码匹配）');
            return conn;
        }
        // wrong-password：端口应答的是别人的 serve（孤儿）；unreachable：起不来/没绑上。
        throw new Error(ready === 'wrong-password'
            ? `opencode serve 端口 ${port()} 被另一个 serve 占用（密码不匹配，疑似孤儿），本次连接无效。`
            : 'opencode serve 启动后未就绪（/config 探活超时）。');
    }
    catch (e) {
        // 任一失败路径都清理本次进程树，避免又留下孤儿。
        if (state === thisState)
            state = null;
        thisState.stopping = true;
        killTree(thisState.pid);
        debugLog(`doStart 失败：${e instanceof Error ? e.message : String(e)}`);
        throw e instanceof Error ? e : new Error(String(e));
    }
}
/**
 * 主动停止 serve（IPC opencode:stop 或 app quit 调用）。幂等。
 * **同步**按进程树杀（taskkill /T /F）——确保 app `before-quit`（同步事件）里进程在退出前
 * 就被整棵杀干净，不再因 shell 壳/孙进程残留孤儿占住 7777。
 */
export function stopServe() {
    const s = state;
    if (!s)
        return;
    s.stopping = true;
    state = null;
    try {
        s.child.kill(); // 先礼：给个 SIGTERM/TerminateProcess（对 shell 壳也无害）
    }
    catch { /* 已退出 */ }
    // 兜底：按真 pid 杀整棵进程树（连 bun/ripgrep 孙进程一起），同步完成。
    killTree(s.pid);
}
/** 当前是否有 serve 在跑（健康参考；真正探活由渲染端桥 health() 负责）。 */
export function isRunning() {
    return Boolean(state && state.child.exitCode === null && !state.child.killed);
}
