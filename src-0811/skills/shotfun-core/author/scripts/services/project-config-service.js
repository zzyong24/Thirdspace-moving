import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { ShotFunOpenApiClient } from '../core/api-client.js';
import { loadRuntimeEnvironment } from '../core/env-loader.js';

const DEFAULT_MEMBER_BASE_URL = 'https://api.shotfun.cn';
const DEFAULT_REGION = 'CN';
const DEFAULT_LANGUAGE = 'zh-CN';
const DEFAULT_VISUAL_STYLE_GALLERY_TITLE = 'ShotFun 短剧短片视觉风格库';

export const ASPECT_RATIO_PRESETS = [
  {
    label: '横屏 16:9',
    value: '16:9',
    aspectRatio: '16:9',
    width: 1280,
    height: 720,
    name: '1280_720',
    description: '横屏 16:9',
    orientation: 'landscape',
  },
  {
    label: '横屏 4:3',
    value: '4:3',
    aspectRatio: '4:3',
    width: 1280,
    height: 960,
    name: '1280_960',
    description: '横屏 4:3',
    orientation: 'landscape',
  },
  {
    label: '竖屏 9:16',
    value: '9:16',
    aspectRatio: '9:16',
    width: 720,
    height: 1280,
    name: '720_1280',
    description: '竖屏 9:16',
    orientation: 'portrait',
  },
  {
    label: '竖屏 3:4',
    value: '3:4',
    aspectRatio: '3:4',
    width: 960,
    height: 1280,
    name: '960_1280',
    description: '竖屏 3:4',
    orientation: 'portrait',
  },
];

export const SCRIPT_LANGUAGE_OPTIONS = [
  {
    label: '中文',
    value: '中文剧本',
    code: 'zh',
    scriptLanguage: '中文剧本',
    description: '剧中对白、旁白和屏幕文字主要使用中文。',
  },
  {
    label: '英文',
    value: '英文剧本',
    code: 'en',
    scriptLanguage: '英文剧本',
    description: '剧中对白、旁白和屏幕文字主要使用英文。',
  },
];

const DEFAULT_STYLE_IMAGE_OBJECT_POSITION = 'center';
const DEFAULT_STYLE_IMAGE_SCALE = 1;

export async function getProjectConfigOptions(options = {}) {
  loadRuntimeEnvironment({
    cwd: options.cwd,
    home: options.home,
    force: options.forceReloadEnv,
  });
  const visualStylesResult = await getVisualStyleOptions(options);

  return {
    ok: true,
    aspectRatios: ASPECT_RATIO_PRESETS,
    scriptLanguages: SCRIPT_LANGUAGE_OPTIONS,
    visualStyles: visualStylesResult.styles,
    visualStyleSource: visualStylesResult.source,
    visualStyleRegion: visualStylesResult.region,
    warnings: visualStylesResult.warnings,
  };
}

