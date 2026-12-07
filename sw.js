const CACHE_NAME = 'my-ai-diary-rize-v77';
const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './ai.js',
  './storage.js',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './assets/avatar-gemini.webp',
  './assets/skills/env_cli.webp',
  './assets/skills/mcp_proto.webp',
  './assets/skills/skill_mem.webp',
  './assets/skills/multi_agent.webp',
  './assets/skills/asin_research.webp',
  './assets/skills/wipo_brand.webp',
  './assets/skills/tiktok_trend.webp',
  './assets/skills/auto_radar.webp',
  './assets/skills/excel_clean.webp',
  './assets/skills/bitable_sync.webp',
  './assets/skills/bi_dashboard.webp',
  './assets/skills/stream_arch.webp',
  './assets/skills/doc_visual.webp',
  './assets/skills/web_game.webp',
  './assets/skills/pwa_ship.webp',
  './assets/skills/ai_native.webp',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/data/')) {
    event.respondWith(
      fetch(event.request).catch(() => caches.match(event.request))
    );
    return;
  }
  // Network-first for HTML/JS/CSS so mobile PWA always gets latest UI immediately
  const isCode =
    event.request.mode === 'navigate' ||
    /\.(html|js|css|json)$/i.test(url.pathname) ||
    url.pathname.endsWith('/');
  if (isCode) {
    event.respondWith(
      fetch(event.request, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }
  // Cache-first for static images/icons
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
