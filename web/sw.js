const V = 'th-1';
const SHELL = ['./','./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./data/index.json','./data/routes.geojson','./data/photos.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (url.pathname.indexOf('/data/gpx/') !== -1) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => {
      const cl = res.clone(); caches.open(V).then((c) => c.put(req, cl)); return res;
    })));
    return;
  }

  if (url.pathname.indexOf('/data/') !== -1) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((cached) => {
      const net = fetch(req).then((res) => {
        const cl = res.clone(); caches.open(V).then((c) => c.put(req, cl)); return res;
      }).catch(() => cached);
      return cached || net;
    }));
    return;
  }

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const cl = res.clone(); caches.open(V).then((c) => c.put('./index.html', cl)); return res;
    }).catch(() => caches.match('./index.html')));
    return;
  }

  e.respondWith(caches.match(req).then((r) => r || fetch(req)));
});

