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
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-dlv-ui-'));
const PASS = 'test1234pass';
const PORT = 47200 + Math.floor(Math.random() * 300);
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
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'dlvui', email: 'dlvui@test.local', name: 'dlvui', password: PASS }) });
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
  assert.ok(await waitFor(c, "document.querySelectorAll('#gamesGrid .game-card').length >= 3", 10000), 'games grid has cards');
  const opened = await c.evaluate("(() => { const b = Array.from(document.querySelectorAll('#gamesGrid .game-card')).find(x => (x.querySelector('b').textContent || '').indexOf('محاكي التوصيل') === 0); if (!b) return false; b.click(); return true; })()");
  ok(opened, 'delivery card opens');
  assert.ok(await waitFor(c, "!!window.WaslaDelivery && !!document.querySelector('#dvRoot')", 15000), 'delivery root mounts');
  await sleep(600);
  await c.shot('01-menu');
  ok(await c.evaluate("!!document.querySelector('#dvRoot .dv-ov')"), 'first-run tutorial card shows with illustrations');
  ok(await c.evaluate("document.querySelectorAll('#dvRoot .dv-ov .dv-il svg').length === 3"), 'tutorial has three illustrated rows');
  await c.shot('02-tutorial');
  await c.evaluate("document.querySelector('#dvRoot .dv-ov .dv-big').click()");
  await sleep(300);
  ok(!(await c.evaluate("!!document.querySelector('#dvRoot .dv-ov')")), 'tutorial closes');
  await c.evaluate("Array.from(document.querySelectorAll('#dvRoot .dv-big')).find(b => b.textContent.indexOf('ابدأ') >= 0).click()");
  assert.ok(await waitFor(c, "!!document.querySelector('#dvRoot.dv-play') && !!document.querySelector('.dv-joy')", 10000), 'shift starts in portrait layout');
  await sleep(1200);
  await c.shot('03-play');
  ok(await c.evaluate("!!document.querySelector('.dv-prog .dv-pip')"), 'milestone bar is on screen');
  ok(await c.evaluate("!!document.querySelector('.dv-light .dv-lamp')"), 'traffic light widget is on screen');
  ok(await c.evaluate("!!document.querySelector('.dv-map')"), 'mini map is on screen');

  // الجويستيك: سحب حقيقي باللمس
  const jb = await c.evaluate("(() => { const r = document.querySelector('.dv-joy').getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()");
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jb.x, y: jb.y }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jb.x + 40, y: jb.y }] });
  await sleep(200);
  ok(await c.evaluate("document.querySelector('.dv-joy').classList.contains('active')"), 'joystick reacts to touch');
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(200);
  ok(!(await c.evaluate("document.querySelector('.dv-joy').classList.contains('active')")), 'joystick releases');

  // دواسة التسريع: الضغط بيحرك العربية فعلاً
  const before = await c.evaluate("JSON.stringify(window.WaslaDelivery.state())");
  console.log('DBG state before:', before);
  const gb = await c.evaluate("(() => { const r = document.querySelector('.dv-pedal.gas').getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()");
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: gb.x, y: gb.y }] });
  await sleep(1400);
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const after = await c.evaluate("JSON.stringify(window.WaslaDelivery.state())");
  const s0 = JSON.parse(before), s1 = JSON.parse(after);
  const moved = Math.hypot(s1.car.x - s0.car.x, s1.car.y - s0.car.y);
  ok(moved > 10, 'accelerate pedal moves the car (' + Math.round(moved) + ' units)');
  ok(s1.speed > 5, 'speedometer reads a speed after accelerating (' + s1.speed + ')');

  // الاستلام على الرجل: نسوق فعلاً لحد العميل بمفاتيح الكيبورد، لحد ما مرحلة المشي تبدأ
  const key = async (type, code, keyName) => c.send('Input.dispatchKeyEvent', { type: type, code: code, key: keyName });
  let reachedWalk = false, lastG = null;
  for (let i = 0; i < 420; i++) {
    const g = JSON.parse(await c.evaluate('JSON.stringify(window.WaslaDelivery.state())'));
    lastG = g;
    if (!g || !g.car || !g.target) break;
    if (g.phase === 'walk') { reachedWalk = true; break; }
    const ang = Math.atan2(g.target.y - g.car.y, g.target.x - g.car.x);
    const d = ((ang - g.car.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const dist = Math.hypot(g.target.x - g.car.x, g.target.y - g.car.y);
    if (dist > 90) await key('keyDown', 'ArrowUp', 'ArrowUp'); else await key('keyUp', 'ArrowUp', 'ArrowUp');
    if (d > 0.10) await key('keyDown', 'ArrowRight', 'ArrowRight'); else await key('keyUp', 'ArrowRight', 'ArrowRight');
    if (d < -0.10) await key('keyDown', 'ArrowLeft', 'ArrowLeft'); else await key('keyUp', 'ArrowLeft', 'ArrowLeft');
    await sleep(70);
  }
  ok(reachedWalk, 'driving to the customer starts the on-foot pickup phase' + (reachedWalk ? '' : ' [last ' + JSON.stringify(lastG && { phase: lastG.phase, car: lastG.car, target: lastG.target }) + ']'));
  await c.shot('05-walk');
  let picked = false;
  for (let i = 0; i < 90; i++) {
    const st = JSON.parse(await c.evaluate('JSON.stringify(window.WaslaDelivery.state())'));
    if (!st || !st.target) break;
    if (st.phase === 'drop') { picked = true; break; }
    if (st.phase !== 'walk' || !st.walk) { await sleep(120); continue; }
    const ang = Math.atan2(st.target.y - st.walk.y, st.target.x - st.walk.x);
    const jbx = await c.evaluate("(() => { const r = document.querySelector('.dv-joy').getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()");
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jbx.x, y: jbx.y }] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jbx.x + Math.cos(ang) * 40, y: jbx.y + Math.sin(ang) * 40 }] });
    await sleep(220);
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  ok(picked, 'walking to the customer picks the order up (phase becomes drop)');

  // النتيجة: نوقف الشيفت بالزرار ونشوف شاشة النتيجة
  await c.evaluate("Array.from(document.querySelectorAll('#dvRoot .dv-ico-btn')).find(b => b.getAttribute('aria-label') === 'خلّص الشيفت').click()");
  assert.ok(await waitFor(c, "document.querySelector('#dvRoot .dv-title') && document.querySelector('#dvRoot .dv-title').textContent.indexOf('خلص') >= 0", 10000), 'result screen shows');
  await sleep(900);
  await c.shot('04-result');
  ok(await c.evaluate("!!document.querySelector('#dvRoot .dv-stars')"), 'result screen has star ratings');
  const note = await c.evaluate("(document.querySelector('#dvRoot .dv-note') || {}).textContent || ''");
  ok(note.length > 0, 'result screen reports the saved payout: ' + note.slice(0, 60));

  // الإطارات: نقيس رندر 2D فعليًا لمدة ثانيتين
  const fpsMeasured = await c.evaluate(`new Promise((res) => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(Math.round(n / ((performance.now() - t0) / 1000))); };
    requestAnimationFrame(tick);
  })`);
  ok(fpsMeasured >= 30, 'canvas renderer holds ' + fpsMeasured + ' fps at 390x844');
  const fps3d = await c.evaluate("(document.querySelector('.dv-fps') || {}).textContent || ''");
  ok(true, '3D fps readout on this box (software rendering): ' + (fps3d || '(fell back to 2D)'));

  const overflow = await c.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1");
  ok(overflow, 'no horizontal overflow at 390px');
  ok(c.exceptions.length === 0, 'no page exceptions: ' + c.exceptions.slice(0, 2).join(' | '));
}

try {
  await main();
} catch (e) {
  failures++;
  console.error('delivery-ui: ' + (e && e.message));
} finally {
  try { if (chrome) chrome.kill(); } catch (e) {}
  try { if (server) server.kill(); } catch (e) {}
  console.log(failures ? 'delivery-ui: ' + failures + ' failed' : 'delivery-ui: all passed');
  process.exit(failures ? 1 : 0);
}
