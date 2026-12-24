// APK through the real UI at 390px: send from the composer, download on the other side, measure both.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(p => existsSync(p));
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-ui-apk-'));
const DL = mkdtempSync(join(tmpdir(), 'wasla-dl-'));
const PASS = 'test1234pass';
const PORT = 49500 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const APK = '/downloads/wasla-real.apk';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex');
let server = null, chrome = null;

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off', CLOUDINARY_ACCOUNTS: readFileSync('/tmp/cld.env', 'utf8').trim(), NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', d => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 20000).unref();
  });
}
function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${join(DATA_DIR, 'chrome')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    chrome.stderr.on('data', d => { err += d; const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) resolve(m[1]); });
    setTimeout(() => reject(new Error('browser did not start')), 20000).unref();
  });
}
function connect(url) {
  const ws = new WebSocket(url); let id = 0; const pending = new Map();
  ws.on('message', m => { const d = JSON.parse(String(m)); if (d.method === 'Log.entryAdded' || d.method === 'Runtime.consoleAPICalled' || d.method === 'Browser.downloadWillBegin' || d.method === 'Browser.downloadProgress') { (global.__ev || (global.__ev = [])).push(d.method + ' ' + JSON.stringify(d.params).slice(0, 200)); } if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); if (d.error) rej(new Error(d.error.message)); else res(d.result); } });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method, params })); return new Promise((res, rej) => pending.set(i, { res, rej })); };
  const evaluate = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('page: ' + (r.exceptionDetails.exception?.description || '')); return r.result.value; };
  return { opened, send, evaluate, close: () => ws.close() };
}
async function waitFor(c, expr, ms = 20000) { const end = Date.now() + ms; while (Date.now() < end) { if (await c.evaluate(expr).catch(() => false)) return true; await sleep(150); } return false; }

const srv = await startServer();
const browserWs = await startChrome();
const mk = async name => {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, email: name + '@test.local', name, password: PASS }) });
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return m[0];
};
const cookieA = await mk('sheet_a');
const cookieB = await mk('sheet_b');
completeTestGreetings(DATA_DIR);
await fetch(BASE + '/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookieA }, body: JSON.stringify({ username: 'sheet_b' }) });
await fetch(BASE + '/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookieB }, body: JSON.stringify({ username: 'sheet_a' }) });

const ver = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/version'))).json();
const bws = connect(ver.webSocketDebuggerUrl); await bws.opened;

async function openTab(cookie, label) {
  const ctx = await bws.send('Target.createBrowserContext', {});
  const t = await bws.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx.browserContextId });
  await sleep(250);
  const list = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/list'))).json();
  const target = list.find(x => x.id === t.targetId);
  const c = connect(target.webSocketDebuggerUrl); await c.opened;
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('DOM.enable'); await c.send('Log.enable');
  await bws.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL, eventsEnabled: true, browserContextId: ctx.browserContextId }).catch(e => console.log('dl behavior err: ' + e.message));
  await c.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL }).catch(() => {});
  c.logs = [];
  c.ws = null;
  await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], url: BASE + '/', path: '/' });
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Page.navigate', { url: BASE + '/?tab=chat' });
  await waitFor(c, "document.readyState === 'complete'");
  await waitFor(c, "!!document.getElementById('attachBtn') && !document.getElementById('splash')", 25000);
  // بوابة الشات المشفر: كلمة سر للشات
  if (await c.evaluate(`!!([...document.querySelectorAll('input')].find(i=>i.type==='password' && i.offsetParent))`)) {
    await c.evaluate(`(() => { const inp=[...document.querySelectorAll('input')].find(i=>i.type==='password' && i.offsetParent); inp.focus(); inp.value='test1234pass'; inp.dispatchEvent(new Event('input',{bubbles:true})); return 'set'; })()`);
    await sleep(600);
    const box = await c.evaluate(`(() => { const btn=[...document.querySelectorAll('button')].find(b=>/افتح/.test(b.textContent)); if(!btn) return null; const r=btn.getBoundingClientRect(); return {x:Math.round(r.x+r.width/2), y:Math.round(r.y+r.height/2)}; })()`);
    if (box) { await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 }); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 }); }
    await waitFor(c, "!!document.getElementById('msgInput') || !!document.getElementById('attachBtn')", 20000);
    await sleep(1200);
  }
  // افتح المحادثة
  const peer = label === 'A' ? 'sheet_b' : 'sheet_a';
  await c.evaluate(`(() => { const b=[...document.querySelectorAll('button,a')].find(e=>/^الشات/.test((e.getAttribute('aria-label')||e.textContent||'').trim())); if(b) b.click(); return true; })()`);
  await sleep(800);
  await c.evaluate(`(() => { const el=[...document.querySelectorAll('*')].find(e=>e.children.length===0 && e.textContent.trim()==='${peer}'); if(!el) return 'no row'; let t=el; for(let i=0;i<4&&t;i++){ if(t.onclick||t.tagName==='BUTTON'){t.click(); return 'ok';} t=t.parentElement;} el.click(); return 'leaf'; })()`);
  await sleep(900);
  return c;
}

