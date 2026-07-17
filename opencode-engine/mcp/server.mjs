#!/usr/bin/env node
// Minimal MCP server: opencode -> FanziAI relay (api.fanziai.com) for image/video generation.
// Transport: stdio. Tools: generate_image, generate_video, query_video_task.
// SECURITY: apiKey is read from settings.json or FANZIAI_API_KEY; it is NEVER printed.
//           All diagnostic logging goes to stderr (stdout is the MCP protocol channel).

import https from 'node:https';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { resolveApiBaseUrl, resolveApiRequestPath } from './api_target.mjs';
// ★M2c·画布写入工具组(canvas_*):与 generate_* 彻底分文件——canvas_* 不出网、不扣费、不读 API_KEY、不 import https,
//   只把「写画布」意图经主进程画布 hub 递给渲染端 store。物理隔离 = 对 2.0.81 自动扣费灾难的结构性免疫。
import { registerCanvasTools } from './canvas_tools.mjs';
// ★Phase2 Batch1·管线控制工具组(pipeline_*):与 canvas_* 同性质(不出网/不扣费/不读 API_KEY/只走画布 hub),
//   桥 m3 现成的 read_project/push_to_pipeline/start_pipeline/pipeline_status/approve_gate,让大脑能驱动整条流水线。
import { registerPipelineTools } from './pipeline_tools.mjs';
// ★自著 skill 工具组(list_skills/create_skill):与 canvas_*/pipeline_* 同性质(不出网/不扣费/不读 API_KEY/只走画布 hub),
//   让大脑能查现有 skill、并在某步缺合适 skill 时新建一个【独立】skill(沙箱:只新增 sk_c_*,绝不覆盖内置/已有)。
import { registerSkillTools } from './skill_tools.mjs';
// ★Phase3·本地媒体探测工具(probe_media)：纯本地 ffprobe 读真实时长/尺寸，不出网、不扣费、不读 key。
//   补「时长从真实素材取」硬契约缺的那只手；与 generate_*/canvas_* 同样物理隔离。
import { registerMediaTools } from './media_tools.mjs';
// ★Phase3·本地剪辑工具(merge_videos)：纯本地 ffmpeg 拼接已生成片段成成片，不出网、不扣费、不读 key。
import { registerEditingTools } from './editing_tools.mjs';
// ★提示词 MCP 第1期:外部 AI 读/改当前项目提示词的 fanzi_* 工具组。与 canvas_*/pipeline_* 同走画布 hub,不出网/不扣费/不读 API_KEY;skill 只读。
import { registerPromptTools } from './prompt_tools.mjs';
// ★进度心跳(治 opencode 60s 工具超时 -32001):抽到 progress_heartbeat.mjs 复用——本文件 generate_*/edit_image 与 prompt_tools 写类共用。
import { withHeartbeat } from './progress_heartbeat.mjs';
// ★M2a·付费确认通道客户端（命门闸的 MCP 侧）。generate_* 在「读 key / 打中转站之前」先经它 await 用户亲点。
//   只 import node:http+node:crypto、连本机回环 hub、fail-secure 默认拒绝；详见 confirm_hub_client.mjs 头注释。
import { requestConfirm } from './confirm_hub_client.mjs';
// ★M2d·prod 积分网关客户端。generate_* 在「付费确认已通过」之后按模式选路：
//   prod → 打网关（带用户登录令牌 Bearer，中央 key 只在网关后端，本进程永不持有中转站 key）；
//   dev  → 保留下面 httpJson 直连中转站（离线联调）。详见 gateway_client.mjs 头注释。
import { isProdGateway, gwImage, gwVideoSubmit, gwMusic, gwTaskQuery, GW_VIDEO_SUCCESS, GW_VIDEO_FAILED } from './gateway_client.mjs';

// ---- config -----------------------------------------------------------------
const API_BASE_URL = resolveApiBaseUrl();
const DEFAULT_IMAGE_MODEL = 'gemini-2.5-flash-image'; // cheapest (0.24 pt) AND fast (~18s, fits MCP timeout)
const DEFAULT_IMAGE_SIZE = '1024x1024';
const DEFAULT_VIDEO_MODEL = 'seedance_2_fast_480p';    // cheapest video, 0.55 pt/sec
const DEFAULT_VIDEO_DURATION = 4;                       // shortest

function loadApiKey() {
  if (process.env.FANZIAI_API_KEY) return process.env.FANZIAI_API_KEY;
  const p = (process.env.APPDATA || '') + '/fanzi-canvas/settings.json';
  const s = JSON.parse(readFileSync(p, 'utf8'));
  const k = s?.providers?.fanziai?.apiKey;
  if (!k) throw new Error('FanziAI apiKey not found in settings.json and FANZIAI_API_KEY unset');
  return k;
}
const log = (...a) => process.stderr.write('[fanzi-mcp] ' + a.join(' ') + '\n');

// ★M2a·命门闸结构保证：API_KEY 改为【惰性】读取——只有真要打中转站的 httpJson() 才会 loadApiKey()。
//   这样「付费确认未通过」时，loadApiKey 根本不会被触发（用户取消 → 连 key 都不读、更不出网/扣费）。
//   配合 generate_* handler 顶部的 requestConfirm 拦截闸，形成「确认未过 = 零 loadApiKey、零 fetch 中转站」的可断言事实。
let _apiKey = null;
function getApiKey() {
  if (_apiKey == null) {
    _apiKey = loadApiKey();
    log('apiKey loaded (length=' + _apiKey.length + ', not printed)');
  }
  return _apiKey;
}
// ★M2d·路由模式（env 注入，工具调用方/LLM 不可改）：prod=打积分网关（生产唯一合法），dev=直连中转站（开发自测）。
//   缺省 dev——本地自测安全。模式只决定「确认通过后往哪出网」，绝不绕过上面的付费确认闸。
const RELAY_MODE = isProdGateway() ? 'prod' : 'dev';
log('started; RELAY_MODE=' + RELAY_MODE + (RELAY_MODE === 'prod'
  ? ' (生成走积分网关，带用户登录令牌；本进程不持有中转站 key)'
  : ' (dev 直连中转站，离线联调)') + '；apiKey 仅 dev 模式、确认通过后惰性读取');

