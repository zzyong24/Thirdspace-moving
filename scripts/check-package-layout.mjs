import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const resources = path.join(root, 'release', 'win-unpacked', 'resources');
const required = [
  'opencode-bin/opencode.exe',
  'node-bin/node.exe',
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
