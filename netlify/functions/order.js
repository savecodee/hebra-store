/* استقبال الطلبات: تحقق + تخزين + إشعار تليجرام */
const STORE_NAME = process.env.BRAND_NAME || "حبرة";

// الأسعار من ملف واحد مشترك: public/assets/prices.json
const PRICES = require("../../public/assets/prices.json");
const CATALOG = Object.fromEntries(
  Object.entries(PRICES).map(([id, v]) => [id, { name: v.name, price: v.price }])
);

const GOVERNORATES = [
  "القاهرة", "الجيزة", "الإسكندرية", "القليوبية", "الشرقية", "الدقهلية", "البحيرة",
  "المنوفية", "الغربية", "كفر الشيخ", "دمياط", "بورسعيد", "الإسماعيلية", "السويس",
  "شمال سيناء", "جنوب سيناء", "بني سويف", "الفيوم", "المنيا", "أسيوط", "سوهاج",
  "قنا", "الأقصر", "أسوان", "البحر الأحمر", "الوادي الجديد", "مطروح"
];

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "POST, OPTIONS"
};

const json = (statusCode, obj) => ({
  statusCode,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS },
  body: JSON.stringify(obj)
});

const fmt = (n) => `${Number(n).toLocaleString("en-US")} ج.م`;
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

function makeOrderNo(now) {
  const y = String(now.getFullYear()).slice(2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `MB-${y}${m}${d}-${rnd}`;
}

function validate(body) {
  const c = body && body.customer ? body.customer : {};
  const customer = {
    name: clean(c.name, 80),
    phone: clean(c.phone, 20).replace(/[\s-]/g, ""),
    gov: clean(c.gov, 40),
    address: clean(c.address, 300),
    notes: clean(c.notes, 300)
  };
  const errors = [];
  if (customer.name.length < 3) errors.push("name");
  if (!/^01[0125]\d{8}$/.test(customer.phone)) errors.push("phone");
  if (!GOVERNORATES.includes(customer.gov)) errors.push("gov");
  if (customer.address.length < 10) errors.push("address");

  const rawItems = Array.isArray(body && body.items) ? body.items.slice(0, 20) : [];
  const items = [];
  for (const it of rawItems) {
    const p = CATALOG[it && it.id];
    const qty = Math.floor(Number(it && it.qty));
    if (!p || !(qty >= 1 && qty <= 20)) { errors.push("items"); continue; }
    items.push({
      id: it.id,
      name: p.name,
      price: p.price,
      qty,
      size: clean(it.size, 10),
      color: clean(it.color, 20),
      model: clean(it.model, 40),
      line: p.price * qty
    });
  }
  if (!items.length) errors.push("items");

  const total = items.reduce((s, i) => s + i.line, 0);
  return { errors, customer, items, total };
}

function telegramText(order) {
  const lines = order.items.map((i) => {
    const v = [i.size ? `مقاس ${i.size}` : "", i.color || "", i.model ? `موديل: ${i.model}` : ""].filter(Boolean).join(" / ");
    return `• ${i.name}${v ? ` — ${v}` : ""} × ${i.qty} = ${fmt(i.line)}`;
  });
  return [
    `🛒 طلب جديد في ${STORE_NAME} — ${order.orderNo}`,
    "",
    `👤 ${order.customer.name}`,
    `📱 ${order.customer.phone}`,
    `🗺️ ${order.customer.gov}`,
    `🏠 ${order.customer.address}`,
    order.customer.notes ? `📝 ${order.customer.notes}` : "",
    "",
    ...lines,
    "",
    `الإجمالي: ${fmt(order.total)} (شامل الشحن) — دفع عند الاستلام`,
    `الوقت: ${new Date(order.createdAt).toLocaleString("ar-EG", { timeZone: "Africa/Cairo" })}`
  ].filter((l) => l !== "").join("\n");
}

async function notifyTelegram(order) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return { sent: false, reason: "missing-env" };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: telegramText(order), disable_web_page_preview: true })
    });
    const out = await res.json().catch(() => ({}));
    return { sent: Boolean(out && out.ok), reason: out && out.ok ? undefined : (out && out.description) || `http ${res.status}` };
  } catch (e) {
    return { sent: false, reason: String(e && e.message) };
  }
}

async function saveOrder(order) {
  const site = process.env.SITE_URL || "https://hebr-eg.netlify.app";
  const itemsText = order.items
    .map((i) => `${i.name}${i.size ? ` مقاس ${i.size}` : ""}${i.color ? ` ${i.color}` : ""}${i.model ? ` موديل ${i.model}` : ""} × ${i.qty} = ${i.line}`)
    .join(" | ");
  const body = new URLSearchParams({
    "form-name": "order",
    orderNo: order.orderNo,
    createdAt: order.createdAt,
    name: order.customer.name,
    phone: order.customer.phone,
    gov: order.customer.gov,
    address: order.customer.address,
    notes: order.customer.notes,
    items: itemsText,
    total: String(order.total)
  });
  try {
    const res = await fetch(`${site}/checkout.html`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: body.toString()
    });
    return { ok: res.ok, status: res.status };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

exports.handler = async (event) => {
  try {
    if (event.httpMethod === "OPTIONS") return json(204, {});
    if (event.httpMethod !== "POST") return json(405, { ok: false, error: "method" });

    const body = JSON.parse(event.body || "{}");
    const { errors, customer, items, total } = validate(body);
    if (errors.length) return json(422, { ok: false, error: "invalid", fields: [...new Set(errors)] });

    const now = new Date();
    const order = {
      orderNo: makeOrderNo(now),
      createdAt: now.toISOString(),
      customer,
      items,
      total,
      payment: "cod",
      shipping: "included"
    };

    const stored = await saveOrder(order);
    const tg = await notifyTelegram(order);
    console.log("order", order.orderNo, "forms", JSON.stringify(stored), "telegram", tg.sent, tg.reason || "");

    return json(200, { ok: true, orderNo: order.orderNo, total, stored: Boolean(stored && stored.ok), notified: Boolean(tg && tg.sent) });
  } catch (e) {
    console.error("order handler error", e && e.message);
    return json(500, { ok: false, error: "server" });
  }
};