export async function writeVisualStyleGallery(options = {}) {
  const config = await getProjectConfigOptions(options);
  const outputDir = path.resolve(options.outputDir || options.galleryDir || path.join(options.cwd || process.cwd(), 'shotfun-output', 'drama-gen', 'visual-style-gallery'));
  const generatedAt = options.generatedAt || new Date().toISOString();
  const payload = {
    ok: true,
    title: DEFAULT_VISUAL_STYLE_GALLERY_TITLE,
    generatedAt,
    region: config.visualStyleRegion,
    source: config.visualStyleSource,
    warnings: config.warnings,
    styles: config.visualStyles,
  };
  const htmlPath = path.join(outputDir, 'visual-style-gallery.html');
  const dataPath = path.join(outputDir, 'styles.json');

  await mkdir(outputDir, { recursive: true });
  await Promise.all([writeFile(htmlPath, renderVisualStyleGalleryHtml(payload), 'utf8'), writeFile(dataPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')]);

  return {
    ok: true,
    htmlPath,
    htmlUrl: pathToFileURL(htmlPath).href,
    dataPath,
    dataUrl: pathToFileURL(dataPath).href,
    count: config.visualStyles.length,
    region: config.visualStyleRegion,
    source: config.visualStyleSource,
    warnings: config.warnings,
  };
}

export async function createCustomVisualStyle(options = {}, deps = {}) {
  loadRuntimeEnvironment({
    cwd: options.cwd,
    home: options.home,
    force: options.forceReloadEnv,
  });
  const fetchImpl = deps.fetchImpl ?? options.fetchImpl ?? globalThis.fetch;
  const baseUrl = normalizeBaseUrl(options.baseUrl || process.env.SHOTFUN_API_BASE_URL || DEFAULT_MEMBER_BASE_URL);
  const tokenInfo = resolveMemberToken(options);
  if (!tokenInfo.token && !options.dryRun) {
    throw new Error('创建个人视觉风格需要会员登录 token。请先在 ShotFun Tauri 客户端登录，或传入 --token。');
  }

  const style = await normalizeCustomStyleInput(options, deps);
  const request = {
    method: 'POST',
    endpoint: '/member/style/custom',
    body: toCustomStyleRequestBody(style),
  };

  if (options.dryRun) {
    return {
      ok: true,
      dryRun: true,
      style: normalizeStyleOption(style, { sourceType: 'CUSTOM' }),
      request,
    };
  }

  const response = await requestClientJson({
    baseUrl,
    endpoint: request.endpoint,
    method: request.method,
    token: tokenInfo.token,
    fetchImpl,
    body: request.body,
  });
  const createdStyle = normalizeStyleOption(response || style, {
    sourceType: 'CUSTOM',
  });

  return {
    ok: true,
    style: {
      ...createdStyle,
      sourceType: createdStyle.sourceType || 'CUSTOM',
      source_type: createdStyle.source_type || 'CUSTOM',
    },
    response,
  };
}

export function renderVisualStyleGalleryHtml(payload = {}) {
  const styles = Array.isArray(payload.styles) ? payload.styles : [];
  const warningMarkup = Array.isArray(payload.warnings) && payload.warnings.length ? `<section class="notice">${payload.warnings.map((warning) => `<p>${escapeHtml(warning)}</p>`).join('\n')}</section>` : '';
  const emptyMarkup = styles.length ? '' : '<section class="notice"><p>当前未读取到会员视觉风格。请确认登录状态后重新刷新。</p></section>';
  const cards = styles.map((style, index) => renderStyleCard(style, index)).join('\n');

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(payload.title || DEFAULT_VISUAL_STYLE_GALLERY_TITLE)}</title>
    <style>
      :root {
        color-scheme: light;
        --bg: #f5f7fb;
        --panel: #ffffff;
        --panel-hover: #fbfcff;
        --ink: #121926;
        --muted: #586174;
        --subtle: #758093;
        --line: #d9e0ec;
        --line-strong: #b9c4d6;
        --accent: #245ee8;
        --accent-soft: #e8efff;
        --accent-ink: #ffffff;
        --soft: #eef3fb;
        --name-bg: #ffffff;
        --name-bg-hover: #f8faff;
        --warning: #fff4d7;
        --warning-ink: #604310;
      }

      * {
        box-sizing: border-box;
      }

      body {
        margin: 0;
        background: var(--bg);
        color: var(--ink);
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
        font-size: 15px;
        line-height: 1.45;
      }

      main {
        width: min(1280px, calc(100% - 40px));
        margin: 0 auto;
        padding: 24px 0 40px;
      }

      header {
        margin-bottom: 18px;
      }

      h1 {
        margin: 0;
        font-size: 1.65rem;
        line-height: 1.15;
        letter-spacing: 0;
      }

      .notice {
        margin: 16px 0 24px;
        padding: 12px 14px;
        border: 1px solid #f0c76a;
        border-radius: 8px;
        background: var(--warning);
        color: var(--warning-ink);
      }

      .notice p {
        margin: 0;
      }

      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, 160px);
        gap: 10px;
        align-items: start;
      }

      article {
        position: relative;
        display: block;
        width: 160px;
        aspect-ratio: 3 / 4;
        min-width: 0;
        border: 1px solid var(--style-bg, #f5f5f5);
        border-radius: 8px;
        background: var(--style-bg, #f5f5f5);
        overflow: hidden;
        transition: border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease;
      }

      article:hover,
      article:focus-within {
        border-color: color-mix(in srgb, var(--accent) 70%, white);
        box-shadow:
          0 0 0 2px color-mix(in srgb, var(--accent) 42%, transparent),
          0 8px 12px rgba(18, 25, 38, 0.12);
        transform: translateY(-1px);
      }

      .preview {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        background: var(--style-bg, #f5f5f5);
      }

      .preview img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: var(--style-object-position, center);
        transform: scale(var(--style-image-scale, 1));
        transition: transform 180ms ease;
      }

      article:hover .preview img,
      article:focus-within .preview img {
        transform: scale(var(--style-image-hover-scale, 1.02));
      }

      .empty-preview {
        color: var(--muted);
        font-size: 0.95rem;
      }

      .body {
        position: absolute;
        inset-inline: 0;
        bottom: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 6px;
        min-height: 40px;
        align-items: center;
        border-top: 1px solid rgba(0, 0, 0, 0.1);
        background: #ffffff;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22);
        padding: 6px 6px 6px 8px;
      }

      h2 {
        margin: 0;
        color: var(--style-ink, var(--ink));
        font-size: 0.72rem;
        font-weight: 650;
        line-height: 1.18;
        letter-spacing: 0;
        display: -webkit-box;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        overflow-wrap: anywhere;
        text-align: center;
        text-shadow: var(--style-shadow, none);
        text-wrap: pretty;
      }

      p {
        margin: 0;
      }

      .copy-button {
        display: inline-flex;
        width: fit-content;
        min-height: 24px;
        align-items: center;
        justify-content: center;
        white-space: nowrap;
        border: 1px solid rgba(17, 24, 38, 0.14);
        border-radius: 999px;
        background: #ffffff;
        color: var(--ink);
        cursor: pointer;
        font: inherit;
        font-size: 0.72rem;
        font-weight: 600;
        padding: 3px 8px;
        transition: border-color 160ms ease, color 160ms ease, background-color 160ms ease;
      }

      .copy-button:hover {
        border-color: var(--accent);
        color: var(--accent);
        background: #ffffff;
      }

      .copy-button:focus {
        outline: 3px solid var(--accent-soft);
        border-color: var(--accent);
      }

      .status {
        position: fixed;
        right: 24px;
        bottom: 24px;
        z-index: 20;
        max-width: min(320px, calc(100vw - 32px));
        border: 1px solid var(--line-strong);
        border-radius: 8px;
        background: var(--panel);
        box-shadow: 0 8px 12px rgba(18, 25, 38, 0.12);
        color: var(--ink);
        font-size: 0.84rem;
        opacity: 0;
        padding: 8px 11px;
        pointer-events: none;
        transform: translateY(6px);
        transition: opacity 160ms ease, transform 160ms ease;
      }

      .status[data-visible="true"] {
        opacity: 1;
        transform: translateY(0);
      }

      @media (prefers-reduced-motion: reduce) {
        article,
        .preview img,
        .copy-button {
          transition: none;
        }

        article:hover,
        article:focus-within,
        article:hover .preview img,
        article:focus-within .preview img {
          transform: none;
        }
      }

      @media (max-width: 720px) {
        main {
          width: min(100% - 24px, 1280px);
          padding-top: 18px;
        }

        header {
          align-items: flex-start;
        }

        .grid {
          grid-template-columns: repeat(auto-fill, 150px);
        }

        article {
          width: 150px;
        }
      }
    </style>
  </head>
  <body>
    <main>
      <header>
        <h1>${escapeHtml(payload.title || DEFAULT_VISUAL_STYLE_GALLERY_TITLE)}</h1>
      </header>
      ${warningMarkup}
      ${emptyMarkup}
      <div class="status" id="copyStatus" aria-live="polite"></div>
      <section class="grid" id="styleGrid">
        ${cards}
      </section>
    </main>
    <script>
      const copyStatus = document.getElementById('copyStatus');
      let copyStatusTimer;

      function copyWithSelection(text) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-1000px';
        textarea.style.left = '-1000px';
        textarea.style.width = '1px';
        textarea.style.height = '1px';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);

        const activeElement = document.activeElement;
        const selection = document.getSelection();
        const previousRange = selection && selection.rangeCount ? selection.getRangeAt(0) : null;

        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, textarea.value.length);

        let copied = false;
        try {
          copied = document.execCommand('copy');
        } catch {
          copied = false;
        }

        document.body.removeChild(textarea);
        if (previousRange && selection) {
          selection.removeAllRanges();
          selection.addRange(previousRange);
        }
        if (activeElement && typeof activeElement.focus === 'function') {
          activeElement.focus();
        }
        return copied;
      }

      async function copyStyleName(text) {
        if (copyWithSelection(text)) {
          return true;
        }
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          try {
            await navigator.clipboard.writeText(text);
            return true;
          } catch {
            return false;
          }
        }
        return false;
      }

      document.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-copy-style]');
        if (!button) return;
        const name = button.dataset.copyStyle || '';
        const copied = await copyStyleName(name);
        copyStatus.textContent = copied ? '已复制：' + name : '复制失败，请手动复制：' + name;
        copyStatus.dataset.visible = 'true';
        clearTimeout(copyStatusTimer);
        copyStatusTimer = setTimeout(() => {
          copyStatus.dataset.visible = 'false';
        }, 1800);
      });
    </script>
  </body>
