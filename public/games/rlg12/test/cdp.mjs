// مساعد صغير لكروم بدون أي مكتبة: بيشغّل كروم على بورت، بيفتح صفحة، بينفّذ جافاسكريبت، وبياخد سكرين شوت.
// A tiny Chrome DevTools Protocol helper with no dependencies beyond `ws`: open a page, evaluate JS,
// screenshot at a given viewport. Used by the viewport audit and the browser smoke test.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

export function chromeBin() {
  return process.env.CHROME_BIN || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/google-chrome-stable']
    .find(p => existsSync(p));
}

export async function launch(opts = {}) {
  const bin = chromeBin();
  if (!bin) throw new Error('no chrome');
  const port = opts.port || (51000 + Math.floor(Math.random() * 2000));
  const dir = mkdtempSync(join(tmpdir(), 'rlg-chrome-'));
  const args = [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
    '--disable-dev-shm-usage', '--hide-scrollbars', '--mute-audio',
    '--remote-debugging-port=' + port, '--user-data-dir=' + dir, 'about:blank',
  ];
  const proc = spawn(bin, args, { stdio: ['ignore', 'ignore', 'ignore'] });

  let wsUrl = '';
  for (let i = 0; i < 80; i++) {
    await new Promise(r => setTimeout(r, 120));
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/json/version');
      const j = await res.json();
      if (j && j.webSocketDebuggerUrl) { wsUrl = j.webSocketDebuggerUrl; break; }
    } catch (e) { /* لسه بيقوم */ }
  }
  if (!wsUrl) { try { proc.kill('SIGKILL'); } catch (e) {} throw new Error('chrome did not start'); }

  const ws = new WebSocket(wsUrl, { perMessageDeflate: false, maxPayload: 256 * 1024 * 1024 });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });

  let id = 0;
  const pending = new Map();
  ws.on('message', raw => {
    let m; try { m = JSON.parse(String(raw)); } catch (e) { return; }
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
    }
  });
  function send(method, params, sessionId) {
    const mid = ++id;
    return new Promise((res, rej) => {
      pending.set(mid, { res, rej });
      ws.send(JSON.stringify({ id: mid, method, params: params || {}, sessionId }));
    });
  }

  const targets = await send('Target.getTargets');
  let page = (targets.targetInfos || []).find(t => t.type === 'page');
  if (!page) {
    const created = await send('Target.createTarget', { url: 'about:blank' });
    page = { targetId: created.targetId };
  }
  const attached = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  const sid = attached.sessionId;
  await send('Page.enable', {}, sid);
  await send('Runtime.enable', {}, sid);

  async function viewport(width, height, mobile) {
    await send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile: !!mobile,
      screenWidth: width, screenHeight: height,
    }, sid);
  }
  async function goto(url) {
    await send('Page.navigate', { url }, sid);
    await new Promise(r => setTimeout(r, 350));
  }
  async function evaluate(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sid);
    if (r && r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception || {}).description);
    return r && r.result ? r.result.value : undefined;
  }
  async function shot(path) {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sid);
    writeFileSync(path, Buffer.from(r.data, 'base64'));
    return path;
  }
  async function wait(ms) { await new Promise(r => setTimeout(r, ms)); }
  async function close() {
    try { ws.close(); } catch (e) {}
    try { proc.kill('SIGKILL'); } catch (e) {}
    try { rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  }
  return { send, sid, viewport, goto, evaluate, shot, wait, close };
}
