const CACHE_NAME = 'vfr-spielplaner-v3.0.0';

// Alle statischen App-Dateien für schnelles Laden & Offline-Schutz
const STATIC_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './github-store.mjs',
  './logic.mjs',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Externe API-Aufrufe (z. B. GitHub API) direkt ans Netzwerk durchreichen
  if (url.origin !== location.origin) {
    return;
  }

  // Dynamische JSON-Daten (Spielpläne & Einstellungen) immer frisch vom Server holen,
  // nur bei komplettem Funkloch aus dem Cache bedienen
  if (url.pathname.endsWith('.json') && !url.pathname.endsWith('manifest.json')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // App-Dateien: Network-First mit Cache-Fallback
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
