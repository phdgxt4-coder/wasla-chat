// «محاكي التوصيل» في كروم حقيقي على مقاس موبايل: البورتريه، التعليم المصوّر، بدء الشيفت،
// الجويستيك والدواسات، الإشارة، الاستلام على الرجل، النتيجة، وعدد الإطارات.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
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
let server = null, chrome = null, failures = 0, lastConn = null;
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
  const consoleLines = [];
  const netFails = [];
  ws.on('message', m => {
    const d = JSON.parse(String(m));
    if (d.method === 'Runtime.exceptionThrown') exceptions.push((d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description) || 'page error');
    if (d.method === 'Runtime.consoleAPICalled') consoleLines.push((d.params.type || 'log') + ': ' + (d.params.args || []).map(a => a.value !== undefined ? String(a.value) : (a.description || '')).join(' '));
    if (d.method === 'Log.entryAdded') consoleLines.push('log: ' + ((d.params.entry && (d.params.entry.text || d.params.entry.url)) || ''));
    if (d.method === 'Network.loadingFailed') netFails.push(((d.params.type || '') + ' ' + (d.params.errorText || '')).trim());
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
  return { opened, send, evaluate, exceptions, consoleLines, netFails, shot, close: () => ws.close() };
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
  lastConn = c;
  await c.opened;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  await c.send('Log.enable');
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
  // بنبدأ الشيفت بالـhook بتاع الاختبار مباشرة: الضغط على زرار في واجهة بطيئة بيقيس الجهاز مش اللعبة
  // DLV_FORCE3D=1: نمنع الرجوع للرسم 2D عشان نقدر نصوّر المشهد 3D ونقيسه على 390px
  if (process.env.DLV_FORCE3D === '1') await c.evaluate("window.WaslaDelivery.debugForce3d(true)");
  const started = await c.evaluate("window.WaslaDelivery.debugStartShift()");
  const up = await waitFor(c, "!!document.querySelector('#dvRoot.dv-play') && !!document.querySelector('.dv-joy') && !!window.WaslaDelivery.state() && window.WaslaDelivery.state().screen === 'play'", 30000);
  if (!up) {
    console.error('delivery-ui diag: started=' + started);
    console.error('delivery-ui diag exceptions: ' + (c.exceptions.slice(0, 4).join(' | ') || 'none'));
    console.error('delivery-ui diag net: ' + (c.netFails.slice(0, 6).join(' | ') || 'none'));
    console.error('delivery-ui diag console: ' + (c.consoleLines.slice(-20).join(' | ') || 'none'));
  }
  assert.ok(up, 'shift starts in portrait layout');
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

  // الاستلام على الرجل: نسوق فعلاً لحد العميل بالچويستيك (نفس اللي المشي بيستخدمه).
  // نقطة العميل بتتولد عشوائية، فالمسافة والطريق بيختلفوا؛ الاختبار بيدور على الفشل الحقيقي:
  // توصل، أو تفضل واقفة/بتلف في مكانها. لو اتحشرت في حيطة بترجع لورا شوية وتكمل.
  // ميزانية بالوقت الحقيقي مش بعدد لفات: تحت ضغط السويت (عشرات السيرفرات شغالة) المحرك بيمشي
  // أبطأ، فالعدّاد بعدد اللفات بيخلص قبل ما العربية توصل، والاختبار بيفشل على حاجة مش موجودة.
  // القاعدة هنا: نستنى حركة حقيقية بمهلة، والفشل بيتحسب بس لو العربية واقفة فعلاً (مش بتتحرك خالص)
  // أو خلصت المحاولتين وهي لسه بعيدة. لو كانت بتتحرك وخلص الوقت، بنديها محاولة تانية.
  const DRIVE_MS = 90000, STILL_MS = 5000, MAX_RECOVERIES = 12;
  // شبكة الطرق في اللعبة: كل CFG.cell وحدة طريق بعرض CFG.road، والمباني بينها. الاختبار بيسوق
  // على الطرق زي لاعب حقيقي؛ لو مشي في خط مستقيم ناحية الهدف بيزحف على حيطة مبنى ويفضل محشور.
  // بنقرا مقاس الشبكة من الكود نفسه عشان لو اتغير ما نفضلش على رقم قديم.
  const CELL = Number((readFileSync(join(ROOT, 'public', 'games', 'delivery', 'drive.js'), 'utf8').match(/\bcell:\s*(\d+)/) || [])[1]);
  assert.ok(CELL > 0, 'the road grid size is readable from drive.js (' + CELL + ')');
  const onRoad = (v) => Math.round(v / CELL) * CELL;
  const jbox = await c.evaluate("(() => { const r = document.querySelector('.dv-joy'); if (!r) return null; const b = r.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; })()");
  assert.ok(jbox, 'the driving joystick is on screen');
  const drive = async (dx, dy) => {
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jbox.x, y: jbox.y }] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jbox.x + dx, y: jbox.y + dy }] });
  };
  const release = async () => { await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };

  async function driveToCustomer(budgetMs) {
    const startedAt = Date.now();
    const deadline = startedAt + budgetMs;
    const trail = [];
    let lastG = null, stuck = false, recoveries = 0;
    let lastX = null, lastY = null, lastMoveAt = Date.now(), movedAtAll = false;
    let reverseUntil = 0, wps = null;
    const route = (car, target) => {
      const cx = onRoad(car.x), cy = onRoad(car.y), tx = onRoad(target.x), ty = onRoad(target.y);
      const list = [];
      // لو العربية بعيدة عن مركز الطريق، أول خطوة ترجع للطريق
      if (Math.abs(car.x - cx) > 20 || Math.abs(car.y - cy) > 20) list.push({ x: cx, y: cy });
      if (cy !== ty) list.push({ x: cx, y: ty });     // امشي في عمودك لحد صف الهدف
      if (cx !== tx) list.push({ x: tx, y: ty });     // بعدين اتحرك في صف الهدف
      list.push({ x: target.x, y: target.y });        // وأخيرًا نقطة العميل نفسها
      return list;
    };
    while (Date.now() < deadline) {
      const g = JSON.parse(await c.evaluate('JSON.stringify(window.WaslaDelivery.state())'));
      lastG = g;
      if (!g || !g.car || !g.target) break;
      if (g.phase === 'walk') return { reached: true, stuck: false, trail, lastG, recoveries, movedAtAll };
      trail.push({ ms: Date.now() - startedAt, x: Math.round(g.car.x), y: Math.round(g.car.y), a: Math.round((g.car.a || 0) * 100) / 100, v: Math.round(g.speed || 0) });
      if (trail.length > 12) trail.shift();
      const step = lastX === null ? 99 : Math.hypot(g.car.x - lastX, g.car.y - lastY);
      if (step >= 0.5) { lastMoveAt = Date.now(); movedAtAll = true; }
      lastX = g.car.x; lastY = g.car.y;

      if (!wps || !wps.length) wps = route(g.car, g.target);
      // وصلنا نقطة الطريق؟ كمّل للي بعدها
      while (wps.length > 1 && Math.hypot(wps[0].x - g.car.x, wps[0].y - g.car.y) < 35) wps.shift();
      const aim = wps[0];

      const ang = Math.atan2(aim.y - g.car.y, aim.x - g.car.x);
      const d = ((ang - g.car.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const dist = Math.hypot(aim.x - g.car.x, aim.y - g.car.y);

      if (Date.now() < reverseUntil) {
        await drive(-Math.sign(d || 1) * 40, 40);   // لورا مع عكس الدريكسيون عشان تخرج من الحيطة
        await sleep(40);
        await release();
        continue;
      }
      // «واقفة» معناها مفيش حركة أرضية لمدة STILL_MS بالوقت الحقيقي، مش عدد لفات
      if (Date.now() - lastMoveAt >= STILL_MS) {
        recoveries++;
        lastMoveAt = Date.now();
        if (recoveries > MAX_RECOVERIES) return { reached: false, stuck: true, trail, lastG, recoveries, movedAtAll };
        reverseUntil = Date.now() + 1500;   // ثانية ونص رجوع حقيقي، وبعدها نعيد المسار من جديد
        wps = null;
        continue;
      }
      // زي اللاعب: لفة كبيرة = اهدى الأول، وبعدين بنزين. الدوس الكامل مع لفة كبيرة بيرمي العربية
      // على رصيف المبنى وميفضلش قادر يخرج.
      const turn = Math.abs(d);
      const steer = Math.max(-40, Math.min(40, d * 70));
      const throttle = turn > 1.2 ? 18 : turn > 0.5 ? 2 : (dist > 60 ? -40 : -12);
      await drive(steer, throttle);
      await sleep(40);
      await release();
    }
    return { reached: false, stuck: false, trail, lastG, recoveries, movedAtAll };
  }

  let res = await driveToCustomer(DRIVE_MS);
  if (!res.reached && !res.stuck) res = await driveToCustomer(DRIVE_MS);   // كانت بتتحرك: فرصة تانية
  const reachedWalk = res.reached;
  const lastG = res.lastG, trail = res.trail, stuck = res.stuck, recoveries = res.recoveries;
  const why = reachedWalk ? '' : ' [stuck=' + stuck + ' movedAtAll=' + !!res.movedAtAll +
    ' recoveries=' + recoveries + ' trail=' + JSON.stringify(trail) +
    ' target=' + JSON.stringify(lastG && lastG.target) + ' car=' + JSON.stringify(lastG && lastG.car) +
    ' speed=' + (lastG && lastG.speed) + ']';
  ok(reachedWalk, 'driving to the customer starts the on-foot pickup phase' + why);
  await c.shot('05-walk');
  async function walkToCustomer(budgetMs) {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      const st = JSON.parse(await c.evaluate('JSON.stringify(window.WaslaDelivery.state())'));
      if (!st || !st.target) return false;
      if (st.phase === 'drop') return true;
      if (st.phase !== 'walk' || !st.walk) { await sleep(120); continue; }
      const ang = Math.atan2(st.target.y - st.walk.y, st.target.x - st.walk.x);
      const jbx = await c.evaluate("(() => { const r = document.querySelector('.dv-joy').getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()");
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jbx.x, y: jbx.y }] });
      await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jbx.x + Math.cos(ang) * 40, y: jbx.y + Math.sin(ang) * 40 }] });
      await sleep(220);
      await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    return false;
  }
  let picked = await walkToCustomer(30000);
  if (!picked) picked = await walkToCustomer(30000);   // المشي بيتأخر تحت الضغط، مش بيبوظ
  ok(picked, 'walking to the customer picks the order up (phase becomes drop)');

  // النتيجة: نوقف الشيفت بالزرار ونشوف شاشة النتيجة
  await c.evaluate("Array.from(document.querySelectorAll('#dvRoot .dv-ico-btn')).find(b => b.getAttribute('aria-label') === 'خلّص الشيفت').click()");
  assert.ok(await waitFor(c, "document.querySelector('#dvRoot .dv-title') && document.querySelector('#dvRoot .dv-title').textContent.indexOf('خلص') >= 0", 10000), 'result screen shows');
  await sleep(900);
  await c.shot('04-result');
  ok(await c.evaluate("!!document.querySelector('#dvRoot .dv-stars')"), 'result screen has star ratings');
  const note = await c.evaluate("(document.querySelector('#dvRoot .dv-note') || {}).textContent || ''");
  ok(note.length > 0, 'result screen reports the saved payout: ' + note.slice(0, 60));

  // بند ٧: قياس الإطارات بالتوزيع مش بمتوسط. المتوسط بيخفي التقطيعات، واللاعب بيحس بالـp95.
  // بنقيس ٣ ثواني، بنطلع p50 وp95 لزمن الإطار، وبنحكم: p50 يعدي ٣٠ إطار، وp95 مايتجاوز ٥٠ms.
  const perf = JSON.parse(await c.evaluate(`new Promise((res) => {
    const gaps = []; let last = 0; const t0 = performance.now();
    const tick = (t) => {
      if (last) gaps.push(t - last);
      last = t;
      if (t - t0 < 3000) requestAnimationFrame(tick);
      else {
        gaps.sort((a, b) => a - b);
        const q = (p) => gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * p))] : 0;
        res(JSON.stringify({ n: gaps.length, p50: q(0.5), p95: q(0.95), max: gaps[gaps.length - 1] || 0 }));
      }
    };
    requestAnimationFrame(tick);
  })`));
  const p50fps = perf.p50 ? Math.round(1000 / perf.p50) : 0;
  ok(p50fps >= 30, 'canvas renderer holds ' + p50fps + ' fps (p50 frame ' + perf.p50.toFixed(1) + 'ms) at 390x844');
  ok(perf.p95 <= 50, 'p95 frame time stays under 50ms (' + perf.p95.toFixed(1) + 'ms over ' + perf.n + ' frames)');
  const st3dInfo = JSON.parse(await c.evaluate('JSON.stringify({ fps3d: window.WaslaDelivery.state().fps3d, quality: window.WaslaDelivery.state().quality })'));
  ok(true, '3D readout on this box: fps=' + (st3dInfo.fps3d == null ? '(2D fallback)' : st3dInfo.fps3d) +
    ' quality=' + JSON.stringify(st3dInfo.quality || null));

  const overflow = await c.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1");
  ok(overflow, 'no horizontal overflow at 390px');
  ok(c.exceptions.length === 0, 'no page exceptions: ' + c.exceptions.slice(0, 2).join(' | '));
}

try {
  await main();
} catch (e) {
  failures++;
  console.error('delivery-ui: ' + (e && e.message));
  try { console.error('delivery-ui exceptions: ' + (lastConn && lastConn.exceptions && lastConn.exceptions.length ? lastConn.exceptions.slice(0, 4).join(' | ') : 'none')); } catch (_) {}
} finally {
  try { if (chrome) chrome.kill(); } catch (e) {}
  try { if (server) server.kill(); } catch (e) {}
  console.log(failures ? 'delivery-ui: ' + failures + ' failed' : 'delivery-ui: all passed');
  process.exit(failures ? 1 : 0);
}
