import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderAayushPng(size, maskable = false) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = size / 2;
  const cy = size / 2;
  const scale = maskable ? 0.66 : 0.84;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      let r = 6;
      let g = 5;
      let b = 10;
      const a = 255;

      const nx = (x - cx) / (size * 0.5 * scale);
      const ny = (y - cy) / (size * 0.5 * scale);

      // Subtle violet outer frame ring
      const dist = Math.hypot(nx, ny);
      if (dist > 0.82 && dist < 0.88) {
        r = 95;
        g = 48;
        b = 185;
      }

      // Original AAYUSH AI geometric prism 'A'
      const inLeftLeg = ny >= -0.58 && ny <= 0.56 && Math.abs(nx - (-0.02 - (ny + 0.58) * 0.44)) < 0.12;
      const inRightLeg = ny >= -0.58 && ny <= 0.56 && Math.abs(nx - (0.02 + (ny + 0.58) * 0.44)) < 0.12;
      const inCrossbar = ny >= 0.10 && ny <= 0.24 && nx >= -0.26 && nx <= 0.26;

      if (inLeftLeg || inRightLeg || inCrossbar) {
        const t = Math.max(0, Math.min(1, (ny + 0.6) / 1.2));
        r = Math.round(192 * (1 - t) + 109 * t);
        g = Math.round(132 * (1 - t) + 40 * t);
        b = Math.round(252 * (1 - t) + 217 * t);
      }

      if (inCrossbar) {
        r = 245;
        g = 243;
        b = 255;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve('public');
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderAayushPng(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderAayushPng(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), renderAayushPng(512, true));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderAayushPng(180, false));
console.log('Generated AAYUSH AI PWA PNG icons successfully.');
