'use strict';
// ---------- الضوء الأحمر، الأخضر: غرف الأونلاين ----------
// السيرفر هو الحكم: بيولّد جدول النور من بذرة سرّية (مابيتبعتش للعميل أبدًا)، بيمشي الساعة،
// بيحسب تقدّم كل لاعب من المدخلات اللي وصلته، وبيقرر مين خرج ومين كسب. العميل بيبعت مدخلات بس:
// مفيش تقدّم ولا وقت ولا نقط بتيجي من المتصفح.
// Red Light, Green Light online rooms. The server owns the light schedule (from a secret seed that
// never reaches a client), the clock, every player's progress, accusations, eliminations, order and
// the result. Clients send input only.
const rules = require('./rules.js');
const { makeRegistry } = require('../../../src/games/rooms.js');

const TICK_MS = 50;          // ٢٠ خطوة في الثانية
const SNAP_MS = 200;         // ٥ لقطات في الثانية لكل لاعب
const MAX_DT_MS = 250;

const reg = makeRegistry({ codeLen: 4, maxPlayers: rules.MAX_PLAYERS, maxRooms: 200, seatGraceMs: 45000 });

let hooks = { saveResult: function () {} };
function configure(h) { if (h) Object.assign(hooks, h); }

function say(p, msg) {
  if (!p || !p.ws || p.ws.readyState !== 1) return;
  try { p.ws.send(JSON.stringify(msg)); } catch (e) { /* اتقفل */ }
}
function broadcast(room, msg) {
  const raw = JSON.stringify(msg);
  for (const p of room.players) {
    if (!p.ws || p.ws.readyState !== 1) continue;
    try { p.ws.send(raw); } catch (e) { /* اتقفل */ }
  }
}
function me(room, userId) {
  for (const p of room.players) if (p.userId === userId) return p;
  return null;
}
function roomOf(ws) {
  if (!ws || !ws.rlg) return null;
  return reg.byCode(ws.rlg);
}
function sendRoom(room) {
  for (const p of room.players) say(p, roomView(room, p.userId));
}

// ---------- اللي بيتبعت ----------
function roomView(room, youId) {
  return {
    type: 'rlg:room',
    code: room.code,
    phase: room.phase,
    host: room.hostId,
    countdownMs: rules.COUNTDOWN_MS,
    graceMs: room.match ? room.match.graceMs : rules.GRACE_MS,
    you: youId,
    players: room.players.map(p => ({
      seat: p.seat,
      id: p.userId,
      name: p.name || p.username,
      username: p.username,
      ready: !!p.ready,
      connected: !!p.connected,
      host: p.userId === room.hostId,
    })),
  };
}

// اللقطة بتاعة لاعب واحد: حالته هو وتقدّم الباقي — من غير أي جدول نور ولا مواعيد جاية
function tickView(room, p) {
  const m = room.match;
  const out = {
    type: 'rlg:tick',
    phase: room.phase,
    t: Math.round(m.t),
    light: m.light,
    warn: !!m.warned,
    left: Math.max(0, rules.ROUND_MS - Math.round(m.t)),
    me: {
      seat: p.seat,
      tok: m.redToken,
      p: Math.round(p.progress * 1000) / 1000,
      st: Math.round(p.stamina),
      run: p.run,
      out: !!p.out,
      why: p.why || '',
      fin: p.finishedAt >= 0,
      frozen: m.t < p.frozenUntil,
      accused: !!p.accusedThisRed,
    },
    ps: m.players.map(q => ({
      seat: q.seat,
      p: Math.round(q.progress * 1000) / 1000,
      out: !!q.out,
      fin: q.finishedAt >= 0,
    })),
  };
  return out;
}

