// Capability Schema —— 各 capability 的入参/出参单一事实源(SSOT)+ 从 schema 派生的轻量校验。
// 照抄 ShotFun D:\ShotFunClaw\agent-skills\shotfun-core\scripts\core\capability-schema.js
//   + schema-runtime.js 的结构;只把「类别/端点/目录/模型枚举来源」换到本重建的约定:
//     · category 用本目录的 kind(image/video/text)而非 ShotFun 的 category 名;
//     · entry 指向本 engine 下真实脚本(gen-image.mjs / gen-video.mjs / analyze-video.mjs …);
//     · endpoint 用本约定端点(/images/generations、/videos 异步、/chat/completions、local=本地无网络);
//     · 模型枚举从 catalog.mjs 的 listByKind(kind) 动态派生(丢 KNOWN_BAD),不再手抄一份模型名。
//
// 业务规则逐字照抄 ShotFun:必填/条件必填/枚举/参考图上限语义;只换标签,不发明新规则。
//
// 字段约定(同 ShotFun):
//   inputs.<name>.type        'string' | 'number' | 'boolean' | 'flag' | 'json' | 'enum' | 'string[]'
//   inputs.<name>.required    true → 缺失时 validateInput 抛错
//   inputs.<name>.default     未传时使用;object/array 会被深拷贝
//   inputs.<name>.cli         CLI 主 flag(如 '--prompt'),与各脚本 arg() 名对齐
//   inputs.<name>.aliases     CLI 备用 flag
//   inputs.<name>.repeatable  CLI 中可重复,值累加到数组
//   inputs.<name>.negate      反向 flag(如 '--no-wait')
//   inputs.<name>.enumValues  枚举显式取值
//   inputs.<name>.enumFromKind 从 catalog 该 kind 的模型 id 集合派生枚举(动态校验)
//   inputs.<name>.conditional 条件必填:{ requiredWhen: { field: [values] } }
//
// 导出:CAPABILITIES(schema 表)+ validateInput(cap,args)(校验并返回填好默认值的 normalized)。

import { listByKind } from "../catalog.mjs";

// ── 出参 schema:声明各 capability 可能返回的字段(文档 + 契约参考,非运行实现) ──
export const OUTPUT_SCHEMA = {
  imageOutput: {
    ok: { type: "boolean", desc: "是否成功" },
    out: { type: "string", desc: "落盘图片本地绝对/相对路径" },
    model: { type: "string", desc: "使用的图片模型 id" },
    artifact: { type: "object", desc: "工程态登记条目(仅传 --state-dir 时)", optional: true },
  },
  videoOutput: {
    ok: { type: "boolean", desc: "是否成功" },
    out: { type: "string", desc: "落盘视频本地路径" },
    taskId: { type: "string", desc: "后端异步视频任务号(/videos 轮询用)", optional: true },
    model: { type: "string", desc: "使用的视频模型 id" },
    seconds: { type: "number", desc: "视频时长秒数", optional: true },
    cost: { type: "object", desc: "{ estimated, currency } 预估成本", optional: true },
  },
  analyzeOutput: {
    ok: { type: "boolean", desc: "是否成功" },
    outDir: { type: "string", desc: "写出 analysis_units.json / video_understanding 的目录" },
    units: { type: "object[]", desc: "分析单元列表", optional: true },
    model: { type: "string", desc: "使用的文本/多模态分析模型 id" },
  },
  asrOutput: {
    ok: { type: "boolean", desc: "是否成功" },
    out: { type: "string", desc: "转写结果落盘路径(srt/json)" },
    language: { type: "string", desc: "识别语言", optional: true },
  },
  unitsOutput: {
    ok: { type: "boolean", desc: "是否成功" },
    out: { type: "string", desc: "generation_units.json 输出路径" },
    unitCount: { type: "number", desc: "分段单元数", optional: true },
  },
  audioOutput: {
    ok: { type: "boolean", desc: "是否成功" },
    out: { type: "string", desc: "音频落盘路径" },
    voice: { type: "string", desc: "使用的音色名/ID", optional: true },
  },
};

