import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const sourceRoot = path.resolve(testDir, "..", "src-0811");
const requireFromApp = createRequire(path.join(sourceRoot, "package.json"));
const sharp = requireFromApp("sharp");

test("brand master fills the native icon plate without white or grey legacy backing", async () => {
  const icon = path.join(sourceRoot, "build-assets", "icon.png");
  const { data, info } = await sharp(icon).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [1024, 1024]);
  const alpha = (x, y) => data[(y * info.width + x) * info.channels + 3];
  const rgb = (x, y) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)];
  assert.equal(alpha(0, 0), 0); assert.equal(alpha(1023, 0), 0);
  assert.equal(alpha(0, 1023), 0); assert.equal(alpha(1023, 1023), 0);
  assert.equal(alpha(512, 512), 255);
  assert.equal(alpha(512, 0), 255); assert.equal(alpha(0, 512), 255);
  assert.equal(alpha(1023, 512), 255); assert.equal(alpha(512, 1023), 255);
  for (const [x, y] of [[512, 0], [0, 512], [1023, 512], [512, 1023]]) {
    const [red, green, blue] = rgb(x, y);
    assert.ok(blue > red && red > green, `edge ${x},${y} must stay purple: ${red},${green},${blue}`);
  }
});

test("platform icons and branded DMG background have expected formats", async () => {
  const assets = path.join(sourceRoot, "build-assets");
  assert.equal(fs.readFileSync(path.join(assets, "icon.icns")).subarray(0, 4).toString("ascii"), "icns");
  const ico = fs.readFileSync(path.join(assets, "icon.ico"));
  assert.equal(ico.readUInt16LE(0), 0); assert.equal(ico.readUInt16LE(2), 1); assert.ok(ico.readUInt16LE(4) >= 6);
  const background = await sharp(path.join(assets, "dmg-background.png")).metadata();
  assert.deepEqual([background.width, background.height, background.density], [820, 500, 72]);
});

test("DMG configuration uses branded background and Applications layout", () => {
  const config = fs.readFileSync(path.join(sourceRoot, "electron-builder.yml"), "utf8");
  assert.match(config, /background: build-assets\/dmg-background\.png/);
  assert.match(config, /path: \/Applications/);
  assert.doesNotMatch(config, /identity:\s*["']-["']/);
});
