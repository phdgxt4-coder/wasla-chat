// مكالمة لحد فاتح وصلة من المتصفح بس والتاب مقفول: لازم يوصله إشعار «بيتصل بيك» (اسم المتصل بس)،
// ولو المكالمة خلصت من غير رد الإشعار يتبدل بنفس الـtag لـ«مكالمة فائتة». الإشعار بيفتح شيت الرنين (?ring=).
// web-push نفسها متبدلة بـtest/fixtures/webpush-stub.cjs فمفيش أي إرسال حقيقي بره.
process.env.NO_PROXY = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 47100 + Math.floor(Math.random() * 800);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-callweb-'));
const LOG = join(DATA_DIR, 'webpush.log');
const PASS = 'callweb1234';
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pushes = () => existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off', WEBPUSH_LOG: LOG, VC_RING_MS: '1500',
      FIREBASE_SA_JSON: '', GOOGLE_APPLICATION_CREDENTIALS: '' };
    server = spawn(process.execPath, ['--require', join(ROOT, 'test/fixtures/webpush-stub.cjs'), join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code + out.slice(-400))); });
    setTimeout(() => reject(new Error('server did not start')), 15000).unref();
  });
}
async function signup(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, email: String(name) + '@test.local', name, password: PASS }) });
  if (r.status !== 201) throw new Error('signup ' + r.status);
  completeTestGreetings(DATA_DIR);
  return (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
}
const post = (cookie, path, body) => fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
function open(cookie) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: cookie } });
  const box = { ws, msgs: [] };
  ws.on('message', m => { try { box.msgs.push(JSON.parse(String(m))); } catch (e) {} });
  box.ready = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  box.send = o => ws.send(JSON.stringify(o));
  box.wait = async (type, ms) => { const end = Date.now() + (ms || 4000); while (Date.now() < end) { const m = box.msgs.find(x => x.type === type); if (m) return m; await sleep(50); } return null; };
  return box;
}

try {
  await startServer();
  const a = 'wa' + Math.random().toString(36).slice(2, 6), b = 'wb' + Math.random().toString(36).slice(2, 6), c = 'wc' + Math.random().toString(36).slice(2, 6);
  const ca = await signup(a), cb = await signup(b), cc = await signup(c);
  for (const [ck, u] of [[ca, b], [cb, a], [ca, c]]) await post(ck, '/api/contacts', { username: u });
  const sub = { endpoint: 'https://push.example.invalid/sub/' + b + 'x'.repeat(20), keys: { p256dh: 'p'.repeat(60), auth: 'a'.repeat(16) } };
  const s = await post(cb, '/api/push/subscribe', { subscription: sub });
  ok(s.status === 200, 'اشتراك Web Push للمستلم: ' + s.status);

  // ١) ب مالوش سوكت: المكالمة بترن بإشعار بدل «مش متصل»
  const A = open(ca); await A.ready; await sleep(150);
  A.send({ type: 'call_invite', to: b, kind: 'audio' });
  const ring = await A.wait('call_ringing', 3000);
  const err = A.msgs.find(m => m.type === 'call_error');
  ok(!!ring && !err, 'المتصل شايف «بيرن» مش «مش متصل»: ' + JSON.stringify(ring || err));
  await sleep(300);
  let p = pushes();
  const inv = p.find(x => x.payload && x.payload.call);
  ok(!!inv, 'إشعار «بيتصل بيك» اتبعت');
  if (inv) {
    ok(inv.endpoint === sub.endpoint, 'رايح لاشتراك ب بس');
    ok(inv.payload.body === 'بيتصل بيك… مكالمة صوتية', 'النص: ' + inv.payload.body);
    ok(inv.payload.tag === 'call:' + ring.callId, 'tag للمكالمة: ' + inv.payload.tag);
    ok(inv.payload.url.includes('ring=' + encodeURIComponent(ring.callId)) && inv.payload.url.includes('u=' + a) && inv.payload.url.includes('video=0'), 'اللينك بيفتح شيت الرنين: ' + inv.payload.url);
    ok(!/call=/.test(inv.payload.url), 'اللينك مش بيقبل المكالمة أوتوماتيك');
    ok(inv.ttl <= 45, 'عمر الإشعار قصير: ' + inv.ttl);
  }
  // ٢) مفيش رد: الإشعار بيتبدل بـ«مكالمة فائتة» بنفس الـtag، والمتصل بياخد call_missed
  const missed = await A.wait('call_missed', 4000);
  ok(!!missed, 'المتصل خد call_missed بعد المهلة');
  await sleep(300);
  p = pushes();
  const mi = p.find(x => x.payload && x.payload.body === 'مكالمة فائتة');
  ok(!!mi && mi.payload.tag === 'call:' + (ring && ring.callId), 'إشعار «مكالمة فائتة» بنفس الـtag: ' + JSON.stringify(mi && mi.payload));
  ok(!!mi && !mi.payload.call && !/ring=/.test(mi.payload.url), 'الفائتة بتفتح المحادثة مش الرنين');

  // ٣) المتصل لغى: برضه «مكالمة فائتة»
  A.msgs.length = 0;
  A.send({ type: 'call_invite', to: b, kind: 'video' });
  const r2 = await A.wait('call_ringing', 3000);
  await sleep(200);
  A.send({ type: 'call_cancel', callId: r2 && r2.callId });
  await sleep(500);
  p = pushes();
  ok(p.some(x => x.payload.tag === 'call:' + (r2 && r2.callId) && x.payload.body === 'بيتصل بيك… مكالمة فيديو'), 'مكالمة الفيديو اتقال إنها فيديو');
  ok(p.some(x => x.payload.tag === 'call:' + (r2 && r2.callId) && x.payload.body === 'مكالمة فائتة'), 'اللغي بيبدّل الإشعار لفائتة');

  // ٤) ب فتح من الإشعار: السوكت الجديد بيقدر يقبل بنفس callId
  A.msgs.length = 0;
  A.send({ type: 'call_invite', to: b, kind: 'audio' });
  const r3 = await A.wait('call_ringing', 3000);
  const B = open(cb); await B.ready; await sleep(200);
  B.send({ type: 'call_accept', callId: r3 && r3.callId });
  const act = await A.wait('call_active', 3000);
  ok(!!act, 'ب قبل من تاب اتفتح من الإشعار والمكالمة بقت شغالة');
  await sleep(300);
  ok(!pushes().some(x => x.payload.tag === 'call:' + (r3 && r3.callId) && x.payload.body === 'مكالمة فائتة'), 'المكالمة اللي اتردّ عليها مفيهاش «فائتة»');
  A.send({ type: 'call_hangup', callId: r3 && r3.callId });
  B.ws.close();

  // ٥) حد مالوش اشتراك ولا سوكت: لسه «مش متصل»، ومفيش إشعار لحد غلط
  await sleep(300);
  A.msgs.length = 0;
  const n0 = pushes().length;
  A.send({ type: 'call_invite', to: c, kind: 'audio' });
  const e2 = await A.wait('call_error', 3000);
  ok(!!e2 && e2.code === 'offline', 'من غير اشتراك: offline ' + JSON.stringify(e2));
  ok(pushes().length === n0, 'مفيش إشعار اتبعت');
  A.ws.close();
} catch (e) { console.error(e); failures++; }
finally { if (server) server.kill('SIGTERM'); }
if (failures) { console.error('call-webpush: ' + failures + ' failed'); process.exit(1); }
console.log('call-webpush: ok');
process.exit(0);
