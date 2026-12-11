// سباق وصلة: اللعبة بتتحمّل بس لما حد يفتحها من شاشة الألعاب، والتراك بيتعرض فعلًا (مش كانفس فاضي)،
// والعربية بتتحرك بالبنزين والدركسيون، واللفة بتتحسب، والرجوع بيرجّع التطبيق زي ما كان.
// بيشتغل على كروميوم حقيقي (SwiftShader للـWebGL) على سيرفر مؤقت بقاعدة بيانات لوحدها.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) {
  console.log('race-game: skipped (no Chromium)');
  process.exit(0);
}

const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-race-'));
const PASS = 'test1234pass';
const PORT = 48000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.RC_SHOT_DIR || '';
let server = null;
let chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const timer = setTimeout(() => { console.error('race-game: timed out'); process.exit(1); }, 180000);
timer.unref();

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
    setTimeout(() => reject(new Error('browser did not start')), 15000);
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
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const shot = async name => {
    if (!SHOTS) return null;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const p = join(SHOTS, name + '.png');
    writeFileSync(p, Buffer.from(r.data, 'base64'));
    return p;
  };
  return { opened, send, evaluate, exceptions, sleep, shot, close: () => ws.close() };
}
async function waitFor(c, expr, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await c.evaluate(expr).catch(() => false)) return true;
    await c.sleep(150);
  }
  return false;
}

// أطراف شاشة اللعبة: الكانفس وأزرار التحكم لازم يكونوا جوه الشاشة ومقاسهم يتلمس.
function layoutProbe() {
  const box = el => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
  };
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const inside = r => !!r && r.l >= -2 && r.t >= -2 && r.r <= vw + 2 && r.b <= vh + 2 && r.w > 0 && r.h > 0;
  const canvas = document.querySelector('#rcCanvas');
  const gas = box(document.querySelector('#rcGas')), brake = box(document.querySelector('#rcBrake'));
  const left = box(document.querySelector('#rcLeft')), right = box(document.querySelector('#rcRight'));
  const cb = canvas && canvas.getBoundingClientRect();
  return {
    vw, vh,
    canvasW: cb ? Math.round(cb.width) : 0, canvasH: cb ? Math.round(cb.height) : 0,
    gas, brake, left, right,
    gasInside: inside(gas), brakeInside: inside(brake), leftInside: inside(left), rightInside: inside(right),
    gasBig: !!gas && gas.w >= 60 && gas.h >= 60,
    steerBig: !!left && left.w >= 44 && left.h >= 44,
    kmh: (document.querySelector('#rcKmh') || {}).textContent || '',
    lap: (document.querySelector('#rcLap') || {}).textContent || '',
  };
}

