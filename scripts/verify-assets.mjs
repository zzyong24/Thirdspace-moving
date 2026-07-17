import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const missing = [];
const checked = new Set();

function verify(owner, reference) {
  if (!reference || /^(?:https?:|data:|blob:|fanzi-|#)/i.test(reference)) return;
  const clean = reference.split(/[?#]/, 1)[0];
  if (!clean || clean.includes('${')) return;
  const target = clean.startsWith('/')
    ? path.join(dist, clean.slice(1))
    : path.resolve(path.dirname(owner), clean);
  const key = `${path.relative(root, owner)} -> ${path.relative(root, target)}`;
  if (checked.has(key)) return;
  checked.add(key);
  if (!fs.existsSync(target)) missing.push(key);
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(absolute);
    else if (/\.(?:html|css|js|json|gltf)$/i.test(entry.name)) {
      const text = fs.readFileSync(absolute, 'utf8');
      const patterns = [];
      if (/\.html$/i.test(entry.name)) {
        patterns.push(/(?:src|href)=["']([^"']+)["']/g);
      }
      if (/\.css$/i.test(entry.name)) {
        patterns.push(/url\(["']?([^"')]+)["']?\)/g);
      }
      if (/\.js$/i.test(entry.name)) {
        patterns.push(/import\s*\(\s*["'](\.\.?\/[^"']+)["']\s*\)/g);
        patterns.push(/from\s*["'](\.\.?\/[^"']+)["']/g);
        patterns.push(
          /new URL\(\s*["']([^"']+\.(?:js|css|png|jpe?g|webp|svg|glb|gltf|bin|hdr|json))["']\s*,\s*import\.meta\.url\s*\)/gi
        );
      }
      for (const pattern of patterns) {
        for (const match of text.matchAll(pattern)) verify(absolute, match[1]);
      }
    }
  }
}

walk(dist);
console.log(`Checked local asset references: ${checked.size}`);
if (missing.length) {
  console.error(`Missing local references: ${missing.length}`);
  console.error(missing.slice(0, 200).join('\n'));
  process.exitCode = 1;
}
