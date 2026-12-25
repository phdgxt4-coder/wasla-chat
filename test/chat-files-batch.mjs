// دفعة ملفات في الشات: السقف بقى بعدد الملفات وحجمها مش بعدد الأجزاء.
// الرفع الحقيقي على كلاوديناري بيتأكد على الإنتاج (ماكينة التست مالهاش هوست فيديو)، وهنا بنقفل
// الحدود بأرقام صغيرة ونشوف العدّاد بيعمل إيه: الملف الواحد بيتحسب مرة واحدة مهما اتقسم،
// والحد بيرجع 429 ومعاه retry_after، والحراس القديمة (401/400/413) لسه شغالة.
// Run: npm test
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASS = 'test1234pass';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer(extraEnv) {
  return new Promise((resolve, reject) => {
    const PORT = 48600 + Math.floor(Math.random() * 600);
    const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-batch-'));
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
      CLOUDINARY_ACCOUNTS: '', CLOUDINARY_CLOUD: '', CLOUDINARY_PRESET: '',
      NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost',
      ...extraEnv,
    };
    const srv = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const base = `http://127.0.0.1:${PORT}`;
    srv.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve({ srv, base, DATA_DIR }); });
    srv.stderr.on('data', d => { out += d; });
    srv.on('exit', c => { if (c) reject(new Error('server exited ' + c + '\n' + out)); });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 15000).unref();
  });
}

