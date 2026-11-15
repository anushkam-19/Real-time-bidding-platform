import sharp from 'sharp';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { demoCatalog } from '../server/src/demo-catalog.js';

const artDir = path.resolve(import.meta.dirname, '../client/public/demo-items');
const outDir = path.resolve(import.meta.dirname, '../.local-postgres');
await mkdir(outDir, { recursive: true });
const tiles = await Promise.all(demoCatalog.map(async (item, index) => ({
  input: await sharp(path.join(artDir, `${item.key}.svg`)).resize(320, 224).png().toBuffer(),
  left: (index % 5) * 320,
  top: Math.floor(index / 5) * 224
})));
const output = path.join(outDir, 'catalog-preview.png');
await sharp({ create: { width: 1600, height: 896, channels: 3, background: '#ffffff' } })
  .composite(tiles).png().toFile(output);
console.log(output);
