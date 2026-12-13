// رحلة وصلة (الوضع التعاوني): المحاكاة على السيرفر، مفيش أرقام من العميل، والنتيجة والمكافأة من السيرفر.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sim = require('../src/games/crew/sim.js');

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'crew-'));
const PORT = 56400 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };

// ---- اختبارات المحاكاة نفسها (ساعة محقونة، مفيش انتظار) ----
const T0 = 1700000000000;
{
  const room = sim.newRoom('AAAA', 12345, T0);
  sim.addPlayer(room, { id: 1, username: 'cap', name: 'cap' }, 'captain');
  sim.addPlayer(room, { id: 2, username: 'eng', name: 'eng' }, 'engineer');
  ok(room.crew.length === 2 && room.crew[0].role === 'captain' && room.crew[1].role === 'engineer', 'two crew seats with distinct roles');
  const third = sim.addPlayer(room, { id: 3, username: 'att', name: 'att' }, 'captain');
  ok(third && third.role === 'attendant', 'a taken role falls back to a free one: ' + (third && third.role));
  ok(sim.start(room, T0).ok === true, 'the host can start with two crew');
  ok(sim.start(room, T0).error === 'already_started', 'starting twice is refused');
}
{
  // راكب بيسقط من الباب: لو محدش لحقه، باراشوت من الخمسة بيتصرف
  const room = sim.newRoom('CHUT', 4242, T0);
  sim.addPlayer(room, { id: 1, username: 'a', name: 'a' }, 'captain');
  sim.addPlayer(room, { id: 2, username: 'b', name: 'b' }, 'attendant');
  sim.start(room, T0);
  ok(sim.view(room, 1, T0).chutes === 5, 'the round starts with five parachutes');
  room.events.push({ id: 'fall1', kind: 'fall', status: 'open', deadline: room.t + 1000, createdAt: room.t, label: 'راكب هيسقط من الباب', need: 'attendant', t0: room.t });
  room.t += 2000; room.lastTick = T0;
  sim.applyTick(room, T0 + 2000);
  ok(room.events.find((e) => e.id === 'fall1').status === 'failed', 'a missed fall is a failed event');
  ok(sim.view(room, 1, T0 + 2000).chutes === 4, 'a fallen passenger spends one parachute');
}
{
  // وقود بينزل مع الوقت، والأحداث بتظهر من الجدول
  const room = sim.newRoom('BBBB', 999, T0);
  sim.addPlayer(room, { id: 1, username: 'cap', name: 'cap' }, 'captain');
  sim.addPlayer(room, { id: 2, username: 'eng', name: 'eng' }, 'engineer');
  sim.start(room, T0);
  const fuel0 = room.fuel;
  sim.applyTick(room, T0 + 60000);
  ok(room.fuel < fuel0, 'fuel burns down over the flight: ' + fuel0 + ' -> ' + room.fuel.toFixed(1));
  ok(room.events.length >= 2, 'timed events appear on the server: ' + room.events.length);
  ok(room.events.every((e) => e.need && e.deadline > e.createdAt), 'every event has an owner role and a deadline');
}
{
  // الحل بالتخصص بينجح، والحل من غير التخصص بينجح بغرامة، والحدث المقفول مبيتحلش تاني
  const room = sim.newRoom('CCCC', 4242, T0);
  sim.addPlayer(room, { id: 1, username: 'cap', name: 'cap' }, 'captain');
  sim.addPlayer(room, { id: 2, username: 'eng', name: 'eng' }, 'engineer');
  sim.start(room, T0);
  sim.applyTick(room, T0 + 30000);
  const ev = room.events.find((e) => e.status === 'open' && room.crew.some((c) => c.role === e.need)) || room.events.find((e) => e.status === 'open');
  const owner = room.crew.find((c) => c.role === ev.need) || room.crew[0];
  const other = room.crew.find((c) => c.role !== ev.need);
  const before = room.integrity;
  const r1 = sim.act(room, { id: other.id }, { type: 'resolve', eventId: ev.id }, T0 + 30000);
  ok(r1.ok === true && r1.onRole === false, 'a crewmate can cover another role');
  ok(room.integrity < before, 'covering without the right role costs the plane: ' + before.toFixed(1) + ' -> ' + room.integrity.toFixed(1));
  const r2 = sim.act(room, { id: owner.id }, { type: 'resolve', eventId: ev.id }, T0 + 30000);
  ok(r2.error === 'event_closed', 'a resolved event cannot be resolved twice');
}
{
  // المهام (تزويد/إصلاح) بكوولداون وحد استخدامات
  const room = sim.newRoom('DDDD', 777, T0);
  sim.addPlayer(room, { id: 1, username: 'cap', name: 'cap' }, 'captain');
  sim.addPlayer(room, { id: 2, username: 'eng', name: 'eng' }, 'engineer');
  sim.start(room, T0);
  room.fuel = 40;
  const a = sim.act(room, { id: 2 }, { type: 'refuel' }, T0 + 5000);
  ok(a.ok === true && room.fuel > 40, 'the engineer refuels: ' + room.fuel.toFixed(1));
  const b = sim.act(room, { id: 2 }, { type: 'refuel' }, T0 + 6000);
  ok(b.error === 'cooldown', 'refuelling again too soon is refused');
  const c = sim.act(room, { id: 2 }, { type: 'nonsense' }, T0 + 6000);
  ok(c.error === 'bad_action', 'an unknown action is refused');
}
{
  // خسارة واضحة: لو الضرر وصل لصفر الطيارة بتقع، والنتيجة بتتسجل
  const room = sim.newRoom('EEEE', 555, T0);
  sim.addPlayer(room, { id: 1, username: 'cap', name: 'cap' }, 'captain');
  sim.addPlayer(room, { id: 2, username: 'eng', name: 'eng' }, 'engineer');
  sim.start(room, T0);
  room.integrity = 0.5;
  room.events.push({ id: 'x1', kind: 'engine_fire', label: 'حريق في المحرك', need: 'engineer', createdAt: 0, deadline: 999999, status: 'open', resolvedBy: null, resolvedAt: null });
  sim.applyTick(room, T0 + 4000);
  ok(room.phase === 'done' && room.outcome && room.outcome.win === false && room.outcome.crashed === true, 'integrity at zero ends the flight as a crash: ' + JSON.stringify(room.outcome && room.outcome.reason));
  ok(room.outcome.stars === 0 && room.outcome.score >= 0, 'a crashed flight scores no stars');
}
{
  // نجاة: طيران هادي من غير أحداث فاتت → هبوط آمن
  const room = sim.newRoom('FFFF', 31337, T0);
  sim.addPlayer(room, { id: 1, username: 'cap', name: 'cap' }, 'captain');
  sim.addPlayer(room, { id: 2, username: 'eng', name: 'eng' }, 'engineer');
  sim.start(room, T0);
  room.schedule = [];
  for (let t = 60000; t <= sim.DURATION_MS + 1000; t += 60000) sim.applyTick(room, T0 + t);
  sim.applyTick(room, T0 + sim.DURATION_MS + 1000);
  ok(room.phase === 'done' && room.outcome.win === true && room.outcome.stars >= 1, 'a clean flight lands safely with stars: ' + JSON.stringify(room.outcome));
}
{
  // الانقطاع: اللاعب اللي مبيتكلمش بيبان غايب، وبيرجع لما يتصل تاني
  const room = sim.newRoom('GGGG', 2024, T0);
  sim.addPlayer(room, { id: 1, username: 'cap', name: 'cap' }, 'captain', T0);
  sim.addPlayer(room, { id: 2, username: 'eng', name: 'eng' }, 'engineer', T0);
  sim.start(room, T0);
  const v1 = sim.view(room, 1, T0 + 25000);
  ok(v1.crew.find((c) => c.username === 'eng').away === true, 'a silent crewmate is shown as away');
  sim.markSeen(room, 2, T0 + 26000);
  const v2 = sim.view(room, 1, T0 + 26500);
  ok(v2.crew.find((c) => c.username === 'eng').away === false, 'reconnecting clears the away flag');
}

