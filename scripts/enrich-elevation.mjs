#!/usr/bin/env node
// Enrich data/index.json with elevation gain, highest point, and a difficulty estimate.
import { readFileSync, writeFileSync } from 'node:fs';

const path = new URL('../data/index.json', import.meta.url).pathname;
const data = JSON.parse(readFileSync(path, 'utf8'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function parseGpx(file) {
  const xml = readFileSync(new URL('../data/' + file, import.meta.url).pathname, 'utf8');
  return [...xml.matchAll(/<trkpt lat="([-0-9.]+)" lon="([-0-9.]+)"/g)].map((m) => ({ lat: +m[1], lon: +m[2] }));
}

for (const t of data.tracks) {
  const pts = parseGpx(t.file);
  if (pts.length < 2) continue;
  const step = Math.max(1, Math.floor(pts.length / 60));
  const sample = [];
  for (let i = 0; i < pts.length; i += step) sample.push(pts[i]);
  if (sample[sample.length - 1] !== pts[pts.length - 1]) sample.push(pts[pts.length - 1]);

  const elevations = [];
  for (let i = 0; i < sample.length; i += 100) {
    const chunk = sample.slice(i, i + 100);
    const locs = chunk.map((p) => p.lat.toFixed(5) + ',' + p.lon.toFixed(5)).join('|');
    const res = await fetch('https://api.opentopodata.org/v1/eudem25m?locations=' + locs);
    const j = await res.json();
    if (!j.results) { console.error(t.name, j.error || 'fail'); break; }
    for (const r of j.results) if (typeof r.elevation === 'number') elevations.push(r.elevation);
    await wait(1200);
  }
  if (elevations.length < 2) continue;
  // smooth to kill DEM noise, then accumulate positive gain
  const sm = elevations.map((v, i) => {
    const a = elevations[Math.max(0, i - 1)], b = elevations[Math.min(elevations.length - 1, i + 1)];
    return (a + v + b) / 3;
  });
  let gain = 0;
  for (let i = 1; i < sm.length; i++) {
    const d = sm[i] - sm[i - 1];
    if (d > 3) gain += d;
  }
  const high = Math.round(Math.max(...elevations));
  const low = Math.round(Math.min(...elevations));
  t.elevation_gain_m = Math.round(gain);
  t.highest_point_m = high;
  t.lowest_point_m = low;

  const km = t.distance_km, up = t.elevation_gain_m;
  t.difficulty =
    km < 5 && up < 150 ? 'easy' :
    km < 10 && up < 350 ? 'easy' :
    km < 15 && up < 650 ? 'moderate' :
    km < 25 && up < 1100 ? 'hard' : 'strenuous';
  console.log(t.name, km + 'km', '+' + up + 'm', 'max', high + 'm', '->', t.difficulty);
}

data.generated = new Date().toISOString();
writeFileSync(path, JSON.stringify(data, null, 2));
console.log('updated', data.tracks.length);

