// لقطات شاشة للتطبيق على ٣٩٠px من نسخة محلية حقيقية (سيرفر + قاعدة بيانات مؤقتة).
// الاستخدام: SHOT_DIR=/tmp/shots SHOT_THEME=gold node scripts/shots.mjs [اسم الشاشة ...]
// من غير أسماء بياخد كل الشاشات. الصور بتتكتب في SHOT_DIR.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import Database from 'better-sqlite3';
import { mkdtempSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeTestGreetings } from '../test/greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find(p => existsSync(p));
const OUT = process.env.SHOT_DIR || '/tmp/shots';
const THEME = process.env.SHOT_THEME || '';
const PORT = Number(process.env.SHOT_PORT || (51000 + Math.floor(Math.random() * 900)));
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'test1234pass';
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-shots-'));
mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const WANT = process.argv.slice(2);

function startServer() {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NODE_ENV: 'development',
    };
    const server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(server); };
    server.stdout.on('data', on);
    server.stderr.on('data', on);
    server.on('exit', code => reject(new Error('server exited ' + code + ' :: ' + out.slice(-400))));
    setTimeout(() => reject(new Error('server did not start :: ' + out.slice(-400))), 25000).unref();
  });
}

async function signup(name) {
  const r = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: name, email: name + '@test.local', name, password: PASS }),
  });
  if (r.status !== 201) throw new Error('signup ' + name + ' -> ' + r.status + ' ' + (await r.text()).slice(0, 200));
  completeTestGreetings(DATA_DIR);
  const ck = (r.headers.getSetCookie() || []).map(c => c.split(';')[0]).find(c => c.startsWith('wasla_sid='));
  if (!ck) throw new Error('no session cookie for ' + name);
  return ck;
}

