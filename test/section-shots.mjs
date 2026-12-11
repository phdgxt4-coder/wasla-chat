// صور الشات لمراجعة التصميم: حسابين تجريبيين ومحادثة حقيقية مشفّرة، على قاعدة بيانات مؤقتة في /tmp.
// بيشتغل بس لما VC_SHOT_DIR يتحدد (مش جزء من npm test).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) {
  console.log('section-shots: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-shots-'));
const PASS = 'test1234pass';
const PORT = 49000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.VC_SHOT_DIR || '';
let server = null, chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('section-shots: timed out'); process.exit(1); }, 600000);
timer.unref();

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', on);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code)); });
    setTimeout(() => reject(new Error('server did not start')), 20000).unref();
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    const child = server; server = null;
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) {} }, 3000).unref();
  });
}
function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0',
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      `--user-data-dir=${join(DATA_DIR, 'chrome')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    chrome.stderr.on('data', d => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) resolve(m[1]);
    });
    setTimeout(() => reject(new Error('browser did not start')), 20000).unref();
  });
}
function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const exceptions = [];
  ws.on('message', m => {
    const d = JSON.parse(String(m));
    if (d.method === 'Runtime.exceptionThrown') exceptions.push(d.params.exceptionDetails.exception?.description || 'page error');
    if (d.id && pending.has(d.id)) {
      const { res, rej } = pending.get(d.id);
      pending.delete(d.id);
      if (d.error) rej(new Error(d.error.message)); else res(d.result);
    }
  });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = (method, params = {}) => {
    const i = ++id;
    ws.send(JSON.stringify({ id: i, method, params }));
    return new Promise((res, rej) => pending.set(i, { res, rej }));
  };
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('page script failed: ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  const shot = async name => {
    if (!SHOTS) return null;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const p = join(SHOTS, name + '.png');
    writeFileSync(p, Buffer.from(r.data, 'base64'));
    return p;
  };
  return { opened, send, evaluate, exceptions, shot, close: () => ws.close() };
}
async function waitFor(c, expr, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) {
    if (await c.evaluate(expr).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
}
async function signup(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, email: String(name) + '@test.local', name, password: PASS }) });
  assert.equal(r.status, 201, 'account ' + name + ' created');
  completeTestGreetings(DATA_DIR);
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  assert.ok(m, 'session for ' + name);
  return m[0];
}
async function openTab(browserWs, cookie, url, label, size) {
  const ver = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/version'))).json();
  const b = connect(ver.webSocketDebuggerUrl);
  await b.opened;
  // كل تاب في سياق متصفح لوحده، وإلا الكوكي بتاعة آخر حساب بتغطي على اللي قبلها
  const ctx = await b.send('Target.createBrowserContext', {});
  const t = await b.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx.browserContextId });
  await sleep(300);
  const list = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/list'))).json();
  const target = list.find(x => x.id === t.targetId);
  assert.ok(target && target.webSocketDebuggerUrl, label + ' tab is up');
  const c = connect(target.webSocketDebuggerUrl);
  await c.opened;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], url: BASE + '/', path: '/' });
  const vp = size || { width: 390, height: 844 };
  await c.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await c.send('Page.navigate', { url });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  c.browser = b;
  return c;
}


// مساعد: بيفتح التطبيق على محادثة شخص معيّن (الراوت بيتحفظ في localStorage)
async function openAppOnChat(browserWs, cookie, peer, label, shown) {
  const c = await openTab(browserWs, cookie, BASE + '/', label);
  await c.evaluate("localStorage.setItem('wasla:route', JSON.stringify({tab:'chat', peer:" + JSON.stringify(peer) + "}))");
  await c.send('Page.navigate', { url: BASE + '/' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  // الشات مشفر: لازم الباسورد مرة واحدة على الجهاز عشان المفاتيح تتولد
  if (await waitFor(c, "!document.querySelector('#unlock').classList.contains('hidden')", 8000)) {
    await c.evaluate("document.querySelector('#unlockPass').value = " + JSON.stringify(PASS) + "; document.querySelector('#unlockGo').click()");
    await waitFor(c, "document.querySelector('#unlock').classList.contains('hidden')", 20000);
  }
  const okChat = await waitFor(c, "!!document.querySelector('#chatCol') && document.querySelector('#chatCol').classList.contains('open') && document.querySelector('.chat-head').textContent.includes(" + JSON.stringify(shown || peer) + ")", 15000);
  assert.ok(okChat, label + ': المحادثة فتحت ' + await c.evaluate("JSON.stringify({peer:document.querySelector('#peerName')&&document.querySelector('#peerName').textContent,col:document.querySelector('#chatCol')&&document.querySelector('#chatCol').className,route:localStorage.getItem('wasla:route'),body:document.body.className.slice(0,80),href:location.href,txt:document.body.innerText.slice(0,160)})"));
  return c;
}

async function sendText(c, text) {
  await c.evaluate("(() => { const i = document.querySelector('#msgInput'); i.value = " + JSON.stringify(text) + "; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#sendBtn').click(); return true; })()");
}

const THEMES = (process.env.AUDIT_THEMES || 'light,dark,gold').split(',');
const WIDTHS = (process.env.AUDIT_WIDTHS || '390,1280').split(',').map(Number);
async function setView(c, w) {
  const h = w >= 1024 ? 900 : (w >= 768 ? 1024 : (w > 700 ? 390 : 844));
  await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 1024 });
}
async function reopen(c, th) {
  await c.send('Page.navigate', { url: BASE + '/?theme=' + th });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  await c.evaluate("localStorage.setItem('wasla-theme', " + JSON.stringify(th) + "); true");
  if (await waitFor(c, "!document.querySelector('#unlock').classList.contains('hidden')", 2500)) {
    await c.evaluate("document.querySelector('#unlockPass').value = " + JSON.stringify(PASS) + "; document.querySelector('#unlockGo').click()");
    await waitFor(c, "document.querySelector('#unlock').classList.contains('hidden')", 20000);
  }
  await waitFor(c, "!!window.WaslaApp", 10000);
}
async function main() {
  if (!SHOTS) { console.log('section-shots: set VC_SHOT_DIR'); return; }
  await startServer();
  const A = await signup('salma_k'), B = await signup('karim_n');
  await fetch(BASE + '/api/me/name', { method: 'POST', headers: { Cookie: A, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'سلمى' }) });
  await fetch(BASE + '/api/me/name', { method: 'POST', headers: { Cookie: B, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'كريم نبيل' }) });
  for (const [me, other] of [[A, 'karim_n'], [B, 'salma_k']]) await fetch(BASE + '/api/contacts', { method: 'POST', headers: { Cookie: me, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: other }) });
  const J = (ck, m, u, b) => fetch(BASE + u, { method: m, headers: { Cookie: ck, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
  const { readFileSync } = await import('node:fs');
  const jpg = readFileSync(join(ROOT, 'public/assets/wasla-cafe.jpg'));
  await J(B, 'PATCH', '/api/me/profile', { name: 'كريم نبيل', bio: 'مهندس في أسيوط، بحب القهوة والتصوير' });
  await fetch(BASE + '/api/me/cover', { method: 'POST', headers: { Cookie: B, 'Content-Type': 'image/jpeg' }, body: jpg });
  await fetch(BASE + '/api/posts/photo?caption=' + encodeURIComponent('قعدة الكافيه النهارده'), { method: 'POST', headers: { Cookie: B, 'Content-Type': 'image/jpeg' }, body: jpg });
  await J(B, 'POST', '/api/posts', { body: 'حد عنده ترشيح لكتاب حلو عن التصوير؟' });
  await J(B, 'POST', '/api/posts', { body: 'أول يوم في الشغل الجديد، الحمد لله' });
  await J(A, 'POST', '/api/follow/karim_n');
  const st1 = await J(B, 'POST', '/api/stories', { kind: 'photo', image: 'data:image/jpeg;base64,' + jpg.toString('base64'), caption: 'صباح الخير من الكافيه' });
  const st2 = await J(B, 'POST', '/api/stories', { kind: 'text', text: 'امتحان بكرة، دعواتكم', bg: 2 });
  ok(st1.status < 300 && st2.status < 300, 'القصص اتعملت ' + st1.status + ' ' + st2.status);
  await J(A, 'PATCH', '/api/me/profile', { name: 'سلمى', bio: 'طالبة صيدلة' });
  const browserWs = await startChrome();
  const ta = await openAppOnChat(browserWs, A, 'karim_n', 'A', 'karim');
  const tb = await openAppOnChat(browserWs, B, 'salma_k', 'B', 'salma');
  const convo = [[tb, 'صباح الخير، وصلتي البيت؟'], [ta, 'أيوه من شوية، الطريق كان زحمة جدًا'], [tb, 'تمام الحمد لله'], [tb, 'بكرة هنتقابل الساعة ٦ عند الكافيه اللي جنب الجامعة؟'], [ta, 'ماشي، هجيب معايا الكتاب اللي قلتلك عليه'], [ta, 'وكمان الملخص بتاع المحاضرة الأخيرة لأنه طويل شوية وفيه حاجات مهمة للامتحان'], [tb, 'تسلم إيدك'], [ta, 'العفو']];
  for (const [t, m] of convo) { await sendText(t, m); await sleep(350); }
  ok(await waitFor(ta, "document.querySelectorAll('#msgs .row').length >= 8", 20000), 'المحادثة اتبعتت');
  for (const th of THEMES) {
    for (const w of WIDTHS) {
      await setView(ta, w);
      await ta.evaluate("localStorage.setItem('wasla:route', JSON.stringify({tab:'chat', peer:'karim_n'}))");
      await reopen(ta, th);
      await waitFor(ta, "document.querySelector('#chatCol').classList.contains('open') && document.querySelectorAll('#msgs .row').length >= 8", 15000);
      await sleep(900);
      await ta.shot('conv-' + th + '-' + w);
      await ta.evaluate("(()=>{const d=document.querySelector('#confDlg');document.querySelector('#confText').textContent='تمسح الرسالة دي عند الكل؟';document.querySelector('#confYes').textContent='امسح';d.classList.remove('hidden');return true})()"); await sleep(500);
      await ta.shot('confirm-' + th + '-' + w);
      await ta.evaluate("document.querySelector('#confDlg').classList.add('hidden'); true");
      await ta.evaluate("(()=>{const rs=[...document.querySelectorAll('#msgs .row')];const r=rs[rs.length-2]||rs[0];if(!r)return false;r.querySelector('.bubble').click();return true})()"); await sleep(700);
      await ta.shot('msgacts-' + th + '-' + w);
      await ta.evaluate("document.querySelectorAll('#msgs .row.show-acts').forEach(r=>r.classList.remove('show-acts')); document.querySelector('#attachBtn').click(); true"); await sleep(800);
      await ta.shot('attach-' + th + '-' + w);
      await ta.evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); true"); await sleep(400);
      if (w < 1024) {
        await ta.evaluate("document.querySelector('#backBtn').click(); true");
        await sleep(700);
        await ta.shot('list-' + th + '-' + w);
      }
    }
  }
  // جروب حقيقي مشفّر من الواجهة: سلمى بتعمله وتضيف كريم، والاتنين بيتكلموا
  await setView(ta, 390); await reopen(ta, 'light');
  await ta.evaluate("document.querySelector('#newGroupBtn').click(); true");
  await waitFor(ta, "!document.querySelector('#grpCreate').classList.contains('hidden') && document.querySelectorAll('#grpPick input').length > 0", 8000);
  await ta.evaluate("document.querySelector('#grpName').value = 'شلة الكلية'; document.querySelector('#grpPick input').checked = true; document.querySelector('#grpCreateGo').click(); true");
  ok(await waitFor(ta, "!document.querySelector('#grpView').classList.contains('hidden')", 15000), 'الجروب اتعمل واتفتح');
  const gid = await ta.evaluate("(window.WaslaGroups.list()[0] || {}).id");
  const sendG = async (c, t) => c.evaluate("(() => { const i = document.querySelector('#grpInput'); i.value = " + JSON.stringify(t) + "; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#grpSend').click(); return true; })()");
  await sendG(ta, 'أهلاً يا جماعة، عملت الجروب عشان نظبط المذاكرة');
  await reopen(tb, 'light'); await waitFor(tb, "!!window.WaslaGroups && window.WaslaGroups.list().length > 0", 10000);
  await tb.evaluate("window.WaslaGroups.openGroup(" + JSON.stringify(gid) + "); true");
  await waitFor(tb, "!document.querySelector('#grpView').classList.contains('hidden')", 8000); await sleep(800);
  await sendG(tb, 'فكرة حلوة، أنا معاكم');
  await sendG(tb, 'نبدأ من الفصل التالت؟');
  await sleep(600);
  await sendG(ta, 'تمام، بكرة الساعة ٨');
  ok(await waitFor(ta, "document.querySelectorAll('#grpMsgs .row').length >= 4", 15000), 'رسايل الجروب وصلت');
  for (const th of THEMES) {
    for (const w of WIDTHS) {
      await setView(ta, w); await reopen(ta, th);
      await ta.evaluate("window.WaslaGroups.openGroup(" + JSON.stringify(gid) + "); true");
      await waitFor(ta, "document.querySelectorAll('#grpMsgs .row').length >= 4", 10000); await sleep(800);
      await ta.shot('group-' + th + '-' + w);
    }
  }
  for (const th of THEMES) {
    for (const w of WIDTHS) {
      await setView(ta, w); await reopen(ta, th);
      await ta.evaluate("try{window.WaslaGroups.closeGroup()}catch(e){}; window.WaslaApp.showTab('me'); true"); await sleep(1200);
      await ta.shot('me-' + th + '-' + w);
      await ta.evaluate("window.WaslaApp.openProfile('karim_n'); true");
      await waitFor(ta, "!document.querySelector('#profScreen').classList.contains('hidden')", 8000); await sleep(1500);
      await ta.shot('prof-' + th + '-' + w);
      await ta.evaluate("window.WaslaApp.showTab('explore'); true");
      await waitFor(ta, "document.querySelectorAll('#feed .post').length >= 2", 8000); await sleep(1500);
      await ta.shot('explore-' + th + '-' + w);
      await ta.evaluate("[document.querySelector('#paneExplore'), ...document.querySelectorAll('#paneExplore *')].forEach(e => { if (e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = 520; }); true"); await sleep(600);
      await ta.shot('explore2-' + th + '-' + w);
      // تعليقات: سلمى بتعلّق على أول منشور لكريم وبنصوّر التعليقات مفتوحة
      await ta.evaluate("(async()=>{const c=document.querySelector('#exFeed .post, .post');if(!c)return false;const b=c.querySelector('.act.cmt');b.click();await new Promise(r=>setTimeout(r,900));const i=c.querySelector('.cmt-in input');if(i&&!c.querySelector('.cmt-row')){i.value='مبروك يا كريم، ربنا يوفقك';c.querySelector('.cmt-send').click();await new Promise(r=>setTimeout(r,1200));}c.scrollIntoView({block:'start'});return true})()");
      await sleep(900);
      await ta.shot('comments-' + th + '-' + w);
      // لوح البلاغ على منشور كريم: سبب متختار
      await ta.evaluate("(()=>{const c=document.querySelector('#exFeed .post, .post');const b=c&&c.querySelector('.act.rep');if(!b)return false;b.click();setTimeout(()=>{const k=document.querySelector('.rep-chip[data-k=abuse]');if(k)k.click();},300);return true})()");
      await sleep(900);
      await ta.shot('report-' + th + '-' + w);
      await ta.evaluate("(()=>{const x=document.querySelector('.rep-cancel');if(x)x.click();return true})()");
    }
  }
  // القصص، قايمة المتابعة، النشر، والمحفوظات
  for (const th of THEMES) {
    for (const w of WIDTHS) {
      await setView(ta, w); await reopen(ta, th);
      await ta.evaluate("try{window.WaslaGroups.closeGroup()}catch(e){}; window.WaslaApp.showTab('explore'); true");
      await waitFor(ta, "!!document.querySelector('#stories-slot .ws-c[data-id]')", 8000); await sleep(800);
      await ta.shot('storyrow-' + th + '-' + w);
      await ta.evaluate("document.querySelector('#stories-slot .ws-c[data-id]').click(); true");
      await sleep(1600);
      await ta.shot('story-' + th + '-' + w);
      await ta.send('Page.navigate', { url: BASE + '/?theme=' + th }); await waitFor(ta, "document.readyState === 'complete'", 15000); await sleep(1200);
      await ta.evaluate("window.WaslaApp.showTab('me'); true"); await sleep(1200);
      await ta.evaluate("document.querySelector('#stFollowing').parentElement.click(); true");
      await waitFor(ta, "!document.querySelector('#listSheet').classList.contains('hidden')", 6000); await sleep(900);
      await ta.shot('follow-' + th + '-' + w);
      await ta.evaluate("document.querySelector('#listSheet').classList.add('hidden'); window.WaslaPublish && window.WaslaPublish.open(); true"); await sleep(1500);
      await ta.shot('publish-' + th + '-' + w);
      await ta.evaluate("window.WaslaPublish && window.WaslaPublish.close(); window.WaslaApp.openSaved(); true"); await sleep(1500);
      await ta.shot('saved-' + th + '-' + w);
      // نحفظ منشورات كريم ونصوّر المحفوظات وهي مليانة (أول مرة بس، الحفظ بيفضل).
      await ta.evaluate("(async()=>{const f=await window.WaslaApp.api('GET','/api/feed');const ps=(f.posts||f||[]).slice(0,3);for(const p of ps){try{const r=await window.WaslaApp.api('GET','/api/saved');if(!(r.posts||[]).some(x=>x.id===p.id))await window.WaslaApp.api('POST','/api/posts/'+p.id+'/save',{})}catch(e){}}window.WaslaApp.openSaved();return true})()");
      await sleep(1800);
      await ta.shot('savedfull-' + th + '-' + w);
      await ta.evaluate("document.querySelector('#savedScreen').classList.add('hidden'); true");
    }
  }
  ok(ta.exceptions.length === 0, 'مفيش أخطاء: ' + ta.exceptions.slice(0, 3).join(' | '));
}
main().then(async () => { await stopServer(); try { chrome && chrome.kill('SIGKILL'); } catch (_) {} ; rmSync(DATA_DIR, { recursive: true, force: true }); console.log(failures ? 'section-shots: ' + failures + ' FAILED' : 'section-shots: ok'); process.exit(failures ? 1 : 0); })
  .catch(async e => { console.error('section-shots failed:', e.message); await stopServer(); try { chrome && chrome.kill('SIGKILL'); } catch (_) {} ; process.exit(1); });
