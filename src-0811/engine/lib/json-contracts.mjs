// 可见 JSON 契约校验 + 唯一写入口(能力 P0#29 · docs/ShotFun全量覆盖账.md #29:补齐 rebuild "13校验器只建了4" 缺口)。
//
// 照抄 ShotFunClaw 三件的业务规则(D:\ShotFunClaw\agent-skills\drama-gen\scripts\):
//   · validate-prompt-json-contracts.mjs(647行):FORBIDDEN_PROMPT_WRAPPER_FIELDS 黑名单、
//     CONTRACTS[{name,match,validate}] 注册表、validateTopLevelContract / validateArrayRecords /
//     hasPromptValue / validateBoolean / canonicalJson / hashPromptJsonPayload / walk 逐字照搬;
//   · write-prompt-owned-json.mjs:唯一写入口——未注册路径拒写、形状不符拒写(错误取前12条)、
//     canonicalJson 落盘、写后落 sha256 trace 到 .shotfun/runs/prompt_json_writes/(原目录名);
//   · lib/json-artifact-contracts.mjs:kind 推断(inferKind)+ kind 别名归一。
//
// 适配(只换工具标签/目录,不发明规则):
//   · kind→路径 从 ./paths.mjs 生成(目录唯一事实源,禁硬编码目录字符串);同时兼容现行
//     扁平旧位(转绘/EPxx/source_shots.json、转绘/asset_registry.json——build-units/validate-redraw 在用),
//     旧位目录名同样取自 paths.mjs 的 DIR/projectPaths,只有文件名是字面量。
//   · 各 kind 的形状要点取自本仓已有事实源:validate-redraw.mjs 的硬校验 + build-units.mjs 的产出
//     + docs/文件落地设计-工程态.md §4 schema 要点;ShotFun 侧 drama-gen 的中文路径契约
//     (资产/角色定义 等)属 drama-gen 落盘线(§4#D1,未建),建成后往 CONTRACTS 追加即可。
//   · ShotFun 的 promptFile 溯源(哪份提示词生成了这份 JSON)保留为可选字段——rebuild 提示词链
//     (§4#13 prompt_manifest)未建,建成后把 promptFiles 填进对应 contract 即收紧成 ShotFun 原样。
//   · ShotFun 直写 writeFileSync 换成 tmp+rename 原子写(对齐 project-state.mjs 抗崩溃约定)。
//   · schemaVersion 在 ShotFun 黑名单里(drama-gen 可见 JSON 是 prompt-owned 纯净体,agent 包
//     schemaVersion 即违规);rebuild 转绘线的账本 schema 本身带 schemaVersion(source_shots.v1 等),
//     故按 contract 的 allowTopLevel 白名单从黑名单里豁免,其余黑名单字段原样生效。
//
// 用法(CLI):
//   node engine/lib/json-contracts.mjs --list-kinds
//   node engine/lib/json-contracts.mjs --scan [--dir <WORK_DIR>]                     # 全工程扫描已注册 JSON
//   node engine/lib/json-contracts.mjs --validate <file.json> [--kind <k>] [--dir <WORK_DIR>]
//   node engine/lib/json-contracts.mjs --write --payload-file <草稿.json> --output-path <工程内相对路径>
//        [--kind <k>] [--prompt-file <提示词路径>] [--note "..."] [--dir <WORK_DIR>]
//   node engine/lib/json-contracts.mjs --selftest --dir <临时目录(禁C盘)>
//
// 用法(库):
//   import { validateContract, writePromptOwnedJson } from "./lib/json-contracts.mjs";
//   validateContract("generation_units", obj) → { ok, errors }
//   writePromptOwnedJson(绝对或工程内相对路径, obj, { root, kind, note }) → { ok, outputPath, kind, payloadSha256, tracePath }(形状不符直接 throw)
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
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIR, projectPaths, episodePaths, relFromRoot, resolveRoot } from "./paths.mjs";

// trace 子目录名照抄 ShotFun(PROMPT_TRACE_DIR = ".shotfun/runs/prompt_json_writes"),
// 前缀 .shotfun/runs 从 paths.mjs 的 runsBase 取,只保留末级字面量。
const PROMPT_TRACE_SUBDIR = "prompt_json_writes";
const REDRAW_SOURCE_REFERENCE_VERSION = "shotfun.redraw-source-reference.v1";

// ── Agent wrapper 字段黑名单(逐字照抄 ShotFun FORBIDDEN_PROMPT_WRAPPER_FIELDS)──
// 这些是 Agent 手痒往可见 JSON 顶层包的一层"元信息壳",ShotFun 明令拒收。
const FORBIDDEN_PROMPT_WRAPPER_FIELDS = new Set([
  "schemaVersion",
  "episode",
  "projectConfig",
  "projectName",
  "source",
  "sourcePath",
  "sourceGroupingPlan",
  "visualStyle",
  "aspectRatio",
  "scriptLanguage",
  "reviewStatus",
  "summary",
  "style",
  "runId",
  "generatedAt",
  "status",
  "audit",
]);

