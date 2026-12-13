'use strict';
// «رحلة وصلة» — محاكاة الطاقم التعاوني. السيرفر هو المرجع الوحيد للحالة والوقت والنتيجة،
// والعميل بيبعت نوايا (أوامر) بس؛ مفيش أي حساب للموارد أو النتيجة على العميل.

const DURATION_MS = Math.max(8000, Number(process.env.CREW_DURATION_MS) || 300000);  // ٥ دقائق طيران (قابل للتقصير للاختبار)
const STEP_MS = 500;               // خطوة المحاكاة
const MAX_CREW = 4;
const MIN_CREW = 2;
const JOIN_LOCK_AFTER_START = true;
const AWAY_MS = 20000;             // اللاعب اللي مش بيتصل بيبان غايب
const ROOM_TTL_MS = 20 * 60 * 1000;

const ROLES = ['captain', 'engineer', 'attendant', 'copilot'];
const BOT_PROFILES = [
  { name: 'سيف', color: '#4f8cff' },
  { name: 'منة', color: '#ff8a4f' },
  { name: 'ياسمين', color: '#43d17c' },
  { name: 'كريم', color: '#b06bff' },
  { name: 'نور', color: '#ffd24f' },
  { name: 'زياد', color: '#4fd1c5' },
];
const ROLE_LABEL = { captain: 'قائد', engineer: 'فني', attendant: 'مضيف', copilot: 'مساعد' };

// كل حدث: مين المسؤول عنه، أثره وهو مفتوح، وعقابه لو فات وقته
const KINDS = {
  fuel_leak:   { role: 'engineer',  label: 'تسريب في خزان الوقود', fuelPerSec: 0.55, failFuel: 14, deadline: 26 },
  engine_fire: { role: 'engineer',  label: 'حريق في المحرك',        integrityPerSec: 1.3, failIntegrity: 16, deadline: 18 },
  weather:     { role: 'captain',   label: 'جبهة هواء قوية',        fuelPerSec: 0.35, failFuel: 9, deadline: 22 },
  turbulence:  { role: 'captain',   label: 'مطبّات هوائية',          cabinPerSec: 0.7, integrityPerSec: 0.25, failCabin: 12, deadline: 14 },
  hungry:      { role: 'attendant', label: 'راكب جعان',             cabinPerSec: 0.8, failCabin: 10, deadline: 30 },
  unruly:      { role: 'attendant', label: 'راكب مش متعاون',         cabinPerSec: 0.6, failCabin: 8, deadline: 24 },
  bird:        { role: 'captain',   label: 'سرب طيور على المسار',    integrityPerSec: 0.6, failIntegrity: 10, deadline: 12 },
  power:       { role: 'engineer',  label: 'تم إيقاف مصدر الطاقة',    cabinPerSec: 0.55, failCabin: 11, deadline: 20 },
  fall:        { role: 'attendant', label: 'راكب هيسقط من الباب',      cabinPerSec: 0.4, failCabin: 8, deadline: 16, chute: true },
};

const TASKS = {
  repair:  { role: 'engineer',  label: 'إصلاح سريع',  cooldown: 40, uses: 2, integrity: 7 },
  refuel:  { role: 'engineer',  label: 'تزويد وقود',  cooldown: 45, uses: 3, fuel: 8 },
  snack:   { role: 'attendant', label: 'خدمة راكب',   cooldown: 30, uses: 4, cabin: 7 },
  trim:    { role: 'captain',   label: 'توفير وقود',  cooldown: 30, uses: 4, fuel: 4 },
};

