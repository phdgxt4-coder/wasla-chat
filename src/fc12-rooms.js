// غرف ماتش FC 1/2 أونلاين: اتنين بس في الغرفة، والسيرفر هو اللي بيلعب الماتش.
// FC 1/2 online rooms: two players per room, and the server runs the match itself,
// so the result comes from the server and a client cannot fake a win.
const sim = require('../public/games/fc12/sim.js');

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // من غير 0/O/1/I
const CODE_LEN = 4;
const MAX_ROOMS = 300;
const ROOM_TTL_MS = 15 * 60 * 1000;      // غرفة فاضية بتتشال بعد ربع ساعة
const TICK_MS = 50;                      // ٢٠ خطوة في الثانية على السيرفر
const SNAP_EVERY_MS = 100;               // ١٠ سنابشوت في الثانية للاعبين
const MAX_CATCHUP_S = 0.25;

const rooms = new Map();                 // code -> room

function normInput(src) {
  const n = v => (typeof v === 'number' && isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
  const flag = v => (v === 1 || v === true ? true : false);
  return {
    jx: n(src && src.jx), jz: n(src && src.jz),
    sprint: flag(src && src.sprint),
    pass: flag(src && src.pass),
    through: flag(src && src.through),
    shoot: src && typeof src.shoot === 'number' && isFinite(src.shoot) ? Math.max(0, Math.min(1, src.shoot)) : 0,
  };
}

function newCode() {
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LEN; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
  return null;
}

function sweep(now) {
  for (const [code, room] of rooms) {
    const empty = room.sides.every(s => !s);
    if (empty && now - room.updatedAt > 30000) rooms.delete(code);
    else if (now - room.updatedAt > ROOM_TTL_MS) rooms.delete(code);
  }
}

// نفس اللاعب ميتحجزش أكتر من مقعد: بيسيب أي غرفة قديمة قبل ما يدخل غيرها،
// عشان الغرفة القديمة ما تفضلش محجوزة على الفاضي (مقعد يتيم لحد ما تنتهي).
function vacate(user, now, exceptCode) {
  const left = [];
  for (const room of rooms.values()) {
    if (room.code === exceptCode) continue;
    let vacated = false;
    for (let i = 0; i < 2; i++) if (room.sides[i] && room.sides[i].userId === user.userId) { room.sides[i] = null; vacated = true; }
    if (vacated) { room.updatedAt = now || Date.now(); left.push(room); }
  }
  return left;
}

function create(user, now) {
  if (rooms.size >= MAX_ROOMS) return { error: 'busy' };
  sweep(now || Date.now());
  const left = vacate(user, now, null);
  const code = newCode();
  if (!code) return { error: 'busy' };
  const room = {
    code, createdAt: now || Date.now(), updatedAt: now || Date.now(),
    sides: [{ userId: user.userId, username: user.username }, null],
    state: null, started: false, over: false, result: null,
    inputs: [normInput(null), normInput(null)],
    lastStep: 0, lastSnap: 0, goalsSeen: [0, 0],
  };
  rooms.set(code, room);
  return { room, left };
}

function join(code, user, now) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) return { error: 'no_room' };
  const side = room.sides.findIndex(s => s && s.userId === user.userId);
  if (side >= 0) return { room, side };                       // نفس اللاعب رجع
  if (room.sides[1]) return { error: 'full' };
  const left = vacate(user, now, room.code);
  room.sides[1] = { userId: user.userId, username: user.username };
  room.updatedAt = now || Date.now();
  start(room, now || Date.now());
  return { room, side: 1, left };
}

function start(room, now) {
  room.state = sim.create();
  room.state.twoHuman = true;
  sim.kickoff(room.state, true);
  room.started = true; room.over = false; room.result = null;
  room.inputs = [normInput(null), normInput(null)];
  room.lastStep = now; room.lastSnap = 0;
  room.goalsSeen = [0, 0];
}

function leave(code, userId) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) return null;
  for (let i = 0; i < 2; i++) if (room.sides[i] && room.sides[i].userId === userId) room.sides[i] = null;
  room.updatedAt = Date.now();
  return room;
}

