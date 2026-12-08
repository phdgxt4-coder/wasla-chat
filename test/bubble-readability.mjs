// Chat bubbles at 390x844 and 1366x768: the time and the read tick stay on one line beside the text,
// and the text, the time and the ticks stay readable on the gold theme, also with a wallpaper behind the thread.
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
  console.log('bubble-readability: skipped (no Chromium at ' + CHROME + ')');
  process.exit(0);
}

const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-test-'));
const PASS = 'test1234pass';
const PORT = 47000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const VIEWPORTS = [
  { w: 390, h: 844, mobile: true },
  { w: 1366, h: 768, mobile: false },
];
const MIN_TEXT = 4.5; // WCAG AA for small text (text and time)
const MIN_TICK = 3;   // WCAG non-text contrast (ticks)
const LONG = 'ده كلام أطول شوية عشان نشوف الفقاعة لما الرسالة تكون سطرين أو تلاتة وفيها الوقت والصح في آخرها على الشمال والتمين';
let server = null;
let chrome = null;
const timer = setTimeout(() => { console.error('bubble-readability: timed out'); process.exit(1); }, 150000);
timer.unref();

// Runs in the page: builds one thread with the app's own row markup and reads the computed styles.
// mode "chat" uses the 1:1 rows (buildMsg); mode "group" uses the group row markup from groups.js
// inside a #grpMsgs thread (the member's case: time and tick wrapped there).
function buildAndMeasure(longText, withWallpaper, mode) {
  const base = Date.now() - 600000;
  const specs = [
    [1, false, 'هلا، عامل إيه؟', 'theirs-short'],
    [2, true, 'ok', 'mine-short'],
    [3, true, '😂', 'mine-emoji'],
    [4, false, '👍', 'theirs-emoji'],
    [5, true, 'تمام الحمد لله', 'mine-read'],
    [6, true, longText, 'mine-long'],
    [7, false, longText, 'theirs-long'],
  ];
  const groupRow = (i, mine, text, label) => {
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const p = document.createElement('p');
    p.className = 'txt';
    p.textContent = text;
    bubble.append(p);
    const col = document.createElement('div');
    col.className = 'mcol';
    if (!mine) {
      const who = document.createElement('div');
      who.className = 'who';
      const nm = document.createElement('b');
      nm.className = 'who-name';
      nm.textContent = 'بنت مجهولة';
      who.append(nm);
      col.append(who);
    }
    col.append(bubble);
    const meta = document.createElement('div');
    meta.className = 'meta';
    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = fmtTime(base + i * 60000);
    meta.append(time);
    if (mine) {
      const tick = document.createElement('span');
      tick.className = 'tick sent';
      tick.textContent = '✓';
      meta.append(tick);
    }
    bubble.append(meta);
    const row = document.createElement('div');
    row.className = 'row ' + (mine ? 'mine' : 'theirs');
    if (!mine) { const av = document.createElement('span'); av.className = 'msg-av'; av.textContent = 'ب'; row.append(av); }
    row.append(col);
    row.dataset.bc = label;
    return row;
  };
  const chatRow = (i, mine, text, label) => {
    const row = buildMsg({ id: 990100 + i, key: 'bc' + i, from: mine ? S.me : 'bc_peer', to: mine ? 'bc_peer' : S.me, kind: 'text', dec: { t: text }, text, file: null, cid: 'bc' + i, ts: base + i * 60000, likes: 0, liked: false, mine, enc: true });
    row.dataset.bc = label;
    return row;
  };
  const rows = specs.map(([i, mine, text, label]) => (mode === 'group' ? groupRow : chatRow)(i, mine, text, label));
  const readTick = rows[4].querySelector('.tick');
  if (readTick) { readTick.className = 'tick read'; readTick.textContent = '✓✓'; }
  let host;
  if (mode === 'group') {
    host = document.getElementById('bubbleGroupHost');
    if (!host) { host = document.createElement('div'); host.id = 'bubbleGroupHost'; host.style.cssText = 'position:relative'; document.body.append(host); }
    const thread = document.createElement('div');
    thread.id = 'grpMsgs';
    thread.className = 'msgs';
    thread.replaceChildren(...rows);
    host.replaceChildren(thread);
  } else {
    document.getElementById('msgs').replaceChildren(...rows);
    document.getElementById('chatCol').classList.add('open');
  }
  if (withWallpaper) paintWallpaper({ grad: 'linear-gradient(160deg,#ffffff,#fff3c4)', dim: 0 });
  else paintWallpaper(null);
  const cs = getComputedStyle;
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
    const out = rows.map(row => {
      const b = row.querySelector('.bubble');
      const meta = b.querySelector('.meta');
      const time = meta.querySelector('.time');
      const tick = meta.querySelector('.tick');
      const txt = b.querySelector('.txt');
      return {
        label: row.dataset.bc,
        bg: cs(b).backgroundColor,
        text: txt ? cs(txt).color : null,
        time: cs(time).color,
        tick: tick ? cs(tick).color : null,
        timeRects: time.getClientRects().length,
        tickRects: tick ? tick.getClientRects().length : 1,
        timeTop: Math.round(time.getBoundingClientRect().top),
        tickTop: tick ? Math.round(tick.getBoundingClientRect().top) : null,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    resolve(out);
  })));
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
  const evaluate = async (expr, awaitPromise = false) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise, returnByValue: true });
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

