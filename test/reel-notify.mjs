import { completeTestGreetings } from './greeting-fixture.mjs';
// A reel like and a reel comment land in the same notification system as follow, like, comment and message.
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
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-rn-'));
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
const post = async (cookie, path, body) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const notis = async (cookie) => (await (await fetch(BASE + '/api/notifications', { headers: { cookie } })).json());

const owner = await login('rn_owner', true);
const fan = await login('rn_fan', true);
const raw = new Database(join(DATA_DIR, 'wasla.db'));
const ownerId = raw.prepare('SELECT id FROM users WHERE username=?').get('rn_owner').id;
const vid = Number(raw.prepare("INSERT INTO posts (user_id, kind, body, video_url, video_host, surface, created_at) VALUES (?, 'video', 'ريل تجربة', 'https://res.cloudinary.com/bxmfhe3o/video/upload/v1/rn.mp4', 'cloudinary', 'reels', ?)").run(ownerId, Date.now()).lastInsertRowid);
raw.close();

ok((await notis(owner)).items.length === 0, 'the owner starts with no notifications');

const like = await post(fan, '/api/posts/' + vid + '/like');
ok(like.status === 200 && like.json.liked === true, 'a fan likes the reel');
const afterLike = await notis(owner);
const likeNoti = afterLike.items.find(n => n.kind === 'like' && Number(n.refId) === vid);
ok(!!likeNoti, 'the reel like shows up in the owner notifications');
ok(likeNoti && likeNoti.refKind === 'video', 'the notification says the target is a reel');
ok(likeNoti && likeNoti.actor && likeNoti.actor.username === 'rn_fan', 'the notification names who liked it');
ok(afterLike.unread === 1, 'the unread badge counts the reel like');

const cm = await post(fan, '/api/posts/' + vid + '/comments', { body: 'ريل حلو' });
ok(cm.status === 201, 'a fan comments on the reel');
const afterCm = await notis(owner);
const cmNoti = afterCm.items.find(n => n.kind === 'comment' && Number(n.refId) === vid);
ok(!!cmNoti, 'the reel comment shows up in the owner notifications');
ok(cmNoti && cmNoti.refKind === 'video', 'the comment notification says the target is a reel');
ok(afterCm.unread === 2, 'the unread badge counts the reel comment too');

const fol = await post(fan, '/api/follow/rn_owner');
ok(fol.status === 200, 'the same fan follows the owner');
const afterFol = await notis(owner);
ok(afterFol.items.some(n => n.kind === 'follow'), 'follow lands in the same list, so reels share one notification system');

await post(owner, '/api/notifications/read');
ok((await notis(owner)).unread === 0, 'opening the list clears the badge for all of them');

server.kill('SIGTERM');
console.log(failures ? `\n${failures} reel notification checks failed` : '\nall reel notification checks passed');
process.exit(failures ? 1 : 0);