// ---------- دورة الحياة ----------
function startMatch(room, now) {
  const players = room.players.map(p => ({ id: p.userId, name: p.name || p.username, bot: false }));
  // بذرة النور سرّية (٥٢ بت) ومابتتبعتش أبدًا. بذرة البِرَك منفصلة عنها وبتتبعت للعميل عشان يرسمها،
  // ومفيش أي علاقة بينها وبين مواعيد النور.
  const seed = ((Math.random() * 0x100000000) ^ (Math.random() * 0x100000)) >>> 0;
  const puddleSeed = ((Math.random() * 0x100000000) ^ (Math.random() * 0x100000)) >>> 0;
  room.match = rules.newMatch({ seed: seed, puddleSeed: puddleSeed, players: players, online: true });
  room.input = {};
  for (const p of room.players) room.input[p.seat] = { run: 0, lane: 1, seq: 0, tok: null, frameId: null, recvM: -1, stopClaimM: null };
  room.phase = 'countdown';
  room.startAt = now + rules.COUNTDOWN_MS;
  room.lastStep = 0;
  room.lastSnap = 0;
  console.log('[rlg] start code=' + room.code + ' players=' + room.players.length + ' grace=' + room.match.graceMs);
  broadcast(room, { type: 'rlg:begin', startAt: room.startAt, countdownMs: rules.COUNTDOWN_MS, puddleSeed: puddleSeed, lanes: rules.LANES, graceMs: room.match.graceMs });
  for (const p of room.players) say(p, roomView(room, p.userId));
}

function resetToLobby(room) {
  room.phase = 'lobby';
  room.match = null;
  room.input = {};
  room.startAt = 0;
  for (const p of room.players) p.ready = false;
  for (const p of room.players) say(p, roomView(room, p.userId));
}