// 黑名单减白名单(rebuild 账本 schema 合法自带的字段,如 schemaVersion)。
function forbiddenMinus(allow = []) {
  const allowSet = new Set(allow);
  return [...FORBIDDEN_PROMPT_WRAPPER_FIELDS].filter((f) => !allowSet.has(f));
}

// ══════════════════════════ 契约注册表(kind → 路径匹配 + 形状校验) ══════════════════════════
// 路径匹配全部由 paths.mjs 生成:用假根 + EP 占位符算出规范相对路径,再把占位符换成 EP\d{2,3}。
const EP_TOKEN = "EPTOKEN";
const EP_RE_SRC = "EP\\d{2,3}";

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function pathRegexFrom(relPath) {
  return new RegExp(`^${escapeRegExp(relPath).replace(new RegExp(EP_TOKEN, "g"), EP_RE_SRC)}$`, "i");
}

function buildContracts() {
  const fakeRoot = "__CONTRACT_ROOT__";
  const pp = projectPaths(fakeRoot);
  const ep = episodePaths(fakeRoot, EP_TOKEN);
  const rel = (abs) => relFromRoot(fakeRoot, abs);
  const rx = (abs) => pathRegexFrom(rel(abs));
  // 旧扁平位:目录名取自 paths.mjs(pp.redrawPlan),只有文件名是字面量。
  const legacyRedraw = (file) =>
    pathRegexFrom(`${rel(pp.redrawPlan)}/${EP_TOKEN}/${file}`);
  const flatRedraw = (file) => pathRegexFrom(`${rel(pp.redrawPlan)}/${file}`);

  return [
    // ── 源片线 ──
    {
      kind: "source_episode_index",
      match: [rx(pp.sourceEpisodeIndex)],
      validate: validateSourceEpisodeIndex,
    },
    {
      kind: "frame_evidence",
      match: [rx(ep.frameEvidence)],
      validate: validateFrameEvidence,
    },
    {
      kind: "asr_status",
      match: [rx(ep.asrStatus)],
      validate: validateAsrStatus,
    },
    {
      kind: "analysis_units",
      match: [rx(ep.analysisUnits)],
      validate: validateAnalysisUnits,
    },
    {
      kind: "video_understanding",
      match: [rx(ep.videoUnderstanding)],
      validate: (payload) =>
        validateTopLevelContract(payload, {
          forbiddenTopLevel: forbiddenMinus(["schemaVersion", "summary"]),
        }),
    },
    {
      kind: "source_shots",
      match: [rx(ep.sourceShots), legacyRedraw("source_shots.json")],
      validate: validateSourceShots,
    },
    {
      kind: "source_asset_candidates",
      match: [rx(ep.sourceAssetCandidates)],
      validate: validateSourceAssetCandidates,
    },
    // ── 转绘方案线 ──
    {
      kind: "localization_contract",
      match: [rx(pp.localizationContract), flatRedraw("localization_contract.json")],
      validate: validateLocalizationContract,
    },
    {
      kind: "asset_conversion",
      match: [rx(pp.assetConversion)],
      validate: validateAssetConversion,
    },
    {
      kind: "asset_registry",
      match: [flatRedraw("asset_registry.json")],
      validate: validateAssetRegistry,
    },
    {
      kind: "target_shots",
      match: [rx(ep.targetShots), legacyRedraw("target_shots.json")],
      validate: validateTargetShots,
    },
    {
      kind: "generation_units",
      match: [rx(ep.generationUnits), legacyRedraw("generation_units.json")],
      validate: validateGenerationUnits,
    },
    {
      kind: "prompt_drafts",
      match: [rx(ep.promptDrafts)],
      validate: (payload) =>
        validateTopLevelContract(payload, {
          forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
        }),
    },
    {
      kind: "prompt_manifest",
      match: [rx(ep.promptManifest)],
      validate: (payload) =>
        validateTopLevelContract(payload, {
          forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
        }),
    },
  ];
}

const CONTRACTS = buildContracts();

// kind 别名归一(照抄 ShotFun normalizeArtifactKind 的做法,别名表按 rebuild kind 重排)。
const KIND_ALIASES = {
  units: "generation_units",
  unit: "generation_units",
  registry: "asset_registry",
  assets: "asset_registry",
  source: "source_shots",
  target: "target_shots",
  candidates: "source_asset_candidates",
  localization: "localization_contract",
  conversion: "asset_conversion",
  episode_index: "source_episode_index",
};
function normalizeKind(value) {
  const k = String(value ?? "").trim().toLowerCase();
  return KIND_ALIASES[k] || k;
}

// ══════════════════════════ 对外 API ══════════════════════════

// 列出全部已注册 kind。
export function listContractKinds() {
  return CONTRACTS.map((c) => c.kind);
}

// 按工程内相对路径推断 kind(照抄 ShotFun inferJsonArtifactKind 心智)。匹配不上返回 ""。
export function inferKind(relPath) {
  const normalized = normalizePath(relPath);
  const contract = CONTRACTS.find((c) => c.match.some((re) => re.test(normalized)));
  return contract ? contract.kind : "";
}

