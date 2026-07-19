// 工程态 .shotfun/ 状态机写入器(落盘 P0 · 对应 docs/文件落地设计-工程态.md §3)。
// 四账本:project.json(配置权威)/ stage_state.json(阶段机)/ artifacts.json(产物索引)/
//         generation_tasks.json(付费任务账本)。全部原子写(tmp+rename),抗写一半崩溃。
//
// 核心不变量(每个引擎脚本必守):
//   · 状态永远先于付费网络动作落盘 —— 付费调用前先 writeStateBeforePaid()。
//   · 凭 taskNo 续轮询,绝不重提交 —— updateGenerationTask 只按 unitId 改,不清 taskNo。
//   · 每落一个可审文件,先 registerArtifact() 再干别的(右栏刷新源)。
//   · path 字段一律存「相对工程根」的相对路径(便于整体搬迁)。
import { readFile, writeFile, mkdir, rename, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { projectPaths, relFromRoot } from "./paths.mjs";

// ── 并发安全(P0-02):同一工程的状态修改进程内串行 + 跨进程 mkdir 原子锁,防 read-modify-write 丢数据/丢 taskNo ──
const _chains = new Map(); // root → Promise(进程内串行链)
export function withProjectLock(root, fn) {
  const key = resolve(root);
  const prev = _chains.get(key) || Promise.resolve();
  const run = prev.then(() => _acquireAndRun(root, fn), () => _acquireAndRun(root, fn));
  _chains.set(key, run.then(() => {}, () => {})); // 链不因单次失败而断
  return run;
}
async function _acquireAndRun(root, fn) {
  const lock = join(resolve(root), ".shotfun", ".lock");
  await mkdir(dirname(lock), { recursive: true });
  const start = Date.now(), TIMEOUT = 15000, STALE = 30000;
  for (;;) {
    try {
      await mkdir(lock); // 原子:已存在则抛 → 说明别人持锁
      await writeFile(join(lock, "owner"), JSON.stringify({ pid: process.pid, at: Date.now() })).catch(() => {});
      break;
    } catch {
      let owner = null; try { owner = JSON.parse(await readFile(join(lock, "owner"), "utf8")); } catch {}
      if (owner && Date.now() - owner.at > STALE) { await rm(lock, { recursive: true, force: true }).catch(() => {}); continue; } // 卡死进程持锁 → 接管
      if (Date.now() - start > TIMEOUT) throw new Error("获取工程锁超时(可能有卡死进程持锁): " + lock);
      await new Promise((r) => setTimeout(r, 25 + Math.floor(Math.random() * 40)));
    }
  }
  try { return await fn(); }
  finally { await rm(lock, { recursive: true, force: true }).catch(() => {}); }
}

// —— 原子读写 ——
async function atomicWriteJson(path, obj) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9)}`; // 加随机防高并发碰撞(P0-02)
  await writeFile(tmp, JSON.stringify(obj, null, 2), "utf8");
  await rename(tmp, path); // 同目录 rename = 原子替换
}
async function readJson(path, def) {
  if (!existsSync(path)) return def; // 只有不存在(ENOENT)才用默认
  const raw = await readFile(path, "utf8");
  try {
    return JSON.parse(raw);
  } catch (e) {
    // P1-08:已存在但损坏 → fail closed,绝不当空文件返回默认(否则下次 mutation 会覆盖恢复证据/重交整批)。
    // 保留原件,另存一份诊断副本,抛错阻断付费入口。
    try { await writeFile(path + ".corrupt-" + Date.now(), raw, "utf8"); } catch {}
    throw new Error(`工程态文件损坏(已保留原件+诊断副本,拒绝当空文件): ${path} — ${e.message}`);
  }
}
function nowIso() {
  // 引擎脚本运行在真实 Node(非 workflow 沙箱),可用 Date。
  return new Date().toISOString();
}

// ========== ① project.json 配置权威 ==========
export async function readProject(root) {
  return readJson(projectPaths(root).projectJson, { projectConfig: {} });
}
// 深合并 projectConfig(其余顶层字段浅合并,如 projectType/workflowSkillPath 的 marker)。
export async function writeProject(root, patch) {
  return withProjectLock(root, async () => {
    const p = projectPaths(root).projectJson;
    const cur = await readJson(p, {});
    const merged = {
      ...cur,
      ...patch,
      projectConfig: deepMerge(cur.projectConfig || {}, patch.projectConfig || {}),
    };
    await atomicWriteJson(p, merged);
    return merged;
  });
}

// ========== ② stage_state.json 阶段机 ==========
export async function readStageState(root) {
  return readJson(projectPaths(root).stageState, { stages: [], updatedAt: null });
}
// 浅合并顶层字段;stages 数组按 id upsert。currentStage/nextRequiredAction 直接覆盖。
export async function updateStageState(root, patch) {
  return withProjectLock(root, async () => {
    const p = projectPaths(root).stageState;
    const cur = await readJson(p, { stages: [] });
    const next = { ...cur, ...patch, updatedAt: nowIso() };
    if (patch.stagePatch) {
      // { id, status, summary, reviewableArtifacts } 单阶段 upsert
      const list = Array.isArray(cur.stages) ? [...cur.stages] : [];
      const i = list.findIndex((s) => s && s.id === patch.stagePatch.id);
      if (i >= 0) list[i] = { ...list[i], ...patch.stagePatch };
      else list.push(patch.stagePatch);
      next.stages = list;
      delete next.stagePatch;
    }
    await atomicWriteJson(p, next);
    return next;
  });
}

// ========== ③ artifacts.json 产物索引(右栏刷新源) ==========
// 每落一个可审文件调一次;按相对 path 去重(一文件一条),存在则替换。
export async function registerArtifact(root, artifact) {
  const relPath = artifact.path ? relFromRoot(root, artifact.path) : undefined; // relFromRoot 在锁外算(纯计算·工程外会抛)
  return withProjectLock(root, async () => {
    const p = projectPaths(root).artifacts;
    const doc = await readJson(p, { artifacts: [] });
    const list = Array.isArray(doc.artifacts) ? doc.artifacts : [];
    const entry = {
      type: artifact.type, // asset/image/video/final/prompt/report…
      kind: artifact.kind, // character/scene/prop/segment…(可选)
      label: artifact.label || "",
      path: relPath,
      stage: artifact.stage || "",
      status: artifact.status || "ready", // ready | validated(人工闸已过)
      count: artifact.count,
      requiresUserConfirmation: !!artifact.requiresUserConfirmation,
      updatedAt: nowIso(),
    };
    const i = relPath ? list.findIndex((a) => a && a.path === relPath) : -1;
    if (i >= 0) list[i] = { ...list[i], ...entry };
    else list.push(entry);
    await atomicWriteJson(p, { updatedAt: nowIso(), artifacts: list });
    return entry;
  });
}

// ========== ④ generation_tasks.json 付费任务账本 ==========
export async function readGenerationTasks(root) {
  return readJson(projectPaths(root).generationTasks, null);
}
// 初始化任务账本(提交前写)。tasks:[{unitId,status:'pending',model,requestedDurationSeconds,
//   targetShotIds,subShots,promptTextPath,outputPath,taskNo:null}]
export async function initGenerationTasks(root, { scope, stage = "submit", tasks }) {
  return withProjectLock(root, async () => {
    // 高并发批量会有多个 episode 进程同时进入初始化。调用方在拿锁前读到的任务快照
    // 可能已经过时，因此这里必须在锁内再次读取并保留已提交/已完成状态，绝不能让
    // 后到的初始化把 taskNo 或 completed 回退成 pending（否则会造成重复付费）。
    const current = await readJson(projectPaths(root).generationTasks, { tasks: [] });
    const keyOf = (task) => task?.taskKey || `${task?.episodeId || ""}::${task?.unitId || ""}`;
    const currentByKey = new Map((Array.isArray(current?.tasks) ? current.tasks : []).map((task) => [keyOf(task), task]));
    const nextTasks = (tasks || []).map((task) => {
      const incoming = { status: "pending", taskNo: null, ...task };
      const existing = currentByKey.get(keyOf(incoming));
      if (!existing) return incoming;
      const merged = { ...existing, ...incoming };
      if (existing.taskNo && !incoming.taskNo) merged.taskNo = existing.taskNo;
      if (existing.status && incoming.status === "pending" && existing.status !== "pending") merged.status = existing.status;
      return merged;
    });
    const doc = {
      version: "redraw.generationTasks.v1",
      scope: scope || { type: "episodes", episodes: [] },
      stage,
      tasks: nextTasks,
      updatedAt: nowIso(),
    };
    await atomicWriteJson(projectPaths(root).generationTasks, doc);
    return doc;
  });
}
// 按 unitId 更新单任务(续跑/轮询后刷新)。★绝不清空已有 taskNo(除非显式传 taskNo)。
export async function updateGenerationTask(root, unitId, patch) {
  return withProjectLock(root, async () => {
    const p = projectPaths(root).generationTasks;
    const doc = await readJson(p, null);
    if (!doc || !Array.isArray(doc.tasks)) throw new Error("generation_tasks.json 不存在或损坏,先 initGenerationTasks");
    // 多集批量时不同剧集通常都会有 unit_01。taskKey=EPxx::unit_01 才是全剧唯一键；
    // 旧项目没有 taskKey，继续兼容原来的 unitId 查找。
    const i = doc.tasks.findIndex((t) => t && (t.taskKey === unitId || (!t.taskKey && t.unitId === unitId)));
    if (i < 0) throw new Error(`generation_tasks 无此 unit: ${unitId}`);
    doc.tasks[i] = { ...doc.tasks[i], ...patch };
    doc.updatedAt = nowIso();
    await atomicWriteJson(p, doc);
    return doc.tasks[i];
  });
}

// ========== ⑤ 硬契约:付费首次网络调用前,四件先落盘 ==========
// 对应 §3⑦d。gen-image/gen-video 在真正 POST 之前调此函数,确保崩溃/清屏后能续跑。
export async function writeStateBeforePaid(root, { stage, stagePatch, artifacts = [], tasks }) {
  if (stage || stagePatch) {
    await updateStageState(root, {
      ...(stage ? { currentStage: stage } : {}),
      ...(stagePatch ? { stagePatch } : {}),
    });
  }
  for (const a of artifacts) await registerArtifact(root, a);
  if (tasks) await initGenerationTasks(root, tasks);
  return true;
}

// —— 工具:深合并(仅普通对象递归,数组/标量直接覆盖) ——
function deepMerge(a, b) {
  if (!isObj(a)) return b;
  if (!isObj(b)) return b === undefined ? a : b;
  const out = { ...a };
  for (const k of Object.keys(b)) {
    out[k] = isObj(a[k]) && isObj(b[k]) ? deepMerge(a[k], b[k]) : b[k];
  }
  return out;
}
function isObj(x) {
  return x && typeof x === "object" && !Array.isArray(x);
}
