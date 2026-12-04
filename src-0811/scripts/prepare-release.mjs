import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const JavaScriptObfuscator = require("javascript-obfuscator");
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stageDir = path.join(appDir, ".release-app");
const packageJson = JSON.parse(fs.readFileSync(path.join(appDir, "package.json"), "utf8"));
if (packageJson.version !== "1.0.0") throw new Error(`发布版本必须统一为 1.0.0，当前为 ${packageJson.version}`);

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
for (const entry of ["electron", "engine", "skills", "dist", "build-assets"]) {
  fs.cpSync(path.join(appDir, entry), path.join(stageDir, entry), { recursive: true, dereference: true });
}
for (const entry of ["product-identity.json", "project-skill-rules.json"]) {
  fs.copyFileSync(path.join(appDir, entry), path.join(stageDir, entry));
}
const runtimePackage = {
  name: packageJson.name,
  productName: packageJson.productName,
  version: packageJson.version,
  private: true,
  type: packageJson.type,
  main: packageJson.main,
};
fs.writeFileSync(path.join(stageDir, "package.json"), `${JSON.stringify(runtimePackage, null, 2)}\n`);

const protectedFiles = [
  "electron/license-service.cjs",
  "electron/local-secret-box.cjs",
  "electron/entitlement-bootstrap.cjs",
  "electron/managed-credential-store.cjs",
  "electron/responses-chat-bridge.cjs",
  "electron/update-service.cjs",
  "electron/qwen-asr-broker.cjs",
  "engine/lib/model-access.mjs",
  "engine/lib/omnihi-video.mjs",
  "engine/lib/run-ledger.mjs",
  "engine/lib/task-registry.mjs",
];
const sourceHashes = {};
for (const relative of protectedFiles) {
  const file = path.join(stageDir, relative);
  const source = fs.readFileSync(file, "utf8");
  sourceHashes[relative] = crypto.createHash("sha256").update(source).digest("hex");
  const shebang = source.startsWith("#!") ? `${source.slice(0, source.indexOf("\n"))}\n` : "";
  const body = shebang ? source.slice(source.indexOf("\n") + 1) : source;
  const result = JavaScriptObfuscator.obfuscate(body, {
    compact: true,
    identifierNamesGenerator: "hexadecimal",
    renameGlobals: false,
    stringArray: true,
    stringArrayEncoding: ["base64"],
    stringArrayThreshold: 0.65,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    selfDefending: false,
    transformObjectKeys: false,
  }).getObfuscatedCode();
  fs.writeFileSync(file, shebang + result);
}

const renderer = fs.readdirSync(path.join(stageDir, "dist", "assets")).find((name) => /^index-.*\.js$/.test(name));
if (renderer) {
  const file = path.join(stageDir, "dist", "assets", renderer);
  const source = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, JavaScriptObfuscator.obfuscate(source, {
    compact: true,
    identifierNamesGenerator: "hexadecimal",
    renameGlobals: false,
    stringArray: true,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayThreshold: 0.5,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    selfDefending: false,
  }).getObfuscatedCode());
}

const policy = {
  schemaVersion: 1,
  product: "meicuo-moving",
  version: packageJson.version,
  generatedAt: new Date().toISOString(),
  protections: {
    asar: true,
    embeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    osCredentialEncryption: false,
    deviceBoundLicenseEncryption: "AES-256-GCM+scrypt",
    managedCredentialPersistence: "memory-only",
    rendererObfuscated: Boolean(renderer),
    protectedFiles,
  },
  sourceHashes,
};
fs.writeFileSync(path.join(stageDir, "release-protection-policy.json"), `${JSON.stringify(policy, null, 2)}\n`);
console.log(`release stage ready: ${protectedFiles.length} protected modules, renderer=${Boolean(renderer)}`);
