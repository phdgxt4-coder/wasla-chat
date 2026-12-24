import { completeTestGreetings } from './greeting-fixture.mjs';
// Music library from the repo folder: lines in tracks.json hide and show folder songs; admin songs stay.
// Also covers the unread counter ignoring a deleted message. Runs on temp folders.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 48000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-music-'));
const MUSIC = mkdtempSync(join(tmpdir(), 'wasla-music-seed-'));
const PASS = 'music-test123';
let server, failures = 0;
const check = (c, l) => { console.log(`${c ? 'PASS' : 'FAIL'} ${l}`); if (!c) failures++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
function start() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), MUSIC_SEED_DIR: MUSIC, BOT_ENABLED: '0', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', c => { out += c; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', c => { out += c; });
    setTimeout(() => reject(new Error('startup timeout ' + out)), 10000).unref();
  });
}
function stop() {
  return new Promise(resolve => {
    if (!server) return resolve();
    const c = server; server = null;
    c.once('exit', resolve); c.kill('SIGTERM');
    setTimeout(() => { try { c.kill('SIGKILL'); } catch {} }, 3000).unref();
  });
}
async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null; try { data = await r.json(); } catch {}
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}
const names = async cookie => ((await call('GET', '/api/stories/music', undefined, cookie)).data.tracks || []).map(t => t.name).sort().join(',');
const manifest = list => writeFileSync(join(MUSIC, 'tracks.json'), JSON.stringify(list));
const restart = async () => { await stop(); await start(); };

