// أدوات الرسم في «ارسم وخمّن» على شاشة تليفون حقيقية: لمس مش ماوس.
// كل أداة بتتجرّب جوه الجولة: ألوان، سُمكات، ممحاة بتمسح فعلًا، دهان، تراجع وإعادة، ومسح بتأكيد.
// والفولة ما بتضيعش وما بترجعش للصفر لما نستعمل أداة.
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
  console.log('draw-guess-tools: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-dg-tools-'));
const PASS = 'test1234pass';
const PORT = 49500 + Math.floor(Math.random() * 300);
const BASE = 'http://127.0.0.1:' + PORT;
const SHOTS = process.env.DG_SHOT_DIR || '';
let server = null, chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('draw-guess-tools: timed out'); process.exit(1); }, 200000);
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
function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0',
      '--user-data-dir=' + join(DATA_DIR, 'chrome'), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    chrome.stderr.on('data', d => { err += d; const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) resolve(m[1]); });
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
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); if (d.error) p.rej(new Error(d.error.message)); else p.res(d.result); }
  });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method, params })); return new Promise((res, rej) => pending.set(i, { res, rej })); };
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('page script failed: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ''));
    return r.result.value;
  };
  return { opened, send, evaluate, exceptions };
}
async function waitFor(c, expr, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) { if (await c.evaluate(expr).catch(() => false)) return true; await sleep(150); }
  return false;
}
async function signup(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, email: String(name) + '@test.local', name: name, password: PASS }) });
  assert.equal(r.status, 201, 'account created');
  completeTestGreetings(DATA_DIR);
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  assert.ok(m, 'session');
  return m[0];
}

// لمسة إصبع حقيقية: touchStart ثم مشاوير ثم touchEnd (كروم بيحوّلها لـpointer events)
async function fingerDraw(c, box, from, to, steps) {
  const x0 = box.x + box.w * from[0], y0 = box.y + box.h * from[1];
  const x1 = box.x + box.w * to[0], y1 = box.y + box.h * to[1];
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
  const n = steps || 8;
  for (let i = 1; i <= n; i++) {
    const x = x0 + (x1 - x0) * (i / n);
    const y = y0 + (y1 - y0) * (i / n);
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
    await sleep(12);
  }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(120);
}
async function tap(c, box, at) {
  const x = box.x + box.w * at[0], y = box.y + box.h * at[1];
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 2 }] });
  await sleep(40);
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(150);
}

