// gateway_client.mjs —— generate_* 工具的【prod 模式出网客户端】：打啊机积分网关（M2d）。
//
// 【它是什么 / 不是什么】
//   · 是：prod 模式下，generate_image / generate_video 在「付费确认已通过」之后，
//     把生成请求 POST 给本地配置的【啊机积分网关】(gatewayUrl)，带【用户登录令牌 creditToken】(Bearer)。
//     网关侧负责：验令牌 → 算价 → 冻结积分 → 用【中央 key】调中转站 → 成功消费 / 失败退款。
//   · 不是：它【绝不持有、绝不读取、绝不接触中转站的 RELAY_MASTER_KEY / FANZIAI_API_KEY】。
//     那把中央 key 只在网关后端 env，本客户端永远只带【用户令牌】。即便本文件被篡改也无中央 key 可用。
//
// 【与 server.mjs 现有 dev 直连（httpJson→api.fanziai.com）的关系】
//   server.mjs 顶部按 FANZI_RELAY_MODE 选路：
//     · dev  → 现有 httpJson 直连中转站（开发自测，离线联调，本文件不参与）。
//     · prod → 本文件 gwImage / gwVideoSubmit / gwTaskQuery（生产唯一合法路径）。
//   两条路最终都被 server.mjs 收敛成同一套工具返回形状（ok/url/balance/taskId），UI 侧无须区分模式。
//
// 【安全 / 红线（与 confirm_hub_client / canvas_hub_client 同源纪律）】
//   - creditToken 从 env(FANZI_CREDIT_TOKEN) 读，只放进 Authorization 头，**绝不打印、绝不写日志、绝不回灌渲染端**。
//     本文件所有 log 只打端点/状态码/balance，从不打 token（连长度都不打，避免侧信道）。
//   - 失败退款是【网关侧】的事（已由主管核过）：本客户端只如实回传网关结论，**绝不在客户端重复退款 / 重试扣费**。
//   - 永不死等 / fail-secure：网关未配置 / 连不上 / 非预期响应 → 返回结构化 { ok:false, reason }，绝不抛崩大脑。
//   - 401（令牌过期/无效）→ 归一成「登录过期请重新验卡」的人话，业务层据此提示，不崩。
//
// 依赖：只 node:http / node:https（按 gatewayUrl 协议选），零三方依赖（可独立 mock 烟测）。

import http from 'node:http';
import https from 'node:https';

const log = (...a) => process.stderr.write('[fanzi-mcp:gw] ' + a.join(' ') + '\n');

/** prod 网关路由模式判定：FANZI_RELAY_MODE==='prod' 才走网关；缺省/其它值=dev（本地直连，安全缺省）。 */
export function isProdGateway() {
  return (process.env.FANZI_RELAY_MODE || '').trim().toLowerCase() === 'prod';
}

/**
 * 读 prod 网关连接信息（gatewayUrl + creditToken），由主进程经 serve env 注入。
 * 缺任一 → 返回 null（视为未接通；调用方 fail-secure 回人话，绝不出网）。
 * 注意：返回的 token **只用于拼 Authorization 头**，调用方绝不可打印它。
 */
export function gatewayConn() {
  const base = (process.env.FANZI_GATEWAY_URL || '').trim();
  const token = (process.env.FANZI_CREDIT_TOKEN || '').trim();
  if (!base || !token) return null;
  return { base, token };
}

/** 统一的失败返回（结构化、人话、含可选 balance）。绝不抛。 */
function failResult(reason, extra) {
  return { ok: false, reason, ...(extra || {}) };
}

/**
 * 把网关 HTTP 状态码 + 响应体归一成「业务层能用人话弹给用户」的失败结论。
 * 契约（与积分网关对齐）：
 *   401 → 登录令牌过期/无效 → 人话「登录过期，请重新验卡」（业务层据此回激活/验卡，不崩）。
 *   402 / { reason:'积分不足' } → 余额不足（带 balance 让 UI 提示去充值）。
 *   其它非 2xx → 通用「网关返回 N」人话。
 * 失败必退已在网关侧做，本函数只如实回传结论 + balance（若网关给了）。
 */
