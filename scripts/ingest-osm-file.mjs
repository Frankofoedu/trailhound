#!/usr/bin/env node
// Build the national trail catalogue from a filtered OSM XML file.
// Usage: node scripts/ingest-osm-file.mjs data/raw/hiking.osm
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const file = process.argv[2] || 'data/raw/hiking.osm';
const OUT = new URL('../data/', import.meta.url).pathname;
mkdirSync(join(OUT, 'gpx'), { recursive: true });

const xml = readFileSync(file, 'utf8');
console.log('xml bytes', xml.length);

const attr = (tag, name) => {
  const m = tag.match(new RegExp(name + '="([^"]*)"'));
  return m ? m[1] : undefined;
};
const dec = (s) => typeof s === 'string' ? s.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&') : s;
const tagsOf = (block) => {
  const tags = {};
  for (const t of block.matchAll(/<tag\b([^>]*)\/>/g)) tags[attr(t[1], 'k')] = dec(attr(t[1], 'v'));
  return tags;
};

// pass 1: route relations
const rels = [];
const wantedWays = new Set();
for (const m of xml.matchAll(/<relation\b([^>]*?)>([\s\S]*?)<\/relation>/g)) {
  const tags = tagsOf(m[2]);
  if (tags.type !== 'route' || !(tags.route === 'hiking' || tags.route === 'foot' || tags.route === 'walking')) continue;
  const members = [...m[2].matchAll(/<member\b([^>]*)\/>/g)].map((x) => ({ type: attr(x[1], 'type'), ref: attr(x[1], 'ref'), role: attr(x[1], 'role') || '' }));
  const wayIds = members.filter((x) => x.type === 'way').map((x) => x.ref);
  if (!wayIds.length) continue;
  for (const id of wayIds) wantedWays.add(id);
  rels.push({ id: attr(m[1], 'id'), tags, wayIds });
}
console.log('relations', rels.length, 'member ways', wantedWays.size);

// pass 2: ways (route members + woodland polygons)
const ways = new Map();
const nodeIds = new Set();
for (const m of xml.matchAll(/<way\b([^>]*?)>([\s\S]*?)<\/way>/g)) {
  const id = attr(m[1], 'id');
  const tags = tagsOf(m[2]);
  const wood = tags.landuse === 'forest' || tags.natural === 'wood' || tags.landuse === 'wood';
  if (!wantedWays.has(id) && !wood) continue;
  const refs = [...m[2].matchAll(/<nd\b([^>]*)\/>/g)].map((x) => attr(x[1], 'ref'));
  ways.set(id, { id, refs, tags, wood });
  for (const r of refs) nodeIds.add(r);
}
console.log('ways', ways.size, 'needed nodes', nodeIds.size);

// pass 3: nodes (route geometry + any point of interest)
const POI = [];
const nodes = new Map();
for (const m of xml.matchAll(/<node\b([^>]*?)(\/>|>([\s\S]*?)<\/node>)/g)) {
  const id = attr(m[1], 'id');
  const keep = nodeIds.has(id);
  const inner = m[3] || '';
  let tags = null;
  if (!keep && inner.indexOf('<tag') === -1) continue;
  tags = tagsOf(inner);
  const lat = +attr(m[1], 'lat'), lon = +attr(m[1], 'lon');
  if (keep) nodes.set(id, { lat, lon });
  const cat =
    (tags.tourism === 'viewpoint' || tags.tourism === 'attraction' || tags.natural === 'peak' || tags.natural === 'hill') ? 'views' :
    (tags.waterway === 'waterfall' || tags.natural === 'waterfall') ? 'waterfall' :
    (tags.natural === 'cave_entrance') ? 'cave' :
    (tags.natural === 'beach' || tags.natural === 'bay') ? 'beach' :
    (tags.historic) ? 'historic' :
    (tags.amenity === 'pub') ? 'pub' : null;
  if (cat) POI.push({ lat, lon, cat });
}
console.log('nodes', nodes.size, 'pois', POI.length);

