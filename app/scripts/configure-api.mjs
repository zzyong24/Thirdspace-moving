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

const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const userData = path.join(appData, 'infinite-canvas-workbench');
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
