'use strict';
// ---------- ارسم وخمّن (أونلاين) ----------
// السيرفر هو الحكم: هو اللي بيختار الكلمات، بيدوّر الأدوار، بيحسب الوقت والنقط، وبيقرر مين خمّن صح.
// الراسم بس هو اللي بياخد الكلمة، والباقي بيشوفوا الشرطات. مفيش حاجة النتيجة بتعتمد على كلام المتصفح.
// Draw & Guess online: the server picks the words, rotates turns, owns the clock and the scores,
// and decides who guessed right. Only the drawer ever receives the word; guessers get the mask.
const engine = require('../../public/games/dg/engine.js');
const { makeRegistry } = require('./rooms.js');

const ROUNDS_MIN = 3;
const ROUNDS_MAX = 8;
const CHOOSE_MS = 15000;
const DRAW_MS = 60000;
const REVEAL_MS = 6000;
const TICK_MS = 250;
const MAX_STROKES = 1500;
const MAX_POINTS_PER_MSG = 400;
const GUESS_MIN_GAP_MS = 700;
const GUESS_MAX_LEN = 48;

const reg = makeRegistry({ codeLen: 4, maxPlayers: 8, maxRooms: 200, seatGraceMs: 45000 });

let hooks = { saveResult: function () {} };
function configure(h) { if (h) Object.assign(hooks, h); }

function say(p, msg) {
  if (!p || !p.ws || p.ws.readyState !== 1) return;
  try { p.ws.send(JSON.stringify(msg)); } catch (e) { /* اتقفل */ }
}

function broadcast(room, msg, exceptUserId) {
  const raw = JSON.stringify(msg);
  for (const p of room.players) {
    if (exceptUserId && p.userId === exceptUserId) continue;
    if (!p.ws || p.ws.readyState !== 1) continue;
    try { p.ws.send(raw); } catch (e) { /* اتقفل */ }
  }
}

function byName(room, username) {
  for (const p of room.players) if (p.username === username) return p;
  return null;
}

function scores(room) {
  return room.players.map(p => ({ username: p.username, name: p.name, score: p.score, connected: !!p.connected }));
}

function roomView(room) {
  return {
    type: 'dg:room',
    code: room.code,
    phase: room.phase,
    host: (room.players.find(p => p.userId === room.hostId) || {}).username || '',
    round: room.round,
    rounds: room.rounds,
    players: room.players.map(p => ({
      username: p.username, name: p.name, score: p.score,
      ready: !!p.ready, connected: !!p.connected, seat: p.seat,
      drawer: room.phase !== 'lobby' && room.phase !== 'over' && p.seat === room.drawerSeat,
    })),
  };
}

function sendRoom(room) { broadcast(room, roomView(room)); }

function guesserCount(room) { return Math.max(0, room.players.length - 1); }

function turnView(room) {
  const drawer = room.players[room.drawerSeat];
  return {
    type: 'dg:turn',
    phase: room.phase,
    round: room.round,
    rounds: room.rounds,
    drawer: drawer ? drawer.username : '',
    category: room.category || '',
    length: room.word ? room.word.length : 0,
    mask: room.word ? engine.maskWord(room.word, room.revealed) : '',
    left: Math.max(0, room.deadline - Date.now()),
    duration: room.phase === 'draw' ? DRAW_MS : room.phase === 'choose' ? CHOOSE_MS : REVEAL_MS,
  };
}

function startMatch(room) {
  room.phase = 'lobby';
  room.round = 0;
  room.rounds = Math.max(ROUNDS_MIN, Math.min(ROUNDS_MAX, room.players.length));
  room.drawerSeat = Math.floor(Math.random() * room.players.length);
  room.word = null; room.revealed = []; room.category = '';
  room.strokes = []; room.strokeSeq = 0; room.redo = [];
  room.roundCorrect = []; room.lastWord = null; room.gains = [];
  for (const p of room.players) { p.score = 0; p.ready = false; p.lastGuessAt = 0; }
}

