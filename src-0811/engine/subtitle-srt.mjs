// 字幕 SRT 转换 CLI(成片字幕链·纯本地零网络)。
// 读 ASR segments JSON → 写标准 .srt(HH:MM:SS,mmm 时间轴 + 序号 + 空行分隔)。
// 业务规则逐字照抄 ShotFun subtitle-segments-to-srt.py:
//   · 时间戳 = round(秒*1000) 毫秒 → 时/分/秒/毫秒 逐段 divmod,零填充 %02d:%02d:%02d,%03d。
//   · 空文本(trim 后为空)过滤跳过。
//   · 序号沿用原始位置(enumerate start=1),空段被跳过时序号可留空档,与源脚本一致。
//   · 块之间空行分隔,末尾补一个换行(有内容时)。
//
// 输入兼容:
//   · asr-audio.mjs 产出 { schemaVersion, language, prob, segments:[{start,end,text,…}] }
//   · 原生 whisper { language, segments:[…] }
//   · 顶层直接是数组 [{start,end,text}, …](ShotFun 源脚本的输入形态)
//
// 用法:
//   node subtitle-srt.mjs --in "<台词/asr.json>" --out "<成片/EP01.srt>" [--lang zh]
//        [--state-dir "<WORK_DIR>"]   ← 可选:登记进 .shotfun/artifacts.json(工作台右栏索引)
//   自测:node subtitle-srt.mjs --self-test
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { registerArtifact } from "./lib/project-state.mjs"; // 可选工程态(仅 --state-dir 时写)

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

const pad = (n, w) => String(n).padStart(w, "0");

