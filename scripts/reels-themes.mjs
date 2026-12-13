import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const ROOT = process.cwd(); const OUT = '/downloads/reels-fix'; mkdirSync(OUT, { recursive: true });
const PORT = 56800, BASE = `http://127.0.0.1:${PORT}`, PASS = 'test1234pass';
const DATA = mkdtempSync(join(tmpdir(), 'themes-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: DATA, UPLOAD_DIR: join(DATA, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
const srv = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise(r => { let o = ''; srv.stdout.on('data', d => { o += d; if (o.includes('شغالة')) r(); }); srv.stderr.on('data', d => { o += d; }); });
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'themeuser', email: 'th@test.local', name: 'أحمد', password: PASS }) });
const ck = (r.headers.getSetCookie() || []).map(c => c.split(';')[0]).find(c => c.startsWith('wasla_sid='));
const [n, v] = ck.split('=');
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--hide-scrollbars'] });
for (const theme of ['dark','light']) {
  const p = await br.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await p.setCookie({ name: n, value: v, domain: '127.0.0.1', path: '/' });
  await p.goto(BASE + '/reels.html', { waitUntil: 'domcontentloaded' });
  await sleep(7000);
  await p.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
  await sleep(1200);
  await p.screenshot({ path: OUT + '/reels-' + theme + '.png' });
  console.log('shot', theme);
  await p.close();
}
await br.close(); srv.kill('SIGTERM');
