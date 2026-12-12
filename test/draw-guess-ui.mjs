// «ارسم وخمّن» في متصفح حقيقي: اللعب الفردي كامل (٤ جولات لحد النتيجة)، وغرفة أونلاين بلاعبين،
// ورسم بالماوس بيوصل للاعب التاني، وفحص العرض على ٣٢٠ و٣٩٠ و٧٦٨ بكسل من غير سكرول أفقي.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) {
  console.log('draw-guess-ui: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-dg-ui-'));
const PASS = 'test1234pass';
const PORT = 48500 + Math.floor(Math.random() * 400);
const BASE = 'http://127.0.0.1:' + PORT;
const SHOTS = process.env.DG_SHOT_DIR || '';
let server = null, chrome = null, chrome2 = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('draw-guess-ui: timed out'); process.exit(1); }, 300000);
timer.unref();

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code)); });
    setTimeout(() => reject(new Error('server did not start')), 15000).unref();
  });
}

function startChrome(second) {
  return new Promise((resolve, reject) => {
    const dir = second ? join(DATA_DIR, 'chrome2') : join(DATA_DIR, 'chrome');
    const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0',
      '--user-data-dir=' + dir, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    if (second) chrome2 = proc; else chrome = proc;
    let err = '';
    proc.stderr.on('data', d => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) resolve(m[1]);
    });
    setTimeout(() => reject(new Error('browser did not start')), 15000).unref();
  });
}

function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const exceptions = [];
  ws.on('message', m => {
    const d = JSON.parse(String(m));
    if (d.method === 'Runtime.exceptionThrown') exceptions.push((d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description) || 'page error');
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
    if (r.exceptionDetails) throw new Error('page script failed: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ''));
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

async function openPlayer(browserWs, cookie, label, width) {
  const devBase = browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '');
  const ver = await (await fetch(devBase + '/json/version')).json();
  const b = connect(ver.webSocketDebuggerUrl);
  await b.opened;
  const t = await b.send('Target.createTarget', { url: 'about:blank' });
  await sleep(300);
  const list = await (await fetch(devBase + '/json/list')).json();
  const target = list.find(x => x.id === t.targetId);
  assert.ok(target && target.webSocketDebuggerUrl, label + ' tab is up');
  const c = connect(target.webSocketDebuggerUrl);
  await c.opened;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], url: BASE + '/', path: '/' });
  await c.send('Emulation.setDeviceMetricsOverride', { width: width || 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await c.send('Page.navigate', { url: BASE + '/?tab=games' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 20000), label + ' app opens');
  assert.ok(await waitFor(c, "document.querySelectorAll('#gamesGrid .game-card').length >= 3", 10000), label + ' games screen has the cards');
  const hasCard = await c.evaluate("Array.from(document.querySelectorAll('#gamesGrid .game-card')).some(b => (b.querySelector('b').textContent || '').indexOf('ارسم') === 0)");
  ok(hasCard, label + ' sees the Draw & Guess card');
  await c.evaluate("(() => { const b = Array.from(document.querySelectorAll('#gamesGrid .game-card')).find(x => (x.querySelector('b').textContent || '').indexOf('ارسم') === 0); b.click(); })()");
  assert.ok(await waitFor(c, "!!window.WaslaDraw && !!document.querySelector('#dgMenu') && !document.querySelector('#dgMenu').classList.contains('hidden')", 15000), label + ' Draw & Guess menu opens');
  return c;
}

// رسم حقيقي بالماوس على الكانفس
async function scribble(c, strokes) {
  const box = await c.evaluate("(() => { const r = document.querySelector('#dgCanvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()");
  for (let s = 0; s < (strokes || 3); s++) {
    const y = box.y + box.h * (0.3 + s * 0.15);
    await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x + box.w * 0.25, y, button: 'left', clickCount: 1, buttons: 1 });
    for (let i = 1; i <= 6; i++) {
      await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + box.w * (0.25 + i * 0.08), y: y + (i % 2 ? 12 : -12), button: 'left', buttons: 1 });
    }
    await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x + box.w * 0.75, y, button: 'left', buttons: 0 });
    await sleep(60);
  }
}

const phase = c => c.evaluate("window.WaslaDraw.state().phase");
const st = c => c.evaluate("window.WaslaDraw.state()");

