import { createHash } from 'node:crypto';
// فحص تطابق الملفات: كل ملف الموقع بيطلبه لازم يكون موجود بنفس الاسم والامتداد.
// بيقرا صفحات HTML وملفات JS/CSS وملف الـ manifest والـ service worker وقوايم الأغاني والريلز،
// ويطلّع أي مرجع لملف مش موجود. مفيش سيرفر ولا متصفح: سريع ومابيتخطاش.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUB = join(ROOT, 'public');
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL ' + m); } };

// مسارات بيقدمها السيرفر نفسه مش ملفات في public
const SERVER_PREFIXES = ['/api/', '/uploads/', '/u/', '/p/', '/g/', '/r/', '/s/', '/media/', '/healthz', '/ws', '/vc', '/omtv',
  '/reels', '/publish', '/app', '/gate', '/download/', '/music/', '/i/', '/v/', '/sw.js', '/admin', '/join/', '/invite/'];
const STATIC_EXT = /\.(js|mjs|css|png|jpe?g|webp|avif|svg|ico|gif|mp3|mp4|webm|woff2?|ttf|glb|json|webmanifest|html)$/i;

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const st = statSync(p);
    if (st.isDirectory()) { if (n !== 'source' && n !== 'node_modules') walk(p, out); }
    else out.push(p);
  }
  return out;
}
const files = walk(PUB);
const rel = p => p.slice(PUB.length).replace(/\\/g, '/');

function exists(url, fromFile) {
  let u = url.split('#')[0].split('?')[0];
  try { u = decodeURIComponent(u); } catch (_) {}
  if (u.startsWith('/')) return existsSync(join(PUB, u));
  return existsSync(join(dirname(fromFile), u));
}
function isServerRoute(u) {
  return SERVER_PREFIXES.some(p => u === p.replace(/\/$/, '') || u.startsWith(p));
}

