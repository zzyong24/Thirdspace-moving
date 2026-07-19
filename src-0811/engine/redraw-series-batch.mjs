// 全剧转绘批量执行器：扫描、干跑计划、确认令牌、全剧门禁、暂停/续跑/安全重试与诊断。
// 只有 execute/resume/retry 且确认令牌匹配时，才可能进入付费生成。
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  batchStatePath,
  buildBatchSnapshot,
  createDiagnosticPackage,
  DEFAULT_BATCH_CONCURRENCY,
  normalizeBatchConcurrency,
  patchBatchState,
  readBatchState,
  scanSourceEpisodes,
} from "./lib/redraw-batch-state.mjs";
import { fetchRelayPricing } from "./lib/model-access.mjs";
import { projectPaths } from "./lib/paths.mjs";
import { registerArtifact } from "./lib/project-state.mjs";
import { applyRelayPricing } from "./lib/task-registry.mjs";
import { probe } from "./lib/ff.mjs";

const ENG = dirname(fileURLToPath(import.meta.url));
const AUTHOR_SCRIPTS = join(ENG, "..", "skills", "drama-redraw", "scripts");

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const value = argv[i];
    if (!value.startsWith("--")) continue;
    const key = value.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

function resultLine(value) { console.log(JSON.stringify(value)); }

export function normalizeExecutionSelection(selection = {}, remainingCount = 0) {
  const mode = ["all", "sample", "custom"].includes(selection?.mode) ? selection.mode : "all";
  const available = Math.max(0, Math.floor(Number(remainingCount) || 0));
  if (mode === "all") return { mode, count: available };
  const requested = mode === "sample" ? 2 : Math.max(1, Math.floor(Number(selection?.count) || 1));
  return { mode, count: Math.min(available, requested) };
}

function rawUnitId(task) { return String(task?.unitId || "").replace(/^EP\d{1,3}::/i, ""); }
function pathInsideRoot(root, candidate) {
  const base = resolve(root);
  const target = resolve(base, String(candidate || ""));
  return target !== base && target.startsWith(base + sep) ? target : "";
}

export function buildEpisodeAssemblyPlans(root, tasks, episodes) {
  const base = resolve(root);
  return (episodes || []).map((episodeId) => {
    const rows = (tasks || []).filter((task) => String(task?.episodeId || "") === String(episodeId))
      .sort((a, b) => rawUnitId(a).localeCompare(rawUnitId(b), undefined, { numeric: true, sensitivity: "base" }));
    const inputs = rows.map((task) => pathInsideRoot(base, task?.outputPath)).filter(Boolean);
    return {
      episodeId: String(episodeId),
      ready: rows.length > 0 && rows.every((task) => task?.status === "completed") && inputs.length === rows.length,
      inputs,
      outputPath: join(base, "结果", "成片", `${episodeId}.mp4`),
      outputRel: `结果/成片/${episodeId}.mp4`,
    };
  });
}

async function assembleCompletedEpisodes(root, tasks, episodes) {
  const plans = buildEpisodeAssemblyPlans(root, tasks, episodes);
  const results = new Array(plans.length);
  let cursor = 0;
  async function worker(workerId) {
    while (true) {
      const index = cursor++;
      if (index >= plans.length) return;
      const plan = plans[index];
      if (!plan.ready || plan.inputs.some((input) => !existsSync(input))) {
        results[index] = { episodeId: plan.episodeId, ok: false, code: "SEGMENTS_INCOMPLETE", path: plan.outputRel };
        continue;
      }
      await mkdir(dirname(plan.outputPath), { recursive: true });
      console.log(`[batch-assemble ${workerId}] ${plan.episodeId}：${plan.inputs.length} 段 → ${plan.outputRel}`);
      // 优先零转码直拼，保持模型原始画质；只有编码/时基不兼容时 assemble 自己才回退统一重编码。
      const run = await runNode(join(ENG, "assemble.mjs"), ["--inputs", plan.inputs.join(","), "--out", plan.outputPath]);
      const meta = run.code === 0 ? await probe(plan.outputPath) : null;
      const ok = run.code === 0 && !!meta?.hasVideo && Number(meta?.duration) > 0;
      results[index] = {
        episodeId: plan.episodeId,
        ok,
        code: ok ? "OK" : run.code === 0 ? "OUTPUT_QA_FAILED" : "ASSEMBLE_FAILED",
        path: plan.outputRel,
        durationSeconds: ok ? Number(meta.duration) : null,
        width: ok ? Number(meta.width) : null,
        height: ok ? Number(meta.height) : null,
        hasAudio: ok ? !!meta.hasAudio : null,
      };
      if (ok) await registerArtifact(root, { type: "video", kind: "final", label: `${plan.episodeId} 成片`, path: plan.outputPath, stage: "final-delivery", status: "ready", meta: results[index] });
    }
  }
  // 拼接是本地免费步骤；最多并行 2 集，避免多路 ffmpeg 重编码抢满客户电脑。
  await Promise.all(Array.from({ length: Math.min(2, Math.max(1, plans.length)) }, (_, index) => worker(index + 1)));
  return results;
}

