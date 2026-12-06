// الوظيفة في الخلفية: من غير شبكة حقيقية ومن غير مستضيف فيديو حقيقي.
// بنتحقق من الحالات، ومن إن مفيش بوست بيتعمل قبل ما الملف يوصل كامل.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { openDatabase } = require('../src/db');
const job = require('../src/import-job');

let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

const dir = mkdtempSync(join(tmpdir(), 'wasla-job-'));
const db = openDatabase(join(dir, 'wasla.db'));
db.run("INSERT INTO users (username, name, pass_hash, is_bot, created_at) VALUES ('amr', 'عمرو', 'x', 0, ?)", Date.now());
job.init(db);

// ===== الجداول =====
ok(!!db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='import_items'"), 'the items table exists');
ok(!!db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='imported_media'"), 'the media table exists');
ok(db.all('PRAGMA table_info(posts)').some(c => c.name === 'sound_credit'), 'posts has a sound credit column');

// ===== الصندوق =====
const queued = job.enqueue(db, [
  'https://www.tiktok.com/@creator1/video/7569984589713606657',
  'https://www.tiktok.com/@creator1',
  'https://example.com/clip.mp4',
  'مش لينك خالص',
  'https://www.tiktok.com/@creator1',
].join('\n'), {});
ok(queued.length === 5, 'every line gets an answer');
ok(queued[0].status === 'queued' && queued[0].id > 0, 'a tiktok video is queued');
ok(queued[1].status === 'queued', 'a profile is queued');
ok(queued[2].status === 'queued', 'a direct mp4 link is queued');
ok(queued[3].status === 'bad_link', 'a line that is not a link is refused');
ok(queued[4].status === 'dup', 'the same line twice is marked as a duplicate');
ok(db.get("SELECT COUNT(*) AS n FROM import_items WHERE kind = 'profile'").n === 1, 'the duplicate is not inserted twice');

// ===== فيديو بينجح: نشر تلقائي واعتماد =====
const mp4 = Buffer.alloc(4096, 1);
mp4.writeUInt32BE(16, 0); mp4.write('ftyp', 4, 'latin1'); mp4.write('isom', 8, 'latin1');
const pageWith = (opts) => '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">' + JSON.stringify({
  __DEFAULT_SCOPE__: { 'webapp.video-detail': { statusCode: opts.statusCode || 0, itemInfo: { itemStruct: {
    id: '7569984589713606657', desc: opts.desc || 'ريل تجربة', author: { uniqueId: 'creator1' },
    video: { playAddr: 'https://v16-webapp-prime.tiktokcdn.com/v.mp4' }, stats: { playCount: 4321 } } } } },
}) + '</script>';
function res(body, opts) {
  const o = opts || {};
  const h = o.headers || {};
  return {
    status: o.status || 200,
    headers: { get: (k) => (h[String(k).toLowerCase()] != null ? h[String(k).toLowerCase()] : null), getSetCookie: () => [] },
    text: async () => body,
    body: o.stream,
  };
}
function streamOf(buf) {
  return new ReadableStream({ start(c) { c.enqueue(new Uint8Array(buf)); c.close(); } });
}
const uploaded = [];
const deps = {
  fetchImpl: async (url) => {
    const u = String(url);
    if (u.indexOf('/video/') >= 0) return res(pageWith({}));
    if (u.indexOf('tiktokcdn') >= 0) return res('', { stream: streamOf(mp4) });
    if (u.indexOf('example.com/clip.mp4') >= 0) return res('', { stream: streamOf(mp4) });
    return res('<html></html>');
  },
  upload: async (buf, meta) => { uploaded.push({ bytes: buf.length, meta }); return { url: 'https://res.cloudinary.com/x/video/upload/v1/a.mp4', provider: 'cloudinary' }; },
  resolve: async () => ['93.184.216.34'],
  owner: 'amr',
  autoPublish: true,
};

const videoItem = db.get('SELECT * FROM import_items WHERE kind = ? ORDER BY id LIMIT 1', 'video');
await job.processItem(db, videoItem, deps);
const afterVideo = db.get('SELECT * FROM import_items WHERE id = ?', videoItem.id);
ok(afterVideo.status === 'published', 'a working video ends published (' + afterVideo.status + ')');
const post = db.get('SELECT * FROM posts WHERE id = ?', afterVideo.post_id);
ok(!!post && post.surface === 'reels', 'the post lands in reels');
ok(!!post && post.body.indexOf('المصدر: @creator1') >= 0, 'the caption carries the source credit');
ok(!!post && post.sound_credit === 'creator1', 'the sound credit is the source creator');
ok(afterVideo.creator === 'creator1' && afterVideo.views === 4321, 'the creator and the view count are kept');
const media = db.get('SELECT * FROM imported_media WHERE id = ?', afterVideo.media_id);
ok(!!media && media.url.indexOf('res.cloudinary.com') >= 0 && media.post_id === post.id, 'the media row points at the post');
ok(uploaded.length === 1 && uploaded[0].meta.mimetype === 'video/mp4', 'the bytes went to the video host as mp4');

// ===== مفيش بوست قبل ما الملف يكمل =====
const postsBefore = db.get('SELECT COUNT(*) AS n FROM posts').n;
const failDeps = Object.assign({}, deps, { upload: async () => { throw Object.assign(new Error('boom'), { code: 'upload_failed' }); } });
const directItem = db.get('SELECT * FROM import_items WHERE kind = ? ORDER BY id LIMIT 1', 'direct');
await job.processItem(db, directItem, failDeps);
const afterFail = db.get('SELECT * FROM import_items WHERE id = ?', directItem.id);
ok(afterFail.status === 'waiting' || afterFail.status === 'failed', 'a failed upload is not published (' + afterFail.status + ')');
ok(db.get('SELECT COUNT(*) AS n FROM posts').n === postsBefore, 'a failed upload leaves no post behind');
ok(db.get("SELECT COUNT(*) AS n FROM imported_media WHERE source_url LIKE '%example.com%'").n === 0, 'a failed upload leaves no media row');

// ===== تيك توك منع: استنى، وبعد كذا محاولة اتوقف =====
const blockedDeps = Object.assign({}, deps, { fetchImpl: async () => res('<div id="tiktok-verify-page"></div><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"__DEFAULT_SCOPE__":{"webapp.video-detail":{"statusCode":10204}}}</script>') });
const blockedItem = db.get('SELECT * FROM import_items WHERE kind = ? ORDER BY id LIMIT 1', 'video');
db.run("UPDATE import_items SET status='queued', attempts=0, next_try_at=0 WHERE id=?", blockedItem.id);
let state = await job.processItem(db, db.get('SELECT * FROM import_items WHERE id = ?', blockedItem.id), blockedDeps);
ok(state === 'waiting', 'a blocked video waits for another try');
const waitingRow = db.get('SELECT * FROM import_items WHERE id = ?', blockedItem.id);
ok(waitingRow.next_try_at > Date.now(), 'the next try is scheduled in the future');
db.run('UPDATE import_items SET attempts = ? WHERE id = ?', job.RETRY_DELAYS_MS.length, blockedItem.id);
state = await job.processItem(db, db.get('SELECT * FROM import_items WHERE id = ?', blockedItem.id), blockedDeps);
ok(state === 'blocked', 'after the last try the state is blocked');
ok(db.get('SELECT status FROM import_items WHERE id = ?', blockedItem.id).status === 'blocked', 'the blocked state is stored');

// ===== إلغاء النشر، إعادة النشر، والمسح =====
const unpub = job.unpublish(db, afterVideo.id, deps);
ok(unpub.ok && !db.get('SELECT id FROM posts WHERE id = ?', post.id), 'unpublish removes the post');
ok(!!db.get('SELECT url FROM imported_media WHERE id = ?', afterVideo.media_id).url, 'unpublish keeps the stored media');
const rep = job.republish(db, afterVideo.id, deps);
ok(rep.ok && rep.post_id > 0, 'publish again makes a new post');
const take = job.takedown(db, afterVideo.id, deps);
ok(take.ok && take.status === 'taken_down', 'takedown marks the item');
ok(!db.get('SELECT id FROM posts WHERE id = ?', rep.post_id), 'takedown removes the post');
ok(!!db.get('SELECT url FROM imported_media WHERE id = ?', afterVideo.media_id).url, 'takedown keeps the stored file and says so');

// ===== نشر تلقائي مقفول =====
const quiet = Object.assign({}, deps, { autoPublish: false });
const quietItem = db.get('SELECT * FROM import_items WHERE kind = ? ORDER BY id LIMIT 1', 'direct');
db.run("UPDATE import_items SET status='queued', attempts=0, next_try_at=0 WHERE id=?", quietItem.id);
await job.processItem(db, db.get('SELECT * FROM import_items WHERE id = ?', quietItem.id), quiet);
const quietRow = db.get('SELECT * FROM import_items WHERE id = ?', quietItem.id);
ok(quietRow.status === 'ready' && !quietRow.post_id, 'with auto publish off the item is ready and unpublished');

// ===== حدود الشبكة =====
let threw = null;
try { await job.assertPublicHost('http://example.com/a.mp4', async () => ['93.184.216.34']); } catch (e) { threw = e.code; }
ok(threw === 'not_https', 'plain http is refused');
threw = null;
try { await job.assertPublicHost('https://example.com/a.mp4', async () => ['10.0.0.5']); } catch (e) { threw = e.code; }
ok(threw === 'private_host', 'a private address is refused');
threw = null;
try { await job.assertPublicHost('https://127.0.0.1/a.mp4', async () => ['93.184.216.34']); } catch (e) { threw = e.code; }
ok(threw === 'ip_host', 'a bare ip host is refused');
ok(job.isPrivateAddress('192.168.1.4') && job.isPrivateAddress('::1') && !job.isPrivateAddress('93.184.216.34'), 'the private range check is right');

console.log(failures ? `\n${failures} import job checks failed` : '\nall import job checks passed');
process.exit(failures ? 1 : 0);