async function runSolo(A) {
  await A.evaluate("document.querySelector('#dgSolo').click()");
  let sawChoose = false, sawDrawerRound = false, sawGuesserRound = false, aiDrew = false;
  // خصم الفردي عشوائي؛ جولتان قد تنتظرا انتهاء ٦٠ ثانية لكل منهما قبل النتيجة.
  const end = Date.now() + 180000;
  let guard = 0;
  while (Date.now() < end && guard++ < 1000) {
    const s = await st(A).catch(() => null);
    if (!s) { await sleep(200); continue; }
    if (s.phase === 'choose' && s.isDrawer) {
      if (!sawChoose) {
        sawChoose = true;
        const words = await A.evaluate("Array.from(document.querySelectorAll('#dgWords button')).map(b => b.textContent)");
        ok(words.length === 3, 'the drawer is offered three words in solo');
      }
      await A.evaluate("document.querySelector('#dgWords button').click()");
      await sleep(400);
      const s2 = await st(A);
      ok(s2.phase === 'draw' && s2.isDrawer, 'after picking, the board opens with the tools');
      ok(await A.evaluate("!document.querySelector('#dgTools').classList.contains('hidden')"), 'the drawing tools are visible for the drawer');
      await scribble(A, 3);
      const s3 = await st(A);
      ok(s3.strokes >= 1, 'the player strokes landed on the canvas: ' + s3.strokes);
      sawDrawerRound = true;
      await sleep(600);
      continue;
    }
    if (s.phase === 'draw' && !s.isDrawer) {
      sawGuesserRound = true;
      await sleep(1500);
      const s4 = await st(A);
      if (s4.strokes > 0) aiDrew = true;
      ok(await A.evaluate("!document.querySelector('#dgGuessForm').classList.contains('hidden')"), 'the guess box is visible for the guesser');
      const word = await A.evaluate("document.querySelector('#dgMask').textContent");
      ok(word.length > 0, 'the AI word is shown to nobody, only the mask: "' + word + '"');
      const secret = s.word;
      ok(!!secret && secret.length > 0, 'solo state carries the AI word for the test: ' + secret);
      await A.evaluate(`(() => { const i = document.querySelector('#dgGuess'); i.value = ${JSON.stringify(secret)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#dgGuessForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); })()`);
      await sleep(900);
      const s5 = await st(A);
      ok(s5.scores.you > 0, 'the player scored for guessing the AI drawing: ' + s5.scores.you);
      continue;
    }
    if (s.phase === 'over') break;
    await sleep(250);
  }
  const final = await st(A);
  ok(final.phase === 'over', 'solo match reached the results screen');
  ok(final.rounds === 4 && final.round === 4, 'solo played four rounds: ' + final.round + '/' + final.rounds);
  ok(sawChoose && sawDrawerRound && sawGuesserRound && aiDrew, 'both sides drew: player drew, AI drew with real strokes');
  ok(final.scores.you > 0 && final.scores.ai > 0, 'both players have points: ' + JSON.stringify(final.scores));
  ok(await A.evaluate("!document.querySelector('#dgResult').classList.contains('hidden')"), 'the results card is up');
  const rows = await A.evaluate("Array.from(document.querySelectorAll('#dgResRows .dg-result-row')).length");
  ok(rows === 2, 'the results list both players');
  await A.shot('dg-solo-results');
  ok(A.exceptions.length === 0, 'no page exceptions in solo: ' + A.exceptions.slice(0, 2).join(' | '));
}

