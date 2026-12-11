// تحقق تدقيق المرحلة الأولى (ديسمبر 2026): الحظر يقطع فويس الشات والتفاعل على الرسالة.
// بيشغّل السيرفر الحقيقي على قاعدة مؤقتة، وبيعمل الحسابات والرسايل مباشرة في القاعدة المؤقتة بس.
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

const PORT = 5400 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-stage1-block-'));
const UPLOAD_DIR = join(DATA_DIR, 'uploads');
const PASS = 'test1234pass';
const ADMIN_SECRET = 'ab12cd34ef56gh78ij90kl12mn34';
const THUMBS_UP = '\u{1F44D}';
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
  const alice = await call('POST', '/api/signup', { username: 'alice_s1', email: 'alice_s1@test.local', name: 'أليس تجريبي', password: PASS });
  const bob = await call('POST', '/api/signup', { username: 'bob_s1', email: 'bob_s1@test.local', name: 'بوب تجريبي', password: PASS });
  const carol = await call('POST', '/api/signup', { username: 'carol_s1', email: 'carol_s1@test.local', name: 'كارول تجريبي', password: PASS });
  ok(alice.status === 201 && bob.status === 201 && carol.status === 201, 'three test accounts created');

  const db = openDatabase(join(DATA_DIR, 'wasla.db'));
  const uid = u => db.get('SELECT id FROM users WHERE username = ?', u).id;
  const newBlob = () => {
    const name = randomBytes(16).toString('hex') + '.bin';
    writeFileSync(join(UPLOAD_DIR, name), Buffer.alloc(64, 7));
    return name;
  };

  // ---- فويس الشات المباشر: الطرفين يسمعوا قبل الحظر، والغريب ما يسمعش ----
  const dmFile = newBlob();
  db.run('INSERT INTO messages (from_id, to_id, text, ts, cid, file) VALUES (?, ?, ?, ?, ?, ?)', uid('alice_s1'), uid('bob_s1'), 'AA==', Date.now(), 'dm-voice-1', dmFile);
  const dmId = db.get('SELECT id FROM messages WHERE file = ?', dmFile).id;
  ok(await fetchVoice(dmFile, bob.cookie) === 200, 'DM voice: receiver can fetch before any block');
  ok(await fetchVoice(dmFile, carol.cookie) === 404, 'DM voice: non-member gets 404');

  // ---- صورة في ألبوم شات مباشر: نفس القاعدة ----
  const albumPhoto = newBlob();
  const albumMsg = Number(db.run('INSERT INTO messages (from_id, to_id, text, ts, cid) VALUES (?, ?, ?, ?, ?)', uid('alice_s1'), uid('bob_s1'), 'AA==', Date.now(), 'album-1').lastInsertRowid);
  db.run('INSERT INTO message_photos (message_id, n, name) VALUES (?, 0, ?)', albumMsg, albumPhoto);
  ok(await fetchVoice(albumPhoto, bob.cookie) === 200, 'album photo: receiver can fetch before any block');

  // ---- الحظر يقطع الوصول للفويس والتفاعلات على الرسالة ----
  const blk = await call('POST', '/api/block/alice_s1', undefined, bob.cookie);
  ok(blk.status === 200 || blk.status === 201, 'bob blocks alice');
  ok(await fetchVoice(dmFile, bob.cookie) === 404, 'DM voice: blocked pair gets 404 for the voice file');
  ok(await fetchVoice(dmFile, alice.cookie) === 404, 'DM voice: blocker side also gets 404 (block works both ways)');
  ok(await fetchVoice(albumPhoto, bob.cookie) === 404, 'album photo: blocked pair gets 404');
  const likeB = await call('POST', `/api/messages/${dmId}/like`, {}, bob.cookie);
  ok(likeB.status === 404, 'like on a blocked-pair message returns 404');
  const reactB = await call('POST', `/api/messages/${dmId}/react`, { emoji: THUMBS_UP }, bob.cookie);
  ok(reactB.status === 404, 'react on a blocked-pair message returns 404');
  const pinB = await call('POST', `/api/messages/${dmId}/pin`, {}, bob.cookie);
  ok(pinB.status === 404, 'pin on a blocked-pair message returns 404');
} catch (e) {
  console.log('run error: ' + (e && e.message ? e.message : 'unknown'));
  ok(false, 'stage1 blocked-access run crashed');
} finally {
  await stopServer();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* temp dir */ }
}

console.log(failures ? `${failures} check(s) failed` : 'all stage1 blocked-access checks passed');
process.exit(failures ? 1 : 0);
