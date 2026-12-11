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
const PORT = 49000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-grp-'));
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
  for (const n of ['gann', 'gben', 'gcara', 'gdan', 'geve']) {
    const r = await call('POST', '/api/signup', { username: n, email: String(n) + '@test.local', name: 'اسم تجريبي', password: PASS });
    users[n] = r.cookie;
    await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: n, y: n }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, r.cookie);
  }
  const { gann, gben, gcara, gdan, geve } = users;
  for (const n of ['gben', 'gcara']) {
    await call('POST', '/api/contacts', { username: n }, gann);
    await call('POST', '/api/contacts', { username: 'gann' }, users[n]);
  }
  await call('POST', '/api/contacts', { username: 'gdan' }, gann);
  await call('POST', '/api/contacts', { username: 'gann' }, gdan);
  const wsB = await openWs(gben);

  // create
  let r = await call('POST', '/api/groups', { name: 'الشلة', members: ['gben', 'gcara'], keys: { gann: W('a1'), gben: W('b1'), gcara: W('c1') } }, gann);
  ok(r.status === 200 && r.data.id > 0, 'a member creates a group with wrapped keys for everyone');
  const G = r.data.id;
  r = await call('POST', '/api/groups', { name: 'x', members: ['geve'], keys: { gann: W('a'), geve: W('e') } }, gann);
  ok(r.status === 400, 'a non-contact cannot be added at creation');
  r = await call('POST', '/api/groups', { name: 'x', members: ['gben'], keys: { gann: W('a') } }, gann);
  ok(r.status === 400, 'creation without a wrapped key for every member is refused');
  r = await call('POST', '/api/groups', { name: 'x', members: ['gben'], keys: { gann: 'not base64!', gben: W('b') } }, gann);
  ok(r.status === 400, 'a wrapped key that is not valid ciphertext is refused');

  // read details
  r = await call('GET', '/api/groups/' + G, undefined, gben);
  ok(r.status === 200 && r.data.keys.length === 1 && r.data.keys[0].wrapped === W('b1'), 'a member gets only their own wrapped key');
  ok(r.data.role === 'member' && r.data.members.length === 3, 'member list has three people');
  r = await call('GET', '/api/groups/' + G, undefined, geve);
  ok(r.status === 404, 'an outsider cannot see the group');
  r = await call('GET', '/api/groups/' + G + '/messages', undefined, geve);
  ok(r.status === 404, 'an outsider cannot read group messages');

  // messages
  r = await call('POST', `/api/groups/${G}/messages`, { text: W('hello'), epoch: 1, cid: 'c1' }, gann);
  ok(r.status === 200 && r.data.message.from === 'gann', 'a member sends an encrypted group message');
  const M1 = r.data.message.id;
  r = await call('POST', `/api/groups/${G}/messages`, { text: W('hello'), epoch: 1, cid: 'c1' }, gann);
  ok(r.status === 200 && r.data.dup && r.data.message.id === M1, 'the same cid does not create a second message');
  r = await call('POST', `/api/groups/${G}/messages`, { text: 'plain text with spaces', epoch: 1 }, gann);
  ok(r.status === 400, 'plain text is refused (ciphertext only)');
  r = await call('POST', `/api/groups/${G}/messages`, { text: W('x'), epoch: 2 }, gann);
  ok(r.status === 409, 'a wrong epoch is refused');
  r = await call('POST', `/api/groups/${G}/messages`, { text: W('x'), epoch: 1 }, geve);
  ok(r.status === 404, 'an outsider cannot post');
  await sleep(300);
  ok(wsB.events.some(e => e.type === 'group_message' && e.msg.id === M1), 'members get the message live over the socket');
  r = await call('GET', '/api/groups', undefined, gben);
  ok(r.data.groups[0].unread === 1 && r.data.groups[0].last.text === W('hello'), 'unread count is 1 for the other member');
  r = await call('GET', '/api/groups', undefined, gann);
  ok(r.data.groups[0].unread === 0, 'the sender has no unread');
  r = await call('POST', `/api/groups/${G}/read`, undefined, gben);
  ok(r.data.unread === 0, 'reading clears the unread count');
  r = await call('DELETE', `/api/groups/${G}/messages/${M1}`, undefined, gben);
  ok(r.status === 403, 'only the author deletes a message');
  r = await call('DELETE', `/api/groups/${G}/messages/${M1}`, undefined, gann);
  r = await call('GET', `/api/groups/${G}/messages`, undefined, gcara);
  ok(r.data.messages[0].deleted && r.data.messages[0].text === '', 'a deleted message stays as an empty tombstone');

  // admin only actions
  r = await call('POST', `/api/groups/${G}/members`, { username: 'gdan', keys: { 1: W('d1') } }, gben);
  ok(r.status === 403, 'a plain member cannot add people');
  r = await call('POST', `/api/groups/${G}/link`, undefined, gben);
  ok(r.status === 403, 'a plain member cannot make an invite link');
  r = await call('POST', `/api/groups/${G}/members`, { username: 'geve', keys: { 1: W('e1') } }, gann);
  ok(r.status === 400, 'the admin cannot add someone who is not their contact');
  r = await call('POST', `/api/groups/${G}/members`, { username: 'gdan', keys: { 1: W('d1') } }, gann);
  ok(r.status === 200, 'the admin adds a contact with the wrapped key');
  r = await call('GET', '/api/groups/' + G, undefined, gdan);
  ok(r.status === 200 && r.data.keys.length === 1, 'the new member can read the group key');

  // link join
  r = await call('POST', `/api/groups/${G}/link`, undefined, gann);
  const token = r.data.token;
  ok(typeof token === 'string' && token.length >= 20, 'the admin gets an invite token');
  r = await call('POST', '/api/groups/join', { token: 'wrong' }, geve);
  ok(r.status === 404, 'a wrong link is refused');
  r = await call('POST', '/api/groups/join', { token }, geve);
  ok(r.status === 200 && r.data.pending, 'joining by link makes a pending member');
  r = await call('GET', '/api/groups/' + G, undefined, geve);
  ok(r.status === 200 && r.data.pending && r.data.keys.length === 0 && r.data.members.length === 0, 'a pending member has no key and sees no member list');
  r = await call('GET', `/api/groups/${G}/messages`, undefined, geve);
  ok(r.status === 404, 'a pending member cannot read messages');
  r = await call('POST', `/api/groups/${G}/messages`, { text: W('x'), epoch: 1 }, geve);
  ok(r.status === 404, 'a pending member cannot post');
  r = await call('POST', `/api/groups/${G}/members/geve/approve`, { keys: { 1: W('e1') } }, gben);
  ok(r.status === 403, 'only an admin approves a join');
  r = await call('POST', `/api/groups/${G}/members/geve/approve`, { keys: { 1: W('e1') } }, gann);
  ok(r.status === 200, 'the admin approves the joiner with the wrapped key');
  r = await call('GET', '/api/groups/' + G, undefined, geve);
  ok(!r.data.pending && r.data.keys[0].wrapped === W('e1'), 'the approved member now has the key');

  // remove and rotate
  r = await call('DELETE', `/api/groups/${G}/members/gcara`, undefined, gben);
  ok(r.status === 403, 'a plain member cannot remove others');
  r = await call('DELETE', `/api/groups/${G}/members/gcara`, undefined, gann);
  ok(r.status === 200, 'the admin removes a member');
  r = await call('GET', '/api/groups/' + G, undefined, gcara);
  ok(r.status === 404, 'the removed member loses access');
  r = await call('POST', `/api/groups/${G}/messages`, { text: W('x'), epoch: 1 }, gann);
  ok(r.status === 409 && r.data.error === 'needs_rotation', 'sending waits until the key is rotated');
  r = await call('POST', `/api/groups/${G}/rotate`, { keys: { gann: W('a2'), gben: W('b2'), gdan: W('d2'), geve: W('e2'), gcara: W('c2') } }, gben);
  ok(r.status === 400, 'a rotation that includes the removed member is refused');
  r = await call('POST', `/api/groups/${G}/rotate`, { keys: { gann: W('a2'), gben: W('b2'), gdan: W('d2') } }, gben);
  ok(r.status === 400, 'a rotation that misses a member is refused');
  r = await call('POST', `/api/groups/${G}/rotate`, { keys: { gann: W('a2'), gben: W('b2'), gdan: W('d2'), geve: W('e2') } }, geve);
  ok(r.status === 200 && r.data.epoch === 2, 'any current member rotates the key');
  r = await call('POST', `/api/groups/${G}/rotate`, { keys: { gann: W('a3'), gben: W('b3'), gdan: W('d3'), geve: W('e3') } }, gann);
  ok(r.status === 409, 'a second rotation is refused when none is needed');
  r = await call('GET', '/api/groups/' + G, undefined, gben);
  ok(r.data.keys.length === 2 && r.data.keys[1].wrapped === W('b2'), 'members keep the old key and get the new one');
  r = await call('POST', `/api/groups/${G}/messages`, { text: W('after'), epoch: 2 }, gann);
  ok(r.status === 200, 'messages work again at the new epoch');
  r = await call('POST', '/api/groups/join', { token }, gcara);
  ok(r.status === 404, 'the old invite link stops working after a rotation');

  // leave: last admin hands over
  r = await call('DELETE', `/api/groups/${G}/members/gann`, undefined, gann);
  ok(r.status === 200, 'the only admin can leave');
  r = await call('GET', '/api/groups/' + G, undefined, gben);
  ok(r.data.members.some(m => m.role === 'admin') && r.data.needsRotation, 'an admin still exists and the group needs a new key');

  wsB.close();
  server.kill('SIGTERM');
  if (failures) { console.log(failures + ' group checks failed'); process.exit(1); }
  console.log('all group checks passed');
  process.exit(0);
}
main().catch(e => { console.error(e); try { server.kill('SIGKILL'); } catch (x) { /* gone */ } process.exit(1); });
