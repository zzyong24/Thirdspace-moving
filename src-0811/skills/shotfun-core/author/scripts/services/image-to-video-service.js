import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { ShotFunOpenApiError } from '../core/api-client.js';
import { normalizeInputs } from '../core/schema-runtime.js';
import { applyTaskInputRules } from '../core/task-registry.js';
import {
  VIDEO_MODELS,
  createClient,
  resolveProjectCode,
  resolveReferenceAssets,
  runTask,
  uploadFiles,
} from '../core/shotfun-service.js';
import { buildInputParams } from './input-params.js';

/**
 * 图生视频服务。
 *
 * 负责处理图片/视频/音频 URL、Asset 引用、本地文件上传和 sd-reference 的资产模式，再提交视频任务。
 * 入参 schema 见 capability-schema.js#image-to-video。
 */
export const SERVICE_VERSION = '2026.05.14';
export const DRAMA_GROUP_VIDEO_WRAPPER_ID = 'drama-gen-generate-video-groups';
export const DRAMA_GROUP_VIDEO_DIRECT_CALL_ERROR =
  'Short-drama group videos must be submitted through agent-skills/drama-gen/scripts/generate-video-groups.mjs. Do not call shotfun-core video-generate.js or generateVideo() directly for EP/GROUP video clips.';
const ASSET_CACHE_TTL_MS = 25 * 24 * 60 * 60 * 1000;
const DRAMA_GROUP_VIDEO_LIMITS = Object.freeze({
  images: 9,
  videos: 3,
  audio: 3,
});
const DRAMA_PROJECT_TYPES = new Set(['drama-gen', 'short-drama-gen']);
const DRAMA_PROJECT_SKILL_MARKERS = ['drama-gen', 'short-drama-gen'];

/**
 * 生成或规划图生视频任务。
 */
export async function generateVideo(options, deps = {}) {
  const policyResult = applyDramaGroupVideoPolicy(options, deps);
  if (policyResult.isGroupVideo && !policyResult.allowed) {
    throw new ShotFunOpenApiError(DRAMA_GROUP_VIDEO_DIRECT_CALL_ERROR);
  }
  assertDramaGroupVideoReferenceLimits(policyResult.options, policyResult);

  const aspectRatio = requireExplicitVideoAspectRatio(
    policyResult.options.aspectRatio,
  );
  const normalized = normalizeInputs('image-to-video', {
    ...policyResult.options,
    aspectRatio,
  });

  const preset = VIDEO_MODELS[normalized.model];
  if (!preset) throw new ShotFunOpenApiError(`Unknown video model: ${normalized.model}`);

  const client = normalized.dryRun ? undefined : deps.client || createClient();
  const projectCode = resolveProjectCode(normalized.projectCode);
  let assetMeta = {};
  let taskCode = normalized.taskCode || preset.taskCode;
  const assetMode = normalized.assetMode || defaultAssetMode(normalized.model);

  if (assetMode === 'asset' && preset.supports?.assetMode === false) {
    throw new ShotFunOpenApiError(`${normalized.model} does not support asset allowlisting mode.`);
  }
  if (assetMode === 'direct-url' && preset.supports?.directUrlMode === false) {
    throw new ShotFunOpenApiError(`${normalized.model} does not support direct-url mode.`);
  }

  const imageMedia = await resolveMediaInputs({
    normalized,
    client,
    projectCode,
    preset,
    assetMode,
    mediaType: 'image',
    assetType: 'Image',
    refs: normalized.imageRefs,
    urls: normalized.imageUrls,
    files: normalized.imageFiles,
    allowAssetMode: true,
  });
  const videoMedia = await resolveMediaInputs({
    normalized,
    client,
    projectCode,
    preset,
    assetMode,
    mediaType: 'video',
    assetType: 'Video',
    refs: normalized.videoRefs,
    urls: normalized.videoUrls,
    files: normalized.videoFiles,
    allowAssetMode: true,
  });
  const audioMedia = await resolveMediaInputs({
    normalized,
    client,
    projectCode,
    preset,
    assetMode,
    mediaType: 'audio',
    assetType: 'Audio',
    refs: normalized.audioRefs,
    urls: normalized.audioUrls,
    files: normalized.audioFiles,
    allowAssetMode: false,
  });

  if (
    (normalized.model === 'sd-reference' || assetMode === 'asset') &&
    imageMedia.values.length + videoMedia.values.length === 0
  ) {
    throw new ShotFunOpenApiError(`${normalized.model} video generation requires at least one image or video reference (--image-url, --image-ref, --image-file, --video-url, --video-ref, or --video-file).`);
  }

  assetMeta = combineMediaMeta(imageMedia, videoMedia, audioMedia);

  if (assetMode === 'direct-url' && preset.directTaskCode && !normalized.taskCode) {
    taskCode = preset.directTaskCode;
  } else if (assetMode !== 'none' && assetMode !== 'direct-url' && assetMode !== 'asset') {
    throw new ShotFunOpenApiError(`Unknown asset mode: ${assetMode}`);
  }

  if (
    preset.durationSeconds !== undefined &&
    normalized.durationSeconds !== undefined &&
    Number(normalized.durationSeconds) !== Number(preset.durationSeconds)
  ) {
    throw new ShotFunOpenApiError(`${normalized.model} only supports ${preset.durationSeconds}s video generation.`);
  }

  const durationSeconds = Number(
    normalized.durationSeconds ?? preset.durationSeconds ?? preset.inputDefaults?.durationSeconds ?? 5,
  );
  const inputParams = applyTaskInputRules(
    preset,
    buildInputParams('video', {
      prompt: normalized.prompt,
      imageUrls: imageMedia.values,
      videoUrls: videoMedia.values,
      audioUrls: audioMedia.values,
      aspectRatio: normalized.aspectRatio,
      resolution: normalized.resolution || preset.resolution,
      durationSeconds,
      generateAudio: normalized.generateAudio,
      input: normalized.input,
    }),
  );

  return await runTask({
    client,
    projectCode,
    taskCode,
    inputParams,
    wait: normalized.wait,
    dryRun: normalized.dryRun,
    meta: {
      category: 'video',
      model: normalized.model,
      assetMode,
      ...assetMeta,
    },
  });
}

