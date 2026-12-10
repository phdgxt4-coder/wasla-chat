'use strict';
// Encrypted groups. The server never sees a group key or a message text.
// Design: the client makes one random AES-GCM group key per "epoch". It wraps that key for every member with the
// same ECDH seal used for private chats and uploads one wrapped copy per member. When someone leaves or is removed,
// any remaining member starts a new epoch with fresh wrapped keys for the people still in. Old messages keep their
// epoch, so history stays readable for current members. Joining by link makes a "pending" member, and an existing
// member's device wraps the key for them (the server cannot).
// Only text messages in groups for now (no voice or photos).
const crypto = require('crypto');
const { cleanUsername, cleanCipher } = require('./validate');
const { tokenHash } = require('./auth');

const MAX_MEMBERS = 50;
const MAX_NAME = 40;
const PAGE = 50;
const REACTIONS = ['\u{1F44D}', '\u2764\uFE0F', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F64F}'];

const SCHEMA = `
    CREATE TABLE IF NOT EXISTS chat_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      creator_id INTEGER,
      key_epoch INTEGER NOT NULL DEFAULT 1,
      needs_rotation INTEGER NOT NULL DEFAULT 0,
      invite_hash TEXT,
      created_at INTEGER NOT NULL,
      mod_add_members INTEGER NOT NULL DEFAULT 1,
      mod_pin_messages INTEGER NOT NULL DEFAULT 1,
      mod_delete_messages INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS group_members (
      group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      pending INTEGER NOT NULL DEFAULT 0,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (group_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS group_members_user ON group_members(user_id);
    -- Anyone leaving, removed or deleted (also by account deletion) means the next message needs a new key epoch.
    CREATE TRIGGER IF NOT EXISTS group_members_left AFTER DELETE ON group_members WHEN OLD.pending = 0
    BEGIN UPDATE chat_groups SET needs_rotation = 1 WHERE id = OLD.group_id; END;
    CREATE TABLE IF NOT EXISTS group_keys (
      group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
      epoch INTEGER NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      wrapped TEXT NOT NULL,
      PRIMARY KEY (group_id, epoch, user_id)
    );
    CREATE TABLE IF NOT EXISTS group_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
      from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      epoch INTEGER NOT NULL,
      cid TEXT,
      ts INTEGER NOT NULL,
      deleted_at INTEGER,
      kind TEXT NOT NULL DEFAULT 'text',
      file TEXT,
      enc INTEGER NOT NULL DEFAULT 0,
      UNIQUE (from_id, cid)
    );
    CREATE INDEX IF NOT EXISTS group_messages_group ON group_messages(group_id, id);
    -- "Delete for me": a message hidden from one member's view only (kind p = private chat, g = group).
    CREATE TABLE IF NOT EXISTS hidden_messages (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      message_id INTEGER NOT NULL,
      PRIMARY KEY (user_id, kind, message_id)
    );
    CREATE TABLE IF NOT EXISTS group_reactions (
      message_id INTEGER NOT NULL REFERENCES group_messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (message_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS group_reads (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
      last_message_id INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, group_id)
    );
`;

