// 角色参考视频 + 音色抽取(能力 P0 #28 · 组视频声线一致性的上游)。
// 忠实移植 ShotFun drama-gen/scripts/generate-character-reference-videos.mjs(下称「SF源」)的业务规则:
//   · 每个角色:主图/三视图 → 生成约 4.5 秒「原地踏步转身 + 反复念自报家门台词」的说话参考视频(i2v),
//     再用 ffmpeg 抽出 wav 音色样本,写进 character_voice_mapping.json 音色账本。
//     后续出正片段时把 ref_video/voice 作为声线参考喂给视频模型,保证同一角色各段声线一致。
//   · 发现/跳过/修复/拦截逻辑逐条照抄 SF源 discoverCharacterReferenceVideoJobs:
//       - 参考视频+音频+映射都在且非 --force → skip;
//       - 视频在但音频/映射缺 → repair-existing(免费:只抽音频/补映射,不再花钱生视频);
//       - 音频在但视频缺且非 --force → blocked(防把音色绑到不匹配的视频上,SF源:189-196);
//       - 找不到任何角色图 → blocked(不能纯文本生角色参考视频,SF源:198-205)。
//   · 提示词规则照抄 SF源 buildCharacterReferenceVideoPrompt:禁字幕/禁BGM/禁音效、全景开场、
//     多图时锁同一人身份、持续反复念台词+口型对齐、原地匀速踏步「画左→正面(推近成五官特写)→
//     画右→拉回全景看背影→背对镜头」的转身编排;非人形角色(is_human_shape 为否)走专属变体
//     (有嘴张嘴对口型,没嘴只出声,SF源:606-613 / isNonHumanShape:855-857)。
//   · 台词语言规则照抄 SF源 buildRoleReferenceVoiceLine:剧本语言含 英文/英语/english/en* → "I am X.";
//     否则默认中文「我是X。」;没配语言且角色描述里无中文 → 英文兜底。
//   · 音频抽取参数照抄 SF源 extractAudioWithFfmpeg:-vn -acodec pcm_s16le -ar 48000 -ac 1(48k 单声道 wav)。
//   · 音色账本形状照抄 SF源 writeCharacterVoiceMapping:
//     { character_voice_mapping: { <角色>: { voice_source:"参考视频音色", video_path, audio_path, updated_at } } }。
//
// ─── 与 SF源 的适配差异(只换工具标签/端点/目录,不改规则) ─────────────────────────
//   · 生视频不再 import ShotFun 的 image-to-video-service,改为 spawn 本引擎 gen-video.mjs
//     (梵子站点统一 /videos 契约,FANZI_BASE_URL/FANZI_KEY)。
//   · SF源默认模型 sd2.0-fast-720p → 本引擎注册表同族键 "SD2.0-720p-fast";
//     SF源的 taskCode(sd_reference_fast_transcode_role_id)是 ShotFun 站内计费码,本站无此概念,弃。
//   · 落盘目录:SF源 资产/角色/视频参考/<名>.mp4 + 资产/角色/音色/<名>_from_ref_video.wav
//     → 本引擎扁平化到 资产/角色/{<角色>_ref.mp4, <角色>_voice.wav}
//       (paths.mjs 的 pp.assets + DIR.assetKinds.character 唯一事实源,禁硬编码目录字符串);
//     音色账本 → 资产/角色/character_voice_mapping.json。
//   · 时长:SF源常量 4.5s 原样保留;本引擎 SD/seedance 家族最短 5 整数秒,gen-video.mjs 会 clamp 成 5s,
//     估价按 5s 算(dry-run 里如实标注)。
//   · ★烧钱闸(SF源没有,本引擎硬要求):默认 dry-run 只打印计划,必须显式 --run 才真提交付费任务。
//
// 用法:
//   node gen-character-refs.mjs --dir "<WORK_DIR>" --character "<角色名>" --image "<主图路径或URL>" [--run]
//        [--multiview <三视图路径>] [--characters "名1,名2"] [--model SD2.0-720p-fast]
//        [--concurrency 50] [--script-language 中文|English] [--force] [--poll-timeout 480]
//   · 不给 --character:按角色定义文件(资产/角色/角色定义.json 等)里的全部角色批量跑(SF源默认行为)。
//   · 不给 --image:按 SF源 的候选规则在 生成图/角色 与 资产/角色 下按角色名自动找主图/三视图。
//   · --run 才真提交(要 FANZI_BASE_URL/FANZI_KEY);默认只打印计划与估价,不花一分钱。
//
// 环境变量:SHOTFUN_WORK_DIR(--dir 缺省时的工程根)、FANZI_BASE_URL/FANZI_KEY(--run 时 gen-video 用)。
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join, dirname, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

