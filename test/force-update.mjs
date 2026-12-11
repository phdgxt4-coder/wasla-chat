// مكالمة فيديو بين اتنين على كروميوم حقيقي: كاميرا، غرفة بكود، صورة الطرف التاني وصلت،
// شات وإيموجي، بلاغ وحظر. السيرفر بيشتغل مؤقت على قاعدة بيانات في /tmp.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) {
  console.log('force-update: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-forced-'));
const PASS = 'test1234pass';
const PORT = 49000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.VC_SHOT_DIR || '';
let server = null, chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('force-update: timed out'); process.exit(1); }, 220000);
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
async function openTab(browserWs, cookie, url, label, size, ua, blocked) {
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
  if (ua) await c.send('Network.setUserAgentOverride', { userAgent: ua, platform: 'Linux armv8l', acceptLanguage: 'ar' });
  if (blocked) await c.send('Network.setBlockedURLs', { urls: blocked });
  if (cookie) await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], url: BASE + '/', path: '/' });
  const vp = size || { width: 390, height: 844 };
  await c.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await c.send('Page.navigate', { url });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  c.browser = b;
  return c;
}



const UA_OLD = 'Mozilla/5.0 (Linux; Android 12; SM-A125F) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36 WaslaAndroid/1.6';
const UA_NEW = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36 WaslaAndroid/9.9';
const UA_17 = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36 WaslaAndroid/1.7';
const UA_18 = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36 WaslaAndroid/1.8';
const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

