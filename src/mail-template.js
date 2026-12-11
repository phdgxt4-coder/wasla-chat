// قالب رسائل وصلة — مبني على تصميم "Signature Email Collection".
// إيميل حقيقي: جداول + ستايلات inline، من غير JavaScript ولا SVG ولا CSS خارجي،
// والتدرجات ليها لون بديل ثابت عشان Gmail. كل النصوص والأرقام بتتبدل من هنا.
const BRAND = 'وصلة';
const CREDIT = 'من تطوير 𝓜𝓞𝓡𝓐';
const YEAR = () => new Date().getFullYear();

const NAVY = '#0c1d30';
const NAVY_2 = '#10283d';
const GOLD = '#c5a568';
const GOLD_LIGHT = '#d8bd82';
const TEAL = '#42cbb7';
const PAPER = '#f4f2ec';
const INK = '#10273b';
const TEXT = '#5d6d7c';
const FOOT_BG = '#e9e7df';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// الشعار: دايرتين متداخلتين (تيركواز + ذهبي) مرسومين بحدود CSS — Gmail بيعرضهم.
function symbol() {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="ltr" style="display:inline-table;vertical-align:middle"><tr>'
    + '<td style="width:20px;height:20px;border:2px solid ' + TEAL + ';border-radius:20px;font-size:0;line-height:0">&nbsp;</td>'
    + '<td style="width:20px;height:20px;border:2px solid ' + GOLD_LIGHT + ';border-radius:20px;font-size:0;line-height:0;margin-left:-12px">&nbsp;</td>'
    + '</tr></table>';
}

function hero(kicker) {
  return '<tr><td style="background:' + NAVY + ';background-image:linear-gradient(145deg,' + NAVY + ',' + NAVY_2 + ');padding:30px 20px 26px;text-align:center">'
    + '<div style="font-size:30px;font-weight:900;color:#ffffff;letter-spacing:.3px">' + symbol()
    + '&nbsp;<span style="font-family:Tahoma,Arial,sans-serif">' + BRAND + '</span></div>'
    + '<div style="width:54px;height:1px;background:' + GOLD + ';margin:16px auto 11px;font-size:0;line-height:0">&nbsp;</div>'
    + '<div style="color:' + GOLD_LIGHT + ';font-size:11px;letter-spacing:2px;font-weight:700;direction:ltr;font-family:Arial,sans-serif">' + esc(kicker) + '</div>'
    + '</td></tr>';
}

function medallion(glyph) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 20px"><tr>'
    + '<td align="center" valign="middle" style="width:74px;height:74px;border:1px solid ' + GOLD + ';border-radius:74px;background:#ffffff;color:#987947;font-size:30px;line-height:74px;text-align:center">' + glyph + '</td>'
    + '</tr></table>';
}

function codePanel(label, value, note) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" width="100%" style="max-width:370px;margin:20px auto 22px;background:#f9f7f1;border:1px solid #dfd4bc"><tr>'
    + '<td style="border-top:1px solid ' + GOLD + ';border-right:1px solid ' + GOLD + ';width:16px;height:16px;font-size:0;line-height:0">&nbsp;</td>'
    + '<td style="padding:16px 8px 0;text-align:center;color:#7d7b70;font-size:11px">' + esc(label) + '</td>'
    + '<td style="width:16px;height:16px;font-size:0;line-height:0">&nbsp;</td></tr>'
    + '<tr><td colspan="3" style="padding:6px 10px;text-align:center;direction:ltr;font-family:Arial,sans-serif;font-size:32px;font-weight:800;letter-spacing:7px;color:#15394a">' + esc(value) + '</td></tr>'
    + '<tr><td style="width:16px;height:16px;font-size:0;line-height:0">&nbsp;</td>'
    + '<td style="padding:0 8px 14px;text-align:center;color:#8b8b82;font-size:11px">' + esc(note) + '</td>'
    + '<td style="border-bottom:1px solid ' + GOLD + ';border-left:1px solid ' + GOLD + ';width:16px;height:16px;font-size:0;line-height:0">&nbsp;</td></tr>'
    + '</table>';
}

function button(text, gold, href) {
  const bg = gold ? GOLD : TEAL;
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto"><tr>'
    + '<td align="center" style="background:' + bg + ';border-radius:4px;padding:14px 26px">'
    + '<a href="' + esc(href || '#') + '" style="color:' + (gold ? '#2d2415' : '#08221f') + ';font-size:14px;font-weight:800;text-decoration:none;font-family:Tahoma,Arial,sans-serif;display:inline-block">' + esc(text) + '</a>'
    + '</td></tr></table>';
}

