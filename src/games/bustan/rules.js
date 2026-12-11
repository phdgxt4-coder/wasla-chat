'use strict';
// بستان: القواعد النقية. مافيهوش قاعدة بيانات، ولا شبكة، ولا مؤقتات.
// كل حاجة هنا دالة نقية عشان تتختبر لوحدها: جدول المحاصيل، الأسعار، منحنى المستوى،
// حساب النضج من وقت الزرع، والفحص اللي بيقول هل صف المزرعة سليم ولا محتاج إصلاح ولا حجر.
// My Farm: pure rules. No database, no network, no timers. Crop table, prices, level curve,
// ripeness from planting time, and the farm-row check (design section 9).

const crypto = require('crypto');

const BUILD = 'bustan-1';
const SAVE_VERSION = 1;

// ---------- الساعة ----------
// ساعة واحدة بس، وكل حاجة في اللعبة بتاخد وقتها منها. مفيش Date.now() في أي ملف تاني،
// ومفيش setInterval ولا setTimeout في موديولات اللعبة خالص (الاختبار بيفشل لو اتضاف واحد).
const defaultClock = () => Date.now();
const clock = { fn: defaultClock };
function now() { return clock.fn(); }
function setClock(fn) { clock.fn = fn || defaultClock; }

const DAY_MS = 86400000;
// حدود اليوم بتوقيت القاهرة، لأن كل سقف يومي في اللعبة (زيارة، مكافأة تحدي) بيتحسب عليه.
const cairoFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
function cairoDay(ts) {
  try { return cairoFmt.format(new Date(ts || now())); } catch (e) { return new Date(ts || now()).toISOString().slice(0, 10); }
}

// ---------- المحاصيل ----------
// ست محاصيل في v1: قمح، خس، طماطم، بصل، فراولة، قطن. ومحصول تعليمي واحد (wheat_tut) بينضج في ٢٠ ثانية
// عشان أول حصادة تبقى جوه أول دقيقة (تصميم ٧.١). الأرقام اللي التصميم ثبتها: قمح ٥ للوحدة، حصاد ٢ وحدات.
// الأرقام التانية مقترحة ومحتاجة توقيع الليد قبل النشر (تصميم ٧.٣) وكلها في جدول واحد عشان تتغير في مكان واحد.
const CROPS = {
  wheat: { ar: 'قمح', growMs: 60000, seedPrice: 5, unitPrice: 5, yield: 2, xp: 3, level: 1, seed: 'seed_wheat' },
  lettuce: { ar: 'خس', growMs: 120000, seedPrice: 10, unitPrice: 9, yield: 3, xp: 5, level: 1, seed: 'seed_lettuce' },
  tomato: { ar: 'طماطم', growMs: 180000, seedPrice: 18, unitPrice: 16, yield: 3, xp: 8, level: 2, seed: 'seed_tomato' },
  onion: { ar: 'بصل', growMs: 300000, seedPrice: 30, unitPrice: 26, yield: 4, xp: 12, level: 3, seed: 'seed_onion' },
  strawberry: { ar: 'فراولة', growMs: 480000, seedPrice: 55, unitPrice: 46, yield: 4, xp: 18, level: 5, seed: 'seed_strawberry' },
  cotton: { ar: 'قطن', growMs: 900000, seedPrice: 90, unitPrice: 78, yield: 5, xp: 28, level: 7, seed: 'seed_cotton' },
  // محصول التعليم بس: مش بيتباع في الدكان ومش بيتزرع بعد ما التعليم يخلص.
  wheat_tut: { ar: 'قمح', growMs: 20000, seedPrice: 0, unitPrice: 5, yield: 2, xp: 3, level: 1, seed: 'seed_wheat', tutorialOnly: true, produce: 'wheat' },
};
const CROP_IDS = Object.keys(CROPS);
const BUYABLE_CROPS = CROP_IDS.filter((id) => !CROPS[id].tutorialOnly);

