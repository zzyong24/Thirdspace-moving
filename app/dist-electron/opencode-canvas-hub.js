/**
 * opencode-canvas-hub —— opencode 跨进程「画布写入/付费确认」回程的主进程 hub（M2c 建画布通道）。
 *
 * 【为什么要它】
 *   opencode serve 是独立子进程，它的 MCP server（mcp/server.mjs，serve 的 stdio child）想把大脑
 *   生成的产物写进啊机画布时，**够不到渲染端 zustand store**——中间隔着 serve + 主进程 + Electron IPC。
 *   本 hub 是设计文档（M2_详细设计_画布跨进程写入 §3.2 方案 C）选定的「主进程作回执中继」：
 *     MCP canvas_* handler --HTTP--> 本 hub(主进程) --IPC--> 渲染端 dispatcher --IPC--> 本 hub --HTTP resp--> handler
 *   handler 阻塞 await 一个以 opId 为键的回执；hub 收到渲染端回执后按 opId resolve，HTTP 响应给 handler。
 *
 * 【一个 hub，不开两个口子】
 *   画布写入（M2c）与付费确认（M2a）**复用同一条 MCP↔主进程信道**——本 hub 以 URL path 区分消息种类：
 *     · POST /canvas-op    画布写入意图（M2c：本地 store 写入，不出网、不扣费）
 *     · POST /confirm      付费确认请求（M2a：generate_* 真扣费前的命门闸——推确认卡给用户、阻塞等亲点、回 {approved}）
 *   两路共用同一个本机回环端点 + 同一把一次性 ticket，减少攻击面、统一鉴权（设计文档 §1.1 选定 C / §8-1）。
 *
 * 【零扣费零出网 · 安全姿态】
 *   - 绑 127.0.0.1（只本机可连）；端口随机（0=系统分配，避免固定端口被占/被猜）。
 *   - 一次性 ticket：每次 start 随机生成（crypto，不落盘），MCP 请求必带 `x-fanzi-hub-ticket` 头，
 *     不匹配一律 401。ticket 经 serve env 注入给 MCP 子进程（见 opencode-process.ts）。
 *   - 信道上**只流转画布操作意图/回执 + 付费确认意图/决定**，绝不流转中转站 key / 登录 token。
 *   - 本 hub 自身不读 key、不打中转站：它只把「画布写入」落 store、把「付费确认」交用户亲点；
 *     真扣费在 MCP 侧、且物理上落在「收到 approved===true 之后」（命门闸结构保证，详见 confirm_hub_client/server.mjs）。
 *   - 看门狗 fail-secure：渲染端 N 秒无回执 → 画布回 { ok:false }，付费确认回 { approved:false }，
 *     绝不死等、绝不默认成功、**付费场景绝不默认放行**。
 *
 * 【默认 m3 零回归】hub 只被 ensureCanvasHub() 懒启动，且只在 engine=opencode 真要起 serve 时才被 main 调起。
 *   engine=m3（默认）下本模块任何代码都不运行 → 生产零回归。
 */
import http from 'node:http';
import crypto from 'node:crypto';
// ★提示词 MCP 第1期·发现文件:hub start 写 { url,ticket,updatedAt,pid } 到稳定位置,外部 MCP server 读它发现 hub;stop 删。
import { writeBridgeFile, removeBridgeFile } from './mcp-bridge-file.js';
/** preload 暴露的画布回程 IPC 通道名（与渲染端 canvasBridgeTypes.ts 字符串契约对齐）。 */
export const CANVAS_OP_CHANNEL = 'opencode:canvas-op';
export const CANVAS_OP_RESULT_CHANNEL = 'opencode:canvas-op-result';
// ★M2a·付费确认回程 IPC 通道名（与渲染端 confirmBridgeTypes.ts 字符串契约对齐）。
//   复用同一条 MCP↔主进程↔渲染端信道形态，只是消息种类不同——不开第二个口子。
export const CONFIRM_REQUEST_CHANNEL = 'opencode:confirm-request';
export const CONFIRM_RESULT_CHANNEL = 'opencode:confirm-result';
/** 渲染端无回执的看门狗超时（ms）。超时即 fail-secure 回失败，绝不死等。 */
const CANVAS_OP_WATCHDOG_MS = 12000;
// ★M2a·付费确认看门狗（ms）：要等真人看卡片点按钮，给足时间（远长于画布写入）。
//   超时即 fail-secure 默认【拒绝】（approved:false），绝不默认放行扣费——这是命门闸的铁律。
const CONFIRM_WATCHDOG_MS = 175000; // 略短于 MCP 侧 180s 超时，确保 hub 先回拒绝、MCP 不会先超时悬空。
// ★提示词 MCP 第1期·prompt_* 写类(apply/set)要等用户在 diff 卡上亲点,与付费确认同档给足时间;读类很快不受影响。
const PROMPT_OP_WATCHDOG_MS = 175000;
/** 单条请求体上限，防滥用。画布意图/确认请求都很小。 */
const MAX_BODY_BYTES = 256 * 1024;
let state = null;
let starting = null;
/**
 * 取「当前要回推的渲染端 webContents」。由 main 在 ensureCanvasHub 时注入
 * （通常 = mainWindow.webContents）。返回 null 表示当前没有可达窗口 → fail-secure。
 */
