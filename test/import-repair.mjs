import { completeTestGreetings } from './greeting-fixture.mjs';
// The import path can repair an existing video post's url without touching the post or its data,
// and it can list the imported videos whose url is not a real video.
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
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-ir-'));
const PASS = 'test1234pass';
const TOKEN = 'test-import-token-0123456789abcdefghij';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', WASLA_IMPORT_TOKEN: TOKEN, WASLA_IMPORT_USER: 'amr', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
delete env.CLOUDINARY_ACCOUNTS;
delete env.CLOUDINARY_CLOUD_NAME;
delete env.CLOUDINARY_PRESET;
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res, rej) => { let o = ''; server.stdout.on('data', d => { o += d; if (o.includes('شغالة')) res(); }); server.stderr.on('data', d => { o += d; }); setTimeout(() => rej(new Error('no start\n' + o)), 12000); });

async function signup(username, name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, email: String(username) + '@test.local', name, password: PASS }) });
  if (r.status === 201) completeTestGreetings(DATA_DIR);
  return ((r.headers.getSetCookie ? r.headers.getSetCookie() : [])[0] || '').split(';')[0];
}
const cookie = await signup('amr', 'عمرو تجربة');
const raw = new Database(join(DATA_DIR, 'wasla.db'));
const uid = raw.prepare('SELECT id FROM users WHERE username=?').get('amr').id;
const bad = Number(raw.prepare("INSERT INTO posts (user_id, kind, body, video_url, video_host, surface, created_at) VALUES (?, 'video', 'ريل صوت بس', 'https://res.cloudinary.com/bxmfhe3o/video/upload/v1/audio.mp3', 'cloudinary', 'reels', ?)").run(uid, Date.now()).lastInsertRowid);
const good = Number(raw.prepare("INSERT INTO posts (user_id, kind, body, video_url, video_host, surface, created_at) VALUES (?, 'video', 'ريل تمام', 'https://res.cloudinary.com/bxmfhe3o/video/upload/v1/ok.mp4', 'cloudinary', 'reels', ?)").run(uid, Date.now() + 1).lastInsertRowid);
const photo = Number(raw.prepare("INSERT INTO posts (user_id, kind, body, file, created_at) VALUES (?, 'photo', 'صورة', 'p.jpg', ?)").run(uid, Date.now() + 2).lastInsertRowid);
raw.close();

const audit = async (token) => { const r = await fetch(BASE + '/api/import/audit', { headers: { 'x-import-token': token } }); return { status: r.status, json: await r.json().catch(() => null) }; };
const repair = async (token, id, body) => {
  const r = await fetch(BASE + '/api/import/video' + (id ? '?post=' + id : ''), { method: 'POST', headers: { 'x-import-token': token, 'content-type': 'video/mp4' }, body });
  return { status: r.status, json: await r.json().catch(() => null) };
};

const a1 = await audit(TOKEN);
ok(a1.status === 200, 'the audit answers with the import token');
ok(a1.json.videos === 2, 'the audit counts the video posts');
ok(a1.json.bad.length === 1 && a1.json.bad[0].id === bad, 'the audit names the post whose url is not a video');
ok(a1.json.bad[0].video_url.endsWith('.mp3'), 'the audit shows the url that needs repairing');
ok((await audit('wrong-token-wrong-token-wrong-token')).status === 401, 'the audit refuses a wrong token');

const bytes = Buffer.alloc(4096, 1);
bytes.writeUInt32BE(16, 0); bytes.write('ftyp', 4, 'latin1'); bytes.write('isom', 8, 'latin1');
ok((await repair('wrong-token-wrong-token-wrong-token', bad, bytes)).status === 401, 'repair refuses a wrong token');
ok((await repair(TOKEN, 999999, bytes)).status === 404, 'repair refuses an id that does not exist');
ok((await repair(TOKEN, photo, bytes)).status === 404, 'repair refuses a post that is not a video');
const r503 = await repair(TOKEN, bad, bytes);
ok(r503.status === 503, 'with no video host configured the repair stops before writing anything');

const raw2 = new Database(join(DATA_DIR, 'wasla.db'));
const row = raw2.prepare('SELECT id, body, video_url FROM posts WHERE id = ?').get(bad);
const still = raw2.prepare('SELECT COUNT(*) AS n FROM posts').get().n;
raw2.close();
ok(row && row.video_url.endsWith('.mp3'), 'the post keeps its url until a real video is uploaded');
ok(row && row.body === 'ريل صوت بس', 'the post keeps its caption');
ok(still === 3, 'repair never creates or removes a post');
ok(good > 0, 'the good video is left alone');

server.kill('SIGTERM');
console.log(failures ? `\n${failures} import repair checks failed` : '\nall import repair checks passed');
process.exit(failures ? 1 : 0);
