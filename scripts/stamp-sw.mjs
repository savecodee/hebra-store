// يختم نسخة البيلد في sw.js والـHTML قبل كل ديبلوي.
// الفكرة: كل ملفات الواجهة بتتحمّل بـ?v=<build>، فاسمها بيتغير مع كل بيلد،
// ومستحيل كاش قديم (حتى من service worker قديم) يخدم app.js أو styles.css قديمين.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const PUB = new URL('../public/', import.meta.url).pathname;
const SKIP = new Set(['build.json', '_headers']);
const MARK_A = '<!--build-stamp-->';
const MARK_B = '<!--/build-stamp-->';

const all = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else all.push(p);
  }
})(PUB);
all.sort();

// نسخة الـHTML من غير الختم وقيم ?v= — عشان الهاش يبقى ثابت لو شغّلنا السكربت مرتين
function stripStamp(s) {
  const a = s.indexOf(MARK_A);
  if (a === -1) return s;
  const b = s.indexOf(MARK_B, a);
  if (b === -1) return s;
  const start = a > 0 && s[a - 1] === '\n' ? a - 1 : a;
  return s.slice(0, start) + s.slice(b + MARK_B.length);
}

function normalizeHtml(s) {
  return stripStamp(s).replace(/\?v=[^"'&\s]*/g, '');
}

const h = createHash('sha256');
for (const f of all) {
  const rel = f.slice(PUB.length);
  if (SKIP.has(rel)) continue;
  h.update(rel);
  if (rel === 'sw.js') {
    // كود الـsw.js نفسه داخل الهاش (من غير سطر النسخة)، فأي تعديل فيه يغيّر النسخة
    h.update(readFileSync(f, 'utf8').replace(/const VERSION = "[^"]*";/, 'const VERSION = "X";').replace(/const BUILD = "[^"]*";/, 'const BUILD = "X";'));
  } else {
    h.update(extname(f) === '.html' ? normalizeHtml(readFileSync(f, 'utf8')) : readFileSync(f));
  }
}
const build = h.digest('hex').slice(0, 10);
const ver = 'hebra-' + build;

const BOOT = [
  MARK_A,
  `<meta name="build" content="${build}">`,
  '<script>(function(){var m=document.querySelector(\'meta[name=build]\'),B=m&&m.content;if(!B)return;',
  'function bust(){try{var k="hb_r_"+B;if(sessionStorage.getItem(k))return;sessionStorage.setItem(k,"1");}catch(e){}',
  'var u=location.href.split("#")[0];location.replace(u+(u.indexOf("?")<0?"?":"&")+"v="+B+location.hash);}',
  'function check(){fetch("/build.json?t="+Date.now(),{cache:"no-store"}).then(function(r){return r.json()})',
  '.then(function(d){if(d&&d.build&&d.build!==B)bust()}).catch(function(){});}',
  'check();document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")check()});})();</script>',
  MARK_B
].join('\n');

let pages = 0;
for (const f of all) {
  if (extname(f) !== '.html') continue;
  let s = readFileSync(f, 'utf8');
  // شيل الختم القديم
  s = stripStamp(s);
  // أسماء الملفات بتيجي بـ?v=<build>
  s = s.replace(/(["'\/])assets\/(app|styles|data)\.(js|css)(\?v=[^"'&\s]*)?/g, (m, pre, name, ext) => `${pre}assets/${name}.${ext}?v=${build}`);
  // حط الختم بعد <meta charset>
  if (s.indexOf(MARK_A) === -1) {
    if (s.includes('<meta charset="utf-8">')) s = s.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + BOOT);
    else s = s.replace('<head>', '<head>\n' + BOOT);
  }
  writeFileSync(f, s);
  pages++;
}

const swPath = join(PUB, 'sw.js');
let sw = readFileSync(swPath, 'utf8');
sw = sw.replace(/const VERSION = "[^"]+";/, `const VERSION = "${ver}";`);
sw = sw.replace(/const BUILD = "[^"]*";/, `const BUILD = "${build}";`);
writeFileSync(swPath, sw);

writeFileSync(join(PUB, 'build.json'), JSON.stringify({ build, version: ver, at: new Date().toISOString() }, null, 2) + '\n');

console.log('build =', build, '| sw =', ver, '| صفحات =', pages, '| ملفات =', all.length);
