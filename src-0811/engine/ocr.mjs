// 图片 OCR CLI(能力 P1#16·转绘看竞品字幕/画面文字用)。
// 忠实照抄 ShotFun scripts/cli/ocr-images.swift 的接口形状:
//   输出 JSON = { path, lines:[ { text, confidence, minY } ] }
//   · 多语言(--lang)· 每行置信度(confidence 0..1)· 行的 Y 坐标(minY,归一化·底为原点,与 Vision 一致)
//   · lines 按 minY 降序(图像顶部的行排前),与 swift 的 sorted { $0.minY > $1.minY } 一致。
// Windows 无 Apple Vision 框架 → 走两条,任选其一(默认自动挑):
//   ① 本地 tesseract(PATH 上有就用·免费·离线):tesseract <img> stdout --oem 1 -l <lang> tsv
//      —— 加 tsv 输出配置才拿得到 swift 那样的「置信度 + 行 Y 坐标」结构化结果(纯 stdout 文本没有)。
//   ② 云 OCR(fanziai 多模态模型看图转述文字·/chat/completions 带 image_url·会花一点点钱)。
//   两条都不通 → 优雅报错(非零退出 + 明确指路),绝不静默。
//
// 用法:
//   node ocr.mjs --image "<图.png>" --out "<结果.json>" [--lang chi_sim+eng]
//        [--engine tesseract|vision-model]   # 省略=自动(有 tesseract 优先,否则云)
//        [--model claude-sonnet-4-6]         # 仅云路:多模态文本模型(默认在册·确定吃 image_url)
//   node ocr.mjs --self-test                 # 免费冒烟自测(纯函数·不联网·不调外部二进制)
// 环境(仅云路需要):FANZI_BASE_URL(如 https://api.fanziai.com/v1)、FANZI_KEY。
import { writeFile, mkdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve, extname } from "node:path";
import { run } from "./lib/ff.mjs";
import { parseModelJson } from "./lib/json-result.mjs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(name) { return process.argv.includes(`--${name}`); }

// 数值裁剪到 [lo,hi];NaN → def。
function clampNum(v, lo, hi, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(hi, Math.max(lo, n));
}
function round4(n) { return Math.round(n * 1e4) / 1e4; }

// ── 引擎①:本地 tesseract ──────────────────────────────────────────────

// tesseract 是否在 PATH 上(取版本;spawnError=没装/不在 PATH)。
async function tesseractAvailable() {
  const r = await run("tesseract", ["--version"]);
  return !r.spawnError && r.code === 0;
}

// 解析 tesseract TSV 输出 → lines[{text,confidence,minY}](纯函数·可自测)。
// TSV 列:level page_num block_num par_num line_num word_num left top width height conf text
// level==1 是整页(拿图像高度);level==5 是单词(拿文字/置信度/bbox)。按 (block,par,line) 聚成整行。
export function parseTesseractTsv(tsv) {
  const rows = String(tsv || "").split(/\r?\n/).filter((l) => l.length);
  if (rows.length < 2) return [];
  const header = rows[0].split("\t");
  const col = {};
  header.forEach((h, i) => { col[h.trim()] = i; });
  const need = ["level", "block_num", "par_num", "line_num", "top", "height", "conf", "text"];
  if (need.some((k) => col[k] === undefined)) return []; // 非预期表头 → 交给上层报错
  const textIdx = col.text;

  // 图像高度:优先整页行(level==1)的 height,否则用所有词 bottom 的最大值兜底。
  let imgH = 0;
  const words = [];
  for (let r = 1; r < rows.length; r++) {
    const p = rows[r].split("\t");
    const level = Number(p[col.level]);
    const top = Number(p[col.top]);
    const height = Number(p[col.height]);
    if (level === 1 && height > 0) imgH = height;
    if (level !== 5) continue;
    const text = p.slice(textIdx).join("\t").trim(); // text 是末列;拼回可能的残余(tesseract 不在文字里塞 \t,冗余保险)
    if (!text) continue;
    const conf = Number(p[col.conf]);
    if (!(conf >= 0)) continue; // 词级 conf 恒 >=0;-1 是结构行
    words.push({
      key: `${p[col.block_num]}-${p[col.par_num]}-${p[col.line_num]}`,
      text, conf, top, bottom: top + height,
    });
  }
  if (!words.length) return [];
  if (!(imgH > 0)) imgH = Math.max(...words.map((w) => w.bottom)) || 1;

  // 按行 key 聚合(保序:同一行的词本就相邻)。
  const byLine = new Map();
  for (const w of words) {
    let g = byLine.get(w.key);
    if (!g) { g = { texts: [], confs: [], top: w.top, bottom: w.bottom }; byLine.set(w.key, g); }
    g.texts.push(w.text);
    g.confs.push(w.conf);
    g.top = Math.min(g.top, w.top);
    g.bottom = Math.max(g.bottom, w.bottom);
  }

  const lines = [];
  for (const g of byLine.values()) {
    const text = g.texts.join(" ").trim();
    if (!text) continue;
    const confidence = round4(g.confs.reduce((a, b) => a + b, 0) / g.confs.length / 100); // 0..100 → 0..1
    // Vision 的 boundingBox.minY = 底边(底为原点·归一化)。像素 top-origin → minY = 1 - bottom/imgH。
    const minY = round4(clampNum(1 - g.bottom / imgH, 0, 1, 0));
    lines.push({ text, confidence, minY });
  }
  // 顶部行排前(minY 大者在前),与 swift 一致。
  lines.sort((a, b) => b.minY - a.minY);
  return lines;
}

