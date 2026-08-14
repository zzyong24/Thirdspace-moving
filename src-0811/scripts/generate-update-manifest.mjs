import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const releaseDir = path.resolve(process.argv[2] || path.join(appDir, "release-set"));
const version = JSON.parse(fs.readFileSync(path.join(appDir, "package.json"), "utf8")).version;
const tag = `v${version}`;
const files = fs.readdirSync(releaseDir);
const mac = files.find((name) => name.endsWith(".dmg"));
const win = files.find((name) => name.endsWith(".exe"));
if (!mac || !win) throw new Error("release set must contain one macOS DMG and one Windows EXE");

function artifact(name, kind) {
  const bytes = fs.readFileSync(path.join(releaseDir, name));
  return {
    url: `https://github.com/zzyong24/Thirdspace-moving/releases/download/${tag}/${name}`,
    sha256: crypto.createHash("sha256").update(bytes).digest("hex").toUpperCase(),
    size: bytes.length,
    kind,
  };
}
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

const semantic = {
  schemaVersion: 1,
  product: "meicuo-moving",
  channel: "stable",
  version,
  publishedAt: new Date().toISOString(),
  notes: `媒措Moving v${version}`,
  mandatory: false,
  artifacts: {
    "darwin-arm64": artifact(mac, "dmg"),
    "win32-x64": artifact(win, "nsis"),
  },
};
const privateKeyBase64 = process.env.MOVING_UPDATE_SIGNING_KEY_PEM_B64 || "";
if (!privateKeyBase64) throw new Error("MOVING_UPDATE_SIGNING_KEY_PEM_B64 is required");
const privateKey = Buffer.from(privateKeyBase64, "base64").toString("utf8");
const signature = crypto.sign(null, Buffer.from(canonicalJson(semantic)), privateKey).toString("base64");
const manifest = {
  ...semantic,
  signature: { algorithm: "Ed25519", keyId: "moving-update-20260814-01", value: signature },
};
const output = path.join(releaseDir, "latest.json");
fs.writeFileSync(output, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(output);
