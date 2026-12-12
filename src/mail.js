'use strict';
// Sends the 6-digit codes. Four ways, first one that is configured wins:
//   1. HTTPS APIs (work on hosts that block SMTP such as Railway), first configured wins:
//      Resend: RESEND_API_KEY + MAIL_FROM | Brevo: BREVO_API_KEY + MAIL_FROM | SendGrid: SENDGRID_API_KEY + MAIL_FROM
//      SMTP2GO: SMTP2GO_API_KEY + MAIL_FROM | Mailjet: MAILJET_CREDENTIALS (API_KEY:SECRET_KEY) أو MAILJET_API_KEY + MAILJET_SECRET_KEY، مع MAIL_FROM
//   2. Gmail API over HTTPS with OAuth: GMAIL_API_CLIENT_ID + GMAIL_API_CLIENT_SECRET + GMAIL_API_REFRESH_TOKEN
//      (GMAIL_API_FROM optional، الافتراضي MAIL_FROM). بيشتغل على استضافة بتقفل SMTP زي Railway.
//   3. Any SMTP server: SMTP_HOST + SMTP_USER + SMTP_PASS (SMTP_PORT default 587, MAIL_FROM optional)
//   4. Gmail SMTP with an app password: GMAIL_USER + GMAIL_APP_PASSWORD (older setting, kept working)
//   4. Console: the code is written to the server log (local testing only)
// In production with none of these set, sending is refused (see README).
const nodemailer = require('nodemailer');
const template = require('./mail-template');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_TIMEOUT_MS = 12000;
// مزوّدان بديلان بالـAPI على HTTPS: بيقبلوا مرسل واحد موثّق من غير دومين، ومحتاجين مفتاح واحد بس.
const SENDGRID_URL = 'https://api.sendgrid.com/v3/mail/send';
const SMTP2GO_URL = 'https://api.smtp2go.com/v3/email/send';
const MAILJET_URL = 'https://api.mailjet.com/v3.1/send';
// Resend: نفس شكل SendGrid (HTTPS + Bearer)، والـbase قابل للتغيير عشان الاختبار المحلي
// يوجّه الطلبات على سيرفر وهمي بدل ما يبعت إيميل حقيقي.
const resendUrl = () => String(process.env.RESEND_API_BASE || 'https://api.resend.com').replace(/\/+$/, '') + '/emails';
const GMAIL_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const API_TIMEOUT_MS = 12000;

const transports = {};
// آخر مرة فشلت فيها الشبكة على SMTP: بنمنع المحاولات لمدة قصيرة عشان الواجهة ما تستناش 10 ثواني كل مرة.
const NET_DOWN_MS = 5 * 60 * 1000;
const netDown = { until: 0 };
function brevoConfigured() {
  return !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
}
function sendgridConfigured() {
  return !!(process.env.SENDGRID_API_KEY && process.env.MAIL_FROM);
}
function smtp2goConfigured() {
  return !!(process.env.SMTP2GO_API_KEY && process.env.MAIL_FROM);
}
// Mailjet: إما متغيرين منفصلين، أو متغير واحد بالشكل API_KEY:SECRET_KEY — عشان السر يتخزن ويتملى
// كقيمة واحدة من الڤولت من غير ما حد يقراه.
function mjCreds() {
  const both = String(process.env.MAILJET_CREDENTIALS || '').trim();
  if (both.includes(':')) {
    const i = both.indexOf(':');
    return { key: both.slice(0, i).trim(), secret: both.slice(i + 1).trim() };
  }
  return { key: String(process.env.MAILJET_API_KEY || '').trim(), secret: String(process.env.MAILJET_SECRET_KEY || '').trim() };
}
function resendConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
}
function mailjetConfigured() {
  const c = mjCreds();
  return !!(c.key && c.secret && process.env.MAIL_FROM);
}
// Gmail API بالـOAuth على HTTPS: المسار الوحيد اللي بيشتغل على استضافة بتقفل منافذ SMTP (زي Railway)،
// وبيرسل من حساب جيميل صاحبه نفسه، فالميل بيعدّي SPF/DKIM بتوع جوجل بدل ما يتبعت باسم نطاق مش ملكه.
function gmailApiConfigured() {
  return !!(process.env.GMAIL_API_CLIENT_ID && process.env.GMAIL_API_CLIENT_SECRET && process.env.GMAIL_API_REFRESH_TOKEN);
}
function smtpConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}
function gmailConfigured() {
  return !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}
