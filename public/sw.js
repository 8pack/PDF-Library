// Shows a helpful Personal PDF Library page when the installed app is opened before the helper is running. Nothing else is cached.
const PAGE = '/offline.html';
self.addEventListener('install', (e) => { e.waitUntil(caches.open('offline-1').then((c) => c.add(PAGE))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match(PAGE))); });
