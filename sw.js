// À changer à chaque nouvelle version : c'est ce qui prévient les applis déjà ouvertes.
const VERSION = 'v4';
const CACHE = 'patrimoine-' + VERSION;
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'calc.js', 'sync.js', 'config.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-180.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('patrimoine-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));

// Réseau d'abord ; la copie locale sert si le réseau échoue ou met plus de 4 secondes.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const local = async () => await cache.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? cache.match('index.html') : undefined);
    const net = fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok && !r.redirected) e.waitUntil(cache.put(e.request, r.clone())); return r; });
    const slow = new Promise(ok => setTimeout(ok, 4000)).then(local);
    try {
      const r = await Promise.race([net, slow.then(c => c || net)]);
      return r.ok ? r : (await local()) || r;
    } catch { return (await local()) || Response.error(); }
  })());
});
