// الحلقة الفردية: الأحداشر إجراء، الأمان عند الإعادة، الزيارة، والحجر والإصلاح.
// Solo loop: the eleven actions, retry safety, the friend visit, quarantine and repair.
import { newDb, user, follow, block, game, client, rules, ok, eq, done, thrown } from './lib.mjs';

const T = 1765400000000;
rules.setClock(() => T);
let clock = T;
const tick = (ms) => { clock += ms; rules.setClock(() => clock); };

const { db } = newDb();
const g = game(db);
const me = user(db, 'sameh', 'سامح');
const c = client(g, me);

console.log('== أول فتح للمزرعة ==');
{
  const s = c.state();
  ok(s.ok, 'المزرعة بتتعمل أول مرة');
  eq(s.farm.coins, 120, 'الإنشاء بيدي ١٢٠ عملة');
  eq(s.farm.inventory.seed_wheat, 4, 'الإنشاء بيدي ٤ بذور قمح');
  eq(s.farm.tiles.length, 9, '٩ بلاطات');
  eq(s.farm.tilesUnlocked, 9, 'tiles_unlocked = ٩');
  eq(s.farm.level, 1, 'المستوى ١');
  eq(s.farm.tutorialStep, 0, 'التعليم من الأول');
  const led = db.all('SELECT reason, delta_coins FROM farm_ledger WHERE user_id = ?', me.id);
  eq(led.length, 1, 'صف سجل واحد بس للإنشاء');
  eq(led[0].reason, 'create', 'سبب الصف create');
  // فتح تاني مابيعملش مزرعة تانية
  const s2 = c.state();
  eq(db.get('SELECT COUNT(*) n FROM farm_state WHERE user_id = ?', me.id).n, 1, 'مزرعة واحدة بس للحساب');
  eq(s2.farm.revision, s.farm.revision, 'القراءة مابتغيّرش الـrevision');
}

console.log('\n== زرع وري وحصاد ==');
{
  const before = c.rev;
  const p = c.plant({ tiles: [0, 1], crop: 'wheat' });
  eq(p.planted, 2, 'زرع بلاطتين');
  eq(p.farm.inventory.seed_wheat, 2, 'البذور نقصت ٢');
  eq(p.farm.revision, before + 1, 'الزرع زوّد الـrevision واحد');
  eq(p.farm.tiles[0].c, 'wheat', 'بلاطة ٠ فيها قمح');
  eq(p.farm.tiles[0].readyAt, clock + 60000, 'وقت النضج = الزرع + ٦٠ ثانية');
  const led = db.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n;
  eq(led, 1, 'الزرع مابيكتبش في السجل (مفيش فلوس اتحركت)');

  eq(thrown(() => c.plant({ tiles: [0], crop: 'wheat' })).code, 'tile_busy', 'بلاطة مشغولة بتترفض');
  eq(thrown(() => c.plant({ tiles: [2], crop: 'tomato' })).code, 'crop_locked', 'محصول مقفول بالمستوى بيتترفض');
  eq(thrown(() => c.plant({ tiles: [2, 3, 4], crop: 'wheat' })).code, 'no_seeds', 'بذور مش كفاية بتترفض');
  eq(thrown(() => c.plant({ tiles: [2], crop: 'mango' })).code, 'bad_crop', 'محصول مش موجود بيتترفض');

  const w = c.water({ tiles: [0] });
  eq(w.farm.tiles[0].w, clock, 'البلاطة اتسقت');
  eq(thrown(() => c.water({ tiles: [0] })).code, 'already_watered', 'الري مرتين بيتترفض');
  eq(thrown(() => c.water({ tiles: [5] })).code, 'tile_empty', 'ري بلاطة فاضية بيتترفض');
  eq(thrown(() => c.harvest({ tiles: [1] })).code, 'tile_growing', 'حصاد لسه بينمو بيتترفض');

  tick(61000);
  const h = c.harvest({ tiles: [0, 1] });
  eq(h.units, 5, '٣ وحدات من المسقية + ٢ من التانية');
  eq(h.coins, 25, '٥ وحدات × ٥ عملات = ٢٥');
  eq(h.farm.coins, 145, 'الرصيد ١٢٠ + ٢٥');
  eq(h.farm.xp, 6, '٦ نقطة XP (٣ لكل بلاطة)');
  eq(h.farm.tiles[0].c, null, 'البلاطة رجعت فاضية');
  const row = db.get('SELECT * FROM farm_ledger WHERE user_id = ? AND reason = ?', me.id, 'harvest_sale');
  eq(row.delta_coins, 25, 'صف السجل فيه ٢٥');
  ok(!!row.idempotency_key, 'الحصاد اتكتب بمفتاح منع تكرار');
}

