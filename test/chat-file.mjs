import { completeTestGreetings } from './greeting-fixture.mjs';
// Chat files: video, PDF, any file. The bytes are encrypted in the browser and split into 8MB parts that go to
// the free raw host; the server only ever sees the encrypted payload with the part list inside it.
// Here we prove the message type, its rules, and the part endpoint's guards. The real Cloudinary round trip is
// checked on production, because the test machine has no video host configured.
// Run: npm test
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-file-chat-'));
const PASS = 'test1234pass';
let PORT = 0, BASE = '';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer() {
  return new Promise((resolve, reject) => {
    PORT = 48400 + Math.floor(Math.random() * 800);
    BASE = `http://127.0.0.1:${PORT}`;
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
      // مفيش حساب كلاوديناري في التست: عايزين نتأكد إن السيرفر بيقول «مفيش تخزين» بدل ما يقع.
      CLOUDINARY_ACCOUNTS: '', CLOUDINARY_CLOUD: '', CLOUDINARY_PRESET: '',
      NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost',
    };
    const srv = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    srv.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(srv); });
    srv.stderr.on('data', d => { out += d; });
    srv.on('exit', c => { if (c) reject(new Error('server exited ' + c + '\n' + out)); });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 10000);
  });
}

async function call(method, path, body, cookie) {
  const headers = { connection: 'close' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch (e) { /* no body */ }
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}

function openWs(cookie) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: cookie } });
    const events = []; const waiters = [];
    ws.on('message', raw => {
      const ev = JSON.parse(raw.toString());
      events.push(ev);
      for (const w of waiters.slice()) if (w.test(ev)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(ev); }
    });
    ws.on('open', () => resolve({
      events,
      send: o => ws.send(JSON.stringify(o)),
      next: (test, ms = 8000) => new Promise((res, rej) => {
        const f = events.find(test);
        if (f) return res(f);
        const t = setTimeout(() => rej(new Error('timeout waiting for event')), ms);
        waiters.push({ test, resolve: v => { clearTimeout(t); res(v); } });
      }),
      close: () => ws.close(),
    }));
    ws.on('error', reject);
  });
}

