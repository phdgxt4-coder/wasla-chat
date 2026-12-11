// الموقع لازم يقدّم نفس نسخة التطبيق اللي الموقع بيقولها: /app/wasla.apk و/app/version.json
// و/api/config كلهم على النسخة الأصلية (1.9)، مش نسخة قديمة سايبة.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-apk-'));
const PORT = 49400 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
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
  const native = JSON.parse(readFileSync(join(ROOT, 'public/download/android/version.json'), 'utf8'));
  await startServer();

  const meta = await (await fetch(BASE + '/app/version.json')).json();
  ok(meta.versionCode === native.versionCode && meta.versionName === native.versionName, 'المانيفست بيقول ' + meta.versionName + ' (' + meta.versionCode + ') زي النسخة الأصلية');
  ok(String(meta.sha256) === String(native.sha256), 'بصمة المانيفست هي بصمة النسخة الأصلية');

  const r = await fetch(BASE + '/app/wasla.apk');
  const buf = Buffer.from(await r.arrayBuffer());
  const sha = createHash('sha256').update(buf).digest('hex');
  ok(r.status === 200 && buf.length > 10 * 1024 * 1024, 'التحميل بيرجّع ملف كبير (' + buf.length + ' بايت)');
  ok(sha === native.sha256, 'الملف اللي بيتحمّل هو نفسه النسخة الأصلية (sha مطابق)');

  const cfg = await (await fetch(BASE + '/api/config')).json();
  ok(cfg.payload && cfg.payload.minVersionCode === native.versionCode, '/api/config بيقول آخر نسخة ' + (cfg.payload && cfg.payload.minVersionCode));
  ok(/\/app\/wasla\.apk$/.test(cfg.payload.apkUrl || ''), 'رابط التحميل في الإعدادات ' + cfg.payload.apkUrl);
} catch (e) {
  console.error('failed: ' + (e && e.stack || e));
  failures++;
} finally {
  if (server) { server.kill('SIGTERM'); }
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {}
}
console.log(failures ? ('FAILURES ' + failures) : 'ALL PASS');
process.exit(failures ? 1 : 0);