async function call(base, method, path, body, cookie) {
  const headers = { connection: 'close' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch (e) { /* no body */ }
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}

async function signup(base, name, dataDir) {
  const r = await call(base, 'POST', '/api/signup', { username: name, email: name + '@test.local', name, password: PASS });
  if (r.status !== 201) throw new Error('signup failed ' + r.status + ' ' + JSON.stringify(r.data));
  completeTestGreetings(dataDir);   // زي أي عضو: إيميله متأكد والتحية خلصت
  return r.cookie;
}

// جزء واحد من ملف: الهيدر x-file-id هو اللي بيعرّف السيرفر إنه نفس الملف.
async function part(base, cookie, bytes, fileId) {
  const headers = { connection: 'close', 'Content-Type': 'application/octet-stream' };
  if (cookie) headers.Cookie = cookie;
  if (fileId) headers['x-file-id'] = fileId;
  const r = await fetch(base + '/api/file/part', { method: 'POST', headers, body: bytes });
  let d = null; try { d = await r.json(); } catch (e) { /* none */ }
  return { status: r.status, data: d };
}

const MB = 1024 * 1024;

// ---------- 1) سقف عدد الملفات ----------
{
  const { srv, base, DATA_DIR } = await startServer({ FILES_PER_WINDOW: '3', PARTS_PER_WINDOW: '500', FILE_BYTES_PER_WINDOW: String(200 * MB) });
  try {
    const c = await signup(base, 'batch_count', DATA_DIR);
    ok((await part(base, c, Buffer.alloc(1024, 1), 'file-a')).status === 503, 'أول جزء من ملف جديد بيعدي (503 = مفيش هوست في التست)');
    ok((await part(base, c, Buffer.alloc(1024, 2), 'file-a')).status === 503, 'تاني جزء من نفس الملف مش بيتحسب ملف تاني');
    ok((await part(base, c, Buffer.alloc(1024, 3), 'file-a')).status === 503, 'تالت جزء من نفس الملف برضه مش بيتحسب');
    ok((await part(base, c, Buffer.alloc(1024, 4), 'file-b')).status === 503, 'ملف تاني (2) بيعدي');
    ok((await part(base, c, Buffer.alloc(1024, 5), 'file-c')).status === 503, 'ملف تالت (3) بيعدي');
    const over = await part(base, c, Buffer.alloc(1024, 6), 'file-d');
    ok(over.status === 429 && over.data && over.data.error === 'too_many_files', 'الملف الرابع فوق السقف بيرجع 429 too_many_files');
    ok(!!(over.data && over.data.retry_after > 0 && over.data.limit === 3), 'الرد بيقول الحد (3) واستنى كام ثانية');
    // من غير الهيدر (عميل قديم): مايتقفلش، بس بيتحسب في سقف الأجزاء
    ok((await part(base, c, Buffer.alloc(1024, 7))).status === 503, 'من غير x-file-id الرفع لسه شغال زي الأول');
  } finally { srv.kill(); }
}

// ---------- 2) سقف الأجزاء (خط أخير) ----------
{
  const { srv, base, DATA_DIR } = await startServer({ FILES_PER_WINDOW: '50', PARTS_PER_WINDOW: '2', FILE_BYTES_PER_WINDOW: String(200 * MB) });
  try {
    const c = await signup(base, 'batch_parts', DATA_DIR);
    ok((await part(base, c, Buffer.alloc(1024, 1), 'p-a')).status === 503, 'جزء 1 عدّى');
    ok((await part(base, c, Buffer.alloc(1024, 2), 'p-a')).status === 503, 'جزء 2 عدّى');
    const third = await part(base, c, Buffer.alloc(1024, 3), 'p-a');
    ok(third.status === 429 && third.data && third.data.error === 'too_many_parts', 'جزء 3 فوق سقف الأجزاء بيرجع 429 too_many_parts');
    ok(!!(third.data && third.data.retry_after > 0), 'ومعه استنى كام ثانية');
  } finally { srv.kill(); }
}

// ---------- 3) سقف الحجم ----------
{
  // أقل سقف ممكن = ٨ ميجا (جزء واحد)، فبنملا السقف بجزء واحد بالظبط وبعدها جزء صغير بيترفض.
  const { srv, base, DATA_DIR } = await startServer({ FILES_PER_WINDOW: '50', PARTS_PER_WINDOW: '50', FILE_BYTES_PER_WINDOW: String(8 * MB) });
  try {
    const c = await signup(base, 'batch_bytes', DATA_DIR);
    ok((await part(base, c, Buffer.alloc(8 * MB, 1), 'b-a')).status === 503, 'جزء ٨ ميجا عدّى وملأ سقف الحجم');
    const over = await part(base, c, Buffer.alloc(2048, 2), 'b-b');
    ok(over.status === 429 && over.data && over.data.error === 'too_many_bytes', 'أي بايت زيادة بيرجع 429 too_many_bytes');
    ok(!!(over.data && over.data.retry_after > 0), 'ومعه استنى كام ثانية');
  } finally { srv.kill(); }
}

// ---------- 4) الحراس القديمة ما اتغيرتش ----------
{
  const { srv, base, DATA_DIR } = await startServer({});
  try {
    const c = await signup(base, 'batch_guards', DATA_DIR);
    ok((await part(base, null, Buffer.alloc(1024, 1), 'g-a')).status === 401, 'اللي مش داخل مايرفعش جزء');
    ok((await part(base, c, Buffer.alloc(0), 'g-b')).status === 400, 'الجزء الفاضي مرفوض');
    ok((await part(base, c, Buffer.alloc(8 * MB + 1, 1), 'g-c')).status === 413, 'الجزء الأكبر من ٨ ميجا مرفوض 413');
    ok((await part(base, c, Buffer.alloc(8 * MB, 1), 'g-d')).status === 503, 'الجزء اللي ٨ ميجا بالظبط مقبول');
  } finally { srv.kill(); }
}

// ---------- 5) العميل: الإختيار المتعدد والشريط الواحد ----------
{
  const html = readFileSync(join(ROOT, 'public/index.html'), 'utf8');
  const js = readFileSync(join(ROOT, 'public/app.js'), 'utf8');
  const input = (html.match(/<input id="chatFile"[^>]*>/) || [''])[0];
  ok(/\bmultiple\b/.test(input), 'خانة الملفات بتقبل اختيار أكتر من ملف (multiple)');
  ok(/\.batch-bar\{/.test(html) && /\.batch-list\{/.test(html), 'شريط التقدم الكلي وليستة الدفعة ليهم ستايل');
  ok(/function confirmFiles\(/.test(js) && /function sendFiles\(/.test(js), 'شيت تأكيد الدفعة وإرسالها موجودين');
  ok(/confirmFiles\(list\)/.test(js), 'أكتر من ملف بيروح لمسار الدفعة، والواحد لمساره القديم');
  ok(/confirmFile\(list\[0\]\)/.test(js), 'الملف الواحد لسه على مساره القديم');
  ok(/id: 'batchBar'/.test(js), 'شريط واحد (batchBar) فوق خانة الكتابة');
  ok(/'x-file-id': local\.cid/.test(js), 'كل جزء بيبعت معرّف الملف عشان السيرفر يحسبه مرة واحدة');
  ok(/too_many_files:/.test(js) && /too_many_bytes:/.test(js), 'رسايل عربية واضحة لحد الملفات والحد الأكبر');
  ok(/for \(let i = 0; i < files\.length; i\+\+\)/.test(js), 'الدفعة بتمشي على الملفات واحد ورا التاني بترتيب');
  ok(/if \(r && r\.limit\) \{ b\.stopped/.test(js), 'لما السيرفر يرد بحد، الدفعة بتوقف وتقول السبب');
}

if (failures) { console.log('chat-files-batch: ' + failures + ' failed'); process.exit(1); }
console.log('chat-files-batch: all passed');
