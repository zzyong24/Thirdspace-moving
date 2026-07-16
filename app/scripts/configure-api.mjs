import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const args = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  args.set(process.argv[index], process.argv[index + 1]);
}

const baseUrl = args.get('--base-url')?.trim();
const apiKey = args.get('--api-key')?.trim() ?? '';
if (!baseUrl || !/^https?:\/\//i.test(baseUrl)) {
  console.error('Usage: npm run configure:api -- --base-url https://host/v1 [--api-key sk-...]');
  process.exit(1);
}

// 跨平台还原 Electron app.getPath('userData') 的落点（本脚本在 Electron 外运行，需手算与 App 一致的目录）：
//   win32  → %APPDATA%/<appName>
//   darwin → ~/Library/Application Support/<appName>
//   linux  → $XDG_CONFIG_HOME|~/.config/<appName>
function electronUserData(appName) {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, appName);
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', appName);
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), appName);
}
const userData = electronUserData('infinite-canvas-workbench');
const settingsPath = path.join(userData, 'settings.json');
fs.mkdirSync(userData, { recursive: true });

let settings = {};
try {
  settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
} catch {}

const providers = settings.providers && typeof settings.providers === 'object'
  ? { ...settings.providers }
  : {};
const previous = providers['custom-openai'] ?? {};
providers['custom-openai'] = {
  ...previous,
  baseUrl: baseUrl.replace(/\/$/, ''),
  apiKey: apiKey || previous.apiKey || '',
  timeoutSeconds: previous.timeoutSeconds ?? 240
};

fs.writeFileSync(settingsPath, JSON.stringify({ ...settings, providers }, null, 2), 'utf8');
console.log(`Saved provider configuration: ${settingsPath}`);
console.log(`Base URL: ${providers['custom-openai'].baseUrl}`);
console.log(`API Key: ${providers['custom-openai'].apiKey ? 'configured' : 'empty'}`);
