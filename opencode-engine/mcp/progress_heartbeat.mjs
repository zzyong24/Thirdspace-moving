// progress_heartbeat.mjs —— MCP 长阻塞工具的进度心跳(治 opencode `-32001 Request timed out`)。
//
// 【抽离自 server.mjs(原内联),供复用】generate_*/edit_image(server.mjs)+ 提示词写类(prompt_tools.mjs:
//   apply/set/clear 要等用户看 diff 卡,可能 >60s)共用同一份逻辑,不再各写一遍。
//
//   opencode(MCP 客户端)对每次工具调用有 60s 默认超时(实测二进制内 `timeout||60000`),
//   但它认 `resetTimeoutOnProgress`——MCP 服务端每发一次 `notifications/progress`,它就把这次调用的
//   60s 超时重新计时。确认卡/diff 卡最长阻塞远超 60s,不发心跳就会被 opencode 在工具返回前砍成 -32001。
//   extra = registerTool handler 第二参(RequestHandlerExtra):带 _meta.progressToken + sendNotification。
//   客户端没给 progressToken(没开进度)或无 sendNotification 时安静跳过(发了也无效);发送失败不影响主流程。

/** 开始周期发进度;返回 stop()。无 progressToken/无 sendNotification 时返回空函数(安静跳过)。 */
export function startProgressHeartbeat(extra, label) {
  const token = extra && extra._meta && extra._meta.progressToken;
  const send = extra && typeof extra.sendNotification === 'function' ? extra.sendNotification : null;
  if ((token === undefined || token === null) || !send) return () => {};
  let n = 0;
  let alive = true;
  const tick = () => {
    if (!alive) return;
    n += 1;
    Promise.resolve(
      send({ method: 'notifications/progress', params: { progressToken: token, progress: n, message: (label || '处理中') + '…' } }),
    ).catch(() => {}); // 发不出去(连接断/不支持)不影响主流程
  };
  tick(); // 立刻顶一次,尽早把 60s 窗口撑起来
  const timer = setInterval(tick, 15000); // 每 15s 一次,远小于 60s,留足裕量
  if (typeof timer.unref === 'function') timer.unref();
  return () => { alive = false; clearInterval(timer); };
}

/** 用进度心跳包住一个长阻塞工具 handler(等待期间持续发进度,防 opencode 60s 超时砍成 -32001)。 */
export function withHeartbeat(label, handler) {
  return async (args, extra) => {
    const stop = startProgressHeartbeat(extra, label);
    try { return await handler(args, extra); }
    finally { stop(); }
  };
}
