'use strict';
// وصلة: HTTP API + WebSocket chat server. Serves the client from ./public.
const http = require('http');
const https = require('https');
const net = require('net');
const fs = require('fs');
const zlib = require('zlib');
const dns = require('dns');
const path = require('path');
const { titleOf: TITLE_OF } = require('./src/titles');
const videoHosts = require('./src/video-hosts');
const cloudinaryHost = require('./src/video-hosts/cloudinary');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer, WebSocket } = require('ws');
const fc12 = require('./src/fc12-rooms.js');
const drawGuess = require('./src/games/draw-guess.js');
const redLight = require('./public/games/rlg12/rooms.js');
const bustan = require('./src/games/bustan');
const airlines = require('./src/games/airlines');
const crew = require('./src/games/crew');
const delivery = require('./src/games/delivery');
const million = require('./src/games/million');
const gamesWallet = require('./src/games/wallet-api');
const shop = require('./src/shop');
const globalBoard = require('./src/games/global-board');
const casualGames = require('./src/games/casual');
const { openDatabase } = require('./src/db');
const { hashPassword, verifyPassword, newToken, tokenHash, makeLimiter } = require('./src/auth');
const videoFormat = require('./src/video-format');
const configSigning = require('./src/config-signing');
const { cleanUsername, validUsername, validPassword, cleanName, cleanText, cleanBody, cleanCode, cleanEmail, cleanPhone, cleanCipher, cleanCipherAlbum, cleanKeyJson } = require('./src/validate');
const uploads = require('./src/uploads');
const mail = require('./src/mail');
const accounts = require('./src/accounts');
const { notFound } = require('./src/not-found');
const postTags = require('./src/tags');
const { ZynexProvider, ZynexError } = require('./src/zynex');
const botIntake = require('./src/bot-intake');
const apkJobs = require('./src/apk-jobs');
const botLink = require('./src/bot-link');

// ---------- config (see .env.example) ----------
const PORT = Number(process.env.PORT) || 3000;
// Hosts like "[::]" (brackets included) are accepted; anything that is not a bare IP falls back to Node's default.
const HOST_IP = (process.env.HOST || '').trim().replace(/^\[(.*)\]$/, '$1');
const HOST = net.isIP(HOST_IP) ? HOST_IP : '';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
// Photos live here (gitignored). Free hosts may wipe local disks: see README for a persistent disk.
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
const SESSION_DAYS = Math.min(30, Math.max(1, Number(process.env.SESSION_DAYS) || 30));
const SESSION_MS = SESSION_DAYS * 86400000;
const IS_PROD = process.env.NODE_ENV === 'production';
const COOKIE_SECURE = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === '1' : IS_PROD;
const BOT_ENABLED = process.env.BOT_ENABLED !== '0';
// مفتاح ردود الموديل: مقفول افتراضيًا لحد ما مسار ZYNEX يتظبط. وهو مقفول، المساعد
// بيرد بسطر واحد إنه بيتحدّث، ومن غير أي استدعاء للموديل. تشغيله: BOT_ANSWERS_ENABLED=1
const BOT_ANSWERS_ENABLED = process.env.BOT_ANSWERS_ENABLED === '1';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const COOKIE = 'wasla_sid';
const BOT_USER = 'wasla_bot';
// الاسم الظاهر للمساعد. الحساب نفسه (wasla_bot) مايتغيرش عشان المحادثات والصلاحيات تفضل زي ما هي.
const BOT_NAME = String(process.env.BOT_NAME || '').trim() || 'ZYNEX';
const RESERVED = new Set([BOT_USER, 'admin', 'system']);
// Only this account can publish tracks to the shared Wasla music library.
// Set MUSIC_ADMIN_USERNAME on Railway to the owner's account username.
const MUSIC_ADMIN_USERNAME = cleanUsername(process.env.MUSIC_ADMIN_USERNAME || 'admin');

// مين مسموح له ينشر لينك تيك توك في الاستكشاف: حسابين المالك بس.
// التحقق هنا على السيرفر، وإخفاء الزرار في الواجهة مش الحماية.
const TIKTOK_LINK_USERS = new Set(String(process.env.TIKTOK_LINK_USERS || 'phdgxt4,phdgxt')
  .split(',').map(s => String(s || '').trim().toLowerCase().replace(/^@/, '')).filter(Boolean));
const canTiktokLink = u => !!u && TIKTOK_LINK_USERS.has(String(u).toLowerCase());

const db = openDatabase(path.join(DATA_DIR, 'wasla.db'));
videoHosts.init(db); // حسابات كلاوديناري: بتتقرا من البيئة وبتتضاف لوحدها
// Accounts that existed before this release start their inactivity clock now.
accounts.backfillActivity(db, Date.now());
const log = (...a) => console.log(new Date().toISOString(), ...a);
const BOOT_AT = new Date().toISOString();

// كل مسار بيرفع ملف على الديسك بيعدّي من storage: مساحة فاضية، وسقف لكل حساب، وسقف للسيرفر كله.
// والرفع الكبير (فيديو/صوت) بيعدّي من uploadGate: عدد محدود في نفس اللحظة عشان الرام ما تتاكلش.
// الاتنين بيتعملوا بدري قبل أي راوت، عشان أي راوت يقدر يستعملهم وقت التسجيل.
const storage = require('./src/storage').create({ db, dir: path.resolve(UPLOAD_DIR), log });
const uploadGate = require('./src/uploadGate').create();
setImmediate(() => { try { storage.reconcile(); } catch (e) { log('storage reconcile failed:', (e && e.message) || e); } });

// Expired sessions are dropped at boot.
db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
// Greeting rows for accounts that no longer exist. The account delete removes its own rows now
// (src/accounts.js); this clears what earlier deletions left behind. Nothing valid can match it.
// Guarded on purpose: during a deploy the outgoing process can still hold the write lock, and a
// cleanup must never be the reason a boot fails. If it is skipped, the next boot runs it again.
try { db.run('DELETE FROM greetings WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = greetings.user_id)'); } catch (e) { log('greetings sweep: ' + e.message); }

// إشعار "رقم الهاتف اختياري": بيتعرض مرة واحدة للحسابات اللي كانت موجودة قبل النسخة دي.
// اللحظة اللي بتتسجل هنا أول تشغيل هي الحد الفاصل، ومحفوظة في القاعدة عشان ما تتغيرش مع كل نشر:
// أي حساب اتفتح بعديها (تسجيل جديد) مش بيشوف الإشعار، لأن فورم التسجيل نفسه فيه خانة الهاتف.
// الحفظ في try: نفس سبب التنضيف اللي فوق، إعداد مش المفروض يوقف البوت.
try {
  db.run("CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)");
  const phoneCut = db.get("SELECT value FROM app_settings WHERE key = 'phone_notice_cutoff'");
  if (!phoneCut) db.run("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('phone_notice_cutoff', ?)", String(Date.now()));
} catch (e) { log('phone notice cutoff: ' + ((e && e.message) || 'unknown')); }

// الوسوم: المنشورات القديمة اللي فيها # بتتسجل في جدول الوسوم مرة واحدة بعد التحديث.
const tagsBackfilled = postTags.backfillTags(db);
if (tagsBackfilled) log('tags: backfilled ' + tagsBackfilled + ' hashtags from older posts');

// Backfill old photo layout metadata, without changing the original uploads.
const imageVariants = require('./src/image-variants');
const photoDimensions = require('./src/photo-dimensions').backfillPhotoDimensions(db, UPLOAD_DIR);
if (photoDimensions.scanned) log('photo dimensions:', JSON.stringify(photoDimensions));

// ---------- rate limits ----------
const loginByUser = makeLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });
const loginByIp = makeLimiter({ limit: 40, windowMs: 15 * 60 * 1000 });
// اسم + جهاز: ٥ محاولات غلط وبعدها الطلب بيترفض قبل ما الباسورد يتراجع أصلاً (التخمين بيقف فعلاً).
const loginByPair = makeLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });
// سقف للاسم من كل الأجهزة مع بعض: هجوم موزّع على IPs كتير بيقف عند ٥٠ محاولة غلط.
const LOGIN_USER_CAP = 50;
// الجهاز الموثوق (دخل قبل كده بنجاح): ١٠ محاولات غلط لكل جهاز في ربع ساعة، ومش بيتأثر بحظر الاسم أو المكان.
const loginByDevice = makeLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
const TD_COOKIE = 'wasla_td';
const TD_MAX_AGE = 365 * 24 * 3600;
// عدّاد عام مش مربوط بأي IP: لو السيرفر كله شاف أكتر من ٣٠٠ فشل في ربع ساعة، الحدود بتضيق للنص.
const loginFailAll = makeLimiter({ limit: 300, windowMs: 15 * 60 * 1000 });
const signupByIp = makeLimiter({ limit: 20, windowMs: 60 * 60 * 1000 });
const codeByUser = makeLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });   // code requests per member
const codeTryByUser = makeLimiter({ limit: 5, windowMs: 10 * 60 * 1000 }); // wrong code tries
const resetByIp = makeLimiter({ limit: 10, windowMs: 60 * 60 * 1000 });
const linkByIp = makeLimiter({ limit: 10, windowMs: 60 * 60 * 1000 });   // email-link code sends per IP
const confirmByIp = makeLimiter({ limit: 20, windowMs: 15 * 60 * 1000 }); // reset-code confirm attempts per IP
const reportByUser = makeLimiter({ limit: 5, windowMs: 60 * 60 * 1000 }); // reports per account
const reportByIp = makeLimiter({ limit: 25, windowMs: 60 * 60 * 1000 }); // reports per IP
const deleteByUser = makeLimiter({ limit: 5, windowMs: 15 * 60 * 1000 }); // account delete password tries
const postByUser = makeLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });
const uploadByUser = makeLimiter({ limit: 30, windowMs: 60 * 60 * 1000 });
// مساحة محجوزة على الفوليوم لقاعدة البيانات والنسخ: أي رفع بيقرّب المساحة الفاضية من الرقم ده بيترفض.
const FREE_RESERVE_BYTES = Number(process.env.FREE_RESERVE_BYTES) || 40 * 1024 * 1024;
// حساب الاستيراد بس هو اللي بياخد حدود أعلى، بمتغيرات بيئة، وبيرجع زي ما كان لما تتشال.
const IMPORT_ACCOUNT = String(process.env.IMPORT_ACCOUNT || '').trim().toLowerCase();
const importPostLimit = makeLimiter({ limit: Math.max(1, Number(process.env.IMPORT_POST_LIMIT || 20)), windowMs: 10 * 60 * 1000 });
const importUploadLimit = makeLimiter({ limit: Math.max(1, Number(process.env.IMPORT_UPLOAD_LIMIT || 30)), windowMs: 60 * 60 * 1000 });
const isImportAccount = (me) => !!IMPORT_ACCOUNT && String((me && me.username) || '').toLowerCase() === IMPORT_ACCOUNT;
const postLimiterFor = (me) => (isImportAccount(me) ? importPostLimit : postByUser);
const uploadLimiterFor = (me) => (isImportAccount(me) ? importUploadLimit : uploadByUser);
const commentByUser = makeLimiter({ limit: 40, windowMs: 10 * 60 * 1000 });
const likeByUser = makeLimiter({ limit: 120, windowMs: 10 * 60 * 1000 });
const saveByUser = makeLimiter({ limit: 120, windowMs: 10 * 60 * 1000 });
const nameByUser = makeLimiter({ limit: 10, windowMs: 60 * 60 * 1000 });
const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_MAX_TRIES = 5;
// الموعد النهائي لربط الإيميل: أي حساب لسه من غير إيميل مربوط بيتمسح بعده.
// الافتراضي الأحد 13 ديسمبر 2026 الساعة 2 الضهر بتوقيت القاهرة. MAIL_DEADLINE_AT بياخد أي تاريخ ISO
// (الاختبارات بتستعمله عشان تحرّك الساعة من غير ما تلمس الكود).
const MAIL_DEADLINE_AT = (() => {
  const fallback = Date.parse('2026-12-13T14:00:00+02:00');
  const t = Date.parse(String(process.env.MAIL_DEADLINE_AT || '').trim());
  return Number.isFinite(t) ? t : fallback;
})();
// الحسابات اللي بتتنط في المحو: البوت والحساب البديل للمحذوفين (بنية تحتية مش أشخاص)، ومعاهم mora موقوف مؤقتًا لحد ما صاحب الموقع يرد — مش إعفاء دائم.
const SWEEP_SKIP = new Set(['deleted-account', 'mora']);
const STORY_TTL_MS = 24 * 60 * 60 * 1000;
const STORY_MAX_ACTIVE = 30;
const STORY_IMAGE_MAX = 3 * 1024 * 1024;
const STORY_AUDIO_MAX = 5 * 1024 * 1024;
const STORY_AUDIO_RE = /^[a-f0-9]{32}\.aud$/;
const MUSIC_MAX = 20 * 1024 * 1024;
const MUSIC_RE = /^[a-f0-9]{32}\.mus$/;
const VOICE_MAX = 400 * 1024;       // encrypted voice note (60 s is about 150 KB)
const VOICE_RE = /^[a-f0-9]{32}\.bin$/;
const likeMsgByUser = makeLimiter({ limit: 300, windowMs: 10 * 60 * 1000 });
const voiceByUser = makeLimiter({ limit: 60, windowMs: 60 * 60 * 1000 });
const PHOTO_MAX = 1536 * 1024;      // the phone shrinks it to about 1 MB first
const photoByUser = makeLimiter({ limit: 40, windowMs: 60 * 60 * 1000 });
// حدود السبام: رسايل الشات لكل حساب (مش لكل اتصال) والمتابعة/إلغاء المتابعة.
const dmByUser = makeLimiter({ limit: 60, windowMs: 60 * 1000 });
// تكلفة Gemini محمية بسقف محافظ عام وبسقف لكل حساب، بالإضافة لحدود الرسائل العادية.
const botByUser = makeLimiter({ limit: 8, windowMs: 60 * 60 * 1000 });
const botGlobal = makeLimiter({ limit: 80, windowMs: 24 * 60 * 60 * 1000 });
const botConsentByUser = makeLimiter({ limit: 8, windowMs: 60 * 60 * 1000 });
const followByUser = makeLimiter({ limit: 60, windowMs: 60 * 60 * 1000 });
const pwChangeByUser = makeLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });
const REACTIONS = ['\u{1F44D}', '\u2764\uFE0F', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F64F}'];
const TIMERS = new Set([0, 86400, 604800]);   // disappearing messages: off, 24 h, 7 days
const SWEEP_MS = Number(process.env.SWEEP_MS) || 60 * 1000;

// ---------- bot account ----------
let botId = null;
async function ensureBot() {
  if (!BOT_ENABLED) return;
  const row = db.get('SELECT id, name FROM users WHERE username = ?', BOT_USER);
  if (row) {
    botId = row.id;
    // الاسم الظاهر بس هو اللي بيتظبط عند التشغيل؛ نفس الحساب ونفس جهات الاتصال.
    if (row.name !== BOT_NAME) db.run('UPDATE users SET name = ? WHERE id = ?', BOT_NAME, botId);
  } else {
    // Random password nobody knows: the bot cannot be logged into.
    const hash = await hashPassword(crypto.randomBytes(24).toString('hex') + 'a1');
    const info = db.run('INSERT INTO users (username, name, pass_hash, is_bot, created_at) VALUES (?, ?, ?, 1, ?)', BOT_USER, BOT_NAME, hash, Date.now());
    botId = Number(info.lastInsertRowid);
  }
  // Keep the existing bot contact and add newly registered members on restart.
  db.run('INSERT OR IGNORE INTO contacts (user_id, contact_id, created_at) SELECT id, ?, ? FROM users WHERE is_bot = 0', botId, Date.now());
  db.run('INSERT OR IGNORE INTO contacts (user_id, contact_id, created_at) SELECT ?, id, ? FROM users WHERE is_bot = 0', botId, Date.now());
}

// ---------- sessions ----------
function createSession(userId, ua) {
  const token = newToken();
  const now = Date.now();
  accounts.touchActivity(db, userId, now);
  db.run('INSERT INTO sessions (token_hash, user_id, expires_at, created_at, ua) VALUES (?, ?, ?, ?, ?)',
    tokenHash(token), userId, now + SESSION_MS, now, typeof ua === 'string' ? ua.slice(0, 120) : null);
  return token;
}
function userFromToken(token) {
  if (!token || typeof token !== 'string' || token.length > 100) return null;
  const row = db.get(
    'SELECT u.id, u.username, u.name, u.is_bot, u.must_verify, u.email_at, s.expires_at, s.token_hash AS session_hash FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
    tokenHash(token)
  );
  if (!row || row.expires_at < Date.now()) return null;
  return { id: row.id, username: row.username, name: row.name, isBot: !!row.is_bot, mustVerify: !!row.must_verify, emailAt: row.email_at || null, sessionHash: row.session_hash };
}
function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i > 0) {
      const key = part.slice(0, i).trim();
      const value = part.slice(i + 1).trim();
      try { out[key] = decodeURIComponent(value); } catch (_) { /* ignore malformed cookies */ }
    }
  });
  return out;
}
function setSessionCookie(res, token, remember = false) {
  const parts = [`${COOKIE}=${encodeURIComponent(token)}`, 'HttpOnly', 'Path=/', 'SameSite=Lax'];
  if (remember) parts.push(`Max-Age=${Math.floor(SESSION_MS / 1000)}`);
  if (COOKIE_SECURE) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
function clearSessionCookie(res) {
  const parts = [`${COOKIE}=`, 'HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=0'];
  if (COOKIE_SECURE) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
function currentUser(req) { return userFromToken(parseCookies(req.headers.cookie)[COOKIE]); }

const GATE_FREE = [/^\/api\/greeting/, /^\/api\/account\/email/, /^\/api\/account\/recovery-email$/, /^\/api\/me\b/, /^\/api\/logout/, /^\/api\/push/, /^\/api\/version/];
function requireUser(req, res, next) {
  const me = currentUser(req);
  if (!me) return res.status(401).json({ error: 'not_signed_in' });
  accounts.touchActivity(db, me.id);
  req.me = me;
  // حساب لسه ما أكدش إيميله لازم يقدر يمسح نفسه بنفس الباسورد زي أي حساب تاني.
  // من غير كده التسجيل المهجور بيفضل مقفول للأبد: البوابة بتمنعه من التطبيق ومن الحذف.
  const selfDelete = req.method === 'DELETE' && /^\/api\/account\/?$/.test(req.path);
  if (!selfDelete && /^\/api\//.test(req.path) && !GATE_FREE.some((re) => re.test(req.path))) {
    // بوابة الإيميل الأول: الحساب اللي اتولد بالتسجيل الجديد مش بيتستخدم قبل ما يأكد إيميله.
    if (me.mustVerify && !me.emailAt) return res.status(403).json({ error: 'email_unverified' });
    // بوابة التحية: الحساب مش بيتستخدم قبل ما يسمع التحية. السيرفر هو اللي بيقرر، مش المتصفح.
    const pend = db.get('SELECT id FROM greetings WHERE user_id = ? AND played_at IS NULL LIMIT 1', me.id);
    if (pend) return res.status(403).json({ error: 'greeting_required' });
  }
  next();
}

// ---------- sockets ----------
const sockets = new Map(); // userId -> Set<WebSocket>
function sendTo(userId, payload) {
  const set = sockets.get(userId);
  if (!set) return;
  const data = JSON.stringify(payload);
  for (const ws of set) if (ws.readyState === WebSocket.OPEN) ws.send(data);
}
// ---------- messages ----------
const MSG_SQL = `SELECT m.id, m.cid, m.text, m.ts, m.kind, m.file, m.enc, m.from_id, m.to_id, m.reply_to, m.bot_action_id, m.edited_at, m.deleted_at, m.expires_at, m.fwd_from, f.username AS from_u, t.username AS to_u, fu.username AS fwd_u,
  (SELECT COUNT(*) FROM message_likes ml WHERE ml.message_id = m.id) AS likes
  FROM messages m JOIN users f ON f.id = m.from_id JOIN users t ON t.id = m.to_id LEFT JOIN users fu ON fu.id = m.fwd_from`;
// Text is plain for the demo bot and ciphertext (enc = 1) for everyone else. The server cannot read enc messages.
// A deleted message keeps its place in the chat as an empty tombstone (no text, no file, no reactions).
const viewMsg = r => ({
  id: r.id, cid: r.cid, from: r.from_u, to: r.to_u, text: r.deleted_at ? '' : r.text, ts: r.ts,
  kind: r.kind || 'text', voice: r.file && !r.deleted_at ? '/api/voice/' + r.file : null,
  // ألبوم: كل صور الرسالة بالترتيب، وكل واحدة بتتفك بمفتاحها اللي جوه نص الرسالة المشفر.
  photos: r.kind === 'photos' && !r.deleted_at ? db.all('SELECT name FROM message_photos WHERE message_id = ? ORDER BY n', r.id).map(x => '/api/voice/' + x.name) : null,
  enc: !!r.enc, likes: r.likes || 0,
  replyTo: r.reply_to || null, edited: !!r.edited_at, deleted: !!r.deleted_at, expiresAt: r.expires_at || null, reactions: [],
  fwdFrom: r.deleted_at ? null : (r.fwd_u || null),
  // بطاقة إجراء جهّزها المساعد: بتظهر لصاحبها بس، وحالتها بتتقرا من القاعدة كل مرة.
  botAction: botActionOf(r),
});
// Reaction counts per message, plus which ones the viewer added (mine).
function reactionsFor(ids, viewerId) {
  const out = new Map(ids.map(id => [id, []]));
  if (!ids.length) return out;
  const rows = db.all(`SELECT message_id, emoji, user_id FROM reactions WHERE message_id IN (${ids.map(() => '?').join(',')})`, ...ids);
  const agg = new Map();
  for (const r of rows) {
    if (!agg.has(r.message_id)) agg.set(r.message_id, new Map());
    const m = agg.get(r.message_id);
    const e = m.get(r.emoji) || { emoji: r.emoji, count: 0, mine: false };
    e.count++; if (r.user_id === viewerId) e.mine = true;
    m.set(r.emoji, e);
  }
  for (const [id, m] of agg) out.set(id, [...m.values()]);
  return out;
}
// The view one member gets of a message row (reactions are per viewer).
function viewFor(row, viewerId) {
  const v = viewMsg(row);
  v.reactions = row.deleted_at ? [] : reactionsFor([row.id], viewerId).get(row.id);
  return v;
}
function timerFor(a, b) {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  const r = db.get('SELECT seconds FROM chat_timers WHERE lo_id = ? AND hi_id = ?', lo, hi);
  return r ? r.seconds : 0;
}
function unreadCount(userId, peerId) {
  const cursor = db.get('SELECT last_message_id FROM chat_reads WHERE user_id = ? AND peer_id = ?', userId, peerId);
  return db.get('SELECT COUNT(*) AS n FROM messages WHERE from_id = ? AND to_id = ? AND deleted_at IS NULL AND id > ?', peerId, userId, cursor ? cursor.last_message_id : 0).n;
}
function advanceReadCursor(userId, peerId) {
  const row = db.get('SELECT MAX(id) AS id FROM messages WHERE from_id = ? AND to_id = ?', peerId, userId);
  if (!row || !row.id) return 0;
  db.run(`INSERT INTO chat_reads (user_id, peer_id, last_message_id) VALUES (?, ?, ?)
    ON CONFLICT(user_id, peer_id) DO UPDATE SET last_message_id = MAX(chat_reads.last_message_id, excluded.last_message_id)`, userId, peerId, row.id);
  return row.id;
}
function removeBlob(name) {
  if (!name || !VOICE_RE.test(name)) return;
  const owner = db.get('SELECT user_id FROM blobs WHERE name = ?', name);
  let bytes = 0;
  try { bytes = fs.statSync(path.join(UPLOAD_ABS, name)).size; } catch (_) { /* already gone */ }
  db.run('DELETE FROM blobs WHERE name = ?', name);
  // Removed before the answer goes out, so a deleted file is gone from disk by the time the sender sees the reply.
  try { fs.rmSync(path.join(UPLOAD_ABS, name), { force: true }); } catch (_) { /* already gone or unreadable */ }
  if (owner && bytes) storage.refund(owner.user_id, bytes);
}
// True while any chat or group message still points at this file (a file can be attached to more than one message).
function fileInUse(name) {
  return !!db.get('SELECT 1 AS x FROM messages WHERE file = ? LIMIT 1', name) || !!db.get('SELECT 1 AS x FROM group_messages WHERE file = ? LIMIT 1', name);
}
// Disappearing messages: rows past their expiry are removed (with their file) and both members are told.
function sweepExpired() {
  const rows = db.all('SELECT id, from_id, to_id, file FROM messages WHERE expires_at IS NOT NULL AND expires_at <= ?', Date.now());
  if (!rows.length) return;
  db.tx(() => rows.forEach(r => { db.run('DELETE FROM messages WHERE id = ?', r.id); db.run('DELETE FROM chat_pins WHERE message_id = ?', r.id); }));
  rows.forEach(r => removeBlob(r.file));
  const byUser = new Map();
  for (const r of rows) for (const u of [r.from_id, r.to_id]) { if (!byUser.has(u)) byUser.set(u, []); byUser.get(u).push(r.id); }
  for (const [u, ids] of byUser) sendTo(u, { type: 'gone', ids });
}
// الستوري اللي عدّى وقته بيتشال بالكامل: الصف، صورته ونسخها المصغّرة، صوته، ومشاهداته.
// قبل كده كان بيتخفي من القراءة بس، فالملفات كانت تفضل على الفوليوم للأبد.
function sweepStories() {
  const rows = db.all('SELECT id, user_id, file, audio_file, music_track_id FROM stories WHERE expires_at IS NOT NULL AND expires_at <= ?', Date.now());
  if (!rows.length) return;
  db.tx(() => rows.forEach(r => {
    db.run('DELETE FROM story_views WHERE story_id = ?', r.id);
    db.run('DELETE FROM stories WHERE id = ?', r.id);
  }));
  for (const r of rows) {
    const bytes = removeStoryFiles(r);
    if (bytes) storage.refund(r.user_id, bytes);
  }
}
setInterval(() => { sweepExpired(); sweepStories(); }, SWEEP_MS).unref();


function storeMessage(fromId, toId, text, cid, kind, file, enc, extra = {}) {
  if (cid) {
    const dup = db.get('SELECT id FROM messages WHERE from_id = ? AND cid = ?', fromId, cid);
    if (dup) return { row: db.get(`${MSG_SQL} WHERE m.id = ?`, dup.id), dup: true };
  }
  const ts = Date.now();
  const info = db.run(
    'INSERT INTO messages (from_id, to_id, text, ts, cid, kind, file, enc, reply_to, expires_at, fwd_from, reel_post_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    fromId, toId, text, ts, cid || null, kind || 'text', file || null, enc ? 1 : 0, extra.replyTo || null, extra.expiresAt || null, extra.fwdFrom || null, extra.reelPostId || null
  );
  return { row: db.get(`${MSG_SQL} WHERE m.id = ?`, Number(info.lastInsertRowid)), dup: false };
}

function isContact(userId, otherId) {
  return !!db.get('SELECT 1 AS x FROM contacts WHERE user_id = ? AND contact_id = ?', userId, otherId);
}

// Block works both ways: neither side sees or messages the other.
function isBlockedEither(a, b) {
  return !!db.get('SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', a, b, b, a);
}

// In-app notifications. Unread message notifications are merged per sender so a busy chat does not flood the list.
function notify(userId, actorId, kind, refId) {
  if (!userId || !actorId || userId === actorId) return;
  if (kind === 'message') {
    const open = db.get("SELECT id FROM notifications WHERE user_id = ? AND actor_id = ? AND kind = 'message' AND read = 0", userId, actorId);
    if (open) return db.run('UPDATE notifications SET created_at = ? WHERE id = ?', Date.now(), open.id);
  }
  db.run('INSERT INTO notifications (user_id, actor_id, kind, ref_id, read, created_at) VALUES (?, ?, ?, ?, 0, ?)', userId, actorId, kind, refId || null, Date.now());
  sendTo(userId, { type: 'notification' });
}

// ---------- ZYNEX-backed Wasla assistant (server side, opt-in only) ----------
// ردود المساعد بقت من ZYNEX (نظامه هو): مسار إجابة واحد، ومفيش مفتاح Gemini في Wasla.
const zynexProvider = new ZynexProvider();
const botQueues = new Map();
// نص الموافقة اتغير من Gemini لخدمة ZYNEX، فأي موافقة قديمة لازم تتاخد تاني على النص الجديد.
// النص والحمولة اتوسّعوا: بقى بيتبعت مع الرسالة الجزء الأخير من نفس المحادثة (بحد أقصى للتبادلات والحروف)،
// فالموافقة القديمة (اللي كانت على الرسالة لوحدها) مابتحسبش — كل عضو يوافق تاني على النص الجديد.
// v1 (القديم): آخر رسالة + آخر تبادلين، ومن غير ملفات. v2 (الحالي): تاريخ أطول + قراءة ملفات وصور
// العضو اللي بيبعتها للمساعد نفسه. أي عضو موافق على v1 بيفضل شغال بالنص القديم بالظبط،
// وملفاته مش بتتقرا، لحد ما يوافق على v2 بنفسه. النصوص في help/privacy بتوصف v2.
const BOT_CONSENT_V1 = 'zynex-history-2026-12-20-v1';
const BOT_CONSENT_VERSION = 'zynex-files-2026-12-24-v2';
const BOT_MAX_INPUT_CHARS = 1200;
// سقف يومي صلب لردود المساعد (تاريخ UTC): الحصة المجانية للموديل بتخلص بسرعة،
// والعدّاد محفوظ في القاعدة فإعادة التشغيل مش بتفتحه تاني.
const BOT_DAILY_CAP = Math.max(1, Number(process.env.BOT_DAILY_CAP) || 40);
// الرد عند السقف اليومي: من غير أي كلام عن حدود أو حصص — العضو بياخد رد محترم وبس.
const BOT_DAILY_LINE = 'المساعد مش قادر يرد دلوقتي. جرّب تاني بعد شوية.';
const BOT_PAUSED_LINE = 'المساعد بيتحدّث دلوقتي. هرجع أرد عليك بعد شوية.';
const BOT_SAFE_FAILURE = 'المساعد مش قادر يرد دلوقتي. مفيش حاجة اتغيرت في حسابك؛ جرّب بعد شوية.';

function botHistory(userId, latestMessageId, wide) {
  if (!botId) return [];
  const rows = db.all(`SELECT m.from_id, m.text FROM messages m
    WHERE m.id <= ? AND ((m.from_id = ? AND m.to_id = ?) OR (m.from_id = ? AND m.to_id = ?))
      AND m.kind = 'text' AND m.enc = 0 AND m.deleted_at IS NULL
      AND (m.expires_at IS NULL OR m.expires_at > ?)
      AND NOT EXISTS (SELECT 1 FROM hidden_messages h WHERE h.user_id = ? AND h.kind = 'p' AND h.message_id = m.id)
    ORDER BY m.id DESC LIMIT ${wide ? 240 : 12}`,
  latestMessageId, botId, userId, userId, botId, Date.now(), userId).reverse();
  const contents = [];
  for (const item of rows) {
    const role = item.from_id === userId ? 'user' : 'model';
    const text = String(item.text || '').slice(0, BOT_MAX_INPUT_CHARS);
    if (text && (!contents.length || contents[contents.length - 1].role !== role)) contents.push({ role, text });
    else if (text) contents[contents.length - 1].text = (contents[contents.length - 1].text + '\n' + text).slice(-BOT_MAX_INPUT_CHARS);
  }
  return contents;
}

function botDayKey() { return new Date().toISOString().slice(0, 10); }

// معرّف ثابت ومبهم لمحادثة العضو مع المساعد (مش رقم العضو نفسه).
function botConvId(userId) {
  return 'wasla-' + crypto.createHash('sha256').update('bot:' + userId + ':' + botId).digest('hex').slice(0, 16);
}

// الموافقة بقت مربوطة بنصها: لو النص اتغير، الموافقة القديمة مش بتحسب.
// موافق بأي نسخة: البوت بيرد. الإصدار اللي بيحدد حجم اللي بيتبعت هو botConsentWide.
function botConsented(userId) {
  const row = db.get('SELECT terms_version FROM bot_consents WHERE user_id = ?', userId);
  if (!row) return false;
  return row.terms_version === BOT_CONSENT_VERSION || row.terms_version === BOT_CONSENT_V1;
}

// الموافقة الواسعة (v2) بس هي اللي بتسمح بتاريخ أطول وقراءة ملفات وصور.
function botConsentWide(userId) {
  const row = db.get('SELECT terms_version FROM bot_consents WHERE user_id = ?', userId);
  return !!row && row.terms_version === BOT_CONSENT_VERSION;
}

function botDailyAllow() {
  const day = botDayKey();
  const row = db.get('SELECT replies FROM bot_usage WHERE day = ?', day);
  const used = row ? Number(row.replies) || 0 : 0;
  if (used >= BOT_DAILY_CAP) return false;
  db.run('INSERT INTO bot_usage (day, replies) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET replies = replies + 1', day);
  return true;
}

function sendBotReply(userId, text, opts) {
  const botActionId = opts && Number.isSafeInteger(opts.botActionId) ? opts.botActionId : null;
  if (!botId || !db.get('SELECT 1 AS x FROM users WHERE id = ? AND is_bot = 0', userId)) return;
  const info = db.run('INSERT INTO messages (from_id, to_id, text, ts, cid, kind, enc, bot_action_id) VALUES (?, ?, ?, ?, NULL, \'text\', 0, ?)', botId, userId, text, Date.now(), botActionId);
  const m = viewMsg(db.get(`${MSG_SQL} WHERE m.id = ?`, Number(info.lastInsertRowid)));
  sendTo(userId, { type: 'message', msg: m });
}

// رسالة ملف من المساعد للعضو: نفس شكل رسايل الملفات في الشات (نص عادي للبوت)،
// فبتظهر بزرار تنزيل زي أي ملف تاني.
function sendBotFileMessage(userId, f) {
  if (!botId || !f || !Array.isArray(f.parts) || !f.parts.length) return;
  if (!db.get('SELECT 1 AS x FROM users WHERE id = ? AND is_bot = 0', userId)) return;
  const info = db.run("INSERT INTO messages (from_id, to_id, text, ts, cid, kind, enc) VALUES (?, ?, ?, ?, NULL, 'file', 0)", botId, userId, JSON.stringify({ t: '', f }), Date.now());
  const m = viewMsg(db.get(`${MSG_SQL} WHERE m.id = ?`, Number(info.lastInsertRowid)));
  sendTo(userId, { type: 'message', msg: m });
}

// خط إنتاج الـAPK: مقفول لحد ما ZYNEX_APK_URL يتظبط ويتجرب build حقيقي.
apkJobs.init({
  db,
  uploadRaw: (buf, meta) => videoHosts.uploadRaw(buf, meta),
  postBotReply: (userId, text) => sendBotReply(userId, text),
  postBotFile: (userId, f) => sendBotFileMessage(userId, f),
  log,
});
apkJobs.start();

// ---------- ربط حساب العضو بالمساعد: إذن محدود، مش باسورد في الشات ----------
// الطلب اللي المساعد بيجهّزه بيتعرض في الشات كبطاقة، والعضو هو اللي بينفّذه.
const BOT_PROPOSAL_LEAD = 'جهّزت الطلب ده. راجعه واضغط «نفّذ» لو تمام، أو «إلغاء».';
const BOT_PROPOSAL_NO_LINK = 'جهّزت الطلب، بس محتاج تربط حسابك الأول من «حسابي مع المساعد» فوق. مفيش باسورد بيتبعت في الشات.';
// التحذير اللي بيتبعت لما العضو يبعت كلمة سره في المحادثة نفسها.
const BOT_SECRET_WARN = 'شيلت الرسالة دي لأن فيها كلمة سرك، ومش هتستخدم في أي حاجة ومش هتتحفظ. غيّر كلمة السر من الإعدادات، والربط بيتم من زرار «حسابي مع المساعد» فوق — مفيش باسورد بيتبعت في المحادثة.';
// محاولات التحقق من كلمة السر في محادثة المساعد: قليلة عشان المسار ده مايبقاش أداة تخمين.
const botSecretByUser = makeLimiter({ limit: 12, windowMs: 60 * 1000 });

// صاحب البطاقة بس هو اللي بيشوفها: الرسالة دي في محادثة المساعد مع العضو نفسه.
function botActionOf(r) {
  if (!r || !r.bot_action_id) return null;
  const row = db.get('SELECT * FROM bot_action_proposals WHERE id = ?', r.bot_action_id);
  if (!row) return null;
  if (row.user_id !== r.to_id && row.user_id !== r.from_id) return null;
  return botLink.proposalView(row);
}

// لو العضو كتب كلمة سره في محادثة المساعد (اقتراح كان بيقول كده)، بنمسحها فورًا:
// الرسالة دي السيرفر بيقراها، فالباسورد فيها خطر حقيقي. التحقق من الهاش نفسه، مش تخمين شكل.
async function botSecretGuard(userId, row) {
  const text = String((row && row.text) || '').trim();
  if (!text || text.length > 72) return false;
  const parts = text.split(/\s+/).filter(Boolean);
  if (!parts.length || parts.length > 3) return false;
  const key = 'secret:' + userId;
  if (botSecretByUser.blocked(key)) return false;
  const rowU = db.get('SELECT pass_hash FROM users WHERE id = ?', userId);
  if (!rowU || !rowU.pass_hash) return false;
  botSecretByUser.hit(key);
  // الرسالة نفسها + كلماتها: كلمة السر لوحدها، أو «اسم المستخدم كلمة السر».
  const candidates = parts.length === 1 ? parts : [text].concat(parts);
  for (const cand of candidates) {
    if (cand.length < 8 || cand.length > 64) continue;
    if (await verifyPassword(cand, rowU.pass_hash)) {
      db.run('DELETE FROM messages WHERE id = ? AND from_id = ?', row.id, userId);
      sendTo(userId, { type: 'msg_deleted', id: row.id });
      sendBotReply(userId, BOT_SECRET_WARN);
      log('bot secret removed', 'user=' + userId);
      return true;
    }
  }
  return false;
}

// طلب إجراء واضح من العضو (نشر/مسح/بايو/متابعة) بيتحوّل لبطاقة تأكيد.
// ده مابيستدعيش الموديل خالص، فبيشتغل حتى لو ردود المساعد متوقفة.
function botActionIntent(userId, row) {
  const raw = String((row && row.text) || '').trim();
  // «امسح بوست» من غير رقم: بنفتح لستة بوستاته هو يختار منها.
  if (/^(?:امسح|احذف|delete)\s+(?:البوست|بوست|المنشور|منشور)\s*$/i.test(raw)) {
    sendBotReply(userId, 'اختار البوست اللي عايز تمسحه من اللستة.');
    sendTo(userId, { type: 'bot_picker', kind: 'post.delete' });
    return true;
  }
  // «غيّر الباسورد»: كود على الإيميل، والباسورد الجديد في شاشة التطبيق.
  if (/(كلمة\s*(ال)?سر|الباسورد|password)/i.test(raw) && /(غير|غيّر|تغيير|بدل|change)/i.test(raw)) {
    botStartPassword(userId).then((r) => {
      if (r.sent) sendBotReply(userId, BOT_PW_SENT);
      else if (r.error === 'no_email') sendBotReply(userId, BOT_PW_NO_EMAIL);
      else if (r.error === 'mail_failed') sendBotReply(userId, BOT_PW_MAIL_FAIL);
    }).catch(() => {});
    return true;
  }
  const intent = botLink.parseIntent(raw);
  if (!intent) return false;
  const proposal = botLink.createProposal(db, userId, intent.action, intent.payload, 'command');
  if (!proposal) return false;
  const link = botLink.activeLink(db, userId);
  const allowed = !!(link && link.scopes.includes(intent.action));
  sendBotReply(userId, allowed ? BOT_PROPOSAL_LEAD : BOT_PROPOSAL_NO_LINK, { botActionId: proposal.id });
  return true;
}

// ---------- ملفات وصور للمساعد ----------
// الملف بيوصل كحمولة نص عادية فيها مفتاح التشفير (البوت مفيهوش مفاتيح)، والسيرفر بيفكها بنفسه
// (src/bot-intake.js). صورة -> بتتصغّر وتروح للموديل كـ data URL. نص/PDF -> بيتقرا ويروح كنص.
// APK -> مابيروحش للموديل خالص، بيروح لخط إنتاج ليو.
const BOT_IMAGE_PROMPT = 'العضو بعتلك صورة في الشات. قول له اللي فيها باختصار وبالمصري، ولو فيها نص اقراه.';
const BOT_FILE_PROMPT = 'العضو بعتلك ملف اسمه «{name}». ده محتواه، ورد على اللي فيه باختصار وبالمصري:\n\n';
const BOT_FILE_UNREADABLE = 'الملف ده مش قادر أقراه (نوعه مش مدعوم، أو PDF ممسوح بالصورة). جرّب تبعت نصه، أو صوّر الصفحة وابعتها صورة.';
const BOT_APK_LINE = 'الـAPK ده بيروح لخط إنتاج ليو (فك وتعديل وبناء وتوقيع)، مش للموديل. هيتنفذ هناك وترجعلك النسخة المعدّلة.';
const BOT_APK_OFF = 'الـAPK ده بيروح لخط إنتاج ليو، والخط مش متوصل بوصلة لسه. ابعته في شات ZYNEX لحد ما يتوصل.';
const BOT_NEED_NEW_CONSENT = 'عشان أقرا الملفات والصور، محتاج موافقتك على النسخة الجديدة من شروط المساعد (تاريخ المحادثة الأطول + الملفات اللي تبعتهم). اضغط «أوافق» فوق، وبعدها ابعت الملف تاني.';
const BOT_PW_SENT = 'بعتلك كود على إيميلك. اكتبه هنا في الشات، وبعدها هفتحلك شاشة تغيير الباسورد في التطبيق — الباسورد الجديد بتكتبه هناك، مش هنا.';
const BOT_PW_NO_EMAIL = 'حسابك مش مربوط بإيميل، فمفيش طريقة أبعتلك كود. اربط إيميلك من الإعدادات الأول.';
const BOT_PW_MAIL_FAIL = 'مقدرتش أبعت الكود دلوقتي. جرّب بعد شوية.';
const BOT_PW_WRONG = 'الكود غلط';
const BOT_PW_OK = 'تمام. افتحلك شاشة تغيير الباسورد في التطبيق، واكتب الباسورد الجديد هناك — مابيتبعتش في الشات.';
const BOT_APK_STARTED = 'وصلني الـAPK. هفكه وأعدّله وأبنيه وأوقّعه، وده بياخد كام دقيقة. هرجعلك هنا بالنسخة المعدّلة والأصلية لما يخلص.';
const BOT_APK_BIG = 'الـAPK ده أكبر من ٦٠ ميجا، وخط إنتاج ليو مابيستقبلش أكبر من كده.';

async function botFileTurn(userId, row, recv) {
  const start = Date.now();
  const done = (outcome) => botTiming({ recv, start, typing: start, prep: start, up: 0, post: Date.now(), outcome });
  if (!BOT_ANSWERS_ENABLED) { sendBotReply(userId, BOT_PAUSED_LINE); return done('paused'); }
  // موافقة قديمة (v1) مابتغطيش قراءة الملفات: مفيش قراية، وبنطلب الموافقة الجديدة بضغطة.
  if (!botConsentWide(userId)) { sendBotReply(userId, BOT_NEED_NEW_CONSENT); return done('consent_v1'); }
  let read;
  try {
    read = await botIntake.readFile(row.text);
  } catch (err) {
    log('bot intake failed', String((err && err.message) || err).slice(0, 80));
    read = { kind: 'unreadable', reason: 'error' };
  }
  // الـAPK لخط إنتاج ليو، ومش بيتبعت للموديل ولا بيتحسب من سقف ردود المساعد.
  if (read.kind === 'apk') {
    // الخط متوصل؟ بنفك التشفير، بنحطه لينك مؤقت، وبنبعت الشغل لليو ونتابعه.
    if (apkJobs.enabled()) {
      try {
        const bytes = await botIntake.readBytes(read.payload, fetch, botIntake.MAX_APK_BYTES);
        const job = bytes ? await apkJobs.submit(userId, bytes, read.name) : { ok: false, code: 'no_bytes' };
        if (job.ok) {
          sendBotReply(userId, BOT_APK_STARTED);
          return done('apk_started');
        }
        sendBotReply(userId, job.code === 'too_large' ? BOT_APK_BIG : (job.message || BOT_SAFE_FAILURE));
        return done('apk_failed');
      } catch (err) {
        log('apk submit failed', String((err && err.message) || err).slice(0, 60));
        sendBotReply(userId, BOT_SAFE_FAILURE);
        return done('apk_failed');
      }
    }
    const apkUrl = String(process.env.ZYNEX_APK_URL || '').trim();
    if (apkUrl) {
      try {
        await fetch(apkUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ member: userId, name: read.name, mime: read.mime, payload: row.text }),
        });
        sendBotReply(userId, BOT_APK_LINE);
        return done('apk');
      } catch (err) {
        log('apk handoff failed', String((err && err.message) || err).slice(0, 60));
      }
    }
    sendBotReply(userId, BOT_APK_OFF);
    return done('apk_off');
  }
  if (read.kind === 'unreadable') { sendBotReply(userId, BOT_FILE_UNREADABLE); return done('unreadable'); }
  if (!botDailyAllow()) { sendBotReply(userId, BOT_DAILY_LINE); return done('capped'); }
  sendTo(userId, { type: 'typing', from: BOT_USER });
  const typing = Date.now();
  const contents = botHistory(userId, row.id, true); // الملفات للناس اللي وافقوا على v2 بس (اتأكد فوق)
  // الملف نفسه هو سؤال العضو: بنحطه كآخر رسالة بدل نص فاضي.
  const prompt = read.kind === 'image' ? BOT_IMAGE_PROMPT : BOT_FILE_PROMPT.replace('{name}', read.name) + read.text;
  let answer;
  let up = 0;
  try {
    answer = await zynexProvider.generate(contents.concat([{ role: 'user', text: prompt }]), {
      conv: botConvId(userId),
      images: read.kind === 'image' ? [{ mime: read.mime, data: read.image }] : undefined,
    });
    up = Date.now();
  } catch (err) {
    up = Date.now();
    log('zynex file request failed', err instanceof ZynexError ? err.code : 'internal_error');
    answer = BOT_SAFE_FAILURE;
  }
  if (!botConsented(userId)) return;
  const parsed = botLink.parseModelAction(answer || '');
  if (parsed.action) {
    const proposal = botLink.createProposal(db, userId, parsed.action.action, parsed.action.payload, 'model');
    if (proposal) { sendBotReply(userId, parsed.text || BOT_PROPOSAL_LEAD, { botActionId: proposal.id }); return done('action'); }
  }
  sendBotReply(userId, answer || BOT_SAFE_FAILURE);
  botTiming({ recv, start, typing, prep: typing, up, post: Date.now() });
}

// قياس زمن مسار المساعد: من وصول رسالة العضو لحد ما الرد بيتحط في الشات.
function botTiming(t) {
  try {
    log('bot timing', JSON.stringify({
      queueMs: t.start - t.recv,
      typingMs: t.typing - t.start,
      historyMs: t.prep - t.typing,
      upstreamMs: t.up ? t.up - t.prep : null,
      postMs: t.post - (t.up || t.prep),
      totalMs: t.post - t.recv,
      outcome: t.outcome || 'answered',
    }));
  } catch (e) { /* القياس مايكسرش رد */ }
}

function botHandle(senderId, row, recvAt) {
  if (!senderId || senderId === botId || !row || !botId) return;
  const recv = Number(recvAt) || Date.now();
  const previous = botQueues.get(senderId) || Promise.resolve();
  const current = previous.catch(() => {}).then(async () => {
    const start = Date.now();
    const member = db.get('SELECT is_bot FROM users WHERE id = ?', senderId);
    if (!member || member.is_bot || !botConsented(senderId)) return;
    // كود من ٦ أرقام في محادثة المساعد: ده كود تغيير الباسورد، مش رسالة عادية.
    if (/^\d{6}$/.test(String((row && row.text) || '').trim()) && botPasswordCode(senderId, String(row.text).trim())) { return; }
    // كلمة سر في المحادثة: بتتشال فورًا، ومفيش أي إجراء بيتبني عليها.
    if (await botSecretGuard(senderId, row)) return;
    // ملف أو صورة: بنقراه ونبعته للموديل (أو لخط إنتاج الـAPK).
    if (row.kind === 'file') { await botFileTurn(senderId, row, recv); return; }
    // أمر واضح بيتحوّل لبطاقة تأكيد، من غير ما نستدعي الموديل.
    if (botActionIntent(senderId, row)) { botTiming({ recv, start, typing: start, prep: start, up: 0, post: Date.now(), outcome: 'action' }); return; }
    // المفتاح مقفول: سطر واحد بس، ومن غير أي طلب خارجي ولا عدّاد.
    if (!BOT_ANSWERS_ENABLED) { sendBotReply(senderId, BOT_PAUSED_LINE); botTiming({ recv, start, typing: start, prep: start, up: 0, post: Date.now(), outcome: 'paused' }); return; }
    // السقف اليومي قبل أي استدعاء للموديل: بعد ما يخلص، مفيش طلب خارجي خالص.
    if (!botDailyAllow()) { sendBotReply(senderId, BOT_DAILY_LINE); botTiming({ recv, start, typing: start, prep: start, up: 0, post: Date.now(), outcome: 'capped' }); return; }
    sendTo(senderId, { type: 'typing', from: BOT_USER });
    const typing = Date.now();
    let answer;
    let prep = typing;
    let up = 0;
    try {
      const contents = botHistory(senderId, row.id, botConsentWide(senderId));
      prep = Date.now();
      if (!contents.length || contents[contents.length - 1].role !== 'user') return;
      answer = await zynexProvider.generate(contents, { conv: botConvId(senderId) });
      up = Date.now();
    } catch (err) {
      up = Date.now();
      const code = err instanceof ZynexError ? err.code : 'internal_error';
      log('zynex request failed', code);
      answer = BOT_SAFE_FAILURE;
    }
    // A revoked consent or deleted account while the remote request was running discards the result.
    if (!botConsented(senderId)) return;
    // الموديل ممكن يقترح إجراء. الاقتراح بيتحوّل لبطاقة العضو بيأكدها، ومابيتنفذش لوحده أبدًا.
    const parsed = botLink.parseModelAction(answer || '');
    if (parsed.action) {
      const proposal = botLink.createProposal(db, senderId, parsed.action.action, parsed.action.payload, 'model');
      if (proposal) { sendBotReply(senderId, parsed.text || BOT_PROPOSAL_LEAD, { botActionId: proposal.id }); return; }
    }
    sendBotReply(senderId, answer || BOT_SAFE_FAILURE);
    botTiming({ recv, start, typing, prep, up, post: Date.now() });
  }).catch(err => {
    log('assistant handler failed', err instanceof ZynexError ? err.code : 'internal_error');
    try { sendBotReply(senderId, BOT_SAFE_FAILURE); } catch (_) { /* never leak upstream details */ }
  });
  botQueues.set(senderId, current);
  current.finally(() => { if (botQueues.get(senderId) === current) botQueues.delete(senderId); });
}

// ---------- express app ----------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // behind Render / Docker proxy, so req.ip is the client
// ورا Railway الـreq.ip بيطلع عنوان الـedge اللي بيتغيّر، فالعدّاد ماكانش بيتجمّع. Railway بيحط عنوان العميل في X-Real-IP.
// لو الهيدر مش موجود أو مش IP سليم بنرجع لـreq.ip. الحماية مش معتمدة عليه لوحده: فيه سقف للاسم وعدّاد عام.
function clientIp(req) {
  const real = String(req.headers['x-real-ip'] || '').trim();
  return net.isIP(real) ? real : (req.ip || '');
}
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:", "img-src 'self' data: blob: https://res.cloudinary.com", "media-src 'self' blob: https://res.cloudinary.com",
    // الملفات في الشات أجزاؤها على كلاوديناري، والعميل بينزّلها بـfetch عشان يفك تشفيرها.
    // من غير الهوست ده في connect-src المتصفح بيرفض الطلب والتنزيل بيفشل (كان بيقول «الملف مش بينزل»).
    "connect-src 'self' https://res.cloudinary.com",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'",
    "frame-src 'self' https://www.tiktok.com",
    "worker-src 'self'", "manifest-src 'self'",
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  // الكاميرا مقفولة على الموقع كله إلا صفحة الفيديو المباشر /vc.
  const camPage = req.path === '/vc';
  res.setHeader('Permissions-Policy', `camera=${camPage ? '(self)' : '()'}, microphone=(self), geolocation=(), payment=()`);
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  // Sessions, public keys and ciphertext must never be served from a browser/proxy cache.
  if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
  if (COOKIE_SECURE) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});
// Story photos/audio arrive as compressed data URLs. The story route still validates
// the decoded payloads and keeps the regular API bodies small in practice.
// جسم JSON العادي صغير. المسارين اللي بيستقبلوا data URL (أغنية المكتبة وصور/خلفيات الجروب) ليهم حد أكبر لوحدهم.
const bigJson = express.json({ limit: '28mb' });
app.use('/api/stories/music', bigJson);
// صورة الستوري بتيجي data URL لحد STORY_IMAGE_MAX (٣ ميجا = ~٤ ميجا base64).
app.use('/api/stories', (req, res, next) => (req.method === 'POST' && req.path === '/' ? express.json({ limit: '5mb' })(req, res, next) : next()));
app.use(express.json({ limit: '1mb' }));
app.use('/api', (req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next(); // non-browser clients; browsers send Origin on state-changing requests
  let normalized;
  try { normalized = new URL(origin).origin; } catch (_) { return res.status(403).json({ error: 'csrf_rejected' }); }
  const ownOrigin = `${req.protocol}://${req.get('host')}`;
  if (normalized !== ownOrigin && !ALLOWED_ORIGINS.includes(normalized)) return res.status(403).json({ error: 'csrf_rejected' });
  next();
});

// Asks Brevo which account the configured key belongs to. Never returns the key, and masks the address.
async function brevoAccount() {
  try {
    const res = await fetch('https://api.brevo.com/v3/account', { headers: { 'api-key': process.env.BREVO_API_KEY, accept: 'application/json' } });
    const body = await res.text();
    let j = null; try { j = JSON.parse(body); } catch (_) {}
    const email = j && (j.email || '');
    const masked = email ? email.replace(/^(.{2})[^@]*(@.*)$/, '$1***$2') : null;
    const plans = (j && j.plan) || [];
    return {
      status: res.status,
      email: masked,
      emailDomain: email ? String(email).split('@')[1] : null,
      company: (j && j.companyName) || null,
      firstName: (j && j.firstName) || null,
      lastName: (j && j.lastName) || null,
      plan: plans.map(p => ({ type: p.type, credits: p.credits, creditsType: p.creditsType })),
      relay: (j && j.relayEnabled) || null,
      marketing: (j && j.marketingAutomation) ? 'on' : null,
      message: j && j.message ? String(j.message).slice(0, 120) : null,
      body: j ? null : String(body).replace(/\s+/g, ' ').slice(0, 120),
    };
  } catch (e) { return { error: String(e && e.message || e).slice(0, 80) }; }
}

// صفحة «عن وصلة»
app.get('/about', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'public', 'about.html'));
});

// نقل مؤقت لملف واحد من المتصفح للسيرفر (محجوب بتوكن الإدارة، ومتشال بعد الإثبات).
const BLOB_DIR = path.join(DATA_DIR, 'tmp-blobs');
// المفتاح هنا مش التوكن نفسه: بصمة مشتقة منه، وبتفتح نقل الملفات بس.
const blobTokOk = (req) => {
  const secret = String(process.env.ADMIN_PATH || '').trim();
  if (secret.length < 24) return false;
  const expect = crypto.createHash('sha256').update(secret + ':blob').digest('hex');
  const a = Buffer.from(expect, 'utf8');
  const b = Buffer.from(String(req.get('x-blob-key') || ''), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
app.options('/api/stats/blob', (req, res) => {
  res.setHeader('Access-Control-Allow-Headers', 'x-blob-key, x-caption, x-src-handle, x-src-id, x-src-batch, content-type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.status(204).end();
});
app.post('/api/stats/blob', uploadGate.gate, express.raw({ type: '*/*', limit: '80mb' }), (req, res) => {
  if (!blobTokOk(req)) return res.status(404).json({ error: 'not_found' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'empty' });
  try { fs.mkdirSync(BLOB_DIR, { recursive: true }); } catch (_) {}
  const name = Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex') + '.mp4';
  fs.writeFileSync(path.join(BLOB_DIR, name), buf);
  try {
    fs.writeFileSync(path.join(BLOB_DIR, name + '.txt'), JSON.stringify({
      caption: String(req.get('x-caption') || '').slice(0, 400),
      handle: String(req.get('x-src-handle') || '').replace(/^@/, '').slice(0, 60),
      videoId: String(req.get('x-src-id') || '').replace(/[^0-9]/g, '').slice(0, 30),
      batch: String(req.get('x-src-batch') || '').slice(0, 40)
    }));
  } catch (_) {}
  res.json({ ok: true, name, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') });
});
app.get('/api/stats/blob-page', (req, res, next) => {
  // أداة رفع قديمة. مقفولة افتراضياً؛ بتشتغل بس لو صاحب السيرفر فتحها بمتغير بيئة.
  if (process.env.BLOB_PAGE !== '1') return res.status(404).json({ error: 'not_found' });
  res.setHeader('content-type', 'text/html; charset=utf-8');
  // الصفحة دي بتتفتح جوه إطار من نفس الموقع بس: مابنفتحهاش لأي موقع تاني.
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('content-security-policy', "default-src 'self'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'self'");
  res.send('<!doctype html><meta charset="utf-8"><script>' +
    "addEventListener('message', function(e){ if(e.origin!==location.origin) return; var d=e.data; if(!d||!d.buf||!d.buf.byteLength) return;" +
    " var x=new XMLHttpRequest(); x.open('POST','/api/stats/blob');" +
    " x.setRequestHeader('x-blob-key', d.key||''); x.setRequestHeader('x-caption', d.caption||''); x.setRequestHeader('x-src-handle', d.handle||''); x.setRequestHeader('x-src-id', d.videoId||''); x.setRequestHeader('x-src-batch', d.batch||''); x.setRequestHeader('content-type','application/octet-stream');" +
    " x.onload=function(){ parent.postMessage({ok:true, body:String(x.responseText).slice(0,300)}, location.origin); };" +
    " x.onerror=function(){ parent.postMessage({ok:false, err:'xhr', status:x.status}, location.origin); };" +
    " x.send(d.buf); });" +
    "var K=(location.hash||'').slice(1);" +
    "addEventListener('message', function(e){ if(e.origin!==location.origin) return; var d=e.data||{};" +
    " if(d.getFresh){ var g2=new XMLHttpRequest(); g2.open('GET','/api/stats/fresh'); g2.setRequestHeader('x-blob-key',K);" +
    "  g2.onload=function(){ var f={items:[]}; try{ f=JSON.parse(g2.responseText||'{}'); }catch(err){} parent.postMessage({fresh:f}, location.origin); }; g2.send(); }" +
    " if(d.fresh){ var g3=new XMLHttpRequest(); g3.open('POST','/api/stats/fresh'); g3.setRequestHeader('x-blob-key',K);" +
    "  g3.setRequestHeader('content-type','application/json'); g3.onload=function(){ parent.postMessage({freshSaved:true}, location.origin); }; g3.send(JSON.stringify(d.fresh)); } });" +
    "if(K){ var g=new XMLHttpRequest(); g.open('GET','/api/stats/queue'); g.setRequestHeader('x-blob-key',K);" +
    " g.onload=function(){ var q={}; try{ q=JSON.parse(g.responseText||'{}'); }catch(e){} parent.postMessage({queue:q}, location.origin); };" +
    " g.send(); }" +
  '</script>');
});

app.post('/api/stats/queue', express.raw({ type: '*/*', limit: '5mb' }), (req, res) => {
  if (!blobTokOk(req)) return res.status(404).json({ error: 'not_found' });
  try { fs.mkdirSync(BLOB_DIR, { recursive: true }); fs.writeFileSync(path.join(BLOB_DIR, 'queue.json'), req.body); } catch (e) { return res.status(500).json({ error: 'write_failed' }); }
  let n = 0; try { n = (JSON.parse(String(req.body)).items || []).length; } catch (_) {}
  res.json({ ok: true, items: n });
});
app.get('/api/stats/queue', (req, res) => {
  if (!blobTokOk(req)) return res.status(404).json({ error: 'not_found' });
  try { res.type('application/json').send(fs.readFileSync(path.join(BLOB_DIR, 'queue.json'), 'utf8')); } catch (_) { res.json({ items: [] }); }
});
app.post('/api/stats/fresh', express.raw({ type: '*/*', limit: '5mb' }), (req, res) => {
  if (!blobTokOk(req)) return res.status(404).json({ error: 'not_found' });
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body || {});
  try { fs.mkdirSync(BLOB_DIR, { recursive: true }); fs.writeFileSync(path.join(BLOB_DIR, 'fresh.json'), raw); } catch (e) { return res.status(500).json({ error: 'write_failed', detail: String(e.message).slice(0, 60) }); }
  let n = 0; try { n = (JSON.parse(raw).items || []).length; } catch (_) {}
  res.json({ ok: true, items: n });
});
app.get('/api/stats/fresh', (req, res) => {
  if (!blobTokOk(req)) return res.status(404).json({ error: 'not_found' });
  try { res.type('application/json').send(fs.readFileSync(path.join(BLOB_DIR, 'fresh.json'), 'utf8')); } catch (_) { res.json({ items: [] }); }
});
app.get('/api/stats/imported', (req, res) => {
  if (!blobTokOk(req)) return res.status(404).json({ error: 'not_found' });
  const rows = db.all("SELECT source_handle AS handle, source_video_id AS id, COUNT(*) AS n FROM posts WHERE source_video_id IS NOT NULL GROUP BY source_handle, source_video_id");
  res.json({ imported: rows });
});
app.get('/api/stats/blobs', (req, res) => {
  if (!blobTokOk(req)) return res.status(404).json({ error: 'not_found' });
  let names = [];
  try { names = fs.readdirSync(BLOB_DIR).filter(n2 => n2.endsWith('.mp4')).map(n2 => { let meta = {}; try { meta = JSON.parse(fs.readFileSync(path.join(BLOB_DIR, n2 + '.txt'), 'utf8')); } catch (_) {} return { name: n2, bytes: fs.statSync(path.join(BLOB_DIR, n2)).size, caption: meta.caption || '', handle: meta.handle || '', videoId: meta.videoId || '', batch: meta.batch || '' }; }).sort((a, b) => a.name.localeCompare(b.name)); } catch (_) {}
  res.json({ blobs: names });
});
app.delete('/api/stats/blob/:name', (req, res) => {
  if (!blobTokOk(req)) return res.status(404).json({ error: 'not_found' });
  const name = String(req.params.name || '').replace(/[^a-z0-9.\-]/gi, '');
  try { fs.unlinkSync(path.join(BLOB_DIR, name)); } catch (_) {}
  try { fs.unlinkSync(path.join(BLOB_DIR, name + '.txt')); } catch (_) {}
  res.json({ ok: true });
});

app.get('/api/stats/blob/:name', (req, res) => {
  if (!blobTokOk(req)) return res.status(404).json({ error: 'not_found' });
  const name = String(req.params.name || '').replace(/[^a-z0-9.\-]/gi, '');
  const f = path.join(BLOB_DIR, name);
  if (!fs.existsSync(f)) return res.status(404).json({ error: 'not_found' });
  res.setHeader('content-type', 'video/mp4');
  fs.createReadStream(f).pipe(res);
});

// ---------- تحية أول فتح / تحية من الإدارة ----------
// البوابة بتتقفل على السيرفر: صف مستني لكل مستخدم، وبيتقفل بس لما التشغيل يوصل لآخره.
const GREETING_SRC = '/greeting.mp3';
const GREETING_TITLE = 'دي تحية لعمك مورا';

const GREETING_MS = 21000;
const GREETING_SCENES = 8;
app.get('/api/greeting', requireUser, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const row = db.get('SELECT id, title, scene, started_at FROM greetings WHERE user_id = ? AND played_at IS NULL ORDER BY id LIMIT 1', req.me.id);
  if (!row) return res.json({ pending: null });
  // المشهد عشوائي لكل مستخدم، وبيتثبت أول مرة عشان الريفريش ما يغيّروش.
  let scene = row.scene;
  if (!Number.isInteger(scene) || scene < 0 || scene >= GREETING_SCENES) {
    scene = crypto.randomInt(GREETING_SCENES);
    db.run('UPDATE greetings SET scene = ? WHERE id = ?', scene, row.id);
  }
  // حساب جديد: النص ثابت. إرسال من الإدارة: النص اللي الأدمن كتبه وقت الإرسال.
  res.json({ pending: { id: row.id, src: GREETING_SRC, scene: scene, durMs: GREETING_MS, title: (row.title && String(row.title).trim()) || GREETING_TITLE } });
});

// بداية التشغيل الحقيقية: السيرفر بيبدأ العدّاد هنا، مش وقت فتح الصفحة، عشان النت الضعيف ما يظلمش حد.
// ولو التشغيل اتوقف لأي سبب (مكالمة، الشاشة اتقفلت)، العدّاد بيقف معاه ويكمّل من نفس المكان.
app.post('/api/greeting/:id/start', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const row = Number.isSafeInteger(id) && id > 0 ? db.get('SELECT id, played_at, started_at FROM greetings WHERE id = ? AND user_id = ?', id, req.me.id) : null;
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (row.played_at) return res.json({ ok: true, already: true });
  if (!row.started_at) db.run('UPDATE greetings SET started_at = ? WHERE id = ?', Date.now(), id);
  res.json({ ok: true, durMs: GREETING_MS });
});

// إيقاف مؤقت (من غير إيد المستخدم): بنحسب اللي اتسمع فعلًا وبنوقف الساعة.
app.post('/api/greeting/:id/pause', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const row = Number.isSafeInteger(id) && id > 0 ? db.get('SELECT id, played_at, started_at, heard_ms FROM greetings WHERE id = ? AND user_id = ?', id, req.me.id) : null;
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (row.played_at || !row.started_at) return res.json({ ok: true });
  const heard = (Number(row.heard_ms) || 0) + Math.max(0, Date.now() - Number(row.started_at));
  db.run('UPDATE greetings SET heard_ms = ?, started_at = NULL WHERE id = ?', Math.min(heard, GREETING_MS * 4), id);
  res.json({ ok: true });
});

app.post('/api/greeting/:id/complete', requireUser, (req, res) => {
  const id = Number(req.params.id);
  const row = Number.isSafeInteger(id) && id > 0 ? db.get('SELECT id, played_at FROM greetings WHERE id = ? AND user_id = ?', id, req.me.id) : null;
  if (!row) return res.status(404).json({ error: 'not_found' });
  if (row.played_at) return res.json({ ok: true, already: true });
  const pos = Number(req.body && req.body.posMs);
  const dur = Number(req.body && req.body.durMs);
  // لازم التشغيل يوصل 95% من المقطع: دوسة تشغيل ووقف فورًا مش بتعدّي.
  if (!(dur > 1000) || !(pos >= dur * 0.95)) return res.status(400).json({ error: 'not_finished' });
  // والسيرفر بيحسب بنفسه: لازم يكون عدّى وقت المقطع من لحظة ما التشغيل بدأ فعلًا.
  const st = db.get('SELECT started_at, heard_ms FROM greetings WHERE id = ?', id);
  const heard = (Number(st.heard_ms) || 0) + (st.started_at ? Math.max(0, Date.now() - Number(st.started_at)) : 0);
  if (!st.started_at && !(Number(st.heard_ms) > 0)) return res.status(400).json({ error: 'not_started' });
  // السيرفر بيجمع الثواني اللي اتسمعت فعلًا، مش الوقت اللي عدّى من أول دوسة.
  if (heard < GREETING_MS * 0.97) return res.status(400).json({ error: 'not_finished' });
  db.run('UPDATE greetings SET played_at = ?, played_ms = ? WHERE id = ?', Date.now(), Math.round(pos), id);
  res.json({ ok: true });
});

// إحصاءات الموقع: أعداد صافية بس، مش محتوى. محجوبة بتوكن الإدارة في هيدر، ومفيش أي لينك ليها.
app.get('/api/stats/totals', (req, res) => {
  const tok = Buffer.from(String(process.env.ADMIN_PATH || '').trim(), 'utf8');
  const got = Buffer.from(String(req.get('x-admin-token') || ''), 'utf8');
  if (tok.length < 24 || got.length !== tok.length || !crypto.timingSafeEqual(tok, got)) return res.status(404).json({ error: 'not_found' });
  const n = (sql) => db.get(sql).n;
  const byKind = {};
  for (const r of db.all('SELECT kind, COUNT(*) AS n FROM posts GROUP BY kind')) byKind[r.kind] = r.n;
  const bySurface = {};
  for (const r of db.all("SELECT COALESCE(surface, 'feed') AS s, COUNT(*) AS n FROM posts WHERE kind = 'video' GROUP BY s")) bySurface[r.s] = r.n;
  const byHost = {};
  for (const r of db.all("SELECT COALESCE(video_host, 'none') AS h, COUNT(*) AS n FROM posts WHERE kind = 'video' GROUP BY h")) byHost[r.h] = r.n;
  const authors = db.all("SELECT u.username, COUNT(*) AS n FROM posts p JOIN users u ON u.id = p.user_id GROUP BY u.username ORDER BY n DESC LIMIT 10");
  res.json({
    posts: n('SELECT COUNT(*) AS n FROM posts'),
    reels: n("SELECT COUNT(*) AS n FROM posts WHERE kind = 'video' AND COALESCE(surface, 'feed') = 'reels'"),
    feedVideos: n("SELECT COUNT(*) AS n FROM posts WHERE kind = 'video' AND COALESCE(surface, 'feed') <> 'reels'"),
    byKind, bySurface, byHost,
    authors: authors.map(r => r.username + ':' + r.n),
    blobs: (() => { try { return fs.readdirSync(BLOB_DIR).map(n2 => { const st = fs.statSync(path.join(BLOB_DIR, n2)); return n2 + ':' + st.size; }); } catch (e) { return []; } })(),
    users: n('SELECT COUNT(*) AS n FROM users'),
    liveUsers: n("SELECT COUNT(*) AS n FROM users WHERE username <> 'deleted-account'"),
    stories: n('SELECT COUNT(*) AS n FROM stories')
  });
});

// قايمة الحسابات اللي اتشالت في محو الإيميل، للمالك بس بنفس توكن الإدارة: مين اتشال وإيه اللي اتشال معاه.
app.get('/api/stats/email-sweep', (req, res) => {
  const tok = Buffer.from(String(process.env.ADMIN_PATH || '').trim(), 'utf8');
  const got = Buffer.from(String(req.get('x-admin-token') || ''), 'utf8');
  if (tok.length < 24 || got.length !== tok.length || !crypto.timingSafeEqual(tok, got)) return res.status(404).json({ error: 'not_found' });
  const rows = db.all('SELECT ran_at, user_id, username, pending, counts, files, ok, note FROM email_sweep_log ORDER BY id DESC LIMIT 500');
  const sweepDoneAt = emailSweepDoneAt();
  res.json({
    deadlineAt: MAIL_DEADLINE_AT,
    deadlineCairo: new Date(MAIL_DEADLINE_AT).toISOString(),
    done: !!sweepDoneAt,
    doneAt: sweepDoneAt || null,
    rows: rows.map(r => ({
      ranAt: r.ran_at, userId: r.user_id, username: r.username,
      pending: !!r.pending, counts: (() => { try { return JSON.parse(r.counts || '{}'); } catch (e) { return {}; } })(),
      files: r.files, ok: !!r.ok, note: r.note || null,
    })),
  });
});

// الذاكرة والبروسيسور: أرقام بس على /healthz — عشان تكلفة Railway (١٠ دولار لكل جيجا) تبقى مقيسة مش مخمّنة.
const PROC_STARTED = Date.now();
let peakRss = 0;
setInterval(() => { try { const r = process.memoryUsage().rss; if (r > peakRss) peakRss = r; } catch (e) {} }, 30000).unref();
function procState() {
  const m = process.memoryUsage();
  const u = process.resourceUsage();
  const ruMaxRss = Number.isFinite(u.maxRSS) ? u.maxRSS * 1024 : 0; // Linux getrusage reports KiB
  const peak = Math.max(peakRss, ruMaxRss);
  const up = Math.max(1, Math.round((Date.now() - PROC_STARTED) / 1000));
  const cpu = process.cpuUsage();
  const cpuSec = Math.round((cpu.user + cpu.system) / 1e6);
  return { rssMB: Math.round(m.rss / 1048576), heapMB: Math.round(m.heapUsed / 1048576), heapTotalMB: Math.round(m.heapTotal / 1048576), externalMB: Math.round(m.external / 1048576), peakRssMB: Math.round(peak / 1048576), uptimeSec: up, cpuSec, cpuPct: Math.round((cpuSec / up) * 1000) / 10 };
}
// ---------- مسارات تطبيق أندرويد ----------
// النسخة الأصلية (public/download/android) هي اللي بتتقدّم لو موجودة: /app/wasla.apk كان بيرجّع
// نسخة قديمة (1.7) بينما الموقع بيقول 1.9، فاللي بينزّل من الموقع كان بياخد القديمة.
const NATIVE_APK_PATH = path.join(__dirname, 'public', 'download', 'android', 'wasla-native.apk');
const NATIVE_META_PATH = path.join(__dirname, 'public', 'download', 'android', 'version.json');
const APK_PATH = fs.existsSync(NATIVE_APK_PATH) ? NATIVE_APK_PATH : path.join(__dirname, 'apk', 'wasla.apk');
const APK_META_PATH = fs.existsSync(NATIVE_META_PATH) ? NATIVE_META_PATH : path.join(__dirname, 'apk', 'version.json');

// ---------- إعدادات التطبيق الموقّعة (remote config) ----------
// التطبيق بيقرا عنوان السيرفر من ملف JSON موقّع، فلو الخدمة اتنقلت لعنوان تاني مش محتاجين APK جديد.
// المفتاح الخاص بيفضل على الفوليوم، والمفتاح العام بس هو اللي بيتحط في الـAPK وقت البناء.
let configKeys = null;
function getConfigKeys() {
  if (!configKeys) configKeys = configSigning.loadOrCreate(DATA_DIR);
  return configKeys;
}
function configPayload() {
  const proto = 'https';
  const host = String(process.env.PUBLIC_HOST || process.env.RAILWAY_PUBLIC_DOMAIN || 'wasla-chat-production.up.railway.app').trim();
  const base = proto + '://' + host;
  let minVersionCode = null;
  // رقم النسخة من مانيفست النسخة اللي الموقع بيقدّمها فعلاً: الأصلية الأول، وبعدها القديمة.
  for (const vf of [NATIVE_META_PATH, path.join(__dirname, 'apk', 'version.json'), path.join(PUBLIC_DIR, 'app', 'version.json')]) {
    try { minVersionCode = Number(JSON.parse(fs.readFileSync(vf, 'utf8')).versionCode) || null; } catch (e) { minVersionCode = minVersionCode; }
    if (minVersionCode) break;
  }
  return { v: 1, apiBase: base, apkUrl: base + '/app/wasla.apk', minVersionCode, issuedAt: new Date().toISOString().slice(0, 10) };
}
// إحصائيات الألعاب: عدد الماتشات وأحسن نتيجة وعدد المراكز الأولى لكل لعبة،
// من نتايج السيرفر نفسها (مش أرقام بتبعتها الشاشة).
app.get('/api/games/stats', requireUser, (req, res) => {
  const rows = db.all('SELECT game, COUNT(*) AS played, MAX(score) AS best, SUM(CASE WHEN place = 1 THEN 1 ELSE 0 END) AS wins FROM game_results WHERE user_id = ? GROUP BY game', req.me.id);
  res.json({ games: rows.map(r => ({ game: r.game, played: r.played, best: r.best || 0, wins: r.wins || 0 })) });
});

app.get('/api/config', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  try {
    const keys = getConfigKeys();
    const payload = configPayload();
    res.json({ alg: 'Ed25519', keyId: keys.keyId, payload, sig: configSigning.sign(payload, keys) });
  } catch (e) {
    res.status(500).json({ error: 'config_unavailable' });
  }
});
app.get('/api/config/pubkey', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  try {
    const keys = getConfigKeys();
    res.json({ alg: 'Ed25519', keyId: keys.keyId, publicKey: keys.publicKey });
  } catch (e) {
    res.status(500).json({ error: 'config_unavailable' });
  }
});
app.get('/healthz', async (req, res) => {
  // Public answer: only that the server is up. Diagnostics (paths, counts, mail and upload details) are for the owner only.
  // The build id is public on purpose: the repo is public anyway, and it lets anyone confirm which
  // commit is actually serving. Railway sets RAILWAY_GIT_COMMIT_SHA on every deploy.
  const BUILD = String(process.env.RAILWAY_GIT_COMMIT_SHA || '').slice(0, 12) || null;
  if (req.query.diag !== '1') {
    // حالة البريد العامة: وضع التشغيل ونجاح آخر محاولة فقط.
    // أكواد المزوّد والتوقيتات قد تكشف تفاصيل تشغيلية ولا يحتاجها الزائر؛ تبقى في التشخيص المقيّد.
    let mailState = null;
    try {
      const e = mail.lastError() || {};
      // usable: هل الإرسال مضبوط دلوقتي؟ لو false فالتسجيل واسترجاع الباسورد بيرجعوا 503،
      // والمراقبة لازم تشوفها من برّه قبل ما مستخدم جديد يحاول ويعمل حساب.
      mailState = { mode: mail.mode(), usable: mailUsable(), lastOk: e.ok ? 1 : 0 };
    } catch (_) {}
    // حالة إشعارات المكالمات: شغالة ولا لأ، وآخر رد من FCM (كود HTTP بس، مفيش توكن ولا سر).
    let fcmState = null;
    try {
      const f = push.lastFcm ? push.lastFcm() : null;
      fcmState = { on: !!push.fcmOn, source: push.fcmSource || null, last: f ? { at: f.at, ok: f.ok, status: f.status, code: f.code } : null };
    } catch (_) {}
    // النسخة الخارجية: نور صغير بس (وصلت ولا لأ، وعمرها بالساعات). أسماء الملفات والبصمات
    // واسم مجلد Drive خريطة جاهزة لأي حد بيفكر يهاجم، فمكانهم /healthz?diag=1 بصاحب اللوحة.
    let offsiteState = null;
    try {
      const s = require('./src/backup-pull').status(DATA_DIR);
      offsiteState = { ok: !!s.ok, ageHours: s.ageHours, staleAfterHours: s.staleAfterHours };
    } catch (_) { /* موديول النسخ مش موجود: healthz يفضل شغال */ }
    // حالة المحو: مسلّح ولا مقفول، وإمتى الموعد. مش سر (العدّاد نفسه ظاهر لكل حساب في الشريط)،
    // ووجودها هنا بيخلي أي حد يتأكد بنفسه من غير ما يفتح لوحة الأدمن.
    let sweepState = null;
    try {
      const sweepDoneAt = emailSweepDoneAt();
      sweepState = { on: EMAIL_SWEEP_ON, deadlineAt: MAIL_DEADLINE_AT, delayMinutes: Math.round(MAIL_RECOVERY_DELAY_MS / 60000), done: !!sweepDoneAt, doneAt: sweepDoneAt || null };
    } catch (_) {}
    return res.json({ ok: true, build: BUILD, mem: procState(), keepalive: { everySec: Math.round(KEEPALIVE_MS / 1000), ...keepaliveStats }, mail: mailState, fcm: fcmState, offsite: offsiteState, sweep: sweepState });
  }
  const me = currentUser(req);
  if (!me) return res.status(401).json({ error: 'not_signed_in' });
  // The panel authorises ADMIN_USERS; diagnostics must accept the same people, or the owner
  // gets admin_only on /healthz?diag=1 while the panel itself works for him.
  const diagAdmins = String(process.env.ADMIN_USERS || 'phdgxt4').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const isDiagAdmin = me.username === MUSIC_ADMIN_USERNAME || diagAdmins.includes(String(me.username || '').toLowerCase());
  if (!isDiagAdmin) return res.status(403).json({ error: 'admin_only' });
  const out = { ok: true, host: require('os').hostname(), started: BOOT_AT, pid: process.pid };
  if (req.query.diag === '1') {
    try {
      const f = path.join(DATA_DIR, 'wasla.db'); const st = fs.statSync(f);
      out.db = { dir: DATA_DIR, size: st.size, born: st.birthtime, modified: st.mtime };
      out.counts = { users: db.get('SELECT COUNT(*) AS n FROM users').n, stories: db.get('SELECT COUNT(*) AS n FROM stories').n, posts: db.get('SELECT COUNT(*) AS n FROM posts').n,
        groups: db.get('SELECT COUNT(*) AS n FROM chat_groups').n,
        groupsEmpty: db.get('SELECT COUNT(*) AS n FROM chat_groups g WHERE NOT EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.id AND m.pending = 0)').n };
      try { out.mail = { mode: mail.mode(), last: mail.lastError() }; } catch (_) {}
      // الحالة الكاملة للنسخة الخارجية (المجلد والبصمات) للمالك بس، جوه diag.
      try { out.offsite = require('./src/backup-pull').status(DATA_DIR); } catch (_) {}
      // حصة الفيديو: للمالك بس جوه diag، مش على الرد العام.
      try { out.video = videoHosts.usage(); } catch (_) {}
      // Upload volume totals by extension: counts and bytes only, no file names.
      try {
        const by = {}; let files = 0, bytes = 0;
        for (const n of fs.readdirSync(UPLOAD_ABS)) {
          let st; try { st = fs.statSync(path.join(UPLOAD_ABS, n)); } catch (_) { continue; }
          if (!st.isFile()) continue;
          const ext = path.extname(n).slice(1).toLowerCase() || 'none';
          by[ext] = by[ext] || { files: 0, bytes: 0 }; by[ext].files++; by[ext].bytes += st.size; files++; bytes += st.size;
        }
        out.uploads = { dir: UPLOAD_ABS, files, bytes, by };
      } catch (e) { out.uploads = { error: String(e.message).slice(0, 80) }; }
      // Whose Brevo key is configured: asks Brevo, prints nothing secret. The address is masked because this page is public.
      if (req.query.mailacct === '1' && process.env.BREVO_API_KEY) {
        out.brevoAccount = await brevoAccount();
      }
      out.photoDimensions = { boot: photoDimensions, missing: db.get("SELECT COUNT(*) AS n FROM posts WHERE kind = 'photo' AND (COALESCE(photo_w,0) <= 0 OR COALESCE(photo_h,0) <= 0)").n };
      out.wal = fs.existsSync(f + '-wal') ? fs.statSync(f + '-wal').size : null;
      out.uid = process.getuid && process.getuid();
      out.rail = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^RAILWAY_(DEPLOYMENT_ID|REPLICA_ID|REPLICA_REGION|VOLUME_MOUNT_PATH|SERVICE_ID|ENVIRONMENT_ID|GIT_COMMIT_SHA)$/.test(k)));
      out.files = fs.readdirSync(DATA_DIR).map(n => { try { return n + ':' + fs.statSync(path.join(DATA_DIR, n)).size; } catch (_) { return n; } });
      try { out.cmd = fs.readFileSync('/proc/1/cmdline', 'utf8').replace(/\0/g, ' ').slice(0, 120); } catch (_) {}
      out.mounts_all = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n').map(l => l.split(' ')[4]).filter(Boolean).slice(0, 40);
      out.mount = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n').filter(l => l.includes(' /app/data ')).map(l => l.split(' ').slice(4, 5).concat((l.split(' - ')[1] || '').split(' ').slice(0, 2)).join(' '));
    } catch (e) { out.err = e.message; }
  }
  res.json(out);
});

// Name check before sign-up: answers 200 either way, so a taken name is not an error in the browser console.
const checkByIp = makeLimiter({ limit: 60, windowMs: 10 * 60 * 1000 });
app.get('/api/signup/check', (req, res) => {
  if (checkByIp.blocked(clientIp(req))) return res.status(429).json({ error: 'too_many' });
  checkByIp.hit(clientIp(req));
  const username = cleanUsername(req.query.username);
  if (!validUsername(username)) return res.status(400).json({ error: 'bad_username' });
  const taken = RESERVED.has(username) || !!db.get('SELECT 1 AS x FROM users WHERE username = ?', username);
  res.json({ available: !taken });
});

app.post('/api/signup', async (req, res) => {
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'bad_request' });
  if (signupByIp.blocked(clientIp(req))) return res.status(429).json({ error: 'too_many' });
  const username = cleanUsername(req.body.username);
  // The display name is required: an account cannot be created without one.
  const name = cleanName(req.body.name);
  const password = req.body.password;
  // الإيميل بقى مطلوب في التسجيل، ورقم الهاتف اختياري.
  const email = cleanEmail(req.body.email);
  const phone = cleanPhone(req.body.phone);
  const pub = cleanKeyJson(req.body.publicKey);
  const wrapped = cleanKeyJson(req.body.wrappedKey);
  if (!validUsername(username)) return res.status(400).json({ error: 'bad_username' });
  if (!name) return res.status(400).json({ error: 'bad_name' });
  if (!validPassword(password)) return res.status(400).json({ error: 'bad_password' });
  if (!email) return res.status(400).json({ error: 'bad_email' });
  // عنوان مستحيل يوصل عليه بريد بيترفض هنا، قبل أي إرسال: الباونس بتضر سمعة المرسل.
  if (!(await emailDeliverable(email)).ok) return res.status(400).json({ error: 'email_undeliverable' });
  if (phone === null) return res.status(400).json({ error: 'bad_phone' });
  if (RESERVED.has(username) || db.get('SELECT 1 AS x FROM users WHERE username = ?', username)) {
    // Same time as a real sign-up, so a taken name cannot be told apart by how fast the answer comes back.
    await hashPassword(password);
    return res.status(409).json({ error: 'username_taken' });
  }
  // إيميل واحد لحساب واحد: مربوط بحساب تاني، أو مستني تأكيد لحساب تاني.
  if (emailInUse(email)) {
    await hashPassword(password);
    return res.status(409).json({ error: 'email_taken' });
  }
  // مفيش مسار إرسال شغال = مفيش تسجيل. حساب من غير كود مفيش طريقة يكمّل بيها،
  // فبنرفض قبل ما نعمل أي حاجة بدل ما نسيب حساب مقفول على صاحبه.
  if (!mailUsable()) return res.status(503).json({ error: 'mail_unavailable' });
  signupByIp.hit(clientIp(req));
  const hash = await hashPassword(password);
  const recovery = cleanKeyJson(req.body.recovery);
  let id;
  try {
    const info = db.run('INSERT INTO users (username, name, named, pass_hash, is_bot, created_at, pub_key, wrapped_key, recovery_key, phone, must_verify, pending_email) VALUES (?, ?, 1, ?, 0, ?, ?, ?, ?, ?, 1, ?)',
      username, name, hash, Date.now(), pub && wrapped ? pub : null, pub && wrapped ? wrapped : null, pub && wrapped && recovery ? recovery : null, phone || null, email);
    id = Number(info.lastInsertRowid);
    log(`signup ok id=${id} pid=${process.pid} users_now=${db.get('SELECT COUNT(*) AS n FROM users').n}`);
  } catch (e) {
    return res.status(409).json({ error: 'username_taken' });
  }
  if (botId) {
    db.run('INSERT OR IGNORE INTO contacts (user_id, contact_id, created_at) VALUES (?, ?, ?)', id, botId, Date.now());
    db.run('INSERT OR IGNORE INTO contacts (user_id, contact_id, created_at) VALUES (?, ?, ?)', botId, id, Date.now());
  }
  // الجلسة بتفضل مفتوحة بعد قفل المتصفح أو التطبيق: الكوكي بتعيش نفس عمر الجلسة على السيرفر.
  // تحية أول فتح: صف مستني، بيتعرض مرة واحدة أول ما صاحب الحساب يفتح التطبيق.
  try {
    const sid = Number(db.run("INSERT INTO greeting_sends (created_by, kind, mode, recipients, created_at) VALUES (NULL, 'first_open', 'auto', 1, ?)", Date.now()).lastInsertRowid);
    db.run("INSERT INTO greetings (user_id, send_id, kind, created_by, created_at) VALUES (?, ?, 'first_open', NULL, ?)", id, sid, Date.now());
  } catch (e) { log('greeting row failed: ' + (e && e.message)); }
  // كود التأكيد بيتبعت في نفس الطلب، عشان الرد يقول بصراحة اتبعت ولا لأ.
  // لو الإرسال فشل الحساب بيفضل موجود ولسه مقفول، والمستخدم يقدر يطلب كود تاني من نفس الشاشة.
  const code = newCode();
  const linkTok = newToken();
  storeCode(id, 'link', code, email, tokenHash(linkTok));
  const verify = { sent: false, error: null, to: maskEmail(email) };
  try {
    await mail.sendCode({ to: email, code, purpose: 'link', log, link: confirmLinkFor(req, linkTok) });
    verify.sent = true;
  } catch (e) {
    verify.error = (e && e.code) || 'unknown';
    log('signup mail failed', verify.error);
  }
  // Remember Me on sign-up: the checkbox value decides the cookie length (missing = remembered, as before).
  setSessionCookie(res, createSession(id, req.headers['user-agent']), req.body.remember !== false);
  res.status(201).json({ user: meView(id), verify });
});

// بعد دخول ناجح: الجهاز ياخد (أو يجدد) كوكي «جهاز موثوق» HttpOnly على /api بس. بنخزن الهاش بس.
function rememberDevice(res, userId, existingHash) {
  const now = Date.now();
  if (existingHash) { db.run('UPDATE trusted_devices SET last_used = ? WHERE token_hash = ?', now, existingHash); return; }
  const tok = crypto.randomBytes(32).toString('base64url');
  db.run('INSERT INTO trusted_devices (token_hash, user_id, created_at, last_used) VALUES (?, ?, ?, ?)', tokenHash(tok), userId, now, now);
  const parts = [`${TD_COOKIE}=${tok}`, 'HttpOnly', 'Path=/api', 'SameSite=Lax', `Max-Age=${TD_MAX_AGE}`];
  if (COOKIE_SECURE) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

app.post('/api/login', async (req, res) => {
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'bad_request' });
  const username = cleanUsername(req.body.username);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const ip = clientIp(req);
  const userKey = 'u:' + username, ipKey = 'ip:' + ip, pairKey = 'p:' + username + '|' + ip;
  // تحت هجوم عام الحدود بتضيق: المحاولات المسموحة للاسم من نفس المكان ٢ بدل ٥، وسقف الاسم ٢٠ بدل ٥٠.
  const storm = loginFailAll.blocked('all');
  const pairMax = storm ? 2 : 5, userCap = storm ? 20 : LOGIN_USER_CAP;
  const row = db.get('SELECT id, username, name, pass_hash FROM users WHERE username = ? AND is_bot = 0', username);
  // جهاز موثوق لنفس الحساب؟ ساعتها حدّه الخاص بس هو اللي بيتحسب، فهجوم من مكان تاني مايقفلش الحساب على صاحبه.
  const tdTok = parseCookies(req.headers.cookie)[TD_COOKIE];
  const tdHash = tdTok && tdTok.length <= 100 ? tokenHash(tdTok) : null;
  const td = tdHash && row ? db.get('SELECT user_id FROM trusted_devices WHERE token_hash = ?', tdHash) : null;
  const trusted = !!(td && td.user_id === row.id);
  const devKey = trusted ? 'd:' + tdHash : null;
  const blocked = trusted
    ? loginByDevice.blocked(devKey)
    : (loginByPair.count(pairKey) >= pairMax || loginByUser.count(userKey) >= userCap || loginByIp.blocked(ipKey));
  if (blocked) {
    const waitSec = trusted ? Math.max(loginByDevice.retryAfterSec(devKey), 60) : Math.max(loginByPair.retryAfterSec(pairKey), loginByIp.retryAfterSec(ipKey), 60);
    res.setHeader('Retry-After', String(waitSec));
    return res.status(429).json({ error: 'too_many', retry_after: waitSec });
  }
  // Always run one hash check so unknown usernames take as long as wrong passwords.
  const ok = password.length > 0 && password.length <= 128 && await verifyPassword(password, row ? row.pass_hash : 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA');
  // A correct password always gets in: الحظر بيمنع التخمين، مش بيمنع صاحب الحساب اللي فاكر باسورده.
  if (row && ok) {
    loginByPair.reset(pairKey);
    if (devKey) loginByDevice.reset(devKey);
    // تفضيل الجهاز: لو المستخدم شال علامة "تذكرني" بنعمل كوكي للجلسة بس، وغير كده (ومنها تطبيق الموبايل اللي مش بيبعت الحقل) بيفضل داخل 30 يوم.
    setSessionCookie(res, createSession(row.id, req.headers['user-agent']), req.body.remember !== false);
    // جهاز مشترك (شال «تذكرني») مايبقاش موثوق.
    if (req.body.remember !== false) rememberDevice(res, row.id, trusted ? tdHash : null);
    return res.json({ user: meView(row.id) });
  }
  if (devKey) loginByDevice.hit(devKey);
  loginByPair.hit(pairKey); loginByUser.hit(userKey); loginByIp.hit(ipKey); loginFailAll.hit('all');
  if (!trusted && loginByPair.count(pairKey) > pairMax) {
    const waitSec = loginByPair.retryAfterSec(pairKey);
    res.setHeader('Retry-After', String(waitSec));
    return res.status(429).json({ error: 'too_many', retry_after: waitSec });
  }
  return res.status(401).json({ error: 'invalid_credentials' });
});

app.post('/api/logout', (req, res) => {
  // Logging out only ends this session. It never deletes the account, with or without an email.
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token && currentUser(req)) { db.run('DELETE FROM sessions WHERE token_hash = ?', tokenHash(token)); push.releaseSession(tokenHash(token)); }
  clearSessionCookie(res);
  res.json({ ok: true });
});

// إيميل مستعمل؟ مربوط بحساب تاني، أو مستني تأكيد لحساب تاني.
function emailInUse(email, exceptId) {
  return !!db.get('SELECT 1 AS x FROM users WHERE id != ? AND (email = ? OR pending_email = ?)', exceptId || 0, email, email);
}
// مسار إرسال شغال؟ في الإنتاج لازم مزوّد مضبوط فعلاً. محليًا (وضع الكونسول) الكود بيتكتب في اللوج،
// وده مسار التطوير والاختبار بس.
function mailUsable() { return mail.configured() || process.env.NODE_ENV !== 'production'; }
// عنوان مش هيوصل عليه بريد = مفيش إرسال. الباونس بتضر سمعة الإيميل اللي بيبعت منه الأكواد،
// فبنرفض قبل الإرسال: نطاقات محجوزة للاختبار (.local .test .invalid .example ...) أو دومين مالوش MX.
const RESERVED_MAIL_SUFFIX = ['.local', '.localhost', '.test', '.invalid', '.example', '.internal', '.home', '.lan', '.localdomain'];
const mxCache = new Map();
// الفحص شغال مع أي مزوّد حقيقي بيبعت على النت (جيميل API أو مزوّد HTTP). سيرفر SMTP وهمي في الاختبارات
// مش بيوصّل حاجة أصلاً، فمفيش باونس منه. MAIL_VERIFY_DOMAIN=on/off بيجبر الفحص أو بيقفله.
const REAL_MAIL_MODES = ['gmail_api', 'brevo', 'sendgrid', 'smtp2go', 'mailjet'];
function mailDomainCheckOn() {
  const forced = String(process.env.MAIL_VERIFY_DOMAIN || '').toLowerCase();
  if (forced === 'on') return true;
  if (forced === 'off') return false;
  try { return REAL_MAIL_MODES.includes(mail.mode()); } catch (e) { return false; }
}
async function emailDeliverable(email) {
  // في التطوير والاختبار مفيش إرسال حقيقي أصلاً (الكود بيتطبع في اللوج)، فمفيش باونس ومفيش داعي نسأل DNS.
  if (!mailDomainCheckOn()) return { ok: true };
  const dom = String(email || '').split('@')[1] || '';
  const lower = dom.toLowerCase();
  if (!lower) return { ok: false, reason: 'fake' };
  if (RESERVED_MAIL_SUFFIX.some(t => lower === t.slice(1) || lower.endsWith(t))) return { ok: false, reason: 'fake' };
  const hit = mxCache.get(lower);
  if (hit && hit.exp > Date.now()) return hit.val;
  let val;
  try {
    const mx = await dns.promises.resolveMx(lower);
    const usable = Array.isArray(mx) && mx.some(r => r && r.exchange && r.exchange !== '.');
    if (usable) val = { ok: true };
    else {
      // دومين بياخد بريد على سجل A بس (نادر لكن موجود) — منرفضهوش.
      const a = await dns.promises.resolve4(lower).catch(() => []);
      val = a && a.length ? { ok: true } : { ok: false, reason: 'nodomain' };
    }
  } catch (e) {
    const code = (e && e.code) || '';
    // الدومين مش موجود خالص = مرفوض. أي عطل تاني في DNS بتاعنا = منرفضش المستخدم بسببه.
    val = (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'NXDOMAIN') ? { ok: false, reason: 'nodomain' } : { ok: true };
  }
  mxCache.set(lower, { val, exp: Date.now() + 10 * 60 * 1000 });
  return val;
}

// الموعد النهائي لربط الإيميل، بيتعرض للحسابات اللي لسه من غير إيميل بس.
function emailDeadlineFor(r) {
  if (!r || r.email || r.is_bot) return null;
  if (!sweepCanStillDelete()) return null;
  return MAIL_DEADLINE_AT;
}

// What the browser needs after sign-in: name, Gmail state and the end-to-end key blobs (still locked by the password).
function meView(id) {
  const r = db.get('SELECT username, name, named, email, pending_email, must_verify, phone, is_bot, pub_key, wrapped_key, recovery_key, title, created_at FROM users WHERE id = ?', id);
  return {
    id, username: r.username, name: r.name, named: !!r.named, emailLinked: !!r.email,
    // بيانات الحساب في الإعدادات: الإيميل الكامل بيتقرا في الواجهة مقنّع وبيتفتح بزرار «إظهار»،
    // وتاريخ التسجيل بيتعرض «مسجل من …». دي بيانات صاحب الجلسة نفسه، ومالهاش أي علاقة بمنطق الإيميل أو الحذف.
    email: r.email || null,
    createdAt: r.created_at || null,
    // الحساب اللي لسه ما أكدش إيميله: الواجهة بتعرض خطوة الكود بدل التطبيق.
    verifyRequired: !!(r.must_verify && !r.email),
    pendingEmail: r.pending_email ? maskEmail(r.pending_email) : null,
    emailDeadlineAt: emailDeadlineFor(r),
    phone: r.phone || null,
    mailReady: mailUsable(),
    hasRecovery: !!r.recovery_key,
    // لقب الإدارة بيكسب لو موجود؛ وإلا لقب المتجر، والشارة من المتجر.
    title: TITLE_OF(r.title) || shop.decor(db, id).title,
    badge: shop.decor(db, id).badge,
    tiktokImport: canTiktokLink(r.username),
    keys: r.pub_key && r.wrapped_key ? { publicKey: JSON.parse(r.pub_key), wrapped: JSON.parse(r.wrapped_key) } : null,
  };
}
app.get('/api/me', requireUser, (req, res) => res.json({ user: meView(req.me.id) }));

// An account that has no display name yet picks one here before it can use the app.
app.post('/api/me/name', requireUser, (req, res) => {
  const key = 'name:' + req.me.id;
  if (nameByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const name = cleanName(req.body && req.body.name);
  if (!name) return res.status(400).json({ error: 'bad_name' });
  nameByUser.hit(key);
  db.run('UPDATE users SET name = ?, named = 1 WHERE id = ?', name, req.me.id);
  res.json({ user: meView(req.me.id) });
});

// ---------- devices (signed-in sessions) ----------
app.get('/api/me/sessions', requireUser, (req, res) => {
  const cur = req.me.sessionHash ? db.get('SELECT rowid AS rid FROM sessions WHERE token_hash = ?', req.me.sessionHash) : null;
  const curRid = cur ? cur.rid : null;
  const rows = db.all('SELECT rowid AS rid, ua, created_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC', req.me.id, Date.now());
  res.json({ sessions: rows.map(r => ({
    id: r.rid,
    ua: r.ua || 'جهاز غير معروف',
    created_at: r.created_at,
    current: r.rid === curRid,
  })) });
});
app.delete('/api/me/sessions/:id', requireUser, (req, res) => {
  const id = validId(req.params.id);
  if (!id) return res.status(400).json({ error: 'bad_request' });
  const r = db.run('DELETE FROM sessions WHERE rowid = ? AND user_id = ?', id, req.me.id);
  if (!r.changes) return res.status(404).json({ error: 'not_found' });
  res.json({ ok: true });
});

// ---------- recovery key (keeps old encrypted messages readable after a password reset) ----------
app.post('/api/me/recovery-key', requireUser, async (req, res) => {
  const password = typeof (req.body || {}).password === 'string' ? req.body.password : '';
  const wrapped = cleanKeyJson((req.body || {}).wrapped);
  if (!wrapped) return res.status(400).json({ error: 'bad_keys' });
  if (password.length > 128) return res.status(400).json({ error: 'bad_password' });
  const u = db.get('SELECT pass_hash FROM users WHERE id = ?', req.me.id);
  if (!(await verifyPassword(password, u.pass_hash))) return res.status(403).json({ error: 'bad_password' });
  db.run('UPDATE users SET recovery_key = ? WHERE id = ?', wrapped, req.me.id);
  res.json({ ok: true });
});

// المحظورين: قائمة الحسابات اللي أنا حاظرها، عشان أقدر أفك الحظر من الإعدادات.
app.get('/api/me/blocked', requireUser, (req, res) => {
  const rows = db.all("SELECT u.username, u.name FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? AND u.username <> 'deleted-account' ORDER BY b.created_at DESC LIMIT 200", req.me.id);
  res.json({ blocked: rows });
});

// متابعين ومتابَعين: قوائم قابلة للدوس، ومن غير الحساب المحذوف.
function peopleList(req, res, kind) {
  const u = db.get("SELECT id, is_private FROM users WHERE username = ? AND is_bot = 0 AND username <> 'deleted-account'", cleanUsername(req.params.username));
  if (!u) return res.status(404).json({ error: 'user_not_found' });
  if (u.is_private && u.id !== req.me.id && !isFollowing(req.me.id, u.id)) return res.status(403).json({ error: 'locked' });
  // قوايم المتابعين بتفتح باب الوصول لحسابات مش المستخدم بيدور عليها، فبقت لصاحب الحساب بس.
  if (u.id !== req.me.id) return res.status(403).json({ error: 'own_list_only' });
  const rows = kind === 'followers'
    ? db.all("SELECT u.username, u.name, u.avatar FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.followee_id = ? AND u.is_bot = 0 AND u.username <> 'deleted-account' ORDER BY f.created_at DESC LIMIT 200", u.id)
    : db.all("SELECT u.username, u.name, u.avatar FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? AND u.is_bot = 0 AND u.username <> 'deleted-account' ORDER BY f.created_at DESC LIMIT 200", u.id);
  res.json({ people: rows.map(r => ({ username: r.username, name: r.name, avatar: photoUrl(r.avatar) })) });
}
app.get('/api/profile/:username/followers', requireUser, (req, res) => peopleList(req, res, 'followers'));
app.get('/api/profile/:username/following', requireUser, (req, res) => peopleList(req, res, 'following'));

// End-to-end keys. The server stores the public key and the password-wrapped private key, never the private key.
app.put('/api/keys', requireUser, (req, res) => {
  const pub = cleanKeyJson(req.body && req.body.publicKey);
  const wrapped = cleanKeyJson(req.body && req.body.wrappedKey);
  if (!pub || !wrapped) return res.status(400).json({ error: 'bad_keys' });
  const r = db.run('UPDATE users SET pub_key = ?, wrapped_key = ? WHERE id = ? AND pub_key IS NULL', pub, wrapped, req.me.id);
  if (!r.changes) return res.status(409).json({ error: 'keys_exist' });
  res.json({ ok: true });
});
app.get('/api/keys/:username', requireUser, (req, res) => {
  const r = db.get('SELECT pub_key FROM users WHERE username = ? AND is_bot = 0', cleanUsername(req.params.username));
  if (!r) return res.status(404).json({ error: 'user_not_found' });
  res.json({ publicKey: r.pub_key ? JSON.parse(r.pub_key) : null });
});

app.get('/api/users', requireUser, (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 40);
  if ([...q].length < 2) return res.json({ users: [] });
  const like = '%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%';
  const rows = db.all(
    `SELECT u.id, u.username, u.name FROM users u WHERE u.is_bot = 0 AND u.username <> 'deleted-account' AND u.id != ?
     AND (u.username LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\')
     AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
     ORDER BY u.username LIMIT 20`,
    req.me.id, like, like, req.me.id, req.me.id
  );
  res.json({ users: rows.map(r => ({ username: r.username, name: r.name, isContact: isContact(req.me.id, r.id), following: isFollowing(req.me.id, r.id) })) });
});

// The consent flag and assistant availability are private to the signed-in account.
app.get('/api/bot/status', requireUser, (req, res) => {
  if (!BOT_ENABLED || !botId || !isContact(req.me.id, botId) || isBlockedEither(req.me.id, botId)) return res.status(404).json({ error: 'not_found' });
  const provider = zynexProvider.status();
  const available = provider.ready;
  res.setHeader('Cache-Control', 'no-store');
  res.json({ available, consented: botConsented(req.me.id), wide: botConsentWide(req.me.id), issue: available ? null : provider.code });
});

app.post('/api/bot/consent', requireUser, (req, res) => {
  if (!BOT_ENABLED || !botId || !isContact(req.me.id, botId) || isBlockedEither(req.me.id, botId)) return res.status(404).json({ error: 'not_found' });
  const key = 'bot-consent:' + req.me.id;
  if (botConsentByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  botConsentByUser.hit(key);
  if (!zynexProvider.status().ready) return res.status(503).json({ error: 'bot_unavailable' });
  if (!req.body || req.body.confirm !== true) return res.status(400).json({ error: 'bot_consent_required' });
  db.run('INSERT INTO bot_consents (user_id, accepted_at, terms_version) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET accepted_at = excluded.accepted_at, terms_version = excluded.terms_version', req.me.id, Date.now(), BOT_CONSENT_VERSION);
  res.json({ ok: true, consented: true });
});

app.delete('/api/bot/consent', requireUser, (req, res) => {
  if (!BOT_ENABLED || !botId || !isContact(req.me.id, botId)) return res.status(404).json({ error: 'not_found' });
  db.run('DELETE FROM bot_consents WHERE user_id = ?', req.me.id);
  res.json({ ok: true, consented: false });
});

// ---------- ربط حساب العضو بالمساعد ----------
// كل المسارات دي بتشتغل بكوكي العضو نفسه، ومابتديش أي توكن لأي حد: الإذن صف في القاعدة.
// كلمة السر بتتستخدم مرة واحدة للتحقق هنا، ومش بتتخزن ومش بتتسجل في أي مكان.
const botLinkByUser = makeLimiter({ limit: 8, windowMs: 60 * 60 * 1000 });

// أخطاء التنفيذ بالعربي: العضو لازم يفهم ليه الإجراء ماحصلش.
const BOT_ERRORS = {
  too_many: 'الحد الأقصى للحركة في وقت قصير، جرّب بعد شوية',
  not_found: 'الحاجة المطلوبة مش موجودة',
  not_yours: 'الحاجة دي مش بتاعتك',
  blocked: 'فيه حظر بينكم',
  user_not_found: 'الحساب مش موجود',
  bad_target: 'مش مسموح بالحركة دي',
  bad_action: 'الطلب مش مفهوم',
  failed: 'حصل خطأ',
  story_limit: 'وصلت لحد الستوريز المسموح في الوقت ده',
};

function botErr(code) { const e = new Error(code); e.code = code; return e; }

// تنفيذ إجراء باسم العضو: نفس الجداول ونفس الحدود ونفس قواعد الخصوصية اللي مسار الواجهة بيستخدمها.
// مفيش هنا أي طريق لحساب حد تاني: كل كتابة مربوطة بـuserId، ومسح البوست بيتأكد إنه بتاعه.
function botExecute(userId, norm) {
  const action = norm.action;
  const payload = norm.payload;
  if (action === 'post.create') {
    const key = 'post:' + userId;
    if (postByUser.blocked(key)) throw botErr('too_many');
    postByUser.hit(key);
    const info = db.run("INSERT INTO posts (user_id, kind, body, file, created_at) VALUES (?, 'text', ?, NULL, ?)", userId, payload.body, Date.now());
    const id = Number(info.lastInsertRowid);
    postTags.saveTags(db, id, payload.body);
    return { postId: id, url: '/p/' + id };
  }
  if (action === 'post.delete') {
    const post = db.get('SELECT user_id, file FROM posts WHERE id = ?', payload.postId);
    if (!post) throw botErr('not_found');
    if (post.user_id !== userId) throw botErr('not_yours');
    db.run('DELETE FROM posts WHERE id = ?', payload.postId);
    const filePath = post.file ? uploads.filePath(UPLOAD_ABS, post.file) : null;
    if (filePath) {
      let bytes = 0;
      try { bytes = fs.statSync(filePath).size; } catch (_) { /* already gone */ }
      fs.rm(filePath, { force: true }, () => {});
      if (bytes) storage.refund(userId, bytes);
    }
    return { postId: payload.postId };
  }
  if (action === 'profile.bio') {
    db.run('UPDATE users SET bio = ? WHERE id = ?', payload.bio, userId);
    return { bio: payload.bio };
  }
  if (action === 'story.create') {
    const key = 'up:' + userId;
    if (uploadByUser.blocked(key)) throw botErr('too_many');
    const active = db.get('SELECT COUNT(*) AS n FROM stories WHERE user_id = ? AND expires_at > ?', userId, Date.now());
    if (active && Number(active.n) >= STORY_MAX_ACTIVE) throw botErr('story_limit');
    uploadByUser.hit(key);
    const now = Date.now();
    const info = db.run(`INSERT INTO stories (user_id, file, kind, bg_idx, text, caption, audience, audio_file, audio_type, music_name, music_track_id, music_start, music_len, created_at, expires_at)
      VALUES (?, '', 'text', ?, ?, NULL, ?, NULL, NULL, NULL, NULL, 0, 30, ?, ?)`,
    userId, payload.bg, payload.text, payload.audience, now, now + STORY_TTL_MS);
    return { storyId: Number(info.lastInsertRowid) };
  }
  if (action === 'profile.name') {
    const key = 'name:' + userId;
    if (nameByUser.blocked(key)) throw botErr('too_many');
    nameByUser.hit(key);
    db.run('UPDATE users SET name = ?, named = 1 WHERE id = ?', payload.name, userId);
    return { name: payload.name };
  }
  if (action === 'follow') {
    const u = db.get('SELECT id, username, is_bot, is_private FROM users WHERE username = ?', payload.username);
    if (!u || u.is_bot) throw botErr('user_not_found');
    if (u.id === userId) throw botErr('bad_target');
    if (isBlockedEither(userId, u.id)) throw botErr('blocked');
    const key = 'fol:' + userId;
    if (followByUser.blocked(key)) throw botErr('too_many');
    followByUser.hit(key);
    if (!payload.on) {
      db.run('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?', userId, u.id);
      db.run('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', userId, u.id);
      return { username: u.username, followed: false };
    }
    if (isFollowing(userId, u.id)) return { username: u.username, followed: true, already: true };
    // حساب خاص: المتابعة طلب، إلا لو اللي بيتابع حسابه عام (نفس قاعدة مسار المتابعة).
    const meRow = db.get('SELECT is_private FROM users WHERE id = ?', userId);
    const followerIsPublic = !!meRow && !meRow.is_private;
    if (u.is_private && !followerIsPublic) {
      db.run('INSERT OR IGNORE INTO follow_requests (requester_id, target_id, created_at) VALUES (?, ?, ?)', userId, u.id, Date.now());
      notify(u.id, userId, 'follow_request', null);
      return { username: u.username, followed: false, requested: true };
    }
    db.run('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)', userId, u.id, Date.now());
    notify(u.id, userId, 'follow', null);
    exploreSignal(userId, 'follow', 'user', u.id);
    return { username: u.username, followed: true };
  }
  throw botErr('bad_action');
}

function botChatReady(userId) {
  return !!(BOT_ENABLED && botId && isContact(userId, botId) && !isBlockedEither(userId, botId));
}

function botLinkState(userId) {
  const link = botLink.activeLink(db, userId);
  return {
    linked: !!link,
    scopes: link ? link.scopes : [],
    since: link ? link.since : null,
    expiresAt: link ? link.expiresAt : null,
    available: botLink.ACTIONS,
    actions: botLink.recentActions(db, userId),
    pending: botLink.pendingFor(db, userId),
  };
}

// لينك مؤقت لخدمة ليو تجيب منه الـAPK: توكن عشوائي ٢٥٦ بت، عمره نص ساعة، ومابيتفتحش بجلسة.
// الملف ده هو نسخة العضو نفسه اللي بعتها للبوت، وبيتشال من عندنا بعد الشغل.
app.get('/api/apk/:token', (req, res) => {
  const hit = apkJobs.lookup(req.params.token);
  if (!hit) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="app.apk"');
  res.setHeader('Cache-Control', 'no-store');
  const stream = fs.createReadStream(hit.path);
  stream.on('error', () => { if (!res.headersSent) res.status(404).end(); });
  stream.pipe(res);
});

app.get('/api/bot/link', requireUser, (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Cache-Control', 'no-store');
  res.json(botLinkState(req.me.id));
});

// الموافقة: كلمة السر بتتأكد هنا (زي شاشة الدخول بالظبط)، وبعدها الأذونات بتتحفظ.
app.post('/api/bot/link', requireUser, async (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  const key = 'link:' + req.me.id;
  if (botLinkByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const scopes = botLink.cleanScopes(req.body && req.body.scopes);
  if (!scopes.length) return res.status(400).json({ error: 'no_scopes' });
  const password = req.body && typeof req.body.password === 'string' ? req.body.password : '';
  if (!password || password.length > 64) return res.status(400).json({ error: 'bad_password' });
  botLinkByUser.hit(key);
  const row = db.get('SELECT pass_hash FROM users WHERE id = ?', req.me.id);
  if (!row || !(await verifyPassword(password, row.pass_hash))) return res.status(403).json({ error: 'bad_password' });
  const link = botLink.grant(db, req.me.id, scopes);
  if (!link) return res.status(400).json({ error: 'no_scopes' });
  log('bot link granted', 'user=' + req.me.id + ' scopes=' + scopes.join(','));
  res.json(botLinkState(req.me.id));
});

app.delete('/api/bot/link', requireUser, (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  botLink.revoke(db, req.me.id);
  log('bot link revoked', 'user=' + req.me.id);
  res.json(botLinkState(req.me.id));
});

app.get('/api/bot/actions', requireUser, (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ actions: botLink.recentActions(db, req.me.id), pending: botLink.pendingFor(db, req.me.id) });
});

// طلب إجراء من لوحة «حسابي مع المساعد»: نفس مسار أوامر الشات، بس من غير كتابة.
app.post('/api/bot/actions', requireUser, (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  const key = 'act:' + req.me.id;
  if (botLinkByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const proposal = botLink.createProposal(db, req.me.id, req.body && req.body.action, req.body && req.body.payload, 'panel');
  if (!proposal) return res.status(400).json({ error: 'bad_action' });
  botLinkByUser.hit(key);
  const link = botLink.activeLink(db, req.me.id);
  const allowed = !!(link && link.scopes.includes(proposal.action));
  sendBotReply(req.me.id, allowed ? BOT_PROPOSAL_LEAD : BOT_PROPOSAL_NO_LINK, { botActionId: proposal.id });
  res.status(201).json({ proposal: botLink.proposalView(proposal) });
});

// تغيير الباسورد من الشات: بنبعت كود على إيميل العضو، وهو بيكتبه هنا،
// وبعدها بنفتحله شاشة تغيير الباسورد في التطبيق. الباسورد الجديد عمره ما بيعدي على الشات ولا على البوت.
async function botStartPassword(userId) {
  const u = db.get('SELECT email FROM users WHERE id = ?', userId);
  if (!u || !u.email) return { sent: false, error: 'no_email' };
  const key = 'pwbot:' + userId;
  if (codeByUser.blocked(key)) return { sent: false, error: 'too_many' };
  codeByUser.hit(key);
  const code = newCode();
  storeCode(userId, 'reset', code, u.email);
  try {
    await mail.sendCode({ to: u.email, code, purpose: 'reset', log });
  } catch (e) {
    log('mail failed', (e && e.code) || 'unknown');
    return { sent: false, error: 'mail_failed' };
  }
  return { sent: true };
}

// الكود اللي العضو بيكتبه في الشات: غلط = «الكود غلط»، صح = شاشة التغيير في التطبيق.
function botPasswordCode(userId, code) {
  if (!botLink.activeLink(db, userId)) return false;
  const row = db.get("SELECT id FROM email_codes WHERE user_id = ? AND purpose = 'reset' AND used = 0 AND expires_at > ? ORDER BY id DESC LIMIT 1", userId, Date.now());
  if (!row) return false;
  const r = checkCode(userId, 'reset', code, 'try:botpw:' + userId);
  if (!r.ok) { sendBotReply(userId, BOT_PW_WRONG); return true; }
  db.run('UPDATE email_codes SET used = 1 WHERE id = ?', r.row.id);
  sendBotReply(userId, BOT_PW_OK);
  sendTo(userId, { type: 'bot_password_change' });
  return true;
}

app.post('/api/bot/password/start', requireUser, async (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  if (!botLink.activeLink(db, req.me.id)) return res.status(403).json({ error: 'link_required' });
  const r = await botStartPassword(req.me.id);
  if (r.sent) { sendBotReply(req.me.id, BOT_PW_SENT); return res.json({ sent: true }); }
  if (r.error === 'no_email') sendBotReply(req.me.id, BOT_PW_NO_EMAIL);
  else if (r.error === 'mail_failed') sendBotReply(req.me.id, BOT_PW_MAIL_FAIL);
  return res.status(r.error === 'too_many' ? 429 : 400).json({ error: r.error });
});

// مسح بوست: العضو بيشوف بوستاته هو وبيختار واحد بضغطة، مش رقم بيتكتب.
// السيرفر بيرجّع بوستات العضو نفسه بس، والباقي زي أي بطاقة: مفيش مسح قبل التأكيد.
app.get('/api/bot/posts', requireUser, (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  const rows = db.all('SELECT id, kind, body, file, created_at FROM posts WHERE user_id = ? ORDER BY id DESC LIMIT 30', req.me.id);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    posts: rows.map((p) => ({
      id: p.id,
      kind: p.kind || 'text',
      text: String(p.body || '').slice(0, 140),
      at: p.created_at,
      thumb: p.file ? photoUrl(p.file) : null,
    })),
  });
});

// «اكتب اللي عايزه»: كلام عادي من العضو -> إجراء واحد -> بطاقة هو بيأكدها.
// ده مش تنفيذ: الناتج بطاقة، والتنفيذ لسه بيد العضو.
const BOT_DESCRIBE_PROMPT = `إنت بتحوّل طلب عضو في «وصلة» لسطر إجراء واحد بس.
الإجراءات المتاحة (واحد منهم بس، أو NOACTION):
[[ACTION:post.create]]{"body":"نص البوست"}[[/ACTION]] — ينشر بوست نصي باسمه (٥٠٠ حرف كحد أقصى)
[[ACTION:post.delete]]{"postId":123}[[/ACTION]] — يمسح بوست من بوستاته
[[ACTION:profile.bio]]{"bio":"النبذة"}[[/ACTION]] — يغيّر النبذة (١٦٠ حرف)
[[ACTION:follow]]{"username":"name","on":true}[[/ACTION]] — يتابع (on:false لإلغاء المتابعة)
[[ACTION:story.create]]{"text":"نص الستوري"}[[/ACTION]] — ينشر ستوري نصي (٣٠٠ حرف، bg من ٠ لـ٥ للخلفية)
[[ACTION:profile.name]]{"name":"الاسم الجديد"}[[/ACTION]] — يغيّر الاسم الظاهر
قواعد: ردك بلوك واحد بس من غير أي شرح. لو الطلب مش واضح أو مش من الأربعة دول اكتب NOACTION وبس.
لو العضو وصف فكرة بوست، اكتب نص البوست بنفسك بالمصري وبأسلوب بسيط.
طلب العضو: `;

const BOT_DESCRIBE_UNKNOWN = 'مش فاهم الطلب ده كإجراء في حسابك. وضّحه أكتر، مثلاً: «انشر بوست عن …» أو «تابع @اسم» أو «غيّر النبذة لـ …».';

app.post('/api/bot/actions/describe', requireUser, async (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  const key = 'desc:' + req.me.id;
  if (botLinkByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const text = cleanBody(req.body && req.body.text, 500);
  if (!text) return res.status(400).json({ error: 'bad_text' });
  if (!zynexProvider.status().ready) return res.status(503).json({ error: 'bot_unavailable' });
  botLinkByUser.hit(key);
  if (!botDailyAllow()) return res.status(429).json({ error: 'too_many' });
  let parsed;
  try {
    const answer = await zynexProvider.generate([{ role: 'user', text: BOT_DESCRIBE_PROMPT + text }], { conv: botConvId(req.me.id) });
    parsed = botLink.parseModelAction(answer || '');
  } catch (err) {
    log('bot describe failed', err instanceof ZynexError ? err.code : 'internal_error');
    return res.status(502).json({ error: 'bot_unavailable' });
  }
  if (!parsed.action) {
    sendBotReply(req.me.id, BOT_DESCRIBE_UNKNOWN);
    return res.json({ ok: false, proposal: null });
  }
  // المسح بالكلام: بنفتح لستة بوستاته، ومابنعملش بطاقة برقم البوست اللي الموديل خمّنه.
  if (parsed.action.action === 'post.delete') {
    sendBotReply(req.me.id, 'اختار البوست اللي عايز تمسحه من اللستة.');
    sendTo(req.me.id, { type: 'bot_picker', kind: 'post.delete' });
    return res.json({ ok: true, picker: 'post.delete' });
  }
  const proposal = botLink.createProposal(db, req.me.id, parsed.action.action, parsed.action.payload, 'describe');
  if (!proposal) return res.status(400).json({ error: 'bad_action' });
  const link = botLink.activeLink(db, req.me.id);
  const allowed = !!(link && link.scopes.includes(proposal.action));
  sendBotReply(req.me.id, allowed ? BOT_PROPOSAL_LEAD : BOT_PROPOSAL_NO_LINK, { botActionId: proposal.id });
  res.status(201).json({ ok: true, proposal: botLink.proposalView(proposal) });
});

app.post('/api/bot/actions/:id/cancel', requireUser, (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  const p = botLink.getProposal(db, req.params.id, req.me.id);
  if (!p) return res.status(404).json({ error: 'not_found' });
  if (!botLink.decide(db, p.id, req.me.id, 'cancelled')) return res.status(409).json({ error: 'not_pending' });
  res.json({ ok: true, status: 'cancelled' });
});

// التنفيذ: إذن + حجز + حدود، وبعدها سجل. الإجراء بيتنفذ مرة واحدة مهما اتداس عليه.
app.post('/api/bot/actions/:id/run', requireUser, (req, res) => {
  if (!botChatReady(req.me.id)) return res.status(404).json({ error: 'not_found' });
  const p = botLink.getProposal(db, req.params.id, req.me.id);
  if (!p) return res.status(404).json({ error: 'not_found' });
  if (p.status !== 'pending') return res.status(409).json({ error: 'not_pending', status: p.status });
  if (p.expires_at <= Date.now()) return res.status(410).json({ error: 'expired' });
  // الحمولة بتتحقق تاني وقت التنفيذ، مش بس وقت ما البطاقة اتعملت.
  const norm = botLink.normalize(p.action, p.payload);
  if (!norm) return res.status(400).json({ error: 'bad_action' });
  const link = botLink.activeLink(db, req.me.id);
  if (!link || !link.scopes.includes(norm.action)) return res.status(403).json({ error: 'scope_missing', scopes: link ? link.scopes : [] });
  if (!botLink.claim(db, p.id, req.me.id)) return res.status(409).json({ error: 'not_pending' });
  let result;
  try {
    result = botExecute(req.me.id, norm);
  } catch (err) {
    const code = (err && err.code) || 'failed';
    const why = BOT_ERRORS[code] || BOT_ERRORS.failed;
    botLink.finish(db, p.id, req.me.id, 'failed', { code });
    botLink.record(db, { userId: req.me.id, action: norm.action, summary: p.summary, status: 'failed', result: { code }, proposalId: p.id });
    sendBotReply(req.me.id, 'مقدرتش أنفّذ «' + p.summary + '»: ' + why + '. مفيش حاجة اتغيرت في حسابك.');
    return res.status(code === 'too_many' ? 429 : 400).json({ error: code });
  }
  botLink.finish(db, p.id, req.me.id, 'done', result);
  botLink.record(db, { userId: req.me.id, action: norm.action, summary: p.summary, status: 'done', result, proposalId: p.id });
  botLink.touch(db, req.me.id);
  sendBotReply(req.me.id, '✅ اتنفذ: ' + p.summary);
  res.json({ ok: true, action: norm.action, summary: p.summary, result });
});

app.get('/api/contacts', requireUser, (req, res) => {
  const rows = db.all(
    `SELECT u.id, u.username, u.name, u.avatar, u.is_bot FROM contacts c JOIN users u ON u.id = c.contact_id WHERE c.user_id = ? ORDER BY u.is_bot DESC, u.username`,
    req.me.id
  );
  const dec = shop.decorMap(db, rows.map(c => c.id));
  const look = id => dec.get(Number(id)) || { badge: null, title: null };
  const out = rows.map(c => {
    // A blocked pair sees only the name: no unread count or last message.
    if (isBlockedEither(req.me.id, c.id)) {
      return { username: c.username, name: c.name, avatar: photoUrl(c.avatar), isBot: !!c.is_bot, unread: 0, last: null, badge: null, shopTitle: null };
    }
    const last = db.get(`${MSG_SQL} WHERE ((m.from_id = ? AND m.to_id = ?) OR (m.from_id = ? AND m.to_id = ?)) AND NOT EXISTS (SELECT 1 FROM hidden_messages h WHERE h.user_id = ? AND h.kind = 'p' AND h.message_id = m.id) ORDER BY m.id DESC LIMIT 1`, req.me.id, c.id, c.id, req.me.id, req.me.id);
    const unread = unreadCount(req.me.id, c.id);
    return {
      username: c.username, name: c.name, avatar: photoUrl(c.avatar), isBot: !!c.is_bot, unread,
      badge: look(c.id).badge,
      shopTitle: look(c.id).title,
      last: last ? { text: last.text, ts: last.ts, mine: last.from_id === req.me.id, enc: !!last.enc, kind: last.kind || 'text' } : null,
    };
  });
  res.json({ contacts: out });
});

app.post('/api/contacts', requireUser, (req, res) => {
  const username = cleanUsername(req.body && req.body.username);
  if (!validUsername(username) && username !== BOT_USER) return res.status(400).json({ error: 'bad_username' });
  if (username === req.me.username) return res.status(400).json({ error: 'self' });
  const other = db.get('SELECT id, username, name, is_bot FROM users WHERE username = ?', username);
  // A blocked pair gets the same answer as an unknown name, so a block cannot be detected this way.
  if (!other || (other.id !== req.me.id && isBlockedEither(req.me.id, other.id))) return res.status(404).json({ error: 'user_not_found' });
  const now = Date.now();
  db.run('INSERT OR IGNORE INTO contacts (user_id, contact_id, created_at) VALUES (?, ?, ?)', req.me.id, other.id, now);
  db.run('INSERT OR IGNORE INTO contacts (user_id, contact_id, created_at) VALUES (?, ?, ?)', other.id, req.me.id, now);
  res.json({ contact: { username: other.username, name: other.name, isBot: !!other.is_bot } });
});

app.get('/api/messages', requireUser, (req, res) => {
  const withU = cleanUsername(req.query.with);
  const other = db.get('SELECT id FROM users WHERE username = ?', withU);
  // Message history is private even when a member guesses another username.
  // A missing user, a non-contact and a blocked pair all get the same answer.
  if (!other || (other.id !== req.me.id && (!isContact(req.me.id, other.id) || isBlockedEither(req.me.id, other.id)))) return res.status(404).json({ error: 'not_found' });
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const rows = db.all(
    `${MSG_SQL} WHERE ((m.from_id = ? AND m.to_id = ?) OR (m.from_id = ? AND m.to_id = ?)) AND m.id < ? AND NOT EXISTS (SELECT 1 FROM hidden_messages h WHERE h.user_id = ? AND h.kind = 'p' AND h.message_id = m.id) AND (m.expires_at IS NULL OR m.expires_at > ?) ORDER BY m.id DESC LIMIT ?`,
    req.me.id, other.id, other.id, req.me.id, before, req.me.id, Date.now(), limit
  );
  const liked = new Set(rows.length ? db.all(`SELECT message_id FROM message_likes WHERE user_id = ? AND message_id IN (${rows.map(() => '?').join(',')})`, req.me.id, ...rows.map(r => r.id)).map(r => r.message_id) : []);
  const lo = Math.min(req.me.id, other.id), hi = Math.max(req.me.id, other.id);
  const pinRow = db.get('SELECT message_id AS id FROM chat_pins WHERE lo_id = ? AND hi_id = ?', lo, hi);
  const pinMsg = pinRow ? db.get(`${MSG_SQL} WHERE m.id = ?`, pinRow.id) : null;
  res.json({
    messages: rows.reverse().map(r => ({ ...viewFor(r, req.me.id), liked: liked.has(r.id) })),
    timer: timerFor(req.me.id, other.id),
    pinned: pinMsg && !pinMsg.deleted_at ? { id: pinMsg.id, text: pinMsg.text, kind: pinMsg.kind || 'text', enc: !!pinMsg.enc } : null,
  });
});

// Advances the reader's unread cursor. Only the unread count is kept; no read receipt is sent to the other person.
app.post('/api/chats/:username/read', requireUser, (req, res) => {
  const other = db.get('SELECT id FROM users WHERE username = ?', cleanUsername(req.params.username));
  if (!other || other.id === req.me.id || !isContact(req.me.id, other.id) || isBlockedEither(req.me.id, other.id)) return res.status(404).json({ error: 'not_found' });
  advanceReadCursor(req.me.id, other.id);
  res.json({ ok: true, unread: unreadCount(req.me.id, other.id) });
});

// ---------- uploads, profile, stories, feed, Gmail link and password reset ----------
// Every route below needs a signed-in member, except the two password-reset steps.
const rawImage = express.raw({ type: () => true, limit: uploads.MAX_BYTES });
// A story is either a raw image body or a JSON body (text story, image data URL, music).
const storyBody = (req, res, next) => (/^application\/json\b/i.test(String(req.headers['content-type'] || ''))
  ? express.json({ limit: '256kb' })(req, res, next)
  : rawImage(req, res, next));
const UPLOAD_ABS = path.resolve(UPLOAD_DIR);
const photoUrl = f => (f ? '/uploads/' + f : null);
// الإيميل المقنّع: أول ٣ حروف وآخر حرفين، والدومين مقنّع برضه، واللاحقة (.com) بتفضل عشان الشكل يبان مألوف.
// كفاية إن صاحبه يعرف إيميله، ومش كفاية لحد تاني.
const maskEmail = (e) => {
  const s = String(e || '');
  const at = s.lastIndexOf('@');
  if (at < 1) return '';
  const local = s.slice(0, at), domain = s.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  const maskLocal = local.length >= 8 ? local.slice(0, 3) + '•••' + local.slice(-2)
    : local.length >= 4 ? local.slice(0, 3) + '•••'
      : local.slice(0, 1) + '•••';
  const maskHost = host.length >= 4 ? host.slice(0, 3) + '•••' : host.slice(0, 1) + '•••';
  return maskLocal + '@' + maskHost + tld;
};
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const hashCode = (userId, purpose, code) => tokenHash(`${userId}|${purpose}|${code}`);
const validId = v => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const userBrief = r => ({ username: r.username, name: r.name, avatar: photoUrl(r.avatar), title: TITLE_OF(r.title) });

function uploadError(res, e) {
  const map = { empty_file: [400, 'empty_file'], too_large: [413, 'too_large'], not_image: [415, 'not_image'] };
  const m = map[e.code];
  if (m) return res.status(m[0]).json({ error: m[1] });
  log('upload failed', e.message);
  return res.status(500).json({ error: 'server_error' });
}

// Checks a typed code against the newest unused code of that purpose. Wrong tries are counted;
// after CODE_MAX_TRIES the code is void and a new one must be requested.
function checkCode(userId, purpose, code, keyOverride) {
  const key = keyOverride || 'try:' + purpose + ':' + userId;
  if (codeTryByUser.blocked(key)) return { err: 429, error: 'too_many', retryAfterSec: codeTryByUser.retryAfterSec(key) };
  const r = db.get(
    'SELECT id, code_hash, target, attempts FROM email_codes WHERE user_id = ? AND purpose = ? AND used = 0 AND expires_at > ? ORDER BY id DESC LIMIT 1',
    userId, purpose, Date.now()
  );
  if (!r || r.attempts >= CODE_MAX_TRIES) {
    if (r) db.run('UPDATE email_codes SET used = 1 WHERE id = ?', r.id);
    return { err: 400, error: 'code_expired' };
  }
  if (r.code_hash === hashCode(userId, purpose, code)) return { ok: true, row: r };
  codeTryByUser.hit(key);
  const attempts = r.attempts + 1;
  db.run('UPDATE email_codes SET attempts = ?, used = ? WHERE id = ?', attempts, attempts >= CODE_MAX_TRIES ? 1 : 0, r.id);
  const left = Math.max(0, CODE_MAX_TRIES - attempts);
  return { err: 400, error: left ? 'bad_code' : 'code_expired', left };
}
function storeCode(userId, purpose, code, target, linkTokenHash) {
  db.tx(() => {
    db.run("UPDATE email_codes SET used = 1 WHERE user_id = ? AND purpose = ? AND used = 0", userId, purpose);
    db.run(
      'INSERT INTO email_codes (user_id, purpose, code_hash, target, attempts, expires_at, used, created_at, link_token_hash) VALUES (?, ?, ?, ?, 0, ?, 0, ?, ?)',
      userId, purpose, hashCode(userId, purpose, code), target, Date.now() + CODE_TTL_MS, Date.now(), linkTokenHash || null
    );
  });
}
// رابط تأكيد بضغطة واحدة: التوكن نفسه هو الإذن، وبيتخزن هاشه بس، وبيشتغل مرة واحدة.
function confirmLinkFor(req, token) {
  const base = process.env.PUBLIC_URL || (req ? req.protocol + '://' + req.get('host') : '');
  return String(base).replace(/\/$/, '') + '/api/account/email/link?t=' + encodeURIComponent(token);
}

app.get('/uploads/:name', requireUser, (req, res) => {
  const p = uploads.filePath(UPLOAD_ABS, req.params.name);
  if (!p || !fs.existsSync(p)) return res.status(404).json({ error: 'not_found' });
  const name = path.basename(p);
  let allowed = false;
  const profileOwner = db.get('SELECT id, is_private FROM users WHERE avatar = ? OR cover = ? LIMIT 1', name, name);
  if (profileOwner) {
    allowed = profileOwner.id === req.me.id || (!isBlockedEither(req.me.id, profileOwner.id) && (!profileOwner.is_private || isFollowing(req.me.id, profileOwner.id)));
  }
  if (!allowed) {
    const post = db.get('SELECT id FROM posts WHERE file = ? LIMIT 1', name);
    if (post) allowed = canViewPost(post.id, req.me.id);
  }
  if (!allowed) {
    // صور الألبوم: الملف مربوط بالبوست في post_photos، فبنسمح بيه بنفس قواعد البوست.
    const album = db.get('SELECT post_id FROM post_photos WHERE file = ? LIMIT 1', name);
    if (album) allowed = canViewPost(album.post_id, req.me.id);
  }
  if (!allowed) {
    const story = db.get('SELECT s.user_id, s.audience, u.is_private FROM stories s JOIN users u ON u.id = s.user_id WHERE s.file = ? AND s.expires_at > ? LIMIT 1', name, Date.now());
    if (story) allowed = storyAudienceAllows(story.user_id, req.me.id, story.audience);
  }
  if (!allowed) return res.status(404).json({ error: 'not_found' });
  // ?w=128|400|800: بنبعت النسخة المصغّرة لو موجودة. الصلاحيات اتحققت فوق على الأصل نفسه.
  const wantW = Number(req.query.w);
  if (imageVariants.WIDTHS.includes(wantW)) {
    const vp = imageVariants.variantPath(UPLOAD_ABS, name, wantW);
    if (vp && fs.existsSync(vp)) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      try {
        const vst = fs.statSync(vp);
        const vetag = 'W/"' + vst.size.toString(16) + '-' + Math.floor(vst.mtimeMs).toString(16) + '"';
        res.setHeader('ETag', vetag);
        if (req.headers['if-none-match'] === vetag) return res.status(304).end();
      } catch (e) { /* sendFile هيردّ */ }
      return res.sendFile(vp);
    }
  }
  res.setHeader('Content-Type', uploads.MIME[path.extname(p).slice(1)]);
  // أسماء الملفات عشوائية ومابتتغيرش أبدًا، فالمتصفح يقدر يحتفظ بالصورة سنة كاملة بدل ما ينزّلها كل مرة.
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  // sendFile في express 5 مابيردّش 304 لوحده، فبنحسب الـETag من الملف ونردّ إحنا.
  try {
    const st = fs.statSync(p);
    const etag = 'W/"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"';
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) return res.status(304).end();
  } catch (e) { /* الملف اختفى بين الفحص والإرسال: sendFile هيردّ 404 */ }
  res.sendFile(p);
});

// اسم العرض والنبذة: بيتعدلوا من الإعدادات وبيظهروا في البروفايل وفي أي مكان بيظهر فيه الاسم.
app.patch('/api/me/profile', requireUser, (req, res) => {
  const name = cleanBody(req.body && req.body.name, 40);
  const bio = cleanBody(req.body && req.body.bio, 160);
  if (!name) return res.status(400).json({ error: 'bad_name' });
  db.run('UPDATE users SET name = ?, bio = ? WHERE id = ?', name, bio || null, req.me.id);
  res.json({ name, bio: bio || '' });
});

// Account: Gmail link (optional) and password reset by emailed code.
app.get('/api/account', requireUser, (req, res) => {
  const r = db.get('SELECT email, pending_email, must_verify, phone, is_bot FROM users WHERE id = ?', req.me.id);
  res.json({
    username: req.me.username, name: req.me.name,
    emailLinked: !!(r && r.email),
    email: r && r.email ? maskEmail(r.email) : null,
    pendingEmail: r && r.pending_email ? maskEmail(r.pending_email) : null,
    verifyRequired: !!(r && r.must_verify && !r.email),
    phone: (r && r.phone) || null,
    deadlineAt: emailDeadlineFor(r),
    now: Date.now(),
    mailReady: mailUsable(),
  });
});

// ---------- رقم الهاتف اختياري: إشعار مرة واحدة للحسابات القديمة ----------
// الحسابات اللي اتفتحت قبل النسخة دي بتشوف الإشعار مرة واحدة، وبعد ما تجاوب (ضافت رقم أو سابته)
// بيتسجل الجواب في phone_notices وما بيرجعش تاني على أي جهاز. حسابات التسجيل الجديد مش بتشوفه
// لأن فورم التسجيل فيه خانة الهاتف. الإيميل ومحو الحسابات مالهمش علاقة بالكلام ده.
function phoneNoticeCutoff() {
  try {
    const row = db.get("SELECT value FROM app_settings WHERE key = 'phone_notice_cutoff'");
    return row ? Number(row.value) || 0 : 0;
  } catch (e) { return 0; }
}
app.get('/api/phone-notice', requireUser, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const u = db.get('SELECT phone, created_at, is_bot FROM users WHERE id = ?', req.me.id);
  let show = false;
  if (u && !u.is_bot && !u.phone) {
    const cutoff = phoneNoticeCutoff();
    if (!cutoff || Number(u.created_at) < cutoff) show = !db.get('SELECT 1 AS x FROM phone_notices WHERE user_id = ?', req.me.id);
  }
  res.json({ show });
});
// الجواب: {choice:'add', phone} أو {choice:'skip'}. الرقم بيتحفظ على الحساب قبل تسجيل الجواب،
// فمفيش حالة يختفي فيها الإشعار والرقم مش متحفظ.
app.post('/api/phone-notice', requireUser, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const choice = body.choice === 'add' ? 'add' : body.choice === 'skip' ? 'skip' : null;
  if (!choice) return res.status(400).json({ error: 'bad_request' });
  let phone = null;
  if (choice === 'add') {
    phone = cleanPhone(body.phone);
    if (!phone) return res.status(400).json({ error: 'bad_phone' });
    db.run('UPDATE users SET phone = ? WHERE id = ?', phone, req.me.id);
  }
  db.run('INSERT INTO phone_notices (user_id, answered_at, choice) VALUES (?, ?, ?) ON CONFLICT(user_id) DO NOTHING',
    req.me.id, Date.now(), choice === 'add' ? 'added' : 'skipped');
  res.json({ ok: true, phone });
});

app.post('/api/account/email/start', requireUser, async (req, res) => {
  // الحساب اللي اتولد بالتسجيل الجديد بيبعت على نفس العنوان اللي سجّل بيه لو ما بعتش عنوان تاني.
  const row = db.get('SELECT email, pending_email FROM users WHERE id = ?', req.me.id);
  const email = cleanEmail(req.body && req.body.email) || cleanEmail(row && row.pending_email) || '';
  if (!email) return res.status(400).json({ error: 'bad_email' });
  const key = 'link:' + req.me.id;
  const ipBlocked = linkByIp.blocked(clientIp(req));
  if (ipBlocked || codeByUser.blocked(key)) {
    // الحد مقصود: بنقول للمستخدم يستنى قد إيه بدل ما الشاشة تفضل تستنى من غير سبب.
    const wait = Math.max(codeByUser.retryAfterSec(key), ipBlocked ? linkByIp.retryAfterSec(clientIp(req)) : 0, 60);
    return res.status(429).json({ error: 'too_many', retryAfterSec: wait });
  }
  if (!(await emailDeliverable(email)).ok) return res.status(400).json({ error: 'email_undeliverable' });
  if (emailInUse(email, req.me.id)) return res.status(409).json({ error: 'email_taken' });
  if (!mailUsable()) return res.status(503).json({ error: 'mail_unavailable' });
  linkByIp.hit(clientIp(req));
  codeByUser.hit(key);
  // حساب لسه ما أكدش: العنوان اللي بيستنى التأكيد بيتبع آخر عنوان اتبعت عليه كود.
  try { db.run('UPDATE users SET pending_email = ? WHERE id = ? AND must_verify = 1 AND email IS NULL', email, req.me.id); } catch (e) { /* ignore */ }
  const code = newCode();
  const linkTok = newToken();
  storeCode(req.me.id, 'link', code, email, tokenHash(linkTok));
  try {
    await mail.sendCode({ to: email, code, purpose: 'link', log, link: confirmLinkFor(req, linkTok) });
  } catch (e) {
    log('mail failed', e.code || 'unknown');
    return res.status(502).json({ error: 'mail_failed' });
  }
  res.json({ sent: true, to: maskEmail(email), expiresInSec: CODE_TTL_MS / 1000 });
});

// صفحة بسيطة بالعربي لحالتين: تم التأكيد، أو الرابط خلص/اتستخدم.
function linkPage(title, line) {
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + '</title></head>'
    + '<body style="margin:0;background:#0c1220;color:#eef3f7;font-family:system-ui,Tahoma,Arial,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px">'
    + '<div style="max-width:420px;text-align:center"><h1 style="font-size:1.35rem;margin:0 0 12px">' + esc(title) + '</h1>'
    + '<p style="line-height:1.9;color:#9fb0bd;margin:0">' + esc(line) + '</p>'
    + '<a href="/" style="display:inline-block;margin-top:20px;background:#42cbb7;color:#08221f;font-weight:800;text-decoration:none;padding:14px 26px;border-radius:12px">افتح وصلة</a>'
    + '<div style="margin-top:14px"><a href="/" style="color:#9fb0bd;text-decoration:underline;font-size:.9rem">رجوع</a></div></div></body></html>';
}

// تأكيد الإيميل بضغطة واحدة من الرسالة: التوكن هو الإذن، من غير جلسة، ومرة واحدة بس.
app.get('/api/account/email/link', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const tok = String((req.query && req.query.t) || '').trim();
  if (!tok || tok.length > 100) {
    return res.status(400).type('html').send(linkPage('الرابط مش سليم', 'الرابط ده ناقص. افتح تطبيق وصلة وأدخل الكود اللي في الرسالة.'));
  }
  const row = db.get("SELECT id, user_id, target FROM email_codes WHERE link_token_hash = ? AND purpose = 'link' AND used = 0 AND expires_at > ?", tokenHash(tok), Date.now());
  if (!row) {
    return res.status(410).type('html').send(linkPage('الرابط استُخدم قبل كده أو انتهت صلاحيته', 'الروابط دي بتشتغل مرة واحدة ومدتها ١٠ دقايق. افتح التطبيق وأدخل الكود اللي في الرسالة، أو اطلب كود جديد.'));
  }
  try {
    db.tx(() => {
      db.run('UPDATE users SET email = ?, email_at = ?, must_verify = 0, pending_email = NULL WHERE id = ?', row.target, Date.now(), row.user_id);
      db.run('UPDATE email_codes SET used = 1 WHERE id = ?', row.id);
    });
  } catch (e) {
    return res.status(409).type('html').send(linkPage('الإيميل ده مربوط بحساب تاني', 'مقدرناش نربط الإيميل ده. افتح التطبيق وجرب إيميل تاني.'));
  }
  // الجلسة بتتفتح هنا عشان اللي داس من التليفون يلاقي نفسه جوه التطبيق وإيميله متأكد.
  setSessionCookie(res, createSession(row.user_id, req.headers['user-agent']), true);
  res.redirect(302, '/');
});

app.post('/api/account/email/confirm', requireUser, (req, res) => {
  if (confirmByIp.blocked(clientIp(req))) return res.status(429).json({ error: 'too_many' });
  confirmByIp.hit(clientIp(req));
  const code = cleanCode(req.body && req.body.code);
  if (!code) return res.status(400).json({ error: 'bad_code' });
  const r = checkCode(req.me.id, 'link', code);
  if (!r.ok) return res.status(r.err).json({ error: r.error, left: r.left, retryAfterSec: r.retryAfterSec });
  try {
    db.tx(() => {
      // تأكيد الكود بيفتح بوابة الإيميل كمان: الحساب بقى إيميله مربوط ومتأكد.
      db.run('UPDATE users SET email = ?, email_at = ?, must_verify = 0, pending_email = NULL WHERE id = ?', r.row.target, Date.now(), req.me.id);
      db.run('UPDATE email_codes SET used = 1 WHERE id = ?', r.row.id);
    });
  } catch (e) {
    return res.status(409).json({ error: 'email_taken' });
  }
  res.json({ emailLinked: true, email: maskEmail(r.row.target), deadlineAt: null });
});

// تغيير الإيميل من جوه الحساب: الباسورد الأول، وبعده الإيميل الجديد، وبعده الكود اللي بيوصل عليه.
// مفيش أي حاجة بتتغير غير لما الكود يتأكد: الإيميل القديم بيفضل مربوط لحد اللحظة دي.
app.post('/api/account/email/change/start', requireUser, async (req, res) => {
  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const password = typeof body.password === 'string' ? body.password : '';
  const email = cleanEmail(body.email) || '';
  const key = 'chg:' + req.me.id;
  if (linkByIp.blocked(clientIp(req)) || codeByUser.blocked(key)) {
    const wait = Math.max(codeByUser.retryAfterSec(key), linkByIp.retryAfterSec(clientIp(req)), 60);
    return res.status(429).json({ error: 'too_many', retryAfterSec: wait });
  }
  if (!password || password.length > 128) return res.status(403).json({ error: 'wrong_password' });
  const u = db.get('SELECT email, pass_hash FROM users WHERE id = ?', req.me.id);
  // الباسورد بيتأكد الأول، وبنحرق المحاولة قبل المقارنة عشان التخمين يبقى مكلف.
  linkByIp.hit(clientIp(req));
  if (!(await verifyPassword(password, (u && u.pass_hash) || ''))) return res.status(403).json({ error: 'wrong_password' });
  if (!email) return res.status(400).json({ error: 'bad_email' });
  if (!mailUsable()) return res.status(503).json({ error: 'mail_unavailable' });
  if (!(await emailDeliverable(email)).ok) return res.status(400).json({ error: 'email_undeliverable' });
  if (emailInUse(email, req.me.id)) return res.status(409).json({ error: 'email_taken' });
  codeByUser.hit(key);
  const code = newCode();
  const linkTok = newToken();
  storeCode(req.me.id, 'link', code, email, tokenHash(linkTok));
  try {
    await mail.sendCode({ to: email, code, purpose: 'link', log, link: confirmLinkFor(req, linkTok) });
  } catch (e) {
    log('change mail failed', e.code || 'unknown');
    return res.status(502).json({ error: 'mail_failed' });
  }
  res.json({ sent: true, to: maskEmail(email), current: maskEmail((u && u.email) || ''), expiresInSec: CODE_TTL_MS / 1000 });
});

// مفتاح استرجاع المحادثات بيتبعت على إيميل الحساب أول ما الحساب يتعمل، عشان ما يضيعش.
// بيتبعت وخلاص: مفيش تخزين ومفيش لوج للمفتاح، والمفتاح نفسه بيفضل على جهاز صاحبه.
const recoveryMailByUser = makeLimiter({ limit: 3, windowMs: 60 * 60 * 1000 });
app.post('/api/account/recovery-email', requireUser, async (req, res) => {
  const key = String((req.body && req.body.key) || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,10}(-[A-Z0-9]{4,10}){2,6}$/.test(key)) return res.status(400).json({ error: 'bad_recovery_key' });
  const k = 'rk:' + req.me.id;
  if (recoveryMailByUser.blocked(k)) return res.status(429).json({ error: 'too_many', retryAfterSec: recoveryMailByUser.retryAfterSec(k) });
  const row = db.get('SELECT email, pending_email FROM users WHERE id = ?', req.me.id);
  const to = (row && (row.email || row.pending_email)) || '';
  if (!to) return res.status(400).json({ error: 'no_email' });
  if (!mailUsable()) return res.status(503).json({ error: 'mail_unavailable' });
  recoveryMailByUser.hit(k);
  // مش بيتبعت دلوقتي: بيتحجز في الطابور ويتبعت بعد كود التأكيد بفترة (١٣ دقيقة افتراضيًا).
  const due = Date.now() + MAIL_RECOVERY_DELAY_MS;
  db.run('INSERT INTO mail_queue (user_id, kind, to_email, payload, due_at, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    req.me.id, 'recovery_key', to, key, due, Date.now());
  res.json({ queued: true, sendAt: due, to: maskEmail(to) });
});

app.post('/api/password/reset/start', async (req, res) => {
  if (resetByIp.blocked(clientIp(req))) return res.status(429).json({ error: 'too_many' });
  resetByIp.hit(clientIp(req));
  const username = cleanUsername(req.body && req.body.username);
  const u = username ? db.get('SELECT id, email FROM users WHERE username = ? AND is_bot = 0', username) : null;
  // حساب موجود بس من غير إيميل مربوط: مفيش رسالة هتتبعت. صاحب الحساب لو داخل بحسابه
  // بنقوله الحقيقة بدل ما يستنى رسالة مش جاية، وأي حد تاني (ولا داخل) بياخد نفس الرد
  // المتعادل عشان الرد مايبقاش وسيلة لمعرفة الأسماء الموجودة.
  if (u && !u.email) {
    const me = currentUser(req);
    if (me && me.id === u.id) return res.json({ sent: false, error: 'no_email' });
    return res.json({ sent: true, expiresInSec: CODE_TTL_MS / 1000 });
  }
  if (u) {
    const key = 'reset:' + u.id;
    if (!codeByUser.blocked(key)) {
      codeByUser.hit(key);
      const code = newCode();
      storeCode(u.id, 'reset', code, u.email);
      // صاحب الحساب لو هو اللي طالب الاسترجاع من جهازه: بنستنى الإرسال ونقوله الحقيقة،
      // عشان مايقعدش يستنى رسالة مش جاية. أي حد تاني (مش داخل بحسابه) بياخد نفس الرد
      // المتعادل زي الأول، فالرد مايبقاش وسيلة لمعرفة الأسماء الموجودة.
      const meNow = currentUser(req);
      if (meNow && meNow.id === u.id) {
        try {
          await mail.sendCode({ to: u.email, code, purpose: 'reset', log });
          return res.json({ sent: true, expiresInSec: CODE_TTL_MS / 1000 });
        } catch (e) {
          log('mail failed', (e && e.code) || 'unknown');
          return res.json({ sent: false, error: 'mail_failed' });
        }
      }
      // Sent in the background so a real account and an unknown name take the same time to answer.
      mail.sendCode({ to: u.email, code, purpose: 'reset', log }).catch(e => log('mail failed', (e && e.code) || 'unknown'));
    }
  }
  // Unknown usernames and accounts without a linked email get the same answer as a real send.
  res.json({ sent: true, expiresInSec: CODE_TTL_MS / 1000 });
});

app.post('/api/password/reset/confirm', async (req, res) => {
  if (resetByIp.blocked(clientIp(req)) || confirmByIp.blocked(clientIp(req))) return res.status(429).json({ error: 'too_many' });
  confirmByIp.hit(clientIp(req));
  // مفتاح الاسترجاع مابقاش بيتبعت للسيرفر خالص. اللي معاه المفتاح بيستعمل /api/password/recovery/* واللفّ بيحصل على الجهاز.
  if (req.body && req.body.recoveryKey) return res.status(400).json({ error: 'use_device_recovery' });
  const username = cleanUsername(req.body && req.body.username);
  const code = cleanCode(req.body && req.body.code);
  const password = req.body && req.body.password;
  if (!validPassword(password)) return res.status(400).json({ error: 'bad_password' });
  // Tries are counted per username whether or not the account exists, and every failure gets the same answer.
  const tryKey = 'try:reset:' + username;
  if (codeTryByUser.blocked(tryKey)) return res.status(429).json({ error: 'too_many', retryAfterSec: codeTryByUser.retryAfterSec(tryKey) });
  const u = username && code ? db.get('SELECT id, recovery_key FROM users WHERE username = ? AND is_bot = 0 AND email IS NOT NULL', username) : null;
  const r = u ? checkCode(u.id, 'reset', code, tryKey) : { err: 400, error: 'bad_code' };
  if (!u) codeTryByUser.hit(tryKey);
  if (!r.ok) return res.status(400).json({ error: 'bad_code' });
  const hash = await hashPassword(password);
  db.tx(() => {
    db.run('UPDATE users SET pass_hash = ?, pub_key = NULL, wrapped_key = NULL WHERE id = ?', hash, u.id); // old private key is lost with the old password
    db.run('UPDATE email_codes SET used = 1 WHERE id = ?', r.row.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', u.id); // signed-in devices must log in again
    db.run('DELETE FROM trusted_devices WHERE user_id = ?', u.id); // trust goes with the old password
  });
  res.json({ ok: true });
});

// ---------- استرجاع بمفتاح الاسترجاع (من غير إيميل) ----------
// السيرفر عمره ما بيشوف المفتاح ولا المفتاح الخاص. الجهاز بيفتح نسخة المفتاح المقفولة بمفتاح الاسترجاع،
// ويثبت إنه معاه المفتاح الخاص بـECDH مع مفتاح مؤقت من السيرفر، ويبعت المفتاح الخاص ملفوف بالباسورد الجديد.
const recoveryChallenges = new Map(); // cid -> { userId, priv, nonce, exp }
const recoveryByIp = makeLimiter({ limit: 20, windowMs: 15 * 60 * 1000 });
const recoveryByUser = makeLimiter({ limit: 10, windowMs: 60 * 60 * 1000 });
function fakeRecoveryBlob(username) {
  // نفس الشكل لأي اسم مش موجود أو مالوش مفتاح، عشان الرد مايكشفش مين عنده حساب.
  // السر ثابت في القاعدة، فالرد الوهمي لنفس الاسم مابيتغيرش بعد إعادة التشغيل.
  db.run('CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)');
  let sec = db.get("SELECT value FROM app_settings WHERE key = 'recovery_fake_secret'");
  if (!sec) { db.run("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('recovery_fake_secret', ?)", crypto.randomBytes(32).toString('hex')); sec = db.get("SELECT value FROM app_settings WHERE key = 'recovery_fake_secret'"); }
  const h = (tag) => crypto.createHmac('sha256', sec.value).update(tag + ':' + username).digest();
  return { v: 1, it: 600000, salt: h('s').subarray(0, 16).toString('base64'), iv: h('i').subarray(0, 12).toString('base64'), ct: Buffer.concat([h('c1'), h('c2'), h('c3'), h('c4'), h('c5')]).subarray(0, 154).toString('base64') };
}
app.post('/api/password/recovery/challenge', (req, res) => {
  const ip = clientIp(req);
  const username = cleanUsername(req.body && req.body.username);
  if (!username) return res.status(400).json({ error: 'bad_username' });
  if (recoveryByIp.blocked('ip:' + ip) || recoveryByUser.blocked('u:' + username)) return res.status(429).json({ error: 'too_many' });
  recoveryByIp.hit('ip:' + ip); recoveryByUser.hit('u:' + username);
  const now = Date.now();
  for (const [k, v] of recoveryChallenges) if (v.exp < now) recoveryChallenges.delete(k);
  if (recoveryChallenges.size > 5000) return res.status(503).json({ error: 'busy' });
  const u = db.get('SELECT id, recovery_key, pub_key FROM users WHERE username = ? AND is_bot = 0', username);
  let blob = null;
  if (u && u.recovery_key && u.pub_key) { try { blob = JSON.parse(u.recovery_key); } catch (_) { blob = null; } }
  const ecdh = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = ecdh.publicKey.export({ format: 'jwk' });
  const cid = crypto.randomBytes(18).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64');
  recoveryChallenges.set(cid, { userId: blob ? u.id : null, priv: ecdh.privateKey, nonce, exp: now + 5 * 60 * 1000 });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ cid, nonce, serverKey: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, blob: blob || fakeRecoveryBlob(username) });
});
app.post('/api/password/recovery/confirm', async (req, res) => {
  const b = req.body || {};
  const ch = typeof b.cid === 'string' ? recoveryChallenges.get(b.cid) : null;
  if (ch) recoveryChallenges.delete(b.cid); // كل تحدي بيتجرب مرة واحدة بس
  if (!validPassword(b.password)) return res.status(400).json({ error: 'bad_password' });
  const wrapped = cleanKeyJson(b.wrapped);
  const proof = typeof b.proof === 'string' && /^[A-Za-z0-9+/=]{40,60}$/.test(b.proof) ? Buffer.from(b.proof, 'base64') : null;
  if (!ch || ch.exp < Date.now() || !ch.userId || !wrapped || !proof || proof.length !== 32) return res.status(400).json({ error: 'bad_recovery_key' });
  const u = db.get('SELECT id, pub_key FROM users WHERE id = ?', ch.userId);
  let ok = false;
  try {
    const pubJwk = JSON.parse(u.pub_key);
    const userPub = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pubJwk.x, y: pubJwk.y }, format: 'jwk' });
    const bits = crypto.diffieHellman({ privateKey: ch.priv, publicKey: userPub });
    const want = crypto.createHmac('sha256', bits).update('wasla-recovery:' + ch.nonce).digest();
    ok = crypto.timingSafeEqual(want, proof);
  } catch (_) { ok = false; }
  if (!ok) return res.status(400).json({ error: 'bad_recovery_key' });
  const hash = await hashPassword(b.password);
  db.tx(() => {
    db.run('UPDATE users SET pass_hash = ?, wrapped_key = ? WHERE id = ?', hash, wrapped, u.id);
    db.run("UPDATE email_codes SET used = 1 WHERE user_id = ? AND purpose = 'reset'", u.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', u.id); // كل الأجهزة لازم تدخل تاني
    db.run('DELETE FROM trusted_devices WHERE user_id = ?', u.id); // الثقة بتروح مع الباسورد القديم
  });
  res.json({ ok: true, keys_kept: true });
});

// Profile: name, profile photo and cover photo.
app.get('/api/profile/:username', requireUser, (req, res) => {
  const u = db.get('SELECT id, username, name, bio, avatar, cover, created_at, is_private, title FROM users WHERE username = ? AND is_bot = 0 AND username <> \'deleted-account\'', cleanUsername(req.params.username));
  if (!u) return res.status(404).json({ error: 'user_not_found' });
  const posts = db.get('SELECT COUNT(*) AS n FROM posts WHERE user_id = ?', u.id).n;
  const items = db.all(`${FEED_SQL} WHERE p.user_id = ? AND ${PLAYABLE_VIDEO} ORDER BY p.id DESC LIMIT 30`, req.me.id, u.id).map(r => viewPost(r, req.me.id));
  const isMe = u.id === req.me.id;
  const followers = db.get('SELECT COUNT(*) AS n FROM follows WHERE followee_id = ?', u.id).n;
  const following = db.get('SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?', u.id).n;
  const blockedByMe = !isMe && !!db.get('SELECT 1 AS x FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.me.id, u.id);
  const blockedMe = !isMe && !blockedByMe && isBlockedEither(req.me.id, u.id);
  const followed = !isMe && isFollowing(req.me.id, u.id);
  const locked = !isMe && !!u.is_private && !followed;
  const requested = !isMe && !followed && !!db.get('SELECT 1 AS x FROM follow_requests WHERE requester_id = ? AND target_id = ?', req.me.id, u.id);
  const visibleItems = blockedByMe || blockedMe || locked ? [] : items;
  // A member who was blocked by the viewer sees only the name: no photos and no counts.
  // A private account the viewer does not follow (locked) is hidden the same way: only the name shows.
  const hide = blockedMe || locked;
  res.json({ profile: { username: u.username, name: u.name, avatar: hide ? null : photoUrl(u.avatar), cover: hide ? null : photoUrl(u.cover),
    name: u.name || u.username, bio: hide ? '' : (u.bio || ''), title: hide ? null : (TITLE_OF(u.title) || shop.decor(db, u.id).title),
    badge: hide ? null : shop.decor(db, u.id).badge,
    posts: hide ? 0 : posts, isMe, joined: hide ? null : u.created_at,
    followers: hide ? 0 : followers, following: hide ? 0 : following, followed, blocked: blockedByMe, private: !!u.is_private, locked, requested }, items: visibleItems });
});

function photoRoute(column) {
  return (req, res) => {
    const key = 'up:' + req.me.id;
    if (uploadByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
    let saved;
    try { saved = uploads.saveImage(UPLOAD_ABS, req.body); } catch (e) { return uploadError(res, e); }
    uploadByUser.hit(key);
    db.run(`UPDATE users SET ${column} = ? WHERE id = ?`, saved.name, req.me.id);
    res.json({ url: photoUrl(saved.name) });
  };
}
app.post('/api/me/avatar', requireUser, rawImage, photoRoute('avatar'));
app.post('/api/me/cover', requireUser, rawImage, photoRoute('cover'));

// Stories: a first-class Wasla moment can be a photo or a short text card. The
// original photo-only rows remain readable, while new rows carry audience and view state.
function storyAudioPath(name) {
  return typeof name === 'string' && STORY_AUDIO_RE.test(name) ? path.join(UPLOAD_ABS, name) : null;
}
function musicPath(name) {
  return typeof name === 'string' && MUSIC_RE.test(name) ? path.join(UPLOAD_ABS, name) : null;
}
function saveStoryAudio(buf, mime) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw Object.assign(new Error('empty audio'), { code: 'empty_file' });
  if (buf.length > STORY_AUDIO_MAX) throw Object.assign(new Error('large audio'), { code: 'too_large' });
  if (!/^audio\/[a-z0-9.+-]+$/i.test(String(mime || ''))) throw Object.assign(new Error('bad audio'), { code: 'bad_audio' });
  fs.mkdirSync(UPLOAD_ABS, { recursive: true });
  const name = crypto.randomBytes(16).toString('hex') + '.aud';
  fs.writeFileSync(path.join(UPLOAD_ABS, name), buf, { flag: 'wx', mode: 0o640 });
  return { name, type: String(mime).slice(0, 80) };
}
function storyDataUrl(value, maxBytes, pattern) {
  if (typeof value !== 'string') return null;
  const m = value.match(pattern);
  if (!m) return null;
  const buf = Buffer.from(value.slice(m[0].length), 'base64');
  return buf.length && buf.length <= maxBytes ? { type: m[1], buf } : null;
}
function saveMusic(buf, mime) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw Object.assign(new Error('empty music'), { code: 'empty_file' });
  if (buf.length > MUSIC_MAX) throw Object.assign(new Error('large music'), { code: 'too_large' });
  if (!/^audio\/[a-z0-9.+-]+$/i.test(String(mime || ''))) throw Object.assign(new Error('bad music'), { code: 'bad_audio' });
  fs.mkdirSync(UPLOAD_ABS, { recursive: true });
  const name = crypto.randomBytes(16).toString('hex') + '.mus';
  fs.writeFileSync(path.join(UPLOAD_ABS, name), buf, { flag: 'wx', mode: 0o640 });
  return { name, type: String(mime).slice(0, 80) };
}
function musicAdmin(req) { return req.me && req.me.username === MUSIC_ADMIN_USERNAME; }

// ---------- music library seeding from the repo ----------
// The owner publishes songs by committing audio files to the "music/" folder in
// this repository (see music/README.md). Every deploy imports them into the
// shared library automatically: no admin login or upload from the site needed.
const MUSIC_SEED_DIR = process.env.MUSIC_SEED_DIR || path.join(__dirname, 'music');
const MUSIC_SEED_MIME = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.wav': 'audio/wav', '.aac': 'audio/aac', '.flac': 'audio/flac', '.opus': 'audio/ogg', '.weba': 'audio/webm', '.webm': 'audio/webm', '.mka': 'audio/x-matroska', '.mp2': 'audio/mpeg', '.mpga': 'audio/mpeg', '.3gp': 'audio/3gpp', '.amr': 'audio/amr', '.aif': 'audio/aiff', '.aiff': 'audio/aiff', '.wma': 'audio/x-ms-wma', '.caf': 'audio/x-caf', '.ac3': 'audio/ac3' };
function seedGitMusic() {
  try {
    if (!fs.existsSync(MUSIC_SEED_DIR)) return;
    const manifestPath = path.join(MUSIC_SEED_DIR, 'tracks.json');
    let entries = null;
    let manifestList = null;
    try { if (fs.existsSync(manifestPath)) { const pj = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); manifestList = Array.isArray(pj) ? pj : (pj && Array.isArray(pj.tracks) ? pj.tracks : []); } } catch (_) { manifestList = null; }
    // An empty manifest ([]) means "no manual list": import every audio file.
    if (manifestList && manifestList.length) {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.tracks) ? parsed.tracks : []);
      entries = list.map(t => ({
        file: path.basename(String((t && t.file) || '')),
        title: String((t && t.title) || '').trim().slice(0, 120),
        artist: String((t && t.artist) || '').trim().slice(0, 120),
        lyrics: String((t && t.lyrics) || '').trim().slice(0, 10000),
      })).filter(t => t.file);
    } else {
      // No manifest: import every audio file in the folder, title from the filename.
      entries = fs.readdirSync(MUSIC_SEED_DIR)
        .filter(f => MUSIC_SEED_MIME[path.extname(f).toLowerCase()])
        .map(f => ({ file: f, title: '', artist: '', lyrics: '' }));
    }
    // Filename "Artist - Title.mp3" gives artist and title; a sibling .lrc or .txt
    // with the same base name gives the lyrics. tracks.json values win when present.
    for (const e of entries) {
      const base = e.file.replace(/\.[^.]+$/, '');
      if (!e.title) {
        const m = base.split(/\s+[-\u2013\u2014]\s+/);
        if (m.length >= 2) { if (!e.artist) e.artist = m[0].trim().slice(0, 120); e.title = m.slice(1).join(' - ').trim().slice(0, 120); }
        else e.title = base.replace(/[_]+/g, ' ').trim().slice(0, 120);
      }
      if (!e.artist) e.artist = 'وصلة';
      if (!e.lyrics) {
        for (const ext of ['.lrc', '.txt']) {
          try { const hit = fs.readdirSync(MUSIC_SEED_DIR).find(n => n.toLowerCase() === (base + ext).toLowerCase()); const lp = hit ? path.join(MUSIC_SEED_DIR, hit) : null; if (lp && fs.existsSync(lp)) { e.lyrics = fs.readFileSync(lp, 'utf8').replace(/^\uFEFF/, '').trim().slice(0, 10000); break; } } catch (_) {}
        }
      }
    }
    let added = 0;
    const wantedNames = new Set();
    for (const e of entries) {
      if (!e.title) e.title = e.file.replace(/\.[^.]+$/, '');
      const src = path.join(MUSIC_SEED_DIR, e.file);
      if (!fs.existsSync(src)) { log('music seed: ملف مش موجود', e.file); continue; }
      const mime = MUSIC_SEED_MIME[path.extname(e.file).toLowerCase()] || 'audio/mpeg';
      const name = crypto.createHash('md5').update(e.file).digest('hex') + '.mus';
      wantedNames.add(name);
      const existing = db.get('SELECT id, active FROM music_tracks WHERE title = ? AND artist = ?', e.title, e.artist)
        || db.get('SELECT id, active FROM music_tracks WHERE file = ?', name);
      if (existing) {
        if (!existing.active) db.run('UPDATE music_tracks SET active = 1 WHERE id = ?', existing.id);
        if (e.lyrics) db.run('UPDATE music_tracks SET lyrics = ? WHERE id = ? AND lyrics <> ?', e.lyrics, existing.id, e.lyrics);
        continue;
      }
      const buf = fs.readFileSync(src);
      if (!buf.length || buf.length > MUSIC_MAX) { log('music seed: ملف فاضي أو أكبر من الحد', e.file); continue; }
      fs.mkdirSync(UPLOAD_ABS, { recursive: true });
      try { fs.writeFileSync(path.join(UPLOAD_ABS, name), buf, { flag: 'wx', mode: 0o640 }); }
      catch (err) { if (err.code !== 'EEXIST') throw err; }
      db.run('INSERT INTO music_tracks (title, artist, lyrics, file, mime, created_at, active, from_repo) VALUES (?, ?, ?, ?, ?, ?, 1, 1)',
        e.title, e.artist, e.lyrics, name, mime, Date.now());
      added++;
    }
    // A song that came from the repo folder is hidden when its line leaves tracks.json (or its file is gone),
    // and shown again when the line comes back. Songs the admin published on the site are never touched:
    // their file names are random, and they are not marked from_repo.
    const folderNames = new Set(fs.readdirSync(MUSIC_SEED_DIR).filter(f => MUSIC_SEED_MIME[path.extname(f).toLowerCase()])
      .map(f => crypto.createHash('md5').update(f).digest('hex') + '.mus'));
    // ممنوع نطفي المكتبة لما المجلد يبقى فاضي: الملفات اللي اتشالت من الريبو (مؤشرات LFS ميتة)
    // بقت بتطفي الـ38 أغنية عند كل تشغيل. الإطفاء بيحصل بس لما المجلد فيه أغاني فعلاً
    // والملف مش واحد منهم.
    if (wantedNames.size > 0) {
      for (const r of db.all('SELECT id, file, from_repo FROM music_tracks WHERE active = 1')) {
        if ((r.from_repo || folderNames.has(r.file)) && !wantedNames.has(r.file)) {
          db.run('UPDATE music_tracks SET active = 0 WHERE id = ?', r.id);
        }
      }
    }
    // إصلاح لمرة واحدة: قبل التصليح، أي تشغيل والمجلد فاضي كان بيطفي كل أغاني الريبو.
    // بنرجّع الأغاني اللي ملفها لسه على الفوليوم مرة واحدة بس، وبعد كده الإطفاء المتعمد
    // (شيل السطر من tracks.json) يفضل شغال زي ما هو.
    db.run('CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT)');
    const repaired = db.get("SELECT value FROM app_meta WHERE key = 'music_repair_v1'");
    if (!repaired) {
      let revived = 0;
      for (const r of db.all('SELECT id, file FROM music_tracks WHERE active = 0 AND from_repo = 1')) {
        const file = musicPath(r.file);
        if (file && fs.existsSync(file)) { db.run('UPDATE music_tracks SET active = 1 WHERE id = ?', r.id); revived++; }
      }
      db.run("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('music_repair_v1', ?)", String(revived));
      if (revived) log(`music seed: رجّعت ${revived} أغنية كانت مقفولة وملفها موجود`);
    }
    if (added) log(`music seed: اتضافت ${added} أغنية من مجلد music`);
  } catch (e) {
    log('music seed failed:', e.message);
  }
}
function storyAudienceAllows(ownerId, viewerId, audience = 'all') {
  if (ownerId === viewerId) return true;
  if (isBlockedEither(ownerId, viewerId)) return false;
  const owner = db.get('SELECT is_private FROM users WHERE id = ?', ownerId);
  return !!owner && !owner.is_private && audience !== 'followers' || !!owner && isFollowing(viewerId, ownerId);
}
// بيمسح صورة الستوري ونسخها المصغّرة وأي صوت ليها، وبيرجّع البايتات اللي اتشالت (عشان العدّاد).
function removeStoryFiles(row) {
  if (!row) return 0;
  let bytes = 0;
  // النسخ المصغّرة بتتشال من الديسك بس، ومابتتحسبش في العدّاد لأنها مااتحسبتش عليه وقت الرفع.
  const drop = (p, count) => {
    if (!p) return;
    if (count) { try { bytes += fs.statSync(p).size; } catch (_) { /* مش موجود */ } }
    try { fs.rmSync(p, { force: true }); } catch (_) { /* مش موجود */ }
  };
  if (row.file) {
    drop(uploads.filePath(UPLOAD_ABS, row.file), true);
    const base = String(row.file).replace(/\.[a-z0-9]+$/i, '');
    if (/^[a-f0-9]{32}$/.test(base)) for (const w of imageVariants.WIDTHS) drop(imageVariants.variantPath(UPLOAD_ABS, row.file, w), false);
  }
  if (!row.music_track_id) drop(storyAudioPath(row.audio_file), true);
  return bytes;
}
function storyView(row, viewerId) {
  const media = row.file ? photoUrl(row.file) : null;
  const musicUrl = row.music_track_id || row.audio_file ? '/api/stories/' + row.id + '/audio' : null;
  return {
    id: String(row.id), kind: row.kind || (row.file ? 'photo' : 'text'), bg: Math.max(0, Math.min(5, Number(row.bg_idx) || 0)),
    text: row.text || null, caption: row.caption || null, audience: row.audience === 'followers' ? 'followers' : 'all',
    expires_at: row.expires_at || null, media, music_name: row.music_name || null, music_lyrics: row.music_lyrics || null, music_url: musicUrl, music_start: Math.max(0, Math.min(7200, Number(row.music_start) || 0)), music_len: Math.max(1, Math.min(30, Number(row.music_len) || 30)), created_at: row.created_at,
    viewed: row.user_id === viewerId || !!row.viewed, view_count: row.user_id === viewerId ? Number(row.view_count || 0) : undefined,
  };
}

app.get('/api/stories/music', requireUser, (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  const like = `%${q}%`;
  const rows = db.all(`SELECT id, title, artist, lyrics, created_at FROM music_tracks
    WHERE active = 1 AND (? = '' OR title LIKE ? OR artist LIKE ? OR lyrics LIKE ?)
    ORDER BY created_at DESC LIMIT 100`, q, like, like, like);
  res.json({ can_manage: musicAdmin(req), preview_seconds: 30, tracks: rows.map(r => ({
    id: String(r.id), name: r.title, title: r.title, artist: r.artist, lyrics: r.lyrics,
    url: '/api/music/' + r.id, preview_seconds: 30, created_at: r.created_at,
  })) });
});

app.get('/api/music/:id', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const row = id ? db.get('SELECT * FROM music_tracks WHERE id = ? AND active = 1', id) : null;
  const file = row && musicPath(row.file);
  if (!file || !fs.existsSync(file)) return res.status(404).json({ error: 'not_found' });
  res.set({ 'Content-Type': row.mime || 'audio/mpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
  res.sendFile(file);
});

// ---------- بوستر الفيديو ----------
// صورة كارت الفيديو: السيرفر بيبني رابط أول فريم على كلاوديناري وبيحوّل له (302)، والمتصفح بيجيبه منهم مباشرة.
// وبنكاشه على الديسك، وبيرجّع بلاسهولدر لو حصل أي خطأ — عشان الكارت مايفضلش أسود أبدًا.
// كنس مجلد الكاش القديم بتاع البوسترات لو موجود من نسخة سابقة — مفيش كاش قدام كلاوديناري خلاص.
try { fs.rmSync(path.join(UPLOAD_ABS, '.posters'), { recursive: true, force: true }); } catch (e) { /* ignore */ }

// بوستر الفيديو: بنرجّع تحويل (302) لرابط أول فريم على كلاوديناري نفسه.
// مفيش سحب ولا كاش على سيرفرنا — المتصفح بيجيب الصورة من الـCDN بتاعهم مباشرة.
app.get('/api/poster/:id', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const row = id ? db.get('SELECT video_url FROM posts WHERE id = ?', id) : null;
  // نفس بوابة رؤية البوست: بوستر فيديو لبوست مقفول أو من حساب محظور مايتسلّمش لحد تاني.
  // الرد واحد في الحالتين (404) عشان المسار مايبقاش أداة تعرف بيها البوست موجود ولا لأ.
  const url = (row && id && canViewPost(id, req.me.id)) ? cloudinaryHost.posterUrlFor(row.video_url) : null;
  if (!url) return res.status(404).json({ error: 'no_poster' });
  // البوستر مابيتغيّرش بعد النشر، فالمتصفح مش محتاج يسأل تاني.
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  res.redirect(302, url);
});

app.post('/api/stories/music', requireUser, (req, res) => {
  if (!musicAdmin(req)) return res.status(403).json({ error: 'music_admin_only' });
  const b = req.body || {};
  const title = String(b.title || '').trim().slice(0, 120);
  const artist = String(b.artist || '').trim().slice(0, 120);
  const lyrics = String(b.lyrics || '').trim().slice(0, 10000);
  const audio = storyDataUrl(b.audio, MUSIC_MAX, /^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,/i);
  if (!title || !audio) return res.status(400).json({ error: 'title_and_audio_required' });
  let saved;
  try { saved = saveMusic(audio.buf, audio.type); } catch (e) { return res.status(e.code === 'too_large' ? 413 : 400).json({ error: e.code || 'bad_audio' }); }
  const now = Date.now();
  const info = db.run('INSERT INTO music_tracks (title, artist, lyrics, file, mime, created_at, active) VALUES (?, ?, ?, ?, ?, ?, 1)', title, artist, lyrics, saved.name, saved.type, now);
  res.status(201).json({ track: { id: String(info.lastInsertRowid), title, artist, lyrics, preview_seconds: 30 } });
});

app.post('/api/stories', requireUser, storyBody, (req, res) => {
  const key = 'up:' + req.me.id;
  if (uploadByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const legacyImage = Buffer.isBuffer(req.body);
  // صورة خام + أغنية في الـ query: نفس اللي بييجي في الـ JSON.
  const b = legacyImage
    ? { kind: 'photo', music_id: req.query.music_id, music_start: req.query.music_start, music_len: req.query.music_len }
    : (req.body || {});
  const kind = b.kind === 'text' ? 'text' : 'photo';
  const audience = b.audience === 'followers' ? 'followers' : 'all';
  const active = db.get('SELECT COUNT(*) AS n FROM stories WHERE user_id = ? AND expires_at > ?', req.me.id, Date.now());
  if (active.n >= STORY_MAX_ACTIVE) return res.status(429).json({ error: 'story_limit' });
  let saved = null, text = null, caption = null, bg = 0, trackId = null, musicName = null, musicType = null, musicStart = 0, musicLen = 30;
  if (kind === 'text') {
    text = String(b.text || '').trim().slice(0, 300);
    if (!text) return res.status(400).json({ error: 'bad_text' });
    bg = Math.max(0, Math.min(5, Number(b.bg) || 0));
  } else {
    const image = legacyImage ? { buf: req.body } : storyDataUrl(b.image, STORY_IMAGE_MAX, /^data:(image\/(?:jpeg|png|webp));base64,/i);
    if (!image) return res.status(400).json({ error: 'not_image' });
    const deny = storage.check(req.me.id, image.buf.length);
    if (deny) return res.status(deny.status).json({ error: deny.error });
    try { saved = uploads.saveImage(UPLOAD_ABS, image.buf); } catch (e) { return uploadError(res, e); }
    storage.charge(req.me.id, image.buf.length);
    caption = String(b.caption || '').trim().slice(0, 200) || null;
  }
  if (b.audio) return res.status(400).json({ error: 'library_only' });
  if (b.music_id) {
    const track = db.get('SELECT id, title, mime FROM music_tracks WHERE id = ? AND active = 1', validId(b.music_id));
    if (!track) return res.status(400).json({ error: 'music_not_found' });
    trackId = track.id; musicName = track.title; musicType = track.mime;
    musicStart = Math.max(0, Math.min(7200, Math.floor(Number(b.music_start) || 0)));
    musicLen = Math.max(1, Math.min(30, Math.floor(Number(b.music_len) || 30)));
  }
  uploadByUser.hit(key);
  const now = Date.now();
  const info = db.run(`INSERT INTO stories (user_id, file, kind, bg_idx, text, caption, audience, audio_file, audio_type, music_name, music_track_id, music_start, music_len, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
    req.me.id, saved ? saved.name : '', kind, bg, text, caption, audience, musicType, musicName, trackId, musicStart, musicLen, now, now + STORY_TTL_MS);
  const id = Number(info.lastInsertRowid);
  const story = { id, url: saved ? photoUrl(saved.name) : null, ts: now, expiresAt: now + STORY_TTL_MS };
  res.status(201).json(legacyImage ? { story } : { id: String(id) });
});

app.get('/api/stories', requireUser, (req, res) => {
  const rows = db.all(`
    SELECT s.id, s.user_id, s.file, s.kind, s.bg_idx, s.text, s.caption, s.audience, s.audio_file, s.music_name, s.music_track_id, s.music_start, s.music_len, s.created_at, s.expires_at,
      (SELECT m.lyrics FROM music_tracks m WHERE m.id = s.music_track_id) AS music_lyrics,
      u.username, u.name, u.avatar, u.is_private,
      (SELECT COUNT(*) FROM story_views v WHERE v.story_id = s.id) AS view_count,
      EXISTS(SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = ?) AS viewed
    FROM stories s JOIN users u ON u.id = s.user_id
    WHERE s.expires_at > ? AND u.is_bot = 0 ORDER BY s.created_at ASC LIMIT 300`, req.me.id, Date.now());
  const visible = rows.filter(r => storyAudienceAllows(r.user_id, req.me.id, r.audience));
  const grouped = new Map();
  for (const r of visible) {
    const uid = String(r.user_id);
    if (!grouped.has(uid)) grouped.set(uid, { user: { id: uid, ...userBrief(r) }, stories: [] });
    grouped.get(uid).stories.push(storyView(r, req.me.id));
  }
  const groups = [...grouped.values()].sort((a, b) => {
    const am = String(a.user.id) === String(req.me.id), bm = String(b.user.id) === String(req.me.id);
    return Number(bm) - Number(am) || new Date(b.stories[b.stories.length - 1].created_at) - new Date(a.stories[a.stories.length - 1].created_at);
  });
  // Keep the old response shape for existing clients and tests while the new glass UI uses groups.
  const stories = groups.map(g => ({ ...g.user, mine: String(g.user.id) === String(req.me.id), items: g.stories.map(s => ({ id: Number(s.id), url: s.media, ts: s.created_at, expiresAt: Date.parse(s.expires_at) || Number(s.expires_at) || Date.parse(s.created_at) || s.created_at })) }));
  res.json({ me: String(req.me.id), groups, stories });
});

app.get('/api/stories/:id/audio', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const row = id ? db.get('SELECT s.*, u.is_private FROM stories s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?', id, Date.now()) : null;
  const track = row && row.music_track_id ? db.get('SELECT file, mime FROM music_tracks WHERE id = ? AND active = 1', row.music_track_id) : null;
  const file = row && storyAudienceAllows(row.user_id, req.me.id, row.audience) ? (track ? musicPath(track.file) : storyAudioPath(row.audio_file)) : null;
  if (!file || !fs.existsSync(file)) return res.status(404).json({ error: 'not_found' });
  res.set({ 'Content-Type': (track && track.mime) || row.audio_type || 'audio/mpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' });
  res.sendFile(file);
});

app.post('/api/stories/:id/view', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const row = id ? db.get('SELECT * FROM stories WHERE id = ? AND expires_at > ?', id, Date.now()) : null;
  if (!row || !storyAudienceAllows(row.user_id, req.me.id, row.audience)) return res.sendStatus(404);
  if (row.user_id !== req.me.id) db.run('INSERT OR IGNORE INTO story_views (story_id, viewer_id, viewed_at) VALUES (?, ?, ?)', id, req.me.id, Date.now());
  res.sendStatus(204);
});

app.get('/api/stories/:id/viewers', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const own = id ? db.get('SELECT user_id FROM stories WHERE id = ?', id) : null;
  if (!own || own.user_id !== req.me.id) return res.sendStatus(403);
  const rows = db.all(`SELECT v.viewed_at, u.id, u.username, u.name, u.avatar FROM story_views v JOIN users u ON u.id = v.viewer_id WHERE v.story_id = ? ORDER BY v.viewed_at DESC LIMIT 200`, id);
  res.json({ viewers: rows.map(r => ({ user: { id: String(r.id), ...userBrief(r) }, viewed_at: r.viewed_at })) });
});

app.delete('/api/stories/:id', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const row = id ? db.get('SELECT file, audio_file, music_track_id FROM stories WHERE id = ? AND user_id = ?', id, req.me.id) : null;
  if (!row) return res.sendStatus(404);
  db.run('DELETE FROM stories WHERE id = ?', id);
  const freed = removeStoryFiles(row);
  if (freed) storage.refund(req.me.id, freed);
  res.sendStatus(204);
});

// Feed: public text posts and photo posts. Likes and comments on both.
// بوست الفيديو اللي لينكه مش فيديو (ملف صوت اتحمّل بالغلط وقت الاستيراد) مايظهرش في أي قايمة.
// مفيش حاجة بتتمسح: الصف بيفضل مكانه وبيظهر تاني أول ما اللينك يتصلح.
// لينك تيك توك بيتخزن كـ kind='video' من غير ملف عندنا، فبيلعب من مشغل تيك توك نفسه.
const PLAYABLE_VIDEO = "(p.kind <> 'video' OR p.video_host = 'tiktok' OR p.video_url LIKE '%.mp4' OR p.video_url LIKE '%.m4v' OR p.video_url LIKE '%.mov' OR p.video_url LIKE '%.webm')";
const FEED_SQL = `SELECT p.id, p.user_id, p.kind, p.body, p.file, p.photo_w AS pw, p.photo_h AS ph, p.video_url, p.video_host, p.audio_dur AS adur, p.shares, p.created_at, u.username, u.name, u.avatar, p.music_start AS mstart, p.music_len AS mlen, p.source_handle, p.source_video_id,
  m.id AS mid, m.title AS mtitle, m.artist AS martist, m.lyrics AS mlyrics,
  (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS likes,
  (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked,
  (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id) AS comments
  FROM posts p JOIN users u ON u.id = p.user_id LEFT JOIN music_tracks m ON m.id = p.music_track_id AND m.active = 1`;
const viewPost = (r, meId) => ({
  // المنشور الصوتي بيستخدم نفس عمود رابط الميديا، والمدة في audio_dur.
  audio: r.kind === 'audio' && r.video_url ? { url: r.video_url, dur: Number(r.adur) || 0 } : null,
  video: r.kind === 'video' ? (r.video_url || null) : null,
  videoHost: r.video_host || null,
  // لينك تيك توك: الفيديو بيتعرض من مشغّل تيك توك الرسمي، مفيش ملف عندنا.
  tiktok: r.source_video_id ? { id: String(r.source_video_id), handle: r.source_handle || null } : null,
  // ألبوم: كل صور البوست بالترتيب، والعميل بيحمّلها lazy.
  photos: r.kind === 'photos' ? db.all('SELECT file, w, h FROM post_photos WHERE post_id = ? ORDER BY n', r.id).map(x => ({ url: photoUrl(x.file), w: x.w || null, h: x.h || null })) : [],
  id: r.id, kind: r.kind, body: r.body, photo: photoUrl(r.file), photoW: r.pw || null, photoH: r.ph || null, ts: r.created_at,
  author: { ...userBrief(r), following: isFollowing(meId, r.user_id) },
  likes: r.likes, liked: r.liked > 0, comments: r.comments, mine: r.user_id === meId,
  saves: db.get('SELECT COUNT(*) AS n FROM post_saves WHERE post_id = ?', r.id).n,
  saved: !!db.get('SELECT 1 AS x FROM post_saves WHERE post_id = ? AND user_id = ?', r.id, meId),
  shares: r.shares || 0,
  music: r.mid ? { id: String(r.mid), name: r.mtitle, artist: r.martist, lyrics: r.mlyrics || '', url: '/api/music/' + r.mid, start: Number(r.mstart) || 0, len: Number(r.mlen) || 30 } : null,
});
function postMusicId(v) {
  const id = validId(v);
  return id && db.get('SELECT id FROM music_tracks WHERE id = ? AND active = 1', id) ? id : null;
}
const postExists = id => db.get('SELECT id FROM posts WHERE id = ?', id);
function canViewPost(postId, viewerId) {
  const post = db.get('SELECT p.user_id, p.kind, u.is_private FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?', postId);
  if (!post || isBlockedEither(viewerId, post.user_id)) return false;
  // الحساب المقفول: منشوراته وفيديوهاته للمتابعين المعتمدين بس.
  return post.user_id === viewerId || !post.is_private || isFollowing(viewerId, post.user_id);
}

app.get('/api/feed', requireUser, (req, res) => {
  // الريلز مش جزء من الاستكشاف: أي فيديو على سطح 'reels' (والاستيراد بينزله كده افتراضيًا) بيفضل في تبويب الريلز وبصفحته /p/:id، ومابيظهرش هنا.
  const before = validId(req.query.before) || Number.MAX_SAFE_INTEGER;
  const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 15));
  // scope=following keeps only my own posts and posts from people I follow; anything else is the For you feed.
  const following = req.query.scope === 'following';
  const scopeSql = following ? ' AND (u.id = ? OR EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.followee_id = u.id))' : '';
  // الفيديو اللي اتفرج عليه في جلسة قديمة مابيرجعش في الفيد الافتراضي. جوه نفس الجلسة بيرجع عادي.
  const session = String(req.me.sessionHash || '');
  const args = [req.me.id, before, req.me.id, req.me.id, req.me.id, session, req.me.id, req.me.id];
  if (following) args.push(req.me.id, req.me.id);
  args.push(limit);
  const rows = db.all(`${FEED_SQL} WHERE p.id < ? AND ${PLAYABLE_VIDEO} AND u.is_bot = 0 AND COALESCE(p.surface, 'feed') <> 'reels' AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?)) AND NOT EXISTS (SELECT 1 FROM watched_videos w WHERE w.user_id = ? AND w.post_id = p.id AND w.session <> ?) AND (u.is_private = 0 OR u.id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = u.id))${scopeSql} ORDER BY p.id DESC LIMIT ?`, ...args);
  res.json({ posts: rows.map(r => viewPost(r, req.me.id)), watched: watchedCount(req.me.id) });
});

// فيديوهات الفيد العامودي (ريلز): الحسابات العامة بتظهر للكل، والحسابات المقفولة (is_private)
// بتظهر للمتابعين المعتمدين بس زي باقي المنشورات، والحظر المتبادل بيخفيها برضه.
// ترتيب الريلز بيتلخبط لكل حساب: كل واحد بيشوف ترتيب مختلف، والترتيب بيثبت في نفس الجلسة
// (مش بيتغير مع كل تحديث للصفحة) لأنه متبني على رقم الحساب + بصمة الجلسة.
function reelsSeed(me) {
  const base = String(me.id) + '|' + String(me.sessionHash || '');
  let h = 2166136261;
  for (let i = 0; i < base.length; i++) { h ^= base.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function reelsShuffle(rows, seed) {
  const out = rows.slice();
  let s = seed >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const t = out[i]; out[i] = out[j]; out[j] = t;
  }
  return out;
}
app.get('/api/videos', requireUser, (req, res) => {
  const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 20));
  // الفيديو اللي اتفرج عليه في جلسة قديمة مابيرجعش في الريلز برضه، ولكل حساب لوحده.
  const session = String(req.me.sessionHash || '');
  // تبويب "المتابَعون": فيديوهات الناس اللي بتتابعهم بس (وشغلي).
  const following = req.query.scope === 'following';
  const scopeSql = following ? ' AND (u.id = ? OR EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower_id = ? AND f2.followee_id = u.id))' : '';
  // placeholders: feed row (1), blocks (2), private-account check (2), then the optional following scope (2).
  const poolArgs = [req.me.id, req.me.id, req.me.id, req.me.id, req.me.id];
  if (following) poolArgs.push(req.me.id, req.me.id);
  const pool = db.all(`${FEED_SQL} WHERE p.kind = 'video' AND ${PLAYABLE_VIDEO} AND COALESCE(p.surface, 'feed') = 'reels' AND u.is_bot = 0 AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?)) AND (u.is_private = 0 OR u.id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = u.id))${scopeSql} ORDER BY p.id DESC LIMIT 400`, ...poolArgs);
  // اللي اتشاف قبل كده بيروح ورا: الجديد الأول (ترتيب ثابت للجلسة)، وبعده المتشاف من الأقدم مشاهدة للأحدث.
  // لو كله اتشاف الفيد مابيفضلش فاضي، بيبدأ من أقدم واحد اتشاف.
  const seenAt = new Map(db.all('SELECT post_id, watched_at FROM watched_videos WHERE user_id = ?', req.me.id).map(r => [r.post_id, r.watched_at]));
  const fresh = reelsShuffle(pool, reelsSeed(req.me)).filter(r => !seenAt.has(r.id));
  const seen = pool.filter(r => seenAt.has(r.id)).sort((a, b) => seenAt.get(a.id) - seenAt.get(b.id));
  const rows = fresh.concat(seen).slice(0, limit);
  res.json({ videos: rows.map(r => viewPost(r, req.me.id)) });
});

// ريلز تيك توك: بتتعرض من مشغّل تيك توك الرسمي برابط كل فيديو، مش من ملف عندنا.
// مفيش تحميل ولا تخزين ولا إعادة استضافة: القايمة أرقام فيديوهات بس (data/tiktok-reels.json).
let tiktokReels = null;
let tiktokReelsErr = '';
function loadTiktokReels() {
  if (tiktokReels) return tiktokReels;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'src', 'tiktok-reels.json'), 'utf8'));
    tiktokReels = Array.isArray(raw) ? raw.filter((x) => x && /^\d{6,25}$/.test(String(x.id))) : [];
  } catch (e) { tiktokReels = []; tiktokReelsErr = String((e && e.message) || e).slice(0, 120); }
  return tiktokReels;
}
app.get('/api/reels/tiktok', requireUser, (req, res) => {
  res.setHeader('Cache-Control', 'private, max-age=300');
  const items = loadTiktokReels();
  const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 30));
  // ترتيب مختلف لكل حساب، وثابت في نفس الجلسة — نفس فكرة ترتيب الريلز عندنا.
  const order = reelsShuffle(items.map((_, i) => i), reelsSeed(req.me)).slice(0, limit);
  res.json({ total: items.length, items: order.map((i) => items[i]), note: items.length ? undefined : tiktokReelsErr });
});

// الوسوم: الترند من آخر ٧ أيام، وصفحة الوسم بمنشوراته.
const TAG_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

app.get('/api/tags/trends', requireUser, (req, res) => {
  const since = Date.now() - TAG_WINDOW_MS;
  const rows = db.all(`SELECT t.tag AS tag, COUNT(*) AS n, MAX(p.id) AS last
    FROM post_tags t JOIN posts p ON p.id = t.post_id JOIN users u ON u.id = p.user_id
    WHERE p.created_at >= ? AND u.is_bot = 0 AND u.username <> 'deleted-account' AND u.is_private = 0
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
    GROUP BY t.tag ORDER BY n DESC, last DESC LIMIT 12`, since, req.me.id, req.me.id);
  res.json({ tags: rows.map(r => ({ tag: r.tag, posts: r.n })) });
});

app.get('/api/tags/:tag', requireUser, (req, res) => {
  const tag = postTags.norm(req.params.tag);
  if (!tag) return res.status(404).json({ error: 'bad_tag' });
  const before = validId(req.query.before) || Number.MAX_SAFE_INTEGER;
  const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 15));
  const rows = db.all(`${FEED_SQL} JOIN post_tags tg ON tg.post_id = p.id AND tg.tag = ?
    WHERE ${PLAYABLE_VIDEO} AND p.id < ? AND u.is_bot = 0 AND u.username <> 'deleted-account'
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
      AND (u.is_private = 0 OR u.id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = u.id))
    ORDER BY p.id DESC LIMIT ?`, req.me.id, tag, before, req.me.id, req.me.id, req.me.id, req.me.id, limit);
  const total = db.get(`SELECT COUNT(*) AS n FROM post_tags t JOIN posts p ON p.id = t.post_id JOIN users u ON u.id = p.user_id
    WHERE t.tag = ? AND u.is_bot = 0 AND u.username <> 'deleted-account'`, tag).n;
  res.json({ tag, total, posts: rows.map(r => viewPost(r, req.me.id)) });
});

// المقطع المختار من الأغنية: البداية بالثانية والطول (٣٠ ثانية كحد أقصى).
const postClip = (start, len) => ({
  start: Math.max(0, Math.min(3600, Math.round(Number(start) || 0))),
  len: Math.max(1, Math.min(30, Math.round(Number(len) || 30))),
});

app.post('/api/posts', requireUser, (req, res) => {
  const key = 'post:' + req.me.id;
  if (postByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const body = cleanBody(req.body && req.body.body);
  const musicId = req.body && req.body.music_id ? postMusicId(req.body.music_id) : null;
  if (req.body && req.body.music_id && !musicId) return res.status(400).json({ error: 'music_not_found' });
  if (!body && !musicId) return res.status(400).json({ error: 'bad_text' });
  postByUser.hit(key);
  const clip = postClip(req.body && req.body.music_start, req.body && req.body.music_len);
  const info = db.run("INSERT INTO posts (user_id, kind, body, file, created_at, music_track_id, music_start, music_len) VALUES (?, 'text', ?, NULL, ?, ?, ?, ?)", req.me.id, body || '', Date.now(), musicId, clip.start, clip.len);
  postTags.saveTags(db, Number(info.lastInsertRowid), body || '');
  res.status(201).json({ post: viewPost(db.get(`${FEED_SQL} WHERE p.id = ?`, req.me.id, Number(info.lastInsertRowid)), req.me.id) });
});

// إلغاء الرفع: العميل بيبعت توكن مع الرفع، ولو دوّس إلغاء بينادي /api/uploads/:token/cancel.
// الرفع نفسه بياخد وقت (كلاوديناري)، فالتوكن بيوصل قبل ما البوست يتعمل وبنمنع إنشاؤه.
const cancelledUploads = new Map();
setInterval(() => {
  const cut = Date.now() - 10 * 60 * 1000;
  for (const [k, t] of cancelledUploads) if (t < cut) cancelledUploads.delete(k);
}, 60 * 1000).unref();
const uploadToken = (req) => String(req.headers['x-upload-token'] || '').slice(0, 64);
app.post('/api/uploads/:token/cancel', requireUser, (req, res) => {
  const t = String(req.params.token || '').slice(0, 64);
  if (t) cancelledUploads.set(t, Date.now());
  res.json({ ok: true });
});

// ---------- ألبوم صور: رفع متسلسل بصورة واحدة في كل طلب، وسقف بايت للبوست كله ----------
// السقف مقصود: الفوليوم 500 ميجا، فبوست واحد كبير ما ياكلش المساحة كلها.
const POST_MAX_BYTES = Number(process.env.POST_MAX_BYTES) || 40 * 1024 * 1024;
const PHOTOS_MAX = 150;
function freeBytes(dir) { try { const st = fs.statfsSync(dir); return Number(st.bavail) * Number(st.bsize); } catch (e) { return null; } }
const photoBatches = new Map(); // id -> { userId, bytes, files:[{file,w,h}], created }
setInterval(() => { const cut = Date.now() - 60 * 60 * 1000; for (const [k, b] of photoBatches) if (b.created < cut) photoBatches.delete(k); }, 10 * 60 * 1000).unref();
const photoBatch = (req) => { const id = String((req.body && req.body.batch) || req.query.batch || ''); const b = photoBatches.get(id); return b && b.userId === req.me.id ? { id, b } : null; };
app.post('/api/posts/photos/start', requireUser, (req, res) => {
  const free = freeBytes(DATA_DIR);
  if (free !== null && free < FREE_RESERVE_BYTES) return res.status(507).json({ error: 'storage_full', free });
  const key = 'up:' + req.me.id;
  if (uploadByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const id = crypto.randomBytes(16).toString('hex');
  photoBatches.set(id, { userId: req.me.id, bytes: 0, files: [], created: Date.now() });
  res.json({ batch: id, cap: POST_MAX_BYTES, max: PHOTOS_MAX, free });
});
app.post('/api/posts/photos/part', requireUser, express.raw({ type: () => true, limit: uploads.MAX_BYTES }), (req, res) => {
  const got = photoBatch(req);
  if (!got) return res.status(404).json({ error: 'no_batch' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'empty_file' });
  if (got.b.files.length >= PHOTOS_MAX) return res.status(400).json({ error: 'too_many_photos', max: PHOTOS_MAX });
  if (got.b.bytes + buf.length > POST_MAX_BYTES) return res.status(413).json({ error: 'post_too_large', cap: POST_MAX_BYTES });
  const free = freeBytes(DATA_DIR);
  if (free !== null && free - buf.length < FREE_RESERVE_BYTES) return res.status(507).json({ error: 'storage_full', free });
  const deny = storage.check(req.me.id, buf.length);
  if (deny) return res.status(deny.status).json({ error: deny.error });
  let saved;
  try { saved = uploads.saveImage(UPLOAD_ABS, buf); } catch (e) { return uploadError(res, e); }
  storage.charge(req.me.id, buf.length);
  const dims = uploads.imageSize(buf, saved.ext) || { w: null, h: null };
  got.b.files.push({ file: saved.name, w: dims.w, h: dims.h });
  got.b.bytes += buf.length;
  res.json({ ok: true, n: got.b.files.length, bytes: got.b.bytes, cap: POST_MAX_BYTES });
});
app.post('/api/posts/photos/finish', requireUser, (req, res) => {
  const got = photoBatch(req);
  if (!got) return res.status(404).json({ error: 'no_batch' });
  if (!got.b.files.length) return res.status(400).json({ error: 'no_photos' });
  const caption = cleanBody(String((req.body && req.body.caption) || ''), 200);
  if (caption === null) return res.status(400).json({ error: 'bad_text' });
  const key = 'up:' + req.me.id;
  if (uploadByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const info = db.run("INSERT INTO posts (user_id, kind, body, file, created_at) VALUES (?, 'photos', ?, NULL, ?)", req.me.id, caption || '', Date.now());
  const pid = Number(info.lastInsertRowid);
  got.b.files.forEach((f, i) => db.run('INSERT INTO post_photos (post_id, n, file, w, h) VALUES (?, ?, ?, ?, ?)', pid, i, f.file, f.w, f.h));
  photoBatches.delete(got.id);
  uploadByUser.hit(key);
  postTags.saveTags(db, pid, caption || '');
  res.status(201).json({ post: viewPost(db.get(`${FEED_SQL} WHERE p.id = ?`, req.me.id, pid), req.me.id) });
});

app.post('/api/posts/photo', requireUser, rawImage, (req, res) => {
  const key = 'up:' + req.me.id;
  if (uploadByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const caption = cleanBody(typeof req.query.caption === 'string' ? req.query.caption : '', 200);
  if (caption === null) return res.status(400).json({ error: 'bad_text' });
  const musicId = req.query.music_id ? postMusicId(req.query.music_id) : null;
  if (req.query.music_id && !musicId) return res.status(400).json({ error: 'music_not_found' });
  const deny = storage.check(req.me.id, Buffer.isBuffer(req.body) ? req.body.length : 0);
  if (deny) return res.status(deny.status).json({ error: deny.error });
  let saved;
  try { saved = uploads.saveImage(UPLOAD_ABS, req.body); } catch (e) { return uploadError(res, e); }
  storage.charge(req.me.id, req.body.length);
  uploadByUser.hit(key);
  const clip = postClip(req.query.music_start, req.query.music_len);
  const pt = uploadToken(req);
  if (pt && cancelledUploads.has(pt)) { cancelledUploads.delete(pt); return log('photo upload cancelled by client, post skipped: ' + req.me.id); }
  const dims = uploads.imageSize(req.body, saved.ext) || { w: null, h: null };
  const info = db.run("INSERT INTO posts (user_id, kind, body, file, photo_w, photo_h, created_at, music_track_id, music_start, music_len) VALUES (?, 'photo', ?, ?, ?, ?, ?, ?, ?, ?)", req.me.id, caption, saved.name, dims.w, dims.h, Date.now(), musicId, clip.start, clip.len);
  postTags.saveTags(db, Number(info.lastInsertRowid), caption);
  res.status(201).json({ post: viewPost(db.get(`${FEED_SQL} WHERE p.id = ?`, req.me.id, Number(info.lastInsertRowid)), req.me.id) });
});

// فيديو: السيرفر بياخده من المتصفح ويرفعه لمستضيف خارجي (Cloudinary...)، والبوست بيحفظ اللينك بس.
// ---------- رفع بالقطع: الملفات الكبيرة بتتبعت أجزاء، ولو النت قطع بيكمّل من آخر جزء وصل ----------
// الأجزاء بتتكتب على الديسك تحت DATA_DIR/chunks، وبتتجمع في الآخر في بافر واحد وبعدها نفس مسار النشر القديم.
const CHUNK_SIZE = 2 * 1024 * 1024;
const CHUNK_MAX_PARTS = 200;
const CHUNK_TTL = 6 * 60 * 60 * 1000;
const CHUNK_DIR = path.join(DATA_DIR, 'chunks');
const chunked = new Map(); // id -> { userId, size, mime, parts: Map<index, bytes>, created }
function chunkId() { return crypto.randomBytes(16).toString('hex'); }
function chunkPath(id, n) { return path.join(CHUNK_DIR, id, String(n) + '.part'); }
function chunkOwned(req) {
  const id = String(req.params.id || '');
  const up = chunked.get(id);
  if (!up || up.userId !== req.me.id) return null;
  return { id, up };
}
function chunkDrop(id) {
  chunked.delete(id);
  try { fs.rmSync(path.join(CHUNK_DIR, id), { recursive: true, force: true }); } catch (e) { /* already gone */ }
}
setInterval(() => {
  const now = Date.now();
  for (const [id, up] of chunked) if (now - up.created > CHUNK_TTL) chunkDrop(id);
}, 30 * 60 * 1000).unref();

// حدود الرفع بالقطع: الأجزاء بتتكتب على نفس الفوليوم بتاع القاعدة، فحساب جديد مايقدرش يملاه ويوقّع الموقع.
// - مساحة فاضية: نفس احتياطي مسار ألبوم الصور (FREE_RESERVE_BYTES) + المقاس المعلن.
// - لكل حساب: رفعتين مفتوحين بالكتير، ومجموع المعلن مايعديش CHUNK_USER_MAX.
// - للسيرفر كله: مجموع الرفعات المفتوحة مايعديش CHUNK_GLOBAL_MAX.
const CHUNK_USER_OPEN = 2;
const CHUNK_USER_MAX = Number(process.env.CHUNK_USER_MAX) || 100 * 1024 * 1024;
const CHUNK_GLOBAL_MAX = Number(process.env.CHUNK_GLOBAL_MAX) || 400 * 1024 * 1024;
function chunkTotals(userId) {
  let userOpen = 0, userBytes = 0, globalBytes = 0;
  for (const up of chunked.values()) {
    globalBytes += up.size;
    if (up.userId === userId) { userOpen++; userBytes += up.size; }
  }
  return { userOpen, userBytes, globalBytes };
}
app.post('/api/uploads/init', requireUser, (req, res) => {
  const size = Number(req.body && req.body.size);
  if (!Number.isSafeInteger(size) || size <= 0) return res.status(400).json({ error: 'bad_size' });
  if (size > 50 * 1024 * 1024) return res.status(413).json({ error: 'too_large' });
  const key = 'chunk:' + req.me.id;
  if (uploadByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const free = freeBytes(DATA_DIR);
  if (free !== null && free - size < FREE_RESERVE_BYTES) return res.status(507).json({ error: 'storage_full' });
  // نفس المقاس لنفس المستخدم؟ نكمّل عليه بدل ما نبدأ من الأول.
  for (const [id, up] of chunked) {
    if (up.userId === req.me.id && up.size === size && Date.now() - up.created < CHUNK_TTL) {
      return res.json({ id, chunk: CHUNK_SIZE, size, have: [...up.parts.keys()] });
    }
  }
  const t = chunkTotals(req.me.id);
  if (t.userOpen >= CHUNK_USER_OPEN || t.userBytes + size > CHUNK_USER_MAX) return res.status(429).json({ error: 'upload_quota' });
  if (t.globalBytes + size > CHUNK_GLOBAL_MAX) return res.status(503).json({ error: 'uploads_busy' });
  const id = chunkId();
  fs.mkdirSync(path.join(CHUNK_DIR, id), { recursive: true });
  chunked.set(id, { userId: req.me.id, size, mime: String((req.body && req.body.mime) || '').slice(0, 60), parts: new Map(), created: Date.now() });
  uploadByUser.hit(key);
  res.json({ id, chunk: CHUNK_SIZE, size, have: [] });
});

app.get('/api/uploads/:id', requireUser, (req, res) => {
  const got = chunkOwned(req);
  if (!got) return res.status(404).json({ error: 'not_found' });
  res.json({ id: got.id, size: got.up.size, chunk: CHUNK_SIZE, have: [...got.up.parts.keys()] });
});

const rawChunk = express.raw({ type: () => true, limit: CHUNK_SIZE + 1024 * 1024 });
app.put('/api/uploads/:id/:n', requireUser, rawChunk, (req, res) => {
  const got = chunkOwned(req);
  if (!got) return res.status(404).json({ error: 'not_found' });
  const n = Number(req.params.n);
  if (!Number.isSafeInteger(n) || n < 0 || n >= CHUNK_MAX_PARTS) return res.status(400).json({ error: 'bad_part' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'empty_part' });
  // الجزء لازم يكون جوه المقاس المعلن: رقم الجزء جوه العدد المطلوب، وطوله مايعديش حجم الجزء.
  const need = Math.ceil(got.up.size / CHUNK_SIZE);
  const expectLen = n === need - 1 ? got.up.size - n * CHUNK_SIZE : CHUNK_SIZE;
  if (n >= need || buf.length > CHUNK_SIZE || buf.length !== expectLen) { chunkDrop(got.id); return res.status(400).json({ error: 'bad_part' }); }
  if (got.up.parts.size * CHUNK_SIZE + buf.length > 50 * 1024 * 1024 + CHUNK_SIZE) { chunkDrop(got.id); return res.status(413).json({ error: 'too_large' }); }
  const free = freeBytes(DATA_DIR);
  if (free !== null && free - buf.length < FREE_RESERVE_BYTES) { chunkDrop(got.id); return res.status(507).json({ error: 'storage_full' }); }
  try {
    fs.mkdirSync(path.join(CHUNK_DIR, got.id), { recursive: true });
    fs.writeFileSync(chunkPath(got.id, n), buf, { mode: 0o640 });
  } catch (e) { chunkDrop(got.id); return res.status(500).json({ error: 'chunk_write_failed' }); }
  got.up.parts.set(n, buf.length);
  res.json({ ok: true, got: [...got.up.parts.keys()].sort((a, b) => a - b) });
});

// بيجمع الأجزاء في بافر واحد بالترتيب، ويتأكد إن كل الأجزاء موجودة والمقاس مضبوط.
function assembleChunks(id, res) {
  if (res) dropChunksOnError(res, id); // أي رد بخطأ بعد كده بيمسح الأجزاء على طول
  const up = chunked.get(id);
  if (!up) throw Object.assign(new Error('gone'), { code: 'upload_gone' });
  const need = Math.ceil(up.size / CHUNK_SIZE);
  const out = Buffer.allocUnsafe(up.size);
  let at = 0;
  for (let n = 0; n < need; n++) {
    if (!up.parts.has(n)) throw Object.assign(new Error('missing part ' + n), { code: 'incomplete' });
    const part = fs.readFileSync(chunkPath(id, n));
    part.copy(out, at);
    at += part.length;
  }
  if (at !== up.size) throw Object.assign(new Error('size mismatch'), { code: 'incomplete' });
  return out;
}

const rawVideo = express.raw({ type: ['video/mp4', 'video/webm', 'video/quicktime', 'application/octet-stream'], limit: '60mb' });
// أي رد بخطأ بعد تجميع الأجزاء بيمسحها على طول بدل ما تستنى الـTTL.
function dropChunksOnError(res, id) { res.on('finish', () => { if (res.statusCode >= 400) chunkDrop(id); }); }
app.post('/api/posts/video', requireUser, uploadGate.gate, rawVideo, async (req, res) => {
  const key = 'vid:' + req.me.id;
  if (postLimiterFor(req.me).blocked(key)) return res.status(429).json({ error: 'too_many' });
  // مسارين لنفس النشر: جسم واحد زي الأول، أو أجزاء اترفعت قبل كده (رفع قابل للاستكمال).
  let buf = req.body;
  const chunkIdParam = String(req.query.upload || '');
  if (chunkIdParam) {
    const up = chunked.get(chunkIdParam);
    if (!up || up.userId !== req.me.id) return res.status(404).json({ error: 'upload_not_found' });
    try { buf = assembleChunks(chunkIdParam, res); } catch (e) { return res.status(400).json({ error: e.code || 'incomplete' }); }
  }
  if (!Buffer.isBuffer(buf) || buf.length < 2048) return res.status(400).json({ error: 'bad_video' });
  if (buf.length > 50 * 1024 * 1024) return res.status(413).json({ error: 'too_large' });
  const videoMime = videoFormat.sniffVideo(buf);
  if (!videoMime) return res.status(415).json({ error: 'bad_video' });
  const caption = cleanBody(typeof req.query.caption === 'string' ? req.query.caption : '', 200);
  if (caption === null) return res.status(400).json({ error: 'bad_text' });
  // الفيديو بيترفع لمكان واحد بس: الريلز (surface=reels) أو الفيد/استكشاف (feed).
  const surface = req.query.surface === 'reels' ? 'reels' : 'feed';
  let up;
  try {
    up = await videoHosts.upload(buf, { mimetype: videoMime, filename: videoFormat.filenameFor(videoMime) });
  } catch (e) {
    if (e && e.code === 'no_video_host') return res.status(503).json({ error: 'video_host_missing' });
    log('video upload failed: ' + ((e && (e.detail || e.message)) || 'unknown'));
    return res.status(502).json({ error: 'video_upload_failed' });
  }
  postLimiterFor(req.me).hit(key);
  const musicId = req.query.music_id ? postMusicId(req.query.music_id) : null;
  if (req.query.music_id && !musicId) return res.status(400).json({ error: 'music_not_found' });
  const clip = postClip(req.query.music_start, req.query.music_len);
  const vt = uploadToken(req);
  if (vt && cancelledUploads.has(vt)) { cancelledUploads.delete(vt); return log('video upload cancelled by client, post skipped: ' + req.me.id); }
  // مصدر الفيديو (حساب تيك توك ورقم الفيديو والدفعة) بيتسجل على صف المنشور نفسه.
  const srcHandle = String(req.query.src_handle || '').slice(0, 60).replace(/^@/, '');
  const srcId = String(req.query.src_id || '').replace(/[^0-9]/g, '').slice(0, 30);
  const srcBatch = String(req.query.src_batch || '').slice(0, 40);
  const info = db.run("INSERT INTO posts (user_id, kind, body, file, video_url, video_host, surface, created_at, music_track_id, music_start, music_len, source_handle, source_video_id, source_batch) VALUES (?, 'video', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", req.me.id, caption || '', up.url, up.provider, surface, Date.now(), musicId, clip.start, clip.len, srcHandle || null, srcId || null, srcBatch || null);
  postTags.saveTags(db, Number(info.lastInsertRowid), caption || '');
  if (chunkIdParam) chunkDrop(chunkIdParam);
  res.status(201).json({ post: viewPost(db.get(`${FEED_SQL} WHERE p.id = ?`, req.me.id, Number(info.lastInsertRowid)), req.me.id) });
});

// ---------- لينك تيك توك: حسابين المالك بس، والفيديو بيتعرض من تيك توك نفسه ----------
async function tiktokTarget(url) {
  const s = String(url || '').trim();
  if (!/^https?:\/\/([a-z0-9-]+\.)?tiktok\.com\//i.test(s)) return null;
  const grab = u => ({
    id: (String(u).match(/\/video\/(\d{6,25})/) || [])[1] || null,
    user: (String(u).match(/\/@([A-Za-z0-9_.]{2,24})\//) || [])[1] || null,
  });
  let got = grab(s);
  if (!got.id) {
    // رابط قصير (vt. / vm. / أي شكل مختصر): بنمشي ورا التحويل لحد الرابط الكامل.
    try {
      const r = await fetch(s, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(9000) });
      const fin = r.url || '';
      if (fin) got = { id: (fin.match(/\/video\/(\d{6,25})/) || [])[1] || null, user: got.user || (fin.match(/\/@([A-Za-z0-9_.]{2,24})\//) || [])[1] || null };
    } catch (_) { /* التحويل مش بيتفتح */ }
  }
  return got.id ? got : null;
}

// المعاينة في الكومبوزر بتسأل هنا: بترجّع رقم الفيديو اللي هيتخزن بالظبط.
app.post('/api/posts/tiktok/resolve', requireUser, async (req, res) => {
  if (!canTiktokLink(req.me.username)) return res.status(403).json({ error: 'not_allowed' });
  const target = await tiktokTarget(req.body && req.body.url);
  if (!target) return res.status(400).json({ error: 'bad_link' });
  res.json({ id: target.id, handle: target.user || null });
});

app.post('/api/posts/tiktok', requireUser, async (req, res) => {
  if (!canTiktokLink(req.me.username)) return res.status(403).json({ error: 'not_allowed' });
  const body = req.body || {};
  // المعاينة بتبعت نفس الـ id اللي اتشاف، فالمعاينة والمنشور ما يختلفوش أبدًا.
  let id = /^\d{6,25}$/.test(String(body.id || '')) ? String(body.id) : null;
  let handle = String(body.handle || '').slice(0, 24).replace(/[^A-Za-z0-9_.]/g, '') || null;
  if (!id) {
    const target = await tiktokTarget(body.url);
    if (!target) return res.status(400).json({ error: 'bad_link' });
    id = target.id; handle = target.user || null;
  }
  const caption = cleanBody(String(body.caption || ''), 200);
  if (caption === null) return res.status(400).json({ error: 'bad_text' });
  const info = db.run("INSERT INTO posts (user_id, kind, body, file, video_url, video_host, surface, created_at, source_handle, source_video_id) VALUES (?, 'video', ?, NULL, NULL, 'tiktok', 'feed', ?, ?, ?)",
    req.me.id, caption || '', Date.now(), handle, id);
  postTags.saveTags(db, Number(info.lastInsertRowid), caption || '');
  res.status(201).json({ post: viewPost(db.get(`${FEED_SQL} WHERE p.id = ?`, req.me.id, Number(info.lastInsertRowid)), req.me.id) });
});

// ---------- منشور صوتي: تسجيل أو ملف صوتي بيظهر لكل الناس في الفيد والبروفايل ----------
// نفس مستضيف الفيديو (Cloudinary) بيشيل الصوت، والحد 10 ميجا / 5 دقايق.
const rawAudio = express.raw({ type: ['audio/mp4', 'audio/mpeg', 'audio/webm', 'audio/ogg', 'application/octet-stream'], limit: '12mb' });
app.post('/api/posts/audio', requireUser, uploadGate.gate, rawAudio, async (req, res) => {
  const key = 'aud:' + req.me.id;
  if (postLimiterFor(req.me).blocked(key)) return res.status(429).json({ error: 'too_many' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 1024) return res.status(400).json({ error: 'bad_audio' });
  if (buf.length > 10 * 1024 * 1024) return res.status(413).json({ error: 'too_large' });
  const dur = Math.round(Number(req.query.dur) || 0);
  if (!dur || dur < 1 || dur > 300) return res.status(400).json({ error: 'bad_duration' });
  const caption = cleanBody(typeof req.query.caption === 'string' ? req.query.caption : '', 200);
  if (caption === null) return res.status(400).json({ error: 'bad_text' });
  const ct = String(req.get('content-type') || '').toLowerCase();
  const mime = ct.includes('mpeg') ? 'audio/mpeg' : ct.includes('webm') ? 'audio/webm' : ct.includes('ogg') ? 'audio/ogg' : 'audio/mp4';
  let up;
  try {
    up = await videoHosts.upload(buf, { mimetype: mime, filename: 'audio-' + Date.now() + (mime === 'audio/mpeg' ? '.mp3' : '.m4a') });
  } catch (e) {
    if (e && e.code === 'no_video_host') return res.status(503).json({ error: 'video_host_missing' });
    log('audio upload failed: ' + ((e && (e.detail || e.message)) || 'unknown'));
    return res.status(502).json({ error: 'audio_upload_failed' });
  }
  postLimiterFor(req.me).hit(key);
  const info = db.run("INSERT INTO posts (user_id, kind, body, file, video_url, video_host, surface, created_at, audio_dur) VALUES (?, 'audio', ?, NULL, ?, ?, 'feed', ?, ?)", req.me.id, caption || '', up.url, up.provider, Date.now(), dur);
  postTags.saveTags(db, Number(info.lastInsertRowid), caption || '');
  res.status(201).json({ post: viewPost(db.get(`${FEED_SQL} WHERE p.id = ?`, req.me.id, Number(info.lastInsertRowid)), req.me.id) });
});

// ---------- الاستيراد: مسار نشر واحد بحساب واحد (amr) بيتأمّن بتوكن طويل في متغير بيئة ----------
// التوكن عمره ما بيتكتب في الكود ولا في الريبو، ومن غيره المسار كله مش موجود (404).
// المسار ده بيعمل حاجة واحدة بس: ينشر بوست. مفيش مسح ولا تعديل ولا أي حاجة إدارية.
const IMPORT_TOKEN = String(process.env.WASLA_IMPORT_TOKEN || '');
const IMPORT_USER = cleanUsername(process.env.WASLA_IMPORT_USER || 'amr');
const importByToken = makeLimiter({ limit: 1200, windowMs: 60 * 60 * 1000 });
function importAuth(req, res, next) {
  if (IMPORT_TOKEN.length < 32) return res.status(404).json({ error: 'not_found' });
  const given = Buffer.from(String(req.headers['x-import-token'] || ''));
  const want = Buffer.from(IMPORT_TOKEN);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return res.status(401).json({ error: 'bad_token' });
  if (importByToken.blocked('t')) return res.status(429).json({ error: 'too_many' });
  const user = db.get('SELECT id FROM users WHERE username = ? AND is_bot = 0', IMPORT_USER);
  if (!user) return res.status(503).json({ error: 'import_user_missing' });
  importByToken.hit('t');
  req.importUserId = user.id;
  next();
}

// صورة: نفس مسار نشر الصور، بس بالتوكن وعلى حساب amr.
app.post('/api/import/photo', importAuth, rawImage, (req, res) => {
  const caption = cleanBody(typeof req.query.caption === 'string' ? req.query.caption : '', 200);
  if (caption === null) return res.status(400).json({ error: 'bad_text' });
  let saved;
  try { saved = uploads.saveImage(UPLOAD_ABS, req.body); } catch (e) { return uploadError(res, e); }
  const info = db.run("INSERT INTO posts (user_id, kind, body, file, created_at, music_start, music_len) VALUES (?, 'photo', ?, ?, ?, 0, 30)", req.importUserId, caption, saved.name, Date.now());
  postTags.saveTags(db, Number(info.lastInsertRowid), caption);
  res.status(201).json({ post: viewPost(db.get(`${FEED_SQL} WHERE p.id = ?`, req.importUserId, Number(info.lastInsertRowid)), req.importUserId) });
});

// فيديو: بيرفع على مستضيف الفيديو وبيرجع لينك البوست (الريلز افتراضيًا).
// إصلاح فيديو موجود: نفس التوكن، وبيغير لينك الفيديو بس. البوست ونمرته وتعليقاته ولايكاته مابتتلمسش.
app.post('/api/import/video', importAuth, uploadGate.gate, rawVideo, async (req, res) => {
  const buf = req.body;
  const repairId = validId(req.query.post);
  let repair = null;
  if (repairId) {
    repair = db.get("SELECT id, user_id, kind FROM posts WHERE id = ?", repairId);
    if (!repair || repair.kind !== 'video' || repair.user_id !== req.importUserId) return res.status(404).json({ error: 'not_found' });
  }
  if (!Buffer.isBuffer(buf) || buf.length < 2048) return res.status(400).json({ error: 'bad_video' });
  if (buf.length > 50 * 1024 * 1024) return res.status(413).json({ error: 'too_large' });
  const videoMime = videoFormat.sniffVideo(buf);
  if (!videoMime) return res.status(415).json({ error: 'bad_video' });
  const caption = cleanBody(typeof req.query.caption === 'string' ? req.query.caption : '', 200);
  if (caption === null) return res.status(400).json({ error: 'bad_text' });
  const surface = req.query.surface === 'feed' ? 'feed' : 'reels';
  let up;
  try {
    // الاستيراد بالجملة بياخد من غير النسبة المحفوظة للناس العاديين.
    up = await videoHosts.upload(buf, { mimetype: videoMime, filename: videoFormat.filenameFor(videoMime), reserve: true });
  } catch (e) {
    if (e && e.code === 'no_video_host') return res.status(503).json({ error: 'video_host_missing' });
    log('import video upload failed: ' + ((e && (e.detail || e.message)) || 'unknown'));
    return res.status(502).json({ error: 'video_upload_failed' });
  }
  if (repair) {
    db.run("UPDATE posts SET video_url = ?, video_host = ? WHERE id = ?", up.url, up.provider, repair.id);
    log('import video repaired: post ' + repair.id + ' -> ' + up.provider);
    return res.json({ repaired: repair.id, post: viewPost(db.get(`${FEED_SQL} WHERE p.id = ?`, req.importUserId, repair.id), req.importUserId) });
  }
  const info = db.run("INSERT INTO posts (user_id, kind, body, file, video_url, video_host, surface, created_at) VALUES (?, 'video', ?, NULL, ?, ?, ?, ?)", req.importUserId, caption || '', up.url, up.provider, surface, Date.now());
  postTags.saveTags(db, Number(info.lastInsertRowid), caption || '');
  res.status(201).json({ post: viewPost(db.get(`${FEED_SQL} WHERE p.id = ?`, req.importUserId, Number(info.lastInsertRowid)), req.importUserId) });
});

// جرد الفيديوهات المستوردة: أي بوست مش رابط فيديو حقيقي بيتطلع بالاسم عشان يتصلح (قراءة بس).
const VIDEO_URL_RE = /\.(mp4|m4v|mov|webm|ogv)(\?|$)/i;
app.get('/api/import/audit', importAuth, (req, res) => {
  const rows = db.all("SELECT id, kind, video_url, video_host, body, created_at FROM posts WHERE user_id = ? AND kind = 'video' ORDER BY id", req.importUserId);
  const bad = rows.filter(r => !VIDEO_URL_RE.test(String(r.video_url || '')));
  const hosts = {};
  rows.forEach(r => { const h = String(r.video_host || 'none'); hosts[h] = (hosts[h] || 0) + 1; });
  res.json({ videos: rows.length, hosts, bad: bad.map(r => ({ id: r.id, video_url: r.video_url, body: r.body, created_at: r.created_at })) });
});

// Save (bookmark) a post into the person's saved list. Tapping again removes it.
app.post('/api/posts/:id/save', requireUser, (req, res) => {
  const id = validId(req.params.id);
  if (!id || !postExists(id) || !canViewPost(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
  const key = 'save:' + req.me.id;
  if (saveByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  saveByUser.hit(key);
  let saved = false;
  db.tx(() => {
    const had = db.get('SELECT 1 AS x FROM post_saves WHERE post_id = ? AND user_id = ?', id, req.me.id);
    if (had) db.run('DELETE FROM post_saves WHERE post_id = ? AND user_id = ?', id, req.me.id);
    else db.run('INSERT INTO post_saves (post_id, user_id, created_at) VALUES (?, ?, ?)', id, req.me.id, Date.now());
    saved = !had;
  });
  const saves = db.get('SELECT COUNT(*) AS n FROM post_saves WHERE post_id = ?', id).n;
  res.json({ saved, saves });
});

app.get('/api/saved', requireUser, (req, res) => {
  const rows = db.all(`${FEED_SQL} JOIN post_saves sv ON sv.post_id = p.id AND sv.user_id = ? WHERE ${PLAYABLE_VIDEO} ORDER BY sv.created_at DESC LIMIT 50`, req.me.id, req.me.id);
  res.json({ posts: rows.map(r => viewPost(r, req.me.id)) });
});

// الفيديوهات اللي اتفرج عليها: بتتسجل بالجلسة، فبتختفي في الجلسة اللي بعدها وبتفضل ظاهرة جوه نفس الجلسة.
const watchedCount = userId => db.get('SELECT COUNT(*) AS n FROM watched_videos WHERE user_id = ?', userId).n;

app.post('/api/posts/:id/watched', requireUser, (req, res) => {
  const id = validId(req.params.id);
  if (!id || !postExists(id) || !canViewPost(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
  const session = String(req.me.sessionHash || '');
  db.run(`INSERT INTO watched_videos (user_id, post_id, session, watched_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, post_id) DO UPDATE SET session = excluded.session, watched_at = excluded.watched_at`,
    req.me.id, id, session, Date.now());
  res.json({ ok: true, watched: watchedCount(req.me.id) });
});

// قايمة اللي اتفرج عليه، عشان يتفرج تاني براحته لما الجديد يخلص.
app.get('/api/watched', requireUser, (req, res) => {
  const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 20));
  const rows = db.all(`${FEED_SQL} JOIN watched_videos wv ON wv.post_id = p.id AND wv.user_id = ?
    WHERE u.is_bot = 0 AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
    ORDER BY wv.watched_at DESC LIMIT ?`, req.me.id, req.me.id, req.me.id, req.me.id, limit);
  res.json({ posts: rows.map(r => viewPost(r, req.me.id)), watched: watchedCount(req.me.id) });
});

app.post('/api/posts/:id/like', requireUser, (req, res) => {
  const id = validId(req.params.id);
  if (!id || !postExists(id) || !canViewPost(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
  const key = 'like:' + req.me.id;
  if (likeByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  likeByUser.hit(key);
  let liked = false;
  db.tx(() => {
    const had = db.get('SELECT 1 AS x FROM post_likes WHERE post_id = ? AND user_id = ?', id, req.me.id);
    if (had) db.run('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?', id, req.me.id);
    else db.run('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)', id, req.me.id, Date.now());
    liked = !had;
    if (liked) { const owner = db.get('SELECT user_id FROM posts WHERE id = ?', id); if (owner) notify(owner.user_id, req.me.id, 'like', id); exploreSignal(req.me.id, 'like', 'post', id); }
  });
  res.json({ liked, likes: db.get('SELECT COUNT(*) AS n FROM post_likes WHERE post_id = ?', id).n });
});

// بوست واحد بالـid: بيستخدمه كارت الفيديو اللي بيتبعت في الشات.
app.get('/api/posts/:id', requireUser, (req, res) => {
  const id = validId(req.params.id);
  if (!id) return res.status(404).json({ error: 'not_found' });
  const row = db.get(`${FEED_SQL} WHERE p.id = ?`, req.me.id, id);
  if (!row || !canViewPost(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
  res.json({ post: viewPost(row, req.me.id) });
});

// مشغّل صفحة المنشور: نفس شكل مشغّل الريلز (زر دايرة، شريط تقدم رفيع، وقت، كتم، تكبير) بدل أدوات المتصفح.
const POST_PLAYER_CSS = '.plr{position:relative;margin:12px 0 0;border-radius:12px;overflow:hidden;background:#000}' +
  '.plr video{display:block;width:100%;max-height:70vh;background:#000}' +
  '.plr-big{position:absolute;inset:0;margin:auto;width:64px;height:64px;border-radius:50%;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.14);color:#fff;font-size:22px;display:grid;place-items:center;cursor:pointer}' +
  '.plr.playing .plr-big{display:none}' +
  '.plr-bar{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;gap:10px;padding:8px 10px;background:linear-gradient(transparent,rgba(0,0,0,.62))}' +
  '.plr-bar button{width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.12);color:#fff;font-size:13px;display:grid;place-items:center;cursor:pointer;padding:0}' +
  '.plr-time{color:#e9eef2;font-size:12px;font-variant-numeric:tabular-nums;min-width:38px;text-align:center;direction:ltr;unicode-bidi:isolate}' +
  '.plr-seek{flex:1;height:4px;border-radius:99px;background:rgba(255,255,255,.26);position:relative;cursor:pointer}' +
  '.plr-seek i{position:absolute;top:0;bottom:0;left:0;width:0;background:#2dd4bf;border-radius:99px}' +
  '.plr-seek::after{content:"";position:absolute;top:-8px;bottom:-8px;left:0;right:0}';
// صفحة منشور قابلة للمشاركة: عرض للقراءة فقط للأعضاء، وبتدعم فتح اللينك من برة التطبيق.
app.get('/p/:id', (req, res) => {
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const page = (title, inner, status) => res.status(status || 200).type('html').send(
    '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex">' +
    '<title>' + esc(title) + ' - وصلة</title><style>' +
    'body{margin:0;background:#0B1220;color:#F1F5F9;font-family:system-ui,Tahoma,sans-serif;line-height:1.85}' +
    'main{max-width:640px;margin:0 auto;padding:28px 18px 60px}' +
    'h1{color:#2DD4BF;font-size:22px;margin:0 0 14px}' +
    '.card{background:#0F172A;border:1px solid #334155;border-radius:16px;padding:16px;margin:14px 0}' +
    '.who{color:#E9C46A;font-weight:700;margin:0 0 6px}' +
    '.txt{color:#E2E8F0;font-size:16px;white-space:pre-wrap;word-wrap:break-word;margin:0}' +
    '.ts{color:#94A3B8;font-size:12.5px;margin:10px 0 0}' +
    'img,video{max-width:100%;border-radius:12px;margin:12px 0 0;display:block}' +
    'audio{width:100%;margin:12px 0 0}' +
    '.meta{color:#94A3B8;font-size:13px;margin:8px 0 0}' +
    'a{color:#2DD4BF}' +
    '.card-act{margin:14px 0 0}' +
    POST_PLAYER_CSS +
    '.btn{display:inline-block;background:#2DD4BF;color:#062B27;font-weight:700;text-decoration:none;padding:10px 18px;border-radius:999px}' +
    '</style></head><body><main><h1>وصلة</h1>' + inner +
    '<p class="meta"><a href="/">افتح وصلة</a></p></main><script src="/post-player.js" defer></script></body></html>'
  );
  const id = validId(req.params.id);
  const me = currentUser(req);
  // اللي مش داخل بياخد نفس الصفحة بالظبط سواء المنشور موجود أو لأ، فاللينك مايكشفش وجود منشور.
  if (!me) return page('تسجيل الدخول', '<div class="card"><p class="txt">المنشورات متاحة لأعضاء وصلة. سجّل دخولك وشوفها.</p>' +
    '<p class="card-act"><a class="btn" href="/?next=' + encodeURIComponent('/p/' + (id || '')) + '">سجّل دخولك</a></p></div>', 401);
  if (!id) return page('غير متاح', '<div class="card"><p class="txt">المنشور ده مش موجود أو مش متاح لك.</p></div>', 404);
  const row = db.get(`${FEED_SQL} WHERE p.id = ?`, me.id, id);
  if (!row || !canViewPost(id, me.id)) return page('غير متاح', '<div class="card"><p class="txt">المنشور ده مش موجود أو مش متاح لك.</p></div>', 404);
  const p = viewPost(row, me.id);
  let media = '';
  if (p.photo) media += '<img src="' + esc(p.photo) + '" alt="">';
  if (p.video) media += '<div class="plr"><video playsinline preload="metadata" src="' + esc(p.video) + '"' +
    ' poster="/api/poster/' + Number(p.id) + '"' + '></video>' +
    '<button class="plr-big" type="button" aria-label="تشغيل الفيديو">\u25B6</button>' +
    '<div class="plr-bar"><button class="plr-play" type="button" aria-label="تشغيل">\u25B6</button>' +
    '<span class="plr-time">0:00 / 0:00</span><div class="plr-seek"><i></i></div>' +
    '<button class="plr-mute" type="button" aria-label="كتم الصوت">\uD83D\uDD0A</button>' +
    '<button class="plr-fs" type="button" aria-label="تكبير">\u26F6</button></div></div>';
  if (p.audio) media += '<audio controls preload="metadata" src="' + esc(p.audio.url) + '"></audio>';
  const who = (p.author && (p.author.name || p.author.username)) || 'مستخدم';
  const handle = p.author && p.author.username ? '@' + p.author.username : '';
  const when = p.ts ? new Date(p.ts).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }) : '';
  const inner = '<div class="card"><p class="who">' + esc(who) + (handle ? ' · <span dir="ltr">' + esc(handle) + '</span>' : '') + '</p>' +
    (p.body ? '<p class="txt">' + esc(p.body) + '</p>' : '') + media +
    '<p class="ts">' + esc(when) + ' · ' + Number(p.likes || 0) + ' إعجاب · ' + Number(p.comments || 0) + ' تعليق</p></div>';
  page('منشور', inner, 200);
});

app.get('/api/posts/:id/comments', requireUser, (req, res) => {
  const id = validId(req.params.id);
  if (!id || !postExists(id) || !canViewPost(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
  const rows = db.all(
    `SELECT c.id, c.user_id, c.body, c.created_at, u.username, u.name, u.avatar,
      (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) AS likes,
      (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?) AS liked
     FROM post_comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? ORDER BY c.id ASC LIMIT 200`, req.me.id, id
  );
  res.json({ comments: rows.map(r => ({ id: r.id, body: r.body, ts: r.created_at, author: userBrief(r), mine: r.user_id === req.me.id, likes: r.likes, liked: r.liked > 0 })) });
});

// Like toggle on a comment: click once to like, again to remove.
app.post('/api/comments/:id/like', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const comment = id ? db.get('SELECT post_id FROM post_comments WHERE id = ?', id) : null;
  if (!comment || !canViewPost(comment.post_id, req.me.id)) return res.status(404).json({ error: 'not_found' });
  const key = 'like:' + req.me.id;
  if (likeByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  likeByUser.hit(key);
  let liked = false;
  db.tx(() => {
    const had = db.get('SELECT 1 AS x FROM comment_likes WHERE comment_id = ? AND user_id = ?', id, req.me.id);
    if (had) db.run('DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?', id, req.me.id);
    else db.run('INSERT INTO comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?)', id, req.me.id, Date.now());
    liked = !had;
  });
  res.json({ liked, likes: db.get('SELECT COUNT(*) AS n FROM comment_likes WHERE comment_id = ?', id).n });
});

// Like toggle on a private message (only the two people in the chat can like it).
app.post('/api/messages/:id/like', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const m = id ? db.get('SELECT id, from_id, to_id FROM messages WHERE id = ?', id) : null;
  if (!m || (m.from_id !== req.me.id && m.to_id !== req.me.id)) return res.status(404).json({ error: 'not_found' });
  const key = 'mlike:' + req.me.id;
  if (likeMsgByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  likeMsgByUser.hit(key);
  let liked = false;
  db.tx(() => {
    const had = db.get('SELECT 1 AS x FROM message_likes WHERE message_id = ? AND user_id = ?', id, req.me.id);
    if (had) db.run('DELETE FROM message_likes WHERE message_id = ? AND user_id = ?', id, req.me.id);
    else db.run('INSERT INTO message_likes (message_id, user_id, created_at) VALUES (?, ?, ?)', id, req.me.id, Date.now());
    liked = !had;
  });
  const likes = db.get('SELECT COUNT(*) AS n FROM message_likes WHERE message_id = ?', id).n;
  const other = m.from_id === req.me.id ? m.to_id : m.from_id;
  sendTo(other, { type: 'mlike', id, likes });
  sendTo(req.me.id, { type: 'mlike', id, likes });
  res.json({ liked, likes });
});

// Encrypted voice note: the browser encrypts the audio, the server stores opaque bytes.
const rawVoice = express.raw({ type: () => true, limit: VOICE_MAX });
app.post('/api/voice', requireUser, rawVoice, (req, res) => {
  const key = 'voice:' + req.me.id;
  if (voiceByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 16) return res.status(400).json({ error: 'empty_file' });
  const deny = storage.check(req.me.id, buf.length);
  if (deny) return res.status(deny.status).json({ error: deny.error });
  const name = crypto.randomBytes(16).toString('hex') + '.bin';
  fs.mkdirSync(UPLOAD_ABS, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_ABS, name), buf, { flag: 'wx', mode: 0o640 });
  storage.charge(req.me.id, buf.length);
  voiceByUser.hit(key);
  db.run('INSERT INTO blobs (name, user_id, attached, created_at) VALUES (?, ?, 0, ?)', name, req.me.id, Date.now());
  res.status(201).json({ name });
});
// فيديو في الشات/الجروب: الجهاز بيشفّره قبل الرفع، والسيرفر بيخزّن بايتات مقفولة بس.
const CHAT_VIDEO_MAX = Number(process.env.CHAT_VIDEO_MAX) || 30 * 1024 * 1024;
const chatVideoByUser = makeLimiter({ limit: 20, windowMs: 60 * 60 * 1000 });
const rawChatVideo = express.raw({ type: () => true, limit: CHAT_VIDEO_MAX });
app.post('/api/chatvideo', requireUser, uploadGate.gate, (req, res, next) => {
  // قبل ما نستقبل البايتات: المساحة والحد والسقف.
  const len = Number(req.headers['content-length']) || 0;
  if (len > CHAT_VIDEO_MAX) return res.status(413).json({ error: 'too_large' });
  if (chatVideoByUser.blocked('cv:' + req.me.id)) return res.status(429).json({ error: 'too_many' });
  const deny = storage.check(req.me.id, len);
  if (deny) return res.status(deny.status).json({ error: deny.error });
  next();
}, rawChatVideo, (req, res) => {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 1024) return res.status(400).json({ error: 'empty_file' });
  const name = crypto.randomBytes(16).toString('hex') + '.bin';
  fs.mkdirSync(UPLOAD_ABS, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_ABS, name), buf, { flag: 'wx', mode: 0o640 });
  storage.charge(req.me.id, buf.length);
  chatVideoByUser.hit('cv:' + req.me.id);
  db.run('INSERT INTO blobs (name, user_id, attached, created_at) VALUES (?, ?, 0, ?)', name, req.me.id, Date.now());
  res.status(201).json({ name });
});
// ---------- photos, edit, delete, reactions, disappearing messages, privacy, password change ----------
const rawPhoto = express.raw({ type: () => true, limit: PHOTO_MAX });
// Chat photos arrive already encrypted by the browser, so the server stores opaque bytes and only checks size and count.
// ألبوم صور في الشات: تذكرة بعدد الصور، عشان 150 صورة تبقى عملية واحدة مش 150 عملية.
// السقف مش مفتوح: ألبومين في الساعة كحد أقصى، و300 صورة في الساعة، والصورة الواحدة لسه عليها 40 في الساعة.
const albumByUser = makeLimiter({ limit: 2, windowMs: 60 * 60 * 1000 });
const albumPhotosByUser = makeLimiter({ limit: 300, windowMs: 60 * 60 * 1000 });
const photoTickets = new Map();
setInterval(() => { const cut = Date.now() - 30 * 60 * 1000; for (const [k, t] of photoTickets) if (t.created < cut) photoTickets.delete(k); }, 5 * 60 * 1000).unref();
app.post('/api/photo/ticket', requireUser, (req, res) => {
  const n = Math.floor(Number(req.body && req.body.n) || 0);
  if (!(n >= 2 && n <= 150)) return res.status(400).json({ error: 'bad_count' });
  if (albumByUser.blocked('al:' + req.me.id)) return res.status(429).json({ error: 'too_many_albums' });
  if (albumPhotosByUser.blocked('ap:' + req.me.id)) return res.status(429).json({ error: 'too_many' });
  const id = crypto.randomBytes(12).toString('hex');
  photoTickets.set(id, { userId: req.me.id, left: n, created: Date.now() });
  albumByUser.hit('al:' + req.me.id);
  res.json({ ticket: id, n });
});
app.post('/api/photo', requireUser, rawPhoto, (req, res) => {
  const key = 'photo:' + req.me.id;
  const tid = String(req.headers['x-photo-ticket'] || req.query.ticket || '');
  const ticket = tid ? photoTickets.get(tid) : null;
  const inAlbum = !!(ticket && ticket.userId === req.me.id && ticket.left > 0);
  if (!inAlbum && photoByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  if (inAlbum && albumPhotosByUser.blocked('ap:' + req.me.id)) return res.status(429).json({ error: 'too_many' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 16) return res.status(400).json({ error: 'empty_file' });
  const deny = storage.check(req.me.id, buf.length);
  if (deny) return res.status(deny.status).json({ error: deny.error });
  const name = crypto.randomBytes(16).toString('hex') + '.bin';
  fs.mkdirSync(UPLOAD_ABS, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_ABS, name), buf, { flag: 'wx', mode: 0o640 });
  storage.charge(req.me.id, buf.length);
  if (inAlbum) { ticket.left -= 1; albumPhotosByUser.hit('ap:' + req.me.id); } else photoByUser.hit(key);
  db.run('INSERT INTO blobs (name, user_id, attached, created_at) VALUES (?, ?, 0, ?)', name, req.me.id, Date.now());
  res.status(201).json({ name });
});

// ملفات في الشات (فيديو/PDF/أي حاجة): الملف بيتشفّر عند العميل وبيتقسم أجزاء ٨ ميجا، وكل جزء
// بيترفع raw على كلاوديناري — مفيش أي بايت على الفوليوم، ومفيش رسالة بتتبعت غير لما كل الأجزاء تنجح.
const FILE_PART_MAX = 8 * 1024 * 1024;
const rawFilePart = express.raw({ type: () => true, limit: FILE_PART_MAX + 1024 * 1024 });
// السقف بقى بعدد الملفات وحجمها، مش بعدد الأجزاء: العميل بيبعت x-file-id مع كل جزء، فالسيرفر
// بيعرف الملف الواحد مهما اتقسم وبيحسبه مرة واحدة. الأرقام كبيرة عشان «مفيش حد» في الاستخدام
// الحقيقي (٣٠٠ ملف أو ٨ جيجا كل ١٠ دقايق)، وسقف الأجزاء خط أخير ضد سبام أجزاء من غير ملفات.
// اللي بيتعدى بيرجع 429 ومعه retry_after بالثواني، والعميل بيقول للعضو يستنى قد إيه ويكمّل من
// الجزء اللي بعده بدل ما يبدأ من الأول.
const FILE_WINDOW_MS = 10 * 60 * 1000;
const FILES_PER_WINDOW = Math.max(1, Number(process.env.FILES_PER_WINDOW) || 300);
const FILE_BYTES_PER_WINDOW = Math.max(FILE_PART_MAX, Number(process.env.FILE_BYTES_PER_WINDOW) || 8 * 1024 * 1024 * 1024);
const PARTS_PER_WINDOW = Math.max(1, Number(process.env.PARTS_PER_WINDOW) || 4000);
const filePartsByUser = makeLimiter({ limit: PARTS_PER_WINDOW, windowMs: FILE_WINDOW_MS });
const fileCountByUser = makeLimiter({ limit: FILES_PER_WINDOW, windowMs: FILE_WINDOW_MS });
const fileBytesByUser = makeLimiter({ limit: FILE_BYTES_PER_WINDOW, windowMs: FILE_WINDOW_MS });
const fileSeenByUser = new Map();   // userId -> Map(fileId -> ts)
function fileSeen(userId, fileId) {
  const m = fileSeenByUser.get(userId);
  return !!(m && m.has(fileId));
}
function markFileSeen(userId, fileId) {
  const now = Date.now();
  let m = fileSeenByUser.get(userId);
  if (!m) { m = new Map(); fileSeenByUser.set(userId, m); }
  for (const [k, t] of m) if (now - t > FILE_WINDOW_MS) m.delete(k);
  m.set(fileId, now);
  if (fileSeenByUser.size > 2000) for (const [u, mm] of fileSeenByUser) if (!mm.size) fileSeenByUser.delete(u);
}
app.post('/api/file/part', requireUser, uploadGate.gate, rawFilePart, async (req, res) => {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'empty_part' });
  if (buf.length > FILE_PART_MAX) return res.status(413).json({ error: 'part_too_large', max: FILE_PART_MAX });
  const ukey = 'f:' + req.me.id;
  const fid = String(req.headers['x-file-id'] || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  const newFile = !!fid && !fileSeen(req.me.id, fid);
  // أول جزء من ملف جديد = ملف واحد في عدّاد الملفات، مهما كان عدد أجزائه.
  if (newFile && fileCountByUser.blocked(ukey)) {
    return res.status(429).json({ error: 'too_many_files', limit: FILES_PER_WINDOW, retry_after: fileCountByUser.retryAfterSec(ukey) });
  }
  if (filePartsByUser.blocked(ukey)) {
    return res.status(429).json({ error: 'too_many_parts', limit: PARTS_PER_WINDOW, retry_after: filePartsByUser.retryAfterSec(ukey) });
  }
  if (fileBytesByUser.count(ukey) + buf.length > FILE_BYTES_PER_WINDOW) {
    return res.status(429).json({ error: 'too_many_bytes', limit: FILE_BYTES_PER_WINDOW, retry_after: fileBytesByUser.retryAfterSec(ukey) });
  }
  if (newFile) { markFileSeen(req.me.id, fid); fileCountByUser.hit(ukey); }
  filePartsByUser.hit(ukey);
  fileBytesByUser.hit(ukey, buf.length);
  try {
    const up = await videoHosts.uploadRaw(buf, { filename: 'file.enc', mimetype: 'application/octet-stream' });
    res.status(201).json({ url: up.url, bytes: up.bytes });
  } catch (e) {
    const code = e && e.code === 'no_video_host' ? 'no_storage' : 'upload_failed';
    log('file part failed', code, e && (e.detail || e.message));
    res.status(code === 'no_storage' ? 503 : 502).json({ error: code });
  }
});

// Only the sender may edit or delete. Edit is for encrypted text messages only.
function ownMessage(req, res) {
  const id = validId(req.params.id);
  const m = id ? db.get(`${MSG_SQL} WHERE m.id = ?`, id) : null;
  if (!m || m.from_id !== req.me.id) { res.status(404).json({ error: 'not_found' }); return null; }
  return m;
}
app.patch('/api/messages/:id', requireUser, (req, res) => {
  const m = ownMessage(req, res);
  if (!m) return;
  if (m.deleted_at) return res.status(409).json({ error: 'deleted' });
  if ((m.kind || 'text') !== 'text' || !m.enc) return res.status(400).json({ error: 'not_editable' });
  const text = cleanCipher(req.body && req.body.text);
  if (!text) return res.status(400).json({ error: 'bad_text' });
  db.run('UPDATE messages SET text = ?, edited_at = ? WHERE id = ?', text, Date.now(), m.id);
  const row = db.get(`${MSG_SQL} WHERE m.id = ?`, m.id);
  sendTo(row.from_id, { type: 'edit', msg: viewFor(row, row.from_id) });
  sendTo(row.to_id, { type: 'edit', msg: viewFor(row, row.to_id) });
  res.json({ msg: viewFor(row, req.me.id) });
});
// Delete for everyone: either person in the chat can do it (like Telegram private chats).
app.delete('/api/messages/:id', requireUser, (req, res) => {
  const did = validId(req.params.id);
  const m = did ? db.get(`${MSG_SQL} WHERE m.id = ?`, did) : null;
  if (!m || (m.from_id !== req.me.id && m.to_id !== req.me.id)) return res.status(404).json({ error: 'not_found' });
  // Delete for everyone is the sender's right only. The receiver can still hide the message for themselves.
  if (m.from_id !== req.me.id) return res.status(403).json({ error: 'sender_only' });
  if (m.deleted_at) return res.json({ ok: true });
  db.tx(() => {
    db.run('UPDATE messages SET text = ?, file = NULL, deleted_at = ?, edited_at = NULL WHERE id = ?', '', Date.now(), m.id);
    db.run('DELETE FROM reactions WHERE message_id = ?', m.id);
    db.run('DELETE FROM message_likes WHERE message_id = ?', m.id);
    db.run('DELETE FROM chat_pins WHERE message_id = ?', m.id);
  });
  if (m.file && !fileInUse(m.file)) removeBlob(m.file);
  const row = db.get(`${MSG_SQL} WHERE m.id = ?`, m.id);
  const peerName = otherId => (db.get('SELECT username FROM users WHERE id = ?', otherId) || {}).username;
  [row.from_id, row.to_id].forEach(u => {
    sendTo(u, { type: 'deleted', msg: viewFor(row, u) });
    sendTo(u, { type: 'pin', with: peerName(u === row.from_id ? row.to_id : row.from_id), id: null });
  });
  res.json({ ok: true });
});

// Delete for me: hides one message from my own view only. The other person keeps it.
app.post('/api/messages/:id/hide', requireUser, (req, res) => {
  const hid = validId(req.params.id);
  const m = hid ? db.get('SELECT id, from_id, to_id FROM messages WHERE id = ?', hid) : null;
  if (!m || (m.from_id !== req.me.id && m.to_id !== req.me.id)) return res.status(404).json({ error: 'not_found' });
  db.run("INSERT OR IGNORE INTO hidden_messages (user_id, kind, message_id) VALUES (?, 'p', ?)", req.me.id, m.id);
  res.json({ ok: true });
});

// Pinned message per chat: one message both members see at the top. Toggling replaces or removes it.
app.post('/api/messages/:id/pin', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const m = id ? db.get('SELECT id, from_id, to_id, deleted_at FROM messages WHERE id = ?', id) : null;
  if (!m || (m.from_id !== req.me.id && m.to_id !== req.me.id)) return res.status(404).json({ error: 'not_found' });
  if (m.deleted_at) return res.status(409).json({ error: 'deleted' });
  const lo = Math.min(m.from_id, m.to_id), hi = Math.max(m.from_id, m.to_id);
  const cur = db.get('SELECT message_id FROM chat_pins WHERE lo_id = ? AND hi_id = ?', lo, hi);
  const same = !!cur && cur.message_id === m.id;
  if (same) db.run('DELETE FROM chat_pins WHERE lo_id = ? AND hi_id = ?', lo, hi);
  else db.run(`INSERT INTO chat_pins (lo_id, hi_id, message_id, pinned_by, created_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(lo_id, hi_id) DO UPDATE SET message_id = excluded.message_id, pinned_by = excluded.pinned_by, created_at = excluded.created_at`,
    lo, hi, m.id, req.me.id, Date.now());
  const pinnedId = same ? null : m.id;
  const peerName = otherId => (db.get('SELECT username FROM users WHERE id = ?', otherId) || {}).username;
  for (const u of [m.from_id, m.to_id]) sendTo(u, { type: 'pin', with: peerName(u === m.from_id ? m.to_id : m.from_id), id: pinnedId });
  res.json({ pinned: pinnedId });
});

// One reaction per member per message. The same emoji again removes it; a different one replaces it.
app.post('/api/messages/:id/react', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const m = id ? db.get('SELECT id, from_id, to_id, deleted_at FROM messages WHERE id = ?', id) : null;
  if (!m || (m.from_id !== req.me.id && m.to_id !== req.me.id)) return res.status(404).json({ error: 'not_found' });
  if (m.deleted_at) return res.status(409).json({ error: 'deleted' });
  const emoji = req.body && req.body.emoji;
  if (!REACTIONS.includes(emoji)) return res.status(400).json({ error: 'bad_emoji' });
  db.tx(() => {
    const mine = db.get('SELECT emoji FROM reactions WHERE message_id = ? AND user_id = ?', m.id, req.me.id);
    if (mine && mine.emoji === emoji) db.run('DELETE FROM reactions WHERE message_id = ? AND user_id = ?', m.id, req.me.id);
    else db.run('INSERT OR REPLACE INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)', m.id, req.me.id, emoji, Date.now());
  });
  for (const u of [m.from_id, m.to_id]) sendTo(u, { type: 'reaction', id: m.id, reactions: reactionsFor([m.id], u).get(m.id) });
  res.json({ id: m.id, reactions: reactionsFor([m.id], req.me.id).get(m.id) });
});

// Disappearing messages for one chat: off, 24 hours or 7 days. Applies to messages sent from now on.
app.put('/api/chats/:username/timer', requireUser, (req, res) => {
  const other = db.get('SELECT id, username FROM users WHERE username = ? AND is_bot = 0', cleanUsername(req.params.username));
  if (!other || !isContact(req.me.id, other.id)) return res.status(404).json({ error: 'user_not_found' });
  const seconds = req.body && req.body.seconds;
  if (!TIMERS.has(seconds)) return res.status(400).json({ error: 'bad_timer' });
  const lo = Math.min(req.me.id, other.id), hi = Math.max(req.me.id, other.id);
  db.run('INSERT INTO chat_timers (lo_id, hi_id, seconds) VALUES (?, ?, ?) ON CONFLICT(lo_id, hi_id) DO UPDATE SET seconds = excluded.seconds', lo, hi, seconds);
  sendTo(req.me.id, { type: 'timer', with: other.username, seconds });
  sendTo(other.id, { type: 'timer', with: req.me.username, seconds });
  res.json({ seconds });
});

// Private account. Turning it off accepts every waiting request.
// تغيير اسم المستخدم نفسه (مش اسم العرض). بيتطلب الباسورد الحالي، والاسم لازم يكون فاضي ومش محجوز.
const usernameByUser = makeLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });
app.post('/api/me/username', requireUser, async (req, res) => {
  const key = 'un:' + req.me.id;
  if (usernameByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const next = cleanUsername(body.username);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password || password.length > 128) return res.status(403).json({ error: 'wrong_password' });
  usernameByUser.hit(key);
  const row = db.get('SELECT pass_hash FROM users WHERE id = ?', req.me.id);
  if (!row || !(await verifyPassword(password, row.pass_hash))) return res.status(403).json({ error: 'wrong_password' });
  if (!validUsername(next) || next === BOT_USER) return res.status(400).json({ error: 'bad_username' });
  if (next === String(req.me.username).toLowerCase()) return res.status(400).json({ error: 'same' });
  // Reserved names (system, admin, the bot and the owner's login name) are never handed out by a name change.
  if (RESERVED.has(next) || next === MUSIC_ADMIN_USERNAME) return res.status(409).json({ error: 'taken' });
  if (db.get('SELECT id FROM users WHERE username = ?', next)) return res.status(409).json({ error: 'taken' });
  try { db.run('UPDATE users SET username = ? WHERE id = ?', next, req.me.id); }
  catch (e) { return res.status(409).json({ error: 'taken' }); }
  usernameByUser.reset(key);
  res.json({ user: meView(req.me.id) });
});

app.put('/api/me/privacy', requireUser, (req, res) => {
  const priv = req.body && req.body.private;
  if (typeof priv !== 'boolean') return res.status(400).json({ error: 'bad_value' });
  db.tx(() => {
    db.run('UPDATE users SET is_private = ? WHERE id = ?', priv ? 1 : 0, req.me.id);
    if (!priv) {
      const waiting = db.all('SELECT requester_id FROM follow_requests WHERE target_id = ?', req.me.id);
      for (const r of waiting) db.run('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)', r.requester_id, req.me.id, Date.now());
      db.run('DELETE FROM follow_requests WHERE target_id = ?', req.me.id);
    }
  });
  res.json({ private: priv });
});
app.get('/api/follow-requests', requireUser, (req, res) => {
  const rows = db.all('SELECT u.username, u.name, u.avatar, r.created_at FROM follow_requests r JOIN users u ON u.id = r.requester_id WHERE r.target_id = ? ORDER BY r.created_at DESC LIMIT 200', req.me.id);
  res.json({ requests: rows.map(r => ({ ...userBrief(r), ts: r.created_at })) });
});
function waitingFrom(req) {
  const u = targetUser(req);
  if (!u) return null;
  return db.get('SELECT 1 AS x FROM follow_requests WHERE requester_id = ? AND target_id = ?', u.id, req.me.id) ? u : null;
}
app.post('/api/follow-requests/:username/approve', requireUser, (req, res) => {
  const u = waitingFrom(req);
  if (!u) return res.status(404).json({ error: 'not_found' });
  db.tx(() => {
    db.run('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', u.id, req.me.id);
    db.run('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)', u.id, req.me.id, Date.now());
  });
  res.json({ ok: true });
});
app.post('/api/follow-requests/:username/deny', requireUser, (req, res) => {
  const u = waitingFrom(req);
  if (!u) return res.status(404).json({ error: 'not_found' });
  db.run('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', u.id, req.me.id);
  res.json({ ok: true });
});

// Change password. The browser sends the private key re-wrapped with the new password; the server stores it and
// signs out every other device. The old password must match.
app.post('/api/password/change', requireUser, async (req, res) => {
  const key = 'pw:' + req.me.id;
  if (pwChangeByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const body = req.body || {};
  if (!validPassword(body.newPassword)) return res.status(400).json({ error: 'bad_password' });
  if (typeof body.oldPassword !== 'string' || !body.oldPassword) return res.status(400).json({ error: 'bad_password' });
  const row = db.get('SELECT pass_hash, pub_key FROM users WHERE id = ?', req.me.id);
  const wrapped = body.wrappedKey ? cleanKeyJson(body.wrappedKey) : '';
  if (row && row.pub_key && !wrapped) return res.status(400).json({ error: 'bad_keys' });
  pwChangeByUser.hit(key);
  if (!row || !(await verifyPassword(body.oldPassword, row.pass_hash))) return res.status(403).json({ error: 'wrong_password' });
  const hash = await hashPassword(body.newPassword);
  const tok = parseCookies(req.headers.cookie)[COOKIE];
  db.tx(() => {
    if (row.pub_key) db.run('UPDATE users SET pass_hash = ?, wrapped_key = ? WHERE id = ?', hash, wrapped, req.me.id);
    else db.run('UPDATE users SET pass_hash = ? WHERE id = ?', hash, req.me.id);
    db.run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', req.me.id, tok ? tokenHash(tok) : '');
    db.run('DELETE FROM trusted_devices WHERE user_id = ?', req.me.id); // تغيير الباسورد بيلغي ثقة الأجهزة القديمة
  });
  res.json({ ok: true });
});

app.get('/api/voice/:name', requireUser, (req, res) => {
  const name = req.params.name;
  if (!VOICE_RE.test(name)) return res.status(404).json({ error: 'not_found' });
  const ok = db.get('SELECT 1 AS x FROM messages WHERE file = ? AND (from_id = ? OR to_id = ?) LIMIT 1', name, req.me.id, req.me.id)
    // صور الألبوم: كل صورة ليها صف في message_photos، وصاحب الرسالة أو اللي اتبعتت له بس اللي يشوفها.
    || db.get('SELECT 1 AS x FROM message_photos mp JOIN messages m ON m.id = mp.message_id WHERE mp.name = ? AND m.deleted_at IS NULL AND (m.from_id = ? OR m.to_id = ?) LIMIT 1', name, req.me.id, req.me.id);
  // صور وفويس الجروبات: بيشوفها بس أعضاء الجروب الحاليين.
  // ولو الجروب «ماتظهرش للجداد»: الملف لازم يكون من بعد انضمام العضو أو بعد ما الأدمن بعت له السجل.
  const inGroup = ok ? null : db.get(`SELECT 1 AS x FROM group_messages gm JOIN group_members m ON m.group_id = gm.group_id JOIN chat_groups g ON g.id = gm.group_id
    WHERE gm.file = ? AND m.user_id = ? AND m.pending = 0
      AND (COALESCE(g.history_perm, 'all') <> 'none' OR gm.ts >= COALESCE(m.history_from, m.joined_at)) LIMIT 1`, name, req.me.id);
  const p = path.join(UPLOAD_ABS, name);
  if ((!ok && !inGroup) || !fs.existsSync(p)) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(p);
});

// Files removed from disk after a deletion (the database rows are already gone).
function removeFiles(files) {
  for (const f of files) {
    const p = f.endsWith('.bin') ? (VOICE_RE.test(f) ? path.join(UPLOAD_ABS, f) : null) : f.endsWith('.aud') ? storyAudioPath(f) : uploads.filePath(UPLOAD_ABS, f);
    if (p) fs.rm(p, { force: true }, () => {});
  }
}
function closeSockets(userId) {
  for (const ws of sockets.get(userId) || []) ws.close();
}
// Deletes an account and everything it owns, posts included, then its files and open sockets.
function removeAccountData(userId, opts) {
  // بناخد جروبات الحساب قبل المسح، وبعدها نمسح اللي فضل منها من غير أعضاء — وبس دي.
  let mine = [];
  try { mine = db.all('SELECT DISTINCT group_id FROM group_members WHERE user_id = ?', userId).map(r => r.group_id); } catch (_) {}
  const files = accounts.deleteAccount(db, userId, opts || {});
  removeFiles(files);
  closeSockets(userId);
  // A deleted account must not keep receiving pushes: drop its device subscriptions too.
  try { db.run('DELETE FROM push_subs WHERE user_id = ?', userId); } catch (e) { /* table not created yet */ }
  try { db.run('DELETE FROM device_tokens WHERE user_id = ?', userId); } catch (e) { /* table not created yet */ }
  try { require('./src/groups').pruneEmptyGroups(db, mine); } catch (e) { log('groups prune: ' + e.message); }
  return files.length;
}

// Account delete (owner). Live rule: needs the current password; any account with or without an email.
app.delete('/api/account', requireUser, async (req, res) => {
  const key = 'del:' + req.me.id;
  if (deleteByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const u = db.get('SELECT email, is_bot, pass_hash FROM users WHERE id = ?', req.me.id);
  if (!u || u.is_bot) return res.status(404).json({ error: 'not_found' });
  // Deleting the account needs the current password, so a stolen session alone cannot do it.
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password || password.length > 128) return res.status(403).json({ error: 'wrong_password' });
  deleteByUser.hit(key);
  if (!(await verifyPassword(password, u.pass_hash))) return res.status(403).json({ error: 'wrong_password' });
  deleteByUser.reset(key);
  removeAccountData(req.me.id); // cascades: sessions, contacts, messages, posts, likes, comments, stories
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.post('/api/posts/:id/comments', requireUser, (req, res) => {
  const id = validId(req.params.id);
  if (!id || !postExists(id) || !canViewPost(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
  const key = 'comment:' + req.me.id;
  if (commentByUser.blocked(key)) return res.status(429).json({ error: 'too_many' });
  const body = cleanBody(req.body && req.body.body, 300);
  if (!body) return res.status(400).json({ error: 'bad_text' });
  commentByUser.hit(key);
  const now = Date.now();
  const info = db.run('INSERT INTO post_comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', id, req.me.id, body, now);
  const postOwner = db.get('SELECT user_id FROM posts WHERE id = ?', id);
  if (postOwner) notify(postOwner.user_id, req.me.id, 'comment', id);
  exploreSignal(req.me.id, 'comment', 'post', id);
  const me = db.get('SELECT username, name, avatar FROM users WHERE id = ?', req.me.id);
  res.status(201).json({ comment: { id: Number(info.lastInsertRowid), body, ts: now, author: userBrief(me), mine: true } });
});

// ---------- follow, block, report, notifications, delete own content ----------
function isFollowing(followerId, followeeId) {
  return !!db.get('SELECT 1 AS x FROM follows WHERE follower_id = ? AND followee_id = ?', followerId, followeeId);
}
function targetUser(req) {
  return db.get('SELECT id, username, is_bot, is_private FROM users WHERE username = ?', cleanUsername(req.params.username));
}

app.post('/api/follow/:username', requireUser, (req, res) => {
  // متابعة/إلغاء متابعة بسرعة = سبام؛ ٦٠ حركة في الساعة كفاية لأي استخدام حقيقي.
  const folKey = 'fol:' + req.me.id;
  if (followByUser.blocked(folKey)) return res.status(429).json({ error: 'too_many' });
  followByUser.hit(folKey);
  const u = targetUser(req);
  if (!u || u.is_bot) return res.status(404).json({ error: 'user_not_found' });
  if (u.id === req.me.id) return res.status(400).json({ error: 'bad_target' });
  if (isBlockedEither(req.me.id, u.id)) return res.status(403).json({ error: 'blocked' });
  // Following a public account never needs approval. Following a private account is a request, except when the
  // follower owns a public account: that follow goes through at once.
  const meRow = db.get('SELECT is_private FROM users WHERE id = ?', req.me.id);
  const followerIsPublic = !!meRow && !meRow.is_private;
  let state = 'none'; // followed | requested | none
  db.tx(() => {
    if (isFollowing(req.me.id, u.id)) { db.run('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?', req.me.id, u.id); return; }
    const pending = db.get('SELECT 1 AS x FROM follow_requests WHERE requester_id = ? AND target_id = ?', req.me.id, u.id);
    if (pending) { db.run('DELETE FROM follow_requests WHERE requester_id = ? AND target_id = ?', req.me.id, u.id); return; }
    if (u.is_private && !followerIsPublic) { db.run('INSERT INTO follow_requests (requester_id, target_id, created_at) VALUES (?, ?, ?)', req.me.id, u.id, Date.now()); state = 'requested'; }
    else { db.run('INSERT INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)', req.me.id, u.id, Date.now()); state = 'followed'; }
  });
  if (state === 'followed') notify(u.id, req.me.id, 'follow', null);
  if (state === 'followed') exploreSignal(req.me.id, 'follow', 'user', u.id);
  if (state === 'requested') notify(u.id, req.me.id, 'follow_request', null);
  const followers = db.get('SELECT COUNT(*) AS n FROM follows WHERE followee_id = ?', u.id).n;
  res.json({ followed: state === 'followed', requested: state === 'requested', followers });
});

app.post('/api/block/:username', requireUser, (req, res) => {
  const u = targetUser(req);
  if (!u || u.is_bot) return res.status(404).json({ error: 'user_not_found' });
  if (u.id === req.me.id) return res.status(400).json({ error: 'bad_target' });
  let blocked = false;
  db.tx(() => {
    const had = db.get('SELECT 1 AS x FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.me.id, u.id);
    if (had) db.run('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.me.id, u.id);
    else {
      db.run('INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)', req.me.id, u.id, Date.now());
      db.run('DELETE FROM follows WHERE (follower_id = ? AND followee_id = ?) OR (follower_id = ? AND followee_id = ?)', req.me.id, u.id, u.id, req.me.id);
    db.run('DELETE FROM follow_requests WHERE (requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?)', req.me.id, u.id, u.id, req.me.id);
      blocked = true;
    }
  });
  res.json({ blocked });
});

app.post('/api/report/:username', requireUser, (req, res) => {
  const userKey = 'u:' + req.me.id, ipKey = 'ip:' + clientIp(req);
  const waitSec = Math.max(reportByUser.retryAfterSec(userKey), reportByIp.retryAfterSec(ipKey));
  if (reportByUser.blocked(userKey) || reportByIp.blocked(ipKey)) {
    res.setHeader('Retry-After', String(waitSec));
    return res.status(429).json({ error: 'too_many', retry_after: waitSec });
  }
  const u = targetUser(req);
  if (!u || u.is_bot) return res.status(404).json({ error: 'user_not_found' });
  if (u.id === req.me.id) return res.status(400).json({ error: 'bad_target' });
  const reason = cleanBody(req.body && req.body.reason, 300);
  if (!reason) return res.status(400).json({ error: 'bad_text' });
  db.run('INSERT INTO reports (reporter_id, target_id, reason, created_at) VALUES (?, ?, ?, ?)', req.me.id, u.id, reason, Date.now());
  reportByUser.hit(userKey); reportByIp.hit(ipKey);
  res.status(201).json({ ok: true });
});

// بلاغ على منشور أو تعليق: نفس حدود بلاغ الحساب، ولازم المبلّغ يكون شايف المنشور أصلاً
// (منشور خاص أو محظور بيرجع 404 زي ما هو مش موجود). صاحب المحتوى مايقدرش يبلّغ على نفسه.
const REPORT_REASONS = new Set(['spam', 'abuse', 'harass', 'fake', 'nudity', 'other']);
function reportContent(req, res, ownerId, postId, commentId) {
  const userKey = 'u:' + req.me.id, ipKey = 'ip:' + clientIp(req);
  if (reportByUser.blocked(userKey) || reportByIp.blocked(ipKey)) {
    const waitSec = Math.max(reportByUser.retryAfterSec(userKey), reportByIp.retryAfterSec(ipKey));
    res.setHeader('Retry-After', String(waitSec));
    return res.status(429).json({ error: 'too_many', retry_after: waitSec });
  }
  if (ownerId === req.me.id) return res.status(400).json({ error: 'bad_target' });
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const code = REPORT_REASONS.has(b.code) ? b.code : '';
  const note = cleanBody(b.reason, 300) || '';
  if (!code && !note) return res.status(400).json({ error: 'bad_text' });
  const reason = (code ? code : 'other') + (note ? ': ' + note : '');
  const dupe = db.get('SELECT id FROM reports WHERE reporter_id = ? AND post_id IS ? AND comment_id IS ? AND handled = 0', req.me.id, postId, commentId);
  reportByUser.hit(userKey); reportByIp.hit(ipKey);
  if (dupe) return res.status(200).json({ ok: true, already: true });
  db.run('INSERT INTO reports (reporter_id, target_id, reason, created_at, post_id, comment_id) VALUES (?, ?, ?, ?, ?, ?)', req.me.id, ownerId, reason, Date.now(), postId, commentId);
  res.status(201).json({ ok: true });
}
app.post('/api/posts/:id/report', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const p = id ? db.get('SELECT id, user_id FROM posts WHERE id = ?', id) : null;
  if (!p || !canViewPost(id, req.me.id)) return res.status(404).json({ error: 'not_found' });
  return reportContent(req, res, p.user_id, p.id, null);
});
app.post('/api/comments/:id/report', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const c = id ? db.get('SELECT id, user_id, post_id FROM post_comments WHERE id = ?', id) : null;
  if (!c || !canViewPost(c.post_id, req.me.id)) return res.status(404).json({ error: 'not_found' });
  return reportContent(req, res, c.user_id, c.post_id, c.id);
});

// ---------- moderation dashboard (site owner only) ----------
function siteAdmin(req) { return req.me && req.me.username === MUSIC_ADMIN_USERNAME; }
app.get('/api/admin/reports', requireUser, (req, res) => {
  if (!siteAdmin(req)) return res.status(403).json({ error: 'admin_only' });
  const rows = db.all('SELECT r.id, r.reason, r.created_at, r.handled, r.post_id, r.comment_id, ru.username AS reporter, tu.username AS target, ' +
    'substr(p.body, 1, 140) AS post_text, substr(c.body, 1, 140) AS comment_text ' +
    'FROM reports r JOIN users ru ON ru.id = r.reporter_id JOIN users tu ON tu.id = r.target_id ' +
    'LEFT JOIN posts p ON p.id = r.post_id LEFT JOIN post_comments c ON c.id = r.comment_id ' +
    'ORDER BY r.handled ASC, r.id DESC LIMIT 200');
  res.json({ reports: rows.map(r => ({
    id: String(r.id), reporter: r.reporter, target: r.target, reason: r.reason, handled: !!r.handled, created_at: r.created_at,
    kind: r.comment_id ? 'comment' : (r.post_id ? 'post' : 'user'),
    postId: r.post_id ? String(r.post_id) : null, commentId: r.comment_id ? String(r.comment_id) : null,
    snippet: r.comment_id ? (r.comment_text || '') : (r.post_id ? (r.post_text || '') : ''),
    gone: !!((r.post_id && r.post_text == null && !r.comment_id && !db.get('SELECT 1 FROM posts WHERE id = ?', r.post_id)) || (r.comment_id && r.comment_text == null)),
  })) });
});
app.post('/api/admin/reports/:id/handle', requireUser, (req, res) => {
  if (!siteAdmin(req)) return res.status(403).json({ error: 'admin_only' });
  const id = validId(req.params.id);
  const row = id ? db.get('SELECT id FROM reports WHERE id = ?', id) : null;
  if (!row) return res.status(404).json({ error: 'not_found' });
  db.run('UPDATE reports SET handled = 1 WHERE id = ?', id);
  res.json({ ok: true });
});

require('./src/routes/notifications').mount(app, { db, requireUser, userBrief });

// مزرعة «بستان»: المسارات محتاجة requireUser عشان بوابة الإيميل والتحية تشتغل عليها
const bustanGame = bustan.mount(app, { db, requireUser, log });
const airlinesGame = airlines.mount(app, { db, requireUser, log });
const crewGame = crew.mount(app, { db, requireUser, log });
const deliveryGame = delivery.mount(app, { db, requireUser, log });
million.mount(app, { db, requireUser });
const gamesWalletApi = gamesWallet.mount(app, { db, requireUser, log });
const shopApi = shop.mount(app, { db, requireUser });
const globalBoardApi = globalBoard.mount(app, { db, requireUser });
const casualGamesApi = casualGames.mount(app, { db, requireUser, log });

app.delete('/api/posts/:id', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const p = id ? db.get('SELECT user_id, file FROM posts WHERE id = ?', id) : null;
  if (!p) return res.status(404).json({ error: 'not_found' });
  if (p.user_id !== req.me.id) return res.status(403).json({ error: 'not_yours' });
  db.run('DELETE FROM posts WHERE id = ?', id); // cascades likes and comments
  const filePath = p.file ? uploads.filePath(UPLOAD_ABS, p.file) : null;
  if (filePath) {
    let bytes = 0;
    try { bytes = fs.statSync(filePath).size; } catch (_) { /* already gone */ }
    fs.rm(filePath, { force: true }, () => {});
    if (bytes) storage.refund(req.me.id, bytes);
  }
  res.json({ ok: true });
});

app.delete('/api/comments/:id', requireUser, (req, res) => {
  const id = validId(req.params.id);
  const c = id ? db.get('SELECT user_id FROM post_comments WHERE id = ?', id) : null;
  if (!c) return res.status(404).json({ error: 'not_found' });
  if (c.user_id !== req.me.id) return res.status(403).json({ error: 'not_yours' });
  db.run('DELETE FROM post_comments WHERE id = ?', id);
  res.json({ ok: true });
});

// Encrypted groups (routes under /api/groups).
const groupsMod = require('./src/groups');
groupsMod.mount(app, { db, requireUser, sendTo, isContact, isBlockedEither, removeBlob, fileInUse, makeLimiter,
  // رسالة جروب لعضو مش متصل: FCM. push بيتعمل بعد كده في الملف، فالنداء بيحصل وقت الطلب.
  notifyGroup: (groupId, info) => { try { push.afterGroupMessage(groupId, info); } catch (e) { /* push never blocks a message */ } } });
// مكالمات الجروب الصوتية (لحد ٦): السيرفر بيوصّل رسايل الاتفاق بس.
const gcalls = require('./src/gcalls').mount({ db, sockets });

// سيرفرات ICE للمكالمات: STUN مجاني دايماً، و TURN لو اتظبط في المتغيرات (مفيش أي مفتاح في الكود).
// TURN_URLS = روابط مفصولة بفاصلة. TURN_SECRET = سر coturn (بيدي باسورد مؤقت ٦ ساعات)،
// أو TURN_USER و TURN_PASS لحساب ثابت (زي الباقة المجانية في Metered).
require('./src/routes/calls').mount(app, { requireUser });
// مفيش مسح تلقائي للجروبات الفاضية وقت التشغيل: بنمسح بس جروبات الحساب اللي اتمسح (تحت).

// Static client. Unknown API paths get JSON, not the page.
// ---------- explore (استكشاف) ----------
// Discovery reads the same tables the rest of Wasla uses: no second user system, no copy of the posts.
// Ranking weights can be tuned from the environment without a code change.
const EXPLORE_WEIGHTS = {
  interest: Number(process.env.EXPLORE_W_INTEREST || 0.45),
  recency: Number(process.env.EXPLORE_W_RECENCY || 0.3),
  engagement: Number(process.env.EXPLORE_W_ENGAGE || 0.25),
};
const AR_STOP = new Set(('من في على عن الى إلى ان أن ال هذا هذه ذلك تلك التي الذي كان كانت مع او أو لا ما هو هي هم كل بعد قبل بين حتى لكن يا انت أنت انا أنا احنا إحنا كده كدا دي ده دا مش عشان بس ثم قد لقد لو كيف وين فين ايه إيه ليه ازاي إزاي زي برضو كمان جدا اوي أوي علي عليه عليها فيه فيها عند عندي بقي بقى الله يارب يعني تاني تاني كمان لحد دلوقتي').split(/\s+/).filter(Boolean));
const EN_STOP = new Set('the and for you are not with this that from have was will can all but out get just your what when who how why now too very our their they them its his her she him one two new old http https www com test'.split(/\s+/));

function exploreTopics(text) {
  const raw = String(text || '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ة/g, 'ه');
  const out = [], seen = new Set();
  for (const w of raw.toLowerCase().split(/[^a-z0-9\u0600-\u06FF]+/)) {
    if (w.length < 3 || w.length > 24) continue;
    if (/^\d+$/.test(w)) continue;
    if (AR_STOP.has(w) || EN_STOP.has(w)) continue;
    if (seen.has(w)) continue;
    seen.add(w); out.push(w);
    if (out.length >= 14) break;
  }
  return out;
}

function exploreSignal(userId, kind, refKind, ref) {
  if (!userId || !kind || !refKind) return;
  db.run('INSERT INTO explore_signals (user_id, kind, ref_kind, ref, created_at) VALUES (?, ?, ?, ?, ?)', userId, kind, refKind, String(ref), Date.now());
}

// The interest profile is built from what the member actually did, never from what was merely shown.
const exploreProfiles = new Map();
function exploreProfile(userId) {
  const now = Date.now();
  const hit = exploreProfiles.get(userId);
  if (hit && now - hit.at < 60000) return hit.profile;
  const w = new Map();
  const bump = (text, k) => { for (const t of exploreTopics(text)) w.set(t, (w.get(t) || 0) + k); };
  for (const r of db.all('SELECT p.body FROM post_likes l JOIN posts p ON p.id = l.post_id WHERE l.user_id = ? ORDER BY l.created_at DESC LIMIT 80', userId)) bump(r.body, 2);
  for (const r of db.all('SELECT p.body FROM post_comments c JOIN posts p ON p.id = c.post_id WHERE c.user_id = ? ORDER BY c.created_at DESC LIMIT 80', userId)) bump(r.body, 3);
  for (const r of db.all('SELECT p.body FROM posts p JOIN follows f ON f.followee_id = p.user_id WHERE f.follower_id = ? ORDER BY p.id DESC LIMIT 100', userId)) bump(r.body, 1);
  for (const r of db.all('SELECT g.name AS name, g.description AS description FROM group_members m JOIN chat_groups g ON g.id = m.group_id WHERE m.user_id = ? AND m.pending = 0 LIMIT 30', userId)) bump(String(r.name) + ' ' + String(r.description || ''), 2);
  for (const r of db.all("SELECT ref FROM explore_signals WHERE user_id = ? AND ref_kind = 'query' ORDER BY created_at DESC LIMIT 30", userId)) bump(r.ref, 2);
  let max = 0;
  for (const v of w.values()) if (v > max) max = v;
  const prof = new Map();
  if (max > 0) for (const [k, v] of w) prof.set(k, v / max);
  exploreProfiles.set(userId, { at: now, profile: prof });
  return prof;
}

function exploreHidden(userId) {
  const posts = new Set(), users = new Set(), topics = new Set();
  for (const r of db.all('SELECT kind, ref FROM explore_hidden WHERE user_id = ?', userId)) {
    if (r.kind === 'post') posts.add(Number(r.ref));
    else if (r.kind === 'user') users.add(Number(r.ref));
    else if (r.kind === 'topic') topics.add(String(r.ref));
  }
  return { posts, users, topics };
}

function exploreMatch(text, prof, hiddenTopics) {
  if (!prof || !prof.size) return 0;
  const ts = exploreTopics(text).filter(t => !hiddenTopics.has(t));
  if (!ts.length) return 0;
  let s = 0;
  for (const t of ts) s += prof.get(t) || 0;
  return Math.min(1, s / Math.max(1, Math.sqrt(ts.length)));
}

function exploreScore(row, prof, hidden, now) {
  const ageH = Math.max(0, (now - row.created_at) / 3600000);
  const recency = 1 / (1 + ageH / 36);
  const engagement = Math.min(1, Math.log10(1 + (row.likes + row.comments * 2)) / 2);
  const interest = exploreMatch(row.body, prof, hidden.topics);
  return EXPLORE_WEIGHTS.interest * interest + EXPLORE_WEIGHTS.recency * recency + EXPLORE_WEIGHTS.engagement * engagement;
}

// Candidate posts the member is allowed to see: public accounts, or private ones they follow, minus blocks and hides.
function exploreCandidates(meId, limit) {
  const hidden = exploreHidden(meId);
  const rows = db.all(`${FEED_SQL}
    WHERE u.is_bot = 0 AND u.username <> 'deleted-account' AND (p.kind <> 'video' OR p.video_host = 'tiktok') AND p.video_url IS NULL AND COALESCE(p.surface, 'feed') <> 'reels'
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
      AND (u.is_private = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = u.id))
      -- صاحب البوست بيشوف ريل تيك توك اللي نشره في الاستكشاف، عشان يتأكد بنفسه إنه اتنشر.
      AND (u.id != ? OR p.video_host = 'tiktok')
    ORDER BY p.id DESC LIMIT ?`, meId, meId, meId, meId, meId, limit);
  return rows.filter(r => !hidden.posts.has(r.id) && !hidden.users.has(r.user_id));
}

const exploreRate = makeLimiter({ limit: 90, windowMs: 60 * 1000 });

app.get('/api/explore/feed', requireUser, (req, res) => {
  if (exploreRate.blocked('x:' + req.me.id)) return res.status(429).json({ error: 'too_many' });
  exploreRate.hit('x:' + req.me.id);
  const filter = ['all', 'new', 'top', 'images', 'links'].includes(String(req.query.filter)) ? String(req.query.filter) : 'all';
  const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 8));
  const offset = Math.max(0, Math.min(400, Number(req.query.offset) || 0));
  const now = Date.now();
  let rows = exploreCandidates(req.me.id, 240);
  if (filter === 'images') rows = rows.filter(r => r.kind === 'photo' || r.file);
  if (filter === 'links') rows = rows.filter(r => /https?:\/\//i.test(r.body || ''));
  const hidden = exploreHidden(req.me.id);
  const prof = exploreProfile(req.me.id);
  const seenAuthor = new Map();
  if (filter === 'new') rows.sort((a, b) => b.id - a.id);
  else if (filter === 'top') rows.sort((a, b) => (b.likes + b.comments * 2) - (a.likes + a.comments * 2) || b.id - a.id);
  else {
    for (const r of rows) r._s = exploreScore(r, prof, hidden, now);
    // A little diversity: the second post from the same author is pushed down so the feed is not one account.
    rows.sort((a, b) => b._s - a._s || b.id - a.id);
    rows = rows.filter(r => { const n = (seenAuthor.get(r.user_id) || 0) + 1; seenAuthor.set(r.user_id, n); return n <= 3; });
  }
  const page = rows.slice(offset, offset + limit);
  res.json({ posts: page.map(r => viewPost(r, req.me.id)), filter, next: rows.length > offset + limit ? offset + limit : null, total: rows.length });
});

app.get('/api/explore/search', requireUser, (req, res) => {
  if (exploreRate.blocked('s:' + req.me.id)) return res.status(429).json({ error: 'too_many' });
  exploreRate.hit('s:' + req.me.id);
  const tab = ['all', 'people', 'posts', 'groups'].includes(String(req.query.tab)) ? String(req.query.tab) : 'all';
  const raw = String(req.query.q || '').trim().slice(0, 60).replace(/\s+/g, ' ');
  if (raw.length < 1) return res.json({ q: raw, tab, people: [], posts: [], groups: [], counts: { people: 0, posts: 0, groups: 0 } });
  const hidden = exploreHidden(req.me.id);
  const isHandle = raw.startsWith('@');
  const q = isHandle ? raw.slice(1) : raw;
  const esc = q.replace(/[\\%_]/g, c => '\\' + c);
  const like = '%' + esc + '%';
  const prefix = esc + '%';
  const wantPeople = tab === 'all' || tab === 'people';
  const wantPosts = tab === 'all' || tab === 'posts';
  const wantGroups = tab === 'all' || tab === 'groups';

  const people = (wantPeople && q.length >= 2) ? db.all(
    `SELECT u.id, u.username, u.name, u.avatar, u.is_private,
       (SELECT COUNT(*) FROM follows f WHERE f.followee_id = u.id) AS followers,
       (SELECT COUNT(*) FROM follows f2 WHERE f2.follower_id = ? AND f2.followee_id = u.id) AS followed
     FROM users u
     WHERE u.is_bot = 0 AND u.username <> 'deleted-account'
       AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
       AND (u.username LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\')
     ORDER BY (u.username LIKE ? ESCAPE '\\') DESC, (u.username = ? COLLATE NOCASE) DESC, followers DESC
     LIMIT 20`, req.me.id, req.me.id, req.me.id, like, like, prefix, q
  ).filter(r => !hidden.users.has(r.id)) : [];

  let posts = [];
  if (wantPosts) {
    posts = db.all(`${FEED_SQL}
      WHERE u.is_bot = 0 AND p.body LIKE ? ESCAPE '\\'
        AND p.kind <> 'video' AND p.video_url IS NULL
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        AND (u.is_private = 0 OR u.id = ? OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = u.id))
      ORDER BY p.id DESC LIMIT 30`, req.me.id, like, req.me.id, req.me.id, req.me.id, req.me.id)
      .filter(r => !hidden.posts.has(r.id) && !hidden.users.has(r.user_id));
  }

  const groups = wantGroups ? db.all(
    `SELECT g.id, g.name, g.username, g.description, g.created_at,
       (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id AND m.pending = 0) AS members,
       (SELECT COUNT(*) FROM group_members m2 WHERE m2.group_id = g.id AND m2.user_id = ? AND m2.pending = 0) AS joined,
       (SELECT COUNT(*) FROM group_members m3 WHERE m3.group_id = g.id AND m3.user_id = ? AND m3.pending = 1) AS pending
     FROM chat_groups g
     WHERE g.is_public = 1 AND (g.name LIKE ? ESCAPE '\\' OR g.username LIKE ? ESCAPE '\\' OR g.description LIKE ? ESCAPE '\\')
     ORDER BY members DESC LIMIT 20`, req.me.id, req.me.id, like, like, like
  ) : [];

  if (q.length >= 2) {
    const last = db.get('SELECT q FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT 1', req.me.id);
    if (!last || last.q !== q) {
      db.run('INSERT INTO search_history (user_id, q, created_at) VALUES (?, ?, ?)', req.me.id, q, Date.now());
      db.run('DELETE FROM search_history WHERE user_id = ? AND id NOT IN (SELECT id FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT 20)', req.me.id, req.me.id);
    }
    exploreSignal(req.me.id, 'search', 'query', q);
  }
  res.json({
    q: raw, tab,
    people: people.map(r => ({ username: r.username, name: r.name, avatar: photoUrl(r.avatar), followers: r.followers, following: !!r.followed, private: !!r.is_private })),
    posts: posts.map(r => viewPost(r, req.me.id)),
    groups: groups.map(exploreGroupView),
    counts: { people: people.length, posts: posts.length, groups: groups.length },
  });
});

function exploreGroupView(g) {
  return { id: g.id, name: g.name, username: g.username || null, description: g.description || '', members: g.members, joined: !!g.joined, pending: !!g.pending, created: g.created_at };
}

// أشخاص مقترحين: اتشال بقرار المالك (ديسمبر 2026) — مفيش أي حساب بيوصل لحساب تاني
// غير لما المستخدم يبحث عنه بنفسه في «استكشف». السكة فاضلة وبترجّع قايمة فاضية عشان
// أي نسخة قديمة من التطبيق على موبايل حد متكسرش، ومفيش أي استعلام على جدول المستخدمين هنا.
app.get('/api/explore/people', requireUser, (req, res) => {
  res.json({ people: [], disabled: 'people_suggestions_off' });
});

app.get('/api/explore/groups', requireUser, (req, res) => {
  const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 8));
  const sort = ['new', 'active', 'members'].includes(String(req.query.sort)) ? String(req.query.sort) : 'smart';
  const prof = exploreProfile(req.me.id);
  const hidden = exploreHidden(req.me.id);
  const rows = db.all(
    `SELECT g.id, g.name, g.username, g.description, g.created_at,
       (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id AND m.pending = 0) AS members,
       (SELECT COUNT(*) FROM group_members m2 WHERE m2.group_id = g.id AND m2.user_id = ? AND m2.pending = 0) AS joined,
       (SELECT COUNT(*) FROM group_members m3 WHERE m3.group_id = g.id AND m3.user_id = ? AND m3.pending = 1) AS pending,
       (SELECT COUNT(*) FROM group_messages gm WHERE gm.group_id = g.id AND gm.ts > ?) AS recent
     FROM chat_groups g
     WHERE g.is_public = 1
       AND NOT EXISTS (SELECT 1 FROM group_members m4 WHERE m4.group_id = g.id AND m4.user_id = ?)
     ORDER BY g.id DESC LIMIT 200`, req.me.id, req.me.id, Date.now() - 7 * 24 * 3600 * 1000, req.me.id
  );
  const now = Date.now();
  let list;
  if (sort === 'new') list = rows.sort((a, b) => b.created_at - a.created_at);
  else if (sort === 'members') list = rows.sort((a, b) => b.members - a.members);
  else if (sort === 'active') list = rows.sort((a, b) => b.recent - a.recent || b.members - a.members);
  else {
    list = rows.map(g => {
      const interest = exploreMatch(String(g.name) + ' ' + String(g.description || ''), prof, hidden.topics);
      const size = Math.min(1, Math.log10(1 + g.members) / 1.5);
      const active = Math.min(1, g.recent / 20);
      const fresh = Math.max(0, 1 - (now - g.created_at) / (1000 * 60 * 60 * 24 * 90));
      return { g, s: 0.4 * interest + 0.25 * active + 0.2 * size + 0.15 * fresh };
    }).sort((a, b) => b.s - a.s).map(x => x.g);
  }
  res.json({ groups: list.slice(0, limit).map(exploreGroupView) });
});

app.get('/api/explore/history', requireUser, (req, res) => {
  const rows = db.all('SELECT q FROM search_history WHERE user_id = ? ORDER BY id DESC LIMIT 10', req.me.id);
  res.json({ history: rows.map(r => r.q) });
});

app.delete('/api/explore/history', requireUser, (req, res) => {
  db.run('DELETE FROM search_history WHERE user_id = ?', req.me.id);
  res.json({ ok: true });
});

app.get('/api/explore/prefs', requireUser, (req, res) => {
  const row = db.get('SELECT smart FROM explore_prefs WHERE user_id = ?', req.me.id);
  res.json({ smart: row ? !!row.smart : true, weights: EXPLORE_WEIGHTS });
});

app.post('/api/explore/prefs', requireUser, (req, res) => {
  const smart = req.body && req.body.smart === false ? 0 : 1;
  db.run('INSERT INTO explore_prefs (user_id, smart, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET smart = excluded.smart, updated_at = excluded.updated_at', req.me.id, smart, Date.now());
  exploreProfiles.delete(req.me.id);
  res.json({ smart: !!smart });
});

app.post('/api/explore/hide', requireUser, (req, res) => {
  const kind = ['post', 'user', 'topic'].includes(String(req.body && req.body.kind)) ? String(req.body.kind) : '';
  const ref = String((req.body && req.body.ref) || '').slice(0, 60);
  if (!kind || !ref) return res.status(400).json({ error: 'bad_ref' });
  if (kind === 'user' && Number(ref) === req.me.id) return res.status(400).json({ error: 'bad_ref' });
  db.run('INSERT OR REPLACE INTO explore_hidden (user_id, kind, ref, created_at) VALUES (?, ?, ?, ?)', req.me.id, kind, ref, Date.now());
  exploreProfiles.delete(req.me.id);
  res.json({ ok: true });
});

app.delete('/api/explore/hide', requireUser, (req, res) => {
  const kind = String(req.query.kind || '');
  const ref = String(req.query.ref || '');
  if (!kind || !ref) return res.status(400).json({ error: 'bad_ref' });
  db.run('DELETE FROM explore_hidden WHERE user_id = ? AND kind = ? AND ref = ?', req.me.id, kind, ref);
  res.json({ ok: true });
});

app.get('/api/explore/hidden', requireUser, (req, res) => {
  const rows = db.all('SELECT kind, ref FROM explore_hidden WHERE user_id = ? ORDER BY created_at DESC LIMIT 100', req.me.id);
  res.json({ hidden: rows.map(r => ({ kind: r.kind, ref: r.ref })) });
});

// الجروبات السرية: لازم تتركب قبل رد 404 بتاع /api.
try { require('./src/secret').mount(app, { db, requireUser }); } catch (e) { log('secret groups: ' + e.message); }
// Web Push (browser path): subscriptions per device, sender name only.
// Mounted before the /api 404 below, or every push route answers not_found.
const push = require('./src/push').mount(app, { db, requireUser, sockets, log, sessionHashOf: (req) => { const t = parseCookies(req.headers.cookie)[COOKIE]; return t ? tokenHash(t) : null; } });

// رفض/إلغاء المكالمة من تطبيق أندرويد (من غير ما الصفحة تكون مفتوحة):
// POST /api/call/decline { callId, action } بالكوكي بتاعة الجلسة
app.post('/api/call/decline', requireUser, (req, res) => {
  const id = String((req.body && req.body.callId) || '').slice(0, 40);
  const action = String((req.body && req.body.action) || 'decline');
  const call = vcCalls.get(id);
  if (!call) return res.status(404).json({ error: 'no_call' });
  const isCaller = call.caller.id === req.me.id;
  const isCallee = call.callee.id === req.me.id;
  if (!isCaller && !isCallee) return res.status(404).json({ error: 'no_call' });
  if (action === 'accept') return res.status(400).json({ error: 'use_ws' });
  if (call.state === 'active') {
    try { vcLeaveRoom(call.caller.ws, 'declined', true); } catch (e) { /* ignore */ }
    try { vcLeaveRoom(call.callee.ws, 'declined', true); } catch (e) { /* ignore */ }
  }
  vcCallDrop(call);
  vcCallPushCancel(call, isCallee ? 'declined' : 'cancelled', true);
  if (isCallee) vcSay(call.caller, { type: 'call_declined', callId: call.id, by: call.callee.name });
  else vcSay(call.callee, { type: 'call_cancelled', callId: call.id, by: call.caller.name });
  return res.json({ ok: true, action: isCallee ? 'decline' : 'cancel', callId: call.id });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));
// تطبيق أندرويد (APK): تحميل مباشر من غير تسجيل دخول.
// APK_PATH / APK_META_PATH فوق، عند إعدادات التطبيق الموقّعة.
app.get('/app/wasla.apk', (req, res) => {
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="wasla.apk"');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(APK_PATH, (err) => {
    if (err && !res.headersSent) notFound(res);
  });
});

// نسخة أندرويد الأصلية (dev): لينك تحميل منفصل، مابيلمسش wasla.apk ولا version.json
const APK_DEV_PATH = path.join(__dirname, 'apk', 'wasla-native-dev.apk');
app.get('/app/wasla-native-dev.apk', (req, res) => {
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="wasla-native-dev.apk"');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(APK_DEV_PATH, (err) => {
    if (err && !res.headersSent) notFound(res);
  });
});

// مانيفست التحديث: تطبيق الأندرويد بيقرأ منه آخر نسخة (رقم الكود والاسم ولينك التحميل).
// ملف apk/version.json هو المصدر الوحيد، وبيتحدّث مع كل نسخة جديدة.
// (APK_META_PATH معرّف فوق مع مسارات التطبيق)
app.get('/app/version.json', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  fs.readFile(APK_META_PATH, 'utf8', (err, txt) => {
    if (err) return res.status(404).json({ error: 'not_found' });
    let meta;
    try { meta = JSON.parse(txt); } catch (e) { return res.status(500).json({ error: 'bad_manifest' }); }
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (!meta.apkUrl && host) meta.apkUrl = proto + '://' + host + '/app/wasla.apk';
    res.send(JSON.stringify(meta));
  });
});
// صفحة تحميل التطبيق (صفحة مستقلة بلينك ثابت) + لينك مباشر للريلز.
const PUBLIC_DIR = path.join(__dirname, 'public');
const entryHtml = require('./src/page-shell').pageShell(PUBLIC_DIR);
const entryBr = zlib.brotliCompressSync(Buffer.from(entryHtml, 'utf8'), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });
const gateHtml = fs.readFileSync(path.join(__dirname, 'public', 'gate.html'));
const gateBr = zlib.brotliCompressSync(gateHtml, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });
// البوابة: أي حساب لسه مسموعش التحية بيتقدّم له تصميم البوابة بدل التطبيق — من أي لينك، وبعد أي ريفريش.
function sendGate(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.type('html');
  if (/\bbr\b/.test(String(req.headers['accept-encoding'] || ''))) {
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Encoding', 'br');
    return res.send(gateBr);
  }
  res.send(gateHtml);
}
function pendingGreeting(req) {
  const me = currentUser(req);
  if (!me) return false;
  try { return !!db.get('SELECT id FROM greetings WHERE user_id = ? AND played_at IS NULL LIMIT 1', me.id); } catch (e) { return false; }
}
app.get(['/', '/index.html'], (req, res) => {
  if (pendingGreeting(req)) return sendGate(req, res);
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  res.type('html');
  if (/\bbr\b/.test(String(req.headers['accept-encoding'] || ''))) {
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Encoding', 'br');
    return res.send(entryBr);
  }
  res.send(entryHtml);
});
app.get('/app', (req, res) => { if (pendingGreeting(req)) return sendGate(req, res); res.sendFile(path.join(PUBLIC_DIR, 'app.html')); });
app.get('/download', (req, res) => { if (pendingGreeting(req)) return sendGate(req, res); res.sendFile(path.join(PUBLIC_DIR, 'app.html')); });
app.get('/reels', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'reels.html')));
// أوم تي في: صفحة جوّه وصلة بتعمل embed للموقع، ومعاها زرار يفتحه في تاب جديد.
app.get('/vc', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'vc.html')));
// صفحة النشر الوحيدة: منشور أو ريل أو قصة، وكل مسارات النشر بتروح عليها.
// النشر مابقاش صفحة مستقلة: أي لينك دايركت على /publish بيفتح التطبيق وأوفرلاي النشر جواه.
// الـ iframe بتاع الأوفرلاي هو الوحيد اللي بياخد الصفحة نفسها، وبـ embed=1.
app.get('/publish', (req, res) => {
  if (String(req.query.embed) === '1') return res.sendFile(path.join(PUBLIC_DIR, 'publish.html'));
  const t = String(req.query.type || '').trim();
  res.redirect(302, '/?publish=1' + (/^(post|reel|story)$/.test(t) ? '&type=' + t : ''));
});
// ---------- Brotli for text ----------
// الـedge بيضغط gzip بس، فبنعمل brotli في السيرفر نفسه وبنبعته للمتصفحات اللي بتقبله،
// وأي حد تاني بيفضل على مساره القديم (الـedge بيضغطه gzip زي ما كان).
const BROTLI_EXT = new Set(['.js', '.mjs', '.css', '.html', '.json', '.svg', '.webmanifest', '.txt']);
const brotliFiles = new Map();
(function buildBrotli(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { buildBrotli(p); continue; }
    if (!BROTLI_EXT.has(path.extname(e.name).toLowerCase())) continue;
    try {
      const raw = fs.readFileSync(p);
      if (raw.length > 1024 * 1024) continue;
      brotliFiles.set('/' + path.relative(PUBLIC_DIR, p).split(path.sep).join('/'),
        zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }));
    } catch (err) { /* file unreadable: leave it to express.static */ }
  }
})(PUBLIC_DIR);
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const body = brotliFiles.get(req.path);
  if (!body) return next();
  res.setHeader('Vary', 'Accept-Encoding');
  if (!/\bbr\b/.test(String(req.headers['accept-encoding'] || ''))) return next();
  const ext = path.extname(req.path).toLowerCase();
  res.setHeader('Content-Encoding', 'br');
  if (ext === '.webmanifest') res.type('application/manifest+json; charset=utf-8');
  else res.type(ext);
  if (ext === '.html' || req.path === '/app.js' || req.path === '/sw.js') res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  else res.setHeader('Cache-Control', 'public, max-age=0');
  if (req.path === '/sw.js') res.setHeader('Service-Worker-Allowed', '/');
  res.send(body);
});
// ---------- AVIF content negotiation ----------
// نفس اللينك ونفس الشكل: لو المتصفح بيقبل AVIF بنبعت النسخة الأخف اللي جنبها بنفس المقاس،
// ولو مش بيقبل بيفضل على WebP زي ما هو. مافيش أي تغيير في الـHTML ولا الـCSS.
const avifFiles = new Set();
(function scanAvif(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) scanAvif(p);
    else if (/\.avif$/i.test(e.name)) avifFiles.add('/' + path.relative(PUBLIC_DIR, p).split(path.sep).join('/'));
  }
})(PUBLIC_DIR);
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (!/\.webp$/i.test(req.path)) return next();
  res.setHeader('Vary', 'Accept');
  if (!/\bimage\/avif\b/.test(String(req.headers.accept || ''))) return next();
  const avif = req.path.replace(/\.webp$/i, '.avif');
  if (!avifFiles.has(avif)) return next();
  req.url = avif + req.url.slice(req.path.length);
  next();
});
// أندرويد: ملف إثبات ملكية الدومين، عشان لينك وصلة يفتح في التطبيق على طول من غير سؤال.
// لازم مسار صريح: express.static تحت بيعدّي على المجلدات اللي تبدأ بنقطة (dotfiles: 'ignore').
const ASSETLINKS_FILE = path.join(__dirname, 'public', '.well-known', 'assetlinks.json');
app.get('/.well-known/assetlinks.json', (req, res) => {
  let body = null;
  try { body = fs.readFileSync(ASSETLINKS_FILE); } catch (e) { body = null; }
  if (!body) return res.status(404).type('application/json').send('[]');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(body);
});
app.use(express.static(path.join(__dirname, 'public'), {
  index: 'index.html', dotfiles: 'ignore', maxAge: 0,
  setHeaders: (res, file) => {
    if (file.endsWith('.html') || file.endsWith('/app.js')) res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    if (file.endsWith('/sw.js') || file.endsWith('.webmanifest')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
    }
    if (file.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  },
}));
// لوحة الإدارة المخفية: بتتركب قبل 404، وأي طلب مش مطابق بيرجع نفس رد 404 بالظبط.
try { require('./src/admin').mount(app, { db, requireUser, removeAccountData, sendTo }); } catch (e) { log('admin panel: ' + e.message); }
// سحب النسخة الاحتياطية: مسارات مخفية بتوكن HMAC من ADMIN_PATH (مش توكن اللوحة نفسه).
// مهم: بيتظبط بعد express.json عشان الإيصال يقرا JSON.
try { require('./src/backup-pull').mount(app, { db, dataDir: DATA_DIR, uploadDir: UPLOAD_DIR, log }); } catch (e) { log('backup pull: ' + e.message); }

// نسخة احتياطية تلقائية كل 24 ساعة على Firebase (لو المفاتيح موجودة)، ولقطة محلية دايمًا.
try {
  const bk = require('./src/backup');
  // تنظيف نسخ قديمة عند التشغيل: الفوليوم صغير وأي نسخة قديمة بتقفل باب الكتابة على التطبيق.
  try { fs.rmSync(path.join(DATA_DIR, 'backups'), { recursive: true, force: true }); } catch (e) { /* مش موجودة */ }
  bk.start({ db, dataDir: DATA_DIR, uploadDir: UPLOAD_DIR, log });
} catch (e) { log('backup start: ' + e.message); }
// صفحات المستندات من غير .html: /help و/about و/privacy و/terms كانت بترجع 404
// (الناس بتكتبها كده، واللينكات القديمة كمان). بنسمح بالصفحات دي بس، مش أي ملف في public.
const CLEAN_DOC_PAGES = new Set(['about', 'help', 'privacy', 'terms']);
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const name = req.path.replace(/^\/+|\/+$/g, '');
  if (!CLEAN_DOC_PAGES.has(name)) return next();
  const file = path.join(__dirname, 'public', name + '.html');
  if (!fs.existsSync(file)) return next();
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  return res.sendFile(file);
});
app.use((req, res) => notFound(res));
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'bad_json' });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'too_large' });
  log('error', err && err.message);
  res.status(500).json({ error: 'server_error' });
});

// ---------- WebSocket ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser clients (tests, scripts); the session cookie still must match
  try {
    const host = new URL(origin).host;
    // Behind a proxy (Render, Hugging Face) the public host may arrive in X-Forwarded-Host.
    const seen = [req.headers.host, req.headers['x-forwarded-host']]
      .filter(Boolean).map(h => String(h).split(',')[0].trim());
    return seen.includes(host) || ALLOWED_ORIGINS.includes(origin);
  } catch (e) { return false; }
}

server.on('upgrade', (req, socket, head) => {
  if (req.url.split('?')[0] !== '/ws') return socket.destroy();
  if (!originAllowed(req)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
  const me = userFromToken(parseCookies(req.headers.cookie)[COOKIE]);
  if (!me) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
  // نفس بوابات الـ API: مفيش سوكيت قبل تأكيد الإيميل وقبل ما يسمع التحية
  if (me.mustVerify && !me.emailAt) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
  try { if (db.get('SELECT id FROM greetings WHERE user_id = ? AND played_at IS NULL LIMIT 1', me.id)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); } } catch (e) { /* الجدول لسه بيتعمل */ }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req, me));
});

// ---------- سباق العربيات (RC 1/2): غرفة بكود على نفس السوكيت ----------
// السيرفر صاحب الغرفة: بيولّد الكود، بيسمح بلاعبين اتنين بس، وبيعدّي حالة كل عربية للتاني.
// الفيزيا والتحكيم في المتصفح، والسيرفر ماسك الغرفة وترتيب النهاية — من غير أي خدمة زيادة.
const raceRooms = new Map(); // code -> room
const RACE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // من غير 0/O و1/I عشان الكود يتقري على التليفون
const RACE_ROOM_MS = 15 * 60 * 1000;
// أقل زمن معقول لخلص سباق ٣ لفات: الحلبة ~٧٠٠ وحدة والسرعة القصوى ٤٦ وحدة/ث،
// يبقى الخلص الحقيقي مستحيل ييجي قبل ٤٥ ثانية نظريًا — أي زمن أقل معناه تلاعب من العميل.
const RACE_MIN_FINISH_S = 20;
function raceCode() {
  for (let t = 0; t < 50; t++) {
    let c = '';
    for (let i = 0; i < 4; i++) c += RACE_ALPHABET[Math.floor(Math.random() * RACE_ALPHABET.length)];
    if (!raceRooms.has(c)) return c;
  }
  return null;
}
function raceSay(p, msg) {
  if (!p || !p.ws) return;
  try { p.ws.send(JSON.stringify(msg)); } catch (e) { /* اتقفل */ }
}
function raceOf(ws) {
  for (const room of raceRooms.values()) {
    if (room.host.ws === ws || (room.guest && room.guest.ws === ws)) return room;
  }
  return null;
}
function raceOther(room, ws) { return room.host.ws === ws ? room.guest : room.host; }
function raceLeave(ws, why) {
  const room = raceOf(ws);
  if (!room) return;
  const other = raceOther(room, ws);
  raceRooms.delete(room.code);
  raceSay(other, { type: 'race_peer_left', code: room.code, reason: why || 'left' });
}
function raceStart(room) {
  room.finished = [];
  room.ready = new Set();
  room.startAt = Date.now() + 4000;
  for (const p of [room.host, room.guest]) {
    if (!p) continue;
    const peer = p === room.host ? room.guest : room.host;
    raceSay(p, { type: 'race_start', code: room.code, startAt: room.startAt, role: p === room.host ? 'host' : 'guest', peer: peer ? peer.name : '' });
  }
}
function raceNum(v, lo, hi) {
  const n = typeof v === 'number' && isFinite(v) ? v : 0;
  return Math.max(lo, Math.min(hi, Math.round(n * 100) / 100));
}
function raceHandle(ws, me, data) {
  const name = me.name || me.username;
  if (data.type === 'race_create') {
    raceLeave(ws, 'new_room');
    const code = raceCode();
    if (!code) return raceSay({ ws }, { type: 'race_error', code: 'busy' });
    const room = { code, createdAt: Date.now(), host: { id: me.id, ws, name }, guest: null, finished: [], ready: new Set() };
    raceRooms.set(code, room);
    raceSay(room.host, { type: 'race_room', code, role: 'host', you: name });
    return;
  }
  if (data.type === 'race_join') {
    const code = String(data.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const room = raceRooms.get(code);
    if (!room) return raceSay({ ws }, { type: 'race_error', code: 'no_room' });
    if (room.host.ws === ws) return raceSay({ ws }, { type: 'race_error', code: 'own_room' });
    if (room.guest) return raceSay({ ws }, { type: 'race_error', code: 'room_full' });
    raceLeave(ws, 'new_room');
    room.guest = { id: me.id, ws, name };
    raceStart(room);
    return;
  }
  const room = raceOf(ws);
  if (!room) return;
  const other = raceOther(room, ws);
  if (data.type === 'race_state') {
    if (!other) return;
    raceSay(other, { type: 'race_peer', x: raceNum(data.x, -4000, 4000), z: raceNum(data.z, -4000, 4000),
      h: raceNum(data.h, -20, 20), v: raceNum(data.v, -50, 120), prog: raceNum(data.prog, -1e6, 1e6), lap: raceNum(data.lap, 0, 99) });
    return;
  }
  if (data.type === 'race_finish') {
    if (room.finished.some(f => f.id === me.id)) return;
    if (!room.startAt) return; // مفيش سباق شغال — رفض صامت
    const claimed = raceNum(data.time, 0, 86400);
    // الحكم على السيرفر: العميل مش هو اللي بيحدد زمنه لوحده.
    // ١) زمن أقل من حد أدنى معقول للفة ٣ لفات = رفض.
    // ٢) مفيش عربية بتخلص قبل ما ساعة السيرفر توصل لزمنها (بفرق تسامح بسيط للاتنت).
    if (claimed < RACE_MIN_FINISH_S) return raceSay({ ws }, { type: 'race_error', code: 'too_fast' });
    const time = raceNum(Math.max(claimed, (Date.now() - room.startAt) / 1000 - 1.5), 0, 86400);
    room.finished.push({ id: me.id, name, time });
    const place = room.finished.length;
    raceSay({ ws }, { type: 'race_done', place, time: room.finished[room.finished.length - 1].time });
    raceSay(other, { type: 'race_peer_done', name, time: room.finished[room.finished.length - 1].time, place });
    if (room.finished.length >= 2) {
      const order = room.finished.slice(0, 2);
      for (const p of [room.host, room.guest]) {
        if (p) raceSay(p, { type: 'race_result', order: order.map(o => ({ name: o.name, time: o.time })) });
      }
    }
    return;
  }
  if (data.type === 'race_ready') {
    if (!other) return;
    room.ready.add(ws);
    if (room.ready.has(other.ws) && room.ready.size >= 2) raceStart(room);
    return;
  }
  if (data.type === 'race_leave') { raceLeave(ws, 'left'); }
}
const raceSweep = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of raceRooms) if (now - room.createdAt > RACE_ROOM_MS) raceRooms.delete(code);
}, 60000);
if (raceSweep.unref) raceSweep.unref();

// ---------- فيديو مباشر (VC): غرفة بكود، ومكالمة مع شخص جديد، على نفس السوكيت ----------
// السيرفر بيعمل تلات حاجات بس: بيولّد كود الغرفة، بيوصّل الاتنين ببعض، وبيعدّي رسايل
// الاتفاق (SDP و ICE) والتفاعل بينهم. الصورة والصوت بين الجهازين مباشرة (WebRTC)،
// مش بيمرّوا من السيرفر ومش بيتسجّلوا في أي مكان.
const vcRooms = new Map(); // code -> { code, createdAt, host:{id,ws,name}, guest }
let vcQueue = [];          // [{ id, ws, name, since }] اللي مستنيين حد جديد
const VC_ROOM_MS = 60 * 60 * 1000;
const VC_CODE_LEN = 5;
const VC_EMOJI = new Set(['❤️', '😂', '👍', '😮', '👏', '😡']);
function vcCode() {
  for (let t = 0; t < 50; t++) {
    let c = '';
    for (let i = 0; i < VC_CODE_LEN; i++) c += RACE_ALPHABET[Math.floor(Math.random() * RACE_ALPHABET.length)];
    if (!vcRooms.has(c)) return c;
  }
  return null;
}
function vcSay(p, msg) {
  if (!p || !p.ws || p.ws.readyState !== 1) return;
  try { p.ws.send(JSON.stringify(msg)); } catch (e) { /* اتقفل */ }
}
function vcRoomOf(ws) {
  for (const room of vcRooms.values()) {
    if (room.host.ws === ws || (room.guest && room.guest.ws === ws)) return room;
  }
  return null;
}
function vcPeerOf(room, ws) { return room.host.ws === ws ? room.guest : room.host; }
function vcUnqueue(ws) { vcQueue = vcQueue.filter(q => q.ws !== ws); }
function vcIsBlocked(a, b) {
  if (!a || !b || a === b) return false;
  try {
    return !!db.get('SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', a, b, b, a);
  } catch (e) { return false; }
}
// الاتنين بقوا في مكالمة: اللي استنى الأول هو اللي بيبعت العرض (offer)
function vcStartCall(room) {
  const host = room.host, guest = room.guest;
  if (!guest) return;
  const kind = room.kind || 'video';
  vcSay(host, { type: 'vc_start', code: room.code, kind, role: 'host', initiator: true, peer: guest.name, peerId: guest.id, you: host.name });
  vcSay(guest, { type: 'vc_start', code: room.code, kind, role: 'guest', initiator: false, peer: host.name, peerId: host.id, you: guest.name });
}
function vcLeaveRoom(ws, why, hard) {
  const room = vcRoomOf(ws);
  if (!room) return false;
  const peer = vcPeerOf(room, ws);
  // صاحب الغرفة لو خرج الغرفة بتتقفل. الضيف لو خرج، الغرفة بتفضل مفتوحة
  // بنفس الكود عشان صاحبه يستنى حد تاني أو صاحبه يرجع تاني.
  if (hard || room.host.ws === ws) vcRooms.delete(room.code);
  else room.guest = null;
  vcSay(peer, { type: 'vc_peer_left', code: room.code, reason: why || 'left' });
  return true;
}
// واحد جديد دخل الطابور: لو فيه حد مستني غيره ومش محظورين لبعض، يتجوّزوا على طول
// اللي لسه اتخطى حد أو حد خطاه مبيتقابلوش تاني على طول — دقيقتين فاصل
const VC_REPAIR_MS = 2 * 60 * 1000;
function vcRecentPair(ws, id) {
  const last = ws.vcLastPeer;
  return !!last && last.id === id && Date.now() - last.at < VC_REPAIR_MS;
}
function vcPairUp(me, ws, name) {
  for (let i = 0; i < vcQueue.length; i++) {
    const other = vcQueue[i];
    if (other.ws === ws) continue;
    if (!other.ws || other.ws.readyState !== 1) { vcQueue.splice(i, 1); i--; continue; }
    if (vcIsBlocked(me.id, other.id)) continue;
    if (vcRecentPair(ws, other.id) || vcRecentPair(other.ws, me.id)) continue;
    const code = vcCode();
    if (!code) return false;
    vcQueue.splice(i, 1);
    const room = { code, createdAt: Date.now(), host: other, guest: { id: me.id, ws, name } };
    vcRooms.set(code, room);
    vcStartCall(room);
    return true;
  }
  return false;
}
function vcHandle(ws, me, data) {
  const name = me.name || me.username;
  const t = data.type;

  if (t === 'vc_create') {
    vcLeaveRoom(ws, 'new_room'); vcUnqueue(ws);
    const code = vcCode();
    if (!code) return vcSay({ ws }, { type: 'vc_error', code: 'busy' });
    const room = { code, createdAt: Date.now(), host: { id: me.id, ws, name }, guest: null };
    vcRooms.set(code, room);
    vcSay(room.host, { type: 'vc_room', code, role: 'host', you: name });
    return;
  }

  if (t === 'vc_join') {
    const code = String(data.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, VC_CODE_LEN);
    const room = vcRooms.get(code);
    if (!room) return vcSay({ ws }, { type: 'vc_error', code: 'no_room' });
    if (room.host.ws === ws) return vcSay({ ws }, { type: 'vc_error', code: 'own_room' });
    if (room.guest) return vcSay({ ws }, { type: 'vc_error', code: 'room_full' });
    if (vcIsBlocked(me.id, room.host.id)) return vcSay({ ws }, { type: 'vc_error', code: 'blocked' });
    vcLeaveRoom(ws, 'new_room'); vcUnqueue(ws);
    room.guest = { id: me.id, ws, name };
    vcStartCall(room);
    return;
  }

  // شخص جديد: دخول الطابور. vc_next معناها «تخطي اللي قدامي وهات غيره».
  if (t === 'vc_wait' || t === 'vc_next') {
    // الفاصل دقيقتين بيتحسب لما حد يتخطى حد بس، مش لكل مكالمة — وإلا الاتنين
    // مبيقدروش يتقابلوا تاني بعد ما المكالمة تقفل وهي شغالة.
    const prevRoom = vcRoomOf(ws);
    const prevPeer = prevRoom ? vcPeerOf(prevRoom, ws) : null;
    if (t === 'vc_next' && prevPeer) {
      ws.vcLastPeer = { id: prevPeer.id, at: Date.now() };
      if (prevPeer.ws) prevPeer.ws.vcLastPeer = { id: me.id, at: Date.now() };
    }
    const wasInCall = vcLeaveRoom(ws, t === 'vc_next' ? 'next' : 'left', true);
    vcUnqueue(ws);
    vcQueue.push({ id: me.id, ws, name, since: Date.now() });
    if (!vcPairUp(me, ws, name)) {
      vcSay({ ws }, { type: 'vc_waiting', you: name, waiting: vcQueue.length, skipped: !!wasInCall });
    }
    return;
  }

  if (t === 'vc_unwait') { vcUnqueue(ws); vcSay({ ws }, { type: 'vc_idle' }); return; }
  if (t === 'vc_leave') { vcLeaveRoom(ws, 'left'); vcUnqueue(ws); vcSay({ ws }, { type: 'vc_idle' }); return; }

  const room = vcRoomOf(ws);
  const peer = room && vcPeerOf(room, ws);
  if (!peer) return;

  if (t === 'vc_signal') {
    const d = data.data;
    if (!d || typeof d !== 'object') return;
    if (d.sdp && typeof d.sdp === 'object' && typeof d.sdp.sdp === 'string' && d.sdp.sdp.length <= 20000
      && (d.sdp.type === 'offer' || d.sdp.type === 'answer')) {
      return vcSay(peer, { type: 'vc_signal', sdp: { type: d.sdp.type, sdp: d.sdp.sdp } });
    }
    // طلب إعادة تفاوض ICE لما الشبكة تقطع (مفيش بيانات غير العلامة نفسها).
    if (d.restart === true) return vcSay(peer, { type: 'vc_signal', restart: true });
    if (typeof d.candidate === 'string' && d.candidate.length <= 2000) {
      const mid = typeof d.sdpMid === 'string' ? d.sdpMid.slice(0, 64) : null;
      const idx = typeof d.sdpMLineIndex === 'number' && isFinite(d.sdpMLineIndex) ? Math.max(0, Math.min(99, Math.round(d.sdpMLineIndex))) : null;
      return vcSay(peer, { type: 'vc_signal', candidate: d.candidate, sdpMid: mid, sdpMLineIndex: idx });
    }
    return;
  }

  if (t === 'vc_chat') {
    const text = cleanBody(data.text, 300);
    if (!text) return;
    return vcSay(peer, { type: 'vc_chat', text, from: name });
  }

  if (t === 'vc_react') {
    const emoji = String(data.emoji || '');
    if (!VC_EMOJI.has(emoji)) return;
    return vcSay(peer, { type: 'vc_react', emoji, from: name });
  }

  if (t === 'vc_report') {
    const key = 'u:' + me.id;
    if (reportByUser.blocked(key)) return vcSay({ ws }, { type: 'vc_reported', ok: false, reason: 'too_many' });
    const reason = cleanBody(data.reason, 300) || 'بلاغ من مكالمة فيديو';
    try {
      db.run('INSERT INTO reports (reporter_id, target_id, reason, created_at) VALUES (?, ?, ?, ?)', me.id, peer.id, 'فيديو مباشر: ' + reason, Date.now());
      reportByUser.hit(key);
    } catch (e) { return vcSay({ ws }, { type: 'vc_reported', ok: false, reason: 'failed' }); }
    return vcSay({ ws }, { type: 'vc_reported', ok: true });
  }

  if (t === 'vc_block') {
    if (peer.id && peer.id !== me.id) {
      try {
        db.run('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)', me.id, peer.id, Date.now());
        db.run('DELETE FROM follows WHERE (follower_id = ? AND followee_id = ?) OR (follower_id = ? AND followee_id = ?)', me.id, peer.id, peer.id, me.id);
      } catch (e) { /* البلوك نفسه مش هيفشل المكالمة */ }
    }
    vcLeaveRoom(ws, 'blocked'); vcUnqueue(ws);
    return vcSay({ ws }, { type: 'vc_blocked', ok: true, peer: peer.name });
  }
}

// ---------- مكالمة من جوه الشات: رنين، قبول، رفض، ومهلة ----------
// القبول بيعمل غرفة فيديو عادية بنفس الكود اللي فوق، فالإشارات والتفاعل والشات
// بيكملوا على نفس المسار من غير أي كود جديد.
const vcCalls = new Map(); // callId -> { id, caller, callee, state, timer }
const VC_RING_MS = Number(process.env.VC_RING_MS) > 0 ? Number(process.env.VC_RING_MS) : 30 * 1000;
function vcCallIdNew() { return 'c' + Math.random().toString(36).slice(2, 10); }
function vcCallOf(ws) {
  for (const call of vcCalls.values()) if (call.caller.ws === ws || call.callee.ws === ws) return call;
  return null;
}
function vcUserBusy(id) {
  for (const call of vcCalls.values()) if (call.caller.id === id || call.callee.id === id) return true;
  for (const room of vcRooms.values()) {
    if (room.host.id === id || (room.guest && room.guest.id === id)) return true;
  }
  return false;
}
function vcCallDrop(call) {
  if (!call) return;
  clearTimeout(call.timer);
  clearTimeout(call.navTimer);
  vcCalls.delete(call.id);
}
// مكالمة رايحة لجهاز مقفول: بنبعت FCM، والجهاز لما يصحى بيفتح سوكت ويبعت call_accept
// بنفس callId، والكود تحت بيربط السوكت بالمكالمة زي أي تاب تاني.
function vcCallPushInvite(call) {
  if (!call || !call.callee || !call.callee.id) return;
  try {
    push.sendCallData(call.callee.id, {
      t: 'call',
      call: call.id,
      u: call.caller.username,
      title: call.caller.name || call.caller.username,
      media: call.kind === 'audio' ? 'voice' : 'video',
    }, { ttlSeconds: 45, priority: 'high', collapseKey: 'call_' + call.id });
  } catch (e) { /* push مايكسرش مكالمة */ }
}
// قفل الرنين على الموبايل. مش بنسكت الإلغاء لما يبقى فيه سوكت: الرنة نفسها بقت بتروح
// لكل الأجهزة حتى مع سوكت مفتوح، فلازم الإلغاء كمان يوصلها في كل الحالات.
function vcCallPushCancel(call, reason, force) {
  if (!call || !call.callee || !call.callee.id) return;
  try {
    push.sendCallData(call.callee.id, { t: 'call_end', call: call.id, reason: String(reason || '') }, { ttlSeconds: 0, priority: 'high', collapseKey: 'call_' + call.id });
  } catch (e) { /* push مايكسرش مكالمة */ }
  // إشعار المتصفح: بنقفله. لو المكالمة فاتت، vcCallWebMissed بتحط «مكالمة فائتة» مكانه،
  // وفي الحالة دي منقفلوش بعدها وإلا الإشعار الجديد يتشال.
  if (call.webPushed && !call.webMissedSent) { try { push.webCallEnd(call.callee.id, { id: call.id }); } catch (e) { /* مايكسرش */ } }
}
// إشعار المتصفح «بيتصل بيك» بيتبدل لـ«مكالمة فائتة» لو المكالمة خلصت من غير رد (مهلة أو المتصل لغى).
function vcCallWebMissed(call) {
  if (!call || !call.webPushed || call.webMissedSent || call.state !== 'ringing') return;
  call.webMissedSent = true;
  try { push.webCallMissed(call.callee.id, { id: call.id, from: { username: call.caller.username, name: call.caller.name } }); } catch (e) { /* مايكسرش */ }
}
function vcCallTell(call, msg) { vcSay(call.caller, msg); vcSay(call.callee, msg); }
function vcCallHandle(ws, me, data) {
  const t = data.type;
  const mine = { id: me.id, ws, name: me.name || me.username, username: me.username };

  if (t === 'call_invite') {
    const target = db.get('SELECT id, username, name, is_bot FROM users WHERE username = ?', cleanUsername(data.to));
    if (!target || target.is_bot) return vcSay({ ws }, { type: 'call_error', code: 'no_user' });
    if (target.id === me.id) return vcSay({ ws }, { type: 'call_error', code: 'self' });
    if (vcIsBlocked(me.id, target.id)) return vcSay({ ws }, { type: 'call_error', code: 'blocked' });
    if (vcUserBusy(me.id)) return vcSay({ ws }, { type: 'call_error', code: 'you_busy' });
    if (vcUserBusy(target.id)) return vcSay({ ws }, { type: 'call_error', code: 'busy' });
    const targetWs = [...(sockets.get(target.id) || [])].find(s => s.readyState === 1);
    const kind = data.kind === 'audio' ? 'audio' : 'video';
    // الرنة بتروح على كل أجهزة اللي بيتصل عليه، حتى لو فيه سوكت مفتوح: السوكت ممكن يكون
    // تاب في الخلفية أو تطبيق في الخلفية، وصاحبه مش شايف حاجة. ممنوع نكتم الرنة عشان سوكت حي.
    const fcmRing = push.fcmOn && push.hasTokens(target.id);
    const webRing = typeof push.hasWebSubs === 'function' && push.hasWebSubs(target.id);
    const pushRing = fcmRing || webRing;
    if (!targetWs && !pushRing) return vcSay({ ws }, { type: 'call_error', code: 'offline' });
    const call = { id: vcCallIdNew(), kind, caller: mine, callee: { id: target.id, ws: targetWs || null, name: target.name || target.username, username: target.username }, state: 'ringing', pushed: !!pushRing };
    call.webPushed = !!webRing;
    call.timer = setTimeout(() => {
      if (vcCalls.get(call.id) !== call || call.state !== 'ringing') return;
      vcCallDrop(call);
      vcCallPushCancel(call, 'timeout');
      vcCallWebMissed(call);
      vcCallTell(call, { type: 'call_missed', callId: call.id });
    }, VC_RING_MS);
    if (call.timer.unref) call.timer.unref();
    vcCalls.set(call.id, call);
    if (fcmRing) vcCallPushInvite(call);
    if (webRing) { try { push.webCall(target.id, { id: call.id, kind, from: { username: me.username, name: me.name || me.username } }); } catch (e) { /* push مايكسرش مكالمة */ } }
    // بيرن على كل أجهزة/تابات اللي بيتصل عليه: ممكن يكون فاتح التطبيق في أكتر من مكان
    for (const sock of sockets.get(target.id) || []) {
      if (sock.readyState !== 1) continue;
      try { sock.send(JSON.stringify({ type: 'call_incoming', callId: call.id, from: call.caller.name, username: call.caller.username, kind })); } catch (e) { /* اتقفل */ }
    }
    return vcSay(call.caller, { type: 'call_ringing', callId: call.id, to: call.callee.name, username: call.callee.username, kind, pushed: !!pushRing });
  }

  // صفحة الفيديو بتفتح بعد القبول وبتبعت call_join عشان تاخد مكانها في المكالمة
  if (t === 'call_join') {
    const c = vcCalls.get(String(data.callId || ''));
    if (!c || c.state !== 'active' || !c.code) return vcSay({ ws }, { type: 'call_error', code: 'no_call' });
    const room = vcRooms.get(c.code);
    if (!room) return vcSay({ ws }, { type: 'call_error', code: 'no_call' });
    let side = null, who = null;
    if (c.caller.id === me.id) { side = 'host'; who = 'caller'; }
    else if (c.callee.id === me.id) { side = 'guest'; who = 'callee'; }
    if (!side) return vcSay({ ws }, { type: 'call_error', code: 'no_call' });
    if (c.navTimer) { clearTimeout(c.navTimer); c.navTimer = null; }
    room[side].ws = ws;
    c[who].ws = ws;
    if (room.host.ws && room.guest && room.guest.ws) return vcStartCall(room);
    return vcSay({ ws }, { type: 'call_wait', callId: c.id, code: room.code });
  }

  let call = vcCallOf(ws);
  if (!call && data.callId) {
    // الرسالة جاية من تاب/جهاز تاني لنفس المستخدم: بنربط المكالمة بالسوكت ده
    const byId = vcCalls.get(String(data.callId));
    if (byId && (byId.caller.id === me.id || byId.callee.id === me.id)) {
      call = byId;
      (byId.caller.id === me.id ? byId.caller : byId.callee).ws = ws;
    }
  }
  if (!call || (data.callId && String(data.callId) !== call.id)) {
    if (t === 'call_accept' || t === 'call_decline' || t === 'call_cancel' || t === 'call_hangup') {
      return vcSay({ ws }, { type: 'call_error', code: 'no_call' });
    }
    return;
  }
  const iAmCaller = call.caller.ws === ws;

  if (t === 'call_accept') {
    if (iAmCaller || call.state !== 'ringing') return;
    clearTimeout(call.timer);
    call.state = 'active';
    // الموبايل اللي رد خلاص: باقي أجهزته لازم تبطل رنين
    if (call.pushed) vcCallPushCancel(call, 'accepted', true);
    const code = vcCode();
    if (!code) { vcCallDrop(call); return vcCallTell(call, { type: 'call_ended', callId: call.id, reason: 'busy' }); }
    vcLeaveRoom(call.caller.ws, 'new_call', true);
    vcLeaveRoom(call.callee.ws, 'new_call', true);
    vcUnqueue(call.caller.ws); vcUnqueue(call.callee.ws);
    // الغرفة بتتعمل من غير سوكتات: الاتنين بيسيبوا صفحة الشات ويفتحوا صفحة الفيديو،
    // والصفحة الجديدة هي اللي بتبعت call_join وتاخد مكانها في الغرفة.
    call.code = code;
    const room = {
      code, kind: call.kind || 'video', createdAt: Date.now(), pendingAt: Date.now(),
      host: { id: call.caller.id, ws: null, name: call.caller.name },
      guest: { id: call.callee.id, ws: null, name: call.callee.name },
    };
    vcRooms.set(code, room);
    return vcCallTell(call, { type: 'call_active', callId: call.id, code, kind: room.kind });
  }
  if (t === 'call_decline') {
    if (iAmCaller || call.state !== 'ringing') return;
    vcCallDrop(call);
    // الرد بالرفض من جهاز واحد لازم يوقف رنين باقي الأجهزة (موبايل/تاب) ويقفل إشعارها
    vcCallPushCancel(call, 'declined', true);
    vcSay(call.caller, { type: 'call_declined', callId: call.id, by: call.callee.name });
    return vcSay(call.callee, { type: 'call_ended', callId: call.id, reason: 'declined' });
  }
  if (t === 'call_cancel') {
    if (!iAmCaller || call.state !== 'ringing') return;
    vcCallWebMissed(call);
    vcCallDrop(call);
    vcCallPushCancel(call, 'cancelled');
    vcSay(call.callee, { type: 'call_cancelled', callId: call.id, by: call.caller.name });
    return vcSay(call.caller, { type: 'call_ended', callId: call.id, reason: 'cancelled' });
  }
  if (t === 'call_hangup') {
    vcCallDrop(call);
    if (call.state === 'ringing') vcCallPushCancel(call, 'hangup');
    const peer = iAmCaller ? call.callee : call.caller;
    if (call.state === 'active') {
      // الغرفة لسه مستنية صفحة الفيديو (مفيش سوكت دخل): بتتشال، وإلا الاتنين يفضلوا «مشغولين».
      const room = call.code ? vcRooms.get(call.code) : null;
      if (room && !room.host.ws && !(room.guest && room.guest.ws)) vcRooms.delete(call.code);
      else { try { vcLeaveRoom(ws, 'left', true); } catch (e) { /* اتقفل */ } }
    }
    vcSay(peer, { type: 'call_ended', callId: call.id, reason: 'hangup' });
    return vcSay({ ws }, { type: 'call_ended', callId: call.id, reason: 'hangup' });
  }
}

const vcSweep = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of vcRooms) {
    if (now - room.createdAt > VC_ROOM_MS) {
      vcRooms.delete(code);
      vcSay(room.host, { type: 'vc_peer_left', code, reason: 'timeout' });
      if (room.guest) vcSay(room.guest, { type: 'vc_peer_left', code, reason: 'timeout' });
    } else if (room.pendingAt && !room.host.ws && !(room.guest && room.guest.ws) && now - room.pendingAt > 40000) {
      // غرفة مكالمة محدش دخلها خلال ٤٠ ثانية (الصفحة مفتحتش) — بنشيلها
      vcRooms.delete(code);
      const c = [...vcCalls.values()].find(x => x.code === code);
      if (c) { vcCallDrop(c); vcCallTell(c, { type: 'call_ended', callId: c.id, reason: 'closed' }); }
    }
  }
  vcQueue = vcQueue.filter(q => q.ws && q.ws.readyState === 1 && now - q.since < 30 * 60 * 1000);
}, 60000);
if (vcSweep.unref) vcSweep.unref();

// ---------- FC 1/2: غرف الماتش الأونلاين ----------
// السيرفر هو اللي بيلعب الماتش (نفس محرّك public/games/fc12/sim.js) وبيبعت سنابشوت،
// فالنتيجة جاية من السيرفر ومحدش يقدر يزوّرها من العميل.
function fc12Send(code, payload) {
  const txt = JSON.stringify(payload);
  for (const set of sockets.values()) {
    for (const s of set) if (s.readyState === WebSocket.OPEN && s.fc12 === code) s.send(txt);
  }
}
function fc12Handle(ws, me, data) {
  const type = String(data.type || '');
  const who = { userId: me.id, username: me.username };
  if (type === 'fc12:create') {
    const r = fc12.create(who);
    if (r.error) return ws.send(JSON.stringify({ type: 'fc12:error', code: r.error }));
    // لو كان اللاعب واقف في غرف قديمة، اللي جوه الغرف دي بيتعارف إنه سابها
    if (Array.isArray(r.left)) for (const lr of r.left) if (lr && lr.code) fc12Send(lr.code, { type: 'fc12:left', code: lr.code, who: me.username });
    ws.fc12 = r.room.code;
    return ws.send(JSON.stringify({ type: 'fc12:room', code: r.room.code, side: 0, you: me.username }));
  }
  if (type === 'fc12:join') {
    const code = String(data.code || '').trim().toUpperCase();
    const r = fc12.join(code, who);
    if (r.error) return ws.send(JSON.stringify({ type: 'fc12:error', code: r.error }));
    // لو كان اللاعب واقف في غرف تانية، أهلها بيتعارفوا إنه سابها
    if (Array.isArray(r.left)) for (const lr of r.left) if (lr && lr.code) fc12Send(lr.code, { type: 'fc12:left', code: lr.code, who: me.username });
    ws.fc12 = r.room.code;
    ws.send(JSON.stringify({ type: 'fc12:room', code: r.room.code, side: r.side, you: me.username }));
    fc12Send(r.room.code, { type: 'fc12:start', code: r.room.code, host: (r.room.sides[0] || {}).username, guest: (r.room.sides[1] || {}).username });
    return;
  }
  if (type === 'fc12:input') {
    if (!ws.fc12) return;
    fc12.setInput(ws.fc12, me.id, data.i);
    return;
  }
  if (type === 'fc12:leave') {
    if (!ws.fc12) return;
    const code = ws.fc12; ws.fc12 = null;
    fc12.leave(code, me.id);
    fc12Send(code, { type: 'fc12:left', code: code, who: me.username });
  }
}
const fc12Loop = setInterval(() => {
  let events;
  try { events = fc12.tick(Date.now()); } catch (e) { return; }
  for (const e of events) fc12Send(e.room.code, e.data);
}, 50);
if (fc12Loop.unref) fc12Loop.unref();

// ---------- ارسم وخمّن: الساعة والنقط على السيرفر ----------
// كل دورة بتشوف الغرف: بتكشف تلميح، بتقفل جولة خلص وقتها، وبتنقل للدور اللي بعده.
// نتايج الماتشات بتتسجل في قاعدة البيانات (نقط ومركز) عشان الإحصائيات تبقى حقيقية.
drawGuess.configure({
  saveResult: rows => {
    const at = Date.now();
    for (const r of rows) {
      try { db.run('INSERT INTO game_results (game, user_id, mode, score, place, players, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', 'draw', r.userId, 'online', r.score, r.place, r.players, at); } catch (e) { /* الإحصائيات مش هتوقف الماتش */ }
      // الجولة الأونلاين بتتدفع مرة واحدة لكل غرفة من نفس المحفظة المشتركة
      try { casualGames.payRound(db, r.userId, 'draw', { roundId: 'online:' + String(r.roomCode || '') + ':' + r.userId, score: r.score }); } catch (e) { /* الفلوس مش هتوقف الماتش */ }
    }
  },
});
const dgLoop = setInterval(() => { try { drawGuess.tick(); } catch (e) { /* غرفة بايظة متوقفش الباقي */ } }, 250);
if (dgLoop.unref) dgLoop.unref();

// «الضوء الأحمر»: السيرفر بيحكم الحركة كل ٥٠ مللي
redLight.configure({
  saveResult: (code, results) => {
    for (const r of results) {
      if (!r || !r.userId) continue;
      const score = Math.min(140, Math.max(0, 100 - ((r.place || 1) - 1) * 15) + (r.out ? 0 : 40));
      try { casualGames.payRound(db, r.userId, 'redlight', { roundId: 'online:' + String(code || '') + ':' + r.userId, score }); } catch (e) { /* الفلوس مش هتوقف الماتش */ }
    }
  },
});
const rlgLoop = setInterval(() => { try { redLight.tick(); } catch (e) { /* غرفة بايظة متوقفش الباقي */ } }, 50);
if (rlgLoop.unref) rlgLoop.unref();

wss.on('connection', (ws, req, me) => {
  ws.userId = me.id; ws.username = me.username; ws.alive = true;
  ws.msgTimes = [];
  let set = sockets.get(me.id);
  if (!set) { set = new Set(); sockets.set(me.id, set); }
  set.add(ws);

  // الخصوصية: مفيش أي حالة اتصال بتتبعت. الهاي بيقول مين انت وبس.
  ws.send(JSON.stringify({ type: 'hello', me: { username: me.username, name: me.name } }));

  ws.on('pong', () => { ws.alive = true; });
  // رسايل الشات اللي بتعدّي الميزانية مابتترفضش: بتستنى في طابور بنفس ترتيبها وبتتنفذ أول ما يبقى فيه مكان،
  // عشان اللي بيبعت بسرعة مايشوفش «فشلت» ولا الرسايل توصل ملخبطة. الطابور ليه سقف (٥٠).
  ws.dmQueue = [];
  ws.dmTimer = null;
  const dmDrainLater = () => {
    if (ws.dmTimer) return;
    const wait = Math.max(200, 10000 - (Date.now() - (ws.msgTimes[0] || Date.now())) + 30);
    ws.dmTimer = setTimeout(() => {
      ws.dmTimer = null;
      while (ws.dmQueue.length && ws.readyState === 1) {
        const r = ws.dmQueue.shift();
        if (onWsMessage(r, true) === 'requeued') break;
      }
    }, wait);
    if (ws.dmTimer.unref) ws.dmTimer.unref();
  };
  const onWsMessage = (raw, queued) => {
    const now = Date.now();
    let data;
    try { data = JSON.parse(String(raw)); } catch (e) { data = null; }
    // رسايل السباق ليها ميزانية لوحدها: حالة العربية بتبعت ~٨ مرات في الثانية
    const raceMsg = !!data && typeof data.type === 'string' && data.type.indexOf('race_') === 0;
    // مدخلات ماتش الكورة بتيجي ١٠–٢٠ مرة في الثانية، فليها ميزانية لوحدها بالثانية
    const fc12Msg = !!data && typeof data.type === 'string' && data.type.indexOf('fc12:') === 0;
    // رسايل «ارسم وخمّن»: الخطوط بتيجي مجمّعة ~١٢ مرة في الثانية، فليها ميزانيتها
    const dgMsg = !!data && typeof data.type === 'string' && data.type.indexOf('dg:') === 0;
    // رسايل «الضوء الأحمر»: مدخلات ١٠ في الثانية + اتهامات، فليها ميزانيتها
    const rlgMsg = !!data && typeof data.type === 'string' && data.type.indexOf('rlg:') === 0;
    // رسايل «بستان»: نبضة في الثانية + إجراء لكل دوسة، أقل من ميزانية الشات
    const bustanMsg = !!data && typeof data.type === 'string' && data.type.indexOf('bustan:') === 0;
    // رسايل الفيديو (اتفاق الاتصال والتفاعل) ليها ميزانيتها برضه، منفصلة عن الشات
    const vcMsg = !!data && typeof data.type === 'string' && (data.type.indexOf('vc_') === 0 || data.type.indexOf('gcall_') === 0);
    ws.msgTimes = ws.msgTimes.filter(t => now - t < 10000);
    if (vcMsg) {
      ws.vcTimes = (ws.vcTimes || []).filter(t => now - t < 10000);
      ws.vcTimes.push(now);
      if (ws.vcTimes.length > 200) return ws.send(JSON.stringify({ type: 'error', code: 'rate_limited' }));
    } else if (fc12Msg) {
      ws.fc12Times = (ws.fc12Times || []).filter(t => now - t < 1000);
      ws.fc12Times.push(now);
      if (ws.fc12Times.length > 40) return;
    } else if (rlgMsg) {
      ws.rlgTimes = (ws.rlgTimes || []).filter(t => now - t < 1000);
      ws.rlgTimes.push(now);
      if (ws.rlgTimes.length > 120) return;
    } else if (dgMsg) {
      ws.dgTimes = (ws.dgTimes || []).filter(t => now - t < 10000);
      ws.dgTimes.push(now);
      // ٤٥٠ رسالة في ١٠ ثواني: القلم لوحده بيبعت ~٢٢ دفعة/ثانية، فالميزانية القديمة (٢٤٠) كانت
      // بتقطّع دفعات الخط لما اللاعب يخمّن في نفس الوقت — وده اللي كان بيخلي الرسمة توصل نقط متفرقة.
      if (ws.dgTimes.length > 450) return ws.send(JSON.stringify({ type: 'error', code: 'rate_limited' }));
    } else if (raceMsg) {
      ws.raceTimes = (ws.raceTimes || []).filter(t => now - t < 10000);
      ws.raceTimes.push(now);
      if (ws.raceTimes.length > 240) return ws.send(JSON.stringify({ type: 'error', code: 'rate_limited' }));
    } else {
      const isDm = !!data && data.type === 'message';
      const tellQueued = () => { if (typeof data.cid === 'string') try { ws.send(JSON.stringify({ type: 'msg_queued', cid: data.cid.slice(0, 64) })); } catch (e) { /* مقفول */ } };
      if (isDm && !queued && ws.dmQueue.length) {
        if (ws.dmQueue.length < 50) { ws.dmQueue.push(raw); dmDrainLater(); tellQueued(); return; }
      }
      ws.msgTimes.push(now);
      if (ws.msgTimes.length > 40) {
        ws.msgTimes.pop();
        if (isDm && (queued || ws.dmQueue.length < 50)) {
          if (queued) ws.dmQueue.unshift(raw); else ws.dmQueue.push(raw);
          dmDrainLater();
          tellQueued();
          return 'requeued';
        }
        // الرسالة اللي اترفضت بتتسمّى بالـcid ومعاها وقت الاستنى، فالجهاز بيعيدها لوحده بدل ما تبان «فشلت».
        const rcid = data && data.type === 'message' && typeof data.cid === 'string' ? data.cid.slice(0, 64) : undefined;
        const retryMs = Math.max(500, 10000 - (now - ws.msgTimes[0]) + 50);
        return ws.send(JSON.stringify({ type: 'error', code: 'rate_limited', cid: rcid, retryMs }));
      }
    }
    if (!data) return ws.send(JSON.stringify({ type: 'error', code: 'bad_json' }));
    if (typeof data !== 'object') return;

    if (dgMsg) { try { drawGuess.handle(ws, me, data); } catch (e) { /* الغرفة بتتنضف لوحدها */ } return; }
    if (rlgMsg) { try { redLight.handle(ws, me, data); } catch (e) { /* الغرفة بتتنضف لوحدها */ } return; }
    if (bustanMsg) { try { bustanGame.challenge.handle(ws, me, data); } catch (e) { /* الغرفة بتتنظف لوحدها */ } return; }
    if (fc12Msg) { try { fc12Handle(ws, me, data); } catch (e) { /* الغرفة بتتنضف لوحدها */ } return; }
    if (raceMsg) { try { raceHandle(ws, me, data); } catch (e) { /* الغرفة بتتنضف لوحدها */ } return; }
    if (vcMsg && data.type.indexOf('gcall_') === 0) { try { gcalls.handle(ws, me, data); } catch (e) { /* المكالمة بتتقفل لوحدها */ } return; }
    if (vcMsg) { try { vcHandle(ws, me, data); } catch (e) { /* المكالمة بتتقفل لوحدها */ } return; }
    if (!!data && typeof data.type === 'string' && data.type.indexOf('call_') === 0) { try { vcCallHandle(ws, me, data); } catch (e) { /* المكالمة بتتقفل لوحدها */ } return; }

    if (data.type === 'message') {
      const tRecv = Date.now();
      const toU = cleanUsername(data.to);
      const cid = typeof data.cid === 'string' && data.cid.length <= 64 ? data.cid : null;
      // حد الرسايل لكل حساب في الدقيقة: الاتصال الواحد ليه حده، وده بيمنع فتح اتصالات كتير للتحايل.
      const dmKey = 'dm:' + me.id;
      // retryMs: العميل بيستنى المدة دي ويعيد لوحده بدل ما يعتبر الرسالة فاشلة — مهم لما عضو
      // يبعت دفعة ملفات كبيرة مرة واحدة (كل ملف رسالة).
      if (dmByUser.blocked(dmKey)) return ws.send(JSON.stringify({ type: 'error', code: 'rate_limited', cid, retryMs: Math.max(1000, dmByUser.retryAfterSec(dmKey) * 1000) }));
      dmByUser.hit(dmKey);
      const target = db.get('SELECT id FROM users WHERE username = ?', toU);
      if (!target || !isContact(me.id, target.id)) return ws.send(JSON.stringify({ type: 'error', code: 'not_contact', cid }));
      if (isBlockedEither(me.id, target.id)) return ws.send(JSON.stringify({ type: 'error', code: 'blocked', cid }));
      const isBot = target.id === botId;
      if (isBot && !zynexProvider.status().ready) return ws.send(JSON.stringify({ type: 'error', code: 'bot_unavailable', cid }));
      if (isBot && !botConsented(me.id)) return ws.send(JSON.stringify({ type: 'error', code: 'bot_consent_required', cid }));
      const enc = data.enc === 1 || data.enc === true;
      // Humans only receive ciphertext. The demo bot has no key, so it gets plain text.
      if (isBot === enc) return ws.send(JSON.stringify({ type: 'error', code: 'bad_text', cid }));
      const voice = data.kind === 'voice';
      const photo = data.kind === 'photo';
      const album = data.kind === 'photos';
      const reel = data.kind === 'reel';
      // خلفية الشات: زي الصوت والصورة، بايتات مشفرة على السيرفر ومفتاحها جوه الرسالة المشفرة.
      const wallpaper = data.kind === 'wallpaper';
      // ملف (فيديو/PDF/أي حاجة): الأجزاء على كلاوديناري مشفرة، والسيرفر بيشوف قايمة الأجزاء بس جوه النص المشفر.
      const fileMsg = data.kind === 'file';
      const blobKind = voice || photo || album || wallpaper;
      const messageKind = fileMsg ? 'file' : reel ? 'reel' : album ? 'photos' : photo ? 'photo' : voice ? 'voice' : wallpaper ? 'wallpaper' : 'text';
      if (blobKind && (isBot || !enc)) return ws.send(JSON.stringify({ type: 'error', code: 'bad_text', cid }));
      // الملفات للبشر لازم تكون مشفرة. البوت مفيهوش مفتاح، فملفات البوت بتبقى نص عادي (زي باقي رسايله).
      if (fileMsg && !isBot && !enc) return ws.send(JSON.stringify({ type: 'error', code: 'bad_text', cid }));
      const text = enc ? (album ? cleanCipherAlbum(data.text) : cleanCipher(data.text)) : cleanText(data.text);
      if (!text) return ws.send(JSON.stringify({ type: 'error', code: 'bad_text', cid }));
      if (isBot) {
        if (text.length > BOT_MAX_INPUT_CHARS) return ws.send(JSON.stringify({ type: 'error', code: 'bot_message_too_long', cid }));
        const userKey = 'bot:' + me.id;
        if (botByUser.blocked(userKey) || botGlobal.blocked('all')) return ws.send(JSON.stringify({ type: 'error', code: 'bot_rate_limited', cid }));
      }
      let file = blobKind && typeof data.file === 'string' && VOICE_RE.test(data.file) ? data.file : null;
      // الألبوم: أسماء البلوبات كلها، بنفس تحقق الصورة الواحدة، وسقف 150.
      let albumFiles = null;
      if (album) {
        const raw = Array.isArray(data.files) ? data.files.slice(0, 150) : [];
        albumFiles = raw.filter(n => typeof n === 'string' && VOICE_RE.test(n));
        if (!albumFiles.length || albumFiles.length !== raw.length || new Set(albumFiles).size !== albumFiles.length) return ws.send(JSON.stringify({ type: 'error', code: 'bad_voice', cid }));
        file = albumFiles[0];
      }
      let replyTo = null;
      if (data.replyTo != null) {
        replyTo = validId(data.replyTo);
        if (!replyTo) return ws.send(JSON.stringify({ type: 'error', code: 'bad_reply', cid }));
      }
      const timerSec = timerFor(me.id, target.id);
      const expiresAt = timerSec ? Date.now() + timerSec * 1000 : null;
      // Forwarding: the client re-encrypts the text for this chat and cites the source message.
      let fwdFrom = null;
      if (data.fwd != null && !blobKind) {
        const srcId = validId(data.fwd);
        const src = srcId ? db.get('SELECT id, from_id, to_id, kind, deleted_at FROM messages WHERE id = ?', srcId) : null;
        if (src && !src.deleted_at && src.kind === 'text' && (src.from_id === me.id || src.to_id === me.id)) fwdFrom = src.from_id;
      }
      const reelPostId = reel ? validId(data.postId) : null;
      const existing = cid && db.get('SELECT id, to_id, text, kind, file, enc, reply_to, reel_post_id FROM messages WHERE from_id = ? AND cid = ?', me.id, cid);
      if (existing) {
        const same = existing.to_id === target.id && existing.text === text && existing.kind === messageKind && existing.file === file && existing.enc === (enc ? 1 : 0) && existing.reply_to === replyTo && existing.reel_post_id === reelPostId;
        if (!same) return ws.send(JSON.stringify({ type: 'error', code: 'bad_request', cid }));
        const saved = db.get(`${MSG_SQL} WHERE m.id = ?`, existing.id);
        sendTo(me.id, { type: 'ack', cid, msg: viewFor(saved, me.id) });
        return;
      }
      if (replyTo) {
        const parent = db.get('SELECT id FROM messages WHERE id = ? AND deleted_at IS NULL AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))', replyTo, me.id, target.id, target.id, me.id);
        if (!parent) return ws.send(JSON.stringify({ type: 'error', code: 'bad_reply', cid }));
      }
      if (blobKind) {
        for (const n of (albumFiles || [file])) {
          const blob = n ? db.get('SELECT attached FROM blobs WHERE name = ? AND user_id = ?', n, me.id) : null;
          if (!blob || blob.attached) return ws.send(JSON.stringify({ type: 'error', code: 'bad_voice', cid }));
        }
      }
      const { row, dup } = storeMessage(me.id, target.id, text, cid, messageKind, file, enc, { replyTo, expiresAt, fwdFrom, reelPostId });
      if (isBot && !dup) { botByUser.hit('bot:' + me.id); botGlobal.hit('all'); }
      if (reelPostId && !dup && postExists(reelPostId)) db.run('UPDATE posts SET shares = COALESCE(shares, 0) + 1 WHERE id = ?', reelPostId);
      if (albumFiles && !dup) albumFiles.forEach((n, i) => db.run('INSERT OR IGNORE INTO message_photos (message_id, n, name) VALUES (?, ?, ?)', row.id, i, n));
      if (blobKind && !dup) for (const n of (albumFiles || [file])) db.run('UPDATE blobs SET attached = 1 WHERE name = ?', n);
      sendTo(me.id, { type: 'ack', cid, msg: viewFor(row, me.id) });
      if (dup) return;
      if (isBot) return botHandle(me.id, row, tRecv);
      notify(target.id, me.id, 'message', row.id);
      sendTo(target.id, { type: 'message', msg: viewFor(row, target.id) });
      try { push.afterMessage(target.id, { id: me.id, username: me.username, name: me.name }, { msgId: row.id }); } catch (e) { /* push never blocks a message */ }
      return;
    }
    if (data.type === 'group_typing_start' || data.type === 'group_typing_stop') {
      const groupId = validId(data.groupId);
      const member = groupId && db.get('SELECT 1 AS x FROM group_members WHERE group_id = ? AND user_id = ? AND pending = 0', groupId, me.id);
      if (member) {
        const start = data.type === 'group_typing_start';
        const members = db.all('SELECT user_id FROM group_members WHERE group_id = ? AND pending = 0', groupId);
        for (const m of members) if (m.user_id !== me.id) {
          sendTo(m.user_id, { type: 'group_typing', groupId, from: me.username, active: start });
        }
      }
      return;
    }
    if (data.type === 'typing_start' || data.type === 'typing_stop' || data.type === 'typing') {
      const target = db.get('SELECT id FROM users WHERE username = ?', cleanUsername(data.to));
      const start = data.type !== 'typing_stop';
      if (target && target.id !== botId && isContact(me.id, target.id) && !isBlockedEither(me.id, target.id)) {
        // Keep the original `typing` event for existing clients; stop is explicit.
        sendTo(target.id, { type: start ? 'typing' : 'typing_stop', from: me.username });
      }
      return;
    }
    if (data.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
  };
  ws.on('message', raw => onWsMessage(raw, false));

  ws.on('close', () => {
    if (ws.dmTimer) { clearTimeout(ws.dmTimer); ws.dmTimer = null; }
    ws.dmQueue = [];
    try { raceLeave(ws, 'closed'); } catch (e) { /* ignore */ }
    try { drawGuess.leaveRoom(ws, me.id, 'closed'); } catch (e) { /* ignore */ }
    try { redLight.leaveRoom(ws, me.id, 'closed'); } catch (e) { /* ignore */ }
    try { bustanGame.challenge.leaveRoom(ws, me.id, 'closed'); } catch (e) { /* ignore */ }
    try { vcLeaveRoom(ws, 'closed'); vcUnqueue(ws); } catch (e) { /* ignore */ }
    try { gcalls.leave(ws, 'closed'); } catch (e) { /* ignore */ }
    try {
      const c = vcCallOf(ws);
      const cRoom = c && c.code ? vcRooms.get(c.code) : null;
      const cRoomHasWs = !!cRoom && (cRoom.host.ws === ws || (cRoom.guest && cRoom.guest.ws === ws));
      if (c && c.state === 'active' && cRoom && !cRoomHasWs) {
        // السوكت ده بتاع صفحة الشات اللي بتتقفل وهم بيدخلوا المكالمة، مش المكالمة نفسها:
        // بنستنى call_join من صفحة الفيديو بدل ما نقفلها على صاحبهم.
        c.navTimer = setTimeout(() => {
          if (vcCalls.get(c.id) !== c) return;
          vcCallDrop(c);
          vcCallTell(c, { type: 'call_ended', callId: c.id, reason: 'closed' });
        }, 25000);
        if (c.navTimer.unref) c.navTimer.unref();
      } else if (c) {
        if (c.caller.ws === ws) vcCallWebMissed(c);
        vcCallDrop(c);
        vcSay(c.caller.ws === ws ? c.callee : c.caller, { type: 'call_ended', callId: c.id, reason: 'closed' });
      }
    } catch (e) { /* ignore */ }
    try { if (ws.fc12) { const code = ws.fc12; ws.fc12 = null; fc12.leave(code, me.id); fc12Send(code, { type: 'fc12:left', code: code, who: me.username }); } } catch (e) { /* ignore */ }
    const s = sockets.get(me.id);
    if (s) {
      s.delete(ws);
      if (s.size === 0) sockets.delete(me.id);
    }
  });
  ws.on('error', () => { /* closed by client; close handler does cleanup */ });
});

// Drop dead connections (phones going to sleep, lost networks).

// ---------- إبقاء الخدمة صاحية ----------
// خطة Railway المجانية بتنيم الخدمة بعد ٥-١٠ دقايق من غير أي ترافيك خارج، والنوم بيقطع الـWebSocket
// ويأخّر الإشعارات. فبنعمل طلب خارجي صغير على /healthz كل ٣ دقايق. أي فشل بيتسجل وبيتجاهل، ومستحيل
// يوقف العملية: مفيش throw برّه، والطلب له timeout، والتايمر unref عشان مايمنعش الخروج.
const KEEPALIVE_MS = Math.max(60000, Number(process.env.KEEPALIVE_SECONDS || 180) * 1000);
const keepaliveStats = { sent: 0, ok: 0, failed: 0, lastAt: null, lastOkAt: null, lastError: null, url: null };
let keepaliveTimer = null, keepaliveBusy = false;
function keepaliveUrl() {
  const explicit = String(process.env.KEEPALIVE_URL || '').trim();
  if (explicit) return explicit;
  const host = String(process.env.RAILWAY_PUBLIC_DOMAIN || '').trim();
  return host ? 'https://' + host + '/healthz' : null;
}
function keepaliveOnce() {
  if (keepaliveBusy) return;
  const url = keepaliveUrl();
  if (!url) return;
  keepaliveBusy = true;
  keepaliveStats.sent++;
  keepaliveStats.lastAt = Date.now();
  keepaliveStats.url = url;
  let done = false;
  const finish = (err) => {
    if (done) return;
    done = true;
    keepaliveBusy = false;
    if (err) { keepaliveStats.failed++; keepaliveStats.lastError = String((err && err.message) || err).slice(0, 120); }
    else { keepaliveStats.ok++; keepaliveStats.lastOkAt = Date.now(); keepaliveStats.lastError = null; }
  };
  try {
    const req = https.get(url, { timeout: 8000, headers: { 'user-agent': 'wasla-keepalive' } }, (res) => {
      res.resume();
      res.on('end', () => finish(null));
      res.on('error', (e) => finish(e));
    });
    req.on('timeout', () => { try { req.destroy(new Error('timeout')); } catch (e) { /* already gone */ } });
    req.on('error', (e) => finish(e));
  } catch (e) { finish(e); }
}
function startKeepalive() {
  if (keepaliveTimer) return;
  const url = keepaliveUrl();
  if (!url) { log('keepalive: مفيش عنوان خارجي (KEEPALIVE_URL أو RAILWAY_PUBLIC_DOMAIN) — متوقف'); return; }
  keepaliveTimer = setInterval(keepaliveOnce, KEEPALIVE_MS);
  if (keepaliveTimer.unref) keepaliveTimer.unref();
  const first = setTimeout(keepaliveOnce, 45000);
  if (first.unref) first.unref();
  log('keepalive: كل ' + Math.round(KEEPALIVE_MS / 1000) + ' ثانية على ' + url);
}
const heartbeat = setInterval(() => {
  for (const set of sockets.values()) for (const ws of set) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 25000);

// ---------- start ----------
const ready = ensureBot().catch(e => log('bot setup failed', e.message));
log('assistant provider', 'ZYNEX', zynexProvider.persona, 'answers', BOT_ANSWERS_ENABLED ? 'on' : 'paused', 'daily cap', BOT_DAILY_CAP);
seedGitMusic();
// One-off maintenance for the demo media that ships in music/ (see scripts/demo-media-audit.js).
// Runs only when DEMO_MEDIA_TASK is set to "audit" or "purge"; it never touches user uploads.
const demoTask = String(process.env.DEMO_MEDIA_TASK || '').trim();
if (demoTask === 'audit' || demoTask === 'purge') {
  try { require('./scripts/demo-media-audit').run({ db, dataDir: DATA_DIR, uploadDir: UPLOAD_ABS, mode: demoTask, log }); }
  catch (e) { log('demo media task failed:', e.message); }
}

function start() {
  const started = () => {
    const shownHost = !HOST || HOST === '0.0.0.0' ? 'localhost' : net.isIP(HOST) === 6 ? `[${HOST}]` : HOST;
    log(`boot pid=${process.pid} host=${require('os').hostname()} uid=${process.getuid && process.getuid()} deploy=${process.env.RAILWAY_DEPLOYMENT_ID || ''} replica=${process.env.RAILWAY_REPLICA_ID || ''}`);
    try {
      const st = fs.statSync(path.join(DATA_DIR, 'wasla.db'));
      const mi = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n').filter(l => l.includes(' /app/data ') || l.includes(' /app ')).map(l => l.split(' ').slice(4, 5).concat(l.split(' - ')[1] ? l.split(' - ')[1].split(' ').slice(0, 2) : []).join(' '));
      log(`db file: ${st.size} bytes, born ${st.birthtime.toISOString()}, modified ${st.mtime.toISOString()}; mounts: ${mi.join(' | ') || 'none for /app/data'}`);
    } catch (e) { log('db file stat failed:', e.message); }
    try { log(`data on disk: users=${db.get('SELECT COUNT(*) AS n FROM users').n} stories=${db.get('SELECT COUNT(*) AS n FROM stories').n} posts=${db.get('SELECT COUNT(*) AS n FROM posts').n} dir=${DATA_DIR}`); } catch (_) {}
    log(`وصلة شغالة على http://${shownHost}:${PORT} (db: ${db.engine}, bot: ${BOT_ENABLED ? 'on' : 'off'})`);
    // لو إرسال الإيميل مش مضبوط، التسجيل واسترجاع الباسورد بيرجعوا 503 لكل الناس الجداد.
    // بنكتبها في اللوج أول ما السيرفر يقوم، مش لما أول واحد يحاول يعمل حساب.
    if (!mailUsable()) log('تحذير: إرسال الإيميل مش مضبوط — التسجيل واسترجاع الباسورد هيترفضوا (503 mail_unavailable)');
    try { const k = getConfigKeys(); log(`config signing key: keyId=${k.keyId} publicKey=${k.publicKey}`); }
    catch (e) { log('config signing key failed: ' + (e && e.message)); }
    // نسخ الصور المصغّرة للصور القديمة: في الخلفية بعد ما السيرفر يفتح، ومابتوقفش الإقلاع.
    if (imageVariants.enabled()) {
      imageVariants.backfill(UPLOAD_ABS, log).then(r => { if (r && r.made) log('variants backfill: ' + r.made + ' من ' + r.images); })
        .catch(e => log('variants backfill failed: ' + (e && e.message)));
    }
  };
  if (HOST) server.listen(PORT, HOST, started);
  else server.listen(PORT, started);
  startKeepalive();
}
function shutdown() {
  try { const st = fs.statSync(path.join(DATA_DIR, 'wasla.db')); log(`shutting down; db ${st.size} bytes, modified ${st.mtime.toISOString()}, users=${db.get('SELECT COUNT(*) AS n FROM users').n}, wal=${fs.existsSync(path.join(DATA_DIR, 'wasla.db-wal')) ? fs.statSync(path.join(DATA_DIR, 'wasla.db-wal')).size : 'none'}`); } catch (e) { log('shutting down'); }
  clearInterval(heartbeat);
  for (const set of sockets.values()) for (const ws of set) ws.terminate();
  wss.close();
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Inactivity job. It only logs what would happen: deleting is off inside the code itself, not by an environment
// variable, so no deploy setting can remove a member's account until the owner decides what he wants.
const ACCOUNT_SWEEP = 'dry';
let sweepRunning = false;
async function accountSweep() {
  if (ACCOUNT_SWEEP === 'off' || sweepRunning) return;
  sweepRunning = true;
  try {
    const report = await accounts.runInactivitySweep(db, {
      dryRun: ACCOUNT_SWEEP !== 'on',
      sendWarning: ({ to, days }) => mail.sendWarning({ to, days }),
      onDelete: (id, files) => { removeFiles(files); closeSockets(id); },
      log: msg => log(msg),
    });
    log('account check', ACCOUNT_SWEEP, JSON.stringify(report));
  } catch (e) {
    log('account check failed');
  } finally {
    sweepRunning = false;
  }
}
if (require.main === module) {
  setTimeout(accountSweep, 60 * 1000).unref();
  setInterval(accountSweep, accounts.DAY_MS).unref();
}

// ---------- طابور الرسايل المؤجلة ----------
// مفتاح الاسترجاع بيتبعت بعد كود التأكيد بفترة، والطابور في القاعدة عشان يفضل بعد إعادة التشغيل.
// الفاصل بين كود التأكيد ومفتاح الاسترجاع: ١٣ دقيقة افتراضيًا (MAIL_RECOVERY_DELAY_MINUTES).
const MAIL_RECOVERY_DELAY_MS = Math.max(60 * 1000, Number(process.env.MAIL_RECOVERY_DELAY_MINUTES || 13) * 60 * 1000);
const MAIL_QUEUE_MS = Math.max(15 * 1000, Number(process.env.MAIL_QUEUE_MS) || 60 * 1000);
let mailQueueRunning = false;
async function mailQueueTick(nowMs) {
  const at = nowMs === undefined ? Date.now() : nowMs;
  if (mailQueueRunning) return { sent: 0, dropped: 0 };
  mailQueueRunning = true;
  const out = { sent: 0, dropped: 0 };
  try {
    const rows = db.all('SELECT id, user_id, kind, to_email, payload FROM mail_queue WHERE sent_at IS NULL AND due_at <= ? ORDER BY id LIMIT 50', at);
    for (const r of rows) {
      const u = db.get('SELECT id, email FROM users WHERE id = ?', r.user_id);
      if (!u) { db.run('DELETE FROM mail_queue WHERE id = ?', r.id); out.dropped++; continue; }
      try {
        if (r.kind === 'recovery_key') await mail.sendRecoveryKey({ to: r.to_email, key: r.payload });
        db.run('DELETE FROM mail_queue WHERE id = ?', r.id);
        out.sent++;
        log('mail queue sent ' + r.kind);
      } catch (e) {
        db.run('UPDATE mail_queue SET attempts = attempts + 1 WHERE id = ?', r.id);
        log('mail queue failed ' + r.kind + ' ' + ((e && e.code) || 'unknown'));
        const att = db.get('SELECT attempts FROM mail_queue WHERE id = ?', r.id) || {};
        if ((att.attempts || 0) >= 5) { db.run('DELETE FROM mail_queue WHERE id = ?', r.id); out.dropped++; }
      }
    }
  } catch (e) {
    log('mail queue tick failed: ' + ((e && e.message) || 'unknown'));
  } finally { mailQueueRunning = false; }
  return out;
}
if (require.main === module) {
  setTimeout(() => { mailQueueTick().catch(() => {}); }, 20 * 1000).unref();
  setInterval(() => { mailQueueTick().catch(() => {}); }, MAIL_QUEUE_MS).unref();
}

// ---------- محو الحسابات اللي لسه من غير إيميل ----------
// الموعد النهائي حدده صاحب الموقع: أي حساب لسه من غير إيميل مربوط بعده بيتمسح هو وكل اللي وراه،
// والمنشورات كمان. كل حساب بيتسجل في email_sweep_log (مين، وإيه اللي اتشال) عشان القايمة تفضل مقروءة بعد كده.
const EMAIL_SWEEP_MS = Math.max(60000, Number(process.env.MAIL_SWEEP_MS) || 5 * 60 * 1000);
// أقل عمر للحساب قبل ما يشمله المحو: حساب اتفتح في آخر نص ساعة بيتخطى في الدورة دي،
// ولو لسه من غير إيميل بعد نص ساعة بيتمسح في الدورة اللي بعدها زي أي حساب تاني.
const SWEEP_MIN_AGE_MS = Math.max(0, Number(process.env.MAIL_SWEEP_MIN_AGE_MINUTES || 30) * 60 * 1000);
// المحو مش مسلّح غير لما MAIL_SWEEP=on. افتراضيًا مقفول، عشان ميتشالش حساب قبل ما
// مسار الربط والتأكيد يتجرب على النسخة المنشورة بحساب قديم حقيقي.
const EMAIL_SWEEP_ON = String(process.env.MAIL_SWEEP || '').trim().toLowerCase() === 'on';
let emailSweepRunning = false;
let emailSweepFinished = false; // خلص في العملية دي (نسخة سريعة من صف الحالة في القاعدة)
let preSweepBackup = null;

// المحو مرة واحدة بس. أول دورة بعد الموعد بتحذف، وفي آخرها بتتسجل في email_sweep_state إنها خلصت،
// وأي دورة بعدها بتقف. من غير كده الموعد اللي عدّى بيفضل شرطه صح للأبد، فكل ٥ دقايق كان بيمسح
// أي حساب من غير إيميل هو وكل محتواه — وده مش اللي صاحب الموقع وافق عليه (وافق على محو واحد).
function emailSweepDoneAt() {
  try {
    const r = db.get('SELECT done_at FROM email_sweep_state WHERE id = 1');
    return r ? (Number(r.done_at) || 0) : null;
  } catch (e) { return null; }
}
function emailSweepAlreadyDone() {
  if (emailSweepFinished) return true;
  if (emailSweepDoneAt()) { emailSweepFinished = true; return true; }
  return false;
}
function markEmailSweepDone(report) {
  emailSweepFinished = true;
  try {
    db.run('INSERT INTO email_sweep_state (id, done_at, deadline_at, deleted, failed) VALUES (1, ?, ?, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET done_at = excluded.done_at, deadline_at = excluded.deadline_at, deleted = excluded.deleted, failed = excluded.failed',
      Date.now(), MAIL_DEADLINE_AT, report.deleted || 0, report.failed || 0);
    return true;
  } catch (e) {
    log('email sweep state write failed: ' + ((e && e.message) || 'unknown'));
    return false;
  }
}
// الموعد بيتعرض للحساب بس لو المحو لسه ممكن يحصل فعلًا: مسلّح، ولسه مخلصش، والموعد لسه جاي.
// بعد ما يخلص أو يتقفل، الشريط اللي بيقول «الحساب هيتحذف» بيختفي لأنه مش صح.
function sweepCanStillDelete() {
  try { return EMAIL_SWEEP_ON && !emailSweepAlreadyDone() && MAIL_DEADLINE_AT > Date.now(); }
  catch (e) { return false; }
}

// نسخة أمان خاصة قبل أول حذف في التشغيل: ملف جوه المجلد المحفوظ، مش بيتقدم للسيرفر، وبصلاحيات المالك بس.
// لو النسخة فشلت، مفيش حذف خالص.
function makePreSweepBackup() {
  if (preSweepBackup) return preSweepBackup;
  const dir = path.join(DATA_DIR, 'backups');
  const file = path.join(dir, 'pre-email-sweep-' + new Date().toISOString().replace(/[:.]/g, '-') + '.db');
  try {
    fs.mkdirSync(dir, { recursive: true });
    db.run('PRAGMA wal_checkpoint(FULL)');
    fs.copyFileSync(path.join(DATA_DIR, 'wasla.db'), file);
    try { fs.chmodSync(file, 0o600); } catch (e) { /* best effort */ }
    const size = fs.statSync(file).size;
    log(`email sweep backup ${file} ${size} bytes`);
    preSweepBackup = file;
    return file;
  } catch (e) {
    log('email sweep backup failed: ' + ((e && e.message) || 'unknown'));
    return null;
  }
}
function accountContentCounts(userId) {
  const n = (sql, ...args) => { try { return db.get(sql, ...args).n; } catch (e) { return 0; } };
  return {
    messages: n('SELECT COUNT(*) AS n FROM messages WHERE from_id = ? OR to_id = ?', userId, userId),
    posts: n('SELECT COUNT(*) AS n FROM posts WHERE user_id = ?', userId),
    stories: n('SELECT COUNT(*) AS n FROM stories WHERE user_id = ?', userId),
    comments: n('SELECT COUNT(*) AS n FROM post_comments WHERE user_id = ?', userId),
    groups: n('SELECT COUNT(*) AS n FROM group_members WHERE user_id = ?', userId),
    sessions: n('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', userId),
  };
}
function emailSweep(nowMs) {
  const at = nowMs === undefined ? Date.now() : nowMs;
  if (!EMAIL_SWEEP_ON) return { ran: false, off: true, deleted: 0, failed: 0 };
  // خلصت خلاص: مفيش حذف تاني مهما اتشغلت، حتى لو MAIL_SWEEP اتفتح من تاني والموعد عدّى.
  if (emailSweepAlreadyDone()) return { ran: false, done: true, deleted: 0, failed: 0 };
  if (at < MAIL_DEADLINE_AT || emailSweepRunning) return { ran: false, off: false, deleted: 0, failed: 0 };
  emailSweepRunning = true;
  const report = { ran: true, deleted: 0, failed: 0 };
  try {
    // كل حساب لسه من غير إيميل مربوط. الحسابات اللي إيميلها متأكد مش بتلمس، والبوت والحساب البديل بيتنطوا.
    const rows = db.all('SELECT id, username, pending_email, created_at FROM users WHERE email IS NULL AND is_bot = 0 ORDER BY id');
    // مفيش نسخة أمان = مفيش حذف.
    if (rows.length && !makePreSweepBackup()) {
      log('email sweep aborted: no backup');
      emailSweepRunning = false;
      return { ran: false, deleted: 0, failed: 0, aborted: 'no_backup' };
    }
    const sweepNow = Date.now();
    for (const r of rows) {
      if (SWEEP_SKIP.has(r.username)) { log('email sweep skipped ' + r.username); continue; }
      // حساب لسه في نص التسجيل: أي حساب بدأ في آخر ٣٠ دقيقة بيتخطى، عشان محدش يتقطع وهو بيأكد كوده.
      if (sweepNow - Number(r.created_at || 0) < SWEEP_MIN_AGE_MS) { report.young = (report.young || 0) + 1; log('email sweep skipped young ' + r.username); continue; }
      const counts = accountContentCounts(r.id);
      let files = 0, ok = 1, note = null;
      try { files = removeAccountData(r.id, { dropContent: true }); }
      catch (e) { ok = 0; note = String((e && e.message) || 'unknown').slice(0, 160); }
      try {
        db.run('INSERT INTO email_sweep_log (ran_at, user_id, username, pending, counts, files, ok, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          Date.now(), r.id, r.username, r.pending_email ? 1 : 0, JSON.stringify(counts), files, ok, note);
      } catch (e) { log('email sweep log failed: ' + e.message); }
      if (ok) { report.deleted++; log(`email sweep deleted ${r.username} id=${r.id} files=${files} removed=${JSON.stringify(counts)}`); }
      else { report.failed++; log(`email sweep failed ${r.username} id=${r.id}: ${note}`); }
    }
    // الدورة خلصت (حتى لو مفيش حسابات اتشالت): التسجيل ده هو اللي بيمنع أي حذف بعد كده.
    markEmailSweepDone(report);
    report.done = true;
  } catch (e) {
    log('email sweep failed: ' + ((e && e.message) || 'unknown'));
  } finally { emailSweepRunning = false; }
  return report;
}
if (require.main === module) {
  const sweepDoneAt0 = emailSweepDoneAt();
  log(`email sweep ${EMAIL_SWEEP_ON ? 'مسلّح' : 'مقفول'} (MAIL_SWEEP=${EMAIL_SWEEP_ON ? 'on' : 'off'})، الموعد ${new Date(MAIL_DEADLINE_AT).toISOString()}` + (sweepDoneAt0 ? `، خلص خلاص ${new Date(sweepDoneAt0).toISOString()} (مفيش حذف تاني)` : ''));
  setTimeout(() => { const r = emailSweep(); if (r.ran) log('email sweep', JSON.stringify(r)); }, 30 * 1000).unref();
  setInterval(() => { const r = emailSweep(); if (r.ran && (r.deleted || r.failed)) log('email sweep', JSON.stringify(r)); }, EMAIL_SWEEP_MS).unref();
}

if (require.main === module) ready.then(start);
module.exports = { app, server, start, db, emailSweep, mailQueueTick };