async function ocrTesseract(image, lang) {
  // 忠实照抄任务给定命令形状 `tesseract <img> stdout --oem 1 -l <lang>`,追加 tsv 配置换结构化输出。
  const r = await run("tesseract", [image, "stdout", "--oem", "1", "-l", lang, "tsv"]);
  if (r.spawnError) return { ok: false, err: "tesseract 不在 PATH 上" };
  if (r.code !== 0) {
    const tail = (r.err || "").split("\n").slice(-4).join("\n").trim();
    // 缺语言包是最常见的真失败(如没装 chi_sim.traineddata)。
    return { ok: false, err: `tesseract 退出码 ${r.code}${tail ? `:\n${tail}` : ""}` };
  }
  return { ok: true, lines: parseTesseractTsv(r.out) };
}

// ── 引擎②:云多模态 OCR ────────────────────────────────────────────────

// 从 chat/completions 响应挖回答文本(与 probe-vision 一致的健壮取法)。
function extractReply(body) {
  if (!body || typeof body !== "object") return "";
  const c = body.choices?.[0];
  const msg = c?.message;
  if (typeof msg?.content === "string") return msg.content.trim();
  if (Array.isArray(msg?.content)) return msg.content.map((p) => (typeof p === "string" ? p : p?.text || "")).join("").trim();
  if (typeof c?.text === "string") return c.text.trim();
  return "";
}

// 模型 JSON({lines:[{text,y,confidence}]})→ lines[{text,confidence,minY}](纯函数·可自测)。
// 约定 y=从上到下 0(顶)..1(底);转成 swift 语义 minY = 1 - y(底为原点),再按 minY 降序。
export function mapVisionLines(obj) {
  const src = Array.isArray(obj?.lines) ? obj.lines : [];
  const lines = [];
  for (const it of src) {
    const text = String(it?.text ?? "").trim();
    if (!text) continue;
    const y = clampNum(it?.y, 0, 1, 0.5);
    const confidence = round4(clampNum(it?.confidence, 0, 1, 0.9)); // 模型没给置信度 → 默认 0.9
    const minY = round4(clampNum(1 - y, 0, 1, 0.5));
    lines.push({ text, confidence, minY });
  }
  lines.sort((a, b) => b.minY - a.minY);
  return lines;
}

