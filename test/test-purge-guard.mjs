// Guard test for the temporary test-account purge route (src/test-purge.js).
// Proves the route only ever touches the usernames it is given, refuses the protected accounts
// even when they are passed, refuses unknown names, previews without deleting, and leaves no row
// pointing at a deleted account. Runs against an isolated temporary database.
// Run: node test/test-purge-guard.mjs
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { completeTestGreetings } from './greeting-fixture.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 48000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-purge-'));
const DB_FILE = join(DATA_DIR, 'wasla.db');
const PASS = 'purge1234pass';
const TOKEN = 'testpurge' + Math.random().toString(36).slice(2) + 'abcdefghijkl';
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off', ADMIN_PATH: TOKEN };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', on);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code + '\n' + out)); });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 15000).unref();
  });
}

async function signup(username) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, name: username, password: PASS }) });
  if (r.status !== 201) throw new Error('signup ' + username + ' -> ' + r.status);
  completeTestGreetings(DATA_DIR);
  return (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
}
const call = async (cookie, method, path, body) => {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const openDb = () => new Database(DB_FILE, { timeout: 2000 });

try {
  await startServer();
  const admin = await signup('phdgxt4');
  await signup('amr');
  const victim = await signup('victim_real');
  await signup('qa_test_x');
  const P = (p) => `/a/${TOKEN}${p}`;

  // Content that must be handled correctly: a DM each way between the test account and a real
  // account, a DM between two real accounts, and a greeting row for the test account.
  {
    const db = openDb();
    const id = (u) => db.prepare('SELECT id FROM users WHERE username = ?').get(u).id;
    const now = Date.now();
    db.prepare('INSERT INTO messages (from_id, to_id, text, ts, cid, kind) VALUES (?, ?, ?, ?, ?, ?)').run(id('qa_test_x'), id('victim_real'), 'test dm', now, 'c1', 'text');
    db.prepare('INSERT INTO messages (from_id, to_id, text, ts, cid, kind) VALUES (?, ?, ?, ?, ?, ?)').run(id('victim_real'), id('qa_test_x'), 'reply', now + 1, 'c1', 'text');
    db.prepare('INSERT INTO messages (from_id, to_id, text, ts, cid, kind) VALUES (?, ?, ?, ?, ?, ?)').run(id('victim_real'), id('amr'), 'real dm', now + 2, 'c2', 'text');
    db.prepare('INSERT INTO greetings (user_id, send_id, kind, created_by, created_at, title) VALUES (?, 1, ?, ?, ?, ?)').run(id('qa_test_x'), 'admin', id('phdgxt4'), now, 't');
    db.close();
  }

  // --- the gate itself
  ok((await call(null, 'POST', P('/purge/preview'), { usernames: ['qa_test_x'] })).status === 404, 'no session -> 404');
  ok((await call(admin, 'POST', '/a/wrongtoken' + '/purge/preview', { usernames: ['qa_test_x'] })).status === 404, 'wrong token -> 404');
  ok((await call(victim, 'POST', P('/purge/preview'), { usernames: ['qa_test_x'] })).status === 404, 'signed in but not an admin -> 404');

  // --- machine credential: works without a session, and only with the right value
  const { createHmac } = await import('node:crypto');
  const machine = createHmac('sha256', TOKEN).update('wasla-test-purge-v1').digest('hex');
  const callHdr = async (hdr) => {
    const r = await fetch(BASE + P('/purge/preview'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Purge-Token': hdr }, body: JSON.stringify({ usernames: ['qa_test_x'] }) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  let m = await callHdr(machine);
  ok(m.status === 200 && m.body.ok === true, 'machine credential alone can preview');
  m = await callHdr('0'.repeat(64));
  ok(m.status === 404, 'a wrong machine credential gets the site 404');
  m = await callHdr('');
  ok(m.status === 404, 'an empty machine credential gets the site 404');

  // --- refusals
  let r = await call(admin, 'POST', P('/purge/preview'), { usernames: ['phdgxt4'] });
  ok(r.status === 400 && r.body.error === 'protected_account', 'refuses phdgxt4 even when passed');
  r = await call(admin, 'POST', P('/purge/preview'), { usernames: ['amr'] });
  ok(r.status === 400 && r.body.error === 'protected_account', 'refuses amr even when passed');
  r = await call(admin, 'POST', P('/purge/preview'), { usernames: ['qa_test_x', 'phdgxt'] });
  ok(r.status === 400 && r.body.error === 'protected_account', 'refuses a mixed list containing phdgxt');
  r = await call(admin, 'POST', P('/purge/run'), { usernames: ['phdgxt4'], confirm: true });
  ok(r.status === 400 && r.body.error === 'protected_account', 'refuses to run on an admin account');
  r = await call(admin, 'POST', P('/purge/preview'), { usernames: ['ghost_user_xyz'] });
  ok(r.status === 400 && r.body.error === 'not_found_accounts', 'refuses a username that is not in the database');
  r = await call(admin, 'POST', P('/purge/preview'), { usernames: [] });
  ok(r.status === 400 && r.body.error === 'no_usernames', 'refuses an empty list');

  // --- preview never deletes
  r = await call(admin, 'POST', P('/purge/preview'), { usernames: ['qa_test_x'] });
  ok(r.status === 200 && r.body.ok === true, 'preview answers for a real test account');
  ok((r.body.rows['messages.from_id'] || 0) === 1 && (r.body.rows['messages.to_id'] || 0) === 1, 'preview counts the DMs both ways');
  ok((r.body.rows['greetings.user_id'] || 0) >= 1, 'preview counts the greeting rows');
  ok((r.body.accounts || []).length === 1 && r.body.accounts[0].username === 'qa_test_x', 'preview names exactly the passed account');
  {
    const db = openDb();
    ok(!!db.prepare('SELECT 1 AS x FROM users WHERE username = ?').get('qa_test_x'), 'preview deleted nothing');
    db.close();
  }

  // --- run needs confirmation
  r = await call(admin, 'POST', P('/purge/run'), { usernames: ['qa_test_x'] });
  ok(r.status === 400 && r.body.error === 'not_confirmed', 'run without confirm is refused');

  // --- run
  r = await call(admin, 'POST', P('/purge/run'), { usernames: ['qa_test_x'], confirm: true });
  ok(r.status === 200 && r.body.ok === true, 'run answers ok');
  ok(r.body.deleted && r.body.deleted.users === 1, 'run deleted exactly one account');
  ok(r.body.clean === true && Object.keys(r.body.residual || {}).length === 0, 'run reports no residual rows');
  {
    const db = openDb();
    const gone = db.prepare('SELECT id FROM users WHERE username = ?').get('qa_test_x');
    ok(!gone, 'the test account is gone');
    ok(!!db.prepare('SELECT 1 AS x FROM users WHERE username = ?').get('victim_real'), 'an account that was not passed still exists');
    ok(!!db.prepare('SELECT 1 AS x FROM users WHERE username = ?').get('phdgxt4'), 'the admin account still exists');
    ok(!!db.prepare('SELECT 1 AS x FROM users WHERE username = ?').get('amr'), 'amr still exists');
    const left = db.prepare("SELECT text FROM messages WHERE text = 'real dm'").all();
    ok(left.length === 1, 'a message between two real accounts survives');
    ok(db.prepare("SELECT COUNT(*) AS n FROM messages WHERE text IN ('test dm','reply')").get().n === 0, 'both DMs touching the test account are gone');
    ok(db.prepare('SELECT COUNT(*) AS n FROM greetings WHERE user_id IS NULL').get().n === 0, 'no greeting row is left without its user');
    ok(db.prepare('PRAGMA foreign_key_check').all().length === 0, 'foreign_key_check is clean');
    db.close();
  }

  // --- a second run on the same name is refused, not silently ignored
  r = await call(admin, 'POST', P('/purge/run'), { usernames: ['qa_test_x'], confirm: true });
  ok(r.status === 400 && r.body.error === 'not_found_accounts', 're-running on an already deleted account is refused');
} catch (e) {
  failures++;
  console.log('FAIL threw: ' + (e && e.message));
} finally {
  if (server) server.kill();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  console.log(failures === 0 ? 'ALL PASS' : failures + ' FAILURES');
  process.exit(failures === 0 ? 0 : 1);
}