</html>
`;
}

function renderStyleCard(style = {}, index = 0) {
  const name = firstString(style.name) || `未命名风格 ${index + 1}`;
  const imgUrl = firstString(style.imgUrl, style.img_url, style.imgPath, style.img_path);
  const styleBg = normalizeOptionalHexColor(firstString(style.bgColor, style.bg_color)) || '#F5F5F5';
  const styleInk = getReadableTextColorForBackground(styleBg);
  const styleShadow = getStyleCaptionTextShadow(styleInk);
  const imageObjectPosition = resolveStyleImageObjectPosition(style);
  const imageScale = resolveStyleImageScale(style);
  const styleVars = ` style="--style-bg: ${escapeHtml(styleBg)}; --style-ink: ${escapeHtml(styleInk)}; --style-shadow: ${escapeHtml(styleShadow)}; --style-object-position: ${escapeHtml(imageObjectPosition)}; --style-image-scale: ${formatCssScale(imageScale)}; --style-image-hover-scale: ${formatCssScale(imageScale + 0.02)}"`;
  const imageMarkup = imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(name)} 风格预览图" loading="lazy" />` : '<div class="empty-preview">暂无预览图</div>';

  return `<article data-style-card${styleVars}>
  <div class="preview">${imageMarkup}</div>
  <div class="body">
    <h2>${escapeHtml(name)}</h2>
    <button class="copy-button" type="button" data-copy-style="${escapeHtml(name)}" aria-label="复制 ${escapeHtml(name)}">复制名称</button>
  </div>
</article>`;
}