import { DIR, resolveRoot, projectPaths, relFromRoot } from "./lib/paths.mjs";
import { run as ffRun, ensureFfmpeg } from "./lib/ff.mjs";
import { registryInfo, estimateCost } from "./lib/task-registry.mjs";
import { readProject, updateStageState, registerArtifact } from "./lib/project-state.mjs";
import { runtimeSelectedModel } from "./lib/runtime-model-selection.mjs";

// ─────────────────────────── 常量(SF源:14-26 逐条对应) ───────────────────────────
const DEFAULT_CONCURRENCY = 50;                       // SF源:14
const DEFAULT_MODEL = "SD2.0-720p-fast";              // SF源:15 sd2.0-fast-720p → 本注册表同族键
const ROLE_REFERENCE_VIDEO_DURATION_SECONDS = 4.5;    // SF源:17(引擎侧会 clamp 到 5 整秒)
const BILLED_SECONDS = 5;                             // gen-video clamp 后的实际计费秒数(估价用)
const VIDEO_SOURCE = "参考视频音色";                   // SF源:18 音色账本的 voice_source 标记
const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"]; // SF源:19
const REF_VIDEO_SUFFIX = "_ref.mp4";                  // 适配:资产/角色/<角色>_ref.mp4
const VOICE_SUFFIX = "_voice.wav";                    // 适配:资产/角色/<角色>_voice.wav
const MAPPING_NAME = "character_voice_mapping.json";  // SF源:377 同名沿用
const STAGE_ID = "character_reference_videos";        // stage_state.json 阶段 id

// ─────────────────────────── CLI 参数(对齐 gen-image/build-units 的 arg() 风格) ───────────────────────────
function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
function argAll(name) {
  const out = [];
  for (let i = 0; i < process.argv.length; i += 1) {
    if (process.argv[i] === `--${name}` && process.argv[i + 1]) out.push(process.argv[i + 1]);
  }
  return out;
}
function hasFlag(name) { return process.argv.includes(`--${name}`); }

const root = resolveRoot(arg("dir"));
const model = runtimeSelectedModel("video", arg("model", ""), DEFAULT_MODEL);
const concurrency = positiveInteger(arg("concurrency"), DEFAULT_CONCURRENCY); // SF源:48
const scriptLanguageArg = arg("script-language", "");
const explicitImage = (arg("image", "") || "").trim();        // 单角色显式主图(路径或URL)
const explicitMultiview = (arg("multiview", "") || "").trim(); // 单角色显式三视图
const force = hasFlag("force");
const RUN = hasFlag("run");            // ★烧钱闸:默认 dry-run,--run 才真提交
const pollTimeout = arg("poll-timeout", "480");
// 请求的角色:--character 可重复 + --characters 逗号/换行分隔(SF源:734-746)
const requestedNames = unique([
  ...argAll("character"),
  ...splitList(arg("characters", "")),
].map((s) => text(s)).filter(Boolean));

if (!arg("dir") && !process.env.SHOTFUN_WORK_DIR) {
  console.error('用法: node gen-character-refs.mjs --dir "<WORK_DIR>" --character "<角色名>" --image "<主图>" [--run]\n' +
    '     [--multiview <三视图>] [--characters "名1,名2"] [--model SD2.0-720p-fast] [--concurrency 50]\n' +
    '     [--script-language 中文|English] [--force] [--poll-timeout 480]\n' +
    '默认 dry-run 只打印计划;加 --run 才真提交付费任务。');
  process.exit(2);
}
if ((explicitImage || explicitMultiview) && requestedNames.length !== 1) {
  console.error("--image/--multiview 只能配合恰好一个 --character 使用(多角色请靠角色定义/目录自动发现)。");
  process.exit(2);
}

const ENG = dirname(fileURLToPath(import.meta.url));
const pp = projectPaths(root);
const characterAssetDir = pp.assetDir("character");                       // 生成图/角色
const dramaCharacterDir = join(pp.assets, DIR.assetKinds.character);      // 资产/角色(drama-gen 线原位)
const mappingPathAbs = join(dramaCharacterDir, MAPPING_NAME); // 资产/角色/character_voice_mapping.json

main().catch((e) => {
  console.error("[gen-character-refs] 异常:", e?.stack || e?.message || String(e));
  process.exit(1);
});

