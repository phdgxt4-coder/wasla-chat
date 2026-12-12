// مسار التحقق كامل محليًا على Resend: تسجيل → كود → تأكيد.
// Resend نفسه متبدل بسيرفر وهمي (RESEND_API_BASE)، فمفيش أي إيميل حقيقي بيتبعت.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-resend-'));
const PORT = 49700 + Math.floor(Math.random() * 90);
const STUB_PORT = PORT + 500;
const BASE = `http://127.0.0.1:${PORT}`;
const KEY = 're_test_1234567890';
const FROM = 'no-reply@wasla.test';
let server = null, stub = null, failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const mails = [];

stub = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    let json = null; try { json = JSON.parse(body); } catch (_) {}
    mails.push({ path: req.url, auth: req.headers.authorization, json });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'stub-' + mails.length }));
  });
});
await new Promise((r) => stub.listen(STUB_PORT, '127.0.0.1', r));

function startServer() {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAILJET_CREDENTIALS: '',
      MAILJET_API_KEY: '', MAILJET_SECRET_KEY: '', SENDGRID_API_KEY: '', SMTP2GO_API_KEY: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '',
      // عمدًا بنحط إعدادات Gmail API كاملة: Resend لازم يكسب عليها برضه
      GMAIL_API_CLIENT_ID: 'x', GMAIL_API_CLIENT_SECRET: 'y', GMAIL_API_REFRESH_TOKEN: 'z',
      RESEND_API_KEY: KEY, RESEND_API_BASE: 'http://127.0.0.1:' + STUB_PORT, MAIL_FROM: FROM, MAIL_PROVIDER: 'resend',
    };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start: ' + out.slice(-300))), 20000).unref();
  });
}

try {
  await startServer();

  const hz = await (await fetch(BASE + '/healthz')).json();
  ok(hz.mail && hz.mail.mode === 'resend', 'healthz بيقول المزوّد resend حتى مع وجود Gmail API (' + (hz.mail && hz.mail.mode) + ')');

  const email = 'test' + Math.floor(Math.random() * 1e6) + '@gmail.com';
  const su = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'rs' + Math.floor(Math.random() * 1e6), name: 'اختبار', password: 'rs1234pass', email }),
  });
  const sj = await su.json();
  const cookie = (su.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  ok(su.status === 201, 'التسجيل نجح (' + su.status + ')');
  ok(sj.verify && sj.verify.sent === true, 'الرد بيقول الكود اتبعت (' + JSON.stringify(sj.verify) + ')');
  ok(mails.length === 1, 'Resend (الوهمي) استلم طلب واحد (' + mails.length + ')');
  const m = mails[0] || {};
  ok(m.path === '/emails', 'النداء رايح على /emails (' + m.path + ')');
  ok(m.auth === 'Bearer ' + KEY, 'المفتاح في الهيدر كـBearer');
  ok(m.json && String(m.json.from).includes(FROM) && String(m.json.from).includes('وصلة'), 'المرسل: ' + (m.json && m.json.from));
  ok(m.json && Array.isArray(m.json.to) && m.json.to[0] === email, 'المستلم هو إيميل التسجيل');
  // الكود بيتبعت متفرّق «577 395»، فبنجمعه قبل ما نستخدمه
  const digits = (String((m.json && (m.json.text || m.json.html)) || '').match(/\d/g) || []).join('');
  const code = digits.slice(0, 6);
  ok(/^\d{6}$/.test(code), 'الإيميل فيه كود ٦ أرقام (' + code + ')');
  ok(!!(m.json && m.json.subject), 'الإيميل له عنوان: ' + (m.json && m.json.subject));

  const cf = await fetch(BASE + '/api/account/email/confirm', {
    method: 'POST', headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ code }),
  });
  const cj = await cf.json();
  ok(cf.status === 200 && cj.emailLinked === true, 'التأكيد بالكود نجح (' + cf.status + ' ' + JSON.stringify(cj) + ')');
  const me = await (await fetch(BASE + '/api/me', { headers: { cookie } })).json();
  ok(me.user && me.user.emailLinked === true, 'الحساب بقى إيميله مربوط ومتأكد');
  ok(mails.length === 1, 'مفيش إرسال زيادة بعد التأكيد');
} catch (e) {
  console.error('failed: ' + (e && e.stack || e));
  failures++;
} finally {
  if (server) server.kill('SIGTERM');
  try { stub.close(); } catch (_) {}
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
}
console.log(failures ? ('FAILURES ' + failures) : 'ALL PASS');
process.exit(failures ? 1 : 0);
