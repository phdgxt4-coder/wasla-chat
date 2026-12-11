// إشعار الرسايل على تطبيق أندرويد (FCM): رسالة خاصة ورسالة جروب بتوصل لجهاز مقفول،
// وبتتقفل لما الجهاز يبقى متصل بالسوكيت. الرسالة data بس ومفيش نص رسالة جوه (مشفّرة من الطرف للطرف).
// Run: node test/msg-push.mjs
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
const PORT = 49500 + Math.floor(Math.random() * 400);
const FCM_PORT = PORT + 1000;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-msg-push-'));
const PASS = 'msg1234pass';
let failures = 0, server = null, fcmSrv = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
      ACCOUNT_SWEEP: 'off',
      FIREBASE_SA_JSON: JSON.stringify(SA),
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
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, email: String(name) + '@test.local', name, password: PASS }) });
  assert.equal(r.status, 201, 'account ' + name);
  completeTestGreetings(DATA_DIR);
  return (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
}
async function putKeys(cookie, username) {
  const r = await fetch(BASE + '/api/keys', { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: username, y: username }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }) });
  assert.equal(r.status, 200, 'keys ' + username);
}
async function addContact(cookie, username) {
  const r = await fetch(BASE + '/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ username }) });
  return r.status;
}
async function registerToken(cookie, token) {
  const r = await fetch(BASE + '/api/push/register', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ token, platform: 'android', app: '2.0' }) });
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
const sends = () => fcmHits.filter(h => h.kind === 'send').map(h => JSON.parse(h.body).message);
const cipher = s => Buffer.from(s).toString('base64');

async function run() {
  await startFcm();
  await startServer();
  const a = 'ma' + Math.random().toString(36).slice(2, 6);
  const b = 'mb' + Math.random().toString(36).slice(2, 6);
  const ca = await signup(a), cb = await signup(b);
  await putKeys(ca, a); await putKeys(cb, b);
  await addContact(ca, b);
  await addContact(cb, a);

  // ١) رسالة خاصة لجهاز مقفول: FCM data بس، من غير نص الرسالة
  const reg = await registerToken(cb, tokenFor('b'));
  ok(reg.status === 200 && reg.body && reg.body.devices === 1, 'تسجيل توكن الجهاز: ' + JSON.stringify(reg.body));
  const A = open(ca);
  await A.ready;
  await sleep(200);
  A.send({ type: 'message', to: b, text: cipher('{"t":"secret hello"}'), enc: 1, cid: 'c1' });
  const ack = await A.wait('ack');
  ok(!!ack && ack.cid === 'c1', 'الرسالة اتحفظت (ack)');
  await sleep(500);
  const dm = sends().find(m => m.data && m.data.t === 'msg');
  ok(!!dm, 'السيرفر بعت FCM لرسالة خاصة');
  if (dm) {
    ok(dm.token === tokenFor('b'), 'الرسالة رايحة لتوكن جهاز المستلم');
    ok(dm.data.u === a, 'u=<اسم اللي بعت>: ' + dm.data.u);
    ok(!!dm.data.id, 'id=<رقم الرسالة>: ' + dm.data.id);
    ok(!!dm.data.title, 'title=<اسم اللي بعت>: ' + dm.data.title);
    ok(!dm.notification, 'مفيش بلوك notification (data بس) عشان التطبيق هو اللي يبني الإشعار');
    ok(!JSON.stringify(dm.data).includes('secret'), 'نص الرسالة مش موجود في الإشعار');
    ok(dm.android && dm.android.priority === 'high', 'أولوية عالية');
    ok(!!dm.android.collapse_key && dm.android.collapse_key.startsWith('dm_'), 'collapse_key لكل شات: ' + dm.android.collapse_key);
    ok(!!dm.android.ttl, 'فيه ttl: ' + dm.android.ttl);
    ok(!Object.values(dm.data).some(v => typeof v !== 'string'), 'كل قيم data نصوص');
  }

  // ٢) الجهاز متصل بالسوكيت: مفيش إشعار تاني
  const B = open(cb);
  await B.ready;
  await sleep(200);
  const before = sends().length;
  A.send({ type: 'message', to: b, text: cipher('{"t":"second"}'), enc: 1, cid: 'c2' });
  await A.wait('ack', 4000);
  const got = await B.wait('message', 4000);
  ok(!!got, 'الرسالة وصلت على السوكيت');
  await sleep(500);
  ok(sends().length === before, 'مفيش إشعار FCM والجهاز متصل (' + before + ' → ' + sends().length + ')');
  B.ws.close();
  await sleep(200);

  // ٣) رسالة جروب لعضو مش متصل: FCM بنوع gmsg
  const g = await fetch(BASE + '/api/groups', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ca },
    body: JSON.stringify({ name: 'بوش تيست', members: [b], keys: { [a]: cipher('wrap-a'), [b]: cipher('wrap-b') } }),
  });
  const gj = await g.json().catch(() => null);
  ok(g.status === 200 && gj && gj.id, 'الجروب اتعمل: ' + JSON.stringify(gj));
  const beforeG = sends().length;
  const msg = await fetch(BASE + '/api/groups/' + gj.id + '/messages', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ca },
    body: JSON.stringify({ text: cipher('{"t":"group secret"}'), epoch: 1, cid: 'g1' }),
  });
  ok(msg.status === 200, 'رسالة الجروب اتحفظت: ' + msg.status);
  await sleep(600);
  const gm = sends().slice(beforeG).find(m => m.data && m.data.t === 'gmsg');
  ok(!!gm, 'السيرفر بعت FCM لرسالة الجروب');
  if (gm) {
    ok(gm.token === tokenFor('b'), 'الرسالة رايحة لعضو الجروب');
    ok(gm.data.g === String(gj.id), 'g=<رقم الجروب>: ' + gm.data.g);
    ok(gm.data.u === a, 'u=<اللي بعت>: ' + gm.data.u);
    ok(!!gm.data.title, 'title=<اسم الجروب>: ' + gm.data.title);
    ok(!gm.notification, 'مفيش notification (data بس)');
    ok(!JSON.stringify(gm.data).includes('secret'), 'نص رسالة الجروب مش موجود في الإشعار');
    ok(!!gm.android && gm.android.collapse_key === 'g_' + gj.id, 'collapse_key = g_<groupId>: ' + (gm.android && gm.android.collapse_key));
  }
  ok(!sends().slice(beforeG).some(m => m.data && m.data.t === 'msg' && m.data.id === ''), 'مفيش إشعار فاضي بدون رقم رسالة');

  // ٤) حساب من غير جهاز: مفيش كراش ومفيش إرسال
  const c = 'mc' + Math.random().toString(36).slice(2, 6);
  const cc = await signup(c);
  await addContact(ca, c);
  await addContact(cc, a);
  const beforeC = sends().length;
  A.send({ type: 'message', to: c, text: cipher('{"t":"no device"}'), enc: 1, cid: 'c3' });
  await A.wait('ack', 4000);
  await sleep(400);
  ok(sends().length === beforeC, 'اللي معندوش جهاز مسجّل مفيش له إرسال');
  ok(fcmHits.some(h => h.kind === 'token'), 'السيرفر جاب access token بحساب الخدمة');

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