function isRetrySafeTask(task) {
  const safe = new Set(["pending", "submit_failed", "refunded", "validation_failed", "preparation_failed"]);
  return safe.has(task?.status) || (task?.status === "submitted" && !!task?.taskNo) || (task?.status === "failed" && task?.retrySafe === true);
}

export function selectExecutionTasks(tasks, episodes, selection, action = "execute") {
  const episodeOrder = new Map((episodes || []).map((episodeId, index) => [String(episodeId), index]));
  const candidates = (tasks || []).filter((task) => episodeOrder.has(String(task?.episodeId)) && task?.status !== "completed")
    .filter((task) => action !== "retry" || isRetrySafeTask(task))
    .sort((a, b) => {
      const episodeDiff = (episodeOrder.get(String(a.episodeId)) ?? 0) - (episodeOrder.get(String(b.episodeId)) ?? 0);
      return episodeDiff || rawUnitId(a).localeCompare(rawUnitId(b), undefined, { numeric: true, sensitivity: "base" });
    });
  const normalized = normalizeExecutionSelection(selection, candidates.length);
  return { selection: normalized, tasks: normalized.mode === "all" ? candidates : candidates.slice(0, normalized.count) };
}

export function allocateEpisodeConcurrency(selectedByEpisode, requestedConcurrency) {
  const entries = [...selectedByEpisode.entries()].filter(([, unitIds]) => unitIds.length > 0);
  const cap = normalizeBatchConcurrency(requestedConcurrency);
  if (!entries.length) return { cap, processWorkers: 0, allocations: {} };
  // episode 数量已经超过并发时，每个进程只跑 1 路，由外层 worker 池限制同时进程数。
  if (entries.length >= cap) {
    return { cap, processWorkers: cap, allocations: Object.fromEntries(entries.map(([episodeId]) => [episodeId, 1])) };
  }
  const allocations = Object.fromEntries(entries.map(([episodeId]) => [episodeId, 1]));
  let remaining = cap - entries.length;
  while (remaining > 0) {
    let added = false;
    for (const [episodeId, unitIds] of entries) {
      if (remaining <= 0) break;
      if (allocations[episodeId] >= unitIds.length) continue;
      allocations[episodeId]++;
      remaining--;
      added = true;
    }
    if (!added) break;
  }
  return { cap, processWorkers: entries.length, allocations };
}

function runNode(script, args, { capture = true, env = process.env } = {}) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [script, ...args], {
      windowsHide: true,
      env,
      stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let stdout = "", stderr = "";
    if (capture) {
      child.stdout.on("data", (chunk) => { const text = String(chunk); stdout += text; process.stdout.write(text); });
      child.stderr.on("data", (chunk) => { const text = String(chunk); stderr += text; process.stderr.write(text); });
    }
    child.on("error", (error) => done({ code: -1, stdout, stderr: `${stderr}\n${error.message}` }));
    child.on("close", (code) => done({ code: Number(code ?? -1), stdout, stderr }));
  });
}

function publicState(state) {
  if (!state) return null;
  return {
    ...state,
    confirmation: state.confirmation ? { ...state.confirmation, planToken: state.confirmation.planToken || "" } : null,
  };
}

