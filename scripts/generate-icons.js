/**
 * Generates crisp PNG (256x256, 192x192, 32x32) and Windows ICO icons for Markly
 * using pure Node.js (zlib) with zero native image dependencies.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xff];
  }
  return (c ^ -1) >>> 0;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter none
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function roundedRectSDF(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius);
  const qy = Math.abs(py - cy) - (halfH - radius);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - radius;
}

function renderMarklyIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size;

  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const nx = (x + 0.5) / s;
      const ny = (y + 0.5) / s;

      // Outer rounded squircle
      const cardSdf = roundedRectSDF(nx, ny, 0.5, 0.5, 0.45, 0.45, 0.16);
      const cardAlpha = Math.max(0, Math.min(1, (0.012 - cardSdf) / 0.024));

      let r = 0, g = 0, b = 0, a = 0;
      if (cardAlpha > 0) {
        // Rich dark indigo-emerald gradient background
        const t = Math.min(1, Math.max(0, (nx * 0.55 + ny * 0.65)));
        r = Math.round(15 + t * 14);
        g = Math.round(23 + t * 24);
        b = Math.round(42 + t * 38);

        // Subtle inner glow top-left
        const glow = Math.max(0, 1 - Math.hypot(nx - 0.3, ny - 0.25) * 1.8);
        r = Math.min(255, Math.round(r + glow * 26));
        g = Math.min(255, Math.round(g + glow * 58));
        b = Math.min(255, Math.round(b + glow * 72));

        // Subtle border highlight
        if (cardSdf > -0.022) {
          r = Math.min(255, r + 35);
          g = Math.min(255, g + 55);
          b = Math.min(255, b + 65);
        }

        // Bold checkmark + lock-dot accent in bright emerald/mint
        const d1 = distToSegment(nx, ny, 0.27, 0.52, 0.43, 0.68);
        const d2 = distToSegment(nx, ny, 0.43, 0.68, 0.74, 0.33);
        const checkDist = Math.min(d1, d2);
        const stroke = 0.068;
        const checkAlpha = Math.max(0, Math.min(1, (stroke - checkDist) / 0.016));

        // Accent dot (top-right reminder pulse dot)
        const dotDist = Math.hypot(nx - 0.74, ny - 0.26);
        const dotAlpha = Math.max(0, Math.min(1, (0.055 - dotDist) / 0.015));

        if (checkAlpha > 0) {
          // Gradient from #34d399 to #38bdf8
          const ct = Math.min(1, Math.max(0, (nx - 0.25) / 0.5));
          const cr = Math.round(52 * (1 - ct) + 56 * ct);
          const cg = Math.round(211 * (1 - ct) + 189 * ct);
          const cb = Math.round(153 * (1 - ct) + 248 * ct);
          r = Math.round(r * (1 - checkAlpha) + cr * checkAlpha);
          g = Math.round(g * (1 - checkAlpha) + cg * checkAlpha);
          b = Math.round(b * (1 - checkAlpha) + cb * checkAlpha);
        }

        if (dotAlpha > 0) {
          r = Math.round(r * (1 - dotAlpha) + 251 * dotAlpha);
          g = Math.round(g * (1 - dotAlpha) + 191 * dotAlpha);
          b = Math.round(b * (1 - dotAlpha) + 36 * dotAlpha);
        }

        a = Math.round(cardAlpha * 255);
      }

      const idx = (y * s + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }
  return encodePNG(size, size, rgba);
}

function buildIcoFromPngs(pngEntries) {
  // Modern Windows ICO supports PNG-compressed entries directly
  const count = pngEntries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;
  for (const { size, png } of pngEntries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }
  return Buffer.concat([header, ...dirEntries, ...pngEntries.map((e) => e.png)]);
}

const ROOT_DIR = path.resolve(__dirname, '..');
const outDirs = [
  path.join(ROOT_DIR, 'build'),
  path.join(ROOT_DIR, 'app', 'icons')
];
for (const dir of outDirs) {
  fs.mkdirSync(dir, { recursive: true });
}

const png256 = renderMarklyIcon(256);
const png192 = renderMarklyIcon(192);
const png48 = renderMarklyIcon(48);
const png32 = renderMarklyIcon(32);
const png16 = renderMarklyIcon(16);

fs.writeFileSync(path.join(ROOT_DIR, 'build', 'icon.png'), png256);
fs.writeFileSync(path.join(ROOT_DIR, 'app', 'icons', 'icon.png'), png192);
fs.writeFileSync(
  path.join(ROOT_DIR, 'build', 'icon.ico'),
  buildIcoFromPngs([
    { size: 256, png: png256 },
    { size: 48, png: png48 },
    { size: 32, png: png32 },
    { size: 16, png: png16 }
  ])
);

console.log('✅ Markly icons generated in build/ and app/icons/');
