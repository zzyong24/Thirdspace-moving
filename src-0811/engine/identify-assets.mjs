#!/usr/bin/env node
// 媒措Moving本地基础资产识别：替代作者服务器未随包提供的角色/场景/道具 taskCode。
// 默认只编译提示词计划，不联网；--execute 才调用当前模型服务文本模型。

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
} from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseModelJson } from "./lib/json-result.mjs";

const ENGINE_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_SKILLS_DIR = resolve(ENGINE_DIR, "..", "skills");
const LOCAL_RUN_ROOT = ".shotfun/runs/asset_identification/local";
const TRACE_ROOT = ".shotfun/runs/asset_identification";
const INPUT_EXTENSIONS = new Set([".txt", ".md", ".json"]);

export const XIAOFAN_ASSET_TASK_CODES = Object.freeze({
  zh: {
    character: "xiaofan_character_design_v1",
    scene: "xiaofan_set_design_v1",
    prop: "xiaofan_prop_design_v1",
  },
  en: {
    character: "xiaofan_character_design_v1_en",
    scene: "xiaofan_set_design_v1_en",
    prop: "xiaofan_prop_design_v1_en",
  },
});

export const ASSET_KIND_CONFIG = Object.freeze({
  character: {
    label: "角色",
    outputKey: "characters",
    outputPath: "资产/角色/角色定义.json",
    legacyPaths: ["assets/script/step1_out.json", "assets/characters/character_definitions.json"],
    promptStem: "character",
    alternativeKeys: ["characterVariants", "roles", "角色"],
  },
  scene: {
    label: "场景",
    outputKey: "scenes",
    outputPath: "资产/场景/场景定义.json",
    legacyPaths: ["assets/script/sets.json"],
    promptStem: "scene",
    alternativeKeys: ["sets", "environments", "场景"],
  },
  prop: {
    label: "道具",
    outputKey: "props",
    outputPath: "资产/道具/道具定义.json",
    legacyPaths: ["assets/script/props.json"],
    promptStem: "prop",
    alternativeKeys: ["prop_assets", "items", "道具"],
  },
});

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error?.stack || error?.message || String(error));
    process.exitCode = 1;
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (flag(args, "help")) {
    printHelp();
    return;
  }
  const projectRoot = resolve(first(args, "dir") || process.env.SHOTFUN_WORK_DIR || process.cwd());
  const kinds = normalizeKinds(first(args, "kind") || first(args, "kinds") || "all");
  const language = normalizeLanguage(first(args, "language") || first(args, "script-language") || readScriptLanguage(projectRoot));
  const model = text(process.env.SHOTFUN_CHAT_MODEL || first(args, "model") || "");
  const sourcePaths = values(args, "source").flatMap(splitCommaValues);
  const execute = flag(args, "execute");
  const applyResponses = flag(args, "apply-responses");
  if (execute && applyResponses) throw new Error("--execute 与 --apply-responses 只能选择一个");

  const prepared = prepareAssetIdentification({
    projectRoot,
    kinds,
    language,
    model,
    sourcePaths,
    skillsDir: first(args, "skills-dir") || process.env.SHOTFUN_SKILLS_DIR || DEFAULT_SKILLS_DIR,
    chunkChars: positiveInt(first(args, "chunk-chars"), 60_000, 10_000, 200_000),
  });

  if (!execute && !applyResponses) {
    console.log(JSON.stringify({
      ok: true,
      status: "planned",
      dryRun: true,
      paidCalls: 0,
      runId: prepared.runId,
      planPath: prepared.planPath,
      sourceFiles: prepared.source.files,
      sourceChunks: prepared.source.chunks.length,
      jobs: prepared.jobs.map(publicJob),
      next: "当前会话生成 responsePath 对应 JSON 后加 --apply-responses，或确认文本模型调用后加 --execute。",
    }, null, 2));
    return;
  }

  const result = await runPreparedAssetIdentification(prepared, {
    execute,
    applyResponses,
    preserveExisting: !flag(args, "replace"),
    concurrency: positiveInt(first(args, "concurrency"), Number(process.env.SHOTFUN_CONCURRENCY || 30), 1, Number.MAX_SAFE_INTEGER),
    maxTokens: positiveInt(first(args, "max-tokens"), 12_000, 1_000, 32_000),
    timeoutMs: positiveInt(first(args, "timeout-sec"), 180, 30, 600) * 1000,
    baseUrl: process.env.FANZI_BASE_URL || "",
    apiKey: process.env.FANZI_KEY || "",
  });
  console.log(JSON.stringify(result, null, 2));
}

