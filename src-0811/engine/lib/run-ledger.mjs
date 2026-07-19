// 统一 runs 账本(落盘 P0 #8 · 对应 docs/文件落地设计-工程态.md §2)。
// runs 只作「审计与恢复」:latest.json/index.jsonl 答"最近跑了什么",steps sidecar 供续跑。
// 面向用户的产物走可见目录 + artifacts.json(见 project-state.mjs),UI 不直接遍历 runs。
//
// 两式 run:
//   ① 工作流式:runId=YYYYMMDD-HHMMSS-<uuid8>,启动即建 manifest + inputs/steps/logs/texts,
//      每步写 steps/<stepId>.json sidecar(taskCode/taskNo/inputHash/resultUrls=续跑去重锚),
//      结束写项目级 project.json/latest.json/index.jsonl(追加一行)。
//   ② 裸下载式:runId=<category>-<uuid8>,只建目录+下载,不写 manifest/steps。
//
// ★铁律:runs 绝不写进 skill 包内。始终优先 SHOTFUN_OUTPUT_DIR(main.cjs 注入);
//   缺失回退 <root>/.shotfun/runs;检测到落点在 skill 包内 → 拒绝并告警。
import { writeFile, mkdir, rename, appendFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { projectPaths } from "./paths.mjs";

// —— 落点决策 ——
export function resolveRunsBase(root) {
  const env = process.env.SHOTFUN_OUTPUT_DIR;
  if (env && !isInSkillPackage(env)) return env;
  if (env && isInSkillPackage(env)) console.error("[run-ledger] ⚠ SHOTFUN_OUTPUT_DIR 指向 skill 包内,拒绝:", env);
  if (root) return projectPaths(root).runsBase;
  const orphan = join(process.env.SHOTFUN_WORK_DIR || process.cwd(), ".shotfun", "orphan-runs");
  console.error("[run-ledger] ⚠ 缺 SHOTFUN_OUTPUT_DIR 且无 root,run 落 orphan:", orphan);
  return orphan;
}
function isInSkillPackage(p) {
  const n = String(p).replace(/\\/g, "/");
  // 命中 ShotFun 的 agent-skills/ 或 rebuild 的 skills/<x>/(shotfun-output|runs) 即视为包内
  return /\/agent-skills\//i.test(n) || /\/skills\/[^/]+\/(shotfun-output|runs)\b/i.test(n);
}

// —— 工具 ——
function ts() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function uuid8() {
  return randomUUID().replace(/-/g, "").slice(0, 8);
}
// 签名 URL 脱敏:去掉 query(OSSAccessKeyId / 令牌等),只留 origin+path。
export function sanitizeUrl(url) {
  try {
    const u = new URL(String(url));
    return u.origin + u.pathname;
  } catch {
    return String(url).split("?")[0];
  }
}
async function atomicWriteJson(path, obj) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}-${Number(process.hrtime.bigint() % 100000n)}`;
  await writeFile(tmp, JSON.stringify(obj, null, 2), "utf8");
  await rename(tmp, path);
}

// ========== ① 工作流式 run ==========
export async function startWorkflowRun({ root, workflow, goal = "", slug = "default", inputs } = {}) {
  const base = resolveRunsBase(root);
  const runId = `${ts()}-${uuid8()}`;
  const projRoot = join(base, "projects", slug);
  const dir = join(projRoot, "runs", runId);
  for (const sub of ["inputs", "steps", "logs", "texts"]) await mkdir(join(dir, sub), { recursive: true });
  const startedAt = new Date().toISOString();
  const manifest = {
    runId, workflow, goal, startedAt,
    status: "running",
    cost: { estimated: 0, currency: "credits", items: [] },
    steps: [],
  };
  if (inputs !== undefined) await atomicWriteJson(join(dir, "inputs", "input.json"), inputs);
  await atomicWriteJson(join(dir, "manifest.json"), manifest);

  const logPath = join(dir, "logs", "run.jsonl");
  const state = { manifest, dir, projRoot, base };

  return {
    runId,
    dir,
    // 逐事件日志
    async log(event) {
      await appendFile(logPath, JSON.stringify({ t: new Date().toISOString(), ...event }) + "\n", "utf8");
    },
    // 每步 sidecar:续跑与去重的锚
    async step(stepId, { taskCode, taskNo, inputHash, resultUrls, status = "ok", pricePerCall, registryId, ...rest } = {}) {
      const side = { stepId, taskCode, taskNo, inputHash, status,
        resultUrls: (resultUrls || []).map(sanitizeUrl), updatedAt: new Date().toISOString(), ...rest };
      await atomicWriteJson(join(dir, "steps", `${stepId}.json`), side);
      state.manifest.steps.push(stepId);
      if (pricePerCall != null) {
        state.manifest.cost.items.push({ registryId: registryId || taskCode, pricePerCall });
        state.manifest.cost.estimated = state.manifest.cost.items.reduce((s, it) => s + (Number(it.pricePerCall) || 0), 0);
      }
      await atomicWriteJson(join(dir, "manifest.json"), state.manifest);
      return side;
    },
    // 写文本产物到 texts/,只回相对路径(契约:文本禁内联)
    async text(name, content) {
      const rel = join("texts", `${name}.txt`);
      await writeFile(join(dir, rel), typeof content === "string" ? content : JSON.stringify(content, null, 2), "utf8");
      return rel;
    },
    // 收尾:写 manifest 终态 + 项目级 project.json/latest.json/index.jsonl
    async finish({ status = "ok", userArtifacts = [] } = {}) {
      const finishedAt = new Date().toISOString();
      state.manifest.status = status;
      state.manifest.finishedAt = finishedAt;
      const arts = userArtifacts.map((a) => ({ ...a, url: a.url ? sanitizeUrl(a.url) : undefined }));
      state.manifest.userArtifacts = arts;
      await atomicWriteJson(join(dir, "manifest.json"), state.manifest);
      // 项目级三件
      await atomicWriteJson(join(projRoot, "project.json"), { slug, updatedAt: finishedAt });
      const summary = {
        ok: status === "ok", status, runId, workflow, goal,
        outputDir: dir, manifest: join(dir, "manifest.json"),
        userArtifacts: arts, startedAt, finishedAt, createdAt: startedAt,
      };
      await atomicWriteJson(join(projRoot, "latest.json"), summary);
      await appendFile(join(projRoot, "index.jsonl"), JSON.stringify(summary) + "\n", "utf8");
      return summary;
    },
  };
}

// ========== ② 裸下载式 run ==========
export async function startBareDownloadRun({ root, category, slug = "default" } = {}) {
  if (!["image", "video", "subtitle", "audio"].includes(category)) throw new Error(`裸下载 category 非法: ${category}`);
  const base = resolveRunsBase(root);
  const runId = `${category}-${uuid8()}`;
  const dir = join(base, "projects", slug, "runs", runId);
  for (const sub of ["inputs", "images", "videos", "audio", "texts", "logs", "steps"]) await mkdir(join(dir, sub), { recursive: true });
  return {
    runId,
    dir,
    // 把已下载的本地文件登记进来(不写 manifest,契约:裸下载账本)
    subdir(kind) {
      const map = { image: "images", video: "videos", audio: "audio", subtitle: "videos" };
      return join(dir, map[kind] || "videos");
    },
  };
}
