// الستوري اللي عدّى وقته: الصف والملف والنسخ المصغّرة والمشاهدات كلهم بيتشالوا، والستوري الحيّ مايتلمسش.
// Run: npm test (or node test/story-sweep.mjs).
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { completeTestGreetings } from './greeting-fixture.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 52100 + Math.floor(Math.random() * 700);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-story-sweep-'));
const UPLOADS = join(DATA_DIR, 'uploads');
const PASS = 'test1234pass';
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function jpeg(bytes) {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(Math.max(0, bytes - 4))]);
}
function startServer() {
  return new Promise((resolve, reject) => {
    // المسح كل ٢٠٠ مللي بدل دقيقة، عشان الاختبار مايستناش.
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: UPLOADS, BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off', SWEEP_MS: '200' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', on); server.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 15000);
  });
}
async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null; try { data = await r.json(); } catch (e) { /* مش JSON */ }
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}
async function postStory(cookie, size) {
  const r = await fetch(BASE + '/api/stories', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Cookie: cookie }, body: jpeg(size) });
  const data = await r.json().catch(() => null);
  return { status: r.status, data };
}

try {
  await startServer();
  const u = await call('POST', '/api/signup', { username: 'story_owner', email: 'story_owner@test.local', name: 'صاحب الستوري', password: PASS });
  ok(u.status === 201, 'account created');
  const cookie = u.cookie;

  const old = await postStory(cookie, 4096);
  const live = await postStory(cookie, 2048);
  ok(old.status === 201 && old.data && old.data.story && old.data.story.id, 'an expired-candidate story is created');
  ok(live.status === 201 && live.data && live.data.story && live.data.story.id, 'a live story is created');
  const oldName = String(old.data.story.url || '').replace('/uploads/', '');
  const liveName = String(live.data.story.url || '').replace('/uploads/', '');
  ok(existsSync(join(UPLOADS, oldName)) && existsSync(join(UPLOADS, liveName)), 'both story images are on disk');

  // نسخة مصغّرة زي اللي image-variants بيعملها، عشان نتأكد إنها بتتشال مع الأصل.
  mkdirSync(join(UPLOADS, 'v'), { recursive: true });
  const variant = join(UPLOADS, 'v', oldName.replace(/\.[a-z0-9]+$/i, '') + '-400.jpg');
  writeFileSync(variant, Buffer.alloc(700));
  ok(existsSync(variant), 'a thumbnail variant exists next to the expired story');

  const db = new Database(join(DATA_DIR, 'wasla.db'), { timeout: 3000 });
  const oldId = Number(old.data.story.id);
  const liveId = Number(live.data.story.id);
  const owner = db.prepare('SELECT id FROM users WHERE username = ?').get('story_owner').id;
  db.prepare('INSERT INTO story_views (story_id, viewer_id, viewed_at) VALUES (?, ?, ?)').run(oldId, owner, Date.now());
  db.prepare('UPDATE stories SET expires_at = ? WHERE id = ?').run(Date.now() - 1000, oldId);
  const before = db.prepare('SELECT bytes FROM upload_bytes WHERE user_id = ?').get(owner);
  db.close();
  ok(!!before && before.bytes > 0, 'the upload counter holds the story bytes before the sweep (' + (before && before.bytes) + ')');

  // المسح بيشتغل كل ٢٠٠ مللي.
  await sleep(1200);

  const db2 = new Database(join(DATA_DIR, 'wasla.db'), { timeout: 3000 });
  const stillOld = db2.prepare('SELECT id FROM stories WHERE id = ?').get(oldId);
  const stillLive = db2.prepare('SELECT id FROM stories WHERE id = ?').get(liveId);
  const views = db2.prepare('SELECT COUNT(*) AS n FROM story_views WHERE story_id = ?').get(oldId).n;
  const after = db2.prepare('SELECT bytes FROM upload_bytes WHERE user_id = ?').get(owner);
  db2.close();

  ok(!stillOld, 'the expired story row is gone');
  ok(views === 0, 'its story_views rows are gone');
  ok(!existsSync(join(UPLOADS, oldName)), 'its image file is gone from disk');
  ok(!existsSync(variant), 'its thumbnail variant is gone too');
  ok(!!stillLive, 'the live story row is untouched');
  ok(existsSync(join(UPLOADS, liveName)), 'the live story image is untouched');
  ok(!!after && before && after.bytes === before.bytes - 4096, 'the upload counter gave the freed bytes back (' + (before && before.bytes) + ' -> ' + (after && after.bytes) + ')');

  const list = await call('GET', '/api/stories', undefined, cookie);
  const ids = ((list.data && list.data.groups) || []).flatMap(g => (g.stories || []).map(s => String(s.id)));
  ok(!ids.includes(String(oldId)) && ids.includes(String(liveId)), 'the stories list shows the live one only: ' + JSON.stringify(ids));
} catch (e) {
  ok(false, 'run: ' + (e && e.message));
} finally {
  if (server) server.kill();
  rmSync(DATA_DIR, { recursive: true, force: true });
}
console.log(failures ? failures + ' story sweep check(s) failed' : 'all story sweep checks passed');
process.exit(failures ? 1 : 0);
