// المتابعة في الريلز لازم تبقى فورية زي اللايك: الحالة بتترسم قبل السيرفر، ولو فشل بترجع.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(ROOT, 'public/reels-page.js'), 'utf8');
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

ok(/function paintFollow\(/.test(src), 'فيه دالة واحدة بترسم حالة المتابعة');
const fn = (src.match(/async function follow\(r,s\)\{[\s\S]*?\n\}/) || [''])[0];
ok(fn.length > 0, 'دالة المتابعة موجودة');
ok(/paintFollow\(r,!wasOn,false\);\s*\n\s*try\{/.test(fn), 'الحالة بتتقلب قبل ما نكلّم السيرفر');
ok(fn.indexOf('paintFollow(r,!wasOn,false)') < fn.indexOf("api('/api/follow/"), 'الرسم بيحصل قبل الطلب');
ok(/catch\(e\)\{[\s\S]*paintFollow\(r,wasOn,false\)/.test(fn), 'لو الطلب فشل بترجع للحالة القديمة');
ok(!/plus\.remove\(\)/.test(fn), 'علامة + بتتخفي مش بتتشال، عشان الرجوع يبقى ممكن');
if (failures) { console.log('FAILURES ' + failures); process.exit(1); }
console.log('ALL PASS');
