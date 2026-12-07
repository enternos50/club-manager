// Service worker : l'app reste jouable hors connexion une fois chargée.
// Modèle complété à la construction (voir vite.config.ts) : liste des fichiers et version.
const CACHE = 'club-manager-__VERSION__';
const BASE = __FICHIERS__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // page : réseau d'abord (pour recevoir les mises à jour), cache sinon
    e.respondWith(
      fetch(req)
        .then((r) => { const copie = r.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copie)); return r; })
        .catch(() => caches.match('./index.html', { ignoreVary: true })),
    );
    return;
  }
  // fichiers (noms avec empreinte) : cache d'abord
  e.respondWith(
    caches.match(req, { ignoreVary: true, ignoreSearch: false }).then((trouve) => trouve || fetch(req).then((r) => {
      if (r.ok) { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(req, copie)); }
      return r;
    })),
  );
});
