const fs = require("node:fs");
const path = require("node:path");

const isObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const text = (...values) => {
  for (const value of values) if (typeof value === "string" && value.trim()) return value.trim();
  return "";
};
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } }
function styleText(value) {
  if (typeof value === "string") return value.trim();
  if (!isObject(value)) return "";
  return text(value.name, value.title, value.description, value.prompt, value.style);
}

// 汇总新旧短剧/转绘配置口径，供右栏展示；只读，不改写用户项目。
function resolveWorkbenchConfig(root, projectDoc) {
  const candidates = [
    [".shotfun/project.json", projectDoc || readJson(path.join(root, ".shotfun", "project.json"))],
    [".shotfun/project_config.json", readJson(path.join(root, ".shotfun", "project_config.json"))],
    [".shotfun/project-config.json", readJson(path.join(root, ".shotfun", "project-config.json"))],
    ["project.json", readJson(path.join(root, "project.json"))],
    ["项目配置.json", readJson(path.join(root, "项目配置.json"))],
  ];
  const cfgSource = candidates.find(([, value]) => isObject(value));
  const cfgDoc = cfgSource?.[1] || {};
  const cfg = isObject(cfgDoc.projectConfig) ? cfgDoc.projectConfig : cfgDoc;
  const delivery = isObject(cfg.delivery) ? cfg.delivery : {};
  const videoDelivery = isObject(cfg.videoDelivery) ? cfg.videoDelivery : isObject(cfg.video_delivery) ? cfg.video_delivery : {};

  const contractCandidates = [
    ["转绘方案/全剧/target_localization_contract.json", readJson(path.join(root, "转绘方案", "全剧", "target_localization_contract.json"))],
    ["转绘/localization_contract.json", readJson(path.join(root, "转绘", "localization_contract.json"))],
  ];
  const contractSource = contractCandidates.find(([, value]) => isObject(value));
  const contract = contractSource?.[1] || {};
  const target = isObject(contract.target) ? contract.target : {};
  const defaults = isObject(contract.projectDefaults) ? contract.projectDefaults : {};
  const dialogue = isObject(contract.dialogue) ? contract.dialogue : {};
  const storyboard = readJson(path.join(root, "分镜", "storyboard.json")) || {};
  const meta = isObject(storyboard.meta) ? storyboard.meta : {};

  const result = {
    aspectRatio: text(delivery.videoAspectRatio, delivery.aspectRatio, videoDelivery.videoAspectRatio, videoDelivery.aspectRatio, cfg.aspectRatio, cfg.aspect_ratio, target.aspectRatio, defaults.aspectRatio, meta.aspectRatio),
    language: text(cfg.scriptLanguage, cfg.language, cfg.lang, target.language, defaults.dialogueLanguage, dialogue.language, meta.language),
    visualStyle: styleText(cfg.visualStyle) || styleText(cfg.style) || styleText(target.visualStyle) || styleText(defaults.visualStyle) || styleText(meta.visualStyle),
    targetMarket: text(cfg.targetMarket, cfg.market, target.market, meta.targetMarket, meta.locale),
    videoModel: text(cfg.videoModel, cfg.selectedVideoModel, contract.videoModel, meta.videoModel),
    sources: [cfgSource?.[0], contractSource?.[0], isObject(storyboard.meta) ? "分镜/storyboard.json" : ""].filter(Boolean),
  };
  result.ready = Boolean(result.aspectRatio && result.language && result.visualStyle);
  return result;
}

module.exports = { resolveWorkbenchConfig };
