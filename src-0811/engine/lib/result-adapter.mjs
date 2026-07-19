// 结果归一适配器(能力P1#9)。逐字照抄 ShotFun
//   D:\ShotFunClaw\agent-skills\shotfun-core\scripts\core\result-adapter.js
// 的字段挖掘规则(TaskResult DTO 语义),只换到 rebuild 约定:单文件自含(不 import
// api-client.js,把它的 extractResultUrls/extractAssetRefs/collectUrls/collectAssetRefs
// 内联进来),题材中立,纯代码零网络。
//
// 功能:把各服务(图/视频/音/文本)返回的杂响应,按多字段兜底挖出 url/asset/text,
// 归一成稳定的 { urls[], assetRefs[], text } 结构。调用方只认这三个字段,不必关心
// 上游是 /images/generations、/videos 轮询、还是 /chat/completions 的原始形状。
//
// 主接口:
//   adaptResult(raw, { kind }) → { urls, assetRefs, text }
//     · raw  —— 任意上游响应(对象 / JSON 字符串 / 嵌套 resultData 均可)
//     · kind —— 可选提示 'image'|'video'|'audio'|'text';给了就把该类字段的 url 排到前面,
//               让 urls[0] 命中调用方想要的那条;不给则按 ShotFun 的类型探测顺序自动判定。
//   adaptTaskResult(raw) —— 附带的 ShotFun 全量归一(typed result + artifacts),供需要富结构时用。
//
// 自测(免费,纯本地):
//   node engine/lib/result-adapter.mjs --self-test
import { pathToFileURL } from "node:url";

// ─────────────────────────── 主接口 ───────────────────────────

// 精简三字段接口:{ urls, assetRefs, text }
export function adaptResult(raw, options = {}) {
  const kind = normalizeKind(options.kind);
  const payload = extractResultPayload(raw);

  // url:递归挖 raw 与解析后的 payload(catch images data[].url / videos 轮询 url 等任意嵌套)
  //     + ShotFun 已知字段(imageUrl/images/videoUrl/lastFrameUrl/url/resultUrl/providerUrl/sourceUrl/fileInfos.*)
  const urls = unique([
    ...collect(raw, collectUrls),
    ...collect(payload, collectUrls),
    ...knownUrls(payload),
  ]);
  // kind 偏置:把与 kind(或自动探测类型)对应字段的 url 排前面
  const effectiveKind = kind || detectType(payload);
  const orderedUrls = orderUrlsByKind(urls, payload, effectiveKind);

  // assetRefs:Asset:// 引用(兼容裸 asset-id → 归一成 Asset://)
  const assetRefs = unique([
    ...collect(raw, collectAssetRefs),
    ...collect(payload, collectAssetRefs),
    ...knownAssetRefs(payload),
  ]);

  const text = pickText(payload);

  return { urls: orderedUrls, assetRefs, text };
}

// ─────────────────────── ShotFun 全量归一(照抄) ───────────────────────
// 需要 typed result / artifacts 富结构时用;精简接口 adaptResult 只是它的三字段投影。

export function adaptTaskResult(task) {
  const payload = extractResultPayload(task);
  const resultUrls = unique([
    ...collect(task, collectUrls),
    ...knownUrls(payload),
  ]);
  const assetRefs = unique([
    ...collect(task, collectAssetRefs),
    ...knownAssetRefs(payload),
  ]);
  const textArtifacts = knownTextArtifacts(payload);
  const result = buildResult(payload, resultUrls, assetRefs);
  const artifacts = buildArtifacts(payload, result, textArtifacts, assetRefs);

  return cleanObject({
    resultPayload: payload,
    result,
    resultUrls,
    assetRefs,
    textArtifacts,
    artifacts,
  });
}

// 从嵌套响应里剥出"结果载荷"对象(照抄 ShotFun 的候选优先级)
export function extractResultPayload(task) {
  const candidates = [
    task?.resultData,
    task?.data?.resultData,
    task?.result,
    task?.data?.result,
    task?.data,
    task,
  ];
  for (const candidate of candidates) {
    const parsed = parseJsonObject(candidate);
    if (parsed && Object.keys(parsed).length) return parsed;
  }
  return {};
}

// ─────────────────────── typed result(照抄 ShotFun buildResult) ───────────────────────

