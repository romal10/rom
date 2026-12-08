// Offline support: the app shell and the OCR engine are cached on first visit; everything else same-origin is cached as it is used.
const CACHE = 'drive-ops-v54';
// the database, sign-in and stored files must always be fetched fresh: a saved answer would show old data, also to the next person on this device
const API = /\/(auth|rest|storage|realtime|functions)\/v1\//;
const PRECACHE = ['/rom/', '/rom/manifest.webmanifest', '/rom/icon-192.png', '/rom/icon-512.png', '/rom/apple-touch-icon.png',
  '/rom/ocr/worker.min.js', '/rom/ocr/tesseract-core-lstm.wasm.js', '/rom/ocr/tesseract-core-simd-lstm.wasm.js', '/rom/ocr/tesseract-core-relaxedsimd-lstm.wasm.js', '/rom/ocr/deu.traineddata.gz'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(PRECACHE.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