function produceOf(cropId) {
  const c = CROPS[cropId];
  if (!c) return null;
  return c.produce || cropId;
}

// ---------- الأصناف ----------
// كل صنف في المخزن لازم يكون في الجدول ده (فحص C9). بذور ومحاصيل، ومفيش حاجة تالتة.
const ITEMS = {};
for (const id of CROP_IDS) {
  const c = CROPS[id];
  if (c.tutorialOnly) continue;
  ITEMS[c.seed] = { ar: 'بذور ' + c.ar, kind: 'seed', crop: id };
}
for (const id of CROP_IDS) {
  const p = produceOf(id);
  if (!ITEMS[p]) ITEMS[p] = { ar: CROPS[id].ar, kind: 'produce', crop: id };
}
const ITEM_IDS = Object.keys(ITEMS);

// ---------- المستوى ----------
// ٦٠ نقطة للمستوى ٢ (رقم مثبت في التصميم). المنحنى: 30 × ن × (ن-1).
const MAX_LEVEL = 30;
function xpToReach(level) {
  const n = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level || 1)));
  return n <= 1 ? 0 : 30 * n * (n - 1);
}
function levelForXp(xp) {
  const x = Math.max(0, Math.floor(xp || 0));
  let lv = 1;
  while (lv < MAX_LEVEL && x >= xpToReach(lv + 1)) lv++;
  return lv;
}

// ---------- الأرض والتطوير ----------
const LAND_STEPS = [9, 16, 25];
const LAND_COST = { 16: { coins: 400, level: 3 }, 25: { coins: 1200, level: 5 } };
const UPGRADES = {
  irrigation: { ar: 'الري', max: 3, costs: [100, 300, 700], levels: [1, 2, 3] },
  storage: { ar: 'المخزن', max: 3, costs: [120, 300, 700], levels: [1, 2, 3] },
};
const UPGRADE_IDS = Object.keys(UPGRADES);
const IRRIGATION_FACTOR = 0.92; // ready_at = planted_at + round(grow_ms × 0.92^tier)
const WATER_BONUS = 0.25;       // الري بيزود ٢٥٪ وحدات (البير متأجل خارج v1)
const OVERFLOW_SELL = 0.7;      // الفايض فوق سعة المخزن بيتباع بـ٧٠٪ (تصميم ٩.٣)

function growMs(cropId, irrigationTier) {
  const c = CROPS[cropId];
  if (!c) return null;
  const t = Math.max(0, Math.min(UPGRADES.irrigation.max, Math.floor(irrigationTier || 0)));
  return Math.round(c.growMs * Math.pow(IRRIGATION_FACTOR, t));
}
function readyAt(plantedAt, cropId, irrigationTier) {
  if (!plantedAt) return null;
  const g = growMs(cropId, irrigationTier);
  if (g == null) return null;
  return plantedAt + g;
}
function isRipe(plantedAt, cropId, irrigationTier, t) {
  const r = readyAt(plantedAt, cropId, irrigationTier);
  if (r == null) return false;
  return (t == null ? now() : t) >= r;
}
function unitsFor(cropId, watered) {
  const c = CROPS[cropId];
  if (!c) return 0;
  const base = c.yield;
  if (!watered) return base;
  return Math.ceil(base * (1 + WATER_BONUS));
}
function storageCap(tier) {
  const t = Math.max(0, Math.min(UPGRADES.storage.max, Math.floor(tier || 0)));
  return 30 + 30 * t;
}

// ---------- الحالة الابتدائية ----------
const STARTER_COINS = 120; // التصميم ٩.٥: ١٢٠ عملة و٤ بذور وقت الإنشاء، مش وقت إكمال التعليم
const STARTER_SEEDS = 4;
function emptyTiles(n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push({ i, c: null, p: null, w: null });
  return out;
}
function starterInventory() {
  const inv = {};
  for (const id of ITEM_IDS) inv[id] = 0;
  inv.seed_wheat = STARTER_SEEDS;
  return inv;
}
function starterUpgrades() {
  const up = {};
  for (const id of UPGRADE_IDS) up[id] = 0;
  return up;
}