// ── 通用入参片段:工程态 / 烧钱闸(dry-run)所有付费能力共享 ──
const STATE_INPUT = {
  stateDir: {
    type: "string",
    cli: "--state-dir",
    desc: "给了就把产物登记进 .shotfun 工程态;不给则 standalone 行为不变",
  },
};
const DRYRUN_INPUT = {
  dryRun: {
    type: "flag",
    default: false,
    cli: "--dry-run",
    desc: "付费类烧钱闸:不调后端,只输出执行计划",
  },
};

// ── 所有 capability 的完整 schema ──
export const CAPABILITIES = {
  "image-generate": {
    label: "图片生成(文生图)",
    anchor: "image-generate",
    category: "image",
    entry: "gen-image.mjs",
    endpoint: "/images/generations",
    paid: true,

    scenarios: ["文生图", "封面图 / 海报 / 场景图", "角色参考单图"],
    notApplicable: ["参考图编辑 / 合成 → 走 image-edit", "从图片直接出视频 → 走 video-generate"],
    failures: ["缺 prompt → validateInput 拒绝", "缺 out → validateInput 拒绝", "后端任务失败 / 超时 → 由调用方决定换模型或重试"],

    inputs: {
      prompt: { type: "string", required: true, cli: "--prompt", desc: "图片描述提示词(英文正文)" },
      out: { type: "string", required: true, cli: "--out", desc: "输出图片路径(.png)" },
      model: {
        type: "enum",
        default: "CX-gpt-image-2",
        cli: "--model",
        enumFromKind: "image",
        desc: "图片模型 id,候选见实时 catalog;默认 CX-gpt-image-2",
      },
      size: { type: "string", default: "1024x1024", cli: "--size", desc: "分辨率,如 1024x1024" },
      artifactType: { type: "string", default: "image", cli: "--artifact-type", desc: "工程态登记 type" },
      artifactKind: { type: "string", default: "", cli: "--artifact-kind", desc: "工程态登记 kind" },
      artifactLabel: { type: "string", default: "", cli: "--artifact-label", desc: "工程态登记 label;默认取文件名" },
      ...STATE_INPUT,
    },
    outputs: { $ref: "imageOutput" },
  },

  "image-edit": {
    label: "图片编辑 / 参考图生图",
    anchor: "image-edit",
    category: "image",
    entry: "gen-image-edit.mjs",
    endpoint: "/images/generations",
    paid: true,

    scenarios: ["参考图编辑(换脸 / 换服装 / 换场景)", "人物 + 场景合成", "在已有图上局部修改"],
    notApplicable: ["纯文生图(无参考图)→ 走 image-generate"],
    failures: ["缺 image(参考图)→ validateInput 拒绝", "缺 prompt / out → validateInput 拒绝"],

    inputs: {
      prompt: { type: "string", required: true, cli: "--prompt", desc: "编辑指令 / 目标描述" },
      image: { type: "string", required: true, cli: "--image", desc: "本地参考图路径(被编辑的源图)" },
      out: { type: "string", required: true, cli: "--out", desc: "输出图片路径(.png)" },
      model: {
        type: "enum",
        default: "CX-gpt-image-2",
        cli: "--model",
        enumFromKind: "image",
        desc: "图片模型 id(需支持 edit 能力)",
      },
      size: { type: "string", default: "1024x1024", cli: "--size", desc: "分辨率" },
    },
    outputs: { $ref: "imageOutput" },
  },

  "video-generate": {
    label: "视频生成(图/视频生视频)",
    anchor: "video-generate",
    category: "video",
    entry: "gen-video.mjs",
    endpoint: "/videos",
    paid: true,

    scenarios: ["图生视频(参考图驱动)", "参考视频 v2v(转绘)", "首尾帧生视频", "轻量文生视频"],
    notApplicable: ["确定性分段(算单元)→ 走 build-units", "字幕去除等后处理 → 另走视频处理脚本"],
    failures: ["缺 prompt(或 --prompt-file)→ validateInput 拒绝", "缺 out → validateInput 拒绝", "付费任务不用隐藏默认宽高比时以脚本默认 9:16 为准"],

    inputs: {
      prompt: { type: "string", cli: "--prompt", desc: "视频动作 / 镜头描述;与 --prompt-file 二选一" },
      promptFile: { type: "string", default: "", cli: "--prompt-file", desc: "从文件读提示词;与 --prompt 二选一" },
      out: { type: "string", required: true, cli: "--out", desc: "输出视频路径(.mp4)" },
      model: {
        type: "enum",
        default: process.env.SHOTFUN_VIDEO_MODEL || "seedance_2_720p",
        cli: "--model",
        enumFromKind: "video",
        desc: "视频模型 id,候选见 catalog;转绘 v2v 首选 SD2.0-720p-fast",
      },
      image: { type: "string", default: "", cli: "--image", desc: "单张参考图(本地或 URL)" },
      images: { type: "string", default: "", cli: "--images", desc: "多张参考图,逗号分隔" },
      firstImage: { type: "string", default: "", cli: "--first-image", desc: "首帧图" },
      lastImage: { type: "string", default: "", cli: "--last-image", desc: "尾帧图" },
      video: { type: "string", default: "", cli: "--video", desc: "单个参考视频(v2v)" },
      videos: { type: "string", default: "", cli: "--videos", desc: "多个参考视频,逗号分隔" },
      audio: { type: "string", default: "", cli: "--audio", desc: "单个参考/驱动音频" },
      audios: { type: "string", default: "", cli: "--audios", desc: "多个参考音频,逗号分隔" },
      excludeUrl: { type: "string", default: "", cli: "--exclude-url", desc: "排除 / 遮罩源片 URL(转绘糊源片)" },
      aspectRatio: { type: "string", default: "9:16", cli: "--aspect-ratio", desc: "宽高比,如 9:16 / 16:9" },
      resolution: { type: "string", default: "", cli: "--resolution", desc: "分辨率(留空用模型默认)" },
      seconds: { type: "string", default: "5", cli: "--seconds", desc: "时长秒数;整数秒模型必须整数,≤ 模型 maxDurationSec" },
      unitId: { type: "string", default: "", cli: "--unit-id", desc: "分段单元 id(工程态关联)" },
      pollTimeout: { type: "string", default: "480", cli: "--poll-timeout", desc: "异步轮询超时秒数" },
      resumeTask: { type: "string", default: "", cli: "--resume-task", desc: "复用已提交的任务号续跑轮询" },
      ...STATE_INPUT,
      ...DRYRUN_INPUT,
    },
    outputs: { $ref: "videoOutput" },
  },

  "analyze-video": {
    label: "视频理解 / 分析",
    anchor: "analyze-video",
    category: "text",
    entry: "analyze-video.mjs",
    endpoint: "/chat/completions",
    paid: true,

    scenarios: ["抽帧后用多模态模型理解视频内容", "转绘:源片逐单元视频理解产出 target 依据", "长视频按 unit-seconds 切分分析"],
    notApplicable: ["生成 / 编辑视频 → 走 video-generate", "只要台词文本 → 走 asr"],
    failures: ["缺 video → validateInput 拒绝", "缺 out-dir → validateInput 拒绝", "ffmpeg 抽帧失败 → 由脚本报错"],

    inputs: {
      video: { type: "string", required: true, cli: "--video", desc: "源视频路径" },
      outDir: { type: "string", required: true, cli: "--out-dir", desc: "写出 analysis_units.json / 帧 / 理解结果的目录" },
      model: {
        type: "enum",
        default: "claude-sonnet-4-6",
        cli: "--model",
        enumFromKind: "text",
        desc: "多模态 / 文本分析模型 id",
      },
      episode: { type: "string", default: "EP01", cli: "--episode", desc: "剧集 id,用于目录与元数据" },
      promptFile: { type: "string", default: "", cli: "--prompt-file", desc: "分析提示词文件;未传用内置理解 prompt" },
      framesPerUnit: { type: "string", default: "16", cli: "--frames-per-unit", desc: "每分析单元抽帧数" },
      unitSeconds: { type: "string", default: "45", cli: "--unit-seconds", desc: "每分析单元时长上限秒" },
      units: { type: "string", default: "", cli: "--units", desc: "只跑指定单元(逗号分隔),留空全跑" },
      scale: { type: "string", default: "480", cli: "--scale", desc: "抽帧短边缩放像素" },
      transport: { type: "enum", enumValues: ["inline", "url"], default: "inline", cli: "--transport", desc: "帧传输方式:内联 base64 或 URL" },
    },
    outputs: { $ref: "analyzeOutput" },
  },

  asr: {
    label: "语音识别 / 台词转写(本地 whisper)",
    anchor: "asr",
    category: "local",
    entry: "asr-audio.mjs",
    endpoint: "local",
    paid: false,

    scenarios: ["本地 whisper 听源片台词(fanziai 无 ASR 渠道)", "转写产出 srt/json 供后续字幕 / 时间轴"],
    notApplicable: ["需要画面理解 → 走 analyze-video"],
    failures: ["缺 video → validateInput 拒绝", "缺 out → validateInput 拒绝", "本地 whisper 环境缺失 → 由脚本报错"],

    inputs: {
      video: { type: "string", required: true, cli: "--video", desc: "源视频 / 音频文件路径" },
      out: { type: "string", required: true, cli: "--out", desc: "转写结果输出路径(srt/json)" },
      language: { type: "string", default: "zh", cli: "--language", desc: "识别语言(zh/en/…)" },
      initialPrompt: { type: "string", default: "", cli: "--initial-prompt", desc: "whisper initial_prompt,纠专有名词" },
      modelDir: { type: "string", default: "", cli: "--model-dir", desc: "本地 whisper 模型目录(钉 D 盘)" },
      python: { type: "string", default: "", cli: "--python", desc: "python 解释器路径" },
    },
    outputs: { $ref: "asrOutput" },
  },

  "build-units": {
    label: "确定性分段(生成单元)",
    anchor: "build-units",
    category: "local",
    entry: "build-units.mjs",
    endpoint: "local",
    paid: false,

    scenarios: ["把 target_shots 贪心打包成 ≤max-seconds 整数秒单元", "A/B 参考策略 + 整数时间块骨架 → generation_units.json"],
    notApplicable: ["真出视频 → 走 video-generate"],
    failures: ["缺 dir → validateInput 拒绝", "target_shots 无有效 timeRange 镜头 → 由脚本报错"],

    inputs: {
      dir: { type: "string", required: true, cli: "--dir", desc: "工作目录(WORK_DIR)" },
      episode: { type: "string", default: "EP01", cli: "--episode", desc: "剧集 id" },
      maxSeconds: { type: "string", default: "15", cli: "--max-seconds", desc: "单元时长上限秒" },
      minSeconds: { type: "string", default: "5", cli: "--min-seconds", desc: "单元时长下限秒(末单元不足并入前一)" },
      model: {
        type: "enum",
        default: process.env.SHOTFUN_VIDEO_MODEL || "seedance_2_fast_480p",
        cli: "--model",
        enumFromKind: "video",
        desc: "写入 units 的目标视频模型 id",
      },
      out: { type: "string", cli: "--out", desc: "输出路径;默认 转绘/<episode>/generation_units.json" },
    },
    outputs: { $ref: "unitsOutput" },
  },

  tts: {
    label: "语音合成 / 声音克隆(TTS)",
    anchor: "tts",
    category: "audio",
    entry: "tts.mjs",
    endpoint: "/audio/speech",
    paid: true,

    scenarios: ["单音频 TTS(single)", "声音克隆(clone)", "克隆并直接合成(clone-direct)"],
    notApplicable: ["只找音色 → 走 voice-catalog 检索"],
    failures: ["缺 text(single/clone/clone-direct)→ validateInput 拒绝", "clone / clone-direct 缺 voice-url → validateInput 拒绝", "缺 out → validateInput 拒绝"],

    inputs: {
      kind: { type: "enum", default: "single", cli: "--kind", enumValues: ["single", "clone", "clone-direct"], desc: "single / clone / clone-direct" },
      out: { type: "string", required: true, cli: "--out", desc: "音频输出路径" },
      text: {
        type: "string",
        cli: "--text",
        desc: "待合成文本",
        conditional: { requiredWhen: { kind: ["single", "clone", "clone-direct"] } },
      },
      voiceUrl: {
        type: "string",
        cli: "--voice-url",
        desc: "用于克隆的参考音频 URL",
        conditional: { requiredWhen: { kind: ["clone", "clone-direct"] } },
      },
      voice: { type: "string", cli: "--voice", desc: "音色快捷名" },
      voiceId: { type: "string", cli: "--voice-id", desc: "音色 ID" },
      voiceName: { type: "string", cli: "--voice-name", desc: "音色名" },
      voicePrefix: { type: "string", cli: "--voice-prefix", desc: "clone-direct 克隆音色前缀" },
      cloneName: { type: "string", cli: "--clone-name", desc: "克隆音色名称" },
      model: { type: "string", default: "speech-02-hd", cli: "--model", desc: "TTS / 克隆合成模型" },
      language: { type: "string", default: "auto", cli: "--language", desc: "语言代码" },
      gender: { type: "string", default: "", cli: "--gender", desc: "音色性别筛选" },
      format: { type: "string", default: "mp3", cli: "--format", desc: "输出音频格式" },
      speed: { type: "number", cli: "--speed", desc: "语速" },
      dir: { type: "string", cli: "--dir", desc: "工作目录(工程态关联)" },
    },
    outputs: { $ref: "audioOutput" },
  },
};

