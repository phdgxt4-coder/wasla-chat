// قاعدة الحساب المقفول: البروفايل والفيديوهات بتظهر للمتابعين المعتمدين بس.
// الحسابات العامة زي ما هي. وصفحة الإدارة القديمة ماتسيبش الدومين التاني يفتحها.
// بيشغّل السيرفر الحقيقي، وبيعمل حسابات ومنشورات فيديو مباشرة في قاعدة البيانات المؤقتة.
import { completeTestGreetings } from './greeting-fixture.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openDatabase } = require(join(ROOT, 'src/db.js'));

let failures = 0;
function ok(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}

const PORT = 5200 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-private-vis-'));
const PASS = 'test1234pass';
const ADMIN_SECRET = 'ab12cd34ef56gh78ij90kl12mn34';
let server = null;

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off', SWEEP_MS: '200', BLOB_PAGE: '1', ADMIN_PATH: ADMIN_SECRET };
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
async function call(method, path, body, cookie, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  if (body !== undefined && typeof body !== 'string') headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null;
  try { data = await r.json(); } catch (e) { /* no body */ }
  const sc = r.headers.get('set-cookie') || '';
  const m = sc.match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null, headers: r.headers };
}

// ---------- static: the story viewer buttons have accessible names ----------
const stories = readFileSync(join(ROOT, 'public/stories.js'), 'utf8');
for (const id of ['wsMu', 'wsMo', 'wsCl', 'wsEX', 'wsEM', 'wsPV', 'wsSD']) {
  const m = stories.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`));
  ok(!!m && /aria-label="[^"]+"/.test(m[0]), `story button ${id} has a label for screen readers`);
}

try {
  await startServer();
  const bob = await call('POST', '/api/signup', { username: 'bob_v', email: String('bob_v') + '@test.local', name: 'بوب تجريبي', password: PASS });
  const ann = await call('POST', '/api/signup', { username: 'ann_v', email: String('ann_v') + '@test.local', name: 'آن تجريبي', password: PASS });
  const pub = await call('POST', '/api/signup', { username: 'pub_v', email: String('pub_v') + '@test.local', name: 'عام تجريبي', password: PASS });
  await call('PUT', '/api/me/privacy', { private: true }, bob.cookie);
  ok(bob.status === 201 && ann.status === 201 && pub.status === 201, 'three test accounts created');

  // Video posts go straight into the test database (the upload pipeline is not needed for visibility).
  const db = openDatabase(join(DATA_DIR, 'wasla.db'));
  const uid = u => db.get('SELECT id FROM users WHERE username = ?', u).id;
  const insertVideo = (user, body) => Number(db.run(
    "INSERT INTO posts (user_id, kind, body, file, video_url, video_host, surface, created_at) VALUES (?, 'video', ?, NULL, ?, 'cloudinary', 'reels', ?)",
    uid(user), body, 'https://res.cloudinary.com/test/video/' + user + '.mp4', Date.now()).lastInsertRowid);
  const bobVid = insertVideo('bob_v', 'فيديو مقفول');
  const pubVid = insertVideo('pub_v', 'فيديو عام');

  // Stranger (not a follower) of a private account.
  const feed = await call('GET', '/api/videos', undefined, ann.cookie);
  const feedIds = (feed.data?.videos || []).map(v => v.id);
  ok(feed.status === 200 && feedIds.includes(pubVid), 'a stranger still sees a public account video in the reels feed');
  ok(!feedIds.includes(bobVid), 'a stranger does not see a private account video in the reels feed');

  const bp = await call('GET', '/api/profile/bob_v', undefined, ann.cookie);
  const p = bp.data?.profile || {};
  ok(bp.status === 200 && p.locked === true, 'stranger sees a private profile as locked');
  ok(p.avatar === null && p.cover === null && p.bio === '' && p.title === null, 'locked profile hides photos, bio and title');
  ok(p.posts === 0 && p.followers === 0 && p.following === 0 && p.joined === null, 'locked profile hides counts and join date');
  ok(Array.isArray(bp.data?.items) && bp.data.items.length === 0, 'locked profile lists no videos');
  ok(p.name === 'بوب تجريبي' && p.username === 'bob_v', 'locked profile still shows the name');

  const pp = await call('GET', '/api/profile/pub_v', undefined, ann.cookie);
  ok(pp.status === 200 && pp.data.profile.locked === false, 'a public profile is not locked');
  ok(pp.data.items.some(v => v.id === pubVid), 'a public profile still lists its videos');

  const page = await call('GET', `/p/${bobVid}`, undefined, ann.cookie);
  ok(page.status === 404, 'a stranger cannot open a private account video page');
  const cm = await call('GET', `/api/posts/${bobVid}/comments`, undefined, ann.cookie);
  ok(cm.status === 404, 'a stranger cannot read comments on a private account video');

  // After the stranger follows the private account, the owner's content opens up.
  const follow = await call('POST', '/api/follow/bob_v', undefined, ann.cookie);
  ok(follow.status === 200 && follow.data.followed === true, 'a public member follows the private account at once');
  const feed2 = await call('GET', '/api/videos', undefined, ann.cookie);
  ok((feed2.data?.videos || []).some(v => v.id === bobVid), 'a follower sees the private account video in the reels feed');
  const bp2 = await call('GET', '/api/profile/bob_v', undefined, ann.cookie);
  ok(bp2.data.profile.locked === false && bp2.data.items.some(v => v.id === bobVid), 'a follower sees the private profile and its video');
  db.close?.();

  // Legacy upload page: closed to other sites, same-origin only.
  const blobPage = await call('GET', '/api/stats/blob-page', undefined, undefined);
  const csp = blobPage.headers.get('content-security-policy') || '';
  ok(blobPage.status === 200 && /frame-ancestors 'self'/.test(csp) && !/frame-ancestors \*/.test(csp), 'legacy upload page only frames from its own site');
  ok((blobPage.headers.get('x-frame-options') || '') === 'SAMEORIGIN', 'legacy upload page sends SAMEORIGIN framing header');
  const blobPre = await call('OPTIONS', '/api/stats/blob', undefined, undefined);
  ok(!blobPre.headers.get('access-control-allow-origin'), 'legacy upload routes send no wildcard CORS header');
  const key = (await import('node:crypto')).createHash('sha256').update(ADMIN_SECRET + ':blob').digest('hex');
  const blobPost = await call('POST', '/api/stats/blob', 'fake-test-bytes', undefined, { 'x-blob-key': key, 'content-type': 'application/octet-stream' });
  ok(blobPost.status === 200 && !blobPost.headers.get('access-control-allow-origin'), 'legacy upload accepts a same-site upload with the right key and sends no wildcard CORS');
  const blobBad = await call('POST', '/api/stats/blob', 'fake-test-bytes', undefined, { 'x-blob-key': 'wrong', 'content-type': 'application/octet-stream' });
  ok(blobBad.status === 404, 'legacy upload refuses a wrong key');
} finally {
  await stopServer();
  rmSync(DATA_DIR, { recursive: true, force: true });
}

if (failures) {
  console.log(`\n${failures} private-visibility check(s) failed`);
  process.exit(1);
}
console.log('\nall private-visibility checks passed');
