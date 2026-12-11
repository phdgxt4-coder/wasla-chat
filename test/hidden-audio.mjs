import { completeTestGreetings } from './greeting-fixture.mjs';
// A video post whose url is not a video never shows up where it would be played, and nothing is deleted.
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
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-ha-'));
const PASS = 'test1234pass';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res, rej) => { let o = ''; server.stdout.on('data', d => { o += d; if (o.includes('شغالة')) res(); }); server.stderr.on('data', d => { o += d; }); setTimeout(() => rej(new Error('no start\n' + o)), 12000); });

const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'ha_a', email: String('ha_a') + '@test.local', name: 'تجربة مخفي', password: PASS }) });
if (r.status === 201) completeTestGreetings(DATA_DIR);
const cookie = ((r.headers.getSetCookie ? r.headers.getSetCookie() : [])[0] || '').split(';')[0];
const raw = new Database(join(DATA_DIR, 'wasla.db'));
const uid = raw.prepare('SELECT id FROM users WHERE username=?').get('ha_a').id;
const good = Number(raw.prepare("INSERT INTO posts (user_id, kind, body, video_url, video_host, surface, created_at) VALUES (?, 'video', 'فيديو تمام', 'https://res.cloudinary.com/bxmfhe3o/video/upload/v1/a.mp4', 'cloudinary', 'reels', ?)").run(uid, Date.now()).lastInsertRowid);
const audio = Number(raw.prepare("INSERT INTO posts (user_id, kind, body, video_url, video_host, surface, created_at) VALUES (?, 'video', 'صوت بس', 'https://res.cloudinary.com/bxmfhe3o/video/upload/v1/b.mp3', 'cloudinary', 'reels', ?)").run(uid, Date.now() + 1).lastInsertRowid);
raw.close();
const get = async (p) => (await (await fetch(BASE + p, { headers: { cookie } })).json());

const videos = (await get('/api/videos?limit=30')).videos.map(v => v.id);
ok(videos.includes(good), 'a real video still shows in the reels feed');
ok(!videos.includes(audio), 'the audio-url post does not show in the reels feed');

const feed = (await get('/api/feed?limit=30')).posts.map(p => p.id);
ok(!feed.includes(audio), 'the audio-url post does not show in the feed');

const prof = (await get('/api/profile/ha_a')).items.map(p => p.id);
ok(!prof.includes(audio), 'the audio-url post does not show on the profile');

const raw2 = new Database(join(DATA_DIR, 'wasla.db'));
const row = raw2.prepare('SELECT id, body, video_url FROM posts WHERE id = ?').get(audio);
ok(!!row && row.video_url.endsWith('.mp3'), 'the post is still in the database, nothing was deleted');
ok(!!row && row.body === 'صوت بس', 'its caption is untouched');

// once the url is repaired the post comes back on its own
raw2.prepare("UPDATE posts SET video_url = 'https://res.cloudinary.com/bxmfhe3o/video/upload/v1/b.mp4' WHERE id = ?").run(audio);
raw2.close();
const back = (await get('/api/videos?limit=30')).videos.map(v => v.id);
ok(back.includes(audio), 'after the url is repaired the post shows again with no other change');

server.kill('SIGTERM');
console.log(failures ? `\n${failures} hidden audio checks failed` : '\nall hidden audio checks passed');
process.exit(failures ? 1 : 0);
