'use strict';
// Sends the 6-digit codes. Three ways, first one that is configured wins:
//   1. Brevo (HTTPS API, works on hosts that block SMTP such as Railway): BREVO_API_KEY + MAIL_FROM
//   2. Gmail SMTP with an app password: GMAIL_USER + GMAIL_APP_PASSWORD
//   3. Console: the code is written to the server log (local testing only)
// In production with neither set, sending is refused (see README).
const nodemailer = require('nodemailer');

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_TIMEOUT_MS = 12000;

let transport = null;
function brevoConfigured() {
  return !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
}
function gmailConfigured() {
  return !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}
function configured() {
  return brevoConfigured() || gmailConfigured();
}
// Which sender a code would use right now: 'brevo', 'gmail' or 'console'.
function mode() {
  if (brevoConfigured()) return 'brevo';
  if (gmailConfigured()) return 'gmail';
  return 'console';
}
function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    });
  }
  return transport;
}

// Error codes never carry the provider's raw text: the server logs a short code, the browser gets a plain Arabic message.
function mailError(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

async function sendBrevo({ to, subject, text }) {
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
      }),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw mailError(e && e.name === 'AbortError' ? 'brevo_timeout' : 'brevo_network');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw mailError('brevo_http_' + res.status);
  return true;
}

// Sends a 6-digit code. Resolves with the mode used; rejects with an Error whose .code says why.
async function sendCode({ to, code, purpose, log }) {
  const what = purpose === 'link' ? 'ربط الجيميل بحسابك' : 'استعادة كلمة السر';
  const subject = `وصلة: كود ${what}`;
  const text = `كود التأكيد: ${code}\nالكود صالح لمدة 10 دقايق. لو مش انت اللي طلبته، اتجاهل الرسالة.`;
  const m = mode();
  if (m === 'brevo') {
    await sendBrevo({ to, subject, text });
    return 'brevo';
  }
  if (m === 'gmail') {
    try {
      await getTransport().sendMail({ from: `وصلة <${process.env.GMAIL_USER}>`, to, subject, text });
    } catch (e) {
      throw mailError('gmail_' + (e && (e.code || e.responseCode) ? String(e.code || e.responseCode) : 'failed'));
    }
    return 'gmail';
  }
  // Production without a sender must not pretend a code was sent.
  if (process.env.NODE_ENV === 'production') throw mailError('not_configured');
  if (log) log(`[وصلة - وضع الكونسول] كود ${what}: ${code} (صالح 10 دقايق)`);
  return 'console';
}

module.exports = { configured, mode, sendCode, mailError };
