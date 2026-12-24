'use strict';

// ربط حساب العضو بمساعد وصلة — إذن محدود بدل باسورد في الشات.
//
// الفكرة: العضو بيدوس «اربط حسابي»، بيكتب كلمة سره في شاشة وصلة نفسها (مش في المحادثة)،
// وبيختار الأذونات اللي يسمح بيها. بعد كده المساعد مابيعملش حاجة لوحده:
// بيجهّز الإجراء في «بطاقة» جوه الشات، والعضو هو اللي بيدوس «نفّذ».
//
// الأمان هنا مش في الكلام، في الشكل:
// - مفيش أي توكن بيطلع للعميل ولا بيتسلم حد: الإذن صف في القاعدة (bot_links)،
//   والمساعد بيقراه من السيرفر بس. مفيش حاجة تتسرق وتتحط في متصفح تاني.
// - الإجراء بيتنفّذ باسم العضو نفسه (نفس الجداول ونفس الحدود ونفس قواعد الخصوصية).
// - الإجراءات قايمة مسموحة ومحدودة: نشر/مسح بوست من بوستاته، النبذة، متابعة.
//   مفيش أي طريق منها للوحة الإدارة، ولا لتغيير إيميل/باسورد/رقم، ولا لحساب حد تاني.
// - كل إجراء بيتسجل في سجل (bot_actions) بيتعرض للعضو، وبيتلغي بربط واحد.

const { cleanBody, cleanName, validUsername } = require('./validate');

// مدة الإذن: ٩٠ يوم، بيتجدد لو العضو وافق تاني، وبيتلغي في أي وقت بضغطة.
const LINK_TTL_MS = 90 * 24 * 60 * 60 * 1000;
// البطاقة اللي مستنية تأكيد بتخلص بعد نص ساعة: الإجراء القديم مايتنفذش بعد يومين بالغلط.
const PROPOSAL_TTL_MS = 30 * 60 * 1000;
// أقصى عدد بطاقات مستنية في نفس الوقت، وأقصى عدد صفوف في سجل العرض.
const MAX_PENDING = 5;
const MAX_AUDIT_KEEP = 200;
const AUDIT_PAGE = 30;

// الإجراءات المسموحة. المعرّف هنا هو نفسه معرّف الإذن: إذن واحد لكل نوع إجراء.
// أي إجراء مش في القايمة دي بيترفض في السيرفر، حتى لو العميل بعته.
const ACTIONS = [
  { id: 'post.create', label: 'ينشر بوست نصي باسمك' },
  { id: 'post.delete', label: 'يمسح بوست من بوستاتك' },
  { id: 'profile.bio', label: 'يغيّر النبذة (البايو)' },
  { id: 'follow', label: 'يتابع أو يلغي متابعة حساب' },
  { id: 'story.create', label: 'ينشر ستوري نصي' },
  { id: 'profile.name', label: 'يغيّر اسمك الظاهر' },
];
const ACTION_IDS = ACTIONS.map((a) => a.id);
const ACTION_LABEL = new Map(ACTIONS.map((a) => [a.id, a.label]));

function install(raw) {
  // openDatabase بيبعت المحرك الخام هنا (فيه exec)، والاختبارات ممكن تبعت الغلاف (فيه run).
  const ddl = (sql) => (typeof raw.exec === 'function' ? raw.exec(sql) : raw.run(sql));
  ddl(`CREATE TABLE IF NOT EXISTS bot_links (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    scopes TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER,
    last_used_at INTEGER
  )`);
  // البطاقة اللي بتظهر في الشات: الإجراء اللي المساعد جهّزه، وحالته.
  ddl(`CREATE TABLE IF NOT EXISTS bot_action_proposals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    payload TEXT NOT NULL,
    summary TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'command',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    decided_at INTEGER,
    result TEXT
  )`);
  ddl('CREATE INDEX IF NOT EXISTS bot_action_proposals_user ON bot_action_proposals(user_id, created_at DESC)');
  ddl('CREATE INDEX IF NOT EXISTS bot_action_proposals_pending ON bot_action_proposals(status, expires_at)');
  // سجل «اللي المساعد عمله»: بيتعرض للعضو وبيفضل بعد ما البطاقة تخلص.
  ddl(`CREATE TABLE IF NOT EXISTS bot_actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    summary TEXT NOT NULL,
    status TEXT NOT NULL,
    result TEXT,
    at INTEGER NOT NULL,
    proposal_id INTEGER
  )`);
  ddl('CREATE INDEX IF NOT EXISTS bot_actions_user ON bot_actions(user_id, at DESC)');
}

