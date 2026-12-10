// شاشة الألعاب: الجرس والإشعارات اتشالوا من الواجهة، ومكانهم أيقونة ألعاب بتفتح شاشة فاضية جاهزة للألعاب.
// الاختبار ده على الملفات نفسها: مفيش DOM ومفيش سيرفر، عشان يمسك أي رجوع للجرس أو أي لينك ميت.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(ROOT, p), 'utf8');
const html = read('public/index.html');
const app = read('public/app.js');
const lang = read('public/lang.js');
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

ok(!/id="bellBtn"/.test(html), 'الشريط العلوي مبقاش فيه جرس إشعارات');
ok(!/id="bellDot"/.test(html), 'مفيش نقطة عدّاد إشعارات');
ok(!/id="notiSheet"/.test(html), 'شيت الإشعارات اتشال من الصفحة');
ok(!/id="notiList"|id="notiClose"/.test(html), 'مفيش عناصر جوه شيت الإشعارات');
ok(!/bellBtn|bellDot|notiSheet|notiList|notiClose|refreshBell|openNoti/.test(app), 'app.js مبقى فيه أي كود للجرس أو شيت الإشعارات');
ok(!/notiSheet|noti-item/.test(read('public/modern.css') + read('public/redesign.css') + read('public/modes.css')), 'مفيش CSS متبقي لشيت الإشعارات');

ok(/id="gamesBtn"/.test(html), 'أيقونة الألعاب موجودة في نفس مكان الجرس');
ok(/class="icon-btn"[^>]*id="gamesBtn"|id="gamesBtn"[^>]*class="icon-btn"/.test(html), 'أيقونة الألعاب بنفس كلاس أيقونات الشريط (نفس المقاس والشكل)');
const gamesBtn = (html.match(/<button[^>]*id="gamesBtn"[^>]*>/) || [''])[0];
ok(/aria-label="ألعاب"/.test(gamesBtn) && /title="ألعاب"/.test(gamesBtn), 'الأيقونة متسمّاة بالعربي');
ok(/data-i18n-title="games.title"/.test(gamesBtn), 'اسم الأيقونة بيتبع لغة التطبيق');

ok(/id="paneGames"/.test(html), 'شاشة الألعاب موجودة كصفحة');
ok(/id="paneGames"[^>]*aria-label="ألعاب"/.test(html), 'شاشة الألعاب معرّفة بالعربي');
ok(/<h2 class="ex-title" data-i18n="games.title">ألعاب<\/h2>/.test(html), 'عنوان الشاشة عربي وبيتبع اللغة');
ok(/id="gamesEmpty"/.test(html) && /مفيش ألعاب لسه/.test(html), 'الحالة الفاضية موجودة بالعربي');
ok(/id="gamesGrid"/.test(html), 'فيه مكان ثابت تتضاف فيه الألعاب بعدين');

ok(/const GAMES = \[/.test(app), 'قايمة الألعاب موجودة في الكود');
ok(/id: 'football'/.test(app) && /name: 'FC 1\/2'/.test(app), 'لعبة الكورة متسجّلة في القايمة باسم FC 1/2');
ok(/function loadGameScript/.test(app) && /loadGameScript\('\/games\/football\.js'\)/.test(app), 'كود اللعبة بيتحمّل أول ما تفتح بس، مش مع التطبيق');
ok(!/cdn|unpkg|jsdelivr|three\.min|skypack/i.test(read('public/games/football.js')), 'اللعبة مش معتمدة على أي مكتبة أو CDN برّه');
ok(/public\/games\/football\.js|games\/football\.js/.test(app), 'مسار اللعبة جوه السيرفر نفسه');
ok(/function renderGames\(\)/.test(app), 'فيه رسم للشاشة من القايمة');
ok(/\$\('#gamesBtn'\)\.onclick = \(\) => showTab\('games'\)/.test(app), 'دوس الأيقونة بيفتح شاشة الألعاب');
ok(/if \(name === 'games'\) renderGames\(\)/.test(app), 'فتح التاب بيرسم الشاشة');
ok(/\^\(explore\|games\|chat\|me\|settings\)\$/.test(app) && /\^\(explore\|games\|reels\|chat\|me\|settings\)\$/.test(app), 'الرجوع لنفس الشاشة ولينك ?tab=games الاتنين بيعرفوا games');

ok(/'games\.title': 'ألعاب'/.test(lang) && /'games\.title': 'Games'/.test(lang), 'الاسم مترجم عربي وإنجليزي');
ok(/'games\.emptyNote'/.test(lang), 'نص الحالة الفاضية مترجم');

console.log(failures ? `FAILURES: ${failures}` : 'games-screen: ok');
process.exit(failures ? 1 : 0);