function normalizeHttpError(status, json, raw) {
  const balance = json && typeof json.balance === 'number' ? json.balance : undefined;
  if (status === 401 || status === 403) {
    return failResult('登录已过期，请重新验卡后再试（未扣费）。', { authExpired: true, balance });
  }
  if (status === 402) {
    return failResult((json && json.reason) || '积分余额不足，请充值后再试。', { insufficient: true, balance });
  }
  const why = (json && (json.reason || json.error || json.message)) || (raw ? String(raw).slice(0, 200) : '');
  return failResult(`生成网关返回 ${status}${why ? '：' + why : ''}（如已扣费，网关会自动退回）。`, { balance });
}

/**
 * 底层：向网关发一次 JSON 请求，带 Bearer creditToken。永不 reject——任何异常路径 resolve 成
 * { ok:false, reason }（fail-secure）。token 绝不进任何 log。
 * @returns {Promise<{ status:number, json:any, raw:string } | { ok:false, reason:string }>}
 */
function gwRequest(method, pathName, body, conn) {
  let target;
  try {
    target = new URL(pathName, conn.base);
  } catch {
    return Promise.resolve(failResult('生成网关地址非法（未出网、未扣费）。'));
  }
  const isHttps = target.protocol === 'https:';
  const mod = isHttps ? https : http;
  const data = body ? JSON.stringify(body) : null;
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    const headers = {
      // ★creditToken 只在这里被使用（拼 Bearer 头），此对象绝不被 log。
      Authorization: 'Bearer ' + conn.token,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (data) headers['Content-Length'] = Buffer.byteLength(data);
    const req = mod.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || (isHttps ? 443 : 80),
        path: target.pathname + target.search,
        method,
        headers,
        timeout: 60000, // 单次请求 60s 上限（与 MCP 客户端超时对齐；视频用短轮询，不在单次里死等）。
      },
      (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(d); } catch { /* 非 JSON：json=null，下面按 raw 兜底 */ }
          // log 只打端点/状态码，绝不打 token/body 明文。
          log(`${method} ${target.pathname} -> ${res.statusCode}`);
          done({ status: res.statusCode || 0, json, raw: d });
        });
      },
    );
    req.on('timeout', () => { req.destroy(); done(failResult('生成网关超时（未确认成功，若已扣费网关会自动退回）。')); });
    req.on('error', (e) => done(failResult(`无法连接生成网关：${e.message}（未出网成功、未扣费）。`)));
    if (data) req.write(data);
    req.end();
  });
}

/**
 * prod·出图：POST {gatewayUrl}/api/gen/image，同步拿结果。
 * 契约：HTTP 200 + { ok:true, url, balance }（成功） / { ok:false, reason, balance }（失败，网关已退积分）。
 *       失败也走 HTTP 200（网关约定），故这里 status 2xx 时直接信 json.ok。
 * @returns {Promise<{ ok:true, url:string, balance?:number } | { ok:false, reason:string, ... }>}
 */
export async function gwImage({ model, prompt, size, ratio, confirmId, sessionId, toolUseId }) {
  const conn = gatewayConn();
  if (!conn) return failResult('生成网关未接通（缺 gatewayUrl 或登录令牌）——请重新验卡或检查登录状态；未出网、未扣费。');
  const body = pruneUndefined({ kind: 'image', model, prompt, size, ratio, confirmId });
  const r = await gwRequest('POST', '/api/gen/image', body, conn, { sessionId, toolUseId });
  if (r.ok === false) return r; // 连接/超时/地址类失败，已是人话
  if (r.status >= 200 && r.status < 300) {
    const j = r.json || {};
    if (j.ok === true && j.url) {
      return { ok: true, url: j.url, balance: typeof j.balance === 'number' ? j.balance : undefined };
    }
    // 网关业务失败（已退积分）：原样回传 reason + balance。
    return failResult(j.reason || j.error || '生成失败（网关已退回积分）。', {
      balance: typeof j.balance === 'number' ? j.balance : undefined,
    });
  }
  return normalizeHttpError(r.status, r.json, r.raw);
}

/**
 * prod·出视频（异步）：POST {gatewayUrl}/api/gen/video → 拿 { taskId }，由调用方轮询 gwTaskQuery。
 * 契约：成功提交 → 2xx { ok:true, taskId, balance? }；失败 → 同 image（402 余额/401 过期/200 业务失败）。
 * @returns {Promise<{ ok:true, taskId:string, balance?:number } | { ok:false, reason:string, ... }>}
 */
