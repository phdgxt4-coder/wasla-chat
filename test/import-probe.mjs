// القياس بيقيس وبس: مفيش بوست بيتعمل، مفيش فيديو بيترفع، ومفيش طلب شبكة لموقع مش تيك توك.
// الاختبار هنا مش بيلمس تيك توك: بيختبر التحليل والتحقق من المسار، ويسيب الشبكة للتشغيل الحقيقي.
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
const probe = require('../src/tiktok-probe');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 56000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-probe-'));
const PASS = 'test1234pass';
const TOKEN = 'test-probe-token-0123456789abcdefghij';
const ADMIN = 'boss';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

// ===== الوحدة نفسها: تحليل اللينك =====
ok(probe.parseLink('https://www.tiktok.com/@nasa/video/7569984589713606657').kind === 'video', 'video link is read as a video');
ok(probe.parseLink('https://www.tiktok.com/@nasa/video/7569984589713606657').id === '7569984589713606657', 'the video id comes out whole');
ok(probe.parseLink('tiktok.com/@nasa').kind === 'profile', 'a profile link without a scheme is read as a profile');
ok(probe.parseLink('https://www.tiktok.com/@nasa/').user === 'nasa', 'a trailing slash is accepted');
ok(probe.parseLink('https://m.tiktok.com/v/7569984589713606657.html').kind === 'video', 'the old mobile video form is read as a video');
ok(probe.parseLink('https://vm.tiktok.com/ZMabcdef/').kind === 'short', 'a short link is marked for resolving');
ok(probe.parseLink('https://example.com/@nasa/video/7569984589713606657').error === 'bad_link', 'another site is refused');
ok(probe.parseLink('https://www.tiktok.com.evil.example/@nasa').error === 'bad_link', 'a lookalike host is refused');
ok(probe.parseLink('http://www.tiktok.com/@nasa').kind === 'profile', 'plain http is upgraded, not refused');
ok(probe.parseLink('').error === 'bad_link', 'an empty line is refused');
ok(probe.parseLink('javascript:alert(1)').error === 'bad_link', 'a javascript url is refused');
ok(probe.hostAllowed('www.tiktok.com') && probe.hostAllowed('v16-webapp.tiktok.com') && !probe.hostAllowed('tiktok.com.evil.example'), 'host check allows tiktok and refuses lookalikes');

// ===== الوحدة: قراءة صفحة الفيديو =====
const videoHtml = '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">' + JSON.stringify({
  __DEFAULT_SCOPE__: { 'webapp.video-detail': { statusCode: 0, itemInfo: { itemStruct: {
    id: '7569984589713606657', desc: 'x', author: { uniqueId: 'nasa' },
    video: { playAddr: 'https://v16-webapp-prime.tiktok.com/video/tos/x.mp4', duration: 12 },
    stats: { playCount: 1234 } } } } },
}) + '</script>';
const vf = probe.videoFacts(videoHtml);
ok(!!vf.playAddr && vf.mediaHost === 'v16-webapp-prime.tiktok.com', 'a play address is picked out of the page');
ok(vf.author === 'nasa' && vf.views === 1234, 'the creator handle and the view count come with it');
ok(probe.videoFacts('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"__DEFAULT_SCOPE__":{"webapp.reflow.video.detail":{"statusCode":10204,"statusMsg":"x"}}}</script>').playAddr === null, 'a gated page gives no play address');
ok(probe.looksBlocked('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"__DEFAULT_SCOPE__":{"webapp.reflow.video.detail":{"statusCode":10204}}}</script>') === true, 'status 10204 counts as blocked');
ok(probe.looksBlocked('<div id="tiktok-verify-page"></div>') === true, 'a verify page counts as blocked');

// ===== الوحدة: قراءة صفحة البروفايل =====
const profHtml = '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">' + JSON.stringify({
  __DEFAULT_SCOPE__: { 'webapp.user-detail': { statusCode: 0, userInfo: { user: { uniqueId: 'nasa' } },
    itemList: [{ id: '1', stats: { playCount: 10 } }, { id: '2', stats: { playCount: 900 } }, { id: '3', stats: { playCount: 50 } }] } },
}) + '</script>';
const pf = probe.profileFacts(profHtml);
ok(pf.itemCount === 3, 'the profile list is counted');
ok(pf.top[0].id === '2' && pf.top[1].id === '3', 'the list is sorted by views, highest first');
ok(probe.profileFacts('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"__DEFAULT_SCOPE__":{"webapp.user-detail":{"itemList":[]}}}</script>').itemCount === 0, 'an empty list stays empty');

