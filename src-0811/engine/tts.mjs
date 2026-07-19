// TTS 语音生成 CLI(能力 P0#5·口播/短剧人声)。
// 业务规则逐字照抄 ShotFun shotfun-core/scripts/services/audio-generation-service.js 的三模式:
//   · single       —— 单句 TTS:选音色(voice-catalog)→ 提交合成 → 落盘;
//   · clone        —— 两步克隆:先用参考音频克隆出 voiceId,再用该 voiceId 做 TTS;
//   · clone-direct —— 克隆音色并直接生成语音(一步);
// 以及校验规则(capability-schema.js#audio-generation):
//   · text 在 single/clone/clone-direct 下必填;
//   · voiceUrl 在 clone/clone-direct 下必填;
//   · clone-direct 的 language 默认 auto→zh;
//   · 音色选取顺序见 ./voice-catalog.mjs(voiceId 精确 → voiceName 名/id → 推荐默认)。
// 端点适配(只换端点,不改规则):
//   · ShotFun OpenAPI createTask/agent_tts_minimax → fanziai OpenAI 兼容 POST {FANZI_BASE_URL}/audio/speech
//     body = { model, input, voice, response_format[, speed] },成功直接回音频二进制,下载落盘;
//   · OpenAI 兼容面没有音色克隆端点(标准只有 /audio/speech 与 /audio/transcriptions),
//     clone / clone-direct 校验照走、请求计划可 --dry-run 打印,真跑时优雅报错待真机探明渠道端点;
//   · fanziai 可能没挂 TTS 渠道(实测连 ASR 渠道都没有)→ 4xx/5xx 时给出「需在 New-API 挂 TTS 渠道」的
//     人话提示,不崩不静默。
//
// 用法:
//   node tts.mjs --text "要合成的台词" --out "输出.mp3" [--voice 温润男声] [--model speech-02-hd]
//        [--format mp3] [--speed 1.0] [--dry-run] [--dir <工程根>]
//   node tts.mjs --kind list [--language 粤语] [--gender female]       # 本地列音色,不花钱
//   node tts.mjs --kind clone --voice-url <参考音频URL> --text ... --out ...        # 待真机探端点
//   node tts.mjs --kind clone-direct --voice-url <参考音频URL> --text ... --out ...  # 待真机探端点
// 环境变量: FANZI_BASE_URL(如 https://api.fanziai.com/v1)、FANZI_KEY;工作目录 SHOTFUN_WORK_DIR(或 --dir)。
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { resolveRoot } from "./lib/paths.mjs";
import { resolveVoice, listVoices, VOICE_PLATFORM, DEFAULT_VOICE_ID } from "./voice-catalog.mjs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function flag(name) {
  return process.argv.includes(`--${name}`);
}

// —— CLI 入参(旗标名照抄 ShotFun capability-schema 的 cli 命名;--voice 是 rebuild 便捷别名) ——
const kind = arg("kind", "single"); // single / clone / clone-direct / list
const text = arg("text");
const voiceShortcut = arg("voice"); // 便捷别名:先按 voiceId 再按 voiceName 匹配(交给 voice-catalog 的 voiceName 分支,它本就名/id 双匹配)
const voiceId = arg("voice-id");
const voiceName = arg("voice-name", voiceShortcut);
const model = arg("model", "speech-02-hd"); // MiniMax 系 TTS 常见模型名;实际以 New-API 渠道挂的模型名为准(needsLiveProbe)
const out = arg("out");
const format = arg("format", "mp3"); // response_format: mp3/wav/pcm/flac 等,以渠道支持为准
const speed = arg("speed"); // 语速倍率,可选
const language = arg("language", "auto"); // 照抄 schema 默认 auto
const voiceUrl = arg("voice-url"); // clone/clone-direct 参考音频 URL
const cloneName = arg("clone-name");
const voicePrefix = arg("voice-prefix");
const dryRun = flag("dry-run");
const root = resolveRoot(arg("dir"));

