// خط إنتاج الـAPK: العضو يبعت APK للبوت -> لينك https مؤقت -> الخدمة تبني -> الملفين يرجعوا في الشات.
// الاختبار بيشتغل على خدمة مزيّفة بنفس العقد (open/build/state/file) وعلى مخزن أجزاء محلي.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { completeTestGreetings, verifyTestEmails } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-apk-'));
const PORT = 48600 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'apkjob1234pass';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

const APK_IN = Buffer.concat([Buffer.from('PK\u0003\u0004'), crypto.randomBytes(180 * 1024)]);
const APK_OUT = Buffer.concat([Buffer.from('PK\u0003\u0004ZYNEX-MOD'), crypto.randomBytes(150 * 1024)]);

const parts = new Map();
const state = { opened: null, fetchedIn: null, linkOk: false, linkBytes: 0, polls: 0 };
const helper = createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname.startsWith('/part/')) {
    const b = parts.get(u.pathname.slice(6));
    if (!b) { res.statusCode = 404; return res.end(); }
    return res.end(b);
  }
  if (u.pathname === '/part-upload') {
    let chunks = [];
    req.on('data', (d) => chunks.push(d));
    req.on('end', () => {
      const id = 'up' + parts.size;
      parts.set(id, Buffer.concat(chunks));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ url: `http://127.0.0.1:${helper.address().port}/part/${id}` }));
    });
    return;
  }
  if (u.pathname === '/api/apk') {
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', async () => {
        let j = {};
        try { j = JSON.parse(body); } catch (e) { j = {}; }
        state.opened = j;
        // بنجيب اللينك المؤقت بنفسنا زي ما الخدمة الحقيقية بتعمل
        try {
          const r = await fetch(j.url);
          const buf = Buffer.from(await r.arrayBuffer());
          state.linkOk = r.ok && buf.equals(APK_IN);
          state.linkBytes = buf.length;
        } catch (e) { state.linkOk = false; }
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ job: 'J1', state: 'opened' }));
      });
      return;
    }
    if (u.searchParams.get('job')) {
      const file = u.searchParams.get('file');
      if (file === 'in') { res.setHeader('content-type', 'application/octet-stream'); return res.end(APK_IN); }
      if (file === 'out') { res.setHeader('content-type', 'application/octet-stream'); return res.end(APK_OUT); }
      state.polls++;
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify(state.polls < 2 ? { state: 'building', pct: 45 } : { state: 'built', files: ['in', 'out'], size: APK_OUT.length }));
    }
  }
  res.statusCode = 404; res.end();
});
await new Promise((r) => helper.listen(0, '127.0.0.1', r));
const HELPER = `127.0.0.1:${helper.address().port}`;

let server = null;
let ws = null;
const events = [];

function encPart(bytes, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([iv, Buffer.concat([c.update(bytes), c.final()]), c.getAuthTag()]);
}

try {
  await new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR,
      UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '1', BOT_ANSWERS_ENABLED: '1',
      ZYNEX_ANSWER_URL: `http://${HELPER}/api/answer`,
      ZYNEX_APK_URL: `http://${HELPER}/api/apk`,
      APK_PART_UPLOAD_URL: `http://${HELPER}/part-upload`,
      PUBLIC_BASE_URL: BASE,
      BOT_INTAKE_HOSTS: '127.0.0.1', BOT_DAILY_CAP: '40',
      GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
    };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start: ' + out.slice(-300))), 45000).unref();
  });

  const u = 'ap' + Math.random().toString(36).slice(2, 6);
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, email: u + '@test.local', name: u, password: PASS }) });
  ok(r.status === 201, 'حساب جديد');
  verifyTestEmails(DATA_DIR);
  completeTestGreetings(DATA_DIR);
  const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  await fetch(BASE + '/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ username: 'wasla_bot' }) });
  await fetch(BASE + '/api/bot/consent', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ confirm: true }) });

  ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { cookie } });
  ws.on('message', (d) => { try { events.push(JSON.parse(String(d))); } catch (e) { /* ignore */ } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  await sleep(400);

  const key = crypto.randomBytes(32);
  parts.set('apk1', encPart(APK_IN, key));
  ws.send(JSON.stringify({
    type: 'message', to: 'wasla_bot', enc: 0, kind: 'file', cid: 'apk1',
    text: JSON.stringify({ t: '', f: { k: key.toString('base64'), m: 'application/vnd.android.package-archive', n: 'app.apk', s: APK_IN.length, parts: [`http://${HELPER}/part/apk1`] } }),
  }));

  let started = null;
  for (let i = 0; i < 60; i++) {
    started = events.find((m) => m && m.type === 'message' && m.msg && m.msg.from === 'wasla_bot' && /هفكه/.test(String(m.msg.text || '')));
    if (started) break;
    await sleep(250);
  }
  ok(!!started, 'البوت قال للعضو إن الشغل بدأ');
  ok(!!state.opened && state.opened.action === 'open' && /\/api\/apk\//.test(String(state.opened.url || '')), 'الخدمة استلمت لينك https مؤقت (' + String(state.opened && state.opened.url || '').slice(0, 60) + ')');
  ok(state.linkOk, 'الخدمة جابت الملف من اللينك بايتات مطابقة (' + state.linkBytes + ')');

  // الملفين لازم يرجعوا في الشات كرسايل ملفات
  let files = [];
  for (let i = 0; i < 120; i++) {
    files = events.filter((m) => m && m.type === 'message' && m.msg && m.msg.from === 'wasla_bot' && m.msg.kind === 'file');
    if (files.length >= 2) break;
    await sleep(500);
  }
  ok(files.length >= 2, 'رجعوا ' + files.length + ' رسالة ملف في الشات');
  const parsed = files.map((f) => { try { return JSON.parse(f.msg.text).f; } catch (e) { return null; } }).filter(Boolean);
  ok(parsed.length >= 2 && parsed.every((f) => f.k && f.parts.length && f.n), 'كل ملف فيه اسم وأجزاء ومفتاح');
  ok(parsed.some((f) => /-zynex\.apk$/.test(f.n)), 'النسخة المعدّلة اسمها -zynex.apk (' + parsed.map((f) => f.n).join(', ') + ')');
  // الأجزاء اللي رجعت لازم تتفتح بالمفتاح وتطلع نفس الملفات
  const outPart = parsed.find((f) => /-zynex\.apk$/.test(f.n));
  const got = await (await fetch(outPart.parts[0])).arrayBuffer();
  const buf = Buffer.from(got);
  const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(outPart.k, 'base64'), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(buf.length - 16));
  const plain = Buffer.concat([d.update(buf.subarray(12, buf.length - 16)), d.final()]);
  ok(plain.equals(APK_OUT), 'النسخة المعدّلة اللي رجعت هي نفس ملف الخدمة (' + plain.length + ' بايت)');

  // اللينك المؤقت بيقفل بعد الشغل
  const dead = await fetch(state.opened.url);
  ok(dead.status === 404, 'اللينك المؤقت قفل بعد ما الشغل خلص (' + dead.status + ')');
} catch (e) {
  console.log('FAIL ' + (e && e.message));
  failures++;
} finally {
  if (ws) { try { ws.close(); } catch (e) { /* ignore */ } }
  if (server) server.kill('SIGKILL');
  helper.close();
}
console.log(failures ? `\n${failures} فشل` : '\nكل اختبارات خط الـAPK عدّت');
process.exit(failures ? 1 : 0);
