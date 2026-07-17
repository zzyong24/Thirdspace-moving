import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { _electron as electron } from 'playwright-core';

const require = createRequire(import.meta.url);
// 平台自适应的 electron 二进制(mac/win/linux 通用)
const electronBinary = require('electron');

const root = path.resolve(import.meta.dirname, '..');
// 独立 user-data-dir: 避免与真 app / 其它跑次抢单实例锁(SingletonLock)导致秒退
const testProfile = path.join(root, 'artifacts', `api-proxy-profile-${process.pid}`);
fs.mkdirSync(testProfile, { recursive: true });
const requests = [];
const server = http.createServer((req, res) => {
  requests.push({ method: req.method, url: req.url, authorization: req.headers.authorization });
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ object: 'list', data: [{ id: 'mock-chat-model' }] }));
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(8000, '127.0.0.1', resolve);
});

const app = await electron.launch({
  executablePath: electronBinary,
  args: ['.', `--user-data-dir=${testProfile}`],
  cwd: root,
  env: { ...process.env, NODE_ENV: 'production' }
});

try {
  const window = await app.firstWindow({ timeout: 30_000 });
  await window.waitForLoadState('domcontentloaded');
  await window.waitForTimeout(1_500);
  const response = await window.evaluate(async () => {
    return window.fanzi.http.request({
      method: 'GET',
      url: 'http://127.0.0.1:8000/v1/models',
      headers: { Authorization: 'Bearer integration-test' },
      timeoutMs: 10_000
    });
  });
  if (!response.ok || response.status !== 200) {
    throw new Error(`Local provider proxy failed: ${JSON.stringify(response)}`);
  }
  if (!requests.some((request) => request.url === '/v1/models')) {
    throw new Error(`Mock server did not receive /v1/models: ${JSON.stringify(requests)}`);
  }
  console.log('Local provider proxy integration passed: renderer -> IPC -> SSRF allowlist -> 127.0.0.1:8000');
} finally {
  // mac 上 electron 窗口关不退, app.close() 会挂起 —— 超时后强杀
  await Promise.race([
    app.close().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  try { app.process()?.kill('SIGKILL'); } catch { /* 已退出 */ }
  await new Promise((resolve) => server.close(resolve));
}
