const CACHE_NAME = 'lpk-tec-pwa-v28-prod';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './qr.js',
  './demo-data.js',
  './tec-excel-data.js',
  './app.js',
  './manifest.json',
  './icons/logo-tec.jpg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Jangan cache request API / Supabase / non-GET
  if (req.method !== 'GET' || req.url.includes('/api/v1/') || req.url.includes('supabase.co')) return;

  // Network-first agar HP/PWA selalu mengambil versi terbaru otomatis (fallback ke cache saat offline)
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