const KNOWN_KINDS = new Set(["single", "clone", "clone-direct", "list"]);
const base = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
const key = process.env.FANZI_KEY || "";

// —— 校验(照抄 ShotFun:未知 kind 直接拒;conditional required 由 schema-runtime 处理,这里等价实现) ——
if (!KNOWN_KINDS.has(kind)) {
  console.error(`未知的音频 kind: ${kind}(可选 single / clone / clone-direct / list)`);
  process.exit(2);
}
if (kind !== "list") {
  if (!text) { console.error("缺 --text(single/clone/clone-direct 下必填)"); process.exit(2); }
  if (!out && !dryRun) { console.error("缺 --out(输出音频路径,如 输出.mp3)"); process.exit(2); }
}
if ((kind === "clone" || kind === "clone-direct") && !voiceUrl) {
  console.error(`缺 --voice-url(kind=${kind} 下必填:用于声音克隆的参考音频 URL)`);
  process.exit(2);
}

// —— kind=list:本地列音色(照抄 ShotFun 的 kind=list 能力面;适配成免费读内置表) ——
if (kind === "list") {
  const voices = listVoices({ language: arg("language") === "auto" ? "" : arg("language", ""), gender: arg("gender", "") });
  console.log(`[tts] 音色平台=${VOICE_PLATFORM} · 默认音色=${DEFAULT_VOICE_ID} · 命中 ${voices.length} 个:`);
  for (const v of voices) {
    const attrs = [v.attributes?.gender, v.attributes?.age, v.attributes?.tone].filter(Boolean).join("/");
    console.log(`  ${v.voiceId}  ｜${v.voiceName}｜${v.language}${attrs ? `｜${attrs}` : ""}${v.description ? `｜${v.description}` : ""}`);
  }
  process.exit(0);
}

// —— 选音色(照抄 voice-catalog 规则;找不到会抛错,直接如实报) ——
// 适配说明:ShotFun 里 single 不带任何选择器会报 "Missing voice selector",带 --voice-platform 则自动推荐;
// rebuild 只有 minimax 一张内置表,等价于恒传 --voice-platform minimax → 不点名时走推荐默认音色。
let voice;
try {
  voice = resolveVoice({ voiceId, voiceName });
} catch (e) {
  console.error(`[tts] ${e.message}`);
  process.exit(2);
}

// —— 组装请求(OpenAI 兼容 /audio/speech;只发标准字段,speed 给了才带,避免严格渠道 400) ——
function buildSpeechBody(inputText, voiceIdForBody) {
  const body = { model, input: inputText, voice: voiceIdForBody, response_format: format };
  if (speed !== undefined) body.speed = Number(speed);
  return body;
}

// clone-direct 语言规则照抄:auto → zh。
const cloneDirectLanguage = language && language !== "auto" ? language : "zh";

// —— dry-run:照抄 ShotFun 的 dryRun 语义(只出请求计划,不花钱不联网) ——
if (dryRun) {
  if (kind === "single") {
    console.log(JSON.stringify({
      ok: true, dryRun: true, category: "audio", kind,
      request: { endpoint: `${base || "<FANZI_BASE_URL>"}/audio/speech`, body: buildSpeechBody(text, voice.id) },
      voice,
    }, null, 2));
  } else if (kind === "clone") {
    // 照抄两步计划形状(clonePlan → 拿 voiceId → ttsPlan);克隆端点 OpenAI 兼容面没有,待真机探明。
    console.log(JSON.stringify({
      ok: true, dryRun: true, category: "audio", kind,
      clonePlan: { request: { endpoint: "(待真机探明:OpenAI 兼容面无音色克隆端点)", body: { audioUrl: voiceUrl, name: cloneName } } },
      ttsPlan: { request: { endpoint: `${base || "<FANZI_BASE_URL>"}/audio/speech`, body: buildSpeechBody(text, "<voiceId from clone result>") } },
    }, null, 2));
  } else {
    console.log(JSON.stringify({
      ok: true, dryRun: true, category: "audio", kind,
      request: {
        endpoint: "(待真机探明:OpenAI 兼容面无音色克隆端点)",
        body: { audioUrl: voiceUrl, voiceName: cloneName || voiceName, voicePrefix, text, language: cloneDirectLanguage, ...(speed !== undefined ? { speed: Number(speed) } : {}), model },
      },
    }, null, 2));
  }
  process.exit(0);
}