// 批量计划必须先拿中转站实时价目。这样测试期间中转站新增的视频模型也能正常报价，
// 而不是因为不在软件离线注册表中就被误判成“价格未知”。拉取失败时保留离线兜底，
// 但不会把未知价格当作 0 元继续执行。
export async function refreshRelayPricing({ base = process.env.FANZI_BASE_URL, timeoutMs = 8000, model = "" } = {}) {
  if (!base) return { ok: false, skipped: true, message: "未配置中转站地址，使用离线价格兜底" };
  try {
    const items = await fetchRelayPricing({ base, timeoutMs });
    const changed = applyRelayPricing(items);
    const matched = items.find((item) => String(item?.model_name || item?.id || "") === String(model || ""));
    const selectedPricing = matched ? {
      model_name: String(matched.model_name || matched.id || ""),
      model_price: matched.model_price,
      tags: matched.tags,
      supported_endpoint_types: matched.supported_endpoint_types,
      quota_type: matched.quota_type,
    } : null;
    return {
      ok: true,
      fetchedAt: new Date().toISOString(),
      modelCount: items.length,
      videoModelCount: changed.length,
      changed,
      selectedPricing,
    };
  } catch (error) {
    const message = `中转站实时价格获取失败：${error?.message || error}`;
    console.warn(`[batch-pricing] ${message}`);
    return { ok: false, fetchedAt: new Date().toISOString(), message };
  }
}

function relayPricingEnv(relayPricing) {
  return relayPricing?.selectedPricing
    ? { ...process.env, FANZI_PRICING_SNAPSHOT_JSON: JSON.stringify([relayPricing.selectedPricing]) }
    : process.env;
}

async function scan(root, options = {}) {
  const sourceIndex = await scanSourceEpisodes(root, { probeDuration: options.probeDuration !== false });
  const snapshot = await buildBatchSnapshot(root, options);
  const state = await patchBatchState(root, {
    ...snapshot,
    status: snapshot.summary.ready ? "ready" : "needs_preparation",
    sourceIndex,
    control: { pauseRequested: false },
  }, `扫描源片：${sourceIndex.episodes.length} 集；未重命名或覆盖源文件`);
  return { ok: true, action: "scan", state: publicState(state) };
}

async function plan(root, options = {}) {
  const sourceIndex = await scanSourceEpisodes(root, { probeDuration: options.probeDuration !== false });
  const model = options.model || "";
  const relayPricing = await refreshRelayPricing({ model });
  const planResults = {};
  const concurrency = normalizeBatchConcurrency(options.concurrency, DEFAULT_BATCH_CONCURRENCY);
  let cursor = 0;
  async function worker(workerId) {
    while (true) {
      const index = cursor++;
      if (index >= sourceIndex.episodes.length) return;
      const episode = sourceIndex.episodes[index];
      console.log(`[batch-plan ${workerId}] 干跑 ${episode.episodeId}（不会提交付费任务）`);
      const args = [join(ENG, "redraw-generate.mjs"), "--dir", root, "--episode", episode.episodeId, "--dry-run", "--concurrency", "1"];
      if (model) args.push("--model", model);
      const run = await runNode(args[0], args.slice(1), { env: relayPricingEnv(relayPricing) });
      planResults[episode.episodeId] = {
        ok: run.code === 0,
        exitCode: run.code,
        message: run.code === 0 ? "分镜、参考图、分镜图、最终视频提示词与模型参数全部通过" : (run.stderr || run.stdout).trim().slice(-600),
      };
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, sourceIndex.episodes.length)) }, (_, index) => worker(index + 1)));
  const snapshot = await buildBatchSnapshot(root, { ...options, model, concurrency, planResults });
  const ready = snapshot.summary.ready && Object.values(planResults).every((item) => item.ok);
  const state = await patchBatchState(root, {
    ...snapshot,
    status: ready ? "ready" : "needs_preparation",
    planResults,
    relayPricing,
    confirmation: { ...snapshot.confirmation, confirmedToken: null, confirmedAt: null },
    control: { pauseRequested: false },
  }, ready ? "全剧干跑计划通过，等待用户二次确认" : "全剧干跑计划未通过，未提交付费任务");
  return { ok: true, action: "plan", ready, state: publicState(state) };
}

async function pause(root) {
  const state = await patchBatchState(root, {
    status: "pausing",
    control: { pauseRequested: true, pauseRequestedAt: new Date().toISOString() },
  }, "用户请求暂停；在途付费单元允许完成，不再启动新单元");
  return { ok: true, action: "pause", message: "已请求暂停；当前在途片段保存后停止", state: publicState(state) };
}

