// /healthz العام بيوري نور النسخة الخارجية بس (وصلت ولا لأ + عمرها + حد التقادم)،
// من غير اسم مجلد ولا بصمات ولا أسماء ملفات. الحالة الكاملة في ?diag=1 للمالك.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-healthz-'));
const PASS = 'hz1234pass';
const USER = 'hzadmin';
const PORT = 49800 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
let server = null, failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function startServer(extra) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ...(extra || {}) };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start: ' + out.slice(-300))), 20000).unref();
  });
}
function stopServer() {
  return new Promise((resolve) => { if (!server) return resolve(); const c = server; server = null; c.once('exit', resolve); c.kill('SIGTERM'); setTimeout(() => { try { c.kill('SIGKILL'); } catch (_) {} }, 3000).unref(); });
}
function receipt(hoursAgo) {
  const at = new Date(Date.now() - hoursAgo * 3600000).toISOString();
  writeFileSync(join(DATA_DIR, 'backup-receipts.json'), JSON.stringify([{ at, target: 'google-drive', folderName: 'secret-folder-xyz', dbSha256: 'deadbeef', uploadsSha256: 'cafebabe', uploadsFiles: 12, uploadsBytes: 999 }]));
}

try {
  // ١) مفيش أي إيصال: نور مقفول
  await startServer({ ADMIN_USERS: USER });
  let r = await fetch(BASE + '/healthz');
  let body = await r.text();
  let j = JSON.parse(body);
  ok(r.status === 200 && j.ok === true, 'healthz بيرد 200');
  ok(j.offsite && typeof j.offsite === 'object', 'الرد العام فيه offsite');
  ok(JSON.stringify(Object.keys(j.offsite).sort()) === JSON.stringify(['ageHours', 'ok', 'staleAfterHours']), 'مفاتيح offsite: ok + ageHours + staleAfterHours بس (' + Object.keys(j.offsite).join(',') + ')');
  ok(j.offsite.ok === false, 'من غير إيصال: النور مقفول');
  ok(j.offsite.ageHours === null, 'من غير إيصال: العمر null');
  ok(typeof j.offsite.staleAfterHours === 'number' && j.offsite.staleAfterHours > 0, 'حد التقادم رقم (' + j.offsite.staleAfterHours + ' ساعة)');
  const leaks = ['folderName', 'sha256', 'dbSha256', 'uploadsSha256', 'secret-folder', 'google-drive', 'folder'].filter((w) => body.toLowerCase().includes(w.toLowerCase()));
  ok(leaks.length === 0, 'الرد العام مفيهوش أي أثر لمكان النسخ (' + (leaks.join(',') || 'مفيش') + ')');

  // ٢) إيصال عمره ساعتين: نور شغال
  receipt(2);
  j = await (await fetch(BASE + '/healthz')).json();
  ok(j.offsite.ok === true, 'إيصال عمره ساعتين: النور شغال');
  ok(j.offsite.ageHours >= 1.5 && j.offsite.ageHours <= 3, 'العمر بالساعات (' + j.offsite.ageHours + ')');

  // ٣) إيصال قديم: نور مقفول
  receipt(48);
  j = await (await fetch(BASE + '/healthz')).json();
  ok(j.offsite.ok === false && j.offsite.ageHours >= 47, 'إيصال عمره 48 ساعة: النور مقفول (' + j.offsite.ageHours + ')');

  // ٤) ?diag=1 من غير تسجيل دخول: ممنوع
  r = await fetch(BASE + '/healthz?diag=1');
  ok(r.status === 401, 'diag من غير تسجيل دخول: 401');

  // ٥) ?diag=1 للمالك: الحالة الكاملة
  const su = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: USER, email: String(USER) + '@test.local', name: USER, password: PASS }) });
  completeTestGreetings(DATA_DIR);
  ok(su.status === 201, 'حساب الأدمن اتcreate');
  const cookie = (su.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  r = await fetch(BASE + '/healthz?diag=1', { headers: { Cookie: cookie } });
  const dj = await r.json();
  ok(r.status === 200, 'diag للمالك: 200');
  ok(dj.offsite && dj.offsite.folderName === 'secret-folder-xyz', 'diag فيه الحالة الكاملة (اسم المجلد)');
  ok(dj.offsite && dj.offsite.dbSha256 === 'deadbeef', 'diag فيه البصمات');
} catch (e) {
  console.error('failed: ' + (e && e.stack || e));
  failures++;
} finally {
  await stopServer();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {}
}
console.log(failures ? ('FAILURES ' + failures) : 'ALL PASS');
process.exit(failures ? 1 : 0);
