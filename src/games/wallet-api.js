'use strict';
// رصيد اللاعب في مركز الألعاب: محفظة واحدة وليفل واحد لكل الألعاب، ومعاها تفصيل كل لعبة.
const wallet = require('../wallet');

function mount(app, ctx) {
  const { db, requireUser } = ctx;

  app.get('/api/games/wallet', requireUser, (req, res) => {
    const w = db.get('SELECT coins, xp FROM wallet WHERE user_id = ?', req.me.id) || { coins: 0, xp: 0 };
    const perGame = db.all(
      `SELECT game, COALESCE(SUM(d_coins), 0) AS coins, COALESCE(SUM(d_xp), 0) AS xp
         FROM wallet_ledger WHERE user_id = ? GROUP BY game`,
      req.me.id
    );
    res.json({
      ok: true,
      coins: w.coins || 0,
      xp: w.xp || 0,
      level: wallet.levelFor(w.xp || 0),
      perGame: perGame.reduce((acc, r) => { acc[r.game] = { coins: r.coins, xp: r.xp }; return acc; }, {}),
    });
  });

  return { mounted: true };
}

module.exports = { mount };
