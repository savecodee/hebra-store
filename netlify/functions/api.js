/* API المتجر: منتجات + أدمن + أوردرات — كل البيانات في Netlify Blobs */
const crypto = require("crypto");

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS"
};
const json = (statusCode, obj, extraHeaders) => ({
  statusCode,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS, ...(extraHeaders || {}) },
  body: JSON.stringify(obj)
});

const { getStore: storeFor } = require("../../lib/store");
function blobs(name) {
  return storeFor(name);
}
const SITE = (process.env.SITE_URL || "https://hebr-eg.netlify.app").replace(/\/$/, "");

const SECRET = process.env.ADMIN_SECRET || "dev-secret-change-me";
const PASSWORD = process.env.ADMIN_PASSWORD || "";

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  return `${body}.${mac}`;
}
function verify(token) {
  if (!token || !token.includes(".")) return null;
  const [body, mac] = token.split(".");
  const want = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch (e) { return null; }
}
function readCookie(event, name) {
  const raw = event.headers.cookie || event.headers.Cookie || "";
  const m = raw.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : "";
}
const isAdmin = (event) => Boolean(verify(readCookie(event, "hebra_admin")));
/* أرقام الفورمات: بنرفض القيمة الغلط بدل ما نحوّلها لقيمة افتراضية في صمت */
const isBlank = (v) => v == null || String(v).trim() === "";
const numOk = (v) => !isBlank(v) && Number.isFinite(num(v)) && /^[0-9٠-٩]+(\.[0-9٠-٩]+)?$/.test(String(v).replace(/[\s,،٬]/g, ""));
const badNum = (error, message) => json(422, { ok: false, error, message });

const DEFAULT_SETTINGS = { storeName: "حبرة", shippingLine: "شامل الشحن", contact: "201064177487", whatsappNote: "كلمنا على واتساب", shipping: {}, kinds: [], models: [], deposit: { enabled: true, percent: 50, number: "01064177487" }, telegramChat: "", offers: { text: "", endAt: "" }, pixelId: "", bundles: { enabled: true, tiers: [{ qty: 2, percent: 10 }, { qty: 3, percent: 15 }] } };

function normalizeOptions(list) {
  return (Array.isArray(list) ? list : []).slice(0, 8).map((o) => ({
    id: slug(o.id || o.label || "opt"),
    label: clean(o.label, 40),
    values: (Array.isArray(o.values) ? o.values : []).slice(0, 60).map((v) => ({
      id: slug(v.id || v.label || "v"),
      label: clean(v.label, 40),
      extra: Math.max(0, Math.round(num(v.extra)))
    })).filter((v) => v.label)
  })).filter((o) => o.label && o.values.length);
}

async function getProducts() {
  const s = blobs("hebra");
  const list = await s.get("products", { type: "json" });
  return Array.isArray(list) ? list : [];
}
async function setProducts(list) {
  const s = blobs("hebra");
  await s.setJSON("products", list);
}
async function getSettings() {
  const s = blobs("hebra");
  const v = await s.get("settings", { type: "json" });
  return { ...DEFAULT_SETTINGS, ...(v || {}) };
}
async function getCoupons() {
  const s = blobs("hebra");
  const list = await s.get("coupons", { type: "json" });
  return Array.isArray(list) ? list : [];
}
async function setCoupons(list) {
  const s = blobs("hebra");
  await s.setJSON("coupons", list);
}
function couponValid(c, subtotal) {
  if (!c || c.active === false) return { ok: false, reason: "not-found" };
  if (c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()) return { ok: false, reason: "expired" };
  if (Number(c.maxUses) > 0 && Number(c.used || 0) >= Number(c.maxUses)) return { ok: false, reason: "used-up" };
  const value = Math.max(0, Number(c.value) || 0);
  let discount = c.type === "percent" ? Math.round(subtotal * Math.min(value, 100) / 100) : Math.min(value, subtotal);
  return { ok: true, discount, code: c.code, type: c.type, value };
}

async function getOrders() {
  const s = blobs("hebra");
  const list = await s.get("orders", { type: "json" });
  return Array.isArray(list) ? list : [];
}
async function setOrders(list) {
  const s = blobs("hebra");
  await s.setJSON("orders", list);
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const toEnDigits = (v) => String(v == null ? "" : v).replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/[،,٬\s]/g, "").trim();
const num = (v) => { const n = Number(toEnDigits(v)); return Number.isFinite(n) ? n : 0; };
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const slug = (s) => clean(s, 40).toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, "-").replace(/^-|-$/g, "") || "p";

function normalizeProduct(p) {
  const colors = Array.isArray(p.colors) ? p.colors.slice(0, 8).map((c) => ({
    id: slug(c.id || c.name || "c"), name: clean(c.name, 30), hex: /^#[0-9a-f]{3,8}$/i.test(c.hex || "") ? c.hex : "#15150F"
  })) : [];
  return {
    id: p.id ? clean(p.id, 60) : `${slug(p.name)}-${Math.random().toString(36).slice(2, 6)}`,
    name: clean(p.name, 80),
    kind: slug(p.kind || "other"),
    productType: clean(p.productType, 60),
    price: Math.max(0, Math.round(num(p.price))),
    cost: Math.max(0, Math.round(num(p.cost))),
    depositFixed: Math.max(0, Math.round(num(p.depositFixed))),
    short: clean(p.short, 90),
    desc: clean(p.desc, 600),
    image: clean(p.image, 300),
    sizes: Array.isArray(p.sizes) ? p.sizes.slice(0, 12).map((x) => clean(x, 12)).filter(Boolean) : [],
    options: normalizeOptions(p.options),
    colors,
    model: Boolean(p.model),
    acceptsCustomerImage: Boolean(p.acceptsCustomerImage),
    note: clean(p.note, 140),
    active: p.active !== false
  };
}

/* ---------- تنضيف الملفات ---------- */
async function deleteOrderFiles(order) {
  const s = blobs("hebra");
  const keys = [];
  if (order.customerImage && order.customerImage.key) keys.push(order.customerImage.key);
  (order.items || []).forEach((i) => { if (i.customerImage && i.customerImage.key) keys.push(i.customerImage.key); });
  if (order.deposit && order.deposit.proof && order.deposit.proof.key) keys.push(order.deposit.proof.key);
  const uniq = [...new Set(keys)];
  let deleted = 0;
  for (const k of uniq) { try { await s.delete(k); deleted++; } catch (e) { /* مش موجود */ } }
  return { deleted, keys: uniq };
}

