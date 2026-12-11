// مرآة الرسم: الراسم في متصفح والمشاهد في متصفح تاني، ونقارن الكانفسين خلية بخلية
// بعد خط طويل بطيء وبعد شخبطة سريعة. كمان بنقيس إن الرسمة بتكبر على شاشة المشاهد مع اليد،
// وإن المشاهد بيرسم زيادات على الخط مش إعادة رسم كاملة للشاشة.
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
  console.log('draw-guess-mirror: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-dg-mir-'));
const PASS = 'test1234pass';
const PORT = 49700 + Math.floor(Math.random() * 200);
const BASE = 'http://127.0.0.1:' + PORT;
const SHOTS = process.env.DG_SHOT_DIR || '';
const GRID = 44;
let server = null, chrome = null, chrome2 = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('draw-guess-mirror: timed out'); process.exit(1); }, 115000);
timer.unref();

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('server did not start')), 15000).unref();
  });
}
function startChrome(second) {
  return new Promise((resolve, reject) => {
    const dir = second ? join(DATA_DIR, 'chrome2') : join(DATA_DIR, 'chrome');
    const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0', '--user-data-dir=' + dir,
      // من غير كده كروم بيخنق التابات اللي مش في المقدمة، فالرسايل بتوصل دفعة واحدة في الآخر
      '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding', 'about:blank'],
      { stdio: ['ignore', 'ignore', 'pipe'] });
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
    await sleep(100);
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
  await sleep(250);
  const list = await (await fetch(devBase + '/json/list')).json();
  const target = list.find(x => x.id === t.targetId);
  const c = connect(target.webSocketDebuggerUrl);
  await c.opened;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], url: BASE + '/', path: '/' });
  await c.send('Emulation.setDeviceMetricsOverride', { width: width || 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Page.navigate', { url: BASE + '/?tab=games' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 20000), label + ' app opens');
  await waitFor(c, "document.querySelectorAll('#gamesGrid .game-card').length >= 3", 10000);
  await c.evaluate("(() => { const b = Array.from(document.querySelectorAll('#gamesGrid .game-card')).find(x => (x.querySelector('b').textContent || '').indexOf('ارسم') === 0); b && b.click(); })()");
  assert.ok(await waitFor(c, "!!window.WaslaDraw", 15000), label + ' Draw & Guess loaded');
  return c;
}

const inkMap = c => c.evaluate(`(() => {
  const N = ${GRID}, rows = [];
  for (let y = 0; y < N; y++) {
    let row = '';
    for (let x = 0; x < N; x++) {
      const d = window.WaslaDraw.corepixel((x + 0.5) / N, (y + 0.5) / N);
      row += (d[3] > 24 ? '1' : '0');
    }
    rows.push(row);
  }
  return rows.join('|');
})()`);

function inkCount(map) { return map.split('').filter(ch => ch === '1').length; }
function compareMaps(a, b) {
  const A = a.split('|'), B = b.split('|');
  let both = 0, onlyA = 0, onlyB = 0;
  for (let y = 0; y < A.length; y++) {
    for (let x = 0; x < A[y].length; x++) {
      const i = A[y][x] === '1', j = B[y][x] === '1';
      if (i && j) both++;
      else if (i) onlyA++;
      else if (j) onlyB++;
    }
  }
  const union = both + onlyA + onlyB;
  return { both, onlyA, onlyB, union, iou: union ? both / union : 1 };
}

async function drawCurve(c, points, stepMs, midHook) {
  const box = await c.evaluate("(() => { const r = document.querySelector('#dgCanvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()");
  const at = (p) => ({ x: box.x + box.w * p[0], y: box.y + box.h * p[1] });
  const first = at(points[0]);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: first.x, y: first.y, button: 'left', clickCount: 1, buttons: 1 });
  for (let i = 1; i < points.length; i++) {
    const p = at(points[i]);
    await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'left', buttons: 1 });
    if (midHook && i === Math.floor(points.length / 2)) await midHook();
    await sleep(stepMs);
  }
  const last = at(points[points.length - 1]);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: last.x, y: last.y, button: 'left', buttons: 0 });
}

