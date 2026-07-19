#!/usr/bin/env node
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_CONFIG_PATH = path.join(".shotfun", "project.json");
const DEFAULT_GALLERY_DATA_PATH = path.join(
  "shotfun-output",
  "drama-gen",
  "visual-style-gallery",
  "styles.json",
);
const CUSTOM_PROMPT_MIN_CHARS = 12;

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
    process.exitCode = 1;
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const result = setVisualStyle(options);
  console.log(JSON.stringify(result, null, 2));
}

export function setVisualStyle(options = {}) {
  const projectRoot = path.resolve(requiredOption(options, "projectRoot"));
  const projectConfigPath = path.join(projectRoot, PROJECT_CONFIG_PATH);
  if (!existsSync(projectConfigPath)) {
    throw new Error(`项目配置不存在：${projectConfigPath}`);
  }

  const projectJson = readJson(projectConfigPath);
  const currentProjectConfig = plainRecord(projectJson.projectConfig)
    ? projectJson.projectConfig
    : plainRecord(projectJson.project_config)
      ? projectJson.project_config
      : {};
  const visualStyle = resolveVisualStyle(options, projectRoot);
  const nextProjectJson = {
    ...projectJson,
    projectConfig: {
      ...currentProjectConfig,
      visualStyle,
    },
  };
  delete nextProjectJson.project_config;

  if (!options.dryRun) {
    writeJson(projectConfigPath, nextProjectJson);
    writeVisualStyleTrace(projectRoot, visualStyle, options);
  }

  return {
    ok: true,
    mode: "set-visual-style",
    projectRoot,
    projectConfigPath,
    dryRun: Boolean(options.dryRun),
    visualStyle,
  };
}

function resolveVisualStyle(options, projectRoot) {
  const customPrompt = text(
    options.customStylePrompt ??
      options.custom_style_prompt ??
      options.stylePrompt ??
      options.style_prompt,
  );
  if (customPrompt) {
    return buildCustomVisualStyle({
      name: text(options.styleName ?? options.style_name ?? options.name),
      prompt: customPrompt,
    });
  }

  return resolveGalleryVisualStyle({
    projectRoot,
    galleryData: text(
      options.galleryData ?? options.gallery_data ?? options.gallery,
    ),
    styleName: text(options.styleName ?? options.style_name ?? options.name),
    styleCode: text(options.styleCode ?? options.style_code ?? options.code),
  });
}

function buildCustomVisualStyle({ name, prompt }) {
  if (!name) {
    throw new Error("自定义视觉风格需要 --style-name。");
  }
  assertMeaningfulStylePrompt(name, prompt, {
    source: "custom",
    minChars: CUSTOM_PROMPT_MIN_CHARS,
  });
  return {
    name,
    description: prompt,
    prompt,
    source: "user-custom-prompt",
  };
}

function resolveGalleryVisualStyle({
  projectRoot,
  galleryData,
  styleName,
  styleCode,
}) {
  if (!styleName && !styleCode) {
    throw new Error("从风格库选择视觉风格需要 --style-name 或 --style-code。");
  }
  const galleryDataPath = path.resolve(
    projectRoot,
    galleryData || DEFAULT_GALLERY_DATA_PATH,
  );
  if (!existsSync(galleryDataPath)) {
    throw new Error(
      `写入视觉风格前必须先生成当前风格库：${galleryDataPath}。请先运行 project-config gallery，并把风格库给用户选择；如果用户要自定义，必须收集或起草完整风格提示词，经用户确认后传 --custom-style-prompt。`,
    );
  }

  const gallery = readJson(galleryDataPath);
  const source = text(gallery.source);
  if (!source.startsWith("member-style-list")) {
    throw new Error(
      `当前风格库不是会员风格库快照：source=${source || "(空)"}。请刷新 /member/style/list 生成的风格库后再选择。`,
    );
  }
  const styles = Array.isArray(gallery.styles) ? gallery.styles : [];
  if (!styles.length) {
    throw new Error("当前会员风格库为空，不能把用户自由短词写成视觉风格。");
  }

  const style = styles.find((item) =>
    matchesGalleryStyle(item, { styleName, styleCode }),
  );
  if (!style) {
    const label = styleName || styleCode;
    throw new Error(
      `视觉风格「${label}」不在当前会员风格库中。请让用户从风格库精确选择；如果用户要自定义，必须收集或起草完整风格提示词，经用户确认后传 --custom-style-prompt。`,
    );
  }

  const name = firstText(style.name, style.title, style.styleName);
  const description = firstText(style.description, style.prompt);
  assertMeaningfulStylePrompt(name, description, { source: "gallery" });

  return compactRecord({
    name,
    description,
    prompt: text(style.prompt),
    source: "member-style-list",
    sourceType: firstText(style.sourceType, style.source_type),
    styleCode: firstText(style.styleCode, style.style_code, style.code),
    styleId: style.id,
    imgUrl: firstText(style.imgUrl, style.img_url, style.imageUrl, style.image),
    gallerySource: source,
    galleryDataPath: toProjectRelative(projectRoot, galleryDataPath),
  });
}