export async function gwVideoSubmit({ model, prompt, duration, ratio, imageUrl, confirmId, sessionId, toolUseId }) {
  const conn = gatewayConn();
  if (!conn) return failResult('生成网关未接通（缺 gatewayUrl 或登录令牌）——请重新验卡或检查登录状态；未出网、未扣费。');
  const body = pruneUndefined({ kind: 'video', model, prompt, duration, ratio, image_url: imageUrl, confirmId });
  const r = await gwRequest('POST', '/api/gen/video', body, conn, { sessionId, toolUseId });
  if (r.ok === false) return r;
  if (r.status >= 200 && r.status < 300) {
    const j = r.json || {};
    const taskId = j.taskId || j.task_id;
    if (j.ok !== false && taskId) {
      return { ok: true, taskId, balance: typeof j.balance === 'number' ? j.balance : undefined };
    }
    return failResult(j.reason || j.error || '视频提交失败（网关已退回积分）。', {
      balance: typeof j.balance === 'number' ? j.balance : undefined,
    });
  }
  return normalizeHttpError(r.status, r.json, r.raw);
}

/**
 * prod·出音乐（异步·Suno）：POST {gatewayUrl}/api/gen/music → 拿 { taskId }，由调用方轮询 gwTaskQuery。
 * 契约同 video：成功 2xx { ok:true, taskId, balance? }；失败 402/401/200业务失败。网关内部调 /suno/submit/music + /suno/fetch。
 * @returns {Promise<{ ok:true, taskId:string, balance?:number } | { ok:false, reason:string, ... }>}
 */
export async function gwMusic({ prompt, mv, instrumental, model, confirmId, sessionId, toolUseId }) {
  const conn = gatewayConn();
  if (!conn) return failResult('生成网关未接通（缺 gatewayUrl 或登录令牌）——请重新验卡或检查登录状态；未出网、未扣费。');
  const body = pruneUndefined({ kind: 'music', prompt, mv, instrumental, model, confirmId });
  const r = await gwRequest('POST', '/api/gen/music', body, conn, { sessionId, toolUseId });
  if (r.ok === false) return r;
  if (r.status >= 200 && r.status < 300) {
    const j = r.json || {};
    const taskId = j.taskId || j.task_id;
    if (j.ok !== false && taskId) return { ok: true, taskId, balance: typeof j.balance === 'number' ? j.balance : undefined };
    return failResult(j.reason || j.error || '音乐提交失败（网关已退回积分）。', { balance: typeof j.balance === 'number' ? j.balance : undefined });
  }
  return normalizeHttpError(r.status, r.json, r.raw);
}

/**
 * prod·查视频任务：GET {gatewayUrl}/api/tasks/:taskId → { status, url, reason, balance }。
 * status ∈ pending/running/success/failed。本函数只读、不扣费、不退款（退款是网关侧的事）。
 * @returns {Promise<{ ok:true, status:string, url?:string, balance?:number, reason?:string } | { ok:false, reason:string, ... }>}
 */
export async function gwTaskQuery(taskId) {
  const conn = gatewayConn();
  if (!conn) return failResult('生成网关未接通（缺 gatewayUrl 或登录令牌）；无法查询任务。');
  if (!taskId || typeof taskId !== 'string') return failResult('缺少 taskId，无法查询。');
  // 路径安全：taskId 编码进 path，防注入（即便它来自大脑/网关回执）。
  const r = await gwRequest('GET', '/api/tasks/' + encodeURIComponent(taskId), null, conn);
  if (r.ok === false) return r;
  if (r.status >= 200 && r.status < 300) {
    const j = r.json || {};
    return {
      ok: true,
      status: j.status || 'pending',
      url: j.url || undefined,
      balance: typeof j.balance === 'number' ? j.balance : undefined,
      reason: j.reason || undefined,
    };
  }
  return normalizeHttpError(r.status, r.json, r.raw);
}

/** 视频任务终态判定（与网关 status 词表对齐）。 */
export const GW_VIDEO_SUCCESS = (s) => s === 'success';
export const GW_VIDEO_FAILED = (s) => s === 'failed' || s === 'error';

/** 去掉 undefined 字段，避免把空键发给网关。 */
function pruneUndefined(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null) out[k] = v;
  return out;
}