export function prepareAssetIdentification({
  projectRoot,
  kinds = ["character", "scene", "prop"],
  language = "zh",
  model = "",
  sourcePaths = [],
  skillsDir = DEFAULT_SKILLS_DIR,
  chunkChars = 60_000,
} = {}) {
  const root = resolve(required(projectRoot, "projectRoot"));
  const normalizedKinds = normalizeKinds(kinds);
  const normalizedLanguage = normalizeLanguage(language);
  const source = discoverAssetSource(root, sourcePaths);
  const chunks = splitSourceText(source.content, chunkChars);
  const projectContext = readProjectContext(root);
  const existing = Object.fromEntries(normalizedKinds.map((kind) => [kind, readExistingRecords(root, kind)]));
  const templates = Object.fromEntries(normalizedKinds.map((kind) => {
    const path = resolve(skillsDir, "drama-gen", "prompts", "xiaofan-asset-identification", `${ASSET_KIND_CONFIG[kind].promptStem}.${normalizedLanguage}.md`);
    if (!existsSync(path)) throw new Error(`缺媒措Moving资产提示词模板: ${path}`);
    return [kind, { path, text: readFileSync(path, "utf8") }];
  }));
  const sourceSha256 = sha256(source.content);
  const templateSha256 = Object.fromEntries(Object.entries(templates).map(([kind, item]) => [kind, sha256(item.text)]));
  const runId = sha256(stableJson({
    schema: "xiaofan.asset-identification.v1",
    sourceSha256,
    templateSha256,
    language: normalizedLanguage,
    kinds: normalizedKinds,
    model: text(model),
    chunkChars,
  })).slice(0, 16);
  const runDir = join(root, LOCAL_RUN_ROOT, runId);
  mkdirSync(runDir, { recursive: true });

  const jobs = [];
  for (const kind of normalizedKinds) {
    for (let index = 0; index < chunks.length; index += 1) {
      const prompt = renderAssetIdentificationPrompt({
        template: templates[kind].text,
        kind,
        language: normalizedLanguage,
        projectContext,
        existingRecords: existing[kind].records,
        sourceText: chunks[index],
        chunkIndex: index,
        chunkCount: chunks.length,
      });
      const jobId = `${kind}-${String(index + 1).padStart(3, "0")}`;
      const promptPath = join(runDir, `${jobId}.prompt.txt`);
      const responsePath = join(runDir, `${jobId}.response.json`);
      const statePath = join(runDir, `${jobId}.state.json`);
      writeFileSync(promptPath, prompt, "utf8");
      jobs.push({
        jobId,
        kind,
        language: normalizedLanguage,
        model: text(model),
        chunkIndex: index,
        chunkCount: chunks.length,
        prompt,
        promptPath,
        promptSha256: sha256(prompt),
        responsePath,
        statePath,
      });
    }
  }

  const planPath = join(runDir, "plan.json");
  const plan = {
    schemaVersion: "xiaofan.asset-identification-plan.v1",
    runId,
    projectRoot: root,
    language: normalizedLanguage,
    model: text(model) || null,
    sourceKind: source.kind,
    sourceFiles: source.files,
    sourceSha256,
    chunkCount: chunks.length,
    chunkChars,
    kinds: normalizedKinds,
    jobs: jobs.map(publicJob),
    networkSubmitted: false,
  };
  atomicWriteJson(planPath, plan);
  return {
    ...plan,
    planPath,
    runDir,
    source: { ...source, chunks, sourceSha256 },
    projectContext,
    existing,
    templates,
    jobs,
  };
}

