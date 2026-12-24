// Real APK round trip through the chat file path, both directions, against the production storage accounts.
// Measures upload and download wall time, part count, bytes, and proves the bytes come back identical.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-apk-'));
const PASS = 'test1234pass';
const PORT = 49300 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const PART = 8 * 1024 * 1024 - 64;   // نفس رقم العميل: IV ١٢ + تاج ١٦ جوه سقف ٨ ميجا
const APK = '/downloads/wasla-real.apk';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sha = b => createHash('sha256').update(b).digest('hex');

function startServer() {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
      CLOUDINARY_ACCOUNTS: readFileSync('/tmp/cld.env', 'utf8').trim(),
      NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost',
    };
    const srv = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    srv.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(srv); });
    srv.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 20000).unref();
  });
}
async function call(method, path, body, cookie) {
  const headers = { connection: 'close' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch (e) {}
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}
function openWs(cookie) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: cookie } });
    const events = []; const waiters = [];
    ws.on('message', raw => { const ev = JSON.parse(raw.toString()); events.push(ev); for (const w of waiters.slice()) if (w.test(ev)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(ev); } });
    ws.on('open', () => resolve({ events, send: o => ws.send(JSON.stringify(o)), next: (test, ms = 60000) => new Promise((res, rej) => { const f = events.find(test); if (f) return res(f); const t = setTimeout(() => rej(new Error('timeout')), ms); waiters.push({ test, resolve: v => { clearTimeout(t); res(v); } }); }) }));
    ws.on('error', reject);
  });
}
function encryptParts(bytes, key) {
  const out = [];
  for (let off = 0; off < bytes.length; off += PART) {
    const slice = bytes.subarray(off, Math.min(bytes.length, off + PART));
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    out.push(Buffer.concat([iv, c.update(slice), c.final(), c.getAuthTag()]));
  }
  return out;
}
function decryptParts(parts, key) {
  const out = [];
  for (const p of parts) {
    const d = createDecipheriv('aes-256-gcm', key, p.subarray(0, 12));
    d.setAuthTag(p.subarray(p.length - 16));
    out.push(Buffer.concat([d.update(p.subarray(12, p.length - 16)), d.final()]));
  }
  return Buffer.concat(out);
}
async function uploadPart(cookie, buf) {
  const r = await fetch(BASE + '/api/file/part', { method: 'POST', headers: { connection: 'close', Cookie: cookie, 'Content-Type': 'application/octet-stream' }, body: buf });
  let d = null; try { d = await r.json(); } catch (e) {}
  return { status: r.status, data: d };
}

const srv = await startServer();
try {
  const a = await call('POST', '/api/signup', { username: 'sheet_a', email: 'sheet_a@test.local', name: 'أحمد', password: PASS });
  const b = await call('POST', '/api/signup', { username: 'sheet_b', email: 'sheet_b@test.local', name: 'باسم', password: PASS });
  completeTestGreetings(DATA_DIR);
  await call('POST', '/api/contacts', { username: 'sheet_b' }, a.cookie);
  await call('POST', '/api/contacts', { username: 'sheet_a' }, b.cookie);
  const A = await openWs(a.cookie); const B = await openWs(b.cookie);
  await A.next(e => e.type === 'hello'); await B.next(e => e.type === 'hello');

  const bytes = readFileSync(APK);
  const srcHash = sha(bytes);
  console.log('APK bytes ' + bytes.length + ' sha256 ' + srcHash.slice(0, 16) + '…');

  for (const [from, to, ws, recvWs, tag] of [[a, b, A, B, 'sheet_a -> sheet_b'], [b, a, B, A, 'sheet_b -> sheet_a']]) {
    const key = randomBytes(32);
    const parts = encryptParts(bytes, key);
    const urls = [];
    const tUp = Date.now();
    for (const p of parts) {
      const up = await uploadPart(from.cookie, p);
      if (up.status !== 201) { ok(false, tag + ': part upload ' + up.status + ' ' + JSON.stringify(up.data)); break; }
      urls.push(up.data.url);
    }
    const upMs = Date.now() - tUp;
    if (urls.length !== parts.length) continue;
    ok(true, tag + ': ' + parts.length + ' parts uploaded in ' + (upMs / 1000).toFixed(1) + 's (' + Math.round(bytes.length / 1024 / (upMs / 1000)) + ' KB/s)');
    const cid = 'apk-' + Math.random().toString(16).slice(2, 8);
    const payload = Buffer.from(JSON.stringify({ t: '', f: { k: key.toString('base64'), m: 'application/vnd.android.package-archive', n: 'wikipedia.apk', s: bytes.length, parts: urls } }), 'utf8').toString('base64');
    ws.send({ type: 'message', to: (from === a ? 'sheet_b' : 'sheet_a'), text: payload, cid, enc: 1, kind: 'file' });
    const ack = await ws.next(e => e.type === 'ack' && e.cid === cid);
    const got = await recvWs.next(e => e.type === 'message' && e.msg.kind === 'file' && e.msg.cid === cid);
    ok(ack.msg.kind === 'file' && got.msg.id === ack.msg.id, tag + ': one file message delivered to the recipient');
    const tDown = Date.now();
    const back = [];
    for (const u of JSON.parse(Buffer.from(got.msg.text, 'base64').toString('utf8')).f.parts) {
      const r = await fetch(u);
      back.push(Buffer.from(await r.arrayBuffer()));
    }
    const plain = decryptParts(back, key);
    const downMs = Date.now() - tDown;
    ok(sha(plain) === srcHash, tag + ': download decrypts to the exact original APK (sha256 identical)');
    ok(plain.length === bytes.length, tag + ': bytes match (' + plain.length + ')');
    console.log(tag + ': download+decrypt ' + (downMs / 1000).toFixed(1) + 's (' + Math.round(bytes.length / 1024 / (downMs / 1000)) + ' KB/s)');
  }
} catch (e) {
  console.log('FAIL unexpected: ' + (e && e.message));
  failures++;
} finally { srv.kill(); }
if (failures) { console.log('apk round trip: ' + failures + ' failed'); process.exit(1); }
console.log('apk round trip: all passed');