// 秒 → SRT 时间戳 HH:MM:SS,mmm(逐字照抄 py 的 divmod 链)。非有限值兜 0,不崩。
export function secondsToSrtTs(value) {
  let v = Number(value);
  if (!Number.isFinite(v) || v < 0) v = 0;
  const totalMs = Math.round(v * 1000);
  let rem = totalMs;
  const hours = Math.floor(rem / 3_600_000); rem -= hours * 3_600_000;
  const minutes = Math.floor(rem / 60_000); rem -= minutes * 60_000;
  const seconds = Math.floor(rem / 1000); const ms = rem - seconds * 1000;
  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)},${pad(ms, 3)}`;
}

// 取一段的台词文本(主用 text;宽容兼容 textTarget/textSource/content 字段名)。
function segText(seg) {
  const raw = seg?.text ?? seg?.textTarget ?? seg?.textSource ?? seg?.content ?? "";
  return String(raw).trim();
}

// segments[] → SRT 文本。序号沿用原始位置(与 py 的 enumerate 一致,空段跳过留档)。
export function buildSrt(segments) {
  const list = Array.isArray(segments) ? segments : [];
  const blocks = [];
  for (let i = 0; i < list.length; i += 1) {
    const seg = list[i];
    const t = segText(seg);
    if (!t) continue; // 空文本过滤
    const index = i + 1; // enumerate(start=1)
    blocks.push([
      String(index),
      `${secondsToSrtTs(seg?.start ?? 0)} --> ${secondsToSrtTs(seg?.end ?? 0)}`,
      t,
    ].join("\n"));
  }
  return blocks.join("\n\n") + (blocks.length ? "\n" : "");
}

// 从任意兼容形态里掏出 segments 数组。
function extractSegments(parsed) {
  if (Array.isArray(parsed)) return parsed; // 顶层数组(ShotFun 源形态)
  if (parsed && Array.isArray(parsed.segments)) return parsed.segments; // {segments:[…]}
  return null;
}

async function runCli() {
  if (hasFlag("self-test") || hasFlag("selftest")) return runSelfTest();

  const inPath = arg("in");
  const outPath = arg("out");
  const lang = arg("lang", ""); // 可选:仅记录/预留,SRT 标准正文无语言字段,不改内容。
  const stateDir = arg("state-dir", "");
  if (!inPath || !outPath) {
    console.error('用法: node subtitle-srt.mjs --in <asr.json> --out <字幕.srt> [--lang zh] [--state-dir <WORK_DIR>]\n或自测: node subtitle-srt.mjs --self-test');
    process.exit(2);
  }

  let raw;
  try {
    raw = await readFile(inPath, "utf8");
  } catch (e) {
    console.error(`[subtitle-srt] 读输入失败: ${inPath} → ${e.message}`);
    process.exit(1);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    console.error(`[subtitle-srt] 输入不是合法 JSON: ${e.message}`);
    process.exit(1);
  }
  const segments = extractSegments(parsed);
  if (!segments) {
    console.error("[subtitle-srt] 找不到 segments(需顶层数组或 {segments:[…]})");
    process.exit(1);
  }

  const srt = buildSrt(segments);
  const kept = srt ? srt.trimEnd().split("\n\n").length : 0;
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, srt, "utf8");
  console.log(`[subtitle-srt] ✅ ${kept} 条字幕 → ${outPath}${lang ? ` (lang=${lang})` : ""}`);

  // 工程态:登记这份字幕(有 --state-dir 才写)。非致命:转换成功绝不因写状态失败而挂。
  if (stateDir) {
    try {
      await registerArtifact(stateDir, { type: "subtitle", label: basename(outPath), path: outPath, stage: "subtitle", status: "ready", count: kept });
    } catch (e) { console.warn(`[subtitle-srt] ⚠ 写工程态失败(不影响字幕): ${e.message}`); }
  }
}

// ─────────────────────────── 免费冒烟自测(零网络·纯本地) ───────────────────────────
async function runSelfTest() {
  let pass = 0, fail = 0;
  const check = (name, cond, detail) => {
    if (cond) { pass += 1; console.log(`  ✅ ${name}`); }
    else { fail += 1; console.error(`  ❌ ${name}${detail ? ` → ${detail}` : ""}`); }
  };
  console.log("[subtitle-srt self-test]");

  // 1 时间戳格式化(整数秒/半秒/时分秒进位)
  check("1 时间戳 0s", secondsToSrtTs(0) === "00:00:00,000", secondsToSrtTs(0));
  check("2 时间戳 2.5s", secondsToSrtTs(2.5) === "00:00:02,500", secondsToSrtTs(2.5));
  check("3 时间戳 3661.5s → 01:01:01,500", secondsToSrtTs(3661.5) === "01:01:01,500", secondsToSrtTs(3661.5));
  check("4 时间戳 3663.25s → 01:01:03,250", secondsToSrtTs(3663.25) === "01:01:03,250", secondsToSrtTs(3663.25));
  check("5 非有限值兜 0", secondsToSrtTs(undefined) === "00:00:00,000" && secondsToSrtTs(NaN) === "00:00:00,000");

  // 6-9 空文本过滤 + 序号沿用原位 + 空行分隔 + 末尾换行
  const sample = [
    { start: 0, end: 2.5, text: "你好" },
    { start: 2.5, end: 5, text: "   " },          // 空(trim 后)→ 跳过,序号 2 留档
    { start: 3661.5, end: 3663.25, text: " 世界 " }, // 前后空白应被 trim
  ];
  const expected =
    "1\n00:00:00,000 --> 00:00:02,500\n你好\n\n" +
    "3\n01:01:01,500 --> 01:01:03,250\n世界\n";
  const srt = buildSrt(sample);
  check("6 空文本被过滤(3 段→2 条)", srt.trimEnd().split("\n\n").length === 2, JSON.stringify(srt));
  check("7 序号沿用原始位置(1,3)", /^1\n/.test(srt) && srt.includes("\n\n3\n"), JSON.stringify(srt));
  check("8 台词前后空白被 trim", srt.includes("\n世界\n") && !srt.includes(" 世界 "), JSON.stringify(srt));
  check("9 整体 SRT 逐字符匹配", srt === expected, JSON.stringify({ got: srt, want: expected }));
  check("10 末尾恰一个换行", srt.endsWith("世界\n") && !srt.endsWith("\n\n"), JSON.stringify(srt.slice(-6)));

  // 11 空/全空输入 → 空字符串(不加尾换行)
  check("11 全空输入→空串", buildSrt([{ text: "" }, { text: "  " }]) === "", JSON.stringify(buildSrt([{ text: "" }])));
  check("12 非数组输入→空串", buildSrt(null) === "" && buildSrt(undefined) === "");

  // 13 兼容字段名:textTarget 也能取到
  check("13 兼容 textTarget 字段", buildSrt([{ start: 0, end: 1, textTarget: "Hi" }]).includes("\nHi\n"));

  // 14-15 端到端:写临时 asr.json(两种形态)→ 跑转换 → 读回 .srt 校验
  const { mkdtempSync, writeFileSync, readFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const tmp = mkdtempSync(join(process.env.SCRATCHPAD_DIR || tmpdir(), "srt-selftest-"));
  try {
    // 形态 A:{segments:[…]}(asr-audio.mjs 产出)
    const inA = join(tmp, "asr.json"), outA = join(tmp, "a.srt");
    writeFileSync(inA, JSON.stringify({ schemaVersion: "asr.v1", language: "zh", segments: sample }), "utf8");
    const rA = await runConvertForTest(inA, outA);
    check("14 端到端 {segments} 形态", rA === 0 && readFileSync(outA, "utf8") === expected, JSON.stringify({ code: rA }));

    // 形态 B:顶层数组(ShotFun 源形态)
    const inB = join(tmp, "arr.json"), outB = join(tmp, "b.srt");
    writeFileSync(inB, JSON.stringify(sample), "utf8");
    const rB = await runConvertForTest(inB, outB);
    check("15 端到端 顶层数组形态", rB === 0 && readFileSync(outB, "utf8") === expected, JSON.stringify({ code: rB }));
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* 忽略清理失败 */ }
  }

  console.log(`[subtitle-srt self-test] ${pass} 过 / ${fail} 挂`);
  process.exit(fail ? 1 : 0);
}

// 自测内部:纯函数走一遍读→转→写(不经 process.exit,便于断言返回码)。
async function runConvertForTest(inPath, outPath) {
  try {
    const parsed = JSON.parse(await readFile(inPath, "utf8"));
    const segments = extractSegments(parsed);
    if (!segments) return 1;
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, buildSrt(segments), "utf8");
    return 0;
  } catch { return 1; }
}

// 直接运行本文件才执行 CLI(被 import 时零副作用)。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
