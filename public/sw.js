/* حبرة — service worker
   VERSION بيتولّد آليًا من scripts/stamp-sw.mjs قبل كل ديبلوي (هاش محتوى الملفات)،
   فبايتات الملف ده بتتغير مع كل نشر والمتصفح بيعمل install جديد لوحده. */
const VERSION = "hebra-c9ead761d4"; // STAMP: يتكتب أوتوماتيك — متعدلوش بإيدك
const SHELL = "shell-" + VERSION;
const IMGS = "imgs-" + VERSION;
const DATA = "data-" + VERSION;
const NET_TIMEOUT = 4000;

const SHELL_FILES = [
  "/", "/index.html", "/products", "/products.html", "/product.html",
  "/cart.html", "/checkout.html", "/custom.html", "/track.html",
  "/about.html", "/shipping.html", "/returns.html", "/faq.html", "/privacy.html",
  "/contact.html", "/404.html", "/offline.html", "/admin.html",
  "/assets/styles.css", "/assets/app.js", "/assets/data.js",
  "/img/logo.svg", "/img/icon.svg", "/img/icon-192.png", "/img/icon-512.png",
  "/img/icon-maskable-512.png", "/img/apple-touch-icon-180.png", "/img/apple-touch-icon.png",
  "/manifest.json", "/admin-manifest.json"
];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    // كل ملف لوحده: لو واحد فشل ما يوقفش التثبيت
    await Promise.all(SHELL_FILES.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.endsWith(VERSION)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (e) => {
  if (e.data === "skip-waiting") self.skipWaiting();
});

async function networkFirst(req, cacheName, timeoutMs) {
  const cache = await caches.open(cacheName);
  try {
    const res = await (timeoutMs
      ? Promise.race([
          fetch(req),
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs)),
        ])
      : fetch(req));
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone());
  return res;
}

/* stale-while-revalidate: اخدم من الكاش فورًا وحدّث في الخلفية */
async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const net = fetch(req, { cache: "no-cache" })
    .then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; })
    .catch(() => null);
  if (hit) { return hit; }
  const res = await net;
  if (res) return res;
  return Response.error();
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // الصفحات: شبكة أولًا، وبعدها كاش، وبعدها offline
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL);
      try {
        const res = await Promise.race([
          fetch(req),
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), NET_TIMEOUT)),
        ]);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        const hit = (await cache.match(req)) || (await cache.match(url.pathname)) || (await cache.match(url.pathname + ".html"));
        if (hit) return hit;
        return (await cache.match("/offline.html")) || Response.error();
      }
    })());
    return;
  }

  // أي حاجة تحت /api/admin ممنوع تتخزن في الكاش (أوردرات وبيانات عملاء)
  if (url.pathname.startsWith("/api/admin/")) return;

  if (url.pathname.startsWith("/api/")) {
    e.respondWith(networkFirst(req, DATA).catch(() => new Response(JSON.stringify({ ok: false, offline: true }), { headers: { "content-type": "application/json" } })));
    return;
  }

  // الصور: كاش أولًا
  if (/\.(png|jpe?g|webp|svg|gif|avif)$/i.test(url.pathname)) {
    e.respondWith(cacheFirst(req, IMGS));
    return;
  }

  // CSS/JS/الخطوط: stale-while-revalidate
  if (/\.(css|js|woff2?|ttf)$/i.test(url.pathname) || url.hostname.includes("fonts.g")) {
    e.respondWith(staleWhileRevalidate(req, SHELL));
    return;
  }
});
