'use strict';
// لوحات الصدارة: الترتيب الأساسي جوه كل لعبة لوحدها (ده اللي اللاعب بيدخل يشوفه)،
// وفوقيهم تبويب تاني فيه ترتيب عام على مجموع نقاط كل الألعاب.
// كل الأرقام من wallet_ledger (اللي السيرفر نفسه بيكتبه بعد كل جولة) ومن game_results،
// مش من أي حاجة بتبعتها الشاشة.
const wallet = require('../wallet');

const TOP = 20;      // صفوف الترتيب العام
const GAME_TOP = 10; // صفوف ترتيب اللعبة الواحدة

// العملات اللي اللاعب كسبها في لعبة معيّنة، ومجموع كل اللاعبين فيها.
const GAME_SQL = `SELECT user_id, SUM(d_coins) AS coins, COUNT(DISTINCT op_id) AS rounds
                    FROM wallet_ledger
                   WHERE game = ? AND d_coins > 0
                   GROUP BY user_id`;

function gamesOf(db, userId) {
  return db.all(
    `SELECT game, COALESCE(SUM(d_coins), 0) AS coins, COUNT(*) AS moves
       FROM wallet_ledger
      WHERE user_id = ? AND game <> 'shop' AND game <> ''
      GROUP BY game
      HAVING coins > 0
      ORDER BY coins DESC`,
    userId
  );
}

// اللعبة اللي عندها أي حركة، وعدد اللاعبين فيها — بيها بنبني شرايط اختيار اللعبة.
function gameList(db) {
  return db.all(
    `SELECT game, COUNT(DISTINCT user_id) AS players, COALESCE(SUM(d_coins), 0) AS coins
       FROM wallet_ledger
      WHERE game <> 'shop' AND game <> '' AND d_coins > 0
      GROUP BY game
      ORDER BY players DESC, coins DESC`
  );
}

// أفضل نتيجة مسجّلة للسيرفر (نتايج الماتشات) ولو مفيش، أحسن جولة واحدة في اللعبة.
function bestOf(db, game, userId) {
  const res = db.get('SELECT MAX(score) AS best FROM game_results WHERE game = ? AND user_id = ?', game, userId);
  if (res && res.best != null) return Number(res.best) || 0;
  const led = db.get('SELECT MAX(d_coins) AS best FROM wallet_ledger WHERE game = ? AND user_id = ? AND d_coins > 0', game, userId);
  return (led && Number(led.best)) || 0;
}

// مكان اللاعب جوه لعبة: عدد اللي كسبوا فيها أكتر منه + ١. null لو لسه مالعبش.
function gameRank(db, game, userId) {
  const mine = db.get('SELECT SUM(d_coins) AS coins FROM wallet_ledger WHERE game = ? AND user_id = ? AND d_coins > 0', game, userId);
  const coins = (mine && Number(mine.coins)) || 0;
  if (!coins) return { rank: null, of: db.get(`SELECT COUNT(*) AS n FROM (${GAME_SQL})`, game).n || 0, coins: 0 };
  const ahead = db.get(`SELECT COUNT(*) AS n FROM (${GAME_SQL}) WHERE coins > ?`, game, coins).n || 0;
  const of = db.get(`SELECT COUNT(*) AS n FROM (${GAME_SQL})`, game).n || 0;
  return { rank: ahead + 1, of, coins };
}

function myGameStats(db, userId) {
  const out = {};
  for (const g of gameList(db)) {
    const r = gameRank(db, g.game, userId);
    const rounds = db.get('SELECT COUNT(DISTINCT op_id) AS n FROM wallet_ledger WHERE game = ? AND user_id = ? AND d_coins > 0', g.game, userId);
    out[g.game] = {
      game: g.game,
      best: bestOf(db, g.game, userId),
      rounds: (rounds && Number(rounds.n)) || 0,
      coins: r.coins,
      rank: r.rank,
      of: r.of,
    };
  }
  return out;
}

function topOf(db, game) {
  const { safeName } = require('./safe-name');
  const rows = db.all(
    `SELECT l.user_id, l.coins, l.rounds, u.username, u.name
       FROM (${GAME_SQL}) l JOIN users u ON u.id = l.user_id
      WHERE u.is_bot = 0
      ORDER BY l.coins DESC, l.rounds DESC
      LIMIT ?`,
    game, GAME_TOP
  );
  return rows.map((r, i) => ({
    rank: i + 1,
    username: r.username,
    name: safeName(r.name, r.username),
    coins: Number(r.coins) || 0,
    rounds: Number(r.rounds) || 0,
  }));
}

function mount(app, { db, requireUser }) {
  // الترتيب جوه لعبة واحدة + إحصائيات اللاعب في كل لعبة (بيستخدمها كروت مركز الألعاب).
  app.get('/api/games/boards', requireUser, (req, res) => {
    const games = gameList(db);
    const want = String(req.query.game || '');
    const game = games.some((g) => g.game === want) ? want : (games[0] ? games[0].game : null);
    const me = myGameStats(db, req.me.id);
    res.json({
      ok: true,
      game,
      games: games.map((g) => ({ game: g.game, players: g.players, coins: g.coins })),
      top: game ? topOf(db, game) : [],
      mine: game ? (me[game] || { game, best: 0, rounds: 0, coins: 0, rank: null, of: 0 }) : null,
      me,
    });
  });

  // الترتيب العام (تبويب تاني): مجموع النقاط على كل الألعاب.
  app.get('/api/games/leaderboard', requireUser, (req, res) => {
    const { safeName } = require('./safe-name');
    const rows = db.all(
      `SELECT u.id, u.username, u.name, COALESCE(w.xp, 0) AS xp, COALESCE(w.coins, 0) AS coins
         FROM users u LEFT JOIN wallet w ON w.user_id = u.id
        WHERE u.is_bot = 0 AND COALESCE(w.xp, 0) > 0
        ORDER BY xp DESC, coins DESC LIMIT ?`,
      TOP
    );
    const top = rows.map((r, i) => ({
      rank: i + 1,
      username: r.username,
      name: safeName(r.name, r.username),
      xp: r.xp,
      coins: r.coins,
      level: wallet.levelFor(r.xp),
      games: gamesOf(db, r.id).map((g) => ({ game: g.game, coins: g.coins })),
    }));
    // مكان اللاعب نفسه: بنحسبه من فوق كل اللاعبين اللي عندهم نقاط، حتى لو بره العشرين.
    const me = db.get(
      `SELECT u.id, u.username, COALESCE(w.xp, 0) AS xp, COALESCE(w.coins, 0) AS coins
         FROM users u LEFT JOIN wallet w ON w.user_id = u.id WHERE u.id = ?`,
      req.me.id
    ) || { id: req.me.id, username: '', xp: 0, coins: 0 };
    const ahead = db.get('SELECT COUNT(*) AS n FROM wallet WHERE xp > ?', me.xp).n || 0;
    res.json({
      ok: true,
      top,
      me: {
        username: me.username,
        xp: me.xp,
        coins: me.coins,
        level: wallet.levelFor(me.xp),
        rank: me.xp > 0 ? ahead + 1 : null,
        games: gamesOf(db, req.me.id).map((g) => ({ game: g.game, coins: g.coins })),
      },
    });
  });

  return { mounted: true };
}

module.exports = { mount, gameList, myGameStats, topOf, gameRank, bestOf };
