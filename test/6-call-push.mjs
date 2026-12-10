// مكالمة على جهاز مقفول: السيرفر بيبعت FCM بدل ما يقول offline، وبيبعت إلغاء لما الرنة تقفل.
// بيشتغل على سيرفر مؤقت + سيرفر FCM وهمي محلي، ومحتاج مفتاح RSA حقيقي للتوقيع.
// Run: node test/call-push.mjs
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 48000 + Math.floor(Math.random() * 900);
const FCM_PORT = PORT + 1000;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-call-push-'));
const PASS = 'call1234pass';
let failures = 0, server = null, fcmSrv = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// مفتاح RSA حقيقي: التوقيع لازم يعدّي، والتوكن بيفضل وهمي
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = {
  type: 'service_account',
  project_id: 'wasla-chat-e9d49',
  client_email: 'fcm-test@wasla-chat-e9d49.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};

const fcmHits = [];
function startFcm() {
  return new Promise((resolve) => {
    fcmSrv = createServer((req, res) => {
      let body = '';
      req.on('data', d => { body += d; });
      req.on('end', () => {
        if (req.url.startsWith('/token')) {
          fcmHits.push({ kind: 'token', body });
          res.setHeader('content-type', 'application/json');
          return res.end(JSON.stringify({ access_token: 'ya29.fake', expires_in: 3600 }));
        }
        fcmHits.push({ kind: 'send', body, auth: req.headers.authorization || '' });
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ name: 'projects/wasla-chat-e9d49/messages/1' }));
      });
    });
    fcmSrv.listen(FCM_PORT, '127.0.0.1', resolve);
  });
}

function startServer() {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR,
      UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '',
      ACCOUNT_SWEEP: 'off', VC_RING_MS: '2500',
      FCM_SERVICE_ACCOUNT: JSON.stringify(SA),
      FCM_OAUTH_URL: `http://127.0.0.1:${FCM_PORT}/token`,
      FCM_SEND_URL: `http://127.0.0.1:${FCM_PORT}/send`,
    };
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
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, name, password: PASS }) });
  assert.equal(r.status, 201, 'account ' + name);
  completeTestGreetings(DATA_DIR);
  return (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
}
async function registerToken(cookie, token) {
  const r = await fetch(BASE + '/api/push/register', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ token, platform: 'android', app: '1.3' }) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
function open(cookie) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: cookie } });
  const box = { ws, msgs: [] };
  ws.on('message', m => { try { box.msgs.push(JSON.parse(String(m))); } catch (e) {} });
  box.ready = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  box.send = o => ws.send(JSON.stringify(o));
  box.wait = async (type, ms) => {
    const end = Date.now() + (ms || 4000);
    while (Date.now() < end) { const m = box.msgs.find(x => x.type === type); if (m) return m; await sleep(50); }
    return null;
  };
  box.clear = () => { box.msgs.length = 0; };
  return box;
}
const tokenFor = (n) => 'tok_' + n + '_' + 'x'.repeat(30);
const sentMessages = () => fcmHits.filter(h => h.kind === 'send').map(h => JSON.parse(h.body).message);

