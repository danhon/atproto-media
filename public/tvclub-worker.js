const cachePrefix = 'tv-club-offline-';
const cacheName = `${cachePrefix}v1`;
const offlinePage = '/tvclub/v1/offline.html';
const offlineAssets = [offlinePage, '/tvclub/v1/offline.css', '/tvclub/v1/pwa.js'];

self.addEventListener('install', event => {
  const requests = offlineAssets.map(path => new Request(path, {
    credentials: 'omit', cache: 'reload', redirect: 'error',
  }));
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(requests)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function fetchPage(request) {
  try {
    return await fetch(request);
  } catch {
    const offline = await caches.match(offlinePage, { cacheName });
    if (!offline) return Response.error();
    const headers = new Headers(offline.headers);
    headers.set('Cache-Control', 'no-store');
    return new Response(offline.body, { status: 503, headers });
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.href === url.origin + url.pathname && offlineAssets.includes(url.pathname)) {
    event.respondWith(caches.match(request, { cacheName }).then(cached => cached ?? fetch(request)));
  } else if (request.mode === 'navigate' && request.destination === 'document' && !url.pathname.endsWith('/oauth/callback')) {
    event.respondWith(fetchPage(request));
  }
});