let getWebContents = () => null;
// ★发现文件路径 + 元信息(main 经 ensureCanvasHub 注入;为空=不写发现文件,默认零行为)。
let bridgeFilePath = null;
let bridgeMeta = {};
/** 主进程收到渲染端回执（IPC opencode:canvas-op-result）后调本函数，按 opId resolve。 */
export function resolveCanvasOpResult(result) {
    const s = state;
    if (!s)
        return;
    const opId = result?.opId;
    if (!opId)
        return;
    const entry = s.pending.get(opId);
    if (!entry)
        return; // 迟到的回执（已超时清理）/ 重复回执：丢弃，幂等
    clearTimeout(entry.timer);
    s.pending.delete(opId);
    entry.resolve(result);
}
/**
 * ★M2a·主进程收到渲染端「付费确认结果」（IPC opencode:confirm-result）后调本函数，按 confirmId resolve。
 * 与 resolveCanvasOpResult 同构（幂等、丢弃迟到/重复）；唯一区别是把用户的 approved 决定回送给阻塞的 MCP handler。
 */
export function resolveConfirmResult(result) {
    const s = state;
    if (!s)
        return;
    const confirmId = result?.confirmId;
    if (!confirmId)
        return;
    const entry = s.confirmPending.get(confirmId);
    if (!entry)
        return; // 迟到/重复：丢弃，幂等
    clearTimeout(entry.timer);
    s.confirmPending.delete(confirmId);
    // 防御性归一：approved 必须是严格 true 才算通过，其它一律拒绝（fail-secure，与 MCP 侧 done() 双保险）。
    entry.resolve({ ...result, approved: result.approved === true });
}
/**
 * 把一条画布指令回推渲染端、并 await 其回执（带看门狗）。
 * 这是 hub 的核心：HTTP 请求处理器调它，拿到回执后写回 HTTP 响应。
 */
function dispatchToRenderer(env) {
    const s = state;
    if (!s)
        return Promise.resolve({ opId: env.opId, ok: false, reason: '画布 hub 未运行。' });
    const wc = getWebContents();
    if (!wc || wc.isDestroyed()) {
        return Promise.resolve({ opId: env.opId, ok: false, reason: '画布无响应，可能未打开工程窗口。' });
    }
    // ★提示词 MCP 第1期:prompt_* 写类(apply/set)要等用户在 diff 卡上亲点,耗时远超画布写入——给足看门狗(与付费确认同档),
    //   否则 12s 看门狗会在用户还没点卡时就 fail-secure 超时。读类很快、同档也无妨(早回不受影响)。
    const watchdogMs = typeof env.name === 'string' && env.name.startsWith('prompt_') ? PROMPT_OP_WATCHDOG_MS : CANVAS_OP_WATCHDOG_MS;
    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            // 看门狗 fail-secure：渲染端没回 → 当作失败（绝不默认成功），让大脑换策略而非死等。
            if (s.pending.has(env.opId)) {
                s.pending.delete(env.opId);
                resolve({ opId: env.opId, ok: false, reason: '画布无响应（渲染端超时未回执）。' });
            }
        }, watchdogMs);
        s.pending.set(env.opId, { resolve, timer });
        try {
            wc.send(CANVAS_OP_CHANNEL, env);
        }
        catch (e) {
            clearTimeout(timer);
            s.pending.delete(env.opId);
            resolve({ opId: env.opId, ok: false, reason: `画布指令派发失败：${e?.message || String(e)}` });
        }
    });
}
/**
 * ★M2a·把一张「付费确认请求」回推渲染端、await 用户亲点结果（带看门狗）。
 * 复用 dispatchToRenderer 同款 fail-secure 模式，但**异常/超时/窗口不可达一律解析为 approved:false（拒绝）**——
 * 在付费场景，「不确定」永远落到「不扣费」（命门闸铁律，绝不默认放行）。
 */
