// LLM 返回 JSON 鲁棒解析(能力P0#4·"拆分镜0结果"解药)。
// 规则照抄 ShotFun shotfun-core/scripts/core/model-json-result.js:
//   ① 提取:去 BOM → 优先 ```json 围栏块(允许无闭合围栏=流式截断)→ 否则从首个 {/[ 起裁到末个 }/];
//   ② 上限:raw 文本 >maxBytes(默认 10MB)直接拒,防恶意/失控超长响应拖垮进程;
//   ③ 先严格 JSON.parse,失败才走修复(allowRepair:false 可关);
//   ④ 修复:尾逗号/冗余逗号/缺逗号/单引号/裸键/注释(//与/* */)/截断补闭合/Python 常量(True/False/None);
//      (ShotFun 原版把这步委托给 vendored jsonrepair 库;rebuild 约定单文件自含,这里用容错递归下降
//       解析器等价实现——把 JSON-like 文本直接容错解析成值,再 JSON.stringify 得到修复文本。)
//   ⑤ 风险分类:照抄 ShotFun classifyJsonRepair——语义 token 不变 + 只在末尾补闭合 = low,
//      否则 high(如单引号转双引号会改 token,标 high 供调用方决定是否复核;本适配版不因 high 抛错,
//      解析成功即 ok:true,risk/repairs 作为元数据返回);
//   ⑥ 键存在性校验:requireKeys(ShotFun 是 validate 回调,这里按任务约定收敛为顶层键存在性);
//   ⑦ 原子落盘:atomicWriteJson(同目录 tmp + rename,照抄 ShotFun)。
// 纯代码零网络。适配说明:不写 .shotfun/runs/json_recovery 追踪目录(原版功能,rebuild 账本走
// project-state.mjs,调用方需要留痕时自行用 atomicWriteJson 落)。
//
// 主接口:
//   parseModelJson(text, { maxBytes, requireKeys, allowRepair })
//     → { ok, data, repaired, error, code, extraction, risk, repairs }
// 自测:
//   node engine/lib/json-result.mjs --self-test [--tmp <临时目录>]

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_MODEL_JSON_MAX_BYTES = 10 * 1024 * 1024; // 10MB 上限(照抄 ShotFun)

// ─────────────────────────── 主接口 ───────────────────────────

export function parseModelJson(text, options = {}) {
  const raw = String(text ?? "");
  const maxBytes = positiveInteger(options.maxBytes, DEFAULT_MODEL_JSON_MAX_BYTES);
  const requireKeys = Array.isArray(options.requireKeys) ? options.requireKeys : [];
  const rawBytes = Buffer.byteLength(raw, "utf8");
  const extracted = extractModelJsonCandidate(raw);
  const base = { extraction: extracted.extraction, rawBytes, rawSha256: sha256(raw) };

  // 规则顺序照抄 ShotFun:先查候选为空,再查超限
  if (!extracted.candidate) {
    return fail(base, "MODEL_JSON_NOT_FOUND", "模型返回未包含可识别的 JSON");
  }
  if (rawBytes > maxBytes) {
    return fail(base, "MODEL_JSON_TOO_LARGE", `模型返回超过安全解析上限 ${maxBytes} bytes(实际 ${rawBytes})`);
  }

  // 第一步:严格解析
  let strictError = null;
  try {
    const data = JSON.parse(extracted.candidate);
    const validation = validateRequiredKeys(data, requireKeys);
    if (!validation.ok) {
      return fail(base, "MODEL_JSON_VALIDATION_FAILED",
        `JSON 可解析但未通过键校验: ${validation.errors.slice(0, 4).join("; ")}`);
    }
    return { ok: true, data, repaired: false, error: null, code: null,
      extraction: extracted.extraction, risk: "none", repairs: [] };
  } catch (error) {
    strictError = error;
  }

  if (options.allowRepair === false) {
    return fail(base, "MODEL_JSON_PARSE_FAILED", `不是有效 JSON: ${errorMessage(strictError)}`);
  }

  // 严格解析失败且候选里连 {/[ 都没有 → 纯文字回复,没有 JSON 结构可修复,判 NOT_FOUND
  // (防止修复器把"抱歉,我无法…"这类拒答救成裸字符串;等效 ShotFun 高风险复核拒收的结局)
  if (!/[{[]/.test(extracted.candidate)) {
    return fail(base, "MODEL_JSON_NOT_FOUND", "模型返回是纯文字,未包含可修复的 JSON 结构");
  }

  // 第二步:容错修复
  let repairedText;
  let data;
  try {
    const repairedResult = repairJsonText(extracted.candidate);
    data = repairedResult.value;
    repairedText = repairedResult.repairedText;
  } catch (error) {
    return fail(base, "MODEL_JSON_REPAIR_FAILED",
      `JSON 格式损坏且无法安全修复: 严格解析=${errorMessage(strictError)}; 修复=${errorMessage(error)}`);
  }

  const classification = classifyJsonRepair(extracted.candidate, repairedText);
  const validation = validateRequiredKeys(data, requireKeys);
  if (!validation.ok) {
    return fail(base, "MODEL_JSON_VALIDATION_FAILED",
      `修复后可解析但未通过键校验: ${validation.errors.slice(0, 4).join("; ")}`,
      { risk: classification.risk, repairs: classification.repairs });
  }
  return { ok: true, data, repaired: true, error: null, code: null,
    extraction: extracted.extraction, risk: classification.risk, repairs: classification.repairs };
}

function fail(base, code, message, extra = {}) {
  return { ok: false, data: null, repaired: false, error: message, code,
    extraction: base.extraction, risk: "high", repairs: [], ...extra };
}

function validateRequiredKeys(data, requireKeys) {
  if (!requireKeys.length) return { ok: true, errors: [] };
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["顶层不是对象,无法做键校验"] };
  }
  const missing = requireKeys.filter((k) => !Object.prototype.hasOwnProperty.call(data, String(k)));
  return missing.length
    ? { ok: false, errors: missing.map((k) => `缺少必需键 "${k}"`) }
    : { ok: true, errors: [] };
}