async function ocrVisionModel(image, model, lang) {
  const base = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
  const key = process.env.FANZI_KEY || "";
  if (!base || !key) return { ok: false, err: "云 OCR 需环境变量 FANZI_BASE_URL / FANZI_KEY(未设)" };
  if (!existsSync(image)) return { ok: false, err: `图片不存在: ${image}` };

  const buf = await readFile(image);
  const ext = extname(image).toLowerCase().replace(".", "") || "png";
  const mime = ext === "jpg" ? "jpeg" : ext;
  const dataUrl = `data:image/${mime};base64,${buf.toString("base64")}`;
  const question =
    `你是 OCR 引擎。识别这张图片里所有可见文字(语言线索:${lang})。` +
    `严格只输出 JSON,不要解释、不要 markdown 代码块,格式:` +
    `{"lines":[{"text":"该行文字","y":0.08,"confidence":0.98}]}。` +
    `y=该行竖直位置 0(最上)到 1(最下);confidence=该行清晰可辨程度 0..1;按从上到下顺序列出。` +
    `图中无任何文字时返回 {"lines":[]}。`;

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 120000);
  try {
    const resp = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: [{ type: "text", text: question }, { type: "image_url", image_url: { url: dataUrl } }] }],
        max_tokens: 2000,
      }),
      signal: ac.signal,
    });
    const text = await resp.text();
    let body; try { body = JSON.parse(text); } catch { body = text; }
    if (!resp.ok) {
      const e = body?.error;
      const msg = e ? (typeof e === "string" ? e : e.message || JSON.stringify(e)) : (typeof body === "string" ? body.slice(0, 200) : `HTTP ${resp.status}`);
      return { ok: false, err: `云 OCR HTTP ${resp.status}: ${String(msg).slice(0, 200)}` };
    }
    const reply = extractReply(body);
    if (!reply) return { ok: false, err: `模型 ${model} 返回空回答(可能不吃 image_url·先跑 probe-vision 探测)` };
    const parsed = parseModelJson(reply, { requireKeys: ["lines"] });
    if (!parsed.ok) return { ok: false, err: `解析模型 JSON 失败(${parsed.code}): ${parsed.error}\n原文末尾: ${reply.slice(-200)}` };
    return { ok: true, lines: mapVisionLines(parsed.data) };
  } catch (e) {
    return { ok: false, err: e.name === "AbortError" ? "云 OCR 超时(>120s)" : `云 OCR 异常: ${e.message}` };
  } finally { clearTimeout(timer); }
}

// ── 免费自测(纯函数·不联网·不调外部二进制)────────────────────────────

function selfTest() {
  let pass = 0, fail = 0;
  const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.error(`  ✗ ${name}`); } };
  const near = (a, b) => Math.abs(a - b) < 1e-6;

  console.log("=== ocr.mjs --self-test(免费·纯函数)===");

  // 1) tesseract TSV 解析:两行(顶部英文双词 + 底部中文),图高 800。
  const tsv = [
    "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
    "1\t1\t0\t0\t0\t0\t0\t0\t1000\t800\t-1\t",
    "5\t1\t1\t1\t1\t1\t100\t50\t80\t30\t96\tHello",
    "5\t1\t1\t1\t1\t2\t190\t50\t90\t30\t90\tworld",
    "5\t1\t1\t1\t2\t1\t100\t600\t120\t40\t85\t字幕",
  ].join("\n");
  const tl = parseTesseractTsv(tsv);
  ok("tsv: 聚成 2 行", tl.length === 2);
  ok("tsv: 顶部行排前(Hello world)", tl[0]?.text === "Hello world");
  ok("tsv: 词拼行 + 置信度取均值/100", near(tl[0]?.confidence, 0.93));
  ok("tsv: 顶部行 minY=1-80/800=0.9", near(tl[0]?.minY, 0.9));
  ok("tsv: 底部行 字幕 minY=1-640/800=0.2", tl[1]?.text === "字幕" && near(tl[1]?.minY, 0.2));

  // 2) tesseract TSV 边界:空/垃圾 → []
  ok("tsv: 空输入 → []", parseTesseractTsv("").length === 0);
  ok("tsv: 无表头垃圾 → []", parseTesseractTsv("garbage\nfoo bar").length === 0);

  // 3) 云模型 JSON 映射:含空文字/越界值。
  const vm = mapVisionLines({ lines: [
    { text: "标题", y: 0.1, confidence: 0.99 },
    { text: "底部字幕", y: 0.85 },            // 缺 confidence → 默认 0.9
    { text: "   ", y: 0.5 },                  // 空文字 → 过滤
    { text: "越界", y: 1.4, confidence: 2 },  // y/confidence 越界 → 裁剪
  ] });
  ok("vision: 空文字被过滤(3 行)", vm.length === 3);
  ok("vision: 顶部『标题』排前 minY=0.9", vm[0]?.text === "标题" && near(vm[0]?.minY, 0.9));
  ok("vision: 缺置信度默认 0.9", vm.find((l) => l.text === "底部字幕")?.confidence === 0.9);
  ok("vision: y 裁剪到 1 → 越界 minY=0 排最后", vm[vm.length - 1]?.text === "越界" && near(vm[vm.length - 1]?.minY, 0));
  ok("vision: confidence 裁剪到 1", vm.find((l) => l.text === "越界")?.confidence === 1);
  ok("vision: 非数组 lines → []", mapVisionLines({}).length === 0);

  console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
  return fail === 0;
}

