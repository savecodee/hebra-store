/* Vercel: كل مسارات /api/* بتوصل هنا وتتنفّذ بنفس كود Netlify Function */
const fn = require("../netlify/functions/api.js");

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

module.exports = async function handler(req, res) {
  const raw = req.method === "GET" || req.method === "HEAD" ? Buffer.alloc(0) : await readBody(req);
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  const url = new URL(req.url, `${proto}://${host}`);
  const path = url.pathname.replace(/^\/api/, "") || "/";
  const event = {
    path,
    httpMethod: req.method,
    headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(",") : String(v)])),
    queryStringParameters: Object.fromEntries(url.searchParams.entries()),
    body: raw.length ? raw.toString("utf8") : null,
    isBase64Encoded: false
  };
  try {
    const out = await fn.handler(event, {});
    const headers = out.headers || {};
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    const body = out.body || "";
    if (out.isBase64Encoded) res.status(out.statusCode || 200).send(Buffer.from(body, "base64"));
    else res.status(out.statusCode || 200).send(body);
  } catch (e) {
    res.status(500).json({ ok: false, error: "server", detail: String((e && e.message) || e) });
  }
};