async function runOnline(A, B) {
  await A.evaluate("document.querySelector('#dgToMenu').click()");
  await waitFor(A, "window.WaslaDraw.state().phase === 'menu'", 6000);
  await A.evaluate("document.querySelector('#dgOnline').click()");
  await A.evaluate("document.querySelector('#dgCreate').click()");
  assert.ok(await waitFor(A, "!!window.WaslaDgNet && window.WaslaDgNet.state().code.length === 4", 12000), 'room created online');
  const code = await A.evaluate("window.WaslaDgNet.state().code");
  ok(/^[A-Z0-9]{4}$/.test(code), 'online room code: ' + code);
  ok(await waitFor(A, "!document.querySelector('#dgLobby').classList.contains('hidden')", 6000), 'the host sees the lobby');
  ok((await A.evaluate("document.querySelector('#dgCode').textContent")) === code, 'the code is shown in the lobby');

  await A.evaluate("(() => { window.__dgInvite = null; Object.defineProperty(navigator, 'share', { configurable: true, value: async p => { window.__dgInvite = p; } }); document.querySelector('#dgShare').click(); })()");
  assert.ok(await waitFor(A, '!!window.__dgInvite', 3000), 'the lobby share button invokes native sharing');
  const invite = await A.evaluate('window.__dgInvite.url');
  const inviteUrl = new URL(invite);
  ok(inviteUrl.searchParams.get('tab') === 'games' && inviteUrl.searchParams.get('draw') === code, 'the shared link contains the games route and room code');

  await B.evaluate("window.WaslaDraw.close()");
  await B.send('Page.navigate', { url: invite });
  assert.ok(await waitFor(B, "window.WaslaDgNet && window.WaslaDgNet.state().code === " + JSON.stringify(code), 20000), 'opening the shared link launches the game and joins automatically');
  ok(await waitFor(A, "document.querySelectorAll('#dgLobbyList .dg-lobby-row').length === 2", 8000), 'the host sees two players in the lobby');
  ok(await waitFor(B, "document.querySelectorAll('#dgLobbyList .dg-lobby-row').length === 2", 8000), 'the guest sees two players in the lobby');

  await A.evaluate("document.querySelector('#dgStart').click()");
  let drawer = null, guesser = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 20000 && !drawer) {
    if (await A.evaluate("!document.querySelector('#dgChoose').classList.contains('hidden')")) drawer = A;
    else if (await B.evaluate("!document.querySelector('#dgChoose').classList.contains('hidden')")) drawer = B;
    else await sleep(200);
  }
  ok(!!drawer, 'the match started and one player got the word choices');
  guesser = drawer === A ? B : A;

  const words = await drawer.evaluate("Array.from(document.querySelectorAll('#dgWords button')).map(b => b.textContent)");
  ok(words.length === 3, 'the online drawer got three words');
  await drawer.evaluate("document.querySelector('#dgWords button').click()");
  assert.ok(await waitFor(drawer, "window.WaslaDraw.state().phase === 'draw' && window.WaslaDraw.state().isDrawer", 8000), 'the drawer board opened online');
  assert.ok(await waitFor(guesser, "window.WaslaDraw.state().phase === 'draw' && !window.WaslaDraw.state().isDrawer", 8000), 'the guesser is on the guessing screen');
  const secret = await drawer.evaluate("document.querySelector('#dgMask').textContent");
  ok(secret.length > 0, 'the drawer sees its word: ' + secret);
  const guesserMask = await guesser.evaluate("document.querySelector('#dgMask').textContent");
  ok(guesserMask.indexOf(secret) < 0, 'the guesser sees only the mask: ' + guesserMask);

  await scribble(drawer, 2);
  assert.ok(await waitFor(guesser, "window.WaslaDraw.state().strokes >= 2", 8000), 'the guesser received the drawing over the socket');
  await drawer.shot('dg-online-drawer');
  await guesser.shot('dg-online-guesser');

  await guesser.evaluate(`(() => { const i = document.querySelector('#dgGuess'); i.value = 'غلط'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#dgGuessForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); })()`);
  assert.ok(await waitFor(drawer, "Array.from(document.querySelectorAll('#dgChat .dg-line')).some(n => n.textContent.indexOf('غلط') >= 0)", 6000), 'a wrong guess appears in the room chat');
  await sleep(800);
  await guesser.evaluate(`(() => { const i = document.querySelector('#dgGuess'); i.value = ${JSON.stringify(secret)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#dgGuessForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); })()`);
  assert.ok(await waitFor(guesser, "Array.from(document.querySelectorAll('#dgChat .dg-line')).some(n => n.className.indexOf('ok') >= 0)", 8000), 'the correct guess is confirmed in green');
  const s = await st(guesser);
  ok(s.scores[Object.keys(s.scores).find(k => k !== '')] !== undefined, 'scores are present after the guess');
  ok(await waitFor(guesser, "window.WaslaDraw.state().phase === 'reveal'", 8000), 'the round ended and the word is revealed');
  ok(guesser.exceptions.length === 0, 'no page exceptions in the online guest: ' + guesser.exceptions.slice(0, 2).join(' | '));
}

async function runLayout(A) {
  for (const w of [320, 390, 768]) {
    await A.send('Emulation.setDeviceMetricsOverride', { width: w, height: 800, deviceScaleFactor: 1, mobile: w < 700 });
    await sleep(400);
    const overflow = await A.evaluate("document.documentElement.scrollWidth - window.innerWidth");
    ok(overflow <= 1, 'no horizontal overflow at ' + w + 'px (' + overflow + ')');
    const canvasBox = await A.evaluate("(() => { const r = document.querySelector('#dgCanvas').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()");
    ok(canvasBox.w > 100 && canvasBox.h > 100, 'canvas has real size at ' + w + 'px: ' + canvasBox.w + 'x' + canvasBox.h);
  }
  await A.shot('dg-layout-768');
}

async function run() {
  await startServer();
  const cookieA = await signup('dga' + Math.random().toString(36).slice(2, 7));
  const cookieB = await signup('dgb' + Math.random().toString(36).slice(2, 7));
  const browserWs = await startChrome();
  const browserWs2 = await startChrome(true);
  const A = await openPlayer(browserWs, cookieA, 'player A');
  const B = await openPlayer(browserWs2, cookieB, 'player B');

  await runSolo(A);
  await runOnline(A, B);
  await runLayout(A);

  try { A.close(); B.close(); } catch (e) { /* ignore */ }
}

run().then(async () => {
  if (chrome) chrome.kill('SIGKILL');
  if (chrome2) chrome2.kill('SIGKILL');
  if (server) server.kill('SIGTERM');
  await sleep(300);
  console.log(failures ? 'FAILURES: ' + failures : 'draw-guess-ui: ok');
  process.exit(failures ? 1 : 0);
}).catch(async e => {
  console.error('draw-guess-ui: ' + (e && e.message));
  if (chrome) chrome.kill('SIGKILL');
  if (chrome2) chrome2.kill('SIGKILL');
  if (server) server.kill('SIGTERM');
  process.exit(1);
});
