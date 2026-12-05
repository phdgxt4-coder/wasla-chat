// A single publish page at /publish: it serves the page for post, reel and story, and the
// reel entry point never lands on the reels feed.
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 56000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-pp-'));
const PASS = 'test1234pass';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res, rej) => { let o = ''; server.stdout.on('data', d => { o += d; if (o.includes('شغالة')) res(); }); server.stderr.on('data', d => { o += d; }); setTimeout(() => rej(new Error('no start\n' + o)), 12000); });

const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'pp_a', name: 'تجربة نشر', password: PASS }) });
const cookie = ((r.headers.getSetCookie ? r.headers.getSetCookie() : [])[0] || '').split(';')[0];

const page = await fetch(BASE + '/publish', { headers: { cookie } });
const html = await page.text();
ok(page.status === 200, 'GET /publish 200');
ok((page.headers.get('content-type') || '').includes('text/html'), 'GET /publish html');
ok(html.includes('publish.js') && html.includes('publish.css'), 'page loads its own css/js');
ok(html.includes('منشور') && html.includes('ريل') && html.includes('قصة'), 'three type tabs present');
ok(!html.includes('reelFeed') && !html.includes('reelsLayer'), 'no reels feed markup inside publish page');

for (const t of ['post', 'reel', 'story']) {
  const rr = await fetch(BASE + '/publish?type=' + t, { headers: { cookie } });
  ok(rr.status === 200, 'GET /publish?type=' + t + ' 200');
}

const js = readFileSync(join(ROOT, 'public/publish.js'), 'utf8');
ok(js.includes('/api/posts/video'), 'reel publishes through the video endpoint');
ok(js.includes('/api/stories'), 'story publishes through the stories endpoint');
ok(!/reels\?post|location\.href\s*=\s*['"]\/reels/.test(js), 'publish page never sends the user to the reels feed');

const appjs = readFileSync(join(ROOT, 'public/app.js'), 'utf8');
ok(/newPostBtn'\)\.onclick[^\n]*\/publish/.test(appjs), '+ tab opens /publish');
ok(/type === 'reel'[^\n]*\/publish\?type=reel/.test(appjs), 'reel composer entry opens /publish?type=reel');
const stories = readFileSync(join(ROOT, 'public/stories.js'), 'utf8');
ok(/function newSheet\(\)[\s\S]{0,200}?\/publish\?type=story/.test(stories), 'story entry opens /publish?type=story');

const st = await fetch(BASE + '/api/stories', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'text', text: 'قصة تجربة', bg: 2 }) });
ok(st.status === 201, 'text story posts from the publish page flow');
const list = await (await fetch(BASE + '/api/stories', { headers: { cookie } })).json();
const mine = (list.groups || []).filter(g => g.user && g.user.username === 'pp_a');
ok(mine.length === 1 && mine[0].stories.length === 1, 'text story appears in the stories list');
const exp = Number(((list.stories || []).find(s => s.username === 'pp_a') || { items: [{}] }).items[0].expiresAt);
ok(exp > Date.now() + 60000 && exp < Date.now() + 25 * 3600 * 1000, 'story expiresAt is the real expiry, not the creation time');
const grp = mine[0].stories[0];
ok(Number(grp.expires_at) > Date.now(), 'each story in the groups view carries its expiry');

server.kill('SIGKILL');
console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
