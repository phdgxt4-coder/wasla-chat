// حماية زمن الخلص في السباق: العميل مش هو اللي بيحدد زمنه لوحده.
// بيشتغل على سيرفر مؤقت بقاعدة بيانات لوحدها. Run: node test/race-finish-guard.mjs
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
const PORT = 48900 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-race-guard-'));
const PASS = 'race1234pass';
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', on);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code + '\n' + out)); });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 15000).unref();
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    const child = server; server = null;
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } }, 3000).unref();
  });
}
async function signup(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, email: String(name) + '@test.local', name, password: PASS }) });
  assert.equal(r.status, 201, 'account ' + name + ' created');
  completeTestGreetings(DATA_DIR);
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  assert.ok(m, 'session for ' + name);
  return m[0];
}
function player(cookie) {
  const ws = new WebSocket(BASE.replace('http', 'ws') + '/ws', { headers: { Cookie: cookie } });
  const got = [];
  ws.on('message', m => { try { got.push(JSON.parse(String(m))); } catch (e) { /* ignore */ } });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = obj => ws.send(JSON.stringify(obj));
  const waitFor = async (type, ms) => {
    const end = Date.now() + (ms || 4000);
    while (Date.now() < end) {
      const hit = got.find(m => m.type === type);
      if (hit) return hit;
      await sleep(50);
    }
    return null;
  };
  const count = type => got.filter(m => m.type === type).length;
  return { ws, got, opened, send, waitFor, count, close: () => ws.close() };
}

async function run() {
  await startServer();
  const a = player(await signup('racer' + Math.random().toString(36).slice(2, 7)));
  const b = player(await signup('racer' + Math.random().toString(36).slice(2, 7)));
  await a.opened; await b.opened;
  assert.ok(await a.waitFor('hello'), 'first player is connected');

  // ١) غرفة بكود
  a.send({ type: 'race_create' });
  const room = await a.waitFor('race_room');
  ok(!!room, 'الغرفة اتعملت');

  // ٢) خلص من غير سباق شغال (مفيش startAt): رفض صامت
  a.send({ type: 'race_finish', time: 62.5 });
  const earlyDone = await a.waitFor('race_done', 1200);
  ok(!earlyDone, 'مفيش خلص قبل ما السباق يبدأ أصلاً');

  // ٣) بدء السباق
  b.send({ type: 'race_join', code: room.code });
  const startB = await b.waitFor('race_start');
  const startA = await a.waitFor('race_start');
  ok(!!startA && !!startB, 'السباق بدأ للاتنين');

  // ٤) تلاعب: زمن مستحيل — ٣ لفات بأقصى سرعة بتاخد ٤٥ ثانية نظريًا على الأقل
  b.send({ type: 'race_finish', time: 0 });
  const cheat1 = await b.waitFor('race_error', 1500);
  ok(!!cheat1 && cheat1.code === 'too_fast', 'زمن ٠ بيرفض بـ too_fast');
  ok(!b.got.some(m => m.type === 'race_done'), 'مفيش race_done للزمن المستحيل');

  b.send({ type: 'race_finish', time: 10 });
  await sleep(400);
  ok(b.count('race_error') >= 2, 'زمن ١٠ ثواني لـ ٣ لفات بيرفض كمان');
  ok(!b.got.some(m => m.type === 'race_done'), 'لسه مفيش race_done لأي تلاعب');

  // ٥) خلص معقول بيتقبل
  a.send({ type: 'race_finish', time: 62.5 });
  const doneA = await a.waitFor('race_done', 2500);
  ok(!!doneA && doneA.place === 1 && Math.abs(doneA.time - 62.5) < 0.01, 'الزمن المعقول اتقبل وأخد المركز الأول بزمنه');

  // ٦) الخلص المكرر بيتاهل
  a.send({ type: 'race_finish', time: 62.5 });
  await sleep(400);
  ok(a.count('race_done') === 1, 'الخلص المكرر مبيضيفش مركز تاني');

  // ٧) تلاعب بعد ما الخصم خلص برضه بيرفض، والزمن المعقول بيتقبل
  const errBefore = b.count('race_error');
  b.send({ type: 'race_finish', time: 5 });
  await sleep(400);
  ok(b.count('race_error') === errBefore + 1, 'الزمن المستحيل بيرفض حتى بعد ما حد خلص');
  b.send({ type: 'race_finish', time: 80 });
  const doneB = await b.waitFor('race_done', 2500);
  ok(!!doneB && doneB.place === 2, 'التاني خلص بزمن معقول وأخد المكان التاني');

  // ٨) النتيجة للاتنين بالترتيب الصح
  const resultA = await a.waitFor('race_result', 2000);
  const resultB = await b.waitFor('race_result', 2000);
  ok(!!resultA && !!resultB, 'النتيجة بتوصل للاتنين');
  ok(resultA && resultA.order.length === 2 && Math.abs(resultA.order[0].time - 62.5) < 0.01 && Math.abs(resultA.order[1].time - 80) < 0.01,
    'الترتيب بالزمن الموثوق: ' + JSON.stringify(resultA && resultA.order));

  a.close(); b.close();
  await stopServer();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  console.log(failures ? `FAILURES: ${failures}` : 'race-finish-guard: ok');
  process.exit(failures ? 1 : 0);
}

run().catch(async e => {
  console.error('race-finish-guard error:', e && e.message);
  await stopServer();
  process.exit(1);
});
