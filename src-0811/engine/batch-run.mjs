// 通用批量执行器(能力 P0 #6)。照抄 ShotFun
//   D:\ShotFunClaw\agent-skills\shotfun-core\scripts\cli\batch-run.js
// 的业务规则,只把「in-process 调 serviceFn」换成本重建的「spawn 对应引擎脚本」(gen-image /
// gen-video / analyze-video / tts …),端点/目录/账本落点换到本约定。
//
// 与 ShotFun 的对齐点(逐字照抄语义):
//   · items.json = 数组,每项 { capability, args }。★ 本重建把 capability 下放到「每项」,
//     故一个批次可混跑任意 capability(ShotFun 是整批一个 --capability)。
//   · 强制逐项 wait:spawn 引擎脚本并 await 其退出 = 天然 wait(gen-video 自带轮询到完成)。
//   · 并发闸门:createLimiter(concurrency)，默认采用 SHOTFUN_CONCURRENCY 或 30，不设固定软件上限。
//   · partial_failed 汇总:deriveBatchStatus(有成功有失败 → partial_failed)。
//   · ★--resume 按 inputHash 跳过已成功项(防重复扣费):hash 落盘 .shotfun/batch-<name>.json,
//     resume 时把上次 succeeded 的 inputHash 收进 Set,本次同 hash 的项直接跳过、绝不再 spawn。
//   · 单项失败不拖垮整批(runOne 逐项 try/catch);manifest 写失败也不毒化队列(best-effort)。
//
// 烧钱闸:★默认 dry-run(只算计划+总价,绝不 spawn 付费脚本)。要真跑必须显式 --execute。
//
// 用法:
//   node batch-run.mjs --items <items.json|inline-JSON> --dir <WORK_DIR>
//        [--name 批次名]        # hash 账本文件名 .shotfun/batch-<name>.json;缺省取 items 文件名
//        [--concurrency 30]     # 本次同时在途数；可按确认范围设置，不设固定软件上限
//        [--resume]             # 读账本,按 inputHash 跳过已成功项(崩溃续跑防重扣)
//        [--dry-run]            # 只算计划,不 spawn(默认行为;此 flag 仅为显式)
//        [--execute]            # ★真跑付费脚本(不加则永远 dry-run)
//        [--self-test]          # 免费冒烟自测(mock spawn,验 resume/并发/partial_failed)
// 环境:FANZI_BASE_URL/FANZI_KEY(被 spawn 的引擎脚本要)、SHOTFUN_WORK_DIR 兜底 --dir。
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { projectPaths } from "./lib/paths.mjs";
import { CAPABILITIES, getCapability, validateInput, CapabilityValidationError } from "./lib/capability-schema.mjs";
import { estimateCost, registryInfo } from "./lib/task-registry.mjs";

const ENG = dirname(fileURLToPath(import.meta.url));
function arg(n, d) { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }
function hasFlag(n) { return process.argv.includes(`--${n}`); }

// ── 稳定序列化 + hash(照抄 ShotFun workflow-runtime.stableStringify/hashInputs) ──
// key 排序后序列化,保证同参不同 key 顺序 hash 相同 → resume 去重稳。
function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
}
// 对「原始 item(capability + 用户显式 args)」取 hash;不含注入的 state-dir/dir,改 items 文件才漂移。
export function hashItem(item) {
  return createHash("sha256").update(stableStringify({ capability: item?.capability, args: item?.args || {} })).digest("hex");
}

function sanitizeName(s) {
  return String(s || "").trim().replace(/[^A-Za-z0-9._一-龥-]+/g, "-").replace(/^-+|-+$/g, "") || "batch";
}