export const CAPABILITY_ORDER = [
  "image-generate", "image-edit", "video-generate", "analyze-video", "asr", "build-units", "tts",
];

// ── 自定义校验异常:携带 capability + 逐条错误,便于调用方结构化处理 ──
export class CapabilityValidationError extends Error {
  constructor(capId, errors) {
    super(`[${capId}] 入参校验失败: ${errors.join("; ")}`);
    this.name = "CapabilityValidationError";
    this.capability = capId;
    this.errors = errors;
  }
}

/**
 * 解析枚举取值:优先 enumValues,其次 enumFromKind(从 catalog listByKind 派生 id 集)。
 * 无枚举约束时返回 null。runtime 与文档共用,避免两处各写一份。
 */
export function resolveEnumValues(spec) {
  if (spec.enumValues) return [...spec.enumValues];
  if (spec.enumFromKind) return listByKind(spec.enumFromKind).map((m) => m.id);
  return null;
}

/** 取 capability schema;未注册时抛错。 */
export function getCapability(capId) {
  const schema = CAPABILITIES[capId];
  if (!schema) throw new Error(`Unknown capability: ${capId}(可用: ${CAPABILITY_ORDER.join(", ")})`);
  return schema;
}

/**
 * 从 schema 派生的轻量校验:填默认值 + 校验类型 / 枚举 / required / 条件必填。
 * 校验通过返回填好默认值的 normalized;不通过抛 CapabilityValidationError。
 * 逐字沿用 ShotFun normalizeInputs 的校验顺序与语义。
 */
