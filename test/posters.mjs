// بوستر الفيديو: بنبني رابط أول فريم على كلاوديناري بس، والمتصفح بيجيبه منهم مباشرة.
// مفيش بروكسي ولا كاش على سيرفرنا (سياسة استخدام كلاوديناري بند 4.2).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

const env = { CLOUDINARY_ACCOUNTS: 'acc1:p1,acc2:p2' };
const c = require('../src/video-hosts/cloudinary.js');

ok(c.posterUrlFor('https://res.cloudinary.com/acc1/video/upload/v179/abc.mp4', env) === 'https://res.cloudinary.com/acc1/video/upload/so_0/abc.jpg', 'يبني رابط أول فريم لحساب من حساباتنا');
ok(c.posterUrlFor('https://res.cloudinary.com/acc1/video/upload/f_mp4,vc_h264/v1/abc.MOV', env) === 'https://res.cloudinary.com/acc1/video/upload/so_0/v1/abc.jpg', 'بيشيل التحويل ويحوّل الامتداد لـ jpg');
ok(c.posterUrlFor('https://res.cloudinary.com/other/video/upload/v1/x.mp4', env) === null, 'بيرفض حساب مش بتاعنا');
ok(c.posterUrlFor('https://example.com/x.mp4', env) === null, 'بيرفض أي دومين تاني');
ok(c.posterUrlFor('https://res.cloudinary.com/acc1/video/upload/../etc/passwd.mp4', env) === null, 'بيرفض مسار فيه رجوع لفوق');
ok(c.posterUrlFor('https://res.cloudinary.com/acc1/image/upload/v1/x.jpg', env) === null, 'بيرفض مسار صورة مش فيديو');
ok(c.posterUrlFor('', env) === null, 'بيرفض الفاضي');
ok(typeof c.fetchPoster === 'undefined', 'مفيش دالة بتنزّل الصورة على سيرفرنا خلاص');

const cloud = readFileSync(join(ROOT, 'src/video-hosts/cloudinary.js'), 'utf8');
ok(!/writeFile|createWriteStream/.test(cloud), 'مفيش كاش على الديسك في موديول كلاوديناري');

const srv = readFileSync(join(ROOT, 'server.js'), 'utf8');
const route = (srv.match(/app\.get\('\/api\/poster\/:id'[\s\S]*?\n\}\);/) || [''])[0];
ok(route.length > 0, 'راوت البوستر موجود');
ok(/res\.redirect\(302, url\)/.test(route), 'الراوت بيرجّع تحويل لرابط كلاوديناري مش بايتس');
ok(!/fetchPoster|posterDir/.test(srv), 'السيرفر مابيسحبش البوسترات خلاص');
ok(/rmSync\(path\.join\(UPLOAD_ABS, '\.posters'\)/.test(srv), 'مجلد الكاش القديم بيتكنس عند التشغيل');
// البوستر بيمشي بنفس بوابة رؤية البوست، وإلا كان سرب محتوى بوست مقفول.
ok(/canViewPost\(id, req\.me\.id\)/.test(route), 'بوستر الفيديو محمي بنفس بوابة رؤية البوست');

const sw = readFileSync(join(ROOT, 'public/sw.js'), 'utf8');
ok(!/res\.cloudinary\.com/.test(sw), 'السيرفس وركر مابيكاشش من كلاوديناري (مفيش طبقة كاش قدام الـCDN)');
ok(/wasla-media-v2/.test(sw), 'نسخة كاش الميديا اتغيّرت عشان الكاش القديم يتمسح');

if (failures) { console.log('FAILURES ' + failures); process.exit(1); }
console.log('ALL PASS');