export async function getVisualStyleOptions(options = {}) {
  loadRuntimeEnvironment({
    cwd: options.cwd,
    home: options.home,
    force: options.forceReloadEnv,
  });
  const warnings = [];
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const baseUrl = normalizeBaseUrl(options.baseUrl || process.env.SHOTFUN_API_BASE_URL || DEFAULT_MEMBER_BASE_URL);
  const tokenInfo = resolveMemberToken(options);
  const region = resolveMemberRegion(options, tokenInfo);

  let remoteStyles = [];
  let source = tokenInfo.token ? 'member-style-list:empty' : 'member-style-list:no-token';
  if (tokenInfo.token) {
    try {
      remoteStyles = await fetchVisibleStyles({
        baseUrl,
        region,
        token: tokenInfo.token,
        fetchImpl,
      });
      source = remoteStyles.length
        ? describeStyleSource({
            remoteStyles,
            tokenSource: tokenInfo.source,
          })
        : 'member-style-list:empty';
    } catch (error) {
      warnings.push(`会员视觉风格列表读取失败：${error.message}`);
      source = 'member-style-list:unavailable';
    }
  } else {
    warnings.push('未找到会员登录 token，无法读取会员视觉风格列表。');
  }

  const styles = mergeStyleOptions({
    remoteStyles,
  });

  if (styles.length) {
    return {
      styles,
      source,
      region,
      warnings,
    };
  }

  if (tokenInfo.token && source === 'member-style-list:empty') {
    warnings.push('会员视觉风格列表为空，未返回可用风格。');
  }

  return {
    styles: [],
    source,
    region,
    warnings,
  };
}

