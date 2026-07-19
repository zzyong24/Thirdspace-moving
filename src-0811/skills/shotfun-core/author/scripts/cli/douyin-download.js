#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import tls from 'node:tls';

const DEFAULT_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) ' +
  'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36';

function parseArgs(argv) {
  const args = {
    outputDir: 'douyin-output/downloads',
    filename: '',
    chromePath: DEFAULT_CHROME,
    headful: false,
    preferNoWatermark: true,
    dryRun: false,
    agentOutput: false,
    pageTimeout: 60_000,
    settleMs: 8_000,
    requestTimeout: 30_000,
    youtubeClient: 'android',
    youtubeFormat: '18/best',
  };

  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith('--') && !args.url) {
      args.url = item;
    } else if (item === '--output-dir') {
      args.outputDir = argv[++index];
    } else if (item === '--filename') {
      args.filename = argv[++index];
    } else if (item === '--chrome-path') {
      args.chromePath = argv[++index];
    } else if (item === '--headful') {
      args.headful = true;
    } else if (item === '--no-prefer-no-watermark') {
      args.preferNoWatermark = false;
    } else if (item === '--dry-run') {
      args.dryRun = true;
    } else if (item === '--agent-output') {
      args.agentOutput = true;
    } else if (item === '--page-timeout') {
      args.pageTimeout = Number(argv[++index]) * 1000;
    } else if (item === '--settle-seconds') {
      args.settleMs = Number(argv[++index]) * 1000;
    } else if (item === '--request-timeout') {
      args.requestTimeout = Number(argv[++index]) * 1000;
    } else if (item === '--youtube-client') {
      args.youtubeClient = argv[++index];
    } else if (item === '--youtube-format') {
      args.youtubeFormat = argv[++index];
    } else if (item === '--help' || item === '-h') {
      args.help = true;
    } else {
      throw new Error(`Unknown argument: ${item}`);
    }
  }
  return args;
}