function sideOf(room, userId) {
  for (let i = 0; i < 2; i++) if (room.sides[i] && room.sides[i].userId === userId) return i;
  return -1;
}

function setInput(code, userId, raw) {
  const room = rooms.get(String(code || '').toUpperCase());
  if (!room) return { error: 'no_room' };
  const side = sideOf(room, userId);
  if (side < 0) return { error: 'not_in_room' };
  const prev = room.inputs[side];
  const next = normInput(raw);
  // الأحداث اللي بتحصل مرة واحدة (شوت/تمرير/بينية) بتتجمع لو وصلت بين تكتين
  next.pass = next.pass || prev.pass;
  next.through = next.through || prev.through;
  next.shoot = Math.max(next.shoot, prev.shoot);
  room.inputs[side] = next;
  room.updatedAt = Date.now();
  return { room, side };
}

function applyInputs(room) {
  const s = room.state;
  if (!s) return;
  s.joy.x = room.inputs[0].jx; s.joy.z = room.inputs[0].jz; s.sprint = room.inputs[0].sprint;
  s.joy2.x = room.inputs[1].jx; s.joy2.z = room.inputs[1].jz; s.sprint2 = room.inputs[1].sprint;
  for (let side = 0; side < 2; side++) {
    const inp = room.inputs[side];
    if (inp.shoot > 0) {
      s.charge = inp.shoot;
      sim.kick(s, side, 'shoot');
      inp.shoot = 0;
    } else if (inp.pass) {
      sim.kick(s, side, 'pass');
      inp.pass = false;
    } else if (inp.through) {
      sim.kick(s, side, 'through');
      inp.through = false;
    }
  }
}

function packState(room) {
  const s = room.state;
  const players = [];
  for (const p of s.team.concat(s.foes)) {
    players.push(Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100, Math.round(p.face * 100) / 100);
  }
  let owner = -1;
  if (s.owner) {
    const idx = s.team.indexOf(s.owner);
    owner = idx >= 0 ? idx : 11 + s.foes.indexOf(s.owner);
  }
  return {
    t: 'fc12:snap', c: room.code,
    sc: [s.score.you, s.score.ai],
    tm: Math.round(s.time * 10) / 10,
    b: [Math.round(s.ball.x * 100) / 100, Math.round(s.ball.y * 100) / 100, Math.round(s.ball.z * 100) / 100],
    p: players,
    o: owner,
    fl: s.flashT > 0 ? s.flash : 0,
    ov: s.over ? 1 : 0,
  };
}

// بيمشي كل الغرف. بيرجّع رسايل جاهزة للسيرفر يبعتها.
function tick(now) {
  const out = [];
  sweep(now);
  for (const room of rooms.values()) {
    if (!room.started || !room.state) continue;
    const s = room.state;
    if (room.over) {
      if (now - room.lastSnap >= 1000) { room.lastSnap = now; out.push({ room, data: { t: 'fc12:end', c: room.code, sc: [room.result.s0, room.result.s1], w: room.result.winner } }); }
      continue;
    }
    if (!room.lastStep) room.lastStep = now;
    let dtTotal = Math.min(MAX_CATCHUP_S, (now - room.lastStep) / 1000);
    room.lastStep = now;
    applyInputs(room);
    while (dtTotal > 0) {
      const h = Math.min(1 / 60, dtTotal);
      sim.step(s, h, { snd: function () {} });
      dtTotal -= h;
    }
    if (s.over && !room.over) {
      room.over = true;
      room.result = { s0: s.score.you, s1: s.score.ai, winner: s.score.you > s.score.ai ? 0 : s.score.ai > s.score.you ? 1 : null };
      out.push({ room, data: { t: 'fc12:end', c: room.code, sc: [room.result.s0, room.result.s1], w: room.result.winner } });
      room.lastSnap = now;
      continue;
    }
    if (now - room.lastSnap >= SNAP_EVERY_MS) { room.lastSnap = now; out.push({ room, data: packState(room) }); }
  }
  return out;
}

module.exports = {
  create, join, leave, setInput, sideOf, tick, packState,
  _rooms: rooms, _sim: sim, CODE_LEN, TICK_MS,
};
