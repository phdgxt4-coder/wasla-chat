// بوستر الفيديو: بناء الرابط المسموح بس، الكاش على الديسك، والبلاسهولدر لما كلاوديناري يفشل.
import { createRequire } from 'node:module';
import { mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);

let failures = 0;
function ok(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}

const env = { CLOUDINARY_ACCOUNTS: 'acc1:p1,acc2:p2' };
const c = require('../src/video-hosts/cloudinary.js');

ok(c.posterUrlFor('https://res.cloudinary.com/acc1/video/upload/v179/abc.mp4', env) === 'https://res.cloudinary.com/acc1/video/upload/so_0/abc.jpg', 'يبني رابط أول فريم لحساب من حساباتنا');
ok(c.posterUrlFor('https://res.cloudinary.com/acc1/video/upload/f_mp4,vc_h264/v1/abc.MOV', env) === 'https://res.cloudinary.com/acc1/video/upload/so_0/v1/abc.jpg', 'بيشيل التحويل ويحوّل الامتداد لـ jpg');
ok(c.posterUrlFor('https://res.cloudinary.com/other/video/upload/v1/x.mp4', env) === null, 'بيرفض حساب مش بتاعنا');
ok(c.posterUrlFor('https://example.com/x.mp4', env) === null, 'بيرفض أي دومين تاني');
ok(c.posterUrlFor('https://res.cloudinary.com/acc1/video/upload/../etc/passwd.mp4', env) === null, 'بيرفض مسار فيه رجوع لفوق');
ok(c.posterUrlFor('https://res.cloudinary.com/acc1/image/upload/v1/x.jpg', env) === null, 'بيرفض مسار صورة مش فيديو');
ok(c.posterUrlFor('', env) === null, 'بيرفض الفاضي');

const dir = mkdtempSync(join(tmpdir(), 'posters-'));
let calls = 0;
const good = async () => { calls++; return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]).buffer }; };
const one = await c.fetchPoster('https://res.cloudinary.com/acc1/video/upload/v1/abc.mp4', { env, dir, fetch: good });
ok(one.type === 'image/jpeg' && one.body.length === 6 && !one.cached, 'أول طلب بيجيب الصورة من كلاوديناري');
const two = await c.fetchPoster('https://res.cloudinary.com/acc1/video/upload/v1/abc.mp4', { env, dir, fetch: good });
ok(two.type === 'image/jpeg' && two.cached && calls === 1, 'تاني طلب بيتقدّم من الكاش على الديسك');
ok(readdirSync(dir).length === 1, 'الكاش بيتخزن كملف واحد');
const bad = await c.fetchPoster('https://res.cloudinary.com/acc1/video/upload/v1/zzz.mp4', { env, dir, fetch: async () => ({ ok: false, status: 403 }) });
ok(bad.type === 'image/svg+xml' && String(bad.body).indexOf('<svg') === 0, 'لو كلاوديناري رفض، بيرجع بلاسهولدر SVG');
const blocked = await c.fetchPoster('https://res.cloudinary.com/evil/video/upload/v1/x.mp4', { env, dir, fetch: good });
ok(blocked.type === 'image/svg+xml', 'حساب مش بتاعنا ما بيوصلش للشبكة أصلًا');
ok(existsSync(join(dir, readdirSync(dir)[0])), 'ملف الكاش موجود على الديسك');

if (failures) { console.log('FAILURES ' + failures); process.exit(1); }
console.log('ALL PASS');
