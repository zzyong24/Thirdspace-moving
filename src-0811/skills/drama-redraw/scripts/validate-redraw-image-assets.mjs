#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const IMAGE_JOBS_PATH = path.join("转绘方案", "全剧", "图片生成", "image_jobs.json");
const IMAGE_RESULTS_PATH = path.join("转绘方案", "全剧", "图片生成", "image_results.json");
const REQUIRED_ASPECT_RATIO = "16:9";
const ASPECT_TOLERANCE = 0.03;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const projectRoot = path.resolve(args["project-root"] ?? process.cwd());
  const result = validateRedrawImageAssets(projectRoot);
  const output = JSON.stringify(result, null, 2);
  if (result.ok) {
    console.log(output);
  } else {
    console.error(output);
    process.exitCode = 1;
  }
}

export function validateRedrawImageAssets(projectRoot) {
  const root = path.resolve(projectRoot);
  const errors = [];
  const checked = [];

  validateManifest({
    root,
    relativePath: IMAGE_JOBS_PATH,
    collectionKey: "jobs",
    checked,
    errors,
    requireExistingImages: false,
  });
  validateManifest({
    root,
    relativePath: IMAGE_RESULTS_PATH,
    collectionKey: "results",
    checked,
    errors,
    requireExistingImages: true,
  });

  return {
    ok: errors.length === 0,
    checked,
    summary: { errors: errors.length },
    errors,
  };
}

function validateManifest({
  root,
  relativePath,
  collectionKey,
  checked,
  errors,
  requireExistingImages,
}) {
  const fullPath = path.join(root, relativePath);
  if (!existsSync(fullPath)) return;
  checked.push(relativePath);
  const payload = readJson(fullPath, errors, relativePath);
  const rows = Array.isArray(payload?.[collectionKey]) ? payload[collectionKey] : [];
  for (const [index, row] of rows.entries()) {
    if (!isRecord(row)) continue;
    const id = stringValue(row.id) || stringValue(row.assetId) || `row-${index + 1}`;
    const assetType = stringValue(row.assetType);
    const aspectRatio = stringValue(row.aspectRatio);
    const prompt = stringValue(row.prompt);
    if (aspectRatio && aspectRatio !== REQUIRED_ASPECT_RATIO) {
      errors.push({
        file: relativePath,
        id,
        assetType,
        error: "redraw image asset request must use 16:9 aspectRatio",
        actual: aspectRatio,
        expected: REQUIRED_ASPECT_RATIO,
      });
    }
    if (promptLooksVertical(prompt)) {
      errors.push({
        file: relativePath,
        id,
        assetType,
        error: "redraw image asset prompt contains vertical/portrait composition wording",
      });
    }
    if (requireExistingImages) {
      const imagePath = stringValue(row.projectPath) || stringValue(row.path) || stringValue(row.outputPath);
      if (!imagePath) continue;
      const absoluteImagePath = path.isAbsolute(imagePath) ? imagePath : path.join(root, imagePath);
      const dimensions = readImageDimensions(absoluteImagePath);
      if (!dimensions) {
        errors.push({
          file: relativePath,
          id,
          assetType,
          imagePath,
          error: "generated image is missing or has unreadable dimensions",
        });
        continue;
      }
      const ratio = dimensions.width / dimensions.height;
      const expected = 16 / 9;
      if (Math.abs(ratio - expected) > ASPECT_TOLERANCE) {
        errors.push({
          file: relativePath,
          id,
          assetType,
          imagePath,
          error: "generated image dimensions are not 16:9 horizontal",
          width: dimensions.width,
          height: dimensions.height,
          expected: REQUIRED_ASPECT_RATIO,
        });
      }
    }
  }
}

function promptLooksVertical(prompt) {
  const text = normalizeLooseString(prompt);
  if (!text) return false;
  return /\bvertical\b|\bportrait\b|\b9\s*:\s*16\b|竖图|竖屏|竖版|竖向/u.test(text);
}

function readImageDimensions(filePath) {
  if (!existsSync(filePath)) return null;
  const data = readFileSync(filePath);
  if (data.length < 24) return null;
  if (
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47
  ) {
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }
  if (data[0] === 0xff && data[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < data.length) {
      if (data[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = data[offset + 1];
      const length = data.readUInt16BE(offset + 2);
      if (length < 2) return null;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        return {
          width: data.readUInt16BE(offset + 7),
          height: data.readUInt16BE(offset + 5),
        };
      }
      offset += 2 + length;
    }
  }
  return null;
}

function readJson(fullPath, errors, relativePath) {
  try {
    return JSON.parse(readFileSync(fullPath, "utf8"));
  } catch (error) {
    errors.push({
      file: relativePath,
      error: "invalid JSON",
      detail: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

function stringValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeLooseString(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase();
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
