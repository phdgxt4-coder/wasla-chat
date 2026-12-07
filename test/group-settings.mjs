import { completeTestGreetings } from './greeting-fixture.mjs';
// Checks for encrypted groups: create, keys, messages, access rules, join by link, leave/remove with key rotation.
// The server only stores opaque wrapped keys and ciphertext, so the test uses opaque base64 strings.
// Run: npm test (or node test/groups.mjs).
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 46000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-gset-'));
const PASS = 'test1234pass';
let failures = 0, server = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const W = n => Buffer.from('wrapped-' + n).toString('base64');

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off' };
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
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null; try { data = await r.json(); } catch (e) { /* none */ }
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}
function openWs(cookie) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: cookie } });
    const events = [];
    ws.on('message', raw => events.push(JSON.parse(raw.toString())));
    ws.on('open', () => resolve({ ws, events, close: () => ws.close() }));
    ws.on('error', reject);
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  await startServer();
  const users = {};
  for (const n of ['uann', 'uben', 'ucara']) {
    const r = await call('POST', '/api/signup', { username: n, name: 'اسم تجريبي', password: PASS });
    users[n] = r.cookie;
    await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: n, y: n }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, r.cookie);
  }
  const { uann, uben, ucara } = users;
  await call('POST', '/api/contacts', { username: 'uben' }, uann);
  await call('POST', '/api/contacts', { username: 'uann' }, uben);
  let r = await call('POST', '/api/groups', { name: 'الشلة', members: ['uben'], keys: { uann: W('a'), uben: W('b') } }, uann);
  const G = r.data.id;
  r = await call('GET', '/api/groups/' + G, undefined, uben);
  ok(r.data.invitePerm === 'admins' && r.data.historyPerm === 'all' && r.data.ttl === 0 && r.data.muted === false, 'defaults keep old behaviour');
  r = await call('POST', `/api/groups/${G}/link`, undefined, uben);
  ok(r.status === 403, 'a member cannot make a link while invite rights are admins only');
  r = await call('PUT', '/api/groups/' + G, { invitePerm: 'all' }, uben);
  ok(r.status === 403, 'a member cannot change settings');
  r = await call('PUT', '/api/groups/' + G, { invitePerm: 'bogus' }, uann);
  ok(r.status === 400, 'bad invite setting refused');
  r = await call('PUT', '/api/groups/' + G, { invitePerm: 'all', historyPerm: 'none', ttl: 86400 }, uann);
  ok(r.status === 200, 'admin sets the settings');
  r = await call('PUT', '/api/groups/' + G, { ttl: 5 }, uann);
  ok(r.status === 400, 'a made-up disappearing time is refused');
  r = await call('POST', `/api/groups/${G}/link`, undefined, uben);
  ok(r.status === 200 && r.data.token, 'a member can make a link once admins allow all');
  r = await call('GET', '/api/groups/' + G, undefined, uben);
  ok(r.data.invitePerm === 'all' && r.data.historyPerm === 'none' && r.data.ttl === 86400, 'settings read back');
  r = await call('PUT', '/api/groups/' + G, { avatar: 'javascript:alert(1)' }, uann);
  ok(r.status === 400, 'a non-image avatar is refused');
  r = await call('PUT', '/api/groups/' + G, { avatar: 'data:image/jpeg;base64,/9j/AAAA' }, uann);
  ok(r.status === 200, 'a small jpeg avatar is accepted');
  r = await call('PUT', `/api/groups/${G}/mute`, { muted: true }, uben);
  r = await call('GET', '/api/groups/' + G, undefined, uben);
  ok(r.data.muted === true, 'mute is per member');
  r = await call('GET', '/api/groups/' + G, undefined, uann);
  ok(r.data.muted === false, 'and does not mute the admin');
  r = await call('DELETE', `/api/groups/${G}/admins/uann`, undefined, uann);
  ok(r.status === 400, 'the only admin cannot be demoted');
  await call('POST', `/api/groups/${G}/admins/uben`, undefined, uann);
  r = await call('DELETE', `/api/groups/${G}/admins/uben`, undefined, uann);
  ok(r.status === 200, 'an admin can be demoted when another admin remains');
  r = await call('DELETE', `/api/groups/${G}/admins/uann`, undefined, uben);
  ok(r.status === 403, 'a plain member cannot demote');
  const mr = await call('POST', `/api/groups/${G}/messages`, { text: W('m'), epoch: 1, cid: 'c1' }, uann);
  const mid = mr.data && mr.data.message && mr.data.message.id;
  r = await call('PUT', `/api/groups/${G}/pin`, { messageId: mid }, uben);
  ok(r.status === 403, 'a plain member cannot pin');
  r = await call('PUT', `/api/groups/${G}/pin`, { messageId: mid }, uann);
  ok(r.status === 200, 'an admin pins a message');
  r = await call('GET', '/api/groups/' + G, undefined, uben);
  ok(r.data.pinnedId === mid, 'members see the pinned message number');
  r = await call('PUT', `/api/groups/${G}/pin`, { messageId: 99999 }, uann);
  ok(r.status === 404, 'a message that is not in the group cannot be pinned');
  r = await call('PUT', `/api/groups/${G}/pin`, { messageId: 0 }, uann);
  r = await call('GET', '/api/groups/' + G, undefined, uann);
  ok(r.data.pinnedId === null, 'unpin clears it');
}
main().catch(e => { console.log('FAIL crashed: ' + e.message); failures++; }).finally(() => {
  if (server) server.kill();
  console.log(failures ? failures + ' FAIL' : 'all group settings checks passed');
  process.exit(failures ? 1 : 0);
});
