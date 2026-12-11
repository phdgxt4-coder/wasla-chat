import { completeTestGreetings } from './greeting-fixture.mjs';
// Presence and read receipts are gone from the server: no read cursor in chat or group history,
// no read or group_read events, no last-seen in sessions, and no online state in the socket hello.
// The unread counters (private chats, groups, and the contact list) must still work.
// Runs against an isolated temporary database. Run: node test/presence-server.mjs
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import WebSocket from 'ws';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 48000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-presence-'));
const DB_FILE = join(DATA_DIR, 'wasla.db');
const PASS = 'presence1234pass';
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const W = n => Buffer.from('wrapped-' + n).toString('base64');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FORBIDDEN = /readUpTo|group_read|"type":"read"|online|last_?seen|presence|"upTo"/i;

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', on);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code + '\n' + out)); });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 10000).unref();
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    const child = server;
    server = null;
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } }, 3000).unref();
  });
}
async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null;
  try { data = await r.json(); } catch (_) { /* no body */ }
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}
function openWs(cookie) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: cookie } });
    const events = [];
    ws.on('message', raw => events.push(JSON.parse(raw.toString())));
    ws.on('open', () => resolve({ ws, events }));
    ws.on('error', reject);
  });
}

async function main() {
  await startServer();
  const users = {};
  for (const n of ['pann', 'pbob']) {
    const r = await call('POST', '/api/signup', { username: n, email: String(n) + '@test.local', name: 'اسم تجريبي', password: PASS });
    users[n] = r.cookie;
    await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: n, y: n }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, r.cookie);
  }
  const { pann: ann, pbob: bob } = users;
  await call('POST', '/api/contacts', { username: 'pbob' }, ann);
  await call('POST', '/api/contacts', { username: 'pann' }, bob);

  const wsBob = await openWs(bob);
  const wsAnn = await openWs(ann);
  await sleep(200);
  ok(wsBob.events.some(e => e.type === 'hello') && wsBob.events.filter(e => e.type === 'hello').every(e => Object.keys(e).sort().join(',') === 'me,type'), 'socket hello carries only the type and the member name');

  wsAnn.ws.send(JSON.stringify({ type: 'message', to: 'pbob', text: W('a1'), cid: 'a1', enc: 1 }));
  wsAnn.ws.send(JSON.stringify({ type: 'message', to: 'pbob', text: W('a2'), cid: 'a2', enc: 1 }));
  await sleep(400);

  // Unread counter: still counted for the reader.
  let r = await call('GET', '/api/contacts', undefined, bob);
  let row = r.data.contacts.find(c => c.username === 'pann');
  ok(row && row.unread === 2, 'unread counter: two new messages show as 2 for the reader');

  // Private history: no read cursor in the response.
  r = await call('GET', '/api/messages?with=pann', undefined, bob);
  ok(r.status === 200 && !('readUpTo' in r.data), 'private history response has no read cursor');
  ok(!FORBIDDEN.test(JSON.stringify(r.data)), 'private history response has no read, online, or last-seen fields');

  // Reading clears the unread count and sends no receipt to the sender.
  const before = wsAnn.events.length;
  r = await call('POST', '/api/chats/pann/read', {}, bob);
  ok(r.status === 200 && r.data.ok === true && r.data.unread === 0, 'marking a chat read clears the unread count');
  await sleep(400);
  const afterRead = wsAnn.events.slice(before);
  ok(!afterRead.some(e => e.type === 'read' || 'upTo' in e), 'the sender gets no read event when the other side reads');
  ok(!FORBIDDEN.test(JSON.stringify(afterRead)), 'no event after a read carries read, online, or last-seen data');

  // A new message after reading is counted again.
  wsAnn.ws.send(JSON.stringify({ type: 'message', to: 'pbob', text: W('a3'), cid: 'a3', enc: 1 }));
  await sleep(300);
  r = await call('GET', '/api/contacts', undefined, bob);
  row = r.data.contacts.find(c => c.username === 'pann');
  ok(row && row.unread === 1, 'unread counter restarts after a new message');

  // Devices list: no last-seen.
  r = await call('GET', '/api/me/sessions', undefined, bob);
  ok(r.status === 200 && r.data.sessions.length >= 1 && r.data.sessions.every(s => !('last_seen' in s)), 'devices list has no last-seen field');
  ok(!/last_seen/.test(JSON.stringify(r.data)), 'devices list JSON has no last-seen text');

  // Groups: read receipts gone, unread still works.
  r = await call('POST', '/api/groups', { name: 'presence g', members: ['pbob'], keys: { pann: W('a'), pbob: W('b') } }, ann);
  const G = r.data.id;
  await call('POST', `/api/groups/${G}/messages`, { text: W('g1'), epoch: 1, cid: 'g1' }, ann);
  await sleep(200);
  r = await call('GET', `/api/groups/${G}/messages`, undefined, bob);
  ok(r.status === 200 && !('readUpTo' in r.data) && !FORBIDDEN.test(JSON.stringify(r.data)), 'group history has no read cursor or presence fields');
  r = await call('POST', `/api/groups/${G}/read`, {}, bob);
  ok(r.status === 200 && r.data.unread === 0, 'group: marking read clears the unread count');
  await sleep(300);
  ok(!wsAnn.events.some(e => e.type === 'group_read'), 'group: the sender gets no group_read event');

  wsAnn.ws.close();
  wsBob.ws.close();

  // Old databases that still have the last-seen column lose it on start.
  await stopServer();
  const db = new Database(DB_FILE);
  if (!db.prepare('PRAGMA table_info(sessions)').all().some(c => c.name === 'last_seen')) db.exec('ALTER TABLE sessions ADD COLUMN last_seen INTEGER');
  db.close();
  await startServer();
  const check = new Database(DB_FILE, { readonly: true });
  const cols = check.prepare('PRAGMA table_info(sessions)').all().map(c => c.name);
  check.close();
  ok(!cols.includes('last_seen') && cols.includes('ua'), 'start-up drops the sessions last-seen column and keeps the device name');
  r = await call('GET', '/api/me', undefined, bob);
  ok(r.status === 200, 'signed-in member still works after the column is dropped');
}

try {
  await main();
} catch (error) {
  console.error(error);
  failures++;
} finally {
  await stopServer();
  rmSync(DATA_DIR, { recursive: true, force: true });
}
if (failures) { console.error(`presence-server: ${failures} failed`); process.exitCode = 1; }
else console.log('presence-server: ok');
