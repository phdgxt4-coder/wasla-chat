// توصيلية بند ٣: أرقام الشيفت مصدرها واحد ومقفولة.
// المشكلة اللي الاختبار ده بيمنعها: الإنتاج (وحزمة أندرويد delivery-4) كان بيلعب ٩٠ ثانية
// و٨ طلبات (roundMs: 90000 من نسخة قديمة)، والكود على main بقى ١٢٠ ثانية و٣ محطات و٢٠ ثانية
// مكافأة. الفحص هنا بيثبت الأرقام في الكود وبيفحص إن الحزمة اللي التطبيق بينزّلها هي نفس
// الملف اللي على الويب، عشان الفرق مايرجعش تاني من غير ما حد ياخد باله.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// ١) أرقام الشيفت في drive.js: ١٢٠ ثانية، ٣ محطات، ٢٠ ثانية مكافأة، وسقف ١٦٠ ثانية.
const DRIVE_PATH = join(ROOT, 'public', 'games', 'delivery', 'drive.js');
const drive = readFileSync(DRIVE_PATH);
const src = drive.toString('utf8');
const cfgNum = (name) => {
  const m = src.match(new RegExp('\\b' + name + '\\s*:\\s*(\\d+)'));
  return m ? Number(m[1]) : NaN;
};
ok(cfgNum('shiftMs') === 120000, 'shift length is 120s in drive.js (got ' + cfgNum('shiftMs') + ')');
ok(cfgNum('ordersPerShift') === 3, 'the shift is 3 stations (got ' + cfgNum('ordersPerShift') + ')');
ok(cfgNum('bonusMs') === 20000, 'each delivery adds 20s (got ' + cfgNum('bonusMs') + ')');
ok(/Math\.min\(\s*CFG\.shiftMs\s*\+\s*40000\s*,/.test(src), 'the shift cap is shiftMs + 40s, so 160s total');

// ٢) رقم «٨» اللي في مراجعة التوصيل هو سقف تحقق على السيرفر مش طول الشيفت. لازم يفضل سقف
// واسع فوق عدد المحطات، ولازم يتقال ده في الكود نفسه.
const SERVER_PATH = join(ROOT, 'src', 'games', 'delivery', 'index.js');
const serverSrc = readFileSync(SERVER_PATH, 'utf8');
const maxOrders = Number((serverSrc.match(/maxOrders:\s*(\d+)/) || [])[1]);
ok(maxOrders >= cfgNum('ordersPerShift'), 'the server ceiling (' + maxOrders + ') leaves room above the 3-station shift');
ok(/سقف/.test(serverSrc.split('\n').filter((l) => l.includes('maxOrders')).join(' ')), 'the server comment says maxOrders is a validation ceiling, not the shift length');

// ٣) حزمة أندرويد: اللي التطبيق بينزّله لازم يكون نفس ملف الويب بالبايت، والأرقام جواه زي الكود.
const OUT = join(ROOT, 'public', 'download', 'android');
const manifestPath = join(OUT, 'games.json');
ok(existsSync(manifestPath), 'games.json manifest exists');
let manifest = null;
try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch (e) { manifest = null; }
const g = manifest && (manifest.games || []).find((x) => x.id === 'delivery');
ok(!!g, 'the manifest lists the delivery game');
if (g) {
  const zipPath = join(OUT, 'games', String(g.url || '').split('/').pop());
  ok(existsSync(zipPath), 'the delivery zip the app downloads is in the repo: ' + zipPath.split('/').pop());
  if (existsSync(zipPath)) {
    const buf = readFileSync(zipPath);
    ok(statSync(zipPath).size === g.size, 'the manifest size matches the zip (' + buf.length + ' bytes)');
    ok(sha256(buf) === g.sha256, 'the manifest sha256 matches the zip');
    // نفتح الزيب ونقارن الملفات اللي اللعبة بتشغلها بالملفات اللي على الويب.
    let unzip = null;
    for (const bin of ['unzip', '/usr/bin/unzip']) { try { execFileSync(bin, ['-v'], { stdio: 'ignore' }); unzip = bin; break; } catch (e) { /* جرّب اللي بعده */ } }
    if (!unzip) {
      console.log('SKIP the zip contents (no unzip on this machine)');
    } else {
      const inZip = (name) => execFileSync(unzip, ['-p', zipPath, name], { maxBuffer: 64 * 1024 * 1024 });
      const bundled = inZip('drive.js');
      ok(sha256(bundled) === sha256(drive), 'the bundled drive.js is byte-identical to public/games/delivery/drive.js');
      const bsrc = bundled.toString('utf8');
      const bnum = (name) => { const m = bsrc.match(new RegExp('\\b' + name + '\\s*:\\s*(\\d+)')); return m ? Number(m[1]) : NaN; };
      ok(bnum('shiftMs') === 120000 && bnum('ordersPerShift') === 3 && bnum('bonusMs') === 20000,
        'the bundled build runs the same shift numbers (120s / 3 / 20s)');
      ok(!/roundMs\s*:\s*90000/.test(bsrc), 'the bundled build has no leftover 90-second round');
      // scene3d.js بيتغيّر في الحزمة في حاجة واحدة معروفة: مسارات /vendor بتتحول لـ./vendor
      // عشان يشتغل من غير سيرفر جوه التطبيق. أي فرق تاني معناه إن الحزمة قديمة.
      const scene = inZip('scene3d.js').toString('utf8');
      const webScene = readFileSync(join(ROOT, 'public', 'games', 'delivery', 'scene3d.js'), 'utf8');
      ok(scene === webScene.replaceAll("'/vendor/", "'./vendor/"), 'the bundled scene3d.js is the web one (vendor paths rewritten)');
    }
  }
}

if (fails) { console.error('delivery-timing: ' + fails + ' failed'); process.exit(1); }
console.log('delivery-timing: all checks passed');
