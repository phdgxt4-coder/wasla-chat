// لقطات الشيتات والحوارات على ٣٩٠px من نسخة محلية.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { completeTestGreetings } from '../test/greeting-fixture.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.SHOT_DIR || '/tmp/sheet';
mkdirSync(OUT, { recursive: true });
const PORT = 53500 + Math.floor(Math.random() * 400), BASE = `http://127.0.0.1:${PORT}`, PASS = 'test1234pass';
const DATA = mkdtempSync(join(tmpdir(), 'wasla-sheet-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: DATA, UPLOAD_DIR: join(DATA, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
const srv = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise(r => { let o = ''; srv.stdout.on('data', d => { o += d; if (o.includes('شغالة')) r(); }); srv.stderr.on('data', d => { o += d; }); });
async function signup(n) { const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: n, email: n + '@test.local', name: n, password: PASS }) }); completeTestGreetings(DATA); return (r.headers.getSetCookie() || []).map(c => c.split(';')[0]).find(c => c.startsWith('wasla_sid=')); }
const ckA = await signup('sheet_me'); await signup('sheet_peer');
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars'] });
const p = await br.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const [n, v] = ckA.split('='); await p.setCookie({ name: n, value: v, domain: '127.0.0.1', path: '/' });
await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('#splash', { hidden: true, timeout: 25000 }).catch(() => {});
await sleep(1200);
await p.evaluate(() => { const x = document.querySelector('#unlockPass'); if (x && x.offsetParent) { x.value = 'test1234pass'; document.querySelector('#unlockGo').click(); } });
await sleep(2500);
await p.evaluate(() => { const x = document.querySelector('#recDone'); if (x && x.offsetParent && !x.disabled) x.click(); });
await sleep(1500);
await p.evaluate(() => { const ng = document.querySelector('#nameGate'); if (ng && !ng.classList.contains('hidden')) { document.querySelector('#ngName').value = 'أحمد'; document.querySelector('#ngGo').click(); } });
await sleep(1200);
await p.waitForFunction('!!window.WaslaApp', { timeout: 20000 }).catch(() => {});
const shot = async n2 => { await sleep(700); await p.screenshot({ path: OUT + '/' + n2 + '.png' }); console.log('shot', n2); };
// شيت قائمة المتابعين: بروفايل → عدّاد المتابعين
await p.evaluate(() => window.WaslaApp.openProfile('sheet_peer'));
await sleep(1500);
await shot('s1-profile');
const opened = await p.evaluate(() => {
  const cands = Array.from(document.querySelectorAll('#profHost button, #paneMe button, #profSheet button'));
  const b = cands.find(x => /متابع|بيتابع/.test(x.textContent || ''));
  if (b) { b.click(); return b.textContent.trim().slice(0, 20); }
  return null;
});
console.log('followers btn:', opened);
await sleep(1500);
await shot('s2-list-sheet');
// حوار جروب جديد
await p.evaluate(() => { const b = document.querySelector('#newGroupBtn'); if (b) b.click(); });
await sleep(1200);
await shot('s3-group-dialog');
await br.close(); srv.kill('SIGTERM');