function cleanScopes(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const id = String(raw || '').trim();
    if (ACTION_IDS.includes(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

function parseScopes(text) {
  try {
    const list = JSON.parse(String(text || '[]'));
    return cleanScopes(list);
  } catch (_) { return []; }
}

function linkView(row) {
  if (!row || row.revoked_at || row.expires_at <= Date.now()) return { linked: false, scopes: [] };
  const scopes = parseScopes(row.scopes);
  if (!scopes.length) return { linked: false, scopes: [] };
  return { linked: true, scopes, since: row.created_at, updatedAt: row.updated_at, expiresAt: row.expires_at };
}

// الإذن الفعّال الوحيد للعضو. صف واحد لكل عضو، ومن غير أي توكن.
function activeLink(db, userId) {
  const row = db.get('SELECT user_id, scopes, created_at, updated_at, expires_at, revoked_at, last_used_at FROM bot_links WHERE user_id = ?', userId);
  const view = linkView(row);
  return view.linked ? view : null;
}

function scopesOf(db, userId) {
  const link = activeLink(db, userId);
  return new Set(link ? link.scopes : []);
}

function hasScope(db, userId, action) {
  return scopesOf(db, userId).has(action);
}

// الموافقة: بتتحفظ بعد ما السيرفر يتأكد من كلمة السر بنفسه (مش هنا).
function grant(db, userId, scopes) {
  const list = cleanScopes(scopes);
  if (!list.length) return null;
  const now = Date.now();
  const old = db.get('SELECT created_at, revoked_at FROM bot_links WHERE user_id = ?', userId);
  // أول موافقة بتاخد تاريخ بداية جديد؛ الموافقة اللي بتزوّد أذونات بتحافظ على تاريخ البداية.
  const since = old && !old.revoked_at ? old.created_at : now;
  db.run(`INSERT INTO bot_links (user_id, scopes, created_at, updated_at, expires_at, revoked_at, last_used_at)
          VALUES (?, ?, ?, ?, ?, NULL, NULL)
          ON CONFLICT(user_id) DO UPDATE SET scopes = excluded.scopes, created_at = excluded.created_at,
            updated_at = excluded.updated_at, expires_at = excluded.expires_at, revoked_at = NULL`,
  userId, JSON.stringify(list), since, now, now + LINK_TTL_MS);
  return activeLink(db, userId);
}

// إلغاء الربط: الإذن بيتشال، وكل البطاقات المستنية بتتلغي معاه في نفس اللحظة.
function revoke(db, userId) {
  const now = Date.now();
  db.run('UPDATE bot_links SET revoked_at = ?, updated_at = ? WHERE user_id = ? AND revoked_at IS NULL', now, now, userId);
  db.run("UPDATE bot_action_proposals SET status = 'cancelled', decided_at = ? WHERE user_id = ? AND status = 'pending'", now, userId);
}

function touch(db, userId) {
  db.run('UPDATE bot_links SET last_used_at = ? WHERE user_id = ?', Date.now(), userId);
}

// ---------- تحويل الطلب لهيئة محددة ----------
// أي إجراء بيوصل من العميل أو من الموديل بيعدي من هنا الأول: مفيش إجراء بيتنفّذ
// على حمولة مش متحققة، حتى لو جاية من بطاقة قديمة.
function normalize(action, payload) {
  const id = String(action || '').trim();
  const p = payload && typeof payload === 'object' ? payload : {};
  if (id === 'post.create') {
    const body = cleanBody(p.body, 500);
    return body ? { action: id, payload: { body } } : null;
  }
  if (id === 'post.delete') {
    const postId = Number(p.postId);
    return Number.isSafeInteger(postId) && postId > 0 ? { action: id, payload: { postId } } : null;
  }
  if (id === 'profile.bio') {
    const bio = cleanBody(p.bio, 160);
    return bio ? { action: id, payload: { bio } } : null;
  }
  if (id === 'story.create') {
    const text = cleanBody(p.text, 300);
    if (!text) return null;
    const bg = Math.max(0, Math.min(5, Math.floor(Number(p.bg) || 0)));
    return { action: id, payload: { text, bg, audience: p.audience === 'followers' ? 'followers' : 'all' } };
  }
  if (id === 'profile.name') {
    const name = cleanName(p.name);
    return name ? { action: id, payload: { name } } : null;
  }
  if (id === 'follow') {
    const username = String(p.username || '').trim().toLowerCase().replace(/^@/, '');
    if (!validUsername(username)) return null;
    return { action: id, payload: { username, on: p.on !== false } };
  }
  return null;
}

function clip(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

// سطر واحد بيوصف الإجراء بالعربي، وبيتعرض في البطاقة وفي السجل.
function summarize(action, payload) {
  const p = payload || {};
  if (action === 'post.create') return 'نشر بوست: «' + clip(p.body, 90) + '»';
  if (action === 'post.delete') return 'مسح البوست رقم ' + Number(p.postId);
  if (action === 'profile.bio') return 'تغيير النبذة إلى «' + clip(p.bio, 60) + '»';
  if (action === 'follow') return (p.on === false ? 'إلغاء متابعة @' : 'متابعة @') + String(p.username || '');
  if (action === 'story.create') return 'نشر ستوري: «' + clip(p.text, 80) + '»';
  if (action === 'profile.name') return 'تغيير الاسم الظاهر إلى «' + clip(p.name, 40) + '»';
  return '';
}

// ---------- قراءة الطلب من كلام العضو ----------
// أوامر واضحة وبس: المساعد مايستنتجش إجراء من سؤال عادي. اللي مش أمر بيتعامل كسؤال.
const POST_HEADS = new Set(['انشر', 'انشر بوست', 'انشر منشور', 'بوست', 'منشور', 'اكتب بوست', 'اكتب منشور', 'post']);
const BIO_HEADS = new Set(['بايو', 'النبذة', 'نبذة', 'bio']);
const STORY_HEADS = new Set(['ستوري', 'ستورى', 'story']);

function headAndTail(text) {
  const s = String(text || '').trim();
  const m = s.match(/^([^\n:：]{1,24})[\s]*[:：][\s]*([\s\S]+)$/) || s.match(/^([^\n:：]{1,24})\n+([\s\S]+)$/);
  if (!m) return null;
  return { head: m[1].replace(/\s+/g, ' ').trim().toLowerCase(), tail: m[2].trim() };
}

function parseIntent(text) {
  const raw = String(text || '').trim();
  if (!raw || raw.length > 700) return null;
  const split = headAndTail(raw);
  if (split) {
    if (POST_HEADS.has(split.head)) return normalize('post.create', { body: split.tail });
    if (BIO_HEADS.has(split.head)) return normalize('profile.bio', { bio: split.tail });
    if (STORY_HEADS.has(split.head)) return normalize('story.create', { text: split.tail });
  }
  let m = raw.match(/^(?:امسح|احذف|delete)\s+(?:البوست|بوست|المنشور|منشور)?\s*#?(\d{1,12})\s*$/i);
  if (m) return normalize('post.delete', { postId: Number(m[1]) });
  m = raw.match(/^(?:تابع|follow)\s+@?([a-z0-9_]{3,20})\s*$/i);
  if (m) return normalize('follow', { username: m[1], on: true });
  m = raw.match(/^(?:[اأإآ]لغي\s+متابعة|unfollow)\s+@?([a-z0-9_]{3,20})\s*$/i);
  if (m) return normalize('follow', { username: m[1], on: false });
  return null;
}

// لو الموديل رجّع بلوك إجراء، بنشيله من نص الرد وبناخد الإجراء منه بعد التحقق.
// الموديل مش مصدر سلطة: البلوك بيتحوّل لبطاقة العضو بيأكدها، ومش بيتنفّذ لوحده.
const MODEL_BLOCK_RE = /\[\[ACTION:([a-z.]{3,24})\]\]\s*(\{[\s\S]{1,1200}?\})\s*\[\[\/ACTION\]\]/;

function parseModelAction(text) {
  const s = String(text || '');
  const m = s.match(MODEL_BLOCK_RE);
  if (!m) return { text: s.trim(), action: null };
  let payload = null;
  try { payload = JSON.parse(m[2]); } catch (_) { payload = null; }
  const norm = payload ? normalize(m[1], payload) : null;
  const clean = s.replace(MODEL_BLOCK_RE, '').replace(/\n{3,}/g, '\n\n').trim();
  return { text: clean, action: norm };
}

// ---------- البطاقات ----------
function expireOld(db, userId, now) {
  db.run("UPDATE bot_action_proposals SET status = 'expired', decided_at = ? WHERE user_id = ? AND status = 'pending' AND expires_at <= ?", now, userId, now);
}

function proposalView(row) {
  if (!row) return null;
  return {
    id: row.id,
    action: row.action,
    label: ACTION_LABEL.get(row.action) || '',
    summary: row.summary,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

function getProposal(db, id, userId) {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  const row = db.get('SELECT * FROM bot_action_proposals WHERE id = ? AND user_id = ?', n, userId);
  return row ? { ...row, payload: safeJson(row.payload), result: safeJson(row.result) } : null;
}

function safeJson(text) {
  try { return JSON.parse(String(text || 'null')); } catch (_) { return null; }
}

function createProposal(db, userId, action, payload, source) {
  const norm = normalize(action, payload);
  if (!norm) return null;
  const now = Date.now();
  expireOld(db, userId, now);
  // سقف البطاقات المستنية: الأقدم بيتلغي، عشان الشات مايتحوّلش لطابور أوامر.
  const pending = db.all("SELECT id FROM bot_action_proposals WHERE user_id = ? AND status = 'pending' ORDER BY id", userId);
  if (pending.length >= MAX_PENDING) {
    for (const row of pending.slice(0, pending.length - MAX_PENDING + 1)) {
      db.run("UPDATE bot_action_proposals SET status = 'cancelled', decided_at = ? WHERE id = ?", now, row.id);
    }
  }
  const info = db.run(
    'INSERT INTO bot_action_proposals (user_id, action, payload, summary, source, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    userId, norm.action, JSON.stringify(norm.payload), summarize(norm.action, norm.payload), String(source || 'command').slice(0, 16), 'pending', now, now + PROPOSAL_TTL_MS
  );
  return getProposal(db, Number(info.lastInsertRowid), userId);
}

// الحسم مرة واحدة بس: التحديث مشروط بالحالة، فدوستين ورا بعض ماينفذوش الإجراء مرتين.
function decide(db, id, userId, status, result) {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) return false;
  const info = db.run(
    "UPDATE bot_action_proposals SET status = ?, decided_at = ?, result = ? WHERE id = ? AND user_id = ? AND status = 'pending'",
    status, Date.now(), result ? JSON.stringify(result) : null, n, userId
  );
  return Number(info.changes) > 0;
}

// الحجز قبل التنفيذ: البطاقة بتتحول لـ«بتتنفّذ» بحسم واحد بس، فدوستين ورا بعض
// (أو جهازين) ماينفذوش الإجراء مرتين. أي فشل بعد كده بيقفل البطاقة بحالتها الحقيقية.
function claim(db, id, userId) {
  const now = Date.now();
  const info = db.run(
    "UPDATE bot_action_proposals SET status = 'running', decided_at = ? WHERE id = ? AND user_id = ? AND status = 'pending' AND expires_at > ?",
    now, Number(id), userId, now
  );
  return Number(info.changes) > 0;
}

function finish(db, id, userId, status, result) {
  db.run(
    "UPDATE bot_action_proposals SET status = ?, result = ? WHERE id = ? AND user_id = ? AND status = 'running'",
    status, result ? JSON.stringify(result) : null, Number(id), userId
  );
}

function pendingFor(db, userId) {
  expireOld(db, userId, Date.now());
  return db.all("SELECT * FROM bot_action_proposals WHERE user_id = ? AND status = 'pending' ORDER BY id DESC", userId).map(proposalView);
}

function record(db, { userId, action, summary, status, result, proposalId }) {
  db.run(
    'INSERT INTO bot_actions (user_id, action, summary, status, result, at, proposal_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    userId, String(action || ''), String(summary || ''), String(status || 'done'), result ? JSON.stringify(result) : null, Date.now(), proposalId || null
  );
  // السجل بيفضل صغير: آخر ٢٠٠ إجراء لكل عضو وبس.
  db.run(`DELETE FROM bot_actions WHERE user_id = ? AND id NOT IN (
    SELECT id FROM bot_actions WHERE user_id = ? ORDER BY id DESC LIMIT ${MAX_AUDIT_KEEP})`, userId, userId);
}

function recentActions(db, userId, limit = AUDIT_PAGE) {
  const n = Math.max(1, Math.min(AUDIT_PAGE, Number(limit) || AUDIT_PAGE));
  return db.all('SELECT id, action, summary, status, result, at, proposal_id FROM bot_actions WHERE user_id = ? ORDER BY id DESC LIMIT ?', userId, n)
    .map((row) => ({ id: row.id, action: row.action, label: ACTION_LABEL.get(row.action) || '', summary: row.summary, status: row.status, result: safeJson(row.result), at: row.at, proposalId: row.proposal_id }));
}

module.exports = {
  ACTIONS, ACTION_IDS, LINK_TTL_MS, PROPOSAL_TTL_MS, MAX_PENDING,
  install, cleanScopes, activeLink, scopesOf, hasScope, grant, revoke, touch,
  normalize, summarize, parseIntent, parseModelAction,
  createProposal, getProposal, proposalView, decide, claim, finish, pendingFor,
  record, recentActions,
};
