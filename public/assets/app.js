/* ===== منطق المتجر: السلة، صفحة المنتج، التشيك أوت ===== */
const CART_KEY = "hebra_cart_v1";
const API_URL = "https://hebr-eg.netlify.app/api/order";

const fmt = (n) => `${Number(n).toLocaleString("en-US")} ج.م`;

/* البيانات من الـAPI (Blobs). لو الـAPI وقع، بنرجع لملفات الموقع. */
async function loadData() {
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
  } catch (e) { /* fallback */ }
  try {
    const res = await fetch("assets/prices.json", { cache: "no-store" });
    const prices = await res.json();
    PRODUCTS.forEach((p) => { if (prices[p.id]) p.price = prices[p.id].price; });
  } catch (e) {
    console.error("prices.json failed", e);
  }
}

const byId = (id) => PRODUCTS.find((p) => p.id === id);
const colorName = (p, cid) => (p.colors.find((c) => c.id === cid) || p.colors[0]).name;

/* ---------- السلة ---------- */
function readCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((l) => l && byId(l.id) && l.qty > 0) : [];
  } catch (e) {
    return [];
  }
}
function writeCart(lines) {
  localStorage.setItem(CART_KEY, JSON.stringify(lines));
  paintCartBadge();
}
function lineKey(l) {
  return [l.id, l.size || "", l.color || "", (l.model || "").trim().toLowerCase()].join("|");
}
function addToCart(line) {
  const cart = readCart();
  const key = lineKey(line);
  const found = cart.find((l) => lineKey(l) === key);
  if (found) found.qty = Math.min(99, found.qty + line.qty);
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
const cartTotal = () => readCart().reduce((s, l) => s + byId(l.id).price * l.qty, 0);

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
    el.textContent = n;
    el.dataset.empty = n === 0 ? "true" : "false";
  });
}

/* ---------- عناصر مشتركة ---------- */
function productCard(p) {
  return `
  <article class="card reveal">
    <a class="card-media" href="product.html?id=${p.id}" aria-label="${p.name}">
      <img src="${p.image}" alt="${p.name}" loading="lazy" width="800" height="800">
    </a>
    <div class="card-body">
      <h3>${p.name}</h3>
      <p class="short">${p.short || p.productType || ""}</p>
      <div class="price-row">
        <div class="price">${fmt(p.price)}<small>${SHIPPING_LINE}</small></div>
        <a class="card-link" href="product.html?id=${p.id}">شوف المنتج</a>
      </div>
    </div>
  </article>`;
}

/* ---------- الصفحة الرئيسية ---------- */
const KIND_LABELS = { tee: "ملابس", mug: "مجات", hoodie: "هودي وسويت", cap: "كابات", tote: "شنط", case: "كفرات وأكسسوارات", kids: "أطفال", stationery: "ستيشنري", decor: "ديكور ومنزل", apron: "أبريونات", keychain: "مفاتيح", other: "حاجات تانية" };
const homeState = { kind: "all", q: "", sort: "new" };

function filteredProducts() {
  let list = PRODUCTS.slice();
  if (homeState.kind !== "all") list = list.filter((p) => (p.kind || "other") === homeState.kind);
  if (homeState.q) {
    const q = homeState.q.trim().toLowerCase();
    list = list.filter((p) => (p.name + " " + (p.short || "") + " " + (p.desc || "")).toLowerCase().includes(q));
  }
  if (homeState.sort === "cheap") list.sort((a, b) => a.price - b.price);
  else if (homeState.sort === "expensive") list.sort((a, b) => b.price - a.price);
  return list;
}

function paintGrid() {
  const grid = document.getElementById("grid");
  if (!grid) return;
  const list = filteredProducts();
  if (!PRODUCTS.length) {
    grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><h2>المنتجات بتنزل قريب</h2><p>بنجهّز أول دفعة. لو عندك تصميم عايز تطبعه، ابعتهولنا على واتساب.</p><a class="btn btn-primary" href="#" data-wa>كلمنا على واتساب</a></div>`;
    document.querySelectorAll("[data-wa]").forEach((el) => { el.href = `https://wa.me/${BRAND.whatsapp}`; });
    return;
  }
  grid.innerHTML = list.length
    ? list.map(productCard).join("")
    : `<div class="empty" style="grid-column:1/-1"><h2>مفيش نتايج</h2><p>جرّب كلمة تانية أو شيل الفلتر.</p></div>`;
  initReveal();
}