function configured() {
  return resendConfigured() || brevoConfigured() || sendgridConfigured() || smtp2goConfigured() || mailjetConfigured() || gmailApiConfigured() || smtpConfigured() || gmailConfigured();
}
// Which sender a code would use right now: 'brevo', 'smtp', 'gmail' or 'console'.
function mode() {
  // MAIL_PROVIDER=brevo|smtp|gmail forces one when more than one is set up, so switching providers
  // never needs deleting the old keys (Brevo stays configured but unused).
  const forced = String(process.env.MAIL_PROVIDER || '').trim().toLowerCase();
  // Gmail API (OAuth على HTTPS) بيكسب على كل مسارات SMTP والمسارات القديمة: هو الوحيد اللي بيشتغل
  // على استضافة بتقفل SMTP، وبيتبعت من حساب جيميل صاحبه. بيتفعّل بس لما التلات متغيرات بتوعه موجودين،
  // فمسارات الإرسال القديمة بتفضل شغالة زي ما هي لو اتشالت أو فشلت.
  // Resend هو المزوّد الحالي لإيميلات التحقق/إعادة التعيين: بيكسب على كل المسارات التانية
  // (Gmail API وBrevo وMailjet) حتى لو مفاتيحها لسه موجودة على السيرفر، عشان التبديل يتم
  // بمفتاح واحد من غير ما نمسح إعدادات قديمة.
  if (resendConfigured()) return 'resend';
  if (gmailApiConfigured()) return 'gmail_api';
  // Mailjet هو المزوّد الحالي: بيكسب على مسارات brevo/gmail القديمة حتى لو MAIL_PROVIDER لسه مكتوب عليها،
  // عشان تبديل المزوّد يتم بمفتاح واحد من غير ما نلمس متغيرات تانية.
  if (mailjetConfigured()) return 'mailjet';
  // SMTP2GO كمان مزوّد HTTPS بمفتاح: بيكسب على مسار جيميل القديم حتى لو MAIL_PROVIDER لسه مكتوب عليه،
  // عشان مفتاح واحد يكفي لتبديل المزوّد (وجيميل محجوب على الاستضافة أصلاً).
  if (smtp2goConfigured()) return 'smtp2go';
  if (forced === 'resend' && resendConfigured()) return 'resend';
  if (forced === 'brevo' && brevoConfigured()) return 'brevo';
  if (forced === 'sendgrid' && sendgridConfigured()) return 'sendgrid';
  if (forced === 'smtp2go' && smtp2goConfigured()) return 'smtp2go';
  if (forced === 'mailjet' && mailjetConfigured()) return 'mailjet';
  if (forced === 'smtp' && smtpConfigured()) return 'smtp';
  if (forced === 'gmail' && gmailConfigured()) return 'gmail';
  if (resendConfigured()) return 'resend';
  if (brevoConfigured()) return 'brevo';
  if (sendgridConfigured()) return 'sendgrid';
  if (smtp2goConfigured()) return 'smtp2go';
  if (mailjetConfigured()) return 'mailjet';
  if (smtpConfigured()) return 'smtp';
  if (gmailConfigured()) return 'gmail';
  return 'console';
}
function getTransport(kind) {
  if (!transports[kind]) {
    if (kind === 'smtp') {
      const port = Number(process.env.SMTP_PORT) || 587;
      transports[kind] = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        connectionTimeout: 12000,
        greetingTimeout: 12000,
      });
    } else if (kind === 'gmail587') {
      // بعض الاستضافات (Railway منها) بتقفل 465؛ بنجرب 587/STARTTLS كخطة تانية بنفس المهلة القصيرة.
      transports[kind] = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 8000,
      });
    } else {
      // من غير مهل، أي شبكة سادة بتسيب الطلب معلق دقيقتين والواجهة بتفضل مستنية. المهلة القصيرة بترجّع خطأ بسرعة.
      transports[kind] = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: Number(process.env.GMAIL_PORT) || 465,
        secure: (Number(process.env.GMAIL_PORT) || 465) === 465,
        auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 8000,
      });
    }
  }
  return transports[kind];
}

// آخر نتيجة إرسال، عشان لوحة التشخيص تقدر تقول سبب الفشل من غير ما تسرب أي مفتاح.
let lastAccepted = '';
const last = { code: null, at: null, ok: null };
function lastError() { return { code: last.code, at: last.at, ok: last.ok, detail: last.detail || null }; }

// The health page is public, so the provider's words are cleaned first: no address, no key, no token.
function scrub(text) {
  return String(text)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[address]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
}

