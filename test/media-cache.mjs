import { completeTestGreetings } from './greeting-fixture.mjs';
// كاش الصور: /uploads/:name لازم يخرج بهيدرز تخلي المتصفح يحتفظ بالصورة سنة كاملة (الأسماء عشوائية ومابتتغيرش)،
// وETag يخلّي الطلب التاني 304 مش تحميل كامل. الصلاحيات زي ما هي: من غير جلسة = 404.
// Run: node test/media-cache.mjs (also part of npm test)
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, statSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openDatabase } = require(join(ROOT, 'src/db.js'));

const PORT = 47000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-cache-'));
const UP_DIR = join(DATA_DIR, 'uploads');
const PASS = 'test1234pass';
let failures = 0;
let server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: UP_DIR, BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', d => { out += d; });
    server.on('exit', c => { if (c !== null && c !== 0 && c !== 143) reject(new Error('server exited ' + c + '\n' + out)); });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 10000);
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    server.once('exit', () => resolve());
    server.kill('SIGTERM');
    setTimeout(() => { try { server.kill('SIGKILL'); } catch (e) {} }, 3000);
    server = null;
  });
}
async function call(method, path, body, cookie, extra) {
  const headers = Object.assign({}, extra || {});
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null;
  try { data = await r.json(); } catch (e) {}
  const sc = r.headers.get('set-cookie') || '';
  const m = sc.match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}

