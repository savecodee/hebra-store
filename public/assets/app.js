/* ===== منطق المتجر: السلة، صفحة المنتج، التشيك أوت ===== */
const CART_KEY = "hebra_cart_v1";
const API_URL = "https://hebr-eg.netlify.app/api/order";

const fmt = (n) => `${Number(n).toLocaleString("en-US")} ج.م`;

/* الأسعار من ملف واحد: assets/prices.json */
async function loadPrices() {
  try {
    const res = await fetch("assets/prices.json", { cache: "no-store" });
    const prices = await res.json();
    PRODUCTS.forEach((p) => { if (prices[p.id]) p.price = prices[p.id].price; });
  } catch (e) {
    /* لو الملف مش موجود، السعر بيفضل فاضي والواجهة بتوقف — مش بنعرض سعر غلط */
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
      <p class="short">${p.short}</p>
      <div class="price-row">
        <div class="price">${fmt(p.price)}<small>شامل الشحن • التوصيل علينا</small></div>
        <a class="card-link" href="product.html?id=${p.id}">شوف المنتج</a>
      </div>
    </div>
  </article>`;
}

/* ---------- الصفحة الرئيسية ---------- */
function initHome() {
  const grid = document.getElementById("grid");
  if (grid) grid.innerHTML = PRODUCTS.map(productCard).join("");
  const marquee = document.getElementById("marquee-track");
  if (marquee) {
    const items = ["دفع عند الاستلام", "السعر شامل الشحن", "بنطبع بعد الطلب", "توصيل لكل المحافظات", "من غير أي رسوم زيادة"];
    marquee.innerHTML = [...items, ...items].map((t) => `<span>${t}</span>`).join("");
  }
}

/* ---------- صفحة المنتج ---------- */
function initProduct() {
  const root = document.getElementById("pdp");
  if (!root) return;
  const id = new URLSearchParams(location.search).get("id") || "tee";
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
      <div class="pdp-price">${fmt(p.price)}<small>شامل الشحن • التوصيل علينا • الدفع عند الاستلام</small></div>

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

      <div class="opt">
        <label>الكمية</label>
        <div class="qty" id="qty">
          <button type="button" data-step="-1" aria-label="قلل الكمية">−</button>
          <span id="qty-val">1</span>
          <button type="button" data-step="1" aria-label="زود الكمية">+</button>
        </div>
      </div>

      <ul class="specs">
        ${p.specs.map((s) => `<li>${s}</li>`).join("")}
      </ul>
    </div>`;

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
    if (sum) sum.innerHTML = `<b>${fmt(p.price * state.qty)}</b>${state.qty} × ${fmt(p.price)} — شامل الشحن، التوصيل علينا`;
  }
  paintBuyBar();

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
    addToCart({ id: p.id, size: state.size, color: state.color, model, qty: state.qty });
    popCartBadge();
    const btn = document.getElementById("add-btn");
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
    const meta = [p.sizes.length ? `مقاس ${l.size}` : "", p.colors.length ? colorName(p, l.color) : "", l.model ? `موديل: ${l.model}` : ""].filter(Boolean).join(" • ");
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

  const gov = document.getElementById("gov");
  gov.innerHTML = `<option value="">اختار المحافظة</option>` + GOVERNORATES.map((g) => `<option>${g}</option>`).join("");

  document.getElementById("co-items").innerHTML = cart.map((l) => {
    const p = byId(l.id);
    const meta = [p.sizes.length ? `مقاس ${l.size}` : "", p.colors.length ? colorName(p, l.color) : "", l.model ? `موديل: ${l.model}` : "", `× ${l.qty}`].filter(Boolean).join(" • ");
    return `<div class="m-item"><img src="${p.image}" alt=""><div class="t"><b>${p.name}</b><br><span class="meta">${meta}</span></div><div class="p">${fmt(p.price * l.qty)}</div></div>`;
  }).join("");
  document.getElementById("co-total").textContent = fmt(cartTotal());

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
    let bad = null;
    if (data.name.length < 3) bad = "name";
    else if (!/^01[0125]\d{8}$/.test(data.phone)) bad = "phone";
    else if (!data.gov) bad = "gov";
    else if (data.address.length < 10) bad = "address";
    ["name", "phone", "gov", "address"].forEach((n) => showErr(n, n === bad));
    if (bad) {
      const el = form.querySelector(`[data-field="${bad}"] input, [data-field="${bad}"] select, [data-field="${bad}"] textarea`);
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
          items: cart.map((l) => ({ id: l.id, size: l.size, color: l.color, model: l.model, qty: l.qty }))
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
  const els = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
  els.forEach((e) => io.observe(e));
}

function applyBrand() {
  document.querySelectorAll("[data-brand]").forEach((el) => { el.textContent = BRAND.name; });
  const page = document.body.dataset.page;
  const titles = {
    home: `${BRAND.name} — تيشيرتات ومجات وكفرات مطبوعة`,
    product: document.title,
    cart: `السلة — ${BRAND.name}`,
    checkout: `إتمام الطلب — ${BRAND.name}`
  };
  if (titles[page]) document.title = titles[page];
}

document.addEventListener("DOMContentLoaded", async () => {
  await loadPrices();
  applyBrand();
  paintCartBadge();
  initHome();
  initProduct();
  initCart();
  initCheckout();
  initReveal();
});