// ---- http helpers -----------------------------------------------------------
function httpJson(method, path, body, { timeoutMs = 30000 } = {}) {
  // ★软失败契约（治"网络一抖就抛裸异常→啊机当失败重试→重复扣费"）：网络错/超时不再 reject，
  //   一律 resolve 成 { status:0, json:null, raw:'', networkError:true, reason }。成功路径字段 {status,json,raw} 一字不变。
  //   调用方据 res.networkError 判网络错、给"别重提"的保命返回（见各 generate_* dev 分支）。
  //   getApiKey() 仍在执行器同步首行调用——缺 key 仍抛（=配置错误，与本网络 bug 无关，保留）。
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const headers = { Authorization: 'Bearer ' + getApiKey(), 'Content-Type': 'application/json' };
    if (data) headers['Content-Length'] = Buffer.byteLength(data);
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } }; // 防 timeout+error 二次 resolve
    const requestPath = resolveApiRequestPath(API_BASE_URL, path);
    const transport = API_BASE_URL.protocol === 'http:' ? http : https;
    const r = transport.request({
      protocol: API_BASE_URL.protocol,
      hostname: API_BASE_URL.hostname,
      port: API_BASE_URL.port || undefined,
      path: requestPath,
      method,
      headers,
    }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(d); } catch {}
        done({ status: res.statusCode, json, raw: d });
      });
    });
    r.setTimeout(timeoutMs, () => { r.destroy(new Error('socket timeout ' + timeoutMs + 'ms')); }); // 显式空闲超时,慢响应不永久挂死
    r.on('error', (e) => done({ status: 0, json: null, raw: '', networkError: true, reason: (e && e.message) || 'network error' }));
    if (data) r.write(data);
    r.end();
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ★ 进度心跳已抽到 progress_heartbeat.mjs(startProgressHeartbeat / withHeartbeat),本文件与 prompt_tools 共用同一份逻辑。

function pickUrl(j) {
  if (!j) return null;
  if (j.url) return j.url;
  if (j.metadata?.url) return j.metadata.url;          // video tasks return url under metadata
  if (Array.isArray(j.data) && j.data[0]?.url) return j.data[0].url;
  if (j.output?.url) return j.output.url;
  return null;
}
const VIDEO_DONE = (s) => s === 'success' || s === 'succeeded' || s === 'completed';

// ---- MCP server -------------------------------------------------------------
const server = new McpServer({ name: 'fanzi-mcp', version: '0.1.0' });

server.registerTool(
  'generate_image',
  {
    title: 'Generate image via FanziAI',
    description: 'Generate one image from a text prompt through the FanziAI relay. Returns the image URL. Uses the cheapest model/size by default.',
    inputSchema: {
      prompt: z.string().describe('Text prompt describing the image'),
      model: z.string().optional().describe('Image model id (default: cheapest standard model)'),
      size: z.string().optional().describe('Image size like 1024x1024'),
    },
  },
  withHeartbeat('生成图片', async ({ prompt, model, size }) => {
    // ═══════════════════════════════════════════════════════════════════════════════════
    // ★M2a·命门闸（Q1 扣费象限，必确认、不可记住）：在 loadApiKey / 打中转站【之前】，
    //   先跨进程把付费确认卡推给用户、阻塞等亲点。approved=false / 超时 / 异常 → 直接返回未扣费，
    //   **绝不继续到下面任何 httpJson（出网+扣费）代码**。fail-secure：默认拒绝。
    // ═══════════════════════════════════════════════════════════════════════════════════
    const chosenModel = model || DEFAULT_IMAGE_MODEL;
    const chosenSize = size || DEFAULT_IMAGE_SIZE;
    const confirm = await requestConfirm({
      kind: 'image',
      quadrant: 'charge',
      model: chosenModel,
      size: chosenSize,
      promptSummary: prompt,
      // ★M2d·TODO 接定价表后在此传 estCredits（预估积分，单位=积分非¥）→ 确认卡显示"预估约 N 积分"。
      //   当前不传 → 卡面常驻"△ 此操作将扣费｜暂无预估，实际以账单为准"（已明确告知付费，不漏价；见 ConfirmGateCard.toAction）。
    });
    if (confirm.approved !== true) {
      log('generate_image BLOCKED by confirm gate (approved=' + confirm.approved + '); no key read, no network, no charge');
      return { content: [{ type: 'text', text: JSON.stringify({ ok: false, charged: false, confirmed: false, reason: confirm.reason || '用户取消，未扣费。' }, null, 2) }] };
    }
    // 用户改参优先（确认卡上把模型/尺寸改过 → 按改后的来；confirmId 也按改后价签发，付费网关二次核对）。
    const ma = confirm.modifiedArgs || {};
    // ↓↓↓ 只有走到这里（confirm.approved===true）才有任何「出网 / 扣费」代码 ↓↓↓
    const finalModel = ma.model || chosenModel;
    const finalSize = ma.size || chosenSize;
    log('generate_image (CONFIRMED ' + confirm.confirmId + ') mode=' + RELAY_MODE + ' model=' + finalModel + ' size=' + finalSize);
    const t0 = Date.now();
    let out;
    if (RELAY_MODE === 'prod') {
      // ── prod：打积分网关（同步出图）。网关侧验令牌/算价/冻结/调中转站/消费或退款。本进程不持中转站 key。 ──
      //   失败也 HTTP 200 + ok:false（网关已退积分）；401→人话登录过期；余额不足→人话去充值。客户端不重复退款。
      const g = await gwImage({ model: finalModel, prompt, size: finalSize, confirmId: confirm.confirmId });
      out = g.ok
        ? { ok: true, kind: 'image', charged: true, confirmed: true, model: finalModel, size: finalSize, url: g.url, balance: g.balance, elapsed_ms: Date.now() - t0 }
        : { ok: false, kind: 'image', charged: false, confirmed: true, model: finalModel, size: finalSize, reason: g.reason, auth_expired: g.authExpired, insufficient: g.insufficient, balance: g.balance, elapsed_ms: Date.now() - t0 };
      log('generate_image[prod] -> ok=' + g.ok + ' url=' + (g.ok ? 'yes' : 'NONE') + (typeof g.balance === 'number' ? ' balance=' + g.balance : ''));
    } else {
      // ── dev：直连中转站（M1 现状，离线联调）。loadApiKey 在 httpJson 内惰性触发（确认通过才读 key）。 ──
      const body = { model: finalModel, prompt, n: 1, size: finalSize };
      const res = await httpJson('POST', '/v1/images/generations', body);
      let url = null;
      if (res.networkError) {
        // 网络错不谎报 charged:true（账面要准）；图片同步、可安全让用户重试。
        out = { ok: false, kind: 'image', charged: false, charge_uncertain: true, confirmed: true, model: finalModel, size: finalSize, status_code: 0, url: null, reason: '提交时网络中断，可能未提交成功：' + res.reason, elapsed_ms: Date.now() - t0 };
      } else {
        url = pickUrl(res.json);
        out = { ok: !!url, kind: 'image', charged: true, confirmed: true, model: finalModel, size: finalSize, status_code: res.status, url, elapsed_ms: Date.now() - t0 };
        if (!url) out.reason = (res.json && (res.json.error?.message || res.json.message)) || res.raw.slice(0, 300);
      }
      log('generate_image[dev] -> status=' + res.status + ' url=' + (url ? 'yes' : 'NONE'));
    }
    if (confirm.userOverrideNote) out.user_override_note = '[User Override] ' + confirm.userOverrideNote; // 防大脑用原参重试
    return { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] };
  })
);