function printHelp() {
  console.log(`Usage:
  node scripts/cli/douyin-download.js "<video-url>" [options]

Options:
  --output-dir <dir>          Output directory. Default: douyin-output/downloads
  --filename <name>           Optional MP4 filename
  --chrome-path <path>        Chrome executable path
  --headful                   Show Chrome window for debugging
  --no-prefer-no-watermark    Do not try playwm -> play URL replacement
  --dry-run                   Extract URL but do not download
  --agent-output              Print JSON result
  --page-timeout <seconds>    Chrome/CDP timeout. Default: 60
  --settle-seconds <seconds>  Wait after page target opens. Default: 8
  --request-timeout <seconds> HTTP download timeout. Default: 30
  --youtube-client <client>   YouTube Innertube client. Default: android
  --youtube-format <format>   YouTube itag preference. Default: 18/best`);
}

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${url}`);
  }
  return response.json();
}

function sanitizeFilename(value, fallback = 'douyin-video') {
  const clean = (value || fallback)
    .replace(/[\\/:*?"<>|\n\r\t]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[ ._]+|[ ._]+$/g, '')
    .slice(0, 120);
  return clean || fallback;
}

function noWatermarkCandidate(url) {
  return url.includes('playwm') ? url.replace('playwm', 'play') : null;
}

function detectPlatform(rawUrl) {
  try {
    const hostname = new URL(rawUrl).hostname.replace(/^www\./, '');
    if (hostname === 'tiktok.com') return 'tiktok';
    if (hostname === 'douyin.com' || hostname.endsWith('.douyin.com')) return 'douyin';
    if (hostname === 'youtube.com' || hostname === 'youtu.be' || hostname === 'm.youtube.com' || hostname === 'music.youtube.com') {
      return 'youtube';
    }
    if (hostname === 'bilibili.com' || hostname.endsWith('.bilibili.com') || hostname === 'b23.tv') return 'bilibili';
  } catch {
    // Fall through to the original Douyin-style browser extractor.
  }
  return 'douyin';
}

function youtubeVideoId(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const hostname = url.hostname.replace(/^www\./, '');
    if (hostname === 'youtu.be') return url.pathname.split('/').filter(Boolean)[0] || '';
    if (url.searchParams.get('v')) return url.searchParams.get('v') || '';
    const parts = url.pathname.split('/').filter(Boolean);
    if (['shorts', 'embed', 'live'].includes(parts[0])) return parts[1] || '';
  } catch {
    // Ignore and let the platform extractor report a clearer error.
  }
  return '';
}

function withoutMp4Extension(filename) {
  return filename.replace(/\.mp4$/i, '');
}

function parseBvid(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const match = url.pathname.match(/\/video\/(BV[a-zA-Z0-9]+)/i);
    return match?.[1] || '';
  } catch {
    return '';
  }
}

function normalizeUrl(rawUrl) {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('//')) return `https:${rawUrl}`;
  return rawUrl;
}

function cookieHeaderForUrl(cookies = [], requestUrl) {
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    return '';
  }
  const host = url.hostname.toLowerCase();
  return cookies
    .filter((cookie) => {
      const domain = String(cookie.domain || '').replace(/^\./, '').toLowerCase();
      return domain && (host === domain || host.endsWith(`.${domain}`));
    })
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ');
}

function parseJsonScript(document, id) {
  const script = document.getElementById(id);
  if (!script?.textContent) return null;
  try {
    return JSON.parse(script.textContent);
  } catch {
    return null;
  }
}

function pickTikTokItemStruct({ universalData, sigiState, nextData, videoId }) {
  const defaultScope = universalData?.__DEFAULT_SCOPE__;
  const universalDetail = defaultScope?.['webapp.video-detail'];
  const universalItem = universalDetail?.itemInfo?.itemStruct;
  if (universalItem?.video) {
    return { itemStruct: universalItem, statusCode: universalDetail?.statusCode ?? 0, source: 'universal-data' };
  }

  const sigiItem = sigiState?.ItemModule?.[videoId];
  if (sigiItem?.video) {
    return { itemStruct: sigiItem, statusCode: sigiState?.VideoPage?.statusCode ?? 0, source: 'sigi-state' };
  }

  const nextItem = nextData?.props?.pageProps?.itemInfo?.itemStruct;
  if (nextItem?.video) {
    return { itemStruct: nextItem, statusCode: nextData?.props?.pageProps?.statusCode ?? 0, source: 'next-data' };
  }

  return { itemStruct: null, statusCode: universalDetail?.statusCode ?? sigiState?.VideoPage?.statusCode ?? -1, source: '' };
}

function waitForWsOpen(socket) {
  return new Promise((resolveOpen, rejectOpen) => {
    socket.onopen = resolveOpen;
    socket.onerror = rejectOpen;
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    this.ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !this.pending.has(message.id)) return;
      const { resolveMessage, rejectMessage } = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) {
        rejectMessage(new Error(JSON.stringify(message.error)));
      } else {
        resolveMessage(message.result);
      }
    };
    await waitForWsOpen(this.ws);
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolveMessage, rejectMessage) => {
      this.pending.set(id, { resolveMessage, rejectMessage });
    });
  }

  close() {
    this.ws?.close();
  }
}

async function waitForPageTarget(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const targets = await fetchJson(`http://127.0.0.1:${port}/json`);
      const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
      if (page) return page;
    } catch {
      // Chrome is still starting.
    }
    await sleep(500);
  }
  throw new Error('Chrome DevTools page target was not available before timeout.');
}

async function extractWithChrome(args) {
  const platform = detectPlatform(args.url);
  const port = 9223 + Math.floor(Math.random() * 1000);
  const profile = join(tmpdir(), `shotfun-douyin-cdp-${Date.now()}`);
  mkdirSync(profile, { recursive: true });

  const chromeArgs = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    platform === 'tiktok' ? '--window-size=1280,900' : '--window-size=390,844',
    `--user-agent=${platform === 'tiktok' ? DESKTOP_UA : IPHONE_UA}`,
  ];
  if (!args.headful) chromeArgs.push('--headless=new');
  chromeArgs.push(args.url);

  const chrome = spawn(args.chromePath, chromeArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  chrome.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  let cdp;
  try {
    const target = await waitForPageTarget(port, args.pageTimeout);
    cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Network.enable');
    await cdp.send('Runtime.enable');
    await sleep(args.settleMs);
    const expression = `(() => {
      const video = document.querySelector('video');
      const parseJsonScript = ${parseJsonScript.toString()};
      const pickTikTokItemStruct = ${pickTikTokItemStruct.toString()};
      const videoId = (location.pathname.match(/\\/video\\/(\\d+)/) || [])[1] || '';
      const universalData = parseJsonScript(document, '__UNIVERSAL_DATA_FOR_REHYDRATION__');
      const sigiState = parseJsonScript(document, 'SIGI_STATE') || parseJsonScript(document, 'sigi-persisted-data');
      const nextData = parseJsonScript(document, '__NEXT_DATA__');
      const tiktok = pickTikTokItemStruct({ universalData, sigiState, nextData, videoId });
      return {
        title: document.title,
        href: location.href,
        videoUrl: video ? (video.currentSrc || video.src || '') : '',
        videoId,
        tiktok,
        bodyText: document.body ? document.body.innerText.slice(0, 1000) : ''
      };
    })()`;
    const evaluated = await cdp.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    const extracted = evaluated.result.value;
    const cookieResult = platform === 'tiktok'
      ? await cdp.send('Network.getAllCookies').catch(() => ({ cookies: [] }))
      : { cookies: [] };
    return {
      ...extracted,
      cookies: cookieResult.cookies || [],
    };
  } finally {
    cdp?.close();
    chrome.kill('SIGTERM');
    await sleep(500);
    rmSync(profile, { recursive: true, force: true });
    if (!chrome.killed && stderr) {
      process.stderr.write(stderr);
    }
  }
}

