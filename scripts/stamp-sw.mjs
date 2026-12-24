// يكتب نسخة جديدة في sw.js محسوبة من محتوى الموقع، قبل كل ديبلوي.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const PUB = new URL('../public/', import.meta.url).pathname;
const EXT = new Set(['.html', '.css', '.js', '.json', '.svg']);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (EXT.has(extname(name)) && !p.endsWith('/sw.js')) files.push(p);
  }
})(PUB);
files.sort();
const h = createHash('sha256');
for (const f of files) { h.update(f.slice(PUB.length)); h.update(readFileSync(f)); }
const ver = 'hebra-' + h.digest('hex').slice(0, 10);

const swPath = join(PUB, 'sw.js');
const src = readFileSync(swPath, 'utf8');
const out = src.replace(/const VERSION = "[^"]+";/, `const VERSION = "${ver}";`);
writeFileSync(swPath, out);
console.log('sw.js VERSION =', ver, '(' + files.length + ' ملف)');
