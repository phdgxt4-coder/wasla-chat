// فحص بنود أوديت ١٠ ديسمبر ٢٠٢٦ على الكود الحالي، مع سقوف التخزين اللي بتقفل نفس الثغرة
// على المسارات اللي الأوديت ماسماهاش (صور وصوت الشات، صورة الستوري، صورة البوست).
// كل جزء بيشغّل سيرفر حقيقي على 127.0.0.1 بمجلد بيانات مؤقت. مفيش أي طلب برّه.
// Run: npm test (or node test/security-audit-dec10.mjs).
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { completeTestGreetings } from './greeting-fixture.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import Database from 'better-sqlite3';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASS = 'test1234pass';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = n => Buffer.from('wrapped-' + n).toString('base64');

function jpeg(bytes) {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(Math.max(0, bytes - 4))]);
}

async function startServer(extraEnv) {
  const port = 51000 + Math.floor(Math.random() * 900);
  const dataDir = mkdtempSync(join(tmpdir(), 'wasla-audit-'));
  const env = {
    ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir,
    UPLOAD_DIR: join(dataDir, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '',
    ACCOUNT_SWEEP: 'off', ADMIN_PATH: 'audit-admin-path-0123456789abcdef', ...extraEnv,
  };
  const child = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  await new Promise((resolve, reject) => {
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    child.stdout.on('data', on); child.stderr.on('data', d => { out += d; });
    child.once('exit', code => { if (code) reject(new Error('server exited ' + code + '\n' + out)); });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 15000).unref();
  });
  const base = `http://127.0.0.1:${port}`;
  const h = {
    base, port, dataDir,
    stop: () => { try { child.kill(); } catch (e) { /* already gone */ } },
    db: () => new Database(join(dataDir, 'wasla.db'), { timeout: 3000 }),
    async call(method, path, body, cookie, ip) {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      if (ip) headers['X-Real-IP'] = ip;
      const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
      if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(dataDir);
      let data = null; try { data = await r.json(); } catch (e) { /* مش JSON */ }
      const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
      return { status: r.status, data, headers: r.headers, cookie: m ? m[0] : null };
    },
    async raw(path, buf, cookie, type) {
      const headers = { 'Content-Type': type || 'application/octet-stream' };
      if (cookie) headers.Cookie = cookie;
      const r = await fetch(base + path, { method: 'POST', headers, body: buf, redirect: 'manual' });
      let data = null; try { data = await r.json(); } catch (e) { /* مش JSON */ }
      return { status: r.status, data };
    },
    async signup(username) {
      const r = await h.call('POST', '/api/signup', { username, email: String(username) + '@test.local', name: 'حساب ' + username, password: PASS });
      if (r.status !== 201 || !r.cookie) throw new Error('signup failed for ' + username + ': ' + r.status + ' ' + JSON.stringify(r.data));
      return { cookie: r.cookie, status: r.status };
    },
  };
  return h;
}

const A = await startServer({ UPLOAD_USER_MAX: String(3 * 1024 * 1024), MAX_LARGE_UPLOADS: '2', CLOUDINARY_ACCOUNTS: 'acc1:preset1' });
const B = await startServer({ FREE_RESERVE_BYTES: String(1024 * 1024 * 1024 * 1024) });
const servers = [A, B];

