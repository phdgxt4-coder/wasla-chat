'use strict';
// بستان: جداول المزرعة. كلها إضافة بس (CREATE TABLE IF NOT EXISTS)، وكلها مربوطة بـusers(id)
// بـON DELETE CASCADE عشان حذف الحساب يشيل المزرعة معاه من غير أي كود زيادة (تصميم ١٠.٢).
// My Farm tables. Additive only, every one cascades from users(id) so account deletion removes the farm.
//
// الهوك في db.js بيدّي الدالة دي كائن قاعدة البيانات اللي openDatabase بيرجّعه:
//   require('./games/bustan/schema').install(db);
// (شوف README اللعبة، القسم «التوصيل»، البند ١.)

const STATEMENTS = [
  // صف واحد لكل حساب. البلاطات والمخزن والتطوير جوه الوثايق التلاتة، والفلوس والXP كاش بيتطابق مع السجل.
  `CREATE TABLE IF NOT EXISTS farm_state (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    save_version INTEGER NOT NULL DEFAULT 1,
    revision INTEGER NOT NULL DEFAULT 1,
    tiles_unlocked INTEGER NOT NULL DEFAULT 9,
    tiles_json TEXT NOT NULL,
    inventory_json TEXT NOT NULL,
    upgrades_json TEXT NOT NULL,
    coins INTEGER NOT NULL DEFAULT 0,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    tutorial_step INTEGER NOT NULL DEFAULT 0,
    visits_open INTEGER NOT NULL DEFAULT 1,
    checksum TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  )`,
  // السجل: كل تغيير في العملات أو الXP صف، والرصيد هو المجموع. مفيش تجميع ولا مسح (تصميم ٢).
  `CREATE TABLE IF NOT EXISTS farm_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ts INTEGER NOT NULL,
    reason TEXT NOT NULL,
    delta_coins INTEGER NOT NULL DEFAULT 0,
    delta_xp INTEGER NOT NULL DEFAULT 0,
    idempotency_key TEXT,
    meta TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS farm_ledger_user_ts ON farm_ledger(user_id, ts)',
  // مفتاح المنع: صف واحد لكل (حساب، مفتاح) للأبد. ده اللي بيمنع الدفع مرتين.
  'CREATE UNIQUE INDEX IF NOT EXISTS farm_ledger_key ON farm_ledger(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL',
  // إجراء واحد = صف واحد. الرد المحفوظ هو اللي بيترجع لأي إعادة.
  `CREATE TABLE IF NOT EXISTS farm_op (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    op_id TEXT NOT NULL,
    action TEXT NOT NULL,
    body_hash TEXT,
    result_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, op_id)
  )`,
  'CREATE INDEX IF NOT EXISTS farm_op_created ON farm_op(created_at DESC)',
  // صف واحد لكل لاعب في كل ماتش تحدي خلص. زي game_results بالظبط: بيتكتب بعد الماتش ومابيتعدلش.
  `CREATE TABLE IF NOT EXISTS farm_match (
    match_id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game TEXT NOT NULL DEFAULT 'bustan',
    room_code TEXT,
    score INTEGER NOT NULL DEFAULT 0,
    place INTEGER NOT NULL,
    players INTEGER NOT NULL,
    won INTEGER NOT NULL DEFAULT 0,
    reward_coins INTEGER NOT NULL DEFAULT 0,
    reward_xp INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (match_id, user_id)
  )`,
  'CREATE INDEX IF NOT EXISTS farm_match_user ON farm_match(user_id, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS farm_match_started ON farm_match(started_at)',
  // زيارة واحدة لكل (زائر، مضيف، يوم القاهرة). ده اللي بيحدد «مساعدة واحدة في اليوم».
  `CREATE TABLE IF NOT EXISTS farm_visit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tile INTEGER NOT NULL,
    at INTEGER NOT NULL,
    day TEXT NOT NULL,
    crop TEXT
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS farm_visit_day ON farm_visit(visitor_id, host_id, day)',
  'CREATE INDEX IF NOT EXISTS farm_visit_host ON farm_visit(host_id, at DESC)',
  // الصف البايظ بيتنقل هنا زي ما هو، حرفيًا، قبل أي إصلاح. مفيش تعديل في مكانه ولا مسح.
  `CREATE TABLE IF NOT EXISTS farm_state_quarantine (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    save_version INTEGER NOT NULL,
    tiles_json TEXT NOT NULL,
    inventory_json TEXT NOT NULL,
    upgrades_json TEXT NOT NULL,
    codes TEXT NOT NULL,
    build TEXT NOT NULL,
    detected_at INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS farm_state_quarantine_user ON farm_state_quarantine(user_id, detected_at DESC)',
];

function install(db) {
  if (!db) throw new Error('bustan schema: need a database handle');
  // db اللي openDatabase بيرجّعه فيه run/get/all/tx، وممكن كمان يتبعت المحرك الخام في الاختبارات.
  if (typeof db.exec === 'function') { for (const sql of STATEMENTS) db.exec(sql); return true; }
  if (typeof db.run === 'function') { for (const sql of STATEMENTS) db.run(sql); return true; }
  throw new Error('bustan schema: need a database handle');
}

module.exports = { STATEMENTS, install };
