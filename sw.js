// Offline support: the app shell and the OCR engine are cached on first visit; everything else same-origin is cached as it is used.
const CACHE = 'drive-ops-v1.17';
// the database, sign-in and stored files must always be fetched fresh: a saved answer would show old data, also to the next person on this device
const API = /\/(auth|rest|storage|realtime|functions)\/v1\//;
const PRECACHE = ['/rom/', '/rom/manifest.webmanifest', '/rom/icon-192.png', '/rom/icon-512.png', '/rom/apple-touch-icon.png', '/rom/logo-spin.webp',
  '/rom/ocr/worker.min.js', '/rom/ocr/tesseract-core-lstm.wasm.js', '/rom/ocr/tesseract-core-simd-lstm.wasm.js', '/rom/ocr/tesseract-core-relaxedsimd-lstm.wasm.js', '/rom/ocr/deu.traineddata.gz'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(PRECACHE.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'rom-badge').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  const url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin || API.test(url.pathname)) return; // database, routing, geocoding, scan: network only
  if (r.mode === 'navigate') { // page: newest version when online, cached copy offline
    e.respondWith(fetch(r).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/rom/', copy)); return res; }).catch(() => caches.match('/rom/')));
    return;
  }
  // a file that is gone after a new version must not be cached as an HTML page (the server answers unknown paths with the app page):
  // only real answers of the right kind are kept, so a script is never replaced by HTML
  const wantsScript = /\.(js|mjs|css|wasm|gz)$/.test(new URL(r.url).pathname);
  e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => {
    const ct = res.headers.get('content-type') || '';
    if (res.ok && !(wantsScript && /text\/html/.test(ct))) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); }
    return res;
  })));
});

// the red number on the app icon while the app is closed: count on from what the app showed last
const BADGE_KEY = 'https://badge.rom.invalid/count'; // the same key as in src/services/alerts.ts (never requested over the network)
async function countUp() {
  try {
    if (!self.navigator.setAppBadge) return;
    const c = await caches.open('rom-badge');
    const hit = await c.match(BADGE_KEY);
    const last = hit ? await hit.text() : '0';
    if (last === 'off') return;
    const n = (Number(last) || 0) + 1;
    await c.put(BADGE_KEY, new Response(String(n)));
    await self.navigator.setAppBadge(n);
  } catch (_) { /* no badge on this device */ }
}

// Push messages (also when the app is closed): the server sends {title, body, tag}; a tap opens (or brings forward) the app
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { /* plain text */ }
  const call = String(d.tag || '').startsWith('call-');
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || 'ROM', { body: d.body || '', tag: d.tag, icon: '/rom/icon-192.png', badge: '/rom/icon-192.png', requireInteraction: call, ...(call ? { vibrate: [400, 200, 400, 200, 400] } : {}) }),
    countUp(),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => (cs.length ? cs[0].focus() : self.clients.openWindow('/rom/'))));
});