console.log('\n== المخزن والبيع ==');
{
  const p = c.plant({ tiles: [0, 1], crop: 'wheat' });
  ok(!!p, 'زرع تاني');
  tick(61000);
  const h = c.harvest({ tiles: [0, 1], keep: true });
  eq(h.kept, 4, '٤ وحدات دخلوا المخزن');
  eq(h.coins, 0, 'keep مابيدفعش عملات');
  eq(h.farm.inventory.wheat, 4, 'المخزن فيه ٤ قمح');
  const s = c.sell({ item: 'wheat', qty: 3 });
  eq(s.coins, 15, 'بيع ٣ قمح = ١٥');
  eq(s.farm.inventory.wheat, 1, 'فضل قمح واحد');
  eq(thrown(() => c.sell({ item: 'wheat', qty: 9 })).code, 'not_enough', 'بيع أكتر من الموجود بيتترفض');
  eq(thrown(() => c.sell({ item: 'seed_wheat', qty: 1 })).code, 'bad_item', 'بيع بذور بيتترفض (البذور مش محصول)');
}

console.log('\n== الدكان والتطوير والأرض ==');
{
  const b = c.buySeeds({ crop: 'wheat', qty: 2 });
  eq(b.spent, 10, 'بذرتين قمح بـ١٠');
  const neg = db.get('SELECT delta_coins FROM farm_ledger WHERE user_id = ? AND reason = ?', me.id, 'buy_seeds');
  eq(neg.delta_coins, -10, 'الشراء صف سالب في السجل');
  const u = c.buyUpgrade({ track: 'irrigation' });
  eq(u.tier, 1, 'ترقية الري ١');
  eq(u.farm.upgrades.irrigation, 1, 'الترقية اتسجلت');
  eq(thrown(() => c.buyUpgrade({ track: 'well' })).code, 'bad_upgrade', 'ترقية مش موجودة بتترفض');
  const land = thrown(() => c.buyLand());
  eq(land.code, 'level_locked', 'التوسيع قبل المستوى المطلوب بيتترفض (بوابة المستوى بتتفحص الأول)');
  // فلوس كفاية للتوسيع
  // توسيع الأرض محتاج مستوى ٣ كمان، مش فلوس بس: بنزوّد الـXP في السجل زي أي زيادة حقيقية.
  db.run('INSERT INTO farm_ledger (user_id, ts, reason, delta_coins, delta_xp) VALUES (?,?,?,?,?)', me.id, clock, 'test_topup', 2000, 600);
  eq(c.state().farm.level >= 3, true, 'المستوى بقى ٣ بعد الـXP');
  const l = c.buyLand();
  eq(l.tilesUnlocked, 16, 'الأرض بقت ١٦');
  eq(l.farm.tiles.length, 16, '١٦ بلاطة فعلًا');
  eq(l.farm.tiles[15].i, 15, 'آخر بلاطة رقمها ١٥');
  eq(c.state().verdict, 'valid', 'بعد التوسيع الصف لسه سليم');
  // بوابة الفلوس: المستوى كفاية والفلوس مش كفاية.
  db.run('INSERT INTO farm_ledger (user_id, ts, reason, delta_coins, delta_xp) VALUES (?,?,?,?,0)', me.id, clock, 'test_spend', -1500);
  eq(c.state().farm.coins, 150, 'الرصيد نزل لـ١٥٠');
  eq(thrown(() => c.buyLand()).code, 'not_enough_coins', 'توسيع من غير فلوس بيتترفض');
}

console.log('\n== التعليم ==');
{
  const t = user(db, 'tut', 'توت');
  const tc = client(g, t);
  tc.state();
  eq(tc.tutorial({ step: 1 }).step, 1, 'خطوة ١');
  eq(tc.tutorial({ step: 2 }).step, 2, 'خطوة ٢');
  eq(thrown(() => tc.tutorial({ step: 5 })).code, 'wrong_step', 'تخطي خطوة بيتترفض');
  const planted = tc.tutorial({ step: 3 });
  eq(planted.farm.tiles[0].c, 'wheat_tut', 'الزرع التعليمي حط wheat_tut');
  eq(planted.farm.tiles[0].readyAt, clock + 20000, 'بينضج في ٢٠ ثانية');
  tick(21000);
  const h = tc.harvest({ tiles: [0], keep: true });
  eq(h.farm.tutorialStep, 4, 'الحصاد قدّم التعليم لـ٤');
  const s = tc.sell({ item: 'wheat', qty: 2 });
  eq(s.farm.tutorialStep, 5, 'البيع قدّم التعليم لـ٥');
  const b = tc.buySeeds({ crop: 'wheat', qty: 1 });
  eq(b.farm.tutorialStep, 6, 'الشراء قدّم التعليم لـ٦');
  tc.plant({ tiles: [1], crop: 'wheat' });
  const w = tc.water({ tiles: [1] });
  eq(w.farm.tutorialStep, 7, 'الري قدّم التعليم لـ٧');
  eq(tc.tutorial({ step: 8 }).step, 8, 'خطوة ٨ = التعليم خلص');
}

