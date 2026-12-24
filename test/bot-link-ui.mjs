// واجهة «حسابي مع المساعد»: الربط بكلمة السر جوه التطبيق (مش في الشات)،
// بطاقة الطلب في المحادثة، تنفيذ بضغطة، والسجل. الاختبار ده بيصوّر الحالات على عرضين.
process.env.NO_PROXY = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import sharp from 'sharp';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find((p) => existsSync(p));
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-botlinkui-'));
const PORT = 48000 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = (() => { const p = process.env.SHOTS_DIR || '/downloads/bot-link-shots'; try { mkdirSync(p, { recursive: true }); return p; } catch (e) { const q = join(tmpdir(), 'wasla-bot-link-shots'); mkdirSync(q, { recursive: true }); return q; } })();
const PASS = 'botui1234pass';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0, server = null, chrome = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function startServer() {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR,
      UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '1', BOT_ANSWERS_ENABLED: '1',
      // مسار موديل مش موجود: الأوامر لازم تشتغل من غيره، وردود الموديل بتفشل بهدوء.
      ZYNEX_ANSWER_URL: 'http://127.0.0.1:1/api/answer', BOT_DAILY_CAP: '40',
      GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
    };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start')), 45000).unref();
  });
}
function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--hide-scrollbars', `--user-data-dir=${join(DATA_DIR, 'chrome')}`, '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    chrome.stderr.on('data', (d) => { err += d; const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) resolve(m[1]); });
    setTimeout(() => reject(new Error('browser did not start')), 20000).unref();
  });
}
function connect(url) {
  const ws = new WebSocket(url);
  let id = 0; const pending = new Map();
  ws.on('message', (m) => { const d = JSON.parse(String(m)); if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); if (d.error) rej(new Error(d.error.message)); else res(d.result); } });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method, params })); return new Promise((res, rej) => pending.set(i, { res, rej })); };
  const evaluate = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('page error: ' + (r.exceptionDetails.exception?.description || '')); return r.result.value; };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const p = join(SHOTS, name + '.png'); writeFileSync(p, Buffer.from(r.data, 'base64')); return p; };
  return { opened, send, evaluate, shot, close: () => ws.close() };
}

