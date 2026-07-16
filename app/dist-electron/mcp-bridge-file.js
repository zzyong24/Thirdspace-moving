// mcp-bridge-file —— 提示词 MCP 第1期·发现文件(让【外部】Claude/Codex 的 MCP server 找到本机画布 hub)。
//
// 【为什么要它】内置 opencode 子进程靠 env(FANZI_CANVAS_HUB_URL/TICKET)拿到 hub;但用户在 Claude Code/Codex
//   里自己配的【外部】MCP server 进程没有这份 env。本文件把 hub 的 { url, ticket } 落到一个稳定位置,
//   外部 server 启动时读它发现 hub(见 canvas_hub_client.hubConn 的文件回退)。
//
// 【安全·ticket】① ticket 每次 hub start 随机生成、且本文件随 start 覆盖(旧 ticket 立即失效);
//   ② 文件权限尽力 0600(仅本用户可读)+ 落 userData(用户私有目录);③ 信道只本机回环 127.0.0.1。
// 【过期/清理】hub 正常 stop/退出 → 删文件;start → 覆盖(刷新 ticket+updatedAt+pid);
//   崩溃残留的陈文件:下次 start 自愈覆盖;读取方用 pid 存活 + 连接验证判陈(见 hubConn),连不上=fail-secure。
import fs from 'node:fs';
import path from 'node:path';
/** 解析发现文件路径:env FANZI_MCP_BRIDGE_FILE(可指 D 盘/自定义)优先,否则 <userData>/fanzi-mcp-bridge.json。 */
export function resolveBridgeFilePath(userDataDir) {
    const override = (process.env.FANZI_MCP_BRIDGE_FILE || '').trim();
    if (override)
        return override;
    return path.join(userDataDir, 'fanzi-mcp-bridge.json');
}
/** 写发现文件(原子:先写 .tmp 再 rename;权限尽力 0600 护 ticket)。now 由调用方传(便于测试)。 */
export function writeBridgeFile(filePath, conn, meta, now) {
    const content = {
        schema: 'fanzi-mcp-bridge/1',
        url: conn.url,
        ticket: conn.ticket,
        updatedAt: now,
        pid: process.pid,
        appVersion: meta.appVersion,
        appName: meta.appName,
    };
    try {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    catch { /* 目录已存在 */ }
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(content, null, 2), { encoding: 'utf8', mode: 0o600 });
    try {
        fs.chmodSync(tmp, 0o600);
    }
    catch { /* Windows chmod 弱,尽力即可 */ }
    fs.renameSync(tmp, filePath);
}
/** 删除发现文件(hub 停止/退出时调,幂等)。 */
export function removeBridgeFile(filePath) {
    try {
        fs.rmSync(filePath, { force: true });
    }
    catch { /* 已不在 */ }
}
