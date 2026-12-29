// The website without a connection: the page itself is kept in the browser. Folders are on the visitor's device already.
// The build puts what to keep in FILES, and a name that changes whenever one of them does in VERSION.
const VERSION = '__VERSION__', KEPT = '__KEPT__', FILES = [/* FILES */];
const FRESH = /^\/(default-data\/(index|tags)\.json|manifest\.webmanifest)$/, WHEN_USED = /^\/(pdfjs-[^/]+|ocr)\//;
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: f.startsWith('/assets/') ? 'default' : 'reload' }))))));
// A new version takes over once the tabs with the old one are closed, so each page always finds its own files.
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== VERSION && k !== KEPT) await caches.delete(k); await self.clients.claim(); })()));
const kept = async (path) => (await (await caches.open(VERSION)).match(path)) ?? (await caches.open(KEPT)).match(path);
/** From the internet, or what was kept if that fails or takes too long. */
async function fresh(request, path) {
  const net = fetch(request), old = await kept(path);
  if (!old) return net;
  const slow = new Promise((r) => setTimeout(r, 5000, old));
  return Promise.race([net.then((r) => (r.status < 500 ? r : old), () => old), slow]);
}
async function first(request, path) {
  const old = await kept(path);
  if (old) return old;
  const r = await fetch(request);
  if (r.status === 200 && WHEN_USED.test(path)) { const copy = r.clone(); caches.open(KEPT).then((c) => c.put(path, copy)).catch(() => {}); }
  return r;
}
self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('range') || url.pathname.startsWith('/default/')) return;
  if (request.mode === 'navigate') { if (url.pathname === '/') e.respondWith(fresh(request, '/')); } else e.respondWith((FRESH.test(url.pathname) ? fresh : first)(request, url.pathname));
});