export async function fetchVisibleStyles({ baseUrl, region = DEFAULT_REGION, token, fetchImpl = globalThis.fetch }) {
  if (!token) {
    throw new Error('缺少会员登录 token');
  }
  const search = new URLSearchParams({ region: region.toUpperCase() });
  const data = await requestClientJson({
    baseUrl,
    endpoint: `/member/style/list?${search.toString()}`,
    token,
    fetchImpl,
  });
  return Array.isArray(data) ? data : [];
}

export function mergeStyleOptions({ remoteStyles = [] } = {}) {
  const normalizedRemoteStyles = remoteStyles
    .map((style) =>
      normalizeStyleOption(style, {
        sourceType: style?.sourceType || style?.source_type || 'MEMBER',
      }),
    )
    .filter((style) => style.name);

  const result = [];
  const seen = new Set();
  for (const style of normalizedRemoteStyles) {
    if (!style.name || seen.has(style.name)) continue;
    result.push(style);
    seen.add(style.name);
  }
  return sortStyleOptionsLikeClient(result);
}

function sortStyleOptionsLikeClient(styles = []) {
  return [...styles].sort((left, right) => {
    const leftGroup = styleSourceSortGroup(left);
    const rightGroup = styleSourceSortGroup(right);
    if (leftGroup !== rightGroup) return leftGroup - rightGroup;

    const leftOrder = resolveStyleDisplayOrder(left);
    const rightOrder = resolveStyleDisplayOrder(right);
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;

    return 0;
  });
}

function styleSourceSortGroup(style = {}) {
  const sourceType = firstString(style.sourceType, style.source_type)?.toUpperCase();
  return sourceType === 'CUSTOM' || sourceType === 'USER' ? 0 : 1;
}

function resolveStyleDisplayOrder(style = {}) {
  const explicitOrder = firstFiniteNumber(style.sort, style.sortNo, style.sort_no, style.displayOrder, style.display_order, style.order, style.weight);
  if (explicitOrder !== undefined) return explicitOrder;

  const styleCodeOrder = parseStyleCodeOrder(firstString(style.styleCode, style.style_code, style.code));
  if (styleCodeOrder !== undefined) return styleCodeOrder;

  const id = firstFiniteNumber(style.id);
  if (id !== undefined) return id;

  return Number.MAX_SAFE_INTEGER;
}

export function normalizeProjectConfig(input = {}) {
  const aspectRatio = normalizeAspectRatio(input.aspectRatio || input.aspect_ratio || input.ratio);
  const language = normalizeScriptLanguage(input.scriptLanguage || input.script_language || input.language);
  const visualStyle = normalizeStyleOption(input.visualStyle || input.visual_style || input.style || {}, {
    sourceType: input.visualStyleSource || input.visual_style_source || 'USER',
  });
  if (!visualStyle.name) {
    throw new Error('视觉风格不能为空');
  }

  return {
    aspectRatio: aspectRatio.aspectRatio,
    resolution: {
      width: aspectRatio.width,
      height: aspectRatio.height,
      name: aspectRatio.name,
      description: aspectRatio.description,
    },
    visualStyle,
    scriptLanguage: language.scriptLanguage,
  };
}

export function normalizeAspectRatio(value) {
  const normalized = String(value || '').trim();
  const match = ASPECT_RATIO_PRESETS.find((item) => item.value === normalized || item.aspectRatio === normalized || item.label === normalized || item.description === normalized);
  if (!match) {
    throw new Error(`不支持的画幅比例：${normalized || '(空)'}`);
  }
  return match;
}

export function normalizeScriptLanguage(value) {
  const normalized = String(value || '')
    .trim()
    .toLowerCase();
  const match = SCRIPT_LANGUAGE_OPTIONS.find((item) => {
    return [item.label, item.value, item.code, item.scriptLanguage, item.code === 'zh' ? '中文剧本' : '英文剧本', item.code === 'zh' ? 'chinese' : 'english', item.code === 'zh' ? 'zh-cn' : 'en-us'].map((candidate) => String(candidate).trim().toLowerCase()).includes(normalized);
  });
  if (!match) {
    throw new Error(`不支持的剧中语言：${value || '(空)'}`);
  }
  return match;
}