async function run() {
  await startServer();
  const cookie = await signup('dgtools' + Math.random().toString(36).slice(2, 6));
  const browserWs = await startChrome();
  const devBase = browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '');
  const ver = await (await fetch(devBase + '/json/version')).json();
  const b = connect(ver.webSocketDebuggerUrl); await b.opened;
  const t = await b.send('Target.createTarget', { url: 'about:blank' });
  await sleep(300);
  const list = await (await fetch(devBase + '/json/list')).json();
  const c = connect(list.find(x => x.id === t.targetId).webSocketDebuggerUrl); await c.opened;
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], url: BASE + '/', path: '/' });
  // تليفون: ٣٩٠×٨٤٤ بلمس
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await c.send('Page.navigate', { url: BASE + '/?tab=games' });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 20000), 'app opens');
  await waitFor(c, "document.querySelectorAll('#gamesGrid .game-card').length >= 3", 10000);
  await c.evaluate("(() => { const b = Array.from(document.querySelectorAll('#gamesGrid .game-card')).find(x => (x.querySelector('b').textContent || '').indexOf('ارسم') === 0); b.click(); })()");
  assert.ok(await waitFor(c, "!!window.WaslaDraw && !document.querySelector('#dgMenu').classList.contains('hidden')", 15000), 'game opens');
  // لاعب تاني على سوكيت عادي: بيدخل الغرفة وبيسكت، عشان الجولة تفضل شغالة والأدوات تتجرّب براحتها
  const cookieB = await signup('dgtoolsb' + Math.random().toString(36).slice(2, 6));
  let peer = null;
  const openPeer = () => new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/ws', { headers: { cookie: cookieB } });
    const box = { ws, msgs: [] };
    box.send = o => ws.send(JSON.stringify(o));
    box.wait = (match, ms) => new Promise((res, rej) => {
      const t0 = Date.now();
      const iv = setInterval(() => {
        const i = box.msgs.findIndex(match);
        if (i >= 0) { clearInterval(iv); res(box.msgs.splice(i, 1)[0]); return; }
        if (Date.now() - t0 > (ms || 8000)) { clearInterval(iv); rej(new Error('peer timeout')); }
      }, 60);
      iv.unref();
    });
    ws.on('message', raw => { let m = null; try { m = JSON.parse(String(raw)); } catch (e) { return; } if (m && m.type) box.msgs.push(m); });
    ws.on('open', () => resolve(box));
    ws.on('error', reject);
  });

  // الغرفة بتختار الراسم عشوائي، فبنعيد المحاولة لحد ما اللاعب اللي في المتصفح يبقى هو الراسم
  let myTurn = false;
  for (let attempt = 0; attempt < 6 && !myTurn; attempt++) {
    if (!peer) peer = await openPeer();
    await c.evaluate("document.querySelector('#dgOnline').click()");
    await c.evaluate("document.querySelector('#dgCreate').click()");
    assert.ok(await waitFor(c, "!!window.WaslaDgNet && window.WaslaDgNet.state().code.length === 4", 12000), 'room created');
    const code = await c.evaluate("window.WaslaDgNet.state().code");
    peer.send({ type: 'dg:join', code });
    await peer.wait(m => m.type === 'dg:room' && m.players.length === 2, 8000).catch(() => null);
    await sleep(300);
    await c.evaluate("document.querySelector('#dgStart').click()");
    const turn = await peer.wait(m => m.type === 'dg:turn', 10000).catch(() => null);
    const me = await c.evaluate("window.WaslaDgNet.state().me");
    if (turn && turn.drawer === me) myTurn = true;
    else {
      await c.evaluate("window.WaslaDgNet.send({ type: 'dg:leave' })");
      await sleep(300);
      await c.evaluate("window.WaslaDraw.state(); window.WaslaDraw.close(); window.WaslaDraw.open();");
      await waitFor(c, "!!window.WaslaDraw && !document.querySelector('#dgMenu').classList.contains('hidden')", 15000);
    }
  }
  ok(myTurn, 'the browser player is the drawer in a live online room');
  assert.ok(await waitFor(c, "window.WaslaDraw.state().phase === 'choose'", 10000), 'the word choices are up');
  await c.evaluate("document.querySelector('#dgWords button').click()");
  await sleep(600);
  const st0 = await c.evaluate("window.WaslaDraw.state()");
  ok(st0.phase === 'draw' && st0.isDrawer, 'the drawing round is live');

  // الأدوات ظاهرة وبمقاس إصبع
  ok(await c.evaluate("!document.querySelector('#dgTools').classList.contains('hidden')"), 'the tool bar is visible for the drawer');
  const toolBox = await c.evaluate("(() => { const r = document.querySelector('#dgTools').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom }; })()");
  const canvasBox = await c.evaluate("(() => { const r = document.querySelector('#dgCanvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()");
  ok(toolBox.bottom <= 844 && toolBox.h > 60, 'the tool bar sits inside the phone screen: ' + Math.round(toolBox.h) + 'px tall');
  ok(toolBox.y >= canvasBox.y + canvasBox.h - 1, 'the tool bar does not cover the drawing area');
  const swatches = await c.evaluate("document.querySelectorAll('#dgTools [data-color]').length");
  ok(swatches >= 12, 'a real palette, not two swatches: ' + swatches + ' colours');
  const sizes = await c.evaluate("document.querySelectorAll('#dgTools [data-size]').length");
  ok(sizes >= 4, 'several brush sizes with visible dots: ' + sizes);
  const touchTargets = await c.evaluate("(() => { const out = []; for (const el of document.querySelectorAll('#dgTools button')) { const r = el.getBoundingClientRect(); out.push([Math.round(r.width), Math.round(r.height)]); } return out; })()");
  ok(touchTargets.every(([w, h]) => h >= 24), 'every tool button is big enough for a finger: ' + JSON.stringify(touchTargets.slice(0, 6)));

  // الممحاة والدهان لازم يتفرقوا من غير ما تقرا حاجة: شكل مختلف ولون حالة مختلف
  const shapes = await c.evaluate("(() => { const g = id => document.querySelector('#' + id + ' svg').innerHTML; return { er: g('dgEraser'), fill: g('dgFill') }; })()");
  ok(shapes.er !== shapes.fill, 'the eraser and the fill icons are different drawings');
  ok(shapes.fill.indexOf('c3.6 4.3 6 7.4 6 10') >= 0 && shapes.er.indexOf('M4.5 16.2 13 7.7') >= 0, 'fill is a droplet and the eraser is a block, not two look-alike outlines');
  const tones = await c.evaluate("(() => ({ er: document.querySelector('#dgEraser').className, fill: document.querySelector('#dgFill').className }))()");
  ok(tones.er.indexOf('dg-red') >= 0 && tones.fill.indexOf('dg-blue') >= 0, 'each one has its own accent colour at a glance: ' + JSON.stringify(tones));

  // مسافة الأمان: الشريط مايلزقش في آخر الشاشة، والقاعدة فيها env(safe-area-inset-bottom)
  // المهم مسافة الأزرار نفسها من آخر الشاشة، مش حافة الصندوق
  const gapToBottom = await c.evaluate("Math.round(844 - document.querySelector('#dgTools .dg-row2').getBoundingClientRect().bottom)");
  ok(gapToBottom >= 12, 'the buttons keep a real gap from the bottom edge: ' + gapToBottom + 'px');
  const safeCss = await c.evaluate("Array.from(document.styleSheets).flatMap(s => { try { return Array.from(s.cssRules).map(r => r.cssText); } catch (e) { return []; } }).filter(t => t.indexOf('.dg-tools') >= 0).join(' ')");
  ok(safeCss.indexOf('env(safe-area-inset-bottom') >= 0, 'the tool row pads for the home indicator on real phones');

  // ١) رسم بالإصبع
  const before = await c.evaluate("window.WaslaDraw.state().left");
  await fingerDraw(c, canvasBox, [0.25, 0.35], [0.75, 0.35], 10);
  const st1 = await c.evaluate("window.WaslaDraw.state()");
  ok(st1.strokes === 1, 'one finger stroke drew exactly one stroke: ' + st1.strokes);
  const ink = await c.evaluate("window.WaslaDraw.corepixel(0.5, 0.35)");
  ok(ink[3] > 200, 'the stroke is really on the canvas (alpha ' + ink[3] + ')');

  // ٢) لون تاني
  await c.evaluate("(() => { const b = document.querySelectorAll('#dgTools [data-color]')[4]; b.click(); })()");
  const t1 = await c.evaluate("window.WaslaDraw.state().tool");
  ok(t1.color === '#e03131', 'picking a colour changes the tool: ' + t1.color);
  await fingerDraw(c, canvasBox, [0.25, 0.5], [0.75, 0.5], 10);
  const red = await c.evaluate("window.WaslaDraw.corepixel(0.5, 0.5)");
  ok(red[0] > 180 && red[1] < 90, 'the new colour is on the canvas: rgb(' + red.slice(0, 3).join(',') + ')');

  // ٣) سُمك
  await c.evaluate("(() => { document.querySelectorAll('#dgTools [data-size]')[3].click(); })()");
  const t2 = await c.evaluate("window.WaslaDraw.state().tool");
  ok(t2.size >= 22, 'a thicker brush can be chosen: ' + t2.size);
  await fingerDraw(c, canvasBox, [0.3, 0.62], [0.7, 0.62], 8);
  const thick = await c.evaluate("(() => { const p = window.WaslaDraw; let n = 0; for (let i = 0; i < 40; i++) { const px = p.corepixel(0.5, 0.60 + i * 0.001); if (px[3] > 120) n++; } return n; })()");
  ok(thick > 4, 'the thick stroke is visibly wider: ' + thick + ' sampled rows');

  // ٤) ممحاة بتمسح فعلًا (مش بترسم أبيض فوق الخط)
  await c.evaluate("document.querySelector('#dgEraser').click()");
  ok(await c.evaluate("window.WaslaDraw.state().tool.eraser === true"), 'the eraser tool is on');
  await fingerDraw(c, canvasBox, [0.35, 0.35], [0.65, 0.35], 10);
  const erased = await c.evaluate("window.WaslaDraw.corepixel(0.5, 0.35)");
  ok(erased[3] < 40, 'the eraser cleared the pixels instead of painting over them (alpha ' + erased[3] + ')');
  const stillThere = await c.evaluate("window.WaslaDraw.corepixel(0.28, 0.35)");
  ok(stillThere[3] > 200, 'the rest of the stroke survived the eraser');

  // ٥) دهان
  await c.evaluate("(() => { document.querySelectorAll('#dgTools [data-color]')[9].click(); document.querySelector('#dgFill').click(); })()");
  ok(await c.evaluate("window.WaslaDraw.state().tool.fill === true"), 'the fill tool is on');
  await tap(c, canvasBox, [0.12, 0.12]);
  const filled = await c.evaluate("window.WaslaDraw.corepixel(0.12, 0.12)");
  ok(filled[3] > 200 && filled[2] > 150, 'the fill covered the area with the chosen colour: rgb(' + filled.slice(0, 3).join(',') + ')');
  await c.evaluate("document.querySelector('#dgFill').click()");
  ok(await c.evaluate("window.WaslaDraw.state().tool.fill === false"), 'the fill tool can be switched off again');

  // ٦) تراجع وإعادة
  const beforeUndo = await c.evaluate("window.WaslaDraw.state().strokes");
  await c.evaluate("document.querySelector('#dgUndo').click()");
  const afterUndo = await c.evaluate("window.WaslaDraw.state()");
  ok(afterUndo.strokes === beforeUndo - 1 && afterUndo.redo === 1, 'undo removed the last operation and kept it for redo');
  const undonePixel = await c.evaluate("window.WaslaDraw.corepixel(0.12, 0.12)");
  ok(undonePixel[3] < 60, 'the undone fill is gone from the canvas (alpha ' + undonePixel[3] + ')');
  await c.evaluate("document.querySelector('#dgRedo').click()");
  const afterRedo = await c.evaluate("window.WaslaDraw.state()");
  ok(afterRedo.strokes === beforeUndo && afterRedo.redo === 0, 'redo put the operation back');
  const redonePixel = await c.evaluate("window.WaslaDraw.corepixel(0.12, 0.12)");
  ok(redonePixel[3] > 200, 'the redone fill is back on the canvas');

  // ٧) المسح بيطلب تأكيد
  await c.evaluate("document.querySelector('#dgClear').click()");
  const armed = await c.evaluate("document.querySelector('#dgClear').textContent");
  ok(armed.indexOf('متأكد') >= 0, 'the clear button asks for confirmation: ' + armed);
  ok((await c.evaluate("window.WaslaDraw.state().strokes")) > 0, 'the first tap did not wipe the drawing');
  await c.evaluate("document.querySelector('#dgClear').click()");
  ok((await c.evaluate("window.WaslaDraw.state().strokes")) === 0, 'the second tap clears the canvas');
  const clearedPixel = await c.evaluate("window.WaslaDraw.corepixel(0.5, 0.35)");
  ok(clearedPixel[3] < 40, 'the canvas is really empty after clearing');

  // ٨) الفولة ما رجعتش للصفر والفولة لسه شغالة
  const after = await c.evaluate("window.WaslaDraw.state()");
  ok(after.phase === 'draw' && after.isDrawer, 'still the same round after using every tool');
  ok(after.left <= before && before - after.left < 60000, 'the timer kept counting, it did not reset (' + Math.round(before / 1000) + 's -> ' + Math.round(after.left / 1000) + 's)');
  ok(await c.evaluate("!document.querySelector('#dgTools').classList.contains('hidden')"), 'the tools are still there after all of it');

  // ٩) الرسم بالإصبع بعد كل ده لسه بيشتغل
  await fingerDraw(c, canvasBox, [0.3, 0.8], [0.7, 0.8], 8);
  ok((await c.evaluate("window.WaslaDraw.state().strokes")) === 1, 'drawing still works after the tools pass');
  const tail = await c.evaluate("window.WaslaDraw.corepixel(0.5, 0.8)");
  ok(tail[3] > 200, 'the last stroke landed on the canvas');

  // ١٠) ومفيش أخطاء ولا سكرول أفقي
  ok(c.exceptions.length === 0, 'no page exceptions: ' + c.exceptions.slice(0, 2).join(' | '));
  const overflow = await c.evaluate("document.documentElement.scrollWidth - window.innerWidth");
  ok(overflow <= 1, 'no horizontal overflow at 390px (' + overflow + ')');
  if (SHOTS) writeFileSync(join(SHOTS, 'dg-tools-390.png'), Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

  // ١١) على ٣٢٠ كمان
  await c.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  const small = await c.evaluate("document.documentElement.scrollWidth - window.innerWidth");
  ok(small <= 1, 'no horizontal overflow at 320px (' + small + ')');
  const smallTool = await c.evaluate("(() => { const r = document.querySelector('#dgTools').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()");
  ok(smallTool.w >= 300 && smallTool.h > 50, 'the tools still fit at 320px: ' + JSON.stringify(smallTool));
  // كل زرار لازم يبان كامل على ٣٢٠ من غير سحب
  const outside = await c.evaluate("(() => { const out = []; for (const el of document.querySelectorAll('#dgTools .dg-ico, #dgTools .dg-size')) { const r = el.getBoundingClientRect(); if (r.left < 0 || r.right > window.innerWidth) out.push([el.id || el.dataset.size, Math.round(r.left), Math.round(r.right)]); } return out; })()");
  ok(outside.length === 0, 'every tool button is fully on screen at 320px: ' + JSON.stringify(outside));
  if (SHOTS) writeFileSync(join(SHOTS, 'dg-tools-320.png'), Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

  try { if (peer) peer.ws.close(); } catch (e) { /* ignore */ }
  try { chrome.kill('SIGKILL'); } catch (e) { /* ignore */ }
}

run().then(async () => {
  if (chrome) chrome.kill('SIGKILL');
  if (server) server.kill('SIGTERM');
  await sleep(300);
  console.log(failures ? 'FAILURES: ' + failures : 'draw-guess-tools: ok');
  process.exit(failures ? 1 : 0);
}).catch(async e => {
  console.error('draw-guess-tools: ' + (e && e.message));
  if (chrome) chrome.kill('SIGKILL');
  if (server) server.kill('SIGTERM');
  process.exit(1);
});
