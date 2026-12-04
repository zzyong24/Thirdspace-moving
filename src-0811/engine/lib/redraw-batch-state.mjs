// 转绘多集批次状态：源片映射、全剧计划、确认令牌、暂停/续跑和诊断包的唯一事实源。
// 这里只做本地扫描与状态计算，不发任何模型请求。
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { probe } from "./ff.mjs";
import { withProjectLock } from "./project-state.mjs";
import { projectPaths, resolveProjectPath } from "./paths.mjs";
import { estimateCost, registryInfo } from "./task-registry.mjs";

export const REDRAW_BATCH_SCHEMA = "redraw.series-batch.v1";
export const DEFAULT_BATCH_CONCURRENCY = 30;
const VIDEO_RE = /\.(mp4|mov|webm|mkv|avi|m4v)$/i;
const EXPLICIT_EP_RE = /^(EP\d{1,3})(?:\D|$)/i;
export function isSourceVideoName(name) { return VIDEO_RE.test(String(name || "")); }
export function normalizeBatchConcurrency(value, fallback = DEFAULT_BATCH_CONCURRENCY) {
  const parsed = Math.floor(Number(value));
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  const fallbackParsed = Math.floor(Number(fallback));
  return Number.isFinite(fallbackParsed) && fallbackParsed > 0 ? fallbackParsed : DEFAULT_BATCH_CONCURRENCY;
}

export function batchStatePath(root) {
  return join(projectPaths(root).internal, "redraw_batch.json");
}

async function readJson(path, fallback = null) {
  if (!existsSync(path)) return fallback;
  try { return JSON.parse(await readFile(path, "utf8")); }
  catch (error) { throw new Error(`JSON 文件损坏，拒绝覆盖：${path} — ${error.message}`); }
}

async function atomicWriteJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  await writeFile(tmp, JSON.stringify(value, null, 2), "utf8");
  await rename(tmp, path);
}

function nowIso() { return new Date().toISOString(); }
function natural(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }); }
function uniq(values) { return [...new Set(values.filter(Boolean))]; }
function rel(root, absolute) { return resolve(absolute).slice(resolve(root).length + 1).replace(/\\/g, "/"); }

export async function readBatchState(root) {
  return readJson(batchStatePath(root), null);
}

export async function patchBatchState(root, patch, historyEvent = "") {
  return withProjectLock(root, async () => {
    const path = batchStatePath(root);
    const current = await readJson(path, { schemaVersion: REDRAW_BATCH_SCHEMA, batchId: randomUUID(), history: [] });
    const next = {
      ...current,
      ...patch,
      schemaVersion: REDRAW_BATCH_SCHEMA,
      batchId: current.batchId || randomUUID(),
      control: { ...(current.control || {}), ...(patch.control || {}) },
      config: { ...(current.config || {}), ...(patch.config || {}) },
      updatedAt: nowIso(),
    };
    if (historyEvent) {
      next.history = [...(Array.isArray(current.history) ? current.history : []), { at: nowIso(), event: historyEvent }].slice(-200);
    }
    await atomicWriteJson(path, next);
    return next;
  });
}

