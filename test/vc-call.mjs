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
  console.log('vc-call: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-vc-'));
const PASS = 'test1234pass';
const PORT = 49000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.VC_SHOT_DIR || '';
let server = null, chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('vc-call: timed out'); process.exit(1); }, 220000);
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
// الاتصال ممكن ياخد وقت أطول بكتير على جهاز مشغول (نواة واحدة + كروم كتير)،
// فبنطبع حالة ICE وقت الفشل بدل رسالة عامة.
async function connDiag(c) {
  return await c.evaluate("JSON.stringify({conn:window.__vc.pc&&window.__vc.pc.connectionState,ice:window.__vc.pc&&window.__vc.pc.iceConnectionState,gather:window.__vc.pc&&window.__vc.pc.iceGatheringState,log:(window.__vcLog||[]).slice(-10)})").catch(() => 'no-diag');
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
  const vp = size || { width: 390, height: 844 };
  await c.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await c.send('Page.navigate', { url });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  c.browser = b;
  return c;
}

async function run() {
  await startServer();
  const a = 'vca' + Math.random().toString(36).slice(2, 7);
  const b = 'vcb' + Math.random().toString(36).slice(2, 7);
  const cookieA = await signup(a);
  const cookieB = await signup(b);
  const browserWs = await startChrome();
  const A = await openTab(browserWs, cookieA, BASE + '/vc', 'A');
  await A.evaluate("document.querySelector('#newBtn').click()");
  assert.ok(await waitFor(A, "window.__vc && window.__vc.state === 'queue'", 15000), 'أ: الصفحة دخلت المطابقة العشوائية على طول');
  assert.ok(await waitFor(A, "!!window.__vc.local && window.__vc.local.getVideoTracks().length === 1", 15000), 'أ: الكاميرا شغالة');
  ok(await A.evaluate("window.__vc.local.getAudioTracks().length === 1"), 'أ: الميك شغال كمان');
  assert.ok(await waitFor(A, "document.querySelector('#self').videoWidth > 0", 15000), 'أ: فيديو الكاميرا بيرسم فعلًا');
  ok(await A.evaluate("getComputedStyle(document.querySelector('#remotePane')).display === 'none'"), 'أ: كاميرته هي الشاشة وهو مستني');
  ok(await A.evaluate("document.querySelector('#stateTitle').textContent.includes('بندور')"), 'أ: شاشة الانتظار مكتوبة');
  await A.shot('vc-01-queue-a');

  const B = await openTab(browserWs, cookieB, BASE + '/vc', 'B');
  await B.evaluate("document.querySelector('#newBtn').click()");
  const dbgA = await A.evaluate("JSON.stringify({s:window.__vc.state,log:(window.__vcLog||[]).slice(-12)})");
  const dbgB = await B.evaluate("JSON.stringify({s:window.__vc.state,log:(window.__vcLog||[]).slice(-12)})");
  assert.ok(await waitFor(A, "window.__vc.state === 'call'", 20000), 'أ: اتقابل مع ب من الطابور A=' + dbgA + ' B=' + dbgB);
  assert.ok(await waitFor(B, "window.__vc.state === 'call'", 20000), 'ب: اتقابل مع أ من الطابور');
  ok(await A.evaluate("document.querySelector('#peerName').textContent.includes(" + JSON.stringify(b) + ")"), 'أ: شايف اسم ب فوق الفيديو');
  {
    const pn = await B.evaluate("document.querySelector('#peerName').textContent");
    ok(pn.includes(a), 'ب: شايف اسم أ فوق الفيديو [' + pn + ' / ' + a + ']');
  }
  ok(await A.evaluate("document.querySelector('#connState').textContent.length > 0"), 'أ: سطر الحالة مكتوب فوق الفيديو');

  const connA = await waitFor(A, "!!window.__vc.pc && window.__vc.pc.connectionState === 'connected'", 45000);
  assert.ok(connA, 'أ: الاتصال بقى connected ' + (connA ? '' : await connDiag(A)));
  const connB = await waitFor(B, "!!window.__vc.pc && window.__vc.pc.connectionState === 'connected'", 45000);
  assert.ok(connB, 'ب: الاتصال بقى connected ' + (connB ? '' : await connDiag(B)));
  assert.ok(await waitFor(A, "document.querySelector('#remote').videoWidth > 0", 15000), 'أ: فيديو ب بيرسم على شاشته');
  assert.ok(await waitFor(B, "document.querySelector('#remote').videoWidth > 0", 15000), 'ب: فيديو أ بيرسم على شاشته');
  ok(await A.evaluate("document.querySelector('#remote').srcObject && document.querySelector('#remote').srcObject.getVideoTracks().length === 1"), 'أ: ستريم ب فيه فيديو');
  ok(await A.evaluate("document.querySelector('#remote').srcObject.getAudioTracks().length === 1"), 'أ: ستريم ب فيه صوت');
  ok(await A.evaluate("document.querySelector('#topline').classList.contains('live')"), 'أ: سطر الحالة بيقول متصل');
  // إعادة تفاوض ICE (لما الشبكة تتغير): أي طرف يطلب، واللي بدأ المكالمة يعمل offer جديد بـ ufrag جديد
  {
    const ufrag = "((window.__vc.pc.localDescription||{}).sdp||'').match(/a=ice-ufrag:(\\S+)/)?.[1]||''";
    const initA = await A.evaluate('window.__vc.initiator');
    const [I, R] = initA ? [A, B] : [B, A];
    const before = await I.evaluate(ufrag);
    await R.evaluate('window.__vcRestart()');
    ok(await waitFor(I, `(${ufrag}) !== ${JSON.stringify(before)}`, 10000), 'إعادة الاتصال: الطرف اللي بدأ عمل offer جديد بـ ICE ufrag جديد');
    ok(await waitFor(R, "window.__vc.pc.connectionState === 'connected'", 15000), 'إعادة الاتصال: المكالمة فضلت/رجعت connected بعد إعادة التفاوض');
    ok(await waitFor(I, "document.querySelector('#remote').videoWidth > 0", 10000), 'إعادة الاتصال: الفيديو لسه شغال');
  }
  await sleep(1500);
  const tA = await A.evaluate("document.querySelector('#timer').textContent");
  ok(/^\d+:\d\d$/.test(tA), 'العدّاد شغال: ' + tA);
  await A.shot('vc-02-call-a');
  await B.shot('vc-03-call-b');

  await A.evaluate("document.querySelector('#reactions button[data-emoji=\"❤️\"]').click()");
  assert.ok(await waitFor(B, "document.querySelectorAll('#remotePane .float').length > 0", 5000), 'ب: الإيموجي وصل وطار على الشاشة');
  await A.evaluate("document.querySelector('#chatBtn').click()");
  await A.evaluate("document.querySelector('#chatInput').value = 'ازيك يا صاحبي'; document.querySelector('#chatGo').click()");
  assert.ok(await waitFor(B, "document.querySelector('#chatList').textContent.includes('ازيك يا صاحبي')", 6000), 'ب: رسالة الشات وصلت');
  ok(await B.evaluate("!document.querySelector('#chatN').classList.contains('hidden')"), 'ب: عدّاد رسايل جديدة ظاهر');
  await A.evaluate("document.querySelector('#chatClose').click()");

  await A.evaluate("document.querySelector('#moreBtn').click()");
  assert.ok(await waitFor(A, "!document.querySelector('#reportSheet').classList.contains('hidden')", 4000), 'أ: شيت البلاغ فتح');
  await A.evaluate("document.querySelector('#reportChips .chip').click(); document.querySelector('#reportGo').click()");
  await sleep(800);
  {
    const db = new Database(join(DATA_DIR, 'wasla.db'), { readonly: true });
    const row = db.prepare("SELECT reason FROM reports ORDER BY id DESC LIMIT 1").get();
    db.close();
    ok(!!row && /فيديو مباشر/.test(row.reason), 'البلاغ اتسجل في قاعدة البيانات: ' + (row && row.reason));
  }

  await B.evaluate("document.querySelector('#endBtn').click()");
  assert.ok(await waitFor(A, "window.__vc.state === 'queue'", 8000), 'أ: رجع للطابور بعد ما ب قفل');
  ok(await A.evaluate("document.querySelector('#note').textContent.includes('خرج')"), 'أ: رسالة إن الطرف التاني خرج');

  // ب يرجع تاني: الاتنين بيتقابلوا تاني من الطابور
  await B.evaluate("window.location.href = " + JSON.stringify(BASE + '/vc'));
  await waitFor(B, "document.querySelector('#newBtn')", 10000);
  await B.evaluate("document.querySelector('#newBtn').click()");
  assert.ok(await waitFor(A, "window.__vc.state === 'call'", 20000), 'أ: في مكالمة تانية مع ب A=' + await A.evaluate("JSON.stringify({s:window.__vc.state,log:(window.__vcLog||[]).slice(-8)})") + ' B=' + await B.evaluate("JSON.stringify({s:window.__vc.state,log:(window.__vcLog||[]).slice(-8)})"));
  await A.evaluate("document.querySelector('#moreBtn').click(); document.querySelector('#blockGo').click()");
  assert.ok(await waitFor(A, "window.__vc.state !== 'call'", 8000), 'أ: المكالمة اتقفلت بعد الحظر A=' + await A.evaluate("JSON.stringify({s:window.__vc.state,log:(window.__vcLog||[]).slice(-6),note:document.querySelector('#note').textContent,sheet:document.querySelector('#reportSheet').className})"));

  // ٩) المحظور مش بيتقابل مع اللي حظره، والتخطي بيرجّع للطابور
  await fetch(BASE + '/api/block/' + b, { method: 'POST', headers: { Cookie: cookieA, 'Content-Type': 'application/json' } }); // فك الحظر
  await A.evaluate("window.location.href = " + JSON.stringify(BASE + '/vc'));
  await B.evaluate("window.location.href = " + JSON.stringify(BASE + '/vc'));
  await waitFor(A, "document.querySelector('#newBtn')", 10000);
  await waitFor(B, "document.querySelector('#newBtn')", 10000);
  await waitFor(A, "window.__vc && window.__vc.ws && window.__vc.ws.readyState === 1", 10000);
  await waitFor(B, "window.__vc && window.__vc.ws && window.__vc.ws.readyState === 1", 10000);
  await A.evaluate("document.querySelector('#newBtn').click()");
  await B.evaluate("document.querySelector('#newBtn').click()");
  assert.ok(await waitFor(A, "window.__vc.state === 'call'", 25000), 'أ: اتقابل مع ب بعد فك الحظر A=' + await A.evaluate("JSON.stringify({s:window.__vc.state,log:(window.__vcLog||[]).slice(-12)})") + ' B=' + await B.evaluate("JSON.stringify({s:window.__vc.state,log:(window.__vcLog||[]).slice(-12)})"));
  assert.ok(await waitFor(B, "window.__vc.state === 'call'", 25000), 'ب: اتقابل مع أ بعد فك الحظر');
  // الاتصال بياخد وقت أطول على جهاز مشغول (السويت بيشغّل كروم كتير على نفس النواة)،
  // فبنسيب مهلة أوسع، وبنطبع حالة ICE وقت الفشل عشان لو ده عيب حقيقي يبان سببه.
  const connected = await waitFor(A, "window.__vc.pc && window.__vc.pc.connectionState === 'connected'", 45000);
  const pcDiag = connected ? '' : await A.evaluate("JSON.stringify({conn:window.__vc.pc&&window.__vc.pc.connectionState,ice:window.__vc.pc&&window.__vc.pc.iceConnectionState,gather:window.__vc.pc&&window.__vc.pc.iceGatheringState,log:(window.__vcLog||[]).slice(-10)})");
  assert.ok(connected, 'أ: المكالمة العشوائية وصلت ' + pcDiag);
  ok(await A.evaluate("document.querySelector('#peerName').textContent.includes(" + JSON.stringify(b) + ")"), 'أ: شايف مين قدامه');
  await A.shot('vc-04-random-a');
  await A.evaluate("document.querySelector('#nextBtn').click()");
  assert.ok(await waitFor(A, "window.__vc.state === 'queue'", 6000), 'أ: بعد «تخطي» رجع يستنى');
  assert.ok(await waitFor(B, "window.__vc.state === 'queue'", 10000), 'ب: رجع يستنى لوحده بعد ما أ خطاه');
  await sleep(3000);
  ok(await A.evaluate("window.__vc.state === 'queue'"), 'أ فضل في الطابور بعد التخطي');
  ok(await B.evaluate("window.__vc.state === 'queue'"), 'ب فضل في الطابور بعد التخطي');
  await A.evaluate("document.querySelector('#queueCancel').click()");
  assert.ok(await waitFor(A, "window.__vc.state === 'idle'", 6000), 'أ: إلغاء الانتظار رجّعه');

  const errs = [...A.exceptions, ...B.exceptions].filter(e => !/favicon|ResizeObserver|play\(\)/i.test(e));
  ok(errs.length === 0, 'مفيش أخطاء جافاسكريبت: ' + JSON.stringify(errs.slice(0, 2)));

  A.close(); B.close();
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) {} }
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}

  console.log(failures ? `FAILURES: ${failures}` : 'vc-call: ok');
  process.exit(failures ? 1 : 0);
}
run().catch(async e => {
  console.error('vc-call failed:', e.message);
  await stopServer();
  if (chrome) { try { chrome.kill('SIGKILL'); } catch (_) {} }
  process.exit(1);
});
