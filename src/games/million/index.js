'use strict';
const sim = require('./sim');
const { timingSafeEqual } = require('node:crypto');
const questions = require('./questions');
const ROOM_AGE = 30 * 60 * 1000;
const PREFIX = '/api/games/million';

function mount(app, { db, requireUser }) {
  questions.install(db);
  const games = new Map();
  const active = new Map();
  const cap = 1500;
  db.run(`CREATE TABLE IF NOT EXISTS million_best (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    points INTEGER NOT NULL,
    reached_at INTEGER NOT NULL
  )`);
  function persist(game, now) {
    // Solo leaderboard only. Friend and bot matches don't affect rankings or the shared wallet.
    if (game.phase !== 'done' || game.recorded || game.mode !== 'solo') return;
    const player = game.players[0];
    if (player.points > 0) db.run(`INSERT INTO million_best (user_id, points, reached_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET points = excluded.points, reached_at = excluded.reached_at
      WHERE excluded.points > million_best.points`, player.id, player.points, now);
    game.recorded = true;
  }
  function oldGame(id) { return games.get(active.get(id)); }
  function clear(game) {
    for (const seat of game.players) if (!seat.bot && active.get(seat.id) === game.code) active.delete(seat.id);
    games.delete(game.code);
  }
  function sweep(now) {
    for (const game of games.values()) if (now - game.updatedAt >= ROOM_AGE) clear(game);
  }
  const fail = (res, status, error) => res.status(status).json({ ok: false, error });
  const summary = user => ({ id: user.id, name: user.name || user.username });
  const response = (game, req, res, now) => {
    persist(game, now);
    return res.json({ ok: true, match: sim.view(game, req.me.id, now) });
  };
  const room = (req, res, handler) => {
    const now = Date.now();
    sweep(now);
    const game = games.get(String(req.params.code || '').toUpperCase());
    if (!game || !sim.locate(game, req.me.id)) return fail(res, 404, 'room_not_found');
    game.updatedAt = now;
    sim.tick(game, now);
    return handler(game, now);
  };
  function bankToken(req, res, next) {
    const expected = Buffer.from(String(process.env.ADMIN_PATH || '').trim());
    const given = Buffer.from(String(req.get('x-admin-token') || ''));
    if (expected.length < 24 || given.length !== expected.length || !timingSafeEqual(given, expected)) return fail(res, 404, 'not_found');
    res.setHeader('Cache-Control', 'no-store');
    next();
  }
  app.get(PREFIX + '/admin/bank', bankToken, (_req,res) => res.json({ok:true,...questions.statistics(db)}));
  app.post(PREFIX + '/admin/bank', bankToken, (req,res) => {
    if (!req.is('application/json')) return fail(res, 415, 'json_required');
    const out = questions.importBank(db, req.body?.questions);
    if (out.code) return fail(res, out.code === 'bank_full' ? 409 : 400, out.code);
    return res.status(out.added ? 201 : 200).json({ok:true,...out});
  });
  app.get(PREFIX + '/status', requireUser, (_, res) => res.json({ ready: questions.ready(db) }));
  app.get(PREFIX + '/active', requireUser, (req, res) => {
    const now = Date.now();
    sweep(now);
    const game = oldGame(req.me.id);
    if (!game) return res.json({ ok: true, match: null });
    sim.tick(game, now);
    game.updatedAt = now;
    return response(game, req, res, now);
  });
  app.post(PREFIX + '/open', requireUser, (req, res) => {
    const mode = req.body?.mode;
    if (mode !== 'solo' && mode !== 'duel' && mode !== 'bot') return fail(res, 400, 'bad_mode');
    const now = Date.now();
    sweep(now);
    const old = oldGame(req.me.id);
    if (old && old.phase !== 'done') return fail(res, 409, 'active_match');
    if (games.size >= cap) return fail(res, 429, 'busy');
    if (!questions.ready(db)) return fail(res, 503, 'not_ready');
    const deck = questions.selection(db);
    const code = sim.makeCode(games);
    if (!code) return fail(res, 429, 'busy');
    const game = sim.newMatch(code, mode === 'bot' ? 'duel' : mode, summary(req.me), now, deck);
    if (mode === 'bot' || mode === 'solo') sim.start(game, req.me.id, mode === 'bot', now);
    games.set(code, game);
    active.set(req.me.id, code);
    return response(game, req, res, now);
  });
  app.post(PREFIX + '/join', requireUser, (req, res) => {
    const now = Date.now();
    sweep(now);
    const code = String(req.body?.code || '').trim().toUpperCase();
    const game = games.get(code);
    if (!game || game.mode !== 'duel') return fail(res, 404, 'room_not_found');
    if (sim.locate(game, req.me.id)) return response(game, req, res, now);
    const old = oldGame(req.me.id);
    if (old && old.phase !== 'done') return fail(res, 409, 'active_match');
    if (!sim.addOpponent(game, summary(req.me))) return fail(res, 409, 'room_unavailable');
    active.set(req.me.id, code);
    game.updatedAt = now;
    return response(game, req, res, now);
  });
  app.get(PREFIX + '/match/:code', requireUser, (req, res) => room(req, res, (game, now) => response(game, req, res, now)));
  app.post(PREFIX + '/match/:code/start', requireUser, (req, res) => room(req, res, (game, now) => {
    const error = sim.start(game, req.me.id, req.body?.withBot === true, now);
    return error ? fail(res, 409, error) : response(game, req, res, now);
  }));
  app.post(PREFIX + '/match/:code/act', requireUser, (req, res) => room(req, res, (game, now) => {
    const error = sim.act(game, req.me.id, req.body || {}, now);
    return error ? fail(res, 409, error) : response(game, req, res, now);
  }));
  app.post(PREFIX + '/match/:code/exit', requireUser, (req, res) => room(req, res, (game, now) => {
    if (game.phase === 'lobby') {
      if (game.hostId === req.me.id) clear(game);
      else { game.players = game.players.filter(seat => seat.id !== req.me.id); active.delete(req.me.id); }
      return res.json({ ok: true, match: null });
    }
    if (game.phase !== 'done') {
      game.phase = 'done';
      game.reason = game.mode === 'duel' ? 'forfeit' : 'walk';
      game.forfeitedBy = req.me.id;
    }
    return response(game, req, res, now);
  }));
  app.get(PREFIX + '/leaderboard', requireUser, (_, res) => {
    const rows = db.all(`SELECT u.username, u.name, m.points FROM million_best m JOIN users u ON u.id = m.user_id
      ORDER BY m.points DESC, m.reached_at ASC, m.user_id ASC LIMIT 20`);
    res.json({ ok: true, rows });
  });
}
module.exports = { mount };
