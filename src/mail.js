'use strict';
// Gmail sending through nodemailer (Gmail SMTP with an app password).
// If GMAIL_USER or GMAIL_APP_PASSWORD is not set, the code is written to the server log instead (console mode).
const nodemailer = require('nodemailer');

let transport = null;
function configured() {
  return !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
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

// Sends a 6-digit code. Returns the mode used ('gmail' or 'console').
async function sendCode({ to, code, purpose, log }) {
  const what = purpose === 'link' ? 'ربط الجيميل بحسابك' : 'استعادة كلمة السر';
  if (!configured()) {
    log(`[وصلة - وضع الكونسول] كود ${what}: ${code} (صالح 10 دقايق)`);
    return 'console';
  }
  await getTransport().sendMail({
    from: `وصلة <${process.env.GMAIL_USER}>`,
    to,
    subject: `وصلة: كود ${what}`,
    text: `كود التأكيد: ${code}\nالكود صالح لمدة 10 دقايق. لو مش انت اللي طلبته، اتجاهل الرسالة.`,
  });
  return 'gmail';
}

module.exports = { configured, sendCode };