// دخول كامل زي مستخدم حقيقي: شاشة الفتح، القفل، بوابة الاسم، التحية.
async function enter(page, cookie, theme) {
  const [n, v] = cookie.split('=');
  await page.setCookie({ name: n, value: v, domain: '127.0.0.1', path: '/' });
  await page.goto(BASE + '/?theme=' + theme, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#splash', { hidden: true, timeout: 25000 }).catch(() => {});
  await sleep(900);
  if (await page.evaluate(() => { const x = document.querySelector('#unlockPass'); return !!(x && x.offsetParent); })) {
    await page.type('#unlockPass', PASS);
    await page.evaluate(() => document.querySelector('#unlockGo').click());
    await sleep(2500);
  }
  await page.evaluate(() => { const x = document.querySelector('#recDone'); if (x && x.offsetParent && !x.disabled) x.click(); });
  await sleep(1200);
  await page.evaluate(() => { const x = document.querySelector('#greetDone, #greetGo'); if (x && x.offsetParent) x.click(); }).catch(() => {});
  await sleep(800);
  await page.evaluate(() => {
    const ng = document.querySelector('#nameGate');
    if (ng && !ng.classList.contains('hidden')) {
      const i = document.querySelector('#ngName'); if (i) i.value = 'أحمد';
      const g = document.querySelector('#ngGo'); if (g) g.click();
    }
  });
  await sleep(1200);
  await page.waitForFunction('!!window.WaslaApp', { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => { const x = document.querySelector('#recDone'); if (x && x.offsetParent && !x.disabled) x.click(); }).catch(() => {});
  await sleep(500);
}

async function decodeImages(page) {
  await page.evaluate(async () => {
    await Promise.all(Array.from(document.images).map(i => (i.decode ? i.decode().catch(() => {}) : null)));
    window.scrollBy(0, 1); window.scrollBy(0, -1);
  }).catch(() => {});
  await sleep(300);
}

async function shot(page, name) {
  await decodeImages(page);
  if (WANT.length && !WANT.some(w => name.includes(w))) return;
  await sleep(450);
  const p = join(OUT, name + '.png');
  await page.screenshot({ path: p });
  console.log('shot ' + p);
}

async function main() {
  const server = await startServer();
  const ckA = await signup('shot_me');
  const ckB = await signup('shot_peer');
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--font-render-hinting=none'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    page.on('pageerror', e => console.log('PAGEERROR ' + String(e.message).slice(0, 160)));

    // زائر جديد: شاشة الدخول
    await page.goto(BASE + (THEME ? '/?theme=' + THEME : '/'), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#splash', { hidden: true, timeout: 25000 }).catch(() => {});
    await sleep(1500);
    await shot(page, '01-entry');

    await enter(page, ckA, THEME);
    await shot(page, '02-chats');

    // محادثة حقيقية: الطرف التاني يبعت، وأنا أبعت
    const needChat = !WANT.length || WANT.some(w => w.includes('chat'));
    if (needChat) {
    const peer = await browser.newPage();
    await peer.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await enter(peer, ckB, THEME);
    await peer.evaluate(() => window.WaslaApp.openChat('shot_me'));
    await sleep(1500);
    for (const t of ['إزيك يا صاحبي، وصلت البيت؟', 'لسه راجع من الشغل دلوقتي']) {
      await peer.evaluate(t => { const i = document.querySelector('#msgInput'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); }, t);
      await sleep(200);
      await peer.evaluate(() => document.querySelector('#sendBtn').click());
      await sleep(900);
    }
    await page.evaluate(() => window.WaslaApp.openChat('shot_peer'));
    await sleep(2000);
    for (const t of ['أهلاً! أيوه وصلت من شوية', 'تعالى نلعب حاجة بعدين']) {
      await page.evaluate(t => { const i = document.querySelector('#msgInput'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); }, t);
      await sleep(200);
      await page.evaluate(() => document.querySelector('#sendBtn').click());
      await sleep(900);
    }
    await page.evaluate(() => window.WaslaApp.showTab('chat'));
    await sleep(1200);
    await shot(page, '03-chat-thread');
    await shot(page, '04-chats-with-peer');
    }

    await page.evaluate(() => window.WaslaApp.showTab('explore'));
    await sleep(2400);
    await shot(page, '05-explore');

    await page.evaluate(() => window.WaslaApp.showTab('games'));
    await page.waitForFunction("document.querySelectorAll('#gamesGrid .game-card.has-cover').length >= 3", { timeout: 8000 }).catch(() => {});
    await sleep(2200);
    await shot(page, '06-games');
    if (process.env.SHOT_EXTRA) {
      const geo = await page.evaluate(() => {
        const pane = document.getElementById('paneGames');
        const grid = document.querySelector('#gamesGrid');
        const nav = document.querySelector('.tabbar');
        const cards = document.querySelectorAll('#gamesGrid .game-card');
        const last = cards[cards.length - 1];
        const b = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) }; };
        const cs = el => el ? getComputedStyle(el) : null;
        return { paneOverflowY: cs(pane) && cs(pane).overflowY, panePadBottom: cs(pane) && cs(pane).paddingBottom, paneScrollH: pane && pane.scrollHeight, paneClientH: pane && pane.clientHeight, gridPadBottom: grid && cs(grid).paddingBottom, navH: nav && Math.round(nav.getBoundingClientRect().height), navTop: nav && Math.round(nav.getBoundingClientRect().top), lastCard: b(last) };
      });
      console.log('GEO ' + JSON.stringify(geo));
      await page.evaluate(() => { const p = document.getElementById('paneGames'); let sc = p; while (sc && sc !== document.body && sc.scrollHeight <= sc.clientHeight + 4) sc = sc.parentElement; (sc || document.scrollingElement).scrollTop = 99999; window.scrollTo(0, 99999); });
      await sleep(1500);
      await shot(page, '06b-games-bottom');
      const geo2 = await page.evaluate(() => { const cards = document.querySelectorAll('#gamesGrid .game-card'); const last = cards[cards.length - 1]; const nav = document.querySelector('.tabbar'); const r = last.getBoundingClientRect(); return { lastBottom: Math.round(r.bottom), navTop: nav ? Math.round(nav.getBoundingClientRect().top) : null, clear: nav ? Math.round(nav.getBoundingClientRect().top - r.bottom) : null }; });
      console.log('GEO2 ' + JSON.stringify(geo2));
    }

    await page.evaluate(() => window.WaslaApp.showTab('me'));
    await sleep(2000);
    await shot(page, '07-me');

    await page.evaluate(() => window.WaslaApp.showTab('settings'));
    await sleep(1400);
    await shot(page, '08-settings');

    await page.evaluate(() => window.WaslaApp.showTab('reels'));
    await sleep(2200);
    await shot(page, '09-reels');

    // شيت حقيقي: بروفايل الطرف التاني فوق الشات
    await page.evaluate(() => { window.WaslaApp.showTab('chat'); });
    await sleep(600);
    await page.evaluate(() => window.WaslaApp.openProfile('shot_peer'));
    await sleep(1400);
    await shot(page, '10-profile-sheet');

    console.log('done -> ' + OUT);
  } finally {
    await browser.close().catch(() => {});
    server.kill('SIGTERM');
    await sleep(300);
    try { new Database(join(DATA_DIR, 'wasla.db')).close(); } catch (_) {}
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