function buildResult(payload, resultUrls, assetRefs) {
  const imageUrls = unique([...toArray(payload.imageUrl), ...toArray(payload.images)].filter(isHttpUrl));
  if (imageUrls.length) {
    return cleanObject({
      type: "image",
      urls: imageUrls,
      model: payload.model,
      steps: payload.steps,
      width: payload.width,
      height: payload.height,
    });
  }

  const videoUrls = unique(toArray(payload.videoUrl).filter(isHttpUrl));
  if (videoUrls.length) {
    return cleanObject({
      type: "video",
      urls: videoUrls,
      lastFrameUrl: isHttpUrl(payload.lastFrameUrl) ? payload.lastFrameUrl : undefined,
      status: payload.status,
      resolution: payload.resolution,
      duration: payload.duration ?? payload.durationSeconds,
      fps: payload.fps,
      seed: payload.seed,
    });
  }

  const audioUrls = unique([
    ...toArray(payload.url),
    ...collectValues(payload.fileInfos, ["url", "audioUrl", "fileUrl"]),
  ].filter(isHttpUrl));
  if (audioUrls.length) {
    return cleanObject({
      type: "audio",
      urls: audioUrls,
      audioInfo: payload.audioInfo,
      success: payload.success,
      message: payload.message,
    });
  }

  if (isNonEmptyString(payload.content) || isNonEmptyString(payload.response)) {
    return cleanObject({
      type: "text",
      content: payload.content ?? payload.response,
      model: payload.model,
      usage: payload.usage,
    });
  }

  const analysisText = extractAnalysisText(payload);
  if (analysisText !== undefined) {
    const usage = cleanObject({
      inputTokens: payload.inputTokens,
      outputTokens: payload.outputTokens,
      totalTokens: payload.totalTokens,
      actualCost: payload.actualCost,
      consumeAmount: payload.consumeAmount,
    });
    return cleanObject({
      type: "text",
      content: analysisText,
      usage: Object.keys(usage).length ? usage : undefined,
    });
  }

  if (isNonEmptyString(payload.assetUri) || isNonEmptyString(payload.providerAssetId)) {
    return cleanObject({
      type: "asset",
      refs: assetRefs,
      providerAssetId: payload.providerAssetId,
      assetUri: payload.assetUri,
      providerUrl: payload.providerUrl,
      sourceUrl: payload.sourceUrl,
      status: payload.status,
      errorCode: payload.errorCode,
      errorMessage: payload.errorMessage,
    });
  }

  const groupId = payload.groupId ?? (isGroupId(payload.id) ? payload.id : undefined);
  if (groupId !== undefined || payload.providerGroupId !== undefined) {
    return cleanObject({
      type: "asset_group",
      groupId,
      providerGroupId: payload.providerGroupId,
      groupType: payload.groupType,
    });
  }

  if (isPlainTextResult(payload)) {
    return { type: "text", content: payload.result };
  }

  return { type: "data", data: payload };
}

function buildArtifacts(payload, result, textArtifacts, assetRefs) {
  const artifacts = [];
  for (const url of result?.type === "image" ? result.urls : []) {
    artifacts.push({ kind: "image", name: "image", url });
  }
  for (const url of result?.type === "video" ? result.urls : []) {
    artifacts.push({ kind: "video", name: "video", url });
  }
  if (result?.type === "video" && isHttpUrl(result.lastFrameUrl)) {
    artifacts.push({ kind: "image", name: "last-frame", url: result.lastFrameUrl });
  }
  for (const url of result?.type === "audio" ? result.urls : []) {
    artifacts.push({ kind: "audio", name: "audio", url });
  }
  for (const text of textArtifacts) {
    artifacts.push({ kind: "text", name: text.name, text: text.text });
  }
  for (const ref of assetRefs) {
    artifacts.push({ kind: "asset_ref", name: payload.name || "asset", url: ref });
  }
  if (result?.type === "asset_group") {
    artifacts.push(cleanObject({
      kind: "asset_group",
      name: "asset-group",
      ref: result.providerGroupId ?? result.groupId,
    }));
  }
  return artifacts;
}

// ─────────────────────── 字段挖掘(照抄 ShotFun) ───────────────────────

function knownUrls(payload) {
  return unique([
    ...toArray(payload.imageUrl),
    ...toArray(payload.images),
    ...toArray(payload.videoUrl),
    ...toArray(payload.lastFrameUrl),
    ...toArray(payload.url),
    ...toArray(payload.resultUrl),
    ...toArray(payload.providerUrl),
    ...toArray(payload.sourceUrl),
    ...collectValues(payload.fileInfos, ["url", "audioUrl", "fileUrl"]),
  ].filter(isHttpUrl));
}

