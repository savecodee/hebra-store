/* ===== منطق المتجر: السلة، صفحة المنتج، التشيك أوت ===== */
const CART_KEY = "hebra_cart_v1";
const API_URL = "/api/order"; // نفس الدومين — يشتغل على Netlify وVercel

const fmt = (n) => `${String(Number(n).toLocaleString("en-US")).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d])} ج.م`;

/* البيانات من الـAPI (Blobs). لو الـAPI وقع، بنرجع لملفات الموقع. */
let dataError = false; // آخر محاولة تحميل للمنتجات فشلت
async function loadData() {
  dataError = false;
  try {
    const res = await fetch("/api/products", { cache: "no-store" });
    const out = await res.json();
    if (out && out.ok && Array.isArray(out.products)) {
      PRODUCTS.length = 0;
      out.products.forEach((p) => {
        if (!p.colors || !p.colors.length) p.colors = [{ id: "default", name: "زي الصورة", hex: "#15150F" }];
        if (!Array.isArray(p.sizes)) p.sizes = [];
        PRODUCTS.push(p);
      });
      try {
        const sres = await fetch("/api/settings", { cache: "no-store" });
        const sout = await sres.json();
        const st = sout && sout.settings;
        window.STORE_SETTINGS = st || {};
        if (st) {
          if (st.storeName) BRAND.name = st.storeName;
          if (st.shippingLine) SHIPPING_LINE = st.shippingLine;
          if (st.contact) BRAND.whatsapp = st.contact;
        }
      } catch (e) { /* settings اختيارية */ }
      return;
    }
    dataError = true; // السيرفر ردّ بس من غير قايمة منتجات
  } catch (e) { dataError = true; /* fallback */ }
  try {
    const res = await fetch("assets/prices.json", { cache: "no-store" });
    const prices = await res.json();
    PRODUCTS.forEach((p) => { if (prices[p.id]) p.price = prices[p.id].price; });
  } catch (e) {
    console.error("prices.json failed", e);
  }
}

const bidiSize = (t) => String(t == null ? "" : t).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]).replace(/([0-9\u0660-\u0669]+)\s*[\u00d7xX]\s*([0-9\u0660-\u0669]+)/g, "\u2066$1\u00d7$2\u2069");
const byId = (id) => PRODUCTS.find((p) => p.id === id);
const colorName = (p, cid) => (p.colors.find((c) => c.id === cid) || p.colors[0]).name;

/* ---------- السلة ---------- */
let droppedNames = [];
function readCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    const gone = arr.filter((l) => l && l.id && l.qty > 0 && !byId(l.id));
    if (gone.length) droppedNames = gone.map((l) => l.name || l.id);
    return arr.filter((l) => l && byId(l.id) && l.qty > 0);
  } catch (e) {
    return [];
  }
}
function writeCart(lines) {
  localStorage.setItem(CART_KEY, JSON.stringify(lines));
  paintCartBadge();
}
function lineKey(l) {
  return [l.id, JSON.stringify(l.opts || {}), l.customerImage || ""].join("|");
}
function lineUnit(l) {
  const p = byId(l.id);
  return (p ? p.price : 0) + (Number(l.extra) || 0);
}
function addToCart(line) {
  const cart = readCart();
  const key = lineKey(line);
  const found = cart.find((l) => lineKey(l) === key);
  if (found) found.qty = Math.min(MAX_QTY, found.qty + line.qty);
  else cart.push(line);
  writeCart(cart);
}
function setQty(key, qty) {
  let cart = readCart();
  cart = cart.map((l) => (lineKey(l) === key ? { ...l, qty } : l));
  cart = cart.filter((l) => l.qty > 0);
  writeCart(cart);
}
function removeLine(key) {
  writeCart(readCart().filter((l) => lineKey(l) !== key));
}
const cartCount = () => readCart().reduce((s, l) => s + l.qty, 0);
const IMG_FALLBACK = "/img/placeholder.svg";
const imgOf = (p) => (p && p.image ? p.image : IMG_FALLBACK);
const MAX_QTY = 10;
const maxQtyMsg = () => "الحد الأقصى " + arD(MAX_QTY) + " قطع — كلمنا على واتساب لو عايز أكتر.";
const showMaxNote = (where, msg) => {
  let n = document.getElementById("maxqty-note");
  if (!n) {
    n = document.createElement("p");
    n.id = "maxqty-note";
    n.className = "bundle-hint";
    n.setAttribute("role", "status");
    n.style.color = "#B3261E";
    (where || document.querySelector("main") || document.body).prepend(n);
  }
  n.textContent = msg || maxQtyMsg();
  clearTimeout(showMaxNote._t);
  showMaxNote._t = setTimeout(() => { if (n) n.textContent = ""; }, 5000);
};
const BUNDLES = () => {
  const b = (window.STORE_SETTINGS || {}).bundles;
  if (!b || b.enabled === false || !Array.isArray(b.tiers)) return [];
  return b.tiers.slice().sort((x, y) => y.qty - x.qty);
};
const bundlePct = (qty) => { const t = BUNDLES().find((x) => qty >= Number(x.qty)); return t ? Math.min(90, Math.max(0, Number(t.percent) || 0)) : 0; };
const lineGross = (l) => lineUnit(l) * l.qty;
const lineBundleSave = (l) => Math.round(lineGross(l) * bundlePct(l.qty) / 100);
const cartGross = () => readCart().reduce((s, l) => s + lineGross(l), 0);
const cartBundleSave = () => readCart().reduce((s, l) => s + lineBundleSave(l), 0);
const cartTotal = () => Math.max(0, cartGross() - cartBundleSave());