// Error codes never carry the provider's raw text: the server logs a short code, the browser gets a plain Arabic message.
function mailError(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

// POST على HTTPS بمهلة: نفس فكرة بريفو، بس بمزوّد تاني. الخطأ بيرجع بكود قصير + كلام المزوّد بعد التنقية.
async function postJson(url, headers, body, tag) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, headers), body: JSON.stringify(body), signal: ctrl.signal });
  } catch (e) {
    throw mailError(e && e.name === 'AbortError' ? tag + '_timeout' : tag + '_network');
  } finally { clearTimeout(timer); }
  if (!res.ok) {
    let detail = '';
    try { detail = scrub(String(await res.text())).slice(0, 240); } catch (_) {}
    last.detail = detail;
    throw mailError(tag + '_http_' + res.status);
  }
  // المزوّد ردّ 2xx: بناخد كلامه هو (الحالة ورقم الرسالة) عشان يبان في التشخيص إن الإرسال قبل.
  let reply = null;
  try { reply = await res.json(); } catch (_) {}
  return reply || true;
}
async function sendSendgrid({ to, subject, text, html }) {
  return postJson(SENDGRID_URL, { authorization: 'Bearer ' + process.env.SENDGRID_API_KEY }, {
    personalizations: [{ to: [{ email: to }] }],
    from: { email: process.env.MAIL_FROM, name: 'وصلة' },
    subject,
    content: [{ type: 'text/plain', value: text }].concat(html ? [{ type: 'text/html', value: html }] : []),
  }, 'sendgrid');
}
// ترميز الهيدرز: الموضوع عربي، فلازم encoded-word عشان السيرفرات ما ترفضهوش.
function encodeHeader(value) {
  const s = String(value == null ? '' : value);
  return /^[\x20-\x7E]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=';
}
function base64Lines(buf) {
  return Buffer.from(buf).toString('base64').replace(/(.{76})/g, '$1\r\n');
}
// رسالة MIME كاملة (نص + HTML) بترميز base64، جاهزة لـ raw في Gmail API.
function buildGmailRaw({ from, to, subject, text, html }) {
  const boundary = 'wasla-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const head = [
    'From: ' + encodeHeader('وصلة') + ' <' + from + '>',
    'To: ' + to,
    'Subject: ' + encodeHeader(subject),
    'Date: ' + new Date().toUTCString(),
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="' + boundary + '"',
  ];
  const parts = [
    '--' + boundary,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(Buffer.from(String(text || ''), 'utf8')),
  ];
  if (html) {
    parts.push(
      '--' + boundary,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      base64Lines(Buffer.from(String(html), 'utf8'))
    );
  }
  parts.push('--' + boundary + '--', '');
  const raw = head.concat([''], parts).join('\r\n');
  return Buffer.from(raw, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// الريفريش توكن بيتبدل بـaccess token كل مرة؛ جوجل بتقصّ الريفريش توكن بعد 7 أيام لو التطبيق لسه في وضع Testing،
// ووقتها الرد بيبقى invalid_grant وبنطلّع كود واضح عشان التشخيص يقول السبب بدل "فشل غير معروف".
async function gmailAccessToken() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(GMAIL_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: process.env.GMAIL_API_CLIENT_ID,
        client_secret: process.env.GMAIL_API_CLIENT_SECRET,
        refresh_token: process.env.GMAIL_API_REFRESH_TOKEN,
      }).toString(),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw mailError(e && e.name === 'AbortError' ? 'gmail_api_token_timeout' : 'gmail_api_token_network');
  } finally { clearTimeout(timer); }
  let body = null;
  try { body = await res.json(); } catch (_) {}
  if (!res.ok || !body || !body.access_token) {
    const reason = body && body.error ? String(body.error) : '';
    if (reason === 'invalid_grant') throw mailError('gmail_api_token_invalid');
    last.detail = scrub(reason || 'token_http_' + res.status).slice(0, 240);
    throw mailError('gmail_api_token_http_' + res.status);
  }
  return body.access_token;
}
async function sendGmailApi({ to, subject, text, html }) {
  const token = await gmailAccessToken();
  const from = process.env.GMAIL_API_FROM || process.env.MAIL_FROM || process.env.GMAIL_USER;
  const raw = buildGmailRaw({ from, to, subject, text, html });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(GMAIL_SEND_URL, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ raw }),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw mailError(e && e.name === 'AbortError' ? 'gmail_api_timeout' : 'gmail_api_network');
  } finally { clearTimeout(timer); }
  if (!res.ok) {
    let detail = '';
    try { detail = scrub(String(await res.text())).slice(0, 240); } catch (_) {}
    last.detail = detail;
    throw mailError('gmail_api_http_' + res.status);
  }
  let reply = null;
  try { reply = await res.json(); } catch (_) {}
  // الهوية اللي جوجل رجّعتها بتحفظ في التشخيص إن الرسالة اتقبلت فعلًا، مش إن الطلب عدّى بس.
  lastAccepted = 'gmail_api id=' + ((reply && reply.id) || 'accepted');
  return reply || true;
}
async function sendResend({ to, subject, text, html }) {
  const r = await postJson(resendUrl(), { authorization: 'Bearer ' + process.env.RESEND_API_KEY }, {
    from: 'وصلة <' + process.env.MAIL_FROM + '>',
    to: [to],
    subject,
    text,
    html: html || undefined,
  }, 'resend');
  const id = r && r.id;
  lastAccepted = 'resend accepted' + (id ? ' id=' + id : '');
  return r;
}
async function sendMailjet({ to, subject, text, html }) {
  const mjc = mjCreds();
  const auth = Buffer.from(mjc.key + ':' + mjc.secret).toString('base64');
  const r = await postJson(MAILJET_URL, { authorization: 'Basic ' + auth }, {
    Messages: [{
      From: { Email: process.env.MAIL_FROM, Name: 'وصلة' },
      To: [{ Email: to }],
      Subject: subject,
      TextPart: text,
      HTMLPart: html || undefined,
    }],
  }, 'mailjet');
  const msg = (r && r.Messages && r.Messages[0]) || {};
  const id = msg.To && msg.To[0] && msg.To[0].MessageID;
  lastAccepted = 'mailjet ' + (msg.Status || 'accepted') + (id ? ' id=' + id : '');
  return r;
}
async function sendSmtp2go({ to, subject, text, html }) {
  const r = await postJson(SMTP2GO_URL, {}, {
    api_key: process.env.SMTP2GO_API_KEY,
    sender: process.env.MAIL_FROM,
    to: [to],
    subject,
    text_body: text,
    html_body: html || undefined,
  }, 'smtp2go');
  // SMTP2GO بيرد 200 حتى وهو رافض الرسالة (مرسل مش متأكد مثلًا)؛ الحكم على data.succeeded مش على كود الرد،
  // وإلا التطبيق يقول للمستخدم الكود اتبعت ومفيش حاجة خرجت من المزوّد.
  const d = (r && r.data) || {};
  if (!Number(d.succeeded || 0)) {
    const f = (d.failures && d.failures[0]) || {};
    last.detail = scrub(String(f.error || d.error || 'smtp2go_rejected')).slice(0, 240);
    throw mailError('smtp2go_rejected');
  }
  lastAccepted = 'smtp2go id=' + (d.email_id || 'accepted');
  return r;
}

