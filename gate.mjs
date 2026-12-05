import puppeteer from 'puppeteer-core';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
const B = 'http://localhost:3100';
const PW = readFileSync('/tmp/tpw.keep', 'utf8').trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const out = {};
const u = 'zz_gate_' + Math.random().toString(36).slice(2, 5);

// 1) create an account the normal way, then pretend it is an old one with no name
const r = await fetch(B + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, name: 'اسم مبدئي', password: PW }) });
out.signup = r.status;
const ck = ((r.headers.getSetCookie ? r.headers.getSetCookie() : [])[0] || '').split(';')[0];
const db = new Database('/tmp/wl-data/wasla.db');
db.prepare('UPDATE users SET named = 0 WHERE username = ?').run(u);
out.dbNamed = db.prepare('SELECT named FROM users WHERE username = ?').get(u).named;
db.close();

const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
try {
  const p = await br.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  p.on('pageerror', e => { out.err = (out.err || []).concat(e.message.slice(0, 140)); });
  const [n, v] = ck.split('=');
  await p.setCookie({ name: n, value: v, domain: 'localhost', path: '/' });
  await p.goto(B, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#splash', { hidden: true, timeout: 20000 }).catch(() => {});
  await sleep(1200);
  if (await p.evaluate(() => { const x = document.querySelector('#unlockPass'); return !!(x && x.offsetParent); })) {
    await p.type('#unlockPass', PW); await p.evaluate(() => document.querySelector('#unlockGo').click()); await sleep(2500);
  }
  await p.evaluate(() => { const x = document.querySelector('#recDone'); if (x && x.offsetParent) x.click(); });
  await sleep(1500);
  out.gate = await p.evaluate(() => { const g = document.getElementById('nameGate'); return { shown: !!g && !g.classList.contains('hidden'), title: (document.getElementById('ngTitle') || {}).textContent }; });
  await p.screenshot({ path: '/tmp/e2e/gate.png' });
  // it cannot be skipped: Escape and a click on the backdrop keep it open
  await p.keyboard.press('Escape'); await sleep(400);
  await p.mouse.click(195, 30); await sleep(400);
  out.stillOpen = await p.evaluate(() => !document.getElementById('nameGate').classList.contains('hidden'));
  // empty submit shows the Arabic error
  await p.evaluate(() => document.getElementById('ngGo').click()); await sleep(600);
  out.emptyErr = await p.evaluate(() => document.getElementById('ngErr').textContent.trim());
  await p.type('#ngName', 'أحمد');
  await p.evaluate(() => document.getElementById('ngGo').click()); await sleep(2000);
  out.after = await p.evaluate(() => ({ gateHidden: document.getElementById('nameGate').classList.contains('hidden'), acctName: (document.getElementById('acctName') || {}).textContent, savedBtn: !!document.getElementById('savedOpen') }));
  const me = await (await fetch(B + '/api/me', { headers: { cookie: ck } })).json();
  out.server = { name: me.user.name, named: me.user.named };
} catch (e) { out.error = String(e).slice(0, 300); }
await br.close();
await fetch(B + '/api/account', { method: 'DELETE', headers: { cookie: ck, 'content-type': 'application/json' }, body: JSON.stringify({ password: PW }) });
console.log(JSON.stringify(out, null, 1));