export function applyDramaGroupVideoPolicy(options = {}, deps = {}) {
  const isGroupVideo = isDramaGroupVideoRequest(options, deps);
  return {
    options: isGroupVideo ? { ...options, generateAudio: true } : options,
    isGroupVideo,
    allowed: !isGroupVideo || allowsDramaGroupVideoGeneration(deps),
  };
}

function requireExplicitVideoAspectRatio(value) {
  const aspectRatio = String(value ?? '').trim();
  if (!aspectRatio) {
    throw new ShotFunOpenApiError(
      'Missing --aspect-ratio. Paid video generation requires an explicit aspect ratio and never defaults to 16:9.',
    );
  }
  if (!/^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/.test(aspectRatio)) {
    throw new ShotFunOpenApiError(
      `Invalid --aspect-ratio: ${aspectRatio}. Expected a value such as 9:16 or 16:9.`,
    );
  }
  const [width, height] = aspectRatio.split(':').map(Number);
  if (!(width > 0) || !(height > 0)) {
    throw new ShotFunOpenApiError(
      `Invalid --aspect-ratio: ${aspectRatio}. Both ratio values must be positive.`,
    );
  }
  return aspectRatio;
}

function assertDramaGroupVideoReferenceLimits(options = {}, policyResult = {}) {
  if (!policyResult.isGroupVideo) return;
  const imageCount =
    cleanList(options.imageRefs).length +
    cleanList(options.imageUrls).length +
    cleanList(options.imageFiles).length;
  const videoCount =
    cleanList(options.videoRefs).length +
    cleanList(options.videoUrls).length +
    cleanList(options.videoFiles).length;
  const audioCount =
    cleanList(options.audioRefs).length +
    cleanList(options.audioUrls).length +
    cleanList(options.audioFiles).length;

  if (imageCount > DRAMA_GROUP_VIDEO_LIMITS.images) {
    throw new ShotFunOpenApiError(
      `Short-drama group videos may submit at most ${DRAMA_GROUP_VIDEO_LIMITS.images} image references; got ${imageCount}. Use generate-video-groups.mjs to select and demote references before submission.`,
    );
  }
  if (videoCount > DRAMA_GROUP_VIDEO_LIMITS.videos) {
    throw new ShotFunOpenApiError(
      `Short-drama group videos may submit at most ${DRAMA_GROUP_VIDEO_LIMITS.videos} video references; got ${videoCount}. Use generate-video-groups.mjs to select and demote references before submission.`,
    );
  }
  if (audioCount > DRAMA_GROUP_VIDEO_LIMITS.audio) {
    throw new ShotFunOpenApiError(
      `Short-drama group videos may submit at most ${DRAMA_GROUP_VIDEO_LIMITS.audio} audio references; got ${audioCount}. Use generate-video-groups.mjs to select and demote references before submission.`,
    );
  }
}