try {
  // ---------- ١) الفوليوم: كل مسار بيرفع على الديسك بيرفض لما المساحة الفاضية تقرّب تخلص ----------
  // السيرفر B عنده احتياطي ضخم (١ تيرا) فكل رفع لازم يترفض ٥٠٧ قبل ما يكتب حاجة.
  {
    const u = await B.signup('space_user');
    const paths = [
      ['/api/voice', jpeg(2048)],
      ['/api/photo', jpeg(2048)],
      ['/api/posts/photo?caption=x', jpeg(2048)],
      ['/api/stories', jpeg(2048)],
      ['/api/chatvideo', jpeg(4096)],
    ];
    for (const [path, buf] of paths) {
      const r = await B.raw(path, buf, u.cookie, path === '/api/stories' ? 'image/jpeg' : 'application/octet-stream');
      ok(r.status === 507 && r.data && r.data.error === 'storage_full', 'no room on the volume: ' + path + ' refuses before writing (' + r.status + ' ' + (r.data && r.data.error) + ')');
    }
    const init = await B.call('POST', '/api/uploads/init', { size: 1024 * 1024, kind: 'video' }, u.cookie);
    ok(init.status === 507, 'no room on the volume: the resumable upload is refused at init (' + init.status + ')');
    const start = await B.call('POST', '/api/posts/photos/start', {}, u.cookie);
    ok(start.status === 507, 'no room on the volume: the photo album is refused at start (' + start.status + ')');
  }

  // ---------- ٢) سقف لكل حساب: حساب واحد مايقدرش ياكل التخزين كله ----------
  {
    const u = await A.signup('quota_user');
    const photo = jpeg(1200 * 1024);
    const one = await A.raw('/api/photo', photo, u.cookie);
    const two = await A.raw('/api/photo', photo, u.cookie);
    const three = await A.raw('/api/photo', photo, u.cookie);
    ok(one.status === 201 && two.status === 201, 'two uploads under the per-account cap are accepted');
    ok(three.status === 413 && three.data && three.data.error === 'storage_quota', 'the third upload crosses the 3MB test cap and is refused (' + three.status + ' ' + (three.data && three.data.error) + ')');
    // نفس الحساب لسه بيقدر يكتب رسالة: السقف على الملفات بس، مش على الحساب.
    const msg = await A.call('POST', '/api/posts', { body: 'لسه شغال' }, u.cookie);
    ok(msg.status === 201, 'the account itself still works after hitting its storage cap');
  }

  // ---------- ٣) رفع بالقطع: رفعتين مفتوحين بالكتير لنفس الحساب ----------
  {
    const u = await A.signup('chunk_user');
    // مقاسات مختلفة: نفس المقاس بيرجّع نفس الرفعة المفتوحة (استكمال)، فمش بيتحسب رفعة جديدة.
    const one = await A.call('POST', '/api/uploads/init', { size: 10 * 1024 * 1024, kind: 'video' }, u.cookie);
    const two = await A.call('POST', '/api/uploads/init', { size: 20 * 1024 * 1024, kind: 'video' }, u.cookie);
    const three = await A.call('POST', '/api/uploads/init', { size: 30 * 1024 * 1024, kind: 'video' }, u.cookie);
    ok(one.status === 200 && two.status === 200, 'two open chunked uploads are allowed');
    ok(three.status === 429 && three.data && three.data.error === 'upload_quota', 'a third open upload from the same account is refused (' + three.status + ' ' + (three.data && three.data.error) + ')');
    const huge = await A.call('POST', '/api/uploads/init', { size: 900 * 1024 * 1024, kind: 'video' }, u.cookie);
    ok(huge.status === 413, 'an oversized declared size is refused (' + huge.status + ')');
  }

  // ---------- ٤) الرفع الكبير: عدد محدود في نفس اللحظة عشان الرام ----------
  {
    const u = await A.signup('gate_user');
    const hold = (port, cookie) => new Promise((resolve) => {
      const sock = net.connect(port, '127.0.0.1', () => {
        sock.write('POST /api/chatvideo HTTP/1.1\r\nHost: 127.0.0.1\r\nCookie: ' + cookie +
          '\r\nContent-Type: application/octet-stream\r\nContent-Length: 1000000\r\n\r\n');
        sock.write(Buffer.alloc(2048));
        resolve(sock);
      });
      sock.on('error', () => resolve(sock));
    });
    const s1 = await hold(A.port, u.cookie);
    const s2 = await hold(A.port, u.cookie);
    await sleep(250);
    const busy = await A.raw('/api/chatvideo', jpeg(4096), u.cookie);
    ok(busy.status === 503 && busy.data && busy.data.error === 'uploads_busy', 'a third large upload at the same moment is told to come back (' + busy.status + ' ' + (busy.data && busy.data.error) + ')');
    s1.destroy(); s2.destroy();
    await sleep(400);
    const after = await A.raw('/api/chatvideo', jpeg(4096), u.cookie);
    ok(after.status === 201, 'once the two uploads drop, an upload goes through again (' + after.status + ')');
  }

  // ---------- ٥) حد تسجيل الدخول بالمكان: ٤٥ اسم مختلف من نفس العنوان ----------
  // ده الاختبار اللي الأوديت عمله على اللايف وطلع صفر ٤٢٩. دلوقتي العدّاد بيتجمع على العنوان الحقيقي.
  {
    const codes = [];
    for (let i = 0; i < 45; i++) {
      const r = await A.call('POST', '/api/login', { username: 'probe_' + i, password: 'wrong-' + i }, null, '198.51.100.7');
      codes.push(r.status);
    }
    ok(codes.slice(0, 40).every(c => c === 401), 'the first 40 different names from one address are plain 401');
    ok(codes[40] === 429, 'the 41st attempt from the same address is blocked (429), not another free guess (' + codes[40] + ')');
    const elsewhere = await A.call('POST', '/api/login', { username: 'probe_99', password: 'wrong' }, null, '198.51.100.8');
    ok(elsewhere.status === 401, 'another address is not punished for that block');
  }

  // ---------- ٦) بوستر الفيديو: نفس بوابة رؤية البوست ----------
  {
    const a = await A.signup('pos_a');
    const b = await A.signup('pos_b');
    const db = A.db();
    const aId = db.prepare('SELECT id FROM users WHERE username = ?').get('pos_a').id;
    db.prepare('UPDATE users SET is_private = 1 WHERE id = ?').run(aId);
    const postId = Number(db.prepare("INSERT INTO posts (user_id, kind, body, file, video_url, video_host, surface, created_at) VALUES (?, 'video', '', NULL, ?, 'cloudinary', 'feed', ?)")
      .run(aId, 'https://res.cloudinary.com/acc1/video/upload/v179/abc.mp4', Date.now()).lastInsertRowid);
    db.close();
    const mine = await A.call('GET', '/api/poster/' + postId, undefined, a.cookie);
    const other = await A.call('GET', '/api/poster/' + postId, undefined, b.cookie);
    const anon = await A.call('GET', '/api/poster/' + postId);
    ok(mine.status === 302, 'the owner gets the poster redirect (' + mine.status + ')');
    ok(other.status === 404, 'a member who cannot view the post gets no poster (' + other.status + ')');
    ok(anon.status === 401, 'a signed-out visitor gets no poster (' + anon.status + ')');
  }

  // ---------- ٧) توكن الإشعارات مايتحوّلش لحساب تاني بالمعرفة ----------
  {
    const a = await A.signup('push_a');
    const b = await A.signup('push_b');
    const token = 'devtoken_' + 'a'.repeat(32);
    const first = await A.call('POST', '/api/push/register', { token, platform: 'android' }, a.cookie);
    const steal = await A.call('POST', '/api/push/register', { token, platform: 'android' }, b.cookie);
    ok(first.status === 200, 'a device registers its push token');
    ok(steal.status === 409 && steal.data && steal.data.error === 'token_in_use', 'another account cannot take over a token it does not own (' + steal.status + ' ' + (steal.data && steal.data.error) + ')');
    const sub = { endpoint: 'https://push.example.com/' + 'x'.repeat(24), keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(16) } };
    const s1 = await A.call('POST', '/api/push/subscribe', { subscription: sub }, a.cookie);
    const s2 = await A.call('POST', '/api/push/subscribe', { subscription: sub }, b.cookie);
    ok(s1.status === 200, 'a browser push subscription is stored');
    ok(s2.status === 409 && s2.data && s2.data.error === 'token_in_use', 'another account cannot take over the same subscription (' + s2.status + ')');
  }

  // ---------- ٨) إضافة جهة اتصال: السلوك الحالي (متبادلة من غير موافقة) مسجّل هنا ----------
  // ده بند LOW 10 في الأوديت، وتغييره قرار منتج مش إصلاح أمني: الاختبار بيثبّت الشكل الحالي عشان أي تغيير يبان.
  {
    const a = await A.signup('con_a');
    const b = await A.signup('con_b');
    const add = await A.call('POST', '/api/contacts', { username: 'con_b' }, a.cookie);
    const mine = await A.call('GET', '/api/contacts', undefined, a.cookie);
    const theirs = await A.call('GET', '/api/contacts', undefined, b.cookie);
    const has = (r, name) => ((r.data && r.data.contacts) || []).some(c => c.username === name);
    ok(add.status === 200 && has(mine, 'con_b'), 'adding a contact puts them in my list');
    ok(has(theirs, 'con_a'), 'the other side gets the contact too, with no approval step (LOW 10, unchanged on purpose)');
  }

  // ---------- ٩) إعادة الحساب عند الإقلاع: الملفات اللي على الديسك بتتحسب لصاحبها ----------
  {
    const dir = mkdtempSync(join(tmpdir(), 'wasla-storage-'));
    const uploadsDir = join(dir, 'uploads');
    mkdirSync(uploadsDir, { recursive: true });
    const { openDatabase } = await import('../src/db.js');
    const storageMod = await import('../src/storage.js');
    const db = openDatabase(join(dir, 'wasla.db'));
    try {
      db.run("INSERT INTO users (username, name, pass_hash, created_at) VALUES ('u1', 'واحد', 'x', ?)", Date.now());
      db.run("INSERT INTO users (username, name, pass_hash, created_at) VALUES ('u2', 'اتنين', 'x', ?)", Date.now());
      const u1 = db.get("SELECT id FROM users WHERE username = 'u1'").id;
      const u2 = db.get("SELECT id FROM users WHERE username = 'u2'").id;
      const files = { a: 'a'.repeat(32) + '.jpg', b: 'b'.repeat(32) + '.jpg', c: 'c'.repeat(32) + '.bin' };
      writeFileSync(join(uploadsDir, files.a), Buffer.alloc(1000));
      writeFileSync(join(uploadsDir, files.b), Buffer.alloc(2000));
      writeFileSync(join(uploadsDir, files.c), Buffer.alloc(500));
      db.run("INSERT INTO posts (user_id, kind, body, file, created_at) VALUES (?, 'photo', '', ?, ?)", u1, files.a, Date.now());
      const pid = db.run("INSERT INTO posts (user_id, kind, body, created_at) VALUES (?, 'photos', '', ?)", u1, Date.now()).lastInsertRowid;
      db.run('INSERT INTO post_photos (post_id, n, file) VALUES (?, 0, ?)', Number(pid), files.b);
      db.run('INSERT INTO blobs (name, user_id, attached, created_at) VALUES (?, ?, 1, ?)', files.c, u2, Date.now());
      // مكتبة الأغاني المشتركة على نفس الفوليوم: بتتحسب في حجم المجلد، ومش بتتحسب على الأعضاء.
      writeFileSync(join(uploadsDir, 'shared.mus'), Buffer.alloc(4000));
      const store = storageMod.create({ db, dir: uploadsDir, log: null });
      const res = store.reconcile();
      ok(store.userBytes(u1) === 3000, 'boot reconcile counts a member post photo and album photo from disk (' + store.userBytes(u1) + ')');
      ok(store.userBytes(u2) === 500, 'boot reconcile counts a member chat media from disk (' + store.userBytes(u2) + ')');
      ok(res.total === 3500, 'the member total counts only member files (' + res.total + ')');
      ok(store.dirBytes() === 7500, 'the folder total includes the shared music library (' + store.dirBytes() + ')');
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }
} catch (e) {
  ok(false, 'run: ' + (e && e.message));
} finally {
  for (const s of servers) { s.stop(); rmSync(s.dataDir, { recursive: true, force: true }); }
}

console.log(failures ? failures + ' audit check(s) failed' : 'all audit checks passed');
process.exit(failures ? 1 : 0);
