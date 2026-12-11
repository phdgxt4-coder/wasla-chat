// لوحة الإدارة في متصفح حقيقي: كل تبويب بيفتح قسمه، مفيش عرض زيادة على 390، الفاتح والداكن شغالين،
// وأي تعديل من اللوحة بيظهر في «السجل» باسم الأدمن. قاعدة بيانات مؤقتة في /tmp بس.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

process.env.NO_PROXY = '127.0.0.1,localhost'; process.env.no_proxy = '127.0.0.1,localhost';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) { console.log('admin-ui: skipped (no Chromium)'); process.exit(0); }
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-adminui-'));
const PORT = 47000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = 'admin-ui-token-0123456789abcdefghijkl';
const PASS = 'test1234pass';
const SHOTS = process.env.VC_SHOT_DIR || '';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
setTimeout(() => { console.error('admin-ui: timed out'); process.exit(1); }, 240000).unref();

const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0',
  GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', SMTP_HOST: '', ADMIN_PATH: TOKEN, ADMIN_USERS: 'boss' };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res, rej) => { let o = ''; server.stdout.on('data', d => { o += d; if (o.includes('شغالة')) res(); }); server.stderr.on('data', d => { o += d; }); setTimeout(() => rej(new Error('no start\n' + o)), 20000); });

async function signup(username) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, email: String(username) + '@test.local', name: username, password: PASS }) });
  if (r.status === 201) completeTestGreetings(DATA_DIR);
  return ((r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/) || [''])[0];
}
const boss = await signup('boss');
const other = await signup('member_one');
const postRes = await (await fetch(BASE + '/api/posts', { method: 'POST', headers: { 'content-type': 'application/json', cookie: other }, body: JSON.stringify({ body: 'منشور تجريبي للوحة' }) })).json();
const postId = postRes.post?.id || postRes.id;
// قصة كمان، عشان اللوحة لازم تعرض القصص بتاريخ انتهائها وتقدر تحذفها.
const storyRes = await (await fetch(BASE + '/api/stories', { method: 'POST', headers: { 'content-type': 'application/json', cookie: other }, body: JSON.stringify({ kind: 'text', text: 'قصة تجريبية للوحة' }) })).json();
const storyId = storyRes.story?.id || storyRes.id;
const third = await signup('member_two');
const repR = await fetch(BASE + '/api/posts/' + postId + '/report', { method: 'POST', headers: { 'content-type': 'application/json', cookie: third }, body: JSON.stringify({ code: 'spam' }) });
ok(repR.status === 200 || repR.status === 201, 'بلاغ على منشور اتسجل (' + repR.status + ')');

const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${join(DATA_DIR, 'chrome')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => { let e = ''; chrome.stderr.on('data', d => { e += d; const m = e.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); }); setTimeout(() => rej(new Error('no chrome')), 20000); });
const list = await (await fetch(wsUrl.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/list'))).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.once('open', r));
let id = 0; const pend = new Map(); const errors = [];
ws.on('message', m => { const d = JSON.parse(String(m)); if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || 'error'); if (d.id && pend.has(d.id)) { pend.get(d.id)(d.result); pend.delete(d.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
const waitFor = async (e, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(e)) return true; await sleep(150); } return false; };
const shot = async (n) => { if (!SHOTS) return; const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(SHOTS, n + '.png'), Buffer.from(r.data, 'base64')); };
await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
await send('Network.setCookie', { name: 'wasla_sid', value: boss.split('=')[1], url: BASE + '/', path: '/' });

const PANES = ['overview', 'people', 'content', 'reports', 'groups', 'greet', 'audit', 'tools'];
for (const [w, h] of [[390, 844], [1280, 860]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 900 });
  for (const mode of ['light', 'dark']) {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] });
    await send('Page.navigate', { url: BASE + '/a/' + TOKEN });
    ok(await waitFor("document.querySelectorAll('#stats .stat').length >= 5", 10000), w + ' ' + mode + ': الأرقام ظهرت');
    const bg = await ev("getComputedStyle(document.body).backgroundColor");
    ok(mode === 'dark' ? /rgb\((\d{1,2}), (\d{1,2}), (\d{1,2})\)/.test(bg) : /rgb\(2[0-9]{2}/.test(bg), w + ' ' + mode + ': الخلفية ' + bg);
    for (const p of PANES) {
      await ev("document.querySelector('.nav [data-pane=\"" + p + "\"]').click(); true");
      await sleep(p === 'audit' ? 500 : 250);
      const st = await ev("(() => { const v = document.querySelector('.pane.on'); return { on: v && v.dataset.pane, n: document.querySelectorAll('.pane.on').length, over: Math.max(document.documentElement.scrollWidth, innerWidth) - " + w + ", hash: location.hash }; })()");
      ok(st.on === p && st.n === 1 && st.hash === '#' + p, w + ' ' + mode + ' ' + p + ': القسم بتاعه بس اللي ظاهر');
      ok(st.over <= 1, w + ' ' + mode + ' ' + p + ': مفيش عرض زيادة (' + st.over + ')');
      if (p === 'people') ok(await waitFor("document.querySelector('#users').textContent.includes('member_one')"), 'المستخدمين ظاهرين');
      if (p === 'reports') ok(await waitFor("document.querySelector('#reports').textContent.includes('سبام') && document.querySelector('#reports').textContent.includes('منشور تجريبي') && !!document.querySelector('#reports [data-rh]')"), 'البلاغ ظاهر في تبويب البلاغات بالسبب والمقتطف');
      if (p === 'content') {
        ok(await waitFor("document.querySelector('#posts').textContent.includes('منشور تجريبي')"), 'المنشور ظاهر في المحتوى');
        ok(await waitFor("document.querySelector('#stories').textContent.includes('قصة تجريبية')"), 'القصة ظاهرة في المحتوى');
        ok(await waitFor("document.querySelector('#stories').textContent.includes('بتنتهي') || document.querySelector('#stories th') && document.querySelector('#stories').textContent.includes('خلصت') === false"), 'عمود الانتهاء موجود في القصص');
        ok(await waitFor("document.querySelector('#contentCounts').textContent.includes('member_one')"), 'عدد المحتوى لكل حساب ظاهر');
      }
      await shot('admin-' + p + '-' + mode + '-' + w);
    }
  }
}
// الأهداف الصغيرة: كل زرار في الشريط والتبويبات 44 على الأقل
const small = await ev("[...document.querySelectorAll('.nav button, .bar button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 44).map(b => b.id || b.textContent.trim()).join(',')");
ok(!small, 'أزرار التنقل ٤٤ بكسل على الأقل ' + small);

