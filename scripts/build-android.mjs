// بناء باكدج الألعاب لتطبيق أندرويد: زيب لكل لعبة (المحتوى في الجذر) + games.json بالحجم وsha256.
// الاستخدام: node scripts/build-android.mjs [--version N]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'download', 'android');
const STAGE = join(ROOT, '.build', 'android');

// كل لعبة: مجلد الملفات + صفحة التشغيل + وصف الكارت
const GAMES = [
  {
    id: 'delivery', name: 'محاكي التوصيل', kind: '3d', online: false,
    dir: 'public/games/delivery', shell: 'android/shell/delivery.html',
    files: ['drive.js', 'scene3d.js', 'models'],
    vendor: ['three.module.js', 'GLTFLoader.js', 'BufferGeometryUtils.js', 'THREE-LICENSE.txt'],
  },
];

const version = (() => {
  const i = process.argv.indexOf('--version');
  if (i > 0 && process.argv[i + 1]) return Number(process.argv[i + 1]) || 1;
  try { return JSON.parse(readFileSync(join(OUT, 'games.json'), 'utf8')).version || 1; } catch (e) { return 1; }
})();

mkdirSync(join(OUT, 'games'), { recursive: true });
mkdirSync(join(OUT, 'games', 'icons'), { recursive: true });
rmSync(STAGE, { recursive: true, force: true });

const BASE = process.env.PUBLIC_BASE || 'https://wasla-chat-production.up.railway.app';
const games = [];

for (const g of GAMES) {
  const stage = join(STAGE, g.id);
  mkdirSync(stage, { recursive: true });
  for (const f of g.files) cpSync(join(ROOT, g.dir, f), join(stage, f), { recursive: true });
  if (g.vendor) {
    mkdirSync(join(stage, 'vendor'), { recursive: true });
    for (const f of g.vendor) cpSync(join(ROOT, 'public', 'vendor', f), join(stage, 'vendor', f));
    for (const f of ['scene3d.js', 'vendor/GLTFLoader.js', 'vendor/BufferGeometryUtils.js']) {
      const path = join(stage, f);
      const src = readFileSync(path, 'utf8');
      writeFileSync(path, src.replaceAll("'/vendor/", f.startsWith('vendor/') ? "'./" : "'./vendor/"));
    }
    cpSync(join(ROOT, 'public/games/CREDITS.md'), join(stage, 'CREDITS.md'));
  }
  cpSync(join(ROOT, g.shell), join(stage, 'index.html'));
  cpSync(join(ROOT, 'android/shell/delivery-boot.js'), join(stage, 'delivery-boot.js'));

  const zipName = g.id + '-' + version + '.zip';
  const zipPath = join(OUT, 'games', zipName);
  rmSync(zipPath, { force: true });
  // من داخل المجلد نفسه: الملفات في جذر الزيب من غير مجلد أب
  execFileSync('python3', ['-c', 'import sys,zipfile,os\n' +
    'out=sys.argv[1]; root=sys.argv[2]\n' +
    'zf=zipfile.ZipFile(out,"w",zipfile.ZIP_DEFLATED)\n' +
    'for d, dirs, files in os.walk(root):\n' +
    '    dirs.sort()\n' +
    '    for name in sorted(files):\n' +
    '        p=os.path.join(d,name); zf.write(p,os.path.relpath(p,root))\n' +
    'zf.close()', zipPath, stage], { stdio: 'inherit' });

  const buf = readFileSync(zipPath);
  const sha256 = createHash('sha256').update(buf).digest('hex');
  games.push({
    id: g.id, name: g.name, kind: g.kind, online: g.online, entry: 'index.html',
    size: statSync(zipPath).size, sha256,
    url: BASE + '/download/android/games/' + zipName,
    cover: BASE + '/games/card-covers/delivery.webp',
    icon: BASE + '/download/android/games/icons/' + g.id + '.png',
  });
  console.log(g.id, 'zip', zipName, buf.length, 'bytes', sha256.slice(0, 12));
}

games.unshift(
  { id: 'rlg', name: 'kkcn', kind: '2d', online: true, cover: BASE + '/games/card-covers/kkcn.webp' },
  { id: 'bustan', name: 'المزرعة السعيدة', kind: '2d', online: true, cover: BASE + '/games/card-covers/farm.webp' },
);
const manifest = { version, games };
writeFileSync(join(OUT, 'games.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('games.json version', version, 'games', games.length);
