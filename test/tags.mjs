import { completeTestGreetings } from './greeting-fixture.mjs';
// Checks for hashtags: reading them out of a post, the trending list, the tag page, and that deleting
// a post removes its tags. Part 1 runs the tag helpers on a temp database; part 2 runs a real server.
// Run: node test/tags.mjs (also part of npm test).
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openDatabase } = require(join(ROOT, 'src/db.js'));
const tags = require(join(ROOT, 'src/tags.js'));

const PORT = 49000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-tags-'));
const PASS = 'test1234pass';
let failures = 0;
let server = null;
function ok(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}

// ---------- part 1: reading tags out of text ----------
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
ok(eq(tags.tagsIn('أول منشور #مصر #وصلة'), ['مصر', 'وصلة']), 'reads Arabic hashtags');
ok(eq(tags.tagsIn('hello #Test and #test'), ['test']), 'a repeated tag is stored once, case does not matter');
ok(eq(tags.tagsIn('no hashtags here'), []), 'text with no hashtags gives nothing');
ok(eq(tags.tagsIn('#واحد #اتنين #تلاتة #أربعة #خمسة #ستة #سبعة #تمانية #تسعة #عشرة #حداشر #اتناشر').length, 10), 'stops at 10 tags per post');
ok(eq(tags.tagsIn('a #b#c'), ['b', 'c']), 'two tags with no space between them both count');
ok(eq(tags.tagsIn('#'), []), 'a lone # is not a tag');
ok(tags.norm('#  مصر ') === 'مصر', 'norm strips the # and the spaces');
ok(tags.norm('TeSt') === 'test', 'norm lowercases latin tags');
ok(tags.tagsIn('#' + 'x'.repeat(60))[0].length === 40, 'a very long tag is cut at 40 characters');

// ---------- part 2: backfill on an old database ----------
const dir = mkdtempSync(join(tmpdir(), 'wasla-tagsdb-'));
const db = openDatabase(join(dir, 'old.db'));
const uid = Number(db.run("INSERT INTO users (username, name, pass_hash, is_bot, created_at) VALUES ('old_user', 'قديم', 'x', 0, ?)", Date.now()).lastInsertRowid);
db.run("INSERT INTO posts (user_id, kind, body, created_at) VALUES (?, 'text', 'منشور قديم #قديم #مصر', ?)", uid, Date.now());
ok(db.get('SELECT COUNT(*) AS n FROM post_tags').n === 0, 'old posts start with no tag rows');
ok(tags.backfillTags(db) === 2, 'backfill reads tags out of the old posts');
ok(db.get('SELECT COUNT(*) AS n FROM post_tags').n === 2, 'backfill wrote the tags');
ok(tags.backfillTags(db) === 0, 'a second backfill does nothing');
db.run("DELETE FROM posts WHERE user_id = ?", uid);
ok(db.get('SELECT COUNT(*) AS n FROM post_tags').n === 0, 'deleting the post deletes its tags');

// ---------- part 3: a real server ----------
function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const onData = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', onData);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code + '\n' + out)); });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 10000);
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

try {
  await startServer();
  const ann = await call('POST', '/api/signup', { username: 'ann_tag', email: String('ann_tag') + '@test.local', name: 'أن', password: PASS });
  const ben = await call('POST', '/api/signup', { username: 'ben_tag', email: String('ben_tag') + '@test.local', name: 'بن', password: PASS });
  ok(ann.status === 200 || ann.status === 201, 'signed up the first account');
  ok(ben.status === 200 || ben.status === 201, 'signed up the second account');

  const p1 = await call('POST', '/api/posts', { body: 'أول منشور #مصر #وصلة' }, ann.cookie);
  ok(!!p1.data?.post?.id, 'published a post with Arabic hashtags');
  const p2 = await call('POST', '/api/posts', { body: 'hello #مصر world' }, ben.cookie);
  ok(!!p2.data?.post?.id, 'published a second post with the same hashtag');
  await call('POST', '/api/posts', { body: 'منشور من غير وسم' }, ann.cookie);

  const trends = await call('GET', '/api/tags/trends', undefined, ann.cookie);
  const trendList = trends.data?.tags || [];
  const masr = trendList.find(t => t.tag === 'مصر');
  ok(!!masr && masr.posts === 2, 'the trending list counts both posts for #مصر');
  ok(!!trendList.find(t => t.tag === 'وصلة' && t.posts === 1), 'the trending list has #وصلة once');
  ok(!trendList.find(t => t.tag === 'منشور'), 'text that is not a hashtag is not in the list');

  const page = await call('GET', '/api/tags/' + encodeURIComponent('مصر'), undefined, ben.cookie);
  ok(page.status === 200 && page.data.total === 2, 'the tag page says how many posts have #مصر');
  ok(page.data.posts.length === 2 && page.data.posts.every(p => /#مصر/.test(p.body)), 'the tag page returns both posts');
  ok(page.data.posts[0].id > page.data.posts[1].id, 'the newest post comes first');

  const upper = await call('GET', '/api/tags/' + encodeURIComponent('مصر'), undefined, ben.cookie);
  ok(upper.status === 200 && upper.data.total === 2, 'the same tag page loads for the second account');

  const none = await call('GET', '/api/tags/nothinghere', undefined, ben.cookie);
  ok(none.status === 200 && none.data.total === 0 && none.data.posts.length === 0, 'an unused tag returns an empty page');

  const empty = await call('GET', '/api/tags/%20', undefined, ben.cookie);
  ok(empty.status === 404, 'an empty tag is refused');

  const post = await call('POST', '/api/posts', { body: 'بوست #TEST' }, ben.cookie);
  const testTag = await call('GET', '/api/tags/test', undefined, ann.cookie);
  ok(testTag.data.total === 1 && testTag.data.posts[0].id === post.data.post.id, 'a latin tag is found by its lowercase name');
  const upperUrl = await call('GET', '/api/tags/TEST', undefined, ann.cookie);
  ok(upperUrl.status === 200 && upperUrl.data.total === 1, 'a latin tag typed in capitals finds the same posts');
  const testTrend = await call('GET', '/api/tags/trends', undefined, ann.cookie);
  ok((testTrend.data.tags.find(t => t.tag === 'test') || {}).posts === 1, 'the trending list stores the latin tag in lowercase');

  const del = await call('DELETE', '/api/posts/' + p1.data.post.id, undefined, ann.cookie);
  ok(del.status === 200, 'the owner deleted the first post');
  const after = await call('GET', '/api/tags/' + encodeURIComponent('مصر'), undefined, ben.cookie);
  ok(after.data.total === 1, 'the deleted post left the tag page');
  const afterTrends = await call('GET', '/api/tags/trends', undefined, ben.cookie);
  ok((afterTrends.data.tags.find(t => t.tag === 'مصر') || {}).posts === 1, 'the trending count dropped with it');
  const gone = await call('GET', '/api/tags/' + encodeURIComponent('وصلة'), undefined, ben.cookie);
  ok(gone.data.total === 0, 'a tag that was only on the deleted post is empty now');

  const anon = await call('GET', '/api/tags/trends');
  ok(anon.status === 401, 'the trending list needs a signed-in account');
} catch (e) {
  ok(false, 'test run finished without crashing: ' + (e && e.message));
} finally {
  await stopServer();
  rmSync(DATA_DIR, { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} FAILED` : '\nall tag checks passed');
process.exit(failures ? 1 : 0);
