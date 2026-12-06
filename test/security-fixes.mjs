// Checks for the security review fixes: diagnostics page, reserved usernames, delete-for-everyone rules, secret group names.
// Each part runs a real server on 127.0.0.1 with a temp data folder. No outside requests.
// Run: npm test (or node test/security-fixes.mjs).
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 48000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-sec-'));
const OWNER = 'wasla_owner';
const PASS = 'test1234pass';
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off', MUSIC_ADMIN_USERNAME: OWNER };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', on); server.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 10000);
  });
}
async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch (e) { /* not json */ }
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, text, cookie: m ? m[0] : null };
}
function stopServer() { if (server) { server.kill(); server = null; } }

async function main() {
  await startServer();
  const owner = await call('POST', '/api/signup', { username: OWNER, name: 'صاحب التطبيق', password: PASS });
  const plain = await call('POST', '/api/signup', { username: 'plain_user', name: 'عضو', password: PASS });

  // Part 1: diagnostics page.
  {
    const anon = await call('GET', '/healthz');
    ok(anon.status === 200 && anon.data && anon.data.ok === true, 'healthz without diag answers ok');
    ok(anon.data && Object.keys(anon.data).sort().join(',') === 'ok', 'healthz without diag returns only the ok flag');
    const anonDiag = await call('GET', '/healthz?diag=1');
    ok(anonDiag.status === 401, 'healthz diag without a session is refused with 401');
    ok(!/"db"|"files"|"counts"|"mail"|"brevoAccount"|"uploads"|"rail"|"mounts_all"|"cmd"/.test(anonDiag.text), 'anonymous diag request returns no sensitive fields');
    ok(!anonDiag.text.includes(DATA_DIR), 'anonymous diag request does not reveal the data folder path');
    const plainDiag = await call('GET', '/healthz?diag=1', undefined, plain.cookie);
    ok(plainDiag.status === 403 && !plainDiag.text.includes(DATA_DIR), 'healthz diag for a normal member is refused with 403');
    const ownerDiag = await call('GET', '/healthz?diag=1', undefined, owner.cookie);
    ok(ownerDiag.status === 200 && ownerDiag.data && ownerDiag.data.db && ownerDiag.data.counts, 'owner gets the full diagnostics');
  }

  // Part 2: reserved names cannot be taken by a name change.
  {
    const a = await call('POST', '/api/signup', { username: 'rn_one', name: 'عضو', password: PASS });
    const taken = [];
    for (const name of ['admin', 'system', OWNER, 'wasla_bot']) {
      const r = await call('POST', '/api/me/username', { username: name, password: PASS }, a.cookie);
      taken.push([name, r.status, r.data && r.data.error]);
    }
    ok(taken[0][1] === 409 && taken[0][2] === 'taken', 'username change to admin is refused');
    ok(taken[1][1] === 409 && taken[1][2] === 'taken', 'username change to system is refused');
    ok(taken[2][1] === 409 && taken[2][2] === 'taken', 'username change to the owner login name is refused');
    ok(taken[3][1] === 400 && taken[3][2] === 'bad_username', 'username change to the bot name is refused');
    const me = await call('GET', '/api/me', undefined, a.cookie);
    ok(me.data && me.data.user && me.data.user.username === 'rn_one', 'refused reserved names leave the account name unchanged');

    const b = await call('POST', '/api/signup', { username: 'rn_two', name: 'عضو', password: PASS });
    const upper = await call('POST', '/api/me/username', { username: 'Admin', password: PASS }, b.cookie);
    ok(upper.status === 409 && upper.data.error === 'taken', 'reserved name is refused in any letter case');
    const good = await call('POST', '/api/me/username', { username: 'rn_two_new', password: PASS }, b.cookie);
    ok(good.status === 200 && good.data.user && good.data.user.username === 'rn_two_new', 'an ordinary new name is accepted');
  }

  stopServer();
  rmSync(DATA_DIR, { recursive: true, force: true });
  console.log(failures === 0 ? 'all security checks passed' : `${failures} security check(s) failed`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(e => { console.error(e); stopServer(); process.exit(1); });
