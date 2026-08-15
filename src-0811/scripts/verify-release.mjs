import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stageDir = path.join(appDir, ".release-app");
const packageJson = JSON.parse(fs.readFileSync(path.join(stageDir, "package.json"), "utf8"));
const policy = JSON.parse(fs.readFileSync(path.join(stageDir, "release-protection-policy.json"), "utf8"));
if (packageJson.version !== "1.0.0" || policy.version !== "1.0.0") throw new Error("staged release version mismatch");
if (!policy.protections.asar || !policy.protections.rendererObfuscated || policy.protections.protectedFiles.length < 8) {
  throw new Error("release protection policy is incomplete");
}
if (policy.protections.osCredentialEncryption !== false
  || policy.protections.deviceBoundLicenseEncryption !== "AES-256-GCM+scrypt"
  || policy.protections.managedCredentialPersistence !== "memory-only") {
  throw new Error("keychainless credential policy is incomplete");
}
const mainSource = fs.readFileSync(path.join(stageDir, "electron", "main.cjs"), "utf8");
if (/\bsafeStorage\b/.test(mainSource)) throw new Error("release still imports Electron safeStorage");
const updateSource = fs.readFileSync(path.join(stageDir, "electron", "update-service.cjs"), "utf8");
for (const forbidden of ["fanziai.com/xiaofan-updates", "XiaofanDreamFactory-Setup", "XIAOFAN_UPDATE_FEED_URL"]) {
  if (updateSource.includes(forbidden)) throw new Error(`upstream update authority remains: ${forbidden}`);
}
const customerTextExtensions = new Set([".cjs", ".js", ".json", ".md", ".mjs", ".html", ".txt"]);
const forbiddenLegacyBrands = ["小梵梦工厂", "小梵", "梦工厂"];
function verifyNoLegacyBrand(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      verifyNoLegacyBrand(absolute);
      continue;
    }
    if (!customerTextExtensions.has(path.extname(entry.name))) continue;
    const text = fs.readFileSync(absolute, "utf8");
    const matched = forbiddenLegacyBrands.find((brand) => text.includes(brand));
    if (matched) throw new Error(`legacy customer brand remains in ${path.relative(stageDir, absolute)}: ${matched}`);
  }
}
verifyNoLegacyBrand(stageDir);
for (const required of ["electron/main.cjs", "electron/preload.cjs", "electron/local-secret-box.cjs", "dist/index.html", "build-assets/icon.png", "build-assets/update-public-key.pem"]) {
  if (!fs.existsSync(path.join(stageDir, required))) throw new Error(`release file missing: ${required}`);
}
console.log(`release stage verified: v${packageJson.version}`);
