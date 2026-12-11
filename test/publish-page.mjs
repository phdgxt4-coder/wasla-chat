import { completeTestGreetings } from './greeting-fixture.mjs';
// A single publish page at /publish: it serves the page for post, reel and story, and the
// reel entry point never lands on the reels feed.
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 56000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-pp-'));
const PASS = 'test1234pass';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res, rej) => { let o = ''; server.stdout.on('data', d => { o += d; if (o.includes('شغالة')) res(); }); server.stderr.on('data', d => { o += d; }); setTimeout(() => rej(new Error('no start\n' + o)), 12000); });

const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'pp_a', email: String('pp_a') + '@test.local', name: 'تجربة نشر', password: PASS }) });
if (r.status === 201) completeTestGreetings(DATA_DIR);
const cookie = ((r.headers.getSetCookie ? r.headers.getSetCookie() : [])[0] || '').split(';')[0];

// اللينك الدايركت مابقاش صفحة: بيروح للتطبيق وأوفرلاي النشر جواه.
const direct = await fetch(BASE + '/publish', { headers: { cookie }, redirect: 'manual' });
ok(direct.status === 302, 'GET /publish بيفتح التطبيق (302) مش صفحة مستقلة');
ok((direct.headers.get('location') || '').startsWith('/?publish=1'), 'التحويل بيروح على /?publish=1');
const directReel = await fetch(BASE + '/publish?type=reel', { headers: { cookie }, redirect: 'manual' });
ok((directReel.headers.get('location') || '') === '/?publish=1&type=reel', 'النوع بيتنقل مع التحويل');
const page = await fetch(BASE + '/publish?embed=1', { headers: { cookie } });
const html = await page.text();
ok(page.status === 200, 'GET /publish?embed=1 200 (الأوفرلاي)');
ok((page.headers.get('content-type') || '').includes('text/html'), 'GET /publish?embed=1 html');
ok(html.includes('publish.js') && html.includes('publish.css'), 'page loads its own css/js');
ok(html.includes('منشور') && html.includes('ريل') && html.includes('قصة'), 'three type tabs present');
ok(!html.includes('reelFeed') && !html.includes('reelsLayer'), 'no reels feed markup inside publish page');

for (const t of ['post', 'reel', 'story']) {
  const rr = await fetch(BASE + '/publish?embed=1&type=' + t, { headers: { cookie } });
  ok(rr.status === 200, 'GET /publish?embed=1&type=' + t + ' 200');
}