// 按 kind 校验形状 → { ok, errors }(任务要求的主出口)。
export function validateContract(kind, obj) {
  const k = normalizeKind(kind);
  const contract = CONTRACTS.find((c) => c.kind === k);
  if (!contract) {
    return {
      ok: false,
      errors: [`未注册的契约 kind: ${kind};可用: ${listContractKinds().join(", ")}`],
    };
  }
  const errors = contract.validate(obj);
  return { ok: errors.length === 0, errors };
}

// 按文件路径校验(照抄 ShotFun validatePromptJsonContractForFile 的返回形状)。
export function validateContractForFile(file, payload) {
  const normalized = normalizePath(file);
  const contract = CONTRACTS.find((c) => c.match.some((re) => re.test(normalized)));
  if (!contract) {
    return { checked: false, kind: "", errors: [] };
  }
  return { checked: true, kind: contract.kind, errors: contract.validate(payload) };
}

// 规范序列化 + 内容 hash(逐字照抄 ShotFun canonicalJson / hashPromptJsonPayload)。
export function canonicalJson(payload) {
  return `${JSON.stringify(payload, null, 2)}\n`;
}
export function hashPromptJsonPayload(payload) {
  return sha256(canonicalJson(payload));
}

// ── 唯一写入口(照抄 ShotFun writePromptOwnedJson:未注册拒写/形状不符拒写/canonical 落盘/写 trace)──
// path: 绝对路径或工程内相对路径;obj: 待写 payload。
// opts: { root(工程根,缺省 env SHOTFUN_WORK_DIR/cwd), kind(显式指定,缺省按路径推断),
//         promptFile(可选,提示词溯源——提示词链建成后收紧为必填), note, now }
export function writePromptOwnedJson(outputPath, obj, opts = {}) {
  const root = path.resolve(resolveRoot(opts.root));
  const relativeOutputPath = normalizeProjectRelativePath(outputPath, root);

  // 未注册路径拒写(照抄:No prompt JSON contract is registered)。显式 --kind 时按 kind 找契约,
  // 但路径推断出的 kind 与显式 kind 冲突也拒(防把 target_shots 写进 generation_units 位)。
  const inferred = inferKind(relativeOutputPath);
  const kind = opts.kind ? normalizeKind(opts.kind) : inferred;
  if (!kind) {
    throw new Error(`未注册 JSON 契约的路径,拒绝写入: ${relativeOutputPath}(可用 kind: ${listContractKinds().join(", ")})`);
  }
  if (inferred && opts.kind && inferred !== kind) {
    throw new Error(`路径 ${relativeOutputPath} 按契约应为 kind=${inferred},与显式 --kind ${kind} 冲突,拒绝写入`);
  }

  // 形状不符拒写(照抄:Refusing to write invalid …,错误取前 12 条)。
  const result = validateContract(kind, obj);
  if (!result.ok) {
    throw new Error(
      `形状不符,拒绝写入 ${relativeOutputPath}(kind=${kind}): ${result.errors.slice(0, 12).join("; ")}`,
    );
  }

  // 原子写(适配:tmp+rename,对齐 project-state.mjs;内容用 canonicalJson,照抄)。
  const outputAbsolutePath = path.join(root, relativeOutputPath);
  mkdirSync(path.dirname(outputAbsolutePath), { recursive: true });
  const text = canonicalJson(obj);
  const tmp = `${outputAbsolutePath}.tmp-${process.pid}-${Date.now() % 100000}`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, outputAbsolutePath);

  // 写 trace(照抄 ShotFun trace 字段 + 文件命名;promptFile 可选适配见文件头)。
  const now = opts.now instanceof Date ? opts.now : new Date();
  const trace = {
    schemaVersion: 1,
    kind,
    outputPath: relativeOutputPath,
    promptFile: opts.promptFile ? normalizePath(opts.promptFile) : "",
    promptSha256: opts.promptFile && existsSync(opts.promptFile) ? sha256(readFileSync(opts.promptFile, "utf8")) : "",
    payloadSha256: hashPromptJsonPayload(obj),
    wroteAt: now.toISOString(),
    writer: "engine/lib/json-contracts.mjs",
    note: String(opts.note ?? ""),
  };
  const tracesDir = path.join(projectPaths(root).runsBase, PROMPT_TRACE_SUBDIR);
  const tracePath = path.join(
    tracesDir,
    `${compactTimestamp(now)}-${safeName(relativeOutputPath)}-${sha256(relativeOutputPath).slice(0, 8)}.json`,
  );
  mkdirSync(path.dirname(tracePath), { recursive: true });
  writeFileSync(tracePath, canonicalJson(trace), "utf8");

  return {
    ok: true,
    outputPath: relativeOutputPath,
    kind,
    payloadSha256: trace.payloadSha256,
    tracePath: normalizePath(path.relative(root, tracePath)),
  };
}

