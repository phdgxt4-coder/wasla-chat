// نطاق الموافقة: العضو اللي وافق على النص القديم (v1: رسالته + آخر تبادلين، من غير ملفات)
// مايتلهوش تاريخ أطول ولا تتقرا ملفاته. الموافقة الجديدة (v2) بس هي اللي بتفتح الاتنين.
// الراوتر مزيّف هنا وبيسجّل اللي وصله بالظبط، فالإثبات على اللي اتبعت فعلًا مش على النية.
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
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-consent-scope-'));
const PORT = 48600 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'scope1234pass';
const V1 = 'zynex-history-2026-12-20-v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

// ---- الراوتر المزيّف: بيسجّل كل طلب ويرد نص ثابت ----
const calls = [];
const parts = new Map();
const helper = createServer((req, res) => {
  if (req.url.startsWith('/part/')) {
    const buf = parts.get(req.url.slice(6));
    if (!buf) { res.statusCode = 404; return res.end('no'); }
    res.setHeader('content-type', 'application/octet-stream');
    return res.end(buf);
  }
  if (req.url === '/api/answer') {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      let parsed = null;
      try { parsed = JSON.parse(body); } catch (e) { parsed = null; }
      calls.push(parsed || {});
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ answer: 'رد تجريبي رقم ' + calls.length }));
    });
    return;
  }
  res.statusCode = 404; res.end('no');
});
await new Promise((r) => helper.listen(0, '127.0.0.1', r));
const HELPER = `127.0.0.1:${helper.address().port}`;

function encryptPart(bytes, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([iv, Buffer.concat([c.update(bytes), c.final()]), c.getAuthTag()]);
}

let server = null;
let ws = null;
const events = [];
const dbPath = join(DATA_DIR, 'wasla.db');

