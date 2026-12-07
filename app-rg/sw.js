// Service Worker PWA gov.br - RG Digital (CIN)
const CACHE_NAME = 'rg-digital-govbr-v3';
const ASSETS_TO_CACHE = [
    '/app-rg/index.html',
    '/app-rg/manifest.json?v=1',
    '/app-rg/govbr-splash.jpg?v=2',
    '/app-rg/govbr-banner-bg.jpg?v=1',
    '/app-rg/icon-192.png?v=1',
    '/app-rg/icon-512.png?v=1',
    '/app-rg/favicon.png?v=1'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(ASSETS_TO_CACHE).catch(() => {}))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.map((key) => (key !== CACHE_NAME ? caches.delete(key) : null))))
            .then(() => clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;
    event.respondWith(
        fetch(event.request).catch(() =>
            caches.match(event.request).then((cached) => cached || caches.match('/app-rg/index.html'))
        )
    );
});
