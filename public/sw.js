/* حبرة — service worker (نسخة ٣: تحديث ذاتي)
   VERSION و BUILD بيتولّدوا آليًا من scripts/stamp-sw.mjs قبل كل ديبلوي،
   فبايتات الملف ده بتتغير مع كل نشر.
   القواعد:
   - الصفحات: شبكة أولًا، والكاش للطوارئ بس (مفيش صفحة قديمة تتخدم والتطبيق مفتوح على النت).
   - ملفات الواجهة (CSS/JS): بتيجي من الـHTML بـ?v=BUILD، فاسمها بيتغير مع كل بيلد،
     وده اللي بيمنع أي كاش قديم (حتى من نسخة قديمة من الـSW) إنه يخدم app.js قديم.
   - /api/admin و /api/* عمرهم ما بيتخزنوا في الكاش (بيانات عملاء وأوردرات).
   - عند التفعيل: كل كاش قديم بيتمسح، وكل صفحة مفتوحة بتتعاد تحميلها،
     فأي نسخة قديمة ماسكة التطبيق بتسلّم في نفس اللحظة. */
const VERSION = "hebra-d0ab1d6444";
const BUILD = "d0ab1d6444";
const SHELL = "shell-" + VERSION;
const IMGS = "imgs-" + VERSION;
const NET_TIMEOUT = 3500;
const V = "?v=" + BUILD;

const SHELL_FILES = [
  "/", "/index.html", "/products", "/products.html", "/product.html",
  "/cart.html", "/checkout.html", "/custom.html", "/track.html",
  "/about.html", "/shipping.html", "/returns.html", "/faq.html", "/privacy.html",
  "/contact.html", "/404.html", "/offline.html", "/manifest.json",
  "/build.json",
  "/assets/styles.css" + V, "/assets/app.js" + V, "/assets/data.js" + V,
  "/img/logo.svg", "/img/icon.svg", "/img/icon-192.png", "/img/icon-512.png",
  "/img/icon-maskable-512.png", "/img/apple-touch-icon-180.png", "/img/apple-touch-icon.png"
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
    // امسح أي كاش مش بتاع النسخة دي (حتى بتاع نسخ قديمة جدًا)
    const keep = [SHELL, IMGS];
    const keys = await caches.keys();
    const stale = keys.filter((k) => !keep.includes(k));
    await Promise.all(stale.map((k) => caches.delete(k)));
    await self.clients.claim();
    // لو كان فيه كاش قديم يبقى ده تحديث لتطبيق مثبّت: رجّع الصفحات المفتوحة
    // على النسخة الجديدة فورًا. أول زيارة (مفيش كاش قديم) ما بتحصلش فيها reload.
    if (stale.length) await reloadClients();
  })());
});

/* أي صفحة مفتوحة دلوقتي على نسخة قديمة تتعاد تحميلها بالنسخة الجديدة.
   لوحة التحكم بنستثنيها عشان ما نضيّعش شغل نصّه متعمل. */
async function reloadClients() {
  let list = [];
  try { list = await self.clients.matchAll({ type: "window", includeUncontrolled: true }); } catch (e) { return; }
  await Promise.all(list.map((c) => {
    try {
      const u = new URL(c.url);
      if (u.origin !== self.location.origin) return null;
      if (u.pathname.startsWith("/admin")) return null;
      return c.navigate(c.url).catch(() => {});
    } catch (e) { return null; }
  }));
}

self.addEventListener("message", (e) => {
  if (!e.data) return;
  if (e.data === "skip-waiting" || (e.data && e.data.type === "skip-waiting")) self.skipWaiting();
  if (e.data === "version" && e.source && e.source.postMessage) {
    try { e.source.postMessage({ type: "version", version: VERSION, build: BUILD }); } catch (err) {}
  }
});

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}

/* /api: شبكة بس. لو النت قطع نرجّع JSON واضح بدل ما نخدم رد قديم. */
async function apiOnly(req) {
  try {
    return await fetch(req, { cache: "no-store" });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, offline: true }), {
      status: 503,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
    });
  }
}

async function navFirst(req) {
  const cache = await caches.open(SHELL);
  const url = new URL(req.url);
  try {
    const res = await withTimeout(fetch(req, { cache: "no-store" }), NET_TIMEOUT);
    if (res && res.ok) {
      // نخزّن بالماس path بس، من غير ?v= ولا باراميترات
      cache.put(new Request(url.origin + url.pathname), res.clone()).catch(() => {});
    }
    return res;
  } catch (err) {
    const hit = (await cache.match(req)) ||
      (await cache.match(url.origin + url.pathname)) ||
      (await cache.match(url.origin + url.pathname + ".html")) ||
      (await cache.match("/index.html")) ||
      (await cache.match("/offline.html"));
    return hit || Response.error();
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
  return res;
}

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req, { cache: "no-store" });
    if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // بيانات العملاء والأوردرات: ممنوع تتخزن في الكاش نهائيًا
  if (sameOrigin && url.pathname.startsWith("/api/")) {
    e.respondWith(apiOnly(req));
    return;
  }

  if (req.mode === "navigate") {
    e.respondWith(navFirst(req));
    return;
  }

  if (!sameOrigin) return; // خطوط جوجل وأي حاجة برّه الموقع: سيبها للمتصفح

  if (/\.(png|jpe?g|webp|svg|gif|avif|ico)$/i.test(url.pathname)) {
    e.respondWith(cacheFirst(req, IMGS));
    return;
  }

  if (/\.(css|js|woff2?|ttf)$/i.test(url.pathname)) {
    // اللي جاي بـ?v= اسمه متغير مع كل بيلد، فالكاش-فرست آمن عليه
    if (url.search.indexOf("v=") !== -1) e.respondWith(cacheFirst(req, SHELL));
    else e.respondWith(networkFirst(req, SHELL));
    return;
  }

  if (url.pathname === "/build.json") {
    e.respondWith(networkFirst(req, SHELL));
  }
});