export function validateInput(capId, args = {}) {
  const schema = getCapability(capId);
  const errors = [];
  // 保留调用方传入的未声明字段(辅助状态可透传),再按 schema 覆盖。
  const normalized = { ...args };

  // 1) 填默认值 + 逐字段类型 / 枚举校验
  for (const [name, spec] of Object.entries(schema.inputs)) {
    let value = args[name];
    if (value === undefined && spec.default !== undefined) value = clone(spec.default);
    if (value !== undefined) {
      const typeErr = checkType(name, value, spec);
      if (typeErr) errors.push(typeErr);
      const enumErr = checkEnum(name, value, spec);
      if (enumErr) errors.push(enumErr);
      normalized[name] = value;
    } else {
      delete normalized[name];
    }
  }

  // 2) required 校验(无条件的全局必填)
  for (const [name, spec] of Object.entries(schema.inputs)) {
    if (spec.required && isEmpty(normalized[name])) {
      errors.push(`缺必填 ${spec.cli || `--${name}`}`);
    }
  }

  // 3) conditional required 校验(requiredWhen)
  for (const [name, spec] of Object.entries(schema.inputs)) {
    const cond = spec.conditional?.requiredWhen;
    if (!cond) continue;
    const triggered = Object.entries(cond).every(([field, values]) => {
      const fieldValue = normalized[field];
      return Array.isArray(values) ? values.includes(fieldValue) : fieldValue === values;
    });
    if (triggered && isEmpty(normalized[name])) {
      errors.push(`条件必填 ${spec.cli || `--${name}`}(当 ${describeWhen(cond)})`);
    }
  }

  if (errors.length) throw new CapabilityValidationError(capId, errors);
  return normalized;
}

