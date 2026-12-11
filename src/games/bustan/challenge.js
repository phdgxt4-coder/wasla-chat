'use strict';
// بستان: التحدي الأونلاين. غرفة بكود من سجل الغرف المشترك، ماتش ٣ دقايق، والحكم كله على السيرفر:
// النضج من وقت الزرع بالساعة بتاعة السيرفر، النقط من الطلبات اللي السيرفر بيسلّمها، والفايز من النقط.
// مفيش مؤقت على السيرفر: الماتش بيخلص على أول قراءة بعد ends_at، والقاضي بيكتب صف واحد لكل لاعب.
// Online challenge: shared room registry, three-minute match, server-owned ripeness, scoring and result.

const R = require('./rules');
const { makeRegistry } = require('../rooms');

const DURATION_MS = 180000; // ٣:٠٠
const PLOT = 16;            // ٤×٤ للاتنين، مفيش ترقية ولا مستوى بيدخل الماتش
const ORDER_SLOTS = 3;
const REWARD = { win: { coins: 120, xp: 15 }, draw: { coins: 80, xp: 15 }, loss: { coins: 50, xp: 15 } };
const CAP = { coins: 250, xp: 90 };
// نفس البذور ونفس أوقات النضج للاتنين. التالت «لبن» جاي من التصميم (قمح، طماطم، لبن).
const SEEDS = {
  wheat: { ar: 'قمح', growMs: 8000, value: 3, yield: 2, count: 6 },
  tomato: { ar: 'طماطم', growMs: 14000, value: 5, yield: 2, count: 5 },
  milk: { ar: 'لبن', growMs: 20000, value: 8, yield: 2, count: 4 },
};
const SEED_IDS = Object.keys(SEEDS);
const CROW_EVERY_MS = 25000;
const CROW_WINDOW_MS = 2500;

