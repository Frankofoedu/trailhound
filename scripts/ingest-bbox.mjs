#!/usr/bin/env node
// Ingest OSM bbox -> GPX + facets (route type, features, surface, wooded share).
// Usage: node scripts/ingest-bbox.mjs [south west north east]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [s, w, n, e] = (process.argv.slice(2).length === 4 ? process.argv.slice(2) : ['52.950', '-6.420', '53.010', '-6.280']).map(Number);
const OUT = new URL('../data/', import.meta.url).pathname;
const UA = 'trailhound/0.1 (personal project)';

const url = 'https://api.openstreetmap.org/api/0.6/map?bbox=' + [w, s, e, n].join(',');
console.log('fetch', url);
const res = await fetch(url, { headers: { 'User-Agent': UA } });
if (!res.ok) throw new Error('OSM API ' + res.status + ': ' + (await res.text()).slice(0, 300));
const xml = await res.text();
console.log('bytes', xml.length);

const attr = (tag, name) => {
  const m = tag.match(new RegExp(name + '="([^"]*)"'));
  return m ? m[1] : undefined;
};
const nodes = new Map();
for (const m of xml.matchAll(/<node\b([^>]*?)(\/>|>([\s\S]*?)<\/node>)/g)) {
  const id = attr(m[1], 'id');
  const lat = Number(attr(m[1], 'lat')), lon = Number(attr(m[1], 'lon'));
  const tags = {};
  for (const t of (m[3] || '').matchAll(/<tag\b([^>]*)\/>/g)) tags[attr(t[1], 'k')] = attr(t[1], 'v');
  nodes.set(id, { lat, lon, tags });
}
const ways = new Map();
for (const m of xml.matchAll(/<way\b([^>]*?)>([\s\S]*?)<\/way>/g)) {
  const id = attr(m[1], 'id');
  const refs = [...m[2].matchAll(/<nd\b([^>]*)\/>/g)].map((x) => attr(x[1], 'ref'));
  const tags = {};
  for (const t of m[2].matchAll(/<tag\b([^>]*)\/>/g)) tags[attr(t[1], 'k')] = attr(t[1], 'v');
  ways.set(id, { id, refs, tags });
}
const relations = new Map();
for (const m of xml.matchAll(/<relation\b([^>]*?)>([\s\S]*?)<\/relation>/g)) {
  const id = attr(m[1], 'id');
  const members = [...m[2].matchAll(/<member\b([^>]*)\/>/g)].map((x) => ({ type: attr(x[1], 'type'), ref: attr(x[1], 'ref'), role: attr(x[1], 'role') || '' }));
  const tags = {};
  for (const t of m[2].matchAll(/<tag\b([^>]*)\/>/g)) tags[attr(t[1], 'k')] = attr(t[1], 'v');
  relations.set(id, { id, members, tags });
}
console.log('nodes', nodes.size, 'ways', ways.size, 'relations', relations.size);

const R = 6371000, rad = (d) => (d * Math.PI) / 180;
function haversine(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const wayCoords = (wayId) => (ways.get(wayId)?.refs || []).map((r) => nodes.get(r)).filter(Boolean);

const polys = [];
const pois = [];
const addPoi = (p, cat) => { if (p && Number.isFinite(p.lat)) pois.push({ lat: p.lat, lon: p.lon, cat }); };
for (const nd of nodes.values()) {
  const t = nd.tags;
  if (t.tourism === 'viewpoint' || t.tourism === 'attraction') addPoi(nd, 'views');
  if (t.natural === 'peak' || t.natural === 'hill') addPoi(nd, 'views');
  if (t.waterway === 'waterfall' || t.natural === 'waterfall') addPoi(nd, 'waterfall');
  if (t.natural === 'beach' || t.natural === 'bay') addPoi(nd, 'beach');
  if (t.natural === 'cave_entrance') addPoi(nd, 'cave');
  if (t.historic) addPoi(nd, 'historic');
  if (t.amenity === 'pub') addPoi(nd, 'pub');
  if (t.natural === 'hot_spring' || t.leisure === 'hot_spring') addPoi(nd, 'hot_spring');
}
for (const way of ways.values()) {
  const t = way.tags;
  const pts = wayCoords(way.id);
  if (!pts.length) continue;
  const mid = pts[Math.floor(pts.length / 2)];
  if (t.natural === 'water' || t.water === 'lake' || t.water === 'reservoir') addPoi(mid, 'lake');
  if (t.waterway === 'river' || t.waterway === 'stream') for (const p of pts.filter((_, i) => i % 3 === 0)) addPoi(p, 'river');
  if (t.natural === 'beach') addPoi(mid, 'beach');
  if (t.historic) addPoi(mid, 'historic');
  if (t.leisure === 'park' || t.leisure === 'garden') addPoi(mid, 'park');
  const isWood = t.landuse === 'forest' || t.natural === 'wood' || t.landuse === 'wood';
  if (isWood && pts.length > 3) polys.push({ pts });
}
console.log('forest polys', polys.length, 'pois', pois.length);

const grid = new Map();
const key = (p) => Math.round(p.lat / 0.004) + ',' + Math.round(p.lon / 0.004);
for (const p of pois) { const k = key(p); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); }
function near(lat, lon, radius) {
  const out = new Set();
  const dLat = radius / 111320, dLon = radius / (111320 * Math.cos(rad(lat)));
  const a = Math.round((lat - dLat) / 0.004), b = Math.round((lat + dLat) / 0.004);
  const c = Math.round((lon - dLon) / 0.004), d = Math.round((lon + dLon) / 0.004);
  for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) {
    const bucket = grid.get(i + ',' + j);
    if (!bucket) continue;
    for (const p of bucket) if (haversine({ lat, lon }, p) <= radius) out.add(p.cat);
  }
  return out;
}
function inPoly(pt, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].lon, yi = pts[i].lat, xj = pts[j].lon, yj = pts[j].lat;
    if (yi > pt.lat !== yj > pt.lat && pt.lon < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function stitch(segments) {
  if (!segments.length) return [];
  const out = [...segments[0]];
  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg.length) continue;
    const last = out[out.length - 1], first = seg[0], lastSeg = seg[seg.length - 1];
    if (haversine(last, lastSeg) < haversine(last, first)) out.push(...seg.slice().reverse());
    else out.push(...seg);
  }
  return out;
}

