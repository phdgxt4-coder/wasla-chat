'use strict';
// لوحة الصدارة العامة: ترتيب واحد لكل اللاعبين على كل الألعاب (بالنقاط)، وكل صف
// بيقول اللاعب لعب إيه. لوحات كل لعبة لوحدها فاضلة زي ما هي — دي زيادة مش بديل.
const wallet = require('../wallet');

const TOP = 20;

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

function mount(app, { db, requireUser }) {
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

module.exports = { mount };