function beginChoose(room) {
  room.phase = 'choose';
  room.round += 1;
  room.strokes = []; room.strokeSeq = 0; room.redo = [];
  room.revealed = []; room.roundCorrect = []; room.gains = []; room.category = '';
  room.choices = engine.wordChoices(3, { last: room.lastWord });
  room.deadline = Date.now() + CHOOSE_MS;
  const drawer = room.players[room.drawerSeat];
  broadcast(room, turnView(room));
  say(drawer, { type: 'dg:choose', words: room.choices, left: CHOOSE_MS, round: room.round, rounds: room.rounds });
}

function beginDraw(room, word) {
  const item = engine.BY_WORD.get(engine.norm(word));
  room.phase = 'draw';
  room.word = word;
  room.category = item ? item.cat : '';
  room.lastWord = word;
  room.choices = null;
  room.revealed = [];
  room.roundCorrect = [];
  room.gains = [];
  room.strokes = []; room.strokeSeq = 0; room.redo = [];
  room.deadline = Date.now() + DRAW_MS;
  room.phaseStart = Date.now();
  room.hintAt = [0.42, 0.62, 0.8, 0.92];
  room.hintsUsed = 0;
  const drawer = room.players[room.drawerSeat];
  broadcast(room, turnView(room));
  broadcast(room, { type: 'dg:board', ops: [] });
  // الراسم بس هو اللي بيشوف الكلمة
  if (drawer) say(drawer, { type: 'dg:word', word, category: room.category, left: DRAW_MS });
  sendRoom(room);
}

function endRound(room, why) {
  if (room.phase !== 'draw') return;
  const drawer = room.players[room.drawerSeat];
  const correct = room.roundCorrect.length;
  const gained = engine.drawerPoints(correct, guesserCount(room));
  if (drawer && gained) drawer.score += gained;
  room.phase = 'reveal';
  room.deadline = Date.now() + REVEAL_MS;
  // تاريخ الجولات لشاشة النتيجة: مين رسم إيه ومين عرفها
  room.history = room.history || [];
  room.history.push({
    round: room.round,
    word: room.word || '',
    drawer: drawer ? drawer.username : '',
    drawerName: drawer ? drawer.name : '',
    guessers: room.roundCorrect.map(id => {
      const pl = room.players.find(x => x.userId === id);
      return pl ? { username: pl.username, name: pl.name } : { username: String(id), name: String(id) };
    }),
  });
  const gains = room.gains.slice();
  if (drawer && gained) gains.push({ username: drawer.username, points: gained, drawer: true });
  room.gains = gains;
  broadcast(room, {
    type: 'dg:roundend', word: room.word, why: why || 'time', drawer: drawer ? drawer.username : '',
    gains, scores: scores(room), round: room.round, rounds: room.rounds,
  });
  sendRoom(room);
}

function nextRound(room) {
  if (room.round >= room.rounds) return finish(room);
  room.drawerSeat = (room.drawerSeat + 1) % room.players.length;
  beginChoose(room);
}

function finish(room) {
  room.phase = 'over';
  room.word = null;
  room.deadline = 0;
  const table = scores(room).sort((a, b) => b.score - a.score);
  broadcast(room, { type: 'dg:over', scores: table, rounds: room.rounds, history: room.history || [] });
  sendRoom(room);
  try {
    hooks.saveResult(room.players.map(p => ({
      userId: p.userId, score: p.score,
      place: table.findIndex(t => t.username === p.username) + 1,
      players: room.players.length,
      roomCode: room.code,
    })));
  } catch (e) { /* الإحصائيات مش هتوقف الماتش */ }
}