function notice(text) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" width="100%" style="max-width:460px;margin:22px auto 0;background:#ebe9e2;border-right:3px solid ' + GOLD + '"><tr>'
    + '<td style="padding:13px 15px;color:#65717a;font-size:12px;line-height:1.9;text-align:right;font-family:Tahoma,Arial,sans-serif">' + esc(text) + '</td>'
    + '</tr></table>';
}

function footer(strongLine, note) {
  return '<tr><td style="background:' + FOOT_BG + ';padding:20px;text-align:center;color:#77818a;font-size:11px;line-height:2;font-family:Tahoma,Arial,sans-serif">'
    + '<div style="color:#233c4c;font-size:13px;font-weight:700;margin-bottom:3px">' + esc(strongLine) + '</div>'
    + esc(note) + '<br>© Wasla · جميع الحقوق محفوظة'
    + '<div style="margin-top:10px;color:#927747;font-size:10px;letter-spacing:1px">' + esc(CREDIT) + '</div>'
    + '<div style="margin-top:10px"><span style="border:1px solid #c6b17f;color:#927747;padding:5px 12px;font-size:9px;letter-spacing:1.4px;direction:ltr;display:inline-block;font-family:Arial,sans-serif">PRIVATE · SECURE · CONNECTED</span></div>'
    + '</td></tr>';
}

function shell(inner) {
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + BRAND + '</title></head>'
    + '<body style="margin:0;padding:0;background:' + PAPER + '">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:' + PAPER + '"><tr><td align="center" style="padding:18px 10px">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:' + PAPER + ';border-collapse:collapse">'
    + '<tr><td style="height:4px;background:' + GOLD + ';font-size:0;line-height:0">&nbsp;</td></tr>'
    + inner
    + '</table></td></tr></table></body></html>';
}

function codeEmail({ code, purpose, minutes = 10, link }) {
  const isReset = purpose === 'reset';
  const digits = String(code || '').replace(/\s+/g, '');
  const shown = digits.length === 6 ? digits.slice(0, 3) + ' ' + digits.slice(3) : digits;
  const kicker = isReset ? 'SECURE ACCESS · PASSWORD RESET' : 'A MORE CONNECTED WORLD';
  const eyebrow = isReset ? 'استعادة حسابك' : 'خطوة أخيرة للانضمام';
  const title = isReset ? 'ده رمز استعادة كلمة السر' : 'خلّينا نتأكد إن ده بريدك';
  const desc = isReset
    ? 'وصلنا طلب لتغيير كلمة سر حسابك في وصلة. أدخل الرمز التالي لتكمل، ولو مش انت اللي طلبت تجاهل الرسالة.'
    : 'أهلًا بك في وصلة. أدخل رمز التحقق التالي لتأكيد بريدك الإلكتروني وإكمال إعداد حسابك بأمان.';
  const subject = isReset ? 'وصلة: رمز استعادة كلمة السر' : 'وصلة: كود ربط الإيميل بحسابك';
  const inner = hero(kicker)
    + '<tr><td style="background:#ffffff;padding:32px 26px 28px;text-align:center">'
    + medallion(isReset ? '&#128273;' : '&#9993;')
    + '<div style="color:#a08049;font-size:11px;letter-spacing:1.6px;font-weight:800;margin-bottom:10px">' + eyebrow + '</div>'
    + '<div style="font-size:25px;line-height:1.5;color:' + INK + ';font-weight:800;margin:0 0 12px;font-family:Tahoma,Arial,sans-serif">' + title + '</div>'
    + '<div style="font-size:15px;line-height:2;color:' + TEXT + ';max-width:430px;margin:0 auto 20px">' + desc + '</div>'
    + codePanel('رمز التحقق الخاص بك', shown, 'صالح لمدة ' + Number(minutes) + ' دقائق فقط')
    + button(isReset ? 'استعادة كلمة السر' : 'تأكيد البريد الإلكتروني', false, link)
    + '<div style="font-size:12px;color:#8b969e;margin-top:14px">أو أدخل الرمز داخل تطبيق وصلة</div>'
    + notice('لأمان حسابك، لا تشارك هذا الرمز مع أي شخص. وصلة لن تطلبه منك أبدًا.')
    + '</td></tr>'
    + footer(isReset ? 'وصلة — حسابك في أمان' : 'وصلة — لأن القرب يستحق', 'هذه رسالة آلية، يُرجى عدم الرد عليها.');
  const text = [
    isReset ? 'رمز استعادة كلمة السر في وصلة' : 'كود تأكيد بريدك في وصلة',
    '',
    'الرمز: ' + shown,
    'صالح لمدة ' + Number(minutes) + ' دقائق فقط.',
    '',
    'لو مش انت اللي طلبت ده، تجاهل الرسالة. متشاركش الرمز مع أي حد.',
    '', 'من تطوير ' + 'MORA' + ' — © Wasla ' + YEAR(),
  ].join('\n');
  return { subject, text, html: shell(inner) };
}

