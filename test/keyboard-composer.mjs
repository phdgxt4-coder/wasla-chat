// Chat composer on a phone with the keyboard open, when the browser has moved the visible part of the page
// (visual viewport offsetTop > 0) and the page itself has been scrolled. The composer, the send button and the
// message box must sit inside the part of the screen above the keyboard, and the app must cover exactly that part.
// The visual viewport is modelled in the page (Android Chrome keeps the layout at 390x844 and shrinks the visual
// viewport), because headless Chromium cannot pan its visual viewport on its own.
// Drives a real headless Chromium over DevTools, against a temporary server with its own database.
// Skips with a notice when no Chromium is installed.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || '/usr/bin/chromium';
if (!existsSync(CHROME)) {
  console.log('keyboard-composer: skipped (no Chromium at ' + CHROME + ')');
  process.exit(0);
}

const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-test-'));
const PASS = 'test1234pass';
const PORT = 48000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const W = 390, H = 844;
const KB = 355; // keyboard height
const PAN = 40; // the browser has moved the visible part down by 40px (visual viewport offsetTop)
const SCROLL = 80; // the page itself is scrolled by 80px
let server = null;
let chrome = null;
const timer = setTimeout(() => { console.error('keyboard-composer: timed out'); process.exit(1); }, 90000);
timer.unref();

// Installed before the page scripts run: a visual viewport that the test can move and resize.
const FAKE_VV = `(() => {
  const et = new EventTarget();
  const vv = { width: ${W}, height: ${H}, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1,
    addEventListener: (t, f, o) => et.addEventListener(t, f, o), removeEventListener: (t, f, o) => et.removeEventListener(t, f, o), dispatchEvent: e => et.dispatchEvent(e) };
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
  window.__setVV = (h, top) => { vv.height = h; vv.offsetTop = top; vv.pageTop = top + scrollY; et.dispatchEvent(new Event('resize')); et.dispatchEvent(new Event('scroll')); };
})()`;

// Runs in the page: where the app, the composer, the send button and the message box are, against the visible part.
function measure() {
  const q = s => document.querySelector(s);
  const r = el => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return { hidden: true };
    const b = el.getBoundingClientRect();
    return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right) };
  };
  const vv = window.visualViewport;
  const vvTop = Math.round(vv.offsetTop), vvBottom = Math.round(vv.offsetTop + vv.height);
  const inside = b => !!b && !b.hidden && b.t >= vvTop - 1 && b.b <= vvBottom + 1 && b.l >= 0 && b.r <= document.documentElement.clientWidth;
  const app = r(q('#app'));
  const composer = r(q('#chatCol .composer'));
  const send = r(q('#sendBtn'));
  const input = r(q('#msgInput'));
  return {
    vvTop, vvBottom, scrollY: Math.round(scrollY),
    kbOpen: document.documentElement.classList.contains('kb-open'),
    app, composer, send, input,
    appMatchesVisible: !!app && !app.hidden && Math.abs(app.t - vvTop) <= 1 && Math.abs(app.b - vvBottom) <= 1,
    composerInside: inside(composer),
    sendInside: inside(send),
    inputInside: inside(input),
  };
}

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const onData = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', onData);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code)); });
    setTimeout(() => reject(new Error('server did not start')), 15000);
  });
}