function isDramaGroupVideoRequest(options = {}, deps = {}) {
  if (options.workflowEntry === DRAMA_GROUP_VIDEO_WRAPPER_ID) return true;
  if (!isDramaProjectScope(options, deps)) return false;
  const outputPath = String(
    options.outputPath || options.output_path || options.targetPath || '',
  );
  if (isGroupVideoPath(outputPath)) return true;
  const prompt = String(options.prompt || '');
  return (
    /(?:^|\b)EP\s*0*\d{1,3}[_\s-]*GROUP\s*0*\d{1,3}(?:\b|$)/i.test(
      prompt,
    ) || looksLikeDramaGroupVideoPrompt(prompt)
  );
}

function isGroupVideoPath(value) {
  const normalized = String(value || '').replaceAll('\\', '/');
  return /视频片段\/视频\/EP\d{1,3}\/.*GROUP\d{1,3}.*\.mp4$/i.test(
    normalized,
  );
}

function looksLikeDramaGroupVideoPrompt(prompt) {
  if (!/参考信息说明[:：]/.test(prompt)) return false;
  return (
    /(?:scene_number|scene_id|shot_id|镜头|分镜)/i.test(prompt) ||
    /EP\s*0*\d{1,3}[_\s-]*SC\s*0*\d{1,3}/i.test(prompt)
  );
}

function isDramaProjectScope(options = {}, deps = {}) {
  if (isDramaProjectCwd(deps.cwd || process.cwd(), deps)) return true;
  const projectCode = String(options.projectCode || '').trim();
  if (!projectCode || !path.isAbsolute(projectCode)) return false;
  return isDramaProjectCwd(projectCode, deps);
}

function isDramaProjectCwd(cwd, deps = {}) {
  const projectFile = findProjectFile(cwd, deps);
  if (!projectFile) return false;

  try {
    const read = deps.readFileSync || readFileSync;
    const project = JSON.parse(read(projectFile, 'utf8'));
    return (
      DRAMA_PROJECT_TYPES.has(project.projectType) ||
      DRAMA_PROJECT_TYPES.has(project.workflow?.id) ||
      DRAMA_PROJECT_SKILL_MARKERS.some((marker) =>
        String(project.workflow?.skillPath || '').includes(marker),
      )
    );
  } catch {
    return false;
  }
}

function findProjectFile(startCwd, deps = {}) {
  const exists = deps.existsSync || existsSync;
  let current = path.resolve(startCwd || process.cwd());
  const root = path.parse(current).root;

  while (true) {
    const candidate = path.join(current, '.shotfun', 'project.json');
    if (exists(candidate)) return candidate;
    if (current === root) return undefined;
    current = path.dirname(current);
  }
}

function allowsDramaGroupVideoGeneration(deps = {}) {
  if (deps.allowDramaGroupVideoGeneration === true) return true;
  return false;
}

async function resolveMediaInputs({
  normalized,
  client,
  projectCode,
  preset,
  assetMode,
  mediaType,
  assetType,
  refs = [],
  urls = [],
  files = [],
  allowAssetMode,
}) {
  const directRefs = [...cleanList(refs), ...cleanList(urls)];
  const localFiles = cleanList(files).map((file) => resolveLocalMediaPath(file, projectCode));

  if (assetMode === 'asset' && allowAssetMode) {
    const assetPipeline = buildMediaAssetPipeline(preset, assetType);
    if (normalized.dryRun) {
      const allRefs = [...directRefs, ...localFiles];
      return {
        mediaType,
        values: allRefs.map((ref) => (isAssetRef(ref) ? ref : `Asset://<created-from:${ref}>`)),
        assetPlan: allRefs.length
          ? {
              mode: assetPipeline.mode,
              refs: allRefs,
              resolveAssetGroup: true,
              ...(hasValue(normalized.assetGroupId) ? { assetGroupId: normalized.assetGroupId } : {}),
              assetPipeline,
            }
          : undefined,
      };
    }

    const remoteResolved = directRefs.length
      ? await resolveReferenceAssetsWithCachedGroup({
          normalized,
          client,
          projectCode,
          refs: directRefs,
          assetPipeline,
        })
      : { assetRefs: [] };
    const localResolved = localFiles.length
      ? await resolveLocalFileAssetRefs({
          normalized,
          client,
          projectCode,
          mediaType,
          assetType,
          files: localFiles,
          assetPipeline,
        })
      : { assetRefs: [] };

    return {
      mediaType,
      values: [...remoteResolved.assetRefs, ...localResolved.assetRefs],
      assetResolution: compactObject({
        ...prefixAssetResolution('remote', remoteResolved),
        ...prefixAssetResolution('local', localResolved),
      }),
    };
  }

  if (normalized.dryRun) {
    return {
      mediaType,
      values: [...directRefs, ...localFiles.map((file) => `<uploaded-from:${file}>`)],
    };
  }

  const upload = localFiles.length
    ? await uploadFiles(client, localFiles, normalized.uploadPath)
    : { urls: [], uploads: [] };
  return {
    mediaType,
    values: [...directRefs, ...upload.urls],
    uploads: upload.uploads?.length ? upload.uploads : undefined,
  };
}

