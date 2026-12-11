'use strict';
// «مطبخ وصلة» — Food Rush على السيرفر: بيتحقق من نتيجة الجولة ويدفع من المحفظة المشتركة.
// العميل بيلعب، والسيرفر هو اللي بيقرر الفلوس: سقف للنقط، جولة واحدة بتتدفع مرة واحدة، وحد أقصى للجولات.
const wallet = require('../../wallet');

const MAX_SCORE = 1500;      // أقصى نقط ممكنة في ٦٠ ثانية
const MAX_ACTIONS = 220;     // أقصى عدد طلبات صح أو غلط
const MIN_MS = 45000;        // الجولة لازم تكون قعدت وقتها تقريبًا


// اسم اللاعب بيتعرض لو حروفه سليمة؛ أي رموز غريبة أو ترميز مكسور بيرجع لاسم المستخدم
function safeName(name, username) {
  const n = String(name == null ? '' : name).normalize('NFC').trim();
  if (!n) return username;
  if (!/^[\p{L}\p{M}\p{N} _.-]{1,24}$/u.test(n)) return username;
  return n;
}

function rewardFor(score) {
  const s = Math.max(0, Math.min(MAX_SCORE, Math.round(Number(score) || 0)));
  return { coins: Math.min(60, Math.round(s / 10)), xp: Math.min(40, Math.round(s / 12)) };
}

function mount(app, ctx) {
  const { db, requireUser, log } = ctx;

  app.post('/api/games/foodrush/round', requireUser, (req, res) => {
    const me = req.me;
    const b = req.body || {};
    const roundId = String(b.roundId || '').slice(0, 40);
    if (!/^[a-z0-9]{6,40}$/i.test(roundId)) return res.status(400).json({ ok: false, error: 'bad_round' });
    const score = Number(b.score), done = Number(b.done), wrong = Number(b.wrong), ms = Number(b.ms);
    if (!Number.isFinite(score) || !Number.isFinite(done) || !Number.isFinite(wrong) || !Number.isFinite(ms)) return res.status(400).json({ ok: false, error: 'bad_numbers' });
    if (score < 0 || score > MAX_SCORE) return res.status(400).json({ ok: false, error: 'score_out_of_range' });
    if (done < 0 || wrong < 0 || done + wrong > MAX_ACTIONS) return res.status(400).json({ ok: false, error: 'too_many_actions' });
    if (ms < MIN_MS) return res.status(400).json({ ok: false, error: 'round_too_short' });
    const r = rewardFor(score);
    const out = wallet.credit(db, me.id, { game: 'foodrush', reason: 'round', opId: 'foodrush:' + roundId, coins: r.coins, xp: r.xp });
    return res.json({ ok: true, paid: !!(out && out.paid), coins: out ? out.coins : 0, xp: out ? out.xp : 0, level: out ? out.level : 1, reward: r });
  });

  app.get('/api/games/foodrush/leaderboard', requireUser, (req, res) => {
    const rows = db.all(
      `SELECT u.username, u.name, w.xp, w.coins,
              COALESCE((SELECT SUM(l.d_coins) FROM wallet_ledger l WHERE l.user_id = w.user_id AND l.game = 'foodrush'), 0) AS gameCoins
         FROM wallet w JOIN users u ON u.id = w.user_id
        WHERE u.is_bot = 0
        ORDER BY gameCoins DESC, w.xp DESC LIMIT 10`
    );
    const mine = db.get('SELECT u.username, COALESCE(w.xp,0) AS xp, COALESCE(w.coins,0) AS coins FROM users u LEFT JOIN wallet w ON w.user_id = u.id WHERE u.id = ?', me(req)) || { username: '', xp: 0, coins: 0 };
    res.json({ ok: true, game: 'foodrush', top: rows.map((r, i) => ({ rank: i + 1, username: r.username, name: safeName(r.name, r.username), coins: r.coins, xp: r.xp, gameCoins: r.gameCoins })), me: { username: mine.username, coins: mine.coins, xp: mine.xp } });
  });

  function me(req) { return req.me.id; }
  return { mounted: true, rewardFor };
}

module.exports = { mount, rewardFor, safeName, MAX_SCORE };