async function runFullGate(root) {
  const checks = [
    ["validate-generation-scope.mjs", ["--project-root", root, "--scope", "all", "--stage", "submit"]],
    ["validate-final-prompts.mjs", ["--project-root", root, "--scope", "all"]],
    // 声音绑定已在上一步 prepare-tasks 中按集逐一执行 submit 门禁；作者校验器按 raw unitId 建表，
    // 多集常有同名 unit_01，不能再次跨集聚合后误把别集音频当成当前集。
  ];
  for (const [name, args] of checks) {
    console.log(`[batch-gate] ${name}`);
    const run = await runNode(join(AUTHOR_SCRIPTS, name), args);
    if (run.code !== 0) throw new Error(`${name} 未通过；没有提交任何付费任务`);
  }
}

async function readTasks(root) {
  const path = projectPaths(root).generationTasks;
  if (!existsSync(path)) return [];
  try { return JSON.parse(await readFile(path, "utf8"))?.tasks || []; }
  catch { return []; }
}

export function retryUnitIds(tasks, episodeId) {
  const safe = new Set(["pending", "submit_failed", "refunded", "validation_failed", "preparation_failed"]);
  return tasks.filter((task) => task.episodeId === episodeId && (safe.has(task.status) || (task.status === "submitted" && !!task.taskNo) || (task.status === "failed" && task.retrySafe === true)))
    .map((task) => task.unitId).filter(Boolean);
}

export function deriveFinalBatchStatus(snapshot, { paused = false, results = [] } = {}) {
  if (paused) return "paused";
  if (snapshot?.episodes?.some((episode) => episode?.stage === "needs_reconciliation")) return "needs_reconciliation";
  const summary = snapshot?.summary || {};
  const failedRun = results.some((item) => item && item.code !== 0 && item.code !== 75);
  const incomplete = Number(summary.totalUnits || 0) > Number(summary.completedUnits || 0);
  if (failedRun || Number(summary.failedUnits || 0) > 0 || Number(summary.runningUnits || 0) > 0 || incomplete) return "partial_failed";
  return "completed";
}

