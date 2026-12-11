// بلاغ على منشور وتعليق: بيتسجل، مفيش تكرار، صاحب المحتوى مايبلّغش على نفسه، منشور حساب خاص مش ظاهر = 404،
// ولوحة الإدارة بتشوف نوع البلاغ ومقتطف المحتوى. وحد مش أدمن مايشوفش البلاغات.
process.env.NO_PROXY = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 46100 + Math.floor(Math.random() * 800);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-report-'));
const PASS = 'report1234pass';
const ADMIN = 'rpadm' + Math.random().toString(36).slice(2, 5);
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0',
      GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off', MUSIC_ADMIN_USERNAME: ADMIN };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code)); });
    setTimeout(() => reject(new Error('server did not start')), 15000).unref();
  });
}
async function signup(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, email: String(name) + '@test.local', name, password: PASS }) });
  if (r.status !== 201) throw new Error('signup ' + r.status);
  completeTestGreetings(DATA_DIR);
  return (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
}
const call = async (cookie, method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};

try {
  await startServer();
  const a = 'rpa' + Math.random().toString(36).slice(2, 6), b = 'rpb' + Math.random().toString(36).slice(2, 6), c = 'rpc' + Math.random().toString(36).slice(2, 6);
  const ca = await signup(a), cb = await signup(b), cc = await signup(c), cadm = await signup(ADMIN);
  const post = await call(cb, 'POST', '/api/posts', { body: 'منشور تجربة للبلاغ' });
  const pid = post.body && (post.body.post ? post.body.post.id : post.body.id);
  ok(!!pid, 'ب نشر منشور: ' + post.status);
  const cm = await call(cb, 'POST', '/api/posts/' + pid + '/comments', { body: 'تعليق تجربة' });
  const cid = cm.body && (cm.body.comment ? cm.body.comment.id : cm.body.id);
  ok(!!cid, 'ب علّق: ' + cm.status);

  let r = await call(ca, 'POST', '/api/posts/' + pid + '/report', { code: 'spam', reason: 'إعلانات' });
  ok(r.status === 201, 'أ بلّغ عن المنشور: ' + r.status);
  r = await call(ca, 'POST', '/api/posts/' + pid + '/report', { code: 'spam' });
  ok(r.status === 200 && r.body && r.body.already, 'نفس البلاغ تاني مش بيتكرر: ' + JSON.stringify(r.body));
  r = await call(cb, 'POST', '/api/posts/' + pid + '/report', { code: 'spam' });
  ok(r.status === 400, 'صاحب المنشور مايبلّغش على نفسه: ' + r.status);
  r = await call(ca, 'POST', '/api/posts/' + pid + '/report', {});
  ok(r.status === 200 || r.status === 400, 'من غير سبب: ' + r.status);
  r = await call(ca, 'POST', '/api/posts/' + pid + '/report', { code: 'drop table' });
  ok(r.status !== 201, 'سبب مش من القايمة ومن غير نص مايتسجلش جديد: ' + r.status);
  r = await call(ca, 'POST', '/api/comments/' + cid + '/report', { code: 'abuse' });
  ok(r.status === 201, 'أ بلّغ عن التعليق: ' + r.status);
  r = await call(ca, 'POST', '/api/posts/999999/report', { code: 'spam' });
  ok(r.status === 404, 'منشور مش موجود: 404');
  r = await call(ca, 'POST', '/api/comments/abc/report', { code: 'spam' });
  ok(r.status === 404, 'رقم تعليق غلط: 404');
  const anon = await fetch(BASE + '/api/posts/' + pid + '/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"code":"spam"}' });
  ok(anon.status === 401, 'من غير تسجيل دخول: ' + anon.status);

  // حساب خاص: اللي مش متابع مايشوفش المنشور فمايقدرش يبلّغ عليه (ومايعرفش إنه موجود)
  await call(cc, 'PUT', '/api/me/privacy', { private: true });
  const pc = await call(cc, 'POST', '/api/posts', { body: 'منشور خاص' });
  const ppid = pc.body && (pc.body.post ? pc.body.post.id : pc.body.id);
  r = await call(ca, 'POST', '/api/posts/' + ppid + '/report', { code: 'spam' });
  ok(r.status === 404, 'منشور حساب خاص: 404 ' + r.status);

  r = await call(ca, 'GET', '/api/admin/reports');
  ok(r.status === 403, 'حد مش أدمن: 403');
  r = await call(cadm, 'GET', '/api/admin/reports');
  const list = (r.body && r.body.reports) || [];
  const rp = list.find(x => x.kind === 'post'), rc = list.find(x => x.kind === 'comment');
  ok(r.status === 200 && list.length === 2, 'الأدمن شايف بلاغين: ' + list.length);
  ok(!!rp && rp.snippet === 'منشور تجربة للبلاغ' && rp.postId === String(pid) && rp.target === b && rp.reason === 'spam: إعلانات', 'بلاغ المنشور: ' + JSON.stringify(rp));
  ok(!!rc && rc.snippet === 'تعليق تجربة' && rc.commentId === String(cid), 'بلاغ التعليق: ' + JSON.stringify(rc));
  ok(!JSON.stringify(list).includes('pass'), 'مفيش بيانات حساسة في الرد');
  await call(cb, 'DELETE', '/api/comments/' + cid);
  r = await call(cadm, 'GET', '/api/admin/reports');
  const rc2 = (r.body.reports || []).find(x => x.kind === 'comment');
  ok(!!rc2 && rc2.gone === true, 'التعليق اتمسح: البلاغ بيقول «اتمسح» والبلاغ نفسه فاضل');
} catch (e) { console.error(e); failures++; }
finally { if (server) server.kill('SIGTERM'); }
if (failures) { console.error('content-report: ' + failures + ' failed'); process.exit(1); }
console.log('content-report: ok');
process.exit(0);