function knownAssetRefs(payload) {
  return unique([
    payload.assetUri,
    payload.providerAssetId,
  ].filter(isAssetRef).map(normalizeAssetRef));
}

function knownTextArtifacts(payload) {
  const artifacts = [];
  if (isNonEmptyString(payload.content)) artifacts.push({ name: "content", text: payload.content });
  if (isNonEmptyString(payload.response)) artifacts.push({ name: "response", text: payload.response });
  const analysisText = extractAnalysisText(payload);
  if (isNonEmptyString(analysisText)) artifacts.push({ name: "analysisText", text: analysisText });
  if (isNonEmptyString(payload.result) && !isHttpUrl(payload.result)) artifacts.push({ name: "result", text: payload.result });
  return artifacts;
}

// text 单值:按 ShotFun 字段优先级 content > response > analysisText > result(非 url);
// 末尾追加 rebuild 端点适配(端点切换,非业务规则改写):/chat/completions 规范字段
// choices[0].message.content(或 choices[0].text)——ShotFun 的 TaskResult 已把文本归一到
// content 字段,rebuild 直连 /chat/completions 原始形状时补这一层兜底,绝不覆盖上面的优先级。
function pickText(payload) {
  if (isNonEmptyString(payload.content)) return payload.content;
  if (isNonEmptyString(payload.response)) return payload.response;
  const analysis = extractAnalysisText(payload);
  if (isNonEmptyString(analysis)) return analysis;
  if (isNonEmptyString(payload.result) && !isHttpUrl(payload.result)) return payload.result;
  const choice = payload.choices?.[0];
  const chat = choice?.message?.content ?? choice?.text;
  if (isNonEmptyString(chat)) return chat;
  return "";
}

function extractAnalysisText(payload) {
  if (!payload || typeof payload !== "object") return undefined;
  if (typeof payload.analysisText === "string") return payload.analysisText;
  const rawResponse = parseJsonObject(payload.rawResponse) || payload.rawResponse;
  if (rawResponse && typeof rawResponse === "object" && typeof rawResponse.analysisText === "string") {
    return rawResponse.analysisText;
  }
  return undefined;
}

// ─────────────────────── kind 探测与 url 排序 ───────────────────────

// 归一 kind 提示:小写,兼容常见别名
function normalizeKind(kind) {
  const k = String(kind ?? "").trim().toLowerCase();
  if (!k) return "";
  if (k === "img" || k === "picture" || k === "photo") return "image";
  if (k === "vid" || k === "movie") return "video";
  if (k === "sound" || k === "voice" || k === "tts") return "audio";
  if (k === "txt" || k === "chat" || k === "llm") return "text";
  return k;
}

// 自动探测:镜像 buildResult 的判定顺序(image → video → audio → text → asset → …)
function detectType(payload) {
  if (unique([...toArray(payload.imageUrl), ...toArray(payload.images)].filter(isHttpUrl)).length) return "image";
  if (unique(toArray(payload.videoUrl).filter(isHttpUrl)).length) return "video";
  const audioUrls = unique([
    ...toArray(payload.url),
    ...collectValues(payload.fileInfos, ["url", "audioUrl", "fileUrl"]),
  ].filter(isHttpUrl));
  if (audioUrls.length) return "audio";
  if (isNonEmptyString(payload.content) || isNonEmptyString(payload.response)) return "text";
  if (extractAnalysisText(payload) !== undefined) return "text";
  if (isNonEmptyString(payload.assetUri) || isNonEmptyString(payload.providerAssetId)) return "asset";
  return "data";
}

// 与 kind 对应字段的 url 提前(其余保序追加)
function orderUrlsByKind(urls, payload, kind) {
  if (!urls.length) return urls;
  const preferredFields = {
    image: [...toArray(payload.imageUrl), ...toArray(payload.images)],
    video: [...toArray(payload.videoUrl), ...toArray(payload.lastFrameUrl)],
    audio: [...toArray(payload.url), ...collectValues(payload.fileInfos, ["url", "audioUrl", "fileUrl"])],
  }[kind];
  if (!preferredFields) return urls;
  const urlSet = new Set(urls);
  const preferred = unique(preferredFields.filter(isHttpUrl)).filter((u) => urlSet.has(u));
  if (!preferred.length) return urls;
  return unique([...preferred, ...urls]);
}