function parseTikTokUrlKey(urlKey = '') {
  const match = urlKey.match(/v[^_]+_(?<codec>[^_]+)_(?<res>\d+p)_(?<bitrate>\d+)/);
  if (!match?.groups) return {};
  const height = Number.parseInt(match.groups.res, 10);
  return {
    formatId: `${match.groups.codec}_${match.groups.res}_${match.groups.bitrate}`,
    vcodec: match.groups.codec === 'bytevc1' ? 'h265' : match.groups.codec,
    height: Number.isFinite(height) ? height : undefined,
    bitrate: Number.parseInt(match.groups.bitrate, 10) || undefined,
  };
}

function addTikTokAddrFormats(formats, addr, meta = {}) {
  const urls = addr?.UrlList || addr?.url_list || [];
  const urlKey = addr?.UrlKey || addr?.url_key || '';
  const parsed = parseTikTokUrlKey(urlKey);
  for (const rawUrl of urls) {
    const url = normalizeUrl(rawUrl);
    if (!url) continue;
    try {
      if (new URL(url).hostname === 'www.tiktok.com') continue;
    } catch {
      continue;
    }
    formats.push({
      url,
      formatId: meta.formatId || parsed.formatId,
      width: meta.width || addr?.Width || addr?.width,
      height: meta.height || addr?.Height || addr?.height || parsed.height,
      vcodec: meta.vcodec || parsed.vcodec || 'h264',
      bitrate: meta.bitrate || parsed.bitrate,
      watermarked: Boolean(meta.watermarked),
      source: meta.source || 'web-json',
    });
  }
}

function extractTikTokFormats(itemStruct) {
  const video = itemStruct?.video || {};
  const formats = [];

  for (const bitrateInfo of video.bitrateInfo || []) {
    addTikTokAddrFormats(formats, bitrateInfo.PlayAddr, {
      formatId: bitrateInfo.GearName,
      bitrate: bitrateInfo.BitRate ? Math.round(bitrateInfo.BitRate / 1000) : undefined,
      vcodec: bitrateInfo.CodecType === 'bytevc1' ? 'h265' : undefined,
      source: 'bitrateInfo',
    });
  }

  addTikTokAddrFormats(formats, video.playAddr, {
    formatId: 'play',
    width: video.width,
    height: video.height,
    source: 'playAddr',
  });
  addTikTokAddrFormats(formats, video.downloadAddr, {
    formatId: 'download',
    watermarked: true,
    source: 'downloadAddr',
  });

  const seen = new Set();
  return formats
    .filter((format) => {
      if (seen.has(format.url)) return false;
      seen.add(format.url);
      return true;
    })
    .sort((a, b) => {
      if (a.watermarked !== b.watermarked) return a.watermarked ? 1 : -1;
      return (b.height || 0) - (a.height || 0) || (b.bitrate || 0) - (a.bitrate || 0);
    });
}

function buildTikTokHeaders(pageUrl, cookies, requestUrl) {
  const cookieHeader = cookieHeaderForUrl(cookies, requestUrl || pageUrl);
  return {
    'User-Agent': DESKTOP_UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-us,en;q=0.5',
    'Accept-Encoding': 'identity',
    'Sec-Fetch-Mode': 'navigate',
    Referer: pageUrl,
    ...(cookieHeader ? { Cookie: cookieHeader } : {}),
  };
}

