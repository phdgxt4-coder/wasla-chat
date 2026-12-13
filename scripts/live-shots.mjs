import puppeteer from 'puppeteer-core';
import { readFileSync, mkdirSync } from 'node:fs';
const OUT = process.env.SHOT_DIR || '/tmp/live';
mkdirSync(OUT, { recursive: true });
const U = readFileSync('/home/sandbox/.vault/wasla-live-test-account-870e8f/username', 'utf8').trim();
const P = readFileSync('/home/sandbox/.vault/wasla-live-test-account-870e8f/password', 'utf8').trim();
const S = 'https://wasla-chat-production.up.railway.app';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--hide-scrollbars'] });
const p = await br.newPage();
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const shot = async n => { await p.evaluate(async () => { await Promise.all(Array.from(document.images).map(i => i.decode ? i.decode().catch(() => {}) : null)); }).catch(() => {}); await sleep(400); await p.screenshot({ path: OUT + '/' + n + '.png' }); console.log('shot', n); };
try {
  await p.goto(S + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForSelector('#splash', { hidden: true, timeout: 30000 }).catch(() => {});
  await sleep(1500);
  await shot('live-01-entry');
  const has = await p.evaluate(() => !!document.querySelector('#aUser'));
  if (!has) { console.log('no login inputs'); } else {
    await p.type('#aUser', U);
    await p.type('#aPass', P);
    await p.evaluate(() => document.querySelector('#aGo').click());
    await sleep(6000);
    if (await p.evaluate(() => { const x = document.querySelector('#unlockPass'); return !!(x && x.offsetParent); })) {
      await p.type('#unlockPass', P);
      await p.evaluate(() => document.querySelector('#unlockGo').click());
      await sleep(5000);
    }
    await p.evaluate(() => { const x = document.querySelector('#recDone'); if (x && x.offsetParent && !x.disabled) x.click(); }).catch(() => {});
    await sleep(2000);
    await p.waitForFunction('!!window.WaslaApp', { timeout: 25000 }).catch(() => {});
    await shot('live-02-chats');
    for (const [tab, name] of [['explore', 'live-03-explore'], ['games', 'live-04-games'], ['me', 'live-05-me'], ['settings', 'live-06-settings']]) {
      await p.evaluate(t => window.WaslaApp.showTab(t), tab).catch(() => {});
      await sleep(2600);
      await shot(name);
    }
  }
} catch (e) { console.log('ERR ' + String(e).slice(0, 200)); }
await br.close();