const missing = [];
let scanned = 0;
for (const f of files) {
  const ext = extname(f).toLowerCase();
  if (!['.html', '.css', '.js', '.webmanifest'].includes(ext)) continue;
  const src = readFileSync(f, 'utf8');
  const refs = new Set();
  if (ext === '.html') {
    for (const m of src.matchAll(/\s(?:src|href|poster|data-src)\s*=\s*"([^"]+)"/g)) refs.add(m[1]);
  }
  if (ext === '.css' || ext === '.html') {
    for (const m of src.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) refs.add(m[1]);
  }
  if (ext === '.js' || ext === '.webmanifest') {
    // مراجع ثابتة بس: نص كامل بيبدأ بـ / وبامتداد ملف، مش مسار مبني بمتغيرات
    for (const m of src.matchAll(/['"`](\/[A-Za-z0-9._\-\/]+)['"`]/g)) if (STATIC_EXT.test(m[1])) refs.add(m[1]);
  }
  for (const r of refs) {
    if (/^(https?:|data:|blob:|mailto:|tel:|javascript:|#|\$\{|\{)/i.test(r) || r.includes('${') || r.includes('+')) continue;
    const clean = r.split('#')[0].split('?')[0];
    if (!clean) continue;
    if (clean.startsWith('/') && isServerRoute(clean)) continue;
    if (!STATIC_EXT.test(clean) && ext !== '.html') continue;
    if (ext === '.html' && !STATIC_EXT.test(clean)) continue; // روابط صفحات زي /privacy بيقدمها السيرفر
    scanned++;
    if (!exists(r, f)) missing.push(rel(f) + ' → ' + r);
  }
}
ok(scanned > 80, "الفحص لقى مراجع كفاية: " + scanned);
ok(missing.length === 0, 'ملفات مطلوبة ومش موجودة:\n  ' + missing.join('\n  '));

// الـ manifest: صالح وكل الأيقونات موجودة
{
  const man = JSON.parse(readFileSync(join(PUB, 'manifest.webmanifest'), 'utf8'));
  ok(man.name && man.start_url, 'الـ manifest فيه اسم وبداية');
  ok(man.dir === 'rtl' || man.lang === 'ar' || /ar/.test(man.lang || ''), 'الـ manifest عربي');
  for (const ic of man.icons || []) ok(exists(ic.src, join(PUB, 'manifest.webmanifest')), 'أيقونة الـ manifest موجودة: ' + ic.src);
}

// JSON الإعدادات والقوايم: كلها صالحة
for (const j of ['public/tiktok-reels.json', 'public/wasla-config.json', 'music/tracks.json']) {
  let v = null;
  try { v = JSON.parse(readFileSync(join(ROOT, j), 'utf8')); } catch (e) { ok(false, j + ' مش JSON صالح: ' + e.message); continue; }
  ok(v !== null, j + ' صالح');
}

// قايمة الأغاني: لو فيها أسماء، كل ملف لازم يكون موجود (فاضية = كل الملفات بتتنشر)
{
  const tj = JSON.parse(readFileSync(join(ROOT, 'music/tracks.json'), 'utf8'));
  const list = Array.isArray(tj) ? tj : (tj.tracks || []);
  for (const t of list) ok(existsSync(join(ROOT, 'music', String(t.file || ''))), 'ملف الأغنية في tracks.json موجود: ' + t.file);
  const audio = readdirSync(join(ROOT, 'music')).filter(f => /\.(mp3|m4a|ogg|wav|aac|flac|opus|webm)$/i.test(f));
  // مكتبة وصلة بقت في قاعدة البيانات (رفع من شاشة الأغاني)، ففولدر music/ ممكن يبقى فاضي.
  // اللي بيتحقق هنا: أي ملف صوت موجود في الريبو لازم يكون ملف حقيقي مش مؤشر Git LFS،
  // لأن الـ deploy مش بيسحب كائنات LFS والموقع بيقدّم مؤشر 132 بايت مكان الأغنية.
  for (const a of audio) ok(statSync(join(ROOT, 'music', a)).size > 1024, 'ملف الأغنية مش فاضي ولا مؤشر LFS: ' + a);
}

// الريلز: كل عنصر فيه معرّف تيك توك أرقام
{
  const r = JSON.parse(readFileSync(join(PUB, 'tiktok-reels.json'), 'utf8'));
  const list = Array.isArray(r) ? r : (r.videos || r.items || r.reels || []);
  ok(Array.isArray(list), 'قايمة الريلز مصفوفة');
  for (const it of list) {
    const id = typeof it === 'string' ? it : (it.id || it.videoId || '');
    ok(/^\d{8,25}$/.test(String(id)) || /tiktok\.com/.test(JSON.stringify(it)), 'عنصر ريلز صالح: ' + JSON.stringify(it).slice(0, 60));
  }
}

// ملفات الفيديو/الصوت الكبيرة في public لازم تكون ملفات حقيقية مش مؤشرات LFS
for (const f of files) {
  if (!/\.(mp4|mp3|glb|webm)$/i.test(f)) continue;
  const head = readFileSync(f).subarray(0, 60).toString('utf8');
  ok(!head.startsWith('version https://git-lfs'), 'الملف حقيقي مش مؤشر LFS: ' + rel(f));
}

// تطبيق أندرويد: البصمة في apk/version.json لازم تطابق الملف اللي بيتقدم من /app/wasla.apk
{
  const apk = join(ROOT, 'apk', 'wasla.apk');
  const ver = JSON.parse(readFileSync(join(ROOT, 'apk', 'version.json'), 'utf8'));
  const buf = readFileSync(apk);
  ok(!buf.subarray(0, 60).toString('utf8').startsWith('version https://git-lfs'), 'wasla.apk ملف حقيقي مش مؤشر LFS');
  ok(buf[0] === 0x50 && buf[1] === 0x4b, 'wasla.apk ملف zip/apk');
  const sha = createHash('sha256').update(buf).digest('hex');
  ok(sha === ver.sha256, 'بصمة wasla.apk مطابقة لـ version.json');
  ok(Number.isInteger(ver.versionCode) && ver.versionCode > 0 && typeof ver.versionName === 'string', 'version.json فيه versionCode وversionName');
}

if (fails) { console.log(`assets-integrity: FAILED ${fails}/${checks}`); process.exit(1); }
console.log(`assets-integrity: all ${checks} checks passed`);
