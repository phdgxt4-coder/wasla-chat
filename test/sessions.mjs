import { completeTestGreetings } from './greeting-fixture.mjs';
// Persistent-session integration coverage. Runs against an isolated temporary SQLite database.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const { tokenHash } = require('../src/auth.js');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 49000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-session-'));
const PASS = 'session-test123';
let server;
let failures = 0;

function check(condition, label) {
  console.log(`${condition ? 'PASS' : 'FAIL'} ${label}`);
  if (!condition) failures++;
}
function start() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', NODE_ENV: 'production', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'y', SESSION_DAYS: '30', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const onData = chunk => { out += chunk; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', onData);
    server.stderr.on('data', chunk => { out += chunk; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error(`server exited ${code}: ${out}`)); });
    setTimeout(() => reject(new Error(`server startup timeout: ${out}`)), 10000).unref();
  });
}
function stop() {
  return new Promise(resolve => {
    if (!server) return resolve();
    const child = server;
    server = null;
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 3000).unref();
  });
}
async function call(method, path, body, cookie, origin) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  const response = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && response.status === 201) completeTestGreetings(DATA_DIR);
  let data = null;
  try { data = await response.json(); } catch {}
  const setCookie = response.headers.get('set-cookie') || '';
  const match = setCookie.match(/wasla_sid=[^;]+/);
  return { status: response.status, data, cookie: match?.[0] || null, setCookie };
}

try {
  await start();
  const signup = await call('POST', '/api/signup', { username: 'remember_test', email: String('remember_test') + '@test.local', name: 'اسم تجريبي', password: PASS });
  check(signup.status === 201 && signup.cookie && /Max-Age=2592000/i.test(signup.setCookie), 'sign-up uses the default 30-day remembered session');
  const signupOff = await call('POST', '/api/signup', { username: 'remember_off', email: String('remember_off') + '@test.local', name: 'اسم تجريبي', password: PASS, remember: false });
  check(signupOff.status === 201 && signupOff.cookie && !/max-age=/i.test(signupOff.setCookie), 'sign-up with Remember Me off sets a browser-session cookie');
  check(/HttpOnly/i.test(signup.setCookie) && /SameSite=Lax/i.test(signup.setCookie) && /Secure/i.test(signup.setCookie), 'session cookie has HttpOnly, SameSite=Lax and Secure in production');

  const remembered = await call('POST', '/api/login', { username: 'remember_test', password: PASS, remember: true });
  check(remembered.status === 200 && remembered.cookie && /Max-Age=2592000/i.test(remembered.setCookie), 'Remember Me sets a 30-day persistent cookie');
  const rememberedToken = decodeURIComponent(remembered.cookie.split('=')[1]);
  const dbFile = join(DATA_DIR, 'wasla.db');
  const db = new Database(dbFile);
  check(!!db.prepare('SELECT 1 FROM sessions WHERE token_hash = ?').get(tokenHash(rememberedToken)), 'database stores only the hash of the session token');
  db.close();

  await stop();
  await start();
  const restored = await call('GET', '/api/me', undefined, remembered.cookie);
  check(restored.status === 200 && restored.data.user.username === 'remember_test', 'remembered session survives a server restart');

  const normal = await call('POST', '/api/login', { username: 'remember_test', password: PASS, remember: false });
  check(normal.status === 200 && normal.cookie && !/max-age=/i.test(normal.setCookie), 'Remember Me off sets a browser-session cookie, not a persistent cookie');
  const csrf = await call('POST', '/api/logout', {}, normal.cookie, 'https://attacker.invalid');
  check(csrf.status === 403 && (await call('GET', '/api/me', undefined, normal.cookie)).status === 200, 'cross-origin state-changing request is rejected without invalidating the session');
  const out = await call('POST', '/api/logout', {}, normal.cookie);
  check(out.status === 200 && (await call('GET', '/api/me', undefined, normal.cookie)).status === 401, 'unlinked logout invalidates the session');
  const dbAfterLogout = new Database(dbFile);
  const removed = dbAfterLogout.prepare('SELECT COUNT(*) AS n FROM users WHERE username = ?').get('remember_test').n;
  dbAfterLogout.close();
  check(removed === 1, 'unlinked logout keeps the account');

  const expirySignup = await call('POST', '/api/signup', { username: 'expiry_test', email: String('expiry_test') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const expiryLogin = await call('POST', '/api/login', { username: 'expiry_test', password: PASS, remember: true });
  const expiryToken = decodeURIComponent(expiryLogin.cookie.split('=')[1]);
  const db2 = new Database(dbFile);
  db2.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(Date.now() - 1000, tokenHash(expiryToken));
  db2.close();
  const expired = await call('GET', '/api/me', undefined, expiryLogin.cookie);
  const db3 = new Database(dbFile);
  const users = db3.prepare('SELECT COUNT(*) AS n FROM users WHERE username = ?').get('expiry_test').n;
  db3.close();
  check(expired.status === 401, 'expired session is rejected');
  check(users === 1, 'session expiry does not delete the user account');
} catch (error) {
  console.error(error);
  failures++;
} finally {
  await stop();
  rmSync(DATA_DIR, { recursive: true, force: true });
}
if (failures) process.exitCode = 1;
else console.log('all session checks passed');
