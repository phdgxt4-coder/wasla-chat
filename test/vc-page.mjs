// صفحة الفيديو المباشر: موجودة، متوصّلة بالنافيجيشن، وبتتكلم مع السيرفر على نفس السوكيت.
// الاختبار ده على الملفات نفسها (مفيش سيرفر ولا متصفح) عشان يمسك أي لينك ميت أو رجوع.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(ROOT, p), 'utf8');
const server = read('server.js');
const app = read('public/app.js');
const html = read('public/index.html');
const lang = read('public/lang.js');
const vc = read('public/vc.html');
const js = read('public/vc.js');
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

ok(existsSync(join(ROOT, 'public/vc.html')), 'صفحة الفيديو موجودة');
ok(existsSync(join(ROOT, 'public/vc.js')), 'كود الصفحة في ملف لوحده');
ok(/app\.get\('\/vc'/.test(server), 'المسار /vc متعرّف في السيرفر');

// النافيجيشن: أيقونة جنب الألعاب + كارت في شاشة الألعاب
ok(/id="vcBtn"/.test(html), 'أيقونة الفيديو في الشريط العلوي');
const games = (html.match(/<button[^>]*id="gamesBtn"[^>]*>/) || [''])[0];
const vcBtn = (html.match(/<button[^>]*id="vcBtn"[^>]*>/) || [''])[0];
ok(!!vcBtn && /class="icon-btn"/.test(vcBtn), 'أيقونة الفيديو بنفس كلاس أيقونات الشريط');
ok(html.indexOf('id="gamesBtn"') < html.indexOf('id="vcBtn"') && html.indexOf('id="vcBtn"') < html.indexOf('id="reelsBtn"'), 'الأيقونة جنب الألعاب بالظبط');
ok(/aria-label="فيديو مباشر"/.test(vcBtn) && /data-i18n-title="vc.title"/.test(vcBtn), 'الأيقونة متسمّاة عربي وبتتبع اللغة');
ok(/\$\('#vcBtn'\)\.onclick = \(\) => \{ location\.href = '\/vc'; \}/.test(app), 'دوس الأيقونة بيفتح صفحة الفيديو');
ok(/id: 'vc'/.test(app) && /name: 'فيديو مباشر'/.test(app) && /location\.href = '\/vc'/.test(app), 'كارت الفيديو في شاشة الألعاب');
ok(/'vc\.title': 'فيديو مباشر'/.test(lang) && /'vc\.title': 'Video chat'/.test(lang), 'اسم الصفحة مترجم عربي وإنجليزي');

// الكاميرا والميك: البيرميجن مقفول على الموقع كله إلا صفحة الفيديو
ok(/camera=\$\{camPage \? '\(self\)' : '\(\)'\}/.test(server), 'الكاميرا مسموحة لصفحة الفيديو بس');
ok(/microphone=\(self\)/.test(server), 'الميك مسموح على نفس الموقع');
ok(/getUserMedia/.test(js), 'الصفحة بتطلب الكاميرا والميك من المتصفح');
ok(/playsinline/.test(vc) && /muted/.test(vc), 'فيديو الكاميرا بيشتغل على الموبايل من غير فل سكرين');

// غرفة بكود + WebRTC على سوكيت وصلة
ok(/vc_create/.test(js) && /vc_join/.test(js) && /vc_signal/.test(js), 'الصفحة بتبعت إنشاء غرفة وانضمام وإشارات');
ok(/vc_start/.test(js) && /vc_peer_left/.test(js), 'الصفحة بتستقبل بداية المكالمة وخروج الطرف التاني');
ok(/RTCPeerConnection/.test(js) && /stun:stun/.test(js), 'الاتصال WebRTC بـ STUN عام ومجاني');
ok(!/turn:|twilio|agora|xirsys/i.test(js), 'مفيش أي خدمة مدفوعة أو سيرفر وسيط');
ok(/vc_chat/.test(js) && /vc_react/.test(js), 'شات وإيموجي في المكالمة');
ok(/vc_report/.test(js) && /vc_block/.test(js), 'بلاغ وحظر من جوه المكالمة');
ok(/vc_wait|vc_next/.test(js) && /newBtn/.test(vc) && /nextBtn/.test(vc), 'الصفحة فيها «شخص جديد» و«تخطي»');

// السيرفر: الرسايل والميزانية
for (const t of ['vc_create', 'vc_join', 'vc_signal', 'vc_leave', 'vc_chat', 'vc_react', 'vc_report', 'vc_block']) {
  ok(new RegExp("'" + t + "'").test(server), 'السيرفر بيعرف ' + t);
}
ok(/vcTimes/.test(server), 'رسايل الفيديو ليها ميزانية لوحدها مش ميزانية الشات');
ok(/vcLeaveRoom/.test(server) && /vcUnqueue/.test(server), 'المكالمة بتتنضف لما السوكت يقفل');

// التخطيط اللي المستخدم طلبه: التاني فوق وانت تحت، وإيموجي وشات على فيديو التاني
ok(/#remotePane\{flex:1\.45\}/.test(vc) && /#selfPane\{flex:1\}/.test(vc), 'فيديو الطرف التاني فوق وانت تحت');
ok(/orientation:landscape/.test(vc), 'بالعرض الفيديوهين جنب بعض');
ok(/id="reactions"/.test(vc) && /id="chatBtn"/.test(vc) && /id="moreBtn"/.test(vc), 'صف الإيموجي وزرار الشات وزرار البلاغ على فيديو الطرف التاني');

console.log(failures ? `FAILURES: ${failures}` : 'vc-page: ok');
process.exit(failures ? 1 : 0);