// 全工程扫描(照抄 ShotFun validateProjectPromptJsonContracts 的 walk+汇总;跳过机器态与自由生成)。
export function validateProjectContracts(projectRoot) {
  const root = path.resolve(resolveRoot(projectRoot));
  const files = [];
  walk(root, "", files);
  const checked = [];
  const errors = [];
  for (const file of files) {
    let payload;
    try {
      payload = JSON.parse(readFileSync(path.join(root, file), "utf8"));
    } catch (e) {
      // 已注册路径的坏 JSON 也要报(未注册的坏 JSON 不归本闸管)。
      if (inferKind(file)) errors.push({ file, kind: inferKind(file), error: `JSON 解析失败: ${e.message}` });
      continue;
    }
    const result = validateContractForFile(file, payload);
    if (!result.checked) continue;
    checked.push(file);
    for (const error of result.errors) errors.push({ file, kind: result.kind, error });
  }
  return { ok: errors.length === 0, checkedCount: checked.length, checked, errors };
}

// ══════════════════════════ 各 kind 形状校验(规则来源见文件头) ══════════════════════════

// timeRange 通检(来自 validate-redraw.mjs checkTimeline 的镜头级硬检,契约层只做形状,不做跨镜头时间轴)。
function checkShotTimeRanges(payload, fieldName) {
  const errors = [];
  if (!isObject(payload) || !Array.isArray(payload[fieldName])) return errors;
  payload[fieldName].forEach((s, index) => {
    if (!isObject(s)) return; // 记录级形状错由 validateArrayRecords 报
    const label = `${fieldName}[${index}]${s.id ? `(${s.id})` : ""}`;
    const st = s.timeRange?.start;
    const en = s.timeRange?.end;
    if (!Number.isFinite(st) || !Number.isFinite(en)) {
      errors.push(`${label}: timeRange.start/end 非有限数字`);
    } else if (en <= st) {
      errors.push(`${label}: timeRange.end(${en}) <= start(${st})`);
    }
  });
  return errors;
}

function validateSourceShots(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: ["schemaVersion", "shots"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
  ];
  if (isObject(payload)) {
    if ("schemaVersion" in payload && !/^source_shots\.v\d+$/.test(String(payload.schemaVersion))) {
      errors.push(`schemaVersion 应为 source_shots.vN,实为 ${payload.schemaVersion}`);
    }
    if (Array.isArray(payload.shots) && !payload.shots.length) errors.push("shots 为空");
    // 源层禁目标内容(照抄 validate-redraw:target_* / promptEn 残留即错)。
    const raw = JSON.stringify(payload);
    if (/"target_?[A-Za-z]/.test(raw) || /"promptEn"/.test(raw)) {
      errors.push("source_shots 里出现 target_* / promptEn 字段(源层禁目标内容)");
    }
  }
  errors.push(
    ...validateArrayRecords(payload, "shots", {
      requiredFields: ["id", "timeRange"],
      nonEmptyFields: ["id"],
    }),
    ...checkShotTimeRanges(payload, "shots"),
  );
  return errors;
}

function validateTargetShots(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: ["schemaVersion", "shots"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
  ];
  if (isObject(payload)) {
    if ("schemaVersion" in payload && !/^target_shots\.v\d+$/.test(String(payload.schemaVersion))) {
      errors.push(`schemaVersion 应为 target_shots.vN,实为 ${payload.schemaVersion}`);
    }
    if (Array.isArray(payload.shots) && !payload.shots.length) errors.push("shots 为空");
    // 照抄 validate-redraw:Asset:// 字面不许残留(应为已解析 asset id)。
    if (/[Aa]sset:\/\//.test(JSON.stringify(payload))) {
      errors.push("target_shots 里出现 Asset:// 字面(应为已解析的 asset id)");
    }
    // 台词覆盖(照抄 validate-redraw A7):mode 非 none 的对白必须有目标台词。
    for (const [index, s] of (Array.isArray(payload.shots) ? payload.shots : []).entries()) {
      if (!isObject(s)) continue;
      for (const d of Array.isArray(s.dialogue) ? s.dialogue : []) {
        if (isObject(d) && d.mode && d.mode !== "none" && !String(d.textTarget ?? d.text ?? "").trim()) {
          errors.push(`shots[${index}]${s.id ? `(${s.id})` : ""}: dialogue mode=${d.mode} 但目标台词(textTarget)为空——台词没本地化`);
        }
      }
    }
  }
  errors.push(
    ...validateArrayRecords(payload, "shots", {
      requiredFields: ["id", "timeRange"],
      nonEmptyFields: ["id"],
    }),
    ...checkShotTimeRanges(payload, "shots"),
  );
  return errors;
}

