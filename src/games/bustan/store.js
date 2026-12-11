'use strict';
// بستان: قلب القراءة والكتابة. صف واحد لكل حساب، سجل ملحق، وكل كتابة جوه عملية واحدة.
// My Farm storage core: one row per account, an append-only ledger, every write in one transaction.

const crypto = require('crypto');
const R = require('./rules');

function err(status, code, extra) {
  const e = new Error(code);
  e.status = status;
  e.code = code;
  if (extra) Object.assign(e, extra);
  return e;
}

function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  const keys = Object.keys(v).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
}
function bodyHash(action, body) {
  const copy = {};
  for (const k of Object.keys(body || {})) if (k !== 'op_id') copy[k] = body[k];
  return crypto.createHash('sha256').update(action + '|' + stableStringify(copy)).digest('hex');
}
function validOpId(id) {
  return typeof id === 'string' && id.length >= 8 && id.length <= 64 && /^[A-Za-z0-9_-]+$/.test(id);
}
function safeJson(text, fallback) {
  try { return JSON.parse(text); } catch (e) { return fallback === undefined ? null : fallback; }
}

const MSG = {
  recovering: 'بنحاول نرجّع مزرعتك',
  recoveringSub: 'مزرعتك محتاجة مراجعة، والتغييرات متوقفة لحد ما ترجع. مفيش حاجة اتمسحت.',
  update: 'حدّث التطبيق عشان تفتح مزرعتك',
  updateSub: 'النسخة اللي معاك أقدم من المزرعة. حدّث التطبيق ومافيش حاجة هتضيع.',
  spendPaused: 'المصاري متوقفة مؤقتًا لحد ما نراجع حسابك',
  spendPausedSub: 'مزرعتك شغالة زي ما هي، بس البيع والشرا متوقفين لحد ما نراجع السجل.',
  closed: 'المزرعة مقفولة للزيارات',
  noFarm: 'لسه مزرعته فاضية',
};

