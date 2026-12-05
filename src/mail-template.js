'use strict';
// ============================================================================
// قالب إيميلات وصلة — الملف ده هو اللي بيتغيّر لوحده لما يتغيّر التصميم.
// أي قالب جديد لازم يرجّع نفس الشكل: { subject, text, html } وخلاص؛ كود الإرسال
// في mail.js مش بيعرف أي حاجة عن الشكل.
// الأماكن اللي بتتبدل: {{CODE}} الكود، {{TITLE}} عنوان الرسالة، {{LINE}} سطر الشرح،
// {{MINUTES}} مدة الصلاحية، {{YEAR}} السنة.
// ============================================================================

const BRAND = 'وصلة';
const CREDIT = 'من تصميم 𝓜𝓞𝓡𝓐';
const ACCENT = '#4bd7c4';
const BG = '#0b1420';
const CARD = '#121e30';
const INK = '#f4f7fb';
const MUTED = '#9fb0c4';

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// The frame every message uses: dark card, jade accent, Arabic RTL, one small credit line at the bottom.
function frame({ title, line, code, minutes, footerNote }) {
  const digits = String(code || '').split('').map(d => `<span style="display:inline-block;min-width:34px;padding:10px 6px;margin:0 3px;border-radius:10px;background:#0d1a2b;border:1px solid #26374f;color:${INK};font:700 24px/1.2 'Cairo',Arial,sans-serif;letter-spacing:2px">${esc(d)}</span>`).join('');
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:${BG};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(title)} — ${esc(BRAND)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG};padding:28px 12px;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${CARD};border:1px solid #26374f;border-radius:22px;overflow:hidden;font-family:'Cairo',Arial,sans-serif;direction:rtl;text-align:right;">
      <tr><td style="padding:26px 26px 6px;">
        <div style="font:800 26px/1.2 'Cairo',Arial,sans-serif;color:${INK}">${esc(BRAND)}</div>
        <div style="height:3px;width:44px;border-radius:3px;background:${ACCENT};margin:10px 0 0"></div>
      </td></tr>
      <tr><td style="padding:18px 26px 0;">
        <div style="font:700 19px/1.5 'Cairo',Arial,sans-serif;color:${INK}">${esc(title)}</div>
        <p style="margin:10px 0 0;font:400 14px/1.9 'Cairo',Arial,sans-serif;color:${MUTED}">${esc(line)}</p>
      </td></tr>
      <tr><td style="padding:20px 26px 0;text-align:center;direction:ltr">${digits}</td></tr>
      <tr><td style="padding:14px 26px 0;">
        <p style="margin:0;font:400 13px/1.8 'Cairo',Arial,sans-serif;color:${MUTED}">الكود صالح لمدة ${esc(minutes)} دقايق.</p>
      </td></tr>
      <tr><td style="padding:18px 26px 26px;">
        <div style="height:1px;background:#26374f;margin:0 0 16px"></div>
        <p style="margin:0;font:400 12px/1.8 'Cairo',Arial,sans-serif;color:#8396ad">${esc(footerNote)}</p>
        <p style="margin:10px 0 0;font:600 12px/1.8 'Cairo',Arial,sans-serif;color:${ACCENT}">${esc(CREDIT)}</p>
      </td></tr>
    </table>
    <div style="max-width:520px;margin:12px auto 0;font:400 11px/1.7 'Cairo',Arial,sans-serif;color:#5d6f85;text-align:center;direction:rtl">
      ${esc(BRAND)} — رسالة تلقائية، مش محتاجة رد.
    </div>
  </td></tr>
</table>
</body>
</html>`;
}

// The 6-digit code message (email linking and password reset).
function codeEmail({ code, purpose, minutes = 10, year = new Date().getFullYear() }) {
  const what = purpose === 'link' ? 'ربط الإيميل بحسابك' : 'استعادة كلمة السر';
  const title = `كود ${what}`;
  const line = purpose === 'link'
    ? 'اكتب الكود ده في وصلة عشان نربط الإيميل بحسابك.'
    : 'اكتب الكود ده في وصلة عشان تحدد كلمة سر جديدة.';
  const footerNote = 'لو مش انت اللي طلبت الكود، اتجاهل الرسالة وخلاص — حسابك مش هيتأثر.';
  return {
    subject: `${BRAND}: كود ${what}`,
    text: `${title}\nالكود: ${code}\nصالح لمدة ${minutes} دقايق.\n${footerNote}\n${CREDIT} ${year}`,
    html: frame({ title, line, code, minutes, footerNote }),
  };
}

// Any other transactional message (warnings, notices) goes through the same frame.
function noticeEmail({ title, line, footerNote, year = new Date().getFullYear() }) {
  return {
    subject: `${BRAND}: ${title}`,
    text: `${title}\n${line}\n${footerNote || ''}\n${CREDIT} ${year}`,
    html: frame({ title, line, code: '', minutes: '', footerNote: footerNote || '' }),
  };
}

module.exports = { codeEmail, noticeEmail, CREDIT, BRAND };
