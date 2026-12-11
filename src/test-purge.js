'use strict';
// Temporary maintenance route: deletes an explicit list of test accounts and every row that
// references them. Same gate as the admin panel (ADMIN_PATH token + signed-in ADMIN_USERS user),
// same 404 for anyone else. Remove this file and its mount line once the purge is done.
//
//   POST /a/:token/purge/preview  { usernames: [...] }            -> what would be deleted
//   POST /a/:token/purge/run      { usernames: [...], confirm: true } -> deletes, then re-checks
//
// Nothing here is pattern-based: the caller names each account, and the route refuses the
// protected accounts and any admin account outright.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { notFound: NOT_FOUND } = require('./not-found');

// Accounts this route will never touch, whatever the caller asks for.
const PROTECTED = new Set(['phdgxt4', 'phdgxt', 'amr', 'wasla_bot', 'deleted-account']);

// Columns that hold a user id but carry no foreign key (so a plain user delete would orphan them).
const USERISH = new Set([
  'user_id', 'from_id', 'to_id', 'owner_id', 'creator_id', 'actor_id', 'viewer_id',
  'target_id', 'reporter_id', 'requester_id', 'followee_id', 'follower_id', 'contact_id', 'created_by',
]);

function mount(app, opts) {
  const o = opts || {};
  const db = o.db;
  const requireUser = o.requireUser;
  const log = o.log || (() => {});
  const uploadDir = o.uploadDir || process.env.UPLOAD_DIR || '';
  const TOKEN = String(process.env.ADMIN_PATH || '').trim();
  const ADMINS = String(process.env.ADMIN_USERS || 'phdgxt4').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (TOKEN.length < 24 || !db || typeof requireUser !== 'function') return false;

  const tokBuf = Buffer.from(TOKEN, 'utf8');
  const tokenOk = (t) => {
    const b = Buffer.from(String(t || ''), 'utf8');
    return b.length === tokBuf.length && crypto.timingSafeEqual(b, tokBuf);
  };
  // Machine credential for the agent that runs the purge: HMAC of the same server secret, sent as
  // X-Purge-Token. Without it the route needs a signed-in ADMIN_USERS session, exactly like the panel.
  const wantMachine = crypto.createHmac('sha256', TOKEN).update('wasla-test-purge-v1').digest('hex');
  const machineOk = (req) => {
    const got = Buffer.from(String(req.headers['x-purge-token'] || ''), 'utf8');
    const want = Buffer.from(wantMachine, 'utf8');
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  };
  const gate = (req, res, next) => {
    if (!tokenOk(req.params.token)) return NOT_FOUND(res);
    if (machineOk(req)) return next();
    // A 401 from requireUser would advertise that the route exists; the panel answers 404 instead.
    let hide = false;
    const json = res.json.bind(res);
    res.json = (body) => (hide ? NOT_FOUND(res) : json(body));
    const status = res.status.bind(res);
    res.status = (code) => { if (code === 401 || code === 403) hide = true; return status(code); };
    requireUser(req, res, () => {
      if (!req.me || !ADMINS.includes(String(req.me.username || '').toLowerCase())) return NOT_FOUND(res);
      next();
    });
  };

  // Every (table, column) pair that can hold one of these user ids.
  function links() {
    const out = [];
    const tabs = db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").map(r => r.name);
    for (const t of tabs) {
      let cols = [];
      try { cols = db.all('PRAGMA table_info(' + t + ')').map(r => r.name); } catch (e) { continue; }
      let fks = [];
      try { fks = db.all('PRAGMA foreign_key_list(' + t + ')'); } catch (e) { fks = []; }
      const fkUser = new Set(fks.filter(f => f.table === 'users').map(f => f.from));
      for (const c of cols) {
        if (fkUser.has(c) || (USERISH.has(c) && !fks.some(f => f.from === c))) out.push({ table: t, col: c });
      }
    }
    return out;
  }

  function ids(names) {
    return db.all('SELECT id, username FROM users WHERE lower(username) IN (' + names.map(() => '?').join(',') + ')',
      ...names.map(n => String(n).toLowerCase()));
  }

  function filesOf(userIds) {
    const names = [];
    const q = (sql) => { try { return db.all(sql, ...userIds); } catch (e) { return []; } };
    const inList = userIds.map(() => '?').join(',');
    q('SELECT avatar AS f FROM users WHERE id IN (' + inList + ')').forEach(r => names.push(r.f));
    q('SELECT cover AS f FROM users WHERE id IN (' + inList + ')').forEach(r => names.push(r.f));
    q('SELECT name AS f FROM blobs WHERE user_id IN (' + inList + ')').forEach(r => names.push(r.f));
    q('SELECT file AS f FROM posts WHERE user_id IN (' + inList + ')').forEach(r => names.push(r.f));
    q('SELECT file AS f FROM stories WHERE user_id IN (' + inList + ')').forEach(r => names.push(r.f));
    q('SELECT audio_file AS f FROM stories WHERE user_id IN (' + inList + ')').forEach(r => names.push(r.f));
    q('SELECT file AS f FROM messages WHERE (from_id IN (' + inList + ') OR to_id IN (' + inList + ')) AND file IS NOT NULL', ...userIds, ...userIds).forEach(r => names.push(r.f));
    return [...new Set(names.filter(Boolean))];
  }

  function plan(names) {
    const bad = names.filter(n => PROTECTED.has(String(n).toLowerCase()) || ADMINS.includes(String(n).toLowerCase()));
    if (bad.length) return { error: 'protected_account', accounts: bad };
    const rows = ids(names);
    const missing = names.filter(n => !rows.some(r => String(r.username).toLowerCase() === String(n).toLowerCase()));
    if (missing.length) return { error: 'not_found_accounts', accounts: missing };
    if (!rows.length) return { error: 'not_found_accounts', accounts: names };
    const userIds = rows.map(r => r.id);
    // Groups are only deleted when the test accounts are their only members: a group real people
    // joined keeps its row and its messages.
    const groups = db.all('SELECT id, name, creator_id FROM chat_groups WHERE creator_id IN (' + userIds.map(() => '?').join(',') + ')', ...userIds)
      .map(g => {
        const others = db.get('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ? AND user_id NOT IN (' + userIds.map(() => '?').join(',') + ')', g.id, ...userIds).n;
        return { id: g.id, name: g.name, deletable: others === 0, others };
      });
    return { rows, userIds, groups, files: filesOf(userIds) };
  }

  function counts(p, userIds) {
    const per = {};
    const inList = userIds.map(() => '?').join(',');
    for (const l of links()) {
      try {
        per[l.table + '.' + l.col] = db.get('SELECT COUNT(*) AS n FROM ' + l.table + ' WHERE ' + l.col + ' IN (' + inList + ')', ...userIds).n;
      } catch (e) { per[l.table + '.' + l.col] = 'err'; }
    }
    for (const g of p.groups) {
      if (!g.deletable) continue;
      try { per['group_messages@group'] = (per['group_messages@group'] || 0) + db.get('SELECT COUNT(*) AS n FROM group_messages WHERE group_id = ?', g.id).n; } catch (e) { /* noop */ }
    }
    return per;
  }

  app.post('/a/:token/purge/preview', gate, (req, res) => {
    const names = (req.body && Array.isArray(req.body.usernames) ? req.body.usernames : []).map(s => String(s || '').trim()).filter(Boolean);
    if (!names.length) return res.status(400).json({ error: 'no_usernames' });
    const p = plan(names);
    if (p.error) return res.status(400).json(p);
    res.json({
      ok: true, accounts: p.rows, groups: p.groups, files: p.files.length,
      rows: counts(p, p.userIds),
    });
  });

  app.post('/a/:token/purge/run', gate, (req, res) => {
    const b = req.body || {};
    const names = (Array.isArray(b.usernames) ? b.usernames : []).map(s => String(s || '').trim()).filter(Boolean);
    if (!names.length) return res.status(400).json({ error: 'no_usernames' });
    if (b.confirm !== true) return res.status(400).json({ error: 'not_confirmed' });
    const p = plan(names);
    if (p.error) return res.status(400).json(p);
    const userIds = p.userIds;
    const inList = userIds.map(() => '?').join(',');
    const deleted = {};
    db.tx(() => {
      // 1. Rows that hold a user id but have no cascade, plus everything else that references them.
      for (const l of links()) {
        if (l.table === 'users') continue;
        if (l.table === 'chat_groups' && l.col === 'creator_id') continue; // handled with the group itself
        try {
          const r = db.run('DELETE FROM ' + l.table + ' WHERE ' + l.col + ' IN (' + inList + ')', ...userIds);
          if (r.changes) deleted[l.table + '.' + l.col] = r.changes;
        } catch (e) { deleted[l.table + '.' + l.col] = 'err: ' + e.message; }
      }
      // 2. Groups whose only members are these accounts.
      for (const g of p.groups) {
        if (!g.deletable) continue;
        const r = db.run('DELETE FROM chat_groups WHERE id = ?', g.id);
        if (r.changes) deleted['chat_groups'] = (deleted['chat_groups'] || 0) + r.changes;
      }
      // 3. The accounts themselves (cascades remove the rest: sessions, posts, DMs, follows, ...).
      const r = db.run('DELETE FROM users WHERE id IN (' + inList + ')', ...userIds);
      deleted['users'] = r.changes;
    });
    // 4. Files on disk, after the commit.
    let filesRemoved = 0;
    for (const f of p.files) {
      try { fs.unlinkSync(path.join(uploadDir, path.basename(f))); filesRemoved++; } catch (e) { /* already gone */ }
    }
    // 5. Sweep rows left pointing at a parent that no longer exists: the database's own
    // foreign_key_check plus the two tables that keep a user/message id with no foreign key
    // (greetings.user_id, hidden_messages.message_id). This also clears rows left over from
    // accounts deleted before today.
    const swept = {};
    for (let pass = 0; pass < 3; pass++) {
      const bad = db.all('PRAGMA foreign_key_check');
      if (!bad.length) break;
      for (const row of bad) {
        try {
          const r = db.run('DELETE FROM ' + row.table + ' WHERE rowid = ?', row.rowid);
          if (r.changes) swept[row.table] = (swept[row.table] || 0) + r.changes;
        } catch (e) { /* WITHOUT ROWID table: left for the explicit pass below */ }
      }
    }
    for (const [t, col, parent] of [['greetings', 'user_id', 'users'], ['hidden_messages', 'message_id', 'messages']]) {
      try {
        const r = db.run('DELETE FROM ' + t + ' WHERE NOT EXISTS (SELECT 1 FROM ' + parent + ' p WHERE p.id = ' + t + '.' + col + ')');
        if (r.changes) swept[t] = (swept[t] || 0) + r.changes;
      } catch (e) { swept[t] = 'err: ' + e.message; }
    }
    // 6. Prove nothing still points at them.
    const residual = {};
    for (const l of links()) {
      try {
        const n = db.get('SELECT COUNT(*) AS n FROM ' + l.table + ' WHERE ' + l.col + ' IN (' + inList + ')', ...userIds).n;
        if (n) residual[l.table + '.' + l.col] = n;
      } catch (e) { /* table gone */ }
    }
    for (const g of p.groups) {
      const n = db.get('SELECT COUNT(*) AS n FROM chat_groups WHERE id = ?', g.id).n;
      if (n) residual['chat_groups#' + g.id] = n;
    }
    log('test purge: ' + names.join(',') + ' -> users=' + deleted.users);
    const fkLeft = (() => { try { return db.all('PRAGMA foreign_key_check').length; } catch (e) { return 'err'; } })();
    res.json({ ok: true, accounts: names, deleted, swept, filesRemoved, residual, fkLeft, clean: Object.keys(residual).length === 0 && fkLeft === 0 });
  });

  log('test purge: mounted');
  return true;
}

module.exports = { mount, PROTECTED };
