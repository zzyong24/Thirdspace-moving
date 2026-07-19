import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { validateGroupingAgainstStoryboard } from "../generate-storyboard-groups.mjs";
import { validateStoryboardPayload } from "../generate-storyboards.mjs";
import { validatePromptJsonContractForFile } from "../validate-prompt-json-contracts.mjs";

export function createJsonArtifactAdapter({
  projectRoot,
  outputPath = "",
  artifactKind = "auto",
}) {
  const root = path.resolve(projectRoot);
  const relativeOutputPath = outputPath
    ? normalizeProjectRelativePath(root, outputPath)
    : "";
  const kind =
    normalizeText(artifactKind) === "auto" || !normalizeText(artifactKind)
      ? inferJsonArtifactKind(relativeOutputPath)
      : normalizeArtifactKind(artifactKind);

  if (kind === "storyboard") {
    return {
      kind,
      relativeOutputPath,
      promptFile: "",
      contract: null,
      validate(payload) {
        validateStoryboardPayload(payload);
        return { ok: true, errors: [] };
      },
    };
  }

  const contract = relativeOutputPath
    ? validatePromptJsonContractForFile(relativeOutputPath, {})
    : null;
  const promptFile =
    contract?.promptFiles?.length === 1 ? contract.promptFiles[0] : "";

  return {
    kind,
    relativeOutputPath,
    promptFile,
    contract,
    validate(payload) {
      const errors = [];
      if (relativeOutputPath) {
        const result = validatePromptJsonContractForFile(
          relativeOutputPath,
          payload,
        );
        if (result.checked) errors.push(...result.errors);
        else if (kind !== "generic") {
          errors.push(
            `No JSON artifact contract is registered for ${relativeOutputPath}`,
          );
        }
      } else if (kind !== "generic") {
        errors.push("A known artifact kind requires --output-path");
      }

      if (kind === "grouping" && !errors.length) {
        errors.push(
          ...validateGroupingCoverage({
            projectRoot: root,
            outputPath: relativeOutputPath,
            payload,
          }),
        );
      }
      return { ok: errors.length === 0, errors };
    },
  };
}

export function inferJsonArtifactKind(outputPath) {
  const normalized = normalizePath(outputPath);
  if (/^分镜\/(?:storyboard-)?EP\d{2}.*\.json$/i.test(normalized)) {
    return "storyboard";
  }
  if (normalized === "资产/角色/角色定义.json") {
    return "character-definitions";
  }
  if (normalized === "资产/场景/场景定义.json") {
    return "scene-definitions";
  }
  if (normalized === "资产/道具/道具定义.json") {
    return "prop-definitions";
  }
  if (/^资产\/换装\/EP\d{2}_换装\.json$/i.test(normalized)) {
    return "wardrobe";
  }
  if (/^视频片段\/分组方案\/EP\s*\d+\s*视频分组方案\.json$/i.test(normalized)) {
    return "grouping";
  }
  if (/^视频片段\/视频提示词\/EP\s*\d+\s*视频提示词\.json$/i.test(normalized)) {
    return "video-prompts";
  }
  return "generic";
}

function normalizeArtifactKind(value) {
  const normalized = normalizeText(value).toLowerCase();
  const aliases = {
    character: "character-definitions",
    characters: "character-definitions",
    scene: "scene-definitions",
    scenes: "scene-definitions",
    prop: "prop-definitions",
    props: "prop-definitions",
    groups: "grouping",
    group: "grouping",
    "video-prompt": "video-prompts",
  };
  return aliases[normalized] || normalized;
}

function validateGroupingCoverage({ projectRoot, outputPath, payload }) {
  const episode = inferEpisodeNumber(outputPath);
  if (!episode) return ["Cannot infer the grouping episode from output path"];
  const storyboardPath = [
    `分镜/storyboard-EP${pad2(episode)}.json`,
    `分镜/EP${pad2(episode)}.json`,
    `assets/script/voice_scenes_out_part${pad2(episode)}.json`,
  ].find((candidate) => existsSync(path.join(projectRoot, candidate)));
  if (!storyboardPath) {
    return [
      `Cannot validate grouping coverage: missing EP${pad2(episode)} storyboard`,
    ];
  }
  const storyboard = JSON.parse(
    readFileSync(path.join(projectRoot, storyboardPath), "utf8"),
  );
  const shots = storyboardScenes(storyboard).map((shot) => ({
    scene_number: normalizeText(
      shot.scene_number ?? shot.scene_id ?? shot.sceneId,
    ),
    durationSeconds: numberValue(
      shot.duration ?? shot.durationSeconds ?? shot.duration_seconds,
    ),
  }));
  return validateGroupingAgainstStoryboard(payload, shots).errors;
}

function storyboardScenes(payload) {
  if (Array.isArray(payload?.scenes)) return payload.scenes;
  if (!Array.isArray(payload?.chapters)) return [];
  return payload.chapters.flatMap((chapter) =>
    Array.isArray(chapter?.scenes) ? chapter.scenes : [],
  );
}

function inferEpisodeNumber(value) {
  const match = /EP\s*0*(\d+)/i.exec(normalizeText(value));
  return match ? Number.parseInt(match[1], 10) : 0;
}

function normalizeProjectRelativePath(projectRoot, value) {
  const raw = normalizeText(value);
  const absolutePath = path.isAbsolute(raw)
    ? path.resolve(raw)
    : path.resolve(projectRoot, raw);
  const relative = normalizePath(path.relative(projectRoot, absolutePath));
  if (!relative || relative.startsWith("../") || path.isAbsolute(relative)) {
    throw new Error(`Output path must be inside the project root: ${value}`);
  }
  return relative;
}

function numberValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function pad2(value) {
  return String(Number.parseInt(String(value), 10)).padStart(2, "0");
}

function normalizePath(value) {
  return String(value ?? "")
    .replace(/\\/g, "/")
    .replace(/^\.\//, "");
}

function normalizeText(value) {
  return String(value ?? "").trim();
}
