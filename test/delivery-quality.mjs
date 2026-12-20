// توصيلية بند ٧: أرقام الجودة التلقائية مقفولة، وعتبة الظلال تحت الأرضية اللي بنوعد بيها.
// المشكلة اللي بيمنعها: العتبة كانت ٤٠ إطار، فجهاز متوسط (٢٨-٣٥ إطار) كان بيقفل الظلال الحقيقية
// على طول ويبقى المشهد طاير. العتبة دلوقتي ٢٦، والظل البيضاوي تحت العربية والعربيات والشجر
// بيفضل شغال في كل الحالات، فالمنظر مايبقاش معلّق في الهوا.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };

const scene = readFileSync(join(ROOT, 'public', 'games', 'delivery', 'scene3d.js'), 'utf8');
const drive = readFileSync(join(ROOT, 'public', 'games', 'delivery', 'drive.js'), 'utf8');

// ١) الأرقام موجودة كأسماء، والكود بيسخدمها (مش أرقام سايبة في النص)
const num = (name) => {
  const m = scene.match(new RegExp('\\b' + name + '\\s*:\\s*(\\d+)'));
  return m ? Number(m[1]) : NaN;
};
const shadowOff = num('shadowOffFps');
const pixelOff = num('pixelRatioOffFps');
ok(Number.isFinite(shadowOff), 'the shadow cutoff is a named constant in scene3d.js (' + shadowOff + ')');
ok(Number.isFinite(pixelOff), 'the pixel-ratio cutoff is a named constant in scene3d.js (' + pixelOff + ')');

// ٢) العتبة تحت أرضية الـ٣٠ إطار، ومش واطية لدرجة إنها تسب الظلال على جهاز تعبان
ok(shadowOff < 30, 'the shadow cutoff (' + shadowOff + ') sits below the 30 fps floor we promise');
ok(shadowOff >= 18, 'the shadow cutoff (' + shadowOff + ') is not so low that weak devices keep heavy shadows');
ok(pixelOff < shadowOff, 'the pixel-ratio step (' + pixelOff + ') comes after the shadow step, not before');

// ٣) الكود بستخدم الأسماء، مش أرقام مكررة
ok(/fps\s*<\s*QUALITY\.shadowOffFps/.test(scene), 'the auto-quality check reads QUALITY.shadowOffFps');
ok(/lowStreak\s*>=\s*QUALITY\.shadowStreak/.test(scene), 'the shadow step waits QUALITY.shadowStreak windows');
ok(/lowStreak\s*>=\s*QUALITY\.pixelStreak/.test(scene), 'the pixel step waits QUALITY.pixelStreak windows');
ok(/now\s*-\s*fpsAt\s*>=\s*QUALITY\.windowMs/.test(scene), 'the fps window is QUALITY.windowMs');

// ٤) الظل البيضاوي موجود لكل حاجة بتقف على الأرض: العربية، عربيات الشارع، الشجر، والمشاة
ok(/blobShadow\(/.test(scene), 'the cheap blob shadow helper exists');
const blobs = (scene.match(/blobShadow\(/g) || []).length;
ok(blobs >= 3, 'blob shadows are used in more than one place (' + blobs + ' uses)');
ok(/treeShadowTex/.test(scene), 'trees carry their own blob shadow');
ok(/shadowTex/.test(scene), 'street cars and walkers carry a blob shadow');
ok(/\.dv-arrow/.test(drive), 'the target arrow is still drawn by the game, not by the 3D layer');

// ٥) اللعبة بتعرض قياس الإطارات وحالة الجودة للتشخيص (والاختبار بيقراها)
ok(/fps3d\s*:/.test(drive) && /quality\s*:/.test(drive), 'state() exposes fps3d and the quality step for measurement');

console.log(fails ? 'delivery-quality: ' + fails + ' failed' : 'delivery-quality: all passed');
process.exit(fails ? 1 : 0);
