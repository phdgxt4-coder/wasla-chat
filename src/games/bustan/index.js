'use strict';
// بستان: نقطة الدخول. اللي السيرفر بيعمله معاها تلات سطور بس (شوف README اللعبة، «التوصيل»).
// My Farm entry point: mount the routes, dispatch socket messages, and clean the seat on close.

const R = require('./rules');
const schema = require('./schema');
const { create } = require('./store');
const buildActions = require('./actions');
const { createChallenge } = require('./challenge');

function createGame(db, opts) {
  const store = create(db);
  const actions = buildActions(store);
  const challenge = createChallenge(store, opts || {});
  return { store, actions, challenge, rules: R };
}

function fail(res, e) {
  const status = e && e.status ? e.status : 500;
  const body = { error: (e && e.code) || 'failed' };
  for (const k of ['message', 'codes', 'stored', 'storedAction', 'farm']) if (e && e[k] !== undefined) body[k] = e[k];
  if (status >= 500) body.message = body.message || 'حصلت مشكلة، جرّب تاني';
  return res.status(status).json(body);
}

function mount(app, ctx) {
  const db = ctx.db;
  const requireUser = ctx.requireUser;
  if (!db || typeof requireUser !== 'function') throw new Error('bustan mount: need { db, requireUser }');
  let limiter = ctx.limiter || null;
  if (!limiter) {
    // الحد الافتراضي لو الليدر مامرّرش واحد من server.js (تصميم ١٠.١، البند ٥).
    const { makeLimiter } = require('../../auth');
    limiter = makeLimiter({ limit: 90, windowMs: 60 * 1000 });
  }
  const game = ctx.game || createGame(db, { log: ctx.log });
  const A = game.actions;

  // كل مسار كتابة: مسجّل دخول + حد معدل + جسم JSON.
  const limited = (me) => {
    if (typeof limiter === 'function') return !limiter(me.id);
    if (limiter.blocked(me.id)) return true;
    limiter.hit(me.id);
    return false;
  };
  const post = (path, fn) => app.post('/api/games/bustan' + path, requireUser, (req, res) => {
    const me = req.me;
    if (limited(me)) return res.status(429).json({ error: 'rate_limited' });
    try { return res.json(fn(me, req.body || {})); } catch (e) { return fail(res, e); }
  });
  const get = (path, fn) => app.get('/api/games/bustan' + path, requireUser, (req, res) => {
    try { return res.json(fn(req.me, req.query || {})); } catch (e) { return fail(res, e); }
  });

  get('/state', (me) => game.store.state(me.id));
  get('/health', (me) => ({
    ok: true, build: R.BUILD, saveVersion: R.SAVE_VERSION,
    crops: R.CROP_IDS.length, items: R.ITEM_IDS.length,
    rooms: game.challenge.registry.rooms.size, matches: game.challenge.matches.size,
    serverNow: R.now(),
  }));
  get('/visit/:username', (me, q) => A.visitRead(me, q.username || (q && q.host)));

  // لوحة الصدارة: أحسن ١٠ لاعبين في «بستان» من المحفظة المشتركة نفسها (مش أرقام مخزنة في اللعبة)
  get('/leaderboard', (me) => {
    const rows = db.all(
      `SELECT u.username, u.name, w.xp, w.coins,
              COALESCE((SELECT SUM(l.d_coins) FROM wallet_ledger l WHERE l.user_id = w.user_id AND l.game = 'bustan'), 0) AS farmCoins
         FROM wallet w JOIN users u ON u.id = w.user_id
        WHERE u.is_bot = 0
        ORDER BY w.xp DESC, w.coins DESC LIMIT 10`
    );
    const mine = db.get('SELECT xp, coins FROM wallet WHERE user_id = ?', me.id) || { xp: 0, coins: 0 };
    const rank = db.get('SELECT COUNT(*) c FROM wallet WHERE xp > ?', mine.xp).c + 1;
    return {
      ok: true,
      game: 'bustan',
      // نفس معالجة الأسماء في باقي اللوحات: أي اسم فيه رموز مش مدعومة بيرجع لاسم المستخدم
      top: rows.map((r, i) => ({ rank: i + 1, username: r.username, name: require('../safe-name').safeName(r.name, r.username), xp: r.xp, level: R.levelForXp(r.xp), coins: r.coins, farmCoins: r.farmCoins })),
      me: { rank, xp: mine.xp, coins: mine.coins, level: R.levelForXp(mine.xp) },
    };
  });

  post('/plant', (me, b) => A.plant(me, b));
  post('/water', (me, b) => A.water(me, b));
  post('/harvest', (me, b) => A.harvest(me, b));
  post('/sell', (me, b) => A.sell(me, b));
  post('/buy-seeds', (me, b) => A.buySeeds(me, b));
  post('/buy-upgrade', (me, b) => A.buyUpgrade(me, b));
  post('/buy-land', (me, b) => A.buyLand(me, b));
  post('/tutorial', (me, b) => A.tutorial(me, b));
  post('/visits', (me, b) => A.visitsSwitch(me, b));
  post('/visit/water', (me, b) => A.visitWater(me, b));
  post('/claim', (me, b) => A.claimMatch(me, b));

  game.mounted = true;
  if (ctx.expose) ctx.expose(game);
  return game;
}

function handle(game) {
  return function handleMessage(ws, me, data) {
    if (!game) return;
    game.challenge.handle(ws, me, data);
  };
}

module.exports = { createGame, mount, handle, schema, rules: R };
