import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
await sharp(path.join(root, 'build/icon.svg'))
  .resize(512, 512)
  .png({ compressionLevel: 9 })
  .toFile(path.join(root, 'build/icon.png'));
console.log('Generated build/icon.png (512x512)');
