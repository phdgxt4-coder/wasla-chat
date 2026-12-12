// شاشة الألعاب: الجرس والإشعارات اتشالوا من الواجهة، ومكانهم أيقونة ألعاب بتفتح شاشة فاضية جاهزة للألعاب.
// الاختبار ده على الملفات نفسها: مفيش DOM ومفيش سيرفر، عشان يمسك أي رجوع للجرس أو أي لينك ميت.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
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
ok(/id="shopBtn"/.test(html) && /متجر العملات/.test(html), 'زرار متجر العملات موجود في شاشة الألعاب');
ok(/id="shopBox"/.test(html) && /aria-live="polite"/.test(html), 'مكان المتجر موجود ومعلّم للقارئ الصوتي');
ok(/\/api\/shop/.test(app), 'الواجهة بتقرا المتجر من السيرفر');
ok(/shop-frame-gold/.test(read('public/sections.css')) && /shop-chatbg-stars/.test(read('public/sections.css')), 'ستايل الإطار وخلفية الشات موجودين');
ok(/price: 300/.test(read('src/shop.js')) && /price: 600/.test(read('src/shop.js')), 'أسعار المتجر ثابتة في السيرفر');

ok(/const GAMES = \[/.test(app), 'قايمة الألعاب موجودة في الكود');
ok(/id: 'football'/.test(app) && /name: 'FC 1\/2'/.test(app), 'لعبة الكورة متسجّلة في القايمة باسم FC 1/2');
ok(/id: 'bustan'/.test(app) && /name: 'المزرعة السعيدة'/.test(app), 'لعبة المزرعة متسجّلة في القايمة باسم المزرعة السعيدة');
ok(existsSync(join(ROOT, 'public/games/bustan/farm.js')), 'كود مزرعة المزرعة السعيدة موجود في مساره');
ok(existsSync(join(ROOT, 'src/games/bustan/index.js')), 'سيرفر المزرعة موجود في مساره');
ok(/function loadGameScript/.test(app) && /loadGameScript\('\/games\/fc12\/football\.js'\)/.test(app), 'كود اللعبة بيتحمّل أول ما تفتح بس، مش مع التطبيق');
ok(!/cdn|unpkg|jsdelivr|three\.min|skypack/i.test(read('public/games/fc12/football.js')), 'اللعبة مش معتمدة على أي مكتبة أو CDN برّه');
ok(/games\/fc12\/football\.js/.test(app), 'مسار اللعبة جوه السيرفر نفسه');
// اللعبة في فولدر واحد مستقل: كود + موديلات + صور + أصوات + README
for (const f of ['football.js', 'README.md', 'assets/goal.glb', 'assets/ball-tex.glb', 'assets/player-run-low.glb', 'assets/grass.jpg',
  'assets/kick.mp3', 'assets/whistle-kickoff.mp3', 'assets/whistle-fulltime.mp3', 'assets/cheer.mp3']) {
  ok(existsSync(join(ROOT, 'public/games/fc12', f)), 'ملف اللعبة موجود: ' + f);
}
ok(!existsSync(join(ROOT, 'public/games/football.js')), 'مفيش نسخة قديمة من كود اللعبة بره الفولدر');
const game = read('public/games/fc12/football.js');
ok(/assets\/goal\.glb/.test(game) && /assets\/ball-tex\.glb/.test(game) && /assets\/grass\.jpg/.test(game), 'اللعبة بتقرا الموديلات والنجيلة من فولدرها');
// كل ملف اللعبة بتطلبه بالاسم (assets/…) لازم يكون موجود فعلاً بنفس الاسم والامتداد
{
  const refs = [...new Set([...game.matchAll(/'assets\/([A-Za-z0-9._-]+\.(?:glb|jpg|png|mp3|webp))'/g)].map(m => m[1]))];
  ok(refs.length >= 4, 'لقينا أسماء الأصول اللي اللعبة بتطلبها: ' + refs.join(', '));
  for (const r of refs) ok(existsSync(join(ROOT, 'public/games/fc12/assets', r)), 'الأصل اللي اللعبة بتطلبه موجود: ' + r);
}
ok(/for \(const k of \['kick', 'whistle-kickoff', 'whistle-fulltime', 'cheer'\]\)/.test(game) && /'assets\/' \+ k \+ '\.mp3'/.test(game), 'الأربع أصوات متوصّلين باللعبة');
ok(/\.catch\(\(\) => \{ \/\* /.test(game), 'لو أي أصل فشل تحميله اللعبة بتكمل');
ok(/function renderGames\(\)/.test(app), 'فيه رسم للشاشة من القايمة');
ok(/\$\('#gamesBtn'\)\.onclick = \(\) => showTab\('games'\)/.test(app), 'دوس الأيقونة بيفتح شاشة الألعاب');
ok(/if \(name === 'games'\) \{ renderGames\(\); loadShop\(\); loadBoard\(\); \}/.test(app), 'فتح التاب بيرسم الشاشة وبينادي المتجر والصدارة');
ok(/id="boardBtn"/.test(html) && /أحسن اللاعبين/.test(html), 'زرار لوحة الصدارة العامة موجود');
ok(/\^\(explore\|games\|chat\|me\|settings\)\$/.test(app) && /\^\(explore\|games\|reels\|chat\|me\|settings\)\$/.test(app), 'الرجوع لنفس الشاشة ولينك ?tab=games الاتنين بيعرفوا games');

ok(/'games\.title': 'ألعاب'/.test(lang) && /'games\.title': 'Games'/.test(lang), 'الاسم مترجم عربي وإنجليزي');
ok(/'games\.emptyNote'/.test(lang), 'نص الحالة الفاضية مترجم');

// omtv: كارت واحد في الألعاب بيفتح الفيديو العشوائي بتاعنا، ومفيش أي حاجة لـ ome.tv
ok(!existsSync(join(ROOT, 'public/omtv.html')), 'صفحة ome.tv اتشالت من الموقع');
ok(!/ome\.tv/i.test(app) && !/ome\.tv/i.test(read('server.js')) && !/ome\.tv/i.test(read('public/index.html')), 'مفيش أي لينك لـ ome.tv في الموقع');
ok(!/app\.get\('\/omtv'/.test(read('server.js')), 'مسار /omtv اتشال من السيرفر');
ok(/id: 'omtv'/.test(app), 'كارت omtv في قايمة الألعاب');
ok(/id: 'omtv'[\s\S]{0,400}?location\.href = '\/vc'/.test(app), 'كارت omtv بيفتح الفيديو بتاعنا');
ok(!/href: 'https:\/\/ome\.tv\//.test(app), 'مفيش كارت بيفتح ome.tv');
ok(!/id: 'vc'/.test(app), 'مفيش كارت تاني مكرر للفيديو');

console.log(failures ? `FAILURES: ${failures}` : 'games-screen: ok');
process.exit(failures ? 1 : 0);

