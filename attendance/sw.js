/* =========================================================================
   TRESCON ENTERPRISES — QR ATTENDANCE SERVICE WORKER
   Handles offline caching for static assets and QR scanner library.
   ========================================================================= */

const CACHE = 'trescon-qr-v14';
const ASSETS = [
  './mobile.html',
  './mobile.js',
  './manifest.webmanifest'
];
const CDN_ASSETS = [
  'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS);
    for (const url of CDN_ASSETS) {
      try {
        const res = await fetch(url, { mode: 'cors' });
        if (res.ok) await cache.put(url, res);
      } catch (_) {}
    }
  })());
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;

  const url = new URL(e.request.url);
  /* Never cache Google Apps Script API requests */
  if (url.hostname.includes('script.google.com')) return;

  const isStaticAsset =
    url.origin === self.location.origin ||
    url.hostname.includes('unpkg.com');

  if (isStaticAsset) {
    e.respondWith(
      caches.match(e.request).then(cached => {
        const networkFetch = fetch(e.request)
          .then(res => {
            if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) {
              const copy = res.clone();
              caches.open(CACHE).then(c => c.put(e.request, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  e.respondWith(
    fetch(e.request).catch(async () => {
      const cached = await caches.match(e.request);
      if (cached) return cached;
      if (e.request.mode === 'navigate') {
        return caches.match('./mobile.html');
      }
      return new Response('', { status: 504, statusText: 'Offline' });
    })
  );
});