function matchesGalleryStyle(style, { styleName, styleCode }) {
  if (!plainRecord(style)) return false;
  const candidateCode = firstText(style.styleCode, style.style_code, style.code);
  if (styleCode && candidateCode === styleCode) return true;
  const candidateName = firstText(style.name, style.title, style.styleName);
  return Boolean(styleName && candidateName === styleName);
}

function assertMeaningfulStylePrompt(name, prompt, { source, minChars = 0 }) {
  if (!prompt) {
    throw new Error("视觉风格必须包含可用于生成的风格提示词。");
  }
  if (normalizeComparable(name) === normalizeComparable(prompt)) {
    throw new Error(
      "视觉风格提示词不能只是重复风格名称；请从风格库选择带 description 的风格，或收集/起草完整自定义风格提示词并让用户确认。",
    );
  }
  if (source === "custom" && normalizeComparable(prompt).length < minChars) {
    throw new Error(
      `自定义视觉风格提示词过短，至少需要 ${minChars} 个非空白字符，并应包含画风、材质、光影、色彩或限制。`,
    );
  }
}

function writeVisualStyleTrace(projectRoot, visualStyle, options) {
  const traceDir = path.join(
    projectRoot,
    ".shotfun",
    "runs",
    "project_config",
  );
  mkdirSync(traceDir, { recursive: true });
  const now = new Date().toISOString();
  const fileName = `${now.replace(/[-:.]/g, "").slice(0, 15)}Z-visual-style.json`;
  writeJson(path.join(traceDir, fileName), {
    ok: true,
    mode: "set-visual-style",
    visualStyle,
    selectedBy: "agent-script",
    galleryData:
      options.galleryData ?? options.gallery_data ?? options.gallery ?? "",
    wroteAt: now,
  });
}

function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--project-root")
      options.projectRoot = takeOption(args, ++index, arg);
    else if (arg === "--style-name")
      options.styleName = takeOption(args, ++index, arg);
    else if (arg === "--style-code")
      options.styleCode = takeOption(args, ++index, arg);
    else if (arg === "--gallery-data")
      options.galleryData = takeOption(args, ++index, arg);
    else if (arg === "--custom-style-prompt")
      options.customStylePrompt = takeOption(args, ++index, arg);
    else if (arg === "--style-prompt")
      options.stylePrompt = takeOption(args, ++index, arg);
    else throw new Error(`未知参数：${arg}`);
  }
  return options;
}

function takeOption(args, index, label) {
  const value = args[index];
  if (!value || value.startsWith("--")) throw new Error(`${label} 需要一个值`);
  return value;
}

function requiredOption(options, key) {
  const value = options[key];
  if (!text(value)) throw new Error(`缺少参数：--${kebabCase(key)}`);
  return value;
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function plainRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function firstText(...values) {
  for (const value of values) {
    const normalized = text(value);
    if (normalized) return normalized;
  }
  return "";
}

function compactRecord(record) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== "" && value != null),
  );
}

function normalizeComparable(value) {
  return text(value).replace(/\s+/g, "").toLowerCase();
}

function toProjectRelative(projectRoot, filePath) {
  const relative = path.relative(projectRoot, filePath);
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative)
    ? relative.split(path.sep).join("/")
    : filePath;
}

function kebabCase(value) {
  return String(value).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function printHelp() {
  console.log(`Usage:
  node agent-skills/drama-gen/scripts/set-visual-style.mjs --project-root <project> --style-name <exact gallery style>
  node agent-skills/drama-gen/scripts/set-visual-style.mjs --project-root <project> --style-code <STYLE_0001>
  node agent-skills/drama-gen/scripts/set-visual-style.mjs --project-root <project> --style-name <custom name> --custom-style-prompt <prompt>

Rules:
  - Gallery selection reads shotfun-output/drama-gen/visual-style-gallery/styles.json by default.
  - The gallery source must start with member-style-list and contain the selected exact style.
  - Custom styles must include a real prompt; a short style name alone is rejected.
`);
}
