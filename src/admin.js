'use strict';
const { TITLES, titleOf, cleanTitle } = require('./titles');
// لوحة الإدارة المخفية.
// - مفيش أي لينك أو زرار ليها في الموقع.
// - المسار فيه توكن سري من متغير بيئة (ADMIN_PATH) مش موجود في الكود ولا في GitHub.
// - كل طلب: التوكن صح + جلسة دخول + المستخدم في ADMIN_USERS. أي فشل = نفس 404 بتاع الموقع.
const crypto = require('crypto');
const backup = require('./backup');
const fs = require('fs');
const path = require('path');
const secretLib = require('./secret');
const tiktokProbe = require('./tiktok-probe');

const NOT_FOUND = (res) => { res.statusCode = 404; res.setHeader('content-type', 'text/plain; charset=utf-8'); res.send('غير موجود'); };

function mount(app, { db, requireUser, removeAccountData, sendTo }) {
  const TOKEN = String(process.env.ADMIN_PATH || '').trim();
  const ADMINS = String(process.env.ADMIN_USERS || 'phdgxt4').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (TOKEN.length < 24) return;
  const tokBuf = Buffer.from(TOKEN, 'utf8');
  const PANEL_JS = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin-panel.js'), 'utf8');

  const tokenOk = (t) => {
    const b = Buffer.from(String(t || ''), 'utf8');
    return b.length === tokBuf.length && crypto.timingSafeEqual(b, tokBuf);
  };
  const isAdmin = (req) => !!(req.me && ADMINS.includes(String(req.me.username || '').toLowerCase()));

  const gate = (req, res, next) => {
    if (!tokenOk(req.params.token)) return NOT_FOUND(res);
    // لو مفيش جلسة requireUser بيرد 401، وده بيفضح إن السكة موجودة. بنحوّله لنفس 404.
    let hide = false;
    const json = res.json.bind(res);
    res.json = (body) => (hide ? NOT_FOUND(res) : json(body));
    const status = res.status.bind(res);
    // res.status لازم ترجّع res بعد ما تحط الكود فعلاً؛ قبل كده كانت بترجّع res من غير ما تحط الكود،
    // فكل رد خطأ في اللوحة كان بيرجع 200 مع {error}، والواجهة كانت بتتعامل معاه كأنه نجاح.
    res.status = (code) => { if (code === 401 || code === 403) hide = true; return status(code); };
    requireUser(req, res, () => {
      if (!isAdmin(req)) return NOT_FOUND(res);
      next();
    });
  };

  const base = '/a/:token';
  const userByName = (u) => db.get('SELECT id, username FROM users WHERE username = ? AND is_bot = 0', String(u || '').replace(/^@/, '').trim());
  const gid = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };

  app.get(base, gate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const build = String(process.env.RAILWAY_GIT_COMMIT_SHA || '').slice(0, 12) || 'local';
    // بصمة النسخة في الفوتر: لو المالك شايف رقم غير اللي على main يبقى صفحته قديمة من الكاش.
    res.type('html').send(page(req.params.token).replace('</body>', '<p class="hint" style="text-align:center;opacity:.75">نسخة اللوحة: ' + build + '</p></body>'));
  });

  // الـCSP بيسمح بس بملفات السكربت من نفس الموقع، فالسكريبت ملف مش inline.
  // نسخة احتياطية فورية من اللوحة، وحالة آخر نسخة.
  app.post(base + '/backup', gate, async (req, res) => {
    try {
      const out = await backup.run({ db, dataDir: path.dirname(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), uploadDir: process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'), log: () => {} });
      res.json({ ok: !out.error, result: out });
    } catch (e) { res.status(500).json({ error: 'backup_failed', detail: String(e.message || e).slice(0, 120) }); }
  });
  app.get(base + '/backup/status', gate, (req, res) => res.json({ last: backup.status() }));

  app.get(base + '/panel.js', gate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/javascript').send(PANEL_JS);
  });

  // قياس سحب تيك توك: قراءة بس. مفيش رفع فيديو، مفيش بوست، مفيش كتابة في قاعدة البيانات.
  // الغرض: نعرف بالأرقام هل السحب المجاني من السيرفر بينجح ولا تيك توك بيمنعه، ونسبة المنع كام.
  const probeRuns = new Map();
  const probeAllowed = (name) => {
    const now = Date.now();
    const hits = (probeRuns.get(name) || []).filter(t => now - t < 10 * 60 * 1000);
    if (hits.length >= 3) { probeRuns.set(name, hits); return false; }
    hits.push(now);
    probeRuns.set(name, hits);
    return true;
  };

  app.post(base + '/api/import/probe', gate, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const links = String((req.body && req.body.links) || '').split('\n').map(s => s.trim()).filter(Boolean);
    if (!links.length) return res.status(400).json({ error: 'no_links' });
    if (links.length > tiktokProbe.MAX_LINKS) return res.status(400).json({ error: 'too_many_links' });
    if (!probeAllowed(String(req.me.username || '').toLowerCase())) return res.status(429).json({ error: 'too_many' });
    let out;
    try { out = await tiktokProbe.runProbe(links); } catch (e) { return res.status(500).json({ error: 'probe_failed' }); }
    res.json(out);
  });

  app.get(base + '/api/stats', gate, (req, res) => {
    const n = (sql) => { try { return db.get(sql).n; } catch (_) { return 0; } };
    res.json({
      users: n('SELECT COUNT(*) AS n FROM users WHERE is_bot = 0'),
      posts: n('SELECT COUNT(*) AS n FROM posts'),
      stories: n('SELECT COUNT(*) AS n FROM stories'),
      groups: n('SELECT COUNT(*) AS n FROM chat_groups'),
      messages: n('SELECT COUNT(*) AS n FROM messages'),
      comments: n('SELECT COUNT(*) AS n FROM comments'),
      sessions: n('SELECT COUNT(*) AS n FROM sessions'),
      uptime: Math.round(process.uptime()),
    });
  });

  app.get(base + '/api/users', gate, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const rows = db.all(
      `SELECT u.id, u.username, u.name, u.email, u.created_at, u.title,
              (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_seen
       FROM users u WHERE u.is_bot = 0 AND (? = '' OR lower(u.username) LIKE ?) ORDER BY u.id DESC LIMIT 200`,
      q, '%' + q + '%'
    );
    res.json({ users: rows.map(r => ({ ...r, admin: ADMINS.includes(String(r.username).toLowerCase()) })), titles: TITLES });
  });

  app.get(base + '/api/groups', gate, (req, res) => {
    const rows = db.all(
      `SELECT g.id, g.name, g.username, g.is_public, g.is_secret, g.created_at,
              (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id AND m.pending = 0) AS members
       FROM chat_groups g ORDER BY g.id DESC LIMIT 200`
    );
    res.json({ groups: rows });
  });

  // ===== الجروبات السرية =====
  // ---------- التحية: قايمة المستخدمين، معاينة العدد، الإرسال، ومتابعة مين سمع ----------
  // A real member is any account that is not the bot, not the deleted placeholder, and not flagged as a bot.
  // COALESCE keeps rows whose is_bot is NULL (databases older than the column) in the list instead of dropping them.
  // مستخدم حقيقي = أي حساب مش البوت ومش المحذوف ومش معلّم كبوت.
  // الفلترة بتحصل في JS على صفوف القاعدة نفسها، مش بشرط SQL تاني: كده قايمة المستلمين والإجمالي
  // والفايمة اللي في اللوحة كلهم بيقروا من نفس المصدر ومستحيل يتناقضوا.
  const isRealUser = (u) => !!u && Number(u.is_bot || 0) === 0
    && !!u.username && u.username !== 'deleted-account' && u.username !== 'wasla_bot';
  const allUsers = () => db.all('SELECT id, username, is_bot FROM users ORDER BY id');
  const greetUsers = (mode, names) => {
    const rows = allUsers().filter(isRealUser);
    if (mode === 'all') return rows;
    const list = (Array.isArray(names) ? names : []).map((n) => String(n || '').replace(/^@/, '').trim().toLowerCase()).filter(Boolean);
    const uniq = new Set(list);
    return rows.filter((u) => uniq.has(String(u.username).toLowerCase()));
  };
  const greetTotals = () => {
    const rows = allUsers();
    const real = rows.filter(isRealUser);
    // عيّنة من أول صفوف القاعدة زي ما هي، عشان لو العدد صفر يبان سبب فوري (is_bot=1؟ username فاضي؟).
    const sample = rows.slice(0, 4).map((u) => ({ id: u.id, username: u.username === null ? null : String(u.username), is_bot: u.is_bot }));
    return { users: rows.length, real: real.length, sample };
  };

  app.get(base + '/api/greeting/users', gate, (req, res) => {
    const users = db.all("SELECT u.id, u.username, u.name, (SELECT COUNT(*) FROM greetings g WHERE g.user_id = u.id AND g.played_at IS NULL) AS pending FROM users u WHERE u.is_bot = 0 ORDER BY u.username");
    res.json({ users });
  });

  app.post(base + '/api/greeting/preview', gate, (req, res) => {
    const b = req.body || {};
    // الوضع بيتبعت في الكويري كمان: لو جسم الـJSON ماوصلش (بروكسي/كاش/عميل قديم) منقعش على «مستخدم واحد» بصفر.
    const wanted = String((req.query && req.query.mode) || b.mode || '');
    const mode = wanted === 'all' ? 'all' : (wanted === 'many' || (Array.isArray(b.usernames) && b.usernames.length > 1) ? 'many' : 'one');
    const users = greetUsers(mode, b.usernames);
    // The totals ride along so the panel can say why a count is zero instead of guessing.
    res.json({ count: users.length, mode, wanted, bodyKeys: Object.keys(b), usernames: users.map((u) => u.username), totals: greetTotals() });
  });

  app.get(base + '/api/greeting/sends', gate, (req, res) => {
    const sends = db.all('SELECT id, kind, mode, recipients, created_at FROM greeting_sends ORDER BY id DESC LIMIT 30');
    const out = sends.map((s) => {
      const listened = db.get('SELECT COUNT(*) AS n FROM greetings WHERE send_id = ? AND played_at IS NOT NULL', s.id).n;
      const waiting = db.all('SELECT u.username FROM greetings g JOIN users u ON u.id = g.user_id WHERE g.send_id = ? AND g.played_at IS NULL ORDER BY u.username LIMIT 40', s.id).map((r) => r.username);
      const t = db.get('SELECT title FROM greetings WHERE send_id = ? LIMIT 1', s.id);
      return { id: s.id, kind: s.kind, mode: s.mode, recipients: s.recipients, created_at: s.created_at, listened, waiting, title: (t && t.title) || '' };
    });
    res.json({ sends: out });
  });

  app.post(base + '/api/greeting/send', gate, (req, res) => {
    const b = req.body || {};
    if (b.confirm !== true) return res.status(400).json({ error: 'not_confirmed' });
    const mode = b.mode === 'all' ? 'all' : (Array.isArray(b.usernames) && b.usernames.length > 1 ? 'many' : 'one');
    const users = greetUsers(mode, b.usernames);
    if (!users.length) return res.status(400).json({ error: 'no_recipients' });
    const title = String(b.title == null ? '' : b.title).replace(/\s+/g, ' ').trim().slice(0, 120) || 'دي تحية لعمك مورا';
    const now = Date.now();
    let sid = 0;
    db.tx(() => {
      sid = Number(db.run("INSERT INTO greeting_sends (created_by, kind, mode, recipients, created_at) VALUES (?, 'admin', ?, ?, ?)", req.me.id, mode, users.length, now).lastInsertRowid);
      for (const u of users) db.run("INSERT INTO greetings (user_id, send_id, kind, created_by, created_at, title) VALUES (?, ?, 'admin', ?, ?, ?)", u.id, sid, req.me.id, now, title);
    });
    // اللي فاتح التطبيق دلوقتي المفروض التحية تطلع على شاشته في نفس اللحظة، مش أول ما يعمل ريفريش.
    if (typeof sendTo === 'function') {
      for (const u of users) { try { sendTo(u.id, { type: 'greeting' }); } catch (e) { /* الشاشة هتلاقيها في أول فتح */ } }
    }
    res.json({ ok: true, sent: users.length, sendId: sid });
  });

  app.get(base + '/api/secret', gate, (req, res) => {
    const groups = db.all('SELECT id, name, secret_slug AS slug, join_code AS joinCode FROM chat_groups WHERE is_secret = 1 ORDER BY id DESC');
    res.json({
      groups: groups.map(g => ({
        ...g,
        members: db.all('SELECT u.username FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.pending = 0 ORDER BY u.username', g.id).map(r => r.username),
        blocked: db.all('SELECT u.username FROM secret_blocks b JOIN users u ON u.id = b.user_id WHERE b.group_id = ? ORDER BY u.username', g.id).map(r => r.username),
      })),
    });
  });

  app.post(base + '/api/secret/create', gate, (req, res) => {
    const name = String((req.body && req.body.name) || '').trim().slice(0, 60);
    if (!name) return res.status(400).json({ error: 'bad_name' });
    const slug = 's' + crypto.randomBytes(9).toString('hex');
    const info = db.run('INSERT INTO chat_groups (name, creator_id, key_epoch, created_at, is_secret, secret_slug, is_public) VALUES (?, ?, 1, ?, 1, ?, 0)',
      name, req.me.id, Date.now(), slug);
    const id = Number(info.lastInsertRowid);
    // الأدمن نفسه عضو، عشان الجروب يبقى شغال وميتقفلش لوحده.
    db.run("INSERT OR IGNORE INTO group_members (group_id, user_id, role, pending, joined_at) VALUES (?, ?, 'admin', 0, ?)", id, req.me.id, Date.now());
    res.json({ ok: true, id, slug });
  });

  app.post(base + '/api/secret/code', gate, (req, res) => {
    const g = db.get('SELECT id FROM chat_groups WHERE id = ? AND is_secret = 1', gid(req.body && req.body.groupId));
    const u = userByName(req.body && req.body.username);
    if (!g || !u) return res.status(404).json({ error: 'not_found' });
    if (db.get('SELECT 1 AS x FROM secret_blocks WHERE group_id = ? AND user_id = ?', g.id, u.id)) return res.status(403).json({ error: 'blocked' });
    const code = secretLib.newCode();
    db.run('INSERT INTO secret_codes (group_id, user_id, code_hash, created_at) VALUES (?, ?, ?, ?)', g.id, u.id, secretLib.hash(code), Date.now());
    res.json({ ok: true, code, username: u.username });
  });

  // كود الجروب الواحد: بيتولّد ويظهر للأدمن بس، وبيتقفل في أي وقت.
  app.post(base + '/api/secret/:id/joincode', gate, (req, res) => {
    const id = gid(req.params.id);
    if (!db.get('SELECT id FROM chat_groups WHERE id = ? AND is_secret = 1', id)) return res.status(404).json({ error: 'not_found' });
    const code = secretLib.newCode();
    db.run('UPDATE chat_groups SET join_code = ? WHERE id = ?', code, id);
    res.json({ ok: true, code });
  });
  app.delete(base + '/api/secret/:id/joincode', gate, (req, res) => {
    const id = gid(req.params.id);
    if (!db.get('SELECT id FROM chat_groups WHERE id = ? AND is_secret = 1', id)) return res.status(404).json({ error: 'not_found' });
    db.run('UPDATE chat_groups SET join_code = NULL WHERE id = ?', id);
    res.json({ ok: true });
  });

  app.post(base + '/api/secret/revoke', gate, (req, res) => {
    const g = db.get('SELECT id FROM chat_groups WHERE id = ? AND is_secret = 1', gid(req.body && req.body.groupId));
    const u = userByName(req.body && req.body.username);
    if (!g || !u) return res.status(404).json({ error: 'not_found' });
    db.tx(() => {
      db.run('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', g.id, u.id);
      db.run('DELETE FROM group_keys WHERE group_id = ? AND user_id = ?', g.id, u.id);
      db.run('UPDATE secret_codes SET revoked_at = ? WHERE group_id = ? AND user_id = ? AND used_at IS NULL', Date.now(), g.id, u.id);
      db.run('INSERT OR REPLACE INTO secret_blocks (group_id, user_id, blocked_at) VALUES (?, ?, ?)', g.id, u.id, Date.now());
      // Removing someone rotates the room key: they keep what they already had and lose everything after.
      db.run('UPDATE chat_groups SET needs_rotation = 1 WHERE id = ?', g.id);
    });
    res.json({ ok: true });
  });

  app.post(base + '/api/secret/allow', gate, (req, res) => {
    const g = db.get('SELECT id FROM chat_groups WHERE id = ? AND is_secret = 1', gid(req.body && req.body.groupId));
    const u = userByName(req.body && req.body.username);
    if (!g || !u) return res.status(404).json({ error: 'not_found' });
    db.run('DELETE FROM secret_blocks WHERE group_id = ? AND user_id = ?', g.id, u.id);
    const code = secretLib.newCode();
    db.run('INSERT INTO secret_codes (group_id, user_id, code_hash, created_at) VALUES (?, ?, ?, ?)', g.id, u.id, secretLib.hash(code), Date.now());
    res.json({ ok: true, code });
  });

  // حذف حساب من اللوحة (الواجهة بتسأل تأكيد قبلها).
  // إعطاء لقب لعضو (بادج جنب الاسم) أو شيله
  app.post(base + '/api/users/:id/title', gate, (req, res) => {
    const id = Number(req.params.id) || 0;
    const u = db.get('SELECT id, username FROM users WHERE id = ? AND is_bot = 0', id);
    if (!u) return res.status(404).json({ error: 'not_found' });
    const raw = req.body && req.body.title;
    const title = raw ? cleanTitle(raw) : null;
    if (raw && !title) return res.status(400).json({ error: 'bad_title' });
    db.run('UPDATE users SET title = ? WHERE id = ?', title, u.id);
    res.json({ ok: true, username: u.username, title: titleOf(title) });
  });

  app.delete(base + '/api/users/:id', gate, (req, res) => {
    const id = Number(req.params.id) || 0;
    const u = db.get('SELECT id, username FROM users WHERE id = ? AND is_bot = 0', id);
    if (!u) return res.status(404).json({ error: 'not_found' });
    if (ADMINS.includes(String(u.username).toLowerCase())) return res.status(403).json({ error: 'is_admin' });
    if (typeof removeAccountData === 'function') removeAccountData(u.id);
    else db.run('DELETE FROM users WHERE id = ?', u.id);
    res.json({ ok: true, username: u.username });
  });

  // حذف أي جروب (عادي أو سري) من اللوحة، بتأكيد من الواجهة.
  app.delete(base + '/api/groups/:id', gate, (req, res) => {
    const id = gid(req.params.id);
    if (!id || !db.get('SELECT id FROM chat_groups WHERE id = ?', id)) return res.status(404).json({ error: 'not_found' });
    db.run('DELETE FROM chat_groups WHERE id = ?', id);
    res.json({ ok: true });
  });

  // مسح يدوي من الأدمن بس (مش تلقائي): الجروب السري مش بيتمسح لوحده أبدًا حتى لو فضل فاضي.
  app.delete(base + '/api/secret/:id', gate, (req, res) => {
    const id = gid(req.params.id);
    if (!db.get('SELECT id FROM chat_groups WHERE id = ? AND is_secret = 1', id)) return res.status(404).json({ error: 'not_found' });
    db.run('DELETE FROM chat_groups WHERE id = ?', id);
    res.json({ ok: true });
  });

  // ===== مراجعة المحتوى =====
  app.get(base + '/api/content', gate, (req, res) => {
    const rows = db.all(`SELECT p.id, p.kind, p.body, p.created_at, COALESCE(p.surface, 'feed') AS surface,
        p.source_handle, p.source_video_id, p.source_batch, u.username
      FROM posts p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 400`);
    const isReel = (r) => r.kind === 'video' && r.surface === 'reels';
    const posts = rows.filter(r => !isReel(r)).slice(0, 50);
    const reels = rows.filter(isReel);
    const bySource = new Map();
    for (const r of reels) {
      const key = r.source_handle || '';
      if (!bySource.has(key)) bySource.set(key, []);
      bySource.get(key).push(r);
    }
    const sources = [...bySource.entries()].map(([handle, list]) => ({ handle, count: list.length, posts: list.slice(0, 200) }))
      .sort((a, b) => b.count - a.count);
    const stories = db.all('SELECT s.id, s.kind, s.text, s.caption, s.created_at, u.username FROM stories s JOIN users u ON u.id = s.user_id ORDER BY s.id DESC LIMIT 50');
    res.json({ posts, stories, reels: { total: reels.length, sources } });
  });

  // حذف كل ريلز حساب مصدر واحد مرة واحدة.
  app.delete(base + '/api/reels/source/:handle', gate, (req, res) => {
    const handle = String(req.params.handle || '').replace(/^@/, '').slice(0, 60);
    const rows = db.all("SELECT id FROM posts WHERE kind = 'video' AND COALESCE(surface, 'feed') = 'reels' AND COALESCE(source_handle, '') = ?", handle);
    for (const r of rows) db.run('DELETE FROM posts WHERE id = ?', r.id);
    res.json({ ok: true, deleted: rows.length, handle });
  });

  app.delete(base + '/api/posts/:id', gate, (req, res) => {
    const id = Number(req.params.id) || 0;
    if (!db.get('SELECT id FROM posts WHERE id = ?', id)) return res.status(404).json({ error: 'not_found' });
    db.run('DELETE FROM posts WHERE id = ?', id);
    res.json({ ok: true });
  });

  app.delete(base + '/api/stories/:id', gate, (req, res) => {
    const id = Number(req.params.id) || 0;
    if (!db.get('SELECT id FROM stories WHERE id = ?', id)) return res.status(404).json({ error: 'not_found' });
    db.run('DELETE FROM stories WHERE id = ?', id);
    res.json({ ok: true });
  });
}

