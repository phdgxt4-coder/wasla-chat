// توصيل «الضوء الأحمر» بالسيرفر الحقيقي: حسابين على نفس سوكيت التطبيق.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-rlg-'));
const PASS = 'test1234pass';
const PORT = 51400 + Math.floor(Math.random() * 300);
const BASE = 'http://127.0.0.1:' + PORT;
let server = null, fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('rlg wiring: timed out'); process.exit(1); }, 110000);
timer.unref();

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('server did not start')), 15000).unref();
  });
}
async function signup(u) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, name: u, password: PASS, email: u + '@test.local' }) });
  assert.equal(r.status, 201, 'account ' + u);
  completeTestGreetings(DATA_DIR);
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return m[0];
}
function client(cookie) {
  const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/ws', { headers: { Cookie: cookie } });
  const msgs = [];
  ws.on('message', d => { try { msgs.push(JSON.parse(String(d))); } catch (e) { /* ignore */ } });
  const ready = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = o => ws.send(JSON.stringify(o));
  const wait = async (fn, ms) => {
    const end = Date.now() + (ms || 8000);
    while (Date.now() < end) {
      const hit = msgs.find(fn);
      if (hit) return hit;
      await sleep(60);
    }
    return null;
  };
  return { ws, msgs, ready, send, wait };
}

(async () => {
  try {
    await startServer();
    const A = client(await signup('rlgw_a'));
    const B = client(await signup('rlgw_b'));
    await A.ready; await B.ready;
    await sleep(400);
    A.send({ type: 'rlg:create' });
    const roomA = await A.wait(m => m.type === 'rlg:room');
    ok(!!roomA && /^[A-Z0-9]{4}$/.test(roomA.code), 'a room opens with a four character code: ' + (roomA && roomA.code));
    const code = roomA.code;
    B.send({ type: 'rlg:join', code });
    ok(!!(await B.wait(m => m.type === 'rlg:room' && m.code === code)), 'the second account joins by code');
    ok(!!(await A.wait(m => m.type === 'rlg:room' && (m.players || []).length === 2, 6000)), 'the host sees both seats');
    A.send({ type: 'rlg:ready', ready: true });
    B.send({ type: 'rlg:ready', ready: true });
    await sleep(400);
    A.send({ type: 'rlg:start' });
    const beginA = await A.wait(m => m.type === 'rlg:begin', 8000);
    const beginB = await B.wait(m => m.type === 'rlg:begin', 8000);
    ok(!!beginA && !!beginB, 'both players get the start signal');
    if (!beginA || !beginB) console.log('DIAG A ' + JSON.stringify(A.msgs.map(m => m.type + (m.code ? ':' + m.code : '')).slice(0, 14)));
    if (!beginA || !beginB) console.log('DIAG B ' + JSON.stringify(B.msgs.map(m => m.type + (m.code ? ':' + m.code : '')).slice(0, 14)));
    ok(beginA && beginB && beginA.startAt === beginB.startAt, 'both players get the same start time from the server');
    const lightA = await A.wait(m => m.type === 'rlg:light', 10000);
    const lightB = await B.wait(m => m.type === 'rlg:light', 10000);
    ok(!!lightA && !!lightB, 'the server sends the light state');
    ok(lightA && lightB && lightA.state === lightB.state && lightA.tok === lightB.tok, 'both players see the same light and token');
    A.send({ type: 'rlg:in', id: 1, seq: 1, tok: lightA.tok, run: 1, lane: 1, ts: Date.now() });
    ok(!!(await A.wait(m => m.type === 'rlg:tick', 8000)), 'the server sends position snapshots');
    A.send({ type: 'rlg:in', id: 2, seq: 1, tok: lightA.tok, run: 1, lane: 1, ts: Date.now() });
    ok(!!(await A.wait(m => m.type === 'rlg:reject' && m.code === 'bad_seq', 4000)), 'an out of order input frame is refused');
    A.send({ type: 'rlg:in', id: 3, seq: 2, tok: 999999, run: 1, lane: 1, ts: Date.now() });
    ok(!!(await A.wait(m => m.type === 'rlg:reject' && m.code === 'stale_tok', 4000)), 'an input frame with the wrong red token is refused');
    B.ws.close();
    ok(!!(await A.wait(m => m.type === 'rlg:room' && (m.players || []).length === 1, 8000)), 'closing a socket removes that player from the room');
    A.ws.close();
  } catch (e) {
    fails++;
    console.error('rlg wiring error: ' + (e && e.message));
  } finally {
    try { if (server) server.kill(); } catch (e) { /* ignore */ }
    console.log(fails ? ('FAILURES: ' + fails) : 'red-light-rlg-wiring: ok');
    process.exit(fails ? 1 : 0);
  }
})();
