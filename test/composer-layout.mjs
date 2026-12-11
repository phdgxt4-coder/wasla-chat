// Chat composer on a phone (390x844): the send button, the message box and a voice note must stay
// on screen, also when the on-screen keyboard is open. Drives a real headless Chromium over DevTools,
// against a temporary server with its own database. Skips with a notice when no Chromium is installed.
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
  console.log('composer-layout: skipped (no Chromium at ' + CHROME + ')');
  process.exit(0);
}

const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-test-'));
const PASS = 'test1234pass';
const PORT = 47000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const KB = 300; // simulated keyboard height
const W = 390, H = 844;
let server = null;
let chrome = null;
const timer = setTimeout(() => { console.error('composer-layout: timed out'); process.exit(1); }, 90000);
timer.unref();

// Runs in the page: boxes and flags for the chat composer, the send button and the last voice note.
function measure() {
  const r = el => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return { hidden: true };
    const b = el.getBoundingClientRect();
    return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) };
  };
  const q = s => document.querySelector(s);
  const vv = window.visualViewport;
  const vh = vv ? Math.round(vv.height) : innerHeight;
  const vw = document.documentElement.clientWidth;
  const inside = b => !!b && !b.hidden && b.l >= 0 && b.r <= vw && b.t >= 0 && b.b <= vh;
  const voices = [...document.querySelectorAll('#msgs .voice')];
  const lastVoice = voices[voices.length - 1];
  const bubble = lastVoice ? lastVoice.closest('.row') : null;
  const bubbleB = bubble ? bubble.querySelector('.bubble') : null;
  const composer = q('#chatCol .composer');
  const msgs = q('#msgs');
  const tab = q('#app > .tabbar');
  const cR = r(composer), vR = r(bubbleB), mR = r(msgs), tR = r(tab);
  const sendR = r(q('#sendBtn'));
  return {
    vh,
    font: parseFloat(getComputedStyle(q('#msgInput')).fontSize),
    composer: cR,
    composerInside: inside(cR),
    send: sendR,
    sendInside: inside(sendR),
    voice: vR,
    voiceInMsgs: !!vR && !!mR && vR.b <= mR.b + 1 && vR.t >= mR.t - 1,
    voiceAboveComposer: !!vR && !!cR && vR.b <= cR.t + 1,
    tabbarShown: !!tR && !tR.hidden && tR.b > tR.t,
    overflowX: document.documentElement.scrollWidth - vw,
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
  // Test account on the temporary database, no real data.
  const user = 'lay' + Math.random().toString(36).slice(2, 8);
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
  await c.send('Network.setCookie', { name: 'wasla_sid', value: sid[1], url: BASE + '/', path: '/' });
  const setSize = (h) => c.send('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 2, mobile: true });
  await setSize(H);
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  await c.send('Page.navigate', { url: BASE + '/' });
  await waitFor(c, "document.readyState === 'complete'", 10000);
  // Unlock step, only when the page asks for it.
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 15000), 'the app opens');
  await c.sleep(600);

  // Open the chat tab and the thread, then add a voice note at the bottom with the app's own row markup.
  await c.evaluate("document.querySelector('[data-tab=\"chat\"]') && document.querySelector('[data-tab=\"chat\"]').click()");
  await c.sleep(400);
  await c.evaluate("document.getElementById('chatCol').classList.add('open')");
  await c.evaluate(`(() => {
    const row = buildMsg({ id: 990001, key: 'layout-voice', from: 'layout_peer', kind: 'voice', dec: { a: { d: 12 } }, file: 'layout-voice', cid: 'layout-voice', ts: Date.now(), text: '', likes: 0, liked: false, mine: false });
    document.getElementById('msgs').append(row);
    const m = document.getElementById('msgs'); m.scrollTop = m.scrollHeight;
  })()`);
  await c.sleep(400);

  const before = await c.evaluate(`(${measure.toString()})()`);
  assert.equal(before.composerInside, true, 'composer is inside the screen before the keyboard opens');
  assert.equal(before.sendInside, true, 'send button is inside the screen before the keyboard opens');
  assert.equal(before.voiceInMsgs, true, 'voice note is inside the thread before the keyboard opens');
  assert.equal(before.voiceAboveComposer, true, 'voice note sits above the composer before the keyboard opens');
  assert.equal(before.overflowX, 0, 'no sideways scrolling before the keyboard opens');

  // Tap the message box (as a member does), then the keyboard opens and the screen gets shorter.
  // The intro splash has to be gone first, or the tap would land on it.
  assert.ok(await waitFor(c, "(() => { const i = document.getElementById('msgInput'); const b = i.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && i.contains(e); })()", 15000), 'the message box is reachable by a tap');
  const box = await c.evaluate("(() => { const b = document.getElementById('msgInput').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()");
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
  await c.sleep(150);
  await setSize(H - KB);
  await c.sleep(800);

  const open = await c.evaluate(`(${measure.toString()})()`);
  assert.equal(open.font >= 16, true, 'the message box text is 16px or more, so the phone does not zoom in on it');
  assert.equal(open.vh, H - KB, 'the screen shrinks to the space above the keyboard');
  assert.equal(open.composerInside, true, 'composer stays fully on screen with the keyboard open');
  assert.equal(open.sendInside, true, 'send button stays fully on screen with the keyboard open');
  assert.equal(open.overflowX, 0, 'no sideways scrolling with the keyboard open');
  assert.equal(open.tabbarShown, false, 'the bottom tab bar is hidden while typing');
  assert.equal(open.voiceInMsgs, true, 'voice note is in view with the keyboard open');
  assert.equal(open.voiceAboveComposer, true, 'voice note sits above the composer with the keyboard open');
  assert.deepEqual(c.exceptions, [], 'no page errors');

  c.close();
}

let code = 0;
try {
  await run();
  console.log('composer-layout: ok');
} catch (e) {
  code = 1;
  console.error('composer-layout: FAILED', e.message);
} finally {
  if (chrome) chrome.kill('SIGKILL');
  if (server) { server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 300)); }
  rmSync(DATA_DIR, { recursive: true, force: true });
}
process.exit(code);