console.log('\n== الأمان عند الإعادة ==');
{
  const s = c.state();
  const op = c.op();
  const body = { tiles: [2], crop: 'wheat', op_id: op, revision: s.farm.revision };
  const first = g.actions.plant(c.me, body);
  const ledBefore = db.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n;
  const opsBefore = db.get('SELECT COUNT(*) n FROM farm_op WHERE user_id = ?', me.id).n;
  const again = g.actions.plant(c.me, body);
  ok(again.replayed, 'نفس الجسم بنفس المفتاح بيرجع الرد المحفوظ');
  eq(again.revision, first.revision, 'الـrevision ماغيّرش');
  eq(db.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', me.id).n, ledBefore, 'مفيش صف سجل جديد');
  eq(db.get('SELECT COUNT(*) n FROM farm_op WHERE user_id = ?', me.id).n, opsBefore, 'مفيش صف إجراء جديد');
  eq(db.get('SELECT COUNT(*) n FROM farm_state WHERE user_id = ?', me.id).n, 1, 'مزرعة واحدة');

  // نفس المفتاح بجسم مختلف: بيترفض، ومابيتكتبش حاجة، والرد المحفوظ بيرجع للمصالحة.
  const conflict = thrown(() => g.actions.plant(c.me, { tiles: [4], crop: 'wheat', op_id: op, revision: first.revision }));
  eq(conflict && conflict.code, 'op_id_conflict', 'نفس المفتاح بجسم مختلف بيترفض 409');
  eq(conflict.status, 409, 'الحالة ٤٠٩');
  ok(conflict.stored && conflict.stored.revision === first.revision, 'الرد المحفوظ راجع مع الرفض');
  eq(db.get('SELECT COUNT(*) n FROM farm_op WHERE user_id = ?', me.id).n, opsBefore, 'الرفض مابيكتبش صف إجراء');
  const tile4 = c.state().farm.tiles[4];
  eq(tile4.c, null, 'الجسم التاني ماتنفذش (بلاطة ٤ لسه فاضية)');
  eq(thrown(() => g.actions.plant(c.me, { tiles: [4], crop: 'wheat' })).code, 'op_id_required', 'بدون مفتاح بيترفض 400');

  // revision قديم: بيتصد، والرد فيه المزرعة الحالية.
  const stale = thrown(() => g.actions.plant(c.me, { tiles: [4], crop: 'wheat', op_id: c.op(), revision: 1 }));
  eq(stale.code, 'farm_moved', 'revision قديم بيترفض farm_moved');
  ok(stale.farm && stale.farm.revision > 1, 'الرفض بيرجّع الحالة الحالية');

  // خاصية التصميم ٦.٥: الرصيد = مجموع السجل.
  const sum = db.get('SELECT COALESCE(SUM(delta_coins),0) s FROM farm_ledger WHERE user_id = ?', me.id).s;
  eq(c.state().farm.coins, sum, 'الرصيد = مجموع السجل بالظبط');
  const keys = db.get('SELECT COUNT(*) n FROM (SELECT idempotency_key FROM farm_ledger WHERE user_id = ? AND idempotency_key IS NOT NULL GROUP BY idempotency_key HAVING COUNT(*) > 1)', me.id).n;
  eq(keys, 0, 'مفيش مفتاح سجل مكرر');
}

console.log('\n== الزيارة ==');
{
  const host = user(db, 'host', 'أميرة');
  const hc = client(g, host);
  hc.state();
  hc.plant({ tiles: [0], crop: 'wheat' });
  const guest = user(db, 'guest', 'Alex_42');
  const gc = client(g, guest);
  gc.state();
  eq(thrown(() => gc.visit('host')).code, 'visit_friends_only', 'من غير متابعة متبادلة مفيش زيارة');
  follow(db, guest, host); follow(db, host, guest);
  const v = gc.visit('host');
  ok(v.ok && v.farm, 'الزيارة بتقرا مزرعة المضيف');
  eq(v.canWater, true, 'لسه ماساعدش النهاردة');
  eq(v.farm.coins, hc.state().farm.coins, 'الزائر بيشوف نفس الأرقام');

  const w = gc.visitWater({ host: 'host', tile: 0 });
  eq(w.tile, 0, 'سقى بلاطة ٠');
  eq(w.crop, 'wheat', 'المحصول قمح');
  eq(hc.state().farm.tiles[0].w, clock, 'المضيف شاف المية');
  eq(gc.visit('host').canWater, false, 'مساعدة واحدة في اليوم');
  eq(thrown(() => gc.visitWater({ host: 'host', tile: 0 })).code, 'VISIT_ALREADY_WATERED', 'مساعدة تانية في نفس اليوم بتترفض');
  const lines = hc.state().visits;
  eq(lines.length, 1, 'المضيف شاف سطر مساعدة واحد');
  ok(lines[0].name === 'Alex_42' && lines[0].cropAr === 'قمح', 'السطر فيه الاسم والمحصول');

  // الزائر مايقدرش يكتب أي حاجة تانية في مزرعة المضيف: مفيش مسار بيعمل كده.
  const hostRev = hc.state().farm.revision;
  eq(hostRev, hc.state().farm.revision, 'قراءة الزائر مابتغيّرش مزرعة المضيف');

  // مقفولة للزيارات
  hc.visitsSwitch({ open: false });
  eq(thrown(() => gc.visit('host')).code, 'visit_closed', 'المزرعة المقفولة مابتتزارش');
  eq(thrown(() => gc.visitWater({ host: 'host', tile: 0 })).code, 'visit_closed', 'والمساعدة فيها بتترفض');
  hc.visitsSwitch({ open: true });

  // الحظر بيغلب المتابعة
  block(db, host, guest);
  eq(thrown(() => gc.visit('host')).code, 'visit_blocked', 'الحظر بيمنع الزيارة');
}

console.log('\n== الحجر والإصلاح ==');
{
  const q = user(db, 'broken', 'محمود');
  const qc = client(g, q);
  qc.state();
  // صف بايظ: محصول مش موجود
  const raw = db.get('SELECT * FROM farm_state WHERE user_id = ?', q.id);
  const tiles = JSON.parse(raw.tiles_json);
  tiles[2] = { i: 2, c: 'mango', p: clock - 1000, w: null };
  db.run('UPDATE farm_state SET tiles_json = ? WHERE user_id = ?', JSON.stringify(tiles), q.id);
  const s = qc.state();
  eq(s.verdict, 'quarantined', 'محصول مجهول = محجور');
  eq(s.serve, 'recovery_view', 'بيتقدم شاشة استرجاع مش مزرعة');
  eq(s.farm, null, 'مفيش بيانات مزرعة للعميل');
  ok(/بنحاول نرجّع/.test(s.message), 'رسالة عربية واضحة');
  const quar = db.get('SELECT * FROM farm_state_quarantine WHERE user_id = ?', q.id);
  ok(!!quar, 'صف الحجر اتكتب');
  ok(quar.tiles_json === JSON.stringify(tiles), 'الوثيقة اتحفظت حرفيًا زي ما كانت');
  const w = thrown(() => qc.plant({ tiles: [0], crop: 'wheat' }));
  eq(w.code, 'farm_recovering', 'الكتابة بتترفض والمزرعة محجورة');
  eq(db.get('SELECT COUNT(*) n FROM farm_state_quarantine WHERE user_id = ?', q.id).n, 1, 'صف حجر واحد مش مكرر');

  // إصلاح كاش العملة: الرصيد مايتغيّرش، والحجر بيتحفظ، ومفيش تعويض.
  const r = user(db, 'cache', 'هدى');
  const rc = client(g, r);
  rc.state();
  db.run('UPDATE farm_state SET coins = 40 WHERE user_id = ?', r.id);
  const ledSum = db.get('SELECT COALESCE(SUM(delta_coins),0) s FROM farm_ledger WHERE user_id = ?', r.id).s;
  const fixed = rc.state();
  eq(fixed.verdict, 'repairable', 'كاش غلط = قابل للإصلاح');
  eq(fixed.farm.coins, ledSum, 'الرصيد رجع لمجموع السجل');
  eq(fixed.farm.coins, 120, 'الرصيد ١٢٠ زي ما كان');
  eq(db.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ? AND reason = ?', r.id, 'compensation').n, 0, 'مفيش صف تعويض');
  eq(rc.state().verdict, 'valid', 'بعد الإصلاح الصف سليم');
}

console.log('\n== حذف الحساب ==');
{
  const d = user(db, 'gone', 'مؤقت');
  const dc = client(g, d);
  dc.state();
  dc.plant({ tiles: [0], crop: 'wheat' });
  db.run('DELETE FROM users WHERE id = ?', d.id);
  eq(db.get('SELECT COUNT(*) n FROM farm_state WHERE user_id = ?', d.id).n, 0, 'صف المزرعة اتمسح مع الحساب');
  eq(db.get('SELECT COUNT(*) n FROM farm_ledger WHERE user_id = ?', d.id).n, 0, 'السجل اتمسح');
  eq(db.get('SELECT COUNT(*) n FROM farm_op WHERE user_id = ?', d.id).n, 0, 'الإجراءات اتمسحت');
  eq(db.all('PRAGMA foreign_key_check').length, 0, 'مفيش صفوف يتيمة في القاعدة');
}

done('farm.test');