function proxyForUrl(requestUrl) {
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  const noProxy = (process.env.NO_PROXY || process.env.no_proxy || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (noProxy.some((item) => url.hostname === item || url.hostname.endsWith(`.${item}`))) {
    return null;
  }
  const proxy = url.protocol === 'https:'
    ? process.env.HTTPS_PROXY || process.env.https_proxy || process.env.ALL_PROXY || process.env.all_proxy
    : process.env.HTTP_PROXY || process.env.http_proxy || process.env.ALL_PROXY || process.env.all_proxy;
  if (!proxy) return null;
  try {
    return new URL(proxy);
  } catch {
    return null;
  }
}

function cleanHeaders(headers) {
  return Object.fromEntries(Object.entries(headers || {}).filter(([, value]) => value !== undefined && value !== ''));
}

async function openProxyTlsSocket(url, proxyUrl, timeoutMs) {
  const plainSocket = await new Promise((resolveSocket, rejectSocket) => {
    const request = httpRequest({
      host: proxyUrl.hostname,
      port: proxyUrl.port || 8080,
      method: 'CONNECT',
      path: `${url.hostname}:443`,
      timeout: timeoutMs,
    });
    request.on('connect', (response, socket) => {
      if (response.statusCode === 200) {
        resolveSocket(socket);
      } else {
        socket.destroy();
        rejectSocket(new Error(`Proxy CONNECT failed: ${response.statusCode}`));
      }
    });
    request.on('timeout', () => request.destroy(new Error('Proxy CONNECT timed out')));
    request.on('error', rejectSocket);
    request.end();
  });

  const secureSocket = tls.connect({
    socket: plainSocket,
    servername: url.hostname,
    ALPNProtocols: ['http/1.1'],
  });
  await new Promise((resolveSocket, rejectSocket) => {
    secureSocket.once('secureConnect', resolveSocket);
    secureSocket.once('error', rejectSocket);
  });
  return secureSocket;
}

async function requestUrl(url, { method = 'GET', headers = {}, body = null, timeoutMs = 30_000, redirects = 5 } = {}) {
  const parsedUrl = new URL(url);
  const proxyUrl = proxyForUrl(url);
  const bodyBuffer = body == null ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const requestHeaders = cleanHeaders({
    ...headers,
    ...(bodyBuffer ? { 'Content-Length': bodyBuffer.length } : {}),
  });

  const response = await new Promise(async (resolveResponse, rejectResponse) => {
    try {
      const isHttps = parsedUrl.protocol === 'https:';
      const transport = isHttps ? httpsRequest : httpRequest;
      let requestOptions;

      if (proxyUrl && isHttps) {
        const secureSocket = await openProxyTlsSocket(parsedUrl, proxyUrl, timeoutMs);
        requestOptions = {
          host: parsedUrl.hostname,
          servername: parsedUrl.hostname,
          method,
          path: `${parsedUrl.pathname}${parsedUrl.search}`,
          headers: requestHeaders,
          createConnection: () => secureSocket,
          timeout: timeoutMs,
        };
      } else if (proxyUrl) {
        requestOptions = {
          host: proxyUrl.hostname,
          port: proxyUrl.port || 8080,
          method,
          path: url,
          headers: { Host: parsedUrl.host, ...requestHeaders },
          timeout: timeoutMs,
        };
      } else {
        requestOptions = {
          protocol: parsedUrl.protocol,
          host: parsedUrl.hostname,
          port: parsedUrl.port,
          method,
          path: `${parsedUrl.pathname}${parsedUrl.search}`,
          headers: requestHeaders,
          timeout: timeoutMs,
        };
      }

      const request = transport(requestOptions, resolveResponse);
      request.on('timeout', () => request.destroy(new Error('Request timed out')));
      request.on('error', rejectResponse);
      if (bodyBuffer) request.write(bodyBuffer);
      request.end();
    } catch (error) {
      rejectResponse(error);
    }
  });

  if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location && redirects > 0) {
    response.resume();
    const nextUrl = new URL(response.headers.location, url).toString();
    return requestUrl(nextUrl, { method: method === 'HEAD' ? 'HEAD' : 'GET', headers, body: method === 'GET' ? body : null, timeoutMs, redirects: redirects - 1 });
  }

  return response;
}

async function readResponseBuffer(response) {
  const chunks = [];
  for await (const chunk of response) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function requestText(url, options = {}) {
  const response = await requestUrl(url, options);
  const buffer = await readResponseBuffer(response);
  if (![200, 206].includes(response.statusCode)) {
    throw new Error(`Request failed: ${response.statusCode} ${response.statusMessage || ''}`.trim());
  }
  return buffer.toString('utf8');
}

async function requestJson(url, options = {}) {
  const text = await requestText(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'identity',
      ...(options.headers || {}),
    },
  });
  return JSON.parse(text);
}

async function requestTextWithFetch(url, { headers = {}, body = null, method = body ? 'POST' : 'GET' } = {}) {
  const response = await fetch(url, {
    method,
    headers,
    body: body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body)),
    redirect: 'follow',
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  return text;
}

async function requestJsonWithFetch(url, options = {}) {
  return JSON.parse(await requestTextWithFetch(url, options));
}

