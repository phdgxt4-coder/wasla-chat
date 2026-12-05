// مقاس صورة البوست: بنقراه من هيدر الملف عشان الصفحة تحجز مساحة الصورة قبل ما تنزل.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const up = require('../src/uploads.js');

let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

const png = Buffer.alloc(40);
Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
png.writeUInt32BE(13, 8); png.write('IHDR', 12, 'latin1');
png.writeUInt32BE(800, 16); png.writeUInt32BE(600, 20);
ok(JSON.stringify(up.imageSize(png, 'png')) === '{"w":800,"h":600}', 'بيقرا مقاس PNG من IHDR');

const gif = Buffer.alloc(32);
gif.write('GIF89a', 0, 'latin1');
gif.writeUInt16LE(320, 6); gif.writeUInt16LE(240, 8);
ok(JSON.stringify(up.imageSize(gif, 'gif')) === '{"w":320,"h":240}', 'بيقرا مقاس GIF');

const parts = [Buffer.from([0xff, 0xd8])];
const app0 = Buffer.alloc(18); app0.writeUInt16BE(16, 0); app0.write('JFIF\0', 2, 'latin1'); parts.push(Buffer.from([0xff, 0xe0]), app0);
const sof = Buffer.alloc(19); sof.writeUInt16BE(17, 0); sof.writeUInt8(8, 2); sof.writeUInt16BE(1920, 3); sof.writeUInt16BE(1080, 5);
sof.writeUInt8(3, 7);
parts.push(Buffer.from([0xff, 0xc0]), sof, Buffer.from([0xff, 0xd9]));
const jpg = Buffer.concat(parts);
ok(JSON.stringify(up.imageSize(jpg, 'jpg')) === '{"w":1080,"h":1920}', 'بيقرا مقاس JPEG من SOF');

ok(up.imageSize(Buffer.alloc(4), 'png') === null, 'بيرجع null لملف مقطوع');
ok(up.imageSize(Buffer.alloc(40), 'png') === null, 'بيرجع null لو العرض صفر');

const srv = readFileSync(join(ROOT, 'server.js'), 'utf8');
ok(/p\.photo_w AS pw/.test(srv), 'الاستعلام بيجيب مقاس الصورة');
ok(/photoW: r\.pw/.test(srv), 'البوست بيرجّع المقاس للعميل');
ok(/uploads\.imageSize\(req\.body, saved\.ext\)/.test(srv), 'الرفع بيحفظ المقاس');

const app = readFileSync(join(ROOT, 'public/app.js'), 'utf8');
ok(/width: String\(p\.photoW\)/.test(app), 'الصورة بتترسم بـwidth/height');

if (failures) { console.log('FAILURES ' + failures); process.exit(1); }
console.log('ALL PASS');