function rngFrom(seed) {
  let a = seed >>> 0;
  return function () {
    a += 0x6D2B79F5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

// جدول الأحداث ثابت من البذرة: نفس الرحلة عند نفس البذرة، ومفيش عشوائية أثناء الطيران
function scheduleFromSeed(seed, count) {
  const rnd = rngFrom(seed);
  const kinds = Object.keys(KINDS);
  const pool = [];
  while (pool.length < count) {
    const copy = kinds.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    pool.push(...copy);
  }
  const out = [];
  const gap = (DURATION_MS - 40000) / count;
  for (let i = 0; i < count; i++) {
    const at = Math.round(15000 + i * gap + rnd() * (gap * 0.35));
    out.push({ at, kind: pool[i] });
  }
  return out;
}


// ---- الطيران الحقيقي (النسخة ٣D التجريبية فقط: room.mode === '3d') ----
// العميل (القائد) بيحرك الطيارة محليًا وبيبعت مكانه كل نص ثانية، والسيرفر بيتأكد إنه معقول (سرعة وقفزات)
// وهو اللي بيحسب البوابات والوقود والهبوط والنتيجة. لو مفيش قائد حقيقي بيشتغل طيار آلي على السيرفر.
const GATE_COUNT = 6;
const GATE_GAP = 2700;
const GATE_R = 300;
const RUNWAY_R = 300;
const FLY = { maxSpeed: 150, minSpeed: 55, reportMinMs: 150, staleMs: 3500, softSpeed: 115, landY: 70 };

function makeRoute(seed) {
  const rnd = rngFrom((seed ^ 0x9e3779b9) >>> 0);
  const gates = [];
  let x = 0;
  for (let i = 0; i < GATE_COUNT; i++) {
    x = clamp(x + (rnd() * 2 - 1) * 650, -900, 900);
    gates.push({ x: Math.round(x), y: Math.round(70 + rnd() * 120), z: -(i + 1) * GATE_GAP, r: GATE_R });
  }
  const runway = { x: Math.round(clamp(x * 0.4, -400, 400)), y: 8, z: -(GATE_COUNT + 1) * GATE_GAP, r: RUNWAY_R };
  return { gates, runway };
}

function newFlight() {
  return { x: 0, y: 90, z: 0, yaw: 0, speed: 100, throttle: 0.5, reportedAt: 0, gate: 0, hit: 0, landed: '', auto: true, piloted: false };
}

function humanPilot(room, now) {
  return room.crew.find((c) => !c.bot && c.role === 'captain' && !isAway(c, now)) || null;
}

function dist3(a, b) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }

function checkGates(room) {
  const f = room.flight, r = room.route;
  if (!f || f.landed) return;
  while (f.gate < r.gates.length && dist3(f, r.gates[f.gate]) <= r.gates[f.gate].r) {
    f.gate++; f.hit++;
    room.log.push({ t: room.t, kind: 'gate', text: 'عدّينا بوابة ' + f.hit + ' من ' + r.gates.length });
  }
  if (f.gate >= r.gates.length) {
    const rw = r.runway;
    if (Math.hypot(f.x - rw.x, f.z - rw.z) <= rw.r && f.y <= FLY.landY) {
      const soft = f.speed <= FLY.softSpeed;
      f.landed = soft ? 'soft' : 'hard';
      if (!soft) room.integrity = clamp(room.integrity - 30, 0, 100);
      room.log.push({ t: room.t, kind: 'land', text: soft ? 'هبوط ناعم على المدرج' : 'هبوط عنيف' });
    }
  }
}

// طيار آلي: بيتجه للهدف الجاي (بوابة أو مدرج) بسرعة هادية، وبينزل قبل المدرج
function autoStep(room, sec) {
  const f = room.flight, r = room.route;
  if (!f || f.landed) return;
  const target = f.gate < r.gates.length ? r.gates[f.gate] : r.runway;
  const dx = target.x - f.x, dz = target.z - f.z;
  const horiz = Math.hypot(dx, dz) || 1;
  const toRunway = f.gate >= r.gates.length;
  const wantThr = toRunway && horiz < 1500 ? 0.2 : 0.5;
  f.throttle = wantThr;
  const wantSpeed = FLY.minSpeed + (FLY.maxSpeed - FLY.minSpeed) * wantThr;
  f.speed += (wantSpeed - f.speed) * Math.min(1, sec * 1.2);
  const yawWant = Math.atan2(-dx, -dz);
  let dyaw = yawWant - f.yaw; while (dyaw > Math.PI) dyaw -= 2 * Math.PI; while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
  f.yaw += clamp(dyaw, -1.0 * sec, 1.0 * sec);
  const ty = toRunway ? (horiz < 900 ? 30 : 100) : target.y;
  const stepLen = f.speed * sec;
  const climb = clamp(ty - f.y, -stepLen * 0.4, stepLen * 0.4);
  const fl = Math.cos(Math.asin(clamp(climb / Math.max(stepLen, 1), -1, 1)));
  f.x += -Math.sin(f.yaw) * stepLen * fl;
  f.z += -Math.cos(f.yaw) * stepLen * fl;
  f.y = clamp(f.y + climb, 6, 420);
  checkGates(room);
}

function flyReport(room, seat, body, now) {
  const f = room.flight;
  if (!f) return { error: 'not_3d' };
  if (seat.role !== 'captain' || seat.bot) return { error: 'not_pilot' };
  if (f.landed) return { ok: true, ignored: true };
  const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : null; };
  const x = num(body.x, -20000, 20000), y = num(body.y, 0, 450), z = num(body.z, -40000, 20000);
  const speed = num(body.speed, 0, FLY.maxSpeed * 1.15), thr = num(body.throttle, 0, 1), yaw = num(body.yaw, -100, 100);
  if (x === null || y === null || z === null || speed === null || thr === null || yaw === null) return { error: 'bad_flight' };
  const since = f.reportedAt ? now - f.reportedAt : 1000;
  if (since < FLY.reportMinMs) return { ok: true, ignored: true };
  const dt = Math.min(since, 5000) / 1000;
  const moved = dist3(f, { x, y, z });
  // أقصى حركة معقولة: أقصى سرعة × المدة (هامش ٢٥٪) + ثابت صغير للتأخير
  if (f.reportedAt && moved > FLY.maxSpeed * 1.25 * dt + 40) return { error: 'too_fast', resync: true };
  f.x = x; f.y = y; f.z = z; f.yaw = yaw; f.speed = speed; f.throttle = thr;
  f.reportedAt = now; f.auto = false; f.piloted = true;
  checkGates(room);
  room.updatedAt = now;
  return { ok: true };
}