async function sweepOldFiles(days) {
  const s = blobs("hebra");
  const cutoff = Date.now() - days * 24 * 3600 * 1000;
  let scanned = 0, removed = 0;
  for (const prefix of ["deposit-proof/", "customer/", "deposit/"]) {
    let list = [];
    try { list = await s.list(prefix); } catch (e) { list = []; }
    for (const b of list) {
      scanned++;
      const at = b.uploadedAt ? new Date(b.uploadedAt).getTime() : 0;
      if (at && at < cutoff) { try { await s.delete(b.key); removed++; } catch (e) {} }
    }
  }
  return { scanned, removed, days };
}

async function usageReport() {
  const orders = await getOrders();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  let ordersMonth = 0, uploadsMonth = 0, bytesMonth = 0;
  for (const o of orders) {
    const at = new Date(o.createdAt || 0).getTime();
    const files = [];
    if (o.customerImage) files.push(o.customerImage);
    (o.items || []).forEach((i) => { if (i.customerImage) files.push(i.customerImage); });
    if (o.deposit && o.deposit.proof) files.push(o.deposit.proof);
    if (at >= monthStart) {
      ordersMonth++;
      uploadsMonth += files.length;
      files.forEach((f) => { bytesMonth += Number(f.size || 0); });
    }
  }
  const live = [];
  for (const o of orders) {
    if (o.filesDeletedAt) continue;
    if (o.customerImage) live.push(o.customerImage);
    (o.items || []).forEach((i) => { if (i.customerImage) live.push(i.customerImage); });
    if (o.deposit && o.deposit.proof) live.push(o.deposit.proof);
  }
  const liveBytes = live.reduce((a, f) => a + Number(f.size || 0), 0);
  const estAdvanced = uploadsMonth + ordersMonth * 2 + Math.round(ordersMonth * 0.3);
  return {
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
    ordersMonth, uploadsMonth,
    estAdvanced, advancedBudget: 2000,
    estStorageMB: Math.round((liveBytes + 2.8 * 1024 * 1024) / 1024 / 1024 * 10) / 10,
    storageBudgetMB: 1024,
    liveFiles: live.length,
    orders: orders.length
  };
}