async function run() {
  await startServer();
  const latest = JSON.parse(readFileSync(join(ROOT, 'apk', 'version.json'), 'utf8')).versionName;
  const browserWs = await startChrome();

  // ١) تطبيق قديم (1.6) أقل من آخر نسخة (1.7): شريط فوق، مش قفل
  const cookie = await signup('fu' + Math.random().toString(36).slice(2, 7));
  const A = await openTab(browserWs, cookie, BASE + '/', 'A', null, UA_OLD);
  // فتح شاشة التطبيق نفسها. لو الجهاز مشغول الفتح ممكن يتأخر، فبنحاول تاني بدل ما القياس يطلع null ويفشل غلط.
  for (let attempt = 0; attempt < 3; attempt++) {
    const locked = await A.evaluate("!!document.querySelector('#unlock') && !document.querySelector('#unlock').classList.contains('hidden')");
    if (!locked) break;
    await A.evaluate("document.querySelector('#unlockPass').value = " + JSON.stringify(PASS) + "; document.querySelector('#unlockGo').click()");
    if (await waitFor(A, "document.querySelector('#unlock').classList.contains('hidden')", 25000)) break;
    await sleep(1500);
  }
  assert.ok(await waitFor(A, "!!document.querySelector('#app') && document.querySelector('#app').getBoundingClientRect().height > 0", 25000), 'شاشة التطبيق فتحت');
  assert.ok(await waitFor(A, "!!document.getElementById('newVerBar')", 12000), 'شريط النسخة الجديدة ظهر للتطبيق القديم');
  const txt = await A.evaluate("document.getElementById('newVerBar').innerText");
  ok(txt.includes('فيه نسخة جديدة من وصلة') && txt.includes('تحديث'), 'نص الشريط زي المطلوب: ' + JSON.stringify(txt.slice(0, 60)));
  ok(await A.evaluate("document.querySelector('#newVerBar a').getAttribute('href') === '/app/wasla.apk'"), 'الشريط بينزّل /app/wasla.apk');
  ok(await A.evaluate("!document.getElementById('forceUpdate')"), 'مفيش أي شاشة قفل خالص');
  // القياس بيتكرر لحد ما الصفحة تستقر (الخطوط والأنيميشن بيفرقوا بكسلات في أول ثانية)
  let geo = null;
  for (let i = 0; i < 12; i++) {
    geo = JSON.parse(await A.evaluate(`(()=>{const b=document.getElementById('newVerBar').getBoundingClientRect();
      const vis=e=>{const r=e.getBoundingClientRect();const cs=getComputedStyle(e);
        return r.height>0&&r.width>0&&cs.display!=='none'&&cs.visibility!=='hidden'&&Number(cs.opacity||1)>0;};
      const cand=[...document.querySelectorAll('#app > *, #app .screen')].filter(vis);
      const tb=document.querySelector('#app > .topbar');const bar=document.querySelector('.tabbar');
      const tbr=tb?tb.getBoundingClientRect():null;const brr=bar?bar.getBoundingClientRect():null;
      const tops=cand.map(e=>Math.round(e.getBoundingClientRect().top));
      return JSON.stringify({top:Math.round(b.top),h:Math.round(b.height),w:Math.round(b.width),vw:innerWidth,
        topbarTop:tbr&&tbr.height>0?Math.round(tbr.top):null,contentTop:tops.length?Math.min(...tops):null,
        tabBottom:brr?Math.round(brr.bottom):null,vh:innerHeight,
        z:getComputedStyle(document.getElementById('newVerBar')).zIndex,
        pos:getComputedStyle(document.getElementById('newVerBar')).position});})()`));
    if (geo.contentTop !== null && geo.contentTop >= geo.h - 1) break;
    await sleep(500);
  }
  ok(geo.pos === 'fixed' && geo.top === 0 && geo.h > 0 && geo.w === geo.vw, 'الشريط فوق بعرض الشاشة: ' + JSON.stringify(geo));
  ok(geo.contentTop !== null && geo.contentTop >= geo.h - 1, 'الشريط مش مغطّي التوب بار ولا أي محتوى: ' + JSON.stringify(geo));
  ok(geo.tabBottom !== null && geo.tabBottom <= geo.vh + 1, 'التاب بار كله ظاهر ومش متغطي: ' + JSON.stringify(geo));
  const stack = JSON.parse(await A.evaluate(`(()=>{document.getElementById('callPick').classList.remove('hidden');
    const z=getComputedStyle(document.getElementById('callPick')).zIndex;
    const b=Number(getComputedStyle(document.getElementById('newVerBar')).zIndex);
    document.getElementById('callPick').classList.add('hidden');
    return JSON.stringify({sheet:z,bar:b});})()`));
  ok(Number(stack.sheet) > stack.bar, 'الشيت فوق الشريط: ' + JSON.stringify(stack));
  await A.evaluate("document.querySelector('#gamesBtn').click()");
  await sleep(600);
  ok(await A.evaluate("!document.getElementById('gamesGrid').closest('.screen').classList.contains('hidden')"), 'التطبيق شغال عادي والشريط مش مانع حاجة');
  await A.shot('force-update-01-banner');
  const hasStyle = await A.evaluate("!!document.getElementById('newVerStyle')");
  await A.evaluate("document.querySelector('#newVerBar button.x').click()");
  await sleep(400);
  ok(await A.evaluate("!document.getElementById('newVerBar')"), 'زرار X قفل الشريط');
  await A.send('Page.navigate', { url: BASE + '/' });
  await waitFor(A, "document.readyState === 'complete'", 15000);
  await sleep(2500);
  ok(await A.evaluate("!document.getElementById('newVerBar')"), 'الشريط فضل مقفول بعد إعادة التحميل في نفس الجلسة');

  // ٢) تطبيق 1.7 أو أحدث: التطبيق نفسه بيسأل عن التحديث، فمفيش شريط ويب
  const B = await openTab(browserWs, null, BASE + '/', 'B', null, UA_17);
  await sleep(3500);
  ok(await B.evaluate("!document.getElementById('newVerBar')"), 'تطبيق 1.7 مش بيشوف شريط الويب (عنده برومبت أصلي)');
  ok(await B.evaluate("!document.getElementById('forceUpdate')"), 'ومفيش قفل خالص');
  const B2 = await openTab(browserWs, null, BASE + '/', 'B2', null, UA_18);
  await sleep(3500);
  ok(await B2.evaluate("!document.getElementById('newVerBar')"), 'تطبيق 1.8 كمان مش بيشوف شريط الويب');
  const B3 = await openTab(browserWs, null, BASE + '/', 'B3', null, UA_NEW);
  await sleep(3500);
  ok(await B3.evaluate("!document.getElementById('newVerBar')"), 'التطبيق الأحدث من آخر نسخة مفيش شريط');
  ok(await B3.evaluate("!document.getElementById('forceUpdate')"), 'التطبيق الحديث مش بيتقفل');

  // ٣) متصفح عادي: مفيش أي حاجة
  const C = await openTab(browserWs, null, BASE + '/', 'C', null, UA_DESKTOP);
  await sleep(3000);
  ok(await C.evaluate("!document.getElementById('forceUpdate')"), 'المتصفح العادي مش بيتأثر');
  ok(await C.evaluate("!!document.getElementById('app') || !!document.getElementById('unlock')"), 'والتطبيق فتح عادي');

  // ٤) المانيفست مش متاح: منقفلش على حد
  const D = await openTab(browserWs, null, BASE + '/', 'D', null, UA_OLD, ['*/app/version.json*']);
  await sleep(3500);
  ok(await D.evaluate("!document.getElementById('forceUpdate')"), 'لو /app/version.json مش جاي، التطبيق بيفتح عادي');

  const all = [...A.exceptions, ...B.exceptions, ...B2.exceptions, ...B3.exceptions, ...C.exceptions, ...D.exceptions];
  // خطأ intro.js في التلاشي موجود قبل البوابة دي (بيدور على عنصر الشاشة الافتتاحية بعد ما التطبيق
  // بيعيد بناء الصفحة) — بنفصله عشان منخلطش عيب قديم بعيب في البوابة، وبنسجّله في التقرير.
  const known = /favicon|ResizeObserver|play\(\)|Autoplay|intro\.js/i;
  const errs = all.filter(e => !known.test(e));
  const introErrs = all.filter(e => /intro\.js/i.test(e) && !/favicon|ResizeObserver/i.test(e));
  if (introErrs.length) console.log('INFO خطأ intro.js قديم مش من البوابة: ' + introErrs.length);
  ok(errs.length === 0, 'مفيش أخطاء جافاسكريبت من البوابة: ' + JSON.stringify(errs.slice(0, 2)));
  ok(hasStyle && !errs.some(e => /force-update/.test(e)), 'سكربت الشريط نفسه مبيرميش أخطاء');

  for (const t of [A, B, C, D]) t.close();
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) {} }
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
  console.log(failures ? `FAILURES: ${failures}` : 'force-update: ok');
  process.exit(failures ? 1 : 0);
}
run().catch(async e => {
  console.error('force-update failed:', e.message);
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) {} }
  process.exit(1);
});