export async function runPreparedAssetIdentification(prepared, options = {}, deps = {}) {
  if (!prepared?.jobs?.length) throw new Error("资产识别计划没有任务");
  const execute = options.execute === true;
  const applyResponses = options.applyResponses === true;
  if (execute === applyResponses) throw new Error("必须且只能选择 execute 或 applyResponses");
  if (execute && !prepared.model) throw new Error("缺文本模型；请传 --model 或配置 SHOTFUN_CHAT_MODEL");
  if (execute && (!text(options.baseUrl) || !text(options.apiKey))) {
    throw new Error("缺 FANZI_BASE_URL/FANZI_KEY，未提交任何文本模型请求");
  }
  if (execute && /(^|\.)shotfun\.cn|open\.shotfun/i.test(text(options.baseUrl))) {
    throw new Error("禁止把媒措Moving等效资产任务提交到旧 ShotFun Provider");
  }

  const runJob = async (job) => {
    if (applyResponses) return parseResponseFile(job);
    if (existsSync(job.responsePath)) {
      try {
        const cached = parseResponseFile(job);
        return { ...cached, resumed: true };
      } catch {
        // 缓存损坏时保留文件并报错，不自动二次付费提交。
        throw new Error(`${job.jobId} 已有响应文件但无效；请修复/移走后再决定是否重新提交`);
      }
    }
    const requestId = `xiaofan-asset-${sha256(`${job.promptSha256}:${job.model}`).slice(0, 24)}`;
    atomicWriteJson(job.statePath, {
      schemaVersion: "xiaofan.asset-identification-job.v1",
      status: "submitting",
      jobId: job.jobId,
      kind: job.kind,
      model: job.model,
      requestId,
      promptSha256: job.promptSha256,
      startedAt: new Date().toISOString(),
    });
    try {
      const response = await callRelayTextModel({
        baseUrl: options.baseUrl,
        apiKey: options.apiKey,
        model: job.model,
        prompt: job.prompt,
        requestId,
        maxTokens: options.maxTokens,
        timeoutMs: options.timeoutMs,
        fetchImpl: deps.fetch || fetch,
      });
      const parsed = parseAssetResponse(job.kind, response.text);
      atomicWriteJson(job.responsePath, { [ASSET_KIND_CONFIG[job.kind].outputKey]: parsed.records });
      atomicWriteJson(job.statePath, {
        schemaVersion: "xiaofan.asset-identification-job.v1",
        status: "completed",
        jobId: job.jobId,
        kind: job.kind,
        model: job.model,
        requestId,
        promptSha256: job.promptSha256,
        responseSha256: sha256(response.text),
        repairedJson: parsed.repaired,
        repairRisk: parsed.risk,
        completedAt: new Date().toISOString(),
      });
      return { job, records: parsed.records, resumed: false, repaired: parsed.repaired, risk: parsed.risk };
    } catch (error) {
      atomicWriteJson(job.statePath, {
        schemaVersion: "xiaofan.asset-identification-job.v1",
        status: "failed",
        jobId: job.jobId,
        kind: job.kind,
        model: job.model,
        requestId,
        promptSha256: job.promptSha256,
        error: error?.message || String(error),
        failedAt: new Date().toISOString(),
        retryPolicy: "manual-only-no-automatic-resubmit",
      });
      throw error;
    }
  };

  const jobResults = await mapLimit(prepared.jobs, options.concurrency || 3, runJob);
  const outputs = [];
  for (const kind of prepared.kinds) {
    const generated = mergeGeneratedRecords(jobResults.filter((item) => item.job.kind === kind).flatMap((item) => item.records));
    const records = options.preserveExisting === false
      ? generated
      : appendNewRecords(prepared.existing[kind].records, generated);
    const payload = { [ASSET_KIND_CONFIG[kind].outputKey]: records };
    const outputPath = join(prepared.projectRoot, ASSET_KIND_CONFIG[kind].outputPath);
    atomicWriteJson(outputPath, payload);
    const tracePath = writeAssetTrace(prepared, kind, payload, {
      model: prepared.model,
      generatedCount: generated.length,
      totalCount: records.length,
      resumedJobs: jobResults.filter((item) => item.job.kind === kind && item.resumed).length,
    });
    outputs.push({ kind, outputPath, tracePath, generatedCount: generated.length, totalCount: records.length });
  }
  const result = {
    ok: true,
    status: "completed",
    runId: prepared.runId,
    mode: execute ? "relay-text-model" : "current-session-responses",
    model: execute ? prepared.model : null,
    submittedCalls: execute ? jobResults.filter((item) => !item.resumed).length : 0,
    resumedCalls: jobResults.filter((item) => item.resumed).length,
    sourceFiles: prepared.source.files,
    outputs,
  };
  atomicWriteJson(join(prepared.runDir, "result.json"), result);
  return result;
}

