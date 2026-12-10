#!/usr/bin/env node
// Generate app icons (PNG) without image libraries.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function icon(size) {
  const w = size, h = size;
  const buf = Buffer.alloc(w * h * 4);
  const set = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4; buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
  };
  const inTri = (px, py, ax, ay, bx, by, cx, cy) => {
    const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
    const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
    const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    // green base
    let r = 47, g = 107, b = 58;
    // subtle vertical shade
    const k = 1 - v * 0.18; r *= k; g *= k; b *= k;
    // big mountain
    if (inTri(u, v, 0.50, 0.24, 0.13, 0.74, 0.87, 0.74)) { r = 246; g = 248; b = 243; }
    // snow cap cut
    if (inTri(u, v, 0.50, 0.24, 0.38, 0.44, 0.62, 0.44)) { r = 47; g = 107; b = 58; }
    // sun
    const dx = u - 0.78, dy = v - 0.22;
    if (dx * dx + dy * dy < 0.0045) { r = 240; g = 196; b = 92; }
    // trail line
    if (inTri(u, v, 0.50, 0.80, 0.40, 0.92, 0.60, 0.92)) { r = 209; g = 55; b = 42; }
    set(x, y, Math.min(255, r | 0), Math.min(255, g | 0), Math.min(255, b | 0), 255);
  }
  return png(w, h, buf);
}

mkdirSync(new URL('../web/icons/', import.meta.url).pathname, { recursive: true });
for (const s of [192, 512]) {
  const out = new URL('../web/icons/icon-' + s + '.png', import.meta.url).pathname;
  writeFileSync(out, icon(s));
  console.log('wrote', out, icon(s).length, 'bytes');
}

