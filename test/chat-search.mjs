// بحث جوه المحادثة الواحدة: بيشتغل على الجهاز بس (الرسايل بتتفك هنا)، وبيعرف يجيب الأقدم.
// فحوصات على الملفات المخدومة: وجود البحث، إنه محلي، وإن مفيش كلمة بحث بتروح السيرفر.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(ROOT, 'public', 'app.js'), 'utf8');
const css = readFileSync(join(ROOT, 'public', 'sections.css'), 'utf8');

assert.match(app, /function openChatSearch\(\)/, 'زرار البحث بيفتح شريط بحث');
assert.match(app, /function closeChatSearch\(\)/, 'البحث بيتقفل');
assert.match(app, /function chatSearchNorm\(/, 'فيه تطبيع للنص العربي قبل المقارنة (أ/إ/آ/ى/ة/التشكيل)');
assert.match(app, /function chatSearchMatches\(peer, q\)/, 'البحث بيدوّر في رسايل المحادثة المفتوحة بس');
assert.match(app, /S\.msgs\.get\(peer\)/, 'مصدر البحث هو الرسايل المفكوكة على الجهاز');
assert.match(app, /async function runChatSearch\(loadOlderFirst\)/, 'البحث بيقدر يجيب صفحات أقدم');
assert.match(app, /await loadOlder\(peer\)/, 'بيستخدم نفس دالة تحميل الأقدم الموجودة');
assert.match(app, /closeChatSearch\(\);\s*\/\/ البحث بتاع محادثة قديمة/, 'تغيير المحادثة بيقفل البحث');
assert.match(app, /onclick: \(\) => \{ closeChatSearch\(\); jumpToMsg\(m\.id\); \}/, 'الدوس على نتيجة بيوديك للرسالة');
assert.match(app, /ensureChatSearchUi\(\);\n\}/, 'الواجهة بتتظبط مع رسم رأس المحادثة');

// مفيش أي طلب شبكة بياخد نص البحث: البحث محلي بالكامل.
const searchFn = app.slice(app.indexOf('async function runChatSearch'), app.indexOf('async function runChatSearch') + 1400);
assert.doesNotMatch(searchFn, /api\('GET'|fetch\(|wsSend\(/, 'نص البحث ما بيتبعتش لأي endpoint');
assert.match(app, /const CHAT_SEARCH_MAX = \d+/, 'فيه حد أقصى لعدد النتائج المعروضة');

assert.match(css, /\.chat-search \{/, 'شريط البحث ليه تنسيق');
assert.match(css, /\.chat-search-hit \{/, 'نتيجة البحث ليها تنسيق');
assert.match(css, /\.chat-search-more\.hidden \{ display: none; \}/, 'زرار «الأقدم» بيتخفي لما ميبقاش له لازمة');
console.log('PASS chat search checks');