function newRoom(code, seed, now, mode) {
  const room = {
    code, seed, phase: 'lobby', createdAt: now, updatedAt: now,
    startedAt: null, endsAt: null, t: 0, lastTick: now,
    fuel: 100, integrity: 100, cabin: 100, passengers: 12, chutes: 5,
    crew: [], events: [], seq: 0, log: [], outcome: null,
    schedule: scheduleFromSeed(seed, 8), spawned: 0, resolved: 0, helped: 0,
  };
  if (mode === '3d') { room.mode = '3d'; room.route = makeRoute(seed); room.flight = newFlight(); }
  return room;
}

function addPlayer(room, user, role, now = Date.now()) {
  const taken = new Set(room.crew.map((c) => c.role));
  let want = ROLES.includes(role) && !taken.has(role) ? role : ROLES.find((r) => !taken.has(r));
  if (!want) {
    // كل المقاعد مشغولة: لو فيه بوت في الدور المطلوب بيفسح مكانه للاعب حقيقي
    const botSeat = room.crew.find((c) => c.bot && (!ROLES.includes(role) || c.role === role));
    if (!botSeat) return null;
    room.crew = room.crew.filter((c) => c !== botSeat);
    want = botSeat.role;
  }
  const seat = {
    id: user.id, username: user.username, name: user.name || user.username,
    role: want, resolved: 0, joinedAt: now, lastSeen: now,
  };
  room.crew.push(seat);
  return seat;
}