const tracks = [];
for (const rel of relations.values()) {
  const t = rel.tags;
  if (!(t.route === 'hiking' || t.route === 'foot') || t.type !== 'route') continue;
  const memberWays = rel.members.filter((m) => m.type === 'way').map((m) => ways.get(m.ref)).filter(Boolean);
  const segs = memberWays.map((x) => wayCoords(x.id)).filter((x) => x.length > 1);
  if (!segs.length) continue;
  const coords = stitch(segs);
  if (coords.length < 2) continue;

  let dist = 0;
  for (let i = 1; i < coords.length; i++) dist += haversine(coords[i - 1], coords[i]);

  const start = coords[0], end = coords[coords.length - 1];
  const gap = haversine(start, end);
  let routeType = 'point-to-point';
  if (gap < 250) {
    let revisits = 0;
    for (let i = Math.floor(coords.length * 0.2); i < Math.floor(coords.length * 0.8); i++) if (haversine(coords[i], start) < 120) revisits++;
    routeType = revisits > 1 ? 'out-and-back' : 'loop';
  }

  const sample = coords.filter((_, i) => i % 5 === 0);
  const feats = {};
  let woodHits = 0;
  for (const p of sample) {
    if (polys.some((poly) => inPoly(p, poly.pts))) { feats.forest = true; woodHits++; }
    for (const c of near(p.lat, p.lon, 150)) feats[c] = true;
  }
  const wooded = sample.length ? woodHits / sample.length : 0;

  const surfaceCount = {};
  for (const x of memberWays) if (x.tags.surface) surfaceCount[x.tags.surface] = (surfaceCount[x.tags.surface] || 0) + 1;
  const surfaces = Object.entries(surfaceCount).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const sac = memberWays.map((x) => x.tags.sac_scale).filter(Boolean).sort().pop() || t.sac_scale || null;
  const paved = surfaces.length > 0 && surfaces.every((x) => ['paved', 'asphalt', 'concrete', 'concrete:plates'].includes(x));
  const dog = t.dog || memberWays.find((x) => x.tags.dog)?.tags.dog || null;

  const idx = tracks.length + 1;
  const nameSlug = (t.name || ('route-' + rel.id)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const gpxName = String(idx).padStart(3, '0') + '-' + nameSlug + '.gpx';
  const esc = (x) => String(x || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pts = coords.map((p) => '      <trkpt lat="' + p.lat.toFixed(6) + '" lon="' + p.lon.toFixed(6) + '"></trkpt>').join('\n');
  const gpx = ['<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="trailhound" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata><name>' + esc(t.name || 'Unnamed route') + '</name><desc>OSM relation ' + rel.id + '; data (c) OpenStreetMap contributors, ODbL</desc></metadata>',
    '  <trk>',
    '    <name>' + esc(t.name || 'Unnamed route') + '</name>',
    '    <type>' + esc(t.route) + '</type>',
    '    <trkseg>', pts, '    </trkseg>', '  </trk>', '</gpx>', ''].join('\n');
  writeFileSync(join(OUT, 'gpx', gpxName), gpx);

  tracks.push({
    id: String(rel.id), file: 'gpx/' + gpxName, name: t.name || null, ref: t.ref || null,
    network: t.network || null, distance_km: +(dist / 1000).toFixed(2), points: coords.length,
    wooded_share: +wooded.toFixed(2), route_type: routeType, features: Object.keys(feats).sort(),
    surface: surfaces[0] || null, paved, dog, sac_scale: sac,
    elevation_gain_m: null, highest_point_m: null, difficulty: null,
    start: [start.lat, start.lon], end: [end.lat, end.lon],
    osm_url: 'https://www.openstreetmap.org/relation/' + rel.id,
    description: t.description || null, symbol: t.symbol || null,
  });
}

tracks.sort((a, b) => b.distance_km - a.distance_km);
writeFileSync(join(OUT, 'index.json'), JSON.stringify({ generated: new Date().toISOString(), bbox: [s, w, n, e], count: tracks.length, tracks }, null, 2));
console.log('tracks', tracks.length);
for (const t of tracks) console.log(' -', t.name, t.distance_km + 'km', t.route_type, t.features.join(',') || 'no features');

