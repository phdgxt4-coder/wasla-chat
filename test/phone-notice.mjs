// إشعار "رقم الهاتف اختياري": بيتعرض مرة واحدة للحسابات القديمة بس، والجواب (ضاف الرقم أو سيبه)
// بيتسجل على السيرفر فالإشعار مايرجعش تاني. إضافة الرقم بتحفظه على الحساب فعلًا.
// حسابات التسجيل الجديد (اتفتحت بعد النسخة دي) مش بتشوفه، لأن فورم التسجيل فيه خانة الهاتف.
// السيرفر بيشتغل مؤقت على قاعدة بيانات في /tmp، والحسابات القديمة بتتعمل بتأخير created_at في القاعدة.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { completeTestGreetings } from './greeting-fixture.mjs';

process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-phone-'));
const PORT = 47998;
const BASE = `http://127.0.0.1:${PORT}`;
let out = '';
const env = {
  ...process.env, NODE_ENV: 'development', PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR,
  UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0',
  GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '',
  GMAIL_API_CLIENT_ID: '', GMAIL_API_CLIENT_SECRET: '', GMAIL_API_REFRESH_TOKEN: '',
  MAILJET_API_KEY: '', MAILJET_SECRET_KEY: '', SMTP2GO_API_KEY: '', SENDGRID_API_KEY: '',
};
const srv = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
const ready = new Promise((res, rej) => {
  let buf = '';
  srv.stdout.on('data', d => { buf += d; out += d; if (buf.includes('شغالة')) res(); });
  srv.stderr.on('data', d => { out += d; });
  setTimeout(() => rej(new Error('no start\n' + out)), 15000);
});

let cookie = '';
async function call(method, path, body, useCookie = true) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (useCookie && cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (sc.length) cookie = sc.map(c => c.split(';')[0]).join('; ');
  let data = null; try { data = await r.json(); } catch (e) { /* no body */ }
  return { status: r.status, data };
}
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

// الحساب القديم: بنأخّر created_at لأي وقت قبل الحد الفاصل اللي السيرفر سجله أول تشغيل.
function makeOld(username) {
  const db = new Database(join(DATA_DIR, 'wasla.db'), { timeout: 2000 });
  try {
    const row = db.prepare("SELECT value FROM app_settings WHERE key = 'phone_notice_cutoff'").get();
    const cutoff = Number(row && row.value) || Date.now();
    db.prepare('UPDATE users SET created_at = ? WHERE username = ?').run(cutoff - 60 * 60 * 1000, username);
    return cutoff;
  } finally { db.close(); }
}
function setPhone(username, phone) {
  const db = new Database(join(DATA_DIR, 'wasla.db'), { timeout: 2000 });
  try { db.prepare('UPDATE users SET phone = ? WHERE username = ?').run(phone, username); } finally { db.close(); }
}

await ready;
let r;

// مفيش جلسة: الإشعار مش متاح.
r = await call('GET', '/api/phone-notice');
ok(r.status === 401 && r.data.error === 'not_signed_in', 'no session is refused: ' + r.status);

// ---------- حساب جديد: مش بيشوف الإشعار ----------
r = await call('POST', '/api/signup', { username: 'phonefresh', name: 'Phone Fresh', password: 'pass12345', email: 'fresh@example.com' });
ok(r.status === 201, 'signup works: ' + r.status);
completeTestGreetings(DATA_DIR);
r = await call('GET', '/api/phone-notice');
ok(r.status === 200 && r.data.show === false, 'a brand-new account does not see it: ' + JSON.stringify(r.data));

// ---------- نفس الحساب بعد ما يبقى قديم: الإشعار بيظهر ----------
makeOld('phonefresh');
r = await call('GET', '/api/phone-notice');
ok(r.status === 200 && r.data.show === true, 'an existing account sees it: ' + JSON.stringify(r.data));

// رقم غلط: مرفوض، والإشعار لسه مستني جواب.
r = await call('POST', '/api/phone-notice', { choice: 'add', phone: 'abc' });
ok(r.status === 400 && r.data.error === 'bad_phone', 'a bad phone is refused: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('GET', '/api/phone-notice');
ok(r.data.show === true, 'still waiting after a bad phone');

// جواب غلط: مرفوض.
r = await call('POST', '/api/phone-notice', { choice: 'whatever' });
ok(r.status === 400 && r.data.error === 'bad_request', 'an unknown choice is refused: ' + r.status);

// ---------- "ضيف رقمي دلوقتي": الرقم بيتحفظ على الحساب والإشعار مابيرجعش ----------
r = await call('POST', '/api/phone-notice', { choice: 'add', phone: '+20 101 390 5431' });
ok(r.status === 200 && r.data.phone === '+201013905431', 'the number is saved normalized: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('GET', '/api/account');
ok(r.status === 200 && r.data.phone === '+201013905431', 'the account carries the number: ' + JSON.stringify(r.data && r.data.phone));
r = await call('GET', '/api/phone-notice');
ok(r.data.show === false, 'it does not come back after adding: ' + JSON.stringify(r.data));

// ---------- حساب تاني: "سيبه زي ما هو" ----------
cookie = '';
r = await call('POST', '/api/signup', { username: 'phonekeep', name: 'Phone Keep', password: 'pass12345', email: 'keep@example.com' });
ok(r.status === 201, 'second signup works: ' + r.status);
completeTestGreetings(DATA_DIR);
makeOld('phonekeep');
r = await call('GET', '/api/phone-notice');
ok(r.data.show === true, 'second existing account sees it: ' + JSON.stringify(r.data));
r = await call('POST', '/api/phone-notice', { choice: 'skip' });
ok(r.status === 200 && !r.data.phone, 'leaving it is accepted: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('GET', '/api/account');
ok(r.status === 200 && !r.data.phone, 'nothing was written on the account: ' + JSON.stringify(r.data && r.data.phone));
r = await call('GET', '/api/phone-notice');
ok(r.data.show === false, 'it does not come back after leaving it: ' + JSON.stringify(r.data));

// ---------- حساب عنده رقم أصلًا: الإشعار مالوش لازمة ----------
cookie = '';
r = await call('POST', '/api/signup', { username: 'phonehas', name: 'Phone Has', password: 'pass12345', email: 'has@example.com' });
ok(r.status === 201, 'third signup works: ' + r.status);
completeTestGreetings(DATA_DIR);
makeOld('phonehas');
setPhone('phonehas', '+201000000001');
r = await call('GET', '/api/phone-notice');
ok(r.data.show === false, 'an account that already has a number is not asked: ' + JSON.stringify(r.data));

// ---------- الحذف مع الحساب ----------
const db = new Database(join(DATA_DIR, 'wasla.db'), { timeout: 2000 });
try {
  db.pragma('foreign_keys = ON');
  const before = db.prepare("SELECT COUNT(*) AS n FROM phone_notices").get().n;
  ok(before === 2, 'two answers are stored: ' + before);
} finally { db.close(); }

srv.kill('SIGTERM');
console.log(failures ? 'phone-notice: ' + failures + ' failed' : 'phone-notice: ok');
process.exit(failures ? 1 : 0);