async function downloadFileWithFetch(url, filePath, headers) {
  const response = await fetch(url, { headers, redirect: 'follow' });
  if (!response.ok) throw new Error(`Download failed: ${response.status} ${response.statusText}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(filePath));
}

async function probeUrl(url, headers, timeoutMs) {
  try {
    const response = await requestUrl(url, {
      method: 'GET',
      headers: { ...headers, Range: 'bytes=0-0' },
      timeoutMs,
    });
    const ok = [200, 206].includes(response.statusCode);
    response.destroy();
    return ok;
  } catch {
    return false;
  }
}

async function downloadFile(url, filePath, headers, timeoutMs) {
  const response = await requestUrl(url, { headers, timeoutMs });
  if (![200, 206].includes(response.statusCode)) {
    response.resume();
    throw new Error(`Download failed: ${response.statusCode} ${response.statusMessage || ''}`.trim());
  }
  await pipeline(response, createWriteStream(filePath));
}

async function pickReachableCandidate(candidates, headers, timeoutMs) {
  for (const candidate of candidates) {
    const requestHeaders = typeof headers === 'function' ? headers(candidate) : headers;
    if (await probeUrl(candidate.url, requestHeaders, timeoutMs)) return candidate;
  }
  return candidates[0] || null;
}

async function downloadFirstAvailable(candidates, filePath, headers, timeoutMs) {
  const errors = [];
  for (const candidate of candidates) {
    try {
      const requestHeaders = typeof headers === 'function' ? headers(candidate) : headers;
      await downloadFile(candidate.url, filePath, requestHeaders, timeoutMs);
      return { candidate, errors };
    } catch (error) {
      errors.push({
        url: candidate.url,
        formatId: candidate.formatId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const error = new Error(errors.map((item) => `${item.formatId || 'unknown'}: ${item.error}`).join('; '));
  error.candidateErrors = errors;
  throw error;
}

function runCommand(command, commandArgs, { timeoutMs = 0 } = {}) {
  return new Promise((resolveCommand, rejectCommand) => {
    const child = spawn(command, commandArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timer;

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        child.kill('SIGTERM');
        rejectCommand(new Error(`${command} timed out after ${Math.round(timeoutMs / 1000)}s`));
      }, timeoutMs);
    }

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => {
      if (timer) clearTimeout(timer);
      rejectCommand(error);
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      if (code === 0) {
        resolveCommand({ stdout, stderr });
      } else {
        rejectCommand(new Error((stderr || stdout || `${command} exited with code ${code}`).trim()));
      }
    });
  });
}

function youtubeClientConfig(clientName) {
  const normalized = String(clientName || 'android').toLowerCase();
  if (normalized !== 'android') {
    throw new Error(`Unsupported JS YouTube client: ${clientName}. Currently supported: android.`);
  }
  return {
    clientName: 'ANDROID',
    clientVersion: '20.10.38',
    clientNumber: '3',
    userAgent: 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip',
  };
}

async function fetchYoutubePlayer(args) {
  const videoId = youtubeVideoId(args.url);
  if (!videoId) throw new Error('Unable to parse YouTube video id from URL.');

  const client = youtubeClientConfig(args.youtubeClient);
  return requestJson('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    timeoutMs: args.requestTimeout,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': client.userAgent,
      'X-Youtube-Client-Name': client.clientNumber,
      'X-Youtube-Client-Version': client.clientVersion,
      Origin: 'https://www.youtube.com',
    },
    body: {
      context: {
        client: {
          clientName: client.clientName,
          clientVersion: client.clientVersion,
          androidSdkVersion: 30,
          userAgent: client.userAgent,
          osName: 'Android',
          osVersion: '11',
          hl: 'en',
          timeZone: 'UTC',
          utcOffsetMinutes: 0,
        },
      },
      videoId,
      playbackContext: {
        contentPlaybackContext: {
          html5Preference: 'HTML5_PREF_WANTS',
          signatureTimestamp: 20348,
        },
      },
      contentCheckOk: true,
      racyCheckOk: true,
    },
  });
}

function selectYoutubeFormat(player, formatPreference) {
  const formats = (player.streamingData?.formats || [])
    .filter((format) => format.url && String(format.mimeType || '').includes('video/mp4'))
    .map((format) => ({
      url: format.url,
      formatId: String(format.itag),
      source: 'youtube-innertube',
      width: format.width,
      height: format.height,
      vcodec: format.mimeType,
      bitrate: format.bitrate,
      filesize: Number(format.contentLength) || undefined,
      watermarked: false,
      qualityLabel: format.qualityLabel,
    }));

  if (formats.length === 0) {
    const status = player.playabilityStatus?.status || 'unknown';
    const reason = player.playabilityStatus?.reason || 'no direct MP4 formats returned';
    throw new Error(`No downloadable YouTube MP4 format found (${status}: ${reason}).`);
  }

  const preferredItags = String(formatPreference || '18/best')
    .split('/')
    .map((item) => item.trim())
    .filter((item) => item && item !== 'best');
  for (const itag of preferredItags) {
    const match = formats.find((format) => format.formatId === itag);
    if (match) return { selected: match, formats };
  }
  return {
    selected: formats.sort((a, b) => (b.height || 0) - (a.height || 0) || (b.bitrate || 0) - (a.bitrate || 0))[0],
    formats,
  };
}

async function handleYoutube(args, outputDir, result) {
  const player = await fetchYoutubePlayer(args);
  const details = player.videoDetails || {};
  const { selected, formats } = selectYoutubeFormat(player, args.youtubeFormat);
  const videoId = details.videoId || youtubeVideoId(args.url);
  let filename = sanitizeFilename(args.filename || details.title || `youtube-${videoId || Date.now()}`, 'youtube-video');
  if (!filename.toLowerCase().endsWith('.mp4')) filename += '.mp4';
  const downloadedFile = join(outputDir, filename);

  if (args.dryRun) {
    Object.assign(result, {
      status: 'dry-run',
      platform: 'youtube',
      title: details.title,
      resolved_page_url: `https://www.youtube.com/watch?v=${videoId}`,
      original_video_url: selected.url,
      download_url: selected.url,
      format_id: selected.formatId,
      format_source: selected.source,
      format_width: selected.width,
      format_height: selected.height,
      available_formats: formats.map((format) => ({
        format_id: format.formatId,
        source: format.source,
        width: format.width,
        height: format.height,
        vcodec: format.vcodec,
        watermarked: false,
      })),
      candidate_errors: [],
      watermark_mode: 'original',
      downloaded_file: null,
      finished_at: new Date().toISOString(),
    });
    return;
  }

  await downloadFile(selected.url, downloadedFile, {
    'User-Agent': youtubeClientConfig(args.youtubeClient).userAgent,
    'Accept-Encoding': 'identity',
  }, args.requestTimeout);

  Object.assign(result, {
    status: 'success',
    platform: 'youtube',
    title: details.title,
    resolved_page_url: `https://www.youtube.com/watch?v=${videoId}`,
    original_video_url: selected.url,
    download_url: selected.url,
    format_id: selected.formatId,
    format_source: selected.source,
    format_width: selected.width,
    format_height: selected.height,
    available_formats: formats.map((format) => ({
      format_id: format.formatId,
      source: format.source,
      width: format.width,
      height: format.height,
      vcodec: format.vcodec,
      watermarked: false,
    })),
    candidate_errors: [],
    watermark_mode: 'original',
    downloaded_file: downloadedFile,
    finished_at: new Date().toISOString(),
  });
}