// 自动编号只写映射，不重命名、不覆盖用户源片。已有 EPxx 文件优先占用原编号；其余按自然文件名补空号。
export async function scanSourceEpisodes(root, { probeDuration = true } = {}) {
  const pp = projectPaths(root);
  await mkdir(pp.sourceVideo, { recursive: true });
  const previous = await readJson(pp.sourceEpisodeIndex, { episodes: [] });
  const previousByName = new Map((previous?.episodes || []).map((item) => [
    String(item?.sourceFileName || basename(item?.sourceVideo || "")), item,
  ]));
  const entries = (await readdir(pp.sourceVideo, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && isSourceVideoName(entry.name))
    .sort((a, b) => natural(a.name, b.name));

  const used = new Set();
  const assigned = [];
  for (const entry of entries) {
    const match = EXPLICIT_EP_RE.exec(entry.name);
    if (!match) continue;
    const episodeId = match[1].toUpperCase();
    if (used.has(episodeId)) continue;
    used.add(episodeId);
    assigned.push({ episodeId, name: entry.name, autoAssigned: false });
  }
  // 已经建立过的自动映射要保持稳定。后来新增一个文件，即使文件名排在最前面，也不能把
  // 原有 EP01/EP02 全部错位；显式 EPxx 文件仍拥有最高优先级。
  for (const entry of entries) {
    if (assigned.some((item) => item.name === entry.name)) continue;
    const old = previousByName.get(entry.name);
    const episodeId = String(old?.episodeId || "").toUpperCase();
    if (!/^EP\d{1,3}$/.test(episodeId) || used.has(episodeId)) continue;
    used.add(episodeId);
    assigned.push({ episodeId, name: entry.name, autoAssigned: old?.autoAssigned !== false });
  }
  let cursor = 1;
  for (const entry of entries) {
    if (assigned.some((item) => item.name === entry.name)) continue;
    let episodeId;
    do { episodeId = `EP${String(cursor++).padStart(2, "0")}`; } while (used.has(episodeId));
    used.add(episodeId);
    assigned.push({ episodeId, name: entry.name, autoAssigned: true });
  }

  const episodes = [];
  for (const item of assigned.sort((a, b) => natural(a.episodeId, b.episodeId))) {
    const absolute = join(pp.sourceVideo, item.name);
    let durationSeconds = null;
    if (probeDuration) {
      try {
        const info = await probe(absolute);
        durationSeconds = info && Number.isFinite(+info.duration) ? Math.round(+info.duration * 100) / 100 : null;
      } catch {}
    }
    episodes.push({
      episodeId: item.episodeId,
      sourceVideo: rel(root, absolute),
      sourceFileName: item.name,
      autoAssigned: item.autoAssigned,
      durationSeconds,
    });
  }

  const index = { schemaVersion: "source_episode_index.v1", mode: "redraw", episodes, updatedAt: nowIso() };
  await atomicWriteJson(pp.sourceEpisodeIndex, index);
  return index;
}

function firstExisting(paths) { return paths.find((path) => existsSync(path)) || ""; }
function episodeFiles(root, episodeId) {
  const modern = join(root, "转绘", episodeId);
  const author = join(root, "转绘方案", episodeId);
  const analysis = join(root, "源片分析", episodeId);
  const generationUnits = firstExisting([
    join(modern, "分段", "generation_units.json"), join(modern, "generation_units.json"),
    join(author, "分段", "generation_units.json"), join(author, "generation_units.json"),
  ]);
  const targetShots = firstExisting([
    join(modern, "分镜", "target_shots.json"), join(modern, "target_shots.json"),
    join(author, "分镜", "target_shots.json"), join(author, "target_shots.json"),
  ]);
  const promptManifest = firstExisting([
    join(modern, "提示词", "prompt_manifest.json"), join(author, "提示词", "prompt_manifest.json"),
  ]);
  const preConfirmation = firstExisting([
    join(modern, "确认", "pre_generation_confirmation.md"), join(author, "确认", "pre_generation_confirmation.md"),
  ]);
  return {
    analysisUnits: firstExisting([join(analysis, "视频理解", "analysis_units.json"), join(analysis, "analysis_units.json")]),
    videoUnderstanding: firstExisting([join(analysis, "视频理解", "video_understanding.json"), join(analysis, "video_understanding.json")]),
    sourceShots: firstExisting([join(analysis, "剧情", "source_shots.json"), join(modern, "source_shots.json"), join(author, "剧情", "source_shots.json")]),
    targetShots, generationUnits, promptManifest, preConfirmation,
    finalVideo: firstExisting([join(root, "成片", `${episodeId}.mp4`), join(root, "结果", "成片", `${episodeId}.mp4`)]),
  };
}

async function readUnits(path) {
  if (!path) return [];
  const doc = await readJson(path, null);
  return Array.isArray(doc) ? doc : Array.isArray(doc?.units) ? doc.units : [];
}

async function fileDigest(path) {
  if (!path || !existsSync(path)) return "";
  const buf = await readFile(path);
  return createHash("sha256").update(buf).digest("hex");
}

function taskForEpisode(tasks, episodeId, unitId) {
  return tasks.find((task) => task?.episodeId === episodeId && (task.unitId === unitId || String(task.unitId || "").endsWith(`::${unitId}`))) || null;
}

function deriveEpisodeStage(files, units, tasks, finalVideo) {
  if (tasks.some((task) => task?.status === "submitting" || task?.status === "ambiguous" || (task?.status === "submitted" && !task?.taskNo) || (task?.status === "failed" && task?.retrySafe !== true))) return "needs_reconciliation";
  if (tasks.some((task) => ["failed", "submit_failed", "refunded", "validation_failed", "preparation_failed"].includes(task?.status))) return "failed";
  if (tasks.some((task) => task?.status === "submitted" && task?.taskNo)) return "running";
  if (finalVideo) return "completed";
  if (units.length && files.promptManifest && files.preConfirmation) return "ready";
  if (files.targetShots) return "planning";
  if (files.sourceShots || files.videoUnderstanding) return "analyzed";
  return "imported";
}

export async function buildBatchSnapshot(root, { model = "", concurrency, planResults = null } = {}) {
  const pp = projectPaths(root);
  const index = await readJson(pp.sourceEpisodeIndex, null) || await scanSourceEpisodes(root);
  const generation = await readJson(pp.generationTasks, { tasks: [] });
  const allTasks = Array.isArray(generation?.tasks) ? generation.tasks : [];
  const project = await readJson(pp.projectJson, {});
  const selectedModel = process.env.SHOTFUN_VIDEO_MODEL || model || project?.projectConfig?.videoModel || project?.videoModel || "SD2.0-720p-fast";
  const projectConcurrency = project?.projectConfig?.redraw?.videoConcurrencyCap;
  const resolvedConcurrency = normalizeBatchConcurrency(concurrency, projectConcurrency || DEFAULT_BATCH_CONCURRENCY);
  const registry = registryInfo(selectedModel);
  const episodes = [];
  const executionQueue = [];
  // 二次确认令牌必须同时绑定实时价格；确认后渠道调价时强制重新干跑和确认，
  // 不能拿旧报价的令牌继续提交付费任务。
  const tokenParts = [REDRAW_BATCH_SCHEMA, selectedModel, JSON.stringify({
    billing: registry?.billing || null,
    pricePerSecond: Number.isFinite(Number(registry?.pricePerSecond)) ? Number(registry.pricePerSecond) : null,
    pricePerCall: Number.isFinite(Number(registry?.pricePerCall)) ? Number(registry.pricePerCall) : null,
    videoRefMultiplier: Number.isFinite(Number(registry?.videoRefMultiplier)) ? Number(registry.videoRefMultiplier) : null,
  })];
  let totalUnits = 0, completedUnits = 0, failedUnits = 0, runningUnits = 0, totalSeconds = 0, knownCost = 0, unknownCostUnits = 0;
  let remainingUnits = 0, remainingKnownCost = 0, remainingUnknownCostUnits = 0;

  for (const indexed of index.episodes || []) {
    const episodeId = indexed.episodeId;
    const sourceAbsolute = indexed.sourceVideo ? resolveProjectPath(root, indexed.sourceVideo) : "";
    let sourceMeta = null;
    if (sourceAbsolute && existsSync(sourceAbsolute)) {
      const info = await stat(sourceAbsolute);
      sourceMeta = { size: info.size, modifiedMs: Math.round(info.mtimeMs) };
    }
    tokenParts.push(episodeId, indexed.sourceVideo || "", indexed.sourceFileName || "", JSON.stringify(sourceMeta));
    const files = episodeFiles(root, episodeId);
    const units = await readUnits(files.generationUnits);
    const tasks = units.map((unit) => taskForEpisode(allTasks, episodeId, unit.unitId || unit.id)).filter(Boolean);
    const taskByUnit = new Map(tasks.map((task) => [String(task.unitId || "").replace(/^EP\d{1,3}::/i, ""), task]));
    let estimatedCost = 0, hasUnknownCost = false;
    for (const unit of units) {
      const unitId = unit.unitId || unit.id || "";
      const task = taskByUnit.get(String(unitId)) || null;
      const status = task?.status || "pending";
      const seconds = Number(unit.durationSeconds ?? unit.seconds) || 0;
      totalSeconds += seconds;
      const cost = estimateCost(selectedModel, { seconds, useVideoRef: unit.sourceVideoRequired === true });
      if (cost == null) { hasUnknownCost = true; unknownCostUnits++; }
      else { estimatedCost += cost; knownCost += cost; }
      const completed = status === "completed";
      const resumesExistingTask = status === "submitted" && !!task?.taskNo;
      const needsReconciliation = status === "submitting" || status === "ambiguous" || (status === "submitted" && !task?.taskNo) || (status === "failed" && task?.retrySafe !== true);
      if (!completed) {
        remainingUnits++;
        if (!resumesExistingTask) {
          if (cost == null) remainingUnknownCostUnits++;
          else remainingKnownCost += cost;
        }
        executionQueue.push({
          episodeId, unitId, status, seconds,
          estimatedAdditionalCost: resumesExistingTask ? 0 : cost,
          resumesExistingTask,
          needsReconciliation,
        });
      }
      tokenParts.push(episodeId, unit.unitId || unit.id || "", String(seconds), unit.promptTextPath || unit.promptFile || "");
    }
    tokenParts.push(await fileDigest(files.generationUnits), await fileDigest(files.promptManifest));
    const finalPromptDir = files.promptManifest ? join(dirname(files.promptManifest), "final") : "";
    if (finalPromptDir && existsSync(finalPromptDir)) {
      for (const entry of (await readdir(finalPromptDir, { withFileTypes: true })).filter((item) => item.isFile()).sort((a, b) => natural(a.name, b.name))) {
        tokenParts.push(entry.name, await fileDigest(join(finalPromptDir, entry.name)));
      }
    }
    const stage = deriveEpisodeStage(files, units, tasks, files.finalVideo);
    const completed = tasks.filter((task) => task.status === "completed").length;
    const failed = tasks.filter((task) => ["failed", "submit_failed", "refunded", "validation_failed", "preparation_failed", "ambiguous"].includes(task.status)).length;
    const running = tasks.filter((task) => ["submitting", "submitted"].includes(task.status)).length;
    totalUnits += units.length; completedUnits += completed; failedUnits += failed; runningUnits += running;
    episodes.push({
      episodeId, sourceVideo: indexed.sourceVideo, sourceFileName: indexed.sourceFileName || basename(indexed.sourceVideo || ""),
      autoAssigned: !!indexed.autoAssigned, durationSeconds: indexed.durationSeconds ?? null,
      stage, unitCount: units.length, completedUnits: completed, failedUnits: failed, runningUnits: running,
      estimatedCost: hasUnknownCost ? null : Math.round(estimatedCost * 1000) / 1000,
      missing: [
        !files.videoUnderstanding && "视频理解", !files.sourceShots && "源镜头", !files.targetShots && "目标分镜",
        !files.generationUnits && "分段计划", !files.promptManifest && "提示词清单", !files.preConfirmation && "生成确认单",
      ].filter(Boolean),
      files: Object.fromEntries(Object.entries(files).map(([key, value]) => [key, value ? rel(root, value) : ""])),
      planResult: planResults?.[episodeId] || null,
    });
  }

  const structurallyReady = episodes.length > 0 && totalUnits > 0 && episodes.every((episode) => episode.missing.length === 0);
  const qualityReady = structurallyReady && episodes.every((episode) => episode.planResult?.ok === true);
  const planToken = createHash("sha256").update(tokenParts.join("\n")).digest("hex");
  const qualityGate = {
    ok: qualityReady,
    checkedAt: qualityReady ? nowIso() : null,
    checks: [
      { id: "storyboards", label: "分镜结构与镜头连续性", ok: qualityReady },
      { id: "reference_images", label: "角色、场景、道具参考图绑定", ok: qualityReady },
      { id: "storyboard_images", label: "分镜图与生成单元对应关系", ok: qualityReady },
      { id: "video_prompts", label: "最终视频提示词完整性与哈希", ok: qualityReady },
      { id: "model_request", label: "模型参数、素材数量与实时价格", ok: qualityReady },
    ],
  };
  return {
    schemaVersion: REDRAW_BATCH_SCHEMA,
    scope: { type: "episodes", episodes: episodes.map((episode) => episode.episodeId) },
    config: { model: selectedModel, concurrency: resolvedConcurrency },
    episodes,
    executionQueue,
    qualityGate,
    summary: {
      episodeCount: episodes.length, totalUnits, completedUnits, failedUnits, runningUnits,
      remainingUnits,
      totalSeconds: Math.round(totalSeconds * 100) / 100,
      estimatedCost: unknownCostUnits ? null : Math.round(knownCost * 1000) / 1000,
      knownCost: Math.round(knownCost * 1000) / 1000, unknownCostUnits,
      estimatedRemainingCost: remainingUnknownCostUnits ? null : Math.round(remainingKnownCost * 1000) / 1000,
      remainingKnownCost: Math.round(remainingKnownCost * 1000) / 1000,
      remainingUnknownCostUnits,
      structurallyReady, ready: qualityReady, modelPriceLabel: registry?.priceLabel || "价格未知",
    },
    confirmation: {
      required: true,
      planToken,
      scopeLabel: episodes.length ? `${episodes[0].episodeId}${episodes.length > 1 ? `—${episodes[episodes.length - 1].episodeId}` : ""}` : "无剧集",
      confirmedToken: null,
      confirmedAt: null,
    },
    scannedAt: nowIso(),
  };
}

function redact(value, key = "", depth = 0) {
  if (depth > 12) return "[depth-limit]";
  if (/api.?key|token|password|passwd|cookie|authorization|secret/i.test(key)) return "[REDACTED]";
  if (Array.isArray(value)) return value.map((item) => redact(item, "", depth + 1));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k, depth + 1)]));
  if (typeof value === "string" && /bearer\s+[a-z0-9._-]+/i.test(value)) return value.replace(/bearer\s+[a-z0-9._-]+/ig, "Bearer [REDACTED]");
  return value;
}