// ─────────────────────── 候选提取(照抄 ShotFun) ───────────────────────

export function extractModelJsonCandidate(rawText) {
  const raw = String(rawText ?? "");
  const withoutBom = raw.replace(/^﻿/, "");
  // 围栏正则允许无闭合 ```(流式被截断也能吃到)
  const fences = Array.from(withoutBom.matchAll(/```(?:json)?\s*([\s\S]*?)(?:```|$)/gi));
  const fenced = fences.find((match) => /[{[]/.test(match[1]));
  if (fenced) {
    return { candidate: trimLikelyJson(fenced[1]), extraction: "code_fence" };
  }

  const firstObject = withoutBom.indexOf("{");
  const firstArray = withoutBom.indexOf("[");
  const first = firstObject < 0 ? firstArray : firstArray < 0 ? firstObject : Math.min(firstObject, firstArray);
  if (first < 0) {
    return { candidate: withoutBom.trim(), extraction: withoutBom === raw ? "raw" : "bom_removed" };
  }

  const candidate = trimLikelyJson(withoutBom.slice(first));
  const exact = first === 0 && candidate === withoutBom.trim();
  return {
    candidate,
    extraction: exact ? (withoutBom === raw ? "raw" : "bom_removed") : "surrounding_text",
  };
}

// 从首个 {/[ 起裁到末个 }/](没有闭合符时保留全文,交给截断修复补闭合)——照抄 ShotFun trimLikelyJson
function trimLikelyJson(value) {
  const trimmed = String(value ?? "").trim();
  const firstObject = trimmed.indexOf("{");
  const firstArray = trimmed.indexOf("[");
  const first = firstObject < 0 ? firstArray : firstArray < 0 ? firstObject : Math.min(firstObject, firstArray);
  if (first < 0) return trimmed;
  const afterStart = trimmed.slice(first);
  const last = Math.max(afterStart.lastIndexOf("}"), afterStart.lastIndexOf("]"));
  return last >= 0 ? afterStart.slice(0, last + 1).trim() : afterStart.trim();
}

// ─────────────────────── 容错修复器(自含实现) ───────────────────────
// 把 JSON-like 文本容错解析成 JS 值。覆盖:单引号字符串/裸键/尾逗号/冗余逗号/缺逗号/
// 行注释与块注释/截断补闭合(对象、数组、字符串、转义符中断)/Python 常量。
// 修复不了的(结构彻底错乱)抛 SyntaxError,由上层归为 MODEL_JSON_REPAIR_FAILED。

export function repairJsonText(text) {
  const src = String(text ?? "");
  const n = src.length;
  let i = 0;

  // 跳过空白 + // 行注释 + /* */ 块注释
  function skipJunk() {
    while (i < n) {
      const c = src[i];
      if (/\s/u.test(c)) { i += 1; continue; }
      if (c === "/" && src[i + 1] === "/") {
        i += 2;
        while (i < n && src[i] !== "\n") i += 1;
        continue;
      }
      if (c === "/" && src[i + 1] === "*") {
        i += 2;
        while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i += 1;
        i = Math.min(i + 2, n);
        continue;
      }
      break;
    }
  }

  function parseValue() {
    skipJunk();
    if (i >= n) throw new SyntaxError("输入意外结束");
    const c = src[i];
    if (c === "{") return parseObject();
    if (c === "[") return parseArray();
    if (c === '"' || c === "'") return parseString(c);
    return parsePrimitive();
  }

  // 字符串:支持单/双引号;截断(EOF)自动收口;
  // 行内没闭合就换行时,若下一行以 , } ] " ' 开头判为缺右引号并在此收口,否则视为多行字符串继续吃。
  function parseString(quote) {
    i += 1; // 吃开引号
    let out = "";
    while (i < n) {
      const c = src[i];
      if (c === "\\") {
        const next = src[i + 1];
        if (next === undefined) { i = n; break; } // 截断在转义符上
        i += 2;
        switch (next) {
          case "n": out += "\n"; break;
          case "t": out += "\t"; break;
          case "r": out += "\r"; break;
          case "b": out += "\b"; break;
          case "f": out += "\f"; break;
          case "u": {
            const hex = src.slice(i, i + 4);
            if (/^[0-9a-fA-F]{4}$/.test(hex)) { out += String.fromCharCode(parseInt(hex, 16)); i += 4; }
            else out += "u";
            break;
          }
          default: out += next; // \" \' \\ \/ 及其它:保留字符本身
        }
        continue;
      }
      if (c === quote) { i += 1; return out; }
      if (c === "\n") {
        let j = i + 1;
        while (j < n && (src[j] === " " || src[j] === "\t" || src[j] === "\r")) j += 1;
        if (j >= n || ",}]\"'".includes(src[j])) return out; // 缺右引号,收口(换行符留给外层跳过)
        out += c; // 多行字符串:保留换行继续
        i += 1;
        continue;
      }
      out += c;
      i += 1;
    }
    return out; // 截断:吃到 EOF 收口
  }

  // 裸 token:true/false/null/Python 常量/数字/缺引号的裸词(裸词当字符串救回)
  function parsePrimitive() {
    const start = i;
    while (i < n && !/[\s,\]}:"']/u.test(src[i])) i += 1;
    const rawToken = src.slice(start, i);
    if (!rawToken) throw new SyntaxError(`位置 ${i} 出现意外字符 "${src[i]}"`);
    if (rawToken === "true" || rawToken === "True" || rawToken === "TRUE") return true;
    if (rawToken === "false" || rawToken === "False" || rawToken === "FALSE") return false;
    if (rawToken === "null" || rawToken === "None" || rawToken === "NULL" || rawToken === "undefined") return null;
    if (rawToken === "NaN" || rawToken === "Infinity" || rawToken === "-Infinity") return null; // JSON 无此常量,归 null
    if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(rawToken)) {
      const num = Number(rawToken);
      if (Number.isFinite(num)) return num;
    }
    return rawToken; // 裸词当字符串
  }

  function parseObject() {
    i += 1; // 吃 {
    const obj = {};
    for (;;) {
      skipJunk();
      if (i >= n) return obj;                    // 截断:补闭合
      if (src[i] === "}") { i += 1; return obj; }
      if (src[i] === ",") { i += 1; continue; }  // 尾逗号/冗余逗号:跳过
      // 键:带引号或裸键
      let key;
      const c = src[i];
      if (c === '"' || c === "'") {
        key = parseString(c);
      } else {
        const start = i;
        while (i < n && !/[\s:,"'{}[\]]/u.test(src[i])) i += 1;
        key = src.slice(start, i);
        if (!key) { i += 1; continue; }          // 怪字符防死循环:跳过一个字符
      }
      skipJunk();
      if (i < n && src[i] === ":") i += 1;       // 缺冒号也容忍(直接读值)
      skipJunk();
      if (i >= n) { obj[key] = null; return obj; }              // 截断在键后
      if (src[i] === "}") { obj[key] = null; i += 1; return obj; }
      if (src[i] === ",") { obj[key] = null; i += 1; continue; } // 键后无值
      obj[key] = parseValue();
      skipJunk();
      if (i < n && src[i] === ",") { i += 1; continue; }
      if (i < n && src[i] === "}") { i += 1; return obj; }
      if (i >= n) return obj;                    // 截断:补闭合
      // 缺逗号:下一个 token 直接开新键 → 继续循环(等效补逗号)
    }
  }

  function parseArray() {
    i += 1; // 吃 [
    const arr = [];
    for (;;) {
      skipJunk();
      if (i >= n) return arr;                    // 截断:补闭合
      if (src[i] === "]") { i += 1; return arr; }
      if (src[i] === ",") { i += 1; continue; }  // 尾逗号/冗余逗号:跳过
      arr.push(parseValue());
      skipJunk();
      if (i < n && src[i] === ",") { i += 1; continue; }
      if (i < n && src[i] === "]") { i += 1; return arr; }
      if (i >= n) return arr;                    // 截断:补闭合
      // 缺逗号 → 继续循环(等效补逗号)
    }
  }

  const value = parseValue();
  return { value, repairedText: JSON.stringify(value) };
}

// ─────────────────── 修复风险分类(照抄 ShotFun classifyJsonRepair) ───────────────────
// low = 语义 token(字符串/数字/字面量)一个没动 + 结构只在末尾补了应补的闭合符;其余 high。

export function classifyJsonRepair(original, repaired) {
  const before = tokenizeJsonLike(original);
  const after = tokenizeJsonLike(repaired);
  const sameSemanticTokens = equalTokenLists(before.semantic, after.semantic);
  const beforeWithoutCommas = before.structural.filter((token) => token !== ",");
  const afterWithoutCommas = after.structural.filter((token) => token !== ",");
  const expectedClosers = expectedTerminalClosers(before.structural);
  const sharedStructuralPrefix = startsWithTokens(afterWithoutCommas, beforeWithoutCommas);
  const addedStructuralSuffix = sharedStructuralPrefix
    ? afterWithoutCommas.slice(beforeWithoutCommas.length)
    : [];
  const safeTerminalClosers =
    sharedStructuralPrefix && addedStructuralSuffix.join("") === expectedClosers.join("");
  const addedCommaSlots = multisetDifference(after.commaSlots, before.commaSlots);
  const removedCommaSlots = multisetDifference(before.commaSlots, after.commaSlots);
  const lowRisk =
    sameSemanticTokens &&
    !before.unterminatedString &&
    !before.mismatchedClosingToken &&
    safeTerminalClosers;
  const repairs = [];
  if (addedCommaSlots.length) repairs.push("missing_comma");
  if (removedCommaSlots.length) repairs.push("trailing_or_redundant_comma");
  for (const closer of addedStructuralSuffix) {
    repairs.push(closer === "}" ? "missing_closing_brace" : "missing_closing_bracket");
  }
  if (!sameSemanticTokens) repairs.push("content_token_changed");
  if (!safeTerminalClosers) repairs.push("non_terminal_structure_changed");
  if (before.unterminatedString) repairs.push("unterminated_string");
  if (!repairs.length && original !== repaired) repairs.push("other_syntax_change");

  return { risk: lowRisk ? "low" : "high", repairs: [...new Set(repairs)] };
}

// JSON-like 文本分词:语义 token(字符串/裸词)+ 结构 token({}[],:)+ 逗号槽位——照抄 ShotFun
function tokenizeJsonLike(value) {
  const text = String(value ?? "");
  const semantic = [];
  const structural = [];
  const commaSlots = [];
  const stack = [];
  let unterminatedString = false;
  let mismatchedClosingToken = false;
  let structuralWithoutCommaCount = 0;

  for (let index = 0; index < text.length; ) {
    const char = text[index];
    if (/\s/u.test(char)) { index += 1; continue; }
    if (char === '"') {
      const start = index;
      index += 1;
      let escaped = false;
      let closed = false;
      while (index < text.length) {
        const current = text[index];
        index += 1;
        if (escaped) escaped = false;
        else if (current === "\\") escaped = true;
        else if (current === '"') { closed = true; break; }
      }
      semantic.push({ type: "string", raw: text.slice(start, index) });
      if (!closed) unterminatedString = true;
      continue;
    }
    if ("{}[],:".includes(char)) {
      if (char === ",") {
        commaSlots.push(`${semantic.length}:${structuralWithoutCommaCount}`);
      } else {
        structuralWithoutCommaCount += 1;
      }
      structural.push(char);
      if (char === "{" || char === "[") {
        stack.push(char);
      } else if (char === "}" || char === "]") {
        const expected = char === "}" ? "{" : "[";
        if (stack.at(-1) === expected) stack.pop();
        else mismatchedClosingToken = true;
      }
      index += 1;
      continue;
    }
    const start = index;
    while (index < text.length && !/\s/u.test(text[index]) && !'"{}[],:'.includes(text[index])) {
      index += 1;
    }
    semantic.push({ type: "bare", raw: text.slice(start, index) });
  }

  return { semantic, structural, commaSlots, stack, unterminatedString, mismatchedClosingToken };
}

// 按结构 token 推算"末尾还应补哪些闭合符"——照抄 ShotFun
function expectedTerminalClosers(structuralTokens) {
  const stack = [];
  for (const token of structuralTokens) {
    if (token === "{" || token === "[") stack.push(token);
    else if (token === "}" && stack.at(-1) === "{") stack.pop();
    else if (token === "]" && stack.at(-1) === "[") stack.pop();
  }
  return stack.reverse().map((token) => (token === "{" ? "}" : "]"));
}

function equalTokenLists(left, right) {
  return (
    left.length === right.length &&
    left.every((token, index) => token.type === right[index].type && token.raw === right[index].raw)
  );
}

function startsWithTokens(value, prefix) {
  return value.length >= prefix.length && prefix.every((token, index) => value[index] === token);
}

function multisetDifference(values, subtractedValues) {
  const remaining = new Map();
  for (const value of subtractedValues) {
    remaining.set(value, (remaining.get(value) || 0) + 1);
  }
  return values.filter((value) => {
    const count = remaining.get(value) || 0;
    if (!count) return true;
    remaining.set(value, count - 1);
    return false;
  });
}

// ─────────────────────── 原子落盘(照抄 ShotFun) ───────────────────────
// 同目录写 tmp 再 rename,避免半截 JSON 落盘;返回绝对路径。

export function atomicWriteJson(file, payload) {
  const absolutePath = path.resolve(file);
  mkdirSync(path.dirname(absolutePath), { recursive: true });
  const temporaryPath = path.join(
    path.dirname(absolutePath),
    `.${path.basename(absolutePath)}.${process.pid}.${Date.now()}.tmp`,
  );
  try {
    writeFileSync(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    renameSync(temporaryPath, absolutePath);
  } finally {
    try {
      unlinkSync(temporaryPath);
    } catch {
      // rename 成功时 tmp 已不存在,忽略
    }
  }
  return absolutePath;
}

// ─────────────────────── 工具函数 ───────────────────────

function sha256(value) {
  return createHash("sha256").update(String(value ?? "")).digest("hex");
}

function errorMessage(error) {
  return String(error?.message ?? error ?? "").trim();
}

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

// ─────────────────────── 内嵌冒烟自测 ───────────────────────
// node engine/lib/json-result.mjs --self-test [--tmp <临时目录>]

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

function runSelfTest() {
  let pass = 0;
  let failCount = 0;
  const check = (name, cond, detail) => {
    if (cond) { pass += 1; console.log(`  ✅ ${name}`); }
    else { failCount += 1; console.error(`  ❌ ${name}${detail ? ` → ${detail}` : ""}`); }
  };

  console.log("[json-result self-test]");

  // 1. fenced 包裹 + 前后废话
  let r = parseModelJson('好的,结果如下:\n```json\n{"a": 1, "b": [2, 3]}\n```\n希望有帮助!');
  check("1 fenced包裹", r.ok && r.data.a === 1 && r.data.b[1] === 3 && r.repaired === false && r.extraction === "code_fence",
    JSON.stringify(r));

  // 2. 尾逗号(对象+数组双处)
  r = parseModelJson('{"shots": [{"id": 1}, {"id": 2},], "title": "x",}');
  check("2 尾逗号", r.ok && r.repaired === true && r.data.shots.length === 2 && r.data.title === "x",
    JSON.stringify(r));

  // 3. 单引号 + 裸键
  r = parseModelJson("{'scene': '天台', desc: 'night rain'}");
  check("3 单引号+裸键", r.ok && r.repaired === true && r.data.scene === "天台" && r.data.desc === "night rain",
    JSON.stringify(r));

  // 4. 裸对象 + 前后废话(无围栏)
  r = parseModelJson('以下是拆分镜结果: {"scenes":[{"id":1,"beat":"开场"}]} 如需调整请告知。');
  check("4 前后废话裸对象", r.ok && r.extraction === "surrounding_text" && r.data.scenes[0].beat === "开场",
    JSON.stringify(r));

  // 5. 截断(字符串中间被掐断 + 缺三层闭合)
  r = parseModelJson('{"scenes":[{"id":1,"desc":"雨夜巷口,主角回头');
  check("5 截断补闭合", r.ok && r.repaired === true && r.data.scenes[0].desc === "雨夜巷口,主角回头",
    JSON.stringify(r));

  // 6. 注释(行+块)
  r = parseModelJson('{ // 场次列表\n "a": 1, /* 备注 */ "b": 2 }');
  check("6 注释剥除", r.ok && r.repaired === true && r.data.a === 1 && r.data.b === 2, JSON.stringify(r));

  // 7. 缺逗号
  r = parseModelJson('{"a": 1 "b": {"c": 2} "d": [3 4]}');
  check("7 缺逗号", r.ok && r.repaired === true && r.data.b.c === 2 && r.data.d[1] === 4, JSON.stringify(r));

  // 8. fenced 无闭合围栏(流式截断)
  r = parseModelJson('```json\n{"a": [1, 2');
  check("8 无闭合围栏+截断", r.ok && r.repaired === true && r.data.a[1] === 2, JSON.stringify(r));

  // 9. Python 常量
  r = parseModelJson('{"ok": True, "skip": None, "bad": False}');
  check("9 Python常量", r.ok && r.data.ok === true && r.data.skip === null && r.data.bad === false,
    JSON.stringify(r));

  // 10. requireKeys 通过 + 缺键拒绝
  r = parseModelJson('{"shots": []}', { requireKeys: ["shots"] });
  const r10b = parseModelJson('{"shots": []}', { requireKeys: ["shots", "title"] });
  check("10 requireKeys", r.ok && !r10b.ok && r10b.code === "MODEL_JSON_VALIDATION_FAILED" && /title/.test(r10b.error),
    JSON.stringify({ pass: r.ok, fail: r10b }));

  // 11. maxBytes 超限拒绝
  r = parseModelJson(`{"a": "${"x".repeat(100)}"}`, { maxBytes: 50 });
  check("11 maxBytes上限", !r.ok && r.code === "MODEL_JSON_TOO_LARGE", JSON.stringify(r));

  // 12. 完全没有 JSON
  r = parseModelJson("抱歉,我无法完成这个请求。");
  check("12 无JSON拒绝", !r.ok && r.code === "MODEL_JSON_NOT_FOUND", JSON.stringify(r));

  // 13. allowRepair:false 时坏 JSON 直接失败
  r = parseModelJson('{"a": 1,}', { allowRepair: false });
  check("13 allowRepair:false", !r.ok && r.code === "MODEL_JSON_PARSE_FAILED", JSON.stringify(r));

  // 14. 风险分类:纯截断补闭合 = low;单引号改写 = high
  r = parseModelJson('{"a": [1, 2');
  const r14b = parseModelJson("{'a': 1}");
  check("14 风险分类", r.ok && r.risk === "low" && r14b.ok && r14b.risk === "high",
    JSON.stringify({ truncated: { risk: r.risk, repairs: r.repairs }, quotes: { risk: r14b.risk } }));

  // 15. 原子落盘 roundtrip
  const tmpDir = arg("tmp", path.join(process.cwd(), ".json-result-selftest"));
  const tmpFile = path.join(tmpDir, "roundtrip.json");
  try {
    atomicWriteJson(tmpFile, { hello: "世界", n: 42 });
    const back = JSON.parse(readFileSync(tmpFile, "utf8"));
    check("15 原子落盘roundtrip", back.hello === "世界" && back.n === 42);
  } catch (e) {
    check("15 原子落盘roundtrip", false, errorMessage(e));
  } finally {
    try { if (existsSync(tmpFile)) rmSync(tmpDir, { recursive: true, force: true }); } catch { /* 忽略清理失败 */ }
  }

  console.log(`[json-result self-test] ${pass} 过 / ${failCount} 挂`);
  process.exit(failCount ? 1 : 0);
}

// 直接运行本文件且带 --self-test 才跑自测(被 import 时零副作用)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--self-test")) {
  runSelfTest();
}
