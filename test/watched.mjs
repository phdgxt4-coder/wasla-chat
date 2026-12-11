import { completeTestGreetings } from './greeting-fixture.mjs';
// Watched videos: inside one session a video stays in the feed, in a later session it is gone,
// and the watched list still offers it again. Runs a real server on a temp data folder.
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 50000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-watched-'));
const PASS = 'test1234pass';
let failures = 0;
let server = null;
function ok(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}
function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 12000);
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
const ids = list => (list || []).map(p => p.id);

try {
  await startServer();
  const ann = await call('POST', '/api/signup', { username: 'ann_watch', email: String('ann_watch') + '@test.local', name: 'أن', password: PASS });
  const ben = await call('POST', '/api/signup', { username: 'ben_watch', email: String('ben_watch') + '@test.local', name: 'بن', password: PASS });
  ok(!!ann.cookie && !!ben.cookie, 'signed up two accounts');
  await call('POST', '/api/posts', { body: 'منشور نصي عادي' }, ann.cookie);
  // A video post needs an outside video host, so the row is written straight into the test database.
  const raw = new Database(join(DATA_DIR, 'wasla.db'));
  const annId = raw.prepare('SELECT id FROM users WHERE username = ?').get('ann_watch').id;
  const videoId = Number(raw.prepare("INSERT INTO posts (user_id, kind, body, video_url, video_host, surface, created_at) VALUES (?, 'video', ?, ?, 'test', 'feed', ?)").run(annId, 'فيديو #تجربة', 'https://example.test/v.mp4', Date.now()).lastInsertRowid);
  raw.close();

  let feed = await call('GET', '/api/feed', undefined, ben.cookie);
  ok(ids(feed.data.posts).includes(videoId), 'the video shows in the feed before watching it');
  const textId = ids(feed.data.posts).find(id => id !== videoId);
  ok(!!textId, 'the text post shows too');
  ok(feed.data.watched === 0, 'nothing is watched yet');

  const mark = await call('POST', `/api/posts/${videoId}/watched`, {}, ben.cookie);
  ok(mark.status === 200 && mark.data.watched === 1, 'watching the video records it');

  feed = await call('GET', '/api/feed', undefined, ben.cookie);
  ok(ids(feed.data.posts).includes(videoId), 'inside the same session the video is still in the feed');

  // a fresh sign-in is a new session
  const again = await call('POST', '/api/login', { username: 'ben_watch', password: PASS });
  ok(!!again.cookie && again.cookie !== ben.cookie, 'signed in again with a new session');
  feed = await call('GET', '/api/feed', undefined, again.cookie);
  ok(!ids(feed.data.posts).includes(videoId), 'after signing in again the watched video is gone from the feed');
  ok(ids(feed.data.posts).includes(textId), 'the post that was not watched is still there');
  ok(feed.data.watched === 1, 'the feed says one video was watched');

  const watched = await call('GET', '/api/watched', undefined, again.cookie);
  ok(ids(watched.data.posts).includes(videoId), 'the watched list still has the video for a rewatch');
  const one = await call('GET', `/api/posts/${videoId}`, undefined, again.cookie);
  ok(one.status === 200 && one.data.post.id === videoId, 'the watched video can still be opened again');

  // watching it again in this session keeps it visible for the rest of the session
  await call('POST', `/api/posts/${videoId}/watched`, {}, again.cookie);
  feed = await call('GET', '/api/feed', undefined, again.cookie);
  ok(ids(feed.data.posts).includes(videoId), 'a rewatch in the new session brings it back for that session');
  const third = await call('POST', '/api/login', { username: 'ben_watch', password: PASS });
  feed = await call('GET', '/api/feed', undefined, third.cookie);
  ok(!ids(feed.data.posts).includes(videoId), 'and it is gone again in the session after that');

  const other = await call('GET', '/api/feed', undefined, ann.cookie);
  ok(ids(other.data.posts).includes(videoId), 'another member still sees the video in their own feed');
} catch (e) {
  ok(false, 'test run finished without crashing: ' + (e && e.message));
} finally {
  await stopServer();
  rmSync(DATA_DIR, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} FAILED` : '\nall watched-video checks passed');
process.exit(failures ? 1 : 0);