// ---------- البصمة ----------
// بصمة على الحقول اللي الصف بيملكها. مش أمان: بتمسك كتابة ناقصة أو صف اتعدّل بإيد،
// ومش بديل عن السجل في أي حاجة بتخص الفلوس (تصميم ٩.٣، ملاحظة C13).
function canonical(fields) {
  const stable = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    const keys = Object.keys(v).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  };
  return stable({
    v: fields.save_version == null ? SAVE_VERSION : fields.save_version,
    land: fields.tiles_unlocked,
    tiles: fields.tiles,
    inv: fields.inventory,
    up: fields.upgrades,
    coins: fields.coins,
    xp: fields.xp,
    level: fields.level,
    tut: fields.tutorial_step,
  });
}
function checksumOf(fields) {
  return crypto.createHash('sha256').update(canonical(fields)).digest('hex');
}

// ---------- الفحص (تصميم ٩.٣) ----------
// بيرجع نفس الشكل من كل مدخل: verdict + codes + repairs + serve + writes + http.
// classes: quarantined / repairable / unreadable / ledger_defect
const CHECK_META = {
  FARM_DOC_PARSE: { cls: 'quarantined', field: 'tiles_json' },
  FARM_TILE_COUNT: { cls: 'quarantined', field: 'tiles_json' },
  FARM_TILE_INDEX: { cls: 'quarantined', field: 'tiles_json' },
  FARM_TILE_SHAPE: { cls: 'quarantined', field: 'tiles_json' },
  FARM_TILE_EMPTY_WITH_TIME: { cls: 'quarantined', field: 'tiles_json' },
  FARM_CROP_UNKNOWN: { cls: 'quarantined', field: 'tiles_json' },
  FARM_TILE_TIME: { cls: 'quarantined', field: 'tiles_json' },
  FARM_LAND: { cls: 'quarantined', field: 'tiles_unlocked' },
  FARM_INVENTORY: { cls: 'quarantined', field: 'inventory_json' },
  FARM_UPGRADE: { cls: 'quarantined', field: 'upgrades_json' },
  FARM_COINS_NEGATIVE: { cls: 'quarantined', field: 'coins' },
  FARM_XP_NEGATIVE: { cls: 'quarantined', field: 'xp' },
  FARM_CHECKSUM: { cls: 'repairable', field: 'checksum' },
  FARM_COIN_CACHE: { cls: 'repairable', field: 'coins' },
  FARM_XP_CACHE: { cls: 'repairable', field: 'xp' },
  FARM_LEVEL: { cls: 'repairable', field: 'level' },
  FARM_TUTORIAL: { cls: 'repairable', field: 'tutorial_step' },
  FARM_VERSION_NEWER: { cls: 'unreadable', field: 'save_version' },
  FARM_LEDGER_PREFIX: { cls: 'ledger_defect', field: 'farm_ledger' },
  FARM_LEDGER_KEY_DUP: { cls: 'ledger_defect', field: 'farm_ledger' },
  FARM_ORPHAN: { cls: 'quarantined', field: 'user_id' },
};
const TUTORIAL_DONE = 8;

function parseDoc(text, kind) {
  if (typeof text !== 'string') return { bad: true, why: 'not a string' };
  let v;
  try { v = JSON.parse(text); } catch (e) { return { bad: true, why: 'invalid JSON' }; }
  if (kind === 'array' && !Array.isArray(v)) return { bad: true, why: 'not an array' };
  if (kind === 'object' && (!v || typeof v !== 'object' || Array.isArray(v))) return { bad: true, why: 'not an object' };
  return { value: v };
}

