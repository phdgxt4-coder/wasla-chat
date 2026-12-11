import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
export const BASE = 'http://127.0.0.1:5610';
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => existsSync(p));
export function connect(url) { const ws = new WebSocket(url); let id = 0; const pend = new Map(); const evs = [];
  ws.on('message', m => { const d = JSON.parse(String(m)); if (d.method === 'Runtime.exceptionThrown') evs.push(d); if (d.id && pend.has(d.id)) { const { res, rej } = pend.get(d.id); pend.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); } });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method, params })); return new Promise((res, rej) => pend.set(i, { res, rej })); };
  const evaluate = async x => { const rr = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (rr.exceptionDetails) return { __err: String((rr.exceptionDetails.exception && rr.exceptionDetails.exception.description) || '').slice(0, 300) }; return rr.result.value; };
  const shot = async (dir, n) => { const rr = await send('Page.captureScreenshot', { format: 'png' }); const p = join(dir, n + '.png'); writeFileSync(p, Buffer.from(rr.data, 'base64')); return p; };
  return { opened, send, evaluate, shot, evs }; }
export async function openBrowser(a, dir, tag) {
  const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0', '--user-data-dir=' + join(dir, 'c' + tag), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((res, rej) => { let e = ''; proc.stderr.on('data', d => { e += d; const m = e.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) res(m[1]); }); setTimeout(() => rej(new Error('browser')), 20000).unref(); });
  const dev = wsUrl.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '');
  const ver = await (await fetch(dev + '/json/version')).json();
  const b = connect(ver.webSocketDebuggerUrl); await b.opened;
  const t = await b.send('Target.createTarget', { url: 'about:blank' }); await sleep(300);
  const list = await (await fetch(dev + '/json/list')).json();
  const c = connect(list.find(x => x.id === t.targetId).webSocketDebuggerUrl); await c.opened;
  await c.send('Page.enable'); await c.send('Runtime.enable');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: a.cookie.split('=')[1], url: BASE + '/', path: '/' });
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await c.send('Page.navigate', { url: BASE + '/?tab=games' });
  await sleep(9000);
  for (let i = 0; i < 5; i++) { const lk = await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')"); if (lk) await c.evaluate(`(() => { const i = document.getElementById('unlockPass'); if (i) { i.value = ${JSON.stringify(a.PASS)}; i.dispatchEvent(new Event('input', { bubbles: true })); } const g = document.getElementById('unlockGo'); if (g) g.click(); })()`); await sleep(1200); }
  c.proc = proc;
  return c;
}
export async function openFarm(c) {
  // بنحمّل ملف اللعبة وبنفتحه على طول، مش بنستنى كارت الجريد
  await c.evaluate("(() => { if (window.WaslaBustan) { window.WaslaBustan.open(); return true; } const s = document.createElement('script'); s.src = '/games/bustan/farm.js'; document.head.appendChild(s); return false; })()");
  await sleep(2500);
  await c.evaluate("(() => { if (window.WaslaBustan) window.WaslaBustan.open(); })()");
  await sleep(3500);
  return c.evaluate("(() => !!document.querySelector('#btRoot'))()");
}
export const T = t => `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => (x.textContent || '').trim() === ${JSON.stringify(t)}); if (b) { b.click(); return true; } return false; })()`;
export const Tpre = p => `(() => { const b = Array.from(document.querySelectorAll('button')).find(x => (x.textContent || '').trim().startsWith(${JSON.stringify(p)})); if (b) { b.click(); return true; } return false; })()`;
export const brief = async (a) => { const s = await (await fetch(BASE + '/api/games/bustan/state', { headers: { Cookie: a.cookie } })).json(); const f = s.farm || {}; return { coins: f.coins, xp: f.xp, level: f.level, stored: f.storageUsed, tiles: (f.tiles || []).map(t => t.c ? t.c + (t.w ? '*' : '') : '-').join(','), rev: f.revision }; };