function flyToCart(fromEl) {
  try {
    if (!fromEl || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = document.querySelector(".cart-btn");
    if (!target) return;
    const a = fromEl.getBoundingClientRect(), b = target.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const dot = document.createElement("span");
    dot.className = "fly-dot";
    dot.style.left = (a.left + a.width / 2) + "px";
    dot.style.top = (a.top + a.height / 2) + "px";
    document.body.appendChild(dot);
    const dx = (b.left + b.width / 2) - (a.left + a.width / 2);
    const dy = (b.top + b.height / 2) - (a.top + a.height / 2);
    const anim = dot.animate([
      { transform: "translate3d(0,0,0) scale(1)", opacity: 1 },
      { transform: `translate3d(${dx * 0.55}px,${dy * 0.55 - 70}px,0) scale(.8)`, opacity: 1, offset: 0.55 },
      { transform: `translate3d(${dx}px,${dy}px,0) scale(.25)`, opacity: 0.15 }
    ], { duration: 640, easing: "cubic-bezier(.3,.7,.3,1)" });
    anim.onfinish = () => dot.remove();
    setTimeout(() => dot.remove(), 900);
  } catch (e) { /* الحركة اختيارية */ }
}

function popCartBadge() {
  document.querySelectorAll("[data-cart-count]").forEach((el) => {
    el.classList.remove("pop");
    void el.offsetWidth;
    el.classList.add("pop");
  });
}

function paintCartBadge() {
  document.querySelectorAll("[data-cart-count]").forEach((el) => {
    const n = cartCount();
    el.textContent = String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
    el.dataset.empty = n === 0 ? "true" : "false";
  });
}

/* ---------- عناصر مشتركة ---------- */
function productCard(p) {
  return `
  <article class="card reveal">
    <a class="card-media" href="product.html?id=${p.id}" aria-label="${p.name}">
      <img src="${imgOf(p)}" alt="${p.name}" loading="lazy" width="800" height="800">
    </a>
    <div class="card-body">
      <h3>${p.name}</h3>
      <p class="short">${p.short || p.productType || ""}</p>
      <div class="price-row">
        <div class="price">${Number(p.price) ? fmt(p.price) : "السعر قريب"}</div>
        <a class="card-link" href="product.html?id=${p.id}">شوف</a>
      </div>
    </div>
  </article>`;
}

/* ---------- الصفحة الرئيسية ---------- */
const KIND_LABELS = { "poster-film": "بوسترات — أفلام وكوميكس وموسيقى", "poster-typo": "بوسترات — تايبوغرافي", "poster-geo": "بوسترات — هندسي", cap: "كابات", "sticker-case": "ستيكرز وكفرات موبايل", tee: "تيشيرتات", mug: "مجات", other: "حاجات تانية" };
const kindLabel = (k) => {
  const list = ((window.STORE_SETTINGS || {}).kinds) || [];
  const f = list.find((x) => x.id === k);
  return (f && f.label) || KIND_LABELS[k] || "منتجات";
};
const homeState = { kind: "all", size: "", q: "", sort: "new" };

function optionValues(p, type) {
  const out = [];
  (p.options || []).forEach((g) => {
    const isSize = g.id === "size" || /مقاس/.test(g.label) || /size/i.test(g.id);
    if (type === "size" && isSize) g.values.forEach((v) => out.push(v.label));
  });
  if (type === "size" && !out.length && Array.isArray(p.sizes)) p.sizes.forEach((v) => out.push(v));
  return out;
}

function filteredProducts() {
  let list = PRODUCTS.slice();
  if (homeState.kind !== "all") list = list.filter((p) => (p.kind || "other") === homeState.kind);
  if (homeState.size) list = list.filter((p) => optionValues(p, "size").includes(homeState.size));
  if (homeState.q) {
    const q = homeState.q.trim().toLowerCase();
    list = list.filter((p) => (p.name + " " + (p.short || "") + " " + (p.desc || "")).toLowerCase().includes(q));
  }
  if (homeState.sort === "cheap") list.sort((a, b) => a.price - b.price);
  else if (homeState.sort === "expensive") list.sort((a, b) => b.price - a.price);
  return list;
}

const AR_D = "٠١٢٣٤٥٦٧٨٩";
const arD = (v) => String(v).replace(/\d/g, (d) => AR_D[+d]);
const countLabel = (n) => (n === 1 ? "منتج واحد" : n === 2 ? "منتجين" : n <= 10 ? `${arD(n)} منتجات` : `${arD(n)} منتج`);

function paintGrid() {
  const grid = document.getElementById("grid");
  if (!grid) return;
  const list = filteredProducts();
  if (!PRODUCTS.length) {
    if (dataError) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><h2>المنتجات مش راضية تحمّل</h2><p>النت فصل أو السيرفر ما ردّش. جرّب تاني، ولو ما اشتغلتش كلمنا على واتساب.</p><div class="empty-actions"><button class="btn btn-primary" type="button" data-retry>جرّب تاني</button><a class="btn" href="#" data-wa>كلمنا على واتساب</a></div></div>`;
      const retry = grid.querySelector("[data-retry]");
      if (retry) retry.addEventListener("click", async () => {
        retry.disabled = true;
        retry.textContent = "بنجرّب...";
        await loadData();
        applyBrand();
        paintCartBadge();
        paintGrid();
      });
    } else {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><h2>المنتجات بتنزل قريب</h2><p>بنجهّز أول دفعة. لو عندك تصميم عايز تطبعه، ابعتهولنا على واتساب.</p><a class="btn btn-primary" href="#" data-wa>كلمنا على واتساب</a></div>`;
    }
    document.querySelectorAll("[data-wa]").forEach((el) => { el.href = `https://wa.me/${BRAND.whatsapp}`; });
    return;
  }
  const full = !!document.getElementById("filters-bar");
  const homeLimit = document.body.dataset.page === "404" ? 3 : 8;
  const shown = full ? list : list.slice(0, homeLimit);
  const more = document.getElementById("see-all");
  if (more) more.textContent = PRODUCTS.length > 8 ? `شوف الـ${arD(PRODUCTS.length)} منتج` : "كل المنتجات";
  grid.innerHTML = shown.length
    ? shown.map(productCard).join("")
    : `<div class="empty" style="grid-column:1/-1"><h2>مفيش نتايج</h2><p>جرّب كلمة تانية أو شيل الفلتر.</p></div>`;
  grid.classList.remove("swap"); void grid.offsetWidth; grid.classList.add("swap");
  const banner = document.getElementById("cat-banner");
  if (banner) {
    const NAME = { "poster-film": "بوسترات أفلام", "poster-typo": "بوسترات تايبوغرافي", "poster-geo": "بوسترات هندسية", cap: "كابات", "sticker-case": "كفرات وستيكرات" };
    if (homeState.kind && homeState.kind !== "all") {
      banner.hidden = false;
      banner.innerHTML = `<b>${NAME[homeState.kind] || kindLabel(homeState.kind)}</b><span>${countLabel(list.length)} · شامل الشحن</span>`;
    } else banner.hidden = true;
  }
  initReveal();
}

function initHome() {
  const grid = document.getElementById("grid");
  if (!grid) return;
  const bar = document.querySelector(".searchbar");
  if (bar && !PRODUCTS.length) bar.hidden = true;
  const kinds = [...new Set(PRODUCTS.map((p) => p.kind || "other"))];
  const wantKind = new URLSearchParams(location.search).get("kind");
  if (wantKind && kinds.includes(wantKind) && !document.getElementById("filters-bar")) {
    location.replace("products.html?kind=" + encodeURIComponent(wantKind));
    return;
  }
  const sizeBox = document.getElementById("sizefilter");
  if (sizeBox) {
    const sizes = [...new Set(PRODUCTS.flatMap((p) => optionValues(p, "size")))];
    if (sizes.length > 1) {
      sizeBox.innerHTML = `<span class="filter-label">المقاس:</span>` + sizes.map((sz) => `<button class="chip" data-size="${sz}" aria-pressed="false">${sz}</button>`).join("");
      sizeBox.addEventListener("click", (e) => {
        const b = e.target.closest("button[data-size]");
        if (!b) return;
        const same = homeState.size === b.dataset.size;
        homeState.size = same ? "" : b.dataset.size;
        [...sizeBox.querySelectorAll("button")].forEach((c) => c.setAttribute("aria-pressed", String(!same && c === b)));
        paintGrid();
      });
    }
  }
  const catsBox = document.getElementById("cats-grid");
  if (catsBox) {
    const NAME = { "poster-film": "بوسترات أفلام", "poster-typo": "بوسترات تايبوغرافي", "poster-geo": "بوسترات هندسية", cap: "كابات", "sticker-case": "كفرات وستيكرات" };
    const sorted = kinds.slice().sort((x, y) =>
      PRODUCTS.filter((p) => p.kind === y).length - PRODUCTS.filter((p) => p.kind === x).length);
    catsBox.innerHTML = sorted.slice(0, 4).map((k, i) => {
      const list = PRODUCTS.filter((p) => p.kind === k);
      return `<a class="cat-card reveal" href="products.html?kind=${encodeURIComponent(k)}" style="--d:${i * 0.06}s">
        <span class="cat-media"><img src="${list[0] ? list[0].image : ""}" alt="" loading="lazy"></span>
        <span class="cat-body"><b>${NAME[k] || kindLabel(k)}</b><i>${countLabel(list.length)}</i></span>
      </a>`;
    }).join("");
    initReveal();
  }
  const filters = document.getElementById("filters");
  if (filters && kinds.length > 1) {
    filters.innerHTML = `<button class="chip" data-kind="all" aria-pressed="${homeState.kind === "all"}">الكل</button>` +
      kinds.map((k) => `<button class="chip" data-kind="${k}" aria-pressed="${homeState.kind === k}">${kindLabel(k)}</button>`).join("");
    filters.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-kind]");
      if (!b) return;
      [...filters.children].forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
      homeState.kind = b.dataset.kind;
      grid.classList.add("swapping");
      setTimeout(() => { paintGrid(); requestAnimationFrame(() => grid.classList.remove("swapping")); }, 170);
    });
  }
  const search = document.getElementById("search");
  if (search) {
    let t = null;
    search.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => { homeState.q = search.value; paintGrid(); }, 180);
    });
  }
  const sort = document.getElementById("sort");
  if (sort) sort.addEventListener("change", () => { homeState.sort = sort.value; paintGrid(); });
  paintGrid();
}

