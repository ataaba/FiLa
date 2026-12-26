// Service worker minimal : met en cache l'application et les réponses GET réussies.
// Le réseau est essayé d'abord ; le cache sert de secours hors ligne.
const VERSION = 'fila-v2';
const COQUILLE = ['/', '/index.html', '/manifest.webmanifest', '/logo.svg', '/logo-mark.svg', '/icon-192.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((cles) => Promise.all(cles.filter((c) => c !== VERSION).map((c) => caches.delete(c)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('/index.html'))),
  );
});
