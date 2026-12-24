/* طبقة تخزين واحدة للمتجر — تشتغل على Netlify Blobs أو Vercel Blob.
   الواجهة: get / setJSON / set / getWithMetadata / delete / list

   على Vercel: البيانات بتتخزن مشفّرة (AES-256-GCM) في بلوب عام بمسار ثابت،
   عشان القراءة تبقى بالـURL مباشرة (عملية بسيطة + كاش) من غير head/list،
   وفي نفس الوقت محتوى الأوردرات وبيانات العملاء مش مقروء من اللينك. */

const crypto = require("crypto");

const ENC_KEY = process.env.BLOB_ENC_KEY || "";

function key32() {
  if (!ENC_KEY) return null;
  return crypto.createHash("sha256").update(ENC_KEY).digest();
}
function encrypt(buf) {
  const k = key32();
  if (!k) return buf; // من غير مفتاح: تخزين زي ما هو (بيئة تطوير)
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([Buffer.from("HB1"), iv, c.getAuthTag(), body]);
}
function decrypt(buf) {
  const k = key32();
  if (!k) return buf;
  if (!buf || buf.length < 31 || buf.slice(0, 3).toString() !== "HB1") return buf;
  const iv = buf.slice(3, 15);
  const tag = buf.slice(15, 31);
  const body = buf.slice(31);
  const d = crypto.createDecipheriv("aes-256-gcm", k, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]);
}

/* ---------------- Netlify Blobs (الموقع الحالي) ---------------- */
function netlifyStore(name) {
  const { getStore } = require("@netlify/blobs");
  const siteID = process.env.BLOBS_SITE_ID;
  const token = process.env.BLOBS_TOKEN;
  const s = siteID && token
    ? getStore({ name, siteID, token, consistency: "strong" })
    : getStore({ name, consistency: "strong" });
  return {
    async get(key, opts) {
      const type = (opts && opts.type) || "text";
      return s.get(key, { type });
    },
    async setJSON(key, obj) {
      await s.setJSON(key, obj);
    },
    async set(key, data, opts) {
      await s.set(key, data, opts || {});
    },
    async getWithMetadata(key, opts) {
      return s.getWithMetadata(key, opts || {});
    },
    async delete(key) {
      await s.delete(key);
    },
    async list(prefix) {
      const out = await s.list({ prefix });
      return (out.blobs || []).map((b) => ({ key: b.key, size: b.size, uploadedAt: b.uploadedAt }));
    }
  };
}

/* ---------------- Vercel Blob ---------------- */
function vercelStore(name) {
  const { put, del, list } = require("@vercel/blob");
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  const base = (process.env.BLOB_PUBLIC_BASE || "").replace(/\/$/, "");
  const p = (key) => `${name}/${key}`;
  const urlOf = (key) => (base ? `${base}/${p(key)}` : "");
  const opts = (contentType) => ({
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: contentType || "application/octet-stream",
    token
  });
  /* المشكلة: اللينك العام للبلوب بيتكاش على CDN Vercel لمدة 30 يوم، والكتابة
     فوق نفس المسار مش بتحدّث النسخة المتكاشة، فقراءة orders بعد الكتابة كانت
     بترجّع نسخة قديمة — وده اللي كان بيخلي طلب العميل يختفي.
     الحل: مستندات JSON بتتكتب بمسار جديد كل مرة (اسم@نسخة)، والقراءة بتجيب
     أحدث نسخة من list() (نداء API مش CDN) وبعدين تقرا محتواها. */
  const docPrefix = (key) => `${p(key)}@`;
  /* الترتيب بنسخة الاسم نفسها (ميلي ثانية) مش بـuploadedAt، لأن uploadedAt
     دقّته ثانية واحدة: كتابتين في نفس الثانية كانوا بيتلخبطوا والقراءة تاخد
     نسخة قديمة. */
  const revOf = (pathname) => {
    const m = String(pathname).match(/@(\d{10,})-/);
    return m ? Number(m[1]) : 0;
  };
  async function versionsOf(key) {
    const out = await list({ prefix: docPrefix(key), token });
    const blobs = (out.blobs || []).filter((b) => String(b.pathname).startsWith(docPrefix(key)));
    blobs.sort((a, b) => (revOf(b.pathname) - revOf(a.pathname)) || (new Date(b.uploadedAt) - new Date(a.uploadedAt)));
    return blobs;
  }
  async function readPath(pathname) {
    const { get } = require("@vercel/blob");
    const res = await get(pathname, { access: "public", token });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const reader = res.stream.getReader();
    const chunks = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
  async function readLegacy(key) {
    const legacy = await readPath(p(key)).catch(() => null);
    if (legacy) return legacy;
    const url = urlOf(key);
    if (!url) throw new Error("BLOB_PUBLIC_BASE missing");
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) return null;
    return Buffer.from(await r.arrayBuffer());
  }
  async function readRaw(key) {
    const vers = await versionsOf(key).catch(() => []);
    if (vers.length) {
      const raw = await readPath(vers[0].pathname).catch(() => null);
      if (raw) return raw;
    }
    return readLegacy(key); /* المفتاح القديم قبل الترقية، أو لو الـlist وقع */
  }
  async function writeDoc(key, buf) {
    const rev = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const pathname = `${docPrefix(key)}${rev}`;
    await put(pathname, buf, opts("application/octet-stream"));
    /* نمسح النسخ القديمة، ونسيب آخر ٣ */
    const vers = await versionsOf(key).catch(() => []);
    for (const v of vers.slice(3)) {
      try { await del(v.url || `${base}/${v.pathname}`, { token }); } catch (e) { /* مش مهم */ }
    }
  }
  return {
    async get(key, o) {
      /* المستندات بس هي اللي ليها نسخ؛ الصور بتتقرا من مسارها مباشرة */
      const raw = o && o.type === "json" ? await readRaw(key) : await readLegacy(key);
      if (!raw) return null;
      const buf = decrypt(raw);
      const type = (o && o.type) || "text";
      if (type === "json") return JSON.parse(buf.toString("utf8"));
      if (type === "arrayBuffer") return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      return buf.toString("utf8");
    },
    async setJSON(key, obj) {
      await writeDoc(key, encrypt(Buffer.from(JSON.stringify(obj), "utf8")));
    },
    async set(key, data, o) {
      const meta = (o && o.metadata) || {};
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
      await put(p(key), encrypt(buf), opts((meta && meta.type) || "application/octet-stream"));
    },
    async getWithMetadata(key, o) {
      const raw = await readLegacy(key);
      if (!raw) return null;
      const buf = decrypt(raw);
      const type = (o && o.type) || "arrayBuffer";
      const data = type === "arrayBuffer" ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf.toString("utf8");
      return { data, metadata: {} };
    },
    async delete(key) {
      const url = urlOf(key);
      if (!url) return;
      try { await del(url, { token }); } catch (e) { /* مش موجود */ }
    },
    async list(prefix) {
      const out = await list({ prefix: p(prefix), token });
      return (out.blobs || []).map((b) => ({ key: String(b.pathname).slice(name.length + 1), size: b.size, uploadedAt: b.uploadedAt }));
    }
  };
}

function getStore(name) {
  if (process.env.BLOB_READ_WRITE_TOKEN) return vercelStore(name);
  return netlifyStore(name);
}

module.exports = { getStore, encrypt, decrypt };
