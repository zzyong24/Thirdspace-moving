import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const roots = ['dist-electron', 'src-recovered/electron', 'src-recovered/renderer'];

function collect(dir, output = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(absolute, output);
    else if (/\.(?:js|cjs|mjs)$/.test(entry.name)) output.push(absolute);
  }
  return output;
}

const files = roots.flatMap((relative) => collect(path.join(root, relative)));
const failures = [];
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], {
    cwd: root,
    encoding: 'utf8'
  });
  if (result.status !== 0) {
    failures.push({ file: path.relative(root, file), error: result.stderr.trim() });
  }
}

console.log(`Checked JavaScript syntax: ${files.length} files`);
if (failures.length) {
  console.error(JSON.stringify(failures, null, 2));
  process.exitCode = 1;
}