function dispatchConfirmToRenderer(env) {
    const s = state;
    if (!s)
        return Promise.resolve({ confirmId: env.confirmId, approved: false, reason: '确认 hub 未运行；未扣费。' });
    const wc = getWebContents();
    if (!wc || wc.isDestroyed()) {
        // 没有可达窗口（没开工程/窗口已关）→ 没人能确认 → 默认拒绝，绝不放行扣费。
        return Promise.resolve({ confirmId: env.confirmId, approved: false, reason: '无法弹出确认卡（未打开工程窗口）；未扣费。' });
    }
    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            // 看门狗 fail-secure：用户没在时限内点 → 当作【拒绝】（绝不默认同意），让大脑干净收场而非死等。
            if (s.confirmPending.has(env.confirmId)) {
                s.confirmPending.delete(env.confirmId);
                resolve({ confirmId: env.confirmId, approved: false, reason: '付费确认超时（用户未及时点确认）；未扣费。' });
            }
        }, CONFIRM_WATCHDOG_MS);
        s.confirmPending.set(env.confirmId, { resolve, timer });
        try {
            wc.send(CONFIRM_REQUEST_CHANNEL, env);
        }
        catch (e) {
            clearTimeout(timer);
            s.confirmPending.delete(env.confirmId);
            // 派发失败 → 拒绝（不扣费）。
            resolve({ confirmId: env.confirmId, approved: false, reason: `确认卡派发失败：${e?.message || String(e)}；未扣费。` });
        }
    });
}
/** 读完整请求体（带上限）。 */
function readBody(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on('data', (c) => {
            size += c.length;
            if (size > MAX_BODY_BYTES) {
                reject(new Error('请求体过大'));
                req.destroy();
                return;
            }
            chunks.push(c);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}
function sendJson(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(body);
}
/** HTTP 请求处理：鉴权 → 按 path 分流 → /canvas-op 派发渲染端等回执 → 写回响应。 */
async function handleRequest(req, res) {
    const s = state;
    if (!s) {
        sendJson(res, 503, { ok: false, reason: 'hub 未运行' });
        return;
    }
    // 鉴权：一次性 ticket（不匹配一律 401，绝不处理）。
    const ticket = req.headers['x-fanzi-hub-ticket'];
    if (typeof ticket !== 'string' || ticket !== s.conn.ticket) {
        sendJson(res, 401, { ok: false, reason: 'unauthorized' });
        return;
    }
    if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, reason: 'method not allowed' });
        return;
    }
    const url = (req.url || '').split('?')[0];
    // ★M2a·付费确认通道：接 MCP confirm_hub_client 的确认请求 → 经 IPC 推渲染端弹卡 → 等用户亲点 → 回 { approved }。
    //   与 /canvas-op 复用同一把 ticket（顶部已鉴权）；任何坏请求/异常一律回 approved:false（fail-secure，绝不放行扣费）。
    if (url === '/confirm') {
        let cenv;
        try {
            const raw = await readBody(req);
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed.confirmId !== 'string' || typeof parsed.kind !== 'string') {
                // 坏请求 → 拒绝（不放行）。
                sendJson(res, 200, { confirmId: typeof parsed?.confirmId === 'string' ? parsed.confirmId : '', approved: false, reason: '确认请求缺 confirmId/kind；未扣费。' });
                return;
            }
            cenv = {
                confirmId: parsed.confirmId,
                kind: parsed.kind,
                quadrant: typeof parsed.quadrant === 'string' ? parsed.quadrant : 'charge',
                model: typeof parsed.model === 'string' ? parsed.model : '',
                estCredits: typeof parsed.estCredits === 'number' ? parsed.estCredits : undefined,
                promptSummary: typeof parsed.promptSummary === 'string' ? parsed.promptSummary : undefined,
                size: typeof parsed.size === 'string' ? parsed.size : undefined,
                duration: typeof parsed.duration === 'number' ? parsed.duration : undefined,
            };
        }
        catch (e) {
            sendJson(res, 200, { confirmId: '', approved: false, reason: `确认请求解析失败：${e?.message || String(e)}；未扣费。` });
            return;
        }
        const cresult = await dispatchConfirmToRenderer(cenv);
        sendJson(res, 200, cresult);
        return;
    }
    if (url !== '/canvas-op') {
        sendJson(res, 404, { ok: false, reason: 'not found' });
        return;
    }
    let env;
    try {
        const raw = await readBody(req);
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.opId !== 'string' || typeof parsed.name !== 'string') {
            sendJson(res, 400, { ok: false, reason: '画布指令缺 opId/name。' });
            return;
        }
        env = { opId: parsed.opId, name: parsed.name, args: (parsed.args ?? {}), canvasSessionId: parsed.canvasSessionId, canvasId: parsed.canvasId };
    }
    catch (e) {
        sendJson(res, 400, { ok: false, reason: `请求体解析失败：${e?.message || String(e)}` });
        return;
    }
    const result = await dispatchToRenderer(env);
    sendJson(res, 200, result);
}
/**
 * 确保画布 hub 在跑：已在跑则复用连接信息；否则懒启动一个本机回环 HTTP server。
 * @param deps.getWebContents 取当前要回推的渲染端 webContents（通常 = mainWindow.webContents）。
 * 只被 main 在 engine=opencode 真要起 serve 时调用 → 默认 m3 零触发。
 */