function createChallenge(store, deps) {
  const log = (deps && deps.log) || (() => {});
  const registry = makeRegistry({ maxPlayers: 2, codeLen: 4, seatGraceMs: 45000 });
  const matches = new Map(); // matchId -> match (بيفضل بعد الغرفة عشان النتيجة ماتضيعش)

  // ---------- بناء حالة اللاعب ----------
  function newPlayer(user, seat, next) {
    const tiles = [];
    for (let i = 0; i < PLOT; i++) tiles.push({ i, c: null, p: null, w: null });
    const seeds = {};
    for (const id of SEED_IDS) seeds[id] = SEEDS[id].count;
    const orders = [];
    for (let i = 0; i < ORDER_SLOTS; i++) orders.push(next());
    return {
      userId: user.userId, username: user.username, name: user.name || user.username, seat,
      tiles, seeds, basket: {}, score: 0, orders, ops: new Set(), acts: 0, nextOrder: next,
    };
  }

  // الطلبات بتتولد من بذرة الماتش، فالاتنين بياخدوا نفس الطلبات بنفس الترتيب.
  function orderStream(seed) {
    const rnd = R.mulberry32(seed);
    return function next() {
      const item = SEED_IDS[Math.floor(rnd() * SEED_IDS.length)];
      const qty = 2 + Math.floor(rnd() * 4);
      const bonus = Math.floor(rnd() * 3);
      return { id: 'o' + Math.floor(rnd() * 1e9).toString(36), item, qty, value: qty * SEEDS[item].value + bonus };
    };
  }

  function publicPlayer(p) {
    return {
      id: p.userId, username: p.username, name: p.name, seat: p.seat, score: p.score,
      tiles: p.tiles.map((t) => ({ i: t.i, c: t.c, p: t.p, w: t.w, readyAt: t.c ? t.p + SEEDS[t.c].growMs : null })),
      seeds: p.seeds, basket: p.basket, orders: p.orders,
    };
  }

  function matchView(m, now) {
    return {
      id: m.id, code: m.code, startedAt: m.startedAt, endsAt: m.endsAt, now,
      endsIn: Math.max(0, m.endsAt - now), plot: PLOT,
      seeds: SEED_IDS.map((id) => ({ id, ar: SEEDS[id].ar, growMs: SEEDS[id].growMs, value: SEEDS[id].value, yield: SEEDS[id].yield })),
      me: null, them: null,
    };
  }

  function send(ws, payload) {
    if (!ws) return;
    try { ws.send(JSON.stringify(payload)); } catch (e) { /* مقفول */ }
  }
  // كل لاعب بياخد نسخة معمولة بمعرّفه، لأن canStart بيتحسب من مين اللي بيبص.
  function toRoom(room, payload) {
    for (const p of room.players) send(p.ws, typeof payload === 'function' ? payload(p.userId) : payload);
  }
  // المقعد بيتشال لما مهلة السماحية تخلص: اللاعب اللي قطع أكتر من ٤٥ ثانية مابيرجعش لمقعده،
  // والمقعد بيبقى فاضي لغيره. بيتنادى على أي رسالة وعند الدخول، فمفيش مؤقت.
  function expireSeats(room, now) {
    if (!room || !room.players) return;
    const grace = registry.opts.seatGraceMs;
    for (const p of room.players.slice()) {
      if (p.connected) continue;
      if (!p.leftAt) { p.leftAt = now; continue; }
      if (now - p.leftAt >= grace) {
        if (room.ready) delete room.ready[p.userId];
        registry.drop(room.code, p.userId);
      }
    }
  }

  function playerOf(m, userId) { return m.players.find((p) => p.userId === userId) || null; }
  function opponentOf(m, userId) { return m.players.find((p) => p.userId !== userId) || null; }

  // ---------- الغربان ----------
  // محسوبة من started_at والبذرة، ومابتغيّرش أي حاجة: التصميم مابيحددش عقوبة، فمش بنخترع واحدة.
  function crows(m, now) {
    const out = [];
    if (now < m.startedAt) return out;
    const first = m.startedAt + CROW_EVERY_MS;
    for (let t = first; t < m.endsAt; t += CROW_EVERY_MS) {
      if (now >= t - CROW_WINDOW_MS && now <= t + CROW_WINDOW_MS) out.push({ at: t, kind: 'crow' });
    }
    return out;
  }

  // ---------- إنهاء الماتش ----------
  function finalize(m, now) {
    if (m.result) return m.result;
    const a = m.players[0];
    const b = m.players[1];
    const res = {
      id: m.id, code: m.code, startedAt: m.startedAt, endsAt: m.endsAt, finishedAt: now,
      players: m.players.map((p) => ({ id: p.userId, username: p.username, name: p.name, score: p.score })),
      winnerId: a.score === b.score ? 0 : (a.score > b.score ? a.userId : b.userId),
      draw: a.score === b.score,
    };
    res.place = {};
    for (const p of m.players) {
      if (res.draw) res.place[p.userId] = 0;
      else res.place[p.userId] = p.userId === res.winnerId ? 1 : 2;
    }
    res.rewards = {};
    for (const p of m.players) {
      const place = res.place[p.userId];
      const r = place === 1 ? REWARD.win : place === 0 ? REWARD.draw : REWARD.loss;
      res.rewards[p.userId] = { coins: r.coins, xp: r.xp };
    }
    // صف واحد لكل لاعب، بيتكتب مرة واحدة ومابيتعدلش. المكافأة بتتصرف عند المطالبة، والسقف يومي.
    for (const p of m.players) {
      const place = res.place[p.userId];
      const rw = res.rewards[p.userId];
      try {
        store.db.run(
          'INSERT OR IGNORE INTO farm_match (match_id, user_id, game, room_code, score, place, players, won, reward_coins, reward_xp, started_at, ends_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          m.id, p.userId, 'bustan', m.code, p.score, place, m.players.length, place === 1 ? 1 : 0, rw.coins, rw.xp, m.startedAt, m.endsAt, now
        );
      } catch (e) { log('bustan match row failed: ' + ((e && e.message) || e)); }
    }
    m.result = res;
    return res;
  }

  function stateOf(m, userId, now) {
    const me = playerOf(m, userId);
    const them = opponentOf(m, userId);
    const v = matchView(m, now);
    v.me = me ? publicPlayer(me) : null;
    v.them = them ? publicPlayer(them) : null;
    v.status = now >= m.endsAt ? 'done' : 'live';
    v.crows = crows(m, now);
    if (v.status === 'done') v.result = finalize(m, now);
    return v;
  }

  // ---------- الماتش ----------
  function startMatch(room, now) {
    const seed = R.seedFrom(room.code + ':' + now + ':' + room.players.map((p) => p.userId).join('-'));
    // كل لاعب له نفس البذرة، فالاتنين بياخدوا نفس الطلبات ونفس التتابع: قوة متساوية بالظبط.
    const players = room.players.slice(0, 2).map((p, seat) =>
      newPlayer({ userId: p.userId, username: p.username, name: p.name }, seat, orderStream(seed)));
    const m = {
      id: 'm' + now.toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      code: room.code, seed, startedAt: now, endsAt: now + DURATION_MS,
      players, result: null, roomCode: room.code,
    };
    room.match = m;
    matches.set(m.id, m);
    return m;
  }

  function sweepMatches(now) {
    for (const [id, m] of matches) {
      if (now - m.endsAt > 30 * 60000) matches.delete(id);
    }
  }

  function act(m, me, data, now) {
    const p = playerOf(m, me.id);
    if (!p) return { error: 'not_in_match' };
    if (now >= m.endsAt) return { error: 'match_over' };
    const op = String(data.op || '');
    const opId = String(data.op_id || '');
    if (!opId || opId.length > 64) return { error: 'op_id_required' };
    const key = op + ':' + opId;
    if (p.ops.has(key)) return { ok: true, replay: true };
    const tileIdx = Number(data.tile);
    const tile = p.tiles.find((t) => t.i === tileIdx);
    if (!tile) return { error: 'bad_tile' };

    if (op === 'plant') {
      const crop = String(data.crop || '');
      if (!SEEDS[crop]) return { error: 'bad_crop' };
      if (tile.c) return { error: 'tile_busy' };
      if (!p.seeds[crop]) return { error: 'no_seeds' };
      p.seeds[crop] -= 1;
      tile.c = crop; tile.p = now; tile.w = null;
    } else if (op === 'water') {
      if (!tile.c) return { error: 'tile_empty' };
      if (tile.w !== null) return { error: 'already_watered' };
      if (now >= tile.p + SEEDS[tile.c].growMs) return { error: 'tile_ripe' };
      tile.w = now;
    } else if (op === 'harvest') {
      if (!tile.c) return { error: 'tile_empty' };
      if (now < tile.p + SEEDS[tile.c].growMs) return { error: 'tile_growing' };
      const crop = tile.c;
      const units = tile.w !== null ? Math.ceil(SEEDS[crop].yield * 1.25) : SEEDS[crop].yield;
      p.basket[crop] = (p.basket[crop] || 0) + units;
      tile.c = null; tile.p = null; tile.w = null;
      // التسليم للسيرفر: أي طلب مكتمل بيتسدّد في نفس اللحظة، والطلب الجاي من نفس البذرة.
      for (let slot = 0; slot < p.orders.length; slot++) {
        let guard = 0;
        while (guard++ < 6) {
          const o = p.orders[slot];
          if ((p.basket[o.item] || 0) < o.qty) break;
          p.basket[o.item] -= o.qty;
          p.score += o.value;
          p.orders[slot] = p.nextOrder();
        }
      }
    } else {
      return { error: 'bad_op' };
    }
    p.ops.add(key);
    p.acts += 1;
    return { ok: true };
  }

  // ---------- بروتوكول السوكيت ----------
  function handle(ws, me, data) {
    if (!me || !me.id) return;
    const now = R.now();
    sweepMatches(now);
    const type = String(data.type || '').slice(7);
    let room = registry.roomOfUser(me.id);
    if (room) { expireSeats(room, now); room = registry.roomOfUser(me.id); }

    if (type === 'create') {
      if (room) registry.drop(room.code, me.id);
      const made = registry.create({ userId: me.id, username: me.username, name: me.name, ws });
      if (made.error) return send(ws, { type: 'bustan:err', code: 'busy' });
      made.room.ready = {};
      made.room.match = null;
      return send(ws, { type: 'bustan:room', room: roomView(made.room, me.id), now });
    }

    if (type === 'join') {
      const code = String(data.code || '').toUpperCase().slice(0, 6);
      const before = registry.byCode(code);
      if (before) expireSeats(before, now);
      const r = registry.join(code, { userId: me.id, username: me.username, name: me.name, ws });
      if (r.error) return send(ws, { type: 'bustan:err', code: r.error === 'full' ? 'room_full' : 'no_room' });
      if (!r.room.ready) r.room.ready = {};
      toRoom(r.room, (uid) => ({ type: 'bustan:room', room: roomView(r.room, uid), now }));
      if (r.room.match && !r.room.match.result) {
        send(ws, { type: 'bustan:match', match: stateOf(r.room.match, me.id, now), now });
      }
      return;
    }

    if (type === 'ready') {
      if (!room) return send(ws, { type: 'bustan:err', code: 'no_room' });
      if (room.match && !room.match.result) return send(ws, { type: 'bustan:err', code: 'match_running' });
      room.ready[me.id] = !!data.ready;
      if (room.match && room.match.result) { room.match = null; }
      return toRoom(room, (uid) => ({ type: 'bustan:room', room: roomView(room, uid), now }));
    }

    if (type === 'start') {
      if (!room) return send(ws, { type: 'bustan:err', code: 'no_room' });
      if (room.hostId !== me.id) return send(ws, { type: 'bustan:err', code: 'host_only' });
      const readyCount = room.players.filter((p) => room.ready[p.userId]).length;
      if (room.players.length < 2) return send(ws, { type: 'bustan:err', code: 'need_players' });
      if (readyCount < 2) return send(ws, { type: 'bustan:err', code: 'need_ready' });
      const m = startMatch(room, now);
      for (const p of room.players) send(p.ws, { type: 'bustan:match', match: stateOf(m, p.userId, now), now });
      return;
    }

    if (type === 'act') {
      const m = room && room.match ? room.match : (data.match ? matches.get(String(data.match)) : null);
      if (!m) return send(ws, { type: 'bustan:err', code: 'no_match' });
      const r = act(m, me, data, now);
      if (r.error) return send(ws, { type: 'bustan:err', code: r.error, match: stateOf(m, me.id, now) });
      const view = stateOf(m, me.id, now);
      send(ws, { type: 'bustan:match', match: view, now });
      const other = opponentOf(m, me.id);
      if (other) send(other.ws, { type: 'bustan:rival', scores: { me: other.score, them: me.id === m.players[0].userId ? m.players[1].score : m.players[0].score }, now });
      return;
    }

    if (type === 'ping' || type === 'state') {
      const m = room && room.match ? room.match : (data.match ? matches.get(String(data.match)) : null);
      if (!m) return send(ws, { type: 'bustan:err', code: 'no_match' });
      const view = stateOf(m, me.id, now);
      send(ws, { type: 'bustan:match', match: view, now });
      // أول قراءة بعد النهاية بتقفل الماتش للاتنين، والنتيجة بتوصل لكل اللي لسه موصول.
      if (view.status === 'done' && room) toRoom(room, { type: 'bustan:result', result: view.result, now });
      return;
    }

    if (type === 'resume') {
      const m = data.match ? matches.get(String(data.match)) : null;
      if (!m) return send(ws, { type: 'bustan:err', code: 'no_match' });
      return send(ws, { type: 'bustan:match', match: stateOf(m, me.id, now), now });
    }

    if (type === 'leave') {
      if (!room) return;
      registry.drop(room.code, me.id);
      toRoom(room, (uid) => ({ type: 'bustan:room', room: roomView(room, uid), now }));
      return;
    }
  }

  function roomView(room, viewerId) {
    if (!room) return null;
    return {
      code: room.code, hostId: room.hostId, me: viewerId,
      players: room.players.map((p) => ({
        id: p.userId, username: p.username, name: p.name, seat: p.seat,
        connected: !!p.connected, ready: !!(room.ready && room.ready[p.userId]), host: p.userId === room.hostId,
      })),
      canStart: room.hostId === viewerId && room.players.length === 2 && room.players.every((p) => room.ready && room.ready[p.userId]),
    };
  }

  function leaveRoom(ws, userId, why) {
    const room = registry.roomOfUser(userId);
    if (!room) return;
    registry.leave(room.code, userId);
    toRoom(room, (uid) => ({ type: 'bustan:room', room: roomView(room, uid), now: R.now() }));
    if (why === 'closed') {
      // المقعد بيفضل ٤٥ ثانية (سجل الغرف المشترك)، والماتش بيكمل لو كان شغال.
      try { registry.sweep(R.now()); } catch (e) { /* ignore */ }
    }
  }

  return { handle, leaveRoom, registry, matches, finalize, stateOf, SEEDS, REWARD, CAP, DURATION_MS, PLOT, roomView, startMatch };
}

module.exports = { createChallenge, DURATION_MS, PLOT, SEEDS, REWARD, CAP };
