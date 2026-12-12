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

const { notFound: NOT_FOUND } = require('./not-found');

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
      audit(req, res, next);
    });
  };

  const base = '/a/:token';

  // سجل الإجراءات: كل طلب بيغيّر حاجة (مش GET) بيتسجل بعد ما يخلص، بالأدمن والمسار من غير التوكن والنتيجة.
  // مفيش جسم الطلب في السجل: نص التحية أو أسماء الجروبات مش محتاجينها عشان نعرف مين عمل إيه.
  const audit = (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    res.on('finish', () => {
      try {
        const route = String(req.path || '').replace(/^\/a\/[^/]+/, '') || '/';
        const action = req.method + ' ' + route.replace(/\/\d+(?=\/|$)/g, '/:id').slice(0, 80);
        const target = Object.values(req.params || {}).filter((v) => v !== req.params.token).join(',').slice(0, 80) || null;
        db.run('INSERT INTO admin_audit (at, admin_id, admin_name, action, target, status) VALUES (?, ?, ?, ?, ?, ?)',
          Date.now(), req.me.id, String(req.me.username || ''), action, target, res.statusCode);
      } catch (_) { /* السجل مايوقعش الطلب */ }
    });
    next();
  };
  const userByName = (u) => db.get('SELECT id, username FROM users WHERE username = ? AND is_bot = 0', String(u || '').replace(/^@/, '').trim());
  const gid = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };

  app.get(base, gate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const build = String(process.env.RAILWAY_GIT_COMMIT_SHA || '').slice(0, 12) || 'local';
    // بصمة النسخة في الفوتر: لو المالك شايف رقم غير اللي على main يبقى صفحته قديمة من الكاش.
    res.type('html').send(page(req.params.token).replace('</body>', '<p class="hint" style="text-align:center;opacity:.75">نسخة اللوحة: ' + build + '</p></body>'));
  });

  app.get(base + '/api/million/bank', gate, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, ...require('./games/million/questions').statistics(db) });
  });
  app.post(base + '/api/million/bank', gate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.is('application/json')) return res.status(415).json({ ok: false, error: 'json_required' });
    const outcome = require('./games/million/questions').importBank(db, req.body?.questions);
    if (outcome.code) return res.status(outcome.code === 'bank_full' ? 409 : 400).json({ ok: false, error: outcome.code });
    return res.status(outcome.added ? 201 : 200).json({ ok: true, ...outcome });
  });

  // الـCSP بيسمح بس بملفات السكربت من نفس الموقع، فالسكريبت ملف مش inline.
  // نسخة احتياطية فورية من اللوحة، وحالة آخر نسخة.
  app.post(base + '/backup', gate, async (req, res) => {
    try {
      const out = await backup.run({ db, dataDir: path.dirname(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), uploadDir: process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads'), log: () => {} });
      res.json({ ok: !out.error, result: out });
    } catch (e) { res.status(500).json({ error: 'backup_failed', detail: String(e.message || e).slice(0, 120) }); }
  });
  app.get(base + '/api/audit', gate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items: db.all('SELECT id, at, admin_name, action, target, status FROM admin_audit ORDER BY id DESC LIMIT 200') });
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
      `SELECT u.id, u.username, u.name, u.email, u.created_at, u.title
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
    res.setHeader('Cache-Control', 'no-store');
    const rows = db.all(`SELECT p.id, p.kind, p.body, p.file, p.created_at, COALESCE(p.surface, 'feed') AS surface,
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
    const stories = db.all('SELECT s.id, s.kind, s.text, s.caption, s.file, s.created_at, s.expires_at, u.username ' +
      'FROM stories s JOIN users u ON u.id = s.user_id ORDER BY s.id DESC LIMIT 50');
    // عدد المنشورات والقصص لكل حساب: المالك يشوف على طول مين عنده إيه، من غير ما يفتح الجداول كلها.
    const byAccount = db.all(`SELECT username, posts, stories FROM (
        SELECT u.username AS username,
          (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id) AS posts,
          (SELECT COUNT(*) FROM stories s WHERE s.user_id = u.id) AS stories
        FROM users u)
      WHERE posts > 0 OR stories > 0 ORDER BY posts DESC, stories DESC, username`);
    res.json({ posts, stories, reels: { total: reels.length, sources }, byAccount });
  });

  // حذف كل ريلز حساب مصدر واحد مرة واحدة.
  app.delete(base + '/api/reels/source/:handle', gate, (req, res) => {
    const handle = String(req.params.handle || '').replace(/^@/, '').slice(0, 60);
    const rows = db.all("SELECT id FROM posts WHERE kind = 'video' AND COALESCE(surface, 'feed') = 'reels' AND COALESCE(source_handle, '') = ?", handle);
    for (const r of rows) db.run('DELETE FROM posts WHERE id = ?', r.id);
    res.json({ ok: true, deleted: rows.length, handle });
  });

  // ===== البلاغات =====
  app.get(base + '/api/reports', gate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rows = db.all('SELECT r.id, r.reason, r.created_at, r.handled, r.post_id, r.comment_id, ru.username AS reporter, tu.username AS target, ' +
      'substr(p.body, 1, 140) AS post_text, substr(c.body, 1, 140) AS comment_text, (p.id IS NOT NULL) AS post_exists, (c.id IS NOT NULL) AS comment_exists ' +
      'FROM reports r JOIN users ru ON ru.id = r.reporter_id JOIN users tu ON tu.id = r.target_id ' +
      'LEFT JOIN posts p ON p.id = r.post_id LEFT JOIN post_comments c ON c.id = r.comment_id ' +
      'ORDER BY r.handled ASC, r.id DESC LIMIT 200');
    res.json({ open: rows.filter(r => !r.handled).length, items: rows.map(r => ({
      id: r.id, reporter: r.reporter, target: r.target, reason: r.reason, handled: !!r.handled, created_at: r.created_at,
      kind: r.comment_id ? 'comment' : (r.post_id ? 'post' : 'user'),
      postId: r.post_id || null, commentId: r.comment_id || null,
      snippet: r.comment_id ? (r.comment_text || '') : (r.post_id ? (r.post_text || '') : ''),
      gone: !!((r.comment_id && !r.comment_exists) || (!r.comment_id && r.post_id && !r.post_exists)),
    })) });
  });
  app.post(base + '/api/reports/:id/handle', gate, (req, res) => {
    const id = Number(req.params.id) || 0;
    if (!id || !db.get('SELECT id FROM reports WHERE id = ?', id)) return res.status(404).json({ error: 'not_found' });
    db.run('UPDATE reports SET handled = 1 WHERE id = ?', id);
    res.json({ ok: true });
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
  // اللوحة: هوية «غرفة تحكم» — شريط جانبي على الكمبيوتر وتبويبات أفقية على الموبايل،
  // أرقام بخط ثابت العرض، جداول كثيفة بعناوين لازقة، وفاتح وداكن.
  // كل الـIDs اللي بيستخدمها admin-panel.js زي ما هي؛ اللي اتغير الترتيب والشكل بس.
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow">
<meta name="color-scheme" content="light dark">
<title>لوحة الإدارة · وصلة</title>
<style>
@font-face{font-family:Cairo;font-weight:400;font-display:swap;src:url(/fonts/cairo-arabic-400-normal.woff2) format("woff2")}
@font-face{font-family:Cairo;font-weight:700;font-display:swap;src:url(/fonts/cairo-arabic-700-normal.woff2) format("woff2")}
:root{--bg:#f4f5f7;--side:#ffffff;--card:#ffffff;--line:#e3e6eb;--line2:#eef0f3;--ink:#14181f;--muted:#5d6675;--acc:#1f6feb;--acc-ink:#fff;--acc-soft:#e8f0fe;--ok:#1a7f4b;--err:#b42318;--err-soft:#fdecea;--field:#f7f8fa;--th:#f8f9fb;color-scheme:light}
html[data-mode="dark"]{--bg:#0d1117;--side:#11161e;--card:#151b24;--line:#263040;--line2:#1c2430;--ink:#e6ebf2;--muted:#94a0b2;--acc:#5b9dff;--acc-ink:#071226;--acc-soft:#14233d;--ok:#4cc38a;--err:#ff8a80;--err-soft:#3a1715;--field:#0f141b;--th:#121821;color-scheme:dark}
@media (prefers-color-scheme:dark){html:not([data-mode="light"]){--bg:#0d1117;--side:#11161e;--card:#151b24;--line:#263040;--line2:#1c2430;--ink:#e6ebf2;--muted:#94a0b2;--acc:#5b9dff;--acc-ink:#071226;--acc-soft:#14233d;--ok:#4cc38a;--err:#ff8a80;--err-soft:#3a1715;--field:#0f141b;--th:#121821;color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 Cairo,system-ui,"Segoe UI",Tahoma,sans-serif;-webkit-text-size-adjust:100%}
.shell{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto 1fr;min-height:100vh}
.side{position:sticky;top:0;z-index:5;background:var(--side);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:10px;padding:12px 16px 4px}
.brand .mk{width:34px;height:34px;border-radius:10px;background:var(--acc);color:var(--acc-ink);display:grid;place-items:center;font-weight:700}
.brand b{font-size:16px}.brand small{display:block;color:var(--muted);font-size:12px;line-height:1.2}
.nav{display:flex;gap:4px;overflow-x:auto;padding:8px 10px 10px;scrollbar-width:none}
.nav::-webkit-scrollbar{display:none}
.nav button{flex:none;min-height:44px;padding:0 14px;border-radius:10px;background:transparent;color:var(--muted);border:0;font:inherit;font-weight:700;font-size:14px;cursor:pointer;display:flex;align-items:center;gap:8px;white-space:nowrap;transition:background .15s,color .15s}
.nav button svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
.nav button[aria-selected="true"]{background:var(--acc-soft);color:var(--acc)}
.nav button:hover{color:var(--ink)}
.nav .pill{min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:var(--err);color:#fff;font-size:12px;line-height:20px;text-align:center}
.nav .pill[hidden]{display:none}
.side-foot{display:none}
.main{min-width:0;padding:16px 14px 40px}
.bar{display:flex;align-items:center;gap:8px;margin-bottom:14px;flex-wrap:wrap}
.bar h1{font-size:20px;margin:0;flex:1 1 auto}
.bar small#msg{flex-basis:100%;color:var(--muted);font-size:13px;min-height:1.2em;order:9}
.pane{display:none}.pane.on{display:block}
h2{font-size:14px;margin:22px 0 8px;color:var(--muted);font-weight:700;letter-spacing:.2px}
.pane > h2:first-child{margin-top:4px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 14px 12px;display:flex;flex-direction:column;gap:2px}
.stat b{font-size:26px;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:-.5px}
.stat span{color:var(--muted);font-size:13px}
.stat:first-child{background:var(--acc);border-color:var(--acc);color:var(--acc-ink)}.stat:first-child span{color:inherit;opacity:.85}
.box{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:12px}
table{width:100%;max-width:100%;border-collapse:separate;border-spacing:0;background:var(--card);border:1px solid var(--line);border-radius:14px;display:block;overflow:auto;max-height:70vh}
th,td{padding:9px 12px;text-align:start;border-bottom:1px solid var(--line2);font-size:13.5px;vertical-align:middle}
th{position:sticky;top:0;background:var(--th);color:var(--muted);font-weight:700;font-size:12.5px;z-index:1;white-space:nowrap}
tr:last-child td{border-bottom:0}
td:first-child{color:var(--muted);font-variant-numeric:tabular-nums}
tbody tr:hover td,table tr:hover td{background:color-mix(in srgb,var(--acc) 5%,transparent)}
input,button,select,textarea{font:inherit}
input,select,textarea{background:var(--field);border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:9px 12px;max-width:100%;min-height:44px;font-size:16px}
input:focus,select:focus,textarea:focus{outline:2px solid var(--acc);outline-offset:1px;border-color:transparent}
button{background:var(--acc);border:0;color:var(--acc-ink);border-radius:10px;padding:0 16px;min-height:44px;cursor:pointer;font-weight:700;font-size:14px}
button:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
button.ghost{background:transparent;color:var(--ink);border:1px solid var(--line)}
button.danger{background:var(--err-soft);color:var(--err)}
img.thumb{width:40px;height:40px;border-radius:9px;object-fit:cover;display:block;background:var(--line)}
.thumb-none{width:40px;height:40px;border-radius:9px;display:grid;place-items:center;background:var(--line);font-size:16px;opacity:.8}
.expired{color:var(--err);font-weight:700}
.citem{display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 2px;border-bottom:1px solid var(--line2)}
.cmain{min-width:0}
.chead{font-size:13px;color:var(--muted)}
.ctext{font-size:14px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cmeta{font-size:12px;color:var(--muted);margin-top:2px}
.citem .danger{white-space:nowrap}
button.mini{min-height:36px;padding:0 10px;font-size:12.5px;border-radius:8px}
td button{min-height:36px;padding:0 12px;font-size:13px}
select.mini{min-height:36px;padding:4px 8px;font-size:14px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
.row input{flex:1 1 200px}
small{color:var(--muted)}.err{color:var(--err);font-size:13px;min-height:1.2em;margin:6px 0 0}
.chip{display:inline-flex;gap:6px;align-items:center;background:var(--field);border:1px solid var(--line);border-radius:999px;padding:2px 4px 2px 10px;font-size:13px}
details{margin-top:8px}summary{cursor:pointer;color:var(--muted);font-size:13.5px;padding:8px 0;min-height:44px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.code b,code.code{letter-spacing:1px;color:var(--acc);font-family:ui-monospace,Menlo,monospace}
.code button{margin-inline-start:6px}
.hint{color:var(--muted);font-size:13px}
.p-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:0 0 12px}
.p-head p{margin:0;color:var(--muted);font-size:13.5px}
.mode{width:44px;padding:0;background:transparent;color:var(--ink);border:1px solid var(--line)}
.mode svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
@media (min-width:900px){
  .shell{grid-template-columns:236px minmax(0,1fr);grid-template-rows:auto}
  .side{height:100vh;border-bottom:0;border-inline-end:1px solid var(--line);display:flex;flex-direction:column}
  .brand{padding:18px 18px 10px}
  .nav{flex-direction:column;overflow:visible;padding:8px 12px;flex:1}
  .nav button{width:100%}
  .side-foot{display:block;padding:12px 18px;color:var(--muted);font-size:12px;border-top:1px solid var(--line)}
  .main{padding:24px 32px 48px;max-width:1240px}
  .grid{grid-template-columns:repeat(4,minmax(0,1fr))}
  .bar h1{font-size:24px}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body>
<div class="shell">
<aside class="side">
  <div class="brand"><span class="mk">و</span><div><b>إدارة وصلة</b><small>للمسؤولين بس</small></div></div>
  <nav class="nav" role="tablist" aria-label="أقسام اللوحة">
    <button type="button" role="tab" data-pane="overview" aria-selected="true"><svg viewBox="0 0 24 24"><path d="M4 13h6V4H4zM14 20h6v-9h-6zM14 4v4h6V4zM4 20h6v-4H4z"/></svg>نظرة عامة</button>
    <button type="button" role="tab" data-pane="people" aria-selected="false"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.5A6.5 6.5 0 0 1 21.5 20"/></svg>المستخدمون</button>
    <button type="button" role="tab" data-pane="content" aria-selected="false"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 15l5-5 4 4 3-3 6 6"/></svg>المحتوى</button>
    <button type="button" role="tab" data-pane="reports" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg>البلاغات <span id="repCount" class="pill" hidden></span></button>
    <button type="button" role="tab" data-pane="groups" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4z"/></svg>الجروبات</button>
    <button type="button" role="tab" data-pane="greet" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4zM16 9a4 4 0 0 1 0 6"/></svg>التحية</button>
    <button type="button" role="tab" data-pane="audit" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M8 4h11v16H5V7zM8 4v3H5M9 12h6M9 16h6"/></svg>السجل</button>
    <button type="button" role="tab" data-pane="tools" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M14.5 6.5a4 4 0 0 0-5.6 5.1L3.5 17v3.5H7l5.4-5.4a4 4 0 0 0 5.1-5.6l-2.6 2.6-2.4-.6-.6-2.4z"/></svg>الأدوات</button>
  </nav>
  <div class="side-foot">أي تعديل من هنا بيتسجل في «السجل» باسم اللي عمله.</div>
</aside>
<main class="main">
<div class="bar"><h1 id="paneTitle">نظرة عامة</h1>
  <button class="ghost" id="reload" type="button">تحديث</button>
  <button class="mode" id="modeBtn" type="button" aria-label="فاتح أو داكن"><svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg></button>
  <small id="msg" role="status"></small></div>

<section class="pane on" data-pane="overview">
  <div class="grid" id="stats"></div>
  <h2>النسخة الاحتياطية</h2>
  <div class="box"><div class="row"><button id="bkRun" type="button">اعمل نسخة دلوقتي</button><span class="hint" id="bkState">بنشوف آخر نسخة…</span></div></div>
</section>

<section class="pane" data-pane="people">
  <div class="row"><input id="q" type="search" placeholder="ابحث باسم المستخدم" aria-label="ابحث باسم المستخدم"></div>
  <div id="users"></div>
</section>

<section class="pane" data-pane="content">
  <h2>المحتوى لكل حساب</h2><div id="contentCounts"></div>
  <h2>القصص</h2><div id="stories"></div>
  <h2>المنشورات العادية</h2><div id="posts"></div>
  <h2>الريلز</h2><div id="reels"></div>
</section>

<section class="pane" data-pane="reports">
  <div class="p-head"><p>بلاغات الأعضاء على الحسابات والمنشورات والتعليقات. المفتوح الأول، وبعده آخر اللي اتقفل.</p></div>
  <div id="reports"></div>
</section>

<section class="pane" data-pane="groups">
  <h2>الجروبات السرية</h2>
  <div class="box"><div class="row"><input id="secretName" placeholder="اسم الجروب السري"><button id="mkSecret" type="button">اعمل جروب سري</button></div>
  <div class="row" id="newLink"></div></div>
  <div id="secret"></div>
  <h2>كل الجروبات</h2><div id="groups"></div>
</section>

<section class="pane" data-pane="greet">
<div class="box">
  <p class="hint">التحية: «دي تحية لعمك مورا». اللي تتبعتله مش هيقدر يدخل التطبيق غير لما يسمع المقطع كامل، أول فتحة بعد الإرسال.</p>
  <div class="row">
    <select id="gMode"><option value="all">كل الموجودين على المنصة</option><option value="one">مستخدم واحد</option><option value="many">أكتر من مستخدم</option></select>
    <input id="gName" placeholder="اسم المستخدم" style="min-width:180px;display:none">
    <input id="gText" placeholder="نص التحية" value="دي تحية لعمك مورا" style="min-width:240px">
  </div>
  <div class="row"><button id="gCheck" class="ghost" type="button">هات العدد</button><button id="gSend" type="button">ابعت التحية</button></div>
  <div id="gPick" style="max-height:240px;overflow:auto"></div>
  <p class="err" id="gMsg"></p>
  <details><summary>الإرسالات السابقة (مين سمع ومين لسه)</summary><div id="gSends"></div></details>
</div>
</section>

<section class="pane" data-pane="audit">
  <div class="p-head"><p>آخر ٢٠٠ إجراء اتعمل من اللوحة: مين، إمتى، وإيه النتيجة.</p></div>
  <div id="audit"></div>
</section>

<section class="pane" data-pane="tools">
  <h2>تحدي المليون</h2>
  <div class="box"><p id="millionBankState" class="hint" role="status">بنشوف حالة بنك الأسئلة…</p>
    <label for="millionBankFile">ملف بنك الأسئلة الخاص (JSON)</label>
    <div class="row"><input id="millionBankFile" type="file" accept="application/json,.json" disabled>
    <button id="millionBankSend" type="button" disabled>استورد الدفعة</button></div>
  </div>
  <h2>قياس سحب تيك توك</h2><div class="box" id="probe"></div>
</section>
</main>
</div>
<script src="/a/${encodeURIComponent(String(token))}/panel.js" defer></script>
</body></html>`;
}

module.exports = { mount };