// البوت: مقعد طاقم بيلعب بالكود. اسم ولون ثابتين، وبيحل المهام بتأخير بشري
function addBot(room, role, now) {
  if (room.crew.some((c) => c.role === role)) return null;
  const n = room.crew.filter((c) => c.bot).length;
  const p = BOT_PROFILES[(n + (room.seed % BOT_PROFILES.length)) % BOT_PROFILES.length];
  const seat = {
    id: 'bot:' + room.code + ':' + role, username: 'bot_' + role + '_' + String(room.code).toLowerCase(),
    name: p.name, avatar: p.color, role, resolved: 0, joinedAt: now, lastSeen: now, bot: true,
    tasks: {}, plan: {},
  };
  room.crew.push(seat);
  return seat;
}

function fillBots(room, now = Date.now()) {
  for (const r of ROLES) if (!room.crew.some((c) => c.role === r)) addBot(room, r, now);
  return room.crew.filter((c) => c.bot).length;
}

function botStep(room, now) {
  if (room.phase !== 'flying') return;
  for (const seat of room.crew) {
    if (!seat.bot) continue;
    seat.lastSeen = now;
    seat.plan = seat.plan || {};
    seat.tasks = seat.tasks || {};
    for (const ev of room.events) {
      if (ev.status !== 'open') continue;
      const mine = ev.need === seat.role;
      const humanOnRole = room.crew.some((c) => !c.bot && c.role === ev.need);
      if (!mine && humanOnRole) continue;
      const key = 'r' + ev.id;
      if (seat.plan[key] === undefined) {
        // قرار ثابت من بيانات الحدث: ٨٨٪ يحلها في دوره، ٣٠٪ يساعد زميله
        const roll = (Math.floor(ev.createdAt / 1000) * 2654435761 + seat.role.length * 97 + ev.id.length * 13) % 100;
        const ok = mine ? roll < 88 : roll < 30;
        seat.plan[key] = ok ? room.t + (mine ? 4500 : 8500) + (roll % 6) * 900 : -1;
      }
      const due = seat.plan[key];
      if (due > 0 && room.t >= due) {
        ev.status = 'done';
        ev.resolvedBy = seat.username;
        ev.resolvedAt = room.t;
        room.resolved++;
        seat.resolved++;
        if (!mine) { room.integrity = clamp(room.integrity - 3, 0, 100); room.helped++; }
        room.log.push({ t: room.t, kind: mine ? 'done' : 'help', text: seat.name + ' حلّ ' + ev.label });
        seat.plan[key] = -1;
      }
    }
    const doTask = (name, cond) => {
      const task = TASKS[name];
      if (!cond || task.role !== seat.role) return;
      const used = seat.tasks[name] || { n: 0, at: -Infinity };
      if (used.n >= task.uses || room.t - used.at < task.cooldown * 1000) return;
      const checkKey = name + 'At';
      if (seat.tasks[checkKey] && room.t - seat.tasks[checkKey] < 15000) return;
      seat.tasks[checkKey] = room.t;
      if (task.fuel) room.fuel = clamp(room.fuel + task.fuel, 0, 100);
      if (task.integrity) room.integrity = clamp(room.integrity + task.integrity, 0, 100);
      if (task.cabin) room.cabin = clamp(room.cabin + task.cabin, 0, 100);
      seat.tasks[name] = { n: used.n + 1, at: room.t };
      room.log.push({ t: room.t, kind: 'task', text: seat.name + ' — ' + task.label });
    };
    doTask('refuel', room.fuel < 45);
    doTask('repair', room.integrity < 55);
    doTask('snack', room.cabin < 55);
    doTask('trim', room.fuel < 55);
  }
}

function markSeen(room, userId, now) {
  const seat = room.crew.find((c) => c.id === userId);
  if (seat) seat.lastSeen = now;
  return seat;
}

function isAway(seat, now) { return seat.bot ? false : now - seat.lastSeen > AWAY_MS; }

