import { completeTestGreetings } from './greeting-fixture.mjs';
// Reels order: different per account, stable inside one session.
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
const PORT = 53000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-order-'));
const PASS = 'test1234pass';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

const server = spawn(process.execPath, [join(ROOT, 'server.js')], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res, rej) => { let o = ''; server.stdout.on('data', d => { o += d; if (o.includes('شغالة')) res(); }); server.stderr.on('data', d => { o += d; }); setTimeout(() => rej(new Error('server did not start\n' + o)), 12000); });

async function signup(username) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, email: String(username) + '@test.local', name: username, password: PASS }) });
  if (r.status === 201) completeTestGreetings(DATA_DIR);
  const cookie = (r.headers.getSetCookie()[0] || '').split(';')[0];
  return cookie;
}
async function order(cookie) {
  const r = await fetch(BASE + '/api/videos?limit=30', { headers: { cookie } });
  const d = await r.json();
  return (d.videos || []).map(v => v.id);
}

const c1 = await signup('order_a');
const c2 = await signup('order_b');
const raw = new Database(join(DATA_DIR, 'wasla.db'));
const a = raw.prepare('SELECT id FROM users WHERE username=?').get('order_a').id;
const now = Date.now();
for (let i = 0; i < 24; i++) raw.prepare("INSERT INTO posts (user_id, kind, body, video_url, video_host, surface, created_at) VALUES (?, 'video', ?, ?, 'cloudinary', 'reels', ?)").run(a, 'فيديو ' + i, 'https://res.cloudinary.com/bxmfhe3o/video/upload/v1/x' + i + '.mp4', now + i);
raw.close();

const a1 = await order(c1), a2 = await order(c1), b1 = await order(c2), b2 = await order(c2);
ok(a1.length === 24, 'the first account gets every video');
ok(a1.join(',') === a2.join(','), 'the order does not change when the same account reloads');
ok(b1.join(',') === b2.join(','), 'the order does not change for the second account either');
ok(a1.join(',') !== b1.join(','), 'the two accounts get different orders');
const same = a1.slice().sort((x, y) => x - y).join(',') === b1.slice().sort((x, y) => x - y).join(',');
ok(same, 'both accounts still get the same videos, just in another order');
const newest = a1.slice().sort((x, y) => y - x).join(',');
ok(a1.join(',') !== newest, 'the order is not simply newest first');
const moved = a1.filter((id, i) => id !== newest.split(',').map(Number)[i]).length;
ok(moved >= 8, 'the order is shuffled hard, not nudged');

server.kill('SIGTERM');
console.log(failures ? `\n${failures} reels order checks failed` : '\nall reels order checks passed');
process.exit(failures ? 1 : 0);
