import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const releaseDir = path.join(root, 'release');
const isWin = process.platform === 'win32';
const exe = isWin ? '.exe' : ''; // 打包资源里的二进制按平台命名(win: .exe; mac/linux: 无后缀)

// 按平台定位 electron-builder 的 unpacked resources 目录:
//   win   → release/win-unpacked/resources
//   mac   → release/mac*/<productName>.app/Contents/Resources
//   linux → release/linux-unpacked/resources
function resolveResourcesDir() {
  if (isWin) return path.join(releaseDir, 'win-unpacked', 'resources');
  if (process.platform === 'linux') return path.join(releaseDir, 'linux-unpacked', 'resources');
  // darwin: 找 release/mac*/*.app/Contents/Resources
  if (!fs.existsSync(releaseDir)) return null;
  for (const entry of fs.readdirSync(releaseDir)) {
    if (!entry.startsWith('mac')) continue;
    const macDir = path.join(releaseDir, entry);
    if (!fs.statSync(macDir).isDirectory()) continue;
    for (const sub of fs.readdirSync(macDir)) {
      if (sub.endsWith('.app')) return path.join(macDir, sub, 'Contents', 'Resources');
    }
  }
  return path.join(releaseDir, 'mac', 'Contents', 'Resources'); // 兜底(不存在则下方跳过)
}

const resources = resolveResourcesDir();
// 尚未为本平台打包 → 跳过(本检查只在有打包产物时校验其布局, 不因"没打包"而失败)
if (!resources || !fs.existsSync(resources)) {
  console.log(`SKIP package-layout: 未发现 ${process.platform} 平台的打包产物(${resources ?? 'n/a'}); 打包后再校验。`);
  process.exit(0);
}

const required = [
  `opencode-bin/opencode${exe}`,
  `node-bin/node${exe}`,
  'opencode-engine/opencode.json',
  'opencode-engine/mcp/server.mjs',
  'blender/blender_scene_builder.py',
  'app.asar',
];
let failed = false;
for (const relative of required) {
  const absolute = path.join(resources, relative);
  const ok = fs.existsSync(absolute) && fs.statSync(absolute).size > 0;
  console.log(`${ok ? 'OK' : 'MISSING'} packaged resource: ${relative}`);
  failed ||= !ok;
}
if (failed) process.exitCode = 1;