// ===== الوحدة: الملخص =====
const sum = probe.summarize([
  { result: 'media_ready', attempts: [{ strategy: 'page_cold', media: true }] },
  { result: 'blocked', attempts: [{ strategy: 'page_cold', blocked: true }, { strategy: 'page_headers', blocked: true }] },
  { result: 'bad_link', attempts: [] },
]);
ok(sum.media_ready === 1 && sum.blocked === 1 && sum.bad_link === 1, 'the summary counts each result');
ok(sum.strategies.page_cold.tried === 2 && sum.strategies.page_cold.ok === 1, 'the summary counts each strategy');
ok(sum.block_rate_percent === 33, 'the block rate is a plain percentage');

// ===== قياس yt-dlp: قياس بس، ومش جزء من الصورة =====
delete process.env.YTDLP_BIN;
const off = await probe.runYtdlp('https://www.tiktok.com/@nasa/video/7569984589713606657', 5000);
ok(off.available === false && off.error === 'unavailable', 'yt-dlp stays off unless a path is given');
process.env.YTDLP_BIN = '/bin/true';
const bad = await probe.runYtdlp('https://www.tiktok.com/@nasa/video/7569984589713606657', 5000);
ok(bad.available === true && bad.ok === false && bad.error === 'extract_failed', 'a tool that answers nothing counts as a failed extraction');
delete process.env.YTDLP_BIN;

// ===== المسار: أدمن بس =====
const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
  BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ADMIN_PATH: TOKEN, ADMIN_USERS: ADMIN,
  NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
delete env.CLOUDINARY_ACCOUNTS;
delete env.CLOUDINARY_CLOUD_NAME;
delete env.CLOUDINARY_PRESET;
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res, rej) => { let o = ''; server.stdout.on('data', d => { o += d; if (o.includes('شغالة')) res(); }); server.stderr.on('data', d => { o += d; }); setTimeout(() => rej(new Error('no start\n' + o)), 15000); });

async function signup(username, name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, name, password: PASS }) });
  return ((r.headers.getSetCookie ? r.headers.getSetCookie() : [])[0] || '').split(';')[0];
}
const adminCookie = await signup(ADMIN, 'أدمن');
const otherCookie = await signup('other', 'عضو عادي');

const call = async (path, body, cookie, token) => {
  const r = await fetch(BASE + '/a/' + (token === undefined ? TOKEN : token) + path, {
    method: 'POST',
    headers: Object.assign({ 'content-type': 'application/json' }, cookie ? { cookie } : {}),
    body: JSON.stringify(body || {}),
  });
  let j = null;
  try { j = await r.json(); } catch (_) {}
  return { status: r.status, json: j };
};

const wrong = await call('/api/import/probe', { links: 'https://www.tiktok.com/@nasa' }, adminCookie, 'wrong-token-wrong-token-wrong');
ok(wrong.status === 404, 'a wrong admin token gets the site 404');
ok((await call('/api/import/probe', { links: 'https://www.tiktok.com/@nasa' }, null)).status === 404, 'no session gets the same 404');
ok((await call('/api/import/probe', { links: 'https://www.tiktok.com/@nasa' }, otherCookie)).status === 404, 'a member who is not an admin gets the same 404');
const empty = await call('/api/import/probe', { links: '' }, adminCookie);
ok(empty.status === 400, 'an empty box is refused (' + empty.status + ')');
const many = await call('/api/import/probe', { links: Array(9).fill('https://www.tiktok.com/@nasa').join('\n') }, adminCookie);
ok(many.status === 400, 'more than five links is refused (' + many.status + ')');

// لينكات مش تيك توك: مفيش طلب شبكة خالص، والنتيجة bad_link
const before = new Database(join(DATA_DIR, 'wasla.db')).prepare('SELECT COUNT(*) AS n FROM posts').get().n;
const mixed = await call('/api/import/probe', { links: 'https://example.com/x\nnot a link at all' }, adminCookie);
ok(mixed.status === 200, 'the probe answers an admin');
ok(mixed.json.summary.bad_link === 2 && mixed.json.summary.media_ready === 0, 'both foreign lines come back as bad_link');
ok(Array.isArray(mixed.json.items) && mixed.json.items.length === 2, 'every line gets its own row');
const after = new Database(join(DATA_DIR, 'wasla.db')).prepare('SELECT COUNT(*) AS n FROM posts').get().n;
ok(before === after, 'the probe creates no post');

// الحد: 3 مرات كل 10 دقايق لكل أدمن
const r2 = await call('/api/import/probe', { links: 'https://example.com/b' }, adminCookie);
const r3 = await call('/api/import/probe', { links: 'https://example.com/c' }, adminCookie);
const r4 = await call('/api/import/probe', { links: 'https://example.com/d' }, adminCookie);
ok(r2.status === 200 && r3.status === 200, 'the first runs of a session are allowed (' + r2.status + ', ' + r3.status + ')');
ok(r4.status === 429, 'a fourth run inside ten minutes is refused (' + r4.status + ')');

server.kill('SIGTERM');
console.log(failures ? `\n${failures} probe checks failed` : '\nall probe checks passed');
process.exit(failures ? 1 : 0);
