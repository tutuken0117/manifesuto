// オフライン対応：つながる時は常に最新版を取得して控えを更新し、つながらない時だけ控えを使う
const CACHE_PREFIX = 'manifesuto-';
const CACHE = CACHE_PREFIX + 'v1';
const FILES = ['./', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
const TIMEOUT_MS = 5000;

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  // 同じドメインの別アプリの控えは消さない
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  // 郵便番号検索などの外部通信には関与しない
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  const root = new URL('./', self.location).href;
  const path = req.url.split(/[?#]/)[0];
  const isPage = path === root || path === root + 'index.html';
  const key = isPage ? root : path;
  if (!isPage && !FILES.some(f => new URL(f, root).href === path)) return;

  const network = fetch(req.url, { cache: 'no-cache' }).then(async res => {
    if (res.ok && !res.redirected) {
      const c = await caches.open(CACHE);
      await c.put(key, res.clone());
    }
    return res;
  });
  e.waitUntil(network.catch(() => {}));

  e.respondWith((async () => {
    const cached = await (await caches.open(CACHE)).match(key);
    if (!cached) return network;
    // 回線が極端に遅い時・サーバーエラーの時も控えで開く
    const timeout = new Promise(r => setTimeout(() => r(cached), TIMEOUT_MS));
    const live = network.then(r => (r.ok ? r : cached), () => cached);
    return Promise.race([live, timeout]);
  })());
});