async function sendBrevo({ to, subject, text, html }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), BREVO_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'وصلة', email: process.env.MAIL_FROM },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html || undefined,
      }),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw mailError(e && e.name === 'AbortError' ? 'brevo_timeout' : 'brevo_network');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // Brevo's own words, short and without any header: it says whether it is the key, the sender or the account.
    let detail = '';
    try { detail = scrub(String(await res.text())).slice(0, 240); } catch (_) {}
    last.detail = detail;
    throw mailError('brevo_http_' + res.status);
  }
  return true;
}

// Delivers one plain-text email with the first configured sender. Resolves with the mode used; rejects with an Error whose .code says why.
async function deliverInner({ to, subject, text, html, onConsole }) {
  const m = mode();
  if (m === 'brevo') {
    await sendBrevo({ to, subject, text, html });
    return 'brevo';
  }
  if (m === 'sendgrid') {
    await sendSendgrid({ to, subject, text, html });
    return 'sendgrid';
  }
  if (m === 'smtp2go') {
    await sendSmtp2go({ to, subject, text, html });
    return 'smtp2go';
  }
  if (m === 'resend') {
    await sendResend({ to, subject, text, html });
    return 'resend';
  }
  if (m === 'mailjet') {
    await sendMailjet({ to, subject, text, html });
    return 'mailjet';
  }
  if (m === 'gmail_api') {
    await sendGmailApi({ to, subject, text, html });
    return 'gmail_api';
  }
  if (m === 'smtp' || m === 'gmail') {
    const from = m === 'smtp'
      ? (process.env.MAIL_FROM || process.env.SMTP_USER)
      : process.env.GMAIL_USER;
    // جيميل: 465 الأول، ولو الشبكة سدّت (مش بيانات غلط) بنجرب 587 قبل ما نستسلم.
    // شبكة سادة (مش بيانات غلط): بنفتكرها 5 دقايق ونفشل فورًا بدل ما كل محاولة تكلّف 10 ثواني.
    if (m === 'gmail' && netDown.until > Date.now()) throw mailError('gmail_unreachable');
    const tries = m === 'gmail' ? ['gmail', 'gmail587'] : ['smtp'];
    let lastErr = null;
    for (const kind of tries) {
      try {
        await getTransport(kind).sendMail({ from: `وصلة <${from}>`, to, subject, text, html: html || undefined });
        return m;
      } catch (e) {
        lastErr = e;
        const raw = String((e && (e.code || e.responseCode)) || 'failed');
        // EAUTH / بيانات غلط: مفيش فايدة من بورت تاني. الشبكة السادة بس هي اللي بتستاهل محاولة تانية.
        const network = /^(ETIMEDOUT|ESOCKET|ECONNECTION|ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|EDNS)$/.test(raw);
        if (!(m === 'gmail' && kind === 'gmail' && network)) break;
      }
    }
    const raw = String((lastErr && (lastErr.code || lastErr.responseCode)) || 'failed');
    if (m === 'gmail' && /^(ETIMEDOUT|ESOCKET|ECONNECTION|ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|EDNS)$/.test(raw)) netDown.until = Date.now() + NET_DOWN_MS;
    const code = m + '_' + raw;
    last.code = code; last.at = Date.now(); last.ok = null;
    throw mailError(code);
  }
  // Production without a sender must not pretend a message was sent.
  if (process.env.NODE_ENV === 'production') { last.code = 'not_configured'; last.at = Date.now(); throw mailError('not_configured'); }
  // Logged right away (before any await) so the code is in the server log as soon as the request is answered.
  if (onConsole) onConsole();
  return 'console';
}

