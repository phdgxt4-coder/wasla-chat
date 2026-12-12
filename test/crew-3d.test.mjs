// محاكي الطيران ٣D (تجريبي): الطيران الحقيقي على السيرفر. الغرف العادية لازم تفضل زي ما هي.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sim = require('../src/games/crew/sim.js');
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const T0 = 1700000000000;

{
  const room = sim.newRoom('AAAA', 7, T0);
  ok(!room.flight && !room.route, 'a normal room has no flight state');
  sim.addPlayer(room, { id: 1, username: 'a', name: 'a' }, 'captain'); sim.start(room, T0);
  ok(sim.view(room, 1, T0).mode === undefined, 'a normal room view has no 3d mode');
}
{
  const a = sim.makeRoute(99), b = sim.makeRoute(99), c = sim.makeRoute(100);
  ok(JSON.stringify(a) === JSON.stringify(b), 'the route is fixed by the seed');
  ok(JSON.stringify(a) !== JSON.stringify(c), 'different seed, different route');
  ok(a.gates.length === 6 && a.gates.every((g, i) => g.z < (i ? a.gates[i - 1].z : 0)), 'gates run forward in order');
}
{
  // قائد بوت: الطيار الآلي بيوصّل الرحلة لهبوط ناعم والسيرفر بيحسب النتيجة
  const room = sim.newRoom('BBBB', 5, T0, '3d');
  sim.addPlayer(room, { id: 2, username: 'e', name: 'e' }, 'engineer'); sim.start(room, T0);
  let t = T0;
  for (let i = 0; i < 400 && room.phase === 'flying'; i++) { t += 1000; sim.applyTick(room, t); }
  ok(room.phase === 'done' && room.flight.landed === 'soft' && room.flight.hit === 6, 'autopilot passes 6 gates and lands soft: ' + room.flight.hit + ' ' + room.flight.landed);
  ok(room.outcome.win && room.outcome.gates === 6 && room.outcome.score > 1000, 'outcome is computed on the server: ' + room.outcome.score);
}
{
  const room = sim.newRoom('CCCC', 11, T0, '3d');
  sim.addPlayer(room, { id: 1, username: 'cap', name: 'cap' }, 'captain');
  sim.addPlayer(room, { id: 2, username: 'eng', name: 'eng' }, 'engineer'); sim.start(room, T0);
  let t = T0 + 1000;
  const g0 = room.route.gates[0];
  let r = sim.act(room, { id: 1 }, { type: 'fly', x: 0, y: 90, z: -150, speed: 100, throttle: 0.5, yaw: 0 }, t);
  ok(r.ok && room.flight.piloted && !room.flight.auto, 'the human captain takes the controls');
  // قفزة مستحيلة
  t += 500;
  r = sim.act(room, { id: 1 }, { type: 'fly', x: g0.x, y: g0.y, z: g0.z, speed: 100, throttle: 0.5, yaw: 0 }, t);
  ok(r.error === 'too_fast' && room.flight.hit === 0, 'a teleport to the gate is refused');
  // مش القائد
  r = sim.act(room, { id: 2 }, { type: 'fly', x: 0, y: 90, z: -200, speed: 100, throttle: 0.5, yaw: 0 }, t);
  ok(r.error === 'not_pilot', 'only the captain can fly');
  r = sim.act(room, { id: 1 }, { type: 'fly', x: NaN, y: 90, z: -200, speed: 100, throttle: 0.5, yaw: 0 }, t + 400);
  ok(r.error === 'bad_flight', 'garbage numbers are refused');
  // طيران معقول لحد البوابة الأولى بخطوات صغيرة
  let z = -150, x = 0, y = 90; t += 900;
  for (let i = 0; i < 400 && room.flight.hit === 0; i++) {
    x += (g0.x - x) * 0.02; y += (g0.y - y) * 0.03; z -= 50; t += 500;
    sim.act(room, { id: 1 }, { type: 'fly', x, y, z, speed: 100, throttle: 0.5, yaw: 0 }, t);
  }
  ok(room.flight.hit === 1 && room.flight.gate === 1, 'flying through the gate counts it on the server');
  // وقود: سرعة أعلى = استهلاك أعلى
  const a = sim.newRoom('DDDD', 3, T0, '3d'), b = sim.newRoom('EEEE', 3, T0, '3d');
  for (const rr of [a, b]) { sim.addPlayer(rr, { id: 1, username: 'c', name: 'c' }, 'captain'); sim.addPlayer(rr, { id: 2, username: 'e', name: 'e' }, 'engineer'); sim.start(rr, T0); }
  sim.act(a, { id: 1 }, { type: 'fly', x: 0, y: 90, z: -10, speed: 150, throttle: 1, yaw: 0 }, T0 + 500);
  sim.act(b, { id: 1 }, { type: 'fly', x: 0, y: 90, z: -10, speed: 55, throttle: 0, yaw: 0 }, T0 + 500);
  // نفس الوقت، من غير أحداث: نقيس الوقود بعد ٣ ثواني بدون تقدم الأوتو (القائد لسه متصل)
  for (const [rr, thr] of [[a, 1], [b, 0]]) { rr.schedule = []; sim.act(rr, { id: 1 }, { type: 'fly', x: 0, y: 90, z: -20, speed: 100, throttle: thr, yaw: 0 }, T0 + 1000); sim.applyTick(rr, T0 + 3000); }
  ok(a.fuel < b.fuel, 'full throttle burns more fuel: ' + a.fuel.toFixed(2) + ' < ' + b.fuel.toFixed(2));
}
console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
process.exit(fails ? 1 : 0);