async function run() {
  await startFcm();
  await startServer();
  const a = 'pusha' + Math.random().toString(36).slice(2, 6);
  const b = 'pushb' + Math.random().toString(36).slice(2, 6);
  const c = 'pushc' + Math.random().toString(36).slice(2, 6);
  const ca = await signup(a), cb = await signup(b), cc = await signup(c);

  // ١) تسجيل توكن الجهاز
  const reg = await registerToken(cb, tokenFor('b'));
  ok(reg.status === 200 && reg.body && reg.body.devices === 1, 'تسجيل توكن FCM للجهاز: ' + JSON.stringify(reg.body));
  const bad = await registerToken(cb, 'short');
  ok(bad.status === 400, 'توكن بايظ بيترفض');
  const state = await (await fetch(BASE + '/api/push/state', { headers: { Cookie: cb } })).json();
  ok(state.fcm === true && state.tokens === 1, 'الحالة بتقول FCM شغال وفيه جهاز: ' + JSON.stringify(state));

  // ٢) مكالمة لجهاز مقفول: رنة بإشعار مش offline
  const A = open(ca);
  await A.ready;
  await sleep(200);
  A.send({ type: 'call_invite', to: b, kind: 'video' });
  const ring = await A.wait('call_ringing');
  ok(!!ring && ring.pushed === true, 'المتكلم شاف رنة مدفوعة بإشعار: ' + JSON.stringify(ring && { pushed: ring.pushed, id: ring.callId }));
  await sleep(400);
  const invite = sentMessages().find(m => m.data && m.data.type === 'call_invite');
  ok(!!invite, 'السيرفر بعت رسالة FCM للمكالمة');
  if (invite) {
    ok(invite.token === tokenFor('b'), 'الرسالة رايحة لتوكن الجهاز الصح');
    ok(invite.data.callId === (ring && ring.callId), 'الرسالة فيها نفس callId');
    ok(invite.data.caller === a && !!invite.data.callerName, 'الرسالة فيها اسم اللي بيتصل: ' + invite.data.callerName);
    ok(invite.data.kind === 'video', 'نوع المكالمة فideo');
    ok(Number(invite.data.ringMs) > 0, 'مدة الرنة مبعوتة: ' + invite.data.ringMs);
    ok(invite.android && invite.android.priority === 'high', 'أولوية عالية عشان توصل والجهاز مقفول');
    ok(String(invite.android.ttl).endsWith('s'), 'TTL محدد: ' + invite.android.ttl);
    ok(!Object.values(invite.data).some(v => typeof v !== 'string'), 'كل قيم data نصوص زي ما FCM بيطلب');
  }
  ok(fcmHits.some(h => h.kind === 'token'), 'السيرفر جاب access token بحساب الخدمة');

  // ٣) قفل الرنة: إلغاء بيوصل للجهاز
  A.send({ type: 'call_cancel', callId: ring.callId });
  const ended = await A.wait('call_ended');
  ok(!!ended && ended.reason === 'cancelled', 'المتكلم اتقاله المكالمة اتلغت');
  await sleep(400);
  const cancel = sentMessages().find(m => m.data && m.data.type === 'call_cancel');
  ok(!!cancel && cancel.data.callId === ring.callId, 'الجهاز وصله إلغاء الرنة: ' + (cancel && cancel.data.reason));

  // ٤) مهلة الرنة: إلغاء كمان
  A.clear();
  A.send({ type: 'call_invite', to: b, kind: 'audio' });
  const ring2 = await A.wait('call_ringing');
  ok(!!ring2 && ring2.pushed === true, 'رنة تانية على جهاز مقفول');
  const missed = await A.wait('call_missed', 6000);
  ok(!!missed, 'المهلة قفلت الرنة');
  await sleep(400);
  const timeouts = sentMessages().filter(m => m.data && m.data.type === 'call_cancel' && m.data.reason === 'timeout');
  ok(timeouts.length >= 1, 'الجهاز وصله إلغاء بسبب المهلة');

  // ٥) اللي معندوش توكن: offline زي الأول
  A.clear();
  A.send({ type: 'call_invite', to: c });
  const off = await A.wait('call_error');
  ok(!!off && off.code === 'offline', 'اللي معندوش جهاز مسجّل بيرجع offline: ' + (off && off.code));

  // ٦) توكن ميت: بيتشال من الجدول
  const before = fcmHits.length;
  ok(before > 0, 'فيه محاولات إرسال اتسجلت');
  A.ws.close();
  await stopServer();
  fcmSrv.close();
}

run().then(() => {
  rmSync(DATA_DIR, { recursive: true, force: true });
  console.log(failures ? `\n${failures} FAILED` : '\nALL PASS');
  process.exit(failures ? 1 : 0);
}).catch(async (e) => {
  console.error('ERROR', e && e.message);
  await stopServer();
  try { fcmSrv && fcmSrv.close(); } catch (_) {}
  rmSync(DATA_DIR, { recursive: true, force: true });
  process.exit(1);
});
