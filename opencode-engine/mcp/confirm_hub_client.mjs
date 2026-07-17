// confirm_hub_client.mjs —— generate_* 工具 → 主进程「付费确认 hub」的本机回环链路（零外部依赖，M2a）。
//
// 【它是命门闸的 MCP 侧】
//   opencode 大脑自主调 generate_image / generate_video 时，本客户端在「读 key / 打中转站之前」
//   先把一张「付费确认请求」POST 给主进程 hub 的 /confirm 路径，**阻塞 await 用户亲点的结果**。
//   用户点[确认] → 回 { approved:true }；点[取消]/超时/任何异常 → 回 { approved:false }。
//   server.mjs 只有在 approved===true 时才往下走到扣费代码（控制流物理保证，见 server.mjs 防线 1）。
//
// 【为什么和 canvas_hub_client 分文件而复用同一条信道】
//   · 同一个 hub（同一本机回环端点、同一把一次性 ticket），只是 URL path 不同：
//       /canvas-op  画布写入（M2c，不扣费）   ·   /confirm  付费确认（M2a，扣费前的闸）
//   · 不开第二个口子（设计文档 §1.1 选定 C + hub 头注释「一个 hub，不开两个口子」）。
//   · 抽成独立文件便于零依赖独立烟测（不需要 zod / MCP SDK 装好就能验闸逻辑）。
//
// 【安全 / 红线】
//   - **只 import node:http + node:crypto**，绝不 import https，绝不读 API_KEY，绝不出公网。
//     只连主进程 hub（本机回环 127.0.0.1，地址 + ticket 由 env 注入），信道上只流转「确认意图/决定」，
//     绝不流转中转站 key / 登录 token。
//   - **fail-secure 默认拒绝**：hub 未配置 / 连不上 / 回非 2xx / 解析失败 / 超时 / 任何异常
//     → 一律 resolve { approved:false, reason }（永不 reject、永不抛、绝不默认放行）。
//     「不确定」在付费场景永远落到「不扣费」，这是 2.0.81 灾难的根治纪律。
//   - **绝无「记住/不再询问」**：本客户端每次调用都新发一次确认请求、新生成 confirmId 配对键，
//     没有任何本地缓存/旁路能跳过这次确认（Q1 铁律：扣费每次必亲点）。

import http from 'node:http';
import crypto from 'node:crypto';

// 付费确认要等真人看卡片点按钮，给足时间（远长于画布写入的 15s）。
// 超时即 fail-secure 当拒绝——绝不因「用户没及时点」而默认放行扣费。
const CONFIRM_TIMEOUT_MS = 180000; // 3 分钟，与渲染端确认网关看门狗对齐（取两端较短者生效）。

/** 从 env 读确认 hub 连接信息（与画布 hub 同一端点、同一 ticket，由主进程经 serve env 注入）。缺省=未接通。 */
export function confirmHubConn() {
  const url = process.env.FANZI_CANVAS_HUB_URL || '';
  const ticket = process.env.FANZI_CANVAS_HUB_TICKET || '';
  if (!url || !ticket) return null;
  return { url, ticket };
}

/** 生成与回执配对的确认请求 id（命门闸的唯一配对键）。 */
export function nextConfirmId(kind) {
  return `confirm_${kind}_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * 把一张「付费确认请求」POST 给主进程 hub 的 /confirm，阻塞 await 用户亲点结果。只连本机回环 hub，不出公网。
 *
 * @param {object} reqInfo 确认请求信息（绝不含 key/token，只含给用户看的卡片字段）：
 *   - kind:        'image' | 'video'                动作种类
 *   - quadrant:    'charge'                         付费四象限（generate_* 恒为扣费象限，必确认不可记住）
 *   - model:       string                           将用的模型 id
 *   - estCredits?: number                           预估积分（给用户看「要花多少」；缺省 hub/UI 显示「以账单为准」）
 *   - promptSummary?: string                        提示词摘要（截断，给用户看「生成什么」）
 *   - size?:       string                           图片尺寸
 *   - duration?:   number                           视频时长（秒）
 * @returns {Promise<{approved:boolean, confirmId:string, reason?:string, modifiedArgs?:object, userOverrideNote?:string}>}
 *   永不 reject；任何异常路径 approved=false（fail-secure）。
 */
export function requestConfirm(reqInfo) {
  const conn = confirmHubConn();
  const confirmId = nextConfirmId(reqInfo?.kind || 'gen');
  if (!conn) {
    // hub 未接通（如本机直跑 MCP 冒烟，没经桌面端起 serve）：fail-secure 拒绝，绝不放行扣费。
    return Promise.resolve({
      approved: false,
      confirmId,
      reason: '付费确认通道未接通（hub 未配置）——请在已打开工程的桌面端用 opencode 引擎运行；未确认不扣费。',
    });
  }
  const payload = JSON.stringify({
    confirmId,
    kind: reqInfo?.kind || 'gen',
    quadrant: reqInfo?.quadrant || 'charge',
    model: reqInfo?.model || '',
    estCredits: typeof reqInfo?.estCredits === 'number' ? reqInfo.estCredits : undefined,
    promptSummary: typeof reqInfo?.promptSummary === 'string' ? reqInfo.promptSummary.slice(0, 240) : undefined,
    size: reqInfo?.size,
    duration: reqInfo?.duration,
  });
  let target;
  try {
    target = new URL('/confirm', conn.url);
  } catch {
    return Promise.resolve({ approved: false, confirmId, reason: '确认 hub 地址非法；未确认不扣费。' });
  }
  return new Promise((resolve) => {
    let settled = false;
    // 统一出口：任何分支都经 done；非 approved===true 一律塌缩成 approved:false（防 hub 回了畸形 true 之外的值）。
    const done = (obj) => {
      if (settled) return;
      settled = true;
      const approved = obj && obj.approved === true;
      resolve({
        approved,
        confirmId: (obj && obj.confirmId) || confirmId,
        reason: obj && obj.reason,
        modifiedArgs: approved ? (obj && obj.modifiedArgs) : undefined,
        userOverrideNote: approved ? (obj && obj.userOverrideNote) : undefined,
      });
    };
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
        timeout: CONFIRM_TIMEOUT_MS,
      },
      (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            try { done(JSON.parse(d)); }
            catch { done({ approved: false, confirmId, reason: '确认 hub 回执解析失败；未确认不扣费。' }); }
          } else {
            // 含旧 hub 的 501（/confirm 未接）：一律当拒绝，绝不放行。
            done({ approved: false, confirmId, reason: `确认 hub 返回 ${res.statusCode}：${d.slice(0, 160)}；未确认不扣费。` });
          }
        });
      },
    );
    req.on('timeout', () => { req.destroy(); done({ approved: false, confirmId, reason: '付费确认超时（用户未在时限内确认）；未扣费。' }); });
    req.on('error', (e) => done({ approved: false, confirmId, reason: `确认 hub 连接失败：${e.message}；未确认不扣费。` }));
    req.write(payload);
    req.end();
  });
}
