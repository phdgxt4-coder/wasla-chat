// سياسة الخصوصية لازم تطابق الكود: كل جهة خارجية الكود بيكلمها لازم تكون مذكورة في الصفحة،
// وقاعدة حذف الحسابات غير النشطة اللي في الصفحة لازم تطابق وضع الفحص في server.js.
// وصفحات الخصوصية والمساعدة وعن وصلة لازم تمشي على ثيم التطبيق (فاتح وغامق).
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL', m); } };

const privacy = read('public/privacy.html');
const text = privacy.replace(/<[^>]+>/g, ' ');
// server.js + المسارات اللي اتنقلت منه لـsrc/routes (التقسيم التدريجي)
const server = [read('server.js'), ...readdirSync(join(root, 'src/routes')).filter(f => f.endsWith('.js')).map(f => read('src/routes/' + f))].join('\n');
const app = read('public/app.js');
const src = ['src/video-hosts/cloudinary.js', 'src/fcm.js', 'src/backup-offsite.js', 'src/mail.js', 'src/routes/calls.js'].map(read).join('\n');

// جهة في الكود ← اسمها في الصفحة
const providers = [
  ['Railway', /RAILWAY_/.test(server), 'Railway'],
  ['Cloudinary', /cloudinary/i.test(src + server), 'Cloudinary'],
  ['FCM', /googleapis\.com/.test(src), 'Firebase Cloud Messaging'],
  ['STUN', /stun:stun\.l\.google\.com/.test(server + src), 'STUN'],
  ['TikTok player', /tiktok\.com\/player/.test(app), 'TikTok'],
  ['Supabase backup', /SUPABASE_URL/.test(src), 'Supabase'],
  ['Drive backup pull', existsSync(join(root, 'src/backup-pull.js')), 'Google Drive'],
  ['web push', /VAPID_PUBLIC/.test(server + read('src/push.js')), 'إشعارات المتصفح'],
];
for (const [name, used, word] of providers) {
  ok(used, `${name}: الكود مابقاش بيستعمله؟ حدّث الاختبار والصفحة`);
  if (used) ok(text.includes(word), `${name} مستعمل في الكود ومش مذكور في سياسة الخصوصية (${word})`);
}
// البريد: الصفحة ماتقولش مزوّد واحد بعينه لو الكود بيدعم أكتر من واحد
const mailers = ['gmail', 'brevo', 'mailjet', 'smtp2go', 'sendgrid'].filter((m) => new RegExp(m, 'i').test(read('src/mail.js')));
ok(mailers.length >= 2, 'mail.js بيدعم أكتر من مزوّد');
ok(/مزوّد البريد/.test(text), 'الصفحة بتشرح مزوّد البريد');

// فحص الحسابات غير النشطة
const mode = (server.match(/const ACCOUNT_SWEEP = '(\w+)'/) || [])[1];
ok(['dry', 'off', 'on'].includes(mode), 'ACCOUNT_SWEEP متعرف في server.js');
if (mode === 'on') {
  const days = (read('src/accounts.js').match(/INACTIVE_DAYS\) \|\| (\d+)/) || [])[1];
  ok(days && text.includes(days), 'الحذف التلقائي شغال: الصفحة لازم تذكر عدد الأيام');
} else {
  ok(/لا تحذف الخدمة حاليًا أي حساب تلقائيًا/.test(text), 'الحذف التلقائي مقفول: الصفحة لازم تقول كده');
}
ok(!/Brevo لإرسال رسائل البريد عند تفعيل ذلك/.test(text), 'الجملة القديمة اللي بتقول Brevo بس اتشالت');

// الثيمات
ok(existsSync(join(root, 'public/doc-pages.css')), 'doc-pages.css موجود');
for (const p of ['privacy', 'help', 'about', '404']) {
  const h = read(`public/${p}.html`);
  ok(h.includes('src="/theme.js"') && h.includes('href="/doc-pages.css"'), `${p}.html بيحمّل ثيم التطبيق`);
  ok(/dir="rtl"/.test(h) && /lang="ar"/.test(h), `${p}.html عربي ومن اليمين`);
}
const css = read('public/doc-pages.css');
// المرحلة A: الثيم الفاتح بقى بيتعرّف بـ data-scheme="light"، وألوان الستة ثيمات من tokens.css.
ok(css.includes('data-scheme="light"'), 'doc-pages.css فيه الثيم الفاتح');
for (const p of ['privacy', 'help', 'about', '404']) ok(read(`public/${p}.html`).includes('href="/tokens.css"'), `${p}.html بيحمّل ألوان الثيمات`);
const tok = read('public/tokens.css');
for (const t of ['light', 'dark', 'gold', 'ocean', 'emerald', 'rose']) ok(tok.includes(`data-theme="${t}"`), `tokens.css فيه ثيم ${t}`);

if (fails) { console.error(`privacy-consistency: ${fails} failed`); process.exit(1); }
console.log('privacy-consistency: ok');