// Colour helpers (WCAG relative luminance).
function parseColor(s) {
  const m = String(s).match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(',').map(x => parseFloat(x));
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}
function composite(fg, bg) {
  const a = fg.a;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
}
function luminance(c) {
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}
function contrast(fgStr, bgStr) {
  const bg = parseColor(bgStr);
  const fg = parseColor(fgStr);
  assert.ok(bg && fg, 'colours are readable: ' + fgStr + ' on ' + bgStr);
  assert.ok(bg.a >= 0.99, 'bubble background is solid (alpha ' + bg.a + ')');
  const f = composite(fg, bg);
  const x = luminance(f), y = luminance(bg);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

async function checkViewport(c, vp, withWallpaper, mode) {
  await c.send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: vp.mobile ? 2 : 1, mobile: vp.mobile });
  await c.sleep(300);
  const rows = await c.evaluate(`(${buildAndMeasure.toString()})(${JSON.stringify(LONG)}, ${withWallpaper}, ${JSON.stringify(mode)})`, true);
  const tag = `${mode} ${vp.w}x${vp.h}${withWallpaper ? ' with wallpaper' : ''}`;
  assert.equal(rows.length, 7, tag + ': all seven bubbles are drawn');
  for (const r of rows) {
    const where = `${tag} ${r.label}`;
    assert.equal(r.timeRects, 1, where + ': the time is on one line');
    assert.equal(r.tickRects, 1, where + ': the tick is on one line');
    if (r.tickTop !== null) assert.ok(Math.abs(r.tickTop - r.timeTop) < 4, where + ': the tick sits on the same line as the time');
    assert.equal(r.overflowX, 0, where + ': no sideways scrolling');
    const cText = contrast(r.text, r.bg);
    assert.ok(cText >= MIN_TEXT, `${where}: text contrast ${cText.toFixed(2)} is at least ${MIN_TEXT} (text ${r.text} on ${r.bg})`);
    const cTime = contrast(r.time, r.bg);
    assert.ok(cTime >= MIN_TEXT, `${where}: time contrast ${cTime.toFixed(2)} is at least ${MIN_TEXT} (time ${r.time} on ${r.bg})`);
    if (r.label.startsWith('mine') && r.tick) {
      const cTick = contrast(r.tick, r.bg);
      assert.ok(cTick >= MIN_TICK, `${where}: tick contrast ${cTick.toFixed(2)} is at least ${MIN_TICK}`);
    }
  }
  return rows;
}

async function run() {
  await new Promise((resolve, reject) => {
    startServer().then(resolve, reject);
  });
  // Test account on the temporary database, no real data.
  const user = 'bub' + Math.random().toString(36).slice(2, 8);
  const signup = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: user, name: 'اختبار', password: PASS }),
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
  await c.send('Page.navigate', { url: BASE + '/' });
  await waitFor(c, "document.readyState === 'complete'", 10000);
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 30000), 'the app opens');
  await c.sleep(600);
  await c.evaluate("document.querySelector('[data-tab=\"chat\"]') && document.querySelector('[data-tab=\"chat\"]').click()");
  await c.sleep(300);

  for (const mode of ['chat', 'group']) {
    for (const vp of VIEWPORTS) {
      await checkViewport(c, vp, false, mode);
      await checkViewport(c, vp, true, mode);
    }
  }
  assert.deepEqual(c.exceptions, [], 'no page errors');
  c.close();
}

let code = 0;
try {
  await run();
  console.log('bubble-readability: ok');
} catch (e) {
  code = 1;
  console.error('bubble-readability: FAILED', e.message);
} finally {
  if (chrome) chrome.kill('SIGKILL');
  if (server) { server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 300)); }
  rmSync(DATA_DIR, { recursive: true, force: true });
}
process.exit(code);