// ---- المحاكاة ----
function applyTick(room, now) {
  if (room.phase !== 'flying') return;
  let dtMs = now - room.lastTick;
  if (dtMs <= 0) return;
  if (dtMs > 120000) dtMs = 120000;        // أقصى تقدّم في طلب واحد لو الاتصال كان قاطع
  let left = dtMs;
  while (left > 0) {
    const step = Math.min(STEP_MS, left);
    left -= step;
    room.t += step;
    const sec = step / 1000;
    if (room.t >= DURATION_MS) break;

    // أحداث جديدة
    while (room.spawned < room.schedule.length && room.schedule[room.spawned].at <= room.t) {
      const s = room.schedule[room.spawned++];
      const k = KINDS[s.kind];
      room.events.push({
        id: 'e' + (++room.seq), kind: s.kind, label: k.label, need: k.role,
        createdAt: room.t, deadline: room.t + k.deadline * 1000,
        status: 'open', resolvedBy: null, resolvedAt: null,
      });
      room.log.push({ t: room.t, kind: 'event', text: k.label });
    }

    // استهلاك أساسي + أثر الأحداث المفتوحة
    let fuel = 0.20, integrity = 0, cabin = 0;
    if (room.flight) {
      const fl = room.flight;
      const pilot = humanPilot(room, now);
      const stale = !pilot || !fl.reportedAt || now - fl.reportedAt > FLY.staleMs;
      if (stale && !fl.landed) { fl.auto = true; fl.piloted = false; autoStep(room, sec); }
      fuel = 0.20 * (0.55 + 0.9 * fl.throttle);            // كل ما السرعة أعلى الوقود يخلص أسرع
      const nearRunway = fl.gate >= room.route.gates.length && Math.hypot(fl.x - room.route.runway.x, fl.z - room.route.runway.z) < 900;
      if (fl.y < 22 && !nearRunway && !fl.landed) integrity += 1.2;   // طيران واطي قوي
      if (fl.landed) { room.landedAt = room.t; break; }
    }
    for (const ev of room.events) {
      if (ev.status !== 'open') continue;
      const k = KINDS[ev.kind];
      fuel += k.fuelPerSec || 0;
      integrity += k.integrityPerSec || 0;
      cabin += k.cabinPerSec || 0;
    }
    room.fuel = clamp(room.fuel - fuel * sec, 0, 100);
    room.integrity = clamp(room.integrity - integrity * sec, 0, 100);
    room.cabin = clamp(room.cabin - cabin * sec, 0, 100);

    // حدث فات وقته
    for (const ev of room.events) {
      if (ev.status !== 'open' || ev.deadline > room.t) continue;
      const k = KINDS[ev.kind];
      ev.status = 'failed';
      if (k.failFuel) room.fuel = clamp(room.fuel - k.failFuel, 0, 100);
      if (k.failIntegrity) room.integrity = clamp(room.integrity - k.failIntegrity, 0, 100);
      if (k.failCabin) room.cabin = clamp(room.cabin - k.failCabin, 0, 100);
      room.log.push({ t: room.t, kind: 'fail', text: ev.label + ' — محدش لحقها' });
      if (k.chute) {
        room.chutes = Math.max(0, (room.chutes || 0) - 1);
        room.log.push({ t: room.t, kind: 'chute', text: 'الراكب سقط من الطائرة — باراشوت اتصرف' });
      }
    }

    if (room.integrity <= 0 || room.fuel <= 0) break;
  }
  botStep(room, now);
  room.lastTick = now;
  if (room.t >= DURATION_MS || room.integrity <= 0 || room.fuel <= 0 || (room.flight && room.flight.landed)) finish(room);
}