async function resolveReferenceAssetsWithCachedGroup({
  normalized,
  client,
  projectCode,
  refs,
  assetPipeline,
}) {
  const groupId = hasValue(normalized.assetGroupId)
    ? normalized.assetGroupId
    : await readCachedAssetGroupId(normalized, projectCode, assetPipeline);
  const resolved = await resolveReferenceAssets({
    client,
    projectCode,
    refs,
    groupId,
    groupName: normalized.assetGroupName,
    assetPipeline,
  });
  await writeCachedAssetGroupId(normalized, projectCode, assetPipeline, resolved.assetGroupId);
  return resolved;
}

async function resolveLocalFileAssetRefs({
  normalized,
  client,
  projectCode,
  mediaType,
  assetType,
  files,
  assetPipeline,
}) {
  const assetRefs = [];
  const assetCreateResponses = [];
  const assetCacheHits = [];
  const preWhitelisted = normalizePreWhitelistedAssetUris(
    normalized.preWhitelistedAssetUris,
    projectCode,
  );

  for (const file of files) {
    const normalizedFile = path.resolve(file);
    const preparedAssetUri = preWhitelisted[normalizedFile] || preWhitelisted[file];
    if (preparedAssetUri) {
      assetRefs.push(preparedAssetUri);
      assetCacheHits.push({ file: normalizedFile, assetRef: preparedAssetUri, source: 'pre-whitelisted' });
      continue;
    }

    const fileBuffer = await readFile(normalizedFile);
    const contentMd5 = createHash('md5').update(fileBuffer).digest('hex');
    const cachedAssetUri = await readCachedAssetUri({
      normalized,
      projectCode,
      mediaType,
      assetType,
      contentMd5,
      assetPipeline,
    });
    if (cachedAssetUri) {
      assetRefs.push(cachedAssetUri);
      assetCacheHits.push({ file: normalizedFile, assetRef: cachedAssetUri, source: 'content-md5' });
      continue;
    }

    const groupId = hasValue(normalized.assetGroupId)
      ? normalized.assetGroupId
      : await readCachedAssetGroupId(normalized, projectCode, assetPipeline);
    const upload = await uploadFiles(client, [normalizedFile], normalized.uploadPath);
    const resolvedGroup = await resolveReferenceAssets({
      client,
      projectCode,
      refs: upload.urls,
      groupId,
      groupName: normalized.assetGroupName,
      assetPipeline,
    });
    await writeCachedAssetGroupId(normalized, projectCode, assetPipeline, resolvedGroup.assetGroupId);
    const assetRef = resolvedGroup.assetRefs[0];
    if (!assetRef) {
      throw new ShotFunOpenApiError(`Unable to resolve ${mediaType} Asset ref for ${normalizedFile}.`, resolvedGroup);
    }
    assetRefs.push(assetRef);
    assetCreateResponses.push(...(resolvedGroup.assetCreateResponses || []));
    await writeCachedAssetUri({
      normalized,
      projectCode,
      mediaType,
      assetType,
      filePath: normalizedFile,
      contentMd5,
      assetUri: assetRef,
      assetPipeline,
    });
  }

  return compactObject({
    assetRefs,
    assetCreateResponses,
    assetCacheHits,
  });
}

function buildMediaAssetPipeline(preset, assetType) {
  const pipeline = preset.assetPipeline || buildDefaultAssetPipeline(assetType);
  return {
    ...pipeline,
    group: {
      ...pipeline.group,
    },
    asset: {
      ...pipeline.asset,
      assetType,
    },
  };
}

