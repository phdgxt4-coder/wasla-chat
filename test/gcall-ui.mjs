// مكالمة صوتية جماعية بين ٣ على كروميوم حقيقي: الجرس، الانضمام، الصوت المباشر بين كل اتنين، الميك، الخروج.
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
  console.log('gcall-ui: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-gcallui-'));
const PASS = 'test1234pass';
const PORT = 49000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.VC_SHOT_DIR || '';
let server = null, chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('gcall-ui: timed out'); process.exit(1); }, 220000);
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

async function unlockApp(c) {
  if (await waitFor(c, "!!document.querySelector('#unlock') && !document.querySelector('#unlock').classList.contains('hidden')", 8000)) {
    await c.evaluate("document.querySelector('#unlockPass').value = " + JSON.stringify(PASS) + "; document.querySelector('#unlockGo').click()");
    await waitFor(c, "document.querySelector('#unlock').classList.contains('hidden')", 20000);
  }
  return waitFor(c, "!!window.WaslaApp && !!window.WaslaApp.state.ws && window.WaslaApp.state.ws.readyState === 1", 15000);
}
const peersUp = (n) => "!!window.__gcall && window.__gcall.peers.size === " + n + " && Array.from(window.__gcall.peers.values()).every(p => p.state === 'connected')";

async function main() {
  await startServer();
  const names = ['gca', 'gcb', 'gcc'];
  const ck = {};
  for (const n of names) ck[n] = await signup(n);
  const browserWs = await startChrome();
  const tabs = {};
  for (const n of names) {
    tabs[n] = await openTab(browserWs, ck[n], BASE + '/', n);
    ok(await unlockApp(tabs[n]), n + ': التطبيق فتح والسوكيت متصل');
  }
  const post = (path, body, cookie) => fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  for (const n of ['gcb', 'gcc']) { await post('/api/contacts', { username: n }, ck.gca); await post('/api/contacts', { username: 'gca' }, ck[n]); }
  const W = (s) => Buffer.from('wrapped-' + s).toString('base64');
  const gr = await post('/api/groups', { name: 'مكالمة الشلة', members: ['gcb', 'gcc'], keys: { gca: W(1), gcb: W(2), gcc: W(3) } }, ck.gca);
  const g = await gr.json();
  ok(gr.status === 201 || gr.status === 200, 'الجروب اتعمل: ' + gr.status);
  const gid = g.id;

  await tabs.gca.evaluate("window.WaslaApp.withGCall(g => g.start(" + gid + ", 'مكالمة الشلة')); true");
  ok(await waitFor(tabs.gca, "!!document.querySelector('.gc-view')", 10000), 'شاشة المكالمة فتحت عند اللي بدأ');
  ok(await waitFor(tabs.gcb, "!!document.querySelector('.gc-ring')", 10000), 'الجرس وصل للعضو التاني');
  await tabs.gca.shot('gcall-waiting-390');
  await tabs.gcb.shot('gcall-ring-390');
  await tabs.gcb.evaluate("document.querySelector('.gc-ring .gc-join').click(); true");
  ok(await waitFor(tabs.gcb, peersUp(1), 20000), 'العضو التاني اتوصل بالأول (WebRTC connected)');
  ok(await waitFor(tabs.gca, peersUp(1), 20000), 'الأول شايف التاني متوصل');
  await tabs.gcc.evaluate("window.WaslaApp.withGCall(g => g.start(" + gid + ", 'مكالمة الشلة')); true");
  ok(await waitFor(tabs.gcc, peersUp(2), 20000), 'التالت اتوصل بالاتنين');
  ok(await waitFor(tabs.gca, peersUp(2), 20000), 'الأول متوصل باتنين');
  ok(await waitFor(tabs.gcb, peersUp(2), 20000), 'التاني متوصل باتنين');
  const audioIn = await waitFor(tabs.gca, "Array.from(window.__gcall.peers.values()).every(p => p.audio && p.audio.srcObject && p.audio.srcObject.getAudioTracks().length > 0)", 10000);
  ok(audioIn, 'صوت كل واحد واصل للأول');
  await tabs.gca.shot('gcall-three-gold-390');
  for (const th of ['light', 'dark', 'rose']) {
    await tabs.gca.evaluate("document.documentElement.dataset.theme = '" + th + "'; true");
    await sleep(150);
    await tabs.gca.shot('gcall-three-' + th + '-390');
  }
  // التباين: النص على زراير المكالمة لازم يتقري في كل الأوضاع
  const contrast = await tabs.gca.evaluate(`(() => {
    const st = document.createElement('style'); st.textContent = '*{transition:none!important}'; document.head.appendChild(st);
    const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const out = [];
    for (const th of ['gold', 'light', 'dark', 'ocean', 'emerald', 'rose']) {
      document.documentElement.dataset.theme = th;
      for (const s of ['.gc-end', '.gc-mute']) { const cs = getComputedStyle(document.querySelector(s)); out.push({ th, s, c: cs.color, b: cs.backgroundColor, r: ratio(cs.color, cs.backgroundColor) }); }
    }
    return out;
  })()`);
  const worst = contrast.reduce((a, b) => (a.r < b.r ? a : b));
  ok(worst.r >= 4.5, 'تباين زراير المكالمة ≥ 4.5 في كل الأوضاع: ' + JSON.stringify(worst));
  await tabs.gcb.evaluate("document.querySelector('.gc-mute').click(); true");
  ok(await waitFor(tabs.gca, "Array.from(window.__gcall.peers.values()).some(p => p.username === 'gcb' && p.muted)", 5000), 'قفل الميك بيظهر عند الباقيين');
  const overflow = await tabs.gca.evaluate("(() => { const v = document.querySelector('.gc-view'); return v.scrollWidth <= v.clientWidth + 1; })()");
  ok(overflow, 'مفيش سكرول بالعرض عند 390');
  await tabs.gcc.evaluate("document.querySelector('.gc-end').click(); true");
  ok(await waitFor(tabs.gca, peersUp(1), 8000), 'لما التالت خرج، الأول فضل متوصل بالتاني بس');
  ok(await waitFor(tabs.gcc, "!document.querySelector('.gc-view')", 4000), 'شاشة المكالمة اتقفلت عند اللي خرج');
  for (const n of names) ok(tabs[n].exceptions.length === 0, n + ': مفيش أخطاء في الصفحة ' + tabs[n].exceptions.slice(0, 2).join(' | '));

  for (const n of names) { try { tabs[n].close(); tabs[n].browser.close(); } catch (e) { /* ignore */ } }
  try { chrome.kill('SIGKILL'); } catch (e) { /* ignore */ }
  await stopServer();
  await sleep(500);
  try { rmSync(DATA_DIR, { recursive: true, force: true, maxRetries: 5 }); } catch (e) { /* الكروم لسه بيقفل */ }
  console.log(failures ? failures + ' FAILED' : 'gcall-ui: all checks passed');
  process.exit(failures ? 1 : 0);
}
main().catch(async (e) => { console.error(e); try { chrome && chrome.kill('SIGKILL'); } catch (_) {} await stopServer(); process.exit(1); });