// ─────────────────────────── 主流程 ───────────────────────────
async function main() {
  const scriptLanguage = text(scriptLanguageArg) || (await readProjectScriptLanguage(root));
  const discovery = await discoverJobs({ scriptLanguage });

  // dry-run(默认):只打印计划与估价,零网络零花费。
  if (!RUN) {
    const perJobCost = estimateCost(model, { seconds: BILLED_SECONDS, calls: 1 });
    const genJobs = discovery.jobs.filter((j) => j.mode === "generate");
    const plan = {
      ok: discovery.blocked.length === 0,
      dryRun: true,
      model,
      requestedDurationSeconds: ROLE_REFERENCE_VIDEO_DURATION_SECONDS,
      billedSecondsPerVideo: BILLED_SECONDS, // 引擎 SD/seedance 家族最短 5 整秒,gen-video 会 clamp
      estimatedCostYuanPerVideo: perJobCost,
      estimatedCostYuanTotal: perJobCost == null ? null : round2(perJobCost * genJobs.length),
      characterCount: discovery.characters.length,
      queuedCount: discovery.jobs.length,
      jobs: discovery.jobs.map((job) => ({
        character: job.character.name,
        mode: job.mode, // generate=要花钱生视频 / repair-existing=免费补抽音频与映射
        videoPath: relFromRoot(root, job.videoPath),
        audioPath: relFromRoot(root, job.audioPath),
        imageRefs: job.imageRefs.map((f) => (isRemoteRef(f) ? f : relFromRoot(root, f))),
        prompt: job.prompt,
        needsAudioExtraction: job.needsAudioExtraction,
        needsMappingUpdate: job.needsMappingUpdate,
      })),
      skipped: discovery.skipped,
      blocked: discovery.blocked,
      hint: "默认 dry-run 未提交任何付费任务;确认计划无误后加 --run 真跑。",
    };
    console.log(JSON.stringify(plan, null, 2));
    if (!plan.ok) process.exitCode = 1;
    return;
  }

  // ── --run:真跑 ──
  if (!discovery.jobs.length) {
    const result = finalResult(discovery, [], "");
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
    return;
  }
  const hasPaidJob = discovery.jobs.some((j) => j.mode === "generate");
  if (hasPaidJob && (!process.env.FANZI_BASE_URL || !process.env.FANZI_KEY)) {
    console.error("缺环境变量 FANZI_BASE_URL / FANZI_KEY(--run 生视频需要)。");
    process.exit(2);
  }
  const ff = await ensureFfmpeg();
  if (!ff.ffmpeg) {
    console.error("找不到 ffmpeg(请确认在 PATH):抽取音色必需。");
    process.exit(1);
  }

  // 硬契约:付费网络动作前先落状态(project-state §⑤;不动 generation_tasks 账本,避免覆盖转绘批次)。
  await updateStageState(root, {
    stagePatch: {
      id: STAGE_ID,
      status: "running",
      summary: `角色参考视频:排队 ${discovery.jobs.length} 个(生视频 ${discovery.jobs.filter((j) => j.mode === "generate").length} 个,模型 ${model})`,
    },
  });

  const actualConcurrency = Math.min(concurrency, discovery.jobs.length);
  if (discovery.jobs.length > 1) { // SF源:77-81 进度口播
    console.error(`[gen-character-refs] 并发生成角色参考视频:排队 ${discovery.jobs.length} 个角色,并发上限 ${concurrency},实际启动 ${actualConcurrency} 路。`);
  }

  const results = await mapLimit(discovery.jobs, concurrency, async (job) => {
    try {
      return { ok: true, ...(await runJob(job)) };
    } catch (error) {
      return { ok: false, character: job.character.name, mode: job.mode, error: error?.message || String(error) };
    }
  });

  const successes = results.filter((r) => r.ok);
  const failures = results.filter((r) => !r.ok);

  // 音色账本:所有成功项合并写一次(SF源:109-115)。
  let mappingRel = "";
  const mappingUpdates = successes.map((r) => r.voiceMapping).filter(Boolean);
  if (mappingUpdates.length) {
    await writeCharacterVoiceMapping(mappingUpdates);
    mappingRel = relFromRoot(root, mappingPathAbs);
    await registerArtifact(root, {
      type: "report", kind: "character", label: "角色音色映射账本",
      path: mappingPathAbs, stage: STAGE_ID,
    });
  }

  await updateStageState(root, {
    stagePatch: {
      id: STAGE_ID,
      status: failures.length || discovery.blocked.length ? "failed" : "done",
      summary: `角色参考视频:成功 ${successes.length} / 失败 ${failures.length} / 跳过 ${discovery.skipped.length} / 拦截 ${discovery.blocked.length}`,
    },
  });

  const result = finalResult(discovery, results, mappingRel);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

function finalResult(discovery, results, mappingRel) {
  const successes = results.filter((r) => r.ok);
  const failures = results.filter((r) => !r.ok);
  return { // 形状对齐 SF源:117-130
    ok: failures.length === 0 && discovery.blocked.length === 0,
    mode: "batch",
    dryRun: false,
    model,
    characterCount: discovery.characters.length,
    queuedCount: discovery.jobs.length,
    requestedConcurrency: concurrency,
    actualConcurrency: Math.min(concurrency, discovery.jobs.length),
    successes,
    failures,
    skipped: discovery.skipped,
    blocked: discovery.blocked,
    ...(mappingRel ? { mappingPath: mappingRel } : {}),
  };
}

// ─────────────────────────── 任务发现(SF源 discoverCharacterReferenceVideoJobs:133-226 逐条移植) ───────────────────────────
async function discoverJobs({ scriptLanguage }) {
  const definition = await readCharacterDefinitions();
  const skipped = [];
  const blocked = [];
  const jobs = [];
  const selected = [];

  // 显式 --character + --image:即使定义文件里没有该角色,也允许现造一条记录跑单角色
  // (适配:CLI 直达模式;SF源只认定义文件,没图/没定义会 blocked)。
  if (requestedNames.length === 1 && explicitImage) {
    const name = requestedNames[0];
    if (!definition.characters.some((c) => c.key === normalizeKey(name))) {
      definition.characters.push({ name, key: normalizeKey(name), record: { name }, description: "" });
    }
  }

  // 请求了但定义里没有的角色 → 拦截上报(SF源:147-154)。
  for (const name of requestedNames) {
    if (!definition.characters.some((c) => c.key === normalizeKey(name))) {
      blocked.push({ character: name, reason: "角色定义中没有找到这个角色" });
    }
  }
  if (!definition.characters.length) {
    blocked.push({ character: "(全部)", reason: `没有角色可跑:未找到角色定义文件(${definition.searched.join(" / ")}),也没有 --character+--image 直达参数` });
  }

  for (const character of definition.characters) {
    if (requestedNames.length && !requestedNames.some((n) => normalizeKey(n) === character.key)) continue;
    selected.push(character);

    const safe = safeFileName(character.name);
    const videoPath = join(dramaCharacterDir, `${safe}${REF_VIDEO_SUFFIX}`); // 资产/角色/<角色>_ref.mp4
    const audioPath = join(dramaCharacterDir, `${safe}${VOICE_SUFFIX}`);      // 资产/角色/<角色>_voice.wav
    const hasVideo = existsSync(videoPath);
    const hasAudio = existsSync(audioPath);
    const hasMapping = await characterHasReferenceVideoMapping(character.name);

    // ① 视频已在且非 force:全齐→跳过;缺音频/映射→免费修复(SF源:166-187)。
    if (hasVideo && !force) {
      if (hasAudio && hasMapping) {
        skipped.push({
          character: character.name,
          reason: "角色参考视频、抽取音频和音色映射已存在",
          videoPath: relFromRoot(root, videoPath),
          audioPath: relFromRoot(root, audioPath),
        });
        continue;
      }
      jobs.push({
        mode: "repair-existing",
        character, videoPath, audioPath,
        prompt: buildCharacterReferenceVideoPrompt(character, 0, scriptLanguage),
        imageRefs: [],
        needsAudioExtraction: !hasAudio,
        needsMappingUpdate: !hasMapping,
      });
      continue;
    }

    // ② 音频在但视频缺且非 force:拦截,防音色绑错视频(SF源:189-196)。
    if (!hasVideo && hasAudio && !force) {
      blocked.push({
        character: character.name,
        reason: "抽取音频已存在但参考视频缺失;为避免绑定到不匹配的视频,请先确认替换或使用 --force",
        audioPath: relFromRoot(root, audioPath),
      });
      continue;
    }

    // ③ 找角色图:显式参数优先,否则按 SF源 候选规则自动发现(三视图在前、主图在后,SF源:514-517)。
    const imageRefs = findCharacterReferenceImages(character);
    if (!imageRefs.length) {
      blocked.push({
        character: character.name,
        reason: "缺少角色主图/参考图或三视图,不能从纯文本生成角色参考视频",
      });
      continue;
    }

    jobs.push({
      mode: "generate",
      character, videoPath, audioPath,
      prompt: buildCharacterReferenceVideoPrompt(character, imageRefs.length, scriptLanguage),
      imageRefs,
      needsAudioExtraction: true,
      needsMappingUpdate: true,
    });
  }

  return { definitionPath: definition.definitionPath, characters: selected, jobs, skipped, blocked };
}

// ─────────────────────────── 单任务执行(SF源 runCharacterReferenceVideoJob:228-290) ───────────────────────────
async function runJob(job) {
  const videoRel = relFromRoot(root, job.videoPath);
  const audioRel = relFromRoot(root, job.audioPath);
  await mkdir(dirname(job.videoPath), { recursive: true });

  let taskNote = "";
  if (job.mode === "generate") {
    // 适配:spawn 本引擎 gen-video.mjs(站点统一 /videos 契约·i2v 参考图锁身份·音画同出)。
    const args = [
      "--prompt", job.prompt,
      "--out", job.videoPath,
      "--model", model,
      "--seconds", String(ROLE_REFERENCE_VIDEO_DURATION_SECONDS), // gen-video 内部按模型 clamp(4.5→5)
      "--aspect-ratio", "16:9", // SF源:300 参考视频固定横屏 16:9
      "--poll-timeout", String(pollTimeout),
      // 不加 --no-audio:必须音画同出,音色就靠这条声轨(SF源:301 generateAudio:true)
    ];
    if (job.imageRefs.length >= 2) args.push("--images", job.imageRefs.join(","));
    else args.push("--image", job.imageRefs[0]);

    const r = await runNode("gen-video.mjs", args, `[${job.character.name}] `);
    if (r.code !== 0) {
      throw new Error(`gen-video 失败(exit ${r.code}):${lastLines(r.err || r.out, 2)}`);
    }
    if (!existsSync(job.videoPath)) {
      throw new Error(`gen-video 报成功但产物不存在:${videoRel}`);
    }
    taskNote = "submitted-via-gen-video";
    await registerArtifact(root, {
      type: "video", kind: "character", label: `${job.character.name} 参考视频`,
      path: job.videoPath, stage: STAGE_ID,
    });
  }

  // 抽音色 wav(免费本地步;repair-existing 也走这里)。SF源:273-275。
  if (job.needsAudioExtraction || !existsSync(job.audioPath) || force) {
    await extractAudioWithFfmpeg(job.videoPath, job.audioPath, { force: force || job.mode === "generate" });
    await registerArtifact(root, {
      type: "audio", kind: "character", label: `${job.character.name} 音色样本`,
      path: job.audioPath, stage: STAGE_ID,
    });
  }

  return {
    character: job.character.name,
    mode: job.mode,
    taskNote,
    videoPath: videoRel,
    audioPath: audioRel,
    imageRefs: job.imageRefs.map((f) => (isRemoteRef(f) ? f : relFromRoot(root, f))),
    voiceMapping: { character: job.character.name, videoPath: videoRel, audioPath: audioRel },
  };
}

// ffmpeg 抽音频:参数照抄 SF源:349-369(pcm_s16le / 48k / 单声道)。
async function extractAudioWithFfmpeg(videoPath, audioPath, { force: overwrite = false } = {}) {
  if (existsSync(audioPath) && !overwrite) return { audioPath, skipped: true };
  await mkdir(dirname(audioPath), { recursive: true });
  const r = await ffRun("ffmpeg", [
    "-y", "-i", videoPath,
    "-vn", "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "1",
    audioPath,
  ]);
  if (r.spawnError) throw new Error(`找不到 ffmpeg:${r.err}`);
  if (r.code !== 0) throw new Error(`ffmpeg 抽音频失败(exit ${r.code}):${lastLines(r.err, 3)}`);
  return { audioPath };
}

// ─────────────────────────── 音色账本(SF源:371-401 / 564-576) ───────────────────────────
async function writeCharacterVoiceMapping(updates) {
  await mkdir(dirname(mappingPathAbs), { recursive: true });
  const current = (await readJsonIfExists(mappingPathAbs)) || {};
  const mapping = isObject(current.character_voice_mapping) ? current.character_voice_mapping : {};
  for (const u of updates) {
    mapping[u.character] = {
      ...(mapping[u.character] || {}),
      voice_source: VIDEO_SOURCE,
      video_path: u.videoPath,
      audio_path: u.audioPath,
      updated_at: new Date().toISOString(),
    };
  }
  await writeFile(mappingPathAbs, `${JSON.stringify({ ...current, character_voice_mapping: mapping }, null, 2)}\n`, "utf8");
  return mappingPathAbs;
}

async function characterHasReferenceVideoMapping(name) {
  const data = await readJsonIfExists(mappingPathAbs);
  const mapping = data?.character_voice_mapping || data;
  const entry = mapping?.[name];
  return entry?.voice_source === VIDEO_SOURCE && Boolean(entry?.audio_path || entry?.audioPath);
}

// ─────────────────────────── 角色定义读取(SF源:403-450,目录适配 rebuild) ───────────────────────────
async function readCharacterDefinitions() {
  const candidates = [
    join(dramaCharacterDir, "角色定义.json"),          // SF源原位:资产/角色/角色定义.json
    join(characterAssetDir, "角色定义.json"),          // 适配:生成图/角色/角色定义.json
  ];
  const searched = candidates.map((p) => relFromRoot(root, p));
  for (const p of candidates) {
    const data = await readJsonIfExists(p);
    if (!data) continue;
    const characters = dedupeCharacters(extractCharacterRecords(data));
    if (characters.length) return { definitionPath: p, characters, searched };
  }
  // 适配兜底:转绘线 asset_registry.json 里 type=character 的资产也当角色定义用。
  const registryPath = join(pp.redrawPlan, "asset_registry.json");
  searched.push(relFromRoot(root, registryPath));
  const reg = await readJsonIfExists(registryPath);
  if (reg && Array.isArray(reg.assets)) {
    const records = reg.assets
      .filter((a) => isObject(a) && a.type === "character")
      .map((a) => ({
        name: a.target?.name || a.id,
        description: text(a.target?.description) || text(a.target?.prompt),
        is_human_shape: a.target?.is_human_shape,
      }));
    const characters = dedupeCharacters(records);
    if (characters.length) return { definitionPath: registryPath, characters, searched };
  }
  return { definitionPath: "", characters: [], searched };
}

function dedupeCharacters(records) {
  const out = [];
  const seen = new Set();
  for (const record of records) {
    const name = characterName(record);
    if (!name) continue;
    const key = normalizeKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, key, record, description: characterDescription(record) });
  }
  return out;
}

