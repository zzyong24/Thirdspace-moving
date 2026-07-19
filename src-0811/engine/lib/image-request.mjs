// 图片请求纯函数：默认模型、CX 尺寸契约、格式提示和多响应形状提取。
// 纯本地逻辑，供 gen-image 与免费回归测试共用。
export const DEFAULT_IMAGE_MODEL = "CX-gpt-image-2";

const CX_MODEL_RE = /^CX-gpt-image-2(?:-|$)/i;
const CX_SIZES = new Set(["720x1280", "1280x720", "1024x1024"]);

export function isCxImageModel(model) {
  return CX_MODEL_RE.test(String(model || "").trim());
}

export function normalizeImageSize(model, requested = "1024x1024") {
  const raw = String(requested || "1024x1024").trim().toLowerCase();
  if (!isCxImageModel(model) || CX_SIZES.has(raw)) {
    return { requestedSize: raw, effectiveSize: raw, aspectRatio: ratioLabel(raw), adjusted: false };
  }
  const match = /^(\d+)x(\d+)$/.exec(raw);
  const width = Number(match?.[1]), height = Number(match?.[2]);
  const ratio = width > 0 && height > 0 ? width / height : 1;
  const effectiveSize = ratio > 1.05 ? "1280x720" : ratio < 0.95 ? "720x1280" : "1024x1024";
  return { requestedSize: raw, effectiveSize, aspectRatio: ratioLabel(effectiveSize), adjusted: effectiveSize !== raw };
}

export function buildImagePrompt(model, originalPrompt, format) {
  const prompt = String(originalPrompt || "");
  if (!isCxImageModel(model)) return prompt;
  const orientation = format.aspectRatio === "16:9" ? "landscape" : format.aspectRatio === "9:16" ? "portrait" : "square";
  // 保留用户/技能的创意提示词原文，仅在请求层前置 CX 必需的画幅声明。
  return `Required output format: ${format.aspectRatio} aspect ratio, ${orientation} composition, ${format.effectiveSize} canvas.\n${prompt}`;
}

export function extractImageResult(body) {
  const urls = [];
  const base64s = [];
  const seen = new Set();
  const urlKeys = new Set(["url", "image", "src", "data", "image_url", "imageUrl", "file_url", "fileUrl", "asset_url", "assetUrl", "download_url", "downloadUrl"]);
  const b64Keys = new Set(["data", "b64_json", "base64", "image_base64", "imageBase64"]);
  const visit = (value, key = "", depth = 0) => {
    if (depth > 7 || value == null) return;
    if (typeof value === "string") {
      if (urlKeys.has(key) && /^https?:\/\//i.test(value) && !seen.has(`u:${value}`)) {
        seen.add(`u:${value}`); urls.push(value);
      } else if (urlKeys.has(key) && /^data:image\//i.test(value)) {
        const comma = value.indexOf(",");
        if (comma > 0) base64s.push(value.slice(comma + 1));
      } else if (b64Keys.has(key) && value.length > 80 && !/^https?:\/\//i.test(value) && !seen.has(`b:${value.slice(0, 80)}`)) {
        seen.add(`b:${value.slice(0, 80)}`); base64s.push(value.replace(/^data:image\/[^;]+;base64,/i, ""));
      }
      return;
    }
    if (Array.isArray(value)) { for (const item of value) visit(item, key, depth + 1); return; }
    if (typeof value === "object") for (const [childKey, child] of Object.entries(value)) visit(child, childKey, depth + 1);
  };
  visit(body);
  return { urls, base64s };
}

export function ratioLabel(size) {
  const match = /^(\d+)x(\d+)$/.exec(String(size || ""));
  const width = Number(match?.[1]), height = Number(match?.[2]);
  if (!(width > 0 && height > 0)) return "1:1";
  const ratio = width / height;
  if (Math.abs(ratio - 16 / 9) < 0.08) return "16:9";
  if (Math.abs(ratio - 9 / 16) < 0.08) return "9:16";
  return "1:1";
}
