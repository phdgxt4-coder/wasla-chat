// SAVE-INTERRUPT-1: انقطاع الحفظ في النص. الأرقام هنا هي اللي بتتبعت للليدر، مش تقديرات.
// SAVE-INTERRUPT-1: a save interrupted mid-flight. These are measured numbers, not estimates.
//
// نقطة الإجهاض الأولى: الـcommit حصل والرد ضاع (بنرمي الرد).
// نقطة الإجهاض التانية: فشل جوه العملية قبل الـcommit (trigger بيرفض صف farm_op)، فالعملية كلها بترجع.
import { newDb, user, game, client, rules, ok, eq, done } from './lib.mjs';
import dbmod from '../../../../src/db.js';

const T = 1765400000000;
rules.setClock(() => T);

const { db, file } = newDb();
const g = game(db);
const me = user(db, 'interrupt', 'سامح');
const c = client(g, me);

// ---------- التركيبة: ١٠٠ عملة، ٤ بذور قمح، بلاطة ٣ فاضية، بلاطة ٥ قمح ناضجة ----------
{
  c.state(); // بيعمل الصف
  const tiles = rules.emptyTiles(9);
  tiles[5] = { i: 5, c: 'wheat', p: T - 120000, w: null };
  const inv = rules.starterInventory();
  inv.seed_wheat = 4;
  const up = rules.starterUpgrades();
  const coins = 100; // الكاش لازم يطابق السجل (+١٠٠ تحت)
  const xp = 0;
  const checksum = rules.checksumOf({ save_version: 1, tiles_unlocked: 9, tiles, inventory: inv, upgrades: up, coins, xp, level: 1, tutorial_step: 8 });
  db.run('UPDATE farm_state SET tiles_json = ?, inventory_json = ?, upgrades_json = ?, tutorial_step = 8, coins = 100, xp = 0, level = 1, checksum = ?, revision = 1, created_at = ? WHERE user_id = ?',
    JSON.stringify(tiles), JSON.stringify(inv), JSON.stringify(up), checksum, T - 3600000, me.id);
  db.run('DELETE FROM farm_ledger WHERE user_id = ?', me.id);
  db.run('INSERT INTO farm_ledger (user_id, ts, reason, delta_coins, delta_xp, idempotency_key) VALUES (?,?,?,?,0,NULL)', me.id, T, 'fixture_setup', 100);
  db.run('DELETE FROM farm_op WHERE user_id = ?', me.id);
  const s = c.state();
  eq(s.verdict, 'valid', 'التركيبة سليمة (verdict=valid)');
  eq(s.farm.coins, 100, 'التركيبة: ١٠٠ عملة');
  eq(s.farm.inventory.seed_wheat, 4, 'التركيبة: ٤ بذور');
  eq(s.farm.tiles[3].c, null, 'التركيبة: بلاطة ٣ فاضية');
  eq(s.farm.tiles[5].c, 'wheat', 'التركيبة: بلاطة ٥ قمح');
  eq(rules.isRipe(s.farm.tiles[5].p, 'wheat', 0, T), true, 'التركيبة: بلاطة ٥ ناضجة');
}

function snap(label) {
  const row = db.get('SELECT coins, xp, level, revision, tiles_json, inventory_json FROM farm_state WHERE user_id = ?', me.id);
  const tiles = JSON.parse(row.tiles_json);
  const inv = JSON.parse(row.inventory_json);
  const led = db.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n;
  const ops = db.get('SELECT COUNT(*) n FROM farm_op WHERE user_id = ?', me.id).n;
  const sum = db.get('SELECT COALESCE(SUM(delta_coins),0) s FROM farm_ledger WHERE user_id = ?', me.id).s;
  const out = {
    label, coins: row.coins, ledgerSum: sum, xp: row.xp, revision: row.revision,
    ledgerRows: led, opRows: ops, seeds: inv.seed_wheat, tile3: tiles[3].c, tile5: tiles[5].c,
    h1: db.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ? AND idempotency_key = ?', me.id, H1).n,
    p1: db.get('SELECT COUNT(*) n FROM farm_op WHERE user_id = ? AND op_id = ?', me.id, P1).n,
  };
  console.log('  ' + JSON.stringify(out));
  return out;
}

