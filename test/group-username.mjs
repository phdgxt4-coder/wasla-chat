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
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-gun-'));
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
    const r = await call('POST', '/api/signup', { username: n, email: String(n) + '@test.local', name: 'اسم تجريبي', password: PASS });
    users[n] = r.cookie;
    await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: n, y: n }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, r.cookie);
  }
  const { uann, uben, ucara } = users;
  await call('POST', '/api/contacts', { username: 'uben' }, uann);
  await call('POST', '/api/contacts', { username: 'uann' }, uben);
  let r = await call('POST', '/api/groups', { name: 'الشلة', members: ['uben'], keys: { uann: W('a'), uben: W('b') } }, uann);
  const G = r.data.id;
  r = await call('PUT', '/api/groups/' + G, { username: 'abc' }, uann);
  ok(r.status === 400, 'a group username that is too short is refused');
  r = await call('PUT', '/api/groups/' + G, { username: 'Bad Name!' }, uann);
  ok(r.status === 400, 'a group username with bad characters is refused');
  r = await call('PUT', '/api/groups/' + G, { username: 'the_shella', description: 'جروب الشلة' }, uben);
  ok(r.status === 403, 'a plain member cannot set the username');
  r = await call('PUT', '/api/groups/' + G, { public: true }, uann);
  ok(r.status === 400, 'a public group needs a username first');
  r = await call('PUT', '/api/groups/' + G, { username: 'The_Shella', description: 'جروب الشلة', public: true }, uann);
  ok(r.status === 200, 'an admin sets username, description and public');
  r = await call('GET', '/api/groups/' + G, undefined, uann);
  ok(r.data.username === 'the_shella' && r.data.description === 'جروب الشلة' && r.data.public === true, 'details show the lowercase username');
  const G2 = (await call('POST', '/api/groups', { name: 'تاني', members: ['uben'], keys: { uann: W('a'), uben: W('b') } }, uann)).data.id;
  r = await call('PUT', '/api/groups/' + G2, { username: 'THE_SHELLA' }, uann);
  ok(r.status === 409, 'a group username is unique (case-insensitive)');
  r = await call('GET', '/api/groups/search?q=the_sh', undefined, ucara);
  ok(r.status === 200 && r.data.groups.length === 1 && r.data.groups[0].username === 'the_shella' && r.data.groups[0].members === 2, 'search finds the public group by @username prefix');
  ok(!JSON.stringify(r.data).includes('uann'), 'search never shows member names');
  r = await call('GET', '/api/groups/search?q=%D8%A7%D9%84%D8%B4%D9%84%D8%A9', undefined, ucara);
  ok(r.data.groups.length === 1, 'search finds it by name too');
  r = await call('GET', '/api/groups/preview?username=the_shella', undefined, ucara);
  ok(r.status === 200 && r.data.name === 'الشلة' && r.data.state === 'none' && r.data.members === 2, 'preview shows name, description and member count');
  r = await call('POST', '/api/groups/join', { username: 'the_shella' }, ucara);
  ok(r.status === 200 && r.data.pending === true, 'joining a public group by @username makes a pending request');
  r = await call('GET', '/api/groups/preview?username=the_shella', undefined, ucara);
  ok(r.data.state === 'pending', 'preview then shows pending');
  // private: hidden from search and username join, but the invite link still previews and joins
  await call('PUT', '/api/groups/' + G, { public: false }, uann);
  r = await call('GET', '/api/groups/search?q=the_sh', undefined, ucara);
  ok(r.data.groups.length === 0, 'a private group is not searchable');
  const ucara2 = (await call('POST', '/api/signup', { username: 'udan', email: String('udan') + '@test.local', name: 'اسم تجريبي', password: PASS })).cookie;
  await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'd', y: 'd' }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, ucara2);
  r = await call('POST', '/api/groups/join', { username: 'the_shella' }, ucara2);
  ok(r.status === 404, 'a private group cannot be joined by username');
  const tok = (await call('POST', `/api/groups/${G}/link`, undefined, uann)).data.token;
  r = await call('GET', '/api/groups/preview?token=' + tok, undefined, ucara2);
  ok(r.status === 200 && r.data.members === 2, 'an invite link previews a private group');
  r = await call('POST', '/api/groups/join', { token: tok }, ucara2);
  ok(r.data.pending === true, 'and joins it with admin approval');
  await call('DELETE', `/api/groups/${G}/link`, undefined, uann);
  r = await call('GET', '/api/groups/preview?token=' + tok, undefined, ucara2);
  ok(r.status === 404, 'a revoked link no longer previews');
  r = await call('GET', '/api/groups/preview?token=' + tok);
  ok(r.status === 401 || r.status === 403, 'preview needs a login');
}
main().catch(e => { console.log('FAIL crashed: ' + e.message); failures++; }).finally(() => {
  if (server) server.kill();
  console.log(failures ? failures + ' FAIL' : 'all group username checks passed');
  process.exit(failures ? 1 : 0);
});
