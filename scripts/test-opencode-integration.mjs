import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { _electron as electron } from 'playwright-core';

const require = createRequire(import.meta.url);
// 平台自适应的 electron 二进制(mac/win/linux 通用)
const electronBinary = require('electron');

const root = path.resolve(import.meta.dirname, '..');

// opencode 引擎需自包含二进制(win: opencode.exe ~155MB; mac/linux: opencode)。仓库不带二进制,
// 须打包前手动 provision(见 opencode-bin/README.txt)。本平台无可用二进制 → 优雅跳过,
// 不因缺二进制而挂起/失败(mac opencode 通路见 BACKLOG C-014)。
const opencodeBin = process.env.FANZI_OPENCODE_BIN || process.env.OPENCODE_BIN
  || path.join(root, 'opencode-bin', process.platform === 'win32' ? 'opencode.exe' : 'opencode');
if (!fs.existsSync(opencodeBin)) {
  console.log(`SKIP opencode-integration: 未发现本平台 opencode 二进制(${opencodeBin}); 见 opencode-bin/README.txt / BACKLOG C-014。`);
  process.exit(0);
}

const artifacts = path.join(root, 'artifacts');
const profile = path.join(artifacts, `opencode-profile-${process.pid}`);
fs.mkdirSync(profile, { recursive: true });
const packagedExecutable = process.env.PACKAGED_EXE
  ? path.resolve(root, process.env.PACKAGED_EXE)
  : null;

const app = await electron.launch({
  executablePath: packagedExecutable ?? electronBinary,
  args: packagedExecutable ? [`--user-data-dir=${profile}`] : ['.', `--user-data-dir=${profile}`],
  cwd: root,
  env: { ...process.env, NODE_ENV: 'production' },
  timeout: 30_000,
});

try {
  const window = await app.firstWindow({ timeout: 30_000 });
  await window.waitForLoadState('domcontentloaded');
  const result = await window.evaluate(async () => {
    await window.fanzi.app.writeGlobalSettings({
      defaultProviderId: 'custom-openai',
      providers: {
        'custom-openai': {
          baseUrl: 'http://127.0.0.1:8000/v1',
          apiKey: 'opencode-integration-key',
        },
      },
    });
    const connection = await window.fanzi.opencode.ensureServe({});
    const auth = btoa(`opencode:${connection.password}`);
    const response = await fetch(`${connection.url}/config`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    const config = await response.json();
    await window.fanzi.opencode.stopServe();
    const provider = config?.provider?.['custom-openai'];
    return {
      status: response.status,
      hasProvider: Boolean(provider),
      baseUrl: provider?.options?.baseURL,
      hasApiKey: typeof provider?.options?.apiKey === 'string' && provider.options.apiKey.length > 0,
    };
  });
  if (result.status !== 200) throw new Error(`OpenCode /config returned ${result.status}`);
  if (!result.hasProvider) throw new Error('OpenCode did not load custom-openai provider');
  if (result.baseUrl !== 'http://127.0.0.1:8000/v1') throw new Error(`Wrong OpenCode base URL: ${result.baseUrl}`);
  if (!result.hasApiKey) throw new Error('OpenCode did not receive the configured API key');
  console.log(`OpenCode integration passed: spawned serve, authenticated /config, provider=${result.baseUrl}`);
} finally {
  // mac 上 electron 窗口关不退, app.close() 会挂起 —— 超时后强杀
  await Promise.race([
    app.close().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  try { app.process()?.kill('SIGKILL'); } catch { /* 已退出 */ }
}
