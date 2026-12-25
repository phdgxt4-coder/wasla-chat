import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { completeTestGreetings } from '../test/greeting-fixture.mjs';
const ROOT = process.cwd(); const OUT = process.env.SHOT_DIR || '/downloads/probe'; mkdirSync(OUT, { recursive: true });
const PORT = 57400, BASE = `http://127.0.0.1:${PORT}`, PASS = 'test1234pass';
const DATA = mkdtempSync(join(tmpdir(), 'wasla-lay-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: DATA, UPLOAD_DIR: join(DATA, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
const srv = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise(r => { let o = ''; srv.stdout.on('data', d => { o += d; if (o.includes('شغالة')) r(); }); srv.stderr.on('data', d => { o += d; }); });
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'layprobe', email: 'lay@test.local', name: 'أحمد', password: PASS }) });
completeTestGreetings(DATA);
const ck = (r.headers.getSetCookie() || []).map(c => c.split(';')[0]).find(c => c.startsWith('wasla_sid='));
const [n, v] = ck.split('=');
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--hide-scrollbars'] });
const p = await br.newPage();
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.setCookie({ name: n, value: v, domain: '127.0.0.1', path: '/' });
await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('#splash', { hidden: true, timeout: 25000 }).catch(() => {});
await sleep(900);
if (await p.evaluate(() => { const x = document.querySelector('#unlockPass'); return !!(x && x.offsetParent); })) { await p.type('#unlockPass', PASS); await p.evaluate(() => document.querySelector('#unlockGo').click()); await sleep(2500); }
await p.evaluate(() => { const x = document.querySelector('#recDone'); if (x && x.offsetParent && !x.disabled) x.click(); }); await sleep(1200);
await p.evaluate(() => { const x = document.querySelector('#greetDone, #greetGo'); if (x && x.offsetParent) x.click(); }).catch(() => {}); await sleep(800);
await p.evaluate(() => { const ng = document.querySelector('#nameGate'); if (ng && !ng.classList.contains('hidden')) { const i = document.querySelector('#ngName'); if (i) i.value = 'أحمد'; const g = document.querySelector('#ngGo'); if (g) g.click(); } }); await sleep(1200);
await p.waitForFunction('!!window.WaslaApp', { timeout: 20000 }).catch(() => {});
const entered = await p.evaluate(() => { const g = document.getElementById('gamesBtn'); if (g) { g.click(); return true; } return false; });
console.log('gamesBtn clicked:', entered);
await sleep(3000);
const geo = await p.evaluate(() => {
  const nav = document.querySelector('.nav, #nav, nav');
  const pane = document.getElementById('paneGames');
  const grid = document.querySelector('#gamesGrid');
  const cards = document.querySelectorAll('#gamesGrid .game-card');
  const last = cards[cards.length - 1];
  const cs = el => el ? getComputedStyle(el) : null;
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height) }; };
  return {
    navBox: box(nav), navH: nav ? Math.round(nav.getBoundingClientRect().height) : null,
    paneOverflow: pane ? cs(pane).overflowY : null, panePadBottom: pane ? cs(pane).paddingBottom : null,
    paneBox: box(pane), paneScrollH: pane ? pane.scrollHeight : null, paneClientH: pane ? pane.clientHeight : null,
    gridPadBottom: grid ? cs(grid).paddingBottom : null,
    lastCard: box(last),
    chatEmptyParent: (() => { const e = document.querySelector('#paneChat .empty-list'); if (!e) return 'none'; const par = e.parentElement; const c = getComputedStyle(par); return { tag: par.tagName, cls: par.className, display: c.display, justify: c.justifyContent, align: c.alignItems, dir: c.flexDirection, h: Math.round(par.getBoundingClientRect().height) }; })()
  };
});
console.log(JSON.stringify(geo, null, 1));
// scroll games to the very bottom
await p.evaluate(() => {
  const pane = document.getElementById('paneGames');
  let sc = pane;
  while (sc && sc !== document.body && sc.scrollHeight <= sc.clientHeight + 4) sc = sc.parentElement;
  const target = sc || document.scrollingElement;
  target.scrollTop = 99999;
  window.scrollTo(0, 99999);
});
await sleep(1200);
await p.screenshot({ path: OUT + '/games-bottom.png' });
console.log('shot bottom');
await br.close(); srv.kill('SIGTERM');
