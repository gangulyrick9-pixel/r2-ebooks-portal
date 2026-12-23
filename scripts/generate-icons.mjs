import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function createPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const bg = [15, 23, 42, 255]; // #0f172a
  const fg = [252, 211, 77, 255]; // #fcd34d
  const accent = [255, 255, 255, 255];

  const pad = Math.floor(size * 0.22);
  const mid = Math.floor(size / 2);
  const top = Math.floor(size * 0.26);
  const bottom = Math.floor(size * 0.74);

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      let color = bg;

      // Draw a crisp stylized open book icon in the center
      const inBookVertical = y >= top && y <= bottom;
      const inLeftPage = x >= pad && x <= mid - Math.max(2, Math.floor(size * 0.02));
      const inRightPage = x >= mid + Math.max(2, Math.floor(size * 0.02)) && x <= size - pad;

      if (inBookVertical && (inLeftPage || inRightPage)) {
        const border = Math.max(3, Math.floor(size * 0.025));
        const isBorder =
          y < top + border ||
          y > bottom - border ||
          x < pad + border ||
          x > size - pad - border ||
          Math.abs(x - mid) < Math.max(4, Math.floor(size * 0.03));
        color = isBorder ? fg : accent;

        // Horizontal text lines on pages
        if (!isBorder && y > top + size * 0.12 && y < bottom - size * 0.1) {
          const lineStep = Math.floor(size * 0.08);
          const relY = (y - top) % lineStep;
          if (relY < Math.max(2, Math.floor(size * 0.015))) {
            color = bg;
          }
        }
      }

      const idx = rowStart + 1 + x * 4;
      raw[idx] = color[0];
      raw[idx + 1] = color[1];
      raw[idx + 2] = color[2];
      raw[idx + 3] = color[3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.join(process.cwd(), 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon-192.png'), createPng(192));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), createPng(512));
console.log('Generated public/icons/icon-192.png and icon-512.png');
