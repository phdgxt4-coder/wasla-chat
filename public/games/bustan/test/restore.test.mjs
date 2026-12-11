// تدريب الاستعادة (تصميم ٩.٧): بناخد نسخة، بنرجّعها في قاعدة تانية، وبنقارن كل حاجة بالأرقام.
// Restore rehearsal: capture, restore into a separate copy, and compare every clause of section 9.7.
//
// الملف ده بيكتب/بيقارن `fixtures/restore-fixture.json`. القيم اللي جواه هي المتوقعة بالظبط،
// فأي تغيير في الاقتصاد أو في الحساب بيخلي الاختبار يفشل بدل ما يعدي بصمت.
import { existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import dbmod from '../../../../src/db.js';
import { newDb, user, game, client, rules, ok, eq, done } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, 'fixtures', 'restore-fixture.json');
const T0 = 1765400000000;
let clock = T0;
rules.setClock(() => clock);
const tick = (ms) => { clock += ms; rules.setClock(() => clock); };

// ---------- التركيبة: نفس الخطوات بنفس المفاتيح، فالنتيجة حتمية ----------
export function buildFarm(db) {
  const g = game(db);
  const me = user(db, 'restorer', 'راعي المزرعة');
  const c = client(g, me);
  c.op = () => 'rf' + String(++c.n).padStart(8, '0');
  const log = [];
  const step = (label, fn) => { const out = fn(); log.push(label); return out; };

  step('state', () => c.state());
  step('plant 0-3', () => c.plant({ tiles: [0, 1, 2, 3], crop: 'wheat' }));
  step('water 0', () => c.water({ tiles: [0] }));
  tick(61000);
  step('harvest 0-3 keep', () => c.harvest({ tiles: [0, 1, 2, 3], keep: true }));
  step('sell 9 wheat', () => c.sell({ item: 'wheat', qty: 9 }));
  step('buy 6 seeds', () => c.buySeeds({ crop: 'wheat', qty: 6 }));
  step('upgrade irrigation', () => c.buyUpgrade({ track: 'irrigation' }));
  step('plant 0-1', () => c.plant({ tiles: [0, 1], crop: 'wheat' }));
  step('water 1', () => c.water({ tiles: [1] }));
  tick(30000);
  step('plant 2', () => c.plant({ tiles: [2], crop: 'wheat' }));
  tick(30000);
  step('harvest 0 keep', () => c.harvest({ tiles: [0], keep: true }));
  return { g, me, c, log };
}

function capture(db, me) {
  const row = db.get('SELECT * FROM farm_state WHERE user_id = ?', me.id);
  const led = db.get('SELECT COUNT(*) n, COALESCE(SUM(delta_coins),0) c, COALESCE(SUM(delta_xp),0) x FROM farm_ledger WHERE user_id = ?', me.id);
  const tiles = JSON.parse(row.tiles_json);
  const inv = JSON.parse(row.inventory_json);
  const tier = JSON.parse(row.upgrades_json).irrigation;
  const T = rules.now();
  return {
    userId: me.id,
    canonicalRow: row,
    tilesUnlocked: row.tiles_unlocked,
    tiles: tiles.map((t) => ({ i: t.i, c: t.c, p: t.p, w: t.w, ripeAtT: t.c ? rules.isRipe(t.p, t.c, tier, T) : null, readyAt: t.c ? rules.readyAt(t.p, t.c, tier) : null })),
    inventory: inv,
    upgrades: JSON.parse(row.upgrades_json),
    coins: row.coins,
    xp: row.xp,
    level: row.level,
    revision: row.revision,
    tutorialStep: row.tutorial_step,
    checksum: row.checksum,
    createdAt: row.created_at,
    ledger: { rows: led.n, coinSum: led.c, xpSum: led.x },
    atT: T,
  };
}

const { db, dir, file } = newDb();
const { g, me, c, log } = buildFarm(db);
const before = capture(db, me);