function validateGenerationUnits(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: ["schemaVersion", "sourceReferencePolicyVersion", "units"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
  ];
  if (!isObject(payload)) return errors;
  if ("schemaVersion" in payload && !/^generation_units\.v\d+$/.test(String(payload.schemaVersion))) {
    errors.push(`schemaVersion 应为 generation_units.vN,实为 ${payload.schemaVersion}`);
  }
  if (payload.sourceReferencePolicyVersion !== REDRAW_SOURCE_REFERENCE_VERSION) {
    errors.push(`sourceReferencePolicyVersion 必须为 ${REDRAW_SOURCE_REFERENCE_VERSION}`);
  }
  const units = Array.isArray(payload.units) ? payload.units : null;
  if (units && !units.length) errors.push("units 为空");
  errors.push(
    ...validateArrayRecords(payload, "units", {
      requiredFields: ["id", "targetShotIds", "seconds", "refStrategy", "sourceVideoRequired", "sourceVideoMode", "sourceReferencePolicyVersion", "sourceRange", "promptFile"],
      nonEmptyFields: ["id", "promptFile"],
    }),
  );
  if (!units) return errors;

  const claimed = new Map(); // targetShotId → 认领次数(照抄 validate-redraw:一 shot 只许一 unit 认领)
  units.forEach((u, index) => {
    if (!isObject(u)) return;
    const label = `units[${index}]${u.id ? `(${u.id})` : ""}`;
    // 照抄 validate-redraw:seconds 必须整数(Seedance 只吃整数秒)且为有限正数。
    const sec = Number(u.seconds);
    if (!Number.isFinite(sec)) errors.push(`${label}: seconds 非数字`);
    else if (!Number.isInteger(sec) || sec < 1) errors.push(`${label}: seconds=${u.seconds} 必须是 ≥1 的整数(Seedance 只吃整数秒)`);
    // 转绘产品契约：每个单元都必须带身份抑制源片参考，不允许退化成 A 类。
    const rs = String(u.refStrategy ?? "").trim().toUpperCase();
    if (rs !== "B") errors.push(`${label}: refStrategy 必须是 "B"(全单元源片复刻)，实为「${u.refStrategy}」`);
    if (u.sourceVideoRequired !== true) errors.push(`${label}: sourceVideoRequired 必须为 true`);
    if (u.sourceVideoMode !== "identity-suppressed") errors.push(`${label}: sourceVideoMode 必须为 identity-suppressed`);
    if (u.sourceReferencePolicyVersion !== REDRAW_SOURCE_REFERENCE_VERSION) errors.push(`${label}: sourceReferencePolicyVersion 必须为 ${REDRAW_SOURCE_REFERENCE_VERSION}`);
    const sourceStart = Number(u?.sourceRange?.start), sourceEnd = Number(u?.sourceRange?.end);
    if (!Number.isFinite(sourceStart) || !Number.isFinite(sourceEnd) || sourceStart < 0 || sourceEnd <= sourceStart) {
      errors.push(`${label}: sourceRange 必须是合法的非负起止时间`);
    }
    // 照抄 validate-redraw Bug⑥:空认领幽灵单元拒收。
    if (!(Array.isArray(u.targetShotIds) && u.targetShotIds.length)) {
      errors.push(`${label}: targetShotIds 为空/缺失(空认领幽灵单元,会白烧钱)`);
    }
    for (const tid of Array.isArray(u.targetShotIds) ? u.targetShotIds : []) {
      claimed.set(tid, (claimed.get(tid) || 0) + 1);
    }
    if ("assets" in u && !Array.isArray(u.assets)) errors.push(`${label}: assets 必须是数组`);
  });
  for (const [tid, n] of claimed) {
    if (n > 1) errors.push(`target shot ${tid} 被 ${n} 个 unit 重复认领`);
  }
  return errors;
}

function validateAssetRegistry(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: ["assets"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
    ...validateArrayRecords(payload, "assets", {
      requiredFields: ["id", "type"],
      nonEmptyFields: ["id", "type"],
    }),
  ];
  if (isObject(payload) && Array.isArray(payload.assets)) {
    const seen = new Set();
    payload.assets.forEach((a, index) => {
      if (!isObject(a)) return;
      // 资产三类(对齐 paths.mjs DIR.assetKinds:character/scene/prop)。
      if ("type" in a && !Object.prototype.hasOwnProperty.call(DIR.assetKinds, String(a.type))) {
        errors.push(`assets[${index}]${a.id ? `(${a.id})` : ""}: type「${a.type}」不在 ${Object.keys(DIR.assetKinds).join("/")}`);
      }
      if (a.id) {
        if (seen.has(a.id)) errors.push(`assets 出现重复 id: ${a.id}`);
        seen.add(a.id);
      }
    });
  }
  return errors;
}

function validateLocalizationContract(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: ["targetPolicy"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
  ];
  if (isObject(payload)) {
    if ("targetPolicy" in payload && !isObject(payload.targetPolicy)) {
      errors.push("targetPolicy 必须是对象");
    } else if (isObject(payload.targetPolicy) && !hasPromptValue(payload.targetPolicy.targetLanguage)) {
      errors.push("targetPolicy.targetLanguage 不能为空(本地化契约的锚)");
    }
  }
  return errors;
}

function validateAssetConversion(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredOneOfTopLevel: ["targetCharacters", "targetScenes", "targetProps"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
  ];
  for (const field of ["targetCharacters", "targetScenes", "targetProps"]) {
    errors.push(
      ...validateArrayRecords(payload, field, {
        requiredFields: ["targetAssetId", "targetName"],
        nonEmptyFields: ["targetAssetId", "targetName"],
      }),
    );
  }
  return errors;
}

