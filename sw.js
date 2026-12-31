const CACHE_NAME = 'swrm-shell-v5';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './dist/src/app.js',
  './dist/src/chart.js',
  './dist/src/export.js',
  './dist/src/heave.js',
  './dist/src/offline.js',
  './dist/src/physics.js',
  './dist/src/pipeline.js',
  './dist/src/simulator.js',
  './dist/src/sensors.js',
  './dist/src/storage.js',
  './dist/src/types.js',
  './dist/src/vision.js'
];

const OFFLINE_FALLBACK_HTML = `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>SWRM Offline</title>
<body style="background:#09131c;color:#e2e8f0;font-family:system-ui,sans-serif;padding:24px;">
  <h1>SWRM — Offline Mode</h1>
  <p>Cached app shell is unavailable. Reopen from the Home Screen icon or reload once in port.</p>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        SHELL_ASSETS.map(async (asset) => {
          try {
            const res = await fetch(new Request(asset, { cache: 'reload' }));
            if (res.ok) await cache.put(asset, res);
          } catch {
            // Ignore missing optional asset during install
          }
        })
      );
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('swrm-shell-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => {
        const networkFetch = fetch(request)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
            }
            return res;
          })
          .catch(() => null);
        return (
          cached ||
          networkFetch.then(
            (res) =>
              res ||
              new Response(OFFLINE_FALLBACK_HTML, {
                status: 503,
                headers: { 'Content-Type': 'text/html; charset=utf-8' },
              })
          )
        );
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return res;
      });
    })
  );
});
