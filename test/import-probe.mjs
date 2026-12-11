import { completeTestGreetings } from './greeting-fixture.mjs';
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
ok(sum.denominator === 2 && sum.block_rate_percent === 50, 'the block rate leaves the bad link out of the denominator');

// ===== الفخاخ اللي كانت بتخلي الرقم غلط =====
const challengeHtml = '<div id="tiktok-verify-page"></div><script>"playAddr":"https://v16-webapp.tiktok.com/x.mp4"</script>';
ok(probe.videoFacts(challengeHtml).playAddr === null, 'a challenge page with a loose playAddr is not media_ready');
ok(probe.videoFacts(challengeHtml).blocked === true, 'a challenge page is marked blocked');

const inlineOnly = '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"__DEFAULT_SCOPE__":{"webapp.user-detail":{"itemList":[]}}}</script><a href="/@nasa/video/7569984589713606657">x</a>';
ok(probe.profileFacts(inlineOnly).itemCount === 0, 'an inline video link is not a profile list');

const fakeRes = (status, text) => ({ status, headers: { get: () => 'text/html', getSetCookie: () => [] }, text: async () => text });
const one = async (line, res) => (await probe.runProbe([line], { fetchImpl: async () => res })).items[0];

const profOnly = await one('https://www.tiktok.com/@nasa', fakeRes(200, inlineOnly));
ok(profOnly.result === 'no_list', 'a profile with no itemList is no_list, not media_ready');

const gone = await one('https://www.tiktok.com/@nasa/video/7569984589713606657', fakeRes(404, '<html>not found</html>'));
ok(gone.result === 'not_found', 'a 404 video is not_found, not blocked');
const goneSum = (await probe.runProbe(['https://www.tiktok.com/@nasa/video/7569984589713606657'], { fetchImpl: async () => fakeRes(404, '<html>not found</html>') })).summary;
ok(goneSum.not_found === 1 && goneSum.block_rate_percent === null, 'a video that is gone makes no block rate');

const ch = await one('https://www.tiktok.com/@nasa/video/7569984589713606657', fakeRes(200, challengeHtml));
ok(ch.result === 'blocked', 'a challenge page is blocked even when it carries a playAddr');

const sumSkip = probe.summarize([{ result: 'blocked', attempts: [] }, { result: 'skipped', attempts: [] }]);
ok(sumSkip.denominator === 1 && sumSkip.block_rate_percent === 100, 'a skipped link does not water down the block rate');

// الحد الأقصى بيقطع وهو بيقرا، مش بعد ما يحمّل كله
let readBytes = 0, cancelled = false;
const big = await probe.fetchPage('https://vm.tiktok.com/ABC123/', {}, async () => ({
  status: 200, headers: { get: () => null, getSetCookie: () => [] },
  body: { getReader: () => ({ read: async () => { readBytes += 1024 * 1024; return { done: false, value: new Uint8Array(1024 * 1024) }; }, cancel: async () => { cancelled = true; } }) },
}));
ok(big.error === 'too_large' && cancelled, 'a body with no content-length is cut at the cap');
ok(readBytes <= probe.MAX_BYTES + 1024 * 1024, 'the read stops near the cap (' + readBytes + ' bytes)');

// المهلة: ميزانية خلصت = مفيش طلب خالص
let called = 0;
const dead = await probe.fetchPage('https://vm.tiktok.com/ABC123/', { deadline: Date.now() - 1 }, async () => { called++; return fakeRes(200, ''); });
ok(dead.error === 'deadline' && called === 0, 'an expired deadline makes no request');

// طلب معلق بيتقطع بالمهلة الكلية، مش بمهلة الـ12 ثانية
const t0 = Date.now();
const hang = await probe.runProbe(['https://vm.tiktok.com/ABC123/'], { deadlineMs: 400, fetchImpl: (u, o) => new Promise((res, rej) => { o.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))); }) });
const hangMs = Date.now() - t0;
ok(hangMs < 5000, 'the whole run stops at the deadline (' + hangMs + 'ms)');
ok(hang.items[0].result === 'bad_link', 'a short link that never resolves is reported, not retried');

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
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, email: String(username) + '@test.local', name, password: PASS }) });
  if (r.status === 201) completeTestGreetings(DATA_DIR);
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

server.kill('SIGTERM');
console.log(failures ? `\n${failures} probe checks failed` : '\nall probe checks passed');
process.exit(failures ? 1 : 0);