// ---- اختبار المسارات: غرفة، انضمام، قفل بعد الإقلاع، نتيجة ودفع مرة واحدة ----
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', CREW_DURATION_MS: '9000', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((r) => { let o = ''; server.stdout.on('data', (d) => { o += d; if (o.includes('شغالة')) r(); }); setTimeout(r, 20000); });

async function signup(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, name, password: 'test1234pass', email: name + '@test.local' }) });
  const ck = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  return { Cookie: ck, 'Content-Type': 'application/json' };
}
const H1 = await signup('crew1');
const H2 = await signup('crew2');
const H3 = await signup('crew3');
const db = new Database(join(DATA_DIR, 'wasla.db'));
db.prepare('UPDATE users SET must_verify = 0, email_at = ?').run(Date.now());
try { db.prepare('DELETE FROM greetings').run(); } catch (e) {}
db.close();
const post = async (path, body, H) => { const x = await fetch(BASE + path, { method: 'POST', headers: H || H1, body: JSON.stringify(body || {}) }); return { status: x.status, body: await x.json().catch(() => ({})) }; };
const get = async (path, H) => { const x = await fetch(BASE + path, { headers: H || H1 }); return { status: x.status, body: await x.json().catch(() => ({})) }; };

let x = await post('/api/games/crew/room', { role: 'captain' }, H1);
ok(x.status === 200 && x.body.ok && /^[A-Z0-9]{4}$/.test(x.body.code) && x.body.phase === 'lobby', 'a room opens with a four-character code: ' + x.body.code);
const code = x.body.code;
ok(x.body.me && x.body.me.role === 'captain', 'the host gets the captain seat');