// ── 主流程 ─────────────────────────────────────────────────────────────

async function main() {
  const image = arg("image");
  const out = arg("out");
  const lang = arg("lang", "chi_sim+eng");
  const model = arg("model", "claude-sonnet-4-6"); // 与 analyze-video 一致:在册确定吃 image_url
  const engine = arg("engine", ""); // "" = 自动
  if (!image || !out) {
    console.error("用法: --image <图> --out <结果.json> [--lang chi_sim+eng] [--engine tesseract|vision-model] [--model claude-sonnet-4-6]");
    console.error("   或 --self-test");
    process.exit(2);
  }
  if (!existsSync(image)) { console.error(`图片不存在: ${image}`); process.exit(1); }
  if (engine && !["tesseract", "vision-model"].includes(engine)) {
    console.error(`--engine 只能是 tesseract 或 vision-model(收到: ${engine})`); process.exit(2);
  }

  // 选路:显式 --engine 优先;否则自动(有 tesseract 优先·免费离线,否则云)。
  let chosen = engine;
  let result;
  if (chosen === "tesseract") {
    if (!(await tesseractAvailable())) {
      console.error("指定 --engine tesseract 但 PATH 上没有 tesseract。请安装 tesseract-ocr(并装 chi_sim/eng 语言包),或改用 --engine vision-model。");
      process.exit(1);
    }
    result = await ocrTesseract(image, lang);
  } else if (chosen === "vision-model") {
    result = await ocrVisionModel(image, model, lang);
  } else {
    // 自动
    if (await tesseractAvailable()) {
      chosen = "tesseract";
      console.log("[ocr] 自动选路:检测到本地 tesseract(免费离线)");
      result = await ocrTesseract(image, lang);
    } else {
      chosen = "vision-model";
      console.log("[ocr] 自动选路:未见本地 tesseract → 走云多模态(会花一点点钱)");
      result = await ocrVisionModel(image, model, lang);
    }
  }

  if (!result?.ok) {
    // 优雅报错:两条路都不通时给出双向指路。
    console.error(`[ocr] ${chosen} 失败: ${result?.err || "未知错误"}`);
    if (chosen === "tesseract") console.error("→ 可改用云:--engine vision-model(需 FANZI_BASE_URL/FANZI_KEY)");
    else console.error("→ 可改用本地:安装 tesseract-ocr 后用 --engine tesseract(免费离线)");
    process.exit(1);
  }

  // 落盘:忠实 swift OcrResult 形状 { path, lines } + 少量元信息(不破坏形状)。
  const payload = {
    schemaVersion: "ocr.v1",
    path: resolve(image),
    engine: chosen,
    lang,
    lines: result.lines || [],
  };
  await mkdir(dirname(resolve(out)), { recursive: true });
  await writeFile(resolve(out), JSON.stringify(payload, null, 2), "utf8");
  console.log(`[ocr] ✅ ${payload.lines.length} 行文字(引擎=${chosen})已存: ${resolve(out)}`);
  if (payload.lines.length) {
    for (const l of payload.lines.slice(0, 12)) console.log(`  minY=${l.minY} conf=${l.confidence}  ${l.text}`);
    if (payload.lines.length > 12) console.log(`  …(共 ${payload.lines.length} 行)`);
  } else {
    console.log("  (未识别到文字)");
  }
}

if (hasFlag("self-test")) {
  process.exit(selfTest() ? 0 : 1);
} else {
  main().catch((e) => { console.error("[ocr] 异常:", e.message); process.exit(1); });
}
