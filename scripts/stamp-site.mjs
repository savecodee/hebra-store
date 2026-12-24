/* بيخلي كل اللينكات المطلقة في الموقع تتبع الدومين اللي بنى عليه،
   بدل ما تكون متثبتة على دومين قديم. */
import fs from "node:fs";
import path from "node:path";

const SITE = (process.env.SITE_URL || "https://hebr-eg.netlify.app").replace(/\/$/, "");
const OLD = /https:\/\/hebr-eg\.netlify\.app/g;
const dir = "public";
const files = fs.readdirSync(dir).filter((f) => /\.(html|xml|txt)$/.test(f)).map((f) => path.join(dir, f));
let changed = 0;
for (const f of files) {
  const s = fs.readFileSync(f, "utf8");
  const t = s.replace(OLD, SITE);
  if (t !== s) { fs.writeFileSync(f, t); changed++; }
}
console.log(`stamp-site: ${SITE} — ${changed} ملف اتعدّل`);