function finish(room) {
  if (room.phase === 'done') return;
  room.phase = 'done';
  room.endedAt = room.lastTick;
  const crashed = room.integrity <= 0;
  const dry = room.fuel <= 0;
  const fl3 = room.flight;
  const win = !crashed && !dry && room.integrity >= 25 && room.fuel >= 4 && (!fl3 || !!fl3.landed);
  const handled = room.events.filter((e) => e.status === 'done').length;
  // الخسارة نفسها حدث فاشل: الطيارة وقعت/الوقود خلص، فمينفعش تظهر «٠ أحداث فاتت» مع «تحطمت الطائرة».
  const failed = room.events.filter((e) => e.status === 'failed').length + (win ? 0 : 1);
  const score = Math.round(
    handled * 120 + room.fuel * 1.5 + room.integrity * 2 + room.cabin * 1.5 + (win ? 200 : 0)
    + (fl3 ? fl3.hit * 150 + (fl3.landed === 'soft' ? 300 : fl3.landed === 'hard' ? 80 : 0) + (fl3.landed ? Math.round(Math.max(0, DURATION_MS - room.t) / 1000 * 1.2) : 0) : 0)
  );
  const stars = !win ? 0 : (room.integrity >= 70 && room.cabin >= 70 ? 3 : room.integrity >= 45 ? 2 : 1);
  room.outcome = {
    win, crashed, dry, score, stars, handled, failed,
    reason: crashed ? 'الطيارة اتضررت جامد' : dry ? 'الوقود خلص' : win ? 'هبوط آمن' : (fl3 && !fl3.landed ? 'الوقت خلص قبل المدرج' : 'هبوط اضطراري'),
    gates: fl3 ? fl3.hit : undefined,
    fuel: Math.round(room.fuel), integrity: Math.round(room.integrity), cabin: Math.round(room.cabin),
  };
  room.log.push({ t: room.t, kind: 'end', text: room.outcome.reason });
}

// ---- أوامر اللاعبين ----
function act(room, user, body, now) {
  const seat = markSeen(room, user.id, now);
  if (!seat) return { error: 'not_in_room' };
  const type = String((body && body.type) || '');
  if (room.phase !== 'flying') return { error: 'not_flying' };
  applyTick(room, now);
  if (room.phase !== 'flying') return { error: 'finished', view: null };

  if (type === 'fly') {
    const out = flyReport(room, seat, body || {}, now);
    if (out.resync) return { ...out, ok: false };
    return out;
  }

  if (type === 'resolve') {
    const ev = room.events.find((e) => e.id === String(body.eventId || ''));
    if (!ev) return { error: 'no_event' };
    if (ev.status !== 'open') return { error: 'event_closed' };
    const onRole = ev.need === seat.role;
    ev.status = 'done';
    ev.resolvedBy = seat.username;
    ev.resolvedAt = room.t;
    room.resolved++;
    seat.resolved++;
    if (!onRole) {
      // مساعدة من غير التخصص: بتنفع، بس بتكلف الطيارة حاجة
      room.integrity = clamp(room.integrity - 3, 0, 100);
      room.helped++;
      room.log.push({ t: room.t, kind: 'help', text: seat.name + ' غطّى ' + ev.label + ' بدل زميله' });
    } else {
      room.log.push({ t: room.t, kind: 'done', text: seat.name + ' حلّ ' + ev.label });
    }
    room.updatedAt = now;
    return { ok: true, onRole };
  }

  const task = TASKS[type];
  if (!task) return { error: 'bad_action' };
  seat.tasks = seat.tasks || {};
  const used = seat.tasks[type] || { n: 0, at: -Infinity };
  if (used.n >= task.uses) return { error: 'no_uses' };
  if (room.t - used.at < task.cooldown * 1000) return { error: 'cooldown' };
  const onRole = task.role === seat.role;
  const gain = onRole ? 1 : 0.5;
  if (task.fuel) room.fuel = clamp(room.fuel + task.fuel * gain, 0, 100);
  if (task.integrity) room.integrity = clamp(room.integrity + task.integrity * gain, 0, 100);
  if (task.cabin) room.cabin = clamp(room.cabin + task.cabin * gain, 0, 100);
  seat.tasks[type] = { n: used.n + 1, at: room.t };
  room.log.push({ t: room.t, kind: 'task', text: seat.name + ' — ' + task.label });
  room.updatedAt = now;
  return { ok: true, onRole };
}

