import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const required = [
  'dist/index.html',
  'dist/assets/index-CPAyzhTn.js',
  'dist-electron/main.js',
  'dist-electron/preload.cjs',
  'dist-electron/settings-store.js',
  'dist-electron/project-paths.js',
  // ffmpeg-static 按平台导出不同二进制名：Windows 为 ffmpeg.exe，mac/linux 为 ffmpeg（无扩展名）。
  process.platform === 'win32'
    ? 'node_modules/ffmpeg-static/ffmpeg.exe'
    : 'node_modules/ffmpeg-static/ffmpeg',
  'opencode-engine/mcp/server.mjs'
];

let failed = false;
for (const relative of required) {
  const absolute = path.join(root, relative);
  const ok = fs.existsSync(absolute);
  console.log(`${ok ? 'OK' : 'MISSING'} ${relative}`);
  failed ||= !ok;
}

const bundle = fs.readFileSync(path.join(root, 'dist/assets/index-CPAyzhTn.js'), 'utf8');
const requiredBundleMarkers = [
  'baseUrl:r.baseUrl??VD',
  'await HWe([i.baseUrl,i.assetUploadUrl,i.imageTo3dUrl,i.inpaintUrl])',
  'await HWe([me.baseUrl,me.assetUploadUrl,me.imageTo3dUrl,me.inpaintUrl])',
  'label:"API 地址"',
  'if(!1&&!Ge)return s.jsx(rat,{onActivated:',
  'vNe=[{key:"relay",label:"自有 API"}',
  '支持接入你自己的 OpenAI-Compatible API'
];
for (const marker of requiredBundleMarkers) {
  const ok = bundle.includes(marker);
  console.log(`${ok ? 'OK' : 'MISSING'} renderer patch: ${marker}`);
  failed ||= !ok;
}
const forbiddenBundleMarkers = [
  '{key:"membership",label:"会员激活"}',
  'fanzi:settings:tab:membership',
  'children:"💳 充值"',
  'fanzi:home:recharge'
];
for (const marker of forbiddenBundleMarkers) {
  const ok = !bundle.includes(marker);
  console.log(`${ok ? 'OK' : 'FOUND'} removed renderer coupling: ${marker}`);
  failed ||= !ok;
}

const opencodeProcess = fs.readFileSync(path.join(root, 'dist-electron/opencode-process.js'), 'utf8');
const desktopMain = fs.readFileSync(path.join(root, 'dist-electron/main.js'), 'utf8');
const opencodeConfig = fs.readFileSync(path.join(root, 'opencode-engine/opencode.json'), 'utf8');
const mcpServer = fs.readFileSync(path.join(root, 'opencode-engine/mcp/server.mjs'), 'utf8');
const independenceMarkers = [
  [desktopMain, 'prepareSettingsForWrite(src)', 'Transparent local settings write'],
  [desktopMain, 'return safeCanvasPath(rootPath, canvasId)', 'Confined canvas file path'],
  [desktopMain, '工程目录未获授权', 'Authorized project root enforcement'],
  [opencodeProcess, "path.join(appData, 'infinite-canvas-workbench', 'settings.json')", 'OpenCode settings path'],
  [opencodeProcess, "path.join(app.getPath('userData'), 'settings.json')", 'OpenCode actual userData settings path'],
  [opencodeProcess, "path.resolve(MODULE_DIR, '..', 'opencode-bin', OPENCODE_EXE)", 'OpenCode workspace-relative development binary (跨平台)'],
  [opencodeProcess, "providers?.['custom-openai']", 'OpenCode custom provider'],
  [opencodeProcess, 'env.INFINITE_CANVAS_API_BASE_URL', 'OpenCode provider base URL injection'],
  [opencodeConfig, '"baseURL": "{env:INFINITE_CANVAS_API_BASE_URL}"', 'OpenCode dynamic text base URL'],
  [opencodeConfig, '"custom-openai": {', 'OpenCode provider ID matches renderer'],
  [mcpServer, 'const API_BASE_URL = resolveApiBaseUrl()', 'MCP dynamic media base URL'],
  [mcpServer, "API_BASE_URL.protocol === 'http:' ? http : https", 'MCP HTTP and HTTPS support'],
];
for (const [source, marker, label] of independenceMarkers) {
  const ok = source.includes(marker);
  console.log(`${ok ? 'OK' : 'MISSING'} ${label}`);
  failed ||= !ok;
}
if (desktopMain.includes('writeJsonAtomic(p, encrypted)')) {
  console.log('FOUND legacy encrypted settings write');
  failed = true;
} else {
  console.log('OK legacy encrypted settings write removed');
}
if (failed) process.exitCode = 1;
