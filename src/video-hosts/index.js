'use strict';
// طبقة تخزين الفيديو: بنوزّع الرفع على حسابات كلاوديناري بالتساوي (الأقل استخدامًا الأول)،
// وبنعدّي على الحساب اللي حصته خلصت أو بيرفض، وبنحتفظ بنسبة من كل حساب للناس العاديين.
const cloudinary = require('./cloudinary');

const DEFAULT_CAP = 25 * 1024 * 1024 * 1024; // ٢٥ جيجا حصة الحساب المجاني
const BLOCK_MS = 30 * 24 * 60 * 60 * 1000;   // الحساب اللي حصته خلصت بيستريح لحد ما الحصة تتجدد

function cap() {
  const n = Number(process.env.CLOUDINARY_ACCOUNT_CAP_BYTES);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_CAP;
}
function reservePercent() {
  const n = Number(process.env.CLOUDINARY_RESERVE_PERCENT);
  return Number.isFinite(n) && n >= 0 && n < 100 ? n : 10;
}

let database = null;

function init(db) {
  database = db;
  database.run(`CREATE TABLE IF NOT EXISTS video_host_accounts (
    name TEXT PRIMARY KEY,
    preset TEXT NOT NULL,
    used_bytes INTEGER NOT NULL DEFAULT 0,
    blocked_until INTEGER NOT NULL DEFAULT 0,
    last_used_at INTEGER NOT NULL DEFAULT 0
  )`);
  return sync();
}

function sync() {
  const list = cloudinary.accounts();
  if (!database) return list;
  for (const a of list) {
    database.run('INSERT INTO video_host_accounts (name, preset) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET preset = excluded.preset', a.cloud, a.preset);
  }
  return list;
}

function rows() {
  if (!database) return [];
  return database.all('SELECT name, preset, used_bytes, blocked_until, last_used_at FROM video_host_accounts ORDER BY last_used_at ASC, name ASC');
}

function limitFor(reserve) {
  const c = cap();
  return reserve ? c * (1 - reservePercent() / 100) : c;
}

function candidates(reserve) {
  const now = Date.now();
  const limit = limitFor(reserve);
  return rows().filter(r => r.blocked_until <= now && r.used_bytes < limit);
}

async function upload(buffer, meta) {
  meta = meta || {};
  const list = sync();
  if (!list.length) {
    const e = new Error('no_video_host');
    e.code = 'no_video_host';
    throw e;
  }
  let last = null;
  const tried = new Set();
  for (;;) {
    const next = candidates(meta.reserve).filter(r => !tried.has(r.name))[0];
    if (!next) break;
    tried.add(next.name);
    try {
      const up = await cloudinary.uploadTo({ cloud: next.name, preset: next.preset }, buffer, meta);
      // ترتيب دوران ثابت: كل رفعة بتاخد رقم أكبر من اللي قبله، فالتوزيع بيفضل بالتساوي مهما كان وقت الرفع.
      const tick = database.get('SELECT COALESCE(MAX(last_used_at), 0) + 1 AS t FROM video_host_accounts').t;
      database.run('UPDATE video_host_accounts SET used_bytes = used_bytes + ?, last_used_at = ? WHERE name = ?', Number(up.bytes) || buffer.length, tick, next.name);
      return up;
    } catch (e) {
      last = e;
      if (e && e.code === 'no_video_host') throw e;
      if (e && e.quota) {
        database.run('UPDATE video_host_accounts SET blocked_until = ? WHERE name = ?', Date.now() + BLOCK_MS, next.name);
      }
    }
  }
  const e = new Error('all_video_hosts_failed');
  e.code = 'all_video_hosts_failed';
  e.detail = last && (last.detail || last.message);
  throw e;
}

// رفع ملف (مش فيديو) كـraw: نفس الدوران ونفس حساب الحصة، عشان الملفات ما تتحطش على الفوليوم خالص.
async function uploadRaw(buffer, meta) {
  meta = meta || {};
  const list = sync();
  if (!list.length) {
    const e = new Error('no_video_host');
    e.code = 'no_video_host';
    throw e;
  }
  let last = null;
  const tried = new Set();
  for (;;) {
    const next = candidates(meta.reserve).filter(r => !tried.has(r.name))[0];
    if (!next) break;
    tried.add(next.name);
    try {
      const up = await cloudinary.uploadRawTo({ cloud: next.name, preset: next.preset }, buffer, meta);
      const tick = database.get('SELECT COALESCE(MAX(last_used_at), 0) + 1 AS t FROM video_host_accounts').t;
      database.run('UPDATE video_host_accounts SET used_bytes = used_bytes + ?, last_used_at = ? WHERE name = ?', Number(up.bytes) || buffer.length, tick, next.name);
      return up;
    } catch (e) {
      last = e;
      if (e && e.code === 'no_video_host') throw e;
      if (e && e.quota) {
        database.run('UPDATE video_host_accounts SET blocked_until = ? WHERE name = ?', Date.now() + BLOCK_MS, next.name);
      }
    }
  }
  const e = new Error('all_video_hosts_failed');
  e.code = 'all_video_hosts_failed';
  e.detail = last && (last.detail || last.message);
  throw e;
}

// ملخص حصة الفيديو: أرقام مجمّعة بس (من غير أسماء حسابات ولا مفاتيح) عشان نعرف كام فيديو لسه بيسع.
function usage() {
  const list = rows();
  const now = Date.now();
  let used = 0, blocked = 0;
  for (const r of list) {
    used += Number(r.used_bytes) || 0;
    if (Number(r.blocked_until) > now) blocked++;
  }
  const per = cap();
  const memberLimit = limitFor(true);
  const n = list.length;
  return {
    accounts: n,
    usedBytes: used,
    perAccountCapBytes: per,
    totalCapBytes: per * n,
    membersCapBytes: memberLimit * n,
    blockedAccounts: blocked,
    freeForMembersBytes: Math.max(0, memberLimit * n - used),
  };
}

module.exports = {
  init,
  usage,
  sync,
  upload,
  uploadRaw,
  cap,
  reservePercent,
  limitFor,
  candidates,
  rows,
  accounts: () => cloudinary.accounts(),
  providers: () => cloudinary.accounts().map(a => ({ name: 'cloudinary:' + a.cloud, enabled: true })),
};