export function renderAssetIdentificationPrompt({
  template,
  kind,
  language,
  projectContext,
  existingRecords,
  sourceText,
  chunkIndex = 0,
  chunkCount = 1,
}) {
  const config = ASSET_KIND_CONFIG[kind];
  if (!config) throw new Error(`不支持资产类型: ${kind}`);
  return [
    String(template || "").trim(),
    "",
    "# Runtime production context",
    `assetKind: ${kind}`,
    `outputKey: ${config.outputKey}`,
    `language: ${language}`,
    `sourceChunk: ${chunkIndex + 1}/${chunkCount}`,
    chunkCount > 1
      ? "Only identify assets evidenced in this chunk. Repeated assets from neighboring chunks are allowed and will be deterministically merged."
      : "Identify all qualifying assets in the supplied source.",
    "",
    "## Confirmed project configuration",
    JSON.stringify(projectContext || {}, null, 2),
    "",
    `## Existing ${config.label} definitions (do not duplicate)`,
    JSON.stringify(existingRecords || [], null, 2),
    "",
    "## Screenplay/source evidence",
    String(sourceText || "").trim(),
    "",
    `Return one JSON object with the single top-level key \"${config.outputKey}\".`,
  ].join("\n");
}

export function parseAssetResponse(kind, rawText) {
  const config = ASSET_KIND_CONFIG[kind];
  if (!config) throw new Error(`不支持资产类型: ${kind}`);
  const parsed = parseModelJson(rawText, { requireKeys: [config.outputKey] });
  if (!parsed.ok) throw new Error(`${config.label}模型结果不是有效契约 JSON: ${parsed.error}`);
  const records = normalizeAssetPayload(kind, parsed.data);
  const errors = validateAssetRecords(kind, records);
  if (errors.length) throw new Error(`${config.label}资产定义未通过质量门禁: ${errors.slice(0, 8).join("；")}`);
  return { records, repaired: parsed.repaired, risk: parsed.risk };
}

export function normalizeAssetPayload(kind, payload) {
  const config = ASSET_KIND_CONFIG[kind];
  if (!config) throw new Error(`不支持资产类型: ${kind}`);
  const records = extractAssetList(kind, payload);
  return records.filter(isObject).map((record) => normalizeAssetRecord(kind, record)).filter((record) => record.name);
}

function extractAssetList(kind, payload) {
  const config = ASSET_KIND_CONFIG[kind];
  if (!config) throw new Error(`不支持资产类型: ${kind}`);
  let source = payload;
  for (const wrapper of ["data", "result", "output"]) {
    if (isObject(source?.[wrapper])) source = source[wrapper];
  }
  let records = Array.isArray(source) ? source : source?.[config.outputKey];
  if (!Array.isArray(records)) {
    for (const key of config.alternativeKeys) {
      if (Array.isArray(source?.[key])) {
        records = source[key];
        break;
      }
    }
  }
  if (!Array.isArray(records)) records = [];
  return records;
}

export function validateAssetRecords(kind, records) {
  if (!Array.isArray(records)) return ["资产列表不是数组"];
  const errors = [];
  const names = new Set();
  records.forEach((record, index) => {
    const at = `${kind}[${index}]`;
    const key = identityKey(record.name);
    if (!key) errors.push(`${at} 缺 name`);
    else if (names.has(key)) errors.push(`${at} name 重复: ${record.name}`);
    else names.add(key);
    if (!Array.isArray(record.sourceEvidence) || !record.sourceEvidence.some(text)) errors.push(`${at} 缺 sourceEvidence`);
    if (kind === "character") {
      if (text(record.description).length < 24) errors.push(`${at} description 过短`);
      if (text(record.background).length < 8) errors.push(`${at} background 过短`);
      if (record.is_human_shape !== false && text(record.clothing).length < 20) errors.push(`${at} 人形角色 clothing 过短`);
      if (text(record.identityLock).length < 12) errors.push(`${at} identityLock 过短`);
    } else if (kind === "scene") {
      if (!text(record.type)) errors.push(`${at} 缺 type`);
      if (!text(record.status)) errors.push(`${at} 缺 status`);
      if (text(record.description).length < 40) errors.push(`${at} description 过短`);
      if (/(人物|角色|人群|行人|\b(?:people|person|crowd)\b)/i.test(text(record.description))) errors.push(`${at} 空场 description 疑似含人物`);
    } else if (kind === "prop") {
      if (!text(record.category)) errors.push(`${at} 缺 category`);
      if (text(record.background).length < 8) errors.push(`${at} background 过短`);
      if (text(record.storyFunction).length < 6) errors.push(`${at} storyFunction 过短`);
      if (text(record.description).length < 40) errors.push(`${at} description 过短`);
    }
  });
  return errors;
}

