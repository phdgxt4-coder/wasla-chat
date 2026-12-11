// أدوات الاختبار: قاعدة حقيقية في /tmp، مستخدمين، وعميل صغير بيعمل op_id وrevision لوحده.
// Test helpers: a real database in /tmp, users, and a tiny client that mints op ids and tracks revision.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import crypto from 'node:crypto';

import dbmod from '../../../../src/db.js';
import rules from '../../../../src/games/bustan/rules.js';
import schema from '../../../../src/games/bustan/schema.js';
import storeMod from '../../../../src/games/bustan/store.js';
import actionsMod from '../../../../src/games/bustan/actions.js';
import challengeMod from '../../../../src/games/bustan/challenge.js';

export { rules, schema, storeMod, actionsMod, challengeMod };

let fails = 0;
export function ok(cond, label, extra) {
  if (cond) console.log('PASS ' + label);
  else { fails++; console.log('FAIL ' + label + (extra ? '  ' + extra : '')); }
  return !!cond;
}
export function eq(a, b, label) {
  const same = JSON.stringify(a) === JSON.stringify(b);
  return ok(same, label, same ? '' : 'got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));
}
export function done(name) {
  console.log(fails ? '\n' + name + ': ' + fails + ' FAILED' : '\n' + name + ': all passed');
  if (fails) process.exit(1);
}

export function newDb() {
  const dir = mkdtempSync(join(tmpdir(), 'bustan-'));
  const file = join(dir, 'wasla.db');
  const db = dbmod.openDatabase(file);
  schema.install(db);
  return { db, dir, file };
}

let seq = 0;
export function user(db, username, name) {
  const u = username || 'player' + (++seq);
  const r = db.run('INSERT INTO users (username, name, pass_hash, created_at, must_verify, email_at) VALUES (?,?,?,?,0,?)',
    u, name || u, 'x', Date.now(), Date.now());
  return { id: Number(r.lastInsertRowid), username: u, name: name || u };
}

export function follow(db, a, b) {
  db.run('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?,?,?)', a.id, b.id, Date.now());
}
export function block(db, a, b) {
  db.run('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?,?,?)', a.id, b.id, Date.now());
}

export function game(db) {
  const store = storeMod.create(db);
  const actions = actionsMod(store);
  const challenge = challengeMod.createChallenge(store, {});
  return { store, actions, challenge };
}

// عميل: بيولّد op_id لكل إجراء، وبيتابع الـrevision اللي رجع من السيرفر.
export function client(g, me) {
  const c = { me, rev: null, n: 0, log: [] };
  c.op = () => 'op' + (++c.n) + '-' + crypto.randomBytes(6).toString('hex');
  const wrap = (name) => (body = {}) => {
    const b = Object.assign({}, body);
    if (b.op_id === undefined) b.op_id = c.op();
    if (b.revision === undefined && c.rev != null) b.revision = c.rev;
    const out = g.actions[name](c.me, b);
    if (out && out.farm) c.rev = out.farm.revision;
    c.log.push({ name, body: b, out });
    return out;
  };
  for (const name of ['plant', 'water', 'harvest', 'sell', 'buySeeds', 'buyUpgrade', 'buyLand', 'tutorial', 'visitsSwitch', 'visitWater', 'claimMatch']) {
    c[name] = wrap(name);
  }
  c.state = () => {
    const s = g.store.state(c.me.id);
    if (s.farm) c.rev = s.farm.revision;
    return s;
  };
  c.visit = (host) => g.actions.visitRead(c.me, host);
  return c;
}

export function thrown(fn) {
  try { fn(); return null; } catch (e) { return e; }
}

// كتابة صف مزرعة جاهز عشان فحوص الصحة: بلاطة ٣ قمح ناضجة، ومخزن البداية.
export function farmRow(db, userId, now, over) {
  const tiles = rules.emptyTiles(9);
  tiles[3] = { i: 3, c: 'wheat', p: now - 120000, w: null };
  const inv = rules.starterInventory();
  const up = rules.starterUpgrades();
  const coins = 100;
  const xp = 30;
  const level = rules.levelForXp(xp);
  const checksum = rules.checksumOf({ save_version: 1, tiles_unlocked: 9, tiles, inventory: inv, upgrades: up, coins, xp, level, tutorial_step: 0 });
  const row = {
    user_id: userId, save_version: 1, revision: 1, tiles_unlocked: 9,
    tiles_json: JSON.stringify(tiles), inventory_json: JSON.stringify(inv), upgrades_json: JSON.stringify(up),
    coins, xp, level, tutorial_step: 0, visits_open: 1, checksum,
    created_at: now - 3600000, updated_at: now, last_seen_at: now,
  };
  return Object.assign(row, over || {});
}
