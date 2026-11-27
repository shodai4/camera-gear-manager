// カメリコ Service Worker（オフライン用キャッシュ）
const CACHE = 'cameriko-v4';
const ASSETS = [
  './', './index.html', './privacy.html', './terms.html', './support.html',
  './styles.css', './app.js', './core.js', './deck.js', './shops.js', './mount.js', './icloud.js', './images.js',
  './scanner.js', './admob.js', './export-file.js', './samples.js',
  './jan-database.js', './data/jan-part-1a.js', './data/jan-part-1b.js', './data/jan-part-1c.js',
  './data/jan-part-1d.js', './data/jan-part-2.js', './data/jan-part-3.js',
  './data/jan-part-4.js', './data/jan-part-5.js', './data/jan-part-6.js', './data/jan-part-7.js',
  './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  // バーコード読取（同梱。CDNからは読まないので、オフラインでも同じ手触りになる）
  './vendor/html5-qrcode.min.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// ネットワーク優先・失敗時キャッシュ（更新を届けつつオフラインでも開ける）
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // 商品画像・中継サーバー等はそのまま
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html'))),
  );
});