// input: { row, userExists, ledger:{coinSum,xpSum,firstBadId,dupKey}, serverNow }
function checkFarm(input) {
  const row = input && input.row;
  const serverNow = input && input.serverNow != null ? input.serverNow : now();
  const ledger = (input && input.ledger) || {};
  const codes = [];
  const repairs = [];
  const add = (code, detail) => { codes.push({ code, field: CHECK_META[code].field, detail: detail || '' }); };

  const done = (verdict, extra) => {
    const quarantined = codes.some((c) => CHECK_META[c.code].cls === 'quarantined');
    const unreadable = codes.some((c) => CHECK_META[c.code].cls === 'unreadable');
    const ledgerBad = codes.some((c) => CHECK_META[c.code].cls === 'ledger_defect');
    const repairable = codes.some((c) => CHECK_META[c.code].cls === 'repairable');
    const v = unreadable ? 'unreadable' : quarantined ? 'quarantined' : ledgerBad ? 'ledger_defect' : repairable ? 'repairable' : 'valid';
    const serve = v === 'unreadable' ? 'update_required' : v === 'quarantined' ? 'recovery_view' : 'farm';
    const writes = v === 'valid' || v === 'repairable' ? 'allowed' : 'refused';
    const http = v === 'unreadable' ? 426 : v === 'quarantined' ? 409 : v === 'ledger_defect' ? 409 : 200;
    return Object.assign({
      ok: v === 'valid',
      verdict: v,
      codes,
      repairs,
      serve,
      writes,
      http,
      save_version: row ? row.save_version : SAVE_VERSION,
      checked_at: serverNow,
      spendPaused: v === 'ledger_defect',
    }, extra || {});
  };

  if (!row) { add('FARM_DOC_PARSE', 'no row'); return done(); }

  // C18 أول حاجة: صف من نسخة أحدث من البناء ده مش بتاعنا، وكل فحص تاني مالوش معنى عليه.
  if (Number(row.save_version) > SAVE_VERSION) {
    add('FARM_VERSION_NEWER', 'save_version ' + row.save_version + ' > ' + SAVE_VERSION);
    return done();
  }
  // C21
  if (input && input.userExists === false) add('FARM_ORPHAN', 'no users row for ' + row.user_id);

  // C1 فك الوثايق التلاتة
  const tiles = parseDoc(row.tiles_json, 'array');
  const inv = parseDoc(row.inventory_json, 'object');
  const up = parseDoc(row.upgrades_json, 'object');
  if (tiles.bad || inv.bad || up.bad) {
    add('FARM_DOC_PARSE', [tiles.bad ? 'tiles: ' + tiles.why : '', inv.bad ? 'inventory: ' + inv.why : '', up.bad ? 'upgrades: ' + up.why : ''].filter(Boolean).join('; '));
    return done();
  }

  // C8 الأرض
  if (LAND_STEPS.indexOf(Number(row.tiles_unlocked)) < 0) add('FARM_LAND', 'tiles_unlocked ' + row.tiles_unlocked);

  // C10 التطوير (قبل C7 لأن نافذة وقت المية بتعتمد على طبقة الري)
  let upOk = true;
  for (const id of Object.keys(up.value)) {
    if (!UPGRADES[id]) { add('FARM_UPGRADE', 'unknown upgrade ' + id); upOk = false; continue; }
    const tier = up.value[id];
    if (!Number.isInteger(tier) || tier < 0 || tier > UPGRADES[id].max) { add('FARM_UPGRADE', id + ' tier ' + tier); upOk = false; }
  }
  const irrigationTier = upOk && Number.isInteger(up.value.irrigation) ? up.value.irrigation : 0;

  // C2 عدد البلاطات
  const tileArr = tiles.value;
  const n = Number(row.tiles_unlocked);
  const countOk = tileArr.length === n;
  if (!countOk) add('FARM_TILE_COUNT', 'length ' + tileArr.length + ', tiles_unlocked ' + n);

  // C3 فهارس البلاطات
  let indexOk = true;
  if (countOk) {
    const seen = new Set();
    for (const t of tileArr) {
      if (!t || !Number.isInteger(t.i) || t.i < 0 || t.i >= n || seen.has(t.i)) { indexOk = false; break; }
      seen.add(t.i);
    }
    if (!indexOk) add('FARM_TILE_INDEX', 'indices are not 0..' + (n - 1) + ' each once');
  }

  // C4..C7 شكل البلاطة ومحتواها
  if (countOk && indexOk) {
    const created = Number(row.created_at) || 0;
    for (const t of tileArr) {
      const shapeBad = !Number.isInteger(t.i)
        || !(typeof t.c === 'string' || t.c === null)
        || !(Number.isInteger(t.p) || t.p === null)
        || !(Number.isInteger(t.w) || t.w === null)
        || (t.c !== null && typeof t.c === 'string' && t.c.length === 0);
      if (shapeBad) { add('FARM_TILE_SHAPE', 'tile ' + t.i); continue; }
      // C5 بلاطة فاضية ومعاها وقت
      if (t.c === null && (t.p !== null || t.w !== null)) { add('FARM_TILE_EMPTY_WITH_TIME', 'tile ' + t.i); continue; }
      if (t.c === null) continue;
      // C6 محصول موجود
      if (!CROPS[t.c]) { add('FARM_CROP_UNKNOWN', 'tile ' + t.i + ' crop ' + t.c); continue; }
      // C7 نافذة الوقت
      const g = growMs(t.c, irrigationTier);
      if (t.p !== null) {
        if (t.p < created - 60000 || t.p > serverNow + 300000) add('FARM_TILE_TIME', 'tile ' + t.i + ' planted_at ' + t.p);
        else if (t.w !== null && (t.w < t.p || t.w > t.p + g)) add('FARM_TILE_TIME', 'tile ' + t.i + ' watered_at ' + t.w);
      }
    }
  }

  // C9 المخزن
  for (const id of Object.keys(inv.value)) {
    const q = inv.value[id];
    if (!ITEMS[id]) { add('FARM_INVENTORY', 'unknown item ' + id); continue; }
    if (!Number.isInteger(q) || q < 0) add('FARM_INVENTORY', id + ' = ' + q);
  }

  // C11 / C12
  if (!Number.isFinite(Number(row.coins)) || Number(row.coins) < 0) add('FARM_COINS_NEGATIVE', 'coins ' + row.coins);
  if (!Number.isFinite(Number(row.xp)) || Number(row.xp) < 0) add('FARM_XP_NEGATIVE', 'xp ' + row.xp);

  // C14 / C15 / C16 / C17 / C13 — الإصلاحات الخمسة ومالكها
  const coinSum = Number(ledger.coinSum || 0);
  const xpSum = Number(ledger.xpSum || 0);
  if (Number.isFinite(coinSum) && Number(row.coins) !== coinSum) {
    add('FARM_COIN_CACHE', 'coins ' + row.coins + ', ledger ' + coinSum);
    repairs.push({ code: 'FARM_COIN_CACHE', from: row.coins, to: coinSum });
  }
  if (Number.isFinite(xpSum) && Number(row.xp) !== xpSum) {
    add('FARM_XP_CACHE', 'xp ' + row.xp + ', ledger ' + xpSum);
    repairs.push({ code: 'FARM_XP_CACHE', from: row.xp, to: xpSum });
  }
  const wantLevel = levelForXp(Number.isFinite(xpSum) ? xpSum : row.xp);
  if (Number(row.level) !== wantLevel) {
    add('FARM_LEVEL', 'level ' + row.level + ', level_for_xp ' + wantLevel);
    repairs.push({ code: 'FARM_LEVEL', from: row.level, to: wantLevel });
  }
  if (!Number.isInteger(Number(row.tutorial_step)) || Number(row.tutorial_step) < 0 || Number(row.tutorial_step) > TUTORIAL_DONE) {
    add('FARM_TUTORIAL', 'tutorial_step ' + row.tutorial_step);
    repairs.push({ code: 'FARM_TUTORIAL', from: row.tutorial_step, to: TUTORIAL_DONE });
  }
  const wantSum = checksumOf({
    save_version: row.save_version, tiles_unlocked: row.tiles_unlocked, tiles: tileArr,
    inventory: inv.value, upgrades: up.value, coins: row.coins, xp: row.xp,
    level: row.level, tutorial_step: row.tutorial_step,
  });
  if (String(row.checksum || '') !== wantSum) add('FARM_CHECKSUM', 'checksum mismatch');

  // C19 / C20 — الاتنين دول بس اللي بيتهموا السجل نفسه
  if (ledger.firstBadId) add('FARM_LEDGER_PREFIX', 'first negative prefix at ledger id ' + ledger.firstBadId);
  if (ledger.dupKey) add('FARM_LEDGER_KEY_DUP', 'duplicate (user_id, idempotency_key)');

  return done({ tiles: tileArr, inventory: inv.value, upgrades: up.value });
}