try {
  await startServer();
  // حساب جديد لكل عرض: كل عرض بيبدأ من حالة نضيفة (مش مربوط، ومفيش إجراءات).
  const newMember = async () => {
    const u = 'bl' + Math.random().toString(36).slice(2, 6);
    const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, email: u + '@test.local', name: u, password: PASS }) });
    ok(r.status === 201, 'حساب جديد ' + u);
    completeTestGreetings(DATA_DIR);
    const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
    const addBot = await fetch(BASE + '/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ username: 'wasla_bot' }) });
    ok(addBot.status === 200 || addBot.status === 201, 'البوت في جهات الاتصال');
    const consent = await fetch(BASE + '/api/bot/consent', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ confirm: true }) });
    ok(consent.status === 200, 'الموافقة على المساعد');
    // بوستات للحساب: اتنين نص وواحد بصورة، عشان لستة المسح تبان حقيقية.
    await fetch(BASE + '/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ body: 'أول بوست في الحساب ده' }) });
    const shot = await sharp({ create: { width: 600, height: 400, channels: 3, background: { r: 220, g: 70, b: 90 } } }).jpeg().toBuffer();
    await fetch(BASE + '/api/posts/photo', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Cookie: cookie }, body: shot });
    await fetch(BASE + '/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ body: 'بوست تالت عشان اللستة تبقى أطول' }) });
    return cookie;
  };

  const browserWs = await startChrome();
  const httpBase = browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '');
  const ver = await (await fetch(httpBase + '/json/version')).json();
  const b = connect(ver.webSocketDebuggerUrl); await b.opened;
  const ctx = await b.send('Target.createBrowserContext', {});
  const t = await b.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx.browserContextId });
  await sleep(300);
  const list = await (await fetch(httpBase + '/json/list')).json();
  const c = connect(list.find((x) => x.id === t.targetId).webSocketDebuggerUrl); await c.opened;
  await c.send('Page.enable'); await c.send('Runtime.enable');
  const errors = [];
  c.send('Log.enable').catch(() => {});

  const openBot = async () => {
    await c.evaluate("(function(){ try { openChat('wasla_bot'); return true; } catch (e) { return false; } })()");
    await sleep(1600);
  };

  for (const [w, h] of [[390, 844], [768, 1024]]) {
    const cookie = await newMember();
    await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], domain: '127.0.0.1', path: '/' });
    await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
    await c.send('Page.navigate', { url: BASE + '/' });
    await sleep(2800);
    const gated = await c.evaluate("(function(){ var u=document.getElementById('unlock'); return !!u && !u.classList.contains('hidden') && u.getBoundingClientRect().height>0; })()");
    if (gated) {
      await c.evaluate("(function(){ var i=document.getElementById('unlockPass'); i.value='" + PASS + "'; i.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('unlockGo').click(); return true; })()");
      await sleep(2200);
      await c.send('Page.navigate', { url: BASE + '/' });
      await sleep(2600);
    }
    await openBot();
    const btn = await c.evaluate("(function(){var b=document.getElementById('botAccountBtn');return {exists:!!b,visible:!!b&&!b.classList.contains('hidden')&&b.getBoundingClientRect().width>0};})()");
    ok(btn.exists && btn.visible, w + ': زرار «حسابي مع المساعد» ظاهر في محادثة البوت');
    const ask = await c.evaluate("(function(){var b=document.getElementById('botAskBtn');return {exists:!!b,visible:!!b&&!b.classList.contains('hidden')&&b.getBoundingClientRect().width>0,label:b?b.textContent.trim():''};})()");
    ok(ask.exists && ask.visible && ask.label === 'اكتب اللي عايزه', w + ': زرار «اكتب اللي عايزه» ظاهر (' + ask.label + ')');
    await c.evaluate("(function(){document.getElementById('botAskBtn').click();return true;})()");
    await sleep(700);
    const sheet = await c.evaluate("(function(){var s=document.getElementById('botAskSheet');var t=document.getElementById('botAskText');if(!s||!t)return null;var r=s.querySelector('.bot-ask-card').getBoundingClientRect();return {open:!s.classList.contains('hidden'),hasText:!!t,w:Math.round(r.width),overflow:r.right>window.innerWidth+1||r.left<-1};})()");
    ok(!!sheet && sheet.open, w + ': شيت «اكتب اللي عايزه» فتح');
    ok(!!sheet && sheet.hasText && !sheet.overflow, w + ': الشيت جوه الشاشة (' + (sheet && sheet.w) + 'px)');
    console.log('shot', await c.shot('botlink-ask-' + w));
    await c.evaluate("(function(){document.getElementById('botAskText').value='عايز بوست عن أول يوم';document.getElementById('botAskCancel').click();return true;})()");
    await sleep(400);
    await c.evaluate("(function(){document.getElementById('botAccountBtn').click();return true;})()");
    await sleep(1400);
    const p1 = await c.evaluate("(function(){var p=document.getElementById('botAccountPanel');var vis=!!p&&!p.classList.contains('hidden');var sw=document.getElementById('botAccSwitch');return {vis:vis,switches:[...document.querySelectorAll('#botAccScopes input[type=checkbox]')].length,swOff:!!sw&&!sw.checked,label:sw?sw.parentElement.textContent.trim():'',pwVisible:!!document.querySelector('.bot-acc-pw')&&!document.querySelector('.bot-acc-pw').classList.contains('hidden'),state:(document.getElementById('botAccState')||{}).textContent};})()");
    ok(p1.vis, w + ': لوحة الربط فتحت');
    ok(p1.switches === 1, w + ': مفتاح واحد بس بدل الأذونات (' + p1.switches + ')');
    ok(/المساعد ينفذ في حسابي/.test(p1.label || ''), w + ': نص المفتاح «المساعد ينفذ في حسابي»');
    ok(p1.swOff, w + ': المفتاح مقفول قبل الربط');
    ok(!p1.pwVisible, w + ': خانة كلمة السر مخفية لحد ما يشغّل المفتاح');
    console.log('shot', await c.shot('botlink-panel-' + w));

    // الربط: المفتاح + كلمة السر
    await c.evaluate("(function(){var sw=document.getElementById('botAccSwitch');sw.checked=true;sw.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
    await sleep(500);
    const pwShown = await c.evaluate("(function(){var p=document.querySelector('.bot-acc-pw');return !!p&&!p.classList.contains('hidden')&&!!document.getElementById('botAccPass');})()");
    ok(pwShown, w + ': تشغيل المفتاح بيطلب كلمة السر');
    await c.evaluate("(function(){var p=document.getElementById('botAccPass');p.value='" + PASS + "';document.getElementById('botAccSave').click();return true;})()");
    await sleep(2000);
    const p2 = await c.evaluate("(function(){var p=document.getElementById('botAccountPanel');var sw=document.getElementById('botAccSwitch');return {linked:/بينفذ في حسابك/.test((document.getElementById('botAccState')||{}).textContent||''),swOn:!!sw&&sw.checked,pwVisible:!document.querySelector('.bot-acc-pw').classList.contains('hidden'),err:(document.getElementById('botAccErr')||{}).textContent};})()");
    ok(p2.linked, w + ': الحساب بقى مربوط');
    ok(p2.swOn, w + ': المفتاح بقى مفتوح');
    ok(!p2.pwVisible, w + ': خانة كلمة السر اختفت بعد الربط');
    console.log('shot', await c.shot('botlink-linked-' + w));
    await c.evaluate("(function(){document.getElementById('botAccClose').click();return true;})()");
    await sleep(600);

    // أمر في الشات: لازم يطلع بطاقة مستنية تأكيد
    await c.evaluate("(function(){var i=document.getElementById('msgInput');i.value='انشر: بوست من المساعد للتجربة';i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('sendBtn').click();return true;})()");
    await sleep(2500);
    const card = await c.evaluate("(function(){var k=document.querySelector('.bot-act');if(!k)return null;var r=k.getBoundingClientRect();return {sum:(k.querySelector('.bot-act-sum')||{}).textContent,state:(k.querySelector('.bot-act-state')||{}).textContent,buttons:[...k.querySelectorAll('button')].map(b=>b.textContent.trim()),w:Math.round(r.width),overflow:r.right>window.innerWidth+1};})()");
    ok(!!card, w + ': بطاقة الطلب ظهرت في المحادثة');
    ok(card && /مستني/.test(card.state || ''), w + ': البطاقة مستنية تأكيد (' + (card && card.state) + ')');
    ok(card && card.buttons.includes('نفّذ') && card.buttons.includes('إلغاء'), w + ': زرارين نفّذ/إلغاء');
    ok(card && !card.overflow && card.w > 120, w + ': البطاقة جوه الشاشة (' + (card && card.w) + 'px)');
    console.log('shot', await c.shot('botlink-card-' + w));

    // ننفّذ بطاقة النشر الأول، عشان اللي جاي يبقى بطاقة المسح لوحدها
    await c.evaluate("(function(){var k=document.querySelector('.bot-act.open');if(k){var b=k.querySelector('.bot-act-run');if(b){b.click();return true;}}return false;})()");
    await sleep(3000);

    // «امسح بوست» بالكلام: بيفتح لستة بوستاته هو، والدوسة بتعمل بطاقة بس
    await c.evaluate("(function(){var i=document.getElementById('msgInput');i.value='امسح بوست';i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('sendBtn').click();return true;})()");
    await sleep(3000);
    const pick = await c.evaluate("(function(){var s=document.getElementById('botPickSheet');if(!s||s.classList.contains('hidden'))return null;var rows=[...document.querySelectorAll('.bot-pick-row')];var r=s.querySelector('.bot-ask-card').getBoundingClientRect();return {rows:rows.length,thumbs:rows.filter(x=>x.querySelector('img.bot-pick-thumb')).length,texts:rows.map(x=>(x.querySelector('b')||{}).textContent||''),w:Math.round(r.width),overflow:r.right>window.innerWidth+1||r.left<-1,scroll:rows.length>0};})()");
    ok(!!pick, w + ': «امسح بوست» فتح لستة البوستات');
    ok(pick && pick.rows >= 3, w + ': اللستة فيها بوستاته (' + (pick && pick.rows) + ')');
    ok(pick && pick.thumbs >= 1, w + ': البوست اللي فيه صورة ليه مصغّر (' + (pick && pick.thumbs) + ')');
    ok(pick && !pick.overflow, w + ': اللستة جوه الشاشة (' + (pick && pick.w) + 'px)');
    console.log('shot', await c.shot('botlink-picker-' + w));
    // دوسة على أول بوست = بطاقة تأكيد، مش مسح
    const postsBefore = (await (await fetch(BASE + '/api/bot/posts', { headers: { Cookie: cookie } })).json()).posts.length;
    await c.evaluate("(function(){var r=document.querySelector('.bot-pick-row');if(r)r.click();return true;})()");
    await sleep(2600);
    const afterPick = await c.evaluate("(function(){var s=document.getElementById('botPickSheet');var k=[...document.querySelectorAll('.bot-act.open')].pop();return {sheetClosed:!s||s.classList.contains('hidden'),card:!!k,state:k?(k.querySelector('.bot-act-state')||{}).textContent:''};})()");
    ok(afterPick.sheetClosed, w + ': اللستة قفلت بعد الاختيار');
    ok(afterPick.card && /مستني/.test(afterPick.state || ''), w + ': بطاقة المسح مستنية تأكيد (' + afterPick.state + ')');
    const postsMid = (await (await fetch(BASE + '/api/bot/posts', { headers: { Cookie: cookie } })).json()).posts.length;
    ok(postsMid === postsBefore, w + ': مفيش بوست اتمسح قبل التأكيد (' + postsMid + '=' + postsBefore + ')');

    // التنفيذ
    await c.evaluate("(function(){var k=document.querySelector('.bot-act.open');if(k){var b=k.querySelector('.bot-act-run');if(b){b.click();return true;}}return false;})()");
    await sleep(3000);
    const after = await c.evaluate("(function(){var k=document.querySelector('.bot-act');return {state:(k&&k.querySelector('.bot-act-state')||{}).textContent,buttons:[...document.querySelectorAll('.bot-act.open button')].length,toast:(document.querySelector('.toast')||{}).textContent||''};})()");
    ok(/اتنفذ/.test(after.state || ''), w + ': البطاقة بقت «اتنفذ» (' + after.state + ')');
    ok(after.buttons === 0, w + ': الزراير اختفت بعد التنفيذ');
    const postsAfter = (await (await fetch(BASE + '/api/bot/posts', { headers: { Cookie: cookie } })).json()).posts.length;
    ok(postsAfter === postsBefore - 1, w + ': البوست اتمسح بعد التأكيد (' + postsAfter + ' من ' + postsBefore + ')');
    console.log('shot', await c.shot('botlink-done-' + w));

    // السجل جوه اللوحة
    await c.evaluate("(function(){document.getElementById('botAccountBtn').click();return true;})()");
    await sleep(1500);
    const log = await c.evaluate("(function(){var l=document.getElementById('botAccLog');return [...l.querySelectorAll('li')].map(x=>x.textContent);})()");
    ok(log.length >= 1 && /بوست/.test(log[0]), w + ': السجل فيه الإجراء (' + (log[0] || '').slice(0, 40) + ')');
    console.log('shot', await c.shot('botlink-log-' + w));

    // طلب بإذن مش مفتوح: المسح
    await c.evaluate("(function(){var s=document.getElementById('botAccPick');s.value='follow';s.dispatchEvent(new Event('change',{bubbles:true}));var i=document.getElementById('botAccInput');i.value='@somebody';document.getElementById('botAccGo').click();return true;})()");
    await sleep(2200);
    const scopeCard = await c.evaluate("(function(){var k=document.querySelector('.bot-act.open');return k?{sum:(k.querySelector('.bot-act-sum')||{}).textContent}:null;})()");
    ok(!!scopeCard, w + ': طلب المتابعة اتعمل من اللوحة');
    await c.evaluate("(function(){var k=document.querySelector('.bot-act.open');if(k){k.querySelector('.bot-act-run').click();return true;}return false;})()");
    await sleep(2500);
    const scopeErr = await c.evaluate("(function(){var p=document.getElementById('botAccountPanel');return {open:!!p&&!p.classList.contains('hidden'),err:(document.getElementById('botAccErr')||{}).textContent||''};})()");
    ok(scopeErr.open, w + ': الإذن الناقص بيفتح لوحة الربط');
    console.log('shot', await c.shot('botlink-scope-' + w));
  }

  const pageErrors = await c.evaluate("(function(){return (window.__errs||[]).length;})()").catch(() => 0);
  ok(!pageErrors, 'مفيش أخطاء جافاسكريبت في الصفحة (' + pageErrors + ')');
  c.close(); b.close();
} catch (e) {
  console.error('failed: ' + (e && e.stack || e));
  failures++;
} finally {
  if (chrome) chrome.kill('SIGKILL');
  if (server) server.kill('SIGTERM');
  await sleep(300);
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}
console.log(failures ? 'FAILURES ' + failures : 'ALL PASS');
process.exit(failures ? 1 : 0);