function mount(app, deps) {
  const { db, requireUser, sendTo, isContact, isBlockedEither, removeBlob, fileInUse, makeLimiter, notifyGroup } = deps;
  // حد للرسايل في الجروبات (راوت HTTP، مش السوكيت): 60 رسالة في الدقيقة للحساب.
  const groupMsgByUser = typeof makeLimiter === 'function' ? makeLimiter({ limit: 60, windowMs: 60 * 1000 }) : null;

  const GNAME = /^[a-z][a-z0-9_]{4,31}$/;
  const cleanGroupName = v => (typeof v === 'string' ? v.trim().replace(/^@/, '').toLowerCase() : '');
  const countOf = gId => db.get('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ? AND pending = 0', gId).n;
  // عمود إضافي: الرسالة دي اتحوّلت من مكان تاني (علامة «محوّلة» بس، من غير ما نعرف منين).
  if (!db.all('PRAGMA table_info(group_messages)').some(c => c.name === 'forwarded')) db.run('ALTER TABLE group_messages ADD COLUMN forwarded INTEGER NOT NULL DEFAULT 0');
  const card = g => ({ name: g.name, username: g.username || null, description: g.description || '', members: countOf(g.id), public: !!g.is_public });

  const cleanName = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '');
  const gid = v => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
  const member = (groupId, userId) => db.get('SELECT role, pending FROM group_members WHERE group_id = ? AND user_id = ?', groupId, userId);
  // من أول إمتى العضو ده يقرا رسايل الجروب. «ماتظهرش» = من وقت انضمامه، إلا لو الأدمن بعت له السجل (history_from = 0).
  // الحماية دي على السيرفر: الفلتر بيتطبق على كل مسار بيرجّع رسايل أو ملفات الجروب.
  function historyFrom(groupId, userId) {
    const g = db.get('SELECT history_perm FROM chat_groups WHERE id = ?', groupId);
    if (!g || (g.history_perm || 'all') !== 'none') return 0;
    const m = db.get('SELECT joined_at, history_from FROM group_members WHERE group_id = ? AND user_id = ?', groupId, userId);
    if (!m) return Number.MAX_SAFE_INTEGER;
    return m.history_from === null || m.history_from === undefined ? Number(m.joined_at) || 0 : Number(m.history_from) || 0;
  }
  // أقدم epoch مسموح يتسلّم للعضو: في «ماتظهرش» من epoch انضمامه، إلا لو السجل اتبعت له.
  function minEpochFor(groupId, userId) {
    const g = db.get('SELECT history_perm FROM chat_groups WHERE id = ?', groupId);
    if (!g || (g.history_perm || 'all') !== 'none') return 1;
    const m = db.get('SELECT history_from, join_epoch FROM group_members WHERE group_id = ? AND user_id = ?', groupId, userId);
    if (!m || m.history_from === 0) return 1;
    return Number(m.join_epoch) || 1;
  }
  const activeMember = (groupId, userId) => { const m = member(groupId, userId); return m && !m.pending ? m : null; };
  // Three levels: admin (the group owner, one only) > mod (مشرف) > member.
  const isAdmin = m => !!m && !m.pending && m.role === 'admin';
  const modPermissionColumn = Object.freeze({ addMembers: 'mod_add_members', pinMessages: 'mod_pin_messages', deleteMessages: 'mod_delete_messages' });
  const canModerate = (m, groupId, permission) => {
    if (!m || m.pending) return false;
    if (m.role === 'admin') return true;
    if (m.role !== 'mod' || !modPermissionColumn[permission]) return false;
    const row = db.get(`SELECT ${modPermissionColumn[permission]} AS allowed FROM chat_groups WHERE id = ?`, groupId);
    return !!(row && row.allowed);
  };
  const activeIds = groupId => db.all('SELECT user_id FROM group_members WHERE group_id = ? AND pending = 0', groupId).map(r => r.user_id);
  const userByName = name => db.get('SELECT id, username, name, pub_key FROM users WHERE username = ? AND is_bot = 0', cleanUsername(name));
  const wsAll = (groupId, payload, exceptId) => { for (const id of activeIds(groupId)) if (id !== exceptId) sendTo(id, payload); };
  const wsAdmins = (groupId, payload) => {
    for (const r of db.all("SELECT user_id FROM group_members WHERE group_id = ? AND pending = 0 AND role = 'admin'", groupId)) sendTo(r.user_id, payload);
  };

  function unread(userId, groupId) {
    const c = db.get('SELECT last_message_id FROM group_reads WHERE user_id = ? AND group_id = ?', userId, groupId);
    return db.get('SELECT COUNT(*) AS n FROM group_messages WHERE group_id = ? AND from_id != ? AND id > ? AND deleted_at IS NULL', groupId, userId, c ? c.last_message_id : 0).n;
  }

  const msgView = r => ({
    id: r.id, groupId: r.group_id, from: r.from_u, fromName: r.from_n || r.from_u, fromAvatar: r.from_av || null,
    text: r.deleted_at ? '' : r.text, epoch: r.epoch,
    ts: r.ts, cid: r.cid, deleted: !!r.deleted_at,
    kind: r.deleted_at ? 'text' : (r.kind || 'text'),
    // الميديا مشفرة على الجهاز، والرابط هنا بس بيجيب البايتات المشفرة لأعضاء الجروب.
    media: !r.deleted_at && r.file ? '/api/voice/' + r.file : null,
    enc: !!r.enc,
    forwarded: !!r.forwarded,
  });
  function reactionsFor(ids, viewerId) {
    const out = new Map(ids.map(i => [i, []]));
    if (!ids.length) return out;
    const rows = db.all(`SELECT message_id, emoji, user_id FROM group_reactions WHERE message_id IN (${ids.map(() => '?').join(',')})`, ...ids);
    const agg = new Map();
    for (const r of rows) {
      if (!agg.has(r.message_id)) agg.set(r.message_id, new Map());
      const m = agg.get(r.message_id);
      const e = m.get(r.emoji) || { emoji: r.emoji, count: 0, mine: false };
      e.count++; if (r.user_id === viewerId) e.mine = true;
      m.set(r.emoji, e);
    }
    for (const [i, m] of agg) out.set(i, [...m.values()]);
    return out;
  }
  const MSG_SQL = 'SELECT m.id, m.group_id, m.text, m.epoch, m.cid, m.ts, m.deleted_at, m.kind, m.file, m.enc, m.forwarded, u.username AS from_u, u.name AS from_n, u.avatar AS from_av FROM group_messages m JOIN users u ON u.id = m.from_id';

  // Wrapped keys must come only for users in the allowed set, one per user, all valid ciphertext strings.
  function checkWraps(wraps, allowedIds) {
    if (!wraps || typeof wraps !== 'object' || Array.isArray(wraps)) return null;
    const out = new Map();
    for (const [name, w] of Object.entries(wraps)) {
      const u = userByName(name);
      const clean = cleanCipher(w);
      if (!u || !clean || !allowedIds.has(u.id)) return null;
      out.set(u.id, clean);
    }
    for (const id of allowedIds) if (!out.has(id)) return null;
    return out;
  }

  // Create a group. The creator is the first admin. Members must be the creator's contacts.
  app.post('/api/groups', requireUser, (req, res) => {
    const name = cleanName(req.body && req.body.name);
    if (!name) return res.status(400).json({ error: 'bad_name' });
    const names = Array.isArray(req.body.members) ? [...new Set(req.body.members.map(cleanUsername))] : [];
    if (names.length < 1 || names.length + 1 > MAX_MEMBERS) return res.status(400).json({ error: 'bad_members' });
    const others = [];
    for (const n of names) {
      const u = userByName(n);
      if (!u || u.id === req.me.id || !u.pub_key || !isContact(req.me.id, u.id) || isBlockedEither(req.me.id, u.id)) return res.status(400).json({ error: 'bad_members' });
      others.push(u);
    }
    const ids = new Set([req.me.id, ...others.map(u => u.id)]);
    const wraps = checkWraps(req.body.keys, ids);
    if (!wraps) return res.status(400).json({ error: 'bad_keys' });
    const now = Date.now();
    const id = db.tx(() => {
      const g = Number(db.run('INSERT INTO chat_groups (name, creator_id, key_epoch, created_at) VALUES (?, ?, 1, ?)', name, req.me.id, now).lastInsertRowid);
      db.run("INSERT INTO group_members (group_id, user_id, role, pending, joined_at) VALUES (?, ?, 'admin', 0, ?)", g, req.me.id, now);
      for (const u of others) db.run("INSERT INTO group_members (group_id, user_id, role, pending, joined_at) VALUES (?, ?, 'member', 0, ?)", g, u.id, now);
      for (const [uid, w] of wraps) db.run('INSERT INTO group_keys (group_id, epoch, user_id, wrapped) VALUES (?, 1, ?, ?)', g, uid, w);
      return g;
    });
    for (const u of others) sendTo(u.id, { type: 'group_event', groupId: id, event: 'added' });
    res.json({ id });
  });

  // Preview before joining: the name, description and member count only. Never messages or member names.
  app.get('/api/groups/preview', requireUser, (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token.trim().slice(0, 100) : '';
    const uname = cleanGroupName(req.query.username);
    let g = null;
    if (token) g = db.get('SELECT * FROM chat_groups WHERE invite_hash = ?', tokenHash(token));
    else if (uname) g = db.get('SELECT * FROM chat_groups WHERE username = ? COLLATE NOCASE AND is_public = 1', uname);
    if (!g) return res.status(404).json({ error: 'bad_link' });
    const mine = member(g.id, req.me.id);
    res.json({ ...card(g), state: mine ? (mine.pending ? 'pending' : 'member') : 'none' });
  });
  // Search public groups by @username or name.
  app.get('/api/groups/search', requireUser, (req, res) => {
    const q = cleanGroupName(req.query.q).replace(/[\\%_]/g, c => '\\' + c);
    if (q.replace(/\\/g, '').length < 2) return res.json({ groups: [] });
    const rows = db.all("SELECT * FROM chat_groups WHERE is_public = 1 AND username IS NOT NULL AND (username LIKE ? ESCAPE '\\' OR lower(name) LIKE ? ESCAPE '\\') ORDER BY username LIMIT 20", q + '%', '%' + q + '%');
    res.json({ groups: rows.map(card) });
  });

  app.get('/api/groups', requireUser, (req, res) => {
    const rows = db.all(
      `SELECT g.id, g.name, g.avatar, g.key_epoch, g.needs_rotation, gm.role, gm.pending FROM chat_groups g
       JOIN group_members gm ON gm.group_id = g.id WHERE gm.user_id = ? ORDER BY g.id DESC`, req.me.id);
    res.json({
      groups: rows.map(g => {
        const last = g.pending ? null : db.get(`${MSG_SQL} WHERE m.group_id = ? AND m.ts >= ? AND NOT EXISTS (SELECT 1 FROM hidden_messages h WHERE h.user_id = ? AND h.kind = 'g' AND h.message_id = m.id) ORDER BY m.id DESC LIMIT 1`, g.id, historyFrom(g.id, req.me.id), req.me.id);
        return {
          id: g.id, name: g.name, avatar: g.avatar || null, role: g.role, pending: !!g.pending, epoch: g.key_epoch, needsRotation: !!g.needs_rotation,
          unread: g.pending ? 0 : unread(req.me.id, g.id), last: last ? msgView(last) : null,
          members: db.get('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ? AND pending = 0', g.id).n,
        };
      }),
    });
  });

  // Group details: members, and this member's wrapped copy of every epoch key.
  app.get('/api/groups/:id', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? member(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    const g = db.get('SELECT id, name, username, description, is_public, is_secret, key_epoch, needs_rotation, invite_perm, history_perm, avatar, ttl, created_at, pinned_id, wallpaper, wallpaper_crop, mod_add_members, mod_pin_messages, mod_delete_messages FROM chat_groups WHERE id = ?', id);
    const myMute = db.get('SELECT muted FROM group_members WHERE group_id = ? AND user_id = ?', id, req.me.id);
    const members = db.all(
      `SELECT u.username, u.name, gm.role, gm.pending, u.pub_key, gm.history_from FROM group_members gm JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ? ORDER BY gm.role, u.username`, id)
      .filter(m => !m.pending || me.role === 'admin')
      // الأدمن بس بيعرف مين لسه مستلمش السجل (عشان يظهر له زرار «ابعت السجل»). الباقي مابيتبعتلهمش الحقل.
      .map(({ history_from, ...m }) => (me.role === 'admin' && !m.pending && history_from !== 0 ? { ...m, noHistory: true } : m));
    const keys = me.pending ? [] : db.all('SELECT epoch, wrapped FROM group_keys WHERE group_id = ? AND user_id = ? ORDER BY epoch', id, req.me.id);
    // Members with no wrapped copy of the current epoch key: a member who has the key hands it to them.
    // Every epoch that still exists in the room and a member has no wrapped copy of: the current one, and
    // the older ones they may have joined after. One list, so a member who can hand keys over fills the gaps.
    const liveEpochs = db.all('SELECT DISTINCT epoch FROM group_keys WHERE group_id = ?', id).map(r => r.epoch);
    const holders = db.all('SELECT user_id, epoch FROM group_keys WHERE group_id = ?', id);
    const hasEpoch = new Set(holders.map(r => Number(r.user_id) + ':' + Number(r.epoch)));
    const membersAll = me.pending ? [] : db.all(
      `SELECT u.id AS id, u.username AS username FROM group_members m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? AND m.pending = 0 AND u.pub_key IS NOT NULL`, id);
    const missing = membersAll
      .filter(m => liveEpochs.some(e => !hasEpoch.has(Number(m.id) + ':' + Number(e))))
      .map(m => m.username);
    // Someone opened the group without the current key while others hold it: ask a holder to hand it over,
    // instead of leaving them staring at "not readable on this device" until a holder happens to reopen.
    if (!me.pending && !keys.some(k => k.epoch === g.key_epoch) && db.get('SELECT COUNT(*) AS n FROM group_keys WHERE group_id = ? AND epoch = ?', id, g.key_epoch).n) {
      wsAll(id, { type: 'group_event', groupId: id, event: 'need_keys' }, req.me.id);
    }
    res.json({
      id: g.id, name: g.name, username: g.username || null, description: g.description || '', public: !!g.is_public, invitePerm: g.invite_perm || 'admins', historyPerm: g.history_perm || 'all', avatar: g.avatar || null, ttl: g.ttl || 0, createdAt: g.created_at, muted: !!(myMute && myMute.muted), pinnedId: g.pinned_id || null, wallpaper: g.wallpaper || null, wallpaperCrop: g.wallpaper_crop || null, secret: !!g.is_secret, epoch: g.key_epoch, needsRotation: !!g.needs_rotation, role: me.role, pending: !!me.pending, modPermissions: { addMembers: !!g.mod_add_members, pinMessages: !!g.mod_pin_messages, deleteMessages: !!g.mod_delete_messages }, keys, missing,
      members: me.pending ? [] : members.map(m => ({ username: m.username, name: m.name, role: m.role, pending: !!m.pending, publicKey: m.pub_key ? JSON.parse(m.pub_key) : null })),
    });
  });

  app.get('/api/groups/:id/messages', requireUser, (req, res) => {
    const id = gid(req.params.id);
    if (!id || !activeMember(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
    const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || PAGE));
    const rows = db.all(`${MSG_SQL} WHERE m.group_id = ? AND m.id < ? AND m.ts >= ? ORDER BY m.id DESC LIMIT ?`, id, before, historyFrom(id, req.me.id), limit);
    const hidden = new Set(db.all("SELECT message_id FROM hidden_messages WHERE user_id = ? AND kind = 'g'", req.me.id).map(r => r.message_id));
    const list = rows.reverse().filter(r => !hidden.has(r.id));
    const rx = reactionsFor(list.map(r => r.id), req.me.id);
    res.json({ messages: list.map(r => ({ ...msgView(r), reactions: r.deleted_at ? [] : rx.get(r.id) })) });
  });

  app.post('/api/groups/:id/messages', requireUser, (req, res) => {
    const id = gid(req.params.id);
    if (!id || !activeMember(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
    const g = db.get('SELECT key_epoch, needs_rotation FROM chat_groups WHERE id = ?', id);
    if (g.needs_rotation) return res.status(409).json({ error: 'needs_rotation' });
    const gkey = 'gmsg:' + req.me.id;
    if (groupMsgByUser && groupMsgByUser.blocked(gkey)) return res.status(429).json({ error: 'too_many' });
    const text = cleanCipher(req.body && req.body.text);
    const epoch = Number(req.body && req.body.epoch);
    const cid = typeof (req.body && req.body.cid) === 'string' && req.body.cid.length <= 64 ? req.body.cid : null;
    // صورة أو فويس في الجروب: البايتات مشفرة وموجودة في blobs، والرسالة بتشاور عليها.
    const kind = ['photo', 'voice', 'reel', 'video'].includes(req.body && req.body.kind) ? req.body.kind : 'text';
    // ريل في الجروب: مش بنرفع حاجة، الرسالة بتشاور على بوست الفيديو اللي موجود أصلاً.
    const file = (kind === 'text' || kind === 'reel') ? null : String((req.body && req.body.file) || '');
    if (!text) return res.status(400).json({ error: 'bad_text' });
    if (kind === 'photo' || kind === 'voice' || kind === 'video') {
      if (!/^[a-f0-9]{32}\.bin$/.test(file)) return res.status(400).json({ error: 'bad_file' });
      if (!db.get('SELECT name FROM blobs WHERE name = ? AND user_id = ? AND attached = 0', file, req.me.id)) return res.status(400).json({ error: 'bad_file' });
    }
    if (epoch !== g.key_epoch) return res.status(409).json({ error: 'stale_epoch', epoch: g.key_epoch });
    if (cid) {
      const dup = db.get(`${MSG_SQL} WHERE m.from_id = ? AND m.cid = ?`, req.me.id, cid);
      if (dup) return res.json({ message: msgView(dup), dup: true });
    }
    const fwd = req.body && req.body.forwarded ? 1 : 0;
    const r = db.tx(() => {
      const ins = db.run('INSERT INTO group_messages (group_id, from_id, text, epoch, cid, ts, kind, file, enc, forwarded) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', id, req.me.id, text, epoch, cid, Date.now(), kind, file, kind === 'text' ? 0 : 1, fwd);
      // الملف بيتربط برسالة واحدة بس، فمحدش يقدر يعيد استعماله في رسالة تانية.
      if (file) db.run('UPDATE blobs SET attached = 1 WHERE name = ?', file);
      return ins;
    });
    if (groupMsgByUser) groupMsgByUser.hit(gkey);
    const row = db.get(`${MSG_SQL} WHERE m.id = ?`, Number(r.lastInsertRowid));
    wsAll(id, { type: 'group_message', msg: msgView(row) }, req.me.id);
    // إشعار للأعضاء اللي مش متصلين بالسوكيت (تطبيق مقفول). مابيوقفش الرسالة لو فشل.
    if (notifyGroup) { try { notifyGroup(id, { msgId: row.id, from: { id: req.me.id, username: req.me.username, name: req.me.name } }); } catch (e) { /* push never blocks a message */ } }
    res.json({ message: msgView(row) });
  });

  // Delete your own message (a tombstone stays so the chat keeps its order).
  app.delete('/api/groups/:id/messages/:mid', requireUser, (req, res) => {
    const id = gid(req.params.id), mid = gid(req.params.mid);
    if (!id || !mid || !activeMember(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
    const m = db.get('SELECT id, from_id, file FROM group_messages WHERE id = ? AND group_id = ?', mid, id);
    if (!m) return res.status(404).json({ error: 'not_found' });
    const me = activeMember(id, req.me.id);
    // Delete for everyone: your own message, or another member's message when the role permits it.
    if (m.from_id !== req.me.id && !canModerate(me, id, 'deleteMessages')) return res.status(403).json({ error: 'forbidden' });
    db.run("UPDATE group_messages SET deleted_at = ?, text = 'AA==', file = NULL WHERE id = ?", Date.now(), mid);
    db.run('DELETE FROM group_reactions WHERE message_id = ?', mid);
    if (m.file && removeBlob && fileInUse && !fileInUse(m.file)) removeBlob(m.file);
    wsAll(id, { type: 'group_message_deleted', groupId: id, id: mid }, req.me.id);
    res.json({ ok: true });
  });

  // Delete for me: hide one message from my own view only.
  app.post('/api/groups/:id/messages/:mid/hide', requireUser, (req, res) => {
    const id = gid(req.params.id), mid = gid(req.params.mid);
    if (!id || !mid || !activeMember(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
    if (!db.get('SELECT id FROM group_messages WHERE id = ? AND group_id = ?', mid, id)) return res.status(404).json({ error: 'not_found' });
    db.run("INSERT OR IGNORE INTO hidden_messages (user_id, kind, message_id) VALUES (?, 'g', ?)", req.me.id, mid);
    res.json({ ok: true });
  });

  // One reaction per member per message; the same emoji again removes it.
  app.post('/api/groups/:id/messages/:mid/react', requireUser, (req, res) => {
    const id = gid(req.params.id), mid = gid(req.params.mid);
    if (!id || !mid || !activeMember(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
    const m = db.get('SELECT id, deleted_at FROM group_messages WHERE id = ? AND group_id = ?', mid, id);
    if (!m) return res.status(404).json({ error: 'not_found' });
    if (m.deleted_at) return res.status(409).json({ error: 'deleted' });
    const emoji = req.body && req.body.emoji;
    if (!REACTIONS.includes(emoji)) return res.status(400).json({ error: 'bad_emoji' });
    const mine = db.get('SELECT emoji FROM group_reactions WHERE message_id = ? AND user_id = ?', mid, req.me.id);
    if (mine && mine.emoji === emoji) db.run('DELETE FROM group_reactions WHERE message_id = ? AND user_id = ?', mid, req.me.id);
    else db.run('INSERT OR REPLACE INTO group_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)', mid, req.me.id, emoji, Date.now());
    for (const u of activeIds(id)) sendTo(u, { type: 'group_reaction', groupId: id, id: mid, reactions: reactionsFor([mid], u).get(mid) });
    res.json({ id: mid, reactions: reactionsFor([mid], req.me.id).get(mid) });
  });

  app.post('/api/groups/:id/read', requireUser, (req, res) => {
    const id = gid(req.params.id);
    if (!id || !activeMember(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
    const row = db.get('SELECT MAX(id) AS id FROM group_messages WHERE group_id = ?', id);
    if (row && row.id) {
      db.run(`INSERT INTO group_reads (user_id, group_id, last_message_id) VALUES (?, ?, ?)
        ON CONFLICT(user_id, group_id) DO UPDATE SET last_message_id = MAX(group_reads.last_message_id, excluded.last_message_id)`, req.me.id, id, row.id);
    }
    res.json({ ok: true, unread: unread(req.me.id, id) });
  });

  // Admin adds a contact. The admin's device sends the wrapped copy of every epoch key for the new member
  // (the keys map is epoch -> wrapped string), so the new member can read history from the start.
  app.post('/api/groups/:id/members', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    if (!canModerate(me, id, 'addMembers')) return res.status(403).json({ error: 'forbidden' });
    const u = userByName(req.body && req.body.username);
    if (!u || !u.pub_key || !isContact(req.me.id, u.id) || isBlockedEither(req.me.id, u.id)) return res.status(400).json({ error: 'bad_member' });
    if (member(id, u.id) && !member(id, u.id).pending) return res.status(409).json({ error: 'already_member' });
    if (activeIds(id).length >= MAX_MEMBERS) return res.status(400).json({ error: 'group_full' });
    const err = giveKeys(id, u.id, req.body.keys);
    if (err) return res.status(400).json({ error: err });
    sendTo(u.id, { type: 'group_event', groupId: id, event: 'added' });
    wsAll(id, { type: 'group_event', groupId: id, event: 'members' }, req.me.id);
    res.json({ ok: true });
  });

  // Stores the wrapped keys for a member and activates them. keys: { "<epoch>": "<wrapped>" } for epochs 1..current.
  function giveKeys(groupId, userId, keys, opts) {
    const g = db.get('SELECT key_epoch FROM chat_groups WHERE id = ?', groupId);
    if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return 'bad_keys';
    const clean = [];
    const existing = member(groupId, userId);
    // أول مرة العضو بياخد مفاتيح: epoch انضمامه هو الحالي. بعد كده بيتقرا من الصف.
    const minEpoch = existing && !existing.pending ? minEpochFor(groupId, userId)
      : ((db.get('SELECT history_perm FROM chat_groups WHERE id = ?', groupId) || {}).history_perm === 'none' && !(opts && opts.history) ? g.key_epoch : 1);
    for (let e = 1; e <= g.key_epoch; e++) {
      if (e < minEpoch && !(opts && opts.history)) continue; // «ماتظهرش»: مفاتيح الفترة اللي قبل انضمامه مابتتسلّمش
      // Epochs the member already has a copy of are kept; an earlier epoch is skipped when it was never wrapped (joined later).
      const w = cleanCipher(keys[String(e)]);
      if (w) clean.push([e, w]);
    }
    // Adding a member has to hand over the epoch we write in now. Filling in older epochs for someone who
    // already has the current one is a backfill and needs no current-epoch copy.
    const requireCurrent = !(opts && opts.backfill);
    if (requireCurrent && !clean.some(([e]) => e === g.key_epoch)) return 'bad_keys';
    if (!clean.length) return 'bad_keys';
    db.tx(() => {
      for (const [e, w] of clean) db.run('INSERT OR REPLACE INTO group_keys (group_id, epoch, user_id, wrapped) VALUES (?, ?, ?, ?)', groupId, e, userId, w);
      db.run("INSERT INTO group_members (group_id, user_id, role, pending, joined_at, join_epoch) VALUES (?, ?, 'member', 0, ?, ?) ON CONFLICT(group_id, user_id) DO UPDATE SET pending = 0, join_epoch = COALESCE(group_members.join_epoch, excluded.join_epoch)", groupId, userId, Date.now(), g.key_epoch);
      if (opts && opts.history) db.run('UPDATE group_members SET history_from = 0 WHERE group_id = ? AND user_id = ?', groupId, userId);
    });
    return null;
  }

  // Admin approves a pending link joiner.
  app.post('/api/groups/:id/members/:username/approve', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    if (me.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    const u = userByName(req.params.username);
    const m = u ? member(id, u.id) : null;
    if (!m || !m.pending || !u.pub_key) return res.status(404).json({ error: 'not_found' });
    if (isBlockedEither(req.me.id, u.id)) return res.status(400).json({ error: 'bad_member' });
    if (activeIds(id).length >= MAX_MEMBERS) return res.status(400).json({ error: 'group_full' });
    const err = giveKeys(id, u.id, req.body && req.body.keys);
    if (err) return res.status(400).json({ error: err });
    sendTo(u.id, { type: 'group_event', groupId: id, event: 'added' });
    wsAll(id, { type: 'group_event', groupId: id, event: 'members' }, req.me.id);
    res.json({ ok: true });
  });

  // Reject a pending joiner (admin), remove a member (admin), or leave (yourself).
  // The group then needs a new key epoch before anyone can send again (see /rotate).
  app.delete('/api/groups/:id/members/:username', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? member(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    const u = userByName(req.params.username);
    const target = u ? member(id, u.id) : null;
    if (!target) return res.status(404).json({ error: 'not_found' });
    const self = u.id === req.me.id;
    if (!self && (me.pending || me.role !== 'admin')) return res.status(403).json({ error: 'forbidden' });
    if (!self && target.role === 'admin' && !target.pending) return res.status(403).json({ error: 'cannot_remove_admin' });
    db.tx(() => {
      db.run('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', id, u.id);
      db.run('DELETE FROM group_keys WHERE group_id = ? AND user_id = ?', id, u.id);
      db.run('DELETE FROM group_reads WHERE group_id = ? AND user_id = ?', id, u.id);
      if (!target.pending) db.run('UPDATE chat_groups SET needs_rotation = 1 WHERE id = ?', id);
      // The last admin leaving hands the role to the longest-standing member; an empty group is removed.
      const left = db.all('SELECT user_id, role FROM group_members WHERE group_id = ? AND pending = 0 ORDER BY joined_at, user_id', id);
      if (!left.length) db.run('DELETE FROM chat_groups WHERE id = ? AND is_secret = 0', id);
      else if (!left.some(r => r.role === 'admin')) db.run("UPDATE group_members SET role = 'admin' WHERE group_id = ? AND user_id = ?", id, left[0].user_id);
    });
    if (!self) sendTo(u.id, { type: 'group_event', groupId: id, event: 'removed' });
    wsAll(id, { type: 'group_event', groupId: id, event: 'members' }, req.me.id);
    res.json({ ok: true });
  });

  // Any current member can start the next epoch after a leave or removal: one wrapped key for each remaining member.
  app.post('/api/groups/:id/rotate', requireUser, (req, res) => {
    const id = gid(req.params.id);
    if (!id || !activeMember(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
    const g = db.get('SELECT key_epoch, needs_rotation FROM chat_groups WHERE id = ?', id);
    if (!g.needs_rotation) return res.status(409).json({ error: 'not_needed', epoch: g.key_epoch });
    const canWrap = db.all(`SELECT u.id AS id FROM group_members m JOIN users u ON u.id = m.user_id
      WHERE m.group_id = ? AND m.pending = 0 AND u.pub_key IS NOT NULL`, id).map(r => r.id);
    const wraps = checkWraps(req.body && req.body.keys, new Set(canWrap));
    if (!wraps || !wraps.has(req.me.id)) return res.status(400).json({ error: 'bad_keys' });
    const next = g.key_epoch + 1;
    db.tx(() => {
      for (const [uid, w] of wraps) db.run('INSERT INTO group_keys (group_id, epoch, user_id, wrapped) VALUES (?, ?, ?, ?)', id, next, uid, w);
      db.run('UPDATE chat_groups SET key_epoch = ?, needs_rotation = 0, invite_hash = NULL WHERE id = ?', next, id);
    });
    wsAll(id, { type: 'group_event', groupId: id, event: 'rotated' }, req.me.id);
    res.json({ ok: true, epoch: next });
  });

  // Secret groups are created on the server, so no member's device ever wrapped an epoch key and nobody can
  // send or read anything. Any active member may establish the CURRENT epoch once, for every active member,
  // and never again: the check below refuses if a single key already exists for that epoch.
  app.post('/api/groups/:id/keys', requireUser, (req, res) => {
    const id = gid(req.params.id);
    if (!id || !activeMember(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
    const g = db.get('SELECT key_epoch FROM chat_groups WHERE id = ?', id);
    const epoch = Number(req.body && req.body.epoch);
    if (epoch !== g.key_epoch) return res.status(409).json({ error: 'stale_epoch', epoch: g.key_epoch });
    if (db.get('SELECT COUNT(*) AS n FROM group_keys WHERE group_id = ? AND epoch = ?', id, epoch).n) return res.status(409).json({ error: 'keys_exist', epoch: g.key_epoch });
    // Only members who have published a public key can be given a wrapped copy; the rest are picked up by
    // the per-member route below once their key exists.
    const canWrap = db.all(`SELECT u.id AS id FROM group_members m JOIN users u ON u.id = m.user_id
      WHERE m.group_id = ? AND m.pending = 0 AND u.pub_key IS NOT NULL`, id).map(r => r.id);
    const wraps = checkWraps(req.body && req.body.keys, new Set(canWrap));
    if (!wraps || !wraps.has(req.me.id)) return res.status(400).json({ error: 'bad_keys' });
    db.tx(() => { for (const [uid, w] of wraps) db.run('INSERT OR IGNORE INTO group_keys (group_id, epoch, user_id, wrapped) VALUES (?, ?, ?, ?)', id, epoch, uid, w); });
    wsAll(id, { type: 'group_event', groupId: id, event: 'keys' }, req.me.id);
    res.json({ ok: true, epoch });
  });

  // A member who joins with a secret code arrives with no key. Any member who has the current key wraps it
  // for them. The server still never sees a key or a message.
  app.post('/api/groups/:id/keys/:username', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    const g = db.get('SELECT key_epoch FROM chat_groups WHERE id = ?', id);
    const mine = db.get('SELECT COUNT(*) AS n FROM group_keys WHERE group_id = ? AND user_id = ?', id, req.me.id).n;
    if (!mine) return res.status(403).json({ error: 'no_keys' });
    const u = userByName(req.params.username);
    const target = u ? activeMember(id, u.id) : null;
    if (!target) return res.status(404).json({ error: 'not_found' });
    // Nothing left to hand over: the target already holds every epoch this room still has.
    const liveEpochs = db.all('SELECT DISTINCT epoch FROM group_keys WHERE group_id = ?', id).map(r => r.epoch);
    const has = new Set(db.all('SELECT epoch FROM group_keys WHERE group_id = ? AND user_id = ?', id, u.id).map(r => r.epoch));
    if (liveEpochs.length && liveEpochs.every(e => has.has(e))) return res.json({ ok: true, already: true });
    const err = giveKeys(id, u.id, req.body && req.body.keys, { backfill: true });
    if (err) return res.status(400).json({ error: err });
    sendTo(u.id, { type: 'group_event', groupId: id, event: 'keys' });
    res.json({ ok: true });
  });

  // «ابعت سجل الشات»: الأدمن بيدي عضو جديد صلاحية قراءة السجل من الأول، وجهاز الأدمن بيسلّم مفاتيح الـepochs القديمة
  // ملفوفة لمفتاح العضو العام. السيرفر مابيشوفش مفتاح ولا رسالة؛ بيخزّن النسخ الملفوفة ويرفع الفلتر بس.
  app.post('/api/groups/:id/members/:username/history', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    if (me.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    const u = userByName(req.params.username);
    const target = u ? activeMember(id, u.id) : null;
    if (!target) return res.status(404).json({ error: 'not_found' });
    const keys = req.body && req.body.keys;
    if (!keys || typeof keys !== 'object' || Array.isArray(keys)) return res.status(400).json({ error: 'bad_keys' });
    const err = giveKeys(id, u.id, keys, { backfill: true, history: true });
    if (err) return res.status(400).json({ error: err });
    sendTo(u.id, { type: 'group_event', groupId: id, event: 'keys' });
    sendTo(u.id, { type: 'group_event', groupId: id, event: 'history' });
    res.json({ ok: true });
  });

  app.put('/api/groups/:id', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    if (me.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    const b = req.body || {};
    const cur = db.get('SELECT * FROM chat_groups WHERE id = ?', id);
    let name = cur.name, desc = cur.description || '', uname = cur.username, pub = cur.is_public;
    if (b.name !== undefined) { name = cleanName(b.name); if (!name) return res.status(400).json({ error: 'bad_name' }); }
    if (b.description !== undefined) desc = typeof b.description === 'string' ? b.description.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
    if (b.username !== undefined) {
      const u = cleanGroupName(b.username);
      if (u && !GNAME.test(u)) return res.status(400).json({ error: 'bad_group_username' });
      if (u && db.get('SELECT id FROM chat_groups WHERE username = ? COLLATE NOCASE AND id != ?', u, id)) return res.status(409).json({ error: 'username_taken' });
      uname = u || null;
    }
    let ip = cur.invite_perm || 'admins', hp = cur.history_perm || 'all', av = cur.avatar || null, ttl = cur.ttl || 0, wp = cur.wallpaper || null, wpc = cur.wallpaper_crop || null;
    let modAdd = Number(!!cur.mod_add_members), modPin = Number(!!cur.mod_pin_messages), modDelete = Number(!!cur.mod_delete_messages);
    // خلفية الجروب: رمز من قايمة ثابتة بس، مفيش CSS ولا صور من السيرفر.
    if (b.wallpaper !== undefined) {
      if (b.wallpaper === null || b.wallpaper === '') wp = null;
      else if (typeof b.wallpaper === 'string' && /^p[1-8]$/.test(b.wallpaper)) wp = b.wallpaper;
      // صورة من معرض الموبايل: نفس مسار صورة الجروب (data URL)، بحجم أقصى محدود.
      else if (typeof b.wallpaper === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.wallpaper) && b.wallpaper.length <= 240000) wp = b.wallpaper;
      else return res.status(400).json({ error: 'bad_setting' });
    }
    // قص الخلفية: نسبة تقريب وموضع، بتتحفظ مع الخلفية وبتترسم بنفس الشكل عند كل الأعضاء.
    if (b.wallpaperCrop !== undefined) {
      if (b.wallpaperCrop === null) wpc = null;
      else {
        const c = b.wallpaperCrop || {};
        const z = Number(c.z), cx = Number(c.x), cy = Number(c.y), ar = Number(c.ar);
        if (!(z >= 1 && z <= 3 && cx >= 0 && cx <= 1 && cy >= 0 && cy <= 1 && ar > 0.05 && ar < 20)) return res.status(400).json({ error: 'bad_setting' });
        const r3 = v => Math.round(v * 1000) / 1000;
        wpc = JSON.stringify({ z: r3(z), x: r3(cx), y: r3(cy), ar: r3(ar) });
      }
    }
    // رمز ثابت أو من غير خلفية: مفيش قص
    if (!wp || !/^data:image\//.test(wp)) wpc = null;
    if (b.invitePerm !== undefined) { if (b.invitePerm !== 'all' && b.invitePerm !== 'admins') return res.status(400).json({ error: 'bad_setting' }); ip = b.invitePerm; }
    if (b.historyPerm !== undefined) { if (b.historyPerm !== 'all' && b.historyPerm !== 'none') return res.status(400).json({ error: 'bad_setting' }); hp = b.historyPerm; }
    if (b.ttl !== undefined) { if (![0, 86400, 604800, 7776000].includes(Number(b.ttl))) return res.status(400).json({ error: 'bad_setting' }); ttl = Number(b.ttl); }
    if (b.modAddMembers !== undefined) { if (typeof b.modAddMembers !== 'boolean') return res.status(400).json({ error: 'bad_setting' }); modAdd = b.modAddMembers ? 1 : 0; }
    if (b.modPinMessages !== undefined) { if (typeof b.modPinMessages !== 'boolean') return res.status(400).json({ error: 'bad_setting' }); modPin = b.modPinMessages ? 1 : 0; }
    if (b.modDeleteMessages !== undefined) { if (typeof b.modDeleteMessages !== 'boolean') return res.status(400).json({ error: 'bad_setting' }); modDelete = b.modDeleteMessages ? 1 : 0; }
    if (b.avatar !== undefined) {
      if (b.avatar === null || b.avatar === '') av = null;
      else if (typeof b.avatar === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.avatar) && b.avatar.length <= 90000) av = b.avatar;
      else return res.status(400).json({ error: 'bad_setting' });
    }
    if (b.public !== undefined) pub = b.public ? 1 : 0;
    if (pub && !uname) return res.status(400).json({ error: 'public_needs_username' });
    // التحويل لـ«ماتظهرش» مابيسحبش من الأعضاء الحاليين حاجة كانوا شايفينها: بيتعلّموا إن السجل كله متاح لهم.
    if (hp === 'none' && (cur.history_perm || 'all') !== 'none') db.run('UPDATE group_members SET history_from = 0 WHERE group_id = ? AND pending = 0 AND history_from IS NULL', id);
    db.run('UPDATE chat_groups SET name = ?, description = ?, username = ?, is_public = ?, invite_perm = ?, history_perm = ?, avatar = ?, ttl = ?, wallpaper = ?, wallpaper_crop = ?, mod_add_members = ?, mod_pin_messages = ?, mod_delete_messages = ? WHERE id = ?', name, desc, uname, pub, ip, hp, av, ttl, wp, wpc, modAdd, modPin, modDelete, id);
    wsAll(id, { type: 'group_event', groupId: id, event: 'members' }, req.me.id);
    res.json({ ok: true });
  });

  app.post('/api/groups/:id/admins/:username', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    if (me.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    const u = userByName(req.params.username);
    const t = u ? activeMember(id, u.id) : null;
    if (!t) return res.status(404).json({ error: 'not_found' });
    if (t.role === 'admin') return res.status(403).json({ error: 'cannot_touch_admin' });
    db.run("UPDATE group_members SET role = 'mod' WHERE group_id = ? AND user_id = ?", id, u.id);
    wsAll(id, { type: 'group_event', groupId: id, event: 'members' }, req.me.id);
    res.json({ ok: true });
  });

  app.delete('/api/groups/:id/admins/:username', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    if (me.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    const u = userByName(req.params.username);
    const t = u ? activeMember(id, u.id) : null;
    if (!t) return res.status(404).json({ error: 'not_found' });
    if (t.role === 'admin') return res.status(403).json({ error: 'cannot_touch_admin' });
    db.run("UPDATE group_members SET role = 'member' WHERE group_id = ? AND user_id = ?", id, u.id);
    wsAll(id, { type: 'group_event', groupId: id, event: 'members' }, req.me.id);
    res.json({ ok: true });
  });
  // Pin one message for everyone in the group. Only the message number is stored, never its text.
  app.put('/api/groups/:id/pin', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    if (!canModerate(me, id, 'pinMessages')) return res.status(403).json({ error: 'forbidden' });
    const mid = req.body && req.body.messageId ? gid(req.body.messageId) : 0;
    if (mid && !db.get('SELECT 1 AS x FROM group_messages WHERE id = ? AND group_id = ? AND deleted_at IS NULL', mid, id)) return res.status(404).json({ error: 'not_found' });
    db.run('UPDATE chat_groups SET pinned_id = ? WHERE id = ?', mid || null, id);
    wsAll(id, { type: 'group_event', groupId: id, event: 'members' }, req.me.id);
    res.json({ ok: true });
  });
  app.put('/api/groups/:id/mute', requireUser, (req, res) => {
    const id = gid(req.params.id);
    if (!id || !activeMember(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
    db.run('UPDATE group_members SET muted = ? WHERE group_id = ? AND user_id = ?', req.body && req.body.muted ? 1 : 0, id, req.me.id);
    res.json({ ok: true });
  });
  // Invite link: the token is shown once and only its hash is kept. Making a new one replaces the old one.
  app.post('/api/groups/:id/link', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    const lp = db.get('SELECT invite_perm FROM chat_groups WHERE id = ?', id);
    if (me.role !== 'admin' && !(lp && lp.invite_perm === 'all')) return res.status(403).json({ error: 'forbidden' });
    const token = crypto.randomBytes(18).toString('base64url');
    db.run('UPDATE chat_groups SET invite_hash = ? WHERE id = ?', tokenHash(token), id);
    res.json({ token });
  });
  app.delete('/api/groups/:id/link', requireUser, (req, res) => {
    const id = gid(req.params.id);
    const me = id ? activeMember(id, req.me.id) : null;
    if (!me) return res.status(404).json({ error: 'not_found' });
    if (me.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    db.run('UPDATE chat_groups SET invite_hash = NULL WHERE id = ?', id);
    res.json({ ok: true });
  });
  // رسايل بتختفي: الجروبات اللي ليها مدة بتتعلّم رسايلها القديمة محذوفة (زي المسح عند الكل).
  const ttlTimer = setInterval(() => {
    try {
      for (const r of db.all('SELECT id, ttl FROM chat_groups WHERE ttl > 0')) {
        db.run('UPDATE group_messages SET deleted_at = ? WHERE group_id = ? AND deleted_at IS NULL AND ts < ?', Date.now(), r.id, Date.now() - r.ttl * 1000);
      }
    } catch (e) { /* next round */ }
  }, 5 * 60 * 1000);
  if (ttlTimer.unref) ttlTimer.unref();
  const joinTries = new Map();
  app.post('/api/groups/join', requireUser, (req, res) => {
    const now = Date.now();
    const t = (joinTries.get(req.me.id) || []).filter(x => now - x < 60000);
    if (t.length >= 10) return res.status(429).json({ error: 'too_many' });
    t.push(now); joinTries.set(req.me.id, t);
    const token = typeof (req.body && req.body.token) === 'string' ? req.body.token.trim().slice(0, 100) : '';
    const uname = cleanGroupName(req.body && req.body.username);
    // A private group joins only by invite link; a public one also by its @username.
    const g = token ? db.get('SELECT id, name FROM chat_groups WHERE invite_hash = ?', tokenHash(token))
      : (uname ? db.get('SELECT id, name FROM chat_groups WHERE username = ? COLLATE NOCASE AND is_public = 1', uname) : null);
    if (!g) return res.status(404).json({ error: 'bad_link' });
    const mine = db.get('SELECT pub_key FROM users WHERE id = ?', req.me.id);
    if (!mine || !mine.pub_key) return res.status(400).json({ error: 'no_keys' });
    const already = member(g.id, req.me.id);
    if (already) return res.json({ id: g.id, name: g.name, pending: !!already.pending });
    // A blocked pair between the joiner and any admin does not stop the join, but admins decide on approval.
    db.run("INSERT INTO group_members (group_id, user_id, role, pending, joined_at, join_epoch) VALUES (?, ?, 'member', 1, ?, (SELECT key_epoch FROM chat_groups WHERE id = ?))", g.id, req.me.id, now, g.id);
    wsAdmins(g.id, { type: 'group_event', groupId: g.id, event: 'join_request' });
    res.json({ id: g.id, name: g.name, pending: true });
  });
}

// جروب من غير أعضاء حاليين = بيانات ميتة (بيحصل لما حسابات أصحابه تتمسح). بيتشال بكله.
// بتمسح الجروبات اللي فضلت من غير أعضاء، وبس اللي في القائمة المحددة (جروبات الحساب اللي اتمسح).
// من غير قائمة، مبتعملش حاجة: مفيش مسح جماعي تلقائي عشان منمسحش جروب حد بالغلط.
function pruneEmptyGroups(db, onlyGroupIds) {
  if (!Array.isArray(onlyGroupIds) || !onlyGroupIds.length) return 0;
  let n = 0;
  for (const id of onlyGroupIds) {
    const g = db.get('SELECT id FROM chat_groups WHERE id = ? AND is_secret = 0', Number(id));
    if (!g) continue;
    const left = db.get('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ? AND pending = 0', g.id).n;
    if (!left) { db.run('DELETE FROM chat_groups WHERE id = ?', g.id); n++; }
  }
  return n;
}

module.exports = { mount, SCHEMA, MAX_MEMBERS, pruneEmptyGroups };
