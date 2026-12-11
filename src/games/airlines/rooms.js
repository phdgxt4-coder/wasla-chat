'use strict';
// غرف «طيران وصلة»: مسار واحد بعدد بوابات واحد بيتولد على السيرفر، والاتنين بيطيروه.
// السيرفر هو اللي بيحدد المسار والنتيجة، فالغرفة بتتقارن على نفس الشروط بالظبط.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 4;
const ROOM_TTL_MS = 15 * 60 * 1000;
const GATES = 6;
const W = 390, H = 620, GATE_GAP = 214;

const rooms = new Map();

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

// نفس مسار اللعبة الفردي بالظبط، بس بيتولد من بذرة ثابتة عشان الاتنين يطيروا نفس البوابات
function gatesFromSeed(seed) {
  const rnd = rngFrom(seed);
  const out = [];
  let x = W * 0.72;
  let prev = H / 2;
  for (let i = 0; i < GATES; i++) {
    const gap = GATE_GAP - i * 10;
    const lo = Math.max(150, prev - 90), hi = Math.min(H - 150, prev + 90);
    const cy = Math.round(lo + rnd() * Math.max(1, hi - lo));
    out.push({ x: Math.round(x), cy, gap, hit: false });
    prev = cy;
    x += W * 0.78;
  }
  out.push({ x: Math.round(x), cy: H - 120, gap: 999, hit: false, runway: true });
  return out;
}

function newCode() {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LEN; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
  return '';
}

function sweep(now) {
  for (const [code, room] of rooms) {
    if (now - room.updatedAt > ROOM_TTL_MS) rooms.delete(code);
  }
}

function create(user) {
  const now = Date.now();
  sweep(now);
  // اللاعب في غرفة واحدة بس
  for (const [code, room] of rooms) {
    if (room.players.some((p) => p.id === user.id)) rooms.delete(code);
  }
  const code = newCode();
  if (!code) return { error: 'busy' };
  const seed = Math.floor(Math.random() * 0xFFFFFFFF) >>> 0;
  const room = {
    code, seed, gates: gatesFromSeed(seed), createdAt: now, updatedAt: now,
    players: [{ id: user.id, username: user.username, name: user.name || user.username, score: null, gates: 0, landed: false, done: false }],
  };
  rooms.set(code, room);
  return { room };
}

function join(code, user) {
  const now = Date.now();
  sweep(now);
  const room = rooms.get(String(code || '').trim().toUpperCase());
  if (!room) return { error: 'not_found' };
  if (room.players.some((p) => p.id === user.id)) { room.updatedAt = now; return { room }; }
  if (room.players.length >= 2) return { error: 'full' };
  room.players.push({ id: user.id, username: user.username, name: user.name || user.username, score: null, gates: 0, landed: false, done: false });
  room.updatedAt = now;
  return { room };
}

function view(room) {
  const players = room.players.map((p) => ({ username: p.username, name: p.name, score: p.score, gates: p.gates, landed: p.landed, done: p.done }));
  const done = players.filter((p) => p.done);
  let winner = null;
  if (done.length === 2) {
    const [a, b] = players;
    winner = a.score === b.score ? null : (a.score > b.score ? a.username : b.username);
  }
  return {
    ok: true, code: room.code, seed: room.seed, gates: room.gates,
    status: players.length < 2 ? 'waiting' : (done.length === 2 ? 'done' : 'racing'),
    players, winner,
  };
}

module.exports = { create, join, view, gatesFromSeed, rooms, GATES };