function extractScriptJson(html, marker, endMarkers) {
  const start = html.indexOf(marker);
  if (start < 0) return null;
  const jsonStart = start + marker.length;
  const ends = endMarkers
    .map((endMarker) => html.indexOf(endMarker, jsonStart))
    .filter((index) => index > jsonStart);
  if (ends.length === 0) return null;
  const jsonText = html.slice(jsonStart, Math.min(...ends)).trim();
  return JSON.parse(jsonText);
}

function biliHeaders(pageUrl, { includeOrigin = true } = {}) {
  return {
    'User-Agent': DESKTOP_UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    Referer: pageUrl,
    ...(includeOrigin ? { Origin: 'https://www.bilibili.com' } : {}),
    'Accept-Encoding': 'identity',
  };
}

async function fetchBilibiliInfo(args) {
  const pageUrl = args.url;
  const html = await requestTextWithFetch(pageUrl, {
    headers: biliHeaders('https://www.bilibili.com/', { includeOrigin: false }),
  });
  const initialState = extractScriptJson(html, 'window.__INITIAL_STATE__=', [';(function', '</script>']);
  if (!initialState) throw new Error('Unable to parse Bilibili __INITIAL_STATE__.');

  const bvid = initialState.bvid || parseBvid(pageUrl);
  const cid = initialState.cid || initialState.videoData?.cid || initialState.videoData?.pages?.[0]?.cid;
  if (!bvid || !cid) throw new Error('Unable to parse Bilibili bvid/cid.');

  const canonicalUrl = `https://www.bilibili.com/video/${bvid}/`;
  const playUrl = `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${encodeURIComponent(cid)}&qn=80&fnval=16&fourk=1`;
  const playInfo = await requestJsonWithFetch(playUrl, {
    headers: biliHeaders(canonicalUrl),
  });
  if (playInfo.code !== 0) {
    throw new Error(`Bilibili playurl failed: ${playInfo.code} ${playInfo.message || ''}`.trim());
  }

  return {
    bvid,
    cid,
    title: initialState.videoData?.title || initialState.title || bvid,
    pageUrl: canonicalUrl,
    playInfo: playInfo.data,
  };
}

