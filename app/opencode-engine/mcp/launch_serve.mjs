// Launches `opencode serve` headless, bound to 127.0.0.1, with password + XDG redirected to D:.
// Injects FANZIAI_API_KEY from settings.json into the child env WITHOUT printing it.
//
// SECURITY: the apiKey is read at runtime from the desktop app's settings.json
//           (or the FANZIAI_API_KEY env var) and is NEVER written to disk or logged.
// PORTABILITY: paths are derived relative to this file; override via env if needed:
//   OPENCODE_ENGINE_ROOT  - workdir (where opencode.json lives; default: this repo root, i.e. parent of mcp/)
//   OPENCODE_BIN          - path to the opencode binary (default: <root>/node_modules/.bin/opencode.cmd)
//   OPENCODE_HOST / PORT  - bind address (default 127.0.0.1:7777)
//   FANZI_CACHE_ROOT      - where XDG_* + TMP point (default: D:/fanzi-opencode-cache; MUST stay off C:)
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
// repo root = parent of mcp/ ; serve runs from here so opencode.json is picked up
const ROOT = process.env.OPENCODE_ENGINE_ROOT || resolve(HERE, '..');
// caches/products MUST live on D:, never C: -- XDG + TMP all redirected here
const CACHE_ROOT = process.env.FANZI_CACHE_ROOT || 'D:/fanzi-opencode-cache';

function loadKey() {
  if (process.env.FANZIAI_API_KEY) return process.env.FANZIAI_API_KEY;
  const p = join(process.env.APPDATA || '', 'fanzi-canvas', 'settings.json');
  const k = JSON.parse(readFileSync(p, 'utf8'))?.providers?.fanziai?.apiKey;
  if (!k) throw new Error('FanziAI apiKey not found in settings.json and FANZIAI_API_KEY unset');
  return k;
}
function loadPassword() {
  if (process.env.OPENCODE_SERVER_PASSWORD) return process.env.OPENCODE_SERVER_PASSWORD;
  // a per-run password file lives outside git (see .gitignore); fail loud if absent.
  return readFileSync(join(ROOT, 'serve_pw.txt'), 'utf8').trim();
}

for (const d of ['xdg-cache', 'xdg-data', 'xdg-config', 'tmp']) {
  mkdirSync(join(CACHE_ROOT, d), { recursive: true });
}

const env = {
  ...process.env,
  FANZIAI_API_KEY: loadKey(),
  OPENCODE_SERVER_PASSWORD: loadPassword(),
  XDG_CACHE_HOME: join(CACHE_ROOT, 'xdg-cache'),
  XDG_DATA_HOME: join(CACHE_ROOT, 'xdg-data'),
  XDG_CONFIG_HOME: join(CACHE_ROOT, 'xdg-config'),
  TMP: join(CACHE_ROOT, 'tmp'), TEMP: join(CACHE_ROOT, 'tmp'),
  // UTF-8 locale：Win zh-CN 上 skill 跑 py/bash 碰中文路径防 UnicodeDecodeError（C.UTF-8 不选 zh_CN 防回落）。
  LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8',
};

const host = process.env.OPENCODE_HOST || '127.0.0.1';
const port = process.env.OPENCODE_PORT || '7777';
const bin = process.env.OPENCODE_BIN || join(ROOT, 'node_modules', '.bin', 'opencode.cmd');
const child = spawn(bin, ['serve', '--hostname', host, '--port', port], {
  cwd: ROOT, env, stdio: ['ignore', 'inherit', 'inherit'], shell: true,
});
child.on('exit', (c) => { console.error('[launch] opencode serve exited code=' + c); process.exit(c || 0); });
console.error('[launch] spawned opencode serve on ' + host + ':' + port + ' (password set, key injected, not printed)');
