// Offline support: network-first for the app shell, cache-first for the dictionary
const CACHE = 'slovni-ruleta-v5';
const CORE = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest', 'icon.svg',
  'js/main.js', 'js/ui.js', 'js/data.js', 'js/store.js', 'js/audio.js', 'js/dict.js',
  'js/icons.js', 'js/fx.js', 'js/progress.js', 'js/meta.js', 'js/cloud.js', 'js/board.js', 'js/admin.js',
  'data/words.txt', 'data/hints.json', 'data/common.txt',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (url.origin !== location.origin && !fonts) return;

  // dictionary + fonts rarely change: cache first
  if (fonts || url.pathname.includes('/data/')) {
    e.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((res) => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
      return res;
    })));
    return;
  }
  // app shell: fresh when online, cached when offline
  e.respondWith(fetch(request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(request, copy)); }
    return res;
  }).catch(() => caches.match(request).then((hit) => hit || caches.match('index.html'))));
});