// ---------- الرسايل ----------
function handle(ws, me, data) {
  const t = data && data.type;
  if (typeof t !== 'string' || t.indexOf('dg:') !== 0) return;

  if (t === 'dg:create') {
    leaveRoom(ws, me.id, 'new_room');
    const r = reg.create({ userId: me.id, username: me.username, name: me.name, ws });
    if (r.error) return say({ ws }, { type: 'dg:err', code: r.error });
    const room = r.room;
    startMatch(room);
    room.phase = 'lobby';
    say(room.players[0], roomView(room));
    say(room.players[0], { type: 'dg:info', code: room.code });
    return;
  }

  if (t === 'dg:join') {
    const code = String(data.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length !== reg.opts.codeLen) return say({ ws }, { type: 'dg:err', code: 'no_room' });
    const current = reg.roomOfUser(me.id);
    if (current && current.code !== code) leaveRoom(ws, me.id, 'new_room');
    const r = reg.join(code, { userId: me.id, username: me.username, name: me.name, ws });
    if (r.error) return say({ ws }, { type: 'dg:err', code: r.error });
    const room = r.room;
    const p = r.player;
    p.ws = ws; p.connected = true; p.leftAt = 0;
    if (!p.ready && room.phase === 'lobby') p.ready = false;
    if (room.phase === 'lobby' || room.phase === 'over') startIfEmpty();
    say(p, roomView(room));
    if (room.phase === 'draw' || room.phase === 'choose' || room.phase === 'reveal') {
      say(p, turnView(room));
      if (room.phase === 'draw') {
        say(p, { type: 'dg:board', ops: room.strokes });
        if (p.seat === room.drawerSeat && room.word) say(p, { type: 'dg:word', word: room.word, category: room.category, left: Math.max(0, room.deadline - Date.now()) });
        else say(p, { type: 'dg:hint', mask: engine.maskWord(room.word, room.revealed) });
      }
      if (room.phase === 'choose' && p.seat === room.drawerSeat && room.choices) {
        say(p, { type: 'dg:choose', words: room.choices, left: Math.max(0, room.deadline - Date.now()), round: room.round, rounds: room.rounds });
      }
    }
    broadcast(room, { type: 'dg:info', joined: p.username }, me.id);
    sendRoom(room);
    return;
  }

  const room = reg.roomOfUser(me.id);
  if (!room) return say({ ws }, { type: 'dg:err', code: 'no_room' });
  const p = reg.playerIn(room, me.id);
  if (!p) return say({ ws }, { type: 'dg:err', code: 'no_room' });
  p.ws = ws; p.connected = true; p.leftAt = 0;
  room.updatedAt = Date.now();

  if (t === 'dg:leave') { leaveRoom(ws, me.id, 'left'); return; }

  if (t === 'dg:ready') {
    if (room.phase !== 'lobby') return;
    p.ready = !p.ready;
    sendRoom(room);
    return;
  }

  if (t === 'dg:start') {
    if (room.hostId !== me.id) return say(p, { type: 'dg:err', code: 'not_host' });
    if (room.phase !== 'lobby') return say(p, { type: 'dg:err', code: 'already_started' });
    if (room.players.filter(x => x.connected).length < 2) return say(p, { type: 'dg:err', code: 'need_players' });
    startMatch(room);
    broadcast(room, { type: 'dg:start' });
    sendRoom(room);
    beginChoose(room);
    return;
  }

  if (t === 'dg:again') {
    if (room.hostId !== me.id) return say(p, { type: 'dg:err', code: 'not_host' });
    if (room.phase !== 'over') return;
    startMatch(room);
    broadcast(room, { type: 'dg:start' });
    sendRoom(room);
    beginChoose(room);
    return;
  }

  if (t === 'dg:pick') {
    if (room.phase !== 'choose' || p.seat !== room.drawerSeat) return say(p, { type: 'dg:err', code: 'not_drawer' });
    const word = String(data.word || '');
    if (!room.choices || room.choices.indexOf(word) < 0) return say(p, { type: 'dg:err', code: 'bad_word' });
    beginDraw(room, word);
    return;
  }

  if (t === 'dg:guess') {
    if (room.phase !== 'draw') return say(p, { type: 'dg:err', code: 'not_now' });
    if (p.seat === room.drawerSeat) return say(p, { type: 'dg:err', code: 'drawer_cannot_guess' });
    if (room.roundCorrect.indexOf(me.id) >= 0) return say(p, { type: 'dg:err', code: 'already_right' });
    const now = Date.now();
    if (now - (p.lastGuessAt || 0) < GUESS_MIN_GAP_MS) return;
    p.lastGuessAt = now;
    const text = String(data.text || '').slice(0, GUESS_MAX_LEN).replace(/[\r\n\t]+/g, ' ').trim();
    if (!text) return;
    if (engine.isCorrect(text, room.word)) {
      const order = room.roundCorrect.length;
      const left = Math.max(0, room.deadline - now);
      const points = engine.guesserPoints(left, DRAW_MS, order);
      p.score += points;
      room.roundCorrect.push(me.id);
      room.gains.push({ username: p.username, points });
      broadcast(room, { type: 'dg:correct', username: p.username, order, points, scores: scores(room) });
      sendRoom(room);
      if (room.roundCorrect.length >= guesserCount(room)) endRound(room, 'all');
      return;
    }
    // «قربت»: إشارة للخمّان نفسه بس، من غير ما الباقي يعرف حاجة عن الكلمة
    const near = engine.closeness(text, room.word);
    if (near >= 2) say(p, { type: 'dg:close', level: near });
    broadcast(room, { type: 'dg:chat', username: p.username, text });
    return;
  }

  if (t === 'dg:say') {
    // الراسم بيكتب في نفس الشات، بس كلامه عمره ما بيتحسب تخمين: مفيش نقط ولا نهاية جولة.
    // والكلمة نفسها ممنوعة عليه، عشان مايسرّبهاش ويخلي اللعبة بلا معنى.
    if (room.phase !== 'draw') return;
    const nowSay = Date.now();
    if (nowSay - (p.lastSayAt || 0) < 500) return;
    p.lastSayAt = nowSay;
    const text = String(data.text || '').slice(0, 120).replace(/[\r\n\t]+/g, ' ').trim();
    if (!text) return;
    const word = engine.norm(room.word || '');
    if (word && word.length > 2 && engine.norm(text).indexOf(word) >= 0) {
      return say(p, { type: 'dg:err', code: 'no_word' });
    }
    broadcast(room, { type: 'dg:chat', username: p.username, text, drawer: p.seat === room.drawerSeat });
    return;
  }

  if (t === 'dg:stroke') {
    if (room.phase !== 'draw' || p.seat !== room.drawerSeat) return;
    const pts = Array.isArray(data.pts) ? data.pts.slice(0, MAX_POINTS_PER_MSG) : null;
    if (!pts || pts.length < 1) return;
    const clean = [];
    for (const pt of pts) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const x = Number(pt[0]), y = Number(pt[1]);
      if (!isFinite(x) || !isFinite(y)) continue;
      clean.push([Math.round(Math.max(0, Math.min(1, x)) * 1000) / 1000, Math.round(Math.max(0, Math.min(1, y)) * 1000) / 1000]);
    }
    if (!clean.length) return;
    const width = Math.max(1, Math.min(90, Number(data.w) || 6));
    const color = /^#[0-9a-fA-F]{6}$/.test(String(data.c || '')) ? String(data.c) : '#111111';
    const eraser = data.e === 1 || data.e === true ? 1 : 0;
    const fresh = data.k !== 'append';
    if (fresh && room.strokes.length >= MAX_STROKES) return;
    const id = fresh ? ++room.strokeSeq : (Number(data.id) || room.strokeSeq);
    if (fresh) {
      room.strokes.push({ id, t: 's', w: width, c: color, e: eraser, pts: clean });
      room.redo = [];
    } else {
      const last = room.strokes.find(s => s.id === id);
      if (!last || last.t === 'f') return;
      for (const pt of clean) last.pts.push(pt);
      if (last.pts.length > 4000) last.pts.splice(0, last.pts.length - 4000);
    }
    room.updatedAt = now_();
    broadcast(room, { type: 'dg:stroke', id, w: width, c: color, e: eraser, pts: clean, k: fresh ? 'new' : 'append' }, me.id);
    return;
  }

  if (t === 'dg:fill') {
    if (room.phase !== 'draw' || p.seat !== room.drawerSeat) return;
    const x = Number(data.x), y = Number(data.y);
    if (!isFinite(x) || !isFinite(y)) return;
    const color = /^#[0-9a-fA-F]{6}$/.test(String(data.c || '')) ? String(data.c) : '#111111';
    if (room.strokes.length >= MAX_STROKES) return;
    const id = ++room.strokeSeq;
    room.strokes.push({ id, t: 'f', x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)), c: color });
    room.redo = [];
    broadcast(room, { type: 'dg:fill', id, x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)), c: color }, me.id);
    return;
  }

  if (t === 'dg:undo') {
    if (room.phase !== 'draw' || p.seat !== room.drawerSeat) return;
    const last = room.strokes.pop();
    if (!last) return;
    room.redo.push(last);
    if (room.redo.length > 80) room.redo.shift();
    broadcast(room, { type: 'dg:undo', id: last.id }, me.id);
    return;
  }

  if (t === 'dg:redo') {
    if (room.phase !== 'draw' || p.seat !== room.drawerSeat) return;
    const op = room.redo.pop();
    if (!op) return;
    room.strokes.push(op);
    broadcast(room, { type: 'dg:redo', op }, me.id);
    return;
  }

  if (t === 'dg:clear') {
    if (room.phase !== 'draw' || p.seat !== room.drawerSeat) return;
    room.strokes = [];
    room.redo = [];
    broadcast(room, { type: 'dg:clear' }, me.id);
    return;
  }
}

