const fs = require("node:fs");
const path = require("node:path");

const CANONICAL_LICENSE_DIR = "XiaofanDreamFactory";
const LICENSE_FILE = "license.json";
const LEGACY_APP_DIRS = Object.freeze([
  "shotfun-rebuild",
  "\u5c0f\u68b5\u68a6\u5de5\u5382", // legacy migration key; never presented to customers
  "xiaofan-dream-factory",
  "fanzi-dreamfactory",
]);

function readJsonObject(filePath) {
  try {
    const value = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function atomicCopyJson(targetPath, value) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tempPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tempPath, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tempPath, targetPath);
  try { fs.chmodSync(targetPath, 0o600); } catch {}
}

function uniquePaths(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const resolved = path.resolve(value);
    const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(resolved);
  }
  return result;
}

// The license lives outside Electron's name-derived userData directory. Package name,
// product name and executable branding can then change without losing activation.
// Only known Dream Factory directories are considered; other Xiaofan products remain
// isolated and are never imported here.
function prepareLicenseStorage({ appDataDir, currentUserDataDir }) {
  if (!appDataDir) throw new Error("appDataDir is required");
  const canonicalPath = path.join(appDataDir, CANONICAL_LICENSE_DIR, LICENSE_FILE);
  const canonicalState = readJsonObject(canonicalPath);

  // A valid canonical object is authoritative, including an intentionally cleared
  // state without sealedCode/legacy encryptedCode. Never resurrect a cleared card.
  if (canonicalState) {
    return { statePath: canonicalPath, mirrorPath: path.join(currentUserDataDir, LICENSE_FILE), migratedFrom: "" };
  }

  const backupPath = `${canonicalPath}.bak`;
  const backupState = readJsonObject(backupPath);
  if (backupState) {
    atomicCopyJson(canonicalPath, backupState);
    return { statePath: canonicalPath, mirrorPath: path.join(currentUserDataDir, LICENSE_FILE), migratedFrom: backupPath };
  }

  const candidates = uniquePaths([
    path.join(currentUserDataDir, LICENSE_FILE),
    ...LEGACY_APP_DIRS.map((name) => path.join(appDataDir, name, LICENSE_FILE)),
  ]);
  for (const candidatePath of candidates) {
    const state = readJsonObject(candidatePath);
    if (!state || (!state.sealedCode && !state.encryptedCode)) continue;
    atomicCopyJson(canonicalPath, state);
    return { statePath: canonicalPath, mirrorPath: path.join(currentUserDataDir, LICENSE_FILE), migratedFrom: candidatePath };
  }

  fs.mkdirSync(path.dirname(canonicalPath), { recursive: true });
  return { statePath: canonicalPath, mirrorPath: path.join(currentUserDataDir, LICENSE_FILE), migratedFrom: "" };
}

module.exports = {
  CANONICAL_LICENSE_DIR,
  LEGACY_APP_DIRS,
  LICENSE_FILE,
  prepareLicenseStorage,
  readJsonObject,
};