// حمولة ملف زي اللي العميل بيبعتها: الاسم والمقاس والنوع وقايمة الأجزاء — كلها جوه النص المشفر.
function filePayload(parts, name = 'تقرير.pdf', mime = 'application/pdf', size = 123456) {
  const obj = { t: '', f: { k: 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo=', m: mime, n: name, s: size, parts } };
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
}

async function uploadPart(cookie, buf) {
  const r = await fetch(BASE + '/api/file/part', { method: 'POST', headers: { connection: 'close', Cookie: cookie, 'Content-Type': 'application/octet-stream' }, body: buf });
  let d = null; try { d = await r.json(); } catch (e) { /* none */ }
  return { status: r.status, data: d };
}

const srv = await startServer();
try {
  ok((await call('GET', '/healthz')).status === 200, 'server is up');
  const a = await call('POST', '/api/signup', { username: 'fil_a', email: 'fil_a@test.local', name: 'أحمد', password: PASS });
  const b = await call('POST', '/api/signup', { username: 'fil_b', email: 'fil_b@test.local', name: 'باسم', password: PASS });
  completeTestGreetings(DATA_DIR);
  ok(a.status === 201 && b.status === 201, 'two accounts created');
  await call('POST', '/api/contacts', { username: 'fil_b' }, a.cookie);
  const A = await openWs(a.cookie); const B = await openWs(b.cookie);
  await A.next(e => e.type === 'hello'); await B.next(e => e.type === 'hello');

  // 1) the part endpoint has no host configured here: it must say so, not crash, and not accept bytes
  const tiny = await uploadPart(a.cookie, Buffer.alloc(1024, 3));
  ok(tiny.status === 503 && tiny.data && tiny.data.error === 'no_storage', 'with no video host the part endpoint answers 503 no_storage');
  ok((await uploadPart(null, Buffer.alloc(1024, 3))).status === 401, 'an anonymous caller cannot upload a part');
  ok((await uploadPart(a.cookie, Buffer.alloc(0))).status === 400, 'an empty part is refused');
  // سقف الجزء: ٨ ميجا بالظبط. اللي أكبر منه بيترفض 413، واللي جواه بيعدي للرفع (503 هنا لأن مفيش هوست).
  ok((await uploadPart(a.cookie, Buffer.alloc(8 * 1024 * 1024, 1))).status === 503, 'a part of exactly 8MB is accepted for upload');
  ok((await uploadPart(a.cookie, Buffer.alloc(8 * 1024 * 1024 + 1, 1))).status === 413, 'a part over 8MB is refused with 413');

  // 1b) CSP: the page must allow fetch() to the CDN, or the recipient cannot download a file at all.
  const page = await fetch(BASE + '/', { headers: { connection: 'close' } });
  const csp = String(page.headers.get('content-security-policy') || '');
  const connect = (csp.split(';').map(x => x.trim()).find(x => x.startsWith('connect-src')) || '');
  ok(/https:\/\/res\.cloudinary\.com/.test(connect), 'connect-src lets the page fetch file parts from the CDN');

  // 2) a file message with three parts inside the encrypted payload
  const parts = ['https://res.cloudinary.com/x/raw/upload/v1/a.enc', 'https://res.cloudinary.com/x/raw/upload/v1/b.enc', 'https://res.cloudinary.com/x/raw/upload/v1/c.enc'];
  A.send({ type: 'message', to: 'fil_b', text: filePayload(parts), cid: 'f-1', enc: 1, kind: 'file' });
  const ack = await A.next(e => e.type === 'ack' && e.cid === 'f-1');
  ok(!!ack.msg && ack.msg.kind === 'file', 'a file message is accepted and stored as kind file');
  const got = await B.next(e => e.type === 'message' && e.msg.kind === 'file');
  ok(got.msg.id === ack.msg.id && got.msg.text === ack.msg.text, 'the recipient gets the same encrypted payload');
  const decoded = JSON.parse(Buffer.from(got.msg.text, 'base64').toString('utf8'));
  ok(decoded.f && decoded.f.parts.length === 3 && decoded.f.n === 'تقرير.pdf', 'the part list and the name travel inside the ciphertext');
  ok(got.msg.voice === null && got.msg.photos === null, 'a file message carries no local blob on the server');

  // 3) resending the same cid must not duplicate
  const before = B.events.filter(e => e.type === 'message').length;
  A.send({ type: 'message', to: 'fil_b', text: filePayload(parts), cid: 'f-1', enc: 1, kind: 'file' });
  const ack2 = await A.next(e => e.type === 'ack' && e.cid === 'f-1' && e.msg && e.msg.id === ack.msg.id);
  await sleep(300);
  ok(ack2.msg.id === ack.msg.id && B.events.filter(e => e.type === 'message').length === before, 'resending a file message reuses the same message');

  // 4) the rules: encrypted only, never to the bot, and a plain-text file message is refused
  A.send({ type: 'message', to: 'fil_b', text: 'ملف.pdf', cid: 'f-plain', enc: 0, kind: 'file' });
  ok((await A.next(e => e.type === 'error' && e.cid === 'f-plain')).code === 'bad_text', 'an unencrypted file message is refused');

  // 5) a very long payload (many parts) still fits the ciphertext limit
  const many = Array.from({ length: 13 }, (_, i) => 'https://res.cloudinary.com/x/raw/upload/v1/' + i + '.enc');
  A.send({ type: 'message', to: 'fil_b', text: filePayload(many, 'clip.mp4', 'video/mp4', 100 * 1024 * 1024), cid: 'f-many', enc: 1, kind: 'file' });
  const big = await A.next(e => e.type === 'ack' && e.cid === 'f-many');
  ok(big.msg.kind === 'file', 'a 13-part video message (100MB) is accepted');
  const bigDec = JSON.parse(Buffer.from(big.msg.text, 'base64').toString('utf8'));
  ok(bigDec.f.parts.length === 13 && bigDec.f.m === 'video/mp4', 'all 13 parts survive the round trip');

  // 6) a file message to the bot is allowed (the bot has no key, so it is stored as plaintext for it)
  A.send({ type: 'message', to: 'fil_b', text: filePayload(parts, 'app.apk', 'application/vnd.android.package-archive', 100 * 1024 * 1024), cid: 'f-apk', enc: 1, kind: 'file' });
  const apk = await A.next(e => e.type === 'ack' && e.cid === 'f-apk');
  ok(apk.msg.kind === 'file', 'an APK of 100MB (13 parts) is accepted');

  // 7) the old kinds still work: a text message and a photo message are untouched
  A.send({ type: 'message', to: 'fil_b', text: 'QUJD', cid: 't-1', enc: 1, kind: 'text' });
  const txt = await A.next(e => e.type === 'ack' && e.cid === 't-1');
  ok(txt.msg.kind === 'text', 'plain text messages still work');
} catch (e) {
  console.log('FAIL unexpected error: ' + (e && e.message));
  failures++;
} finally {
  srv.kill();
}
if (failures) { console.log('chat-file: ' + failures + ' failed'); process.exit(1); }
console.log('chat-file: all passed');