export function resolveMemberToken(options = {}) {
  if (options.skipAuthToken) {
    return { token: '', source: '' };
  }
  if (options.token) {
    return { token: String(options.token).trim(), source: 'option' };
  }
  for (const [key, value] of Object.entries({
    SHOTFUN_MEMBER_TOKEN: process.env.SHOTFUN_MEMBER_TOKEN,
    SHOTFUN_AUTH_TOKEN: process.env.SHOTFUN_AUTH_TOKEN,
    SHOTFUN_BEARER_TOKEN: process.env.SHOTFUN_BEARER_TOKEN,
  })) {
    if (value?.trim()) return { token: value.trim(), source: key };
  }

  for (const filePath of candidateAuthStatePaths(options)) {
    try {
      if (!existsSync(filePath)) continue;
      const authState = JSON.parse(readFileSync(filePath, 'utf8'));
      const token = authState?.token;
      if (typeof token === 'string' && token.trim()) {
        return {
          token: token.trim(),
          source: filePath,
          region: normalizeRegionValue(authState?.userInfo?.region),
        };
      }
    } catch {
      // Ignore malformed auth files; the caller will fall back gracefully.
    }
  }

  return { token: '', source: '' };
}

export function resolveMemberRegion(options = {}, tokenInfo = {}) {
  const explicitRegion = normalizeRegionValue(options.region);
  if (explicitRegion) return explicitRegion;

  const envRegion = normalizeRegionValue(process.env.SHOTFUN_REGION);
  if (envRegion) return envRegion;

  if (tokenInfo.region) return tokenInfo.region;

  for (const filePath of candidateAuthStatePaths(options)) {
    try {
      if (!existsSync(filePath)) continue;
      const region = normalizeRegionValue(JSON.parse(readFileSync(filePath, 'utf8'))?.userInfo?.region);
      if (region) return region;
    } catch {
      // Ignore malformed auth files; the caller will use the default region.
    }
  }

  return DEFAULT_REGION;
}

async function requestClientJson({ baseUrl, endpoint, method = 'GET', token, fetchImpl, body }) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'User-Agent': 'shotfun-studio-project-config/1.0',
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  const response = await fetchImpl(`${baseUrl}${endpoint}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(text || `HTTP ${response.status}`);
  }
  const payload = text ? JSON.parse(text) : {};
  const code = payload?.code;
  if (code !== undefined && Number(code) !== 200 && Number(code) !== 0) {
    throw new Error(payload?.msg || `接口返回 code=${code}`);
  }
  return payload?.data ?? payload;
}

function normalizeBaseUrl(value) {
  return (
    String(value || DEFAULT_MEMBER_BASE_URL)
      .trim()
      .replace(/\/+$/, '') || DEFAULT_MEMBER_BASE_URL
  );
}

function normalizeStyleName(style) {
  return typeof style?.name === 'string' ? style.name.trim() : '';
}

function normalizeRegionValue(value) {
  const normalized = String(value || '')
    .trim()
    .toUpperCase();
  return normalized || '';
}

function normalizeStyleOption(style, defaults = {}) {
  const raw = typeof style === 'string' ? { name: style } : style && typeof style === 'object' && !Array.isArray(style) ? style : {};
  const sourceType = raw.sourceType || raw.source_type || defaults.sourceType;
  const imgUrl = firstString(raw.imgUrl, raw.img_url);
  const bgColor = firstString(raw.bgColor, raw.bg_color);
  const imgPath = firstString(raw.imgPath, raw.img_path);
  return {
    ...raw,
    id: raw.id == null ? undefined : String(raw.id),
    name: firstString(raw.name),
    description: firstString(raw.description),
    imgUrl,
    img_url: imgUrl,
    bgColor,
    bg_color: bgColor,
    imgPath,
    img_path: imgPath,
    sourceType,
    source_type: sourceType,
  };
}

async function normalizeCustomStyleInput(options = {}, deps = {}) {
  const name = firstString(options.name, options.styleName, options.visualStyle);
  const description = firstString(options.description, options.styleDescription, options.visualStyleDescription);
  const bgColor = normalizeHexColor(firstString(options.bgColor, options.bg_color) || '#F3E5F5');
  const imageUrl = await resolveCustomStyleImageUrl(options, deps);

  if (!name) throw new Error('创建个人视觉风格需要风格名称：--name。');
  if (!description) throw new Error('创建个人视觉风格需要风格描述：--description。');
  if (!imageUrl) throw new Error('创建个人视觉风格需要预览图：传 --image-url 或 --image-file。');

  return {
    name,
    description,
    imgUrl: imageUrl,
    img_url: imageUrl,
    bgColor,
    bg_color: bgColor,
    sourceType: 'CUSTOM',
    source_type: 'CUSTOM',
  };
}

async function resolveCustomStyleImageUrl(options = {}, deps = {}) {
  const imageUrl = firstString(options.imageUrl, options.image_url, options.imgUrl, options.img_url);
  if (imageUrl) return imageUrl;

  const imageFile = firstString(options.imageFile, options.image_file, options.imgPath, options.img_path);
  if (!imageFile) return undefined;
  if (options.dryRun) return `https://<uploaded-from:${imageFile}>`;

  const uploadClient = deps.uploadClient || new ShotFunOpenApiClient({ apiKey: options.apiKey });
  const upload = await uploadClient.uploadFile(imageFile, {
    path: options.uploadPath || 'style-preview',
  });
  const uploadedUrl = firstString(upload?.url, upload?.fileUrl, upload?.file_url, upload?.data?.url);
  if (!uploadedUrl) throw new Error('预览图上传成功响应中没有 url。');
  return uploadedUrl;
}

