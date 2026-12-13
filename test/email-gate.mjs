// بوابة الإيميل في التسجيل: إيميل مطلوب ومتأكد قبل أي استخدام، الهاتف اختياري،
// الحسابات القديمة من غير إيميل بتشتغل زي ما هي، والكود الغلط/القديم بيترفض.
// السيرفر بيشتغل مؤقت على قاعدة بيانات في /tmp، ووضع الكونسول بيطبع الكود في اللوج.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.NO_PROXY = '127.0.0.1,localhost';
import { join as pjoin, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = pjoin(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-smoke-'));
const PORT = 47999;
const BASE = `http://127.0.0.1:${PORT}`;
let out = '';
// الموعد النهائي بيتحدد في الاختبار نفسه (٧ أيام من دلوقتي) بدل ما يبقى تاريخ ثابت في الكود
// بيعدّي مع الوقت ويسيب الاختبار أحمر من غير أي عيب في السيرفر. المحو مسلّح هنا لأن الموعد
// بيتعرض للحساب بس وهو مسلّح ولسه جاي.
const DEADLINE = Date.now() + 7 * 24 * 60 * 60 * 1000;
process.env.MAIL_DEADLINE_AT = new Date(DEADLINE).toISOString();
process.env.MAIL_SWEEP = 'on';
const env = { ...process.env, NODE_ENV: 'development', PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', GMAIL_API_CLIENT_ID: '', GMAIL_API_CLIENT_SECRET: '', GMAIL_API_REFRESH_TOKEN: '', MAILJET_API_KEY: '', MAILJET_SECRET_KEY: '', SMTP2GO_API_KEY: '', SENDGRID_API_KEY: '' };
const srv = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
const ready = new Promise((res, rej) => {
  let buf = '';
  srv.stdout.on('data', d => { buf += d; out += d; if (buf.includes('شغالة')) res(); });
  srv.stderr.on('data', d => { out += d; });
  setTimeout(() => rej(new Error('no start\n' + out)), 12000);
});

function lastCode(label) {
  const all = [...out.matchAll(new RegExp(label + ': (\\d{6})', 'g'))];
  return all.length ? all[all.length - 1][1] : null;
}
let cookie = '';
async function call(method, path, body, useCookie = true) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (useCookie && cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  if (sc.length) cookie = sc.map(c => c.split(';')[0]).join('; ');
  let data = null; try { data = await r.json(); } catch (e) {}
  return { status: r.status, data };
}
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

await ready;
let r;
r = await call('POST', '/api/signup', { username: 'smokeone', name: 'Smoke One', password: 'pass12345' });
ok(r.status === 400 && r.data.error === 'bad_email', 'signup without email is refused: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('POST', '/api/signup', { username: 'smokeone', name: 'Smoke One', password: 'pass12345', email: 'not-an-email' });
ok(r.status === 400 && r.data.error === 'bad_email', 'bad email refused');
r = await call('POST', '/api/signup', { username: 'smokeone', name: 'Smoke One', password: 'pass12345', email: 'smoke@example.com', phone: 'abc' });
ok(r.status === 400 && r.data.error === 'bad_phone', 'bad phone refused: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('POST', '/api/signup', { username: 'smokeone', name: 'Smoke One', password: 'pass12345', email: 'smoke@example.com', phone: '+20 101 390 5431' });
ok(r.status === 201, 'signup with email+phone works: ' + r.status);
ok(r.data && r.data.verify && r.data.verify.sent === true, 'verify.sent true in console mode: ' + JSON.stringify(r.data && r.data.verify));
ok(r.data && r.data.user && r.data.user.verifyRequired === true, 'verifyRequired true in the signup answer');
ok(r.data && r.data.user && r.data.user.phone === '+201013905431', 'phone stored normalized: ' + (r.data && r.data.user && r.data.user.phone));
const code1 = lastCode('كود ربط الإيميل بحسابك');
ok(!!code1, 'code printed to the console log: ' + code1);
r = await call('GET', '/api/me');
ok(r.status === 200 && r.data.user.verifyRequired === true, '/api/me still answers while unverified');
ok(r.data.user.emailDeadlineAt === DEADLINE, 'the deadline comes from MAIL_DEADLINE_AT, not a hard-coded date: ' + new Date(r.data.user.emailDeadlineAt).toISOString());
r = await call('GET', '/api/contacts');
ok(r.status === 403 && r.data.error === 'email_unverified', 'a gated API answers email_unverified: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('POST', '/api/account/email/confirm', { code: '000000' });
ok(r.status === 400 && (r.data.error === 'bad_code'), 'wrong code refused: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('POST', '/api/account/email/confirm', { code: code1 });
ok(r.status === 200 && r.data.emailLinked === true, 'right code confirms: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('GET', '/api/me');
ok(r.data.user.verifyRequired === false && r.data.user.emailLinked === true, 'account is verified now');
r = await call('GET', '/api/contacts');
ok(r.status === 403 && r.data.error === 'greeting_required', 'after email the greeting gate is next: ' + r.status + ' ' + JSON.stringify(r.data));

// A second signup: resend path + email already taken.
cookie = '';
r = await call('POST', '/api/signup', { username: 'smoketwo', name: 'Smoke Two', password: 'pass12345', email: 'smoke@example.com' });
ok(r.status === 409 && r.data.error === 'email_taken', 'same email on a second account is refused: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('POST', '/api/signup', { username: 'smoketwo', name: 'Smoke Two', password: 'pass12345', email: 'smoke2@example.com' });
ok(r.status === 201, 'second signup ok');
const c2 = lastCode('كود ربط الإيميل بحسابك');
r = await call('POST', '/api/account/email/start', {});
ok(r.status === 200 && r.data.sent === true && /@/.test(r.data.to), 'resend without an address uses the pending one: ' + JSON.stringify(r.data));
const c3 = lastCode('كود ربط الإيميل بحسابك');
ok(c3 && c3 !== c2, 'resend makes a new code');
r = await call('POST', '/api/account/email/confirm', { code: c2 });
ok(r.status === 400, 'the older code stops working after a resend: ' + r.status);
r = await call('POST', '/api/account/email/confirm', { code: c3 });
ok(r.status === 200, 'the newest code works');
r = await call('GET', '/api/me');
ok(r.data.user.emailLinked === true && r.data.user.emailDeadlineAt === null && r.data.user.verifyRequired === false, 'the account view after linking has no deadline left: ' + JSON.stringify(r.data.user));

// مفتاح استرجاع المحادثات: بيتبعت على الإيميل، والسيرفر مابيخزنهوش ولا بيطبعه.
const RK = 'ABCDE-FGHIJ-KLMNO-PQRST';
r = await call('POST', '/api/account/recovery-email', { key: RK });
ok(r.status === 200 && r.data.queued === true, 'the recovery key is queued for the signed-in account: ' + r.status + ' ' + JSON.stringify(r.data));
ok(r.data.sendAt && r.data.sendAt - Date.now() > 10 * 60 * 1000, 'and it is due about 13 minutes later, not now: ' + Math.round(((r.data.sendAt || 0) - Date.now()) / 60000) + ' min');
ok(!!r.data.to && !String(r.data.to).includes('ABCDE'), 'the answer masks the address and never echoes the key');
r = await call('POST', '/api/account/recovery-email', { key: 'nope' });
ok(r.status === 400, 'a malformed key is refused: ' + r.status);
{
  const fs = await import('node:fs');
  const raw = fs.readFileSync(join(DATA_DIR, 'wasla.db'));
  const wal = fs.existsSync(join(DATA_DIR, 'wasla.db-wal')) ? fs.readFileSync(join(DATA_DIR, 'wasla.db-wal')) : Buffer.alloc(0);
  // المفتاح بيتحجز في طابور في القاعدة لحد ما يتبعت (عشان الترتيب والاستمرارية)، وبعد الإرسال بيتشال.
  const { default: DB } = await import('better-sqlite3');
  const qdb = new DB(join(DATA_DIR, 'wasla.db'), { readonly: true });
  const qRow = qdb.prepare("SELECT COUNT(*) AS n FROM mail_queue WHERE kind = 'recovery_key'").get();
  const qTable = qdb.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'mail_queue'").get();
  qdb.close();
  ok(qTable.n === 1 && qRow.n >= 1, 'the key waits in the delayed queue instead of going out at once');
  ok(!raw.includes(RK), 'and the key is still never written into the user tables');
  ok(!out.includes(RK), 'the key is not printed in the server log');
}

// إيميل غلط وقت التسجيل: يتعدل من نفس الشاشة، والكود يروح للعنوان الجديد، والحساب يفضل هو.
cookie = '';
r = await call('POST', '/api/signup', { username: 'smoketypo', name: 'Smoke Typo', password: 'pass12345', email: 'typo@exmaple.com' });
ok(r.status === 201, 'signup with a typo goes through');
r = await call('POST', '/api/account/email/start', { email: 'typo@example.com' });
ok(r.status === 200 && r.data.sent === true, 'the corrected address is accepted from the code screen: ' + r.status);
r = await call('GET', '/api/me');
ok(r.data.user.pendingEmail && r.data.user.pendingEmail.startsWith('typ') && r.data.user.pendingEmail.includes('exa'), 'the pending address follows the correction: ' + JSON.stringify(r.data.user.pendingEmail));
const fixedCode = lastCode('كود ربط الإيميل بحسابك');
r = await call('POST', '/api/account/email/confirm', { code: fixedCode });
ok(r.status === 200 && r.data.emailLinked === true, 'the code at the corrected address confirms: ' + r.status);
r = await call('GET', '/api/me');
ok(r.data.user.verifyRequired === false, 'and the account is usable');

// زرار الرسالة: تأكيد بضغطة واحدة، من غير جلسة، ومرة واحدة بس.
cookie = '';
r = await call('POST', '/api/signup', { username: 'smokelink', name: 'Smoke Link', password: 'pass12345', email: 'smokelink@example.com' });
ok(r.status === 201, 'signup for the one-tap link ok');
const linkMatch = [...String(out).matchAll(/رابط ربط الإيميل بحسابك: (\S+)/g)];
const oneTap = linkMatch.length ? linkMatch[linkMatch.length - 1][1] : '';
ok(!!oneTap, 'the confirm link is printed in console mode: ' + oneTap.slice(0, 60));
const noSess = await fetch(oneTap, { redirect: 'manual' });
ok(noSess.status === 302, 'tapping the link without a session confirms and redirects: ' + noSess.status);
const sc2 = noSess.headers.getSetCookie ? noSess.headers.getSetCookie() : [];
ok(sc2.some(c => /wasla_sid=/.test(c)), 'the tap opens a session so the person lands inside the app');
const afterTap = await fetch(BASE + '/api/me', { headers: { Cookie: (sc2[0] || '').split(';')[0] } }).then(x => x.json());
ok(afterTap.user && afterTap.user.emailLinked === true && afterTap.user.verifyRequired === false, 'the account is verified after the tap');
const again = await fetch(oneTap, { redirect: 'manual' });
ok(again.status === 410, 'a second tap on the same link is refused politely: ' + again.status);
const againText = await again.text();
ok(againText.includes('انتهت صلاحيته'), 'and says it was used or expired');

// حساب لسه ما أكدش إيميله لازم يقدر يمسح نفسه (تسجيل مهجور مايفضلش مقفول للأبد).
cookie = '';
r = await call('POST', '/api/signup', { username: 'smokethree', name: 'Smoke Three', password: 'pass12345', email: 'smoke3@example.com' });
ok(r.status === 201, 'third signup ok (unconfirmed)');
r = await call('DELETE', '/api/account', { password: 'pass12345' });
ok(r.status === 200, 'an unverified account can delete itself with its password: ' + r.status + ' ' + JSON.stringify(r.data));
cookie = '';
r = await call('POST', '/api/signup', { username: 'smokethree', name: 'Smoke Three', password: 'pass12345', email: 'smoke3@example.com' });
ok(r.status === 201, 'and its name and email are free again after the delete: ' + r.status);

// حساب قديم من غير إيميل (اتولد قبل ما الإيميل يبقى مطلوب) بيفضل شغال زي ما هو.
import Database from 'better-sqlite3';
{
  const db = new Database(pjoin(DATA_DIR, 'wasla.db'), { timeout: 2000 });
  db.prepare("UPDATE users SET email = NULL, email_at = NULL, pending_email = NULL, must_verify = 0 WHERE username = 'smokeone'").run();
  db.prepare('UPDATE greetings SET played_at = ? WHERE played_at IS NULL').run(Date.now());
  db.close();
}
cookie = '';
r = await call('POST', '/api/login', { username: 'smokeone', password: 'pass12345' });
ok(r.status === 200, 'an old account without an email still signs in: ' + r.status);
r = await call('GET', '/api/contacts');
ok(r.status === 200, 'and its APIs answer normally (no gate): ' + r.status + ' ' + JSON.stringify(r.data).slice(0, 80));

// تغيير الإيميل من جوه الحساب: باسورد، وبعده عنوان جديد، وبعده كود. مفيش تغيير قبل الكود.
{
  const db = new Database(pjoin(DATA_DIR, 'wasla.db'), { timeout: 2000 });
  db.prepare('UPDATE greetings SET played_at = ? WHERE played_at IS NULL').run(Date.now());
  db.close();
}
cookie = '';
r = await call('POST', '/api/login', { username: 'smoketypo', password: 'pass12345' });
ok(r.status === 200, 'signed in on the linked account to change its email: ' + r.status);
r = await call('POST', '/api/account/email/change/start', { password: 'wrong-pass-123', email: 'brandnew@example.com' });
ok(r.status === 403 && r.data.error === 'wrong_password', 'a wrong password is refused: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('POST', '/api/account/email/change/start', { password: 'pass12345', email: 'smoke2@example.com' });
ok(r.status === 409 && r.data.error === 'email_taken', 'an address on another account is refused: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('POST', '/api/account/email/change/start', { password: 'pass12345', email: 'brandnew@example.com' });
ok(r.status === 200 && r.data.sent === true, 'the new address gets a code: ' + r.status + ' ' + JSON.stringify(r.data));
ok(!!r.data.to && r.data.to !== 'brandnew@example.com' && /@/.test(r.data.to), 'the answer masks the new address: ' + r.data.to);
ok(!!r.data.current && r.data.current !== 'typo@example.com', 'and masks the current one: ' + r.data.current);
r = await call('GET', '/api/account');
ok(r.status === 200 && r.data.emailLinked === true && /typ/.test(String(r.data.email || '')), 'nothing changed before the code: still the old email: ' + JSON.stringify(r.data.email));
r = await call('POST', '/api/account/email/confirm', { code: '000000' });
ok(r.status === 400, 'a wrong code changes nothing: ' + r.status + ' ' + JSON.stringify(r.data));
const chgCode = lastCode('كود ربط الإيميل بحسابك');
ok(!!chgCode, 'the change code is in the log: ' + chgCode);
r = await call('POST', '/api/account/email/confirm', { code: chgCode });
ok(r.status === 200 && r.data.emailLinked === true, 'the right code completes the change: ' + r.status + ' ' + JSON.stringify(r.data));
r = await call('GET', '/api/account');
ok(r.status === 200 && /bra/.test(String(r.data.email || '')), 'the account now carries the new email: ' + JSON.stringify(r.data.email));
r = await call('GET', '/api/me');
ok(r.data.user.emailLinked === true && r.data.user.verifyRequired === false, 'and the account is still verified');

// عناوين مستحيل يوصل عليها بريد: بتترفض قبل أي إرسال (الباونس بتضر سمعة المرسل).
{
  const { spawn: spawn2 } = await import('node:child_process');
  const dir2 = mkdtempSync(join(tmpdir(), 'wasla-dom-'));
  const port2 = 48001;
  const env2 = { ...env, PORT: String(port2), DATA_DIR: dir2, UPLOAD_DIR: join(dir2, 'uploads'), MAIL_VERIFY_DOMAIN: 'on' };
  const srv2 = spawn2(process.execPath, [join(ROOT, 'server.js')], { env: env2, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((res, rej) => { let b = ''; srv2.stdout.on('data', d => { b += d; if (b.includes('شغالة')) res(); }); setTimeout(() => rej(new Error('no start 2')), 12000); });
  const post = async (path, body) => {
    const r = await fetch('http://127.0.0.1:' + port2 + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let d = null; try { d = await r.json(); } catch (e) {}
    return { status: r.status, data: d };
  };
  let q = await post('/api/signup', { username: 'domlocal', name: 'Dom', password: 'pass12345', email: 'someone@test.local' });
  ok(q.status === 400 && q.data.error === 'email_undeliverable', 'a .test address is refused before sending: ' + q.status + ' ' + JSON.stringify(q.data));
  q = await post('/api/signup', { username: 'dominval', name: 'Dom', password: 'pass12345', email: 'someone@box.invalid' });
  ok(q.status === 400 && q.data.error === 'email_undeliverable', 'a .invalid address is refused: ' + q.status);
  q = await post('/api/signup', { username: 'domnone', name: 'Dom', password: 'pass12345', email: 'someone@no-such-domain-abc123xyz.com' });
  ok(q.status === 400 && q.data.error === 'email_undeliverable', 'a domain with no MX and no record is refused: ' + q.status + ' ' + JSON.stringify(q.data));
  q = await post('/api/signup', { username: 'domok', name: 'Dom', password: 'pass12345', email: 'someone@gmail.com' });
  ok(q.status === 201, 'a real domain still goes through: ' + q.status + ' ' + JSON.stringify(q.data && q.data.error));
  srv2.kill('SIGTERM');
}

srv.kill('SIGTERM');
setTimeout(() => process.exit(failures ? 1 : 0), 500);