/* ---------- صفحة كل المنتجات ---------- */
function initProductsPage() {
  const bar = document.getElementById("filters-bar");
  if (!bar) return;
  const grid = document.getElementById("grid");
  const kinds = [...new Set(PRODUCTS.map((p) => p.kind || "other"))];
  const wantKind = new URLSearchParams(location.search).get("kind");
  if (wantKind && kinds.includes(wantKind)) homeState.kind = wantKind;

  const filters = document.getElementById("filters");
  if (filters) {
    filters.innerHTML = `<button class="chip" data-kind="all" aria-pressed="${homeState.kind === "all"}">الكل <span>${arD(PRODUCTS.length)}</span></button>` +
      kinds.map((k) => {
        const n = PRODUCTS.filter((p) => (p.kind || "other") === k).length;
        return `<button class="chip" data-kind="${k}" aria-pressed="${homeState.kind === k}">${kindLabel(k)} <span>${arD(n)}</span></button>`;
      }).join("");
    filters.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-kind]");
      if (!b) return;
      [...filters.children].forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
      homeState.kind = b.dataset.kind;
      paintGrid();
    });
  }

  const sizeBox = document.getElementById("sizefilter");
  const sizeRow = document.getElementById("sizerow");
  if (sizeBox) {
    const sizes = [...new Set(PRODUCTS.flatMap((p) => optionValues(p, "size")))];
    if (sizes.length > 1) {
      if (sizeRow) sizeRow.hidden = false;
      sizeBox.innerHTML = sizes.map((sz) => `<button class="chip" data-size="${sz}" aria-pressed="false">${bidiSize(sz)}</button>`).join("");
      sizeBox.addEventListener("click", (e) => {
        const b = e.target.closest("button[data-size]");
        if (!b) return;
        const same = homeState.size === b.dataset.size;
        homeState.size = same ? "" : b.dataset.size;
        [...sizeBox.querySelectorAll("button")].forEach((c) => c.setAttribute("aria-pressed", String(!same && c === b)));
        paintGrid();
      });
    }
  }

  const search = document.getElementById("search");
  if (search) {
    let t = null;
    search.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => { homeState.q = search.value; paintGrid(); }, 180);
    });
  }
  const sort = document.getElementById("sort");
  if (sort) sort.addEventListener("change", () => { homeState.sort = sort.value; paintGrid(); });

  const line = document.getElementById("result-line");
  const paintLine = () => {
    if (!line) return;
    const n = filteredProducts().length;
    line.textContent = `${countLabel(n)} · الشحن مشمول في السعر · التوصيل ٣–٥ أيام`;
  };
  new MutationObserver(paintLine).observe(grid, { childList: true });
  paintLine();
  paintGrid();
}

/* ---------- تتبع الطلب ---------- */
function initTrack() {
  const btn = document.getElementById("t-go");
  if (!btn) return;
  const err = document.getElementById("t-err");
  const out = document.getElementById("t-result");
  const labels = { new: "اتسجل وبنأكده", confirmed: "متأكد", shipped: "اتشحن", delivered: "وصل", cancelled: "ملغي", deposit_pending: "عربون مستني تأكيد", deposit_paid: "عربون مدفوع — بدأنا التنفيذ" };
  const run = async () => {
    const orderNo = document.getElementById("t-no").value.trim();
    const phone4 = document.getElementById("t-phone").value.replace(/\D/g, "").slice(-4);
    err.hidden = true; out.hidden = true;
    if (!orderNo || phone4.length < 4) { err.textContent = "اكتب رقم الطلب وآخر ٤ أرقام."; err.hidden = false; return; }
    btn.disabled = true; btn.textContent = "بندوّر…";
    try {
      const r = await fetch(`/api/track?orderNo=${encodeURIComponent(orderNo)}&phone4=${phone4}`);
      const j = await r.json();
      if (!j.ok) {
        err.textContent = j.error === "not-found" ? "مفيش طلب بالرقم ده." : j.error === "wrong-phone" ? "آخر ٤ أرقام مش مطابقة." : "جرّب تاني بعد شوية.";
        err.hidden = false;
      } else {
        const o = j.order;
        out.innerHTML = `
          <div class="panel" style="background:#FFFDF8">
            <div class="row" style="display:flex;justify-content:space-between;align-items:center;gap:10px">
              <b>${o.orderNo}</b><span class="status-pill">${labels[o.status] || o.status}</span>
            </div>
            <p style="font-size:13px;color:var(--ink-soft);margin-top:6px">${new Date(o.createdAt).toLocaleString("ar-EG")}</p>
            <div style="font-size:13.5px;margin:10px 0">${o.items.map((i) => `• ${i.name}${i.size ? " (" + arD(i.size) + ")" : ""} × ${arD(i.qty)}`).join("<br>")}</div>
            ${o.hasImage ? '<p style="font-size:13px;color:var(--ink-soft)">صورة العميل: مرفوعة</p>' : ""}
            <b>${fmt(o.total)}</b> — دفع عند الاستلام
          </div>`;
        out.hidden = false;
      }
    } catch (e) {
      err.textContent = "مش قادرين نوصل للسيرفر دلوقتي."; err.hidden = false;
    }
    btn.disabled = false; btn.textContent = "اعرف حالة الطلب";
  };
  btn.onclick = run;
  const params = new URLSearchParams(location.search);
  if (params.get("order")) { document.getElementById("t-no").value = params.get("order"); }
  if (params.get("phone4")) { document.getElementById("t-phone").value = params.get("phone4"); run(); }
}

