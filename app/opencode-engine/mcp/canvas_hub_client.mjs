// canvas_hub_client.mjs —— canvas_* 工具 → 主进程画布 hub 的本机回环链路（零外部依赖，M2c）。
//
// 抽出这层的原因：跨进程链路是最容易出 bug 的部分（鉴权/opId 配对/超时 fail-secure），
// 把它与「工具注册（zod schema）」分开，便于零依赖独立烟测（不需要 zod / MCP SDK 装好）。
//
// 安全/红线：**只 import node:http + node:crypto**，绝不 import https，绝不读 API_KEY，绝不出公网。
//   只连主进程画布 hub（本机回环 127.0.0.1，地址+ticket 由 env 注入）。任何失败都 resolve
//   一个 { ok:false, reason } —— 永不 reject、永不抛，绝不卡死大脑（永不死等纪律）。

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';

/** 本机回环 hub 连接超时（ms）。给足渲染端看门狗(12s) + 余量。 */
const REQUEST_TIMEOUT_MS = 15000;

/** pid 是否还活着(发现文件陈旧判定:进程没了=陈文件,不连旧 ticket)。 */
function isPidAlive(pid) {
  if (typeof pid !== 'number' || pid <= 0) return true; // 没给 pid=不据此判陈
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); } // EPERM=活着但无权限
}

/**
 * 取画布 hub 连接信息。两条来源(满足其一即可):
 *   ① env 注入(内置 opencode 子进程,主进程经 serve env 给 FANZI_CANVAS_HUB_URL/TICKET)——原行为,优先。
 *   ② ★发现文件(外部 Claude/Codex 自配的 MCP server,没 env):读 FANZI_MCP_BRIDGE_FILE 指向的 fanzi-mcp-bridge.json,
 *      取 { url, ticket };pid 已不在=陈文件→不连(连不上也会 fail-secure,但提前判更干净)。
 * 缺省=未接通(返回 null),postToHub 据此优雅回 { ok:false },永不死等。
 */
export function hubConn() {
  const url = process.env.FANZI_CANVAS_HUB_URL || '';
  const ticket = process.env.FANZI_CANVAS_HUB_TICKET || '';
  if (url && ticket) return { url, ticket };
  // ② 发现文件回退(外部 MCP server 用)。
  const file = (process.env.FANZI_MCP_BRIDGE_FILE || '').trim();
  if (!file) return null;
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (j && j.url && j.ticket && isPidAlive(j.pid)) return { url: j.url, ticket: j.ticket };
  } catch { /* 文件不存在/解析失败/读不了 → 未接通 */ }
  return null;
}

/** 生成与回执配对的 opId。 */
export function nextOpId(name) {
  return `op_${name}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

/**
 * 把一条画布意图 POST 给主进程 hub，await 回执（结构化）。只连本机回环 hub，不出公网。
 * @param {string} name 画布动作名（如 'create_node'）
 * @param {object} args 该动作入参
 * @returns {Promise<object>} 渲染端回执（含 ok / nodeId / data / reason 等），永不 reject。
 */
export function postToHub(name, args, timeoutMs = REQUEST_TIMEOUT_MS) {
  const conn = hubConn();
  const opId = nextOpId(name);
  if (!conn) {
    return Promise.resolve({ ok: false, opId, reason: '画布通道未接通（hub 未配置）——请在已打开工程的桌面端用 opencode 引擎运行。' });
  }
  const payload = JSON.stringify({ opId, name, args: args || {} });
  let target;
  try {
    target = new URL('/canvas-op', conn.url);
  } catch {
    return Promise.resolve({ ok: false, opId, reason: '画布 hub 地址非法。' });
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = (obj) => { if (!settled) { settled = true; resolve(obj); } };
    const req = http.request(
      {
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          'x-fanzi-hub-ticket': conn.ticket,
        },
        timeout: timeoutMs,
      },
      (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            try { done(JSON.parse(d)); }
            catch { done({ ok: false, opId, reason: '画布 hub 回执解析失败。' }); }
          } else {
            done({ ok: false, opId, reason: `画布 hub 返回 ${res.statusCode}：${d.slice(0, 160)}` });
          }
        });
      },
    );
    req.on('timeout', () => { req.destroy(); done({ ok: false, opId, reason: '画布写入超时（渲染端未回执）。' }); });
    req.on('error', (e) => done({ ok: false, opId, reason: `画布 hub 连接失败：${e.message}` }));
    req.write(payload);
    req.end();
  });
}