function start(room, now) {
  if (room.phase !== 'lobby') return { error: 'already_started' };
  fillBots(room, now);                       // أي مقعد فاضي ياخده بوت فورًا
  if (room.crew.length < MIN_CREW) return { error: 'need_crew' };
  room.phase = 'flying';
  room.startedAt = now;
  room.endsAt = now + DURATION_MS;
  room.lastTick = now;
  room.t = 0;
  room.log.push({ t: 0, kind: 'start', text: 'الرحلة بدأت' });
  return { ok: true };
}

function view(room, userId, now) {
  const open = room.events.filter((e) => e.status === 'open').map((e) => ({
    id: e.id, kind: e.kind, label: e.label, need: e.need, needLabel: ROLE_LABEL[e.need],
    createdAt: e.createdAt, deadline: e.deadline, leftMs: Math.max(0, e.deadline - room.t),
  }));
  const me = room.crew.find((c) => c.id === userId);
  return {
    ok: true, code: room.code, phase: room.phase, t: room.t, durationMs: DURATION_MS,
    progress: Math.min(1, room.t / DURATION_MS),
    fuel: Math.round(room.fuel * 10) / 10, integrity: Math.round(room.integrity * 10) / 10,
    cabin: Math.round(room.cabin * 10) / 10, passengers: room.passengers,
    events: open, resolved: room.resolved,
    // نقاط حيّة بنفس معادلة النهاية (بدون بونوس الهبوط) — السيرفر هو مصدرها
    score: Math.round(room.resolved * 120 + room.fuel * 1.5 + room.integrity * 2 + room.cabin * 1.5
      + (room.flight ? room.flight.hit * 150 : 0)),
    failed: room.events.filter((e) => e.status === 'failed').length,
    lives: Math.max(0, 3 - room.events.filter((e) => e.status === 'failed').length),
    chutes: typeof room.chutes === 'number' ? room.chutes : 5,
    coins: Math.round(Math.min(50, Math.round((room.resolved * 120 + room.fuel * 1.5 + room.integrity * 2 + room.cabin * 1.5 + (room.flight ? room.flight.hit * 150 : 0)) / 24) + 4)),
    crew: room.crew.map((c) => ({
      username: c.username, name: c.name, role: c.role, roleLabel: ROLE_LABEL[c.role],
      bot: !!c.bot, avatar: c.avatar || null,
      resolved: c.resolved, away: room.phase === 'flying' ? isAway(c, now) : false,
    })),
    me: me ? { username: me.username, role: me.role, roleLabel: ROLE_LABEL[me.role], tasks: me.tasks || {} } : null,
    host: room.crew[0] ? room.crew[0].username : '',
    outcome: room.outcome,
    log: room.log.slice(-6),
    serverNow: now,
    ...(room.flight ? { mode: '3d', route: room.route, flight: { x: Math.round(room.flight.x * 10) / 10, y: Math.round(room.flight.y * 10) / 10, z: Math.round(room.flight.z * 10) / 10, yaw: Math.round(room.flight.yaw * 1000) / 1000, speed: Math.round(room.flight.speed * 10) / 10, throttle: Math.round(room.flight.throttle * 100) / 100, gate: room.flight.gate, hit: room.flight.hit, gates: room.route.gates.length, landed: room.flight.landed, auto: room.flight.auto, piloted: room.flight.piloted } } : {}),
  };
}

module.exports = {
  makeRoute, FLY,
  DURATION_MS, STEP_MS, MAX_CREW, MIN_CREW, ROLES, ROLE_LABEL, KINDS, TASKS, ROOM_TTL_MS,
  newRoom, addPlayer, addBot, fillBots, botStep, markSeen, applyTick, act, start, view, finish, scheduleFromSeed, clamp, BOT_PROFILES,
};