server.registerTool(
  'query_video_task',
  {
    title: 'Query a FanziAI video task',
    description: 'Poll a previously submitted video task once and return its current status/url.',
    inputSchema: { task_id: z.string().describe('The task_id returned by generate_video') },
  },
  async ({ task_id }) => {
    // 纯读：查任务状态/url，不扣费、不退款（视频确认只在提交时一次）。按模式选路。
    let out;
    if (RELAY_MODE === 'prod') {
      const q = await gwTaskQuery(task_id);
      out = q.ok
        ? { kind: 'video', task_id, status: q.status, done: GW_VIDEO_SUCCESS(q.status), failed: GW_VIDEO_FAILED(q.status), url: q.url, balance: q.balance, reason: q.reason }
        : { kind: 'video', task_id, ok: false, reason: q.reason, auth_expired: q.authExpired, balance: q.balance };
    } else {
      const res = await httpJson('GET', '/v1/videos/' + task_id);
      if (res.networkError) {
        out = { kind: 'video', task_id, ok: false, networkError: true, status: 'unknown', done: false, url: null, reason: '查询通道暂时连不上≠生成失败，稍后重试：' + res.reason };
      } else {
        const j = res.json || {};
        out = { kind: 'video', task_id, status: j.status, progress: j.progress, done: VIDEO_DONE(j.status), url: pickUrl(j), status_code: res.status };
        if (j.error) out.reason = j.error.message || j.error;
      }
    }
    return { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] };
  }
);