function validateSourceAssetCandidates(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredOneOfTopLevel: ["characters", "scenes", "props"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
  ];
  for (const field of ["characters", "scenes", "props"]) {
    errors.push(
      ...validateArrayRecords(payload, field, {
        requiredFields: ["sourceCandidateId"],
        nonEmptyFields: ["sourceCandidateId"],
      }),
    );
  }
  return errors;
}

function validateAnalysisUnits(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: ["units"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
    ...validateArrayRecords(payload, "units", {
      requiredFields: ["partId"],
      nonEmptyFields: ["partId"],
    }),
  ];
  if (isObject(payload) && Array.isArray(payload.units)) {
    payload.units.forEach((u, index) => {
      if (!isObject(u)) return;
      for (const f of ["startSeconds", "endSeconds"]) {
        if (f in u && !Number.isFinite(Number(u[f]))) errors.push(`units[${index}].${f} 非数字`);
      }
    });
  }
  return errors;
}

function validateSourceEpisodeIndex(payload) {
  return [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: ["episodes"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
    ...validateArrayRecords(payload, "episodes", {
      requiredFields: ["episodeId", "sourceVideo"],
      nonEmptyFields: ["episodeId", "sourceVideo"],
    }),
  ];
}

function validateFrameEvidence(payload) {
  const errors = [
    ...validateTopLevelContract(payload, {
      requiredTopLevel: ["episodeId", "frames"],
      forbiddenTopLevel: forbiddenMinus(["schemaVersion"]),
    }),
    ...validateArrayRecords(payload, "frames", {
      requiredFields: ["frameId", "path"],
      nonEmptyFields: ["frameId", "path"],
    }),
  ];
  if (isObject(payload) && Array.isArray(payload.frames)) {
    payload.frames.forEach((f, index) => {
      if (isObject(f) && "timestampSeconds" in f && !Number.isFinite(Number(f.timestampSeconds))) {
        errors.push(`frames[${index}].timestampSeconds 非数字`);
      }
    });
  }
  return errors;
}

function validateAsrStatus(payload) {
  // asr_status 顶层合法自带 status(账本本体),从黑名单豁免。
  return validateTopLevelContract(payload, {
    requiredTopLevel: ["status"],
    forbiddenTopLevel: forbiddenMinus(["schemaVersion", "status"]),
  });
}

// ══════════════════════ 通用校验辅助(逐字照抄 ShotFun 647 行版) ══════════════════════

function validateTopLevelContract(payload, contract) {
  const errors = [];
  if (!isObject(payload)) {
    return ["JSON must be a top-level object"];
  }
  for (const field of contract.requiredTopLevel ?? []) {
    if (!(field in payload))
      errors.push(`missing required top-level field: ${field}`);
  }
  if (contract.requiredOneOfTopLevel?.length) {
    const hasAny = contract.requiredOneOfTopLevel.some(
      (field) => field in payload,
    );
    if (!hasAny) {
      errors.push(
        `missing one of required top-level fields: ${contract.requiredOneOfTopLevel.join(", ")}`,
      );
    }
  }
  for (const field of contract.forbiddenTopLevel ?? []) {
    if (field in payload)
      errors.push(`forbidden agent wrapper field: ${field}`);
  }
  return errors;
}

function validateArrayRecords(payload, fieldName, options = {}) {
  const errors = [];
  if (!isObject(payload)) return errors;
  const records = payload[fieldName];
  if (!Array.isArray(records)) {
    if (fieldName in payload) errors.push(`${fieldName} must be an array`);
    return errors;
  }

  records.forEach((record, index) => {
    const recordPath = `${fieldName}[${index}]`;
    if (!isObject(record)) {
      errors.push(`${recordPath} must be an object`);
      return;
    }

    for (const field of options.requiredFields ?? []) {
      if (!(field in record)) {
        errors.push(`${recordPath}.${field} is required`);
      }
    }
    for (const field of options.nonEmptyFields ?? []) {
      if (field in record && !hasPromptValue(record[field])) {
        errors.push(`${recordPath}.${field} must not be empty`);
      }
    }
    for (const field of options.forbiddenFields ?? []) {
      if (field in record) {
        errors.push(`${recordPath} forbidden agent field: ${field}`);
      }
    }
    for (const [field, validator] of Object.entries(
      options.fieldValidators ?? {},
    )) {
      if (field in record) {
        const error = validator(record[field], `${recordPath}.${field}`);
        if (error) errors.push(error);
      }
    }
  });

  return errors;
}

function hasPromptValue(value) {
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "boolean") return true;
  if (Array.isArray(value)) return true;
  if (isObject(value)) return true;
  return value !== null && value !== undefined;
}

// eslint-disable-next-line no-unused-vars -- 照抄保留,供 fieldValidators 用
function validateBoolean(value, pathLabel) {
  return typeof value === "boolean" ? "" : `${pathLabel} must be a boolean`;
}

// 工程内相对路径归一(照抄 ShotFun normalizeProjectRelativePath:越界即拒)。
function normalizeProjectRelativePath(value, projectRoot) {
  const raw = String(value ?? "");
  const relativePath = path.isAbsolute(raw)
    ? normalizePath(path.relative(projectRoot, raw))
    : normalizePath(raw);
  if (!relativePath || relativePath.startsWith("../") || path.isAbsolute(relativePath)) {
    throw new Error(`Output path must be inside the project root: ${value}`);
  }
  return relativePath;
}

