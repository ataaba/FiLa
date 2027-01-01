// Service worker : l'application s'ouvre sans réseau, avec les pages publiques déjà consultées.
// Le réseau est essayé d'abord ; le cache sert de secours.
const COQUILLE = 'fila-v3';
const PUBLIC = 'fila-public-v3';
const PUBLIC_MAX = 120;
const FICHIERS = ['/manifest.webmanifest', '/logo.svg', '/logo-mark.svg', '/icon-192.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(COQUILLE);
    await cache.addAll(FICHIERS);
    // Les fichiers de l'application sont déjà chargés quand le service worker s'installe : on les garde ici.
    const page = await fetch('/', { cache: 'no-cache' });
    const html = await page.clone().text();
    await cache.put('/', page);
    await cache.addAll([...new Set(html.match(/\/assets\/[^"']+/g) ?? [])]);
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((cles) => Promise.all(cles.filter((c) => c !== COQUILLE && c !== PUBLIC).map((c) => caches.delete(c)))),
  );
  self.clients.claim();
});

async function garder(nom, req, res) {
  const cache = await caches.open(nom);
  await cache.put(req, res);
  if (nom !== PUBLIC) return;
  const cles = await cache.keys();
  await Promise.all(cles.slice(0, Math.max(0, cles.length - PUBLIC_MAX)).map((c) => cache.delete(c)));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || !url.protocol.startsWith('http')) return;
  const api = url.pathname.startsWith('/api/');
  if (!api && url.origin !== self.location.origin) return;
  // Une réponse liée à un compte n'est jamais gardée sur l'appareil. Une vidéo lue par morceaux non plus.
  if (req.headers.has('authorization') || req.headers.has('range')) return;

  const navigation = req.mode === 'navigate' && !api;
  const nom = api ? PUBLIC : COQUILLE;
  e.respondWith(
    fetch(req)
      .then((res) => {
        const prive = /no-store|private/.test(res.headers.get('cache-control') ?? '');
        if (res.status === 200 && res.type !== 'opaque' && !prive) {
          e.waitUntil(garder(nom, navigation ? '/' : req, res.clone()).catch(() => undefined));
        }
        return res;
      })
      .catch(async () => (await caches.match(navigation ? '/' : req)) ?? Response.error()),
  );
});
