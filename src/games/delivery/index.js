'use strict';
// «توصيلية» — محاكي التوصيل على السيرفر: العميل بيسوق، والسيرفر هو اللي بيحسب النقط والمكافأة.
// السيرفر بيرفض الأرقام المستحيلة، وبيدفع جولة واحدة مرة واحدة بمعرّف فريد، وبسقف يومي.
const wallet = require('../../wallet');

const RULES = {
  maxOrders: 8,          // سقف تحقق على السيرفر، مش طول الشيفت: الشيفت ٣ محطات من CFG.ordersPerShift في drive.js
  minMs: 30000,          // الجولة لازم تكون قعدت وقتها تقريبًا
  maxMs: 15 * 60 * 1000,
  maxCrashes: 40,
  maxViolations: 40,     // مخالفات مرور (إشارة حمراء أو زيادة سرعة)
  violationPenalty: 5,   // كل مخالفة بتنقص ٥ نقط
  maxRevives: 3,         // أقصى إحياء في الشيفت
  reviveCost: 50,        // الإحياء بيتخصم من عملات الجولة، مش بيتدفع فلوس
  dailyPaid: 12,         // أقصى جولات مدفوعة في اليوم
  maxScore: 1000,
};

// اسم اللاعب بيتعرض لو حروفه سليمة؛ أي رموز غريبة أو ترميز مكسور بيرجع لاسم المستخدم
function safeName(name, username) {
  const n = String(name == null ? '' : name).normalize('NFC').trim();
  if (!n) return username;
  if (!/^[\p{L}\p{M}\p{N} _.-]{1,24}$/u.test(n)) return username;
  return n;
}

// النقط بتتحسب على السيرفر من وقائع الجولة، مش من رقم بيجي من العميل
function scoreFor(orders, safety, crashes, violations) {
  const o = Math.max(0, Math.min(RULES.maxOrders, Math.round(Number(orders) || 0)));
  const s = Math.max(0, Math.min(100, Math.round(Number(safety) || 0)));
  const c = Math.max(0, Math.min(RULES.maxCrashes, Math.round(Number(crashes) || 0)));
  const v = Math.max(0, Math.min(RULES.maxViolations, Math.round(Number(violations) || 0)));
  const clean = Math.max(0, 100 - c * 3);        // السلامة الحقيقية = اللي حصل فعلاً مش اللي العميل قاله
  const safe = Math.min(s, clean);
  return Math.max(0, Math.min(RULES.maxScore, o * 100 + safe * 2 - v * RULES.violationPenalty));
}

// الإحياء بيتخصم من عملات الجولة نفسها: مفيش فلوس حقيقية ولا شراء
function rewardAfterRevives(reward, revives) {
  const n = Math.max(0, Math.min(RULES.maxRevives, Math.round(Number(revives) || 0)));
  const cost = n * RULES.reviveCost;
  return {
    coins: Math.max(0, reward.coins - cost),
    xp: Math.max(1, reward.xp - n * 5),
    reviveCost: cost,
  };
}

function rewardFor(score) {
  const s = Math.max(0, Math.min(RULES.maxScore, Math.round(Number(score) || 0)));
  return {
    coins: Math.max(1, Math.min(60, Math.round((60 * s) / RULES.maxScore))),
    xp: Math.max(1, Math.min(40, Math.round((40 * s) / RULES.maxScore))),
  };
}

