#!/usr/bin/env node
import { readFileSync, writeFileSync, createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const OUT = new URL('../data/', import.meta.url).pathname;
const index = JSON.parse(readFileSync(OUT + 'index.json', 'utf8'));

const polys = [];
const rl = createInterface({ input: createReadStream(OUT + 'raw/forests.geojsonseq'), crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  let f;
  try { f = JSON.parse(line.replace(/^[\u001e\u0000\s]+/, '')); } catch { continue; }
  if (!f.geometry) continue;
  const g = f.geometry;
  const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((c) => c[0]) : [];
  for (const ring of rings) {
    if (!ring || ring.length < 4) continue;
    let minLon = 180, maxLon = -180, minLat = 90, maxLat = -90;
    for (const [lon, lat] of ring) {
      if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
    polys.push({ ring, minLon, maxLon, minLat, maxLat });
  }
}
console.log('polygons', polys.length);

const CELL = 0.02;
const grid = new Map();
polys.forEach((p, i) => {
  for (let la = Math.floor(p.minLat / CELL); la <= Math.floor(p.maxLat / CELL); la++) {
    for (let lo = Math.floor(p.minLon / CELL); lo <= Math.floor(p.maxLon / CELL); lo++) {
      const k = la + ',' + lo;
      let b = grid.get(k); if (!b) grid.set(k, b = []);
      b.push(i);
    }
  }
});
console.log('grid cells', grid.size);

function inside(lon, lat, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

let updated = 0;
for (const t of index.tracks) {
  let pts;
  try {
    const xml = readFileSync(OUT + t.file, 'utf8');
    pts = [...xml.matchAll(/<trkpt lat="([-0-9.]+)" lon="([-0-9.]+)"/g)].map((m) => [+m[2], +m[1]]);
  } catch { continue; }
  if (!pts.length) continue;
  const sample = pts.filter((_, i) => i % 6 === 0);
  let hit = 0;
  for (const [lon, lat] of sample) {
    const k = Math.floor(lat / CELL) + ',' + Math.floor(lon / CELL);
    const cands = grid.get(k);
    if (!cands) continue;
    for (const i of cands) {
      const p = polys[i];
      if (lat < p.minLat || lat > p.maxLat || lon < p.minLon || lon > p.maxLon) continue;
      if (inside(lon, lat, p.ring)) { hit++; break; }
    }
  }
  t.wooded_share = +(hit / sample.length).toFixed(2);
  if (t.wooded_share > 0.3) t.features = [...new Set([...(t.features || []), 'forest'])];
  updated++;
}
writeFileSync(OUT + 'index.json', JSON.stringify(index, null, 0));
const wooded = index.tracks.filter((t) => t.wooded_share >= 0.5).length;
console.log('updated', updated, 'mostly wooded', wooded);

