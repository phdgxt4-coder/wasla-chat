// سباق اتنين أونلاين: لاعب يعمل غرفة بكود من الشاشة، والتاني يدخل بالكود، والاتنين يشوفوا عربيتين،
// وعربية الخصم بتتحرك على شاشة التاني من غير ما يلمس حاجة. بيشتغل على كروميوم حقيقي وسيرفر مؤقت.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) {
  console.log('race-online: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-race-online-'));
const PASS = 'test1234pass';
const PORT = 48000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.RC_SHOT_DIR || '';
let server = null, chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('race-online: timed out'); process.exit(1); }, 170000);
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
    setTimeout(() => reject(new Error('server did not start')), 15000).unref();
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    const child = server; server = null;
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } }, 3000).unref();
  });
}
function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0',
      `--user-data-dir=${join(DATA_DIR, 'chrome')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    chrome.stderr.on('data', d => {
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
// تاب جديد بلاعب مسجّل، بيدخل على شاشة الألعاب ويفتح السباق
async function openPlayer(browserWs, cookie, label) {
  const ver = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/version'))).json();
  const b = connect(ver.webSocketDebuggerUrl);
  await b.opened;
  const t = await b.send('Target.createTarget', { url: 'about:blank' });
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
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  // تابين في نفس المتصفح: من غير كده التاب اللي مش قدام بيبقى hidden واللعبة بتوقف الرسم
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await c.send('Page.navigate', { url: BASE + '/?tab=games' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 20000), label + ' app opens');
  assert.ok(await waitFor(c, "document.querySelectorAll('#gamesGrid .game-card').length >= 2", 10000), label + ' games screen');
  await c.evaluate(`(() => { const b = Array.from(document.querySelectorAll('#gamesGrid .game-card')).find(x => x.querySelector('b').textContent === 'RC 1/2'); b.click(); })()`);
  assert.ok(await waitFor(c, "!!window.WaslaRace && !!document.querySelector('#rcMenu:not(.hidden)')", 10000), label + ' race menu opens');
  c.browser = b;
  return c;
}

async function run() {
  await startServer();
  const cookieA = await signup('racea' + Math.random().toString(36).slice(2, 7));
  const cookieB = await signup('raceb' + Math.random().toString(36).slice(2, 7));
  const browserWs = await startChrome();
  const A = await openPlayer(browserWs, cookieA, 'player A');
  const B = await openPlayer(browserWs, cookieB, 'player B');

  // ١) أ بيعمل غرفة، والكود بيظهر على الشاشة
  await A.evaluate("document.querySelector('#rcOnline').click()");
  assert.ok(await waitFor(A, "!document.querySelector('#rcNet').classList.contains('hidden')", 5000), 'لوحة الغرفة بتفتح');
  await A.evaluate("document.querySelector('#rcCreate').click()");
  assert.ok(await waitFor(A, "!!window.WaslaRace.state().net && window.WaslaRace.state().net.room.length === 4", 10000), 'الغرفة اتعملت');
  const code = await A.evaluate("window.WaslaRace.state().net.room");
  ok(/^[A-Z0-9]{4}$/.test(code), 'الكود ٤ حروف: ' + code);
  const noteText = await A.evaluate("document.querySelector('#rcNetNote').textContent");
  ok(noteText.includes(code), 'الكود مكتوب على الشاشة لصاحبه');

  // ٢) ب يدخل بالكود
  await B.evaluate("document.querySelector('#rcOnline').click()");
  await B.evaluate(`(() => { const i = document.querySelector('#rcCodeIn'); i.value = ${JSON.stringify(code)}; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#rcJoin').click(); })()`);
  assert.ok(await waitFor(B, "!!window.WaslaRace.state().net && window.WaslaRace.state().net.room.length === 4", 10000), 'ب دخل الغرفة');
  assert.ok(await waitFor(A, "window.WaslaRace.state().cars === 2", 10000), 'أ شاف عربية الخصم');
  assert.ok(await waitFor(B, "window.WaslaRace.state().cars === 2", 10000), 'ب شاف عربية الخصم');
  assert.ok(await waitFor(A, "window.WaslaRace.state().running === true", 12000), 'السباق بدأ عند أ');
  assert.ok(await waitFor(B, "window.WaslaRace.state().running === true", 12000), 'السباق بدأ عند ب');
  ok(await B.evaluate("window.WaslaRace.state().online.peer !== null"), 'حالة عربية الخصم موجودة عند ب');

  // ٣) أ بيسوق: عربية الخصم لازم تتحرك على شاشة ب
  const peerBefore = JSON.parse(await B.evaluate("JSON.stringify(window.WaslaRace.state().online.peer)"));
  await A.evaluate("window.WaslaRace.drive({ gas: 1, brake: 0, steer: 0 })");
  await sleep(3000);
  const aState = JSON.parse(await A.evaluate("JSON.stringify(window.WaslaRace.state())"));
  const peerAfter = JSON.parse(await B.evaluate("JSON.stringify(window.WaslaRace.state().online.peer)"));
  ok(aState.kmh > 30, 'أ بيسوق فعلًا: ' + aState.kmh + ' كم/س');
  const moved = Math.hypot(peerAfter.x - peerBefore.x, peerAfter.z - peerBefore.z);
  ok(moved > 5, 'عربية أ اتحركت على شاشة ب: ' + moved.toFixed(1) + ' م');
  ok(peerAfter.prog > peerBefore.prog + 3, 'تقدّم أ ظاهر عند ب: ' + Math.round(peerBefore.prog) + ' → ' + Math.round(peerAfter.prog));
  await B.shot('rc12-05-online-b');
  await A.shot('rc12-06-online-a');

  // ٤) أ بيسيب اللعبة: ب يعرف إن الخصم خرج
  await A.evaluate("document.querySelector('#rcBack').click()");
  assert.ok(await waitFor(B, "window.WaslaRace.state().online && window.WaslaRace.state().online.peerLeft === true", 8000), 'ب اتبلّغ إن الخصم خرج');
  ok(await B.evaluate("document.querySelector('#rcNetNote').textContent.length > 0"), 'وفي رسالة على الشاشة');

  const errs = [...A.exceptions, ...B.exceptions].filter(e => !/favicon|ResizeObserver/i.test(e));
  ok(errs.length === 0, 'مفيش أخطاء جافاسكريبت: ' + JSON.stringify(errs.slice(0, 2)));

  A.close(); B.close();
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) { /* gone */ } }
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  console.log(failures ? `FAILURES: ${failures}` : 'race-online: ok');
  process.exit(failures ? 1 : 0);
}

run().catch(async e => {
  console.error('race-online error:', e && e.message);
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) { /* gone */ } }
  process.exit(1);
});
