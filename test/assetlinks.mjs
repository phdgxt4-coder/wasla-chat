// أندرويد بيقرا /.well-known/assetlinks.json عشان يتأكد إن الدومين بتاعنا، وبعدها بيفتح لينك
// وصلة جوه التطبيق على طول. الاختبار بيتأكد إن الملف موجود، وبصمته هي بصمة التوقيع الحقيقية،
// وإن السيرفر بيقدّمه فعلًا (express.static بيتجاهل المجلدات اللي تبدأ بنقطة، فالمسار صريح).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-assetlinks-'));
const PORT = 49600 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const FINGERPRINT = 'A0:66:34:02:4E:F5:BA:19:73:75:F4:FE:FF:9A:C8:22:D2:99:9F:98:5D:FC:62:42:70:E4:68:58:50:9E:A1:EE';
let server = null, failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start: ' + out.slice(-200))), 20000).unref();
  });
}

try {
  const file = JSON.parse(readFileSync(join(ROOT, 'public/.well-known/assetlinks.json'), 'utf8'));
  const target = Array.isArray(file) ? file[0] && file[0].target : null;
  ok(!!target, 'الملف فيه target');
  ok(target && target.namespace === 'android_app', 'الـnamespace android_app');
  ok(target && target.package_name === 'com.mora.wasla', 'اسم الحزمة com.mora.wasla');
  ok(target && Array.isArray(target.sha256_cert_fingerprints) && target.sha256_cert_fingerprints.includes(FINGERPRINT),
    'البصمة هي بصمة شهادة التوقيع (' + FINGERPRINT.slice(0, 17) + '…)');
  ok(Array.isArray(file[0].relation) && file[0].relation.includes('delegate_permission/common.handle_all_urls'),
    'العلاقة handle_all_urls');

  const manifest = readFileSync(join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  ok(/android:autoVerify="true"/.test(manifest), 'المانيفست فيه autoVerify="true"');
  ok(/android:scheme="https"/.test(manifest) && manifest.includes('wasla-chat-production.up.railway.app'),
    'الفلتر على https ودومين وصلة');

  await startServer();
  const r = await fetch(BASE + '/.well-known/assetlinks.json');
  ok(r.status === 200, 'السيرفر بيرجّع 200 على المسار (' + r.status + ')');
  ok(/application\/json/.test(r.headers.get('content-type') || ''), 'نوع المحتوى JSON (' + r.headers.get('content-type') + ')');
  const served = await r.json();
  ok(Array.isArray(served) && served[0].target.package_name === 'com.mora.wasla', 'اللي بيتقدّم على اللايف هو نفس الملف');
} catch (e) {
  console.error('failed: ' + (e && e.stack || e));
  failures++;
} finally {
  if (server) { server.kill('SIGTERM'); }
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {}
}
console.log(failures ? ('FAILURES ' + failures) : 'ALL PASS');
process.exit(failures ? 1 : 0);