server.registerTool(
  'generate_video',
  {
    title: 'Generate short video via FanziAI',
    description: 'Submit a text-to-video job through the FanziAI relay and poll until done. Returns the video URL. Uses the cheapest model and shortest duration by default. Billed per second.',
    inputSchema: {
      prompt: z.string().describe('Text prompt describing the video'),
      model: z.string().optional().describe('视频模型 id（默认 seedance_2_fast_480p 最便宜；数字人/对口型用 omnihuman_1_5；唱演用 kling_3_audio/seedance_1_5_pro_audio）'),
      duration: z.number().optional().describe('时长（秒，默认最短）'),
      ratio: z.string().optional().describe('画面比例，如 16:9 / 9:16 / 1:1'),
      first_image: z.string().optional().describe('图生视频/首帧的参考图 URL（传了即 i2v）'),
      last_image: z.string().optional().describe('尾帧参考图 URL（与 first_image 配对=首尾帧过渡）'),
      reference_images: z.array(z.string()).optional().describe('多参考图 URL 列表（角色/场景锁定，对应 @图片1/@图片2…）'),
      reference_audios: z.array(z.string()).optional().describe('参考音频 URL 列表（喂给 omnihuman 数字人/唱演模型做对口型，对应 @音频1…）'),
    },
  },
  withHeartbeat('生成视频', async ({ prompt, model, duration, ratio, first_image, last_image, reference_images, reference_audios }) => {
    // ═══════════════════════════════════════════════════════════════════════════════════
    // ★M2a·命门闸（Q1 扣费象限，必确认、不可记住）：视频按秒计费、单价更高，更要先确认。
    //   在 loadApiKey / 打中转站【之前】阻塞等用户亲点；approved=false / 超时 / 异常 → 直接返回未扣费，
    //   **绝不继续到下面提交+轮询的任何 httpJson（出网+扣费）代码**。fail-secure：默认拒绝。
    //   视频只在「提交」这段确认一次（一次扣费=一次确认）；后续 query_video_task 是纯读、不再确认。
    // ═══════════════════════════════════════════════════════════════════════════════════
    const chosenModel = model || DEFAULT_VIDEO_MODEL;
    const chosenDuration = duration || DEFAULT_VIDEO_DURATION;
    const confirm = await requestConfirm({
      kind: 'video',
      quadrant: 'charge',
      model: chosenModel,
      duration: chosenDuration,
      promptSummary: prompt,
      // ★M2d·TODO 接定价表后在此传 estCredits（视频按秒×单价的预估积分）→ 确认卡显示"预估约 N 积分"。
      //   当前不传 → 卡面常驻"△ 此操作将扣费｜暂无预估，实际以账单为准"（已明确告知付费，不漏价；见 ConfirmGateCard.toAction）。
    });
    if (confirm.approved !== true) {
      log('generate_video BLOCKED by confirm gate (approved=' + confirm.approved + '); no key read, no network, no charge');
      return { content: [{ type: 'text', text: JSON.stringify({ ok: false, charged: false, confirmed: false, submitted: false, reason: confirm.reason || '用户取消，未扣费。' }, null, 2) }] };
    }
    const ma = confirm.modifiedArgs || {};
    // ↓↓↓ 只有走到这里（confirm.approved===true）才有任何「出网 / 扣费」代码 ↓↓↓
    const finalModel = ma.model || chosenModel;
    const finalDuration = ma.duration || chosenDuration;
    log('generate_video (CONFIRMED ' + confirm.confirmId + ') mode=' + RELAY_MODE + ' model=' + finalModel + ' duration=' + finalDuration);
    const note = confirm.userOverrideNote ? '[User Override] ' + confirm.userOverrideNote : undefined;

    if (RELAY_MODE === 'prod') {
      // ── prod：提交给积分网关（异步），拿 taskId 后短轮询 /api/tasks/:id；超 40s 没出片就回 taskId 让大脑自查。 ──
      //   网关侧：验令牌/算价/冻结/调中转站/成功消费或失败退款。本进程不持中转站 key、不重复退款。
      // prod：单参考图走现有 gwVideoSubmit.imageUrl；多参考图/参考音频/尾帧需网关 B5 扩展（见 CODEX工单），未扩前 prod 只透传 first_image。
      const g = await gwVideoSubmit({ model: finalModel, prompt, duration: finalDuration, ratio, imageUrl: first_image, confirmId: confirm.confirmId });
      if (!g.ok) {
        log('generate_video[prod] submit failed: ' + g.reason);
        return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', ok: false, submitted: false, charged: false, reason: g.reason, auth_expired: g.authExpired, insufficient: g.insufficient, balance: g.balance, user_override_note: note }, null, 2) }] };
      }
      const taskId = g.taskId;
      log('generate_video[prod] submitted task=' + taskId + '; short-polling /api/tasks...');
      let lastStatus = 'pending', lastBalance = g.balance;
      for (let i = 0; i < 8; i++) {
        await sleep(5000);
        const q = await gwTaskQuery(taskId);
        if (!q.ok) { // 查询失败（如令牌过期）：回 taskId 让大脑/UI 之后再查，不崩、不当作生成失败。
          return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', ok: true, submitted: true, charged: true, task_id: taskId, status: 'rendering', url: null, query_error: q.reason, auth_expired: q.authExpired, do_not_resubmit: true, note: '✓ 视频已成功提交、在渲染中（查询暂时失败≠生成失败）。已扣费一次——【绝不要再调用 generate_video】。过一会再调 query_video_task("' + taskId + '") 拿 url。', user_override_note: note }, null, 2) }] };
        }
        lastStatus = q.status; if (typeof q.balance === 'number') lastBalance = q.balance;
        if (GW_VIDEO_SUCCESS(q.status) || q.url) {
          log('generate_video[prod] task=' + taskId + ' DONE');
          return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', ok: true, submitted: true, charged: true, task_id: taskId, model: finalModel, duration: finalDuration, status: q.status, url: q.url, balance: lastBalance, user_override_note: note }, null, 2) }] };
        }
        if (GW_VIDEO_FAILED(q.status)) {
          log('generate_video[prod] task=' + taskId + ' FAILED: ' + (q.reason || ''));
          return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', ok: false, submitted: true, charged: false, task_id: taskId, status: 'failed', reason: q.reason || '生成失败', balance: lastBalance, note: '失败已由网关自动退回积分。', user_override_note: note }, null, 2) }] };
        }
      }
      log('generate_video[prod] task=' + taskId + ' still running; returning task_id');
      return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', ok: true, submitted: true, charged: true, task_id: taskId, model: finalModel, duration: finalDuration, status: 'rendering', url: null, balance: lastBalance, do_not_resubmit: true, note: '✓ 视频已成功提交、正在渲染中（这【不是失败、不是超时】）。已扣费一次——【绝对不要再调用 generate_video】（会重复扣费），也不要改去生成图片替代。请改调 query_video_task("' + taskId + '") 轮询，约每 20-30 秒一次，2-3 分钟出片拿 url。', user_override_note: note }, null, 2) }] };
    }

    // ── dev：直连中转站（M1 现状，离线联调）。 ──
    //   参考入参按上游（seedance/geeknow）字段名 + 别名一起带，让中转站按 vendor 翻译（首尾帧/多参考图/参考音频）。
    const body = { model: finalModel, prompt, duration: finalDuration };
    if (ratio) { body.aspect_ratio = ratio; body.ratio = ratio; }
    if (first_image) { body.first_image = first_image; body.first_frame_url = first_image; }
    if (last_image) { body.last_image = last_image; body.last_frame_url = last_image; }
    if (Array.isArray(reference_images) && reference_images.length) { body.reference_images = reference_images; body.reference_image_urls = reference_images; }
    if (Array.isArray(reference_audios) && reference_audios.length) { body.reference_audios = reference_audios; if (reference_audios[0]) body.audio_url = reference_audios[0]; body.generate_audio = true; }
    const sub = await httpJson('POST', '/v1/videos', body);
    if (sub.networkError) {
      // ★提交时网络中断：任务很可能已在中转站成功创建并扣费，客户端只是没收到结果。fail-safe 假定已提交、禁止重提（绝不重复扣费 > 绝不漏生成）。
      log('generate_video[dev] submit network error: ' + sub.reason);
      return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', ok: false, submitted: true, charge_uncertain: true, do_not_resubmit: true,
        reason: '提交请求超时/断连：' + sub.reason,
        note: '△ 提交视频时网络中断，但任务【很可能已在中转站成功提交并在渲染】，可能已扣费一次。【绝对不要再调用 generate_video】（会重复扣费）。请稍后调 query_video_task 核对，或让用户去中转站后台查最近任务。',
        user_override_note: note }, null, 2) }] };
    }
    const sj = sub.json || {};
    const taskId = sj.task_id || sj.id;
    if (!taskId) {
      const err = (sj.error?.message || sj.message) || sub.raw.slice(0, 300);
      log('generate_video[dev] submit failed: ' + err);
      return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', submitted: false, status_code: sub.status, reason: err, user_override_note: note }, null, 2) }] };
    }
    // Short bounded poll (videos take 2-3 min, longer than the MCP client timeout).
    log('generate_video[dev] submitted task=' + taskId + '; short-polling...');
    let last = {};
    let gotCleanStatus = false; // 8 轮里是否拿到过一次「非网络错」的干净状态——全程抖动时别用乐观 rendering 文案掩盖可能的真失败
    for (let i = 0; i < 8; i++) {
      await sleep(5000);
      const res = await httpJson('GET', '/v1/videos/' + taskId);
      if (res.networkError) { log('generate_video[dev] poll ' + i + ' net err, continue: ' + res.reason); continue; } // 一次查询失败≠生成失败，跳过本轮继续
      gotCleanStatus = true;
      const j = res.json || {};
      last = j;
      const url = pickUrl(j);
      if (VIDEO_DONE(j.status) || url) {
        log('generate_video[dev] task=' + taskId + ' DONE');
        return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', submitted: true, task_id: taskId, model: finalModel, duration: finalDuration, status: j.status, url, user_override_note: note }, null, 2) }] };
      }
      if (j.status === 'failed' || j.status === 'error') {
        const err = j.error?.message || 'failed';
        log('generate_video[dev] task=' + taskId + ' FAILED: ' + err);
        return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', submitted: true, task_id: taskId, status: 'failed', reason: err, note: 'failed jobs are auto-refunded by the relay', user_override_note: note }, null, 2) }] };
      }
    }
    if (!gotCleanStatus) {
      // ★全程轮询都网络错：任务已提交已扣费（taskId 在手），但查询通道连不上——不能用乐观 rendering 掩盖可能的真失败，明确导向续查。
      log('generate_video[dev] task=' + taskId + ' polling unreachable (all net err); returning task_id');
      return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', ok: true, submitted: true, charged: true, task_id: taskId, model: finalModel, duration: finalDuration, status: 'unknown_polling_unreachable', url: null, do_not_resubmit: true, note: '✓ 视频已成功提交、已扣费一次，但轮询通道暂时连不上（这【不是失败、不是超时】，绝不要重调 generate_video，会重复扣费）。请改调 query_video_task("' + taskId + '") 续查到 url 或失败。', user_override_note: note }, null, 2) }] };
    }
    log('generate_video[dev] task=' + taskId + ' still running; returning task_id for query_video_task');
    return { content: [{ type: 'text', text: JSON.stringify({ kind: 'video', ok: true, submitted: true, charged: true, task_id: taskId, model: finalModel, duration: finalDuration, status: 'rendering', progress: last.progress, url: null, do_not_resubmit: true, note: '✓ 视频已成功提交、正在渲染中（progress 进行中=正常，这【不是失败、不是超时】）。已经扣过一次费了——【绝对不要再调用 generate_video】（会重复扣费）。请改调 query_video_task("' + taskId + '") 轮询，约每 20-30 秒一次，2-3 分钟出片拿 url。也不要改去生成图片替代。', user_override_note: note }, null, 2) }] };
  })
);

