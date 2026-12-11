// زرار «رسايل جديدة ↓» في الشات الفردي على كروميوم حقيقي بتشفير حقيقي.
// السيرفر بيشتغل مؤقت على قاعدة بيانات في /tmp.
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
  console.log('jump-new-ui: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-jump-'));
const PASS = 'test1234pass';
const PORT = 49000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.VC_SHOT_DIR || '';
let server = null, chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('jump-new-ui: timed out'); process.exit(1); }, 220000);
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
async function openAppOnChat(browserWs, cookie, peer, label) {
  const c = await openTab(browserWs, cookie, BASE + '/', label);
  await c.evaluate("localStorage.setItem('wasla:route', JSON.stringify({tab:'chat', peer:" + JSON.stringify(peer) + "}))");
  await c.send('Page.navigate', { url: BASE + '/' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  // الشات مشفر: لازم الباسورد مرة واحدة على الجهاز عشان المفاتيح تتولد
  if (await waitFor(c, "!document.querySelector('#unlock').classList.contains('hidden')", 8000)) {
    await c.evaluate("document.querySelector('#unlockPass').value = " + JSON.stringify(PASS) + "; document.querySelector('#unlockGo').click()");
    await waitFor(c, "document.querySelector('#unlock').classList.contains('hidden')", 20000);
  }
  const okChat = await waitFor(c, "!!document.querySelector('#chatCol') && document.querySelector('#chatCol').classList.contains('open') && document.querySelector('#peerName').textContent.includes(" + JSON.stringify(peer) + ")", 15000);
  assert.ok(okChat, label + ': المحادثة فتحت ' + await c.evaluate("JSON.stringify({peer:document.querySelector('#peerName')&&document.querySelector('#peerName').textContent,col:document.querySelector('#chatCol')&&document.querySelector('#chatCol').className,route:localStorage.getItem('wasla:route'),body:document.body.className.slice(0,80),href:location.href,txt:document.body.innerText.slice(0,160)})"));
  return c;
}

async function sendText(c, text) {
  await c.evaluate("(() => { const i = document.querySelector('#msgInput'); i.value = " + JSON.stringify(text) + "; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#sendBtn').click(); return true; })()");
}
async function main() {
  await startServer();
  const A = await signup('jumpa'), B = await signup('jumpb');
  for (const [me, other] of [[A, 'jumpb'], [B, 'jumpa']]) await fetch(BASE + '/api/contacts', { method: 'POST', headers: { Cookie: me, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: other }) });
  const browserWs = await startChrome();
  const ta = await openAppOnChat(browserWs, A, 'jumpb', 'A');
  const tb = await openAppOnChat(browserWs, B, 'jumpa', 'B');
  for (let i = 1; i <= 30; i++) await sendText(tb, 'رسالة رقم ' + i + ' عشان الشات يطول وينزل تحت');
  ok(await waitFor(ta, "document.querySelector('#msgs').textContent.match(/رسالة رقم \\d+ /g).length >= 30", 40000), 'A استلم الـ٣٠ رسالة كلهم حتى لو اتبعتوا ورا بعض بسرعة (السيرفر بيأخّر والجهاز بيعيد لوحده): ' + await ta.evaluate("document.querySelectorAll('#msgs .row').length + ' rows | ' + document.querySelector('#msgs').textContent.slice(-80)"));
  const order = await ta.evaluate("(document.querySelector('#msgs').textContent.match(/رسالة رقم (\\d+) /g) || []).map(x => Number(x.match(/\\d+/)[0])).join(',')");
  ok(order === Array.from({ length: 30 }, (_, i) => i + 1).join(','), 'الرسايل وصلت بنفس ترتيب الإرسال: ' + order);
  const failedB = await tb.evaluate("document.querySelectorAll('#msgs .row.failed, #msgs .failed').length");
  ok(failedB === 0, 'ولا رسالة اتعلمت «فشلت» عند اللي بعت: ' + failedB);
  ok(await waitFor(ta, "document.querySelector('.jump-new') === null || document.querySelector('.jump-new').classList.contains('hidden')", 3000), 'الزرار مستخبي وانت تحت');
  await ta.evaluate("document.querySelector('#msgs').scrollTop = 0; true");
  await sleep(300);
  await sendText(tb, 'جديدة ١');
  await sendText(tb, 'جديدة ٢');
  ok(await waitFor(ta, "!!document.querySelector('.jump-new') && !document.querySelector('.jump-new').classList.contains('hidden') && document.querySelector('.jump-new').textContent.includes('2')", 10000), 'الزرار ظهر بـ٢ رسايل جديدة: ' + await ta.evaluate("(document.querySelector('.jump-new')||{}).textContent || ''"));
  ok(await ta.evaluate("document.querySelector('#msgs').scrollTop < 50"), 'الشات ماتشدّش لتحت غصب عن القارئ');
  const r = await ta.evaluate("(() => { const b = document.querySelector('.jump-new').getBoundingClientRect(); return b.height >= 44 && b.left >= 0 && b.right <= innerWidth; })()");
  ok(r, 'الزرار ≥ 44 وجوّه الشاشة');
  await ta.shot('jump-new-390');
  await ta.evaluate("document.querySelector('.jump-new').click(); true");
  ok(await waitFor(ta, "(() => { const b = document.querySelector('#msgs'); return b.scrollHeight - b.scrollTop - b.clientHeight < 120; })()", 4000), 'الضغط نزّل لآخر الشات');
  ok(await waitFor(ta, "document.querySelector('.jump-new').classList.contains('hidden')", 3000), 'الزرار اختفى بعد النزول');
  await sendText(ta, 'رد مني');
  await sleep(500);
  ok(await ta.evaluate("document.querySelector('.jump-new').classList.contains('hidden')"), 'رسالتي أنا مابتظهرش الزرار');
  ok(ta.exceptions.length === 0 && tb.exceptions.length === 0, 'مفيش أخطاء في الصفحات ' + ta.exceptions.concat(tb.exceptions).slice(0, 2).join(' | '));
  for (const t of [ta, tb]) { try { t.close(); t.browser.close(); } catch (e) { /* ignore */ } }
  try { chrome.kill('SIGKILL'); } catch (e) { /* ignore */ }
  await stopServer();
  await sleep(400);
  try { rmSync(DATA_DIR, { recursive: true, force: true, maxRetries: 5 }); } catch (e) { /* ignore */ }
  console.log(failures ? failures + ' FAILED' : 'jump-new-ui: all checks passed');
  process.exit(failures ? 1 : 0);
}
main().catch(async (e) => { console.error(e); try { chrome && chrome.kill('SIGKILL'); } catch (_) {} await stopServer(); process.exit(1); });
