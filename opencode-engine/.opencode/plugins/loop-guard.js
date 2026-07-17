/**
 * 啊机画布(M3) · anti-loop 运行时硬轨 plugin（opencode 入口 · 只 default export）
 * ════════════════════════════════════════════════════════════════════════════
 * 目标：治"啊机/子角色在长任务里反复用语义相同的参数调同一个**付费生成**工具空转"
 *       ——既烧钱(重复扣费)又卡死。对标 MiniMax opencode-plugin-hilo 的 loop-guard，
 *       但**砍掉它对自家网关的耦合**(ask-client/report)，做纯本地硬轨：
 *       超阈即 throw 一个 tool error 回喂给大脑(会话不中止)，逼它换工具/换提示/问用户。
 *
 * 真实机制(已核验 + 真起 serve 实测，防杜撰)：
 *   - 注册：opencode.json 顶层 `"plugin": [".opencode/plugins/loop-guard.js"]`。
 *   - hook 签名(@opencode-ai/plugin index.d.ts)：
 *       "tool.execute.before"(input:{tool,sessionID,callID}, output:{args}) => Promise<void>
 *       "tool.execute.after" (input:{tool,sessionID,callID,args}, output:{title,output})
 *   - ★check 在 before、record 在 after：被拦的调用**不进历史**，否则一旦触发会永久卡死重试逃逸。
 *   - ★★本文件**只能 default export 一个函数**：opencode 会遍历模块每个导出当 plugin，
 *     任何非函数 named export 都会触发 "Plugin export is not a function" 整插件加载失败
 *     (已被真跑坐实)。故纯逻辑全在 `../loop-guard-core.mjs`，这里只导入+包 hook。
 *
 * 守谁(防误伤)：只守 4 个付费生成工具 + task 派单(见 core 的 GUARDED)。轮询(query_*)/
 *   看图(read_media)/探测(probe)/画布(canvas_*)/本地剪辑(merge/embed) 一律放行——免费且本就该重复。
 * 安全阀：FANZI_LOOPGUARD=off 整体停用；FANZI_LOOPGUARD_WINDOW/THRESHOLD 可调(默认 5/3)。
 *   守内任何内部异常一律 fail-open(放行)；只有 LoopGuardError 才拦。
 * ★来源:从独立 App 线(啊机梦工厂)已真起 serve 验过的同名 plugin 逐字照搬(2026-06-16,cp69)。
 */
import { createLoopGuard, GUARDED, normalizeTool } from "../loop-guard-core.mjs";

const DISABLED = String(process.env.FANZI_LOOPGUARD || "").toLowerCase() === "off";
const WINDOW = Number(process.env.FANZI_LOOPGUARD_WINDOW) || 5;
const THRESHOLD = Number(process.env.FANZI_LOOPGUARD_THRESHOLD) || 3;

/** @type {import('@opencode-ai/plugin').Plugin} */
const plugin = async () => {
  if (DISABLED) {
    console.log("[loop-guard] disabled via FANZI_LOOPGUARD=off");
    return {};
  }
  const guard = createLoopGuard({ window: WINDOW, threshold: THRESHOLD });
  console.log(`[loop-guard] armed window=${WINDOW} threshold=${THRESHOLD} guarding=${[...GUARDED].join(",")}`);
  return {
    "tool.execute.before": async (input, output) => {
      try {
        const norm = normalizeTool(input?.tool);
        if (!GUARDED.has(norm)) return;            // 只守付费生成+task，其余放行
        if (!input?.sessionID) return;
        await guard.check({ sessionID: input.sessionID, tool: input.tool, args: output?.args });
      } catch (e) {
        if (e && e.code === "LOOP_GUARD_BLOCK") throw e; // 命中打转 → 把这条 error 回喂大脑(会话不中止)
        console.warn(`[loop-guard] before hook 内部异常，放行(fail-open): ${e?.message || e}`);
      }
    },
    "tool.execute.after": async (input) => {
      try {
        const norm = normalizeTool(input?.tool);
        if (!GUARDED.has(norm)) return;
        if (!input?.sessionID) return;
        guard.record({ sessionID: input.sessionID, tool: input.tool, args: input.args }); // ★只记真跑过的
      } catch (e) {
        console.warn(`[loop-guard] after hook 异常: ${e?.message || e}`);
      }
    },
  };
};

export default plugin;
