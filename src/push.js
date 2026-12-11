'use strict';
// Web Push for the browser path only. One row per device endpoint, sender name and nothing else:
// real chats store ciphertext the server cannot read, so a push can never carry the message text.
const crypto = require('crypto');
const fcm = require('./fcm');

let webpush = null;
try { webpush = require('web-push'); } catch (e) { webpush = null; }

function mount(app, { db, requireUser, sockets, log, sessionHashOf }) {
  const sidOf = (req) => (typeof sessionHashOf === 'function' ? sessionHashOf(req) : null) || null;
  // توكن أو اشتراك مملوك لحساب تاني: مينفعش ياخده غير لو الجلسة اللي سجّلته خلصت.
  // صفوف قديمة من غير جلسة: بتتنقل بس لو صاحبها مالوش أي جلسة شغالة.
  function heldByOther(row, myId) {
    if (!row || row.user_id === myId) return false;
    if (row.session_hash) return !!db.get('SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?', row.session_hash, Date.now());
    return !!db.get('SELECT 1 FROM sessions WHERE user_id = ? AND expires_at > ?', row.user_id, Date.now());
  }
  db.run(`CREATE TABLE IF NOT EXISTS push_subs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    ua TEXT,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER
  )`);
  db.run('CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs(user_id)');
  db.run('CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)');

  const getSet = (k) => { const r = db.get('SELECT value FROM app_settings WHERE key = ?', k); return r ? r.value : null; };
  const putSet = (k, v) => db.run('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, v);

  // VAPID: the env pair wins; otherwise one pair is generated once and kept in the database,
  // so a restart or a redeploy keeps the same key and existing subscriptions stay valid.
  let pub = process.env.VAPID_PUBLIC || getSet('vapid_public');
  let priv = process.env.VAPID_PRIVATE || getSet('vapid_private');
  if (webpush && (!pub || !priv)) {
    const pair = webpush.generateVAPIDKeys();
    pub = pair.publicKey; priv = pair.privateKey;
    putSet('vapid_public', pub); putSet('vapid_private', priv);
  }
  const subject = process.env.VAPID_SUBJECT || 'mailto:push@wasla.local';
  const enabled = !!(webpush && pub && priv);
  if (enabled) webpush.setVapidDetails(subject, pub, priv);
  else if (log) log('push disabled: web-push module or VAPID keys missing');

  app.get('/api/push/key', (req, res) => {
    if (!enabled) return res.status(503).json({ error: 'push_off' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ key: pub });
  });

  app.post('/api/push/subscribe', requireUser, (req, res) => {
    if (!enabled) return res.status(503).json({ error: 'push_off' });
    const s = (req.body && req.body.subscription) || {};
    const keys = s.keys || {};
    const endpoint = typeof s.endpoint === 'string' && /^https:\/\/[^\s]{8,900}$/.test(s.endpoint) ? s.endpoint : '';
    const p256dh = typeof keys.p256dh === 'string' && keys.p256dh.length >= 20 && keys.p256dh.length <= 200 ? keys.p256dh : '';
    const auth = typeof keys.auth === 'string' && keys.auth.length >= 8 && keys.auth.length <= 100 ? keys.auth : '';
    if (!endpoint || !p256dh || !auth) return res.status(400).json({ error: 'bad_sub' });
    const ua = String(req.headers['user-agent'] || '').slice(0, 200);
    if (heldByOther(db.get('SELECT user_id, session_hash FROM push_subs WHERE endpoint = ?', endpoint), req.me.id)) return res.status(409).json({ error: 'token_in_use' });
    db.run(`INSERT INTO push_subs (user_id, endpoint, p256dh, auth, ua, created_at, last_used_at, session_hash) VALUES (?,?,?,?,?,?,NULL,?)
            ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, session_hash = excluded.session_hash`,
      req.me.id, endpoint, p256dh, auth, ua, Date.now(), sidOf(req));
    res.json({ ok: true });
  });

  app.post('/api/push/unsubscribe', requireUser, (req, res) => {
    const endpoint = String((req.body && req.body.endpoint) || '');
    if (endpoint) db.run('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?', endpoint, req.me.id);
    res.json({ ok: true });
  });

  // FCM tokens for the Android app. Same idea as the browser rows: one row per device, and one
  // place (dropToken) where a token that FCM says is dead gets removed.
  db.run(`CREATE TABLE IF NOT EXISTS device_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL,
    app TEXT,
    ua TEXT,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  )`);
  db.run('CREATE INDEX IF NOT EXISTS device_tokens_user ON device_tokens(user_id)');
  // عمود إضافي بس (مفيش حذف): الجلسة اللي سجّلت التوكن/الاشتراك.
  for (const t of ['device_tokens', 'push_subs']) {
    const cols = db.all(`PRAGMA table_info(${t})`).map((c) => c.name);
    if (!cols.includes('session_hash')) db.run(`ALTER TABLE ${t} ADD COLUMN session_hash TEXT`);
  }
  // الخروج من جهاز بيفك ربط الإشعارات بتاعته، عشان اللي يدخل بعده على نفس الجهاز ياخدها.
  function releaseSession(hash) {
    if (!hash) return;
    db.run('DELETE FROM device_tokens WHERE session_hash = ?', hash);
    db.run('DELETE FROM push_subs WHERE session_hash = ?', hash);
  }

  const PLATFORMS = new Set(['android', 'ios']);
  const countTokens = (userId) => db.get('SELECT COUNT(*) AS n FROM device_tokens WHERE user_id = ?', userId).n;
  function dropToken(token, userId) {
    if (!token) return 0;
    if (userId) return db.run('DELETE FROM device_tokens WHERE token = ? AND user_id = ?', token, userId).changes;
    return db.run('DELETE FROM device_tokens WHERE token = ?', token).changes;
  }

  // FCM: مفتاح حساب الخدمة من البيئة بس. من غيره كل حاجة بترجع offline زي الأول.
  const fcmOn = fcm.init(log);
  const hasTokens = (userId) => !!userId && db.get('SELECT COUNT(*) AS n FROM device_tokens WHERE user_id = ?', userId).n > 0;

  // بيرن على كل أجهزة المستخدم (رسالة data بس). بيرجع {sent, dead, failed} أو {skipped}.
  function sendToDevices(userId, data, opts) {
    if (!fcmOn || !userId) return Promise.resolve({ skipped: 'off' });
    const rows = db.all('SELECT token FROM device_tokens WHERE user_id = ?', userId);
    if (!rows.length) return Promise.resolve({ skipped: 'no_tokens' });
    return fcm.send(rows.map((r) => r.token), data, opts)
      .then((r) => { for (const t of r.dead) dropToken(t); if (r.failed.length && log) log('fcm: ' + r.failed.length + ' failed, first ' + r.failed[0].status + ' ' + r.failed[0].error); return r; })
      .catch((e) => { if (log) log('fcm send failed ' + String((e && e.message) || e).slice(0, 140)); return { failed: true }; });
  }
  // الاسم القديم، المكالمات بتستعمله.
  const sendCallData = sendToDevices;

  // The app registers its FCM token after sign-in; the sending side lives in sendCallData above.
  app.post('/api/push/register', requireUser, (req, res) => {
    const b = (req.body && typeof req.body === 'object') ? req.body : {};
    const token = typeof b.token === 'string' ? b.token.trim() : '';
    const platform = typeof b.platform === 'string' ? b.platform.trim().toLowerCase() : '';
    const appv = typeof b.app === 'string' ? b.app.trim().slice(0, 20) : '';
    if (!/^[A-Za-z0-9_:.\-]{20,400}$/.test(token)) return res.status(400).json({ error: 'bad_token' });
    if (!PLATFORMS.has(platform)) return res.status(400).json({ error: 'bad_platform' });
    const ua = String(req.headers['user-agent'] || '').slice(0, 200);
    const now = Date.now();
    if (heldByOther(db.get('SELECT user_id, session_hash FROM device_tokens WHERE token = ?', token), req.me.id)) return res.status(409).json({ error: 'token_in_use' });
    db.run(`INSERT INTO device_tokens (user_id, token, platform, app, ua, created_at, last_seen_at, session_hash) VALUES (?,?,?,?,?,?,?,?)
            ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform, app = excluded.app, ua = excluded.ua, last_seen_at = excluded.last_seen_at, session_hash = excluded.session_hash`,
      req.me.id, token, platform, appv, ua, now, now, sidOf(req));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, devices: countTokens(req.me.id) });
  });

  app.post('/api/push/unregister', requireUser, (req, res) => {
    const token = typeof (req.body && req.body.token) === 'string' ? req.body.token.trim() : '';
    if (token) dropToken(token, req.me.id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, devices: countTokens(req.me.id) });
  });

  app.get('/api/push/state', requireUser, (req, res) => {
    const n = db.get('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?', req.me.id).n;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ enabled, devices: n, tokens: countTokens(req.me.id), fcm: fcmOn });
  });

  // The socket is the in-app path: if it delivered the message, no push is sent for it.
  const hasLiveSocket = (userId) => {
    const set = sockets.get(userId);
    if (!set) return false;
    for (const ws of set) if (ws.readyState === 1) return true;
    return false;
  };

  // رسالة خاصة: المتصفح بياخد Web Push، وتطبيق الأندرويد بياخد رسالة FCM (data بس).
  // نص الرسالة مشفّر ومش بيسيب الجهاز، فالإشعار بيقول «بعتلك رسالة» وبس.
  function afterMessage(toId, fromUser, opts) {
    if (!toId) return;
    if (hasLiveSocket(toId)) return;
    const uname = String((fromUser && fromUser.username) || '').replace(/^@/, '');
    if (fcmOn) {
      sendToDevices(toId, {
        t: 'msg',
        u: uname,
        id: String((opts && opts.msgId) || ''),
        title: String((fromUser && fromUser.name) || ('@' + uname)),
      }, { ttlSeconds: 86400, priority: 'high', collapseKey: 'dm_' + ((fromUser && fromUser.id) || uname || 'x') });
    }
    if (!enabled) return;
    const subs = db.all('SELECT id, endpoint, p256dh, auth FROM push_subs WHERE user_id = ?', toId);
    if (!subs.length) return;
    const payload = JSON.stringify({
      title: (fromUser && fromUser.name) || ('@' + uname),
      body: 'بعتلك رسالة',
      url: '/?tab=chat' + (uname ? '&u=' + encodeURIComponent(uname) : ''),
      tag: 'dm:' + ((fromUser && fromUser.id) || uname || 'x'),
    });
    for (const s of subs) {
      Promise.resolve()
        .then(() => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'high' }))
        .then(() => db.run('UPDATE push_subs SET last_used_at = ? WHERE id = ?', Date.now(), s.id))
        .catch((err) => {
          const code = (err && (err.statusCode || err.status)) || 0;
          if (code === 404 || code === 410) db.run('DELETE FROM push_subs WHERE id = ?', s.id);
          else if (log) log('push send failed ' + code + ' ' + String((err && err.message) || err).slice(0, 120));
        });
    }
  }

  // مكالمة لمتصفح مقفول: إشعار «بيتصل بيك» بيفتح شيت الرنين (مش قبول أوتوماتيك)،
  // ولما الرنة تخلص من غير رد بيتبدل بنفس الـtag لـ«مكالمة فائتة». مفيش أي محتوى غير اسم المتصل.
  const hasWebSubs = (userId) => !!(enabled && userId) && db.get('SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?', userId).n > 0;
  function webSend(userId, payload, ttl) {
    if (!enabled || !userId) return;
    const subs = db.all('SELECT id, endpoint, p256dh, auth FROM push_subs WHERE user_id = ?', userId);
    const body = JSON.stringify(payload);
    for (const s of subs) {
      Promise.resolve()
        .then(() => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: ttl, urgency: 'high' }))
        .then(() => db.run('UPDATE push_subs SET last_used_at = ? WHERE id = ?', Date.now(), s.id))
        .catch((err) => {
          const code = (err && (err.statusCode || err.status)) || 0;
          if (code === 404 || code === 410) db.run('DELETE FROM push_subs WHERE id = ?', s.id);
          else if (log) log('push call failed ' + code);
        });
    }
  }
  function webCall(userId, call) {
    const u = String((call && call.from && call.from.username) || '').replace(/^@/, '');
    const name = String((call && call.from && call.from.name) || ('@' + u));
    const audio = call && call.kind === 'audio';
    webSend(userId, {
      title: name,
      body: audio ? 'بيتصل بيك… مكالمة صوتية' : 'بيتصل بيك… مكالمة فيديو',
      url: '/?tab=chat&u=' + encodeURIComponent(u) + '&ring=' + encodeURIComponent(String(call.id)) + '&video=' + (audio ? '0' : '1'),
      tag: 'call:' + call.id,
      call: true,
    }, 45);
  }
  // قفل إشعار المكالمة على المتصفح لما المكالمة تخلص (قبول/رفض/إلغاء/مهلة)
  function webCallEnd(userId, call) {
    const id = String((call && call.id) || '');
    webSend(userId, { t: 'call_end', call: id, tag: 'call:' + id }, 0);
  }
  function webCallMissed(userId, call) {
    const u = String((call && call.from && call.from.username) || '').replace(/^@/, '');
    webSend(userId, {
      title: String((call && call.from && call.from.name) || ('@' + u)),
      body: 'مكالمة فائتة',
      url: '/?tab=chat&u=' + encodeURIComponent(u),
      tag: 'call:' + call.id,
    }, 86400);
  }

  // رسالة جروب: كل عضو مش متصل بالسوكيت بياخد FCM (data بس). مفيش Web Push للجروبات.
  function afterGroupMessage(groupId, info) {
    if (!fcmOn || !groupId) return;
    const g = db.get('SELECT id, name FROM chat_groups WHERE id = ?', groupId);
    if (!g) return;
    const from = (info && info.from) || {};
    const uname = String(from.username || '').replace(/^@/, '');
    const members = db.all('SELECT user_id FROM group_members WHERE group_id = ? AND pending = 0', groupId);
    for (const m of members) {
      if (!m.user_id || m.user_id === from.id) continue;
      if (hasLiveSocket(m.user_id)) continue;
      sendToDevices(m.user_id, {
        t: 'gmsg',
        g: String(groupId),
        u: uname,
        id: String((info && info.msgId) || ''),
        title: String(g.name || ''),
      }, { ttlSeconds: 86400, priority: 'high', collapseKey: 'g_' + groupId });
    }
  }

  return { enabled, releaseSession, afterMessage, afterGroupMessage, dropToken, hasTokens, hasWebSubs, webCall, webCallEnd, webCallMissed, sendCallData, sendToDevices, fcmOn, fcmSource: fcm.source(), lastFcm: fcm.lastSend };
}

module.exports = { mount };