export function discoverAssetSource(projectRoot, explicitSources = []) {
  const root = resolve(required(projectRoot, "projectRoot"));
  const explicit = array(explicitSources).map((item) => isAbsolute(item) ? resolve(item) : resolve(root, item));
  const groups = explicit.length
    ? [{ kind: "explicit", paths: explicit.flatMap(collectInputFiles) }]
    : [
        { kind: "source-screenplay", paths: collectInputFiles(join(root, "剧本", "原剧本")) },
        { kind: "screenplay", paths: collectInputFiles(join(root, "剧本"), { recursive: false }) },
        { kind: "legacy-source-screenplay", paths: collectInputFiles(join(root, "assets", "source_scripts")) },
        { kind: "legacy-pre-clipped", paths: collectInputFiles(join(root, "assets", "pre_clipped")) },
        { kind: "storyboard-fallback", paths: collectInputFiles(join(root, "分镜")) },
      ];
  for (const group of groups) {
    const files = unique(group.paths).filter(existsSync).sort((a, b) => a.localeCompare(b, "zh-Hans-CN", { numeric: true }));
    const parts = files.map((path) => ({ path, text: safeRead(path) })).filter((item) => item.text.trim());
    if (!parts.length) continue;
    return {
      kind: group.kind,
      files: parts.map((item) => portable(relative(root, item.path))),
      content: parts.map((item) => `===== SOURCE: ${portable(relative(root, item.path))} =====\n${item.text.trim()}`).join("\n\n"),
    };
  }
  throw new Error("未找到可用剧本/分镜源文件；请传 --source 或先导入剧本");
}

export function splitSourceText(content, maxChars = 60_000, overlapChars = 1_200) {
  const source = String(content || "").trim();
  if (!source) throw new Error("剧本源文本为空");
  if (source.length <= maxChars) return [source];
  const chunks = [];
  let start = 0;
  while (start < source.length) {
    let end = Math.min(source.length, start + maxChars);
    if (end < source.length) {
      const paragraph = source.lastIndexOf("\n\n", end);
      if (paragraph > start + Math.floor(maxChars * 0.55)) end = paragraph;
    }
    chunks.push(source.slice(start, end).trim());
    if (end >= source.length) break;
    const next = Math.max(start + 1, end - Math.min(overlapChars, Math.floor(maxChars * 0.1)));
    start = next;
  }
  return chunks.filter(Boolean);
}