// —— clone / clone-direct 真跑:优雅拒绝(不发明端点),等真机探明渠道后接入 ——
if (kind === "clone" || kind === "clone-direct") {
  console.error(`[tts] kind=${kind} 暂不可真跑:fanziai 的 OpenAI 兼容面没有音色克隆端点(标准只有 /audio/speech、/audio/transcriptions)。`);
  console.error("      需在 New-API 挂支持音色克隆的渠道(如 MiniMax voice_clone / CosyVoice)并真机探明端点后接入;");
  console.error("      可先用 --dry-run 查看照抄 ShotFun 的两步请求计划。");
  process.exit(3);
}

// —— single 真跑:POST /audio/speech → 音频二进制落盘 ——
if (!base || !key) { console.error("缺环境变量 FANZI_BASE_URL / FANZI_KEY"); process.exit(2); }

// 判断「像不像没挂 TTS 渠道」:端点不存在(404/405)、上游不可用(500/502/503)、或错误文案点名渠道/模型。
function looksLikeNoTtsChannel(status, message) {
  if ([404, 405, 500, 502, 503].includes(status)) return true;
  return /渠道|分组|无可用|不支持|unsupported|no available|not found|invalid model|does not exist/i.test(String(message || ""));
}

const ac = new AbortController();
const timer = setTimeout(() => ac.abort(), 120000); // TTS 一般几秒~几十秒,给 2 分钟
try {
  console.log(`[tts] 请求 ${model} · 音色=${voice.id}(${voice.name}${voice.recommended ? "·推荐" : ""}) · ${format} …`);
  const resp = await fetch(`${base}/audio/speech`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(buildSpeechBody(text, voice.id)),
    signal: ac.signal,
  });

  const contentType = resp.headers.get("content-type") || "";
  if (!resp.ok || contentType.includes("application/json")) {
    // 失败(或渠道回了 JSON 错误体):解析错误如实报,并给挂渠道提示,不崩不静默。
    let detail = "";
    try {
      const j = await resp.json();
      detail = JSON.stringify(j.error || j).slice(0, 400);
    } catch {
      detail = (await resp.text().catch(() => "")).slice(0, 400);
    }
    console.error(`[tts] 合成失败(HTTP ${resp.status}): ${detail || "(无错误详情)"}`);
    if (looksLikeNoTtsChannel(resp.status, detail)) {
      console.error("      ↑ 症状像 fanziai 未挂 TTS 渠道:需在 New-API 挂 TTS 渠道(如 MiniMax speech 系 / OpenAI tts-1),");
      console.error(`        并确认渠道模型名与 --model(当前 ${model})一致后重试。`);
    }
    process.exit(1);
  }

  const buf = Buffer.from(await resp.arrayBuffer());
  // 护栏:成功状态但内容过小/像文本,视为异常不落盘(防静默写坏文件)。
  if (buf.length < 200) {
    console.error(`[tts] 响应异常:仅 ${buf.length} 字节(内容开头: ${buf.toString("utf8", 0, Math.min(120, buf.length))})`);
    process.exit(1);
  }
  const outPath = resolve(root, out);
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, buf);
  console.log(`[tts] ✅ 已保存: ${outPath}(${(buf.length / 1024).toFixed(1)} KB)`);
} catch (e) {
  console.error("[tts] 异常:", e.name === "AbortError" ? "超时(>120s)" : e.message);
  process.exit(1);
} finally {
  clearTimeout(timer);
}
