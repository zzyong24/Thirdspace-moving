import http from 'node:http';
import path from 'node:path';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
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
  executablePath: path.join(root, 'node_modules/electron/dist/electron.exe'),
  args: ['.'],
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
  await app.close();
  await new Promise((resolve) => server.close(resolve));
}