function mount(app, ctx) {
  const { db, requireUser } = ctx;
  const DAY_MS = 24 * 60 * 60 * 1000;

  function paidToday(userId) {
    const row = db.get(
      "SELECT COUNT(*) AS n FROM wallet_ledger WHERE user_id = ? AND game = 'delivery' AND reason = 'round' AND created_at >= ?",
      userId, Date.now() - DAY_MS
    );
    return (row && row.n) || 0;
  }

  app.post('/api/games/delivery/round', requireUser, (req, res) => {
    const b = req.body || {};
    const roundId = String(b.roundId || '').slice(0, 40);
    if (!/^[a-z0-9]{6,40}$/i.test(roundId)) return res.status(400).json({ ok: false, error: 'bad_round' });
    const orders = Number(b.orders), safety = Number(b.safety), crashes = Number(b.crashes), ms = Number(b.ms);
    if (![orders, safety, crashes, ms].every(Number.isFinite)) return res.status(400).json({ ok: false, error: 'bad_numbers' });
    if (orders < 0 || orders > RULES.maxOrders) return res.status(400).json({ ok: false, error: 'orders_out_of_range' });
    if (safety < 0 || safety > 100) return res.status(400).json({ ok: false, error: 'safety_out_of_range' });
    if (crashes < 0 || crashes > RULES.maxCrashes) return res.status(400).json({ ok: false, error: 'crashes_out_of_range' });
    const violations = Number(b.violations || 0), revives = Number(b.revives || 0);
    if (!Number.isFinite(violations) || violations < 0 || violations > RULES.maxViolations) return res.status(400).json({ ok: false, error: 'violations_out_of_range' });
    if (!Number.isFinite(revives) || revives < 0 || revives > RULES.maxRevives) return res.status(400).json({ ok: false, error: 'revives_out_of_range' });
    if (ms < RULES.minMs || ms > RULES.maxMs) return res.status(400).json({ ok: false, error: 'bad_duration' });
    if (b.finished === false) return res.status(400).json({ ok: false, error: 'round_unfinished' });
    if (paidToday(req.me.id) >= RULES.dailyPaid) return res.status(429).json({ ok: false, error: 'daily_cap' });

    const score = scoreFor(orders, safety, crashes, violations);
    const r = rewardAfterRevives(rewardFor(score), revives);
    const out = wallet.credit(db, req.me.id, { game: 'delivery', reason: 'round', opId: 'delivery:' + roundId, coins: r.coins, xp: r.xp });
    // نتايج الشيفت بتتحفظ على السيرفر عشان التقدّم (أفضل نتيجة وعدد الشيفتات) يفضل موجود
    // لو اللاعب فتح من جهاز تاني أو مسح بيانات المتصفح. بنكتب مرة واحدة لكل جولة (out.paid).
    if (out && out.paid) {
      try {
        db.run('INSERT INTO game_results (game, user_id, mode, score, place, players, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          'delivery', req.me.id, 'shift', score, 0, 1, Date.now());
      } catch (e) { /* التقدّم مش هيوقف الجولة */ }
    }
    return res.json({
      ok: true,
      paid: !!(out && out.paid),
      score,
      coins: out ? out.coins : 0,
      xp: out ? out.xp : 0,
      level: out ? out.level : 1,
      reward: { coins: r.coins, xp: r.xp },
      reviveCost: r.reviveCost,
      leftToday: Math.max(0, RULES.dailyPaid - paidToday(req.me.id)),
    });
  });

  // تقدّم اللاعب محفوظ على السيرفر: أفضل نتيجة وعدد الشيفتات، مش في المتصفح بس.
  app.get('/api/games/delivery/progress', requireUser, (req, res) => {
    const row = db.get("SELECT COALESCE(MAX(score), 0) AS best, COUNT(*) AS shifts FROM game_results WHERE user_id = ? AND game = 'delivery'", req.me.id) || {};
    const w = wallet.balance(db, req.me.id) || { coins: 0, xp: 0, level: 1 };
    res.json({
      ok: true, game: 'delivery',
      best: Number(row.best) || 0,
      shifts: Number(row.shifts) || 0,
      coins: w.coins, xp: w.xp, level: w.level,
      leftToday: Math.max(0, RULES.dailyPaid - paidToday(req.me.id)),
    });
  });

  app.get('/api/games/delivery/leaderboard', requireUser, (req, res) => {
    const rows = db.all(
      `SELECT u.username, u.name, w.xp, w.coins,
              COALESCE((SELECT SUM(l.d_coins) FROM wallet_ledger l WHERE l.user_id = w.user_id AND l.game = 'delivery'), 0) AS gameCoins
         FROM wallet w JOIN users u ON u.id = w.user_id
        WHERE u.is_bot = 0
        ORDER BY gameCoins DESC, w.xp DESC LIMIT 10`
    );
    const mine = db.get('SELECT u.username, COALESCE(w.xp,0) AS xp, COALESCE(w.coins,0) AS coins FROM users u LEFT JOIN wallet w ON w.user_id = u.id WHERE u.id = ?', req.me.id) || { username: '', xp: 0, coins: 0 };
    res.json({
      ok: true, game: 'delivery',
      top: rows.map((r, i) => ({ rank: i + 1, username: r.username, name: safeName(r.name, r.username), coins: r.coins, xp: r.xp, gameCoins: r.gameCoins })),
      me: { username: mine.username, coins: mine.coins, xp: mine.xp },
    });
  });

  return { mounted: true, RULES, scoreFor, rewardFor, rewardAfterRevives, safeName };
}

module.exports = { mount, RULES, scoreFor, rewardFor, rewardAfterRevives, safeName };