const R = 6371000, rad = (d) => (d * Math.PI) / 180;
const hav = (a, b) => {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

const polys = [];
for (const way of ways.values()) if (way.wood && way.refs.length > 3) {
  const pts = way.refs.map((r) => nodes.get(r)).filter(Boolean);
  if (pts.length > 3) polys.push(pts);
}
console.log('forest polys', polys.length);

const grid = new Map();
for (const p of POI) {
  const k = Math.round(p.lat / 0.004) + ',' + Math.round(p.lon / 0.004);
  let b = grid.get(k); if (!b) grid.set(k, b = []);
  b.push(p);
}
function near(lat, lon, radius) {
  const out = new Set();
  const dLat = radius / 111320, dLon = radius / (111320 * Math.cos(rad(lat)));
  const a = Math.round((lat - dLat) / 0.004), b = Math.round((lat + dLat) / 0.004);
  const c = Math.round((lon - dLon) / 0.004), d = Math.round((lon + dLon) / 0.004);
  for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) {
    const bucket = grid.get(i + ',' + j);
    if (!bucket) continue;
    for (const p of bucket) if (hav({ lat, lon }, p) <= radius) out.add(p.cat);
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
function stitch(segs) {
  if (!segs.length) return [];
  const out = [...segs[0]];
  for (let i = 1; i < segs.length; i++) {
    const s = segs[i]; if (!s.length) continue;
    const last = out[out.length - 1];
    if (hav(last, s[s.length - 1]) < hav(last, s[0])) out.push(...s.slice().reverse());
    else out.push(...s);
  }
  return out;
}

const COUNTIES = [['Antrim',54.86,-6.28],['Armagh',54.35,-6.65],['Carlow',52.72,-6.93],['Cavan',53.99,-7.36],['Clare',52.90,-8.98],['Cork',51.90,-8.47],['Derry',54.99,-6.67],['Donegal',54.65,-8.11],['Down',54.33,-5.72],['Dublin',53.35,-6.26],['Fermanagh',54.34,-7.63],['Galway',53.27,-8.05],['Kerry',52.15,-9.57],['Kildare',53.16,-6.91],['Kilkenny',52.65,-7.25],['Laois',52.99,-7.33],['Leitrim',54.12,-8.00],['Limerick',52.66,-8.63],['Longford',53.73,-7.80],['Louth',53.95,-6.49],['Mayo',53.80,-9.52],['Meath',53.65,-6.68],['Monaghan',54.25,-6.97],['Offaly',53.27,-7.49],['Roscommon',53.63,-8.19],['Sligo',54.27,-8.47],['Tipperary',52.47,-8.16],['Tyrone',54.60,-7.30],['Waterford',52.26,-7.11],['Westmeath',53.53,-7.34],['Wexford',52.34,-6.46],['Wicklow',52.98,-6.35]];
const countyOf = (lat, lon) => {
  let best = null, bd = Infinity;
  for (const [name, clat, clon] of COUNTIES) {
    const d = hav({ lat, lon }, { lat: clat, lon: clon });
    if (d < bd) { bd = d; best = name; }
  }
  return best;
};

const tracks = [];
const seen = new Set();
for (const rel of rels) {
  const t = rel.tags;
  const segs = rel.wayIds.map((id) => ways.get(id)).filter(Boolean).map((w) => w.refs.map((r) => nodes.get(r)).filter(Boolean)).filter((s) => s.length > 1);
  if (!segs.length) continue;
  const coords = stitch(segs);
  if (coords.length < 2) continue;
  let dist = 0;
  for (let i = 1; i < coords.length; i++) dist += hav(coords[i - 1], coords[i]);
  if (dist < 250) continue;
  const key = (t.name || rel.id) + '|' + Math.round(dist / 500);
  if (seen.has(key)) continue; seen.add(key);

  const start = coords[0], end = coords[coords.length - 1];
  let routeType = 'point-to-point';
  if (hav(start, end) < 250) {
    let rev = 0;
    for (let i = Math.floor(coords.length * 0.2); i < Math.floor(coords.length * 0.8); i++) if (hav(coords[i], start) < 120) rev++;
    routeType = rev > 1 ? 'out-and-back' : 'loop';
  }
  const sample = coords.filter((_, i) => i % 6 === 0);
  const feats = {};
  let wood = 0;
  for (const p of sample) {
    if (polys.some((poly) => inPoly(p, poly))) { feats.forest = true; wood++; }
    for (const c of near(p.lat, p.lon, 150)) feats[c] = true;
  }
  const wooded = sample.length ? wood / sample.length : 0;
  const mid = coords[Math.floor(coords.length / 2)];
  const nameSlug = (t.name || ('route-' + rel.id)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const gpxName = rel.id + '-' + nameSlug + '.gpx';
  const esc = (x) => String(x || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pts = coords.map((p) => '      <trkpt lat="' + p.lat.toFixed(6) + '" lon="' + p.lon.toFixed(6) + '"></trkpt>').join('\n');
  const gpx = ['<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="trailhound" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata><name>' + esc(t.name || 'Unnamed route') + '</name><desc>OSM relation ' + rel.id + '; data (c) OpenStreetMap contributors, ODbL</desc></metadata>',
    '  <trk><name>' + esc(t.name || 'Unnamed route') + '</name><type>' + esc(t.route) + '</type><trkseg>',
    pts, '  </trkseg></trk></gpx>', ''].join('\n');
  writeFileSync(join(OUT, 'gpx', gpxName), gpx);

  tracks.push({
    id: String(rel.id), file: 'gpx/' + gpxName, name: t.name || null, ref: t.ref || null,
    network: t.network || null, county: countyOf(mid.lat, mid.lon),
    distance_km: +(dist / 1000).toFixed(2), points: coords.length, wooded_share: +wooded.toFixed(2),
    route_type: routeType, features: Object.keys(feats).sort(),
    elevation_gain_m: null, highest_point_m: null, difficulty: null,
    start: [start.lat, start.lon], end: [end.lat, end.lon],
    osm_url: 'https://www.openstreetmap.org/relation/' + rel.id,
    description: t.description || null,
  });
}

tracks.sort((a, b) => b.distance_km - a.distance_km);
writeFileSync(join(OUT, 'index.json'), JSON.stringify({ generated: new Date().toISOString(), count: tracks.length, tracks }, null, 0));
const byCounty = {};
for (const t of tracks) byCounty[t.county] = (byCounty[t.county] || 0) + 1;
console.log('tracks', tracks.length);
console.log(Object.entries(byCounty).sort((a,b)=>b[1]-a[1]).slice(0,12).map(x=>x[0]+':'+x[1]).join(' '));

