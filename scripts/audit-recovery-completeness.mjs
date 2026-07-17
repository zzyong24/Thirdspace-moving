import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const recoveryRoot = path.resolve(root, '..', '..', 'recovery-baseline');
const sourceBaseline = path.join(recoveryRoot, 'full-source');
const installerResources = path.join(recoveryRoot, 'full-installer', 'resources');

function filesBelow(directory) {
  const result = [];
  const visit = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile()) result.push(absolute);
    }
  };
  visit(directory);
  return result;
}

const scopes = [
  ['renderer', path.join(sourceBaseline, 'dist'), path.join(root, 'dist')],
  ['electron', path.join(sourceBaseline, 'dist-electron'), path.join(root, 'dist-electron')],
  ...['opencode-engine', 'opencode-bin', 'node-bin', 'blender'].map((name) => [
    name,
    path.join(installerResources, name),
    path.join(root, name),
  ]),
];

const report = { generatedAt: new Date().toISOString(), scopes: [], missing: [] };
for (const [name, baseline, recovered] of scopes) {
  if (!fs.existsSync(baseline)) throw new Error(`Baseline scope is missing: ${baseline}`);
  const baselineFiles = filesBelow(baseline);
  const missing = baselineFiles
    .map((file) => path.relative(baseline, file))
    .filter((relative) => !fs.existsSync(path.join(recovered, relative)));
  report.scopes.push({ name, baselineFiles: baselineFiles.length, missingFiles: missing.length });
  report.missing.push(...missing.map((relative) => `${name}/${relative.replaceAll('\\', '/')}`));
}

const output = path.join(root, 'artifacts', 'recovery-completeness.json');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(report, null, 2), 'utf8');
for (const scope of report.scopes) {
  console.log(`${scope.missingFiles === 0 ? 'OK' : 'MISSING'} ${scope.name}: ${scope.baselineFiles} baseline files, ${scope.missingFiles} missing`);
}
console.log(`Report: ${output}`);
if (report.missing.length) {
  console.error(report.missing.slice(0, 100).join('\n'));
  process.exitCode = 1;
}