function buildDefaultAssetPipeline(assetType = 'Image') {
  return {
    mode: 'default-asset',
    group: {
      reuseScope: 'run',
    },
    asset: {
      assetType,
      refOutput: 'assetRef',
    },
  };
}

function defaultAssetMode(model) {
  if (model === 'sd-reference') return 'asset';
  if (isSeedance2Model(model)) return 'asset';
  return 'none';
}

function isSeedance2Model(model) {
  return String(model || '').startsWith('sd2.0-') || String(model || '').startsWith('sd2_mini_');
}

function combineMediaMeta(...mediaResults) {
  const assetPlans = mediaResults
    .filter((result) => result.assetPlan)
    .map((result) => ({ mediaType: result.mediaType, ...result.assetPlan }));
  const assetResolutions = Object.fromEntries(
    mediaResults
      .filter((result) => result.assetResolution && Object.keys(result.assetResolution).length)
      .map((result) => [result.mediaType, result.assetResolution]),
  );
  const uploads = Object.fromEntries(
    mediaResults
      .filter((result) => result.uploads?.length)
      .map((result) => [result.mediaType, result.uploads]),
  );

  if (assetPlans.length === 1 && assetPlans[0].mediaType === 'image') {
    const { mediaType, ...assetPlan } = assetPlans[0];
    return compactObject({
      assetPlan,
      ...(Object.keys(assetResolutions).length ? { referenceAssetResolutions: assetResolutions } : {}),
      ...(Object.keys(uploads).length ? { uploads } : {}),
    });
  }

  return compactObject({
    ...(assetPlans.length ? { assetPlans } : {}),
    ...(Object.keys(assetResolutions).length ? { referenceAssetResolutions: assetResolutions } : {}),
    ...(Object.keys(uploads).length ? { uploads } : {}),
  });
}

function prefixAssetResolution(prefix, value) {
  if (!value || Object.keys(value).length === 0) return {};
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [`${prefix}${upperFirst(key)}`, item]));
}

function upperFirst(value) {
  return value ? `${value[0].toUpperCase()}${value.slice(1)}` : value;
}

function cleanList(value) {
  return Array.isArray(value)
    ? value.map((item) => String(item || '').trim()).filter(Boolean)
    : [];
}

function hasValue(value) {
  return value !== undefined && value !== null && value !== '';
}

function isAssetRef(value) {
  return String(value || '').startsWith('Asset://');
}

function resolveLocalMediaPath(file, projectCode) {
  const normalizedFile = String(file || '').trim();
  if (!normalizedFile) return '';
  if (path.isAbsolute(normalizedFile)) return path.resolve(normalizedFile);
  const cwdPath = path.resolve(normalizedFile);
  if (existsSync(cwdPath)) return cwdPath;
  if (path.isAbsolute(projectCode)) {
    return path.resolve(projectCode, normalizedFile);
  }
  return cwdPath;
}

function normalizePreWhitelistedAssetUris(value, projectCode = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, assetUri]) => [String(key || '').trim(), String(assetUri || '').trim()])
      .filter(([key, assetUri]) => key && isAssetRef(assetUri))
      .flatMap(([key, assetUri]) => {
        const resolvedKey = resolveLocalMediaPath(key, projectCode);
        return [
          [key, assetUri],
          [resolvedKey, assetUri],
        ];
      }),
  );
}

function assetPipelineCacheKey(assetPipeline) {
  return [
    assetPipeline?.mode,
    assetPipeline?.group?.taskCode,
    assetPipeline?.group?.reuseScope,
    assetPipeline?.asset?.taskCode,
    assetPipeline?.asset?.assetType,
  ]
    .filter(Boolean)
    .join(':') || 'default-asset';
}

function cachePaths(normalized, projectCode) {
  const explicitDir = String(normalized.assetCacheDir || '').trim();
  const projectRoot = explicitDir
    ? path.resolve(explicitDir)
    : path.isAbsolute(projectCode) && existsSync(projectCode)
      ? projectCode
      : '';
  if (!projectRoot) return null;
  return {
    assetUriFiles: [
      path.join(projectRoot, 'asset_uri_cache.json'),
      path.join(projectRoot, '.shotfun', 'runs', 'asset_uri_cache.json'),
    ],
    writeAssetUriFile: path.join(projectRoot, '.shotfun', 'runs', 'asset_uri_cache.json'),
    assetGroupFiles: [
      path.join(projectRoot, 'asset_group.json'),
      path.join(projectRoot, '.shotfun', 'runs', 'asset_group.json'),
    ],
    writeAssetGroupFile: path.join(projectRoot, '.shotfun', 'runs', 'asset_group.json'),
  };
}