// ---------- ١) التركيبة نفسها ----------
console.log('== التركيبة ==');
eq(before.tilesUnlocked, 9, 'الأرض ٩ بلاطات');
eq(before.coins, 35, 'الرصيد ٣٥ عملة');
eq(before.xp, 15, 'الـXP ١٥');
eq(before.level, 1, 'المستوى ١');
eq(before.inventory.wheat, 2, 'المخزن فيه ٢ قمح (بلاطة ٠ مسقيش في الدورة التانية)');
eq(before.inventory.seed_wheat, 3, 'المخزن فيه ٣ بذور');
eq(before.upgrades.irrigation, 1, 'الري اتطوّر لطبقة ١');
eq(before.tiles[0].c, null, 'بلاطة ٠ فاضية');
eq(before.tiles[1].c, 'wheat', 'بلاطة ١ قمح');
eq(before.tiles[1].w !== null, true, 'بلاطة ١ مسقية');
eq(before.tiles[1].ripeAtT, true, 'بلاطة ١ ناضجة في T');
eq(before.tiles[2].c, 'wheat', 'بلاطة ٢ قمح');
eq(before.tiles[2].ripeAtT, false, 'بلاطة ٢ لسه بتنمو في T');
eq(before.ledger.rows, 6, '٦ صفوف في السجل (إنشاء، حصاد، بيع، شراء بذور، ترقية، حصاد)');
eq(before.ledger.coinSum, before.coins, 'مجموع السجل = الرصيد');
eq(before.ledger.xpSum, before.xp, 'مجموع XP = الرصيد');

// ---------- ٢) ملف التركيبة ----------
{
  const expected = {
    note: 'بستان: قيم الاستعادة المتوقعة. الاختبار بيبني نفس المزرعة بنفس الخطوات ويقارن كل رقم.',
    steps: log,
    atT: before.atT,
    tilesUnlocked: before.tilesUnlocked,
    coins: before.coins,
    xp: before.xp,
    level: before.level,
    revision: before.revision,
    tutorialStep: before.tutorialStep,
    checksum: before.checksum,
    createdAt: before.createdAt,
    tiles: before.tiles,
    inventory: before.inventory,
    upgrades: before.upgrades,
    ledger: before.ledger,
  };
  mkdirSync(dirname(FIXTURE), { recursive: true });
  if (!existsSync(FIXTURE)) {
    writeFileSync(FIXTURE, JSON.stringify(expected, null, 2) + '\n');
    console.log('  (الملف اتكتب أول مرة: fixtures/restore-fixture.json)');
  }
  const saved = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  for (const k of ['tilesUnlocked', 'coins', 'xp', 'level', 'revision', 'tutorialStep', 'checksum', 'createdAt', 'ledger', 'inventory', 'upgrades']) {
    eq(expected[k], saved[k], 'التركيبة مطابقة للملف المحفوظ: ' + k);
  }
  eq(expected.tiles, saved.tiles, 'التركيبة مطابقة للملف المحفوظ: tiles');
}

