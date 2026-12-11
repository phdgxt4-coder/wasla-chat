import { completeTestGreetings } from './greeting-fixture.mjs';
// A video watched in reels must not come back in a later session of the same account.
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 54000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-rw-'));
const PASS = 'test1234pass';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res, rej) => { let o = ''; server.stdout.on('data', d => { o += d; if (o.includes('شغالة')) res(); }); server.stderr.on('data', d => { o += d; }); setTimeout(() => rej(new Error('no start\n' + o)), 12000); });

async function login(username, signup) {
  const body = JSON.stringify({ username, email: String(username) + '@test.local', name: username, password: PASS });
  const r = await fetch(BASE + (signup ? '/api/signup' : '/api/login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  if (signup && r.status === 201) completeTestGreetings(DATA_DIR);
  return (r.headers.getSetCookie()[0] || '').split(';')[0];
}
const ids = async (cookie) => (await (await fetch(BASE + '/api/videos?limit=30', { headers: { cookie } })).json()).videos.map(v => v.id);
const watch = async (cookie, id) => (await fetch(BASE + '/api/posts/' + id + '/watched', { method: 'POST', headers: { cookie } })).status;

const c1 = await login('rw_a', true);
const raw = new Database(join(DATA_DIR, 'wasla.db'));
const uid = raw.prepare('SELECT id FROM users WHERE username=?').get('rw_a').id;
const now = Date.now();
for (let i = 0; i < 6; i++) raw.prepare("INSERT INTO posts (user_id, kind, body, video_url, video_host, surface, created_at) VALUES (?, 'video', ?, ?, 'cloudinary', 'reels', ?)").run(uid, 'v' + i, 'https://res.cloudinary.com/bxmfhe3o/video/upload/v1/r' + i + '.mp4', now + i);
raw.close();

const before = await ids(c1);
ok(before.length === 6, 'six videos in the reels feed');
const target = before[0];
ok((await watch(c1, target)) === 200, 'watching a video is recorded');
const sameSession = await ids(c1);
ok(sameSession.length === 6, 'the feed is never emptied by watching');
ok(sameSession[sameSession.length - 1] === target, 'the watched video goes to the back in the same session');
ok(sameSession[0] !== target, 'and is not first again after a refresh');
const c2 = await login('rw_a', false);
const after = await ids(c2);
ok(after.length === 6 && after[after.length - 1] === target && after[0] !== target, 'also in a new session: watched goes last');
// watch everything: oldest-seen first, never empty
for (const id of before) { await watch(c1, id); await new Promise(r => setTimeout(r, 15)); }
const all = await ids(c1);
ok(all.length === 6 && all[0] === target, 'when everything is seen the oldest-seen comes first');

// a different account still sees it
const other = await login('rw_b', true);
const otherIds = await ids(other);
ok(otherIds.includes(target), 'another account still sees that video: watched is per account');

server.kill('SIGTERM');
console.log(failures ? `\n${failures} reels watched checks failed` : '\nall reels watched checks passed');
process.exit(failures ? 1 : 0);