// السجل: تغيير لقب من اللوحة بيتسجل باسم الأدمن
const uid = await ev("fetch('/a/" + TOKEN + "/api/users', {credentials:'same-origin'}).then(r => r.json()).then(d => d.users.find(u => u.username === 'member_one').id)");
const tr = await ev("fetch('/a/" + TOKEN + "/api/users/" + uid + "/title', {method:'POST', credentials:'same-origin', headers:{'content-type':'application/json'}, body: JSON.stringify({title:''})}).then(r => r.status)");
ok(tr === 200, 'تغيير اللقب رجع ' + tr);
await ev("document.querySelector('.nav [data-pane=\"audit\"]').click(); true");
ok(await waitFor("document.querySelector('#audit').textContent.includes('boss') && document.querySelector('#audit').textContent.includes('/title')"), 'الإجراء ظهر في السجل باسم الأدمن');
const leak = await ev("document.querySelector('#audit').textContent.includes('" + TOKEN + "')");
ok(!leak, 'توكن اللوحة مش مكتوب في السجل');
// عضو عادي: السجل نفسه 404
const r404 = await fetch(BASE + '/a/' + TOKEN + '/api/audit', { headers: { cookie: other } });
ok(r404.status === 404, 'السجل مقفول على غير الأدمن (' + r404.status + ')');
// قفل البلاغ من اللوحة + سجله في السجل، وغير الأدمن ميشوفش البلاغات
await ev("document.querySelector('.nav [data-pane=reports]').click(); true");
await ev("document.querySelector('#reports [data-rh]').click(); true");
ok(await waitFor("!document.querySelector('#reports [data-rh]') && document.querySelector('#reports').textContent.includes('اتقفل') && document.querySelector('#repCount').hidden"), 'خلّصته قفل البلاغ والعداد اختفى');
const rr404 = await fetch(BASE + '/a/' + TOKEN + '/api/reports', { headers: { cookie: other } });
ok(rr404.status === 404, 'البلاغات مقفولة على غير الأدمن (' + rr404.status + ')');
const rh404 = await fetch(BASE + '/a/' + TOKEN + '/api/reports/1/handle', { method: 'POST', headers: { cookie: third, 'content-type': 'application/json' }, body: '{}' });
ok(rh404.status === 404, 'قفل البلاغ مقفول على غير الأدمن (' + rh404.status + ')');
await ev("document.querySelector('.nav [data-pane=audit]').click(); true");
ok(await waitFor("document.querySelector('#audit').textContent.includes('/handle')"), 'قفل البلاغ اتسجل في السجل');
// حذف القصة من تبويب المحتوى: تأكيد، تختفي، وتتسجل في السجل.
await ev("window.confirm = function () { return true; }; true");
await ev("document.querySelector('.nav [data-pane=content]').click(); true");
await waitFor("!!document.querySelector('#stories [data-s]')");
ok(await ev("!!document.querySelector('#stories [data-s]')"), 'زرار حذف القصة موجود في المحتوى');
await ev("document.querySelector('#stories [data-s]').click(); true");
ok(await waitFor("!document.querySelector('#stories [data-s]') && !document.querySelector('#stories').textContent.includes('قصة تجريبية')"), 'القصة اتمسحت من اللوحة');
await ev("document.querySelector('.nav [data-pane=audit]').click(); true");
ok(await waitFor("document.querySelector('#audit').textContent.includes('/stories/')"), 'حذف القصة اتسجل في السجل');
await ev("document.querySelector('.nav [data-pane=content]').click(); true");
await waitFor("!!document.querySelector('#posts [data-p]')");
await ev("document.querySelector('#posts [data-p]').click(); true");
ok(await waitFor("!document.querySelector('#posts').textContent.includes('منشور تجريبي')"), 'المنشور اتمسح من اللوحة');
await ev("document.querySelector('.nav [data-pane=audit]').click(); true");
ok(await waitFor("document.querySelector('#audit').textContent.includes('/posts/')"), 'حذف المنشور اتسجل في السجل');
ok(errors.length === 0, 'مفيش أخطاء في الصفحة ' + errors.slice(0, 2).join(' | '));

ws.close(); chrome.kill('SIGKILL'); server.kill('SIGTERM');
await sleep(500); rmSync(DATA_DIR, { recursive: true, force: true });
console.log(failures ? 'admin-ui: ' + failures + ' FAILED' : 'admin-ui: ok');
process.exit(failures ? 1 : 0);