function noticeEmail({ title, line, footerNote, when }) {
  const inner = hero('YOUR ACCOUNT · IMPORTANT NOTICE')
    + '<tr><td style="background:#ffffff;padding:32px 26px 28px;text-align:center">'
    + medallion('&#9888;')
    + '<div style="color:#a08049;font-size:11px;letter-spacing:1.6px;font-weight:800;margin-bottom:10px">تنبيه بخصوص حسابك</div>'
    + '<div style="font-size:25px;line-height:1.5;color:' + INK + ';font-weight:800;margin:0 0 12px;font-family:Tahoma,Arial,sans-serif">' + esc(title || 'ما زال بإمكانك الاحتفاظ بحسابك') + '</div>'
    + '<div style="font-size:15px;line-height:2;color:' + TEXT + ';max-width:430px;margin:0 auto 20px">' + esc(line || '') + '</div>'
    + codePanel('موعد الحذف المتوقع', when || '', 'متبقٍ 7 أيام على الموعد المحدد')
    + button('إلغاء طلب الحذف والاحتفاظ بحسابي', true)
    + '<div style="font-size:12px;color:#8b969e;margin-top:14px">سيتم إلغاء الطلب بعد تأكيد هويتك</div>'
    + notice('إذا لم تطلب حذف حسابك، لا تضغط على روابط غير موثوقة. سجّل الدخول إلى وصلة مباشرة، وراجع أمان حسابك.')
    + '</td></tr>'
    + footer('نتمنى أن تبقى جزءًا من مجتمع وصلة', footerNote || 'هذه رسالة آلية متعلقة بحالة حسابك.');
  const text = [title || 'تنبيه بخصوص حسابك', '', line || '', when ? ('الموعد: ' + when) : '', '', footerNote || '', '', 'من تطوير MORA — © Wasla ' + YEAR()].join('\n');
  return { subject: 'وصلة: تنبيه بخصوص حسابك', text, html: shell(inner) };
}

// مفتاح استرجاع المحادثات: بيوصل على إيميل الحساب أول ما الحساب يتعمل، عشان صاحبه ما يضيّعوش.
function recoveryEmail({ key }) {
  const shown = String(key || '').trim();
  const inner = hero('CHAT RECOVERY · KEEP IT SAFE')
    + '<tr><td style="background:#ffffff;padding:32px 26px 28px;text-align:center">'
    + medallion('&#128273;')
    + '<div style="color:#a08049;font-size:11px;letter-spacing:1.6px;font-weight:800;margin-bottom:10px">مفتاح استرجاع محادثاتك</div>'
    + '<div style="font-size:25px;line-height:1.5;color:' + INK + ';font-weight:800;margin:0 0 12px;font-family:Tahoma,Arial,sans-serif">احفظ المفتاح ده</div>'
    + '<div style="font-size:15px;line-height:2;color:' + TEXT + ';max-width:430px;margin:0 auto 20px">بالمفتاح ده تقدر تفتح محادثاتك المشفرة القديمة لو نسيت كلمة السر. من غيره مش هتتفتح تاني.</div>'
    + codePanel('مفتاح استرجاع المحادثات', shown, 'خاص بحسابك، وميتشاركش مع حد')
    + notice('أي حد معاه المفتاح ده ومعاه دخول على إيميلك يقدر يفتح محادثاتك. سيب الرسالة في مكان أمين.')
    + '</td></tr>'
    + footer('وصلة — لأن القرب يستحق', 'هذه رسالة آلية، يُرجى عدم الرد عليها.');
  const text = [
    'مفتاح استرجاع محادثاتك في وصلة',
    '',
    'المفتاح: ' + shown,
    '',
    'بالمفتاح ده تقدر تفتح محادثاتك المشفرة القديمة لو نسيت كلمة السر. من غيره مش هتتفتح تاني.',
    'أي حد معاه المفتاح ده ومعاه دخول على إيميلك يقدر يفتح محادثاتك. سيب الرسالة في مكان أمين.',
    '', 'من تطوير MORA — © Wasla ' + YEAR(),
  ].join('\n');
  return { subject: 'وصلة: مفتاح استرجاع محادثاتك', text, html: shell(inner) };
}

module.exports = { codeEmail, recoveryEmail, noticeEmail, CREDIT, BRAND };
