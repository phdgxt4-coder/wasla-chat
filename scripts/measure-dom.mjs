// قياس شجرة شاشة الألعاب في الوضع الأفقي: مين اللي بيقصّر الكروت.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { completeTestGreetings } from '../test/greeting-fixture.mjs';
const ROOT = process.cwd();
const W = Number(process.env.MW || 844), H = Number(process.env.MH || 390);
const TAB = process.env.TAB || 'games', SEL = process.env.SEL || '#gamesGrid .game-card';
const PORT = 57600 + Math.floor(Math.random() * 200), BASE = `http://127.0.0.1:${PORT}`, PASS = 'test1234pass';
const DATA = mkdtempSync(join(tmpdir(), 'wasla-measure-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: DATA, UPLOAD_DIR: join(DATA, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NODE_ENV: 'development' };
const srv = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res, rej) => { let o = ''; srv.stdout.on('data', d => { o += d; if (o.includes('شغالة')) res(); }); srv.stderr.on('data', d => { o += d; }); setTimeout(() => rej(new Error('no server: ' + o.slice(-200))), 20000).unref(); });
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'meas', email: 'meas@test.local', name: 'meas', password: PASS }) });
completeTestGreetings(DATA);
const ck = (r.headers.getSetCookie() || []).map(c => c.split(';')[0]).find(c => c.startsWith('wasla_sid='));
const [n, v] = ck.split('=');
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--hide-scrollbars'] });
const p = await br.newPage();
await p.setViewport({ width: W, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await p.setCookie({ name: n, value: v, domain: '127.0.0.1', path: '/' });
await p.goto(BASE + '/?theme=dark', { waitUntil: 'domcontentloaded' });
await sleep(2500);
const hasUnlock = await p.evaluate(() => { const u = document.getElementById('unlock'); return !!(u && !u.classList.contains('hidden')); });
if (hasUnlock) { await p.evaluate(ps => { document.querySelector('#unlockPass').value = ps; document.querySelector('#unlockGo').click(); }, PASS); await sleep(4000); }
await p.waitForFunction('!!window.WaslaApp', { timeout: 15000 }).catch(() => {});
await p.evaluate(t => { try { window.WaslaApp.showTab(t); } catch (e) {} }, TAB);
await sleep(2500);
const out = await p.evaluate((sel) => {
  const rows = [];
  const card = document.querySelector(sel);
  const desc = el => { if (!el) return 'null'; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { el: el.tagName + '.' + (el.className || '').toString().split(' ').slice(0,2).join('.'), id: el.id || '', h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top), overflow: cs.overflowY, height: cs.height, rows: cs.gridTemplateRows ? cs.gridTemplateRows.slice(0,60) : '', align: cs.alignItems, ar: cs.aspectRatio }; };
  let el = card;
  while (el && el !== document.documentElement) { rows.push(desc(el)); el = el.parentElement; }
  const grid = document.querySelector(sel);
  const g = grid ? getComputedStyle(grid) : null;
  return { cards: document.querySelectorAll(sel).length, fontSize: card ? getComputedStyle(card).fontSize : '', grid: g ? { h: grid.getBoundingClientRect().height, cols: g.gridTemplateColumns, rows: g.gridTemplateRows, autoRows: g.gridAutoRows, height: g.height, overflow: g.overflowY } : null, chain: rows };
}, SEL);
console.log(JSON.stringify(out, null, 1));
if (process.env.KIDS) {
  const info = await p.evaluate(sel => {
    const el = document.querySelector(sel); if (!el) return 'missing';
    const cs = getComputedStyle(el);
    return { parent: sel, display: cs.display, flexDir: cs.flexDirection, justify: cs.justifyContent, gap: cs.gap,
      kids: [...el.children].map(c => { const r = c.getBoundingClientRect(), k = getComputedStyle(c); return { el: c.tagName + '#' + (c.id||'') + '.' + (c.className||'').toString().split(' ').slice(0,2).join('.'), h: Math.round(r.height), top: Math.round(r.top), display: k.display, flex: k.flex, mar: k.margin, minH: k.minHeight }; }) };
  }, process.env.KIDS);
  console.log('KIDS ' + JSON.stringify(info));
}

if (process.env.LIST) {
  const sels = process.env.LIST.split(',').map(x => x.trim());
  const info = await p.evaluate(list => list.map(s => {
    const el = document.querySelector(s);
    if (!el) return { s, missing: true };
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return { s, h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top), font: cs.fontSize, pad: cs.padding, mar: cs.margin, display: cs.display, overflow: cs.overflowY };
  }), sels);
  console.log('LIST ' + JSON.stringify(info));
}

if (process.env.SHOT_DIR) {
  const { mkdirSync } = await import('node:fs');
  mkdirSync(process.env.SHOT_DIR, { recursive: true });
  await p.screenshot({ path: process.env.SHOT_DIR + '/games-' + W + 'x' + H + '-top.png' });
  await p.evaluate(() => { const w = document.querySelector('#paneGames .ex-wrap') || document.querySelector('.pane.on'); if (w) w.scrollTop = w.scrollHeight; });
  await sleep(900);
  await p.screenshot({ path: process.env.SHOT_DIR + '/games-' + W + 'x' + H + '-bottom.png' });
  const b = await p.evaluate((sel) => { const w = document.querySelector('#paneGames .ex-wrap'); const last = document.querySelector(sel); const lr = last.getBoundingClientRect(); const wr = w.getBoundingClientRect(); return { lastBottom: Math.round(lr.bottom), wrapBottom: Math.round(wr.bottom), clear: Math.round(wr.bottom - lr.bottom), scrolled: w.scrollTop, max: w.scrollHeight - w.clientHeight }; }, SEL);
  console.log('BOTTOM ' + JSON.stringify(b));
}
await br.close(); srv.kill('SIGTERM');