try {
  await startServer();
  const me = await call('POST', '/api/signup', { username: 'cam_user', email: String('cam_user') + '@test.local', name: 'كام', password: PASS });
  ok(me.status === 201 || me.status === 200, 'signed up');
  const post = await call('POST', '/api/posts', { body: 'صورة للكاش' }, me.cookie);
  ok(!!post.data?.post?.id, 'published a post');

  // بنحط ملف صورة في مجلد الرفع ونربطه بالبوست زي ما الرفع الحقيقي بيعمل
  mkdirSync(UP_DIR, { recursive: true });
  const name = 'a1b2c3d4e5f60718293a4b5c6d7e8f90.jpg';
  writeFileSync(join(UP_DIR, name), Buffer.alloc(2048, 7));
  const db = openDatabase(join(DATA_DIR, 'wasla.db'));
  db.run('UPDATE posts SET kind = ?, file = ? WHERE id = ?', 'photo', name, post.data.post.id);

  const first = await fetch(BASE + '/uploads/' + name, { headers: { Cookie: me.cookie } });
  const cc = first.headers.get('cache-control') || '';
  const etag = first.headers.get('etag') || '';
  ok(first.status === 200, 'the owner gets the image (200)');
  ok(/max-age=31536000/.test(cc), 'the image is cacheable for a year: ' + cc);
  ok(/immutable/.test(cc), 'the cache header is immutable');
  ok(!/no-store/.test(cc), 'no-store is gone');
  ok(!!etag, 'an ETag is sent: ' + etag);

  const again = await fetch(BASE + '/uploads/' + name, { headers: { Cookie: me.cookie, 'If-None-Match': etag } });
  ok(again.status === 304, 'a repeat request with the ETag is 304, not a full download (got ' + again.status + ')');


  // ---------- النسخ المصغّرة ----------
  const variants = require(join(ROOT, 'src/image-variants.js'));
  ok(variants.enabled(), 'sharp loaded, variants are on');
  const sharpMod = require(join(ROOT, 'node_modules/sharp'));
  const bigPath = join(UP_DIR, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg');
  await sharpMod({ create: { width: 1200, height: 900, channels: 3, background: { r: 120, g: 40, b: 200 } } }).jpeg({ quality: 92 }).toFile(bigPath);
  const madeCount = await variants.makeOne(UP_DIR, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg');
  ok(madeCount === 3, 'three variants made for a 1200px photo (got ' + madeCount + ')');
  const vp400 = variants.variantPath(UP_DIR, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg', 400);
  ok(!!vp400 && existsSync(vp400), 'the 400 variant file is on disk');
  const bigBytes = statSync(bigPath).size;
  const smallBytes = statSync(vp400).size;
  ok(smallBytes < bigBytes / 3, 'the 400 variant is at least 3x lighter (' + bigBytes + ' -> ' + smallBytes + ')');
  const vmeta = await sharpMod(vp400).metadata();
  ok(vmeta.width === 400, 'the variant really is 400px wide (got ' + vmeta.width + ')');
  ok(variants.variantPath(UP_DIR, 'not-a-name.jpg', 400) === null, 'a name that is not 32 hex gets no variant path');
  ok(variants.variantPath(UP_DIR, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg', 999) === null, 'a width we do not offer is refused');

  // بنربط النسخة ببوست عشان نعدّي فحص الصلاحيات ونجيبها بالراوت
  const post2 = await call('POST', '/api/posts', { body: 'صورة بمقاس' }, me.cookie);
  db.run('UPDATE posts SET kind = ?, file = ? WHERE id = ?', 'photo', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg', post2.data.post.id);
  const gotVariant = await fetch(BASE + '/uploads/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg?w=400', { headers: { Cookie: me.cookie } });
  const body = Buffer.from(await gotVariant.arrayBuffer());
  ok(gotVariant.status === 200, '?w=400 serves the variant (200)');
  ok(gotVariant.headers.get('content-type') === 'image/jpeg', 'the variant goes out as image/jpeg');
  ok(body.length === smallBytes, 'the bytes served are the variant, not the original');
  ok(/max-age=31536000/.test(gotVariant.headers.get('cache-control') || ''), 'the variant is cached for a year too');
  const gotWide = await fetch(BASE + '/uploads/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg?w=1600', { headers: { Cookie: me.cookie } });
  ok(gotWide.status === 200 && Number(gotWide.headers.get('content-length')) === bigBytes, 'an unknown width falls back to the original');


  // ---------- srcset في الواجهة + كاش البوستر والموسيقى ----------
  const appJs = readFileSync(join(ROOT, 'public/app.js'), 'utf8');
  ok(/function srcsetFor\(/.test(appJs), 'the app has a srcset helper');
  ok(/srcset: srcsetFor\(p\.photo\)/.test(appJs), 'post photos carry a srcset');
  ok(/sizes: '\(max-width: 520px\) 100vw, 520px'/.test(appJs), 'post photos carry a sizes attribute');
  const srvSrc = readFileSync(join(ROOT, 'server.js'), 'utf8');
  ok(/posterUrlFor\(row\.video_url\)[\s\S]{0,200}max-age=31536000, immutable/.test(srvSrc), 'the video poster is cached for a year');
  ok(/'Content-Type': row\.mime \|\| 'audio\/mpeg', 'Cache-Control': 'private, max-age=31536000, immutable'/.test(srvSrc), 'music files are cached for a year');


  // ---------- الملفات الكبيرة والأغاني ----------
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  ok(/تسجيل الخروج بينهي الجلسة الحالية بس/.test(readme), 'the README says logout only ends the session');
  ok(!/الخروج من حساب غير مرتبط يعرض تحذيرًا/.test(readme), 'the old "logout deletes the account" line is gone');
  ok(/حذف الحساب إجراء منفصل/.test(srvSrc) || /حذف الحساب إجراء منفصل/.test(readme), 'account deletion is documented as a separate action');

  const anon = await fetch(BASE + '/uploads/' + name);
  ok(anon.status === 404 || anon.status === 401, 'a request with no session is still refused (' + anon.status + ')');
} catch (e) {
  failures++;
  console.log('FAIL ' + (e && e.message));
} finally {
  await stopServer();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {}
}

if (failures) { console.log('FAILURES ' + failures); process.exit(1); }
console.log('ALL PASS');