/**
 * 非抛出版:返回 { ok, errors, value }。便于程序化判断与冒烟自测,不打断流程。
 */
export function checkInput(capId, args = {}) {
  try {
    const value = validateInput(capId, args);
    return { ok: true, errors: [], value };
  } catch (e) {
    if (e instanceof CapabilityValidationError) return { ok: false, errors: e.errors, value: null };
    return { ok: false, errors: [e.message], value: null };
  }
}

// ── helpers(轻量;不引入第三方) ──
function checkType(name, value, spec) {
  if (value === null) return null;
  switch (spec.type) {
    case "string":
    case "enum":
      if (typeof value !== "string") return `${name} 应为 string`;
      break;
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) return `${name} 应为 number`;
      break;
    case "boolean":
    case "flag":
      if (typeof value !== "boolean") return `${name} 应为 boolean`;
      break;
    case "string[]":
      if (!Array.isArray(value)) return `${name} 应为数组`;
      break;
    case "json":
      if (typeof value !== "object") return `${name} 应为对象`;
      break;
    default:
      break; // 未知 type 不校验
  }
  return null;
}

function checkEnum(name, value, spec) {
  if (spec.type !== "enum") return null;
  const values = resolveEnumValues(spec);
  if (!values || values.length === 0) return null;
  if (!values.includes(value)) return `${name} 必须是: ${values.join(", ")} 之一(收到 ${JSON.stringify(value)})`;
  return null;
}

