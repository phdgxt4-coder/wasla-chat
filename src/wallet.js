'use strict';
// المحفظة المشتركة لكل ألعاب مركز الألعاب: رصيد واحد لكل حساب، ودفتر واحد لكل حركة.
// أي لعبة بتكريت من هنا بس، وكل عملية ليها معرّف فريد (op_id) فمستحيل تتكرر.
const LEVELS = [0, 30, 90, 180, 320, 520, 800, 1200, 1700, 2400]; // عتبات المستوى بالنقط

// بنشتغل على غلاف التطبيق (db.run/get/all/tx) أو على handle خام من better-sqlite3 في الاختبارات
function H(db) {
  if (typeof db.run === 'function' && typeof db.tx === 'function') return db;
  return {
    run: (sql, ...p) => db.prepare(sql).run(...p),
    get: (sql, ...p) => db.prepare(sql).get(...p),
    all: (sql, ...p) => db.prepare(sql).all(...p),
    exec: (sql) => db.exec(sql),
    tx: (fn) => db.transaction(fn)(),
  };
}

function install(dbRaw) {
  const db = H(dbRaw);
  db.exec(`CREATE TABLE IF NOT EXISTS wallet (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    coins INTEGER NOT NULL DEFAULT 0,
    xp INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS wallet_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game TEXT NOT NULL,
    reason TEXT NOT NULL,
    op_id TEXT NOT NULL,
    d_coins INTEGER NOT NULL DEFAULT 0,
    d_xp INTEGER NOT NULL DEFAULT 0,
    coins_after INTEGER NOT NULL DEFAULT 0,
    xp_after INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    UNIQUE (user_id, op_id)
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS wallet_ledger_user ON wallet_ledger(user_id, created_at DESC)');
}

function levelFor(xp) {
  let lv = 1;
  for (let i = 0; i < LEVELS.length; i++) if (xp >= LEVELS[i]) lv = i + 1;
  return lv;
}

function ensure(dbRaw, userId) {
  const db = H(dbRaw);
  db.run('INSERT OR IGNORE INTO wallet (user_id, coins, xp, updated_at) VALUES (?, 0, 0, ?)', userId, Date.now());
}

function balance(dbRaw, userId) {
  const db = H(dbRaw);
  ensure(dbRaw, userId);
  const r = db.get('SELECT coins, xp, updated_at FROM wallet WHERE user_id = ?', userId) || { coins: 0, xp: 0, updated_at: 0 };
  return { coins: Number(r.coins) || 0, xp: Number(r.xp) || 0, level: levelFor(Number(r.xp) || 0) };
}

// كريديت واحد: بيتنادى من أي لعبة. لو نفس الـop_id اتكرر للحساب، بيرجع الرصيد زي ما هو ومايدفعش تاني.
function credit(dbRaw, userId, { game, reason, opId, coins = 0, xp = 0 }) {
  const db = H(dbRaw);
  if (!userId) throw new Error('no_user');
  if (!opId) throw new Error('no_op_id');
  const c = Math.round(Number(coins) || 0);
  const x = Math.round(Number(xp) || 0);
  let out = null;
  db.tx(() => {
    ensure(db, userId);
    const dup = db.get('SELECT id FROM wallet_ledger WHERE user_id = ? AND op_id = ?', userId, opId);
    if (dup) { out = { paid: false, ...balance(db, userId) }; return; }
    db.run('UPDATE wallet SET coins = coins + ?, xp = xp + ?, updated_at = ? WHERE user_id = ?', c, x, Date.now(), userId);
    const after = db.get('SELECT coins, xp FROM wallet WHERE user_id = ?', userId);
    db.run('INSERT INTO wallet_ledger (user_id, game, reason, op_id, d_coins, d_xp, coins_after, xp_after, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      userId, String(game || ''), String(reason || ''), opId, c, x, after.coins, after.xp, Date.now());
    out = { paid: true, coins: after.coins, xp: after.xp, level: levelFor(after.xp) };
  });
  return out;
}

// صرف من المحفظة: نفس الدفتر ونفس الحماية من التكرار، بس بالعكس.
// بيرجع { ok:true, coins, xp, level } لو اتصرف، أو { ok:false, error:'insufficient' } لو الرصيد مش كفاية،
// أو { ok:false, error:'duplicate' } لو نفس الـop_id اتصرف قبل كده (فمستحيل الحساب يتخصم مرتين لنفس الحاجة).
function spend(dbRaw, userId, { game, reason, opId, coins = 0 } = {}) {
  const db = H(dbRaw);
  const c = Math.abs(Math.round(Number(coins) || 0));
  let out = null;
  db.tx(() => {
    ensure(db, userId);
    const dup = db.get('SELECT id FROM wallet_ledger WHERE user_id = ? AND op_id = ?', userId, opId);
    if (dup) { out = { ok: false, error: 'duplicate', ...balance(db, userId) }; return; }
    const row = db.get('SELECT coins, xp FROM wallet WHERE user_id = ?', userId) || { coins: 0, xp: 0 };
    if ((Number(row.coins) || 0) < c) { out = { ok: false, error: 'insufficient', coins: Number(row.coins) || 0, xp: Number(row.xp) || 0, level: levelFor(Number(row.xp) || 0) }; return; }
    db.run('UPDATE wallet SET coins = coins - ?, updated_at = ? WHERE user_id = ?', c, Date.now(), userId);
    const after = db.get('SELECT coins, xp FROM wallet WHERE user_id = ?', userId);
    db.run('INSERT INTO wallet_ledger (user_id, game, reason, op_id, d_coins, d_xp, coins_after, xp_after, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)',
      userId, String(game || ''), String(reason || ''), opId, -c, after.coins, after.xp, Date.now());
    out = { ok: true, coins: after.coins, xp: after.xp, level: levelFor(after.xp) };
  });
  return out;
}

// نقل أرصدة المزرعة القديمة للمحفظة مرة واحدة لكل حساب، بنفس القيمة بالظبط.
function migrateFarm(dbRaw) {
  const db = H(dbRaw);
  const has = db.get("SELECT 1 ok FROM sqlite_master WHERE type='table' AND name='farm_state'");
  if (!has) return { migrated: 0 };
  const rows = db.all('SELECT user_id, coins, xp FROM farm_state');
  let n = 0;
  for (const r of rows) {
    const res = credit(db, r.user_id, { game: 'bustan', reason: 'migrate-farm-balance', opId: 'farm-migrate:' + r.user_id, coins: r.coins, xp: r.xp });
    if (res && res.paid) n++;
  }
  return { migrated: n, total: rows.length };
}

module.exports = { install, credit, spend, balance, levelFor, migrateFarm, LEVELS };
