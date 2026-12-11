// القواعد النقية: النضج، الري، المستوى، ومصفوفة الفحص الكاملة (٢١ كود).
// Pure rules: ripeness, irrigation, level curve, and the full 21-code check matrix.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { rules, ok, eq, done, farmRow } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', '..', '..', '..', 'src', 'games', 'bustan');
const NOW = 1765400000000;

console.log('== القواعد ==');

// ١) مفيش مؤقتات ومفيش ساعة تانية.
{
  const files = ['rules.js', 'store.js', 'actions.js', 'challenge.js', 'index.js', 'schema.js'];
  let timers = 0; let dates = 0; let dateWhere = [];
  for (const f of files) {
    // التعليقات مش كود: بنشيلها قبل العد عشان شرح الساعة مايتحسبش نداء.
    const text = readFileSync(join(SRC, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const t = (text.match(/setInterval\s*\(|setTimeout\s*\(/g) || []).length;
    const d = (text.match(/Date\.now\s*\(/g) || []).length;
    timers += t; dates += d;
    if (d) dateWhere.push(f + ':' + d);
  }
  eq(timers, 0, 'مفيش setInterval ولا setTimeout في أي موديول في اللعبة');
  eq(dates, 1, 'Date.now() مرة واحدة بس، جوه دالة الساعة');
  eq(dateWhere, ['rules.js:1'], 'الساعة الوحيدة في rules.js');
}

// ٢) النضج دالة نقية من (وقت الزرع، المحصول، طبقة الري، الساعة).
{
  const p = NOW;
  for (const crop of rules.CROP_IDS) {
    for (let tier = 0; tier <= 3; tier++) {
      const r = rules.readyAt(p, crop, tier);
      eq(r, p + Math.round(rules.CROPS[crop].growMs * Math.pow(0.92, tier)), 'ready_at لـ' + crop + ' طبقة ' + tier);
      eq(rules.isRipe(p, crop, tier, r - 1), false, 'قبل الوقت بمللي: مش ناضج (' + crop + '/' + tier + ')');
      eq(rules.isRipe(p, crop, tier, r), true, 'في الوقت بالظبط: ناضج (' + crop + '/' + tier + ')');
      eq(rules.isRipe(p, crop, tier, r + 3600000), true, 'بعد ساعة: ناضج برضه (' + crop + '/' + tier + ')');
    }
  }
  // ألف نداء مابيغيّروش أي حاجة: نفس الإجابة بالمللي.
  const before = rules.readyAt(p, 'wheat', 2);
  for (let i = 0; i < 1000; i++) rules.isRipe(p, 'wheat', 2, p + i);
  eq(rules.readyAt(p, 'wheat', 2), before, 'ألف نداء ماغيّروش الإجابة');
  eq(rules.readyAt(p, 'wheat', 3), p + Math.round(60000 * 0.92 * 0.92 * 0.92), 'الري ٣ بيقصّر ٢٢٪ تقريبًا');
}

// ٣) الوحدات والمخزن والمستوى.
{
  eq(rules.unitsFor('wheat', false), 2, 'قمح من غير مية: وحدتين');
  eq(rules.unitsFor('wheat', true), 3, 'قمح بمية: ٣ وحدات (٢٥٪ لفوق)');
  eq(rules.unitsFor('cotton', true), 7, 'قطن بمية: ٧ وحدات');
  eq(rules.storageCap(0), 30, 'سعة المخزن الابتدائية ٣٠');
  eq(rules.storageCap(3), 120, 'سعة المخزن في آخر ترقية ١٢٠');
  eq(rules.xpToReach(2), 60, 'المستوى ٢ عند ٦٠ نقطة');
  eq(rules.levelForXp(59), 1, '٥٩ نقطة: مستوى ١');
  eq(rules.levelForXp(60), 2, '٦٠ نقطة: مستوى ٢');
  eq(rules.levelForXp(999999), rules.MAX_LEVEL, 'السقف ٣٠');
  let mono = true;
  for (let x = 0; x < 5000; x += 7) if (rules.levelForXp(x) > rules.levelForXp(x + 7)) mono = false;
  ok(mono, 'منحنى المستوى مابينزلش');
}

// ٤) الكتالوج: ٦ محاصيل للبيع + محصول التعليم، ومفيش صنف مش معروف.
{
  const c = rules.catalog();
  eq(c.crops.filter((x) => x.buyable).length, 6, 'ست محاصيل قابلة للشراء');
  eq(c.crops.filter((x) => x.tutorialOnly).length, 1, 'محصول تعليم واحد');
  ok(c.crops.every((x) => rules.CROPS[x.id]), 'كل محصول في الكتالوج موجود في الجدول');
  ok(c.items.every((x) => rules.ITEMS[x.id]), 'كل صنف في الكتالوج موجود في جدول الأصناف');
  eq(c.crops.find((x) => x.id === 'wheat_tut').growMs, 20000, 'محصول التعليم بينضج في ٢٠ ثانية');
}

// ٥) مصفوفة الفحص: كود لكل حالة، والحكم والـHTTP اللي التصميم بيقولهم.
console.log('\n== الفحص: ٢١ كود ==');
{
  const base = () => ({ row: farmRow(null, 1, NOW), ledger: { coinSum: 100, xpSum: 30, firstBadId: null, dupKey: false }, userExists: true, serverNow: NOW });
  const run = (patch) => {
    const i = base();
    if (patch.row) Object.assign(i.row, patch.row);
    if (patch.ledger) Object.assign(i.ledger, patch.ledger);
    if (patch.userExists !== undefined) i.userExists = patch.userExists;
    if (patch.mutate) patch.mutate(i.row);
    return rules.checkFarm(i);
  };
  const has = (r, code) => r.codes.some((c) => c.code === code);
  const cases = [
    ['FARM_DOC_PARSE', { row: { tiles_json: '{oops' } }, 'quarantined', 409],
    ['FARM_TILE_COUNT', { mutate: (r) => { const t = JSON.parse(r.tiles_json).slice(0, 8); r.tiles_json = JSON.stringify(t); } }, 'quarantined', 409],
    ['FARM_TILE_INDEX', { mutate: (r) => { const t = JSON.parse(r.tiles_json); t[1].i = 0; r.tiles_json = JSON.stringify(t); } }, 'quarantined', 409],
    ['FARM_TILE_SHAPE', { mutate: (r) => { const t = JSON.parse(r.tiles_json); delete t[2].w; r.tiles_json = JSON.stringify(t); } }, 'quarantined', 409],
    ['FARM_TILE_EMPTY_WITH_TIME', { mutate: (r) => { const t = JSON.parse(r.tiles_json); t[2] = { i: 2, c: null, p: NOW - 1000, w: null }; r.tiles_json = JSON.stringify(t); } }, 'quarantined', 409],
    ['FARM_CROP_UNKNOWN', { mutate: (r) => { const t = JSON.parse(r.tiles_json); t[3].c = 'mango'; r.tiles_json = JSON.stringify(t); } }, 'quarantined', 409],
    ['FARM_TILE_TIME', { mutate: (r) => { const t = JSON.parse(r.tiles_json); t[3].p = NOW + 600000; r.tiles_json = JSON.stringify(t); } }, 'quarantined', 409],
    ['FARM_TILE_TIME', { mutate: (r) => { const t = JSON.parse(r.tiles_json); t[3].w = NOW + 600000; r.tiles_json = JSON.stringify(t); } }, 'quarantined', 409],
    ['FARM_LAND', { mutate: (r) => { r.tiles_unlocked = 12; const t = rules.emptyTiles(12); r.tiles_json = JSON.stringify(t); } }, 'quarantined', 409],
    ['FARM_INVENTORY', { mutate: (r) => { const v = JSON.parse(r.inventory_json); v.seed_mango = 2; r.inventory_json = JSON.stringify(v); } }, 'quarantined', 409],
    ['FARM_INVENTORY', { mutate: (r) => { const v = JSON.parse(r.inventory_json); v.wheat = -1; r.inventory_json = JSON.stringify(v); } }, 'quarantined', 409],
    ['FARM_UPGRADE', { mutate: (r) => { const v = JSON.parse(r.upgrades_json); v.irrigation = 9; r.upgrades_json = JSON.stringify(v); } }, 'quarantined', 409],
    ['FARM_COINS_NEGATIVE', { row: { coins: -5 } }, 'quarantined', 409],
    ['FARM_XP_NEGATIVE', { row: { xp: -1 } }, 'quarantined', 409],
    ['FARM_CHECKSUM', { row: { checksum: 'x' } }, 'repairable', 200],
    ['FARM_COIN_CACHE', { row: { coins: 40 }, ledger: { coinSum: 55 } }, 'repairable', 200],
    ['FARM_XP_CACHE', { row: { xp: 10 }, ledger: { xpSum: 30 } }, 'repairable', 200],
    ['FARM_LEVEL', { row: { level: 5 } }, 'repairable', 200],
    ['FARM_TUTORIAL', { row: { tutorial_step: 99 } }, 'repairable', 200],
    ['FARM_VERSION_NEWER', { row: { save_version: 2 } }, 'unreadable', 426],
    ['FARM_LEDGER_PREFIX', { ledger: { firstBadId: 7 } }, 'ledger_defect', 409],
    ['FARM_LEDGER_KEY_DUP', { ledger: { dupKey: true } }, 'ledger_defect', 409],
    ['FARM_ORPHAN', { userExists: false }, 'quarantined', 409],
  ];
  for (const [code, patch, verdict, http] of cases) {
    const r = run(patch);
    ok(has(r, code) && r.verdict === verdict && r.http === http,
      code + ' → ' + verdict + ' / ' + http,
      JSON.stringify({ codes: r.codes.map((c) => c.code), verdict: r.verdict, http: r.http }));
  }
  // الحالة السليمة: مفيش كود، والكتابة مسموحة.
  const good = run({});
  eq(good.verdict, 'valid', 'الصف السليم verdict=valid');
  eq(good.codes.length, 0, 'الصف السليم مفيش فيه كود');
  eq(good.serve, 'farm', 'الصف السليم بيتقدم كمزرعة');
  eq(good.writes, 'allowed', 'الصف السليم بيقبل كتابة');
  // الإصلاحات: خمسة بس، ومفيش اختراع قيمة.
  eq(rules.checkFarm(Object.assign(base(), { row: Object.assign(farmRow(null, 1, NOW), { coins: 40 }), ledger: Object.assign(base().ledger, { coinSum: 55 }) })).repairs,
    [{ code: 'FARM_COIN_CACHE', from: 40, to: 55 }], 'إصلاح كاش العملة بيرجّع للسجل، مش العكس');
  const tut = rules.checkFarm(Object.assign(base(), { row: Object.assign(farmRow(null, 1, NOW), { tutorial_step: 99 }) }));
  eq(tut.repairs, [{ code: 'FARM_TUTORIAL', from: 99, to: 8 }], 'التعليم العالق بيتقفل على ٨');
  // محصول مجهول مابيتصلحش أبدًا.
  const mango = run({ mutate: (r) => { const t = JSON.parse(r.tiles_json); t[3].c = 'mango'; r.tiles_json = JSON.stringify(t); } });
  eq(mango.repairs.length, 0, 'محصول مجهول مفيش له إصلاح خالص');
  eq(mango.verdict, 'quarantined', 'محصول مجهول بيتحجر');
}

done('rules.test');
