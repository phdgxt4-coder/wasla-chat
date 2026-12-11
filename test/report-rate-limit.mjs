import { completeTestGreetings } from './greeting-fixture.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 49000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-report-limit-'));
let server;
let failed = false;
function check(ok, name) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed = true; }
async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && response.status === 201) completeTestGreetings(DATA_DIR);
  let data = null; try { data = await response.json(); } catch {}
  const token = (response.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)?.[0] || null;
  return { status: response.status, data, cookie: token, retryAfter: response.headers.get('retry-after') };
}
function start() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', NODE_ENV: 'production', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'y', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', chunk => { out += chunk; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', chunk => { out += chunk; });
    server.once('error', reject);
    server.once('exit', code => { if (code !== null && code !== 0) reject(new Error(`server exited ${code}: ${out}`)); });
    setTimeout(() => reject(new Error(`server startup timeout: ${out}`)), 10000).unref();
  });
}
try {
  await start();
  const reporter = await call('POST', '/api/signup', { username: 'reporter_test', email: String('reporter_test') + '@test.local', name: 'Reporter', password: 'reporttest123' });
  const target = await call('POST', '/api/signup', { username: 'target_test', email: String('target_test') + '@test.local', name: 'Target', password: 'reporttest123' });
  check(reporter.status === 201 && target.status === 201 && reporter.cookie, 'test users can sign up');
  const reports = [];
  for (let i = 0; i < 6; i++) reports.push(await call('POST', '/api/report/target_test', { reason: `test report ${i}` }, reporter.cookie));
  check(reports.slice(0, 5).every(r => r.status === 201), 'the first five reports are accepted');
  check(reports[5].status === 429 && reports[5].data?.error === 'too_many', 'the sixth report is rate limited');
  check(Number(reports[5].retryAfter) > 0, 'rate-limited response includes Retry-After');
} catch (error) {
  console.error(error);
  failed = true;
} finally {
  if (server) {
    const child = server; server = null;
    await new Promise(resolve => { child.once('exit', resolve); child.kill('SIGTERM'); setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 3000).unref(); });
  }
  rmSync(DATA_DIR, { recursive: true, force: true });
}
if (failed) process.exitCode = 1;
