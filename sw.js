// Offline support: the app shell is cached on install; fonts are cached the first time they load.
// Bump VERSION whenever a shell file changes so phones pick up the new version.
const VERSION = 'kartei-v2';
const SHELL = [
  './', './index.html', './css/styles.css', './js/app.js', './js/logic.js', './js/store.js', './js/ai.js', './js/auth.js', './js/config.js',
  './vendor/supabase-2.120.0.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Never cache AI or database calls.
  if (url.hostname.endsWith('anthropic.com') || url.hostname.endsWith('openai.com') || url.hostname.endsWith('supabase.co')) return;

  if (url.origin === location.origin) {
    // Network first for the app itself, so updates arrive; cache when offline.
    // Links from confirmation and reset emails carry ?code=, which is not cached.
    e.respondWith(fetch(e.request)
      .then((res) => {
        if (res.ok && !url.search) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))));
  } else if (url.hostname.endsWith('googleapis.com') || url.hostname.endsWith('gstatic.com')) {
    // Fonts: cache first.
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    })));
  }
});
