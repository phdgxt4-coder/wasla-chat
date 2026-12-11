// تحقق تدقيق المرحلة الأولى (ديسمبر 2026): فويس الجروب بعد انتهاء مدة الرسالة لازم يتقفل.
// بيشغّل السيرفر الحقيقي على قاعدة مؤقتة، والجروب والرسالة بيتعملوا مباشرة في القاعدة المؤقتة بس.
// مابيكلمش أي حساب حقيقي ولا الموقع المنشور.
import { completeTestGreetings } from './greeting-fixture.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openDatabase } = require(join(ROOT, 'src/db.js'));

let failures = 0;
function ok(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}

const PORT = 5550 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-stage1-group-'));
const UPLOAD_DIR = join(DATA_DIR, 'uploads');
const PASS = 'test1234pass';
const ADMIN_SECRET = 'ab12cd34ef56gh78ij90kl12mn34';
let server = null;

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR, BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off', ADMIN_PATH: ADMIN_SECRET };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const onData = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', onData);
    server.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('server did not start')), 10000);
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    server.once('exit', () => resolve());
    server.kill('SIGTERM');
    setTimeout(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } }, 3000);
    server = null;
  });
}
async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null;
  try { data = await r.json(); } catch (e) { /* no body */ }
  const sc = r.headers.get('set-cookie') || '';
  const m = sc.match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}
async function fetchVoice(name, cookie) {
  const r = await fetch(BASE + '/api/voice/' + name, { headers: { Cookie: cookie } });
  await r.arrayBuffer();
  return r.status;
}

try {
  await startServer();
  mkdirSync(UPLOAD_DIR, { recursive: true });
  const alice = await call('POST', '/api/signup', { username: 'alice_g1', email: 'alice_g1@test.local', name: 'أليس جروب', password: PASS });
  const bob = await call('POST', '/api/signup', { username: 'bob_g1', email: 'bob_g1@test.local', name: 'بوب جروب', password: PASS });
  const carol = await call('POST', '/api/signup', { username: 'carol_g1', email: 'carol_g1@test.local', name: 'كارول جروب', password: PASS });
  ok(alice.status === 201 && bob.status === 201 && carol.status === 201, 'three test accounts created');

  const db = openDatabase(join(DATA_DIR, 'wasla.db'));
  const uid = u => db.get('SELECT id FROM users WHERE username = ?', u).id;
  const newBlob = () => {
    const name = randomBytes(16).toString('hex') + '.bin';
    writeFileSync(join(UPLOAD_DIR, name), Buffer.alloc(64, 7));
    return name;
  };

  // الجروب بيتعمل هنا مباشرة في القاعدة (إنشاء الجروب من الواجهة محتاج مفاتيح العميل).
  const gid = Number(db.run("INSERT INTO chat_groups (name, creator_id, key_epoch, created_at) VALUES ('جروب تجريبي', ?, 1, ?)", uid('alice_g1'), Date.now()).lastInsertRowid);
  db.run("INSERT INTO group_members (group_id, user_id, role, pending, joined_at) VALUES (?, ?, 'admin', 0, ?)", gid, uid('alice_g1'), Date.now());
  db.run("INSERT INTO group_members (group_id, user_id, role, pending, joined_at) VALUES (?, ?, 'member', 0, ?)", gid, uid('bob_g1'), Date.now());
  ok(gid > 0, 'test group created with alice and bob as members');

  const gFile = newBlob();
  db.run("INSERT INTO group_messages (group_id, from_id, text, epoch, cid, ts, kind, file, enc) VALUES (?, ?, 'AA==', 1, ?, ?, 'voice', ?, 1)",
    gid, uid('alice_g1'), 'g-voice-1', Date.now(), gFile);
  ok(await fetchVoice(gFile, bob.cookie) === 200, 'group voice: member can fetch a live group message');
  ok(await fetchVoice(gFile, carol.cookie) === 404, 'group voice: non-member gets 404');

  // نفس اللي بيعمله مؤقت المدة (sweep كل دقيقة في الجروبات اللي ليها مدة): بيعلّم الرسالة deleted_at بس.
  db.run('UPDATE group_messages SET deleted_at = ? WHERE file = ?', Date.now(), gFile);
  ok(await fetchVoice(gFile, bob.cookie) === 404, 'group voice: expired (deleted_at set) message is no longer served to members');
} catch (e) {
  console.log('run error: ' + (e && e.message ? e.message : 'unknown'));
  ok(false, 'stage1 group-voice run crashed');
} finally {
  await stopServer();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* temp dir */ }
}

console.log(failures ? `${failures} check(s) failed` : 'all stage1 group-voice checks passed');
process.exit(failures ? 1 : 0);