async function execute(root, options = {}) {
  const requestedAction = options.action || "execute";
  const suppliedToken = String(options.confirmToken || "");
  const previous = await readBatchState(root);
  const selectedModel = options.model || previous?.config?.model || "";
  const relayPricing = await refreshRelayPricing({ model: selectedModel });
  const current = await buildBatchSnapshot(root, {
    model: selectedModel,
    concurrency: options.concurrency || previous?.config?.concurrency || DEFAULT_BATCH_CONCURRENCY,
    planResults: previous?.planResults || null,
  });
  const plannedToken = previous?.confirmation?.planToken || "";
  if (!suppliedToken || suppliedToken !== plannedToken || suppliedToken !== current.confirmation.planToken) {
    const error = new Error("计划已变化或确认令牌不匹配；请重新生成干跑计划并再次确认范围和费用");
    error.code = "CONFIRMATION_MISMATCH";
    throw error;
  }
  if (!previous?.summary?.ready || previous?.status === "needs_preparation") {
    throw new Error("全剧计划尚未通过；请先补齐缺失项并重新干跑。未提交付费任务");
  }

  const episodes = current.episodes.map((episode) => episode.episodeId);
  const concurrency = normalizeBatchConcurrency(options.concurrency, current.config.concurrency || DEFAULT_BATCH_CONCURRENCY);
  const model = options.model || current.config.model;
  if (!current.qualityGate?.ok) throw new Error("分镜、参考图、分镜图或最终视频提示词尚未全部通过；拒绝进入付费生成");
  if (current.episodes.some((episode) => episode.stage === "needs_reconciliation")) {
    throw new Error("存在状态不明、可能已扣费的片段；请先人工对账，软件不会自动重交");
  }
  await patchBatchState(root, {
    ...current,
    status: "preparing",
    relayPricing,
    confirmation: { ...current.confirmation, confirmedToken: suppliedToken, confirmedAt: new Date().toISOString() },
    control: { pauseRequested: false, resumedAt: requestedAction === "resume" ? new Date().toISOString() : undefined },
  }, `${requestedAction}：确认范围 ${current.confirmation.scopeLabel}，先写完整账本与全剧门禁`);

  // 先并发复查所有集并把任务写入账本，任意一集失败都不会开始付费。
  // initGenerationTasks 会在工程锁内保留已提交 taskNo，几十/几百路也不能把账本回退成 pending。
  let prepareCursor = 0;
  const prepareErrors = [];
  async function prepareWorker() {
    while (true) {
      const index = prepareCursor++;
      if (index >= episodes.length) return;
      const episodeId = episodes[index];
      const args = [join(ENG, "redraw-generate.mjs"), "--dir", root, "--episode", episodeId, "--prepare-tasks", "--dry-run", "--concurrency", "1"];
      if (model) args.push("--model", model);
      const prepared = await runNode(args[0], args.slice(1), { env: relayPricingEnv(relayPricing) });
      if (prepared.code !== 0) prepareErrors.push(episodeId);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, episodes.length)) }, () => prepareWorker()));
  if (prepareErrors.length) throw new Error(`${prepareErrors.join("、")} 任务账本准备失败；未提交任何付费任务`);
  await runFullGate(root);

  const tasks = await readTasks(root);
  const requested = normalizeExecutionSelection({ mode: options.scopeMode, count: options.scopeCount }, current.summary.remainingUnits);
  const chosen = selectExecutionTasks(tasks, episodes, requested, requestedAction);
  const selectedByEpisode = new Map();
  for (const task of chosen.tasks) {
    const episodeId = String(task.episodeId || "");
    if (!selectedByEpisode.has(episodeId)) selectedByEpisode.set(episodeId, []);
    selectedByEpisode.get(episodeId).push(rawUnitId(task));
  }
  const allocation = allocateEpisodeConcurrency(selectedByEpisode, concurrency);
  const selectedCostRows = new Map((current.executionQueue || []).map((item) => [`${item.episodeId}::${item.unitId}`, item]));
  let selectedKnownCost = 0, selectedUnknownCostUnits = 0;
  for (const task of chosen.tasks) {
    const row = selectedCostRows.get(`${task.episodeId}::${rawUnitId(task)}`);
    if (row?.estimatedAdditionalCost == null) selectedUnknownCostUnits++;
    else selectedKnownCost += Number(row.estimatedAdditionalCost) || 0;
  }
  const executionRequest = {
    mode: chosen.selection.mode,
    requestedCount: chosen.selection.count,
    selectedCount: chosen.tasks.length,
    concurrency,
    selectedKnownCost: Math.round(selectedKnownCost * 1000) / 1000,
    selectedUnknownCostUnits,
    selectedEpisodes: [...selectedByEpisode.keys()],
  };
  await patchBatchState(root, {
    status: chosen.tasks.length ? "running" : "completed",
    startedAt: new Date().toISOString(),
    executionRequest,
    control: { pauseRequested: false },
  }, chosen.tasks.length ? `全剧质量门禁通过，本次确认 ${chosen.tasks.length} 段，并发 ${concurrency}` : "没有待生成片段");
  const selectedEpisodes = [...selectedByEpisode.keys()];
  let cursor = 0;
  const results = new Array(selectedEpisodes.length);
  async function worker(workerId) {
    while (true) {
      const index = cursor++;
      if (index >= selectedEpisodes.length) return;
      const episodeId = selectedEpisodes[index];
      const state = await readBatchState(root);
      if (state?.control?.pauseRequested) { results[index] = { episodeId, code: 75, paused: true }; return; }
      const unitIds = selectedByEpisode.get(episodeId) || [];
      const episodeConcurrency = Math.max(1, Number(allocation.allocations[episodeId]) || 1);
      const args = [join(ENG, "redraw-generate.mjs"), "--dir", root, "--episode", episodeId, "--concurrency", String(episodeConcurrency), "--only", unitIds.join(","), "--control-file", batchStatePath(root)];
      if (model) args.push("--model", model);
      console.log(`[batch-worker ${workerId}] ${episodeId}：${unitIds.length} 段，并发 ${episodeConcurrency}`);
      const run = await runNode(args[0], args.slice(1), { env: relayPricingEnv(relayPricing) });
      results[index] = { episodeId, unitCount: unitIds.length, concurrency: episodeConcurrency, code: run.code, paused: run.code === 75 };
      const snapshot = await buildBatchSnapshot(root, { model, concurrency, planResults: previous?.planResults || null });
      await patchBatchState(root, { ...snapshot, executionRequest, status: run.code === 75 ? "paused" : "running" }, `${episodeId} 本次 ${unitIds.length} 段执行结束，退出码 ${run.code}`);
    }
  }
  await Promise.all(Array.from({ length: allocation.processWorkers }, (_, index) => worker(index + 1)));
  const finalSnapshot = await buildBatchSnapshot(root, { model, concurrency, planResults: previous?.planResults || null });
  const isPaused = results.some((item) => item?.paused) || (await readBatchState(root))?.control?.pauseRequested === true;
  const failed = results.filter((item) => item && item.code !== 0 && item.code !== 75).length;
  const selectedAllRemaining = chosen.selection.mode === "all" || chosen.tasks.length >= Number(current.summary.remainingUnits || 0);
  const baseStatus = deriveFinalBatchStatus(finalSnapshot, { paused: isPaused, results });
  let delivery = previous?.delivery || null;
  let deliveryFailed = 0;
  if (baseStatus === "completed") {
    await patchBatchState(root, { status: "assembling", executionRequest }, "全部片段完成，正在本地拼接并检查每集成片");
    const finalTasks = await readTasks(root);
    const finalVideos = await assembleCompletedEpisodes(root, finalTasks, episodes);
    deliveryFailed = finalVideos.filter((item) => !item?.ok).length;
    delivery = {
      status: deliveryFailed ? "failed" : "completed",
      checkedAt: new Date().toISOString(),
      finalVideos,
    };
  }
  const status = deliveryFailed ? "partial_failed" : !isPaused && !failed && !selectedAllRemaining && baseStatus === "partial_failed" ? "ready" : baseStatus;
  const finalState = await patchBatchState(root, {
    ...finalSnapshot,
    status,
    finishedAt: status === "completed" ? new Date().toISOString() : null,
    executionRequest,
    delivery,
    lastRun: { action: requestedAction, selection: chosen.selection, concurrency, results, failed, paused: isPaused, finishedAt: new Date().toISOString() },
  }, status === "completed" ? "全部批次完成，每集成片已拼接并通过可播放检查" : status === "ready" ? `本次 ${chosen.tasks.length} 段已完成，剩余片段等待再次确认` : status === "paused" ? "批次已暂停，可续跑" : status === "needs_reconciliation" ? "批次存在状态不明任务，禁止自动重交，等待人工对账" : deliveryFailed ? `片段已完成，但有 ${deliveryFailed} 集拼接或可播放检查失败` : `批次部分失败：${failed} 集`);
  return { ok: ["completed", "paused", "ready"].includes(status), action: requestedAction, status, results, executionRequest, state: publicState(finalState) };
}

