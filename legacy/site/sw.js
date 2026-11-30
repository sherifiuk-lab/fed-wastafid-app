// فيد واستفيد - Service Worker
// يفتح التطبيق بسرعة حتى مع إنترنت ضعيف، ولا يتدخل في طلبات قاعدة البيانات (Supabase) أو أي موقع خارجي.
const CACHE = 'fw-shell-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(SHELL.map((u) => cache.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase والخطوط والفيديوهات الخارجية تمر بدون تدخل

  // الصفحة نفسها: من الشبكة أولاً (لتصل التحديثات فوراً)، ولو الشبكة بطيئة أو مقطوعة نفتح النسخة المحفوظة
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const netP = fetch(req).then((res) => {
        if (res && res.ok) cache.put('./index.html', res.clone()).catch(() => {});
        return res;
      });
      try {
        return await Promise.race([
          netP,
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))
        ]);
      } catch (e) {
        const saved = (await cache.match('./index.html')) || (await cache.match('./'));
        return saved || netP; // أول زيارة بدون نسخة محفوظة: ننتظر الشبكة
      }
    })());
    return;
  }

  // الأيقونات وملف التثبيت: من المحفوظ مع تحديث في الخلفية
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => cached);
    return cached || network;
  })());
});
