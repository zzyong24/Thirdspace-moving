/**
 * 啊机画布(M3) · anti-loop 硬轨「纯逻辑核」(零 opencode 依赖)
 * ════════════════════════════════════════════════════════════════════════════
 * 为什么独立这一文件、且**放在 .opencode/ 根而不在 plugins/ 下**：
 *   opencode 加载 plugin 时会**遍历模块的每个导出并要求它是 plugin 函数**——只要插件文件里
 *   有一个非函数 named export(如本文件的 GUARDED 是 Set),就会报 "Plugin export is not a
 *   function" 整个插件加载失败(已被真起 serve 实测坐实)。所以纯逻辑(带 named export 供单测)
 *   必须与 plugin 入口分离;放 plugins/ 外是防 opencode 万一扫目录把本文件也当插件加载。
 * 插件入口见 `plugins/loop-guard.js`(只 default export);单测见 `plugins/__loopguard_test.mjs`。
 * ★来源:从独立 App 线(啊机梦工厂)已真起 serve 验过的同名文件逐字照搬(2026-06-16,cp69);
 *   normalizeTool 已吃 fanzi_ 前缀、GUARDED 4 付费工具 M3 引擎全有,零改动可用。
 */
import { createHash } from "node:crypto";

const sha8 = (s) => createHash("sha1").update(String(s)).digest("hex").slice(0, 16);

/** 只守这些(已去 fanzi_/hub_ 前缀)：付费生成 4 件 + task 派单。其余放行。 */
export const GUARDED = new Set([
  "generate_image",
  "generate_video",
  "generate_music",
  "edit_image",
  "task",
]);

export function normalizeTool(t) {
  return String(t || "").replace(/^fanzi_/, "").replace(/^hub_/, "");
}

/** 提示词归一：转小写、去标点(保留中日韩与字母数字)、压空白、截前 32 字。
 *  → 改写措辞/加句号这类小改动不改指纹，仍算同一次。 */
function normPrompt(p) {
  if (typeof p !== "string") return "";
  return p.toLowerCase().replace(/[^a-z0-9一-龥\s]/g, "").replace(/\s+/g, " ").trim().slice(0, 32);
}
/** 时长按 3 秒分桶：±2s 抖动落同一桶，不当成新调用。 */
function bucketDuration(d) {
  if (typeof d !== "number" || !Number.isFinite(d)) return "na";
  return String(Math.round(d / 3) * 3);
}
function asString(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}
/** 数组当集合哈希(顺序无关)：参考图/参考音顺序变了不算新调用。 */
function setHash(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return "";
  return sha8([...arr].map(asString).sort().join("|"));
}

/** 付费生成族指纹：一份覆盖 generate_image/video/music/edit_image(缺的字段→"")。 */
function fpGen(tool, a) {
  const parts = [
    tool,
    asString(a.model ?? a.model_name),
    bucketDuration(a.duration),
    asString(a.ratio ?? a.aspect_ratio ?? a.size),
    asString(a.first_image ?? a.first_frame_image ?? a.image),
    asString(a.last_image ?? a.last_frame_image),
    setHash(a.reference_images ?? a.reference_image_paths),
    setHash(a.reference_audios ?? a.reference_audio_urls),
    normPrompt(a.prompt ?? a.lyrics ?? a.text),
  ];
  return `gen|${sha8(parts.join("||"))}`;
}
function fpTask(a) {
  return `task|${asString(a.subagent_type)}|${sha8(normPrompt(a.description ?? a.prompt))}`;
}
function fpDefault(tool, args) {
  let json = "";
  try { json = JSON.stringify(args ?? null); } catch { json = String(args); }
  return `default|${tool}|${sha8(json)}`;
}
export function fingerprint(tool, args) {
  const norm = normalizeTool(tool);
  if (args == null || typeof args !== "object") return fpDefault(norm, args);
  if (norm === "task") return fpTask(args);
  return fpGen(norm, args);
}