// ── 账本原子写(tmp+rename,同 project-state) ──
async function atomicWriteJson(path, obj) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}-${Number(process.hrtime.bigint() % 100000n)}`;
  await writeFile(tmp, JSON.stringify(obj, null, 2), "utf8");
  await rename(tmp, path);
}
async function readJsonSafe(path, def) {
  if (!existsSync(path)) return def;
  try { return JSON.parse(await readFile(path, "utf8")); } catch { return def; }
}

// ── 默认引擎执行器:spawn node <entry> <argv>,透传 stdio,await 退出码 = 强制 wait ──
function runEngineDefault(entry, argv) {
  return new Promise((res) => {
    const p = spawn(process.execPath, [join(ENG, entry), ...argv], {
      windowsHide: true, env: process.env, stdio: "inherit",
    });
    p.on("error", (e) => res({ code: -1, error: e.message }));
    p.on("close", (code) => res({ code }));
  });
}

// ── item.args(schema 输入名 → CLI flag)。只映射 schema 声明过的输入名;未知键告警跳过。 ──
//   · flag/boolean:true → 只推 flag;false → 省略。
//   · 空串/undefined/null → 跳过(引擎脚本各自兜底默认)。
//   · 其余 → 推 [flag, String(value)]。
function buildEngineArgv(capId, schema, effArgs) {
  const argv = [];
  const warnings = [];
  for (const [key, val] of Object.entries(effArgs)) {
    const spec = schema.inputs[key];
    if (!spec) { warnings.push(`未知参数 ${key}(${capId} 无此输入),已跳过`); continue; }
    const flag = spec.cli || `--${key}`;
    if (spec.type === "flag" || spec.type === "boolean") { if (val === true) argv.push(flag); continue; }
    if (val === undefined || val === null || val === "") continue;
    argv.push(flag, String(val));
  }
  return { argv, warnings };
}

// ── 注入工程根:有 stateDir/dir 输入位而 item 未给 → 注入 root(等价 ShotFun 的 projectCode 透传) ──
function injectRoot(schema, args, root) {
  const eff = { ...(args || {}) };
  if (schema.inputs.stateDir && eff.stateDir === undefined) eff.stateDir = root;
  if (schema.inputs.dir && (eff.dir === undefined || eff.dir === "")) eff.dir = root;
  return eff;
}

// ── 单项成本估算(仅 paid;video 看秒×v2v 倍率,image/其它看按次;注册表无价返回 null=未知) ──
function estimateItemCost(schema, effArgs) {
  if (!schema.paid) return { free: true, cost: 0 };
  const model = effArgs.model || schema.inputs.model?.default || null;
  if (schema.category === "video") {
    const seconds = Number(effArgs.seconds ?? schema.inputs.seconds?.default ?? 0) || 0;
    const useVideoRef = !!(effArgs.video || effArgs.videos || effArgs.excludeUrl);
    return { model, seconds, useVideoRef, cost: model ? estimateCost(model, { seconds, useVideoRef }) : null };
  }
  // image / text / audio 按次;注册表可能无该模型(如 tts speech-02-hd)→ cost=null
  return { model, cost: model ? estimateCost(model, { calls: 1 }) : null };
}

// ── partial_failed 判定(照抄 ShotFun deriveBatchStatus;succeeded 含 resume 跳过项) ──
function deriveBatchStatus({ total, succeeded, failed }) {
  if (total === 0) return "succeeded";
  if (failed === 0) return "succeeded";
  if (succeeded > 0 && succeeded < total) return "partial_failed";
  return "failed";
}

// ========== 核心:runBatch(可注入 deps.runEngine 供免费自测) ==========
export async function runBatch({ items, root, name = "batch", concurrency = Number(process.env.SHOTFUN_CONCURRENCY || 30), resume = false, dryRun = true, deps = {} } = {}) {
  if (!root) throw new Error("runBatch 缺 root(--dir / SHOTFUN_WORK_DIR)");
  if (!Array.isArray(items) || items.length === 0) throw new Error("--items 必须解析为非空 JSON 数组");
  const runEngine = deps.runEngine || runEngineDefault;
  const pp = projectPaths(root);
  const ledgerPath = deps.ledgerPath || join(pp.internal, `batch-${sanitizeName(name)}.json`);

  // 1) 预处理 + 校验每项(校验失败不拖垮批次,标 invalid 不 spawn)
  const prepared = items.map((item, index) => {
    const p = { index, capability: item?.capability, inputHash: hashItem(item), out: item?.args?.out };
    try {
      const schema = getCapability(item?.capability);
      const effArgs = injectRoot(schema, item?.args, root);
      validateInput(item.capability, effArgs); // 只借它抓 required/enum/条件必填,抛则本项无效
      const { argv, warnings } = buildEngineArgv(item.capability, schema, effArgs);
      const est = estimateItemCost(schema, effArgs);
      return { ...p, valid: true, schema, entry: schema.entry, paid: !!schema.paid, effArgs, argv, warnings, est };
    } catch (e) {
      const errs = e instanceof CapabilityValidationError ? e.errors : [e.message];
      return { ...p, valid: false, validationErrors: errs, warnings: [] };
    }
  });

  // 2) resume:读账本,收集上次 succeeded 的 inputHash → 本次同 hash 直接跳过(防重扣)
  let skipHashes = new Set();
  if (resume) {
    const prev = await readJsonSafe(ledgerPath, null);
    for (const it of prev?.items || []) if (it?.status === "succeeded" && it.inputHash) skipHashes.add(it.inputHash);
  }

  // 3) 计划打印(dry-run 与真跑都打)
  let totalCost = 0, unknownCost = 0;
  console.log(`\n── 批量计划 name=${sanitizeName(name)} 项数=${prepared.length} 并发=${concurrency}${resume ? " [resume]" : ""} ──`);
  for (const it of prepared) {
    if (!it.valid) { console.log(`  #${it.index} ${it.capability || "?"}  ❌无效: ${it.validationErrors.join("; ")}`); continue; }
    if (skipHashes.has(it.inputHash)) { console.log(`  #${it.index} ${it.capability}  ⏭已成功(resume 跳过·不扣费)`); continue; }
    const c = it.est;
    if (c.free) console.log(`  #${it.index} ${it.capability}  免费`);
    else if (c.cost == null) { unknownCost++; console.log(`  #${it.index} ${it.capability}  模型=${c.model || "?"}  ¥未知(注册表无价)`); }
    else { totalCost += c.cost; console.log(`  #${it.index} ${it.capability}  模型=${c.model}${c.seconds != null ? ` ${c.seconds}s${c.useVideoRef ? "·v2v" : ""}` : ""}  ≈¥${c.cost}`); }
    for (const w of it.warnings || []) console.warn(`      ⚠ ${w}`);
  }
  console.log(`  ── 合计 ≈ ¥${Math.round(totalCost * 100) / 100}(积分=元)${unknownCost ? ` + ${unknownCost} 项价未知` : ""}`);

  if (dryRun) {
    console.log("\n[dry-run] 未 spawn 任何脚本、未改账本。确认无误后加 --execute 真跑。");
    const invalid = prepared.filter((p) => !p.valid).length;
    return { ok: invalid === 0, status: invalid ? "failed" : "planned", dryRun: true,
      summary: { total: prepared.length, planned: prepared.length - invalid, invalid, skip: [...skipHashes].length ? prepared.filter((p) => p.valid && skipHashes.has(p.inputHash)).length : 0 },
      ledger: ledgerPath };
  }

  // 4) 真跑:并发闸门 + 逐项 spawn。账本序列化写(避免同 tick tmp-file 抢名),写失败不毒化队列。
  const limit = createLimiter(concurrency);
  const results = new Array(prepared.length);
  let writeQueue = Promise.resolve();
  const persist = () => {
    writeQueue = writeQueue.catch(() => {}).then(() => atomicWriteJson(ledgerPath, {
      version: "batch.v1", name: sanitizeName(name), dir: root, concurrency,
      updatedAt: new Date().toISOString(),
      items: results.filter(Boolean).sort((a, b) => a.index - b.index),
    })).catch((e) => console.error(`[batch-run] 账本写入失败(不影响执行): ${e?.message || e}`));
    return writeQueue;
  };

  await Promise.all(prepared.map((it) => limit(async () => {
    // 无效项:直接记 invalid,不 spawn 不扣费
    if (!it.valid) {
      results[it.index] = { index: it.index, capability: it.capability, status: "invalid", inputHash: it.inputHash, error: it.validationErrors.join("; ") };
      await persist(); return;
    }
    // resume 跳过:carry 成 succeeded(账本保持完整,下次续跑仍认),本次计 skipped
    if (skipHashes.has(it.inputHash)) {
      results[it.index] = { index: it.index, capability: it.capability, status: "succeeded", inputHash: it.inputHash, out: it.out, skipped: true };
      console.log(`[skip] #${it.index} ${it.capability} 已成功(inputHash 命中·不重扣)`);
      await persist(); return;
    }
    // spawn 引擎脚本(强制 wait 到退出)
    console.log(`[run] #${it.index} ${it.capability} → ${it.entry} ${it.argv.join(" ")}`);
    let r;
    try { r = await runEngine(it.entry, it.argv, it); } catch (e) { r = { code: -1, error: e?.message || String(e) }; }
    const okItem = r && r.code === 0;
    results[it.index] = {
      index: it.index, capability: it.capability, inputHash: it.inputHash, out: it.out,
      status: okItem ? "succeeded" : "failed", code: r?.code,
      ...(okItem ? {} : { error: r?.error || `退出码 ${r?.code}` }),
    };
    if (!okItem) console.error(`[fail] #${it.index} ${it.capability} 退出码 ${r?.code}${r?.error ? ` (${r.error})` : ""}(--resume 续跑不重扣已成功项)`);
    await persist();
  })));

  await writeQueue; // 等最后一次账本写完

  // 5) 汇总
  const done = results.filter(Boolean);
  const succeeded = done.filter((r) => r.status === "succeeded");
  const failedList = done.filter((r) => r.status === "failed" || r.status === "invalid");
  const skippedN = done.filter((r) => r.skipped).length;
  const status = deriveBatchStatus({ total: done.length, succeeded: succeeded.length, failed: failedList.length });
  console.log(`\n── 完成:${succeeded.length - skippedN} 生成 / ${skippedN} 跳过 / ${failedList.length} 失败(status=${status})──`);
  return {
    ok: failedList.length === 0, status, dryRun: false, ledger: ledgerPath,
    summary: { total: done.length, succeeded: succeeded.length, skipped: skippedN, failed: failedList.length },
    failures: failedList.map((r) => ({ index: r.index, capability: r.capability, error: r.error })),
    items: done.sort((a, b) => a.index - b.index),
  };
}

