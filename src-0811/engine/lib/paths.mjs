// 目录唯一事实源(落盘 P0 · 对应 docs/文件落地设计-工程态.md §1.6)。
// 铁律:任何引擎脚本 / IPC / 前端都必须 import 这里取路径,禁止出现字面目录字符串。
//   · ShotFun 原名 → rebuild 名 的映射只在本文件一处;换目录名只改这里。
//   · projectPaths(root) 接收「工程根」,现在跑扁平 userData/workspace,将来跑
//     userData/workspace/projects/<名>/ 时只是 root 变了,调用方零改动。
import { join, resolve, isAbsolute, sep } from "node:path";
import { realpathSync, existsSync } from "node:fs";

// 严格 ID 白名单(episode/unit/asset/skill):字母数字下划线中横线中文,1-64,禁 .. / \ NUL。
const ID_RE = /^[A-Za-z0-9_一-龥-]{1,64}$/;
export function assertId(id, kind = "id") {
  if (typeof id !== "string" || id.length === 0 || id.includes("\0") || id.includes("..") || !ID_RE.test(id)) {
    throw new Error(`非法 ${kind}: ${JSON.stringify(id)}`);
  }
  return id;
}

// 工程内路径 containment(P0-04):拒绝 绝对/盘符/UNC/NUL/.. 逃逸;realpath 校验最近存在祖先防 junction/symlink 逃逸。
// 所有"工程根 + 相对路径"的拼接都必须经此;返回规范绝对路径。
export function resolveProjectPath(root, rel) {
  if (typeof rel !== "string" || rel.includes("\0")) throw new Error("非法路径(空或含 NUL): " + JSON.stringify(rel));
  if (isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.startsWith("\\\\") || rel.startsWith("//")) throw new Error("拒绝绝对/UNC 路径: " + rel);
  const base = resolve(root);
  const p = resolve(base, rel);
  if (p !== base && !p.startsWith(base + sep)) throw new Error("路径越界(词法): " + rel);
  try {
    const baseReal = realpathSync(base);
    let anc = p;
    while (!existsSync(anc) && anc.length > base.length) anc = resolve(anc, "..");
    if (existsSync(anc)) {
      const ancReal = realpathSync(anc);
      if (ancReal !== baseReal && !ancReal.startsWith(baseReal + sep)) throw new Error("路径越界(realpath·junction/symlink): " + rel);
    }
  } catch (e) { if (/越界/.test(e.message)) throw e; /* realpath 失败(root 尚不存在等)→ 退到词法校验结果 */ }
  return p;
}

// 可见业务目录名(rebuild 命名;括注 ShotFun 原名)
export const DIR = {
  // 转绘线
  sourceVideo: "源片", // ShotFun: 原片
  sourceAnalysis: "源片分析", // ShotFun: 原片分析
  redrawPlan: "转绘", // ShotFun: 转绘方案
  resultAssets: "生成图", // ShotFun: 结果/资产
  resultSegments: "生成视频", // ShotFun: 结果/视频片段
  resultFinal: "成片", // ShotFun: 结果/成片
  // drama-gen 线(skill 未另起名,同名沿用)
  script: "剧本",
  assets: "资产",
  storyboard: "分镜",
  videoSegments: "视频片段",
  patchShots: "补镜头",
  freeGen: "自由生成",
  compose: "合成",
  cover: "封面",
  // 机器态(前端文件树隐藏)
  internal: ".shotfun",
  // 资产三类子目录
  assetKinds: { character: "角色", scene: "场景", prop: "道具" },
  // 全剧聚合子目录
  series: "全剧",
};

// 从环境 / 参数解析工程根。引擎脚本约定:优先 --dir 参数,其次 main.cjs 注入的
// SHOTFUN_WORK_DIR,最后 cwd(codex 的 cwd 也被设成 workDir)。
export function resolveRoot(argRoot) {
  const r = argRoot || process.env.SHOTFUN_WORK_DIR || process.cwd();
  return r;
}

