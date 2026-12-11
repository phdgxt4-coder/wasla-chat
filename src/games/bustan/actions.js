'use strict';
// بستان: الأحداشر إجراء. كل واحد بيدخل من writeOp، فكل واحد آمن لو اتعاد بنفس الـop_id.
// My Farm actions. Each one runs inside writeOp, so every one is retry-safe.

const R = require('./rules');
const { err } = require('./store');

function intList(v, max) {
  if (!Array.isArray(v) || !v.length) throw err(400, 'tiles_required');
  if (v.length > 25) throw err(400, 'too_many_tiles');
  const out = [];
  const seen = new Set();
  for (const x of v) {
    if (!Number.isInteger(x) || x < 0 || x >= max) throw err(400, 'bad_tile');
    if (seen.has(x)) throw err(400, 'bad_tile');
    seen.add(x);
    out.push(x);
  }
  return out;
}
function posInt(v, fallback) {
  const n = v == null ? fallback : Number(v);
  if (!Number.isInteger(n) || n <= 0) throw err(400, 'bad_qty');
  return n;
}

module.exports = function buildActions(store) {
  const db = store.db;

  function findTile(row, i) {
    for (const t of row.tiles) if (t.i === i) return t;
    return null;
  }
  function seedCount(row, cropId) {
    const seed = R.CROPS[cropId].seed;
    return Number(row.inventory[seed] || 0);
  }
  function levelOk(row, need) {
    return R.levelForXp(row.xp) >= need;
  }
  function advance(row, from, to) {
    if (row.tutorial_step === from) row.tutorial_step = to;
  }

  // ١) زرع
  function plant(me, body) {
    return store.writeOp(me, 'plant', body.op_id, body, () => {
      const row = store.prepare(me);
      store.guardRevision(row, body.revision);
      const crop = String(body.crop || '');
      const c = R.CROPS[crop];
      if (!c || c.tutorialOnly) throw err(400, 'bad_crop');
      if (!levelOk(row, c.level)) throw err(400, 'crop_locked');
      const tiles = intList(body.tiles, row.tiles_unlocked);
      for (const i of tiles) {
        const t = findTile(row, i);
        if (!t || t.c !== null) throw err(409, 'tile_busy');
      }
      if (seedCount(row, crop) < tiles.length) throw err(409, 'no_seeds');
      const t = R.now();
      row.inventory[c.seed] = seedCount(row, crop) - tiles.length;
      for (const i of tiles) { const tile = findTile(row, i); tile.c = crop; tile.p = t; tile.w = null; }
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { planted: tiles.length, crop });
    });
  }

  // ٢) ري
  function water(me, body) {
    return store.writeOp(me, 'water', body.op_id, body, () => {
      const row = store.prepare(me);
      store.guardRevision(row, body.revision);
      const tiles = intList(body.tiles, row.tiles_unlocked);
      const t = R.now();
      const tier = Number(row.upgrades.irrigation || 0);
      for (const i of tiles) {
        const tile = findTile(row, i);
        if (!tile || !tile.c) throw err(409, 'tile_empty');
        if (tile.w !== null) throw err(409, 'already_watered');
        if (R.isRipe(tile.p, tile.c, tier, t)) throw err(409, 'tile_ripe');
      }
      for (const i of tiles) { findTile(row, i).w = t; }
      advance(row, 6, 7);
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { watered: tiles.length });
    });
  }

  // ٣) حصاد. keep=false (الافتراضي) بيبيع على طول؛ keep=true بيحط المحصول في المخزن، والفايض بيتبيع بـ٧٠٪.
  function harvest(me, body) {
    return store.writeOp(me, 'harvest', body.op_id, body, () => {
      const row = store.prepare(me, { spending: false });
      store.guardRevision(row, body.revision);
      const tiles = intList(body.tiles, row.tiles_unlocked);
      const t = R.now();
      const tier = Number(row.upgrades.irrigation || 0);
      const keep = !!body.keep;
      let coins = 0; let xp = 0; let units = 0; let kept = 0; let overflow = 0;
      const picked = [];
      for (const i of tiles) {
        const tile = findTile(row, i);
        if (!tile || !tile.c) throw err(409, 'tile_empty');
        if (!R.isRipe(tile.p, tile.c, tier, t)) throw err(409, 'tile_growing');
        const n = R.unitsFor(tile.c, tile.w !== null);
        const crop = R.CROPS[tile.c];
        units += n;
        xp += crop.xp;
        if (keep) {
          const cap = R.storageCap(Number(row.upgrades.storage || 0));
          let used = 0;
          for (const k of Object.keys(row.inventory)) used += Number(row.inventory[k] || 0);
          const room = Math.max(0, cap - used);
          const take = Math.min(n, room);
          const over = n - take;
          const item = R.produceOf(tile.c);
          row.inventory[item] = Number(row.inventory[item] || 0) + take;
          kept += take;
          overflow += over;
          coins += Math.floor(over * crop.unitPrice * R.OVERFLOW_SELL);
        } else {
          coins += n * crop.unitPrice;
        }
        picked.push({ tile: i, crop: tile.c, units: n, watered: tile.w !== null });
        tile.c = null; tile.p = null; tile.w = null;
      }
      store.addLedger(me.id, 'harvest_sale', coins, xp, body.op_id, { tiles: picked, kept, overflow });
      advance(row, 3, 4);
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { coins, xp, units, kept, overflow, picked });
    });
  }

  // ٤) بيع من المخزن
  function sell(me, body) {
    return store.writeOp(me, 'sell', body.op_id, body, () => {
      const row = store.prepare(me, { spending: true });
      store.guardRevision(row, body.revision);
      const item = String(body.item || '');
      const it = R.ITEMS[item];
      if (!it || it.kind !== 'produce') throw err(400, 'bad_item');
      const qty = posInt(body.qty, 1);
      const have = Number(row.inventory[item] || 0);
      if (have < qty) throw err(409, 'not_enough');
      const price = R.CROPS[it.crop].unitPrice;
      row.inventory[item] = have - qty;
      store.addLedger(me.id, 'sell', qty * price, 0, body.op_id, { item, qty, price });
      advance(row, 4, 5);
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { coins: qty * price, item, qty });
    });
  }

  // ٥) شراء بذور
  function buySeeds(me, body) {
    return store.writeOp(me, 'buy_seeds', body.op_id, body, () => {
      const row = store.prepare(me, { spending: true });
      store.guardRevision(row, body.revision);
      const crop = String(body.crop || '');
      const c = R.CROPS[crop];
      if (!c || c.tutorialOnly || c.seedPrice <= 0) throw err(400, 'bad_crop');
      if (!levelOk(row, c.level)) throw err(400, 'crop_locked');
      const qty = posInt(body.qty, 1);
      const cost = qty * c.seedPrice;
      if (Number(row.coins) < cost) throw err(409, 'not_enough_coins');
      row.inventory[c.seed] = Number(row.inventory[c.seed] || 0) + qty;
      store.addLedger(me.id, 'buy_seeds', -cost, 0, body.op_id, { crop, qty, price: c.seedPrice });
      advance(row, 5, 6);
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { spent: cost, crop, qty });
    });
  }

  // ٦) ترقية (ري أو مخزن)
  function buyUpgrade(me, body) {
    return store.writeOp(me, 'buy_upgrade', body.op_id, body, () => {
      const row = store.prepare(me, { spending: true });
      store.guardRevision(row, body.revision);
      const track = String(body.track || '');
      const u = R.UPGRADES[track];
      if (!u) throw err(400, 'bad_upgrade');
      const now = Number(row.upgrades[track] || 0);
      if (now >= u.max) throw err(409, 'max_tier');
      const next = now + 1;
      if (!levelOk(row, u.levels[next - 1] || 1)) throw err(400, 'level_locked');
      const cost = u.costs[next - 1];
      if (Number(row.coins) < cost) throw err(409, 'not_enough_coins');
      row.upgrades[track] = next;
      store.addLedger(me.id, 'buy_upgrade', -cost, 0, body.op_id, { track, tier: next });
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { spent: cost, track, tier: next });
    });
  }

  // ٧) توسيع الأرض
  function buyLand(me, body) {
    return store.writeOp(me, 'buy_land', body.op_id, body, () => {
      const row = store.prepare(me, { spending: true });
      store.guardRevision(row, body.revision);
      const cur = Number(row.tiles_unlocked);
      const idx = R.LAND_STEPS.indexOf(cur);
      if (idx < 0 || idx >= R.LAND_STEPS.length - 1) throw err(409, 'max_land');
      const next = R.LAND_STEPS[idx + 1];
      const cost = R.LAND_COST[next];
      if (!levelOk(row, cost.level)) throw err(400, 'level_locked');
      if (Number(row.coins) < cost.coins) throw err(409, 'not_enough_coins');
      for (let i = cur; i < next; i++) row.tiles.push({ i, c: null, p: null, w: null });
      row.tiles_unlocked = next;
      store.addLedger(me.id, 'buy_land', -cost.coins, 0, body.op_id, { tiles: next });
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { spent: cost.coins, tilesUnlocked: next });
    });
  }

  // ١١) خطوة تعليم. الخطوة المطلوبة لازم تكون اللي بعدها بالظبط، والزرع التعليمي بيحصل هنا.
  function tutorial(me, body) {
    return store.writeOp(me, 'tutorial', body.op_id, body, () => {
      const row = store.prepare(me);
      store.guardRevision(row, body.revision);
      const step = Number(body.step);
      // «تخطي» بيبعت ٨ من أي خطوة، فلازم يتقبل من غير ما يكون اللي بعد الحالية بالظبط
      const skip = step === R.TUTORIAL_DONE && row.tutorial_step < R.TUTORIAL_DONE;
      if (!Number.isInteger(step) || (!skip && step !== row.tutorial_step + 1)) throw err(409, 'wrong_step');
      if (step === 3) {
        const t0 = findTile(row, 0);
        if (!t0 || t0.c !== null) throw err(409, 'tile_busy');
        t0.c = 'wheat_tut'; t0.p = R.now(); t0.w = null;
      }
      if (step > R.TUTORIAL_DONE) throw err(400, 'wrong_step');
      row.tutorial_step = step;
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { step });
    });
  }

  // مفتاح الزيارات: مقفولة للكل، بما فيهم المتابعة المتبادلة.
  function visitsSwitch(me, body) {
    return store.writeOp(me, 'visits_open', body.op_id, body, () => {
      const row = store.prepare(me);
      store.guardRevision(row, body.revision);
      row.visits_open = body.open ? 1 : 0;
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { visitsOpen: !!saved.visits_open });
    });
  }

  // ---------- الزيارة ----------
  function friendship(visitorId, hostId) {
    const a = db.get('SELECT 1 ok FROM follows WHERE follower_id = ? AND followee_id = ?', visitorId, hostId);
    const b = db.get('SELECT 1 ok FROM follows WHERE follower_id = ? AND followee_id = ?', hostId, visitorId);
    const blocked = db.get('SELECT 1 ok FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', visitorId, hostId, hostId, visitorId);
    return { mutual: !!(a && b), blocked: !!blocked };
  }
  function hostByUsername(username) {
    const u = String(username || '').trim();
    if (!u) throw err(400, 'host_required');
    const row = db.get('SELECT id, username, name FROM users WHERE username = ? COLLATE NOCASE', u);
    if (!row) throw err(404, 'no_user');
    return row;
  }

  function visitRead(me, username) {
    const host = hostByUsername(username);
    if (host.id === me.id) throw err(400, 'self_visit');
    const f = friendship(me.id, host.id);
    if (f.blocked) throw err(403, 'visit_blocked');
    if (!f.mutual) throw err(403, 'visit_friends_only');
    const raw = store.rawRow(host.id);
    if (!raw) return { ok: true, host: { username: host.username, name: host.name }, empty: true, farm: null, canWater: false };
    if (!raw.visits_open) throw err(403, 'visit_closed', { message: store.MSG.closed });
    // فحص قراءة بس: C1, C2, C3, C6, C8 على صف المضيف.
    const check = R.checkFarm({ row: raw, userExists: true, ledger: { coinSum: raw.coins, xpSum: raw.xp }, serverNow: R.now() });
    const bad = check.codes.filter((c) => ['FARM_DOC_PARSE', 'FARM_TILE_COUNT', 'FARM_TILE_INDEX', 'FARM_CROP_UNKNOWN', 'FARM_LAND'].indexOf(c.code) >= 0);
    if (bad.length) throw err(409, 'farm_unavailable', { message: 'مزرعته محتاجة مراجعة دلوقتي' });
    const row = store.loadRow(host.id);
    const day = R.cairoDay();
    const used = db.get('SELECT 1 ok FROM farm_visit WHERE visitor_id = ? AND host_id = ? AND day = ?', me.id, host.id, day);
    return {
      ok: true,
      host: { username: host.username, name: host.name },
      farm: store.dto(row),
      visitsOpen: true,
      helpedToday: !!used,
      canWater: !used,
    };
  }

  function visitWater(me, body) {
    return store.writeOp(me, 'visit_water', body.op_id, body, () => {
      store.prepare(me);
      const host = hostByUsername(body.host);
      if (host.id === me.id) throw err(400, 'self_visit');
      const f = friendship(me.id, host.id);
      if (f.blocked) throw err(403, 'visit_blocked');
      if (!f.mutual) throw err(403, 'visit_friends_only');
      const row = store.loadRow(host.id);
      if (!row) throw err(404, 'no_farm');
      if (!row.visits_open) throw err(403, 'visit_closed', { message: store.MSG.closed });
      const tile = Number(body.tile);
      if (!Number.isInteger(tile) || tile < 0 || tile >= row.tiles_unlocked) throw err(400, 'bad_tile');
      const day = R.cairoDay();
      if (db.get('SELECT 1 ok FROM farm_visit WHERE visitor_id = ? AND host_id = ? AND day = ?', me.id, host.id, day)) {
        throw err(409, 'VISIT_ALREADY_WATERED', { message: 'ساعدته النهاردة خلاص' });
      }
      const t = row.tiles.find((x) => x.i === tile);
      if (!t || !t.c) throw err(409, 'VISIT_TILE_EMPTY');
      if (t.w !== null) throw err(409, 'VISIT_ALREADY_WATERED', { message: 'البلاطة دي اتسقت خلاص' });
      const tier = Number(row.upgrades.irrigation || 0);
      if (R.isRipe(t.p, t.c, tier, R.now())) throw err(409, 'VISIT_TILE_RIPE');
      t.w = R.now();
      db.run('UPDATE farm_state SET tiles_json = ?, revision = revision + 1, updated_at = ? WHERE user_id = ?', JSON.stringify(row.tiles), R.now(), host.id);
      store.syncCaches(host.id);
      db.run('INSERT INTO farm_visit (visitor_id, host_id, tile, at, day, crop) VALUES (?,?,?,?,?,?)', me.id, host.id, tile, R.now(), day, t.c);
      return {
        ok: true,
        host: { username: host.username, name: host.name },
        tile,
        crop: t.c,
        cropAr: R.CROPS[t.c].ar,
        line: (me.name || me.username) + ' سقى ' + R.CROPS[t.c].ar,
        helpedToday: true,
      };
    });
  }

  // ٨) استلام مكافأة التحدي. «مستلمة» = فيه صف في السجل بالمفتاح ده (مش صف farm_match).
  function claimMatch(me, body) {
    return store.writeOp(me, 'claim_match', body.op_id, body, () => {
      const matchId = String(body.match_id || '');
      if (!matchId) throw err(400, 'match_required');
      const m = db.get('SELECT * FROM farm_match WHERE match_id = ? AND user_id = ?', matchId, me.id);
      if (!m) throw err(404, 'no_match');
      const key = 'match:' + matchId;
      const row = store.prepare(me, { spending: false });
      if (store.hasLedgerKey(me.id, key)) {
        const saved = store.loadRow(me.id);
        return store.result(saved, { already: true, coins: 0, xp: 0, match: m });
      }
      // السقف اليومي بيتحسب من السجل نفسه، مش من عدّاد.
      const today = store.coinsToday(me.id, ['challenge_win', 'challenge_draw', 'challenge_loss']);
      const capCoins = 250;
      const capXp = 90;
      const coins = Math.max(0, Math.min(m.reward_coins, capCoins - today.coins));
      const xp = Math.max(0, Math.min(m.reward_xp, capXp - today.xp));
      const reason = m.place === 1 ? 'challenge_win' : m.place === 0 ? 'challenge_draw' : 'challenge_loss';
      store.addLedger(me.id, reason, coins, xp, key, { match: matchId, place: m.place, capped: coins < m.reward_coins || xp < m.reward_xp });
      const saved = store.saveRow(me.id, row);
      return store.result(saved, { already: false, coins, xp, capped: coins < m.reward_coins || xp < m.reward_xp, match: m });
    });
  }

  return { plant, water, harvest, sell, buySeeds, buyUpgrade, buyLand, tutorial, visitsSwitch, visitRead, visitWater, claimMatch, friendship };
};