async function readCachedAssetUri({
  normalized,
  projectCode,
  mediaType,
  assetType,
  contentMd5,
  assetPipeline,
}) {
  const paths = cachePaths(normalized, projectCode);
  if (!paths) return '';
  const cache = await readMergedJson(paths.assetUriFiles);
  const bucket = cache?.[mediaType];
  const cachedItem = bucket?.[contentMd5];
  if (!cachedItem || typeof cachedItem !== 'object') return '';
  const cachedPipelineKey = String(cachedItem.asset_pipeline_key || '').trim();
  if (cachedPipelineKey && cachedPipelineKey !== assetPipelineCacheKey(assetPipeline)) return '';
  const cachedAssetType = String(cachedItem.asset_type || cachedItem.assetType || '').trim();
  if (cachedAssetType && cachedAssetType !== assetType) return '';
  if (Date.now() - parseCacheTime(cachedItem.updated_time) > ASSET_CACHE_TTL_MS) return '';
  const assetUri = String(cachedItem.asset_uri || cachedItem.assetUri || '').trim();
  return isAssetRef(assetUri) ? assetUri : '';
}

async function writeCachedAssetUri({
  normalized,
  projectCode,
  mediaType,
  assetType,
  filePath,
  contentMd5,
  assetUri,
  assetPipeline,
}) {
  const paths = cachePaths(normalized, projectCode);
  if (!paths || !isAssetRef(assetUri)) return;
  const cache = await readMergedJson(paths.assetUriFiles);
  cache[mediaType] = cache[mediaType] && typeof cache[mediaType] === 'object' ? cache[mediaType] : {};
  cache[mediaType][contentMd5] = {
    asset_pipeline_key: assetPipelineCacheKey(assetPipeline),
    asset_type: assetType,
    file_name: path.basename(filePath),
    content_md5: contentMd5,
    asset_uri: assetUri,
    updated_time: new Date().toISOString(),
  };
  await writeJsonFile(paths.writeAssetUriFile, cache);
}

async function readCachedAssetGroupId(normalized, projectCode, assetPipeline) {
  const paths = cachePaths(normalized, projectCode);
  if (!paths) return undefined;
  const cache = await readMergedJson(paths.assetGroupFiles);
  const key = assetPipelineCacheKey(assetPipeline);
  const cachedItem = cache?.[key] || cache;
  const rawGroupId = cachedItem?.asset_group_id || cachedItem?.assetGroupId || cachedItem?.groupId;
  if (rawGroupId === undefined || rawGroupId === null || rawGroupId === '') return undefined;
  if (cachedItem?.updated_time && Date.now() - parseCacheTime(cachedItem.updated_time) > ASSET_CACHE_TTL_MS) {
    return undefined;
  }
  const groupId = Number(rawGroupId);
  return Number.isFinite(groupId) ? groupId : rawGroupId;
}

async function writeCachedAssetGroupId(normalized, projectCode, assetPipeline, assetGroupId) {
  if (assetGroupId === undefined || assetGroupId === null || assetGroupId === '') return;
  const paths = cachePaths(normalized, projectCode);
  if (!paths) return;
  const cache = await readMergedJson(paths.assetGroupFiles);
  const key = assetPipelineCacheKey(assetPipeline);
  cache[key] = {
    asset_pipeline_key: key,
    asset_group_id: assetGroupId,
    updated_time: new Date().toISOString(),
  };
  await writeJsonFile(paths.writeAssetGroupFile, cache);
}

async function readMergedJson(files) {
  const merged = {};
  for (const file of files) {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        Object.assign(merged, parsed);
      }
    } catch {
      // Missing or malformed cache should never block generation.
    }
  }
  return merged;
}

async function writeJsonFile(file, payload) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`);
}

function parseCacheTime(value) {
  const time = Date.parse(String(value || ''));
  return Number.isFinite(time) ? time : 0;
}

function compactObject(value) {
  return Object.fromEntries(
    Object.entries(value || {}).filter(([, item]) => {
      if (item === undefined || item === null) return false;
      if (Array.isArray(item) && item.length === 0) return false;
      if (typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length === 0) return false;
      return true;
    }),
  );
}
