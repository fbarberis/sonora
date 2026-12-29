const SHELL_CACHE = 'sonora-shell-v2';
const AUDIO_CACHE = 'sonora-offline-audio-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(['/', '/manifest.json', '/icon.svg']).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== AUDIO_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Network-first for artwork so newly enriched covers & artist portraits appear on all clients, with offline fallback
  if (url.pathname.startsWith('/artwork/')) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        try {
          const res = await fetch(event.request);
          if (res.ok) cache.put(event.request, res.clone()).catch(() => {});
          return res;
        } catch {
          return (await cache.match(event.request)) || Response.error();
        }
      })
    );
    return;
  }

  // Serve cached offline downloads if available
  if (url.pathname.startsWith('/api/download/')) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        return fetch(event.request);
      })
    );
    return;
  }

  // Never intercept live API / WebSocket / stream requests
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')) {
    return;
  }

  // Network-first for app shell so updates apply immediately
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok && event.request.method === 'GET') {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(event.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((m) => m || caches.match('/')))
  );
});