function isEmpty(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === "string" && value.length === 0) return true;
  return false;
}

function clone(value) {
  if (value === null || typeof value !== "object") return value;
  return JSON.parse(JSON.stringify(value));
}

function describeWhen(when) {
  return Object.entries(when)
    .map(([field, values]) => `${field}∈[${Array.isArray(values) ? values.join(",") : values}]`)
    .join(" AND ");
}

// ── 冒烟自测:node capability-schema.mjs --self-test ──
// 覆盖:合法过 / 缺必填拦 / 枚举非法拦 / 条件必填拦(含条件不触发时放行)。
function selfTest() {
  let pass = 0, fail = 0;
  const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✅ ${name}`); } else { fail++; console.log(`  ❌ ${name}`); } };
  const expectValid = (name, cap, args) => { const r = checkInput(cap, args); ok(`${name}(应合法)`, r.ok); return r; };
  const expectReject = (name, cap, args, needle) => {
    const r = checkInput(cap, args);
    ok(`${name}(应拦下)`, !r.ok && (!needle || r.errors.some((e) => e.includes(needle))));
    return r;
  };

  console.log("[capability-schema] 冒烟自测");

  // 1) 合法输入通过,且默认值被填入
  const r1 = expectValid("image-generate 合法", "image-generate", { prompt: "a cat", out: "a.png" });
  ok("image-generate 填入默认 model=CX-gpt-image-2", r1.value?.model === "CX-gpt-image-2");
  ok("image-generate 填入默认 size=1024x1024", r1.value?.size === "1024x1024");

  // 2) 缺必填拦(prompt / out)
  expectReject("image-generate 缺 prompt", "image-generate", { out: "a.png" }, "--prompt");
  expectReject("image-generate 缺 out", "image-generate", { prompt: "a cat" }, "--out");

  // 3) 枚举非法拦(乱填 model),及合法 model 放行
  expectReject("image-generate 非法 model", "image-generate", { prompt: "x", out: "a.png", model: "not-a-real-model" }, "model");
  expectValid("video-generate 合法 model", "video-generate", { out: "v.mp4", model: "SD2.0-720p-fast", prompt: "ride" });

  // 4) 条件必填:tts clone 缺 voice-url 拦下;补齐放行;single 不触发 voice-url
  expectReject("tts clone 缺 voice-url", "tts", { kind: "clone", out: "o.mp3", text: "hi" }, "--voice-url");
  expectValid("tts clone 补齐 voice-url", "tts", { kind: "clone", out: "o.mp3", text: "hi", voiceUrl: "http://x/a.mp3" });
  expectValid("tts single 不需 voice-url", "tts", { kind: "single", out: "o.mp3", text: "hi" });
  expectReject("tts single 缺 text", "tts", { kind: "single", out: "o.mp3" }, "--text");

  // 5) 未知 capability 抛错
  ok("未知 capability 抛错", (() => { try { getCapability("nope"); return false; } catch { return true; } })());

  // 6) 类型校验:speed 传字符串应拦
  expectReject("tts speed 类型错", "tts", { kind: "single", out: "o.mp3", text: "hi", speed: "fast" }, "speed");

  console.log(`\n[capability-schema] 结果: ${pass} 通过 / ${fail} 失败`);
  process.exit(fail === 0 ? 0 : 1);
}

const isMain = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("capability-schema.mjs");
if (isMain && process.argv.some((a) => a === "--self-test" || a === "--selftest")) {
  selfTest();
}
