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
const PORT = 47000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-act-'));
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
  for (const n of ['hann', 'hben', 'hcara']) {
    const r = await call('POST', '/api/signup', { username: n, email: String(n) + '@test.local', name: 'اسم تجريبي', password: PASS });
    users[n] = r.cookie;
    await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: n, y: n }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, r.cookie);
  }
  const { hann, hben, hcara } = users;
  for (const n of ['hben', 'hcara']) {
    await call('POST', '/api/contacts', { username: n }, hann);
    await call('POST', '/api/contacts', { username: 'hann' }, users[n]);
  }
  const wsB = await openWs(hben);
  let r = await call('POST', '/api/groups', { name: 'g', members: ['hben', 'hcara'], keys: { hann: W('a'), hben: W('b'), hcara: W('c') } }, hann);
  const G = r.data.id;
  const post = async (cookie, t, cid) => (await call('POST', `/api/groups/${G}/messages`, { text: W(t), epoch: 1, cid }, cookie)).data.message.id;
  const m1 = await post(hann, 'one', 'k1'), m2 = await post(hben, 'two', 'k2'), m3 = await post(hcara, 'three', 'k3');

  // group: delete for me
  r = await call('POST', `/api/groups/${G}/messages/${m1}/hide`, undefined, hben);
  ok(r.status === 200, 'group: a member hides a message for themselves');
  r = await call('GET', `/api/groups/${G}/messages`, undefined, hben);
  ok(!r.data.messages.some(m => m.id === m1) && r.data.messages.some(m => m.id === m2), 'group: hidden message is gone from their view only');
  r = await call('GET', `/api/groups/${G}/messages`, undefined, hcara);
  ok(r.data.messages.some(m => m.id === m1 && !m.deleted), 'group: others still see it');
  r = await call('POST', `/api/groups/${G}/messages/${m1}/hide`, undefined, hann);
  r = await call('POST', `/api/groups/9999/messages/${m1}/hide`, undefined, hben);
  ok(r.status === 404, 'group: hide in a group you are not in is refused');

  // group: delete for everyone (admin can delete anyone's)
  r = await call('DELETE', `/api/groups/${G}/messages/${m3}`, undefined, hben);
  ok(r.status === 403, 'group: a plain member cannot delete someone else\'s message for all');
  r = await call('DELETE', `/api/groups/${G}/messages/${m3}`, undefined, hann);
  ok(r.status === 200, 'group: an admin deletes anyone\'s message for all');
  r = await call('GET', `/api/groups/${G}/messages`, undefined, hben);
  ok(r.data.messages.find(m => m.id === m3).deleted, 'group: the deleted message is a tombstone for everyone');

  // group: reactions
  r = await call('POST', `/api/groups/${G}/messages/${m2}/react`, { emoji: '\u{1F44D}' }, hann);
  ok(r.status === 200 && r.data.reactions[0].count === 1 && r.data.reactions[0].mine, 'group: a reaction is added');
  r = await call('POST', `/api/groups/${G}/messages/${m2}/react`, { emoji: '\u2764\uFE0F' }, hcara);
  r = await call('GET', `/api/groups/${G}/messages`, undefined, hben);
  const rx = r.data.messages.find(m => m.id === m2).reactions;
  ok(rx.length === 2 && rx.every(x => x.count === 1 && !x.mine), 'group: reactions are counted per emoji and not mine for the author');
  await sleep(200);
  ok(wsB.events.some(e => e.type === 'group_reaction' && e.id === m2), 'group: reactions arrive live');
  r = await call('POST', `/api/groups/${G}/messages/${m2}/react`, { emoji: '\u{1F44D}' }, hann);
  ok(r.data.reactions.every(x => x.emoji !== '\u{1F44D}'), 'group: same emoji again removes it');
  r = await call('POST', `/api/groups/${G}/messages/${m2}/react`, { emoji: 'x' }, hann);
  ok(r.status === 400, 'group: an emoji outside the set is refused');
  r = await call('POST', `/api/groups/${G}/messages/${m3}/react`, { emoji: '\u{1F44D}' }, hann);
  ok(r.status === 409, 'group: no reaction on a deleted message');

  // private chat: delete for me and for everyone by either side
  const wsA = await openWs(hann);
  wsA.ws.send(JSON.stringify({ type: 'message', to: 'hben', text: W('p1'), cid: 'p1', enc: 1 }));
  await sleep(400);
  r = await call('GET', '/api/messages?with=hann', undefined, hben);
  const pid = r.data.messages.length ? r.data.messages[r.data.messages.length - 1].id : 0;
  ok(!!pid, 'private: a message exists to test with');
  r = await call('POST', `/api/messages/${pid}/hide`, undefined, hben);
  ok(r.status === 200, 'private: hide for me works');
  r = await call('GET', '/api/messages?with=hann', undefined, hben);
  ok(!r.data.messages.some(m => m.id === pid), 'private: hidden message is gone from my history');
  r = await call('GET', '/api/messages?with=hben', undefined, hann);
  ok(r.data.messages.some(m => m.id === pid && !m.deleted), 'private: the other person still sees it');
  r = await call('POST', `/api/messages/${pid}/hide`, undefined, hcara);
  ok(r.status === 404, 'private: an outsider cannot hide it');
  r = await call('DELETE', `/api/messages/${pid}`, undefined, hben);
  ok(r.status === 403 && r.data.error === 'sender_only', 'private: the receiver cannot delete a message for everyone');
  r = await call('GET', '/api/messages?with=hben', undefined, hann);
  ok(!r.data.messages.find(m => m.id === pid).deleted, 'private: the message is still there after the receiver tried');
  r = await call('DELETE', `/api/messages/${pid}`, undefined, hann);
  ok(r.status === 200, 'private: the sender can delete a message for everyone');
  r = await call('GET', '/api/messages?with=hben', undefined, hann);
  ok(r.data.messages.find(m => m.id === pid).deleted, 'private: it is a tombstone for the sender');
  r = await call('DELETE', `/api/messages/${pid}`, undefined, hcara);
  ok(r.status === 404, 'private: an outsider cannot delete it');
  wsA.close(); wsB.close();
}
main().catch(e => { console.log('FAIL crashed: ' + e.message); failures++; }).finally(() => {
  if (server) server.kill();
  console.log(failures ? failures + ' FAIL' : 'all message action checks passed');
  process.exit(failures ? 1 : 0);
});