console.log('\n== SAVE-INTERRUPT-1 ==');
const H1 = 'H1-0000-0000-0000-000000000001';
const P1 = 'P1-0000-0000-0000-000000000001';
let s0, s1, s2, s3, s4, s5;

// خطوة ١: الحصاد بيكمل، والرد بيضيع قبل ما العميل يقراه.
{
  const body = { tiles: [5], op_id: H1, revision: 1 };
  g.actions.harvest(c.me, body); // الرد بيترمي: ده بالظبط «الـcommit حصل والرد ضاع»
  s1 = snap('step1 commit + lost response');
  eq(s1.coins, 110, 'خطوة ١: الرصيد ١١٠');
  eq(s1.ledgerSum, 110, 'خطوة ١: مجموع السجل ١١٠');
  eq(s1.tile5, null, 'خطوة ١: بلاطة ٥ بقت فاضية');
  eq(s1.revision, 2, 'خطوة ١: الـrevision زاد واحد');
  eq(s1.h1, 1, 'خطوة ١: صف سجل واحد بالمفتاح H1');
  eq(s1.ledgerRows, 2, 'خطوة ١: صفين في السجل');
  s0 = s1;
}

// خطوة ٢: إعادة بنفس الجسم ونفس المفتاح.
{
  const out = g.actions.harvest(c.me, { tiles: [5], op_id: H1, revision: 1 });
  ok(out.replayed, 'خطوة ٢: الرد المحفوظ رجع');
  eq(out.revision, 2, 'خطوة ٢: نفس الـrevision');
  s2 = snap('step2 retry same body');
  eq(s2.coins, 110, 'خطوة ٢: الرصيد لسه ١١٠');
  eq(s2.ledgerRows, 2, 'خطوة ٢: مفيش صف سجل جديد');
  eq(s2.opRows, 1, 'خطوة ٢: مفيش صف إجراء جديد');
  eq(s2.h1, 1, 'خطوة ٢: صف H1 واحد بس');
  eq(s2.revision, 2, 'خطوة ٢: الـrevision ماغيّرش');
}

// خطوة ٣: الزرع بيتقتل جوه العملية قبل الـcommit (فشل حقيقي عند آخر خطوة).
{
  db.run("CREATE TRIGGER test_abort BEFORE INSERT ON farm_op WHEN NEW.op_id = 'P1-0000-0000-0000-000000000001' BEGIN SELECT RAISE(ABORT, 'simulated crash before commit'); END");
  const err = (() => { try { g.actions.plant(c.me, { tiles: [3], crop: 'wheat', op_id: P1, revision: 2 }); return null; } catch (e) { return e; } })();
  db.run('DROP TRIGGER test_abort');
  ok(!!err, 'خطوة ٣: العملية فشلت قبل الـcommit');
  s3 = snap('step3 abort before commit');
  eq(s3.tile3, null, 'خطوة ٣: بلاطة ٣ لسه فاضية');
  eq(s3.seeds, 4, 'خطوة ٣: البذور لسه ٤');
  eq(s3.p1, 0, 'خطوة ٣: مفيش صف إجراء لـP1');
  eq(s3.revision, 2, 'خطوة ٣: الـrevision ماغيّرش (التراجع رجّع كل حاجة)');
}

// خطوة ٤: إعادة بنفس الجسم ونفس المفتاح بعد التراجع.
{
  const out = g.actions.plant(c.me, { tiles: [3], crop: 'wheat', op_id: P1, revision: 2 });
  eq(out.planted, 1, 'خطوة ٤: الزرع اتنفذ');
  s4 = snap('step4 retry after rollback');
  eq(s4.tile3, 'wheat', 'خطوة ٤: بلاطة ٣ فيها قمح');
  eq(s4.seeds, 3, 'خطوة ٤: البذور بقت ٣');
  eq(s4.p1, 1, 'خطوة ٤: صف إجراء واحد لـP1');
  eq(s4.revision, 3, 'خطوة ٤: الـrevision زاد واحد');
  eq(s4.coins, 110, 'خطوة ٤: الرصيد ١١٠');
}