// ★M2c·注册画布写入工具组(canvas_*)。它们走主进程画布 hub(本机回环)落渲染端 store,绝不出网/扣费/读 key。
//   hub 地址+一次性 ticket 由主进程经 serve env 注入(FANZI_CANVAS_HUB_URL / FANZI_CANVAS_HUB_TICKET);
//   未注入(如本机直跑 MCP 冒烟)时,canvas_* 会优雅回 { ok:false, reason }——不抛、不卡大脑。
// ★Phase3·改图工具 edit_image：拿源图 URL + 文字指令 → 改后新图（模型 flux_kontext_pro，中转站 /v1/images/edits）。
//   付费象限：必经 requestConfirm 确认闸（与 generate_image 同轨）；prod 网关路由(gwEdit)待 Codex 工单，当前 dev 直连可用。
server.registerTool(
  'edit_image',
  {
    title: 'Edit / inpaint an image via FanziAI',
    description:
      '改图/局部重绘：拿一张已有图片(公网 URL) + 文字指令，生成改后的新图。默认模型 flux_kontext_pro（图像编辑）。' +
      '适合"只改某处/换颜色/加减元素/局部重绘"——比"带参考图整图重出 generate_image"更能精准保留原图其它部分。返回改后图片 URL。付费，先经确认卡。',
    inputSchema: {
      image: z.string().describe('要改的源图片公网 URL'),
      prompt: z.string().describe('改图指令，如"把背景换成夜晚星空"、"只把衣服改成红色"'),
      model: z.string().optional().describe('编辑模型（默认 flux_kontext_pro）'),
      size: z.string().optional().describe('输出尺寸（可选）'),
    },
  },
  withHeartbeat('改图', async ({ image, prompt, model, size }) => {
    if (!image || !prompt) return { content: [{ type: 'text', text: JSON.stringify({ ok: false, reason: 'edit_image 需要 image(源图 URL) + prompt(改图指令)。' }, null, 2) }] };
    const chosenModel = model || 'flux_kontext_pro';
    const confirm = await requestConfirm({ kind: 'image', quadrant: 'charge', model: chosenModel, promptSummary: '改图：' + prompt });
    if (confirm.approved !== true) {
      log('edit_image BLOCKED by confirm gate (approved=' + confirm.approved + '); no charge');
      return { content: [{ type: 'text', text: JSON.stringify({ ok: false, charged: false, confirmed: false, reason: confirm.reason || '用户取消，未扣费。' }, null, 2) }] };
    }
    const ma = confirm.modifiedArgs || {};
    const finalModel = ma.model || chosenModel;
    if (RELAY_MODE === 'prod') {
      // prod 改图网关路由(gwEdit)待 Codex 工单——如实回未接，绝不假装成功/乱扣费。
      log('edit_image: prod gwEdit route not wired yet');
      return { content: [{ type: 'text', text: JSON.stringify({ ok: false, charged: false, confirmed: true, model: finalModel, reason: '改图的积分网关路由(gwEdit)尚未接通（待 Codex 工单）；dev 模式直连可用。' }, null, 2) }] };
    }
    // dev：直连中转站 /v1/images/generations（flux_kontext 经 cooltv 走"normal relay"，image 字段=源图公网URL当参考图，由上游下载）。
    const body = { model: finalModel, prompt, image, n: 1, response_format: 'url' };
    const finalSize = ma.size || size;
    if (finalSize) body.size = finalSize;
    const t0 = Date.now();
    const res = await httpJson('POST', '/v1/images/generations', body);
    if (res.networkError) {
      // 网络错不谎报 charged:true；改图同步、可安全让用户重试。
      log('edit_image[dev] network error: ' + res.reason);
      const out2 = { ok: false, kind: 'image_edit', charged: false, charge_uncertain: true, confirmed: true, model: finalModel, status_code: 0, reason: '改图提交时网络中断，可能未成功：' + res.reason, elapsed_ms: Date.now() - t0 };
      if (confirm.userOverrideNote) out2.user_override_note = '[User Override] ' + confirm.userOverrideNote;
      return { content: [{ type: 'text', text: JSON.stringify(out2, null, 2) }] };
    }
    const url = pickUrl(res.json);
    const out = url
      ? { ok: true, kind: 'image_edit', charged: true, confirmed: true, model: finalModel, url, elapsed_ms: Date.now() - t0 }
      : { ok: false, kind: 'image_edit', charged: false, confirmed: true, model: finalModel, status_code: res.status, reason: (res.json && (res.json.error?.message || res.json.message)) || res.error || (res.raw || '').slice(0, 300) || ('HTTP ' + res.status), elapsed_ms: Date.now() - t0 };
    log('edit_image[dev] model=' + finalModel + ' -> ' + (url ? 'ok' : 'NONE: ' + out.reason));
    if (confirm.userOverrideNote) out.user_override_note = '[User Override] ' + confirm.userOverrideNote;
    return { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] };
  }),
);

