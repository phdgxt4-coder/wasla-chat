// مكالمة من جوه الشات على السوكيت: رنين، قبول، إشارات، مشغول، رفض، خروج، ومهلة.
// بيشتغل على سيرفر مؤقت بقاعدة بيانات لوحدها. Run: node test/call-server.mjs
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 47000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-call-server-'));
const PASS = 'call1234pass';
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off', VC_RING_MS: '1500' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', on);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code)); });
    setTimeout(() => reject(new Error('server did not start')), 15000).unref();
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    const child = server; server = null;
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) {} }, 3000).unref();
  });
}
async function signup(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, email: String(name) + '@test.local', name, password: PASS }) });
  assert.equal(r.status, 201, 'account ' + name);
  completeTestGreetings(DATA_DIR);
  return (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
}
function open(cookie) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: cookie } });
  const box = { ws, msgs: [] };
  ws.on('message', m => { try { box.msgs.push(JSON.parse(String(m))); } catch (e) {} });
  box.ready = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  box.send = o => ws.send(JSON.stringify(o));
  box.wait = async (type, ms) => {
    const end = Date.now() + (ms || 4000);
    while (Date.now() < end) {
      const m = box.msgs.find(x => x.type === type);
      if (m) return m;
      await sleep(50);
    }
    return null;
  };
  box.clear = () => { box.msgs.length = 0; };
  return box;
}

async function run() {
  await startServer();
  const a = 'calla' + Math.random().toString(36).slice(2, 6);
  const b = 'callb' + Math.random().toString(36).slice(2, 6);
  const c = 'callc' + Math.random().toString(36).slice(2, 6);
  const ca = await signup(a), cb = await signup(b), cc = await signup(c);
  const A = open(ca), B = open(cb), C = open(cc);
  await Promise.all([A.ready, B.ready, C.ready]);
  await sleep(300);

  // ١) رنين
  A.send({ type: 'call_invite', to: b });
  const ring = await A.wait('call_ringing');
  ok(!!ring && !!ring.callId, 'المتكلم استلم call_ringing');
  const incoming = await B.wait('call_incoming');
  ok(!!incoming && incoming.username === a, 'الطرف التاني استلم call_incoming باسم اللي بيتصل');

  // ٢) مشغول: حد تالت بيتصل بواحد بيرن
  C.send({ type: 'call_invite', to: b });
  const busy = await C.wait('call_error');
  ok(!!busy && busy.code === 'busy', 'اللي بيرن عليه حد بيقول مشغول: ' + (busy && busy.code));

  // ٣) قبول: الاتنين ياخدوا vc_start + call_active
  B.send({ type: 'call_accept', callId: incoming.callId });
  const aActive = await A.wait('call_active');
  const bActive = await B.wait('call_active');
  ok(!!aActive && /^[A-Z0-9]{5}$/.test(aActive.code), 'المكالمة بقت شغالة بكود غرفة: ' + (aActive && aActive.code));
  ok(!!bActive, 'اللي رد وصله إن المكالمة بقت شغالة');
  // الصفحة الأولى اللي بتفتح بتستنى التانية، وأول ما التانية تدخل الاتنين يبدأوا
  A.send({ type: 'call_join', callId: aActive.callId });
  const aWait = await A.wait('call_wait');
  ok(!!aWait, 'أول صفحة استنت التانية قبل ما الاتصال يبدأ');
  B.send({ type: 'call_join', callId: aActive.callId });
  const aStart = await A.wait('vc_start');
  const bStart = await B.wait('vc_start');
  ok(!!aStart && aStart.initiator === true, 'المتكلم بقى هو اللي بيبعت العرض');
  ok(!!bStart && bStart.initiator === false, 'اللي رد مستني العرض');

  // ٤) الإشارات بتعدّي بينهم
  A.send({ type: 'vc_signal', data: { sdp: { type: 'offer', sdp: 'v=0 test' } } });
  const sig = await B.wait('vc_signal');
  ok(!!sig && sig.sdp && sig.sdp.type === 'offer', 'عرض الاتصال وصل للطرف التاني');

  // ٥) قفل المكالمة
  A.send({ type: 'call_hangup', callId: aActive.callId });
  const endB = await B.wait('call_ended');
  ok(!!endB && endB.reason === 'hangup', 'الطرف التاني اتبلّغ بالقفل');

  // ٦) رفض
  A.clear(); B.clear();
  A.send({ type: 'call_invite', to: b });
  const inc2 = await B.wait('call_incoming');
  assert.ok(inc2, 'رنة تانية');
  B.send({ type: 'call_decline', callId: inc2.callId });
  const declined = await A.wait('call_declined');
  ok(!!declined && declined.by === b, 'الرفض وصل للمتكلم باسم اللي رفض');

  // ٧) مفيش رد: المهلة بتقفل الرنة للاتنين
  A.clear(); B.clear();
  A.send({ type: 'call_invite', to: b });
  assert.ok(await B.wait('call_incoming'), 'رنة تالتة');
  const missA = await A.wait('call_missed', 5000);
  const missB = await B.wait('call_missed', 5000);
  ok(!!missA && !!missB, 'بعد المهلة الاتنين عرفوا إن محدش رد');

  // ٩) رفض من تطبيق أندرويد عبر HTTP من غير صفحة مفتوحة
  A.clear(); B.clear();
  A.send({ type: 'call_invite', to: b });
  const inc3 = await B.wait('call_incoming');
  assert.ok(inc3, 'رنة رابعة');
  const dr = await fetch(BASE + '/api/call/decline', { method: 'POST', headers: { Cookie: cb, 'Content-Type': 'application/json' }, body: JSON.stringify({ callId: inc3.callId, action: 'decline' }) });
  const dbody = await dr.json().catch(() => ({}));
  ok(dr.status === 200 && dbody.ok === true && dbody.action === 'decline', 'POST /api/call/decline بيرد 200 ويسجل الرفض [' + dr.status + ' ' + JSON.stringify(dbody) + ']');
  const dA = await A.wait('call_declined');
  ok(!!dA && dA.by === b, 'المتكلم اتبلّغ بالرفض من غير ما تكون الصفحة مفتوحة');
  const dr2 = await fetch(BASE + '/api/call/decline', { method: 'POST', headers: { Cookie: cb, 'Content-Type': 'application/json' }, body: JSON.stringify({ callId: inc3.callId, action: 'decline' }) });
  ok(dr2.status === 404, 'نفس الرفض تاني بيرجع 404 لأن المكالمة اتقفلت');

  // ٨) بلوك بيمنع الرنين
  await fetch(BASE + '/api/block/' + b, { method: 'POST', headers: { Cookie: ca, 'Content-Type': 'application/json' } });
  A.clear();
  A.send({ type: 'call_invite', to: b });
  const blocked = await A.wait('call_error');
  ok(!!blocked && blocked.code === 'blocked', 'المحظور مبيترنش عليه: ' + (blocked && blocked.code));

  A.ws.close(); B.ws.close(); C.ws.close();
  await stopServer();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
  console.log(failures ? `FAILURES: ${failures}` : 'call-server: ok');
  process.exit(failures ? 1 : 0);
}
run().catch(async e => {
  console.error('call-server failed:', e.message);
  await stopServer();
  process.exit(1);
});