// One place that remembers how the last send went, so the diagnostics page can name the failure.
async function deliver(opts) {
  try {
    lastAccepted = '';
    const used = await deliverInner(opts);
    // النجاح بيتسجل بالوقت والتفاصيل كمان، مش الفشل بس: عشان التشخيص يبان فيه إن آخر إرسال عدّى.
    last.ok = Date.now(); last.at = Date.now(); last.code = null; last.detail = lastAccepted || ('ok:' + used);
    return used;
  } catch (e) {
    last.code = (e && e.code) || 'unknown'; last.at = Date.now(); last.ok = null;
    throw e;
  }
}

// Sends a 6-digit code. Resolves with the mode used; rejects with an Error whose .code says why.
async function sendCode({ to, code, purpose, log, link }) {
  const what = purpose === 'link' ? 'ربط الإيميل بحسابك' : 'استعادة كلمة السر';
  // الشكل كله في mail-template.js؛ هنا بناخد العنوان والنص والـ HTML وبنبعته.
  const mail = template.codeEmail({ code, purpose, minutes: 10, link });
  return deliver({ to, subject: mail.subject, text: mail.text, html: mail.html, onConsole: () => { if (log) log(`[وصلة - وضع الكونسول] كود ${what}: ${code} (صالح 10 دقايق)` + (link ? ` رابط ${what}: ${link}` : '')); } });
}

// Warning that an inactive account will be deleted. Sent once per inactive period.
async function sendWarning({ to, days }) {
  const mail = template.noticeEmail({
    title: 'حسابك محتاج زيارتك',
    line: `حسابك في وصلة متفتحش من فترة. افتح التطبيق عشان يفضل محفوظ زي ما هو.`,
    footerNote: 'لو مش انت صاحب الحساب، اتجاهل الرسالة.',
  });
  return deliver({ to, subject: mail.subject, text: mail.text, html: mail.html });
}

// مفتاح استرجاع المحادثات: بيتبعت وخلاص. السيرفر مابيخزنهوش ولا بيطبعه، ومابيفضلش في الذاكرة بعده.
async function sendRecoveryKey({ to, key }) {
  const mail = template.recoveryEmail({ key });
  return deliver({ to, subject: mail.subject, text: mail.text, html: mail.html });
}

module.exports = { configured, mode, sendCode, sendRecoveryKey, sendWarning, mailError, lastError };
