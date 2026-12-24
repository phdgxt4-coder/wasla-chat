// واجهة «حسابي مع المساعد»: الربط بكلمة السر جوه التطبيق (مش في الشات)،
// بطاقة الطلب في المحادثة، تنفيذ بضغطة، والسجل. الاختبار ده بيصوّر الحالات على عرضين.
process.env.NO_PROXY = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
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
    await c.evaluate("(function(){document.getElementById('botAccountBtn').click();return true;})()");
    await sleep(1400);
    const p1 = await c.evaluate("(function(){var p=document.getElementById('botAccountPanel');var vis=!!p&&!p.classList.contains('hidden');return {vis:vis,scopes:[...document.querySelectorAll('#botAccScopes input[type=checkbox]')].length,pw:!!document.getElementById('botAccPass'),save:(document.getElementById('botAccSave')||{}).textContent,revokeHidden:document.getElementById('botAccRevoke').classList.contains('hidden'),state:(document.getElementById('botAccState')||{}).textContent};})()");
    ok(p1.vis, w + ': لوحة الربط فتحت');
    ok(p1.scopes === 4, w + ': أربع أذونات (' + p1.scopes + ')');
    ok(p1.pw, w + ': خانة كلمة السر جوه التطبيق');
    ok(/اربط/.test(p1.save || ''), w + ': الزرار بيقول «اربط حسابي»');
    ok(p1.revokeHidden, w + ': «أوقف الربط» مخفي قبل الربط');
    console.log('shot', await c.shot('botlink-panel-' + w));

    // الربط: اختار إذنين بس + كلمة السر
    await c.evaluate("(function(){var boxes=[...document.querySelectorAll('#botAccScopes input')];boxes.forEach(b=>{b.checked=(b.value==='post.create'||b.value==='profile.bio');});var p=document.getElementById('botAccPass');p.value='" + PASS + "';document.getElementById('botAccSave').click();return true;})()");
    await sleep(2000);
    const p2 = await c.evaluate("(function(){var p=document.getElementById('botAccountPanel');return {linked:/موصول/.test((document.getElementById('botAccState')||{}).textContent||''),checked:[...document.querySelectorAll('#botAccScopes input')].filter(b=>b.checked).map(b=>b.value),revokeHidden:document.getElementById('botAccRevoke').classList.contains('hidden'),pwEmpty:(document.getElementById('botAccPass')||{}).value==='',err:(document.getElementById('botAccErr')||{}).textContent};})()");
    ok(p2.linked, w + ': الحساب بقى مربوط');
    ok(JSON.stringify(p2.checked.sort()) === JSON.stringify(['post.create', 'profile.bio']), w + ': الأذونات اللي اتاختارت بس (' + p2.checked.join(',') + ')');
    ok(!p2.revokeHidden, w + ': «أوقف الربط» بقى ظاهر');
    ok(p2.pwEmpty, w + ': خانة كلمة السر اتنضفت بعد الربط');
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

    // التنفيذ
    await c.evaluate("(function(){var k=document.querySelector('.bot-act.open');if(k){var b=k.querySelector('.bot-act-run');if(b){b.click();return true;}}return false;})()");
    await sleep(3000);
    const after = await c.evaluate("(function(){var k=document.querySelector('.bot-act');return {state:(k&&k.querySelector('.bot-act-state')||{}).textContent,buttons:[...document.querySelectorAll('.bot-act.open button')].length,toast:(document.querySelector('.toast')||{}).textContent||''};})()");
    ok(/اتنفذ/.test(after.state || ''), w + ': البطاقة بقت «اتنفذ» (' + after.state + ')');
    ok(after.buttons === 0, w + ': الزراير اختفت بعد التنفيذ');
    console.log('shot', await c.shot('botlink-done-' + w));

    // السجل جوه اللوحة
    await c.evaluate("(function(){document.getElementById('botAccountBtn').click();return true;})()");
    await sleep(1500);
    const log = await c.evaluate("(function(){var l=document.getElementById('botAccLog');return [...l.querySelectorAll('li')].map(x=>x.textContent);})()");
    ok(log.length >= 1 && /بوست/.test(log[0]), w + ': السجل فيه الإجراء (' + (log[0] || '').slice(0, 40) + ')');
    console.log('shot', await c.shot('botlink-log-' + w));

    // طلب بإذن مش مفتوح: المسح
    await c.evaluate("(function(){var s=document.getElementById('botAccPick');s.value='post.delete';s.dispatchEvent(new Event('change',{bubbles:true}));var i=document.getElementById('botAccInput');i.value='999999';document.getElementById('botAccGo').click();return true;})()");
    await sleep(2200);
    const scopeCard = await c.evaluate("(function(){var k=document.querySelector('.bot-act.open');return k?{sum:(k.querySelector('.bot-act-sum')||{}).textContent}:null;})()");
    ok(!!scopeCard, w + ': طلب المسح اتعمل من اللوحة');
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