// ─────────────────────── 递归收集器(内联 api-client.js) ───────────────────────

function collect(value, collector) {
  const out = [];
  collector(value, out);
  return out;
}

function collectUrls(value, urls) {
  if (!value) return;
  if (typeof value === "string") {
    if (value.startsWith("http://") || value.startsWith("https://")) urls.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectUrls(item, urls);
    return;
  }
  if (typeof value === "object") {
    for (const nested of Object.values(value)) collectUrls(nested, urls);
  }
}

function collectAssetRefs(value, refs) {
  if (!value) return;
  if (typeof value === "string") {
    if (value.startsWith("Asset://")) refs.push(value);
    if (/^asset-[A-Za-z0-9_-]+$/.test(value)) refs.push(`Asset://${value}`);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAssetRefs(item, refs);
    return;
  }
  if (typeof value === "object") {
    for (const nested of Object.values(value)) collectAssetRefs(nested, refs);
  }
}

// 按 key 名深度收集值(照抄 ShotFun collectValues,给 fileInfos 挖 url)
function collectValues(value, keys) {
  const matches = [];
  const wanted = new Set(keys);

  function walk(node) {
    if (!node) return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node !== "object") return;
    for (const [key, nested] of Object.entries(node)) {
      if (wanted.has(key)) matches.push(nested);
      walk(nested);
    }
  }

  walk(value);
  return matches.flatMap(toArray);
}

// ─────────────────────── 工具函数(照抄 ShotFun) ───────────────────────

function parseJsonObject(value) {
  if (!value) return undefined;
  if (typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value !== "string") return undefined;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function toArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function isHttpUrl(value) {
  return typeof value === "string" && (value.startsWith("http://") || value.startsWith("https://"));
}

function isAssetRef(value) {
  return typeof value === "string" && (value.startsWith("Asset://") || /^asset-[A-Za-z0-9_-]+$/.test(value));
}

function normalizeAssetRef(value) {
  return value.startsWith("Asset://") ? value : `Asset://${value}`;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isPlainTextResult(payload) {
  return Object.keys(payload).length === 1 && isNonEmptyString(payload.result) && !isHttpUrl(payload.result);
}

function isGroupId(value) {
  return typeof value === "string" && /^group[-_][A-Za-z0-9_-]+$/.test(value.trim());
}

function unique(values) {
  return [...new Set(values.filter((value) => value !== undefined && value !== null && value !== ""))];
}

function cleanObject(value) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));
}

// ─────────────────────── 内嵌冒烟自测 ───────────────────────
// node engine/lib/result-adapter.mjs --self-test

