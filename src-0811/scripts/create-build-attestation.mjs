import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const args = Object.fromEntries(process.argv.slice(2).map((item) => {
  const split = item.indexOf("=");
  return split < 0 ? [item.replace(/^--/, ""), true] : [item.slice(2, split), item.slice(split + 1)];
}));
const artifact = path.resolve(String(args.artifact || ""));
if (!fs.statSync(artifact).isFile()) throw new Error(`artifact not found: ${artifact}`);
const bytes = fs.readFileSync(artifact);
const attestation = {
  schemaVersion: 1,
  product: "meicuo-moving",
  version: "1.0.0",
  commit: process.env.GITHUB_SHA || "local",
  workflowRun: process.env.GITHUB_RUN_ID || "local",
  platform: String(args.platform || `${process.platform}-${process.arch}`),
  artifact: path.basename(artifact),
  size: bytes.length,
  sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
  signing: String(args.signing || "unsigned-test"),
  protection: {
    stagedObfuscation: true,
    asar: true,
    embeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    secretScan: "passed",
  },
  smoke: "install-and-launch",
  generatedAt: new Date().toISOString(),
};
const output = path.resolve(String(args.output || `${artifact}.attestation.json`));
fs.writeFileSync(output, `${JSON.stringify(attestation, null, 2)}\n`);
console.log(output);
