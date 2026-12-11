// صفحة 404: صفحة عربية بتصميم وصلة، وكل المسارات المخفية (لوحة الإدارة، الغرف السرية)
// بترد بنفس البايتات والهيدرز بالظبط زي أي صفحة مش موجودة، عشان محدش يعرف إن المسار موجود.
import { completeTestGreetings } from './greeting-fixture.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 46000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-notfound-'));
const TOKEN = 'nf-test-admin-token-0123456789abcdef';
let server, failed = false;
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed = true; };
async function get(path, cookie) {
  const r = await fetch(BASE + path, { headers: cookie ? { Cookie: cookie, Accept: 'text/html' } : { Accept: 'text/html' }, redirect: 'manual' });
  return { status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), body: await r.text() };
}
function start() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', NODE_ENV: 'production', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'y', ADMIN_PATH: TOKEN, ADMIN_USERS: 'boss_nf', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', c => { out += c; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', c => { out += c; });
    server.once('exit', code => { if (code) reject(new Error('server exited ' + code + out)); });
    setTimeout(() => reject(new Error('startup timeout ' + out)), 15000).unref();
  });
}
try {
  await start();
  const page = await get('/no-such-page-here');
  check(page.status === 404, 'unknown page is 404');
  check(/text\/html/.test(page.type || ''), 'unknown page is an html page');
  check(page.body.includes('dir="rtl"') && page.body.includes('lang="ar"'), 'the page is Arabic and right-to-left');
  check(page.body.includes('الصفحة دي مش موجودة') && page.body.includes('href="/"'), 'the page explains and links back home');
  check(page.body.includes('/theme.js') && page.body.includes('/doc-pages.css'), 'the page follows the app theme (light and dark)');
  const visible = (page.body.split('<body>')[1] || '').replace(/<[^>]*>/g, ' ');
  check(visible.trim().length > 0 && !/[A-Za-z]/.test(visible), 'no English in the visible text');

  const same = (r, name) => check(r.status === page.status && r.type === page.type && r.cache === page.cache && r.body === page.body, name + ' answers exactly like an unknown page');
  same(await get('/a/wrong-token-wrong-token-wrong-token'), 'admin path with a wrong token');
  same(await get('/a/' + TOKEN), 'admin path with the right token and no session');
  const su = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'plain_nf', email: String('plain_nf') + '@test.local', name: 'عادي', password: 'NotFound-pass-1' }) });
  completeTestGreetings(DATA_DIR);
  const cookie = (su.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)?.[0];
  same(await get('/a/' + TOKEN, cookie), 'admin path with the right token for a non-admin member');
  same(await get('/sg/no-such-room'), 'secret room that does not exist');
  same(await get('/sg/%21%21'), 'secret room with an invalid code');

  const api = await fetch(BASE + '/api/no-such-thing');
  check(api.status === 404 && /json/.test(api.headers.get('content-type') || ''), 'unknown API path stays JSON 404');
} catch (e) {
  check(false, 'run: ' + (e && e.message));
} finally {
  if (server) server.kill();
  rmSync(DATA_DIR, { recursive: true, force: true });
}
if (failed) { console.error('not-found: failed'); process.exit(1); }
console.log('not-found: ok');