// ---------- عشوائية حتمية ----------
// بذرة الماتش بتتولد على السيرفر، وكل حاجة جوه الماتش (الطلبات، الغربان) بتتشتق منها.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rnd() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seedFrom(str) {
  const h = crypto.createHash('sha256').update(String(str)).digest();
  return h.readUInt32BE(0);
}

// ---------- كتالوج للعميل ----------
// العميل مابيعرفش أي رقم من نفسه: الكتالوج بيجي من السيرفر، فمفيش محصول أو سعر مخترع في الواجهة.
function catalog() {
  const crops = CROP_IDS.map((id) => ({
    id, ar: CROPS[id].ar, growMs: CROPS[id].growMs, seedPrice: CROPS[id].seedPrice,
    unitPrice: CROPS[id].unitPrice, yield: CROPS[id].yield, xp: CROPS[id].xp,
    level: CROPS[id].level, seed: CROPS[id].seed, produce: produceOf(id),
    tutorialOnly: !!CROPS[id].tutorialOnly, buyable: BUYABLE_CROPS.indexOf(id) >= 0,
  }));
  const items = ITEM_IDS.map((id) => ({ id, ar: ITEMS[id].ar, kind: ITEMS[id].kind, crop: ITEMS[id].crop }));
  const upgrades = UPGRADE_IDS.map((id) => ({ id, ar: UPGRADES[id].ar, max: UPGRADES[id].max, costs: UPGRADES[id].costs, levels: UPGRADES[id].levels }));
  const land = LAND_STEPS.slice(1).map((n) => ({ tiles: n, coins: LAND_COST[n].coins, level: LAND_COST[n].level }));
  return {
    build: BUILD, saveVersion: SAVE_VERSION, crops, items, upgrades, land,
    landSteps: LAND_STEPS, waterBonus: WATER_BONUS, overflowSell: OVERFLOW_SELL,
    starterCoins: STARTER_COINS, starterSeeds: STARTER_SEEDS, tutorialDone: TUTORIAL_DONE,
    maxLevel: MAX_LEVEL, xpToReach: Array.from({ length: MAX_LEVEL + 1 }, (_, i) => xpToReach(i)),
  };
}

module.exports = {
  BUILD, SAVE_VERSION, TUTORIAL_DONE, MAX_LEVEL, DAY_MS,
  now, setClock, cairoDay,
  CROPS, CROP_IDS, BUYABLE_CROPS, ITEMS, ITEM_IDS, produceOf,
  LAND_STEPS, LAND_COST, UPGRADES, UPGRADE_IDS, IRRIGATION_FACTOR, WATER_BONUS, OVERFLOW_SELL,
  growMs, readyAt, isRipe, unitsFor, storageCap, xpToReach, levelForXp,
  STARTER_COINS, STARTER_SEEDS, emptyTiles, starterInventory, starterUpgrades,
  canonical, checksumOf, checkFarm, CHECK_META,
  mulberry32, seedFrom, catalog,
};