function handle(ws, user, data) {
  const type = String((data && data.type) || '');
  if (type === 'rlg:create') {
    const old = reg.roomOfUser(user.id);
    if (old) reg.leave(old.code, user.id);
    const r = reg.create({ userId: user.id, username: user.username, name: user.name, ws: ws });
    if (r.error) return say({ ws: ws }, { type: 'rlg:error', code: r.error });
    ws.rlg = r.room.code;
    console.log('[rlg] create code=' + r.room.code + ' host=' + user.username);
    r.room.phase = 'lobby';
    r.room.match = null;
    r.room.input = {};
    return say(me(r.room, user.id), roomView(r.room, user.id));
  }

  if (type === 'rlg:join') {
    const code = String((data && data.code) || '').trim().toUpperCase();
    const old = reg.roomOfUser(user.id);
    if (old && old.code !== code) reg.leave(old.code, user.id);
    const r = reg.join(code, { userId: user.id, username: user.username, name: user.name, ws: ws });
    if (r.error) return say({ ws: ws }, { type: 'rlg:error', code: r.error });
    ws.rlg = r.room.code;
    const p = r.player;
    if (r.rejoin && r.room.phase === 'play' && r.room.match) {
      // البذرة العامة للبرك بس (مش بذرة النور ولا جدول الإشارات): من غيرها العميل
      // الراجع بيرسم أرض فاضية والسيرفر لسه بيبطّأ اللاعب فيها
      // توكن الأحمر الحالي بيتعاد مع الرجوع: من غيره العميل الراجع بيبعت توكن قديم والسيرفر بيرفضه
      // لحد الأحمر اللي بعده. التوكن مجرد عدّاد للأحمر الحالي، مش أي معلومة عن جدول النور.
      say(p, { type: 'rlg:resume', code: r.room.code, puddleSeed: r.room.match.puddleSeed, lanes: rules.LANES, graceMs: r.room.match.graceMs, tok: r.room.match.redToken, seq: (r.room.input[p.seat] || {}).seq || 0 });
      say(p, tickView(r.room, r.room.match.players[p.seat] || { seat: p.seat, progress: 0, stamina: 0, run: 0, out: true, finishedAt: -1 }));
    }
    return sendRoom(r.room);
  }

  const room = roomOf(ws);
  if (!room) return;
  const p = me(room, user.id);
  if (!p) return;

  if (type === 'rlg:ready') {
    if (room.phase !== 'lobby') return;
    p.ready = !!(data && data.ready);
    return sendRoom(room);
  }

  if (type === 'rlg:start') {
    if (room.phase !== 'lobby') return say(p, { type: 'rlg:error', code: 'already_started' });
    if (room.hostId !== user.id) return say(p, { type: 'rlg:error', code: 'not_host' });
    const ready = room.players.filter(x => x.ready && x.connected).length;
    if (room.players.length < 2) return say(p, { type: 'rlg:error', code: 'need_players' });
    if (ready < 2) return say(p, { type: 'rlg:error', code: 'need_ready' });
    return startMatch(room, Date.now());
  }

  if (type === 'rlg:in') {
    if (room.phase !== 'play' || !room.match) return;
    const m = room.match;
    if (m.over) return;
    const slot = room.input[p.seat];
    if (!slot) return;
    // إطار الأونلاين لازم يكون كامل: رقم إطار موجب، ترتيب موجب وأحدث من اللي اتقبل، وتوكن الأحمر الحالي.
    // مفيش تعويض ولا استنتاج: الإطار الناقص أو القديم بيترمي زي ما هو، ومابيغيّرش أي حالة ولا بيمشي اللاعب.
    // فحص نوع صريح من غير أي تحويل: id و seq لازم أعداد صحيحة، tok و ts أعداد محدودة.
    // مفيش Number() على المدخلات، ولا قيم افتراضية، ولا فحص بالصدق/الكذب.
    const frameId = data.id;
    const seq = data.seq;
    const tok = data.tok;
    if (!Number.isInteger(frameId) || frameId <= 0) return say(p, { type: 'rlg:reject', id: null, code: 'bad_frame_id' });
    if (!Number.isInteger(seq) || seq <= 0 || seq <= (slot.seq || 0)) return say(p, { type: 'rlg:reject', id: frameId, code: 'bad_seq' });
    if (typeof tok !== 'number' || !Number.isFinite(tok) || tok !== m.redToken) return say(p, { type: 'rlg:reject', id: frameId, code: 'stale_tok' });
    slot.seq = seq;
    slot.tok = tok;
    slot.frameId = frameId;
    slot.run = (data.run === 1 || data.run === true) ? 1 : 0;
    if (Number.isInteger(data.lane) && data.lane >= 0 && data.lane < rules.LANES) slot.lane = data.lane;
    slot.recvM = m.t;
    if (slot.run === 0) {
      const ts = data.ts;
      slot.stopClaimM = (typeof ts === 'number' && Number.isFinite(ts)) ? (m.t - (Date.now() - ts)) : m.t;
      // وصلت: إقرار استلام بس، مش حكم إن الوقفة آمنة (الحكم بييجي في rlg:safe)
      say(p, { type: 'rlg:ack', id: slot.frameId, tok: slot.tok, seq: slot.seq });
    } else {
      slot.stopClaimM = null;
    }
    return;
  }

  if (type === 'rlg:accuse') {
    if (room.phase !== 'play' || !room.match) return;
    const m = room.match;
    const to = data.to;
    if (!Number.isInteger(to)) return;
    const res = rules.accuse(m, p.seat, to);
    const target = room.players.find(x => x.seat === to);
    broadcast(room, {
      type: 'rlg:judge', by: p.seat, to: to,
      ok: !!res.ok, pending: !!res.pending, reason: res.reason || '',
      byName: p.name || p.username,
      toName: target ? (target.name || target.username) : '',
    });
    if (res.ok && res.event) broadcast(room, { type: 'rlg:out', seat: to, why: 'accused', name: target ? (target.name || target.username) : '' });
    return;
  }

  if (type === 'rlg:again') {
    if (room.hostId !== user.id) return say(p, { type: 'rlg:error', code: 'not_host' });
    if (room.phase !== 'over') return;
    return resetToLobby(room);
  }

  if (type === 'rlg:sync') {
    // ساعة السيرفر: العميل بيستخدمها لعرض العدّ التنازلي بس، مش للحكم
    return say(p, { type: 'rlg:sync', at: Number(data.at) || 0, now: Date.now() });
  }

  if (type === 'rlg:leave') {
    ws.rlg = null;
    reg.leave(room.code, user.id);
    return sendRoom(room);
  }
}

