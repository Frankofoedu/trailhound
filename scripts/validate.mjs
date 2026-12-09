#!/usr/bin/env node
// Validate the built catalogue. Exit non-zero on problems so CI can gate.
import { readFileSync, existsSync, statSync } from 'node:fs';

const D = new URL('../data/', import.meta.url).pathname;
const fails = [];
const warn = [];
const note = (m) => console.log('  ' + m);

const index = JSON.parse(readFileSync(D + 'index.json', 'utf8'));
if (!Array.isArray(index.tracks) || !index.tracks.length) fails.push('index.json has no tracks');
note('tracks: ' + index.tracks.length);

const ids = new Set();
const named = new Set();
const FEATURES = new Set(['forest','lake','river','waterfall','views','beach','cave','historic','pub','park','hot_spring']);
const DIFFS = new Set(['easy','moderate','hard','strenuous']);

for (const t of index.tracks) {
  if (!t.id) fails.push('track without id: ' + JSON.stringify(t).slice(0, 80));
  if (ids.has(t.id)) fails.push('duplicate id ' + t.id);
  ids.add(t.id);
  if (t.name) named.add(t.id);

  if (typeof t.distance_km !== 'number' || t.distance_km <= 0) fails.push('bad distance for ' + t.id);
  if (typeof t.wooded_share !== 'number' || t.wooded_share < 0 || t.wooded_share > 1) fails.push('bad wooded_share for ' + t.id);
  for (const f of t.features || []) if (!FEATURES.has(f)) fails.push('unknown feature ' + f + ' on ' + t.id);
  if (t.difficulty != null && !DIFFS.has(t.difficulty)) fails.push('bad difficulty ' + t.difficulty + ' on ' + t.id);
  if (t.elevation_gain_m != null && (t.elevation_gain_m < 0 || t.elevation_gain_m > 9000)) fails.push('implausible gain on ' + t.id);

  const p = D + t.file;
  if (!existsSync(p)) { fails.push('missing gpx ' + t.file); continue; }
  if (statSync(p).size < 200) fails.push('tiny gpx ' + t.file);
  let xml = '';
  try { xml = readFileSync(p, 'utf8'); } catch { fails.push('unreadable gpx ' + t.file); continue; }
  const pts = [...xml.matchAll(/<trkpt lat="([-0-9.]+)" lon="([-0-9.]+)"/g)];
  if (pts.length < 2) fails.push('gpx with <2 points ' + t.file);
  for (const m of [pts[0], pts[pts.length - 1]]) {
    if (!m) continue;
    const lat = +m[1], lon = +m[2];
    if (lat < 51 || lat > 56 || lon < -11 || lon > -5) { warn.push('point outside Ireland in ' + t.file); break; }
  }
}

const gj = JSON.parse(readFileSync(D + 'routes.geojson', 'utf8'));
const gjIds = new Set(gj.features.map((f) => f.properties.id));
note('geojson features: ' + gjIds.size);
for (const id of named) if (!gjIds.has(id)) fails.push('geojson missing named trail ' + id);
for (const id of gjIds) if (!ids.has(id)) fails.push('geojson has unknown id ' + id);

for (const f of gj.features) {
  const c = f.geometry && f.geometry.coordinates;
  if (!Array.isArray(c) || c.length < 2) fails.push('geojson line too short for ' + f.properties.id);
}

const long = index.tracks.filter((t) => t.distance_km > 60).length;
note('long-distance (>60km): ' + long);
note('enriched: ' + index.tracks.filter((t) => t.elevation_gain_m != null).length);

if (warn.length) { console.log('\nwarnings:'); for (const w of [...new Set(warn)].slice(0, 10)) console.log('  ! ' + w); }
if (fails.length) { console.log('\nFAILURES:'); for (const f of fails.slice(0, 30)) console.log('  x ' + f); console.log(fails.length + ' failure(s)'); process.exit(1); }
console.log('\nOK');