async function fileMeta(path, root) {
  if (!path || !existsSync(path)) return null;
  const info = await stat(path);
  return { path: rel(root, path), size: info.size, modifiedAt: info.mtime.toISOString(), sha256: info.isFile() ? await fileDigest(path) : undefined };
}

export async function createDiagnosticPackage(root, { appVersion = "", projectId = "", projectName = "", runtime = {} } = {}) {
  const pp = projectPaths(root);
  const batch = await readBatchState(root);
  const project = await readJson(pp.projectJson, {});
  const stage = await readJson(pp.stageState, {});
  const tasks = await readJson(pp.generationTasks, {});
  const artifacts = await readJson(pp.artifacts, {});
  const sourceIndex = await readJson(pp.sourceEpisodeIndex, {});
  const promptFiles = [];
  for (const episode of batch?.episodes || []) {
    for (const key of ["generationUnits", "promptManifest", "preConfirmation"]) {
      const path = episode?.files?.[key] ? resolveProjectPath(root, episode.files[key]) : "";
      const meta = await fileMeta(path, root);
      if (meta) promptFiles.push(meta);
    }
  }
  const report = redact({
    schemaVersion: "xiaofan.diagnostic.v1", generatedAt: nowIso(), appVersion, projectId, projectName,
    note: "已自动隐藏令牌、密码、Cookie 和 Authorization；不包含源视频二进制或完整提示词正文。",
    runtime, project, batch, stage, generationTasks: tasks, artifactSummary: {
      count: Array.isArray(artifacts?.artifacts) ? artifacts.artifacts.length : 0,
      items: (artifacts?.artifacts || []).map((item) => ({ type: item.type, kind: item.kind, path: item.path, status: item.status, updatedAt: item.updatedAt })),
    }, sourceEpisodeIndex: sourceIndex, promptFileMetadata: promptFiles,
  });
  const dir = join(root, "诊断包");
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const out = join(dir, `媒措Moving诊断-${stamp}.json`);
  await atomicWriteJson(out, report);
  return { ok: true, path: out, rel: rel(root, out), report };
}