// ★Phase3·看图工具 read_media：用视觉模型描述一张图（参考图真实画面/颜色/构图、首帧自检、锁脸核对）。
//   性质=感知/理解，不是生成——**不走付费确认闸**（看图弹确认卡会毁体验），是廉价 LLM 调用。
//   dev 直连中转站 /v1/chat/completions；prod 的视觉网关路由待接，先如实回未接。
server.registerTool(
  'read_media',
  {
    title: 'Read / describe an image (vision)',
    description:
      '看图：给一张图片公网 URL（+ 想重点了解什么），用视觉模型返回文字描述。' +
      '用于看参考图的真实画面/主色/构图/光线、视频首帧自检、锁脸核对角色五官等——**只读理解，不生成、不改图、不扣生成费**。' +
      '拿真实属性优先用它，别凭文件名臆测画面。',
    inputSchema: {
      image: z.string().describe('要看的图片公网 URL'),
      focus: z.string().optional().describe('想重点了解什么，如"主体人物的五官特征"/"主色调与光线方向"/"首帧有没有画坏/多手指"；不填=整体客观描述'),
      model: z.string().optional().describe('视觉模型（默认 gemini-3.5-flash-c）'),
    },
  },
  async ({ image, focus, model }) => {
    if (!image || typeof image !== 'string') return { content: [{ type: 'text', text: JSON.stringify({ ok: false, reason: 'read_media 需要 image（要看的图片 URL）。' }, null, 2) }] };
    const chosenModel = model || 'gemini-3.5-flash-c';
    const q = focus
      ? `请仔细看这张图，针对这一点客观回答（简洁中文）：${focus}`
      : '请客观描述这张图：画面内容、主体、主色调、构图/景别、光线。简洁中文，别脑补不存在的东西。';
    const body = {
      model: chosenModel,
      messages: [{ role: 'user', content: [{ type: 'text', text: q }, { type: 'image_url', image_url: { url: image } }] }],
      max_tokens: 800,
    };
    if (RELAY_MODE === 'prod') {
      log('read_media: prod vision route not wired yet');
      return { content: [{ type: 'text', text: JSON.stringify({ ok: false, reason: '看图的视觉网关路由尚未接通（待工单）；dev 模式直连可用。' }, null, 2) }] };
    }
    const t0 = Date.now();
    const res = await httpJson('POST', '/v1/chat/completions', body);
    let text = res.json?.choices?.[0]?.message?.content;
    if (Array.isArray(text)) text = text.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('');
    if (typeof text === 'string' && text.trim()) {
      log('read_media ok: model=' + chosenModel + ' len=' + text.length);
      return { content: [{ type: 'text', text: JSON.stringify({ ok: true, model: chosenModel, description: text.trim(), elapsed_ms: Date.now() - t0 }, null, 2) }] };
    }
    const reason = (res.json && (res.json.error?.message || res.json.message)) || (res.raw || '').slice(0, 300) || ('HTTP ' + res.status);
    log('read_media FAIL: ' + reason);
    return { content: [{ type: 'text', text: JSON.stringify({ ok: false, model: chosenModel, status_code: res.status, reason }, null, 2) }] };
  },
);

