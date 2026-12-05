// Wasla service worker: keeps the app installable and usable on a weak network.
// Everything stays fresh while online (network first); the cache is only a fallback.
const V = 'wasla-v1';
const SHELL = [
  '/', '/index.html',
  '/redesign.css', '/entry.css',
  '/theme.js', '/app.js', '/groups.js', '/stories.js', '/audio.js', '/explore.js', '/links.js', '/keywrap.js',
  '/icons/icon-192.png', '/icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(V).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== V).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;
  // Never cache anything private or live.
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/a/')) return;
  if (url.pathname.startsWith('/voice/')) return;
  if (url.pathname.startsWith('/media/')) return;

  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        caches.open(V).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() =>
      caches.match(req, { ignoreSearch: false })
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('/') : null))
        .then((hit) => hit || new Response('انت مش متصل بالنت', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        }))
    )
  );
});