// 记录数组的多形状兼容(SF源 extractCharacterRecords:430-450 逐字规则)。
function extractCharacterRecords(data) {
  if (Array.isArray(data)) return data.filter(isObject);
  if (!isObject(data)) return [];
  const arrayKeys = ["characters", "character_list", "roles", "role_list", "main_characters", "supporting_characters"];
  for (const key of arrayKeys) {
    if (Array.isArray(data[key])) return data[key].filter(isObject);
  }
  if (isObject(data.characters)) return Object.values(data.characters).filter(isObject);
  const objectValues = Object.values(data).filter(isObject);
  if (objectValues.length && objectValues.some((v) => characterName(v))) return objectValues;
  return [];
}

function characterName(record) { // SF源:646-656
  return text(
    record?.name ?? record?.character_name ?? record?.characterName ??
    record?.role_name ?? record?.roleName ?? record?.["角色名"] ?? record?.id,
  );
}

function characterDescription(record) { // SF源:628-644 字段清单逐字
  const fields = ["description", "appearance", "background", "personality",
    "full_body_front", "full_body_back", "full_body_side", "clothing", "costume"];
  return fields.map((f) => text(record?.[f])).filter(Boolean).join("\n");
}

// ─────────────────────────── 角色图发现(SF源:452-542,目录适配 rebuild) ───────────────────────────
function findCharacterReferenceImages(character) {
  // 显式参数优先(单角色直达模式):三视图在前、主图在后,与 SF源 排序一致。
  if (explicitImage || explicitMultiview) {
    const refs = unique([explicitMultiview, explicitImage].filter(Boolean).map((v) => v.trim()));
    for (const ref of refs) {
      if (!isRemoteRef(ref) && !existsSync(resolveProjectFile(ref))) {
        throw new Error(`显式指定的角色图不存在:${ref}`);
      }
    }
    return refs.map((ref) => (isRemoteRef(ref) ? ref : resolveProjectFile(ref)));
  }

  const name = character.name;
  const record = character.record || {};
  const safe = safeFileName(name);
  const mainSuffixes = ["", "_主参考", "_参考图", "_main", "_portrait"];       // SF源:466-479
  const mvSuffixes = ["", "_多视图", "_三视图", "_turnaround", "_three_view"]; // SF源:495-512
  const mainCandidates = [
    ...recordPathCandidates(record, [
      "imagePath", "image_path", "assetPath", "asset_path",
      "mainImagePath", "main_image_path", "referenceImagePath", "reference_image_path",
      "portraitPath", "portrait_path",
    ]),
    ...imageNameCandidates(characterAssetDir, name, mainSuffixes),
    ...imageNameCandidates(join(characterAssetDir, safe), name, mainSuffixes),
    ...imageNameCandidates(dramaCharacterDir, name, mainSuffixes),
    ...imageNameCandidates(join(dramaCharacterDir, safe), name, mainSuffixes),
  ];
  const multiviewCandidates = [
    ...recordPathCandidates(record, [
      "threeViewPath", "three_view_path", "turnaroundPath", "turnaround_path",
      "multiViewPath", "multi_view_path",
    ]),
    ...imageNameCandidates(join(characterAssetDir, "多视图"), name, mvSuffixes),
    ...imageNameCandidates(join(characterAssetDir, safe, "多视图"), name, mvSuffixes),
    ...imageNameCandidates(join(dramaCharacterDir, "多视图"), name, mvSuffixes),
    ...imageNameCandidates(join(dramaCharacterDir, safe, "多视图"), name, mvSuffixes),
  ];
  // 三视图在前、主图在后(SF源:514-517 uniquePaths([multiview, main]))。
  return uniquePaths([
    firstExistingPath(multiviewCandidates),
    firstExistingPath(mainCandidates),
  ].filter(Boolean));
}