// 目录遍历(照抄 ShotFun walk;跳过目录取自 paths.mjs:机器态 .shotfun/ 与 自由生成/)。
function walk(root, relativeDir, files) {
  const absoluteDir = path.join(root, relativeDir);
  let entries = [];
  try {
    entries = readdirSync(absoluteDir);
  } catch {
    return;
  }
  const skipPrefixes = [`${DIR.internal}/`, `${DIR.freeGen}/`];
  for (const entry of entries) {
    const relativePath = normalizePath(path.join(relativeDir, entry));
    if (skipPrefixes.some((p) => relativePath.startsWith(p))) continue;
    const absolutePath = path.join(root, relativePath);
    let stats;
    try {
      stats = statSync(absolutePath);
    } catch {
      continue;
    }
    if (stats.isDirectory()) {
      walk(root, relativePath, files);
    } else if (relativePath.endsWith(".json")) {
      files.push(relativePath);
    }
  }
}

function compactTimestamp(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function safeName(value) {
  return normalizePath(value)
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 120);
}

function sha256(text) {
  return createHash("sha256").update(String(text)).digest("hex");
}

function normalizePath(value) {
  return String(value ?? "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
}

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

// ══════════════════════════ CLI(engine 惯例:process.argv + arg()) ══════════════════════════

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : def;
}
function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function cliMain() {
  if (hasFlag("list-kinds")) {
    for (const k of listContractKinds()) console.log(k);
    return;
  }
  if (hasFlag("selftest")) {
    selftest();
    return;
  }
  if (hasFlag("scan")) {
    const result = validateProjectContracts(arg("dir"));
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
    return;
  }
  if (hasFlag("write")) {
    const payloadFile = arg("payload-file");
    const outputPath = arg("output-path");
    if (!payloadFile || !outputPath) {
      console.error("用法: --write --payload-file <草稿.json> --output-path <工程内相对路径> [--kind k] [--prompt-file p] [--note n] [--dir root]");
      process.exit(2);
    }
    const payload = JSON.parse(readFileSync(path.resolve(payloadFile), "utf8"));
    const result = writePromptOwnedJson(outputPath, payload, {
      root: arg("dir"),
      kind: arg("kind"),
      promptFile: arg("prompt-file"),
      note: arg("note", ""),
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (hasFlag("validate")) {
    const i = process.argv.indexOf("--validate");
    const file = process.argv[i + 1];
    if (!file || file.startsWith("--")) {
      console.error("用法: --validate <file.json> [--kind k] [--dir root]");
      process.exit(2);
    }
    const payload = JSON.parse(readFileSync(path.resolve(file), "utf8"));
    const kindArg = arg("kind");
    let out;
    if (kindArg) {
      out = validateContract(kindArg, payload);
    } else {
      const root = path.resolve(resolveRoot(arg("dir")));
      const rel = normalizeProjectRelativePath(path.resolve(file), root);
      const r = validateContractForFile(rel, payload);
      out = r.checked
        ? { ok: r.errors.length === 0, kind: r.kind, errors: r.errors }
        : { ok: false, kind: "", errors: [`未注册 JSON 契约的路径: ${rel}(可显式 --kind)`] };
    }
    console.log(JSON.stringify(out, null, 2));
    if (!out.ok) process.exitCode = 1;
    return;
  }
  console.error(
    "用法:\n  --list-kinds\n  --scan [--dir <WORK_DIR>]\n  --validate <file.json> [--kind k] [--dir <WORK_DIR>]\n  --write --payload-file <草稿.json> --output-path <相对路径> [--kind k] [--prompt-file p] [--note n] [--dir <WORK_DIR>]\n  --selftest --dir <临时目录(禁C盘)>",
  );
  process.exit(2);
}

// ── 冒烟自测:合法过 / 非法拦 / 唯一写入口 + trace(硬要求) ──
function selftest() {
  const tmpRoot = arg("dir");
  if (!tmpRoot) {
    console.error("selftest 需 --dir 指定临时工程根(禁 C 盘,建议给 scratchpad 路径)");
    process.exit(2);
  }
  const root = path.resolve(tmpRoot);
  mkdirSync(root, { recursive: true });
  let fails = 0;
  const check = (name, cond) => {
    if (cond) console.log(`  ✓ ${name}`);
    else {
      fails += 1;
      console.log(`  ✗ ${name}`);
    }
  };

  const legalUnits = {
    schemaVersion: "generation_units.v1",
    sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION,
    episodeId: "EP01",
    videoModel: "seedance_2_fast_480p",
    units: [
      {
        id: "unit_01",
        targetShotIds: ["t_001", "t_002"],
        seconds: 12,
        assets: ["char_hero", "scene_street"],
        refStrategy: "B",
        sourceVideoRequired: true,
        sourceVideoMode: "identity-suppressed",
        sourceReferencePolicyVersion: REDRAW_SOURCE_REFERENCE_VERSION,
        sourceRange: { start: 0, end: 11.8 },
        timeBlocks: [{ start: 0, end: 12, targetShotIds: ["t_001", "t_002"], hint: "" }],
        promptFile: "转绘/EP01/提示词/final/unit_01.prompt.txt",
        out: "生成视频/unit_01.mp4",
        taskId: null,
        status: "ready",
      },
    ],
  };
  check("合法 generation_units 过", validateContract("generation_units", legalUnits).ok === true);

  const badUnits = {
    schemaVersion: "generation_units.v1",
    runId: "agent-乱包的wrapper",
    units: [
      { id: "unit_01", targetShotIds: ["t_001"], seconds: 7.5, refStrategy: "C", promptFile: "" },
      { id: "unit_02", targetShotIds: ["t_001"], seconds: 10, refStrategy: "B", promptFile: "x.txt" },
      { id: "unit_03", targetShotIds: [], seconds: 10, refStrategy: "A", promptFile: "y.txt" },
    ],
  };
  const badResult = validateContract("generation_units", badUnits);
  check("非法 generation_units 拦(ok=false)", badResult.ok === false);
  check("拦到 wrapper 字段 runId", badResult.errors.some((e) => e.includes("runId")));
  check("拦到小数 seconds", badResult.errors.some((e) => e.includes("7.5")));
  check("拦到 refStrategy=C", badResult.errors.some((e) => e.includes("refStrategy")));
  check("拦到空认领幽灵单元", badResult.errors.some((e) => e.includes("空认领")));
  check("拦到重复认领 t_001", badResult.errors.some((e) => e.includes("重复认领")));
  check("拦到空 promptFile", badResult.errors.some((e) => e.includes("promptFile")));

  const leakySource = {
    schemaVersion: "source_shots.v1",
    shots: [{ id: "s_001", timeRange: { start: 0, end: 3 }, promptEn: "leaked target prompt" }],
  };
  check("source_shots 目标内容泄漏拦截", validateContract("source_shots", leakySource).ok === false);
  check(
    "合法 source_shots 过",
    validateContract("source_shots", {
      schemaVersion: "source_shots.v1",
      shots: [{ id: "s_001", timeRange: { start: 0, end: 3 } }],
    }).ok === true,
  );
  check("未注册 kind 拒绝", validateContract("不存在的kind", {}).ok === false);

  // kind 推断:规范位 + 旧扁平位都要认。
  const epp = episodePaths(root, "EP07");
  check("规范位 target_shots 推断", inferKind(relFromRoot(root, epp.targetShots)) === "target_shots");
  check("旧扁平位 target_shots 推断", inferKind(`${DIR.redrawPlan}/EP07/target_shots.json`) === "target_shots");
  check("旧扁平位 asset_registry 推断", inferKind(`${DIR.redrawPlan}/asset_registry.json`) === "asset_registry");

  // 唯一写入口:合法写 → 文件 + trace 落盘且 hash 吻合。
  const outAbs = episodePaths(root, "EP01").generationUnits;
  const res = writePromptOwnedJson(outAbs, legalUnits, { root, note: "selftest" });
  check("合法写入 ok", res.ok === true && res.kind === "generation_units");
  check("落盘内容 = canonicalJson", readFileSync(outAbs, "utf8") === canonicalJson(legalUnits));
  const traceAbs = path.join(root, res.tracePath);
  check("trace 文件存在", existsSync(traceAbs));
  const trace = JSON.parse(readFileSync(traceAbs, "utf8"));
  check("trace.payloadSha256 吻合", trace.payloadSha256 === hashPromptJsonPayload(legalUnits) && res.payloadSha256 === trace.payloadSha256);
  check("trace.outputPath 吻合", trace.outputPath === res.outputPath);

  // 非法写:形状不符必须 throw 且不落盘。
  let threw = false;
  try {
    writePromptOwnedJson(outAbs, badUnits, { root });
  } catch {
    threw = true;
  }
  check("非法 payload 写入被拒(throw)", threw);
  check("被拒后原文件未被污染", readFileSync(outAbs, "utf8") === canonicalJson(legalUnits));

  // 未注册路径:拒写。
  let threw2 = false;
  try {
    writePromptOwnedJson(path.join(root, "随手乱写.json"), { a: 1 }, { root });
  } catch {
    threw2 = true;
  }
  check("未注册路径写入被拒(throw)", threw2);

  // kind 与路径冲突:拒写。
  let threw3 = false;
  try {
    writePromptOwnedJson(outAbs, legalUnits, { root, kind: "target_shots" });
  } catch {
    threw3 = true;
  }
  check("显式 kind 与路径契约冲突被拒", threw3);

  // 全工程扫描:当前 tmp 工程应全绿。
  const scan = validateProjectContracts(root);
  check("scan 全绿且覆盖 ≥1 文件", scan.ok === true && scan.checkedCount >= 1);

  console.log(fails ? `\n❌ selftest ${fails} 项失败` : "\n✅ selftest 全部通过");
  process.exit(fails ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cliMain();
}
