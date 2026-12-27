// Keeps a full copy of the game on the phone, so it works offline.
// The build fills in the version and the file list. A new version downloads in the background
// and is used the next time the game opens.
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];
// The scope keeps the games on one site apart from each other.
const PREFIX = 'game:' + new URL(self.registration.scope).pathname + ':';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(PREFIX + VERSION);
    await cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== PREFIX + VERSION) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith((async () => {
    const cache = await caches.open(PREFIX + VERSION);
    const key = event.request.mode === 'navigate' ? './index.html' : event.request;
    return (await cache.match(key, { ignoreSearch: true })) || fetch(event.request);
  })());
});
