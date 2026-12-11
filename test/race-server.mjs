// غرفة سباق وصلة على السوكيت: لاعب يعمل غرفة بكود، والتاني ينضم، وحالة كل عربية بتعدّي للتاني،
// والنهاية بترتيبها. الرسايل كتير (٨ في الثانية) فلازم ميزانية السباق تبقى لوحدها عن حد الشات.
// بيشتغل على سيرفر مؤقت بقاعدة بيانات لوحدها. Run: node test/race-server.mjs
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
const PORT = 48000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-race-server-'));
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
// عميل سوكيت بيجمع الرسايل اللي جاتله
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
  ok(!!room && /^[A-Z0-9]{4}$/.test(room.code), 'الغرفة اتعملت بكود ٤ حروف: ' + (room && room.code));
  ok(room && room.role === 'host', 'اللي عمل الغرفة دوره host');

  // ٢) كود غلط
  b.send({ type: 'race_join', code: 'ZZZZ' });
  const err = await b.waitFor('race_error');
  ok(!!err && err.code === 'no_room', 'كود غلط بيرجّع no_room');

  // ٣) الانضمام وبداية السباق للاتنين
  b.send({ type: 'race_join', code: room.code });
  const startB = await b.waitFor('race_start');
  const startA = await a.waitFor('race_start');
  ok(!!startA && !!startB, 'الاتنين وصلهم race_start');
  ok(startA && startB && startA.startAt === startB.startAt, 'بداية واحدة للاتنين (عدّ متناسق)');
  ok(startA && startB && startA.role === 'host' && startB.role === 'guest', 'كل واحد عارف دوره');
  ok(startB && typeof startB.peer === 'string' && startB.peer.length > 0, 'كل واحد شايف اسم التاني');

  // ٤) غرفة مليانة: حد تالت
  const c = player(await signup('racer' + Math.random().toString(36).slice(2, 7)));
  await c.opened;
  c.send({ type: 'race_join', code: room.code });
  const err2 = await c.waitFor('race_error');
  ok(!!err2 && err2.code === 'room_full', 'الغرفة بتاخد اتنين بس');

  // ٥) حالة العربية بتعدّي للتاني، وبرشاقة (٨ في الثانية)
  const before = b.count('race_peer');
  for (let i = 0; i < 30; i++) {
    a.send({ type: 'race_state', x: 12.5 + i, z: -40.25, h: 1.5, v: 33.3, prog: 100 + i, lap: 1 });
    await sleep(15);
  }
  await sleep(300);
  const peers = b.count('race_peer') - before;
  ok(peers >= 28, 'حالة العربية وصلت للتاني: ' + peers + ' من ٣٠');
  const last = b.got.filter(m => m.type === 'race_peer').pop();
  ok(last && Math.abs(last.x - 41.5) < 0.01 && Math.abs(last.z + 40.25) < 0.01 && last.lap === 1, 'الأرقام بتوصل زي ما هي: ' + JSON.stringify(last));
  ok(a.count('error') === 0, 'مفيش rate_limited على رسايل السباق (ميزانيتها لوحدها)');
  ok(!b.got.some(m => m.type === 'race_state'), 'حالة اللاعب مبتترجعش لصاحبها');

  // ٦) النهاية والترتيب
  a.send({ type: 'race_finish', time: 62.5 });
  const doneA = await a.waitFor('race_done');
  const peerDone = await b.waitFor('race_peer_done');
  ok(!!doneA && doneA.place === 1, 'أول واحد يخلص بياخد المركز الأول');
  ok(!!peerDone && peerDone.name && Math.abs(peerDone.time - 62.5) < 0.01, 'التاني بيعرف إن الخصم خلص ووقته');
  b.send({ type: 'race_finish', time: 70.2 });
  const resultA = await a.waitFor('race_result');
  const resultB = await b.waitFor('race_result');
  ok(!!resultA && !!resultB, 'النتيجة بتوصل للاتنين');
  ok(resultA && resultA.order.length === 2 && Math.abs(resultA.order[0].time - 62.5) < 0.01 && Math.abs(resultA.order[1].time - 70.2) < 0.01,
    'الترتيب بالوقت: ' + JSON.stringify(resultA && resultA.order));
  ok(resultB && resultB.order[0].name === resultA.order[0].name, 'الاتنين شايفين نفس الترتيب');

  // ٧) سباق تاني في نفس الغرفة
  a.send({ type: 'race_ready' });
  b.send({ type: 'race_ready' });
  const again = await a.waitFor('race_start', 3000);
  ok(!!again, 'سباق تاني بعد ما الاتنين يجهزوا');

  // ٨) خروج لاعب بيقفل الغرفة ويبلّغ التاني
  const leftWait = b.waitFor('race_peer_left', 3000);
  a.close();
  const left = await leftWait;
  ok(!!left, 'لو الخصم خرج، التاني بياخد race_peer_left');

  b.close(); c.close();
  await stopServer();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  console.log(failures ? `FAILURES: ${failures}` : 'race-server: ok');
  process.exit(failures ? 1 : 0);
}

run().catch(async e => {
  console.error('race-server error:', e && e.message);
  await stopServer();
  process.exit(1);
});