exports.handler = async (event) => {
  const path = (event.path || "").replace(/^\/\.netlify\/functions\/api/, "").replace(/^\/api/, "") || "/";
  const q = event.queryStringParameters || {};
  try {
    if (event.httpMethod === "OPTIONS") return json(204, {});

    /* ---------- عام ---------- */
    if (path === "/health") {
      try {
        const s = blobs("hebra");
        await s.setJSON("health", { at: new Date().toISOString() });
        const back = await s.get("health", { type: "json" });
        return json(200, { ok: true, blobs: true, readBack: back && back.at });
      } catch (e) {
        return json(200, { ok: false, blobs: false, error: String(e && e.message || e) });
      }
    }

    if (path === "/products" && event.httpMethod === "GET") {
      const products = (await getProducts()).filter((p) => p.active !== false);
      return json(200, { ok: true, products }, { "cache-control": "public, s-maxage=60, stale-while-revalidate=300" });
    }
    if (path === "/settings" && event.httpMethod === "GET") {
      return json(200, { ok: true, settings: await getSettings() }, { "cache-control": "public, s-maxage=60, stale-while-revalidate=300" });
    }
    if ((path.startsWith("/img/") || path.startsWith("/customer/") || path.startsWith("/deposit/") || path.startsWith("/deposit-proof/")) && event.httpMethod === "GET") {
      const key = decodeURIComponent(path.replace(/^\//, ""));
      const s = blobs("hebra");
      const entry = await s.getWithMetadata(key, { type: "arrayBuffer" });
      if (!entry || !entry.data) return json(404, { ok: false });
      return {
        statusCode: 200,
        headers: { "content-type": (entry.metadata && entry.metadata.type) || "image/jpeg", "cache-control": "public, max-age=31536000, immutable", ...CORS },
        body: Buffer.from(entry.data).toString("base64"),
        isBase64Encoded: true
      };
    }

    /* ---------- أوردر (من المتجر) ---------- */
    const now0 = () => new Date().toISOString();
    if (path === "/order" && event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const c = body.customer || {};
      const customer = { name: clean(c.name, 80), phone: clean(c.phone, 20).replace(/[\s-]/g, ""), gov: clean(c.gov, 40), address: clean(c.address, 300), notes: clean(c.notes, 300) };
      const errors = [];
      if (customer.name.length < 3) errors.push("name");
      if (!/^01[0125]\d{8}$/.test(customer.phone)) errors.push("phone");
      if (!customer.gov) errors.push("gov");
      if (customer.address.length < 10) errors.push("address");

      const products = (await getProducts()).filter((p) => p.active !== false);
      const items = [];
      for (const it of (Array.isArray(body.items) ? body.items.slice(0, 20) : [])) {
        const p = products.find((x) => x.id === it.id);
        const qty = Math.floor(Number(it.qty));
        if (!p || !(qty >= 1 && qty <= 20)) { errors.push("items"); continue; }
        const imgKey = it.customerImage && String(it.customerImage).startsWith("customer/") ? clean(it.customerImage, 200) : "";
        const chosen = [];
        let extra = 0;
        for (const g of (p.options || [])) {
          const raw = String((it.opts || {})[g.id] || "");
          const v = g.values.find((x) => x.id === raw) || g.values.find((x) => x.label === raw) || g.values[0];
          if (!v) continue;
          chosen.push({ label: g.label, value: v.label });
          extra += Number(v.extra) || 0;
        }
        const gross = (p.price + extra) * qty;
        items.push({
          id: p.id, name: p.name, price: p.price, qty, opts: chosen, extra,
          line: gross,
          depositFixed: Math.max(0, Math.round(Number(p.depositFixed) || 0)),
          customerImage: imgKey ? { key: imgKey, url: `/api/${imgKey}`, originalName: clean(it.customerImageName, 80), size: Math.max(0, Math.round(Number(it.customerImageSize) || 0)) } : null
        });
      }
      if (!items.length) errors.push("items");
      if (errors.length) return json(422, { ok: false, error: "invalid", fields: [...new Set(errors)] });

      const coupons = await getCoupons();
      let discount = 0, couponCode = "";
      if (body.coupon) {
        const c = coupons.find((x) => String(x.code).toUpperCase() === clean(body.coupon, 30).toUpperCase());
        const subtotal0 = items.reduce((a, i) => a + i.line, 0);
        const v = couponValid(c, subtotal0);
        if (!v.ok) return json(422, { ok: false, error: "coupon-invalid", reason: v.reason });
        discount = v.discount;
        couponCode = v.code;
        c.used = Number(c.used || 0) + 1;
        await setCoupons(coupons);
      }

      const now = new Date();
      const orderNo = `HB-${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const subtotal = items.reduce((s, i) => s + i.line, 0);
      const settings = await getSettings();
      const bcfg = settings.bundles || {};
      const tiers = (bcfg.enabled !== false && Array.isArray(bcfg.tiers)) ? bcfg.tiers.slice().sort((x, y) => y.qty - x.qty) : [];
      const pctFor = (qty) => { const t = tiers.find((x) => qty >= Number(x.qty)); return t ? Math.min(90, Math.max(0, Math.round(Number(t.percent) || 0))) : 0; };
      let bundleDiscount = 0;
      for (const it of items) {
        const pct = pctFor(it.qty);
        it.bundlePercent = pct;
        it.bundleDiscount = pct > 0 ? Math.round(it.line * pct / 100) : 0;
        bundleDiscount += it.bundleDiscount;
      }
      const surcharge = Math.max(0, Math.round(Number((settings.shipping || {})[customer.gov] || 0)));
      const total = Math.max(0, subtotal - bundleDiscount - discount + surcharge);
      const withImage = items.filter((i) => i.customerImage);
      if (withImage.length && body.customerImageConsent !== true) {
        return json(422, { ok: false, error: "consent-required" });
      }
      const customerImage = withImage.length ? withImage[0].customerImage : null;

      const depCfg = settings.deposit || {};
      const wantDeposit = depCfg.enabled !== false;
      const proofKey = body.depositProof && String(body.depositProof).startsWith("deposit-proof/") ? clean(body.depositProof, 200) : "";
      if (wantDeposit && !proofKey) return json(422, { ok: false, error: "deposit-required" });
      let deposit = null;
      if (wantDeposit) {
        const pct = Math.min(100, Math.max(1, Math.round(Number(depCfg.percent) || 50)));
        const fixedSum = items.reduce((s2, i) => s2 + (i.depositFixed > 0 ? i.depositFixed * i.qty : 0), 0);
        const amount = Math.min(total, Math.max(1, fixedSum > 0 ? fixedSum : Math.round(total * pct / 100)));
        deposit = { amount, remaining: Math.max(0, total - amount), percent: pct, number: clean(depCfg.number, 30), paid: false, paidAt: null, proof: { key: proofKey, url: `/api/${proofKey}`, at: now0(), size: Math.max(0, Math.round(Number(body.depositProofSize) || 0)) }, rejectedAt: null };
      }
      const order = { id: orderNo, orderNo, createdAt: now.toISOString(), status: deposit ? "deposit_pending" : "new", customer, items, subtotal, bundleDiscount, discount, coupon: couponCode, surcharge, total, payment: deposit ? "deposit" : "cod", deposit, customerImage };

      let notified = false;
      const token = process.env.TELEGRAM_BOT_TOKEN, chat = String(settings.telegramChat || process.env.TELEGRAM_CHAT_ID || "").trim();
      if (token && chat) {
        const lines = items.map((i) => `• ${i.name}${i.size ? ` مقاس ${i.size}` : ""} × ${i.qty} = ${i.line} ج.م`);
        const couponLine = couponCode ? `كوبون ${couponCode}: -${discount} ج.م` : "";
        const shipLine = surcharge > 0 ? `شحن إضافي (${customer.gov}): +${surcharge} ج.م` : "";
        const itemLines = items.map((i) => `• ${i.name}${i.opts && i.opts.length ? " — " + i.opts.map((o) => `${o.label}: ${o.value}`).join(" · ") : ""} × ${i.qty} = ${i.line} ج.م`);
        const bundleLine = bundleDiscount > 0 ? `خصم الكمية: -${bundleDiscount} ج.م` : "";
        const payLine = deposit
          ? [`💰 الإجمالي: ${total} ج.م`, `عربون ${deposit.percent}%: ${deposit.amount} ج.م — مستني تأكيد`, `الباقي عند الاستلام: ${deposit.remaining} ج.م`, `التحصيل: إنستاباي أو محفظة ${deposit.number}`]
          : [`💰 الإجمالي: ${total} ج.م — دفع عند الاستلام`];
        const text = [`🛒 طلب جديد في ${settings.storeName} — ${orderNo}`, "", `👤 ${customer.name}`, `📱 ${customer.phone}`, `🗺️ ${customer.gov}`, `🏠 ${customer.address}`, customer.notes ? `📝 ${customer.notes}` : "", "", ...itemLines, "", bundleLine, couponLine, shipLine, ...payLine].filter(Boolean).join("\n");
        const replyMarkup = deposit ? { inline_keyboard: [[{ text: "✅ تأكيد العربون", callback_data: `dep:${orderNo}:paid` }, { text: "❌ رفض", callback_data: `dep:${orderNo}:reject` }]] } : undefined;
        try {
          const proofUrl = deposit && deposit.proof ? `${SITE}${deposit.proof.url}` : "";
          const api = customerImage
            ? { method: "sendPhoto", body: { chat_id: chat, photo: `${SITE}${customerImage.url}`, caption: `${text}\n\nصورة العميل: مرفوعة`, reply_markup: replyMarkup } }
            : proofUrl
              ? { method: "sendPhoto", body: { chat_id: chat, photo: proofUrl, caption: `${text}\n\n🧾 صورة تحويل العربون مرفوعة`, reply_markup: replyMarkup } }
              : { method: "sendMessage", body: { chat_id: chat, text, disable_web_page_preview: true, reply_markup: replyMarkup } };
          const r = await fetch(`https://api.telegram.org/bot${token}/${api.method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(api.body) });
          const out = await r.json().catch(() => ({}));
          notified = Boolean(out && out.ok);
          if (out && out.ok && out.result && out.result.message_id) order.telegramMessageId = out.result.message_id;
        } catch (e) { /* ignore */ }
      }
      /* كتابة واحدة للأوردرات بعد تيليجرام — الأوردر يكلّف عملية تخزين واحدة */
      const orders = await getOrders();
      orders.unshift(order);
      await setOrders(orders.slice(0, 2000));
      /* ما بنقولش للعميل "وصلنا طلبك" غير بعد ما نتأكد إنه اتكتب فعلًا */
      let saved = false;
      for (let i = 0; i < 4 && !saved; i++) {
        const back = await getOrders();
        saved = back.some((x) => x && x.orderNo === orderNo);
        if (!saved) await new Promise((r) => setTimeout(r, 300));
      }
      if (!saved) return json(500, { ok: false, saved: false, error: "not-saved", message: "الطلب ما اتسجلش على السيرفر. جرّب تاني أو كلمنا على واتساب." });
      return json(200, { ok: true, saved: true, orderNo, total, subtotal, discount, surcharge, notified, deposit: deposit ? { amount: deposit.amount, remaining: deposit.remaining, percent: deposit.percent, number: deposit.number, proof: true } : null });
    }

    if (path === "/customer-image" && event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const dataUrl = String(body.dataUrl || "");
      const m = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
      if (!m) return json(422, { ok: false, error: "bad-image" });
      const type = m[1].toLowerCase();
      const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"];
      if (!allowed.includes(type)) return json(415, { ok: false, error: "type" });
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > 10 * 1024 * 1024) return json(413, { ok: false, error: "too-big" });
      const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : type.includes("hei") ? "heic" : "jpg";
      const key = `customer/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
      const store = blobs("hebra");
      await store.set(key, buf, { metadata: { type, name: clean(body.name, 80) } });
      return json(200, { ok: true, key, url: `/api/${key}`, originalName: clean(body.name, 80) });
    }

    if (path === "/deposit-image" && event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const dataUrl = String(body.dataUrl || "");
      const m = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
      if (!m) return json(422, { ok: false, error: "bad-image" });
      const type = m[1].toLowerCase();
      const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif"];
      if (!allowed.includes(type)) return json(415, { ok: false, error: "type" });
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > 8 * 1024 * 1024) return json(413, { ok: false, error: "too-big" });
      const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : type.includes("hei") ? "heic" : "jpg";
      const key = `deposit-proof/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
      await blobs("hebra").set(key, buf, { metadata: { type } });
      return json(200, { ok: true, key, url: `/api/${key}` });
    }

    if (path === "/coupon" && event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const code = clean(body.code, 30).toUpperCase();
      const subtotal = Math.max(0, Math.round(Number(body.subtotal) || 0));
      const c = (await getCoupons()).find((x) => String(x.code).toUpperCase() === code);
      const v = couponValid(c, subtotal);
      if (!v.ok) return json(200, { ok: false, error: v.reason });
      return json(200, { ok: true, code: v.code, discount: v.discount, type: v.type, value: v.value });
    }

    if (path === "/track" && event.httpMethod === "GET") {
      const orderNo = clean(q.orderNo, 40);
      const phone4 = clean(q.phone4, 8).replace(/\D/g, "");
      if (!orderNo || phone4.length < 4) return json(422, { ok: false, error: "missing" });
      const orders = await getOrders();
      const o = orders.find((x) => x.orderNo.toUpperCase() === orderNo.toUpperCase());
      if (!o) return json(404, { ok: false, error: "not-found" });
      if (String(o.customer.phone).slice(-4) !== phone4) return json(403, { ok: false, error: "wrong-phone" });
      return json(200, { ok: true, order: { orderNo: o.orderNo, status: o.status, createdAt: o.createdAt, total: o.total, hasImage: Boolean(o.customerImage), items: o.items.map((i) => ({ name: i.name, qty: i.qty, size: i.size, line: i.line })) } });
    }

    /* ---------- أدمن ---------- */
    if (path === "/admin/login" && event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      if (!PASSWORD) return json(500, { ok: false, error: "no-password-configured" });
      const given = String(body.password || "");
      const ok = given.length === PASSWORD.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(PASSWORD));
      if (!ok) return json(401, { ok: false, error: "wrong-password" });
      const token = sign({ exp: Date.now() + 30 * 24 * 3600 * 1000 });
      return json(200, { ok: true }, { "set-cookie": `hebra_admin=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${30 * 24 * 3600}` });
    }
    if (path === "/admin/logout" && event.httpMethod === "POST") {
      return json(200, { ok: true }, { "set-cookie": "hebra_admin=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
    }
    if (path === "/admin/session" && event.httpMethod === "GET") {
      return json(200, { ok: isAdmin(event) });
    }
    /* ---------- كناسة أسبوعية (cron) ---------- */
    if (path === "/cron/sweep" && (event.httpMethod === "GET" || event.httpMethod === "POST")) {
      const secret = process.env.CRON_SECRET || "";
      const hdr = event.headers.authorization || event.headers.Authorization || "";
      const isCron = secret ? hdr === `Bearer ${secret}` : false;
      if (!isCron && !isAdmin(event)) return json(401, { ok: false, error: "unauthorized" });
      const out = await sweepOldFiles(30);
      return json(200, { ok: true, ...out });
    }
    if (path === "/admin/usage" && event.httpMethod === "GET") {
      if (!isAdmin(event)) return json(401, { ok: false, error: "unauthorized" });
      return json(200, { ok: true, usage: await usageReport() });
    }
    if (path === "/admin/import" && event.httpMethod === "POST") {
      /* استيراد نسخة JSON كاملة (نفس صيغة /admin/export?files=1) — بيستخدم في نقل البيانات */
      if (!isAdmin(event)) return json(401, { ok: false, error: "unauthorized" });
      let body;
      try { body = JSON.parse(event.body || "{}"); } catch (e) { return json(422, { ok: false, error: "bad-json", message: "الملف مش JSON صالح" }); }
      const st = blobs("hebra");
      const done = { products: 0, orders: 0, settings: 0, coupons: 0, files: 0, skippedFiles: 0 };
      if (Array.isArray(body.products)) { await st.setJSON("products", body.products); done.products = body.products.length; }
      if (Array.isArray(body.orders)) { await st.setJSON("orders", body.orders); done.orders = body.orders.length; }
      if (Array.isArray(body.coupons)) { await st.setJSON("coupons", body.coupons); done.coupons = body.coupons.length; }
      if (body.settings && typeof body.settings === "object") { await st.setJSON("settings", body.settings); done.settings = 1; }
      for (const f of Array.isArray(body.files) ? body.files : []) {
        if (!f || !f.key || !f.data) { done.skippedFiles++; continue; }
        try { await st.set(f.key, Buffer.from(String(f.data), "base64"), { metadata: { type: f.mime || "application/octet-stream" } }); done.files++; }
        catch (e) { done.skippedFiles++; }
      }
      return json(200, { ok: true, imported: done });
    }
    if (path === "/admin/export" && event.httpMethod === "GET") {
      if (!isAdmin(event)) return json(401, { ok: false, error: "unauthorized" });
      const withFiles = String((event.queryStringParameters || {}).files || "") === "1";
      const products = await getProducts();
      const orders = await getOrders();
      const settings = await getSettings();
      const coupons = await getCoupons();
      /* مراجع كل الملفات — ولو files=1 بيتضاف محتوى الملف نفسه base64 */
      const fileRefs = [];
      const push = (o, kind, f) => {
        if (!f || !f.key) return;
        fileRefs.push({ orderNo: o.orderNo || o.id, kind, key: f.key, url: f.url || `/api/${f.key}`, originalName: f.originalName || "", size: Number(f.size || 0) });
      };
      orders.forEach((o) => {
        push(o, "design", o.customerImage);
        (o.items || []).forEach((i) => push(o, "design", i.customerImage));
        if (o.deposit) push(o, "proof", o.deposit.proof);
      });
      if (withFiles) {
        const st = blobs("hebra");
        for (const ref of fileRefs) {
          try {
            const entry = await st.getWithMetadata(ref.key, { type: "arrayBuffer" });
            if (entry && entry.data) ref.data = Buffer.from(entry.data).toString("base64");
          } catch (e) { /* مش موجود */ }
        }
      }
      const dump = {
        exportedAt: new Date().toISOString(),
        includesFiles: withFiles,
        files: fileRefs,
        products, orders, settings, coupons
      };
      return {
        statusCode: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="hebra-backup-${new Date().toISOString().slice(0, 10)}.json"`,
          "cache-control": "no-store",
          ...CORS
        },
        body: JSON.stringify(dump, null, 2)
      };
    }
    if (path.startsWith("/admin/") && !isAdmin(event)) return json(401, { ok: false, error: "unauthorized" });

    if (path === "/admin/blob-debug" && event.httpMethod === "GET") {
      const { head, get } = require("@vercel/blob");
      const token = process.env.BLOB_READ_WRITE_TOKEN;
      const out = { token: Boolean(token), base: process.env.BLOB_PUBLIC_BASE || null, steps: {} };
      try { const h = await head("hebra/orders", { token }); out.steps.head = { size: h.size, uploadedAt: h.uploadedAt, url: h.url }; } catch (e) { out.steps.head = { error: String((e && e.message) || e) }; }
      try { const g = await get("hebra/orders", { access: "public", token }); out.steps.get = g ? { statusCode: g.statusCode, size: g.blob && g.blob.size, uploadedAt: g.blob && g.blob.uploadedAt } : null; } catch (e) { out.steps.get = { error: String((e && e.message) || e) }; }
      try { const u = await fetch(`${out.base}/hebra/orders`, { cache: "no-store" }); const b = await u.arrayBuffer(); out.steps.url = { status: u.status, len: b.byteLength, cc: u.headers.get("cache-control"), age: u.headers.get("age") }; } catch (e) { out.steps.url = { error: String((e && e.message) || e) }; }
      try { const cur = await getOrders(); out.steps.getOrders = { count: cur.length, first: cur[0] && cur[0].orderNo }; } catch (e) { out.steps.getOrders = { error: String((e && e.message) || e) }; }
      const readAll = async (stream) => { const reader = stream.getReader(); let n = 0; for (;;) { const { done, value } = await reader.read(); if (done) break; n += value ? value.length : 0; } return n; };
      try { const g2 = await get("hebra/orders", { access: "public", token, headers: { "cache-control": "no-cache", pragma: "no-cache" } }); out.steps.getNoCache = g2 ? { statusCode: g2.statusCode, bytes: g2.stream ? await readAll(g2.stream) : 0, cc: g2.headers && g2.headers.get("cache-control"), age: g2.headers && g2.headers.get("age") } : null; } catch (e) { out.steps.getNoCache = { error: String((e && e.message) || e) }; }
      try { const g3 = await get("hebra/orders", { access: "public", token }); out.steps.getPlain = g3 ? { statusCode: g3.statusCode, bytes: g3.stream ? await readAll(g3.stream) : 0, age: g3.headers && g3.headers.get("age") } : null; } catch (e) { out.steps.getPlain = { error: String((e && e.message) || e) }; }
      return json(200, out);
    }
    /* رفع ملفات كبيرة على أجزاء — المتجر بيقبل ~4 ميجا في الطلب الواحد،
       وملفات الطباعة أكبر من كده. الأجزاء بتتجمع على السيرفر وبعدها بتتمسح. */
    if (path === "/admin/file-part" && event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const key = clean(body.key, 200);
      const i = Number(body.index);
      if (!key || !/^[a-z0-9][a-z0-9/._-]*$/i.test(key)) return json(422, { ok: false, error: "bad-key" });
      if (!Number.isInteger(i) || i < 0 || i > 99) return json(422, { ok: false, error: "bad-index" });
      const buf = Buffer.from(String(body.data || ""), "base64");
      if (!buf.length) return json(422, { ok: false, error: "empty" });
      if (buf.length > 3 * 1024 * 1024) return json(413, { ok: false, error: "chunk-too-big" });
      await blobs("hebra").set(`tmp/${key}.part${i}`, buf, { metadata: { type: "application/octet-stream" } });
      return json(200, { ok: true, index: i, bytes: buf.length });
    }
    if (path === "/admin/file-commit" && event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const key = clean(body.key, 200);
      const total = Number(body.total);
      const mime = clean(body.mime || "application/octet-stream", 80);
      if (!key || !/^[a-z0-9][a-z0-9/._-]*$/i.test(key)) return json(422, { ok: false, error: "bad-key" });
      if (!Number.isInteger(total) || total < 1 || total > 100) return json(422, { ok: false, error: "bad-total" });
      const st = blobs("hebra");
      const parts = [];
      for (let i = 0; i < total; i++) {
        const b = await st.get(`tmp/${key}.part${i}`, { type: "arrayBuffer" });
        if (!b) return json(422, { ok: false, error: "missing-part", index: i });
        parts.push(Buffer.from(b));
      }
      const all = Buffer.concat(parts);
      await st.set(key, all, { metadata: { type: mime } });
      for (let i = 0; i < total; i++) { try { await st.delete(`tmp/${key}.part${i}`); } catch (e) { /* مش مهم */ } }
      return json(200, { ok: true, key, bytes: all.length });
    }
    if (path === "/admin/file" && event.httpMethod === "GET") {
      const key = clean(q.key, 200);
      if (!key) return json(422, { ok: false, error: "bad-key" });
      const e = await blobs("hebra").getWithMetadata(key, { type: "arrayBuffer" });
      if (!e || !e.data) return json(404, { ok: false, error: "not-found" });
      const buf = Buffer.from(e.data);
      return {
        statusCode: 200,
        headers: { "content-type": (e.metadata && e.metadata.type) || "application/octet-stream", "content-disposition": `attachment; filename="${key.split("/").pop()}"`, "cache-control": "no-store", ...CORS },
        body: buf.toString("base64"),
        isBase64Encoded: true
      };
    }
    if (path === "/admin/products" && event.httpMethod === "GET") {
      return json(200, { ok: true, products: await getProducts(), settings: await getSettings() });
    }
    if (path === "/admin/products" && (event.httpMethod === "POST" || event.httpMethod === "PUT")) {
      const body = JSON.parse(event.body || "{}");
      const raw = body.product || body;
      if (!clean(raw.name, 80)) return json(422, { ok: false, error: "name-required", message: "لازم اسم للمنتج" });
      if (!numOk(raw.price) || num(raw.price) <= 0) return badNum("product-price", "سعر المنتج لازم يكون رقم أكبر من صفر");
      if (!isBlank(raw.cost) && (!numOk(raw.cost) || num(raw.cost) < 0)) return badNum("product-cost", "تكلفة المنتج لازم تكون رقم صفر أو أكبر");
      const badExtra = (Array.isArray(raw.options) ? raw.options : []).some((o) => (Array.isArray(o.values) ? o.values : []).some((v) => !isBlank(v.extra) && (!numOk(v.extra) || num(v.extra) < 0)));
      if (badExtra) return badNum("option-extra", "الزيادة على أي اختيار لازم تكون رقم صفر أو أكبر");
      const p = normalizeProduct(raw);
      if (!p.name) return json(422, { ok: false, error: "name-required", message: "لازم اسم للمنتج" });
      if (!p.options.length) {
        const st = await getSettings();
        const k = (st.kinds || []).find((x) => x.id === p.kind);
        if (k && Array.isArray(k.options)) p.options = normalizeOptions(k.options);
      }
      const list = await getProducts();
      const i = list.findIndex((x) => x.id === p.id);
      if (i >= 0) list[i] = p; else list.unshift(p);
      await setProducts(list);
      return json(200, { ok: true, product: p, count: list.length });
    }
    if (path === "/admin/products" && event.httpMethod === "DELETE") {
      const list = (await getProducts()).filter((x) => x.id !== q.id);
      await setProducts(list);
      return json(200, { ok: true, count: list.length });
    }
    if (path === "/admin/upload" && event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const dataUrl = String(body.dataUrl || "");
      const m = dataUrl.match(/^data:(image\/[a-z+]+);base64,(.+)$/i);
      if (!m) return json(422, { ok: false, error: "bad-image" });
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > 6 * 1024 * 1024) return json(413, { ok: false, error: "too-big" });
      const ext = m[1] === "image/png" ? "png" : m[1] === "image/webp" ? "webp" : "jpg";
      const key = `img/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const s = blobs("hebra");
      await s.set(key, buf, { metadata: { type: m[1] } });
      return json(200, { ok: true, url: `/api/${key}` });
    }
    if (path === "/admin/coupons" && event.httpMethod === "GET") {
      return json(200, { ok: true, coupons: await getCoupons() });
    }
    if (path === "/admin/coupons" && (event.httpMethod === "POST" || event.httpMethod === "PUT")) {
      const body = JSON.parse(event.body || "{}");
      const c = body.coupon || {};
      const code = clean(c.code, 30).toUpperCase().replace(/\s+/g, "");
      if (code.length < 3) return json(422, { ok: false, error: "code", message: "كود الكوبون لازم ٣ حروف على الأقل" });
      if (!numOk(c.value)) return badNum("coupon-value", "قيمة الكوبون لازم تكون رقم أكبر من صفر");
      const cType = c.type === "fixed" ? "fixed" : "percent";
      const cVal = Math.round(num(c.value));
      if (cVal <= 0) return badNum("coupon-value", "قيمة الكوبون لازم تكون أكبر من صفر");
      if (cType === "percent" && cVal > 100) return badNum("coupon-value", "نسبة الكوبون لازم تكون من ١ لـ ١٠٠");
      if (c.maxUses != null && String(c.maxUses).trim() !== "" && (!numOk(c.maxUses) || num(c.maxUses) < 0)) return badNum("coupon-uses", "عدد مرات استخدام الكوبون لازم يكون رقم صفر أو أكبر");
      const list = await getCoupons();
      const item = {
        code,
        type: cType,
        value: cVal,
        expiresAt: c.expiresAt ? clean(c.expiresAt, 30) : "",
        maxUses: Math.max(0, Math.round(Number(c.maxUses) || 0)),
        used: Number(c.used || 0),
        active: c.active !== false
      };
      const i = list.findIndex((x) => String(x.code).toUpperCase() === code);
      if (i >= 0) list[i] = { ...list[i], ...item, used: list[i].used || item.used }; else list.unshift(item);
      await setCoupons(list);
      return json(200, { ok: true, coupon: item });
    }
    if (path === "/admin/coupons" && event.httpMethod === "DELETE") {
      const list = (await getCoupons()).filter((x) => String(x.code).toUpperCase() !== String(q.code || "").toUpperCase());
      await setCoupons(list);
      return json(200, { ok: true, count: list.length });
    }

    if (path === "/admin/settings" && (event.httpMethod === "POST" || event.httpMethod === "PUT")) {
      const body = JSON.parse(event.body || "{}");
      const current = await getSettings();
      const next = { ...current, storeName: clean(body.storeName || current.storeName, 40), shippingLine: clean(body.shippingLine || current.shippingLine, 80), contact: clean(body.contact || current.contact, 30), whatsappNote: clean(body.whatsappNote || current.whatsappNote, 60) };
      if (body.deposit && typeof body.deposit === "object") {
        /* نسبة العربون: ممنوع تتخزن فاضية أو صفر — بنرفض ونرجّع رسالة واضحة */
        const rawPct = body.deposit.percent;
        const pctNum = Math.round(num(rawPct));
        if (body.deposit.enabled !== false && (String(rawPct == null ? "" : rawPct).trim() === "" || !Number.isFinite(pctNum) || pctNum < 1 || pctNum > 100)) {
          return json(422, { ok: false, error: "deposit-percent", message: "نسبة العربون لازم تكون رقم من ١ لـ ١٠٠. اكتب ٧٠ مثلًا." });
        }
        const depEnabled = body.deposit.enabled !== false;
        const depNumber = String(body.deposit.number == null ? "" : body.deposit.number).replace(/[\s-]/g, "");
        if (depEnabled && !/^[0-9٠-٩]{10,15}$/.test(depNumber)) {
          return badNum("deposit-number", "رقم تحصيل العربون لازم يكون أرقام بس (١٠ لـ ١٥ رقم)، مثال: 01064177487");
        }
        next.deposit = {
          enabled: depEnabled,
          percent: Math.min(100, Math.max(1, pctNum || 50)),
          number: clean(depNumber, 30)
        };
      }
      if (typeof body.telegramChat === "string") next.telegramChat = clean(body.telegramChat, 40);
      if (body.offers && typeof body.offers === "object") {
        const endAt = clean(body.offers.endAt, 30);
        if (endAt && !Number.isFinite(Date.parse(endAt))) return badNum("offer-date", "تاريخ نهاية العرض مش تاريخ صحيح");
        next.offers = { text: clean(body.offers.text, 80), endAt };
      }
      if (typeof body.pixelId === "string") next.pixelId = clean(body.pixelId, 30);
      if (body.bundles && typeof body.bundles === "object") {
        const rawTiers = (Array.isArray(body.bundles.tiers) ? body.bundles.tiers : []).slice(0, 5);
        const tiers = [];
        for (const t of rawTiers) {
          if (!numOk(t.qty)) return badNum("bundle-qty", "عدد القطع في خصم الكمية لازم يكون رقم من ٢ لـ ٥٠");
          if (!numOk(t.percent)) return badNum("bundle-percent", "نسبة خصم الكمية لازم تكون رقم من ٠ لـ ٩٠");
          const qty = Math.round(num(t.qty));
          const pct = Math.round(num(t.percent));
          if (qty < 2 || qty > 50) return badNum("bundle-qty", "عدد القطع في خصم الكمية لازم يكون من ٢ لـ ٥٠");
          if (pct < 0 || pct > 90) return badNum("bundle-percent", "نسبة خصم الكمية لازم تكون من ٠ لـ ٩٠");
          if (tiers.some((x) => x.qty === qty)) return badNum("bundle-dup", "فيه عدد قطع متكرر في خصم الكمية");
          tiers.push({ qty, percent: pct });
        }
        next.bundles = { enabled: body.bundles.enabled !== false, tiers: tiers.sort((x, y) => x.qty - y.qty) };
      }
      if (Array.isArray(body.kinds)) {
        next.kinds = body.kinds.slice(0, 40).map((k) => ({ id: slug(k.id || k.label), label: clean(k.label, 40), options: normalizeOptions(k.options) })).filter((k) => k.label);
      }
      if (Array.isArray(body.models)) {
        next.models = body.models.slice(0, 120).map((m) => clean(m, 40)).filter(Boolean);
      }
      if (body.shipping && typeof body.shipping === "object") {
        const ship = {};
        for (const [k, v] of Object.entries(body.shipping).slice(0, 40)) {
          if (isBlank(v)) { ship[clean(k, 40)] = 0; continue; }
          if (!numOk(v) || num(v) < 0) return badNum("shipping-value", `شحن «${clean(k, 40)}» لازم يكون رقم صفر أو أكبر`);
          ship[clean(k, 40)] = Math.round(num(v));
        }
        next.shipping = ship;
      }
      const s = blobs("hebra");
      await s.setJSON("settings", next);
      return json(200, { ok: true, settings: next });
    }
    if (path === "/admin/orders" && event.httpMethod === "GET") {
      return json(200, { ok: true, orders: (await getOrders()).slice(0, 200) });
    }
    if (path === "/admin/orders" && event.httpMethod === "DELETE") {
      const all = await getOrders();
      const gone = all.find((x) => x.id === q.id);
      const token = process.env.TELEGRAM_BOT_TOKEN;
      const settings = await getSettings();
      const chat = String(settings.telegramChat || process.env.TELEGRAM_CHAT_ID || "").trim();
      if (gone && token && chat) {
        const ids = [gone.telegramMessageId, gone.deposit && gone.deposit.proofMessageId].filter(Boolean);
        for (const mid of ids) {
          await fetch(`https://api.telegram.org/bot${token}/deleteMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, message_id: mid }) }).catch(() => {});
        }
      }
      const list = all.filter((x) => x.id !== q.id);
      await setOrders(list);
      return json(200, { ok: true, count: list.length });
    }
    if (path === "/admin/orders" && event.httpMethod === "PATCH") {
      const body = JSON.parse(event.body || "{}");
      const orders = await getOrders();
      const o = orders.find((x) => x.id === body.id);
      if (!o) return json(404, { ok: false });
      o.status = ["new", "confirmed", "shipped", "delivered", "cancelled", "deposit_pending", "deposit_paid"].includes(body.status) ? body.status : o.status;
      if (o.deposit && body.depositPaid === true) { o.deposit.paid = true; o.deposit.paidAt = new Date().toISOString(); o.status = "deposit_paid"; }
      if (o.deposit && body.depositPaid === false) { o.deposit.paid = false; o.deposit.paidAt = null; if (o.status === "deposit_paid") o.status = "deposit_pending"; }
      if ((o.status === "shipped" || o.status === "delivered") && !o.filesDeletedAt) {
        const del = await deleteOrderFiles(o);
        if (del.deleted) o.filesDeletedAt = new Date().toISOString();
      }
      await setOrders(orders);
      return json(200, { ok: true, order: o });
    }

    /* ---------- صورة تحويل العربون ---------- */
    if (path === "/deposit-proof" && event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const orderNo = clean(body.orderNo, 30);
      const m = String(body.image || "").match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!m) return json(422, { ok: false, error: "image" });
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > 4500000) return json(422, { ok: false, error: "too-big" });
      const orders = await getOrders();
      const o = orders.find((x) => String(x.orderNo).toUpperCase() === orderNo.toUpperCase());
      if (!o || !o.deposit) return json(404, { ok: false, error: "order" });
      const ext = m[1] === "jpg" ? "jpeg" : m[1];
      const key = `deposit/${orderNo}-${Date.now().toString(36)}.${m[1]}`;
      await blobs("hebra").set(key, buf, { metadata: { type: `image/${ext}` } });
      o.deposit.proof = { key, url: `/api/${key}`, at: new Date().toISOString() };
      await setOrders(orders);
      const token = process.env.TELEGRAM_BOT_TOKEN;
      const settings = await getSettings();
      const chat = String(settings.telegramChat || process.env.TELEGRAM_CHAT_ID || "").trim();
      if (token && chat) {
        const caption = `🧾 صورة تحويل عربون — ${orderNo}\n${o.customer.name} · ${o.customer.phone}\nعربون: ${o.deposit.amount} ج.م`;
        const pr = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, photo: `${SITE}${o.deposit.proof.url}`, caption, reply_markup: { inline_keyboard: [[{ text: "✅ تأكيد العربون", callback_data: `dep:${orderNo}:paid` }, { text: "❌ رفض", callback_data: `dep:${orderNo}:reject` }]] } }) }).catch(() => null);
        const pj = pr ? await pr.json().catch(() => ({})) : {};
        if (pj && pj.ok && pj.result) { o.deposit.proofMessageId = pj.result.message_id; await setOrders(orders); }
      }
      return json(200, { ok: true, proofUrl: o.deposit.proof.url });
    }

    /* ---------- تيليجرام: أزرار تأكيد/رفض العربون ---------- */
    if (path === "/telegram" && event.httpMethod === "POST") {
      const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
      if (secret && event.headers["x-telegram-bot-api-secret-token"] !== secret) return json(403, { ok: false });
      const token = process.env.TELEGRAM_BOT_TOKEN;
      let upd = {};
      try { upd = JSON.parse(event.body || "{}"); } catch (e) { upd = {}; }
      const cb = upd.callback_query;
      if (!cb) return json(200, { ok: true });
      const [tag, orderNo, action] = String(cb.data || "").split(":");
      const orders = await getOrders();
      const o = orders.find((x) => String(x.orderNo).toUpperCase() === String(orderNo || "").toUpperCase());
      const answer = async (text) => { if (token) await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ callback_query_id: cb.id, text, show_alert: false }) }).catch(() => {}); };
      if (!o || !o.deposit || tag !== "dep") { await answer("الأوردر مش موجود"); return json(200, { ok: true }); }
      if (action === "paid") { o.deposit.paid = true; o.deposit.paidAt = new Date().toISOString(); o.deposit.rejectedAt = null; o.status = "deposit_paid"; }
      else if (action === "reject") { o.deposit.paid = false; o.deposit.rejectedAt = new Date().toISOString(); o.status = "cancelled"; }
      await setOrders(orders);
      await answer(action === "paid" ? "اتأكد العربون" : "اترفض");
      if (token && cb.message) {
        const state = action === "paid" ? `✅ العربون اتأكد (${o.deposit.amount} ج.م) — باقي ${o.deposit.remaining} ج.م كاش عند الاستلام` : `❌ العربون اترفض — الأوردر اتلغى`;
        const waText = encodeURIComponent(action === "paid" ? `أهلاً ${o.customer.name}، وصلك عربون ${o.deposit.amount} ج.م لطلب ${o.orderNo} وبدأنا التنفيذ. الباقي ${o.deposit.remaining} ج.م كاش عند الاستلام.` : `أهلاً ${o.customer.name}، للأسف مش وصلنا تأكيد عربون طلب ${o.orderNo}. كلمنا على واتساب نحلها.`);
        const wa = `https://wa.me/2${String(o.customer.phone).replace(/^0/, "20")}?text=${waText}`;
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: cb.message.chat.id, text: `${o.orderNo} — ${o.customer.name}\n${state}`, reply_markup: { inline_keyboard: [[{ text: "💬 ابعت للعميل على واتساب", url: wa }]] } }) }).catch(() => {});
      }
      return json(200, { ok: true });
    }

    /* ---------- ضبط الويب هوك (مرة واحدة، من الأدمن) ---------- */
    if (path === "/admin/telegram-setup" && event.httpMethod === "POST") {
      if (!isAdmin(event)) return json(401, { ok: false });
      const token = process.env.TELEGRAM_BOT_TOKEN;
      if (!token) return json(400, { ok: false, error: "no-token" });
      const secret = process.env.TELEGRAM_WEBHOOK_SECRET || "";
      const body = { url: `${SITE}/api/telegram`, allowed_updates: ["callback_query", "message"] };
      if (secret) body.secret_token = secret;
      const r = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const out = await r.json().catch(() => ({}));
      return json(200, { ok: Boolean(out && out.ok), detail: out.description || "", secretSet: Boolean(secret) });
    }

    return json(404, { ok: false, error: "not-found", path });
  } catch (e) {
    return json(500, { ok: false, error: "server", detail: String(e && e.message || e) });
  }
};