const A = await openTab(cookieA, 'A');
const B = await openTab(cookieB, 'B');
console.log('tabs ready');

// --- إرسال من A: زرار المرفقات → ملف → الملف → إرسال ---
await A.evaluate(`document.getElementById('attachBtn').click()`);
await sleep(600);
await A.evaluate(`(() => { const b=[...document.querySelectorAll('.attach-sheet .sheet-row')].find(x=>x.dataset.k==='file'); if(b) b.click(); return !!b; })()`);
await sleep(500);
const doc = await A.send('DOM.getDocument', {});
const node = await A.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#chatFile' });
await A.send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [APK] });
await sleep(800);
const confirmShown = await A.evaluate(`!!document.querySelector('.file-confirm')`);
console.log('confirm sheet shown: ' + confirmShown);
const t0 = Date.now();
const clicked = await A.evaluate(`(() => { const b=[...document.querySelectorAll('.file-actions .btn')].find(x=>x.textContent.trim()==='إرسال'); if(!b) return false; b.click(); return true; })()`);
console.log('send clicked: ' + clicked);
// استنى لحد ما الرسالة تتبعت (مفيش شريط تقدم ومفيش failed)
const sent = await waitFor(A, `(() => { const m=[...document.querySelectorAll('.bubble')].filter(b=>b.querySelector('.file-card')); if(!m.length) return false; const card=m[m.length-1].querySelector('.file-card'); return !card.querySelector('.file-progress') && !/ما اتبعتش/.test(card.textContent); })()`, 180000);
const upMs = Date.now() - t0;
console.log('sent from UI: ' + sent + ' in ' + (upMs / 1000).toFixed(1) + 's');
const progressSeen = await A.evaluate(`!!document.querySelector('.file-progress')`);

// --- استقبال في B: الرسالة توصل، وبعدين تنزيل ---
const arrived = await waitFor(B, `[...document.querySelectorAll('.file-card')].length > 0`, 60000);
console.log('arrived at B: ' + arrived);
const cardText = await B.evaluate(`(() => { const c=document.querySelector('.file-card'); return c ? c.innerText.replace(/\\n/g,' | ') : ''; })()`);
console.log('B card: ' + cardText);
const t1 = Date.now();
await B.evaluate(`(() => { const c=document.querySelector('.file-card'); const b=c && c.querySelector('.file-actions .btn'); if(b){ b.click(); return true; } return false; })()`);
const toastText = await B.evaluate(`(() => { const t=document.querySelector('#toast, .toast'); return t ? t.innerText.trim().slice(0,60) : ''; })()`);
console.log('toast after click: ' + JSON.stringify(toastText));
let file = null;
for (let i = 0; i < 400; i++) {
  const files = readdirSync(DL).filter(f => !f.endsWith('.crdownload'));
  if (files.length) { file = join(DL, files[0]); break; }
  await sleep(250);
}
const downMs = Date.now() - t1;
if (file) {
  const h = sha(file);
  const size = statSync(file).size;
  console.log('downloaded: ' + size + ' bytes in ' + (downMs / 1000).toFixed(1) + 's, sha256 ' + h.slice(0, 16) + '… (original ' + sha(APK).slice(0, 16) + '…)');
  console.log('identical: ' + (h === sha(APK)));
} else {
  console.log('download: no file landed in ' + (downMs / 1000).toFixed(1) + 's');
  const ev = (global.__ev || []).filter(e => /download|Log\.entry|console/.test(e)).slice(-8);
  console.log('events: ' + JSON.stringify(ev, null, 1));
  const state = await B.evaluate(`(() => { const c=document.querySelector('.file-card'); return { card: c ? c.innerText.replace(/\\n/g,' | ') : null, btns: c ? [...c.querySelectorAll('button')].map(b=>b.textContent.trim()) : [] }; })()`);
  console.log('B state: ' + JSON.stringify(state));
}
console.log('progress bar visible during send: ' + progressSeen);
try { chrome.kill('SIGKILL'); } catch (e) {}
try { server.kill('SIGTERM'); } catch (e) {}
process.exit(0);
