#!/usr/bin/env node
// Decode XML entities in index.json fields (idempotent).
import { readFileSync, writeFileSync } from 'node:fs';
const P = new URL('../data/index.json', import.meta.url).pathname;
const j = JSON.parse(readFileSync(P, 'utf8'));
function dec(s) {
  if (typeof s !== 'string') return s;
  return s.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
}
let changed = 0;
for (const t of j.tracks) {
  for (const k of ['name', 'description', 'ref', 'county']) {
    const v = dec(t[k]);
    if (v !== t[k]) { t[k] = v; changed++; }
  }
}
writeFileSync(P, JSON.stringify(j, null, 0));
console.log('decoded fields', changed);