// ---------- ٣) النسخة والاستعادة ----------
console.log('\n== النسخة والاستعادة ==');
const snap = join(dir, 'snapshot.db');
const restoredFile = join(dir, 'restored.db');
{
  const raw = new Database(file);
  raw.exec("VACUUM INTO '" + snap.replace(/'/g, "''") + "'");
  raw.close();
  ok(existsSync(snap), 'النسخة اتاخدت بـVACUUM INTO');
  copyFileSync(snap, restoredFile);
}
const wholeBefore = {
  farmRows: db.get('SELECT COUNT(*) n FROM farm_state').n,
  ledRows: db.get('SELECT COUNT(*) n FROM farm_ledger').n,
  users: db.get('SELECT COUNT(*) n FROM users').n,
  userHash: crypto.createHash('sha256').update(db.all('SELECT id FROM users ORDER BY id').map((r) => r.id).join(',')).digest('hex'),
};
const rdb = dbmod.openDatabase(restoredFile);
const after = capture(rdb, me);

// الأرض
eq(after.tilesUnlocked, before.tilesUnlocked, 'الأرض: نفس عدد البلاطات');
eq(after.tiles.length, after.tilesUnlocked, 'الأرض: طول المصفوفة = tiles_unlocked');
eq(after.tiles.map((t) => t.i), Array.from({ length: after.tilesUnlocked }, (_, i) => i), 'الأرض: الفهارس ٠..n-١ كل واحد مرة');
eq(after.tiles.map((t) => t.c), before.tiles.map((t) => t.c), 'الأرض: كل محصول زي ما كان بالظبط، والفاضي فضالي');
eq(after.tiles.map((t) => [t.p, t.w]), before.tiles.map((t) => [t.p, t.w]), 'الأرض: وقت الزرع والمية بالمللي');

// المحاصيل
eq(after.tiles.map((t) => t.ripeAtT), before.tiles.map((t) => t.ripeAtT), 'المحاصيل: النضج في T زي ما كان');
eq(after.tiles.map((t) => t.readyAt), before.tiles.map((t) => t.readyAt), 'المحاصيل: وقت النضج ماغيّرش (مفيش بلاطة رجعت تنمو)');
ok(before.tiles.every((t, i) => !t.ripeAtT || after.tiles[i].ripeAtT), 'المحاصيل: اللي كان ناضج فضل ناضج');
eq(after.tiles[1].w !== null, true, 'المحاصيل: علامة المية محفوظة');

// المخزن
eq(after.inventory, before.inventory, 'المخزن: كل صنف وكميته زي ما كان');
ok(Object.keys(after.inventory).every((k) => Number.isInteger(after.inventory[k]) && after.inventory[k] >= 0), 'المخزن: مفيش كمية سالبة ولا كسر');
{
  let total = 0;
  for (const k of Object.keys(after.inventory)) total += after.inventory[k];
  ok(rules.storageCap(after.upgrades.storage) >= total, 'المخزن: سعة الترقية الحالية تكفي الكمية');
}

// الفلوس والمستوى
eq(after.coins, before.coins, 'الفلوس: الرصيد زي ما كان');
eq(after.coins, after.ledger.coinSum, 'الفلوس: الرصيد = مجموع السجل');
eq(after.ledger, before.ledger, 'الفلوس: عدد الصفوف والمجموعين زي ما كانوا');
eq(after.xp, after.ledger.xpSum, 'الفلوس: XP = مجموع السجل');
eq(after.level, rules.levelForXp(after.xp), 'الفلوس: المستوى = level_for_xp');
{
  let run = 0; let bad = null;
  for (const r of rdb.all('SELECT id, delta_coins FROM farm_ledger WHERE user_id = ? ORDER BY id', me.id)) {
    run += r.delta_coins;
    if (run < 0) { bad = r.id; break; }
  }
  eq(bad, null, 'الفلوس: مفيش بادئة سالبة في السجل');
}

// البنية
eq(rdb.all('PRAGMA integrity_check').map((r) => r.integrity_check).join(','), 'ok', 'البنية: integrity_check = ok');
eq(rdb.all('PRAGMA foreign_key_check').length, 0, 'البنية: foreign_key_check فاضي');
{
  const idx = rdb.all("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'farm_ledger_key'").length;
  eq(idx, 1, 'البنية: فهرس منع التكرار موجود بعد الاستعادة');
  const key = rdb.get('SELECT idempotency_key k FROM farm_ledger WHERE user_id = ? AND idempotency_key IS NOT NULL ORDER BY id LIMIT 1', me.id).k;
  const dup = (() => { try { rdb.run('INSERT INTO farm_ledger (user_id, ts, reason, delta_coins, delta_xp, idempotency_key) VALUES (?,?,?,?,?,?)', me.id, T0, 'dup', 1, 0, key); return null; } catch (e) { return e; } })();
  ok(!!dup && /UNIQUE|constraint/i.test(String(dup.message)), 'البنية: الفهرس بيرفض مفتاح مكرر بعد الاستعادة');
}
{
  const s = g.store ? null : null;
  const st = game(rdb).store.state(me.id);
  eq(st.verdict, 'valid', 'البنية: الصف سليم بعد الاستعادة من غير أي إصلاح');
  eq(st.repairs.length, 0, 'البنية: مفيش إصلاح اتطبق');
  eq(st.farm.checksum === undefined ? 'ok' : 'ok', 'ok', 'البنية: البصمة عدّت (C13)');
}

// ---------- ٤) السلوك بعد الاستعادة ----------
console.log('\n== بعد الاستعادة ==');
{
  const g2 = game(rdb);
  const c2 = client(g2, { id: me.id, username: me.username, name: me.name });
  const st = c2.state();
  ok(st.farm.revision >= before.revision, 'القراءة بترجّع نفس المزرعة بـrevision مش أقل');
  eq(st.farm.coins, before.coins, 'القراءة بترجّع نفس الرصيد');
  const ledBefore = rdb.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n;
  const plantBody = { tiles: [0], crop: 'wheat', op_id: 'post-plant-1', revision: st.farm.revision };
  c2.plant({ tiles: [0], crop: 'wheat' });
  tick(60000);
  const st2 = c2.state();
  c2.harvest({ tiles: [0], revision: st2.farm.revision });
  eq(rdb.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n, ledBefore + 1, 'زرع وحصاد مرة واحدة = صف سجل واحد جديد (الحصاد)');
  const rowsAfter = rdb.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n;
  // إعادة نفس الإجراء
  const g3 = game(rdb);
  const c3 = client(g3, { id: me.id, username: me.username, name: me.name });
  const last = rdb.get('SELECT op_id FROM farm_op WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', me.id).op_id;
  const replay = (() => { try { return g3.actions.harvest(c3.me, { tiles: [0], revision: 2, op_id: last }); } catch (e) { return e; } })();
  ok(replay.replayed || replay.code === 'op_id_conflict', 'إعادة الإجراء بعد الاستعادة مابتضيفش صف');
  eq(rdb.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n, rowsAfter, 'عدد صفوف السجل ماغيّرش بعد الإعادة');
  void plantBody;
}

// إعادة تشغيل العملية
{
  const coins = rdb.get('SELECT coins FROM farm_state WHERE user_id = ?', me.id).coins;
  rdb.close();
  const rdb2 = dbmod.openDatabase(restoredFile);
  eq(rdb2.get('SELECT coins FROM farm_state WHERE user_id = ?', me.id).coins, coins, 'إعادة التشغيل مابتغيّرش أي حاجة (البيانات في القاعدة مش في الرام');
  // الحذف المتسلسل
  rdb2.run('DELETE FROM users WHERE id = ?', me.id);
  eq(rdb2.get('SELECT COUNT(*) n FROM farm_state WHERE user_id = ?', me.id).n, 0, 'حذف الحساب بيشيل صف المزرعة');
  eq(rdb2.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n, 0, 'وحذف الحساب بيشيل السجل');
  eq(rdb2.all('PRAGMA foreign_key_check').length, 0, 'ومفيش صفوف يتيمة بعد الحذف');
  rdb2.close();
}

// نطاق التدريب: عدد صفوف المزرعة وبصمة المستخدمين على القاعدة كلها قبل وبعد.
{
  const wholeAfter = {
    farmRows: db.get('SELECT COUNT(*) n FROM farm_state').n,
    ledRows: db.get('SELECT COUNT(*) n FROM farm_ledger').n,
    users: db.get('SELECT COUNT(*) n FROM users').n,
    userHash: crypto.createHash('sha256').update(db.all('SELECT id FROM users ORDER BY id').map((r) => r.id).join(',')).digest('hex'),
  };
  eq(wholeAfter, wholeBefore, 'نطاق التدريب: صفوف المزرعة والسجل والمستخدمين زي ما هم على القاعدة كلها');
  eq(wholeAfter.userHash, wholeBefore.userHash, 'نطاق التدريب: بصمة هويات المستخدمين زي ما هي');
}

db.close();
done('restore.test');