const js = readFileSync(join(ROOT, 'public/publish.js'), 'utf8');
ok(js.includes('/api/posts/video'), 'reel publishes through the video endpoint');
ok(js.includes('/api/stories'), 'story publishes through the stories endpoint');
ok(!/reels\?post|location\.href\s*=\s*['"]\/reels/.test(js), 'publish page never sends the user to the reels feed');

const idx = readFileSync(join(ROOT, 'public/index.html'), 'utf8');
ok(idx.includes('id="publishFrame"') && (idx.includes('/publish-layer.js') || (idx.includes('/features.js') && readFileSync(join(ROOT, 'public/features.js'), 'utf8').includes('/publish-layer.js'))), 'the app shell carries the publish overlay iframe');
const layerjs = readFileSync(join(ROOT, 'public/publish-layer.js'), 'utf8');
ok(layerjs.includes("open(") && layerjs.includes('publish-done'), 'overlay opens /publish?embed=1 and closes on done');
const pubcss = readFileSync(join(ROOT, 'public/publish.css'), 'utf8');
ok(/body\.embed \.tabbar\s*\{[^}]*display:\s*none/.test(pubcss), 'embed mode hides the page tab bar so the app tab bar stays');
ok(pubcss.includes('flex: 1 1 auto'), 'the caption box grows instead of leaving dead space');
const appjs = readFileSync(join(ROOT, 'public/app.js'), 'utf8');
ok(/newPostBtn'\)\.onclick[^\n]*(WaslaPublish|\/publish)/.test(appjs), '+ tab opens the publish screen');
ok(/type === 'reel'[^\n]*(WaslaPublish|\/publish\?type=reel)/.test(appjs), 'reel composer entry opens the publish screen in reel mode');
ok(/get\('publish'\)[\s\S]{0,220}WaslaPublish\.open/.test(appjs), 'the app opens the publish overlay when it lands on /?publish=1');
ok(/async function undoIfCancelled/.test(js) && /DELETE/.test(js), 'لو الإلغاء جه بعد ما الرفع خلص، البوست اللي اتعمل بيتمسح');
ok(/await undoIfCancelled\('post', rv\)/.test(js) && /await undoIfCancelled\('post', rp\)/.test(js), 'الفيديو والصورة بيمسحوا لو اتلغوا بعد الرفع');
ok(/cancelled/.test(js) && /state\.cancelled = true/.test(js), 'الإلغاء بيعلّم cancelled مش بس بيبعت abort للـ xhr');
ok(/prepareVideo[\s\S]{0,160}checkCancelled\(\)/.test(js), 'بعد تجهيز الفيديو بيتأكد إن المستخدم ملغاش قبل الرفع');
ok(/#pubCancel'\)\.onclick[\s\S]{0,240}state\.cancelled = true/.test(js), 'زرار الإلغاء شغال حتى لو مفيش رفع بدأ');
const stories = readFileSync(join(ROOT, 'public/stories.js'), 'utf8');
ok(/function newSheet\(\)[\s\S]{0,240}?(WaslaPublish|\/publish\?type=story)/.test(stories), 'story entry opens the publish screen in story mode');

const st = await fetch(BASE + '/api/stories', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'text', text: 'قصة تجربة', bg: 2 }) });
ok(st.status === 201, 'text story posts from the publish page flow');
const list = await (await fetch(BASE + '/api/stories', { headers: { cookie } })).json();
const mine = (list.groups || []).filter(g => g.user && g.user.username === 'pp_a');
ok(mine.length === 1 && mine[0].stories.length === 1, 'text story appears in the stories list');
const exp = Number(((list.stories || []).find(s => s.username === 'pp_a') || { items: [{}] }).items[0].expiresAt);
ok(exp > Date.now() + 60000 && exp < Date.now() + 25 * 3600 * 1000, 'story expiresAt is the real expiry, not the creation time');
const grp = mine[0].stories[0];
ok(Number(grp.expires_at) > Date.now(), 'each story in the groups view carries its expiry');

// الأغنية: نفس المسار اللي الكومپوزر القديم بيستخدمه (/api/stories/music + music_id/music_start/music_len).
const rawDb = new Database(join(DATA_DIR, 'wasla.db'));
rawDb.prepare("INSERT INTO music_tracks (title, artist, lyrics, file, mime, created_at, active) VALUES ('أغنية تجربة','مطرب','كلمات','t.mp3','audio/mpeg',?,1)").run(Date.now());
const trackId = String(rawDb.prepare("SELECT id FROM music_tracks WHERE title='أغنية تجربة'").get().id);
rawDb.close();
const tracks = await (await fetch(BASE + '/api/stories/music?q=' + encodeURIComponent('أغنية تجربة'), { headers: { cookie } })).json();
ok((tracks.tracks || []).some(x => String(x.id) === trackId), 'song search returns the library track');
const withMusic = await fetch(BASE + '/api/stories', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'text', text: 'قصة بأغنية', bg: 1, music_id: trackId, music_start: 4, music_len: 15 }) });
ok(withMusic.status === 201, 'story accepts a song with a clip');
const after = await (await fetch(BASE + '/api/stories', { headers: { cookie } })).json();
const songStory = ((after.groups || []).find(g => g.user && g.user.username === 'pp_a') || { stories: [] }).stories.find(s => s.text === 'قصة بأغنية');
ok(songStory && songStory.music_name === 'أغنية تجربة' && songStory.music_start === 4 && songStory.music_len === 15, 'the song and its clip are stored on the story');
ok(songStory && songStory.music_url, 'the story carries a playable music url');
const videoSrc = readFileSync(join(ROOT, 'server.js'), 'utf8');
ok(/api\/posts\/video[\s\S]{0,2600}music_track_id/.test(videoSrc), 'reel uploads store the song too');

server.kill('SIGKILL');
console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