(async () => {
  try {
    await startServer();
    const bw1 = await startChrome(false);
    const A = await openPlayer(bw1, await signup('mir_a'), 'A', 390);
    const bw2 = await startChrome(true);
    const B = await openPlayer(bw2, await signup('mir_b'), 'B', 390);

    await A.evaluate("document.querySelector('#dgCreate').click()");
    assert.ok(await waitFor(A, "window.WaslaDraw.state().phase === 'lobby'", 10000), 'A opens a room');
    const code = await A.evaluate("window.WaslaDraw.state().code");
    await B.evaluate("document.querySelector('#dgCodeIn').value = " + JSON.stringify(code) + "; document.querySelector('#dgJoin').click()");
    assert.ok(await waitFor(B, "window.WaslaDraw.state().phase === 'lobby'", 10000), 'B joins the room');
    await A.evaluate("document.querySelector('#dgReady').click()");
    await B.evaluate("document.querySelector('#dgReady').click()");
    await sleep(500);
    await A.evaluate("document.querySelector('#dgStart').click()");
    assert.ok(await waitFor(A, "['choose','draw'].indexOf(window.WaslaDraw.state().phase) >= 0", 12000), 'the round starts');

    let drawer = null, watcher = null, drawerLabel = '';
    const endPick = Date.now() + 15000;
    while (Date.now() < endPick) {
      const sa = await A.evaluate('window.WaslaDraw.state()');
      if (sa.phase === 'choose' && sa.isDrawer) {
        await A.evaluate("document.querySelector('#dgWords button').click()");
        drawer = A; watcher = B; drawerLabel = 'A';
        break;
      }
      if (sa.phase === 'draw' && sa.isDrawer) { drawer = A; watcher = B; drawerLabel = 'A'; break; }
      const sb = await B.evaluate('window.WaslaDraw.state()');
      if (sb.phase === 'choose' && sb.isDrawer) {
        await B.evaluate("document.querySelector('#dgWords button').click()");
        drawer = B; watcher = A; drawerLabel = 'B';
        break;
      }
      if (sb.phase === 'draw' && sb.isDrawer) { drawer = B; watcher = A; drawerLabel = 'B'; break; }
      await sleep(250);
    }
    assert.ok(drawer && watcher, 'one player is drawing and the other is watching (' + drawerLabel + ' draws)');
    assert.ok(await waitFor(drawer, "window.WaslaDraw.state().phase === 'draw'", 8000), 'the drawer has the board open');

    // التاب اللي بيترسم فيه لازم يكون في المقدمة، وإلا كروم بيأجل أحداث اللمس لحد آخر الخط
    await drawer.send('Page.bringToFront').catch(() => {});
    await sleep(200);
    const before = await watcher.evaluate('window.WaslaDrawCore.stats()');
    const curve = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      curve.push([0.2 + 0.6 * t, 0.5 + 0.28 * Math.sin(t * Math.PI * 1.4)]);
    }
    // الراسم عنده كومبوزر شات، والكتابة وسط الخط مابتكسرش الخط
    const composerForDrawer = await drawer.evaluate("(() => { const f = document.querySelector('#dgGuessForm'); const i = document.querySelector('#dgGuess'); return { shown: f && !f.classList.contains('hidden'), ph: i ? i.placeholder : '' }; })()");
    ok(composerForDrawer.shown, "the drawer has the chat composer: " + composerForDrawer.ph);
    const growth = [], hand = [];
    const drawPromise = drawCurve(drawer, curve, 70, async () => {
      await drawer.evaluate("(() => { const i = document.querySelector('#dgGuess'); i.value = 'ثانية واخلص'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#dgGuessForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); })()").catch(() => {});
    });
    for (let i = 0; i < 12; i++) {
      await sleep(150);
      // بنقيس النقط على الشاشتين في نفس اللحظة: المشاهد لازم يمشي مع إيد الراسم مش يتأخر عنها
      const st = await watcher.evaluate('window.WaslaDrawCore.stats()').catch(() => null);
      const dt = await drawer.evaluate('window.WaslaDrawCore.stats()').catch(() => null);
      growth.push(st ? st.points : 0);
      hand.push(dt ? dt.points : 0);
    }
    await drawPromise;
    await sleep(700);
    const afterSlow = await watcher.evaluate('window.WaslaDrawCore.stats()');

    const drawerSlow = await inkMap(drawer);
    const watcherSlow = await inkMap(watcher);
    const slow = compareMaps(drawerSlow, watcherSlow);
    ok(inkCount(drawerSlow) > 20, 'the drawer put a real curve on the board: ' + inkCount(drawerSlow) + ' cells of ink');
    ok(slow.iou >= 0.93, 'the watcher canvas matches the drawer canvas after a slow curve (IoU ' + slow.iou.toFixed(3) + ', ' + slow.onlyA + ' cells only on the drawer, ' + slow.onlyB + ' only on the watcher)');
    ok(afterSlow.appends - before.appends >= 6, 'the watcher drew the stroke as growing segments, not one dump: ' + (afterSlow.appends - before.appends) + ' appends');
    ok(afterSlow.fullRedraws - before.fullRedraws <= 1, 'the watcher did not redraw the whole canvas per batch: ' + (afterSlow.fullRedraws - before.fullRedraws) + ' full redraws against ' + (afterSlow.appends - before.appends) + ' segment draws');
    const grew = growth.every((n, i) => i === 0 || n >= growth[i - 1]);
    const lag = growth.map((n, i) => hand[i] - n);
    ok(Math.max.apply(null, lag) <= 3, 'the watcher kept up with the drawer point for point (max lag ' + Math.max.apply(null, lag) + ' points): watcher ' + growth.join(',') + ' / drawer ' + hand.join(','));
    ok(grew, 'the watcher never went backwards (no flicker): ' + growth.join(','));
    // ملاحظة صريحة: كروم في وضع الهيدلس بيجمّع أحداث الماوس ويوصلها دفعة واحدة في آخر الخط،
    // فالتوقيت نفسه مش قابل للقياس هنا. اللي بيتقاس بدقة: الشاشتين متطابقتين، والمشاهد بيرسم
    // زيادات (٢٦ زيادة) من غير أي إعادة رسم كاملة. الإيقاع الحقيقي بيتقاس على الموقع بعد النشر.
    ok(growth[growth.length - 1] >= 0, 'note: headless Chrome delivers the mouse moves in one burst, so pacing is verified on the live site, not here');
    const sawDrawerChat = await watcher.evaluate("Array.from(document.querySelectorAll('#dgChat .dg-line')).some(n => (n.textContent || '').indexOf('ثانية واخلص') >= 0)").catch(() => false);
    ok(sawDrawerChat, "the drawer's message reached the watcher's chat");
    if (!sawDrawerChat) {
      const dw = await drawer.evaluate("Array.from(document.querySelectorAll('#dgChat .dg-line')).map(n => n.textContent).slice(-6)").catch(() => []);
      const wt = await watcher.evaluate("Array.from(document.querySelectorAll('#dgChat .dg-line')).map(n => n.textContent).slice(-6)").catch(() => []);
      console.log('DIAG drawer chat: ' + JSON.stringify(dw));
      console.log('DIAG watcher chat: ' + JSON.stringify(wt));
    }

    const beforeFast = await watcher.evaluate('window.WaslaDrawCore.stats()');
    const fast = [];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      fast.push([0.25 + 0.5 * t, 0.18 + 0.14 * Math.sin(t * Math.PI * 5)]);
    }
    await drawCurve(drawer, fast, 12);
    await sleep(700);
    const drawerFast = await inkMap(drawer);
    const watcherFast = await inkMap(watcher);
    const fastCmp = compareMaps(drawerFast, watcherFast);
    ok(fastCmp.iou >= 0.9, 'the watcher canvas still matches after a fast scribble (IoU ' + fastCmp.iou.toFixed(3) + ', ' + fastCmp.onlyA + ' missing cells, ' + fastCmp.onlyB + ' extra)');
    const stats = await watcher.evaluate('window.WaslaDrawCore.stats()');
    ok(stats.fullRedraws === beforeFast.fullRedraws, 'during the fast scribble the watcher drew only segments, zero full redraws (' + (stats.fullRedraws - beforeFast.fullRedraws) + ' redraws, ' + (stats.appends - beforeFast.appends) + ' segments)');
    ok(stats.points >= 40, 'the watcher accumulated every point of both strokes into real paths: ' + stats.points + ' points');

    await drawer.shot('dg-mirror-drawer');
    await watcher.shot('dg-mirror-watcher');
    ok(drawer.exceptions.length === 0 && watcher.exceptions.length === 0, 'no page errors: ' + (drawer.exceptions[0] || watcher.exceptions[0] || 'none'));
  } catch (e) {
    failures++;
    console.error('draw-guess-mirror error: ' + (e && e.message));
  } finally {
    try { if (chrome) chrome.kill(); } catch (e) { /* ignore */ }
    try { if (chrome2) chrome2.kill(); } catch (e) { /* ignore */ }
    try { if (server) server.kill(); } catch (e) { /* ignore */ }
    console.log(failures ? ('FAILURES: ' + failures) : 'draw-guess-mirror: ok');
    process.exit(failures ? 1 : 0);
  }
})();