function runSelfTest() {
  let pass = 0;
  let failCount = 0;
  const check = (name, cond, detail) => {
    if (cond) { pass += 1; console.log(`  ✅ ${name}`); }
    else { failCount += 1; console.error(`  ❌ ${name}${detail ? ` → ${detail}` : ""}`); }
  };

  console.log("[result-adapter self-test]");

  // 1. 图:OpenAI images/generations 形状(url 埋在 data[].url,靠递归挖出)
  let r = adaptResult({ data: [{ url: "https://cdn.x/a.png" }] }, { kind: "image" });
  check("1 图-data[].url", r.urls[0] === "https://cdn.x/a.png" && r.assetRefs.length === 0 && r.text === "",
    JSON.stringify(r));

  // 2. 图:ShotFun TaskResult 形状(imageUrl 数组)
  r = adaptResult({ resultData: { imageUrl: ["https://cdn.x/1.png", "https://cdn.x/2.png"] } });
  check("2 图-imageUrl数组", r.urls.length === 2 && r.urls[0] === "https://cdn.x/1.png", JSON.stringify(r));

  // 3. 视频:videoUrl + lastFrameUrl,kind=video 让主视频排最前
  r = adaptResult({ videoUrl: "https://cdn.x/v.mp4", lastFrameUrl: "https://cdn.x/last.png" }, { kind: "video" });
  check("3 视频-主+尾帧", r.urls[0] === "https://cdn.x/v.mp4" && r.urls.includes("https://cdn.x/last.png"),
    JSON.stringify(r));

  // 4. 音频:fileInfos 深挖 url
  r = adaptResult({ fileInfos: [{ audioUrl: "https://cdn.x/a.mp3" }] }, { kind: "audio" });
  check("4 音频-fileInfos", r.urls[0] === "https://cdn.x/a.mp3", JSON.stringify(r));

  // 5. 文本:ShotFun content 字段
  r = adaptResult({ resultData: { content: "分镜台词逐字文本" } }, { kind: "text" });
  check("5 文本-content", r.text === "分镜台词逐字文本" && r.urls.length === 0, JSON.stringify(r));

  // 6. 文本:rebuild /chat/completions 原始形状(choices[0].message.content 兜底)
  r = adaptResult({ choices: [{ message: { role: "assistant", content: "来自 chat 端点" } }] });
  check("6 文本-chat端点兜底", r.text === "来自 chat 端点", JSON.stringify(r));

  // 7. 文本:analyze-video 的 analysisText 内嵌在 rawResponse 字符串
  r = adaptResult({ resultData: { rawResponse: JSON.stringify({ analysisText: "画面分析结论" }) } });
  check("7 文本-analysisText内嵌", r.text === "画面分析结论", JSON.stringify(r));

  // 8. 资产引用:Asset:// 与裸 asset-id 都归一为 Asset://
  r = adaptResult({ resultData: { assetUri: "Asset://abc", extra: "asset-XY_9" } });
  check("8 资产引用归一", r.assetRefs.includes("Asset://abc") && r.assetRefs.includes("Asset://asset-XY_9"),
    JSON.stringify(r));

  // 9. raw 是 JSON 字符串(整个响应体是字符串)
  r = adaptResult('{"imageUrl":"https://cdn.x/s.png"}', { kind: "image" });
  check("9 raw为JSON字符串", r.urls[0] === "https://cdn.x/s.png", JSON.stringify(r));

  // 10. 深层嵌套 data.resultData(候选优先级挖到)
  r = adaptResult({ data: { resultData: { videoUrl: "https://cdn.x/deep.mp4" } } });
  check("10 深层resultData", r.urls[0] === "https://cdn.x/deep.mp4", JSON.stringify(r));

  // 11. kind 偏置:混合响应里 image 有多个 url,kind=image 把 imageUrl 提前于其它 http 字段
  r = adaptResult({ providerUrl: "https://cdn.x/prov.png", imageUrl: "https://cdn.x/img.png" }, { kind: "image" });
  check("11 kind偏置排序", r.urls[0] === "https://cdn.x/img.png" && r.urls.includes("https://cdn.x/prov.png"),
    JSON.stringify(r));

  // 12. 空/垃圾响应:三字段全空但不抛
  r = adaptResult({ status: "failed", errorMessage: "上游繁忙" });
  check("12 空响应不抛", Array.isArray(r.urls) && r.urls.length === 0 && r.assetRefs.length === 0 && r.text === "",
    JSON.stringify(r));

  // 13. null / undefined 入参鲁棒
  const rn = adaptResult(null);
  const ru = adaptResult(undefined, {});
  check("13 null/undefined鲁棒", rn.urls.length === 0 && rn.text === "" && ru.urls.length === 0, JSON.stringify({ rn, ru }));

  // 14. 去重:同一 url 出现在多个字段只保留一个
  r = adaptResult({ imageUrl: "https://cdn.x/d.png", url: "https://cdn.x/d.png", images: ["https://cdn.x/d.png"] });
  check("14 url去重", r.urls.length === 1 && r.urls[0] === "https://cdn.x/d.png", JSON.stringify(r));

  // 15. 富接口 adaptTaskResult 仍可用(typed result + artifacts)
  const full = adaptTaskResult({ resultData: { videoUrl: "https://cdn.x/f.mp4", lastFrameUrl: "https://cdn.x/f.png" } });
  check("15 富接口typed",
    full.result.type === "video" && full.result.urls[0] === "https://cdn.x/f.mp4" &&
    full.artifacts.some((a) => a.name === "last-frame"),
    JSON.stringify(full.result));

  console.log(`[result-adapter self-test] ${pass} 过 / ${failCount} 挂`);
  process.exit(failCount ? 1 : 0);
}

// 直接运行本文件且带 --self-test / --selftest 才跑自测(被 import 时零副作用)
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href &&
  (process.argv.includes("--self-test") || process.argv.includes("--selftest"))
) {
  runSelfTest();
}
