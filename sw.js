// Primero la red (para ver tus cambios); si no hay, la copia guardada
const CACHE = 'veronica';
const BASE = ['./', 'index.html', 'style.css', 'app.js', 'manifest.json', 'icono-192.png', 'icono-512.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const p = e.request;
  if (p.method !== 'GET' || p.headers.has('range') || !p.url.startsWith(self.location.origin)) return;
  e.respondWith(fetch(p, { cache: 'no-cache' }).then(r => {
    if (r.status === 200) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(p, copia)); }
    return r;
  }).catch(() => caches.match(p)));
});
