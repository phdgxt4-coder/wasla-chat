// مكالمة فيديو بين اتنين على كروميوم حقيقي: كاميرا، غرفة بكود، صورة الطرف التاني وصلت،
// شات وإيموجي، بلاغ وحظر. السيرفر بيشتغل مؤقت على قاعدة بيانات في /tmp.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) {
  console.log('call-ui: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-callui-'));
const PASS = 'test1234pass';
const PORT = 49000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.VC_SHOT_DIR || '';
let server = null, chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('call-ui: timed out'); process.exit(1); }, 220000);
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
    setTimeout(() => reject(new Error('server did not start')), 20000).unref();
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    const child = server; server = null;
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) {} }, 3000).unref();
  });
}
function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0',
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      `--user-data-dir=${join(DATA_DIR, 'chrome')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    chrome.stderr.on('data', d => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) resolve(m[1]);
    });
    setTimeout(() => reject(new Error('browser did not start')), 20000).unref();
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
async function openTab(browserWs, cookie, url, label, size) {
  const ver = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/version'))).json();
  const b = connect(ver.webSocketDebuggerUrl);
  await b.opened;
  // كل تاب في سياق متصفح لوحده، وإلا الكوكي بتاعة آخر حساب بتغطي على اللي قبلها
  const ctx = await b.send('Target.createBrowserContext', {});
  const t = await b.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx.browserContextId });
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
  const vp = size || { width: 390, height: 844 };
  await c.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await c.send('Page.navigate', { url });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  c.browser = b;
  return c;
}


// مساعد: بيفتح التطبيق على محادثة شخص معيّن (الراوت بيتحفظ في localStorage)
async function openAppOnChat(browserWs, cookie, peer, label) {
  const c = await openTab(browserWs, cookie, BASE + '/', label);
  await c.evaluate("localStorage.setItem('wasla:route', JSON.stringify({tab:'chat', peer:" + JSON.stringify(peer) + "}))");
  await c.send('Page.navigate', { url: BASE + '/' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  // الشات مشفر: لازم الباسورد مرة واحدة على الجهاز عشان المفاتيح تتولد
  if (await waitFor(c, "!document.querySelector('#unlock').classList.contains('hidden')", 8000)) {
    await c.evaluate("document.querySelector('#unlockPass').value = " + JSON.stringify(PASS) + "; document.querySelector('#unlockGo').click()");
    await waitFor(c, "document.querySelector('#unlock').classList.contains('hidden')", 20000);
  }
  const okChat = await waitFor(c, "!!document.querySelector('#chatCol') && document.querySelector('#chatCol').classList.contains('open') && document.querySelector('#peerName').textContent.includes(" + JSON.stringify(peer) + ")", 15000);
  assert.ok(okChat, label + ': المحادثة فتحت ' + await c.evaluate("JSON.stringify({peer:document.querySelector('#peerName')&&document.querySelector('#peerName').textContent,col:document.querySelector('#chatCol')&&document.querySelector('#chatCol').className,route:localStorage.getItem('wasla:route'),body:document.body.className.slice(0,80),href:location.href,txt:document.body.innerText.slice(0,160)})"));
  return c;
}

// نفس التاب، بس بترجّعه للتطبيق وتفتح المحادثة تاني (بدون تابات زيادة عشان السوكيتات متتوهش)
async function ensureChat(c, peer) {
  await c.send('Page.navigate', { url: BASE + '/' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  await c.evaluate("localStorage.setItem('wasla:route', JSON.stringify({tab:'chat', peer:" + JSON.stringify(peer) + "}))");
  await c.send('Page.navigate', { url: BASE + '/' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  if (await waitFor(c, "!document.querySelector('#unlock').classList.contains('hidden')", 5000)) {
    await c.evaluate("document.querySelector('#unlockPass').value = " + JSON.stringify(PASS) + "; document.querySelector('#unlockGo').click()");
    await waitFor(c, "document.querySelector('#unlock').classList.contains('hidden')", 20000);
  }
  const okChat = await waitFor(c, "!!document.querySelector('#chatCol') && document.querySelector('#chatCol').classList.contains('open') && document.querySelector('#peerName').textContent.includes(" + JSON.stringify(peer) + ")", 15000);
  assert.ok(okChat, 'المحادثة فتحت مع ' + peer);
}

async function run() {
  await startServer();
  const a = 'ca' + Math.random().toString(36).slice(2, 7);
  const b = 'cb' + Math.random().toString(36).slice(2, 7);
  const c = 'cc' + Math.random().toString(36).slice(2, 7);
  const cookieA = await signup(a);
  const cookieB = await signup(b);
  const cookieC = await signup(c);
  for (const [me, other] of [[cookieA, b], [cookieB, a], [cookieC, a]]) {
    await fetch(BASE + '/api/contacts', { method: 'POST', headers: { Cookie: me, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: other }) });
  }
  const browserWs = await startChrome();
  const A = await openAppOnChat(browserWs, cookieA, b, 'A');
  const B = await openAppOnChat(browserWs, cookieB, a, 'B');
  const C = await openAppOnChat(browserWs, cookieC, a, 'C');

  // ١) أ بيدوس زرار الكاميرا في هيدر المحادثة ويختار فيديو
  ok(await A.evaluate("!!document.querySelector('#callBtn')"), 'زرار المكالمة موجود في هيدر المحادثة');
  await A.evaluate("document.querySelector('#callBtn').click()");
  assert.ok(await waitFor(A, "!document.querySelector('#callPick').classList.contains('hidden')", 5000), 'أ: اختيار صوتية/فيديو ظهر');
  await A.shot('call-ui-00-pick-a');
  await A.evaluate("document.querySelector('#pickVideo').click()");
  assert.ok(await waitFor(A, "!document.querySelector('#callSheet').classList.contains('hidden')", 5000), 'أ: شيت «بنجرّس» ظهر');
  ok(await A.evaluate("document.querySelector('#csState').textContent.includes('فيديو')"), 'أ: الشيت بيقول مكالمة فيديو');

  // ٢) ب بيرن عنده من أي مكان في التطبيق
  assert.ok(await waitFor(B, "!document.querySelector('#callSheet').classList.contains('hidden')", 8000), 'ب: شيت المكالمة الواردة ظهر');
  ok(await B.evaluate("document.querySelector('#csState').textContent.includes('مكالمة فيديو واردة')"), 'ب: مكتوب عنده مكالمة فيديو واردة');
  ok(await B.evaluate("document.querySelector('#csName').textContent.includes(" + JSON.stringify(a) + ")"), 'ب: شايف مين بيتصل');
  ok(await B.evaluate("!document.querySelector('#csAccept').classList.contains('hidden')"), 'ب: زرار القبول ظاهر');
  await B.shot('call-ui-01-ringing-b');

  // ٣) القبول بيفتح شاشة الفيديو عند الاتنين والاتصال بيشتغل
  await B.evaluate("document.querySelector('#csAccept').click()");
  assert.ok(await waitFor(A, "location.pathname === '/vc' && !!window.__vc", 15000), 'أ: دخل صفحة الفيديو');
  assert.ok(await waitFor(B, "location.pathname === '/vc' && !!window.__vc", 15000), 'ب: دخل صفحة الفيديو');
  assert.ok(await waitFor(A, "window.__vc.state === 'call'", 20000), 'أ: في مكالمة A=' + await A.evaluate("JSON.stringify({s:window.__vc.state,log:(window.__vcLog||[]).slice(-8),callId:window.__vc.callId,err:window.__vc.lastError})") + ' B=' + await B.evaluate("JSON.stringify({s:window.__vc.state,log:(window.__vcLog||[]).slice(-8),callId:window.__vc.callId})"));
  assert.ok(await waitFor(B, "window.__vc.state === 'call'", 20000), 'ب: في مكالمة');
  ok(await A.evaluate("window.__vc.kind === 'video'"), 'أ: المكالمة فيديو');
  assert.ok(await waitFor(A, "!!window.__vc.pc && window.__vc.pc.connectionState === 'connected'", 25000), 'أ: الاتصال بقى connected');
  assert.ok(await waitFor(B, "document.querySelector('#remote').videoWidth > 0", 15000), 'ب: فيديو أ بيرسم');
  ok(await A.evaluate("document.querySelector('#remote').srcObject.getAudioTracks().length === 1"), 'أ: فيه صوت كمان');
  await A.shot('call-ui-02-video-a');

  // ٤) قفل المكالمة بيرجّع للشات
  await A.evaluate("document.querySelector('#endBtn').click()");
  assert.ok(await waitFor(A, "location.pathname !== '/vc'", 12000), 'أ: رجع من صفحة الفيديو بعد القفل');
  assert.ok(await waitFor(B, "location.pathname !== '/vc'", 12000), 'ب: رجع كمان');

  // ٥) الرفض بيسيب «رفض المكالمة» في المحادثة
  await sleep(1500);
  const A2 = A, B2 = B;
  await ensureChat(A2, b);
  await ensureChat(B2, a);
  await A2.evaluate("document.querySelector('#callBtn').click(); document.querySelector('#pickVideo').click()");
  assert.ok(await waitFor(B2, "!document.querySelector('#callSheet').classList.contains('hidden')", 8000), 'ب: رن تاني A toast=' + await A2.evaluate("document.querySelector('#toast').textContent") + ' B sheet=' + await B2.evaluate("document.querySelector('#callSheet').className") + ' A sheet=' + await A2.evaluate("document.querySelector('#callSheet').className"));
  await B2.evaluate("document.querySelector('#csDecline').click()");
  assert.ok(await waitFor(A2, "document.querySelector('#msgs').textContent.includes('رفض المكالمة')", 8000), 'أ: المحادثة فيها «رفض المكالمة» بعد الرفض');
  ok(await A2.evaluate("document.querySelector('#callSheet').classList.contains('hidden')"), 'أ: شيت الرنين اتقفل');

  // ٦) مشغول: ج بيكلم أ وهو في مكالمة
  await A2.evaluate("document.querySelector('#callBtn').click(); document.querySelector('#pickVideo').click()");
  assert.ok(await waitFor(B2, "!document.querySelector('#callSheet').classList.contains('hidden')", 8000), 'ب: رن تالت');
  await B2.evaluate("document.querySelector('#csAccept').click()");
  assert.ok(await waitFor(A2, "window.__vc && window.__vc.state === 'call'", 20000), 'أ: في مكالمة مع ب');
  const C2 = C;
  await ensureChat(C2, a);
  await C2.evaluate("document.querySelector('#callBtn').click(); document.querySelector('#pickVideo').click()");
  assert.ok(await waitFor(C2, "document.body.innerText.includes('مشغول في مكالمة تانية')", 8000), 'ج: عرف إن أ مشغول');
  ok(await C2.evaluate("document.querySelector('#callSheet').classList.contains('hidden')"), 'ج: شيت الرنين اتقفل بعد «مشغول»');

  // ٧) مكالمة صوتية: كاميرا مش بتتفتح خالص
  await A2.evaluate("document.querySelector('#endBtn') && document.querySelector('#endBtn').click()");
  await sleep(1200);
  const A3 = A, B3 = B;
  await ensureChat(A3, b);
  await ensureChat(B3, a);
  await A3.evaluate("document.querySelector('#callBtn').click()");
  await A3.evaluate("document.querySelector('#pickVoice').click()");
  assert.ok(await waitFor(B3, "!document.querySelector('#callSheet').classList.contains('hidden')", 8000), 'ب: رن مكالمة صوتية');
  ok(await B3.evaluate("document.querySelector('#csState').textContent.includes('صوتية')"), 'ب: مكتوب عنده مكالمة صوتية');
  await B3.evaluate("document.querySelector('#csAccept').click()");
  assert.ok(await waitFor(A3, "window.__vc && window.__vc.state === 'call'", 20000), 'أ: المكالمة الصوتية بقت شغالة');
  ok(await A3.evaluate("window.__vc.kind === 'audio'"), 'أ: نوعها صوتية');
  ok(await A3.evaluate("!window.__vc.local || window.__vc.local.getVideoTracks().length === 0"), 'أ: الكاميرا متنادتش في المكالمة الصوتية');
  ok(await A3.evaluate("document.body.classList.contains('audio-call')"), 'أ: الشكل بقى صوتي (صورة/حرف مكان الفيديو)');
  await A3.shot('call-ui-03-audio-a');

  // ٨) لينك التطبيق: /?tab=chat&u=<user>&call=<id>&video=1 بيقبل المكالمة لوحده
  await A3.evaluate("document.querySelector('#endBtn') && document.querySelector('#endBtn').click()");
  await sleep(1500);
  await ensureChat(A3, b);
  await ensureChat(B3, a);
  await A3.evaluate("document.querySelector('#callBtn').click(); document.querySelector('#pickVideo').click()");
  assert.ok(await waitFor(A3, "!!(window.__waslaCall && window.__waslaCall.id)", 8000), 'أ: المكالمة اتعملت وجالها id');
  const callId = await A3.evaluate("window.__waslaCall.id");
  const deep = BASE + '/?tab=chat&u=' + encodeURIComponent(a) + '&call=' + encodeURIComponent(callId) + '&video=1';
  await B3.send('Page.navigate', { url: deep });
  assert.ok(await waitFor(B3, "!!window.__vc && window.__vc.state === 'call'", 25000), 'ب: لينك التطبيق فتح المكالمة وقبلها لوحده');
  assert.ok(await waitFor(A3, "window.__vc && window.__vc.state === 'call'", 25000), 'أ: المكالمة بدأت من اللينك');
  ok(await B3.evaluate("window.__vc.kind === 'video'"), 'ب: video=1 معناها مكالمة فيديو');

  const errs = [...A.exceptions, ...B.exceptions, ...C.exceptions].filter(e => !/favicon|ResizeObserver|play\(\)|Autoplay/i.test(e));
  ok(errs.length === 0, 'مفيش أخطاء جافاسكريبت: ' + JSON.stringify(errs.slice(0, 2)));

  for (const t of [A, B, C]) t.close();
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) {} }
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
  console.log(failures ? `FAILURES: ${failures}` : 'call-ui: ok');
  process.exit(failures ? 1 : 0);
}
run().catch(async e => {
  console.error('call-ui failed:', e.message);
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) {} }
  process.exit(1);
});
