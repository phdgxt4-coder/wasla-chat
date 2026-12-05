// Wasla service worker: keeps the app installable and fast on weak networks.
const V = 'wasla-v7';
const MEDIA_CACHE = 'wasla-media-v1';
const MAX_MEDIA_ENTRIES = 80;
const SHELL = [
  '/', '/index.html', '/redesign.css', '/modern.css', '/entry.css', '/theme.js', '/media.js',
  '/pwa.js', '/sw.js', '/manifest.webmanifest', '/app.js', '/groups.js', '/stories.js', '/audio.js', '/explore.js', '/links.js', '/keywrap.js',
  '/reels.js', '/tags.js', '/reels.html', '/reels-page.js', '/perf.css', '/perf.js', '/icons/icon-192.png', '/icons/icon-512.png'
];

function isMediaRequest(req, url) {
  if (req.method !== 'GET' || req.headers.has('range')) return false;
  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/voice/') || url.pathname.startsWith('/media/')) return false;
    return url.pathname.startsWith('/uploads/') || /\.(?:avif|gif|jpe?g|png|webp|mp4|m4v|mov|webm)(?:$|\?)/i.test(url.pathname);
  }
  return url.hostname === 'res.cloudinary.com' && /\/(?:image|video)\/upload\//.test(url.pathname);
}

function cacheableMedia(res) {
  if (!res || res.status !== 200) return false;
  const type = (res.headers.get('content-type') || '').toLowerCase();
  const cacheControl = (res.headers.get('cache-control') || '').toLowerCase();
  return (type.startsWith('image/') || type.startsWith('video/')) && !cacheControl.includes('no-store') && !cacheControl.includes('private');
}

async function trimMediaCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_MEDIA_ENTRIES) return;
  await Promise.all(keys.slice(0, keys.length - MAX_MEDIA_ENTRIES).map((key) => cache.delete(key)));
}

async function updateMedia(cache, req) {
  const res = await fetch(req);
  if (cacheableMedia(res)) {
    await cache.put(req, res.clone());
    await trimMediaCache(cache);
  }
  return res;
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(V).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== V && k !== MEDIA_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'CLEAR_MEDIA_CACHE') {
    e.waitUntil(caches.delete(MEDIA_CACHE));
  }
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }

  if (isMediaRequest(req, url)) {
    e.respondWith(
      caches.open(MEDIA_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const refresh = updateMedia(cache, req).catch(() => null);
        if (hit) {
          e.waitUntil(refresh);
          return hit;
        }
        const fresh = await refresh;
        return fresh || new Response('', { status: 504, statusText: 'Media unavailable' });
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;
  // Never cache private APIs, encrypted attachments, or range requests.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/a/') || url.pathname.startsWith('/voice/') || url.pathname.startsWith('/media/') || req.headers.has('range')) return;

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
  ));
});