function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0',
      `--user-data-dir=${join(DATA_DIR, 'chrome')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    const onErr = d => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) resolve(m[1]);
    };
    chrome.stderr.on('data', onErr);
    setTimeout(() => reject(new Error('browser did not start')), 15000);
  });
}

// Minimal DevTools client over one WebSocket.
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
    if (r.exceptionDetails) throw new Error('page script failed');
    return r.result.value;
  };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  return { opened, send, evaluate, exceptions, sleep, close: () => ws.close() };
}

async function waitFor(c, expr, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await c.evaluate(expr).catch(() => false)) return true;
    await c.sleep(200);
  }
  return false;
}

async function run() {
  await startServer();
  const user = 'kbd' + Math.random().toString(36).slice(2, 8);
  const signup = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: user, email: String(user) + '@test.local', name: 'اختبار', password: PASS }),
  });
  assert.equal(signup.status, 201, 'test account is created');
  completeTestGreetings(DATA_DIR);
  const sid = (signup.headers.get('set-cookie') || '').match(/wasla_sid=([^;]+)/);
  assert.ok(sid, 'test account gets a session');

  const browserWs = await startChrome();
  const http = await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/list'));
  const targets = await http.json();
  const page = targets.find(t => t.type === 'page');
  const c = connect(page.webSocketDebuggerUrl);
  await c.opened;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_VV });
  await c.send('Network.setCookie', { name: 'wasla_sid', value: sid[1], url: BASE + '/', path: '/' });
  await c.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  await c.send('Page.navigate', { url: BASE + '/' });
  await waitFor(c, "document.readyState === 'complete'", 10000);
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 15000), 'the app opens');
  await c.sleep(600);

  await c.evaluate("document.querySelector('[data-tab=\"chat\"]') && document.querySelector('[data-tab=\"chat\"]').click()");
  await c.sleep(400);
  await c.evaluate("document.getElementById('chatCol').classList.add('open')");
  await c.evaluate(`(() => {
    const row = buildMsg({ id: 990001, key: 'kbd-voice', from: 'kbd_peer', kind: 'voice', dec: { a: { d: 12 } }, file: 'kbd-voice', cid: 'kbd-voice', ts: Date.now(), text: '', likes: 0, liked: false, mine: false });
    document.getElementById('msgs').append(row);
    const m = document.getElementById('msgs'); m.scrollTop = m.scrollHeight;
  })()`);
  // A tall block below the app, so the page itself can scroll (as it does when the browser scrolls the page to show a field).
  await c.evaluate("(() => { const s = document.createElement('div'); s.id = 'kbd-filler'; s.style.height = '1200px'; document.body.append(s); })()");
  await c.sleep(400);

  // Tap the message box, as a member does, so the app knows the keyboard is opening.
  assert.ok(await waitFor(c, "(() => { const i = document.getElementById('msgInput'); const b = i.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && i.contains(e); })()", 15000), 'the message box is reachable by a tap');
  const box = await c.evaluate("(() => { const b = document.getElementById('msgInput').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()");
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await c.sleep(150);
  assert.equal(await c.evaluate('document.documentElement.classList.contains("kb-open")'), true, 'tapping the box marks the keyboard as open');

  // The keyboard opens: the visible part is 40px down from the top of the layout, 449px tall, and the page is scrolled.
  await c.evaluate(`window.scrollTo(0, ${SCROLL}); window.__setVV(${H - KB - PAN}, ${PAN});`);
  await c.sleep(500);
  const open = await c.evaluate(`(${measure.toString()})()`);
  assert.equal(open.scrollY, SCROLL, 'the page is scrolled for this check');
  assert.equal(open.vvTop, PAN, 'the visible part starts where the browser moved it');
  assert.equal(open.appMatchesVisible, true, 'the app covers exactly the visible part above the keyboard');
  assert.equal(open.composerInside, true, 'composer stays fully above the keyboard');
  assert.equal(open.sendInside, true, 'send button stays fully above the keyboard');
  assert.equal(open.inputInside, true, 'message box stays fully above the keyboard');

  // Same check when the browser has not moved the visible part and the page is not scrolled.
  await c.evaluate(`window.scrollTo(0, 0); window.__setVV(${H - KB}, 0);`);
  await c.sleep(400);
  const plain = await c.evaluate(`(${measure.toString()})()`);
  assert.equal(plain.appMatchesVisible, true, 'the app covers the visible part when nothing is moved');
  assert.equal(plain.composerInside, true, 'composer stays above the keyboard when nothing is moved');
  assert.equal(plain.sendInside, true, 'send button stays above the keyboard when nothing is moved');
  assert.deepEqual(c.exceptions, [], 'no page errors');

  c.close();
}

let code = 0;
try {
  await run();
  console.log('keyboard-composer: ok');
} catch (e) {
  code = 1;
  console.error('keyboard-composer: FAILED', e.message);
} finally {
  if (chrome) chrome.kill('SIGKILL');
  if (server) { server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 300)); }
  rmSync(DATA_DIR, { recursive: true, force: true });
}
process.exit(code);