/* ---------- صفحة المنتج ---------- */
function initProduct() {
  const root = document.getElementById("pdp");
  if (!root) return;
  if (!PRODUCTS.length) {
    root.innerHTML = `<div class="empty"><h2>المنتج مش متاح دلوقتي</h2><p>بنحدّث المنتجات. ارجع للمتجر أو كلمنا على واتساب.</p><a class="btn btn-primary" href="index.html">رجوع للمتجر</a></div>`;
    return;
  }
  const id = new URLSearchParams(location.search).get("id") || "";
  const p = byId(id) || PRODUCTS[0];
  document.title = `${p.name} — ${BRAND.name}`;

  const groups = (p.options && p.options.length)
    ? p.options
    : [
        ...(p.colors.length > 1 ? [{ id: "color", label: "اللون", values: p.colors.map((c) => ({ id: c.id, label: c.name, extra: 0, hex: c.hex })) }] : []),
        ...(p.sizes.length ? [{ id: "size", label: "المقاس", values: p.sizes.map((x) => ({ id: x, label: x, extra: 0 })) }] : [])
      ];
  const state = { opts: {}, qty: 1 };
  groups.forEach((g) => { state.opts[g.id] = g.values[0].id; });
  const extraNow = () => groups.reduce((a, g) => { const v = g.values.find((x) => x.id === state.opts[g.id]); return a + (v ? Number(v.extra) || 0 : 0); }, 0);
  const chosenLabels = () => groups.map((g) => { const v = g.values.find((x) => x.id === state.opts[g.id]); return { label: g.label, value: v ? v.label : "" }; }).filter((x) => x.value);

  root.innerHTML = `
    <div class="pdp-media reveal">
      <img src="${imgOf(p)}" alt="${p.name}" width="800" height="800">
    </div>
    <div class="reveal">
      <h1>${p.name}</h1>
      <p class="pdp-desc">${bidiSize(p.desc)}</p>
      <ul class="pdp-specs">
        <li>${p.kind && p.kind.startsWith("poster") ? "ورق ٢٠٠ جرام، طباعة ديجيتال" : p.kind === "cap" ? "كاب قطن تويل، تطريز أو طباعة" : p.kind === "sticker-case" ? "خامة متينة، طباعة عالية الجودة" : "خامة مختارة، طباعة عالية الجودة"}</li>
        <li>${groups.find((g) => /مقاس/.test(g.label) || g.id === "size") ? "المقاس: " + bidiSize(groups.find((g) => /مقاس/.test(g.label) || g.id === "size").values.map((v) => v.label).join(" / ")) : "مقاس واحد"}</li>
        <li>التوصيل ٣–٥ أيام لكل المحافظات — الشحن مشمول في السعر</li>
        <li>الاستبدال ٧ أيام لو فيه عيب — والتجهيز يومين</li>
      </ul>
      <div class="pdp-price" id="pdp-price">${Number(p.price) ? fmt(p.price + extraNow()) : "السعر قريب"}<small>${Number(p.price) ? SHIPPING_LINE + " • الدفع عند الاستلام" : "بنحدده قريب — كلمنا على واتساب"}</small></div>

      ${groups.map((g) => `
      <div class="opt">
        <label>${g.label}</label>
        <div class="chips" data-group="${g.id}">
          ${g.values.map((v) => `<button class="chip" type="button" data-opt="${g.id}" data-val="${v.id}" aria-pressed="${state.opts[g.id] === v.id}">${v.hex ? `<span class="swatch" style="background:${v.hex}"></span>` : ""}${bidiSize(arD(v.label))}${Number(v.extra) ? `<b class="plus">+${v.extra}</b>` : ""}</button>`).join("")}
        </div>
      </div>`).join("")}

      ${p.acceptsCustomerImage ? `
      <div class="opt" id="cimg-block">
        <label>صورة الطبعة (من موبايلك)</label>
        <div class="cimg-picker">
          <div class="cimg-preview" id="cimg-preview">
            <img id="cimg-product" src="${imgOf(p)}" alt="">
            <img id="cimg-overlay" alt="" hidden>
            <button type="button" class="cimg-clear" id="cimg-clear" hidden aria-label="شيل الصورة">×</button>
          </div>
          <div class="cimg-side">
            <label class="btn btn-ghost" for="cimg-input" style="cursor:pointer">ارفع صورة</label>
            <input id="cimg-input" type="file" accept="image/*" capture="environment" hidden>
            <div class="hint">JPG أو PNG أو WEBP أو HEIC، لحد ١٠ ميجا، وأقل دقة ١٢٠٠ بكسل في أصغر ضلع.</div>
            <div class="hint" id="cimg-accepted" hidden></div>
            <div class="err" id="cimg-err"></div>
            <button type="button" class="btn btn-ghost" id="cimg-skip" hidden>كمّل من غير صورة</button>
            <label class="cimg-consent" id="cimg-consent-wrap" hidden>
              <input type="checkbox" id="cimg-consent"> الصورة بتاعتي وموافق تطبعوها
            </label>
          </div>
        </div>
      </div>` : ""}

      <div class="opt">
        <label>الكمية</label>
        ${BUNDLES().length ? `<div class="bundle-hint">${BUNDLES().slice().sort((a,b)=>a.qty-b.qty).map((t) => `${arD(t.qty)} بـ ${arD(t.percent)}٪ خصم`).join(" — ")}</div>` : ""}
        <div class="qty" id="qty">
          <button type="button" data-step="-1" aria-label="قلل الكمية">−</button>
          <span id="qty-val">١</span>
          <button type="button" data-step="1" aria-label="زود الكمية">+</button>
        </div>
      </div>

      <ul class="specs">
        ${(p.specs || []).map((s) => `<li>${s}</li>`).join("")}
      </ul>
      <button class="btn btn-ghost" id="share-btn" type="button" style="margin-top:14px">شارك المنتج</button>
    </div>`;

  const cimg = { key: "", name: "" };
  const cimgInput = document.getElementById("cimg-input");
  if (cimgInput) {
    const overlay = document.getElementById("cimg-overlay");
    const clearBtn = document.getElementById("cimg-clear");
    const err = document.getElementById("cimg-err");
    const consentWrap = document.getElementById("cimg-consent-wrap");
    const consent = document.getElementById("cimg-consent");
    const addBtn = document.getElementById("add-btn");
    const skipBtn = document.getElementById("cimg-skip");
    const accepted = document.getElementById("cimg-accepted");
    // يمسح أي صورة متقبلة + يعلّم المحاولة كفاشلة
    const resetCimg = (failed, msg) => {
      cimg.key = ""; cimg.name = "";
      cimgInput.value = "";
      overlay.hidden = true; overlay.removeAttribute("src");
      clearBtn.hidden = true; consentWrap.hidden = true;
      consent.checked = false;
      accepted.hidden = true; accepted.textContent = "";
      cimg.failed = !!failed;
      if (skipBtn) skipBtn.hidden = !failed;
      if (addBtn && failed) { addBtn.disabled = true; }
      if (addBtn && !failed) { addBtn.disabled = false; }
      err.textContent = msg || "";
    };
    cimg.failed = false;
    if (skipBtn) skipBtn.onclick = () => { resetCimg(false, ""); };
    cimgInput.onchange = async (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      const hadImage = !!cimg.key;
      const suffix = hadImage ? " مسحنا الصورة القديمة اللي كانت مرفوعة." : "";
      err.textContent = "";
      const okTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"];
      if (!okTypes.includes(file.type.toLowerCase())) { resetCimg(true, "الملف لازم يكون صورة (JPG أو PNG أو WEBP أو HEIC)." + suffix); return; }
      if (file.size > 10 * 1024 * 1024) { resetCimg(true, "الصورة أكبر من ١٠ ميجا. صغّرها وجرّب تاني." + suffix); return; }
      // اقرأ الصورة واعرضها
      const dataUrl = await new Promise((res) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = () => res("");
        fr.readAsDataURL(file);
      });
      if (!dataUrl) { resetCimg(true, "مش قادرين نقرا الصورة، جرّب صورة تانية." + suffix); return; }
      const dims = await new Promise((res) => {
        const im = new Image();
        im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight });
        im.onerror = () => res(null);
        im.src = dataUrl;
      });
      if (!dims) { resetCimg(true, "المتصفح مش قادر يعرض الصيغة دي. حوّلها لـJPG وجرّب تاني." + suffix); return; }
      let warn = "";
      if (Math.min(dims.w, dims.h) < 1200) {
        warn = "دقة الصورة قليلة (" + dims.w + "×" + dims.h + "). الطبعة ممكن تطلع مش واضحة — تقدر تكمّل لو عايز.";
      }
      // تصغير قبل الرفع: أقصى ضلع ٣٠٠٠px (~٢٥٠ dpi على ٣٠×٤٠) وبحد أقصى ~١.٥ ميجا
      let payload = dataUrl;
      try {
        payload = await shrinkToLimit(file, 3000, 0.85, 1.5 * 1024 * 1024);
      } catch (e) { payload = dataUrl; }
      const approxSize = Math.round((payload.length * 3) / 4);
      const up = await fetch("/api/customer-image", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dataUrl: payload, name: file.name }) });
      const uj = await up.json().catch(() => ({}));
      if (!uj.ok) {
        resetCimg(true, (uj.error === "too-big" ? "الصورة أكبر من ١٠ ميجا. صغّرها وجرّب تاني." : "الرفع مرفض، جرّب تاني.") + suffix);
        return;
      }
      cimg.key = uj.key; cimg.name = file.name; cimg.failed = false; cimg.size = approxSize;
      overlay.src = dataUrl; overlay.hidden = false;
      clearBtn.hidden = false;
      consentWrap.hidden = false;
      if (skipBtn) skipBtn.hidden = true;
      if (addBtn) addBtn.disabled = false;
      accepted.hidden = false;
      accepted.textContent = "هتتطبع الصورة دي: " + file.name;
      err.textContent = warn;
    };
    clearBtn.onclick = () => { resetCimg(false, ""); };
  }

  const qtyVal = document.getElementById("qty-val");
  document.getElementById("qty").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-step]");
    if (!b) return;
    const next = state.qty + Number(b.dataset.step);
    if (next > MAX_QTY) { showMaxNote(document.getElementById("qty").closest(".opt"), maxQtyMsg()); return; }
    state.qty = Math.max(1, Math.min(MAX_QTY, next));
    qtyVal.textContent = arD(state.qty);
    paintBuyBar();
  });

  root.querySelectorAll(".chips[data-group]").forEach((box) => {
    box.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-opt]");
      if (!b) return;
      state.opts[b.dataset.opt] = b.dataset.val;
      [...box.children].forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
      const pe = document.getElementById("pdp-price");
      if (pe && Number(p.price)) pe.innerHTML = `${fmt(p.price + extraNow())}<small>${SHIPPING_LINE} • الدفع عند الاستلام</small>`;
      paintBuyBar();
    });
  });

  function paintBuyBar() {
    const sum = document.getElementById("buy-sum");
    const unit = p.price + extraNow();
    if (!Number(p.price)) {
      if (sum) sum.innerHTML = `<b>السعر قريب</b>بنحدده ونبعتهولك على واتساب`;
      const ab = document.getElementById("add-btn");
      if (ab) { ab.disabled = true; ab.textContent = "السعر قريب"; }
      return;
    }
    if (sum) {
      const gross = unit * state.qty;
      const pct = bundlePct(state.qty);
      const net = gross - Math.round(gross * pct / 100);
      const save = gross - net;
      sum.innerHTML = `<b>${fmt(net)}</b>${state.qty > 1 ? arD(state.qty) + " × " + fmt(unit) + " — " : ""}${SHIPPING_LINE}` + (save > 0 ? `<span class="bundle-save">خصم كمية ${arD(pct)}٪ — وفّرت ${fmt(save)}</span>` : "");
    }
  }
  paintBuyBar();

  const shareBtn = document.getElementById("share-btn");
  if (shareBtn) shareBtn.onclick = async () => {
    const url = location.href;
    const data = { title: p.name, text: p.short || p.name, url };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(url); shareBtn.textContent = "اتنسخ اللينك ✓"; setTimeout(() => (shareBtn.textContent = "شارك المنتج"), 1500); }
    } catch (e) { /* المستخدم قفل المشاركة */ }
  };

  try {
    const ld = {
      "@context": "https://schema.org", "@type": "Product",
      name: p.name, description: p.desc || p.short, image: [new URL(p.image, location.href).href],
      brand: { "@type": "Brand", name: BRAND.name },
      offers: { "@type": "Offer", price: String(p.price), priceCurrency: "EGP", availability: "https://schema.org/InStock", url: location.href }
    };
    const tag = document.createElement("script");
    tag.type = "application/ld+json";
    tag.textContent = JSON.stringify(ld);
    document.head.appendChild(tag);
  } catch (e) { /* السيو مش حرج */ }

  document.getElementById("add-btn").addEventListener("click", () => {
    if (!Number(p.price)) { const e = document.getElementById("cimg-err"); if (e) e.textContent = "السعر لسه بيتحدد — كلمنا على واتساب ونبعتهولك."; return; }
    if (cimg.failed) {
      const e = document.getElementById("cimg-err");
      if (e) e.textContent = "آخر صورة حاولت ترفعها مرفوضة. ارفع صورة تانية، أو دوس «كمّل من غير صورة».";
      return;
    }
    if (cimg.key && !document.getElementById("cimg-consent").checked) {
      document.getElementById("cimg-err").textContent = "لازم توافق إن الصورة بتاعتك وإننا نطبعها.";
      document.getElementById("cimg-consent").focus();
      return;
    }
    addToCart({ id: p.id, opts: { ...state.opts }, labels: chosenLabels(), extra: extraNow(), qty: state.qty, customerImage: cimg.key, customerImageName: cimg.name, customerImageSize: cimg.size || 0 });
    popCartBadge();
    const btn = document.getElementById("add-btn");
    flyToCart(btn);
    btn.textContent = "تمت الإضافة ✓";
    btn.classList.add("done");
    btn.disabled = true;
    setTimeout(() => { btn.textContent = "ضيف للسلة"; btn.classList.remove("done"); btn.disabled = false; }, 1400);
  });
}

