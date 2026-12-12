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

function newRoom(code, seed, now) {
  return {
    code, seed, phase: 'lobby', createdAt: now, updatedAt: now,
    startedAt: null, endsAt: null, t: 0, lastTick: now,
    fuel: 100, integrity: 100, cabin: 100, passengers: 12,
    crew: [], events: [], seq: 0, log: [], outcome: null,
    schedule: scheduleFromSeed(seed, 8), spawned: 0, resolved: 0, helped: 0,
  };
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
    }

    if (room.integrity <= 0 || room.fuel <= 0) break;
  }
  botStep(room, now);
  room.lastTick = now;
  if (room.t >= DURATION_MS || room.integrity <= 0 || room.fuel <= 0) finish(room);
}

function finish(room) {
  if (room.phase === 'done') return;
  room.phase = 'done';
  room.endedAt = room.lastTick;
  const crashed = room.integrity <= 0;
  const dry = room.fuel <= 0;
  const win = !crashed && !dry && room.integrity >= 25 && room.fuel >= 4;
  const handled = room.events.filter((e) => e.status === 'done').length;
  const failed = room.events.filter((e) => e.status === 'failed').length;
  const score = Math.round(
    handled * 120 + room.fuel * 1.5 + room.integrity * 2 + room.cabin * 1.5 + (win ? 200 : 0)
  );
  const stars = !win ? 0 : (room.integrity >= 70 && room.cabin >= 70 ? 3 : room.integrity >= 45 ? 2 : 1);
  room.outcome = {
    win, crashed, dry, score, stars, handled, failed,
    reason: crashed ? 'الطيارة اتضررت جامد' : dry ? 'الوقود خلص' : win ? 'هبوط آمن' : 'هبوط اضطراري',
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
  };
}

module.exports = {
  DURATION_MS, STEP_MS, MAX_CREW, MIN_CREW, ROLES, ROLE_LABEL, KINDS, TASKS, ROOM_TTL_MS,
  newRoom, addPlayer, addBot, fillBots, botStep, markSeen, applyTick, act, start, view, finish, scheduleFromSeed, clamp, BOT_PROFILES,
};