// ── 简单并发限制器：并发只受本次确认值和任务总数约束，不伪造中转站上限。──
function createLimiter(concurrency = Number(process.env.SHOTFUN_CONCURRENCY || 30)) {
  const n = Number(concurrency);
  const limit = Math.max(1, Number.isFinite(n) && n > 0 ? Math.floor(n) : 30);
  const queue = [];
  let active = 0;
  const runNext = () => {
    if (active >= limit || queue.length === 0) return;
    active += 1;
    const { task, resolve, reject } = queue.shift();
    Promise.resolve().then(task).then(resolve, reject).finally(() => { active -= 1; runNext(); });
  };
  return (task) => new Promise((resolve, reject) => { queue.push({ task, resolve, reject }); runNext(); });
}

// ── 读 items:--items 值以 [ 或 { 开头当 inline JSON,否则当文件路径读 ──
async function loadItems(spec) {
  const s = String(spec).trim();
  if (s.startsWith("[") || s.startsWith("{")) { const v = JSON.parse(s); return Array.isArray(v) ? v : [v]; }
  const raw = await readFile(s, "utf8");
  const v = JSON.parse(raw);
  return Array.isArray(v) ? v : [v];
}

// ========== CLI ==========
async function main() {
  const root = arg("dir", process.env.SHOTFUN_WORK_DIR);
  const itemsSpec = arg("items");
  if (!root || !itemsSpec) {
    console.error("用法: --items <items.json|inline> --dir <WORK_DIR> [--name 批次名] [--concurrency 30] [--resume] [--execute]");
    console.error("  ★默认 dry-run(只算计划不 spawn);真跑付费脚本必须加 --execute。");
    process.exit(2);
  }
  const items = await loadItems(itemsSpec);
  const defaultName = (itemsSpec.startsWith("[") || itemsSpec.startsWith("{")) ? "batch" : basename(itemsSpec).replace(/\.[^.]+$/, "");
  const name = arg("name", defaultName);
  const concurrency = Number(arg("concurrency", process.env.SHOTFUN_CONCURRENCY || "30")) || 30;
  const resume = hasFlag("resume");
  // 默认 dry-run;--execute 才真跑;显式 --dry-run 强制 dry(即便同时给 --execute 也安全)。
  const dryRun = hasFlag("dry-run") ? true : !hasFlag("execute");

  const result = await runBatch({ items, root, name, concurrency, resume, dryRun });
  if (!result.ok) process.exitCode = 1;
}