/* ---------- صفحة السلة ---------- */
function initCart() {
  const list = document.getElementById("cart-list");
  if (!list) return;
  const empty = document.getElementById("cart-empty");
  const body = document.getElementById("cart-body");
  const cart = readCart();
  if (droppedNames.length) {
    const names = droppedNames.slice();
    droppedNames = [];
    const note = document.createElement("p");
    note.className = "note";
    note.setAttribute("role", "status");
    note.style.cssText = "color:#B3261E;margin:0 0 12px;font-weight:600";
    note.textContent = "شيلنا من سلتك " + names.join("، ") + " لأنه بقى مش متاح. لو محتاجه كلمنا على واتساب.";
    list.parentElement.insertBefore(note, list);
  }

  if (!cart.length) {
    empty.hidden = false;
    body.hidden = true;
    return;
  }
  empty.hidden = true;
  body.hidden = false;

  list.innerHTML = cart.map((l, li) => {
    const p = byId(l.id);
    const meta = [...(l.labels || []).map((x) => `${x.label}: ${bidiSize(x.value)}`), l.customerImage ? "صورة العميل: مرفوعة" : ""].filter(Boolean).join(" • ");
    return `
      <article class="citem" data-i="${li}">
        <img src="${imgOf(p)}" alt="${p.name}" width="64" height="64">
        <div class="cinfo">
          <h3>${p.name}</h3>
          <div class="meta">${meta}</div>
          <button class="rm" type="button" data-rm>شيل من السلة</button>
        </div>
        <div class="cside">
          <div class="line-price">${lineBundleSave(l) > 0 ? `<s>${fmt(lineGross(l))}</s> ${fmt(lineGross(l) - lineBundleSave(l))}` : fmt(lineGross(l))}</div>
          <div class="qty">
            <button type="button" data-step="-1" aria-label="قلل">−</button>
            <span>${arD(l.qty)}</span>
            <button type="button" data-step="1" aria-label="زود">+</button>
          </div>
        </div>
      </article>`;
  }).join("");

  /* استرجاع السلة على واتساب + عروض الإضافة */
  const waBtn = document.getElementById("cart-wa");
  const upsellBox = document.getElementById("upsell");
  const upsellRow = document.getElementById("upsell-row");
  const paintExtras = () => {
    const c = readCart();
    if (!c.length) return;
    const lines = c.map((l) => { const pr = byId(l.id); return `• ${pr ? pr.name : ""}${l.qty > 1 ? " × " + arD(l.qty) : ""} — ${fmt(lineUnit(l) * l.qty)}`; });
    const msg = `أهلاً حبرة، عايز أكمّل الطلب ده:\n${lines.join("\n")}\nالإجمالي: ${fmt(cartTotal())}`;
    if (waBtn) {
      let num = String((window.STORE_SETTINGS || {}).contact || "201064177487").replace(/[^0-9]/g, "");
      if (num.startsWith("0")) num = "20" + num.slice(1);
      else if (!num.startsWith("20")) num = "20" + num;
      waBtn.href = `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
    }
    if (upsellBox && upsellRow) {
      const inCart = new Set(c.map((l) => l.id));
      const picks = PRODUCTS.filter((p2) => !inCart.has(p2.id)).slice(0, 4);
      if (!picks.length) { upsellBox.hidden = true; return; }
      upsellBox.hidden = false;
      upsellRow.innerHTML = picks.map((p2) => `<a class="up-card" href="product.html?id=${encodeURIComponent(p2.id)}">
        <img src="${imgOf(p2)}" alt="" loading="lazy">
        <b>${p2.name}</b><span>${fmt(p2.price)}</span>
      </a>`).join("");
    }
  };
  paintExtras();

  const totalEl = document.getElementById("cart-total");
  const countEl = document.getElementById("cart-lines");
  const paint = () => {
    const c = readCart();
    if (!c.length) { location.reload(); return; }
    totalEl.textContent = fmt(cartTotal());
    const bRow = document.getElementById("cart-bundle-row"), bVal = document.getElementById("cart-bundle");
    if (bRow && bVal) { const bs = cartBundleSave(); bRow.hidden = bs <= 0; bVal.textContent = "-" + fmt(bs); }
    countEl.textContent = `${arD(c.reduce((s, l) => s + l.qty, 0))} قطعة`;
    document.querySelectorAll(".citem").forEach((el) => {
      const line = c[Number(el.dataset.i)];
      if (line) {
        el.querySelector(".qty span").textContent = arD(line.qty);
        const gross = lineGross(line), save = lineBundleSave(line);
        el.querySelector(".line-price").innerHTML = save > 0 ? `<s>${fmt(gross)}</s> ${fmt(gross - save)}` : fmt(gross);
      }
    });
  };

  list.addEventListener("click", (e) => {
    const item = e.target.closest(".citem");
    if (!item) return;
    const line = readCart()[Number(item.dataset.i)];
    if (!line) return;
    const key = lineKey(line);
    const step = e.target.closest("button[data-step]");
    if (step) {
      const next = line.qty + Number(step.dataset.step);
      if (next > MAX_QTY) { showMaxNote(list, maxQtyMsg()); return; }
      setQty(key, next); paint();
    }
    if (e.target.closest("button[data-rm]")) {
      item.classList.add("removing");
      setTimeout(() => { removeLine(key); paint(); }, 200);
    }
  });
  paint();
}

/* ---------- التشيك أوت ---------- */
function shrinkToLimit(file, maxSide, quality, maxBytes) {
  const enc = (side, q) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, side / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", q));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("img")); };
    img.src = url;
  });
  return (async () => {
    let side = maxSide, q = quality, out = await enc(side, q);
    while (out.length * 0.75 > maxBytes && side > 1400) { side = Math.round(side * 0.85); q = Math.max(0.7, q - 0.05); out = await enc(side, q); }
    return out;
  })();
}

function shrinkImage(file, maxSide, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("img")); };
    img.src = url;
  });
}

function initCheckout() {
  const form = document.getElementById("co-form");
  if (!form) return;
  const cart = readCart();
  if (!cart.length) {
    document.getElementById("co-body").hidden = true;
    document.getElementById("co-empty").hidden = false;
    const ct = document.getElementById("co-title");
    if (ct) { ct.textContent = "السلة فاضية"; ct.style.fontSize = "22px"; ct.style.fontWeight = "700"; }
    return;
  }
  document.getElementById("co-empty").hidden = true;
  const ct2 = document.getElementById("co-title");
  if (ct2) { ct2.textContent = "إتمام الطلب"; ct2.style.fontSize = ""; ct2.style.fontWeight = ""; }
  document.getElementById("co-body").hidden = false;

  const gov = document.getElementById("gov");
  gov.innerHTML = `<option value="">اختار المحافظة</option>` + GOVERNORATES.map((g) => `<option>${g}</option>`).join("");

  document.getElementById("co-items").innerHTML = cart.map((l) => {
    const p = byId(l.id);
    const meta = [...(l.labels || []).map((x) => `${x.label}: ${bidiSize(x.value)}`), l.customerImage ? "صورة العميل: مرفوعة" : "", (l.qty > 1 ? `× ${arD(l.qty)}` : "")].filter(Boolean).join(" • ");
    return `<div class="m-item"><img src="${imgOf(p)}" alt=""><div class="t"><b>${p.name}</b><br><span class="meta">${meta}</span></div><div class="p">${fmt(lineUnit(l) * l.qty)}</div></div>`;
  }).join("");
  document.getElementById("co-total").textContent = fmt(cartTotal());

  let appliedCoupon = "";
  let appliedDiscount = 0;
  const couponBtn = document.getElementById("coupon-apply");
  const couponMsg = document.getElementById("coupon-msg");
  const discountRow = document.getElementById("discount-row");
  const surchargeFor = (gov) => Number(((window.STORE_SETTINGS || {}).shipping || {})[gov] || 0);
  let paintTotal = () => {
    const gov = form.gov.value;
    const extra = surchargeFor(gov);
    const shipRow = document.getElementById("ship-row");
    if (shipRow) {
      if (gov && extra > 0) { shipRow.hidden = false; document.getElementById("ship-val").textContent = "+" + fmt(extra); }
      else { shipRow.hidden = true; }
    }
    document.getElementById("co-total").textContent = fmt(Math.max(0, cartTotal() - appliedDiscount + extra));
    const cbRow = document.getElementById("co-bundle-row"), cbVal = document.getElementById("co-bundle-val");
    if (cbRow && cbVal) { const bs = cartBundleSave(); cbRow.hidden = bs <= 0; cbVal.textContent = "-" + fmt(bs); }
    if (appliedDiscount > 0) {
      discountRow.hidden = false;
      document.getElementById("discount-val").textContent = "-" + fmt(appliedDiscount);
    } else {
      discountRow.hidden = true;
    }
  };
  if (couponBtn) couponBtn.onclick = async () => {
    const code = document.getElementById("coupon").value.trim();
    if (!code) return;
    couponBtn.disabled = true;
    try {
      const r = await fetch("/api/coupon", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, subtotal: cartTotal() }) });
      const j = await r.json();
      if (j.ok) {
        appliedCoupon = j.code; appliedDiscount = j.discount;
        couponMsg.textContent = `اتطبق كود ${j.code} — خصم ${fmt(j.discount)}`;
        paintTotal();
      } else {
        appliedCoupon = ""; appliedDiscount = 0; paintTotal();
        couponMsg.textContent = j.error === "expired" ? "الكود ده انتهت مدته." : j.error === "used-up" ? "الكود ده خلص عدد استخداماته." : "الكود مش صح.";
      }
    } catch (e) { couponMsg.textContent = "جرّب تاني."; }
    couponBtn.disabled = false;
  };

  if (form.gov) form.gov.addEventListener("change", () => paintTotal());

  /* ---- العربون (إجباري) ---- */
  const DEP = (window.STORE_SETTINGS || {}).deposit || { enabled: true, percent: 50, number: "" };
  const depPct = Math.min(100, Math.max(1, Math.round(Number(DEP.percent) || 50)));
  const pctEl = document.getElementById("dep-pct");
  if (pctEl) pctEl.textContent = arD(depPct) + "٪";
  let depProof = "";
  let depProofSize = 0;
  const grandTotal = () => {
    const extra = surchargeFor(form.gov.value);
    return Math.max(0, cartTotal() - appliedDiscount + extra);
  };
  const paintDeposit = () => {
    const tot = grandTotal();
    const amt = Math.min(tot, Math.max(1, Math.round(tot * depPct / 100)));
    const nowEl = document.getElementById("dep-now"), restEl = document.getElementById("dep-rest");
    if (nowEl) nowEl.textContent = fmt(amt);
    if (restEl) restEl.textContent = fmt(Math.max(0, tot - amt));
  };
  const _paintTotal = paintTotal;
  paintTotal = () => { _paintTotal(); paintDeposit(); };
  paintDeposit();

  /* رفع صورة التحويل قبل تسجيل الطلب */
  const depInput = document.getElementById("dep-file");
  const depThumb = document.getElementById("dep-thumb");
  const depErr = document.getElementById("dep-err");
  const coSubmit = document.getElementById("co-submit");
  const lockSubmit = () => {
    if (!coSubmit) return;
    coSubmit.classList.toggle("is-locked", !depProof);
    coSubmit.setAttribute("aria-disabled", String(!depProof));
    const note = document.getElementById("co-lock-note");
    if (note) note.hidden = !!depProof;
  };
  lockSubmit();
  if (depInput) {
    depInput.onchange = async () => {
      const f = depInput.files && depInput.files[0];
      if (!f) return;
      depErr.hidden = true;
      const state = document.getElementById("dep-file-state");
      const dropProof = (msg, st) => {
        depProof = "";
        depInput.value = "";
        depThumb.hidden = true;
        const img = document.getElementById("dep-thumb-img"); if (img) img.removeAttribute("src");
        document.getElementById("dep-upload").textContent = "ارفع صورة التحويل";
        state.textContent = st;
        depErr.hidden = false; depErr.textContent = msg;
        lockSubmit();
      };
      const okT = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"];
      if (!okT.includes(String(f.type).toLowerCase())) {
        dropProof("الملف ده مش صورة. ارفع صورة التحويل بصيغة JPG أو PNG.", "الملف مش صورة");
        return;
      }
      if (f.size > 10 * 1024 * 1024) {
        dropProof("الصورة أكبر من ١٠ ميجا. صغّرها أو اعمل سكرين شوت وجرّب تاني.", "الصورة كبيرة");
        return;
      }
      state.textContent = "بنرفع الصورة…";
      document.getElementById("dep-file-name").textContent = f.name;
      depThumb.hidden = false;
      try {
        const dataUrl = await shrinkImage(f, 1400, 0.82);
        document.getElementById("dep-thumb-img").src = dataUrl;
        const r = await fetch("/api/deposit-image", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dataUrl }) });
        const jr = await r.json().catch(() => ({}));
        if (!jr.ok) throw new Error(jr.error || "fail");
        depProof = jr.key;
        depProofSize = Math.round((String(dataUrl).length * 3) / 4);
        state.textContent = "تم الرفع ✓";
        document.getElementById("dep-upload").textContent = "صورة التحويل مرفوعة ✓";
        lockSubmit();
        saveDraft();
      } catch (e) {
        dropProof("مش قادرين نرفع الصورة. جرّب تاني أو ابعتها على واتساب.", "الرفع فشل — جرّب تاني");
      }
    };
    const depChange = document.getElementById("dep-file-change");
    if (depChange) depChange.onclick = () => depInput.click();
  }

  /* ---- استرجاع بيانات الشيك أوت بعد الريفريش ---- */
  const DRAFT_KEY = "hebra_co_draft";
  const draftEls = {
    name: form.querySelector('[name="name"]'),
    phone: form.querySelector('[name="phone"]'),
    gov: document.getElementById("gov"),
    address: form.querySelector('[name="address"]'),
    notes: form.querySelector('[name="notes"]')
  };
  const saveDraft = () => {
    try {
      const d = {};
      Object.keys(draftEls).forEach((k) => { const el = draftEls[k]; if (el) d[k] = el.value; });
      d.depProof = depProof;
      const nm = document.getElementById("dep-file-name");
      d.depName = nm ? nm.textContent : "";
      const th = document.getElementById("dep-thumb-img");
      d.depThumb = th && th.getAttribute("src") ? th.getAttribute("src") : "";
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch (e) { /* المتصفح رافض التخزين — مش حرج */ }
  };
  Object.keys(draftEls).forEach((k) => {
    const el = draftEls[k];
    if (!el) return;
    el.addEventListener("input", saveDraft);
    el.addEventListener("change", saveDraft);
  });
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
    if (d) {
      Object.keys(draftEls).forEach((k) => { const el = draftEls[k]; if (el && d[k]) el.value = d[k]; });
      if (d.depProof) {
        depProof = d.depProof;
        const nm = document.getElementById("dep-file-name"); if (nm) nm.textContent = d.depName || "صورة التحويل";
        if (d.depThumb) { const th = document.getElementById("dep-thumb-img"); if (th) th.src = d.depThumb; }
        depThumb.hidden = false;
        document.getElementById("dep-file-state").textContent = "تم الرفع ✓";
        document.getElementById("dep-upload").textContent = "صورة التحويل مرفوعة ✓";
        lockSubmit();
      }
      paintTotal();
    }
  } catch (e) { /* مفيش حاجة محفوظة */ }

  const showErr = (name, on) => {
    const f = form.querySelector(`[data-field="${name}"]`);
    if (f) f.dataset.invalid = on ? "true" : "false";
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = {
      name: form.name.value.trim(),
      phone: form.phone.value.replace(/[\s-]/g, ""),
      gov: form.gov.value,
      address: form.address.value.trim(),
      notes: form.notes.value.trim()
    };
    if (!depProof) {
      depErr.hidden = false;
      depErr.textContent = "لازم ترفع صورة تحويل العربون الأول. من غيرها الطلب مش هيتسجل.";
      document.getElementById("dep-block").scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const invalid = [];
    if (data.name.length < 3) invalid.push("name");
    if (!/^01[0125]\d{8}$/.test(data.phone)) invalid.push("phone");
    if (!data.gov) invalid.push("gov");
    if (data.address.length < 10) invalid.push("address");
    ["name", "phone", "gov", "address"].forEach((n) => showErr(n, invalid.includes(n)));
    if (invalid.length) {
      const el = form.querySelector(`[data-field="${invalid[0]}"] input, [data-field="${invalid[0]}"] select, [data-field="${invalid[0]}"] textarea`);
      if (el) el.focus();
      return;
    }

    const btn = document.getElementById("co-submit");
    btn.disabled = true;
    btn.textContent = "بنبعت الطلب…";
    try {
      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({
          customer: data,
          coupon: appliedCoupon,
          customerImageConsent: cart.some((l) => l.customerImage) ? true : undefined,
          payment: "deposit",
          depositProof: depProof,
          depositProofSize: depProofSize,
          items: cart.map((l) => ({ id: l.id, opts: l.opts || {}, qty: l.qty, customerImage: l.customerImage || "", customerImageName: l.customerImageName || "", customerImageSize: l.customerImageSize || 0 }))
        })
      });
      const out = await res.json().catch(() => ({}));
      /* التأكيد بس لما السيرفر يقول إنه سجّل الطلب فعلًا */
      if (!res.ok || !out.ok || out.saved === false) throw new Error(out.error || "not-saved");
      localStorage.removeItem(CART_KEY);
      try { sessionStorage.removeItem(DRAFT_KEY); } catch (e) { /* مش حرج */ }
      paintCartBadge();
      document.getElementById("co-body").hidden = true;
      const ok = document.getElementById("co-ok");
      ok.hidden = false;
      document.getElementById("ok-no").textContent = out.orderNo;
      document.getElementById("ok-phone").textContent = data.phone;
      if (out.discount > 0) {
        const okTotal = document.getElementById("ok-total");
        if (okTotal) okTotal.textContent = `الإجمالي بعد خصم ${fmt(out.discount)}: ${fmt(out.total)}`;
      }
      if (out.deposit) {
        const line = document.getElementById("ok-line");
        if (line) line.innerHTML = `استلمنا صورة تحويل العربون. طلبك مستني تأكيد العربون، وأول ما نتأكد بنبدأ التنفيذ ونكلمك على <b>${data.phone}</b>. الباقي كاش عند الاستلام.`;
        const box = document.getElementById("ok-deposit");
        box.hidden = false;
        document.getElementById("ok-dep-amt").textContent = fmt(out.deposit.amount);
        document.getElementById("ok-dep-rest").textContent = fmt(out.deposit.remaining);
      }
      const trackLink = document.getElementById("ok-track");
      if (trackLink) trackLink.href = `track.html?order=${encodeURIComponent(out.orderNo)}&phone4=${data.phone.slice(-4)}`;
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      btn.disabled = false;
      btn.textContent = "أكد الطلب";
      const note = document.getElementById("co-error");
      note.hidden = false;
      note.innerHTML = 'مش اتأكدنا إن الطلب اتسجل، فمش هنسجله كأنه تم. جرّب تبعت تاني من الزرار اللي تحت، ولو فضل مش راضي كلمنا على <a href="https://wa.me/' + BRAND.whatsapp + '">واتساب ' + BRAND.whatsapp + '</a> أو اتصل على <b>' + BRAND.whatsapp + '</b> وقول رقم طلبك لو ظهر.';
      note.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  });
}

/* ---------- مشترك ---------- */
function initReveal() {
  const els = [...document.querySelectorAll(".reveal")];
  document.querySelectorAll(".grid .card").forEach((c, i) => c.style.setProperty("--d", (i % 6) * 0.08 + "s"));
  const showAll = () => els.forEach((e) => e.classList.remove("pre"));
  try {
    if (!els.length) return;
    if (!("IntersectionObserver" in window)) return; // المحتوى ظاهر أصلًا
    els.forEach((e) => e.classList.add("pre"));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.remove("pre"); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
    els.forEach((e) => io.observe(e));
    // شبكة أمان: أي حاجة لسه مخفية بعد ثانيتين تظهر لوحدها
    setTimeout(showAll, 2000);
    window.addEventListener("error", showAll);
  } catch (e) { showAll(); }
}

function applyBrand() {
  document.querySelectorAll("[data-brand]").forEach((el) => { el.textContent = BRAND.name; });
  document.querySelectorAll("[data-wa]").forEach((el) => { el.href = `https://wa.me/${BRAND.whatsapp}`; });
  const page = document.body.dataset.page;
  const titles = {
    home: `${BRAND.name} — اطبع اللي على مزاجك`,
    product: document.title,
    cart: `السلة — ${BRAND.name}`,
    checkout: `إتمام الطلب — ${BRAND.name}`
  };
  if (titles[page]) document.title = titles[page];
}

function initParallax() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const art = document.querySelector(".hero-art img");
  if (!art) return;
  let raf = null;
  const onScroll = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      const y = Math.min(window.scrollY, 420);
      art.style.transform = `translate3d(0,${(y * 0.06).toFixed(1)}px,0) scale(1.03)`;
      raf = null;
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
}

window.STORE_READY = (async () => {
  await loadData();
  if (dataError) { await new Promise((r) => setTimeout(r, 1500)); await loadData(); }
  applyBrand();
  paintCartBadge();
  initHome();
  initProductsPage();
  initProduct();
  initCart();
  initCheckout();
  initTrack();
  initReveal();
  initParallax();
})();
document.addEventListener("DOMContentLoaded", () => window.STORE_READY);

/* ---------- PWA: تحديث ذاتي ---------- */
const BUILD = (document.querySelector('meta[name="build"]') || {}).content || "";
if ("serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded) return; // أول تثبيت مش تحديث
    reloaded = true;
    location.reload();
  });
  let reg = null;
  let lastCheck = 0;
  const checkUpdate = (force) => {
    if (!reg) return;
    const now = Date.now();
    if (!force && now - lastCheck < 30000) return; // مش أكتر من مرة كل ٣٠ ثانية
    lastCheck = now;
    reg.update().catch(() => {});
    if (reg.waiting) { try { reg.waiting.postMessage("skip-waiting"); } catch (e) {} }
  };
  const startSW = () => {
    // updateViaCache: none = المتصفح ما يعتمدش على كاش HTTP لملف الـsw.js
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then((r) => {
      reg = r;
      checkUpdate(true);
      r.addEventListener("updatefound", () => {
        const bar = document.getElementById("sw-update");
        if (bar) bar.hidden = false;
        const w = r.installing;
        if (w) w.addEventListener("statechange", () => {
          if (w.state === "installed" && navigator.serviceWorker.controller) {
            try { w.postMessage("skip-waiting"); } catch (e) {}
          }
        });
      });
      // كل رجوع للتطبيق: دور على نسخة جديدة
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") checkUpdate();
      });
      window.addEventListener("pageshow", () => checkUpdate());
      setInterval(() => { if (document.visibilityState === "visible") checkUpdate(true); }, 5 * 60 * 1000);
    }).catch(() => {});
  };
  if (document.readyState === "complete") startSW();
  else window.addEventListener("load", startSW);
}

