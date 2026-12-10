#!/usr/bin/env node
// Build a cached photo index from Wikimedia Commons geosearch.
// Idempotent: skips ids already cached unless --refresh.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const D = new URL('../data/', import.meta.url).pathname;
const index = JSON.parse(readFileSync(D + 'index.json', 'utf8'));
const OUT = D + 'photos.json';
const refresh = process.argv.includes('--refresh');
let cache = { generated: null, byId: {} };
if (!refresh && existsSync(OUT)) {
  try { cache = JSON.parse(readFileSync(OUT, 'utf8')); } catch {}
}
cache.byId = cache.byId || {};
const UA = 'Trailhound/1.0 (personal hiking app; frankofoedu@gmail.com)';

const todo = index.tracks.filter((t) => t.name && !cache.byId[t.id]);
console.log('to fetch', todo.length, 'cached', Object.keys(cache.byId).length);

async function fetchOne(t) {
  const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=geosearch' +
    '&ggscoord=' + t.start[0] + '|' + t.start[1] + '&ggsradius=3000&ggslimit=6&ggsnamespace=6' +
    '&prop=imageinfo&iiprop=url|mime&iiurlwidth=240';
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('http ' + res.status);
  const j = await res.json();
  const pages = j.query && j.query.pages ? Object.values(j.query.pages) : [];
  const imgs = pages
    .map((p) => ({ info: p.imageinfo && p.imageinfo[0], title: p.title }))
    .filter((x) => x.info && x.info.thumburl && /jpeg|png/i.test(x.info.mime || ''))
    .map((x) => ({ thumb: x.info.thumburl, full: x.info.url, title: x.title }));
  return imgs;
}

let done = 0, withPhoto = 0, fails = 0;
const queue = [...todo];
async function worker() {
  while (queue.length) {
    const t = queue.shift();
    try {
      const imgs = await fetchOne(t);
      cache.byId[t.id] = imgs;
      if (imgs.length) withPhoto++;
    } catch (e) {
      fails++;
      cache.byId[t.id] = cache.byId[t.id] || [];
    }
    done++;
    if (done % 40 === 0) {
      writeFileSync(OUT, JSON.stringify(cache));
      console.log('done', done, '/', todo.length, 'with photo', withPhoto, 'fails', fails);
    }
    await new Promise((r) => setTimeout(r, 60));
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
cache.generated = new Date().toISOString();
writeFileSync(OUT, JSON.stringify(cache));
const n = Object.values(cache.byId).filter((a) => a && a.length).length;
console.log('finished:', n, 'trails with photos of', Object.keys(cache.byId).length, '| fails', fails);