async function run() {
  // ---------- ١) فحوصات على الملفات: اللعبة في فولدر لوحدها، ومفيش مكتبات برّه ----------
  const app = readFileSync(join(ROOT, 'public/app.js'), 'utf8');
  const game = readFileSync(join(ROOT, 'public/games/rc12/race.js'), 'utf8');
  ok(existsSync(join(ROOT, 'public/games/rc12/race.js')), 'كود اللعبة في فولدره: public/games/rc12/race.js');
  ok(existsSync(join(ROOT, 'public/games/rc12/README.md')), 'فيه README جنب اللعبة');
  ok(!/cdn|unpkg|jsdelivr|three\.min|skypack/i.test(game), 'اللعبة مش معتمدة على أي مكتبة أو CDN برّه');
  ok(/id: 'racing'/.test(app) && /name: 'RC 1\/2'/.test(app), 'اللعبة متسجّلة في قايمة الألعاب باسم RC 1/2');
  ok(/loadGameScript\('\/games\/rc12\/race\.js'\)/.test(app), 'كود اللعبة بيتحمّل أول ما تفتح بس');
  ok(/if \(window\.WaslaRace\) window\.WaslaRace\.close\(\)/.test(app), 'التنقل جوه التطبيق بيقفل السباق');

  await startServer();
  const user = 'rc' + Math.random().toString(36).slice(2, 8);
  const signup = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: user, email: String(user) + '@test.local', name: 'اختبار', password: PASS }),
  });
  assert.equal(signup.status, 201, 'test account is created');
  completeTestGreetings(DATA_DIR);
  const sid = (signup.headers.get('set-cookie') || '').match(/wasla_sid=([^;]+)/);
  assert.ok(sid, 'test account gets a session');

  const browserWs = await startChrome();
  const listUrl = browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/list');
  const page = (await (await fetch(listUrl)).json()).find(t => t.type === 'page');
  const c = connect(page.webSocketDebuggerUrl);
  await c.opened;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  // Headless Chromium may create its page in the background; the game intentionally
  // pauses requestAnimationFrame while hidden, so make the test page explicitly active.
  await c.send('Page.bringToFront');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: sid[1], url: BASE + '/', path: '/' });
  const setSize = (w, h, mobile) => c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await setSize(390, 844, true);
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  await c.send('Page.navigate', { url: BASE + '/?tab=games' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 20000), 'the app opens');
  assert.ok(await waitFor(c, "document.querySelector('#paneGames.on') && document.querySelectorAll('#gamesGrid .game-card').length >= 2", 10000), 'شاشة الألعاب فيها اللعبتين');

  const cards = await c.evaluate(`Array.from(document.querySelectorAll('#gamesGrid .game-card')).map(b => b.querySelector('b').textContent)`);
  ok(cards.includes('FC 1/2') && cards.includes('RC 1/2'), 'كارت الكورة وكارت السباق موجودين: ' + JSON.stringify(cards));
  assert.equal(await c.evaluate('typeof window.WaslaRace'), 'undefined', 'كود السباق مش محمّل قبل ما حد يفتحه');

  // ---------- ٢) نفتح اللعبة من الكارت ----------
  await c.evaluate(`(() => { const b = Array.from(document.querySelectorAll('#gamesGrid .game-card')).find(x => x.querySelector('b').textContent === 'RC 1/2'); b.click(); })()`);
  assert.ok(await waitFor(c, "!!document.querySelector('#rcOverlay') && !!window.WaslaRace && !!window.WaslaRace.state()", 10000), 'اللعبة بتفتح');
  await c.sleep(400);
  assert.ok(await c.evaluate("!!document.querySelector('#rcMenu:not(.hidden)') && !!document.querySelector('#rcSolo')"), 'القائمة بتظهر أول ما تفتح');
  await c.shot('rc12-01-menu');

  const glOk = await c.evaluate("(() => { const c = document.querySelector('#rcCanvas'); return !!(c && (c.getContext('webgl') || c.getContext('experimental-webgl'))); })()");
  assert.equal(glOk, true, 'الكانفس فيه WebGL حقيقي');

  // ---------- ٣) تجربة فردية: عدّ تنازلي، بعدها العربية بتتحرك ----------
  await c.evaluate("document.querySelector('#rcSolo').click()");
  assert.ok(await waitFor(c, "window.WaslaRace.state().count > 0 && !window.WaslaRace.state().menu", 4000), 'العدّ التنازلي بدأ');
  // SwiftShader can deliver very few frames on a loaded CI worker; the countdown uses
  // capped real-frame deltas, so allow time for it without changing production logic.
  const started = await waitFor(c, "window.WaslaRace.state().running === true", 20000);
  if (!started) console.error('DEBUG race state:', await c.evaluate('JSON.stringify(window.WaslaRace.state())'));
  assert.ok(started, 'السباق بدأ بعد العدّ');

  const px = await c.evaluate("window.WaslaRace.snapshot([[0.5,0.04],[0.5,0.62],[0.18,0.72],[0.82,0.72],[0.35,0.86]])");
  ok(Array.isArray(px) && px.length === 5, 'اللعبة بترسم فريم');
  const sky = px[0];
  ok(sky[2] > sky[0] + 15 && sky[2] > 140, 'فوق في السما: ' + JSON.stringify(sky));
  // تحت: يا أسفلت رمادي (التلات قنوات قريبة من بعض) يا نجيلة خضرا
  const isGround = g => {
    const flat = Math.max(g[0], g[1], g[2]) - Math.min(g[0], g[1], g[2]) < 22 && g[0] > 30 && g[0] < 140;
    const green = g[1] > g[0] + 8 && g[1] > g[2] + 4;
    return flat || green;
  };
  const grounds = px.slice(1).filter(isGround).length;
  ok(grounds >= 2, 'التراك والنجيلة ظاهرين تحت: ' + JSON.stringify(px.slice(1)));

  const before = await c.evaluate("JSON.stringify(window.WaslaRace.state())");
  const b0 = JSON.parse(before);
  await c.evaluate("window.WaslaRace.drive({ gas: 1, brake: 0, steer: 0 })");
  // اللعبة بتقيس وقتها بساعة اللعب نفسها؛ على ريندرر سوفتوير السرعة الحقيقية أبطأ بكتير، فبنستنى الحالة مش الثواني
  await waitFor(c, "window.WaslaRace.state().kmh > 40", 30000);
  const after = JSON.parse(await c.evaluate("JSON.stringify(window.WaslaRace.state())"));
  ok(after.kmh > 40, 'العربية بتجري بالبنزين: ' + after.kmh + ' كم/س');
  ok(after.prog > b0.prog + 5, 'العربية اتقدّمت على التراك: ' + Math.round(b0.prog) + ' → ' + Math.round(after.prog));
  ok(Math.abs(after.h - b0.h) < 0.2, 'من غير دركسيون العربية ماشية مستقيمة');

  // الدركسيون بيلف العربية
  await c.evaluate("window.WaslaRace.drive({ gas: 0.7, brake: 0, steer: 1 })");
  await waitFor(c, `Math.abs(window.WaslaRace.state().h - ${after.h}) > 0.15`, 15000);
  const turned = JSON.parse(await c.evaluate("JSON.stringify(window.WaslaRace.state())"));
  ok(Math.abs(turned.h - after.h) > 0.15, 'الدركسيون بيلف العربية: ' + after.h.toFixed(2) + ' → ' + turned.h.toFixed(2));
  await c.shot('rc12-02-driving');

  // ---------- ٤) اللفة بتتحسب: بنحط العربية قبل خط البداية ونمشي عليه ----------
  await c.evaluate(`(() => {
    const t = window.WaslaRace.track(), car = window.WaslaRace.car();
    const i = t.samples - 4;
    car.x = t.pts[i][0]; car.z = t.pts[i][1];
    car.h = Math.atan2(t.tan[i][0], t.tan[i][1]);
    car.v = 18; car.lap = 0; car.prevS = t.cum[i];
    // وقت اللفة بيبدأ من لحظة ما العربية عدّت الخط، فبنحط بداية قديمة عشان اللفة يبقى لها وقت حقيقي
    car.lapStart = (window.WaslaRace.state().time || 0) - 12;
  })()`);
  await c.evaluate("window.WaslaRace.drive({ gas: 1, brake: 0, steer: 0 })");
  assert.ok(await waitFor(c, "window.WaslaRace.state().lap >= 1", 30000), 'اللفة اتقفلت عند خط البداية');
  await waitFor(c, "window.WaslaRace.state().best > 0", 10000);
  const lapState = JSON.parse(await c.evaluate("JSON.stringify(window.WaslaRace.state())"));
  ok(lapState.best > 0, 'وقت اللفة اتسجّل: ' + lapState.best.toFixed(1) + ' ثانية');

  // ---------- ٥) الشكل على الموبايل: كل حاجة جوه الشاشة ----------
  const lay = await c.evaluate(`(${layoutProbe.toString()})()`);
  const minSide = Math.min(lay.vw, lay.vh) - 2, maxSide = Math.max(lay.vw, lay.vh) - 2;
  ok(lay.canvasW >= minSide && lay.canvasH >= maxSide, 'الكانفس مالي الشاشة (والمسرح ملفوف بالعرض): ' + lay.canvasW + '×' + lay.canvasH);
  ok(lay.gasInside && lay.brakeInside, 'بنزين وفرامل جوه الشاشة');
  ok(lay.leftInside && lay.rightInside, 'أزرار الدركسيون جوه الشاشة');
  ok(lay.gasBig && lay.steerBig, 'الأزرار مقاسها يتلمس (' + lay.gas.w + 'px و' + lay.left.w + 'px)');
  ok(/\d/.test(lay.kmh) && /لفة/.test(lay.lap), 'العدادات بتقرا: ' + lay.kmh + ' كم/س، ' + lay.lap);
  await c.shot('rc12-03-hud');

  // وبالشاشة المعدولة كمان
  await setSize(844, 390, true);
  await c.sleep(400);
  const land = await c.evaluate(`(${layoutProbe.toString()})()`);
  ok(land.gasInside && land.leftInside && land.canvasW >= 840, 'في الوضع الأفقي برضو كله جوه الشاشة');
  await c.shot('rc12-04-landscape');

  // ---------- ٦) الرجوع يقفل اللعبة ويرجّع التطبيق ----------
  await c.evaluate("document.querySelector('#rcBack').click()");
  assert.ok(await waitFor(c, "!document.querySelector('#rcOverlay')", 4000), 'زرار الرجوع بيقفل اللعبة');
  ok(await c.evaluate("!!document.querySelector('#paneGames.on')"), 'التطبيق رجع لشاشة الألعاب زي ما كان');

  const errs = c.exceptions.filter(e => !/favicon|ResizeObserver/i.test(e));
  ok(errs.length === 0, 'مفيش أخطاء جافاسكريبت في الصفحة: ' + JSON.stringify(errs.slice(0, 2)));

  c.close();
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) { /* gone */ } }
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  console.log(failures ? `FAILURES: ${failures}` : 'race-game: ok');
  process.exit(failures ? 1 : 0);
}

run().catch(async e => {
  console.error('race-game error:', e && e.message);
  try { c => c; } catch (_) { /* ignore */ }
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) { /* gone */ } }
  process.exit(1);
});