function page(token) {
  const t = String(token).replace(/[^a-zA-Z0-9]/g, '');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>لوحة الإدارة</title>
<style>
:root{--bg:#0b1020;--card:#141b2e;--line:#243049;--ink:#e8eefc;--muted:#93a1bd;--gold:#e2bd83}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 system-ui,"Segoe UI",sans-serif;padding:18px}
h1{font-size:20px;margin:0 0 14px}h2{font-size:16px;margin:22px 0 10px;color:var(--gold)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px}
.stat b{display:block;font-size:22px}.stat span{color:var(--muted);font-size:12px}
table{width:100%;max-width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;display:block;overflow-x:auto}
input{max-width:100%}
@media (max-width:560px){
  body{padding:12px}
  .grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .stat b{font-size:18px}
  th,td{padding:6px 7px;font-size:12px}
  h1{font-size:17px}
}
th,td{padding:8px 10px;text-align:start;border-bottom:1px solid var(--line);font-size:13px;vertical-align:top}
th{color:var(--muted);font-weight:600}
input,button{font:inherit}input,select{background:#0e1526;border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:8px 10px;max-width:100%}
button{background:#2f80ff;border:0;color:#fff;border-radius:10px;padding:6px 12px;cursor:pointer}
button.ghost{background:#22304d}button.danger{background:#b3261e}button.mini{padding:2px 8px;font-size:12px;border-radius:8px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
small{color:var(--muted)}.err{color:#ff9aa8;font-size:13px;min-height:1.2em;margin:6px 0 0}
.box{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;margin-bottom:12px}
.chip{display:inline-flex;gap:6px;align-items:center;background:#1b2439;border:1px solid var(--line);border-radius:999px;padding:4px 10px;font-size:13px}
details{margin-top:8px}summary{cursor:pointer;color:var(--muted);font-size:13px;padding:6px 0}
.code b{letter-spacing:1px;color:#8ce7ff}
.code button{margin-inline-start:6px}
.hint{color:var(--muted);font-size:13px}
</style></head><body>
<h1>لوحة الإدارة</h1>
<div class="row"><input id="q" placeholder="ابحث باسم المستخدم"><button class="ghost" id="reload">تحديث</button><small id="msg"></small></div>
<div class="grid" id="stats"></div>
<h2>الجروبات السرية</h2>
<div class="row"><input id="secretName" placeholder="اسم الجروب السري"><button id="mkSecret">اعمل جروب سري</button></div>
<div class="row" id="newLink"></div>
<div id="secret"></div>
<h2>قياس سحب تيك توك</h2><div id="probe"></div>
<h2>التحية</h2>
<div class="box">
  <p class="hint">التحية: «دي تحية لعمك مورا». اللي تتبعتله مش هيقدر يدخل التطبيق غير لما يسمع المقطع كامل، أول فتحة بعد الإرسال.</p>
  <div class="row">
    <select id="gMode"><option value="all">كل الموجودين على المنصة</option><option value="one">مستخدم واحد</option><option value="many">أكتر من مستخدم</option></select>
    <input id="gName" placeholder="اسم المستخدم" style="min-width:180px;display:none">
    <input id="gText" placeholder="نص التحية" value="دي تحية لعمك مورا" style="min-width:240px">
    <button id="gCheck" class="ghost">هات العدد</button>
    <button id="gSend">ابعت التحية</button>
  </div>
  <div id="gPick" style="max-height:240px;overflow:auto"></div>
  <p class="err" id="gMsg"></p>
  <details><summary>الإرسالات السابقة (مين سمع ومين لسه)</summary><div id="gSends"></div></details>
</div>
<h2>المستخدمون</h2><div id="users"></div>
<h2>الجروبات</h2><div id="groups"></div>
<h2>القصص</h2><div id="stories"></div>
<h2>المنشورات العادية</h2><div id="posts"></div>
<h2>الريلز</h2><div id="reels"></div>
<script src="/a/${encodeURIComponent(String(token))}/panel.js" defer></script>
</body></html>`;
}

module.exports = { mount };
