// TikTok link posts: only the owner's two accounts may publish one, and the check is on the server.
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 48900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-tt-'));
const PASS = 'test1234pass';
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function start() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('no start\n' + out)), 12000);
  });
}
async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null; try { data = await r.json(); } catch (e) {}
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}
async function signup(name) {
  const r = await call('POST', '/api/signup', { username: name, email: String(name) + '@test.local', name: 'اسم تجريبي', password: PASS });
  if (!r.cookie) throw new Error('signup failed for ' + name + ' ' + JSON.stringify(r.data));
  return r.cookie;
}

try {
  await start();
  const owner = await signup('phdgxt4');
  const other = await signup('amr');

  const meOwner = await call('GET', '/api/me', undefined, owner);
  const meOther = await call('GET', '/api/me', undefined, other);
  ok(meOwner.data && meOwner.data.user.tiktokImport === true, 'the owner account is allowed the tiktok link control');
  ok(meOther.data && meOther.data.user.tiktokImport === false, 'another account is not allowed the control');

  const url = 'https://www.tiktok.com/@someone/video/7412345678901234567';
  const denied = await call('POST', '/api/posts/tiktok', { url, caption: 'من الاستكشاف' }, other);
  ok(denied.status === 403 && denied.data && denied.data.error === 'not_allowed', 'the API rejects the tiktok link from another account');

  const resolved = await call('POST', '/api/posts/tiktok/resolve', { url }, owner);
  ok(resolved.status === 200 && resolved.data && resolved.data.id === '7412345678901234567', 'the preview resolves a full tiktok link to its video id');

  const resolvedDenied = await call('POST', '/api/posts/tiktok/resolve', { url }, other);
  ok(resolvedDenied.status === 403 && resolvedDenied.data && resolvedDenied.data.error === 'not_allowed', 'another account cannot resolve a link either');

  const bad = await call('POST', '/api/posts/tiktok', { url: 'https://example.com/v/1' }, owner);
  ok(bad.status === 400 && bad.data && bad.data.error === 'bad_link', 'a non-tiktok link is rejected for the owner too');

  const made = await call('POST', '/api/posts/tiktok', { id: resolved.data.id, handle: resolved.data.handle, url, caption: 'ريل من تيك توك' }, owner);
  ok(made.status === 201 && made.data && made.data.post && made.data.post.tiktok && made.data.post.tiktok.id === '7412345678901234567', 'the owner gets a post that renders as a tiktok player');
  ok(made.data && made.data.post && made.data.post.video === null, 'no downloaded file is stored for a tiktok link');

  const pid = made.data && made.data.post && made.data.post.id;
  const ownExplore = await call('GET', '/api/explore/feed?limit=20', undefined, owner);
  ok(!!((ownExplore.data && ownExplore.data.posts) || []).find(p => p.id === pid), 'the author sees the tiktok reel in explore');

  const otherExplore = await call('GET', '/api/explore/feed?limit=20', undefined, other);
  ok(!!((otherExplore.data && otherExplore.data.posts) || []).find(p => p.id === pid), 'another account sees the tiktok reel in explore too');

  const ownFeed = await call('GET', '/api/feed?limit=50', undefined, owner);
  ok(!!((ownFeed.data && ownFeed.data.posts) || []).find(p => p.id === pid), 'and it shows in the home feed');
} catch (e) {
  ok(false, 'threw: ' + (e && e.message));
} finally {
  if (server) server.kill();
  console.log(failures ? failures + ' failed' : 'tiktok-link: ok');
  process.exit(failures ? 1 : 0);
}