function imageNameCandidates(dirAbs, name, suffixes) { // SF源:520-531
  const bases = unique([name, safeFileName(name)]).filter(Boolean);
  const out = [];
  for (const base of bases) {
    for (const suffix of suffixes) {
      for (const ext of IMAGE_EXTENSIONS) out.push(join(dirAbs, `${base}${suffix}${ext}`));
    }
  }
  return out;
}

function recordPathCandidates(record, fields) { // SF源:533-542
  return fields
    .flatMap((f) => {
      const v = record?.[f];
      if (Array.isArray(v)) return v;
      return v ? [v] : [];
    })
    .map((v) => {
      const s = text(v);
      if (!s || isRemoteRef(s) || s.startsWith("Asset://")) return ""; // 远程/站内资产引用不当本地文件找
      return resolveProjectFile(s);
    })
    .filter(Boolean);
}

// ─────────────────────────── 提示词(SF源 buildCharacterReferenceVideoPrompt:595-626 规则逐条保留) ───────────────────────────
// 台词语言判定:SF源 buildRoleReferenceVoiceLine:578-593 逐条移植。
function buildRoleReferenceVoiceLine(roleName, scriptLanguage, fallbackText) {
  const displayName = text(roleName) || "这个角色";
  const normalized = text(scriptLanguage).toLowerCase();
  if (!normalized && !inferChinese(fallbackText)) {
    return `I am ${displayName}.`; // 没配语言且描述里无中文 → 英文兜底
  }
  if (
    text(scriptLanguage).includes("英文") ||
    text(scriptLanguage).includes("英语") ||
    normalized.includes("english") ||
    ["en", "en-us", "en_us", "en-gb", "en_gb"].includes(normalized)
  ) {
    return `I am ${displayName}.`;
  }
  return `我是${displayName}。`;
}