try {
  await new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR,
      UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '1', BOT_ANSWERS_ENABLED: '1',
      ZYNEX_ANSWER_URL: `http://${HELPER}/api/answer`, BOT_DAILY_CAP: '200',
      BOT_INTAKE_HOSTS: '127.0.0.1',
      GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
    };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', errOut = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { errOut += d; });
    server.on('exit', (code) => { if (!out.includes('شغالة')) reject(new Error('server exited ' + code + ': ' + errOut.slice(-500))); });
    setTimeout(() => reject(new Error('server did not start: ' + out.slice(-300) + ' | ' + errOut.slice(-500))), 90000).unref();
  });

  const DatabaseMod = (await import('better-sqlite3')).default;
  const u = 'sc' + Math.random().toString(36).slice(2, 6);
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, email: u + '@test.local', name: u, password: PASS }) });
  ok(r.status === 201, 'حساب جديد ' + u);
  verifyTestEmails(DATA_DIR);
  completeTestGreetings(DATA_DIR);
  const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  await fetch(BASE + '/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ username: 'wasla_bot' }) });
  await fetch(BASE + '/api/bot/consent', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ confirm: true }) });

  // محادثة قديمة متعمولة في القاعدة (بدل ما نستهلك حد الرسايل: ٨ في الساعة).
  const db0 = new DatabaseMod(dbPath);
  const me = db0.prepare('SELECT id FROM users WHERE username = ?').get(u).id;
  const bot = db0.prepare('SELECT id FROM users WHERE username = ?').get('wasla_bot').id;
  const cols = db0.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
  const ins = (from, to, text, i) => {
    const fields = ['from_id', 'to_id', 'text', 'ts', 'cid'];
    const vals = [from, to, text, Date.now() - (60000 - i * 1000), 'seed' + i];
    if (cols.includes('kind')) { fields.push('kind'); vals.push('text'); }
    if (cols.includes('enc')) { fields.push('enc'); vals.push(0); }
    db0.prepare(`INSERT INTO messages (${fields.join(',')}) VALUES (${fields.map(() => '?').join(',')})`).run(...vals);
  };
  for (let i = 1; i <= 10; i++) {
    ins(me, bot, 'قديم#' + i + '#', i * 2 - 1);
    ins(bot, me, 'رد قديم#' + i + '#', i * 2);
  }
  db0.close();

  ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { cookie } });
  ws.on('message', (d) => { try { events.push(JSON.parse(String(d))); } catch (e) { /* ignore */ } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  await sleep(400);

  const say = (text) => ws.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text, enc: 0, cid: 'c' + Math.random().toString(36).slice(2, 8) }));
  const sendFile = (name, txt) => {
    const key = crypto.randomBytes(32);
    const bytes = Buffer.from(txt, 'utf8');
    parts.set(name, encryptPart(bytes, key));
    ws.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: JSON.stringify({ t: '', f: { k: key.toString('base64'), m: 'text/plain', n: name + '.txt', s: bytes.length, parts: [`http://${HELPER}/part/${name}`] } }), enc: 0, kind: 'file', cid: 'f' + Math.random().toString(36).slice(2, 8) }));
  };
  const waitReply = async (needle, ms = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const hit = events.find((m) => m && m.type === 'message' && m.msg && m.msg.from === 'wasla_bot' && String(m.msg.text || '').includes(needle));
      if (hit) return hit.msg.text;
      await sleep(100);
    }
    return null;
  };
  const setConsent = (v) => {
    const db = new DatabaseMod(dbPath);
    db.prepare('UPDATE bot_consents SET terms_version = ? WHERE user_id = ?').run(v, me);
    db.close();
  };
  const histOf = (c) => JSON.stringify((c && c.history) || []) + '|' + String((c && c.question) || '');
  const status = async () => (await fetch(BASE + '/api/bot/status', { headers: { Cookie: cookie } })).json();

  // ===== ١) موافقة v2: التاريخ القديم كله بيوصل =====
  const st1 = await status();
  ok(st1.consented === true && st1.wide === true, 'الحالة: موافق على v2 (wide=true)');
  events.length = 0;
  say('سؤال أول على النص الجديد');
  ok(!!(await waitReply('رد تجريبي')), 'رد على السؤال الأول');
  const wideCall = calls[calls.length - 1];
  ok(histOf(wideCall).includes('قديم#1#'), 'بموافقة v2 أقدم رسالة في المحادثة وصلت للموديل');
  ok(histOf(wideCall).includes('قديم#10#'), 'وباقي المحادثة وصلت كمان');

  // ===== ٢) نفس العضو على v1: البوت بيرد، بس بالحد القديم =====
  setConsent(V1);
  const st2 = await status();
  ok(st2.consented === true && st2.wide === false, 'بعد الرجوع لـv1: لسه موافق، بس wide=false (الواجهة هتسأل تاني)');
  events.length = 0;
  const before = calls.length;
  say('سؤال على النص القديم');
  ok(!!(await waitReply('رد تجريبي')), 'العضو اللي على v1 لسه بياخد رد (مش بيتقفل عليه)');
  ok(calls.length === before + 1, 'طلب واحد للموديل');
  const oldQ = histOf(calls[calls.length - 1]);
  ok(!oldQ.includes('قديم#1#'), 'بموافقة v1 أقدم رسالة مابعتتش (الحد القديم)');
  ok(!oldQ.includes('قديم#3#'), 'والرسايل اللي قبل آخر تبادلين مابعتتش');
  ok(oldQ.includes('قديم#10#'), 'آخر تبادلين بس اللي وصلوا');
  ok(oldQ.includes('سؤال على النص القديم'), 'رسالة العضو نفسها وصلت');

  // ===== ٣) ملف على v1: مابيتقراش خالص، وبيتطلب موافقة جديدة =====
  events.length = 0;
  const beforeFile = calls.length;
  sendFile('v1file', 'ده ملف فيه سطر سري جدا.');
  ok(!!(await waitReply('النسخة الجديدة')), 'على v1 الملف ردّ بطلب الموافقة الجديدة');
  await sleep(700);
  ok(calls.length === beforeFile, 'وعلى v1 مفيش أي طلب للموديل بسبب الملف (الملف ماتقراش)');

  // ===== ٤) موافقة جديدة (v2): الملف بيتقرا والتاريخ بيرجع كامل =====
  const again = await fetch(BASE + '/api/bot/consent', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ confirm: true }) });
  ok(again.status === 200, 'الموافقة الجديدة اتقبلت');
  ok((await status()).wide === true, 'بعد الموافقة الجديدة wide=true');

  events.length = 0;
  const before2 = calls.length;
  sendFile('v2file', 'ده ملف فيه سطر سري جدا.');
  const fileReply2 = await waitReply('رد تجريبي');
  ok(!!fileReply2, 'بعد الموافقة الجديدة الملف اترد عليه');
  ok(calls.length === before2 + 1, 'طلب واحد للموديل للملف');
  ok(String(calls[calls.length - 1].question || '').includes('سطر سري جدا'), 'نص الملف وصل للموديل بعد الموافقة الجديدة');

  events.length = 0;
  say('سؤال بعد الموافقة الجديدة');
  await waitReply('رد تجريبي');
  ok(histOf(calls[calls.length - 1]).includes('قديم#1#'), 'وبعد الموافقة الجديدة التاريخ القديم رجع يتبعت كامل');

  // ===== ٥) نص الموافقة في الواجهة بيوصف نفس اللي الكود بيعمله =====
  const app = await (await fetch(BASE + '/app.js')).text();
  const m = app.match(/const BOT_CONSENT_LINE = '([^']+)'/);
  ok(!!m, 'سطر الموافقة موجود في الواجهة');
  const line = m ? m[1] : '';
  // السطر والصفحات لازم يقولوا: خدمة ZYNEX + جزء من المحادثة (مش رسالة واحدة) + الملفات،
  // وإن رسايل تانية/خاصة مابتنعتش. الصياغة نفسها ممكن تتغير، المعنى لأ.
  ok(/ZYNEX/.test(line) && /محادثت/.test(line) && /ملف/.test(line), 'سطر الموافقة بيقول خدمة ZYNEX والمحادثة والملفات: ' + line);
  ok(/consented && state\.wide/.test(app), 'الواجهة بتعرض سطر الموافقة تاني للعضو اللي على النسخة القديمة');
  const help = await (await fetch(BASE + '/help.html')).text();
  ok(/ZYNEX/.test(help) && /محادث/.test(help) && /ملف/.test(help) && !/مفيش محادثات تانية ولا ملفات/.test(help), 'صفحة المساعدة بتوصف المحادثة والملفات');
  const privacy = await (await fetch(BASE + '/privacy.html')).text();
  ok(/ZYNEX/.test(privacy) && /محادث/.test(privacy) && /ملف/.test(privacy), 'صفحة الخصوصية بتوصف المحادثة والملفات');
} catch (e) {
  console.log('FAIL ' + (e && e.message));
  failures++;
} finally {
  try { if (ws) ws.close(); } catch (e) { /* ignore */ }
  try { if (server) server.kill(); } catch (e) { /* ignore */ }
  try { helper.close(); } catch (e) { /* ignore */ }
}
console.log(failures ? failures + ' FAILED' : 'ALL CONSENT SCOPE CHECKS PASSED');
if (failures) process.exit(1);