// ★Phase3·音乐生成 generate_music（Suno，异步）：给风格/情绪描述出一段音乐 URL。付费·确认闸。
//   dev 直连中转站 /suno/submit/music + /suno/fetch（model=suno_music, mv=suno-v5）；prod 走积分网关 gwMusic + gwTaskQuery。
server.registerTool(
  'generate_music',
  {
    title: 'Generate music / BGM via FanziAI (Suno)',
    description:
      '生成音乐/BGM(Suno)：给风格/情绪/乐器/BPM 描述，出一段音乐 URL。instrumental=true 纯器乐(无人声，默认)、false 可带词。' +
      '异步：提交后约 2–3 分钟出片；本工具短轮询，没等到会返回 task_id，用 query_music_task 再查。付费，先经确认卡。',
    inputSchema: {
      prompt: z.string().describe('音乐风格/情绪/乐器/节奏描述，**务必简短（≤200 字，越精炼越好）**，如"轻快电子BGM, 125BPM, 振奋"；带词则写主题/歌词意图。超长会被截断（上游 Suno 有长度上限）。'),
      instrumental: z.boolean().optional().describe('纯器乐(true，无人声，默认)/可带词(false)'),
      model: z.string().optional().describe('音乐模型（默 suno_music）'),
      mv: z.string().optional().describe('Suno 版本（默 suno-v5；旧版上游已不支持）'),
    },
  },
  withHeartbeat('生成音乐', async ({ prompt, instrumental, model, mv }) => {
    if (!prompt || typeof prompt !== 'string') return { content: [{ type: 'text', text: JSON.stringify({ ok: false, reason: 'generate_music 需要 prompt（音乐风格/情绪描述）。' }, null, 2) }] };
    const chosenModel = model || 'suno_music';
    const confirm = await requestConfirm({ kind: 'music', quadrant: 'charge', model: chosenModel, promptSummary: '音乐：' + prompt });
    if (confirm.approved !== true) {
      log('generate_music BLOCKED by confirm gate (approved=' + confirm.approved + ')');
      return { content: [{ type: 'text', text: JSON.stringify({ ok: false, charged: false, confirmed: false, reason: confirm.reason || '用户取消，未扣费。' }, null, 2) }] };
    }
    const ma = confirm.modifiedArgs || {};
    const finalModel = ma.model || chosenModel;
    const finalMv = ma.mv || mv || 'suno-v5';
    const makeInstrumental = instrumental !== false; // 默纯器乐
    const note = confirm.userOverrideNote ? '[User Override] ' + confirm.userOverrideNote : undefined;
    // Suno 提示词有长度上限（上游/relay 校验，超长→400「提示词长度不能超」会白触发一次请求）。
    // 防御性截断到安全长度(≤200)，保留前半(风格/情绪/乐器关键词通常在前)。啊机本应写简短描述，这里再兜一道。
    const safePrompt = prompt.length > 200 ? prompt.slice(0, 200) : prompt;

    if (RELAY_MODE === 'prod') {
      const g = await gwMusic({ prompt: safePrompt, mv: finalMv, instrumental: makeInstrumental, model: finalModel, confirmId: confirm.confirmId });
      if (!g.ok) return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', ok: false, submitted: false, charged: false, reason: g.reason, auth_expired: g.authExpired, insufficient: g.insufficient, balance: g.balance, user_override_note: note }, null, 2) }] };
      const taskId = g.taskId; let lastBalance = g.balance;
      for (let i = 0; i < 10; i++) {
        await sleep(10000);
        const q = await gwTaskQuery(taskId);
        if (!q.ok) return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', submitted: true, task_id: taskId, url: null, query_error: q.reason, note: '已提交，查询暂失败——稍后用 query_music_task 再查。', user_override_note: note }, null, 2) }] };
        if (typeof q.balance === 'number') lastBalance = q.balance;
        if (GW_VIDEO_SUCCESS(q.status) || q.url) return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', ok: true, submitted: true, charged: true, task_id: taskId, model: finalModel, url: q.url, balance: lastBalance, user_override_note: note }, null, 2) }] };
        if (GW_VIDEO_FAILED(q.status)) return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', ok: false, submitted: true, charged: false, task_id: taskId, status: 'failed', reason: q.reason || '生成失败', balance: lastBalance, note: '失败已由网关自动退回积分。', user_override_note: note }, null, 2) }] };
      }
      return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', submitted: true, task_id: taskId, model: finalModel, url: null, status: 'in_progress', balance: lastBalance, note: 'still rendering — call query_music_task with this task_id', user_override_note: note }, null, 2) }] };
    }

    // dev：直连中转站 Suno（taskId 在 sub.json.data；出片在 fetch 的 data.data[0].audio_url）
    const sub = await httpJson('POST', '/suno/submit/music', { model: finalModel, mv: finalMv, prompt: safePrompt, make_instrumental: makeInstrumental });
    if (sub.networkError) {
      // ★音乐与视频同属异步扣费类：提交网络错时绝不落下面 !taskId 的「submitted:false」分支（那会谎称未提交、给重复提交开口）。fail-safe 假定已提交、禁止重提。
      log('generate_music[dev] submit network error: ' + sub.reason);
      return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', ok: false, submitted: true, charge_uncertain: true, do_not_resubmit: true,
        reason: '音乐提交请求超时/断连：' + sub.reason,
        note: '△ 音乐可能已在中转站成功提交并在渲染，可能已扣费一次。【严禁重调 generate_music】（会重复扣费）。请稍后用 query_music_task 核对。',
        user_override_note: note }, null, 2) }] };
    }
    const taskId = sub.json && typeof sub.json.data === 'string' ? sub.json.data : null;
    if (!taskId) {
      const err = (sub.json && (sub.json.message || sub.json.error)) || (sub.raw || '').slice(0, 300);
      log('generate_music[dev] submit failed: ' + err);
      // 上游 Suno 渠道 5xx/拿不到 taskId = 上游暂不可用：明确告诉啊机别反复重试、直接给替代，避免像「连续超时」那样空耗用户。
      const upstreamDown = sub.status >= 500 || /fail_to_fetch_task|internal server error|timeout/i.test(String(err));
      return { content: [{ type: 'text', text: JSON.stringify({
        kind: 'music', ok: false, submitted: false, status_code: sub.status, reason: err || '提交失败',
        retryable: false,
        fallback: upstreamDown
          ? '上游音乐渠道(Suno)当前不可用(中转站返回 5xx)——不要反复重试本工具。请如实告诉用户"纯音乐生成暂时不可用"，并给替代：①给视频配乐→用 generate_video 的 model=seedance_2 音画同出；②已有视频后期配乐→用 embed_audio 加音轨；③纯音乐文件待上游修复后再试。'
          : '本次音乐提交失败——请如实告知用户失败原因，勿伪造成功；可改用 generate_video(seedance_2) 音画同出或 embed_audio 后期配乐。',
        user_override_note: note,
      }, null, 2) }] };
    }
    log('generate_music[dev] submitted task=' + taskId + '; short-polling /suno/fetch...');
    for (let i = 0; i < 10; i++) {
      await sleep(10000);
      const res = await httpJson('GET', '/suno/fetch/' + taskId);
      if (res.networkError) { log('generate_music[dev] poll ' + i + ' net err, continue: ' + res.reason); continue; } // 一次查询失败≠生成失败
      const d = (res.json && res.json.data) || {};
      const status = d.status || '';
      if (/success|complete/i.test(status)) {
        const clip = (Array.isArray(d.data) && d.data[0]) || {};
        log('generate_music[dev] task=' + taskId + ' DONE');
        return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', ok: true, submitted: true, charged: true, task_id: taskId, model: finalModel, mv: finalMv, url: clip.audio_url, duration_sec: clip.duration, title: clip.title, user_override_note: note }, null, 2) }] };
      }
      if (/fail|error/i.test(status)) {
        log('generate_music[dev] task=' + taskId + ' FAILED');
        return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', ok: false, submitted: true, task_id: taskId, status: 'failed', reason: d.fail_reason || 'failed', user_override_note: note }, null, 2) }] };
      }
    }
    return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', submitted: true, task_id: taskId, model: finalModel, mv: finalMv, url: null, status: 'in_progress', note: 'still rendering (~2-3min) — call query_music_task with this task_id to get the url', user_override_note: note }, null, 2) }] };
  }),
);

