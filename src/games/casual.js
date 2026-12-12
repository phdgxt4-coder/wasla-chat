'use strict';
// الدفع في المحفظة المشتركة لألعاب «ارسم وخمّن» و«الضوء الأحمر».
// سقوف ٦٠ عملة / ٤٠ خبرة: أقل مدة جولة، سقف يومي لكل لعبة،
// وجولة واحدة بتتدفع مرة واحدة بمعرّف فريد، والنتيجة الضعيفة بتاخد أقل من السقف.
const wallet = require('../wallet');

const DAY_MS = 24 * 60 * 60 * 1000;

// حدود كل لعبة: أقصى نقط ممكنة، أقل مدة، وسقف الجولات المدفوعة في اليوم
const RULES = {
  draw: { maxScore: 600, minMs: 60000, dailyPaid: 8, reason: 'round' },
  redlight: { maxScore: 140, minMs: 8000, dailyPaid: 10, reason: 'round' },
};

function paidToday(db, userId, game) {
  const since = Date.now() - DAY_MS;
  const row = db.get(
    "SELECT COUNT(*) AS n FROM wallet_ledger WHERE user_id = ? AND game = ? AND reason = 'round' AND created_at >= ?",
    userId, game, since
  );
  return (row && row.n) || 0;
}

function rewardFor(game, score) {
  const rule = RULES[game];
  const s = Math.max(0, Math.min(rule.maxScore, Math.round(Number(score) || 0)));
  const share = rule.maxScore ? s / rule.maxScore : 0;
  return {
    coins: Math.max(1, Math.min(60, Math.round(60 * share))),
    xp: Math.max(1, Math.min(40, Math.round(40 * share))),
  };
}

// دفع جولة واحدة: بيتحقق من السقف اليومي ومن إن الجولة مادفعتش قبل كده
function payRound(db, userId, game, opts) {
  const rule = RULES[game];
  if (!rule) return { paid: false, error: 'bad_game' };
  const roundId = String((opts && opts.roundId) || '').slice(0, 60);
  if (!/^[a-z0-9:_-]{6,60}$/i.test(roundId)) return { paid: false, error: 'bad_round' };
  if (paidToday(db, userId, game) >= rule.dailyPaid) return { paid: false, error: 'daily_cap' };
  const r = rewardFor(game, opts.score);
  const out = wallet.credit(db, userId, { game, reason: rule.reason, opId: game + ':' + roundId, coins: r.coins, xp: r.xp });
  return { paid: !!(out && out.paid), reward: r, coins: out ? out.coins : 0, xp: out ? out.xp : 0, level: out ? out.level : 1 };
}

function mount(app, ctx) {
  const { db, requireUser } = ctx;

  function handle(game) {
    return (req, res) => {
      const rule = RULES[game];
      const b = req.body || {};
      const roundId = String(b.roundId || '').slice(0, 40);
      if (!/^[a-z0-9]{6,40}$/i.test(roundId)) return res.status(400).json({ ok: false, error: 'bad_round' });
      const score = Number(b.score);
      const ms = Number(b.ms);
      if (!Number.isFinite(score) || !Number.isFinite(ms)) return res.status(400).json({ ok: false, error: 'bad_numbers' });
      if (score < 0 || score > rule.maxScore) return res.status(400).json({ ok: false, error: 'score_out_of_range' });
      if (ms < rule.minMs) return res.status(400).json({ ok: false, error: 'round_too_short' });
      if (b.finished === false) return res.status(400).json({ ok: false, error: 'round_unfinished' });
      if (paidToday(db, req.me.id, game) >= rule.dailyPaid) return res.status(429).json({ ok: false, error: 'daily_cap' });
      const r = rewardFor(game, score);
      const out = wallet.credit(db, req.me.id, { game, reason: rule.reason, opId: game + ':' + roundId, coins: r.coins, xp: r.xp });
      // تقدّم الفردي بيتسجل على السيرفر مرة واحدة لكل جولة، عشان اللوحة والبروفايل ميضيعوش
      if (out && out.paid && game === 'draw') {
        const mode = b.mode === 'online' ? 'online' : 'solo';
        try {
          db.run(
            'INSERT INTO game_results (game, user_id, mode, score, place, players, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            'draw', req.me.id, mode, Math.round(score), 1, 2, Date.now()
          );
        } catch (e) { /* الإحصائيات مش هتوقف الدفع */ }
      }
      return res.json({
        ok: true,
        paid: !!(out && out.paid),
        coins: out ? out.coins : 0,
        xp: out ? out.xp : 0,
        level: out ? out.level : 1,
        reward: r,
        leftToday: Math.max(0, rule.dailyPaid - paidToday(db, req.me.id, game)),
      });
    };
  }

  app.post('/api/games/draw/round', requireUser, handle('draw'));
  app.post('/api/games/redlight/round', requireUser, handle('redlight'));

  // بروفايل «ارسم وخمّن»: أحسن نتيجة فردية وعدد الجولات على السيرفر، مش على الجهاز
  app.get('/api/games/draw/profile', requireUser, (req, res) => {
    let best = 0, rounds = 0, total = 0;
    try {
      const row = db.get("SELECT MAX(score) AS best, COUNT(*) AS rounds, SUM(score) AS total FROM game_results WHERE game='draw' AND user_id=? AND mode='solo'", req.me.id) || {};
      best = row.best || 0; rounds = row.rounds || 0; total = row.total || 0;
    } catch (e) { /* الجدول ممكن يكون فاضي */ }
    const w = db.get('SELECT coins, xp FROM wallet WHERE user_id = ?', req.me.id) || {};
    res.json({ ok: true, best: best, rounds: rounds, total: total, coins: w.coins || 0, xp: w.xp || 0, level: Math.floor((w.xp || 0) / 100) + 1 });
  });

  function leaderboard(game) {
    return (req, res) => {
      const rows = db.all(
        `SELECT u.username, u.name, w.xp, w.coins,
                COALESCE((SELECT SUM(l.d_coins) FROM wallet_ledger l WHERE l.user_id = w.user_id AND l.game = ?), 0) AS gameCoins
           FROM wallet w JOIN users u ON u.id = w.user_id
          WHERE u.is_bot = 0
          ORDER BY gameCoins DESC, w.xp DESC LIMIT 10`,
        game
      );
      const mine = db.get(
        'SELECT u.username, COALESCE(w.xp,0) AS xp, COALESCE(w.coins,0) AS coins FROM users u LEFT JOIN wallet w ON w.user_id = u.id WHERE u.id = ?',
        req.me.id
      ) || { username: '', xp: 0, coins: 0 };
      const { safeName } = require('./safe-name');
      res.json({
        ok: true, game,
        top: rows.map((r, i) => ({ rank: i + 1, username: r.username, name: safeName(r.name, r.username), coins: r.coins, xp: r.xp, gameCoins: r.gameCoins })),
        me: { username: mine.username, coins: mine.coins, xp: mine.xp },
      });
    };
  }

  app.get('/api/games/draw/leaderboard', requireUser, leaderboard('draw'));
  app.get('/api/games/redlight/leaderboard', requireUser, leaderboard('redlight'));

  return { mounted: true, RULES, rewardFor };
}

module.exports = { mount, rewardFor, payRound, RULES };
