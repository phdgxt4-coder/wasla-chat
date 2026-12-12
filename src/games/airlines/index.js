'use strict';
// «طيران وصلة» — Crazy Airlines على السيرفر: بيتحقق من الرحلة ويدفع من المحفظة المشتركة.
const wallet = require('../../wallet');
const { safeName } = require('../safe-name');
const roomStore = require('./rooms');

const GATES = 6;
const MAX_SCORE = 1420;        // ٦ بوابات + بونص هبوط
const MIN_MS = 3000;          // أقصر رحلة معقولة

function rewardFor(score, landed) {
  const s = Math.max(0, Math.min(MAX_SCORE, Math.round(Number(score) || 0)));
  const coins = Math.min(60, Math.round(s / 22) + (landed ? 5 : 0));
  const xp = Math.min(36, Math.round(s / 34) + (landed ? 3 : 0));
  return { coins, xp };
}

function mount(app, ctx) {
  const { db, requireUser } = ctx;

  app.post('/api/games/airlines/round', requireUser, (req, res) => {
    const me = req.me;
    const b = req.body || {};
    const roundId = String(b.roundId || '').slice(0, 40);
    if (!/^[a-z0-9]{6,40}$/i.test(roundId)) return res.status(400).json({ ok: false, error: 'bad_round' });
    const score = Number(b.score), gates = Number(b.gates), ms = Number(b.ms);
    if (!Number.isFinite(score) || !Number.isFinite(gates) || !Number.isFinite(ms)) return res.status(400).json({ ok: false, error: 'bad_numbers' });
    if (score < 0 || score > MAX_SCORE) return res.status(400).json({ ok: false, error: 'score_out_of_range' });
    if (!Number.isInteger(gates) || gates < 0 || gates > GATES) return res.status(400).json({ ok: false, error: 'bad_gates' });
    if (ms < MIN_MS) return res.status(400).json({ ok: false, error: 'round_too_short' });
    if (score > gates * 100 + 820) return res.status(400).json({ ok: false, error: 'score_over_gates' });
    const landed = b.landed === true;
    const r = rewardFor(score, landed);
    const out = wallet.credit(db, me.id, { game: 'airlines', reason: 'round', opId: 'airlines:' + roundId, coins: r.coins, xp: r.xp });
    return res.json({ ok: true, paid: !!(out && out.paid), coins: out ? out.coins : 0, xp: out ? out.xp : 0, level: out ? out.level : 1, reward: r });
  });


  // ---- وضع الأونلاين: غرفة بكود، مسار واحد من السيرفر، والاتنين بيطيروه ----
  app.post('/api/games/airlines/room', requireUser, (req, res) => {
    const out = roomStore.create({ id: req.me.id, username: req.me.username, name: req.me.name });
    if (out.error) return res.status(409).json({ ok: false, error: out.error });
    res.json(roomStore.view(out.room));
  });

  app.post('/api/games/airlines/room/join', requireUser, (req, res) => {
    const code = String((req.body && req.body.code) || '');
    const out = roomStore.join(code, { id: req.me.id, username: req.me.username, name: req.me.name });
    if (out.error) return res.status(404).json({ ok: false, error: out.error });
    res.json(roomStore.view(out.room));
  });

  app.get('/api/games/airlines/room/:code', requireUser, (req, res) => {
    const room = roomStore.rooms.get(String(req.params.code || '').trim().toUpperCase());
    if (!room) return res.status(404).json({ ok: false, error: 'not_found' });
    res.json(roomStore.view(room));
  });

  // إنهاء رحلة داخل غرفة: نفس تحقق الرحلة الفردية + تسجيل النتيجة في الغرفة + دفع مرة واحدة
  app.post('/api/games/airlines/room/:code/finish', requireUser, (req, res) => {
    const room = roomStore.rooms.get(String(req.params.code || '').trim().toUpperCase());
    if (!room) return res.status(404).json({ ok: false, error: 'not_found' });
    const seat = room.players.find((p) => p.id === req.me.id);
    if (!seat) return res.status(403).json({ ok: false, error: 'not_in_room' });
    const b = req.body || {};
    const score = Number(b.score), gates = Number(b.gates), ms = Number(b.ms);
    if (!Number.isFinite(score) || !Number.isFinite(gates) || !Number.isFinite(ms)) return res.status(400).json({ ok: false, error: 'bad_numbers' });
    if (score < 0 || score > MAX_SCORE) return res.status(400).json({ ok: false, error: 'score_out_of_range' });
    if (!Number.isInteger(gates) || gates < 0 || gates > GATES) return res.status(400).json({ ok: false, error: 'bad_gates' });
    if (ms < MIN_MS) return res.status(400).json({ ok: false, error: 'round_too_short' });
    if (score > gates * 100 + 820) return res.status(400).json({ ok: false, error: 'score_over_gates' });
    const landed = b.landed === true;
    if (!seat.done) {
      seat.score = Math.round(score); seat.gates = gates; seat.landed = landed; seat.done = true;
      room.updatedAt = Date.now();
      const r = rewardFor(score, landed);
      const out = wallet.credit(db, req.me.id, { game: 'airlines', reason: 'room', opId: 'airlines:room:' + room.code + ':' + req.me.id, coins: r.coins, xp: r.xp });
      const v = roomStore.view(room);
      v.paid = !!(out && out.paid); v.reward = r; v.coins = out ? out.coins : 0; v.xp = out ? out.xp : 0;
      return res.json(v);
    }
    res.json(roomStore.view(room));
  });

  app.get('/api/games/airlines/leaderboard', requireUser, (req, res) => {
    const rows = db.all(
      `SELECT u.username, u.name, w.xp, w.coins,
              COALESCE((SELECT SUM(l.d_coins) FROM wallet_ledger l WHERE l.user_id = w.user_id AND l.game = 'airlines'), 0) AS gameCoins
         FROM wallet w JOIN users u ON u.id = w.user_id
        WHERE u.is_bot = 0
        ORDER BY gameCoins DESC, w.xp DESC LIMIT 10`
    );
    const mine = db.get('SELECT u.username, COALESCE(w.xp,0) AS xp, COALESCE(w.coins,0) AS coins FROM users u LEFT JOIN wallet w ON w.user_id = u.id WHERE u.id = ?', req.me.id) || { username: '', xp: 0, coins: 0 };
    res.json({ ok: true, game: 'airlines', top: rows.map((r, i) => ({ rank: i + 1, username: r.username, name: safeName(r.name, r.username), coins: r.coins, xp: r.xp, gameCoins: r.gameCoins })), me: { username: mine.username, coins: mine.coins, xp: mine.xp } });
  });

  return { mounted: true, rewardFor };
}

module.exports = { mount, rewardFor, MAX_SCORE, GATES };