// ========== 冒烟自测:node batch-run.mjs --self-test(全 mock,零网络零扣费) ==========
async function selfTest() {
  let pass = 0, fail = 0;
  const ok = (n, c) => { if (c) { pass++; console.log(`  ✅ ${n}`); } else { fail++; console.log(`  ❌ ${n}`); } };
  const { tmpdir } = await import("node:os");
  const { rm } = await import("node:fs/promises");
  const testRoot = join(tmpdir(), `batch-run-selftest-${process.pid}-${Date.now()}`);
  await mkdir(join(testRoot, ".shotfun"), { recursive: true });
  console.log("[batch-run] 冒烟自测(mock spawn·零网络)  root=" + testRoot);

  // mock 引擎执行器:记录调用 + 按 entry 决定成败;并发计数验闸门。
  const makeMock = (failEntries = new Set()) => {
    const calls = [];
    let active = 0, maxActive = 0;
    const runEngine = async (entry, argv, it) => {
      calls.push({ entry, argv, index: it.index });
      active += 1; maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 5)); // 让并发有机会重叠
      active -= 1;
      return { code: failEntries.has(entry) ? 1 : 0 };
    };
    return { runEngine, calls, get maxActive() { return maxActive; } };
  };

  const A = { capability: "image-generate", args: { prompt: "a", out: "生成图/a.png", model: "gpt-image-1.5" } };
  const B = { capability: "image-generate", args: { prompt: "b", out: "生成图/b.png", model: "gpt-image-1.5" } };
  const V = { capability: "video-generate", args: { prompt: "ride", out: "生成视频/v.mp4", model: "SD2.0-720p-fast", seconds: "5", video: "src.mp4" } };

  // 1) dry-run:绝不 spawn
  {
    const m = makeMock();
    const r = await runBatch({ items: [A, B, V], root: testRoot, name: "t1", dryRun: true, deps: { runEngine: m.runEngine } });
    ok("dry-run 不调 runEngine", m.calls.length === 0);
    ok("dry-run status=planned", r.status === "planned");
  }

  // 2) 真跑全成功:两项都 spawn,status=succeeded
  {
    const m = makeMock();
    const r = await runBatch({ items: [A, B], root: testRoot, name: "t2", dryRun: false, concurrency: 1, deps: { runEngine: m.runEngine } });
    ok("execute 两项都 spawn", m.calls.length === 2);
    ok("execute status=succeeded", r.status === "succeeded" && r.summary.succeeded === 2 && r.summary.failed === 0);
    // 账本落盘
    const led = await readJsonSafe(join(testRoot, ".shotfun", "batch-t2.json"), null);
    ok("t2 账本落盘含两条 succeeded", (led?.items || []).filter((x) => x.status === "succeeded").length === 2);
  }

  // 3) ★resume 按 inputHash 跳过已成功项(预置已成功 hash → 不再调)
  {
    const led = join(testRoot, ".shotfun", "batch-t3.json");
    await atomicWriteJson(led, { version: "batch.v1", items: [{ index: 0, status: "succeeded", inputHash: hashItem(A) }] });
    const m = makeMock();
    const r = await runBatch({ items: [A, B], root: testRoot, name: "t3", dryRun: false, resume: true, deps: { runEngine: m.runEngine } });
    const calledIdx = m.calls.map((c) => c.index);
    ok("resume 跳过 A(#0 不 spawn)", !calledIdx.includes(0));
    ok("resume 仍跑 B(#1 spawn)", calledIdx.includes(1) && m.calls.length === 1);
    ok("resume 汇总 skipped=1 succeeded=2", r.summary.skipped === 1 && r.summary.succeeded === 2 && r.summary.failed === 0);
  }

  // 4) partial_failed:一成一败
  {
    const m = makeMock(new Set(["gen-video.mjs"])); // 让 video 失败
    const r = await runBatch({ items: [A, V], root: testRoot, name: "t4", dryRun: false, deps: { runEngine: m.runEngine } });
    ok("partial_failed status", r.status === "partial_failed" && r.summary.succeeded === 1 && r.summary.failed === 1);
  }

  // 5) 无效项(缺必填 out)不 spawn,记 invalid
  {
    const bad = { capability: "image-generate", args: { prompt: "x" } }; // 缺 out
    const m = makeMock();
    const r = await runBatch({ items: [A, bad], root: testRoot, name: "t5", dryRun: false, deps: { runEngine: m.runEngine } });
    ok("无效项不 spawn(只调 1 次)", m.calls.length === 1);
    ok("无效项计 failed", r.summary.failed === 1 && r.status === "partial_failed");
  }

  // 6) 并发闸门:concurrency=1 时 maxActive≤1;concurrency=3 时 >1
  {
    const items = Array.from({ length: 6 }, (_, i) => ({ capability: "image-generate", args: { prompt: String(i), out: `生成图/${i}.png` } }));
    const m1 = makeMock();
    await runBatch({ items, root: testRoot, name: "t6a", dryRun: false, concurrency: 1, deps: { runEngine: m1.runEngine } });
    ok("concurrency=1 → maxActive≤1", m1.maxActive <= 1);
    const m3 = makeMock();
    await runBatch({ items, root: testRoot, name: "t6b", dryRun: false, concurrency: 3, deps: { runEngine: m3.runEngine } });
    ok("concurrency=3 → maxActive∈[2,3]", m3.maxActive >= 2 && m3.maxActive <= 3);
  }

  await rm(testRoot, { recursive: true, force: true }).catch(() => {});
  console.log(`\n[batch-run] 结果: ${pass} 通过 / ${fail} 失败`);
  process.exit(fail === 0 ? 0 : 1);
}

// ── 入口分派 ──
const isMain = import.meta.url === pathToFileURL(process.argv[1] || "").href || process.argv[1]?.endsWith("batch-run.mjs");
if (isMain) {
  if (process.argv.some((a) => a === "--self-test" || a === "--selftest")) {
    selfTest().catch((e) => { console.error("[batch-run] 自测异常:", e.message); process.exit(1); });
  } else {
    main().catch((e) => { console.error("[batch-run] 异常:", e.message); process.exit(1); });
  }
}