function initHome() {
  const grid = document.getElementById("grid");
  if (!grid) return;
  const bar = document.querySelector(".searchbar");
  if (bar && !PRODUCTS.length) bar.hidden = true;
  const kinds = [...new Set(PRODUCTS.map((p) => p.kind || "other"))];
  const filters = document.getElementById("filters");
  if (filters && kinds.length > 1) {
    filters.innerHTML = `<button class="chip" data-kind="all" aria-pressed="true">الكل</button>` +
      kinds.map((k) => `<button class="chip" data-kind="${k}" aria-pressed="false">${KIND_LABELS[k] || "حاجات"}</button>`).join("");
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

/* ---------- تتبع الطلب ---------- */
function initTrack() {
  const btn = document.getElementById("t-go");
  if (!btn) return;
  const err = document.getElementById("t-err");
  const out = document.getElementById("t-result");
  const labels = { new: "اتسجل وبنأكده", confirmed: "متأكد", shipped: "اتشحن", delivered: "وصل", cancelled: "ملغي" };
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
            <div style="font-size:13.5px;margin:10px 0">${o.items.map((i) => `• ${i.name}${i.size ? " (" + i.size + ")" : ""} × ${i.qty}`).join("<br>")}</div>
            ${o.hasImage ? '<p style="font-size:13px;color:var(--ink-soft)">صورة العميل: مرفوعة</p>' : ""}
            <b>${o.total} ج.م</b> — دفع عند الاستلام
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

  const state = { size: p.sizes[0] || "", color: p.colors[0].id, qty: 1 };

  root.innerHTML = `
    <div class="pdp-media reveal">
      <img src="${p.image}" alt="${p.name}" width="800" height="800">
    </div>
    <div class="reveal">
      <h1>${p.name}</h1>
      <p class="pdp-desc">${p.desc}</p>
      <div class="pdp-price">${fmt(p.price)}<small>${SHIPPING_LINE} • الدفع عند الاستلام</small></div>

      ${p.colors.length > 1 ? `
      <div class="opt">
        <label>اللون</label>
        <div class="chips" id="colors">
          ${p.colors.map((c) => `<button class="chip" type="button" data-color="${c.id}" aria-pressed="${c.id === state.color}"><span class="swatch" style="background:${c.hex}"></span>${c.name}</button>`).join("")}
        </div>
      </div>` : ""}

      ${p.sizes.length ? `
      <div class="opt">
        <label>المقاس</label>
        <div class="chips" id="sizes">
          ${p.sizes.map((s) => `<button class="chip" type="button" data-size="${s}" aria-pressed="${s === state.size}">${s}</button>`).join("")}
        </div>
      </div>` : ""}

      ${p.model ? `
      <div class="field" id="model-field">
        <label for="model">موديل الموبايل</label>
        <input id="model" type="text" placeholder="مثال: iPhone 13" autocomplete="off">
        <div class="hint">اكتب الموديل بالظبط زي ما هو مكتوب على الموبايل أو العلبة.</div>
        <div class="err">اكتب موديل الموبايل عشان نقدر نجهز الكفر.</div>
      </div>` : ""}

      ${p.acceptsCustomerImage ? `
      <div class="opt" id="cimg-block">
        <label>صورة الطبعة (من موبايلك)</label>
        <div class="cimg-picker">
          <div class="cimg-preview" id="cimg-preview">
            <img id="cimg-product" src="${p.image}" alt="">
            <img id="cimg-overlay" alt="" hidden>
            <button type="button" class="cimg-clear" id="cimg-clear" hidden aria-label="شيل الصورة">×</button>
          </div>
          <div class="cimg-side">
            <label class="btn btn-ghost" for="cimg-input" style="cursor:pointer">ارفع صورة</label>
            <input id="cimg-input" type="file" accept="image/*" capture="environment" hidden>
            <div class="hint">JPG أو PNG أو WEBP أو HEIC، لحد ١٥ ميجا، وأقل دقة ١٢٠٠ بكسل في أصغر ضلع.</div>
            <div class="err" id="cimg-err"></div>
            <label class="cimg-consent" id="cimg-consent-wrap" hidden>
              <input type="checkbox" id="cimg-consent"> الصورة بتاعتي وموافق تطبعوها
            </label>
          </div>
        </div>
      </div>` : ""}

      <div class="opt">
        <label>الكمية</label>
        <div class="qty" id="qty">
          <button type="button" data-step="-1" aria-label="قلل الكمية">−</button>
          <span id="qty-val">1</span>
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
    cimgInput.onchange = async (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      err.textContent = "";
      const okTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"];
      if (!okTypes.includes(file.type.toLowerCase())) { err.textContent = "الملف لازم يكون صورة (JPG أو PNG أو WEBP أو HEIC)."; return; }
      if (file.size > 15 * 1024 * 1024) { err.textContent = "الصورة أكبر من ١٥ ميجا."; return; }
      // اقرأ الصورة واعرضها
      const dataUrl = await new Promise((res) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = () => res("");
        fr.readAsDataURL(file);
      });
      if (!dataUrl) { err.textContent = "مش قادرين نقرا الصورة، جرّب صورة تانية."; return; }
      const dims = await new Promise((res) => {
        const im = new Image();
        im.onload = () => res({ w: im.naturalWidth, h: im.naturalHeight });
        im.onerror = () => res(null);
        im.src = dataUrl;
      });
      if (!dims) { err.textContent = "المتصفح مش قادر يعرض الصيغة دي. حوّلها لـJPG وجرّب تاني."; return; }
      if (Math.min(dims.w, dims.h) < 1200) {
        err.textContent = "دقة الصورة قليلة (" + dims.w + "×" + dims.h + "). الطبعة ممكن تطلع مش واضحة — تقدر تكمّل لو عايز.";
      }
      // ارفع الأصل من غير تصغير
      const up = await fetch("/api/customer-image", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dataUrl, name: file.name }) });
      const uj = await up.json();
      if (!uj.ok) { err.textContent = uj.error === "too-big" ? "الصورة أكبر من ١٥ ميجا." : "الرفع مرفض، جرّب تاني."; return; }
      cimg.key = uj.key; cimg.name = file.name;
      overlay.src = dataUrl; overlay.hidden = false;
      clearBtn.hidden = false;
      consentWrap.hidden = false;
    };
    clearBtn.onclick = () => {
      cimg.key = ""; cimg.name = "";
      cimgInput.value = "";
      overlay.hidden = true; clearBtn.hidden = true; consentWrap.hidden = true;
      consent.checked = false; err.textContent = "";
    };
  }

  const qtyVal = document.getElementById("qty-val");
  document.getElementById("qty").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-step]");
    if (!b) return;
    state.qty = Math.max(1, Math.min(99, state.qty + Number(b.dataset.step)));
    qtyVal.textContent = state.qty;
    paintBuyBar();
  });

  const colors = document.getElementById("colors");
  if (colors) colors.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-color]");
    if (!b) return;
    state.color = b.dataset.color;
    [...colors.children].forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
  });

  const sizes = document.getElementById("sizes");
  if (sizes) sizes.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-size]");
    if (!b) return;
    state.size = b.dataset.size;
    [...sizes.children].forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
  });

  function paintBuyBar() {
    const sum = document.getElementById("buy-sum");
    if (sum) sum.innerHTML = `<b>${fmt(p.price * state.qty)}</b>${state.qty} × ${fmt(p.price)} — ${SHIPPING_LINE}`;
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
    const modelField = document.getElementById("model-field");
    let model = "";
    if (p.model) {
      const input = document.getElementById("model");
      model = input.value.trim();
      if (model.length < 2) {
        modelField.dataset.invalid = "true";
        input.focus();
        return;
      }
      modelField.dataset.invalid = "false";
    }
    if (cimg.key && !document.getElementById("cimg-consent").checked) {
      document.getElementById("cimg-err").textContent = "لازم توافق إن الصورة بتاعتك وإننا نطبعها.";
      document.getElementById("cimg-consent").focus();
      return;
    }
    addToCart({ id: p.id, size: state.size, color: state.color, model, qty: state.qty, customerImage: cimg.key, customerImageName: cimg.name });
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

  if (!cart.length) {
    empty.hidden = false;
    body.hidden = true;
    return;
  }
  empty.hidden = true;
  body.hidden = false;

  list.innerHTML = cart.map((l) => {
    const p = byId(l.id);
    const key = lineKey(l);
    const meta = [p.sizes.length ? `مقاس ${l.size}` : "", p.colors.length ? colorName(p, l.color) : "", l.model ? `موديل: ${l.model}` : "", l.customerImage ? "صورة العميل: مرفوعة" : ""].filter(Boolean).join(" • ");
    return `
      <article class="citem" data-key="${key}">
        <img src="${p.image}" alt="${p.name}" width="78" height="78">
        <div>
          <h3>${p.name}</h3>
          <div class="meta">${meta}</div>
          <div class="row">
            <div class="qty">
              <button type="button" data-step="-1" aria-label="قلل">−</button>
              <span>${l.qty}</span>
              <button type="button" data-step="1" aria-label="زود">+</button>
            </div>
            <div class="line-price">${fmt(p.price * l.qty)}</div>
          </div>
          <div class="row"><button class="rm" type="button" data-rm>شيل من السلة</button></div>
        </div>
      </article>`;
  }).join("");

  const totalEl = document.getElementById("cart-total");
  const countEl = document.getElementById("cart-lines");
  const paint = () => {
    const c = readCart();
    if (!c.length) { location.reload(); return; }
    totalEl.textContent = fmt(cartTotal());
    countEl.textContent = `${c.reduce((s, l) => s + l.qty, 0)} قطعة`;
    document.querySelectorAll(".citem").forEach((el) => {
      const line = c.find((l) => lineKey(l) === el.dataset.key);
      if (line) {
        el.querySelector(".qty span").textContent = line.qty;
        el.querySelector(".line-price").textContent = fmt(byId(line.id).price * line.qty);
      }
    });
  };

  list.addEventListener("click", (e) => {
    const item = e.target.closest(".citem");
    if (!item) return;
    const key = item.dataset.key;
    const line = readCart().find((l) => lineKey(l) === key);
    if (!line) return;
    const step = e.target.closest("button[data-step]");
    if (step) { setQty(key, line.qty + Number(step.dataset.step)); paint(); }
    if (e.target.closest("button[data-rm]")) {
      item.classList.add("removing");
      setTimeout(() => { removeLine(key); paint(); }, 200);
    }
  });
  paint();
}

/* ---------- التشيك أوت ---------- */
function initCheckout() {
  const form = document.getElementById("co-form");
  if (!form) return;
  const cart = readCart();
  if (!cart.length) {
    document.getElementById("co-body").hidden = true;
    document.getElementById("co-empty").hidden = false;
    return;
  }
  document.getElementById("co-empty").hidden = true;
  document.getElementById("co-body").hidden = false;

  const gov = document.getElementById("gov");
  gov.innerHTML = `<option value="">اختار المحافظة</option>` + GOVERNORATES.map((g) => `<option>${g}</option>`).join("");

  document.getElementById("co-items").innerHTML = cart.map((l) => {
    const p = byId(l.id);
    const meta = [p.sizes.length ? `مقاس ${l.size}` : "", p.colors.length ? colorName(p, l.color) : "", l.model ? `موديل: ${l.model}` : "", l.customerImage ? "صورة العميل: مرفوعة" : "", `× ${l.qty}`].filter(Boolean).join(" • ");
    return `<div class="m-item"><img src="${p.image}" alt=""><div class="t"><b>${p.name}</b><br><span class="meta">${meta}</span></div><div class="p">${fmt(p.price * l.qty)}</div></div>`;
  }).join("");
  document.getElementById("co-total").textContent = fmt(cartTotal());

  let appliedCoupon = "";
  let appliedDiscount = 0;
  const couponBtn = document.getElementById("coupon-apply");
  const couponMsg = document.getElementById("coupon-msg");
  const discountRow = document.getElementById("discount-row");
  const surchargeFor = (gov) => Number(((window.STORE_SETTINGS || {}).shipping || {})[gov] || 0);
  const paintTotal = () => {
    const gov = form.gov.value;
    const extra = surchargeFor(gov);
    const shipRow = document.getElementById("ship-row");
    if (shipRow) {
      if (gov && extra > 0) { shipRow.hidden = false; document.getElementById("ship-val").textContent = "+" + fmt(extra); }
      else { shipRow.hidden = true; }
    }
    document.getElementById("co-total").textContent = fmt(Math.max(0, cartTotal() - appliedDiscount + extra));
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
          items: cart.map((l) => ({ id: l.id, size: l.size, color: l.color, model: l.model, qty: l.qty, customerImage: l.customerImage || "", customerImageName: l.customerImageName || "" }))
        })
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) throw new Error(out.error || "failed");
      localStorage.removeItem(CART_KEY);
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
      const trackLink = document.getElementById("ok-track");
      if (trackLink) trackLink.href = `track.html?order=${encodeURIComponent(out.orderNo)}&phone4=${data.phone.slice(-4)}`;
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      btn.disabled = false;
      btn.textContent = "أكد الطلب";
      const note = document.getElementById("co-error");
      note.hidden = false;
      note.textContent = "مش قادرين نبعت الطلب دلوقتي. جرّب تاني، أو ابعتلنا على واتساب.";
    }
  });
}

/* ---------- مشترك ---------- */
function initReveal() {
  const els = [...document.querySelectorAll(".reveal")];
  document.querySelectorAll(".grid .card").forEach((c, i) => c.style.setProperty("--d", (i % 6) * 0.06 + "s"));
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
  applyBrand();
  paintCartBadge();
  initHome();
  initProduct();
  initCart();
  initCheckout();
  initTrack();
  initReveal();
  initParallax();
})();
document.addEventListener("DOMContentLoaded", () => window.STORE_READY);
