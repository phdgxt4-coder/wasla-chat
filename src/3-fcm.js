'use strict';
// إرسال FCM HTTP v1 لتطبيق أندرويد (مكالمات). رسايل data بس، أولوية عالية.
// مفتاح حساب الخدمة بييجي من متغير بيئة ومش بيتخزن في الريبو ولا في الداتابيز.
const crypto = require('crypto');
const fs = require('fs');

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
// العنوانين دول بيتغيّروا في الاختبارات بس (سيرفر FCM وهمي محلي)، ومش بيتلمسوا في الإنتاج.
const tokenUrl = () => process.env.FCM_OAUTH_URL || 'https://oauth2.googleapis.com/token';
const sendUrl = (pid) => process.env.FCM_SEND_URL || `https://fcm.googleapis.com/v1/projects/${pid}/messages:send`;

function parseKey(raw) {
  if (!raw) return null;
  let txt = String(raw).trim();
  if (!txt.startsWith('{')) {
    try { txt = Buffer.from(txt, 'base64').toString('utf8').trim(); } catch (e) { return null; }
  }
  let o;
  try { o = JSON.parse(txt); } catch (e) { return null; }
  if (!o || o.type !== 'service_account' || !o.client_email || !o.private_key || !o.project_id) return null;
  return {
    project_id: String(o.project_id),
    client_email: String(o.client_email),
    private_key: String(o.private_key).replace(/\\n/g, '\n'),
  };
}

let account = null;
let source = '';
function init(log) {
  // FIREBASE_SA_JSON هو نفس المتغير اللي النسخ الاحتياطي بيستخدمه على Railway (نفس المشروع)،
  // فلو مفيش متغير مخصص للمكالمات بنستخدمه هو.
  let a = parseKey(process.env.FCM_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SA_JSON || '');
  let from = a ? 'env' : '';
  if (!a) {
    const p = process.env.FCM_SERVICE_ACCOUNT_FILE || process.env.GOOGLE_APPLICATION_CREDENTIALS || '';
    if (p) { try { a = parseKey(fs.readFileSync(p, 'utf8')); from = a ? 'file' : ''; } catch (e) { a = null; } }
  }
  account = a;
  source = from;
  if (log) {
    if (a) log('fcm: ' + a.client_email + ' (' + a.project_id + ') من ' + from);
    else log('fcm: مفيش مفتاح حساب خدمة، إشعارات المكالمات مقفولة');
  }
  return !!a;
}

const b64u = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let cached = { token: '', until: 0 };
let lastSend = null;
async function accessToken() {
  if (cached.token && Date.now() < cached.until - 60000) return cached.token;
  const iat = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss: account.client_email, scope: SCOPE, aud: tokenUrl(), iat, exp: iat + 3600 }));
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + body).sign(account.private_key);
  const jwt = head + '.' + body + '.' + b64u(sig);
  const form = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt });
  const r = await fetch(tokenUrl(), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form });
  const text = await r.text();
  if (!r.ok) throw new Error('oauth ' + r.status + ' ' + text.slice(0, 160));
  const j = JSON.parse(text);
  if (!j.access_token) throw new Error('oauth: no access_token');
  cached = { token: j.access_token, until: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return cached.token;
}

// رسالة data بس. كل القيم نصوص لأن FCM مايقبلش غير كده.
function messageFor(token, data, opts) {
  const o = opts || {};
  const msg = { token: String(token), data: {} };
  for (const k of Object.keys(data || {})) {
    const v = data[k];
    if (v === null || v === undefined) continue;
    msg.data[k] = String(v);
  }
  // ttl 0 مقصودة (رسالة إلغاء لازم تتبعت حالًا أو تترمي)، فمينفعش || 60 هنا
  const ttlIn = o.ttlSeconds === undefined || o.ttlSeconds === null ? 60 : Number(o.ttlSeconds);
  msg.android = {
    priority: o.priority === 'normal' ? 'normal' : 'high',
    ttl: String(Math.max(0, Number.isFinite(ttlIn) ? ttlIn : 60)) + 's',
  };
  if (o.collapseKey) msg.android.collapse_key = String(o.collapseKey).slice(0, 100);
  return msg;
}

function deadCode(status, body) {
  const b = String(body || '');
  if (status === 404) return true;
  if (status === 400 && /UNREGISTERED|INVALID_ARGUMENT|registration token is not a valid/i.test(b)) return true;
  return false;
}

async function sendOne(token, at, data, opts) {
  const r = await fetch(sendUrl(account.project_id), {
    method: 'POST',
    headers: { authorization: 'Bearer ' + at, 'content-type': 'application/json' },
    body: JSON.stringify({ message: messageFor(token, data, opts) }),
  });
  const text = await r.text();
  const code = r.ok ? null : deadCode(r.status, text);
  // آخر نتيجة إرسال — من غير التوكن ولا أي سر، عشان /healthz يقول إن FCM قبل الرسالة ولا لأ.
  lastSend = { at: Date.now(), ok: r.ok, status: r.status, code };
  if (r.ok) return { token, ok: true };
  return { token, ok: false, status: r.status, dead: code, error: text.slice(0, 160) };
}

// بيرجع { sent, dead[], failed[] } — والميت بيتشال من الجدول بره.
async function send(tokens, data, opts) {
  const list = (tokens || []).filter(Boolean);
  const out = { sent: 0, dead: [], failed: [] };
  if (!account || !list.length) return out;
  const at = await accessToken();
  const results = await Promise.all(list.map((t) => sendOne(t, at, data, opts).catch((e) => ({ token: t, ok: false, status: 0, dead: false, error: String((e && e.message) || e).slice(0, 160) }))));
  for (const r of results) {
    if (r.ok) out.sent++;
    else if (r.dead) out.dead.push(r.token);
    else out.failed.push(r);
  }
  return out;
}

module.exports = { init, send, parseKey, messageFor, accessToken, isOn: () => !!account, projectId: () => (account && account.project_id) || '', source: () => source, lastSend: () => lastSend };