x = await post('/api/games/crew/room/join', { code }, H2);
const me2 = x.body && x.body.me;
ok(x.status === 200 && x.body.crew.filter((c) => !c.bot).length === 2 && me2 && me2.role === 'engineer',
  'a second player joins and takes a seat from a bot');
ok(x.body.crew.filter((c) => c.bot).length === 2 && x.body.crew.every((c) => c.bot ? !!c.name : true),
  'the empty seats stay filled by named bots');

x = await post('/api/games/crew/room/join', { code: 'ZZZZ' }, H2);
ok(x.status === 404, 'a wrong code is refused');

x = await post('/api/games/crew/room/' + code + '/start', {}, H2);
ok(x.status === 403 && x.body.error === 'not_host', 'only the host can start the flight');

x = await post('/api/games/crew/room/' + code + '/start', {}, H1);
ok(x.status === 200 && x.body.phase === 'flying' && x.body.t >= 0, 'the host starts the flight');

x = await post('/api/games/crew/room/join', { code }, H3);
ok(x.status === 409 && x.body.error === 'already_started', 'nobody joins after take-off');

x = await get('/api/games/crew/room/' + code, H3);
ok(x.status === 403, 'a stranger cannot read the room');

x = await get('/api/games/crew/room/' + code, H2);
ok(x.status === 200 && x.body.phase === 'flying' && Array.isArray(x.body.events), 'a crewmate polls the live state: ' + JSON.stringify({ fuel: x.body.fuel, integrity: x.body.integrity }));

x = await post('/api/games/crew/room/' + code + '/finish', {}, H2);
ok(x.status === 409 && x.body.error === 'not_done', 'the flight cannot be claimed finished before it ends');

x = await post('/api/games/crew/room/' + code + '/act', { type: 'repair' }, H2);
ok(x.status === 200 && x.body.ok, 'an engineer action is accepted mid-flight');

await new Promise((r) => setTimeout(r, 10500));
x = await get('/api/games/crew/room/' + code, H2);
ok(x.status === 200 && x.body.phase === 'done' && x.body.outcome && typeof x.body.outcome.win === 'boolean', 'the server ends the flight on its own clock: ' + JSON.stringify(x.body.outcome && { win: x.body.outcome.win, reason: x.body.outcome.reason }));

const f1 = await post('/api/games/crew/room/' + code + '/finish', {}, H1);
ok(f1.status === 200 && f1.body.paid === true && f1.body.reward.coins >= 0, 'the host is paid once from the server outcome: ' + JSON.stringify(f1.body.reward));
const coins1 = f1.body.coins;
const f1b = await post('/api/games/crew/room/' + code + '/finish', {}, H1);
ok(f1b.status === 200 && f1b.body.paid === false && f1b.body.coins === coins1, 'the same flight never pays twice');
const f2 = await post('/api/games/crew/room/' + code + '/finish', {}, H2);
ok(f2.status === 200 && f2.body.paid === true, 'the second crewmate is paid their own share');

x = await post('/api/games/crew/room/' + code + '/finish', {}, H3);
ok(x.status === 403, 'someone outside the crew gets no payout');

const lb = await get('/api/games/crew/leaderboard', H1);
ok(lb.status === 200 && lb.body.ok && lb.body.top.length >= 2 && lb.body.top[0].gameCoins > 0, 'the crew leaderboard lists the flyers: ' + JSON.stringify(lb.body.top.map((t) => t.username)));

// «طيران وصلة» القديم لسه شغال زي ما هو
const old = await post('/api/games/airlines/round', { roundId: 'air123456', score: 600, gates: 6, ms: 60000, landed: true }, H1);
ok(old.status === 200 && old.body.ok, 'the old solo flight still works: ' + JSON.stringify(old.body.reward));
const oldRoom = await post('/api/games/airlines/room', {}, H1);
ok(oldRoom.status === 200 && oldRoom.body.ok && oldRoom.body.code, 'the old friend race room still works');

server.kill();
console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
process.exit(fails ? 1 : 0);