// خطوة ٥: إعادة تشغيل العملية. الاتنين بيتعادوا تاني على قاعدة جديدة مقروءة من نفس الملف.
{
  db.close();
  const db2 = dbmod.openDatabase(file);
  const g2 = game(db2);
  const me2 = { id: me.id, username: me.username, name: me.name };
  const h = g2.actions.harvest(me2, { tiles: [5], op_id: H1, revision: 1 });
  const p = g2.actions.plant(me2, { tiles: [3], crop: 'wheat', op_id: P1, revision: 2 });
  ok(h.replayed && p.replayed, 'خطوة ٥: الاتنين رجعوا الرد المحفوظ بعد إعادة التشغيل');
  const row = db2.get('SELECT coins, revision, tiles_json, inventory_json FROM farm_state WHERE user_id = ?', me.id);
  const tiles = JSON.parse(row.tiles_json);
  const inv = JSON.parse(row.inventory_json);
  const led = db2.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n;
  const ops = db2.get('SELECT COUNT(*) n FROM farm_op WHERE user_id = ?', me.id).n;
  s5 = { label: 'step5 after restart', coins: row.coins, revision: row.revision, ledgerRows: led, opRows: ops, seeds: inv.seed_wheat, tile3: tiles[3].c, tile5: tiles[5].c };
  console.log('  ' + JSON.stringify(s5));
  eq(s5.coins, 110, 'خطوة ٥: الرصيد ١١٠');
  eq(s5.seeds, 3, 'خطوة ٥: البذور ٣');
  eq(s5.tile3, 'wheat', 'خطوة ٥: بلاطة ٣ مزروعة مرة واحدة');
  eq(s5.ledgerRows, 2, 'خطوة ٥: السجل لسه صفين');
  eq(s5.opRows, 2, 'خطوة ٥: صفين إجراء بس (H1 وP1)');
  eq(s5.revision, 3, 'خطوة ٥: الـrevision ٣');

  // الحالة السالبة: نفس المفتاح بجسم مختلف.
  const before = { coins: row.coins, revision: row.revision, led, ops };
  const bad = (() => { try { g2.actions.harvest(me2, { tiles: [6], op_id: H1, revision: 3 }); return null; } catch (e) { return e; } })();
  eq(bad && bad.code, 'op_id_conflict', 'الحالة السالبة: نفس H1 بجسم مختلف بيترفض');
  eq(bad.status, 409, 'الحالة السالبة: 409');
  ok(bad.stored && bad.stored.revision === 2, 'الحالة السالبة: الرد المحفوظ رجع للمصالحة');
  const after = db2.get('SELECT coins, revision FROM farm_state WHERE user_id = ?', me.id);
  eq(after.coins, before.coins, 'الحالة السالبة: الرصيد ماتحركش');
  eq(after.revision, before.revision, 'الحالة السالبة: الـrevision ماتحركش');
  eq(db2.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n, before.led, 'الحالة السالبة: مفيش صف سجل');
  eq(db2.get('SELECT COUNT(*) n FROM farm_op WHERE user_id = ?', me.id).n, before.ops, 'الحالة السالبة: مفيش صف إجراء');
  eq(JSON.parse(db2.get('SELECT tiles_json t FROM farm_state WHERE user_id = ?', me.id).t)[6].c, null, 'الحالة السالبة: الجسم التاني ماتنفذش');

  // التوكيدات اللي التصميم بيطلبها بالنص.
  eq(db2.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ? AND idempotency_key = ?', me.id, H1).n, 1, 'توكيد B: صف واحد بالمفتاح H1');
  const delta = db2.get('SELECT SUM(delta_coins) s FROM farm_ledger WHERE user_id = ? AND idempotency_key = ?', me.id, H1).s;
  eq(delta, 10, 'توكيد B: الحركة ١٠ بالظبط');
  eq(JSON.parse(db2.get('SELECT tiles_json t FROM farm_state WHERE user_id = ?', me.id).t)[3].c, 'wheat', 'توكيد A: بلاطة ٣ قمح مرة واحدة');
  db2.close();
}

console.log('\n== ملخص القياس ==');
console.log('  ' + ['step', 'coins', 'revision', 'ledgerRows', 'opRows', 'seeds', 'tile3', 'tile5'].join('\t'));
for (const s of [s1, s2, s3, s4, s5]) {
  console.log('  ' + [s.label, s.coins, s.revision, s.ledgerRows, s.opRows, s.seeds, s.tile3 || '-', s.tile5 || '-'].join('\t'));
}
done('interrupt.test');
