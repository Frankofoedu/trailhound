#!/usr/bin/env node
// Build a single simplified routes.geojson for the map layer.
import { readFileSync, writeFileSync } from 'node:fs';

const P = new URL('../data/', import.meta.url).pathname;
const index = JSON.parse(readFileSync(P + 'index.json', 'utf8'));

function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const sq = (a, b) => { const dx = a[0] - b[0], dy = a[1] - b[1]; return dx * dx + dy * dy; };
  const seg = (p, a, b) => {
    let x = a[0], y = a[1], dx = b[0] - x, dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; }
    }
    return sq(p, [x, y]);
  };
  const keep = new Uint8Array(pts.length); keep[0] = 1; keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  const e2 = eps * eps;
  while (stack.length) {
    const [i0, i1] = stack.pop();
    let maxD = -1, idx = -1;
    for (let i = i0 + 1; i < i1; i++) { const d = seg(pts[i], pts[i0], pts[i1]); if (d > maxD) { maxD = d; idx = i; } }
    if (maxD > e2 && idx > 0) { keep[idx] = 1; stack.push([i0, idx], [idx, i1]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const feats = [];
let total = 0;
for (const t of index.tracks) {
  if (!t.name) continue;
  let xml;
  try { xml = readFileSync(P + t.file, 'utf8'); } catch { continue; }
  let pts = [...xml.matchAll(/<trkpt lat="([-0-9.]+)" lon="([-0-9.]+)"/g)].map((m) => [+m[2], +m[1]]);
  if (pts.length < 2) continue;
  if (pts.length > 400) pts = rdp(pts, 0.00008);
  total += pts.length;
  feats.push({
    type: 'Feature',
    properties: { id: t.id, name: t.name, d: t.distance_km, diff: t.difficulty || 'unknown', c: t.county || '' },
    geometry: { type: 'LineString', coordinates: pts.map((p) => [+p[0].toFixed(5), +p[1].toFixed(5)]) },
  });
}
writeFileSync(P + 'routes.geojson', JSON.stringify({ type: 'FeatureCollection', features: feats }));
console.log('features', feats.length, 'points', total);

