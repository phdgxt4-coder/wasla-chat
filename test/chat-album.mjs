import { completeTestGreetings } from './greeting-fixture.mjs';
// Chat photo albums: one message with up to 150 photos, the ticket that allows it, the limits that stay on,
// and the single-photo path that must not change.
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
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-album-chat-'));
const PASS = 'test1234pass';
let PORT = 0, BASE = '';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer() {
  return new Promise((resolve, reject) => {
    PORT = 48200 + Math.floor(Math.random() * 800);
    BASE = `http://127.0.0.1:${PORT}`;
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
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

const BUF = Buffer.alloc(2048, 9);
async function upload(cookie, ticket) {
  const url = BASE + '/api/photo' + (ticket ? '?ticket=' + encodeURIComponent(ticket) : '');
  const r = await fetch(url, { method: 'POST', headers: { connection: 'close', Cookie: cookie, 'Content-Type': 'application/octet-stream' }, body: BUF });
  let d = null; try { d = await r.json(); } catch (e) { /* none */ }
  return { status: r.status, data: d };
}

const srv = await startServer();
try {
  ok((await call('GET', '/healthz')).status === 200, 'server is up');
  const a = await call('POST', '/api/signup', { username: 'alb_a', email: String('alb_a') + '@test.local', name: 'أحمد', password: PASS });
  const b = await call('POST', '/api/signup', { username: 'alb_b', email: String('alb_b') + '@test.local', name: 'باسم', password: PASS });
  completeTestGreetings(DATA_DIR);
  ok(a.status === 201 && b.status === 201, 'two accounts created');
  await call('POST', '/api/contacts', { username: 'alb_b' }, a.cookie);
  const A = await openWs(a.cookie); const B = await openWs(b.cookie);
  await A.next(e => e.type === 'hello'); await B.next(e => e.type === 'hello');

  // the single photo path must keep working exactly as before
  const one = await upload(a.cookie);
  A.send({ type: 'message', to: 'alb_b', text: 'QUJD', cid: 'sp-1', enc: 1, kind: 'photo', file: one.data.name });
  const sp = await A.next(e => e.type === 'ack' && e.cid === 'sp-1');
  ok(sp.msg.kind === 'photo' && !!sp.msg.voice && sp.msg.photos === null, 'a single photo message is unchanged');

  // an album of 6 through the ticket, with a realistic ciphertext length
  const t = await call('POST', '/api/photo/ticket', { n: 6 }, a.cookie);
  ok(t.status === 200 && !!t.data.ticket, 'a ticket is issued for an album');
  const names = [];
  for (let i = 0; i < 6; i++) { const u = await upload(a.cookie, t.data.ticket); if (u.status === 201) names.push(u.data.name); }
  ok(names.length === 6, 'all 6 album files uploaded');
  const seal = Buffer.alloc(16000, 7).toString('base64');
  A.send({ type: 'message', to: 'alb_b', text: seal, cid: 'al-1', enc: 1, kind: 'photos', files: names });
  const ack = await A.next(e => e.type === 'ack' && e.cid === 'al-1');
  ok(!!ack.msg && ack.msg.kind === 'photos' && ack.msg.photos.length === 6, 'the album is one message with 6 photos (and a long ciphertext is accepted)');
  const got = await B.next(e => e.type === 'message' && e.msg.kind === 'photos');
  ok(got.msg.id === ack.msg.id && got.msg.photos.length === 6, 'the recipient sees the same single message');
  const st = async (url, cookie) => (await fetch(BASE + url, { headers: { connection: 'close', ...(cookie ? { Cookie: cookie } : {}) } })).status;
  ok(await st(got.msg.photos[0], a.cookie) === 200 && await st(got.msg.photos[5], b.cookie) === 200, 'both sides can read album images, including the last one');
  ok(await st(got.msg.photos[0]) === 401, 'anonymous cannot read album images');

  // resending the same album must not duplicate the message
  const before = B.events.filter(e => e.type === 'message').length;
  A.send({ type: 'message', to: 'alb_b', text: seal, cid: 'al-1', enc: 1, kind: 'photos', files: names });
  const ack2 = await A.next(e => e.type === 'ack' && e.cid === 'al-1' && e.msg && e.msg.id === ack.msg.id);
  await sleep(400);
  ok(ack2.msg.id === ack.msg.id && B.events.filter(e => e.type === 'message').length === before, 'resending the album reuses the same message');

  // the limits stay on
  ok((await call('POST', '/api/photo/ticket', { n: 151 }, a.cookie)).status === 400, 'a 151-file ticket is refused');
  ok((await call('POST', '/api/photo/ticket', { n: 1 }, a.cookie)).status === 400, 'a 1-file ticket is refused');
  const t2 = await call('POST', '/api/photo/ticket', { n: 5 }, a.cookie);
  ok(t2.status === 200, 'a second album in the hour is allowed');
  const t3 = await call('POST', '/api/photo/ticket', { n: 5 }, a.cookie);
  ok(t3.status === 429, 'a third album in the hour is refused');
  const other = await upload(b.cookie);
  const t4 = await call('POST', '/api/photo/ticket', { n: 2 }, b.cookie);
  A.send({ type: 'message', to: 'alb_b', text: 'QUJD', cid: 'al-steal', enc: 1, kind: 'photos', files: [names[0], other.data.name] });
  const steal = await A.next(e => e.type === 'error' && e.cid === 'al-steal');
  ok(steal.code === 'bad_voice', "another user's file cannot be pulled into an album");
  A.close(); B.close();
} finally {
  srv.kill('SIGTERM');
  console.log(failures ? `chat-album: ${failures} failed` : 'chat-album: ok');
  process.exit(failures ? 1 : 0);
}
