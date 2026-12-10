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
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, name, password: PASS }) });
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



const UA_OLD = 'Mozilla/5.0 (Linux; Android 12; SM-A125F) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36 WaslaAndroid/1.0';
const UA_NEW = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36 WaslaAndroid/9.9';
const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

async function run() {
  await startServer();
  const latest = JSON.parse(readFileSync(join(ROOT, 'apk', 'version.json'), 'utf8')).versionName;
  const browserWs = await startChrome();

  // ١) تطبيق قديم (1.0) أقل من آخر نسخة: الشاشة بتظهر ومش بتتقفل
  const A = await openTab(browserWs, null, BASE + '/', 'A', null, UA_OLD);
  assert.ok(await waitFor(A, "!!document.getElementById('forceUpdate')", 12000), 'شاشة التحديث ظهرت للتطبيق القديم');
  ok(await A.evaluate("document.querySelector('#forceUpdate h2').textContent.includes('لازم تحدّث التطبيق')"), 'العنوان مكتوب صح');
  const txt = await A.evaluate("document.getElementById('forceUpdate').innerText");
  ok(txt.includes('1.0') && txt.includes(latest), 'النسخة اللي عنده (' + '1.0' + ') وآخر نسخة (' + latest + ') مكتوبين: ' + JSON.stringify(txt.slice(0, 120)));
  ok(await A.evaluate("(document.querySelector('#forceUpdate a.fu-go')||{}).getAttribute && document.querySelector('#forceUpdate a.fu-go').getAttribute('href') === '/app/wasla.apk'"), 'الزرار بينزّل /app/wasla.apk');
  const geo = await A.evaluate("(()=>{const el=document.getElementById('forceUpdate');const s=getComputedStyle(el);const r=el.getBoundingClientRect();return JSON.stringify({pos:s.position,z:s.zIndex,w:Math.round(r.width),h:Math.round(r.height),vw:innerWidth,vh:innerHeight,top:Math.round(r.top)});})()");
  const g = JSON.parse(geo);
  ok(g.pos === 'fixed' && Number(g.z) >= 2147483000, 'الشاشة ثابتة وفوق أي حاجة: ' + geo);
  ok(g.w === g.vw && g.h === g.vh && g.top === 0, 'بتغطي الشاشة كلها: ' + geo);
  // مش بتتقفل بدوسة ولا برجوع
  await A.evaluate("document.getElementById('forceUpdate').click()");
  await sleep(400);
  ok(await A.evaluate("!!document.getElementById('forceUpdate')"), 'الدوسة مش بتقفلها');
  await A.evaluate("history.back()");
  await sleep(900);
  ok(await A.evaluate("!!document.getElementById('forceUpdate') && getComputedStyle(document.getElementById('forceUpdate')).display !== 'none'"), 'زرار الرجوع مش بيقفلها');
  await A.shot('force-update-01-blocked');

  // ٢) تطبيق أحدث من آخر نسخة منشورة: مفيش قفل
  const B = await openTab(browserWs, null, BASE + '/', 'B', null, UA_NEW);
  await sleep(3000);
  ok(await B.evaluate("!document.getElementById('forceUpdate')"), 'التطبيق الحديث مش بيتقفل');

  // ٣) متصفح عادي: مفيش أي حاجة
  const C = await openTab(browserWs, null, BASE + '/', 'C', null, UA_DESKTOP);
  await sleep(3000);
  ok(await C.evaluate("!document.getElementById('forceUpdate')"), 'المتصفح العادي مش بيتأثر');
  ok(await C.evaluate("!!document.getElementById('app') || !!document.getElementById('unlock')"), 'والتطبيق فتح عادي');

  // ٤) المانيفست مش متاح: منقفلش على حد
  const D = await openTab(browserWs, null, BASE + '/', 'D', null, UA_OLD, ['*/app/version.json*']);
  await sleep(3500);
  ok(await D.evaluate("!document.getElementById('forceUpdate')"), 'لو /app/version.json مش جاي، التطبيق بيفتح عادي');

  const all = [...A.exceptions, ...B.exceptions, ...C.exceptions, ...D.exceptions];
  // خطأ intro.js في التلاشي موجود قبل البوابة دي (بيدور على عنصر الشاشة الافتتاحية بعد ما التطبيق
  // بيعيد بناء الصفحة) — بنفصله عشان منخلطش عيب قديم بعيب في البوابة، وبنسجّله في التقرير.
  const known = /favicon|ResizeObserver|play\(\)|Autoplay|intro\.js/i;
  const errs = all.filter(e => !known.test(e));
  const introErrs = all.filter(e => /intro\.js/i.test(e) && !/favicon|ResizeObserver/i.test(e));
  if (introErrs.length) console.log('INFO خطأ intro.js قديم مش من البوابة: ' + introErrs.length);
  ok(errs.length === 0, 'مفيش أخطاء جافاسكريبت من البوابة: ' + JSON.stringify(errs.slice(0, 2)));
  ok(await A.evaluate("!!document.getElementById('forceUpdateStyle')") && !errs.some(e => /force-update/.test(e)), 'سكربت البوابة نفسه مبيرميش أخطاء');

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