/* لو النسخة اللي شغالة مش نسخة السيرفر: نعيد التحميل، ولو لسه قديمة نفصل الـSW
   ونمسح الكاش كله. ده اللي بيفكّ أي تطبيق مثبّت ماسك نسخة قديمة. */
async function checkBuildStamp() {
  if (!BUILD) return;
  try {
    const r = await fetch("/build.json?t=" + Date.now(), { cache: "no-store" });
    const d = await r.json();
    if (!d || !d.build || d.build === BUILD) return;
    const key = "hebra_stale_" + d.build;
    let tries = 0;
    try { tries = Number(sessionStorage.getItem(key) || 0); } catch (e) {}
    if (tries >= 2) return;
    try { sessionStorage.setItem(key, String(tries + 1)); } catch (e) {}
    if (tries === 0) {
      location.replace(location.pathname + "?v=" + encodeURIComponent(d.build) + location.hash);
      return;
    }
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((x) => x.unregister()));
    } catch (e) {}
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch (e) {}
    location.replace(location.pathname + "?v=" + Date.now() + location.hash);
  } catch (e) { /* مفيش نت: عادي */ }
}
checkBuildStamp();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkBuildStamp();
});

let deferredPrompt = null;
const installBar = () => document.getElementById("install-bar");
function showInstallBar() {
  const bar = installBar();
  if (!bar) return;
  if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) return;
  if ((window.__hebraVisits || 0) < SHOW_INSTALL_AFTER) return;
  bar.hidden = false;
  bar.dataset.mode = "install";
  document.body.classList.add("has-install");
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  showInstallBar();
});
window.addEventListener("appinstalled", () => {
  const bar = installBar();
  if (bar) bar.hidden = true;
});
const VISITS_KEY = "hebra_visits";
function visitCount() {
  try {
    const n = (Number(localStorage.getItem(VISITS_KEY)) || 0) + 1;
    localStorage.setItem(VISITS_KEY, String(n));
    return n;
  } catch (e) { return 3; }
}
const SHOW_INSTALL_AFTER = 3;
document.addEventListener("DOMContentLoaded", () => {
  const bar = installBar();
  if (!bar) return;
  const isiOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const visits = visitCount();
  window.__hebraVisits = visits;
  if (isiOS && !standalone && visits >= SHOW_INSTALL_AFTER) { bar.hidden = false; bar.dataset.mode = "ios"; document.body.classList.add("has-install"); }
  const btn = document.getElementById("install-go");
  if (btn) btn.onclick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      bar.hidden = true;
    }
  };
  const close = document.getElementById("install-close");
  if (close) close.onclick = () => { bar.hidden = true; document.body.classList.remove("has-install"); };
});