function create(db) {
  let inTx = false;
  // tx واحدة بس: better-sqlite3 بيعمل BEGIN IMMEDIATE، ومفيش معنى لـtx جوه tx.
  function tx(fn) {
    if (inTx) return fn();
    return db.tx(() => { inTx = true; try { return fn(); } finally { inTx = false; } });
  }

  // ---------- الصف ----------
  function rawRow(userId) {
    return db.get('SELECT * FROM farm_state WHERE user_id = ?', userId) || null;
  }
  function loadRow(userId) {
    const r = rawRow(userId);
    if (!r) return null;
    return Object.assign({}, r, {
      tiles: safeJson(r.tiles_json, []),
      inventory: safeJson(r.inventory_json, {}),
      upgrades: safeJson(r.upgrades_json, {}),
      broken: false,
    });
  }
  function ledgerSums(userId) {
    const s = db.get('SELECT COUNT(*) n, COALESCE(SUM(delta_coins),0) c, COALESCE(SUM(delta_xp),0) x FROM farm_ledger WHERE user_id = ?', userId);
    return { count: s ? s.n : 0, coinSum: s ? s.c : 0, xpSum: s ? s.x : 0 };
  }
  function ledgerStats(userId) {
    const sums = ledgerSums(userId);
    let firstBadId = null;
    let running = 0;
    const rows = db.all('SELECT id, delta_coins FROM farm_ledger WHERE user_id = ? ORDER BY id', userId);
    for (const r of rows) {
      running += Number(r.delta_coins) || 0;
      if (running < 0) { firstBadId = r.id; break; }
    }
    const dup = db.get('SELECT idempotency_key k FROM farm_ledger WHERE user_id = ? AND idempotency_key IS NOT NULL GROUP BY idempotency_key HAVING COUNT(*) > 1 LIMIT 1', userId);
    return { count: sums.count, coinSum: sums.coinSum, xpSum: sums.xpSum, firstBadId, dupKey: !!dup };
  }
  function userExists(userId) {
    return !!db.get('SELECT 1 ok FROM users WHERE id = ?', userId);
  }

  // الفلوس والXP والمستوى بيتحسبوا من السجل دايمًا، والبصمة بتتحسب من الصف بعدهم.
  // يعني أي كتابة من اللعبة بتخلي C14 وC15 وC16 صح بحكم التعريف.
  function syncCaches(userId) {
    const r = loadRow(userId);
    if (!r) return null;
    const sums = ledgerSums(userId);
    const level = R.levelForXp(sums.xpSum);
    const checksum = R.checksumOf({
      save_version: r.save_version, tiles_unlocked: r.tiles_unlocked, tiles: r.tiles,
      inventory: r.inventory, upgrades: r.upgrades, coins: sums.coinSum, xp: sums.xpSum,
      level, tutorial_step: r.tutorial_step,
    });
    db.run('UPDATE farm_state SET coins = ?, xp = ?, level = ?, checksum = ?, updated_at = ? WHERE user_id = ?',
      sums.coinSum, sums.xpSum, level, checksum, R.now(), userId);
    return { coins: sums.coinSum, xp: sums.xpSum, level, checksum };
  }

  function saveRow(userId, row, opts) {
    const o = opts || {};
    const t = R.now();
    db.run(
      'UPDATE farm_state SET tiles_unlocked = ?, tiles_json = ?, inventory_json = ?, upgrades_json = ?, ' +
      'tutorial_step = ?, visits_open = ?, revision = revision + ?, updated_at = ?, last_seen_at = ? WHERE user_id = ?',
      row.tiles_unlocked, JSON.stringify(row.tiles), JSON.stringify(row.inventory), JSON.stringify(row.upgrades),
      row.tutorial_step, row.visits_open ? 1 : 0, o.bump === false ? 0 : 1, t, o.seen ? t : row.last_seen_at, userId
    );
    syncCaches(userId);
    return loadRow(userId);
  }

  function ensureFarm(userId) {
    const had = rawRow(userId);
    if (had) return loadRow(userId);
    return tx(() => {
      const again = rawRow(userId);
      if (again) return loadRow(userId);
      const t = R.now();
      const tiles = R.emptyTiles(R.LAND_STEPS[0]);
      const inv = R.starterInventory();
      const up = R.starterUpgrades();
      const checksum = R.checksumOf({ save_version: R.SAVE_VERSION, tiles_unlocked: R.LAND_STEPS[0], tiles, inventory: inv, upgrades: up, coins: 0, xp: 0, level: 1, tutorial_step: 0 });
      db.run('INSERT OR IGNORE INTO farm_state (user_id, save_version, revision, tiles_unlocked, tiles_json, inventory_json, upgrades_json, coins, xp, level, tutorial_step, visits_open, checksum, created_at, updated_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        userId, R.SAVE_VERSION, 1, R.LAND_STEPS[0], JSON.stringify(tiles), JSON.stringify(inv), JSON.stringify(up), 0, 0, 1, 0, 1, checksum, t, t, t);
      db.run('INSERT INTO farm_ledger (user_id, ts, reason, delta_coins, delta_xp, idempotency_key, meta) VALUES (?,?,?,?,?,NULL,?)',
        userId, t, 'create', R.STARTER_COINS, 0, JSON.stringify({ seeds: R.STARTER_SEEDS }));
      syncCaches(userId);
      return loadRow(userId);
    });
  }

  // ---------- السجل ----------
  function addLedger(userId, reason, coins, xp, key, meta) {
    try {
      db.run('INSERT INTO farm_ledger (user_id, ts, reason, delta_coins, delta_xp, idempotency_key, meta) VALUES (?,?,?,?,?,?,?)',
        userId, R.now(), reason, Math.round(coins || 0), Math.round(xp || 0), key || null, meta ? JSON.stringify(meta) : null);
      return true;
    } catch (e) {
      if (/UNIQUE|constraint/i.test(String(e && e.message))) return false;
      throw e;
    }
  }
  function hasLedgerKey(userId, key) {
    return !!db.get('SELECT 1 ok FROM farm_ledger WHERE user_id = ? AND idempotency_key = ?', userId, key);
  }
  function coinsToday(userId, reasons) {
    const day = R.cairoDay();
    const start = startOfCairoDay();
    const list = reasons.map(() => '?').join(',');
    const s = db.get('SELECT COALESCE(SUM(delta_coins),0) c, COALESCE(SUM(delta_xp),0) x FROM farm_ledger WHERE user_id = ? AND ts >= ? AND reason IN (' + list + ')',
      userId, start, ...reasons);
    return { day, coins: s ? s.c : 0, xp: s ? s.x : 0, since: start };
  }
  // بداية يوم القاهرة بالمللي. الفارق بين التوقيت المحلي وUTC بيتحسب من Intl نفسه،
  // عشان الساعة الصيفية في مصر ما تبوّظش السقف اليومي.
  function startOfCairoDay(at) {
    const t = at == null ? R.now() : at;
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(t));
    const g = (k) => Number((parts.find((p) => p.type === k) || {}).value || 0);
    const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
    const offset = asUtc - t;
    return Math.floor((t + offset) / 86400000) * 86400000 - offset;
  }

  // ---------- الحجر والإصلاح ----------
  function quarantine(userId, row, check) {
    const last = db.get('SELECT tiles_json, codes FROM farm_state_quarantine WHERE user_id = ? ORDER BY id DESC LIMIT 1', userId);
    const codes = check.codes.map((c) => c.code).join(',');
    if (last && last.tiles_json === row.tiles_json && last.codes === codes) return null;
    db.run('INSERT INTO farm_state_quarantine (user_id, save_version, tiles_json, inventory_json, upgrades_json, codes, build, detected_at) VALUES (?,?,?,?,?,?,?,?)',
      userId, row.save_version, row.tiles_json, row.inventory_json, row.upgrades_json, codes, R.BUILD, R.now());
    return db.get('SELECT last_insert_rowid() id').id;
  }
  function repair(userId, row, check) {
    return tx(() => {
      const fixed = Object.assign({}, row);
      for (const r of check.repairs) {
        if (r.code === 'FARM_COIN_CACHE') fixed.coins = r.to;
        else if (r.code === 'FARM_XP_CACHE') fixed.xp = r.to;
        else if (r.code === 'FARM_LEVEL') fixed.level = r.to;
        else if (r.code === 'FARM_TUTORIAL') fixed.tutorial_step = r.to;
      }
      const qid = quarantine(userId, row, check);
      const t = R.now();
      const checksum = R.checksumOf({
        save_version: fixed.save_version, tiles_unlocked: fixed.tiles_unlocked, tiles: fixed.tiles,
        inventory: fixed.inventory, upgrades: fixed.upgrades, coins: fixed.coins, xp: fixed.xp,
        level: fixed.level, tutorial_step: fixed.tutorial_step,
      });
      db.run('UPDATE farm_state SET coins = ?, xp = ?, level = ?, tutorial_step = ?, checksum = ?, revision = revision + 1, updated_at = ? WHERE user_id = ?',
        fixed.coins, fixed.xp, fixed.level, fixed.tutorial_step, checksum, t, userId);
      return { row: loadRow(userId), quarantine_id: qid };
    });
  }

  // فحص الصف + الرد المناسب. بيستخدمه القراءة والكتابة الاتنين.
  function inspect(userId, row) {
    const check = R.checkFarm({ row: row || rawRow(userId), userExists: userExists(userId), ledger: ledgerStats(userId), serverNow: R.now() });
    return check;
  }

  // ---------- القراءة ----------
  function dto(row) {
    const tier = row.upgrades && Number.isInteger(row.upgrades.irrigation) ? row.upgrades.irrigation : 0;
    const st = row.upgrades && Number.isInteger(row.upgrades.storage) ? row.upgrades.storage : 0;
    let used = 0;
    for (const k of Object.keys(row.inventory || {})) used += Math.max(0, Number(row.inventory[k]) || 0);
    return {
      revision: row.revision,
      tilesUnlocked: row.tiles_unlocked,
      tiles: (row.tiles || []).map((t) => ({ i: t.i, c: t.c, p: t.p, w: t.w, readyAt: t.c ? R.readyAt(t.p, t.c, tier) : null })),
      coins: row.coins, xp: row.xp, level: row.level,
      levelXp: R.xpToReach(row.level), nextXp: row.level >= R.MAX_LEVEL ? null : R.xpToReach(row.level + 1),
      inventory: row.inventory, upgrades: row.upgrades,
      tutorialStep: row.tutorial_step, visitsOpen: !!row.visits_open,
      storageCap: R.storageCap(st), storageUsed: used,
      createdAt: row.created_at, serverNow: R.now(),
    };
  }

  function helpLines(userId) {
    const rows = db.all(
      'SELECT v.tile, v.at, v.crop, u.name, u.username FROM farm_visit v JOIN users u ON u.id = v.visitor_id WHERE v.host_id = ? ORDER BY v.at DESC LIMIT 10',
      userId
    );
    return rows.map((r) => ({ tile: r.tile, at: r.at, crop: r.crop || null, cropAr: r.crop && R.CROPS[r.crop] ? R.CROPS[r.crop].ar : null, name: r.name || r.username, username: r.username }));
  }

  function state(userId) {
    let row = ensureFarm(userId);
    let check = inspect(userId, row);
    let quarantineId = null;
    let repaired = null;
    if (check.verdict === 'repairable') {
      // الرد بيقول إن الصف كان بايظ واتصلح (verdict=repairable) حتى لو اللاعب شايف مزرعة شغالة.
      const first = check;
      const r = repair(userId, row, first);
      row = r.row; quarantineId = r.quarantine_id; repaired = first.repairs.slice();
      const after = inspect(userId, row);
      check = after.verdict === 'valid'
        ? Object.assign({}, first, { serve: 'farm', writes: 'allowed', http: 200, spendPaused: false })
        : after;
    } else if (check.verdict === 'quarantined') {
      quarantineId = tx(() => quarantine(userId, row, check));
    }
    // آخر ظهور بيتكتب كل ١٠ دقايق بالكتير، ومش بيغيّر الـrevision ولا البصمة.
    const t = R.now();
    if (t - (row.last_seen_at || 0) > 600000) {
      db.run('UPDATE farm_state SET last_seen_at = ? WHERE user_id = ?', t, userId);
    }
    const serve = check.verdict === 'valid' || check.verdict === 'repairable';
    return {
      ok: serve,
      verdict: check.verdict,
      codes: check.codes,
      repairs: repaired || check.repairs,
      serve: check.serve,
      writes: check.writes,
      http: check.http,
      spendPaused: !!check.spendPaused,
      quarantineId,
      message: check.verdict === 'quarantined' ? MSG.recovering
        : check.verdict === 'unreadable' ? MSG.update
          : check.verdict === 'ledger_defect' ? MSG.spendPaused : null,
      messageSub: check.verdict === 'quarantined' ? MSG.recoveringSub
        : check.verdict === 'unreadable' ? MSG.updateSub
          : check.verdict === 'ledger_defect' ? MSG.spendPausedSub : null,
      farm: check.serve === 'farm' ? dto(row) : null,
      catalog: R.catalog(),
      visits: helpLines(userId),
      serverNow: t,
    };
  }

  // ---------- الكتابة ----------
  // إجراء واحد = عملية واحدة = صف واحد في farm_op. الرد المحفوظ هو اللي بيترجع لأي إعادة،
  // وإعادة بنفس المفتاح وجسم مختلف بتترفض (409 op_id_conflict) من غير ما تتكتب حاجة.
  function writeOp(me, action, opId, body, fn) {
    if (!validOpId(opId)) throw err(400, 'op_id_required');
    const hash = bodyHash(action, body || {});
    return tx(() => {
      const prior = db.get('SELECT action, body_hash, result_json FROM farm_op WHERE user_id = ? AND op_id = ?', me.id, opId);
      if (prior) {
        const stored = safeJson(prior.result_json, {});
        if (prior.action !== action || String(prior.body_hash || '') !== hash) {
          throw err(409, 'op_id_conflict', { stored, storedAction: prior.action });
        }
        return Object.assign({}, stored, { replayed: true });
      }
      const result = fn();
      db.run('INSERT INTO farm_op (user_id, op_id, action, body_hash, result_json, created_at) VALUES (?,?,?,?,?,?)',
        me.id, opId, action, hash, JSON.stringify(result), R.now());
      return result;
    });
  }

  // بيتنادى جوه writeOp قبل أي تغيير. بيرجّع الصف السليم أو يرفض بالكود الصح.
  function prepare(me, opts) {
    const o = opts || {};
    let row = ensureFarm(me.id);
    let check = inspect(me.id, row);
    if (check.verdict === 'repairable') {
      const r = repair(me.id, row, check);
      row = r.row;
      check = inspect(me.id, row);
    }
    if (check.verdict === 'quarantined') throw err(409, 'farm_recovering', { message: MSG.recovering, codes: check.codes });
    if (check.verdict === 'unreadable') throw err(426, 'update_required', { message: MSG.update });
    if (check.verdict === 'ledger_defect' && o.spending) throw err(409, 'farm_ledger_review', { message: MSG.spendPaused, codes: check.codes });
    return row;
  }

  function guardRevision(row, revision) {
    if (revision != null && Number(revision) !== Number(row.revision)) {
      throw err(409, 'farm_moved', { farm: dto(row) });
    }
  }

  function result(row, extra) {
    return Object.assign({ ok: true, revision: row.revision, farm: dto(row) }, extra || {});
  }

  return {
    db, tx, rawRow, loadRow, saveRow, syncCaches, ensureFarm,
    ledgerSums, ledgerStats, addLedger, hasLedgerKey, coinsToday, startOfCairoDay,
    quarantine, repair, inspect, dto, helpLines, state, writeOp, prepare, guardRevision, result,
    err, safeJson, validOpId, bodyHash, MSG,
  };
}

module.exports = { create, err, safeJson, validOpId, bodyHash, stableStringify, MSG };