/** 每 session 一条环形历史(只存被守工具)，带 idle/LRU 驱逐防泄漏。 */
export class CallHistory {
  constructor(opts = {}) {
    this.map = new Map();
    this.maxPerSession = opts.maxPerSession ?? 20;
    this.maxSessions = opts.maxSessions ?? 200;
    this.idleTTLms = opts.idleTTLms ?? 30 * 60 * 1000;
  }
  push(sessionID, rec) {
    let q = this.map.get(sessionID);
    if (!q) {
      this.evictIdle(rec.ts);
      this.evictLRU();
      q = [];
      this.map.set(sessionID, q);
    } else {
      this.map.delete(sessionID);
      this.map.set(sessionID, q);
    }
    q.push(rec);
    if (q.length > this.maxPerSession) q.shift();
  }
  recent(sessionID, n) {
    const q = this.map.get(sessionID);
    if (!q || q.length === 0) return [];
    return n >= q.length ? q.slice() : q.slice(q.length - n);
  }
  drop(sessionID) { this.map.delete(sessionID); }
  size() { return this.map.size; }
  evictIdle(now) {
    if (this.map.size === 0) return;
    for (const [sid, q] of this.map) {
      const last = q[q.length - 1]?.ts ?? 0;
      if (now - last > this.idleTTLms) this.map.delete(sid);
    }
  }
  evictLRU() {
    while (this.map.size >= this.maxSessions) {
      const oldest = this.map.keys().next();
      if (oldest.done || oldest.value === undefined) break;
      this.map.delete(oldest.value);
    }
  }
}

export class LoopGuardError extends Error {
  constructor(message, details) {
    super(message);
    this.name = "LoopGuardError";
    this.code = "LOOP_GUARD_BLOCK";
    this.tool = details.tool;
    this.sessionID = details.sessionID;
    this.hits = details.hits;
    this.window = details.window;
  }
}

function buildBlockMessage(ctx) {
  const distinct = [...new Set(ctx.recent.map((r) => r.tool))].join("、");
  return [
    `【护栏拦截】工具 "${ctx.tool}" 在最近 ${ctx.window} 次调用里被用语义相同的参数调了第 ${ctx.hits} 次。`,
    `重复这次调用只会得到同样结果，而且是付费工具——会再扣一次费。`,
    `最近窗口里的工具：${distinct || "(无)"}。`,
    `请三选一：`,
    `  1. 换工具/换模型（例：seedance ↔ kling，或文生视频 ↔ 图生视频）。`,
    `  2. 实质性改提示词（不是改一个词——换主体、动作或场景）。`,
    `  3. 停下来用 question 工具问用户，说明你试了什么、卡在哪。`,
    `别再用微调参数硬重试：护栏的指纹忽略±2秒时长、措辞改写、读取偏移这类小改动。`,
  ].join("\n");
}

const alwaysReject = async () => "reject";

/** 护栏核心：check(before 调，超阈 throw) + record(after 调，只记真跑过的)。 */
export function createLoopGuard(opts = {}) {
  const window = opts.window ?? 5;
  const threshold = opts.threshold ?? 3;
  const history = opts.history instanceof CallHistory ? opts.history : new CallHistory(opts.history);
  const onAsk = opts.onAsk ?? alwaysReject; // 本地版默认 reject=纯硬轨；保留 onAsk 钩子供日后接 UI 询问
  const now = opts.now ?? (() => Date.now());
  return {
    fingerprintOf: (tool, args) => fingerprint(tool, args),
    async check({ sessionID, tool, args }) {
      const fp = fingerprint(tool, args);
      const recent = history.recent(sessionID, window);
      let hits = 0;
      for (const r of recent) if (r.fp === fp) hits++;
      if (hits + 1 < threshold) return;
      let decision = "reject";
      try { decision = await onAsk({ sessionID, tool, fingerprint: fp, hits: hits + 1, window, recent }); }
      catch { decision = "reject"; }
      if (decision === "reject") {
        throw new LoopGuardError(
          buildBlockMessage({ tool: normalizeTool(tool), hits: hits + 1, window, recent }),
          { tool, sessionID, hits: hits + 1, window },
        );
      }
    },
    record({ sessionID, tool, args }) {
      history.push(sessionID, { fp: fingerprint(tool, args), tool: normalizeTool(tool), ts: now() });
    },
    resetSession: (sessionID) => history.drop(sessionID),
    _history: history,
  };
}