try {
  writeFileSync(join(MUSIC, 'a.mp3'), Buffer.from('aaaa'));
  writeFileSync(join(MUSIC, 'b.mp3'), Buffer.from('bbbb'));
  manifest([{ file: 'a.mp3', title: 'Song A', artist: 'X' }, { file: 'b.mp3', title: 'Song B', artist: 'X' }]);
  await start();
  const u = await call('POST', '/api/signup', { username: 'music_user', email: String('music_user') + '@test.local', name: 'اسم تجريبي', password: PASS });
  check(u.status === 201 || u.status === 200, 'test member signs up');
  check(await names(u.cookie) === 'Song A,Song B', 'both listed songs appear');

  // An admin song published on the site (not from the repo folder).
  await stop();
  const db = new Database(join(DATA_DIR, 'wasla.db'));
  db.prepare("INSERT INTO music_tracks (title, artist, lyrics, file, mime, created_at, active) VALUES ('Admin Song', 'adm', '', 'deadbeefdeadbeef.mus', 'audio/mpeg', ?, 1)").run(Date.now());
  db.close();

  manifest([{ file: 'a.mp3', title: 'Song A', artist: 'X' }]);
  await start();
  check(await names(u.cookie) === 'Admin Song,Song A', 'removing a line hides that folder song, keeps the admin song');

  manifest([{ file: 'a.mp3', title: 'Song A', artist: 'X' }, { file: 'b.mp3', title: 'Song B', artist: 'X' }]);
  await restart();
  check(await names(u.cookie) === 'Admin Song,Song A,Song B', 'restoring the line shows the song again');

  rmSync(join(MUSIC, 'b.mp3'));
  manifest([{ file: 'a.mp3', title: 'Song A', artist: 'X' }]);
  await restart();
  check(await names(u.cookie) === 'Admin Song,Song A', 'removing the line and the file together also hides it');

  // No manifest: every audio file in the folder is a song, titles from "Artist - Title.mp3".
  rmSync(join(MUSIC, 'tracks.json'));
  writeFileSync(join(MUSIC, 'Some Artist - Fresh Song.mp3'), Buffer.from('cccc'));
  writeFileSync(join(MUSIC, 'Some Artist - Fresh Song.lrc'), '[00:01.00]one\n[00:02.00]two');
  await restart();
  const t = (await call('GET', '/api/stories/music', undefined, u.cookie)).data.tracks.find(x => x.name === 'Fresh Song');
  check(t && t.artist === 'Some Artist' && /one/.test(t.lyrics), 'a file named "Artist - Title" gets title, artist and its lyrics file');

  // المجلد بقى فاضي (زي ما حصل لما اتشالت 38 مؤشر LFS من الريبو): الأغاني اللي ملفاتها على
  // الفوليوم لازم تفضل ظاهرة. الإطفاء مسموح بس لما المجلد فيه أغاني فعلاً.
  for (const f of readdirSync(MUSIC)) rmSync(join(MUSIC, f), { recursive: true, force: true });
  await restart();
  const afterEmpty = await names(u.cookie);
  check(/Song A/.test(afterEmpty) && /Fresh Song/.test(afterEmpty), 'an empty repo music folder does not hide songs whose files are on the volume');
  // وأغنية اتقفلت غلط بترجع لوحدها لو ملفها موجود.
  await stop();
  const d3 = new Database(join(DATA_DIR, 'wasla.db'));
  d3.prepare("UPDATE music_tracks SET active = 0 WHERE title = 'Song A'").run();
  // قاعدة قديمة من قبل التصليح: مفيش علامة الإصلاح، فالتشغيل بيرجّع الأغاني اللي ملفها موجود.
  d3.prepare("DELETE FROM app_meta WHERE key = 'music_repair_v1'").run();
  d3.close();
  await start();
  check(/Song A/.test(await names(u.cookie)), 'a from_repo song that was switched off comes back when its file still exists');
  // وبعد الإصلاح، الإطفاء المتعمد بيفضل شغال (مش بيرجع لوحده كل تشغيل).
  await stop();
  const d4 = new Database(join(DATA_DIR, 'wasla.db'));
  d4.prepare("UPDATE music_tracks SET active = 0 WHERE title = 'Song A'").run();
  d4.close();
  await start();
  check(!/Song A/.test(await names(u.cookie)), 'after the repair, a deliberate hide stays hidden');

  // Unread counter ignores a deleted message.
  const bob = await call('POST', '/api/signup', { username: 'unread_bob', email: String('unread_bob') + '@test.local', name: 'اسم تجريبي', password: PASS });
  await stop();
  const d2 = new Database(join(DATA_DIR, 'wasla.db'));
  const idOf = n => d2.prepare('SELECT id FROM users WHERE username = ?').get(n).id;
  const a = idOf('music_user'), b = idOf('unread_bob');
  const cols = d2.prepare('PRAGMA table_info(messages)').all().map(r => r.name);
  const ins = (text, del) => d2.prepare(`INSERT INTO messages (from_id, to_id, text, ts${cols.includes('cid') ? ', cid' : ''}${del ? ', deleted_at' : ''}) VALUES (?, ?, ?, ?${cols.includes('cid') ? ", 'c' || abs(random())" : ''}${del ? ', ?' : ''})`).run(...[a, b, text, Date.now(), ...(del ? [Date.now()] : [])]);
  ins('hello', false); ins('', true);
  d2.prepare('INSERT OR IGNORE INTO contacts (user_id, contact_id, created_at) VALUES (?, ?, ?)').run(b, a, Date.now());
  d2.close();
  await start();
  const bob2 = await call('POST', '/api/login', { username: 'unread_bob', email: String('unread_bob') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const contacts = await call('GET', '/api/contacts', undefined, bob2.cookie);
  const row = (contacts.data.contacts || contacts.data || []).find?.(c => c.username === 'music_user');
  check(row && row.unread === 1, 'unread counts the live message, not the deleted one');
} catch (e) {
  check(false, 'music tests ran: ' + (e && e.message));
} finally {
  await stop();
  rmSync(DATA_DIR, { recursive: true, force: true });
  rmSync(MUSIC, { recursive: true, force: true });
}
if (failures) { console.log(`${failures} FAIL`); process.exit(1); }
console.log('all music and unread checks passed');
