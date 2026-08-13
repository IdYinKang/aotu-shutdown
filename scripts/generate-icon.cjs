const fs = require('node:fs');
const path = require('node:path');
const { app, nativeImage } = require('electron');

const SIZE = 256;
const SS = 4;
const BG = [22, 27, 33];
const TEAL = [45, 212, 191];
const outDir = path.join(__dirname, '..', 'build');

fs.mkdirSync(outDir, { recursive: true });

function roundedRectHit(x, y) {
  const radius = 56 * SS;
  const cx = 128 * SS;
  const cy = 128 * SS;
  const half = (SIZE / 2) * SS;
  const qx = Math.max(Math.abs(x - cx) - (half - radius), 0);
  const qy = Math.max(Math.abs(y - cy) - (half - radius), 0);
  return Math.sqrt(qx * qx + qy * qy) <= radius;
}

function powerHit(x, y) {
  const cx = 128 * SS;
  const cy = 142 * SS;
  const outer = 78 * SS;
  const inner = 48 * SS;
  const stemHalf = 11 * SS;
  const stemTop = 40 * SS;
  const stemBottom = 126 * SS;
  const stemCapR = 11 * SS;
  const radius = Math.hypot(x - cx, y - cy);
  const inRing = radius >= inner && radius <= outer;
  const inStem =
    x >= cx - stemHalf &&
    x <= cx + stemHalf &&
    y >= stemTop &&
    y <= stemBottom;
  const inCap = Math.hypot(x - cx, y - stemTop) <= stemCapR;
  return inRing || inStem || inCap;
}

const buffer = Buffer.alloc(SIZE * SIZE * 4);
for (let py = 0; py < SIZE; py += 1) {
  for (let px = 0; px < SIZE; px += 1) {
    let teal = 0;
    let bg = 0;
    let empty = 0;
    for (let sy = 0; sy < SS; sy += 1) {
      for (let sx = 0; sx < SS; sx += 1) {
        const x = px * SS + sx + 0.5;
        const y = py * SS + sy + 0.5;
        if (!roundedRectHit(x, y)) {
          empty += 1;
          continue;
        }
        if (powerHit(x, y)) teal += 1;
        else bg += 1;
      }
    }
    const covered = teal + bg;
    const alpha = Math.round((covered / (SS * SS)) * 255);
    const ratio = covered > 0 ? teal / covered : 0;
    const red = Math.round(BG[0] + (TEAL[0] - BG[0]) * ratio);
    const green = Math.round(BG[1] + (TEAL[1] - BG[1]) * ratio);
    const blue = Math.round(BG[2] + (TEAL[2] - BG[2]) * ratio);
    const offset = (py * SIZE + px) * 4;
    buffer[offset] = blue;
    buffer[offset + 1] = green;
    buffer[offset + 2] = red;
    buffer[offset + 3] = alpha;
  }
}

function u16le(value) {
  return Buffer.from([value & 0xff, (value >> 8) & 0xff]);
}

function u32le(value) {
  return Buffer.from([
    value & 0xff,
    (value >> 8) & 0xff,
    (value >> 16) & 0xff,
    (value >>> 24) & 0xff
  ]);
}

function buildIco(sizes, files) {
  const images = files.map((file) => fs.readFileSync(file));
  const headerSize = 6 + images.length * 16;
  let offset = headerSize;
  const entries = [];
  const data = [];
  for (let i = 0; i < images.length; i += 1) {
    const dimension = sizes[i] >= 256 ? 0 : sizes[i];
    entries.push(
      Buffer.concat([
        Buffer.from([dimension, dimension, 0, 0]),
        u16le(1),
        u16le(32),
        u32le(images[i].length),
        u32le(offset)
      ])
    );
    data.push(images[i]);
    offset += images[i].length;
  }
  return Buffer.concat([
    Buffer.from([0, 0]),
    u16le(1),
    u16le(images.length),
    ...entries,
    ...data
  ]);
}

app.whenReady().then(() => {
  const base = nativeImage.createFromBitmap(buffer, { width: SIZE, height: SIZE });
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngFiles = [];
  for (const size of sizes) {
    const image =
      size === SIZE ? base : base.resize({ width: size, height: size, quality: 'best' });
    const file = path.join(outDir, `icon-${size}.png`);
    fs.writeFileSync(file, image.toPNG());
    pngFiles.push(file);
  }
  fs.writeFileSync(
    path.join(outDir, 'icon.png'),
    fs.readFileSync(path.join(outDir, 'icon-256.png'))
  );
  fs.writeFileSync(path.join(outDir, 'icon.ico'), buildIco(sizes, pngFiles));
  console.log('Generated build/icon.ico and build/icon-*.png');
  app.quit();
});
