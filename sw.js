// Offline-Unterstützung: immer zuerst frisch aus dem Netz laden, bei Funkloch aus dem Cache.
const CACHE = 'comeback-v9';
const SHELL = [
  './', 'index.html', 'app.css', 'config.js', 'data.js', 'core.js', 'food.js', 'train.js', 'run.js', 'weight.js', 'home.js', 'crew.js', 'family.js', 'sync.js', 'account.js', 'main.js',
  'icon.svg', 'icon-192.png', 'manifest.webmanifest', 'fonts/manrope-latin.woff2', 'fonts/manrope-latin-ext.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
