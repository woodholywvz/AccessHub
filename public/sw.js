const cacheName = 'accesshub-shell-v16';
const shell = [
  '/', '/style.css', '/app.mjs', '/i18n.mjs', '/ui.mjs', '/demo.mjs', '/routing.mjs',
  '/discover.mjs', '/city-map.mjs', '/place.mjs', '/account.mjs', '/editor.mjs', '/plan-geometry.mjs',
  '/plan-zoom.mjs',
  '/app.webmanifest', '/assets/icon-180.png', '/assets/icon-192.png', '/assets/icon-512.png',
  '/assets/manrope-latin-wght-normal.woff2',
  '/assets/manrope-latin-ext-wght-normal.woff2', '/assets/manrope-cyrillic-wght-normal.woff2',
  '/assets/manrope-cyrillic-ext-wght-normal.woff2'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('accesshub-shell-') && key !== cacheName).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !shell.includes(url.pathname)) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(cacheName).then(cache => cache.put(url.pathname, copy)));
      return response;
    }
    return caches.match(url.pathname).then(cached => cached || response);
  }).catch(() => caches.match(url.pathname).then(cached => cached || Response.error())));
});