async function callRelayTextModel({ baseUrl, apiKey, model, prompt, requestId, maxTokens = 12_000, timeoutMs = 180_000, fetchImpl }) {
  const base = text(baseUrl).replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetchImpl(`${base}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": requestId,
        "X-Client-Request-Id": requestId,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: "Follow the supplied production contract exactly. Return only the requested JSON object." },
          { role: "user", content: prompt },
        ],
        max_tokens: maxTokens,
      }),
    });
  } catch (error) {
    if (error?.name === "AbortError") throw new Error(`文本模型请求超过 ${Math.round(timeoutMs / 1000)} 秒；状态未知，禁止自动重交`);
    throw new Error(`文本模型请求失败: ${error?.message || error}`);
  } finally {
    clearTimeout(timer);
  }
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { body = raw; }
  if (!response.ok) {
    const message = text(body?.error?.message || body?.message || (typeof body === "string" ? body : "")).slice(0, 400);
    throw new Error(`文本模型 HTTP ${response.status}: ${message || "上游未返回错误详情"}`);
  }
  const reply = extractReplyText(body);
  if (!reply) throw new Error("文本模型成功响应但没有可解析正文");
  return { text: reply, body };
}

function parseResponseFile(job) {
  if (!existsSync(job.responsePath)) throw new Error(`缺响应文件: ${job.responsePath}`);
  const parsed = parseAssetResponse(job.kind, readFileSync(job.responsePath, "utf8"));
  return { job, records: parsed.records, resumed: false, repaired: parsed.repaired, risk: parsed.risk };
}

function writeAssetTrace(prepared, kind, payload, summary) {
  const outputPath = ASSET_KIND_CONFIG[kind].outputPath;
  const taskCode = XIAOFAN_ASSET_TASK_CODES[prepared.language][kind];
  const tracePath = join(prepared.projectRoot, TRACE_ROOT, `${compactTimestamp()}-${kind}-${prepared.runId}.json`);
  atomicWriteJson(tracePath, {
    schemaVersion: 1,
    kind,
    outputPath,
    taskCode,
    equivalentOf: prepared.language === "en"
      ? { character: "llm_character_design_new_en", scene: "llm_set_design_en", prop: "llm_prop_design_en" }[kind]
      : { character: "character_design_new", scene: "set_design", prop: "prop_design" }[kind],
    implementation: "xiaofan-local-equivalent-v1",
    model: summary.model || null,
    sourceKind: prepared.source.kind,
    sourcePaths: prepared.source.files,
    sourceSha256: prepared.source.sourceSha256,
    promptFile: `prompts/xiaofan-asset-identification/${ASSET_KIND_CONFIG[kind].promptStem}.${prepared.language}.md`,
    promptSha256: sha256(prepared.templates[kind].text),
    payloadSha256: sha256(`${JSON.stringify(payload, null, 2)}\n`),
    generatedCount: summary.generatedCount,
    totalCount: summary.totalCount,
    resumedJobs: summary.resumedJobs,
    wroteAt: new Date().toISOString(),
    writer: "engine/identify-assets.mjs",
  });
  return tracePath;
}

function normalizeAssetRecord(kind, record) {
  if (kind === "character") {
    const canonical = Array.isArray(record.variants)
      ? record.variants.find((item) => item?.isCanonical) || record.variants[0] || {}
      : {};
    return compact({
      name: text(record.name || record.baseName || record.role_name || record.characterName),
      aliases: stringArray(record.aliases || record.alias),
      is_human_shape: booleanValue(record.is_human_shape ?? record.isHumanShape, true),
      description: text(record.description || canonical.description || canonical.visualInference || canonical.prompt || record.prompt),
      background: text(record.background || [record.personality, record.familyCondition, record.eraBackground].filter(text).join("；")),
      clothing: text(record.clothing || canonical.clothing || canonical.wardrobe || ""),
      sourceEvidence: stringArray(record.sourceEvidence || canonical.sourceEvidence || record.novelReference),
      identityLock: text(record.identityLock || canonical.identityLock || record.identity_lock),
    });
  }
  if (kind === "scene") {
    return compact({
      name: text(record.name || record.scene_name || record.set_name),
      aliases: stringArray(record.aliases || record.alias),
      type: text(record.type || record.sceneType),
      status: text(record.status || record.state),
      description: text(record.description || record.visualDescription || record.prompt),
      sourceEvidence: stringArray(record.sourceEvidence || record.novelReference),
      spatialLayout: text(record.spatialLayout || record.spatial_layout),
      fixedElements: stringArray(record.fixedElements || record.fixed_elements),
      lighting: text(record.lighting),
    });
  }
  return compact({
    name: text(record.name || record.prop_name || record.propName),
    aliases: stringArray(record.aliases || record.alias),
    category: text(record.category || "other"),
    background: text(record.background || record.context),
    description: text(record.description || record.visualDescription || record.prompt),
    sourceEvidence: stringArray(record.sourceEvidence || record.novelReference),
    storyFunction: text(record.storyFunction || record.story_function || record.function),
  });
}

function mergeGeneratedRecords(records) {
  const merged = new Map();
  for (const record of records) {
    const key = identityKey(record.name);
    if (!key) continue;
    const prior = merged.get(key);
    if (!prior) {
      merged.set(key, record);
      continue;
    }
    const preferred = recordScore(record) > recordScore(prior) ? record : prior;
    const other = preferred === record ? prior : record;
    merged.set(key, {
      ...other,
      ...preferred,
      aliases: unique([...stringArray(prior.aliases), ...stringArray(record.aliases)]),
      sourceEvidence: unique([...stringArray(prior.sourceEvidence), ...stringArray(record.sourceEvidence)]),
    });
  }
  return [...merged.values()];
}

function appendNewRecords(existing, generated) {
  const output = array(existing).filter(isObject).map(clone);
  const keys = new Set(output.flatMap((record) => [assetRecordName(record), ...(Array.isArray(record.aliases) ? record.aliases : [])]).map(identityKey).filter(Boolean));
  for (const record of generated) {
    const recordKeys = [record.name, ...stringArray(record.aliases)].map(identityKey).filter(Boolean);
    if (recordKeys.some((key) => keys.has(key))) continue;
    output.push(record);
    recordKeys.forEach((key) => keys.add(key));
  }
  return output;
}

function readExistingRecords(projectRoot, kind) {
  const config = ASSET_KIND_CONFIG[kind];
  for (const relativePath of [config.outputPath, ...config.legacyPaths]) {
    const path = join(projectRoot, relativePath);
    if (!existsSync(path)) continue;
    try {
      return { path: relativePath, records: extractAssetList(kind, JSON.parse(readFileSync(path, "utf8"))).filter(isObject).map(clone) };
    } catch {
      throw new Error(`已有${config.label}定义无法解析: ${path}`);
    }
  }
  return { path: null, records: [] };
}

function assetRecordName(record) {
  return text(
    record?.name ?? record?.canonical_name ?? record?.character_name ?? record?.characterName ??
    record?.role_name ?? record?.roleName ?? record?.scene_name ?? record?.sceneName ??
    record?.set_name ?? record?.setName ?? record?.prop_name ?? record?.propName ?? record?.id,
  );
}

function readProjectContext(projectRoot) {
  for (const relativePath of [".shotfun/project.json", "project.json", "项目配置.json"]) {
    const path = join(projectRoot, relativePath);
    if (!existsSync(path)) continue;
    try { return sanitizeContext(JSON.parse(readFileSync(path, "utf8"))); } catch { continue; }
  }
  return {};
}

function readScriptLanguage(projectRoot) {
  const context = readProjectContext(projectRoot);
  return context?.projectConfig?.scriptLanguage || context?.scriptLanguage || context?.language || "zh";
}

function sanitizeContext(value, depth = 0) {
  if (depth > 8) return null;
  if (Array.isArray(value)) return value.slice(0, 200).map((item) => sanitizeContext(item, depth + 1));
  if (!isObject(value)) return value;
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    if (/(api.?key|token|password|secret|authorization|cookie)/i.test(key)) continue;
    output[key] = sanitizeContext(item, depth + 1);
  }
  return output;
}

function collectInputFiles(path, { recursive = true } = {}) {
  if (!existsSync(path)) return [];
  const stats = statSync(path);
  if (stats.isFile()) return INPUT_EXTENSIONS.has(extname(path).toLowerCase()) ? [path] : [];
  if (!stats.isDirectory()) return [];
  const output = [];
  for (const name of readdirSync(path)) {
    if (name === ".shotfun") continue;
    const child = join(path, name);
    const childStats = statSync(child);
    if (childStats.isDirectory() && recursive) output.push(...collectInputFiles(child, { recursive }));
    else if (childStats.isFile() && INPUT_EXTENSIONS.has(extname(child).toLowerCase())) output.push(child);
  }
  return output;
}

function extractReplyText(body) {
  const direct = body?.choices?.[0]?.message?.content ?? body?.choices?.[0]?.text ?? body?.output_text ?? body?.data?.output_text;
  if (typeof direct === "string") return direct.trim();
  if (Array.isArray(direct)) return direct.map((item) => text(item?.text || item?.content || item)).filter(Boolean).join("\n");
  if (Array.isArray(body?.output)) {
    return body.output.flatMap((item) => array(item?.content)).map((item) => text(item?.text || item?.content)).filter(Boolean).join("\n");
  }
  return "";
}

function publicJob(job) {
  return {
    jobId: job.jobId,
    kind: job.kind,
    model: job.model || null,
    chunk: `${job.chunkIndex + 1}/${job.chunkCount}`,
    promptPath: job.promptPath,
    responsePath: job.responsePath,
    promptSha256: job.promptSha256,
  };
}

function parseArgs(argv) {
  const output = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const next = argv[index + 1];
    const value = !next || next.startsWith("--") ? true : next;
    if (output[key] === undefined) output[key] = value;
    else if (Array.isArray(output[key])) output[key].push(value);
    else output[key] = [output[key], value];
    if (value !== true) index += 1;
  }
  return output;
}

function values(args, key) {
  if (args[key] === undefined) return [];
  return Array.isArray(args[key]) ? args[key] : [args[key]];
}

function first(args, key) {
  return values(args, key)[0];
}

function flag(args, key) {
  const value = first(args, key);
  return value === true || value === "true" || value === "1";
}

function normalizeKinds(value) {
  const items = array(value).flatMap(splitCommaValues).map((item) => text(item).toLowerCase()).filter(Boolean);
  if (!items.length || items.includes("all")) return ["character", "scene", "prop"];
  return unique(items.map((item) => {
    if (["character", "characters", "role", "roles", "角色"].includes(item)) return "character";
    if (["scene", "scenes", "set", "sets", "场景"].includes(item)) return "scene";
    if (["prop", "props", "item", "items", "道具"].includes(item)) return "prop";
    throw new Error(`不支持资产类型: ${item}`);
  }));
}

function normalizeLanguage(value) {
  return /^(en|english|en-us)$/i.test(text(value)) || /英文/.test(text(value)) ? "en" : "zh";
}

function splitCommaValues(value) {
  return String(value || "").split(/[,，]/).map(text).filter(Boolean);
}

function stringArray(value) {
  return array(value).flatMap((item) => typeof item === "string" ? item.split(/[、\n]/) : []).map(text).filter(Boolean);
}

function booleanValue(value, fallback) {
  if (value === true || value === false) return value;
  if (/^(false|0|no|否)$/i.test(text(value))) return false;
  if (/^(true|1|yes|是)$/i.test(text(value))) return true;
  return fallback;
}

function compact(value) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => {
    if (item === undefined || item === null) return false;
    if (typeof item === "string") return item.trim().length > 0;
    if (Array.isArray(item)) return item.length > 0;
    return true;
  }));
}

function recordScore(record) {
  return Object.values(record).reduce((sum, value) => sum + (typeof value === "string" ? value.length : Array.isArray(value) ? value.join("").length : 0), 0);
}

async function mapLimit(items, limit, mapper) {
  const output = new Array(items.length);
  let index = 0;
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    while (index < items.length) {
      const current = index++;
      output[current] = await mapper(items[current], current);
    }
  });
  await Promise.all(workers);
  return output;
}

function atomicWriteJson(path, payload) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  renameSync(tmp, path);
}

function stableJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
}

function sha256(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

function compactTimestamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function positiveInt(value, fallback, min, max) {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function identityKey(value) {
  return text(value).replace(/[\s·・._-]+/g, "").toLocaleLowerCase();
}

function portable(value) {
  return String(value || "").replace(/\\/g, "/");
}

function safeRead(path) {
  try { return readFileSync(path, "utf8"); } catch { return ""; }
}

function text(value) {
  return value === undefined || value === null ? "" : String(value).trim();
}

function array(value) {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null || value === "" ? [] : [value];
}

function unique(values) {
  return [...new Set(values)];
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function required(value, label) {
  if (!value) throw new Error(`缺 ${label}`);
  return value;
}

function printHelp() {
  console.log(`媒措Moving角色/场景/道具基础识别（作者隐藏 taskCode 的本地等效实现）

用法:
  node identify-assets.mjs --dir <项目目录> [--kind all|character|scene|prop]
       [--language zh|en] [--model <文本模型>] [--source <剧本文件/目录>]
       [--chunk-chars 60000] [--concurrency 30]
       [--apply-responses | --execute] [--replace]

默认只编译计划与逐块提示词，零网络、零扣费。
--apply-responses 读取计划中 responsePath 的当前会话结果并校验落盘。
--execute 显式调用 FANZI_BASE_URL/FANZI_KEY 对应的模型服务文本模型。
已有有效 responsePath 会续用；损坏响应绝不自动重交。`);
}