function toCustomStyleRequestBody(style = {}) {
  const body = {
    name: firstString(style.name),
    description: firstString(style.description),
    imgUrl: firstString(style.imgUrl, style.img_url),
    bgColor: firstString(style.bgColor, style.bg_color),
  };
  return Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined));
}

function normalizeHexColor(value) {
  const normalized = String(value || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(normalized)) return normalized.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(normalized)) {
    return `#${normalized
      .slice(1)
      .split('')
      .map((char) => `${char}${char}`)
      .join('')}`.toUpperCase();
  }
  throw new Error(`背景色必须是 #RRGGBB 或 #RGB 格式：${value || '(空)'}`);
}

function normalizeOptionalHexColor(value) {
  if (!value) return undefined;
  try {
    return normalizeHexColor(value);
  } catch {
    return undefined;
  }
}

function getReadableTextColorForBackground(backgroundColor) {
  const hex = normalizeOptionalHexColor(backgroundColor)?.slice(1);
  if (!hex) return '#0F172A';

  const red = Number.parseInt(hex.slice(0, 2), 16) / 255;
  const green = Number.parseInt(hex.slice(2, 4), 16) / 255;
  const blue = Number.parseInt(hex.slice(4, 6), 16) / 255;
  const toLinear = (channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * toLinear(red) + 0.7152 * toLinear(green) + 0.0722 * toLinear(blue);

  return luminance > 0.42 ? '#0F172A' : '#F8FAFC';
}

function getStyleCaptionTextShadow(textColor) {
  return textColor === '#F8FAFC' ? '0 1px 2px rgba(0, 0, 0, 0.45)' : '0 1px 0 rgba(255, 255, 255, 0.2)';
}

function resolveStyleImageObjectPosition(style = {}) {
  const explicitPosition = normalizeCssObjectPosition(firstString(style.objectPosition, style.object_position, style.imgObjectPosition, style.img_object_position, style.previewObjectPosition, style.preview_object_position));
  if (explicitPosition) return explicitPosition;

  return DEFAULT_STYLE_IMAGE_OBJECT_POSITION;
}

function normalizeCssObjectPosition(value) {
  const normalized = String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!normalized || normalized.length > 32) return undefined;

  const tokens = normalized.split(' ');
  if (tokens.length > 2) return undefined;
  const validToken = /^(?:left|right|top|bottom|center|-?\d+(?:\.\d+)?%)$/i;
  if (!tokens.every((token) => validToken.test(token))) return undefined;

  return tokens.join(' ');
}

function resolveStyleImageScale(style = {}) {
  const explicitScale = normalizeCssScale(firstString(style.imageScale, style.image_scale, style.imgScale, style.img_scale, style.previewScale, style.preview_scale));
  if (explicitScale) return explicitScale;

  return DEFAULT_STYLE_IMAGE_SCALE;
}

