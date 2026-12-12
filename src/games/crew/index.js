'use strict';
// «رحلة وصلة» — الوضع التعاوني (٢–٤ لاعبين) جنب الفردي والسباق الموجودين.
// كل المسارات تحت /api/games/crew ومبتلمسش مسارات «طيران وصلة» القديمة.
const wallet = require('../../wallet');
const { safeName } = require('../safe-name');
const sim = require('./sim');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 4;
const MAX_SCORE = 4000;

const rooms = new Map();

function newCode() {
  for (let i = 0; i < 40; i++) {
    let c = '';
    for (let k = 0; k < CODE_LEN; k++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
  return '';
}

function sweep(now) {
  for (const [code, room] of rooms) {
    if (now - room.updatedAt > sim.ROOM_TTL_MS) rooms.delete(code);
  }
}

function rewardFor(outcome) {
  const score = Math.max(0, Math.min(MAX_SCORE, Math.round(Number(outcome && outcome.score) || 0)));
  const win = !!(outcome && outcome.win);
  const base = Math.round(score / 24);
  return {
    coins: win ? Math.min(50, base + 4) : Math.min(18, Math.round(base / 2)),
    xp: win ? Math.min(34, Math.round(score / 34) + 3) : Math.min(12, Math.round(score / 60)),
  };
}

function mount(app, ctx) {
  const { db, requireUser } = ctx;

  const get = (code) => rooms.get(String(code || '').trim().toUpperCase());

  app.post('/api/games/crew/room', requireUser, (req, res) => {
    const now = Date.now();
    sweep(now);
    for (const [code, room] of rooms) {
      if (room.crew.some((c) => c.id === req.me.id)) rooms.delete(code);
    }
    const code = newCode();
    if (!code) return res.status(409).json({ ok: false, error: 'busy' });
    const seed = Math.floor(Math.random() * 0xFFFFFFFF) >>> 0;
    const room = sim.newRoom(code, seed, now, req.body && req.body.mode === '3d' ? '3d' : undefined);
    sim.addPlayer(room, { id: req.me.id, username: req.me.username, name: req.me.name }, String((req.body && req.body.role) || ''), now);
    sim.fillBots(room, now);                   // الطاقم مكتمل من أول ثانية — البوتات بتفسح للاعب الحقيقي
    rooms.set(code, room);
    res.json({ ...sim.view(room, req.me.id, now), host: req.me.username });
  });

  app.post('/api/games/crew/room/join', requireUser, (req, res) => {
    const now = Date.now();
    sweep(now);
    const room = get(req.body && req.body.code);
    if (!room) return res.status(404).json({ ok: false, error: 'not_found' });
    const mine = room.crew.find((c) => c.id === req.me.id);
    if (mine) { sim.markSeen(room, req.me.id, now); return res.json(sim.view(room, req.me.id, now)); }
    if (room.phase !== 'lobby') return res.status(409).json({ ok: false, error: 'already_started' });
    if (room.crew.filter((c) => !c.bot).length >= sim.MAX_CREW) return res.status(409).json({ ok: false, error: 'full' });
    sim.addPlayer(room, { id: req.me.id, username: req.me.username, name: req.me.name }, String((req.body && req.body.role) || ''), now);
    room.updatedAt = now;
    res.json(sim.view(room, req.me.id, now));
  });

  app.get('/api/games/crew/room/:code', requireUser, (req, res) => {
    const now = Date.now();
    const room = get(req.params.code);
    if (!room) return res.status(404).json({ ok: false, error: 'not_found' });
    const seat = room.crew.find((c) => c.id === req.me.id);
    if (!seat) return res.status(403).json({ ok: false, error: 'not_in_room' });
    sim.markSeen(room, req.me.id, now);
    sim.applyTick(room, now);
    room.updatedAt = now;
    res.json(sim.view(room, req.me.id, now));
  });

  app.post('/api/games/crew/room/:code/start', requireUser, (req, res) => {
    const now = Date.now();
    const room = get(req.params.code);
    if (!room) return res.status(404).json({ ok: false, error: 'not_found' });
    if (!room.crew.some((c) => c.id === req.me.id)) return res.status(403).json({ ok: false, error: 'not_in_room' });
    if (room.crew[0].id !== req.me.id) return res.status(403).json({ ok: false, error: 'not_host' });
    const out = sim.start(room, now);
    if (out.error) return res.status(409).json({ ok: false, error: out.error });
    room.updatedAt = now;
    res.json(sim.view(room, req.me.id, now));
  });

  app.post('/api/games/crew/room/:code/act', requireUser, (req, res) => {
    const now = Date.now();
    const room = get(req.params.code);
    if (!room) return res.status(404).json({ ok: false, error: 'not_found' });
    const out = sim.act(room, { id: req.me.id }, req.body || {}, now);
    if (out.error) return res.status(409).json({ ok: false, error: out.error, view: sim.view(room, req.me.id, now) });
    room.updatedAt = now;
    res.json({ ...out, view: sim.view(room, req.me.id, now) });
  });

  app.post('/api/games/crew/room/:code/role', requireUser, (req, res) => {
    const now = Date.now();
    const room = get(req.params.code);
    if (!room) return res.status(404).json({ ok: false, error: 'not_found' });
    if (room.phase !== 'lobby') return res.status(409).json({ ok: false, error: 'already_started' });
    const seat = room.crew.find((c) => c.id === req.me.id);
    if (!seat) return res.status(403).json({ ok: false, error: 'not_in_room' });
    const want = String((req.body && req.body.role) || '');
    if (!sim.ROLES.includes(want)) return res.status(400).json({ ok: false, error: 'bad_role' });
    const holder = room.crew.find((c) => c.role === want && c.id !== seat.id);
    if (holder && !holder.bot) return res.status(409).json({ ok: false, error: 'role_taken' });
    if (holder && holder.bot) room.crew = room.crew.filter((c) => c !== holder);
    seat.role = want;
    room.updatedAt = now;
    res.json(sim.view(room, req.me.id, now));
  });

  app.post('/api/games/crew/room/:code/leave', requireUser, (req, res) => {
    const room = get(req.params.code);
    if (!room) return res.status(404).json({ ok: false, error: 'not_found' });
    const before = room.crew.length;
    room.crew = room.crew.filter((c) => c.id !== req.me.id);
    if (!room.crew.some((c) => !c.bot)) rooms.delete(room.code);
    res.json({ ok: true, left: before !== room.crew.length });
  });

  // نتيجة الرحلة: بتتحسب من حالة السيرفر نفسها، مش من أرقام العميل
  app.post('/api/games/crew/room/:code/finish', requireUser, (req, res) => {
    const now = Date.now();
    const room = get(req.params.code);
    if (!room) return res.status(404).json({ ok: false, error: 'not_found' });
    const seat = room.crew.find((c) => c.id === req.me.id);
    if (!seat) return res.status(403).json({ ok: false, error: 'not_in_room' });
    if (room.phase !== 'done' || !room.outcome) return res.status(409).json({ ok: false, error: 'not_done' });
    const r = rewardFor(room.outcome);
    const out = wallet.credit(db, req.me.id, {
      game: 'crew', reason: 'flight', opId: 'crew:' + room.code + ':' + req.me.id,
      coins: r.coins, xp: r.xp,
    });
    const v = sim.view(room, req.me.id, now);
    res.json({ ...v, paid: !!(out && out.paid), reward: r, coins: out ? out.coins : 0, xp: out ? out.xp : 0, level: out ? out.level : 1 });
  });

  app.get('/api/games/crew/leaderboard', requireUser, (req, res) => {
    const rows = db.all(
      `SELECT u.username, u.name, w.xp, w.coins,
              COALESCE((SELECT SUM(l.d_coins) FROM wallet_ledger l WHERE l.user_id = w.user_id AND l.game = 'crew'), 0) AS gameCoins
         FROM wallet w JOIN users u ON u.id = w.user_id
        WHERE u.is_bot = 0
        ORDER BY gameCoins DESC, w.xp DESC LIMIT 10`
    );
    const mine = db.get('SELECT u.username, COALESCE(w.xp,0) AS xp, COALESCE(w.coins,0) AS coins FROM users u LEFT JOIN wallet w ON w.user_id = u.id WHERE u.id = ?', req.me.id) || { username: '', xp: 0, coins: 0 };
    res.json({ ok: true, game: 'crew', top: rows.map((r, i) => ({ rank: i + 1, username: r.username, name: safeName(r.name, r.username), coins: r.coins, xp: r.xp, gameCoins: r.gameCoins })), me: { username: mine.username, coins: mine.coins, xp: mine.xp } });
  });

  return { mounted: true, rooms, rewardFor };
}

module.exports = { mount, rewardFor, rooms, MAX_SCORE };