// ---------- الساعة ----------
function tick(nowMs) {
  const now = nowMs || Date.now();
  reg.sweep(now);
  for (const room of reg.rooms.values()) {
    if (room.phase === 'countdown') {
      if (now >= room.startAt) {
        room.phase = 'play';
        room.lastStep = now;
        room.lastSnap = 0;
        for (const p of room.players) say(p, { type: 'rlg:live' });
      }
      continue;
    }
    if (room.phase !== 'play' || !room.match) continue;
    const m = room.match;
    const dt = Math.min(MAX_DT_MS, Math.max(0, now - room.lastStep));
    room.lastStep = now;

    let events = [];
    try { events = rules.step(m, dt, room.input); } catch (e) { events = []; }

    for (const ev of events) {
      if (ev.kind === 'light') broadcast(room, { type: 'rlg:light', state: ev.state, tok: ev.tok });
      else if (ev.kind === 'warn') broadcast(room, { type: 'rlg:warn' });
      else if (ev.kind === 'out') {
        const pl = room.players.find(x => x.seat === ev.seat);
        broadcast(room, { type: 'rlg:out', seat: ev.seat, why: ev.why, name: pl ? (pl.name || pl.username) : '', ev: ev.ev || null });
      } else if (ev.kind === 'accuse-ok' || ev.kind === 'accuse-wrong') {
        const a = room.players.find(x => x.seat === ev.by), b = room.players.find(x => x.seat === ev.to);
        broadcast(room, {
          type: 'rlg:judge', by: ev.by, to: ev.to, ok: ev.kind === 'accuse-ok', pending: false,
          reason: ev.kind === 'accuse-ok' ? 'confirmed' : 'wrong',
          byName: a ? (a.name || a.username) : '', toName: b ? (b.name || b.username) : '',
          ev: ev.ev || null,
        });
      }
    }

    // حكم السيرفر إن الوقفة جوه السماحية: رسالة منفصلة عن rlg:ack
    for (const p of room.players) {
      const mp = m.players[p.seat];
      if (!mp || !mp.stopCreditedThisRed) continue;
      if (!room.safeSent) room.safeSent = {};
      if (room.safeSent[p.seat] === m.redToken) continue;
      room.safeSent[p.seat] = m.redToken;
      say(p, { type: 'rlg:safe', tok: m.redToken, ev: mp.evidence || null });
    }

    if (now - room.lastSnap >= SNAP_MS) {
      room.lastSnap = now;
      for (const p of room.players) {
        const mp = m.players[p.seat];
        if (!mp) continue;
        say(p, tickView(room, mp));
      }
    }

    if (m.over) {
      room.phase = 'over';
      const results = rules.results(m);
      broadcast(room, { type: 'rlg:end', results: results, order: m.order.map(o => o.seat) });
      try {
        // بنبعت الـ userId للسيرفر بس (مش للعملاء) عشان الدفع في المحفظة
        hooks.saveResult(room.code, results.map((r) => {
          const pl = room.players.find((x) => x.seat === r.seat) || {};
          return { seat: r.seat, place: r.place, out: r.out, timeMs: r.timeMs, userId: pl.userId };
        }));
      } catch (e) { /* مش شرط */ }
    }
  }
}

// سوكيت اتقفل: المقعد بيفضل ٤٥ ثانية (makeRegistry.seatGraceMs) ويرجع بنفس الحساب
function leaveRoom(ws, userId, why) {
  const room = roomOf(ws);
  if (!room) return;
  const p = me(room, userId);
  const seat = p ? p.seat : -1;
  ws.rlg = null;
  reg.leave(room.code, userId);
  // اللي اتقطع: مدخلاته بتتصفّر عشان مايخرجش وهو مش موجود
  if (room.input && room.input[seat]) { room.input[seat].run = 0; }
  broadcast(room, { type: 'rlg:peer', seat: seat, left: true, why: why || 'closed', name: p ? (p.name || p.username) : '' });
  sendRoom(room);
}

module.exports = {
  handle, tick, leaveRoom, configure, roomView, tickView,
  TICK_MS, SNAP_MS,
  _reg: reg,
};
