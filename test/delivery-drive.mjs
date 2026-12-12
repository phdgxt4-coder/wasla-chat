// «محاكي التوصيل» في كروم حقيقي على مقاس موبايل: البورتريه، التعليم المصوّر، بدء الشيفت،
// الجويستيك والدواسات، الإشارة، الاستلام على الرجل، النتيجة، وعدد الإطارات.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) { console.log('delivery-ui: skipped (no Chromium)'); process.exit(0); }
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-dlv-drv-'));
const PASS = 'test1234pass';
const PORT = 48100 + Math.floor(Math.random() * 150);
const BASE = 'http://127.0.0.1:' + PORT;
const SHOTS = process.env.DLV_SHOT_DIR || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let server = null, chrome = null, failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('delivery-ui: timed out'); process.exit(1); }, 300000);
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

function startChrome() {
  return new Promise((resolve, reject) => {
    const dir = join(DATA_DIR, 'chrome');
    const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0',
      '--user-data-dir=' + dir, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    chrome = proc;
    let err = '';
    proc.stderr.on('data', d => { err += d; const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) resolve(m[1]); });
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
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); if (d.error) rej(new Error(d.error.message)); else res(d.result); }
  });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method, params })); return new Promise((res, rej) => pending.set(i, { res, rej })); };
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('page script failed: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ''));
    return r.result.value;
  };
  const shot = async name => { if (!SHOTS) return null; const r = await send('Page.captureScreenshot', { format: 'png' }); const p = join(SHOTS, name + '.png'); writeFileSync(p, Buffer.from(r.data, 'base64')); return p; };
  return { opened, send, evaluate, exceptions, shot, close: () => ws.close() };
}

async function waitFor(c, expr, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) { if (await c.evaluate(expr).catch(() => false)) return true; await sleep(150); }
  return false;
}

async function main() {
  await startServer();
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'dlvdrv', email: 'dlvdrv@test.local', name: 'dlvdrv', password: PASS }) });
  assert.equal(r.status, 201, 'account created');
  completeTestGreetings(DATA_DIR);
  const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  const browserWs = await startChrome();
  const devBase = browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '');
  const ver = await (await fetch(devBase + '/json/version')).json();
  const b = connect(ver.webSocketDebuggerUrl);
  await b.opened;
  const t = await b.send('Target.createTarget', { url: 'about:blank' });
  await sleep(300);
  const list = await (await fetch(devBase + '/json/list')).json();
  const target = list.find(x => x.id === t.targetId);
  const c = connect(target.webSocketDebuggerUrl);
  await c.opened;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], url: BASE + '/', path: '/' });
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Page.navigate', { url: BASE + '/?tab=games' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 20000), 'app opens');
  assert.ok(await waitFor(c, "document.querySelectorAll('#gamesGrid .game-card').length >= 3", 10000), 'games grid');
  await c.evaluate("(() => { const b = Array.from(document.querySelectorAll('#gamesGrid .game-card')).find(x => (x.querySelector('b').textContent || '').indexOf('محاكي التوصيل') === 0); if (b) b.click(); })()");
  assert.ok(await waitFor(c, "!!window.WaslaDelivery", 15000), 'delivery mounts');
  await c.evaluate("(() => { const ov = document.querySelector('#dvRoot .dv-ov .dv-big'); if (ov) ov.click(); })()");
  await sleep(200);
  await c.evaluate("Array.from(document.querySelectorAll('#dvRoot .dv-big')).find(b => b.textContent.indexOf('ابدأ') >= 0).click()");
  assert.ok(await waitFor(c, "!!document.querySelector('#dvRoot.dv-play')", 10000), 'shift starts');
  await sleep(700);

  const key = async (type, code) => c.send('Input.dispatchKeyEvent', { type: type, code: code, key: code });
  const snap = (v) => Math.round(v / 250) * 250;
  const st0 = JSON.parse(await c.evaluate('JSON.stringify(window.WaslaDelivery.state())'));
  let wp = [
    { x: snap(st0.car.x), y: snap(st0.car.y) },
    { x: snap(st0.target.x), y: snap(st0.car.y) },
    { x: snap(st0.target.x), y: snap(st0.target.y) },
    { x: st0.target.x, y: st0.target.y },
  ];
  let idx = 0, phase = st0.phase, reachedWalk = false, ticks = 0;
  for (; ticks < 520 && !reachedWalk; ticks++) {
    const g = JSON.parse(await c.evaluate('JSON.stringify(window.WaslaDelivery.state())'));
    if (!g || !g.car) break;
    if (g.phase === 'walk') { reachedWalk = true; break; }
    const w = wp[Math.min(idx, wp.length - 1)];
    if (Math.hypot(w.x - g.car.x, w.y - g.car.y) < 34 && idx < wp.length - 1) { idx++; continue; }
    const ang = Math.atan2(w.y - g.car.y, w.x - g.car.x);
    const d = ((ang - g.car.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const near = Math.hypot(w.x - g.car.x, w.y - g.car.y) < 70;
    if (!near || Math.abs(d) < 0.7) await key('keyDown', 'ArrowUp'); else await key('keyUp', 'ArrowUp');
    if (d > 0.08) await key('keyDown', 'ArrowRight'); else await key('keyUp', 'ArrowRight');
    if (d < -0.08) await key('keyDown', 'ArrowLeft'); else await key('keyUp', 'ArrowLeft');
    await sleep(60);
  }
  for (const k of ['ArrowUp', 'ArrowLeft', 'ArrowRight']) await key('keyUp', k);
  ok(reachedWalk, 'a road-following driver reaches the customer and the walk phase starts (' + ticks + ' ticks)');
  const st = JSON.parse(await c.evaluate('JSON.stringify(window.WaslaDelivery.state())'));
  ok(st && st.phase === 'walk', 'phase is walk: ' + (st && st.phase));
  ok(c.exceptions.length === 0, 'no page exceptions');
}

try { await main(); } catch (e) { failures++; console.error('delivery-drive: ' + (e && e.message)); }
finally {
  try { if (chrome) chrome.kill(); } catch (e) {}
  try { if (server) server.kill(); } catch (e) {}
  console.log(failures ? 'delivery-drive: ' + failures + ' failed' : 'delivery-drive: all passed');
  process.exit(failures ? 1 : 0);
}
