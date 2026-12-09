#!/usr/bin/env node
// Enrich national index with elevation + difficulty. Rate-limited for opentopodata.
import { readFileSync, writeFileSync } from 'node:fs';

const P = new URL('../data/index.json', import.meta.url).pathname;
const data = JSON.parse(readFileSync(P, 'utf8'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function pts(file) {
  const xml = readFileSync(new URL('../data/' + file, import.meta.url).pathname, 'utf8');
  return [...xml.matchAll(/<trkpt lat="([-0-9.]+)" lon="([-0-9.]+)"/g)].map((m) => ({ lat: +m[1], lon: +m[2] }));
}

const todo = data.tracks.filter((t) => t.name && t.elevation_gain_m == null);
console.log('to enrich', todo.length);
let n = 0, fails = 0;

for (const t of todo) {
  let p;
  try { p = pts(t.file); } catch { continue; }
  if (p.length < 2) continue;
  const step = Math.max(1, Math.floor(p.length / 50));
  const sample = [];
  for (let i = 0; i < p.length; i += step) sample.push(p[i]);
  if (sample[sample.length - 1] !== p[p.length - 1]) sample.push(p[p.length - 1]);

  const elev = [];
  try {
    const locs = sample.slice(0, 100).map((q) => q.lat.toFixed(5) + ',' + q.lon.toFixed(5)).join('|');
    const res = await fetch('https://api.opentopodata.org/v1/eudem25m?locations=' + locs);
    const j = await res.json();
    if (!j.results) { fails++; if (fails > 5) { console.log('too many failures', j.error); break; } await wait(2000); continue; }
    for (const r of j.results) if (typeof r.elevation === 'number') elev.push(r.elevation);
  } catch (e) { fails++; await wait(2000); continue; }

  if (elev.length >= 2) {
    const sm = elev.map((v, i) => (elev[Math.max(0, i - 1)] + v + elev[Math.min(elev.length - 1, i + 1)]) / 3);
    let gain = 0;
    for (let i = 1; i < sm.length; i++) { const d = sm[i] - sm[i - 1]; if (d > 3) gain += d; }
    const up = Math.round(gain), km = t.distance_km;
    t.elevation_gain_m = up;
    t.highest_point_m = Math.round(Math.max(...elev));
    t.difficulty = km < 5 && up < 150 ? 'easy' : km < 10 && up < 350 ? 'easy' : km < 15 && up < 650 ? 'moderate' : km < 25 && up < 1100 ? 'hard' : 'strenuous';
  }
  n++;
  if (n % 25 === 0) { writeFileSync(P, JSON.stringify(data, null, 0)); console.log('done', n, 'of', todo.length); }
  await wait(1100);
}

writeFileSync(P, JSON.stringify(data, null, 0));
console.log('enriched', n, 'fails', fails);

