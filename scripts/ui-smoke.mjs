import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { _electron as electron } from 'playwright-core';

const require = createRequire(import.meta.url);
// 平台自适应的 electron 二进制路径(mac: Electron.app/.../Electron, win: electron.exe, linux: electron)
const electronBinary = require('electron');

const root = path.resolve(import.meta.dirname, '..');
const artifacts = path.join(root, 'artifacts');
fs.mkdirSync(artifacts, { recursive: true });

const errors = [];
const testProfile = path.join(artifacts, `ui-profile-${process.pid}`);
fs.mkdirSync(testProfile, { recursive: true });
const packagedExecutable = process.env.PACKAGED_EXE
  ? path.resolve(root, process.env.PACKAGED_EXE)
  : null;
const app = await electron.launch({
  executablePath: packagedExecutable ?? electronBinary,
  args: packagedExecutable
    ? [`--user-data-dir=${testProfile}`]
    : ['.', `--user-data-dir=${testProfile}`],
  cwd: root,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    ELECTRON_ENABLE_LOGGING: '1'
  }
});

try {
  const window = await app.firstWindow({ timeout: 30_000 });
  window.on('pageerror', (error) => errors.push(`pageerror: ${error.stack || error.message}`));
  window.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await window.waitForLoadState('domcontentloaded');
  await window.waitForTimeout(3_000);
  const title = await window.title();
  const rootChildren = await window.locator('#root').evaluate((element) => element.childElementCount);
  const bodyText = (await window.locator('body').innerText()).slice(0, 5_000);
  await window.screenshot({ path: path.join(artifacts, 'ui-home.png'), fullPage: true });
  const activationRequired = /激活无限画布|激活梵子梦工厂/.test(bodyText);

  if (!/无限画布/.test(title)) errors.push(`Unexpected title: ${title}`);
  if (rootChildren < 1) errors.push('Renderer root is empty');
  if (/启动失败/.test(bodyText)) errors.push(`Startup failure text found: ${bodyText.slice(0, 500)}`);
  if (activationRequired) errors.push('Local development mode unexpectedly opened the activation screen');
  if (/💳 充值/.test(bodyText)) errors.push('Legacy recharge entry is still visible in local mode');

  const projectName = `smoke-${Date.now()}`;
  const unauthorizedRoot = path.join(artifacts, 'unauthorized-project');
  const lifecycle = await window.evaluate(async ({ projectName, unauthorizedRoot }) => {
    const bridge = window.fanzi;
    const created = await bridge.project.createInDefaultRoot(projectName);
    const projectRoot = created.rootPath;
    const firstCanvasId = created?.meta?.canvases?.[0]?.id;
    if (!firstCanvasId) throw new Error('Project creation returned no initial canvas');
    const canvasData = {
      nodes: [{ id: 'smoke-node', type: 'input', position: { x: 10, y: 20 }, data: { text: 'round-trip' } }],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    };
    await bridge.project.saveCanvas(projectRoot, firstCanvasId, canvasData);
    const loadedCanvas = await bridge.project.loadCanvas(projectRoot, firstCanvasId);
    const second = await bridge.project.createCanvas(projectRoot, '画布 2');
    const loadedProject = await bridge.project.load(projectRoot);
    let traversalRejected = false;
    try {
      await bridge.project.saveCanvas(projectRoot, '../escape', { nodes: [], edges: [] });
    } catch {
      traversalRejected = true;
    }
    let unauthorizedProjectRejected = false;
    try {
      await bridge.project.create(unauthorizedRoot, 'unauthorized');
    } catch {
      unauthorizedProjectRejected = true;
    }
    let unauthorizedCanvasRejected = false;
    try {
      await bridge.project.saveCanvas(unauthorizedRoot, 'canvas_safe', { nodes: [], edges: [] });
    } catch {
      unauthorizedCanvasRejected = true;
    }
    await bridge.app.writeGlobalSettings({
      defaultProviderId: 'custom-openai',
      providers: { 'custom-openai': { baseUrl: 'http://127.0.0.1:8000/v1', apiKey: 'smoke-api-key' } },
      license: { code: 'local-development', creditToken: 'local-token' },
    });
    const settings = await bridge.app.readGlobalSettings();
    return {
      firstCanvasId,
      loadedNodeText: loadedCanvas?.nodes?.[0]?.data?.text,
      canvasCount: loadedProject?.meta?.canvases?.length,
      secondCanvasId: second?.canvas?.id,
      settingsApiKey: settings?.providers?.['custom-openai']?.apiKey,
      settingsLicenseCode: settings?.license?.code,
      userDataDir: await bridge.app.getUserDataDir(),
      traversalRejected,
      unauthorizedProjectRejected,
      unauthorizedCanvasRejected,
    };
  }, { projectName, unauthorizedRoot });
  if (lifecycle.loadedNodeText !== 'round-trip') errors.push('Canvas save/load round trip failed');
  if (lifecycle.canvasCount !== 2 || !lifecycle.secondCanvasId) errors.push('Project canvas creation failed');
  if (lifecycle.settingsApiKey !== 'smoke-api-key') errors.push('Provider settings round trip failed');
  if (lifecycle.settingsLicenseCode !== 'local-development') errors.push('Transparent settings round trip failed');
  if (!lifecycle.traversalRejected) errors.push('Canvas path traversal was not rejected');
  if (!lifecycle.unauthorizedProjectRejected) errors.push('Arbitrary project root was not rejected');
  if (!lifecycle.unauthorizedCanvasRejected) errors.push('Canvas write to an unauthorized root was not rejected');
  const settingsOnDisk = fs.readFileSync(path.join(lifecycle.userDataDir, 'settings.json'), 'utf8');
  if (!settingsOnDisk.includes('smoke-api-key') || !settingsOnDisk.includes('local-development')) {
    errors.push('Settings are not stored as transparent local JSON');
  }
  if (settingsOnDisk.includes('enc1:')) errors.push('Legacy settings encryption is still active');

  const settingsCandidates = [
    window.getByText('设置', { exact: true }),
    window.locator('[title="设置"], [aria-label="设置"], [data-testid="settings"]'),
    window.getByRole('button', { name: /设置|配置/ }),
    window.locator('[title*="设置"], [aria-label*="设置"], [data-testid*="settings"]')
  ];
  let settingsOpened = false;
  if (!activationRequired) {
    for (const candidate of settingsCandidates) {
      const count = await candidate.count();
      for (let index = 0; index < count; index += 1) {
        const control = candidate.nth(index);
        if (await control.isVisible()) {
          await control.click();
          settingsOpened = true;
          break;
        }
      }
      if (settingsOpened) break;
    }
  }

  if (settingsOpened) {
    await window.waitForTimeout(500);
    await window.screenshot({ path: path.join(artifacts, 'ui-settings.png'), fullPage: true });
    const settingsText = await window.locator('body').innerText();
    if (!/自有 API|配置自有 API/.test(settingsText)) {
      errors.push('Settings opened but provider configuration text was not found');
    }
    if (!/API 地址/.test(settingsText)) errors.push('Settings does not expose the API base URL field');
    if (/会员激活/.test(settingsText)) errors.push('Legacy membership tab is still visible in local mode');
  } else if (!activationRequired) {
    errors.push('Could not locate a settings/configuration control');
  }

  const report = {
    title,
    rootChildren,
    activationRequired,
    settingsOpened,
    lifecycle,
    bodyTextSample: bodyText.slice(0, 1_000),
    errors
  };
  fs.writeFileSync(path.join(artifacts, 'ui-smoke.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify(report, null, 2));
  if (errors.length) process.exitCode = 1;
} finally {
  // mac 上 window-all-closed 默认保活(!== 'darwin' 守卫), app.close() 会挂起 —— 超时后强杀
  await Promise.race([
    app.close().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  try { app.process()?.kill('SIGKILL'); } catch { /* 已退出 */ }
}
