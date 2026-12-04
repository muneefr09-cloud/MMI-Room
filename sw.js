/* Offline cache for MMI Room. Bump VERSION when any file changes so phones pick up the new copy. */
const VERSION = 'mmi-room-v4';
const FILES = [
  './', 'index.html', 'app.js', 'sync.js', 'sync-config.js', 'manifest.webmanifest',
  'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'apple-touch-icon-120.png', 'apple-touch-icon-152.png', 'apple-touch-icon-167.png', 'apple-touch-icon-180.png',
  'content.json', 'content.stub.json',
  'packs/general.json', 'packs/qmul.json', 'packs/edinburgh.json', 'packs/manchester.json', 'packs/st-andrews.json',
  'decks/index.json', 'decks/current.json', 'decks/ethics-data.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

/* cache first (works on a train with no signal), refreshed from the network in the background */
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
  }));
});
