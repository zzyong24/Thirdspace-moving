import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, "..");
const assets = path.join(root, "build-assets");
const source = path.join(assets, "icon-source.png");
const output = path.join(assets, "icon.png");
const iconset = path.join(assets, "icon.iconset");
// The inherited artwork has opaque white corners and a 5% transparent inset. On
// current macOS that is treated as a legacy glyph and placed inside a grey system
// tile. Rebuild the purple plate to the canvas edge, then recover only the white M
// mark from the inherited artwork. This also guarantees that antialiased edge
// pixels carry purple RGB rather than the old white matte.
const size = 1024;
const cropInset = 48;
const sourcePixels = await sharp(source)
  .extract({ left: cropInset, top: cropInset, width: size - cropInset * 2, height: size - cropInset * 2 })
  .resize(size, size, { fit: "fill", kernel: sharp.kernel.lanczos3 })
  .removeAlpha()
  .raw()
  .toBuffer();
const iconPixels = Buffer.alloc(size * size * 3);
const corners = {
  topLeft: [145, 101, 255],
  topRight: [119, 72, 246],
  bottomLeft: [121, 80, 247],
  bottomRight: [87, 48, 232],
};
const mix = (a, b, amount) => Math.round(a + (b - a) * amount);
for (let y = 0; y < size; y += 1) {
  const fy = y / (size - 1);
  for (let x = 0; x < size; x += 1) {
    const fx = x / (size - 1);
    const offset = (y * size + x) * 3;
    const background = [0, 1, 2].map((channel) => mix(
      mix(corners.topLeft[channel], corners.topRight[channel], fx),
      mix(corners.bottomLeft[channel], corners.bottomRight[channel], fx),
      fy,
    ));
    const insideMarkBounds = x >= 180 && x <= 900 && y >= 175 && y <= 760;
    const sourceWhite = Math.min(sourcePixels[offset], sourcePixels[offset + 1], sourcePixels[offset + 2]);
    const markAlpha = insideMarkBounds ? Math.max(0, Math.min(1, (sourceWhite - 190) / 62)) : 0;
    iconPixels[offset] = mix(background[0], 255, markAlpha);
    iconPixels[offset + 1] = mix(background[1], 255, markAlpha);
    iconPixels[offset + 2] = mix(background[2], 255, markAlpha);
  }
}
const mask = Buffer.from(`<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><rect width="${size}" height="${size}" rx="230" fill="#fff"/></svg>`);
await sharp(iconPixels, { raw: { width: size, height: size, channels: 3 } })
  .composite([{ input: mask, blend: "dest-in" }])
  .png({ compressionLevel: 9, adaptiveFiltering: true })
  .toFile(output);

fs.rmSync(iconset, { recursive: true, force: true });
fs.mkdirSync(iconset, { recursive: true });
const iconsetEntries = [
  [16, "icon_16x16.png"], [32, "icon_16x16@2x.png"], [32, "icon_32x32.png"],
  [64, "icon_32x32@2x.png"], [128, "icon_128x128.png"], [256, "icon_128x128@2x.png"],
  [256, "icon_256x256.png"], [512, "icon_256x256@2x.png"], [512, "icon_512x512.png"],
  [1024, "icon_512x512@2x.png"],
];
await Promise.all(iconsetEntries.map(([size, name]) => sharp(output).resize(size, size).png().toFile(path.join(iconset, name))));
const iconutil = spawnSync("iconutil", ["-c", "icns", iconset, "-o", path.join(assets, "icon.icns")], { stdio: "inherit" });
if (iconutil.status !== 0) throw new Error("iconutil failed");

const icoSizes = [16, 32, 48, 64, 128, 256];
const icoImages = await Promise.all(icoSizes.map((size) => sharp(output).resize(size, size).png().toBuffer()));
const icoHeader = Buffer.alloc(6 + icoImages.length * 16);
icoHeader.writeUInt16LE(0, 0); icoHeader.writeUInt16LE(1, 2); icoHeader.writeUInt16LE(icoImages.length, 4);
let offset = icoHeader.length;
for (let index = 0; index < icoImages.length; index += 1) {
  const size = icoSizes[index]; const entry = 6 + index * 16;
  icoHeader.writeUInt8(size === 256 ? 0 : size, entry); icoHeader.writeUInt8(size === 256 ? 0 : size, entry + 1);
  icoHeader.writeUInt8(0, entry + 2); icoHeader.writeUInt8(0, entry + 3);
  icoHeader.writeUInt16LE(1, entry + 4); icoHeader.writeUInt16LE(32, entry + 6);
  icoHeader.writeUInt32LE(icoImages[index].length, entry + 8); icoHeader.writeUInt32LE(offset, entry + 12);
  offset += icoImages[index].length;
}
fs.writeFileSync(path.join(assets, "icon.ico"), Buffer.concat([icoHeader, ...icoImages]));
// Finder uses the image density when converting pixels to window points. The SVG
// rasterizer starts at 144 DPI, so normalize to 72 DPI or Finder halves the art.
await sharp(path.join(assets, "dmg-background.svg"), { density: 144 }).resize(820, 500)
  .withMetadata({ density: 72 }).png({ compressionLevel: 9, adaptiveFiltering: true })
  .toFile(path.join(assets, "dmg-background.png"));
fs.rmSync(iconset, { recursive: true, force: true });
console.log("Moving brand assets generated: transparent PNG, ICNS, ICO and DMG background");