function normalizeCssScale(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 1 || number > 1.35) return undefined;
  return number;
}

function formatCssScale(value) {
  return Number(value).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

function loadCustomStylesLossy(options = {}) {
  const styles = [];
  for (const filePath of candidateCustomStylePaths(options)) {
    try {
      if (!existsSync(filePath)) continue;
      const data = JSON.parse(readFileSync(filePath, 'utf8'));
      if (Array.isArray(data?.styles)) {
        styles.push(...data.styles.map((style) => resolveLocalStyleImagePath(style, path.dirname(filePath))));
      }
    } catch {
      // Custom styles are optional; ignore broken local files.
    }
  }
  return styles;
}

function resolveLocalStyleImagePath(style, assetsDir) {
  const imgUrl = firstString(style?.img_url, style?.imgUrl);
  if (!imgUrl || /^https?:\/\//i.test(imgUrl) || path.isAbsolute(imgUrl)) return style;
  const imgPath = path.join(assetsDir, imgUrl);
  return {
    ...style,
    img_path: style?.img_path || imgPath,
    imgPath: style?.imgPath || imgPath,
  };
}

function candidateAuthStatePaths(options = {}) {
  return candidateAppConfigDirs(options).map((dir) => path.join(dir, 'shotfun_auth.json'));
}

function candidateCustomStylePaths(options = {}) {
  return candidateAppConfigDirs(options).map((dir) => path.join(dir, 'assets', 'custom_style.json'));
}

function candidateAppConfigDirs(options = {}) {
  const home = options.home || os.homedir();
  const dirs = [];
  if (options.appConfigDir) dirs.push(options.appConfigDir);
  if (process.env.SHOTFUN_APP_CONFIG_DIR) dirs.push(process.env.SHOTFUN_APP_CONFIG_DIR);
  if (process.env.SHOTFUNCLAW_HOME) dirs.push(process.env.SHOTFUNCLAW_HOME);
  if (process.env.APP_TEST_HOME) dirs.push(path.join(process.env.APP_TEST_HOME, 'shotfunclaw'));
  if (process.env.CODEX_HOME) dirs.push(path.dirname(process.env.CODEX_HOME));
  dirs.push(path.join(home, 'shotfunclaw'));
  if (process.platform === 'darwin') {
    dirs.push(path.join(home, 'Library', 'Application Support', 'ShotFunClaw'));
    dirs.push(path.join(home, 'Library', 'Application Support', 'cn.shotfun.claw'));
    dirs.push(path.join(home, 'Library', 'Application Support', 'com.shotfunclaw.app'));
    dirs.push(path.join(home, 'Library', 'Application Support', 'ShotFun'));
  }
  if (process.env.LOCALAPPDATA) {
    dirs.push(path.join(process.env.LOCALAPPDATA, 'ShotFunClaw'));
    dirs.push(path.join(process.env.LOCALAPPDATA, 'ShotFun'));
  }
  if (process.env.APPDATA) {
    dirs.push(path.join(process.env.APPDATA, 'ShotFunClaw'));
    dirs.push(path.join(process.env.APPDATA, 'ShotFun'));
  }
  dirs.push(path.join(home, '.config', 'ShotFunClaw'));
  dirs.push(path.join(home, '.config', 'shotfunclaw'));
  dirs.push(path.join(home, '.config', 'ShotFun'));
  return [...new Set(dirs.filter(Boolean).map((dir) => path.resolve(dir)))];
}

function describeStyleSource({ remoteStyles, tokenSource }) {
  const parts = [];
  if (remoteStyles.length) parts.push('member-style-list');
  if (tokenSource && remoteStyles.length) {
    parts.push(tokenSource === 'option' || tokenSource.startsWith('SHOTFUN_') ? `token:${tokenSource}` : 'token:local-auth');
  }
  return parts.length ? parts.join('+') : 'member-style-list:empty';
}

function parseStyleCodeOrder(value) {
  if (!value) return undefined;
  const match = String(value).match(/(\d+)(?!.*\d)/);
  if (!match) return undefined;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function firstFiniteNumber(...values) {
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return undefined;
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const normalized = value.trim();
    if (normalized) return normalized;
  }
  return undefined;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