// ★Phase3·查音乐任务 query_music_task（纯读，不扣费）。dev /suno/fetch；prod gwTaskQuery。
server.registerTool(
  'query_music_task',
  {
    title: 'Query a FanziAI music task (Suno)',
    description: '轮询一个 generate_music 提交的音乐任务，出片返回音乐 URL + 时长。纯读、不扣费。',
    inputSchema: { task_id: z.string().describe('generate_music 返回的 task_id') },
  },
  async ({ task_id }) => {
    if (!task_id || typeof task_id !== 'string') return { content: [{ type: 'text', text: JSON.stringify({ ok: false, reason: '缺 task_id' }, null, 2) }] };
    if (RELAY_MODE === 'prod') {
      const q = await gwTaskQuery(task_id);
      return { content: [{ type: 'text', text: JSON.stringify(q.ok ? { kind: 'music', task_id, status: q.status, done: GW_VIDEO_SUCCESS(q.status), url: q.url, balance: q.balance } : { kind: 'music', task_id, ok: false, reason: q.reason, auth_expired: q.authExpired }, null, 2) }] };
    }
    const res = await httpJson('GET', '/suno/fetch/' + task_id);
    if (res.networkError) {
      return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', task_id, ok: false, networkError: true, status: 'unknown', done: false, url: null, reason: '查询通道暂时连不上≠生成失败，稍后重试：' + res.reason }, null, 2) }] };
    }
    const d = (res.json && res.json.data) || {};
    const status = d.status || '';
    const done = /success|complete/i.test(status);
    const clip = (Array.isArray(d.data) && d.data[0]) || {};
    return { content: [{ type: 'text', text: JSON.stringify({ kind: 'music', task_id, status, done, url: done ? clip.audio_url : null, duration_sec: done ? clip.duration : undefined, title: done ? clip.title : undefined }, null, 2) }] };
  },
);

registerCanvasTools(server);

// ★Phase2 Batch1·注册管线控制工具组(pipeline_*)。与 canvas_* 同走画布 hub,不出网/不扣费/不读 API_KEY。
registerPipelineTools(server);

// ★自著 skill·注册 list_skills/create_skill。与 canvas_* 同走画布 hub,不出网/不扣费/不读 API_KEY;create_skill 只新增、绝不覆盖内置。
registerSkillTools(server);

// ★Phase3·注册本地媒体探测工具(probe_media)。纯本机 ffprobe，无 hub/无出网/无扣费；ffprobe 缺失时优雅回 { ok:false }。
registerMediaTools(server);
// ★Phase3·注册本地剪辑工具(merge_videos)。纯本机 ffmpeg，无出网/无扣费；ffmpeg 缺失/失败时优雅回 { ok:false }。
registerEditingTools(server);
// ★提示词 MCP 第1期·注册 fanzi_* 提示词读写工具组。与 canvas_*/pipeline_* 同走画布 hub,不出网/不扣费/不读 API_KEY;写类经渲染端 diff 卡确认、skill 只读。
registerPromptTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
log('connected over stdio; tools: generate_image, generate_video, query_video_task, edit_image + canvas_* + probe_media + merge_videos/embed_audio (edit=flux_kontext /v1/images/edits; probe/merge=local)');