function now_() { return Date.now(); }

function startIfEmpty() { /* اللوبي بيفضل مفتوح لحد ما صاحب الغرفة يدوس ابدأ */ }

function leaveRoom(ws, userId, why) {
  const room = reg.roomOfUser(userId);
  if (!room) return false;
  const p = reg.playerIn(room, userId);
  if (!p) return false;
  const wasDrawer = room.phase === 'draw' && p.seat === room.drawerSeat;
  // «خروج» صريح = المقعد بيتشال. «قطع اتصال» = المقعد بيفضل بمهلته عشان يرجع بنفس النقط.
  if (why === 'left') reg.drop(room.code, userId);
  else reg.leave(room.code, userId);
  const after = reg.byCode(room.code);
  if (!after) return true;
  if (after.phase !== 'lobby' && after.phase !== 'over') {
    if (wasDrawer && after.phase === 'draw') endRound(after, 'drawer_left');
    else if (after.phase === 'draw' && guesserCount(after) > 0 && after.roundCorrect.length >= guesserCount(after)) endRound(after, 'all');
  }
  if (why === 'left') broadcast(after, { type: 'dg:info', left: p.username });
  sendRoom(after);
  return true;
}

// ---------- الساعة ----------
function tick() {
  const now = Date.now();
  reg.sweep(now);
  for (const room of reg.rooms.values()) {
    // اللاعب اللي قطع من غير ما يرجع: مقعده بيتشال بعد المهلة
    for (const p of room.players.slice()) {
      if (!p.connected && p.leftAt && now - p.leftAt > reg.opts.seatGraceMs) {
        const wasDrawer = room.phase === 'draw' && p.seat === room.drawerSeat;
        reg.drop(room.code, p.userId);
        broadcast(room, { type: 'dg:info', left: p.username });
        if (wasDrawer && room.phase === 'draw') endRound(room, 'drawer_left');
        sendRoom(room);
      }
    }
    if (!room.players.length) continue;

    if (room.phase === 'choose' && now >= room.deadline) {
      const drawer = room.players[room.drawerSeat];
      const pick = room.choices && room.choices.length ? room.choices[0] : engine.wordChoices(1)[0];
      if (drawer) beginDraw(room, pick);
      continue;
    }
    if (room.phase === 'draw') {
      const elapsed = now - room.phaseStart;
      const frac = elapsed / DRAW_MS;
      const maxH = engine.maxHints(room.word || '');
      if (room.hintsUsed < maxH && room.hintAt && frac >= room.hintAt[room.hintsUsed]) {
        const r = engine.revealNext(room.word, room.revealed);
        room.revealed = r.revealed;
        room.hintsUsed += 1;
        broadcast(room, { type: 'dg:hint', mask: engine.maskWord(room.word, room.revealed), revealed: room.revealed.length });
      }
      if (now >= room.deadline) { endRound(room, 'time'); continue; }
    }
    if (room.phase === 'reveal' && now >= room.deadline) { nextRound(room); continue; }
    if (room.phase === 'choose' || room.phase === 'draw' || room.phase === 'reveal') {
      if (!room.lastTick || now - room.lastTick >= 1000) {
        room.lastTick = now;
        broadcast(room, { type: 'dg:tick', phase: room.phase, left: Math.max(0, room.deadline - now) });
      }
    }
  }
}

module.exports = {
  handle, tick, configure, leaveRoom,
  _reg: reg,
  consts: { CHOOSE_MS, DRAW_MS, REVEAL_MS, ROUNDS_MIN, ROUNDS_MAX, TICK_MS, GUESS_MIN_GAP_MS },
};