function selectBilibiliDash(playInfo) {
  const videos = (playInfo?.dash?.video || []).filter((item) => item.baseUrl || item.base_url);
  const audios = (playInfo?.dash?.audio || []).filter((item) => item.baseUrl || item.base_url);
  if (videos.length === 0) return null;

  const video = videos
    .slice()
    .sort((a, b) => {
      const aAvc = String(a.codecs || '').startsWith('avc1') ? 1 : 0;
      const bAvc = String(b.codecs || '').startsWith('avc1') ? 1 : 0;
      return bAvc - aAvc || (b.height || 0) - (a.height || 0) || (b.bandwidth || 0) - (a.bandwidth || 0);
    })[0];
  const audio = audios.slice().sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0))[0] || null;
  return { video, audio, videos, audios };
}

async function mergeWithFfmpeg(videoFile, audioFile, outputFile, timeoutMs) {
  const ffmpegArgs = ['-y', '-loglevel', 'error', '-i', videoFile];
  if (audioFile) ffmpegArgs.push('-i', audioFile);
  ffmpegArgs.push('-c', 'copy', outputFile);
  await runCommand('ffmpeg', ffmpegArgs, { timeoutMs });
}

async function handleBilibili(args, outputDir, result) {
  const info = await fetchBilibiliInfo(args);
  const selected = selectBilibiliDash(info.playInfo);
  if (!selected) throw new Error('No downloadable Bilibili DASH format found.');

  let filename = sanitizeFilename(args.filename || info.title || info.bvid, 'bilibili-video');
  if (!filename.toLowerCase().endsWith('.mp4')) filename += '.mp4';
  const baseName = withoutMp4Extension(filename);
  const downloadedFile = join(outputDir, filename);
  const videoUrl = selected.video.baseUrl || selected.video.base_url;
  const audioUrl = selected.audio ? (selected.audio.baseUrl || selected.audio.base_url) : '';
  const headers = biliHeaders(info.pageUrl);
  const availableFormats = selected.videos.map((video) => ({
    format_id: String(video.id),
    source: 'bilibili-playurl',
    width: video.width,
    height: video.height,
    vcodec: video.codecs,
    watermarked: false,
  }));

  if (args.dryRun) {
    Object.assign(result, {
      status: 'dry-run',
      platform: 'bilibili',
      title: info.title,
      resolved_page_url: info.pageUrl,
      original_video_url: videoUrl,
      download_url: videoUrl,
      format_id: String(selected.video.id),
      format_source: 'bilibili-playurl',
      format_width: selected.video.width,
      format_height: selected.video.height,
      available_formats: availableFormats,
      candidate_errors: [],
      watermark_mode: 'original',
      downloaded_file: null,
      finished_at: new Date().toISOString(),
    });
    return;
  }

  const videoPart = join(outputDir, `${baseName}.video.m4s`);
  const audioPart = audioUrl ? join(outputDir, `${baseName}.audio.m4s`) : '';
  await downloadFileWithFetch(videoUrl, videoPart, headers);
  if (audioUrl) await downloadFileWithFetch(audioUrl, audioPart, headers);
  await mergeWithFfmpeg(videoPart, audioPart, downloadedFile, Math.max(args.requestTimeout * 4, 120_000));
  rmSync(videoPart, { force: true });
  if (audioPart) rmSync(audioPart, { force: true });

  Object.assign(result, {
    status: 'success',
    platform: 'bilibili',
    title: info.title,
    resolved_page_url: info.pageUrl,
    original_video_url: videoUrl,
    download_url: videoUrl,
    format_id: String(selected.video.id),
    format_source: 'bilibili-playurl',
    format_width: selected.video.width,
    format_height: selected.video.height,
    available_formats: availableFormats,
    candidate_errors: [],
    watermark_mode: 'original',
    downloaded_file: downloadedFile,
    finished_at: new Date().toISOString(),
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.url) {
    printHelp();
    return args.help ? 0 : 1;
  }

  const outputDir = resolve(args.outputDir);
  mkdirSync(outputDir, { recursive: true });
  const manifestPath = join(outputDir, 'manifest.json');
  const result = {
    status: 'started',
    source_url: args.url,
    output_dir: outputDir,
    started_at: new Date().toISOString(),
  };

  try {
    const platform = detectPlatform(args.url);
    if (platform === 'youtube' || platform === 'bilibili') {
      if (platform === 'youtube') {
        await handleYoutube(args, outputDir, result);
      } else {
        await handleBilibili(args, outputDir, result);
      }
      writeFileSync(manifestPath, `${JSON.stringify(result, null, 2)}\n`);
      result.manifest = manifestPath;

      if (args.agentOutput) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        console.log(`status: ${result.status}`);
        console.log(`manifest: ${manifestPath}`);
        if (result.downloaded_file) console.log(`downloaded_file: ${result.downloaded_file}`);
        if (result.error) console.error(`error: ${result.error}`);
      }

      return ['success', 'dry-run'].includes(result.status) ? 0 : 1;
    }

    const extracted = await extractWithChrome(args);
    const isTikTok = platform === 'tiktok';
    const tiktokFormats = isTikTok ? extractTikTokFormats(extracted.tiktok?.itemStruct) : [];

    if (!extracted.videoUrl && tiktokFormats.length === 0) {
      throw new Error(`No video URL found in rendered page. Page text: ${extracted.bodyText || ''}`);
    }

    const headers = isTikTok
      ? (candidateItem) => buildTikTokHeaders(extracted.href || args.url, extracted.cookies, candidateItem.url)
      : {
          'User-Agent': IPHONE_UA,
          Referer: 'https://www.douyin.com/',
        };
    const candidates = tiktokFormats.length > 0
      ? tiktokFormats
      : [{ url: extracted.videoUrl, formatId: 'rendered-video', source: 'video-element' }];
    let selectedCandidate = args.dryRun
      ? await pickReachableCandidate(candidates, headers, args.requestTimeout)
      : candidates[0];
    if (!selectedCandidate) {
      throw new Error('No downloadable video candidate was found.');
    }
    let downloadUrl = selectedCandidate.url;
    let downloadCandidates = candidates;
    let watermarkMode = 'original';
    const candidate = noWatermarkCandidate(downloadUrl);
    if (!isTikTok && args.preferNoWatermark && candidate) {
      if (await probeUrl(candidate, headers, args.requestTimeout)) {
        selectedCandidate = {
          ...selectedCandidate,
          url: candidate,
          formatId: 'play-no-watermark-candidate',
          source: 'douyin-play-rewrite',
        };
        downloadCandidates = [selectedCandidate, ...candidates];
        downloadUrl = candidate;
        watermarkMode = 'play-no-watermark-candidate';
      } else {
        watermarkMode = 'original-playwm-fallback';
      }
    }

    let filename = sanitizeFilename(args.filename || extracted.title || basename(new URL(args.url).pathname));
    if (!filename.toLowerCase().endsWith('.mp4')) filename += '.mp4';
    const downloadedFile = join(outputDir, filename);
    let candidateErrors = [];

    if (!args.dryRun) {
      const downloadResult = await downloadFirstAvailable(downloadCandidates, downloadedFile, headers, args.requestTimeout);
      selectedCandidate = downloadResult.candidate;
      candidateErrors = downloadResult.errors;
      downloadUrl = selectedCandidate.url;
    }

    Object.assign(result, {
      status: args.dryRun ? 'dry-run' : 'success',
      platform,
      title: extracted.title,
      resolved_page_url: extracted.href,
      original_video_url: extracted.videoUrl,
      download_url: downloadUrl,
      format_id: selectedCandidate.formatId,
      format_source: selectedCandidate.source,
      format_width: selectedCandidate.width,
      format_height: selectedCandidate.height,
      available_formats: downloadCandidates.map((item) => ({
        format_id: item.formatId,
        source: item.source,
        width: item.width,
        height: item.height,
        vcodec: item.vcodec,
        watermarked: item.watermarked,
      })),
      candidate_errors: candidateErrors,
      watermark_mode: watermarkMode,
      downloaded_file: args.dryRun ? null : downloadedFile,
      finished_at: new Date().toISOString(),
    });
  } catch (error) {
    Object.assign(result, {
      status: 'failed',
      error: error instanceof Error ? error.message : String(error),
      finished_at: new Date().toISOString(),
    });
  }

  writeFileSync(manifestPath, `${JSON.stringify(result, null, 2)}\n`);
  result.manifest = manifestPath;

  if (args.agentOutput) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`status: ${result.status}`);
    console.log(`manifest: ${manifestPath}`);
    if (result.downloaded_file) console.log(`downloaded_file: ${result.downloaded_file}`);
    if (result.error) console.error(`error: ${result.error}`);
  }

  return ['success', 'dry-run'].includes(result.status) ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((error) => {
  console.error(error);
  process.exit(1);
});