export function ensureCanvasHub(deps) {
    getWebContents = deps.getWebContents;
    bridgeFilePath = deps.bridgeFilePath ?? null;
    bridgeMeta = deps.bridgeMeta ?? {};
    if (state)
        return Promise.resolve(state.conn);
    if (starting)
        return starting;
    starting = doStartHub().finally(() => { starting = null; });
    return starting;
}
function doStartHub() {
    return new Promise((resolve, reject) => {
        const ticket = crypto.randomBytes(24).toString('hex');
        const server = http.createServer((req, res) => {
            handleRequest(req, res).catch((e) => {
                try {
                    sendJson(res, 500, { ok: false, reason: `hub 内部错误：${e?.message || String(e)}` });
                }
                catch { /* 响应已发出 */ }
            });
        });
        server.on('error', (e) => {
            starting = null;
            reject(e instanceof Error ? e : new Error(String(e)));
        });
        // 端口 0 = 系统分配空闲端口；绑 127.0.0.1 只本机可连。
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            const portNum = addr && typeof addr === 'object' ? addr.port : 0;
            const conn = { url: `http://127.0.0.1:${portNum}`, ticket };
            state = { server, conn, pending: new Map(), confirmPending: new Map() };
            // ★写发现文件(覆盖=刷新 ticket+pid+updatedAt;失败不阻断 hub:内置子进程靠 env 仍可用)。
            if (bridgeFilePath) {
                try {
                    writeBridgeFile(bridgeFilePath, conn, bridgeMeta, Date.now());
                }
                catch (e) {
                    process.stderr.write(`[fanzi-hub] 写发现文件失败(不影响内置链路):${e?.message || String(e)}\n`);
                }
            }
            resolve(conn);
        });
    });
}
/** 停止 hub（app quit / engine 切回 m3 调用）。幂等：清掉所有未决 await（回失败）+ 关 server。 */
export function stopCanvasHub() {
    const s = state;
    if (!s)
        return;
    state = null;
    // ★清理发现文件:hub 停=外部不应再连(ticket 失效)。删掉防陈文件误导外部 server。
    if (bridgeFilePath) {
        removeBridgeFile(bridgeFilePath);
        bridgeFilePath = null;
    }
    for (const [opId, entry] of s.pending) {
        clearTimeout(entry.timer);
        try {
            entry.resolve({ opId, ok: false, reason: '画布 hub 已停止。' });
        }
        catch { /* ignore */ }
    }
    s.pending.clear();
    // ★M2a·未决付费确认一律 fail-secure 收尾为【拒绝】（hub 停了/切回 m3 → 绝不放行任何在飞的扣费）。
    for (const [confirmId, entry] of s.confirmPending) {
        clearTimeout(entry.timer);
        try {
            entry.resolve({ confirmId, approved: false, reason: '确认 hub 已停止；未扣费。' });
        }
        catch { /* ignore */ }
    }
    s.confirmPending.clear();
    try {
        s.server.close();
    }
    catch { /* 已关 */ }
}
/** 当前 hub 是否在跑（诊断用）。 */
export function isCanvasHubRunning() {
    return state !== null;
}
