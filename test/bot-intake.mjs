// ملف وصورة للمساعد: السيرفر بيفك تشفير أجزاء الملف، بيقراها، وبيبعت للموديل نص أو صورة.
// الراوتر هنا مزيّف وبيسجّل الشكل اللي وصله بالظبط، عشان نتأكد من العقد.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import sharp from 'sharp';
import { completeTestGreetings, verifyTestEmails } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-intake-'));
const PORT = 48300 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'intake1234pass';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

// مخزن الأجزاء المحلي (مكان كلاوديناري في الاختبار) + الراوتر المزيّف.
const parts = new Map();
const calls = [];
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
      calls.push({ body: parsed, bytes: body.length });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ answer: 'شفت الملف، ده ردي.' }));
    });
    return;
  }
  res.statusCode = 404; res.end('no');
});
await new Promise((r) => helper.listen(0, '127.0.0.1', r));
const HELPER = `127.0.0.1:${helper.address().port}`;
const ZURL = `http://${HELPER}/api/answer`;

let server = null;
let ws = null;
const events = [];

function encryptPart(bytes, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(bytes), c.final()]);
  return Buffer.concat([iv, ct, c.getAuthTag()]);
}

async function sendFile(cookie, kindPayload) {
  ws.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: JSON.stringify({ t: '', f: kindPayload }), enc: 0, kind: 'file', cid: 'f' + Math.random().toString(36).slice(2, 8) }));
}

try {
  await new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR,
      UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '1', BOT_ANSWERS_ENABLED: '1',
      ZYNEX_ANSWER_URL: ZURL, BOT_DAILY_CAP: '40', BOT_INTAKE_HOSTS: '127.0.0.1',
      GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
    };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start: ' + out.slice(-300))), 45000).unref();
  });

  const u = 'in' + Math.random().toString(36).slice(2, 6);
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

  const reply = async () => {
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
      const hit = events.find((m) => m && m.type === 'message' && m.msg && m.msg.from === 'wasla_bot' && String(m.msg.text || '').trim());
      if (hit) return hit.msg.text;
      await sleep(150);
    }
    return null;
  };

  // 1) صورة كبيرة (١٦٠٠ عرض): لازم تتقصّر لـ٧٦٨ وتوصل كـ data URL
  const key = crypto.randomBytes(32);
  const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 20, g: 120, b: 200 } } }).png().toBuffer();
  const enc = encryptPart(png, key);
  parts.set('img1', enc);
  const imgUrl = `http://${HELPER}/part/img1`;
  await sendFile(cookie, { k: key.toString('base64'), m: 'image/png', n: 'shot.png', s: png.length, parts: [imgUrl] });
  let text = await reply();
  ok(!!text, 'المساعد رد على الصورة (' + String(text || '').slice(0, 30) + ')');
  const imgCall = calls[calls.length - 1];
  ok(!!imgCall && Array.isArray(imgCall.body.images) && imgCall.body.images.length === 1, 'الصورة وصلت في مصفوفة images');
  ok(!!imgCall && /^data:image\/jpeg;base64,/.test(String(imgCall.body.images[0])), 'الصورة data URL جاهزة (مش لينك)');
  const imgBuf = Buffer.from(String(imgCall.body.images[0]).split(',')[1], 'base64');
  const meta = await sharp(imgBuf).metadata();
  ok(meta.width <= 768 && meta.height <= 768, 'الصورة اتصغّرت لـ' + meta.width + '×' + meta.height);
  ok(imgCall.body.store === false && imgCall.body.persona === 'max' && imgCall.body.voice === 'helper', 'الحقول الثابتة زي العقد');
  ok(imgCall.body.context === 'Wasla: تطبيق محادثة للمجموعات', 'السياق زي العقد');
  ok(typeof imgCall.body.conv === 'string' && imgCall.body.conv.length > 0, 'conv ثابت موجود');
  ok(imgCall.bytes < 4.4 * 1024 * 1024, 'حجم الطلب ' + Math.round(imgCall.bytes / 1024) + ' كيلو (تحت ٤.٤ ميجا)');

  // 2) ملف نصي: النص بيتبعت في question من غير صور
  events.length = 0;
  const key2 = crypto.randomBytes(32);
  const txt = Buffer.from('ده ملف تجريبي فيه سطرين.\nالسطر التاني فيه كلمة سرية جدا.', 'utf8');
  parts.set('txt1', encryptPart(txt, key2));
  await sendFile(cookie, { k: key2.toString('base64'), m: 'text/plain', n: 'notes.txt', s: txt.length, parts: [`http://${HELPER}/part/txt1`] });
  text = await reply();
  ok(!!text, 'رد على الملف النصي');
  const txtCall = calls[calls.length - 1];
  ok(!txtCall.body.images, 'الملف النصي مافيهوش صور');
  ok(String(txtCall.body.question).includes('السطر التاني فيه كلمة سرية'), 'نص الملف وصل للموديل');
  ok(String(txtCall.body.question).includes('notes.txt'), 'اسم الملف في الطلب');

  // 3) APK: مابيروحش للموديل خالص
  events.length = 0;
  const before = calls.length;
  const key3 = crypto.randomBytes(32);
  const apk = Buffer.from('PK\u0003\u0004fake-apk-bytes');
  parts.set('apk1', encryptPart(apk, key3));
  await sendFile(cookie, { k: key3.toString('base64'), m: 'application/vnd.android.package-archive', n: 'app.apk', s: apk.length, parts: [`http://${HELPER}/part/apk1`] });
  text = await reply();
  ok(/ليو/.test(String(text || '')), 'الـAPK بيروح لخط إنتاج ليو (' + String(text || '').slice(0, 30) + ')');
  ok(calls.length === before, 'الـAPK ماتبعتش للموديل');

  // 4) لينك مش من مضيف التخزين بتاعنا: مرفوض (SSRF)
  events.length = 0;
  await sendFile(cookie, { k: crypto.randomBytes(32).toString('base64'), m: 'text/plain', n: 'x.txt', s: 10, parts: ['https://example.com/secret'] });
  text = await reply();
  ok(/مش قادر أقراه/.test(String(text || '')), 'لينك من برّه مرفوض');

  // 5) الذاكرة: الراوتر بياخد اللي فات من المحادثة
  const histCall = calls.find((c) => Array.isArray(c.body.history) && c.body.history.length > 0);
  ok(!!histCall, 'history بتتبعت مع الطلب (' + (histCall ? histCall.body.history.length : 0) + ' دور)');
} catch (e) {
  console.log('FAIL ' + (e && e.message));
  failures++;
} finally {
  if (ws) { try { ws.close(); } catch (e) { /* ignore */ } }
  if (server) server.kill('SIGKILL');
  helper.close();
}
console.log(failures ? `\n${failures} فشل` : '\nكل اختبارات الملفات والصورة عدّت');
process.exit(failures ? 1 : 0);
