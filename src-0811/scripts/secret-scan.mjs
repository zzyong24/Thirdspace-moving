import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] || ".release-app");
const textExtensions = new Set([".cjs", ".mjs", ".js", ".json", ".html", ".css", ".md", ".txt", ".yml", ".yaml", ".pem"]);
const findings = [];

function scan(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      findings.push(`${path.relative(root, file)}: symbolic link is forbidden in release stage`);
      continue;
    }
    if (entry.isDirectory()) {
      scan(file);
      continue;
    }
    if (!textExtensions.has(path.extname(entry.name).toLowerCase())) continue;
    const value = fs.readFileSync(file, "utf8");
    const relative = path.relative(root, file);
    if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(value)) findings.push(`${relative}: private key material`);
    if (/\bsk-[A-Za-z0-9_-]{32,}\b/.test(value)) findings.push(`${relative}: API key-like literal`);
    if (/\b(?:Bearer|token)[=: ]+[A-Za-z0-9_-]{40,}\b/i.test(value)) findings.push(`${relative}: bearer token-like literal`);
  }
}

if (!fs.statSync(root).isDirectory()) throw new Error(`secret scan root does not exist: ${root}`);
scan(root);
if (findings.length) throw new Error(`release secret scan failed:\n${findings.join("\n")}`);
console.log(`release secret scan passed: ${root}`);