function buildCharacterReferenceVideoPrompt(character, imageCount = 1, scriptLanguage = "") {
  const voiceLine = buildRoleReferenceVoiceLine(character.name, scriptLanguage, character.description);
  const description = text(character.record?.description) || text(character.description);
  const descriptionClause = description ? `角色外形以角色定义中该角色的描述为准:${description}。` : "";

  // 非人形角色变体(SF源:606-613):有嘴张嘴对口型,没嘴只出声;同一套转身编排。
  if (isNonHumanShape(character.record)) {
    return (
      "不要出现字幕,不要添加背景音乐,不要生成音效。" +
      "开场保持全景镜头,完整呈现图片1所描述非人形角色的全貌。" +
      descriptionClause +
      `让这个非人形角色从一开始就持续、清楚地反复念台词“${voiceLine}”,` +
      "如果它有嘴就张嘴说话且口型与台词一致;如果没有嘴,只发出声音即可。" +
      "这个非人形角色开场时面向画面左侧,随后转为正对画面;正对画面时镜头缓慢推近,对准并突出细节形成特写;" +
      "之后该角色在原地继续转动,面向画面右侧;再从特写平滑拉远回到全景,完整呈现它的背影,最后转到背对镜头。" +
      "整体动作自然连贯,镜头运动平稳。"
    );
  }

  // 多图锁同一人身份(SF源:615-618):三视图+主图两张时必须声明是同一人物。
  const imageText =
    imageCount >= 2
      ? "完整呈现图片1和图片2中同一人物的五官和全身,人物身份保持一致。"
      : "完整呈现图片1中人物的五官和全身。";
  return (
    "不要出现字幕,不要添加背景音乐,不要生成音效。" +
    `开场保持全景镜头,${imageText}` +
    descriptionClause +
    `人物从一开始就持续、清楚地反复念台词“${voiceLine}”,张嘴说话,口型与台词一致。` +
    "人物原地匀速踏步:开场时面向画面左侧,随后转为正对画面;正对画面时镜头缓慢推近,对准并突出五官细节形成五官特写;" +
    "之后人物保持匀速踏步,在原地继续转向面向画面右侧;镜头再从五官特写平滑拉远回到全景,完整呈现人物的全身背影,最后转到背对镜头。" +
    "整体动作自然连贯,镜头运动平稳。"
  );
}

