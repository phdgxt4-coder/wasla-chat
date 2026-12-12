// Wasla service worker: keeps the app installable and fast on weak networks.
const V = 'wasla-v97';
const MEDIA_CACHE = 'wasla-media-v2';
const MAX_MEDIA_ENTRIES = 80;
const SHELL = [
  '/', '/index.html', '/tokens.css', '/responsive.css', '/sections.css', '/palette.css', '/auth.css', '/chat.css', '/report.css', '/profile.css', '/games.css?v=2', '/polish.css?v=3', '/explore.css', '/ui.css', '/ui.js', '/personality.css', '/art/i-warn.svg', '/art/i-bubble.svg', '/art/hoopoe-letter.svg', '/art/hoopoe-search.svg', '/redesign.css', '/modern.css', '/entry.css', '/theme.js', '/lang.js', '/media.js',
  '/pwa.js', '/push.js', '/sw.js', '/manifest.webmanifest', '/features.js', '/chat-recovery.js', '/chat-rows.js', '/jump-new.js', '/app.js?v=games-square2', '/audio.js', '/explore.js', '/links.js', '/keywrap.js',
  '/reels.html', '/reels-page.js', '/perf.css', '/perf.js', '/icons/icon-192.png', '/icons/icon-512.png', '/offline.html'
];

function isMediaRequest(req, url) {
  if (req.method !== 'GET' || req.headers.has('range')) return false;
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/voice/') || url.pathname.startsWith('/media/')) return false;
  return url.pathname.startsWith('/uploads/') || /\.(?:avif|gif|jpe?g|png|webp|mp4|m4v|mov|webm)(?:$|\?)/i.test(url.pathname);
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

// Web Push: the sender's name only. Message text is encrypted end to end and never leaves the server.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = {}; }
  const title = (d && d.title) || 'وصلة';
  const body = (d && d.body) || 'عندك رسالة جديدة';
  const isCall = !!(d && d.call);
  const tag = (d && d.tag) || 'wasla';
  e.waitUntil((async () => {
    // المكالمة خلصت (قبول/رفض/إلغاء/مهلة): نقفل إشعار الرنين اللي على الشاشة
    if (d && d.t === 'call_end') {
      try {
        const list = await self.registration.getNotifications();
        for (const n of list) if (n.tag === tag) n.close();
      } catch (_) { /* مفيش إشعارات */ }
      return;
    }
    // مكالمة والتطبيق قدام المستخدم في تاب ظاهر: الشيت بيظهر جوه الصفحة، فمفيش إشعار زيادة.
    // لو التاب في الخلفية أو الشاشة مقفولة، الإشعار هو اللي بيوصل للمستخدم.
    if (isCall) {
      try {
        const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (list.some((c) => c.visibilityState === 'visible')) return;
      } catch (_) { /* نكمل ونطلع الإشعار */ }
    }
    await self.registration.showNotification(title, {
    body: body,
    tag: tag,
    // مكالمة داخلة: الإشعار بيفضل ظاهر وبيهز لحد ما يتداس عليه أو يتبدل بـ«مكالمة فائتة».
    renotify: isCall,
    requireInteraction: isCall,
    vibrate: isCall ? [400, 200, 400, 200, 400] : undefined,
    dir: 'rtl',
    lang: 'ar',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    data: { url: (d && d.url) || '/' },
    });
  })());
});

// Tapping the notification focuses an open Wasla window and takes it to that conversation,
// or opens a new one on the same url.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      try {
        if (new URL(c.url).origin !== self.location.origin) continue;
        await c.focus();
        try { await c.navigate(target); } catch (_) { if (c.postMessage) c.postMessage({ type: 'wasla-open', url: target }); }
        return;
      } catch (_) { /* try the next window */ }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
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
      // وقت النشر، Railway بيرجّع صفحة خطأ إنجليزي بحالة 502/503. بدل ما المستخدم يشوفها،
      // بنعرض صفحة عربية بتقول إننا بنحدّث وهتحاول تاني لوحدها.
      if (req.mode === 'navigate' && res && res.status >= 500) {
        return caches.match('/offline.html').then((hit) => hit || res);
      }
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        caches.open(V).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() =>
      caches.match(req, { ignoreSearch: false })
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('/offline.html') : null))
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('/') : null))
        .then((hit) => hit || new Response('انت مش متصل بالنت', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        }))
  ));
});
