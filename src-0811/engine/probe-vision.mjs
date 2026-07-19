// 视觉能力探针 CLI(★转绘 M1 第一步·解 R1)。用户在场跑一次,确认:
//   ① fanziai /v1/chat/completions 到底哪些模型真吃 image_url(抽帧多模态理解的地基);
//   ② (可选)顺手试整段视频以 video_url 直喂能不能被接受(能=加分,不能=走抽帧,零影响)。
// 会花一点点钱(每模型一次小图请求),所以要用户在场看中转站账单。本脚本只打印诊断,不落业务产物。
//
// 用法:
//   node probe-vision.mjs --image "<测试图.jpg>"                 # 直接拿一张图探
//   node probe-vision.mjs --video "<源片.mp4>"                   # 从视频中段抽一帧当测试图
//   [--models "claude-sonnet-4-6,gpt-5,gpt-5.5,gemini-2.5-flash"] # 覆盖候选模型清单
//   [--probe-video-url]                                          # 额外试:整段(截 3s 小片)以 video_url 直喂
//   [--question "用一句话描述这张图里有什么"]                    # 覆盖提问
// 环境:FANZI_BASE_URL(如 https://api.fanziai.com/v1)、FANZI_KEY。ffmpeg 走 PATH。
import { readFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { run } from "./lib/ff.mjs";

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function hasFlag(name) { return process.argv.includes(`--${name}`); }

const imageArg = arg("image", "");
const videoArg = arg("video", "");
const question = arg("question", "用一句话客观描述这张图里有什么(人物/场景/动作)。若看不到图请直说『没有收到图片』。");
const probeVideoUrl = hasFlag("probe-video-url");
// 默认候选:全部走 catalog 在册的多模态文本模型(Claude/GPT 一定吃 image_url),外加几个 gemini 猜测 id(中转站有就中,没有就报错,零成本信息)。
const DEFAULT_MODELS = ["claude-sonnet-4-6", "gpt-5", "gpt-5.5", "claude-opus-4-8", "gemini-2.5-flash", "gemini-3-flash", "gemini-3-pro"];
const models = (arg("models", "") || "").split(",").map((s) => s.trim()).filter(Boolean);
const candidateModels = models.length ? models : DEFAULT_MODELS;

const base = (process.env.FANZI_BASE_URL || "").replace(/\/+$/, "");
const key = process.env.FANZI_KEY || "";
if (!base || !key) { console.error("缺环境变量 FANZI_BASE_URL / FANZI_KEY"); process.exit(2); }
if (!imageArg && !videoArg) { console.error("需 --image <图> 或 --video <源片>(二选一)"); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const workDir = join(tmpdir(), `probe-vision-${process.pid}`);
const cleanup = [];

async function httpJson(url, body, timeoutMs = 120000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    const text = await resp.text();
    let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { ok: resp.ok, status: resp.status, body: parsed, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, status: 0, body: null, ms: Date.now() - t0, error: e.name === "AbortError" ? `超时 ${timeoutMs}ms` : `${e.name}: ${e.message}` };
  } finally { clearTimeout(timer); }
}

// 从 chat/completions 响应里挖模型回答文本。
function extractReply(body) {
  if (!body || typeof body !== "object") return "";
  const c = body.choices?.[0];
  const msg = c?.message;
  if (typeof msg?.content === "string") return msg.content.trim();
  if (Array.isArray(msg?.content)) return msg.content.map((p) => (typeof p === "string" ? p : p?.text || "")).join("").trim();
  if (typeof c?.text === "string") return c.text.trim();
  return "";
}
function extractErr(body, status, error) {
  if (error) return error;
  const e = body?.error;
  if (e) return typeof e === "string" ? e : (e.message || e.code || JSON.stringify(e)).toString();
  if (typeof body === "string" && body) return body.slice(0, 200);
  return `HTTP ${status}`;
}
// 粗判:回答里是否透着"我看不到图"(说明该模型/渠道没真收到 image_url)。
function looksBlind(reply) {
  const s = (reply || "").toLowerCase();
  return /没有收到图|看不到图|无法查看|无法看到|cannot see|can't see|no image|not able to see|didn'?t receive|未收到/.test(s);
}

async function main() {
  await mkdir(workDir, { recursive: true });

  // 1) 准备测试图(直接给图 or 从视频中段抽一帧)
  let imagePath = imageArg;
  if (!imagePath) {
    if (!existsSync(videoArg)) { console.error(`源视频不存在: ${videoArg}`); process.exit(1); }
    imagePath = join(workDir, "frame.jpg");
    cleanup.push(imagePath);
    // 中段附近抽一帧(避开黑场开头);拿不到时长就 -ss 5。
    const meta = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", videoArg]);
    let mid = 5;
    try { const d = Number(JSON.parse(meta.out)?.format?.duration) || 0; if (d > 2) mid = Math.min(d / 2, d - 1); } catch {}
    const fr = await run("ffmpeg", ["-y", "-ss", String(mid), "-i", videoArg, "-frames:v", "1", "-vf", "scale=-2:480", "-q:v", "5", imagePath]);
    if (fr.spawnError) { console.error("找不到 ffmpeg(请确认已在 PATH 上):", fr.err); process.exit(1); }
    if (fr.code !== 0 || !existsSync(imagePath)) { console.error("从视频抽测试帧失败:\n" + (fr.err || "").split("\n").slice(-6).join("\n")); process.exit(1); }
    console.log(`[probe] 已从视频 @${mid.toFixed(1)}s 抽一帧作测试图\n`);
  } else if (!existsSync(imagePath)) {
    console.error(`测试图不存在: ${imagePath}`); process.exit(1);
  }
  const imgBuf = await readFile(imagePath);
  const imgDataUrl = `data:image/jpeg;base64,${imgBuf.toString("base64")}`;
  console.log(`[probe] 测试图 ${(imgBuf.byteLength / 1024).toFixed(0)}KB · base 端点 ${base}/chat/completions`);
  console.log(`[probe] 候选模型: ${candidateModels.join(", ")}\n`);

  // 2) 逐模型探 image_url
  console.log("=== image_url 透传探测(抽帧多模态理解地基)===");
  const imageResults = [];
  for (const model of candidateModels) {
    const body = {
      model,
      messages: [{ role: "user", content: [{ type: "text", text: question }, { type: "image_url", image_url: { url: imgDataUrl } }] }],
      max_tokens: 300,
    };
    const r = await httpJson(`${base}/chat/completions`, body);
    if (r.ok) {
      const reply = extractReply(r.body);
      const blind = looksBlind(reply);
      const verdict = !reply ? "⚠ 空回答" : blind ? "✗ 收到请求但看不到图(渠道没透传 image_url)" : "✓ 能看图";
      imageResults.push({ model, ok: !blind && !!reply, verdict, ms: r.ms });
      console.log(`  ${verdict.startsWith("✓") ? "✓" : "✗"} ${model.padEnd(22)} ${String(r.ms + "ms").padEnd(8)} ${verdict}`);
      if (reply) console.log(`      回答: ${reply.slice(0, 120).replace(/\s+/g, " ")}`);
    } else {
      imageResults.push({ model, ok: false, verdict: extractErr(r.body, r.status, r.error), ms: r.ms });
      console.log(`  ✗ ${model.padEnd(22)} ${String(r.ms + "ms").padEnd(8)} HTTP ${r.status}: ${extractErr(r.body, r.status, r.error).slice(0, 120)}`);
    }
    await sleep(300);
  }

  // 3) 可选:整段视频以 video_url 直喂(截 3s 小片做「接受性」探测,不是真理解)
  let videoResults = [];
  if (probeVideoUrl) {
    console.log("\n=== video_url 直喂探测(能=加分·截 3s 360p 小片测接受性)===");
    const src = videoArg || imageArg; // 只有给了视频才有意义
    if (!videoArg || !existsSync(videoArg)) {
      console.log("  (跳过:--probe-video-url 需配 --video <源片>)");
    } else {
      const clip = join(workDir, "clip.mp4");
      cleanup.push(clip);
      const cr = await run("ffmpeg", ["-y", "-ss", "0", "-t", "3", "-i", videoArg, "-vf", "scale=-2:360", "-c:v", "libx264", "-preset", "veryfast", "-an", clip]);
      if (cr.code !== 0 || !existsSync(clip)) {
        console.log("  ⚠ 截小片失败,跳过 video_url 探测");
      } else {
        const clipBuf = await readFile(clip);
        const clipUrl = `data:video/mp4;base64,${clipBuf.toString("base64")}`;
        console.log(`  小片 ${(clipBuf.byteLength / 1024).toFixed(0)}KB`);
        for (const model of candidateModels) {
          // 各家 video 内容块字段名不统一,试最常见的 video_url。
          const body = {
            model,
            messages: [{ role: "user", content: [{ type: "text", text: "这段视频里发生了什么?一句话。" }, { type: "video_url", video_url: { url: clipUrl } }] }],
            max_tokens: 300,
          };
          const r = await httpJson(`${base}/chat/completions`, body, 180000);
          const reply = r.ok ? extractReply(r.body) : "";
          const good = r.ok && reply && !looksBlind(reply);
          videoResults.push({ model, ok: good });
          console.log(`  ${good ? "✓" : "✗"} ${model.padEnd(22)} ${good ? "接受 video_url" : (r.ok ? "收到但没看到视频" : `HTTP ${r.status}: ${extractErr(r.body, r.status, r.error).slice(0, 80)}`)}`);
          await sleep(300);
        }
      }
    }
  }

  // 4) 结论
  console.log("\n=== 结论 ===");
  const canSee = imageResults.filter((r) => r.ok);
  if (canSee.length) {
    console.log(`✓ 抽帧路线可行。能吃 image_url 的模型: ${canSee.map((r) => r.model).join(", ")}`);
    console.log(`  建议 analyze-video.mjs --model 用: ${canSee[0].model}(候选里最靠前的能看图项)`);
  } else {
    console.log("✗ 没有模型能吃 image_url!需检查 base 端点/模型名/中转站是否开多模态。抽帧路线暂不可行,先联系中转站。");
  }
  if (probeVideoUrl) {
    const canVideo = videoResults.filter((r) => r.ok);
    console.log(canVideo.length ? `✓ 加分:${canVideo.map((r) => r.model).join(", ")} 接受 video_url(可拿到声音信息)` : "· video_url 均不接受 → 按设计走抽帧,管线零影响");
  }
}

main()
  .catch((e) => { console.error("[probe] 异常:", e.message); process.exitCode = 1; })
  .finally(async () => { await rm(workDir, { recursive: true, force: true }).catch(() => {}); });
