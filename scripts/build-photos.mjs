#!/usr/bin/env node
// Cache photos for trailheads from Wikimedia Commons.
// Flags: --refresh (ignore cache), --retry-empty (re-query trails with no photos)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const D = new URL('../data/', import.meta.url).pathname;
const index = JSON.parse(readFileSync(D + 'index.json', 'utf8'));
const OUT = D + 'photos.json';
const refresh = process.argv.includes('--refresh');
const retryEmpty = process.argv.includes('--retry-empty');
let cache = { generated: null, byId: {} };
if (!refresh && existsSync(OUT)) { try { cache = JSON.parse(readFileSync(OUT, 'utf8')); } catch {} }
cache.byId = cache.byId || {};
const UA = 'Trailhound/1.0 (personal hiking app; frankofoedu@gmail.com)';

const todo = index.tracks.filter((t) => t.name && (
  !cache.byId[t.id] || (retryEmpty && Array.isArray(cache.byId[t.id]) && cache.byId[t.id].length === 0)
));
console.log('to fetch', todo.length, 'cached ids', Object.keys(cache.byId).length);

const BAD = /(map|diagram|logo|chart|plan|graph|svg|coat of arms|sign|plaque)/i;

function pick(pages) {
  return pages
    .map((p) => ({ info: p.imageinfo && p.imageinfo[0], title: p.title }))
    .filter((x) => x.info && x.info.thumburl && /jpeg|png/i.test(x.info.mime || ''))
    .filter((x) => !BAD.test(x.title || ''))
    .map((x) => ({ thumb: x.info.thumburl, full: x.info.url, title: x.title }));
}

async function geo(t) {
  const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=geosearch' +
    '&ggscoord=' + t.start[0] + '|' + t.start[1] + '&ggsradius=6000&ggslimit=10&ggsnamespace=6' +
    '&prop=imageinfo&iiprop=url|mime&iiurlwidth=240';
  const r = await fetch(u, { headers: { 'User-Agent': UA } });
  const j = await r.json();
  const pages = j.query && j.query.pages ? Object.values(j.query.pages) : [];
  return pick(pages);
}

async function byName(t) {
  const q = encodeURIComponent((t.name || '') + ' Ireland');
  const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search' +
    '&gsrsearch=' + q + '&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=240';
  const r = await fetch(u, { headers: { 'User-Agent': UA } });
  const j = await r.json();
  const pages = j.query && j.query.pages ? Object.values(j.query.pages) : [];
  return pick(pages);
}

let done = 0, got = 0, fails = 0;
const queue = [...todo];
async function worker() {
  while (queue.length) {
    const t = queue.shift();
    try {
      let imgs = await geo(t);
      if (!imgs.length) imgs = await byName(t);
      cache.byId[t.id] = imgs.slice(0, 3);
      if (imgs.length) got++;
    } catch (e) { fails++; }
    done++;
    if (done % 40 === 0) {
      writeFileSync(OUT, JSON.stringify(cache));
      console.log('done', done, '/', todo.length, 'new with photo', got, 'fails', fails);
    }
    await new Promise((r) => setTimeout(r, 70));
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
cache.generated = new Date().toISOString();
writeFileSync(OUT, JSON.stringify(cache));
const n = Object.values(cache.byId).filter((a) => a && a.length).length;
console.log('finished:', n, 'trails with photos of', Object.keys(cache.byId).length, '| fails', fails);