// 非人形判定(SF源 isFalseLike/isNonHumanShape:844-857 逐字规则)。
function isFalseLike(value) {
  const normalized = text(value).toLowerCase();
  return value === false || normalized === "false" || normalized === "0" || normalized === "否" || normalized === "非人形";
}
function isNonHumanShape(record) {
  return isFalseLike(record?.is_human_shape) || isFalseLike(record?.isHumanShape);
}

// ─────────────────────────── 工程配置 / 通用小工具 ───────────────────────────
// 剧本语言:.shotfun/project.json 的 projectConfig.scriptLanguage(SF源:779-796 的 rebuild 版)。
async function readProjectScriptLanguage(rootDir) {
  try {
    const proj = await readProject(rootDir);
    const cfg = isObject(proj?.projectConfig) ? proj.projectConfig : {};
    return text(cfg.scriptLanguage ?? cfg.script_language);
  } catch {
    return "";
  }
}

// spawn 兄弟脚本(对齐 batch-prep.mjs runNode:透传子进程输出,windowsHide)。
function runNode(script, args, prefix = "") {
  return new Promise((res) => {
    const p = spawn(process.execPath, [join(ENG, script), ...args], {
      windowsHide: true, env: process.env, stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => { const s = d.toString(); out += s; process.stdout.write(prefix ? s.replace(/^/gm, prefix) : s); });
    p.stderr.on("data", (d) => { const s = d.toString(); err += s; process.stderr.write(prefix ? s.replace(/^/gm, prefix) : s); });
    p.on("error", (e) => res({ code: -1, out, err: e.message }));
    p.on("close", (code) => res({ code, out, err }));
  });
}

// 并发闸(SF源 mapLimit:694-709 逐字规则:worker 池 + 顺序结果)。
async function mapLimit(items, limit, mapper) {
  const normalizedLimit = Math.max(1, positiveInteger(limit, DEFAULT_CONCURRENCY));
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const current = next;
      next += 1;
      results[current] = await mapper(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(normalizedLimit, items.length) || 1 }, worker));
  return results;
}

async function readJsonIfExists(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

function resolveProjectFile(value) { // 相对路径按工程根解析(SF源:810-814)
  const input = text(value);
  if (!input) return "";
  return isAbsolute(input) ? resolve(input) : resolve(root, input);
}

function firstExistingPath(candidates) {
  return candidates.find((c) => c && existsSync(c)) || "";
}

function isRemoteRef(value) {
  return /^https?:\/\//i.test(String(value || ""));
}

function uniquePaths(paths) {
  return unique(paths.map((p) => resolve(p)));
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

// Windows 安全文件名(SF源:832-838 逐字规则)。
function safeFileName(value) {
  return text(value)
    .normalize("NFKC")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeKey(value) { // SF源:840-842
  return text(value).normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

function splitList(value) { // SF源:741-746(逗号/中文逗号/换行)
  return String(value || "")
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function inferChinese(value) {
  return /[一-鿿]/.test(String(value || ""));
}

function text(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function lastLines(s, n) {
  return String(s || "").trim().split("\n").slice(-n).join(" ");
}