// 工程级路径表。调用方只认返回对象的键,不拼字符串。
export function projectPaths(root) {
  const P = (...s) => join(root, ...s);
  const internalRoot = P(DIR.internal);
  const I = (...s) => join(internalRoot, ...s);
  return {
    root,

    // —— 可见:源片线 ——
    sourceVideo: P(DIR.sourceVideo),
    sourceAnalysis: P(DIR.sourceAnalysis),
    sourceAnalysisSeries: P(DIR.sourceAnalysis, DIR.series),
    sourceEpisodeIndex: P(DIR.sourceAnalysis, DIR.series, "source_episode_index.json"),

    // —— 可见:转绘方案线 ——
    redrawPlan: P(DIR.redrawPlan),
    redrawPlanSeries: P(DIR.redrawPlan, DIR.series),
    localizationContract: P(DIR.redrawPlan, DIR.series, "target_localization_contract.json"),
    assetConversion: P(DIR.redrawPlan, DIR.series, "target_asset_conversion.json"),

    // —— 可见:结果线 ——
    resultAssets: P(DIR.resultAssets),
    assetDir: (kind) => P(DIR.resultAssets, DIR.assetKinds[kind] || String(kind || "")),
    resultSegments: P(DIR.resultSegments),
    resultFinal: P(DIR.resultFinal),

    // —— 可见:drama-gen 线 ——
    script: P(DIR.script),
    assets: P(DIR.assets),
    storyboard: P(DIR.storyboard),
    dramaPromptRoot: P(DIR.storyboard, "提示词"),
    dramaPromptManifest: P(DIR.storyboard, "提示词", "prompt_manifest.json"),
    dramaPromptVersionDir: (versionId) => P(DIR.storyboard, "提示词", "版本", assertId(versionId, "drama prompt version")),
    dramaAssetPromptDir: (versionId) => P(DIR.storyboard, "提示词", "版本", assertId(versionId, "drama prompt version"), "资产"),
    dramaVideoPromptDir: (versionId) => P(DIR.storyboard, "提示词", "版本", assertId(versionId, "drama prompt version"), "视频"),
    videoSegments: P(DIR.videoSegments),
    patchShots: P(DIR.patchShots),
    freeGen: P(DIR.freeGen),
    compose: P(DIR.compose),
    cover: P(DIR.cover),

    // —— 机器态 .shotfun/ ——
    internal: internalRoot,
    projectJson: I("project.json"),
    stageState: I("stage_state.json"),
    artifacts: I("artifacts.json"),
    generationTasks: I("generation_tasks.json"),
    workbench: I("workbench.json"),
    runsBase: I("runs"),
    sourceProxy: I("source_proxy"),
    uploads: I("uploads"),
    logs: I("logs"),
    tmp: I("tmp"),
  };
}

// 单集级路径表(转绘)。build-units / analyze-video / 提示词链等按集落盘。
export function episodePaths(root, ep) {
  assertId(ep, "episode"); // P0-04:恶意 ep(如 ../../beta)必须被拒,不能逃出工程
  const pp = projectPaths(root);
  const A = (...s) => join(pp.sourceAnalysis, ep, ...s); // 源片分析/EPxx/
  const R = (...s) => join(pp.redrawPlan, ep, ...s); // 转绘/EPxx/
  return {
    episode: ep,

    // 源片分析/EPxx/
    frames: A("抽帧", "frames"),
    frameEvidence: A("抽帧", "frame_evidence.json"),
    asrRaw: A("台词", "asr_raw.json"),
    asrStatus: A("台词", "asr_status.json"),
    sourceAudio: A("台词", "source_audio"),
    analysisUnits: A("视频理解", "analysis_units.json"),
    videoUnderstanding: A("视频理解", "video_understanding.json"),
    videoUnderstandingParts: A("视频理解", "parts"),
    sourceShots: A("剧情", "source_shots.json"),
    sourceAssetCandidates: A("资产", "source_asset_candidates.json"),

    // 转绘/EPxx/
    targetShots: R("分镜", "target_shots.json"),
    generationUnits: R("分段", "generation_units.json"),
    promptDrafts: R("提示词", "prompt_drafts.json"),
    promptManifest: R("提示词", "prompt_manifest.json"),
    promptFinalDir: R("提示词", "final"),
    promptFinal: (unitId) => R("提示词", "final", `${unitId}.prompt.txt`),
    preGenConfirm: R("确认", "pre_generation_confirmation.md"),
    genTaskStatus: R("确认", "generation_task_status.md"),
    continuityPlan: R("连续性", "continuity_plan.md"),
    lastFrame: (unitId) => R("连续性", `${unitId}_last_frame.png`),

    // 结果:视频片段(每段一 mp4)
    segmentDir: join(pp.resultSegments, ep),
    segment: (unitId) => join(pp.resultSegments, ep, `${unitId}.mp4`),
    finalVideo: join(pp.resultFinal, `${ep}.mp4`),

    // .shotfun/ 单集代理
    proxyDir: join(pp.sourceProxy, ep),
    sourceMotionReferenceDir: join(pp.tmp, "source-motion", ep),
    sourceMotionReference: (unitId) => {
      assertId(unitId, "unitId");
      return join(pp.tmp, "source-motion", ep, `${unitId}.mp4`);
    },
  };
}

// 相对工程根的路径(写进 artifacts.json / generation_tasks.json 的 path 字段用相对路径,
// 便于工程整体搬迁 + 前端拼接)。
export function relFromRoot(root, absPath) {
  const norm = (s) => String(s).replace(/\\/g, "/");
  const rBare = norm(root).replace(/\/+$/, "");
  const r = rBare + "/";
  const a = norm(absPath);
  if (a === rBare) return ""; // 就是工程根本身
  if (!a.startsWith(r)) throw new Error("路径在工程外,拒绝相对化(P0-04): " + absPath); // 不再静默返回绝对路径
  return a.slice(r.length);
}