/* ---------- حركة: شريط تقدم السكرول + هيدر بيصغر ---------- */
(function motionChrome() {
  const boot = () => {
    const bar = document.createElement("div");
    bar.className = "scroll-progress";
    document.body.appendChild(bar);
    const top = document.querySelector(".topbar");
    let raf = 0;
    const paint = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0})`;
      if (top) top.classList.toggle("shrink", scrollY > 24);
    };
    addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(paint); }, { passive: true });
    paint();
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", boot); else boot();
})();

/* ===== أيقونات الأقسام في الهيدر ===== */
(function navIcons(){
  const I = {
    "poster-film": '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    "poster-typo": '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 6h14M12 6v13"/><path d="M8 19h8"/></svg>',
    "poster-geo": '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 19h16L12 5z"/><circle cx="17.5" cy="7.5" r="2.2"/></svg>',
    "cap": '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 15a8 8 0 0 1 16 0"/><path d="M2.5 15h19"/><path d="M16 15c0 2-1.8 3.2-4 3.2S8 17 8 15"/></svg>',
    "sticker-case": '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="3"/><circle cx="12" cy="17.5" r="1.4" fill="currentColor" stroke="none"/><path d="M9.5 7.5h5"/></svg>'
  };
  const paint = () => document.querySelectorAll('.navmenu-list a[href*="kind="]').forEach((a) => {
    if (a.querySelector("svg")) return;
    const k = new URL(a.href, location.href).searchParams.get("kind");
    if (!I[k]) return;
    a.insertAdjacentHTML("afterbegin", I[k]);
    a.classList.add("has-ic");
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", paint); else paint();
})();

/* ===== شريط العرض (بوقت نهاية ثابت — مش بيتصفّر) + بيكسل ===== */
(function offersBar(tries){
  const S = window.STORE_SETTINGS;
  if (!S && (tries || 0) < 30) return setTimeout(() => offersBar((tries || 0) + 1), 150);
  if (!S) return;
  const OF = S.offers || {};
  if (S.pixelId) {
    try {
      !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");
      window.fbq("init", S.pixelId);
      window.fbq("track", "PageView");
    } catch (e) {}
  }
  if (!OF.text || !OF.endAt) return;
  const end = new Date(OF.endAt).getTime();
  if (!end || end < Date.now()) return;
  const bar = document.createElement("div");
  bar.className = "offer-bar";
  bar.innerHTML = `<span class="ob-text"></span><span class="ob-time"></span>`;
  document.body.insertBefore(bar, document.body.firstChild);
  bar.querySelector(".ob-text").textContent = OF.text;
  const setH = () => document.documentElement.style.setProperty("--offer-h", bar.offsetHeight + "px");
  setH(); window.addEventListener("resize", setH);
  setTimeout(setH, 400); if (document.fonts && document.fonts.ready) document.fonts.ready.then(setH).catch(() => {});
  const timeEl = bar.querySelector(".ob-time");
  const tick = () => {
    const left = end - Date.now();
    if (left <= 0) { bar.remove(); clearInterval(iv); return; }
    const d = Math.floor(left / 86400000), h = Math.floor(left % 86400000 / 3600000), m = Math.floor(left % 3600000 / 60000);
    const ar = (v) => String(v).replace(/\d/g, (x) => "٠١٢٣٤٥٦٧٨٩"[+x]);
    timeEl.textContent = d > 0 ? `باقي ${ar(d)} يوم و${ar(h)} ساعة` : `باقي ${ar(h)} ساعة و${ar(m)} دقيقة`;
  };
  tick();
  const iv = setInterval(tick, 60000);
})();

/* ===== أقل سعر حقيقي في الكتالوج (سطر الثقة في الهيرو) ===== */
(function minPriceLine(){
  const el = document.getElementById("min-price");
  if (!el) return;
  const run = () => {
    const list = (typeof PRODUCTS !== "undefined" && PRODUCTS) || [];
    const prices = list.map((p) => Number(p.price) || 0).filter((n) => n > 0);
    if (!prices.length) return setTimeout(run, 200);
    el.textContent = fmt(Math.min(...prices));
  };
  run();
})();

/* ===== صور الهيرو من المنتجات الحقيقية ===== */
(function fillHero(){
  const box = document.getElementById("hero-lay");
  if (!box) return;
  const run = () => {
    const list = (typeof PRODUCTS !== "undefined" && PRODUCTS) || [];
    if (!list.length) return setTimeout(run, 200);
    const pick = {
      poster: list.find((p) => p.kind === "poster-film") || list.find((p) => p.kind && p.kind.startsWith("poster")),
      cap: list.find((p) => p.kind === "cap"),
      case: list.find((p) => /كفر/.test(p.name)),
      sticker: list.find((p) => /ستيكر|شيت/.test(p.name)) || list.find((p) => p.kind === "sticker-case")
    };
    box.querySelectorAll("img[data-hk]").forEach((img) => {
      const p = pick[img.dataset.hk];
      if (p && p.image) { img.src = p.image; img.alt = p.name || img.alt; }
      else img.remove();
    });
  };
  run();
})();

/* ===== شاشة افتتاحية: في الفتح البارد بس، وبحد أقصى نص ثانية ===== */
(function splashScreen(){
  const standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  if (!standalone) return;
  const el = document.createElement("div");
  el.className = "splash-screen";
  el.innerHTML = '<img src="/img/splash-logo.png" alt="حبرة">';
  (document.body || document.documentElement).appendChild(el);
  let done = false;
  const hide = () => {
    if (done) return;
    done = true;
    el.classList.add("out");
    setTimeout(() => el.remove(), 240);
  };
  if (document.readyState === "complete") setTimeout(hide, 40);
  else window.addEventListener("load", () => setTimeout(hide, 40));
  setTimeout(hide, 500);
})();

/* ===== زرار واتساب العائم: يختفي وهو قريب من الفوتر عشان ما يغطيش لينكاته ===== */
(function waFloatAway(){
  const btn = document.querySelector(".wa-float");
  const foot = document.querySelector("footer");
  if (!btn || !foot || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { btn.classList.toggle("wa-float-off", e.isIntersecting); });
  }, { threshold: 0.01 });
  io.observe(foot);
})();
