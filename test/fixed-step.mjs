// اللعبة لازم تجري بسرعة الوقت الحقيقي حتى لو الجهاز بيرسم فريم كل ٢٠٠ مللي.
// بنحكم على سرعة اللعبة من ساعتها هي (state().time) مش من ساعة الحيط، وبنغيّر سرعة الفريمات بنفسنا
// عشان الاختبار مايبقاش معتمد على كرت الشاشة بتاع الماكينة اللي بيشغله.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import Database from 'better-sqlite3';
const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => existsSync(p));
const DATA_DIR = mkdtempSync(join(tmpdir(), 'fixed-'));
const PORT = 55000 + Math.floor(Math.random() * 120);
const BASE = 'http://127.0.0.1:' + PORT;
const PASS = 'test1234pass';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise(r => { let o = ''; server.stdout.on('data', d => { o += d; if (o.includes('شغالة')) r(); }); setTimeout(r, 15000); });
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'fix1', name: 'fix1', password: PASS, email: 'fix1@test.local' }) });
const ck = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
const db = new Database(join(DATA_DIR, 'wasla.db'));
db.prepare('UPDATE users SET must_verify = 0, email_at = ?').run(Date.now());
try { db.prepare('UPDATE greetings SET played_at = ?').run(Date.now()); } catch (e) {}
db.close();
function connect(url) { const ws = new WebSocket(url); let id = 0; const pend = new Map();
  ws.on('message', m => { const d = JSON.parse(String(m)); if (d.id && pend.has(d.id)) { const { res, rej } = pend.get(d.id); pend.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); } });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method, params })); return new Promise((res, rej) => pend.set(i, { res, rej })); };
  const evaluate = async x => { const rr = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (rr.exceptionDetails) throw new Error(String((rr.exceptionDetails.exception && rr.exceptionDetails.exception.description) || '').slice(0, 200)); return rr.result.value; };
  return { opened, send, evaluate }; }
const proc = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0', '--user-data-dir=' + join(DATA_DIR, 'c1'), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => { let e = ''; proc.stderr.on('data', d => { e += d; const m = e.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) res(m[1]); }); setTimeout(() => rej(new Error('browser')), 20000).unref(); });
const dev = wsUrl.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '');
const ver = await (await fetch(dev + '/json/version')).json();
const b = connect(ver.webSocketDebuggerUrl); await b.opened;
const t = await b.send('Target.createTarget', { url: 'about:blank' }); await sleep(300);
const list = await (await fetch(dev + '/json/list')).json();
const c = connect(list.find(x => x.id === t.targetId).webSocketDebuggerUrl); await c.opened;
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Network.setCookie', { name: 'wasla_sid', value: ck.split('=')[1], url: BASE + '/', path: '/' });
await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
// بنتحكم في سرعة الفريمات بنفسنا
const FRAME_HOOK = "(() => { if (window.__frameHook) return; window.__frameHook = 1; window.__fm = 16; window.__frames = 0; const real = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = cb => setTimeout(() => real(ts => { window.__frames++; cb(ts); }), window.__fm); })()";
async function openCard(name) {
  await c.send('Page.navigate', { url: BASE + '/?tab=games' });
  await sleep(6000);
  for (let i = 0; i < 5; i++) { const lk = await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')"); if (lk) await c.evaluate(`(() => { const i = document.getElementById('unlockPass'); if (i) { i.value = ${JSON.stringify(PASS)}; i.dispatchEvent(new Event('input', { bubbles: true })); } const g = document.getElementById('unlockGo'); if (g) g.click(); })()`); await sleep(1200); }
  await c.evaluate(FRAME_HOOK);
  await c.evaluate(`(() => { const b = Array.from(document.querySelectorAll('#gamesGrid .game-card')).find(x => (x.querySelector('b').textContent || '').trim() === ${JSON.stringify(name)}); if (b) b.click(); })()`);
  await sleep(3500);
}
async function rate(exprTime, fm, ms) {
  await c.evaluate(`window.__fm = ${fm}`);
  const t0 = await c.evaluate(exprTime);
  const w0 = Date.now();
  await sleep(ms);
  const t1 = await c.evaluate(exprTime);
  const real = (Date.now() - w0) / 1000;
  return { game: Math.abs(t1 - t0), real, rate: Math.abs(t1 - t0) / real };
}
// ---------- FC ----------
await openCard('FC 1/2');
// FC تقيل على السوفتوير ريندرر (فريم في الثانية)، فالمعيار هنا: كل فريم بيعوّض الوقت اللي فات
// لحد سقف ربع ثانية. ده اللي بيخلي اللعبة حقيقية على أي جهاز بيرسم ٤ فريمات في الثانية أو أكتر.
async function catchUp(ms) {
  await c.evaluate("window.__fm = 16");
  const t0 = await c.evaluate("window.WaslaFootball.state().time");
  const f0 = await c.evaluate("window.__frames");
  const w0 = Date.now();
  await sleep(ms);
  const t1 = await c.evaluate("window.WaslaFootball.state().time");
  const f1 = await c.evaluate("window.__frames");
  const real = (Date.now() - w0) / 1000;
  const frames = Math.max(1, f1 - f0);
  const per = real / frames;
  return { game: Math.abs(t1 - t0), real, frames, per, want: Math.min(0.25, per) * frames };
}
const fcA = await catchUp(4000);
console.log('fc', JSON.stringify(fcA));
ok(Math.abs(fcA.game - fcA.want) <= Math.max(0.06, fcA.want * 0.15), 'FC بيعوّض كل فريم لسقف ربع ثانية: ' + fcA.game.toFixed(2) + ' ثانية لعب مقابل ' + fcA.want.toFixed(2) + ' متوقعة (' + fcA.frames + ' فريم، ' + (fcA.per * 1000).toFixed(0) + ' مللي للفريم)');
ok(fcA.game > fcA.frames * 0.2, 'FC مابقاش بيفقد الوقت بين الفريمات: ' + (fcA.game / fcA.frames).toFixed(3) + ' ثانية لكل فريم');
// ---------- RC ----------
await openCard('RC 1/2');
await c.evaluate("(() => { const b = document.querySelector('#rcSolo'); if (b) b.click(); })()");
await sleep(5000);
await c.evaluate("window.WaslaRace.drive({ gas: 1, brake: 0, steer: 0 })");
const rcFast = await rate("window.WaslaRace.state().time", 16, 4000);
const rcSlow = await rate("window.WaslaRace.state().time", 200, 4000);
console.log('rc', JSON.stringify({ rcFast, rcSlow }));
ok(rcFast.rate > 0.85, 'RC بيمشي بوقت حقيقي بفريمات سريعة: ' + rcFast.rate.toFixed(2) + '×');
ok(rcSlow.rate > 0.85, 'RC بيمشي بوقت حقيقي وفريماته بطيئة (٢٠٠ مللي): ' + rcSlow.rate.toFixed(2) + '×');
try { proc.kill(); } catch (e) {} try { server.kill(); } catch (e) {}
console.log(fails ? 'FAILURES: ' + fails : 'fixed-step: ok');
process.exit(fails ? 1 : 0);