export async function runBatchAction(rootInput, options = {}) {
  const root = resolve(rootInput || "");
  if (!rootInput || !existsSync(root)) throw new Error("项目目录不存在");
  const action = String(options.action || "status").toLowerCase();
  if (action === "scan") return scan(root, options);
  if (action === "plan") return plan(root, options);
  if (action === "pause") return pause(root);
  if (["execute", "resume", "retry"].includes(action)) {
    return execute(root, { ...options, action });
  }
  if (action === "diagnostics") {
    const diagnostics = await createDiagnosticPackage(root, options);
    await patchBatchState(root, { lastDiagnosticPath: diagnostics.rel }, "导出脱敏诊断包");
    return { ok: true, action, path: diagnostics.path, rel: diagnostics.rel };
  }
  const state = await readBatchState(root);
  const snapshot = await buildBatchSnapshot(root, { model: options.model || state?.config?.model || "", planResults: state?.planResults || null });
  return { ok: true, action: "status", state: publicState(state ? { ...snapshot, ...state } : snapshot) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  runBatchAction(args.dir, {
    action: args.action,
    model: args.model,
    concurrency: args.concurrency,
    scopeMode: args["scope-mode"],
    scopeCount: args["scope-count"],
    confirmToken: args["confirm-token"],
    appVersion: args["app-version"],
    projectId: args["project-id"],
    projectName: args["project-name"],
  }).then((value) => {
    resultLine(value);
    if (value?.ok === false) process.exitCode = 1;
  }).catch((error) => {
    resultLine({ ok: false, code: error.code || "BATCH_ERROR", message: error.message });
    process.exitCode = error.code === "CONFIRMATION_MISMATCH" ? 3 : 1;
  });
}
