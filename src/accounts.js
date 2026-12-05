'use strict';
// Account lifecycle rules.
//  - Inactivity: an account not opened for INACTIVE_DAYS (17) has everything deleted, posts included.
//  - Email accounts get one warning email WARN_DAYS_BEFORE (7) days before that point. They are not deleted
//    unless the warning was sent. Accounts with no email get no warning.
//  - Owner delete of an account with no email: everything is deleted except its published posts, which stay
//    under a placeholder author (no name, no photo, no link to the deleted account). Posts of a private
//    account stay under a private placeholder, so they stay hidden.
// Every time-based rule takes its time from one clock function (now) so tests can move time.

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const INACTIVE_DAYS = Number(process.env.INACTIVE_DAYS) || 17;
const WARN_DAYS_BEFORE = Number(process.env.WARN_DAYS_BEFORE) || 7;
const TOMBSTONE_PUBLIC = 'deleted-account';
const TOMBSTONE_PRIVATE = 'deleted-account-private';
const TOMBSTONE_NAME = 'حساب محذوف';

let clockFn = () => Date.now();
function now() { return clockFn(); }
function setClock(fn) { clockFn = fn || (() => Date.now()); }

// Records that the member opened the app. Written at most once an hour per account.
// Any activity also clears a pending inactivity warning, so the clock starts again.
function touchActivity(db, userId, nowMs = now()) {
  db.run(
    'UPDATE users SET last_active = ?, warned_at = NULL WHERE id = ? AND (last_active IS NULL OR last_active < ?)',
    nowMs, userId, nowMs - HOUR_MS
  );
}

// Migration: accounts that existed before this release get the release time as their last activity.
// Without this, every idle account would be deleted on the first run.
function backfillActivity(db, releaseMs) {
  db.run('UPDATE users SET last_active = ? WHERE last_active IS NULL AND is_bot = 0 AND deleted_at IS NULL', releaseMs);
}

function tombstoneId(db, isPrivate, nowMs) {
  const username = isPrivate ? TOMBSTONE_PRIVATE : TOMBSTONE_PUBLIC;
  const row = db.get('SELECT id FROM users WHERE username = ?', username);
  if (row) return Number(row.id);
  // pass_hash 'none' is not a valid password hash, so nobody can sign in to a placeholder.
  const info = db.run(
    'INSERT INTO users (username, name, pass_hash, is_bot, is_private, created_at, deleted_at) VALUES (?, ?, ?, 0, ?, ?, ?)',
    username, TOMBSTONE_NAME, 'none', isPrivate ? 1 : 0, nowMs, nowMs
  );
  return Number(info.lastInsertRowid);
}

// File names (in the uploads folder) that belong to the account. Post photos are included only when the posts go too.
function accountFiles(db, userId, { keepPosts }) {
  const names = [];
  const u = db.get('SELECT avatar, cover FROM users WHERE id = ?', userId);
  if (u) names.push(u.avatar, u.cover);
  if (!keepPosts) db.all('SELECT file FROM posts WHERE user_id = ? AND file IS NOT NULL', userId).forEach(r => names.push(r.file));
  db.all('SELECT file FROM stories WHERE user_id = ?', userId).forEach(r => names.push(r.file));
  db.all('SELECT name FROM blobs WHERE user_id = ?', userId).forEach(r => names.push(r.name));
  db.all('SELECT file FROM messages WHERE (from_id = ? OR to_id = ?) AND file IS NOT NULL', userId, userId).forEach(r => names.push(r.file));
  return names.filter(Boolean);
}

// Deletes the account in one transaction. Cascades remove sessions, messages, likes, comments, follows,
// notifications, blocks, reports, reactions, stories and the recovery copy. Returns the files to remove
// from disk (the caller removes them after the commit).
//   keepPosts: true keeps the published posts under a placeholder author (owner delete, no email).
function deleteAccount(db, userId, { keepPosts, nowMs = now() }) {
  const user = db.get('SELECT is_private FROM users WHERE id = ?', userId);
  if (!user) return [];
  const files = accountFiles(db, userId, { keepPosts });
  db.tx(() => {
    if (keepPosts) {
      const placeholder = tombstoneId(db, !!user.is_private, nowMs);
      db.run('UPDATE posts SET user_id = ? WHERE user_id = ?', placeholder, userId);
    }
    db.run('DELETE FROM users WHERE id = ?', userId);
  });
  return files;
}

// Inactivity check. dryRun (default) only counts what would happen: no email, no deletion.
// sendWarning({ to, days }) must resolve when the email was accepted; a failure means the account is not deleted.
// onDelete(userId, files) runs after each committed deletion (close sockets, remove files).
async function runInactivitySweep(db, opts = {}) {
  const nowMs = opts.nowMs !== undefined ? opts.nowMs : now();
  const inactiveDays = opts.inactiveDays || INACTIVE_DAYS;
  const warnDaysBefore = opts.warnDaysBefore !== undefined ? opts.warnDaysBefore : WARN_DAYS_BEFORE;
  const dryRun = opts.dryRun !== false;
  const log = opts.log || (() => {});
  const warnCut = nowMs - (inactiveDays - warnDaysBefore) * DAY_MS;
  const deleteCut = nowMs - inactiveDays * DAY_MS;
  const report = { checked: 0, warned: 0, warnFailed: 0, deleted: 0, wouldWarn: 0, wouldDelete: 0 };

  const rows = db.all(
    'SELECT id, email, last_active, warned_at FROM users WHERE is_bot = 0 AND deleted_at IS NULL AND last_active IS NOT NULL AND last_active <= ? ORDER BY id',
    warnCut
  );
  for (const r of rows) {
    report.checked++;
    if (!r.email) {
      // No email: deleted once the inactive period is over. No warning is sent for these accounts.
      if (r.last_active > deleteCut) continue;
      if (dryRun) { report.wouldDelete++; continue; }
      const files = deleteAccount(db, r.id, { keepPosts: false, nowMs });
      report.deleted++;
      if (opts.onDelete) opts.onDelete(r.id, files);
      continue;
    }
    if (r.warned_at === null || r.warned_at === undefined) {
      if (dryRun) { report.wouldWarn++; continue; }
      try {
        await (opts.sendWarning || (async () => { throw new Error('no_sender'); }))({ to: r.email, days: warnDaysBefore });
      } catch (e) {
        // Not deleted; the next run tries again.
        report.warnFailed++;
        log('inactivity warning not sent', e && e.code ? e.code : 'failed');
        continue;
      }
      // Only mark it when the member is still inactive (they may have opened the app while the email was sent).
      db.run('UPDATE users SET warned_at = ? WHERE id = ? AND last_active <= ?', nowMs, r.id, warnCut);
      report.warned++;
      continue;
    }
    // Email account: deleted only after the warning was sent and the inactive period is over.
    if (r.last_active > deleteCut) continue;
    if (dryRun) { report.wouldDelete++; continue; }
    const files = deleteAccount(db, r.id, { keepPosts: false, nowMs });
    report.deleted++;
    if (opts.onDelete) opts.onDelete(r.id, files);
  }
  return report;
}

module.exports = {
  DAY_MS, INACTIVE_DAYS, WARN_DAYS_BEFORE, TOMBSTONE_PUBLIC, TOMBSTONE_PRIVATE,
  now, setClock, touchActivity, backfillActivity, deleteAccount, runInactivitySweep,
};
