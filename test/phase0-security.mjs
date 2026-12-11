import { completeTestGreetings } from './greeting-fixture.mjs';
// Checks for the security review fixes: diagnostics page, reserved usernames, delete-for-everyone rules, secret group names.
// Each part runs a real server on 127.0.0.1 with a temp data folder. No outside requests.
// Run: npm test (or node test/security-fixes.mjs).
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 49000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-p0-'));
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
async function upload(path, bytes, cookie) {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: cookie }, body: bytes });
  const data = await r.json().catch(() => null);
  return { status: r.status, data };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = n => Buffer.from('wrapped-' + n).toString('base64');
function openWs(cookie) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: cookie } });
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}
async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch (e) { /* not json */ }
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  return { status: r.status, data, text, cookie: m ? m[0] : null };
}
function stopServer() { if (server) { server.kill(); server = null; } }


require('../public/keywrap.js');
const WW = globalThis.WaslaWrap;
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const b64 = (u8) => Buffer.from(u8).toString('base64');
async function makeAccountKeys(password, recoveryKey) {
  const pair = await crypto.subtle.generateKey(ECDH, true, ['deriveBits']);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const wrapWith = async (pw) => { const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)); const k = await WW.wrapKey(pw, salt); return { v: 1, it: WW.iterations, salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, pkcs8))) }; };
  return { pkcs8, pub: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, wrapped: await wrapWith(password), recovery: await wrapWith(recoveryKey) };
}
// نفس اللي بيعمله الجهاز: يفتح المفتاح بمفتاح الاسترجاع، يثبت امتلاكه، ويلفّه بالباسورد الجديد.
async function deviceRecover(username, recoveryKey, newPass, tamper) {
  const ch = await call('POST', '/api/password/recovery/challenge', { username });
  if (ch.status !== 200) return { ch };
  let pkcs8;
  try { pkcs8 = await WW.unwrapBytes(recoveryKey, ch.data.blob); } catch (_) { return { ch, unwrapFailed: true }; }
  const priv = await crypto.subtle.importKey('pkcs8', pkcs8, ECDH, false, ['deriveBits']);
  const srv = await crypto.subtle.importKey('jwk', ch.data.serverKey, ECDH, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: srv }, priv, 256);
  const hk = await crypto.subtle.importKey('raw', bits, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  let proof = new Uint8Array(await crypto.subtle.sign('HMAC', hk, new TextEncoder().encode('wasla-recovery:' + ch.data.nonce)));
  if (tamper) proof[0] ^= 1;
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await WW.wrapKey(newPass, salt);
  const wrapped = { v: 1, it: WW.iterations, salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, pkcs8))) };
  const body = { cid: ch.data.cid, proof: b64(proof), password: newPass, wrapped: JSON.stringify(wrapped) };
  const res = await call('POST', '/api/password/recovery/confirm', body);
  const replay = await call('POST', '/api/password/recovery/confirm', body);
  return { ch, res, replay, pkcs8 };
}

async function main() {
  await startServer();
  const owner = await call('POST', '/api/signup', { username: OWNER, email: String(OWNER) + '@test.local', name: 'صاحب التطبيق', password: PASS });

  // Part 1: الاسترجاع بمفتاح الاسترجاع على الجهاز، لحساب من غير إيميل.
  {
    const RK = WW.generateRecoveryKey();
    const keys = await makeAccountKeys(PASS, RK);
    const s = await call('POST', '/api/signup', { username: 'rk_user', email: String('rk_user') + '@test.local', name: 'من غير إيميل', password: PASS, publicKey: JSON.stringify(keys.pub), wrappedKey: JSON.stringify(keys.wrapped), recovery: JSON.stringify(keys.recovery) });
    ok(s.status === 201, 'account with keys and a recovery blob is created without email');
    const old = await call('POST', '/api/password/reset/confirm', { username: 'rk_user', code: '123456', password: 'newpass12345', recoveryKey: RK });
    ok(old.status === 400 && old.data.error === 'use_device_recovery', 'the old reset path refuses a plaintext recovery key');
    const wrong = await deviceRecover('rk_user', 'AAAAA-BBBBB-CCCCC-DDDDD', 'newpass12345');
    ok(wrong.unwrapFailed === true, 'a wrong recovery key cannot open the blob on the device');
    const fakeA = await call('POST', '/api/password/recovery/challenge', { username: 'no_such_user' });
    const fakeB = await call('POST', '/api/password/recovery/challenge', { username: 'no_such_user' });
    ok(fakeA.status === 200 && fakeA.data.blob && fakeA.data.blob.ct === fakeB.data.blob.ct && Object.keys(fakeA.data).sort().join() === 'blob,cid,nonce,serverKey', 'unknown names get a same-shape, stable answer (no existence leak)');
    const bad = await deviceRecover('rk_user', RK, 'newpass12345', true);
    ok(bad.res.status === 400 && bad.res.data.error === 'bad_recovery_key', 'a tampered proof is refused');
    const good = await deviceRecover('rk_user', RK, 'newpass12345');
    ok(good.res.status === 200 && good.res.data.keys_kept === true, 'the right recovery key resets the password with keys kept');
    ok(good.replay.status === 400, 'a used challenge cannot be replayed');
    const login = await call('POST', '/api/login', { username: 'rk_user', password: 'newpass12345' });
    ok(login.status === 200, 'new password signs in');
    const me = await call('GET', '/api/me', undefined, login.cookie);
    const wk = JSON.parse(JSON.stringify((me.data.user.keys || {}).wrapped || (me.data.user.keys || {}).wrappedKey || null));
    const opened = wk ? await WW.unwrapBytes('newpass12345', wk) : null;
    ok(opened && Buffer.compare(Buffer.from(opened), Buffer.from(keys.pkcs8)) === 0, 'the same private key opens with the new password (old messages stay readable)');
    const oldLogin = await call('POST', '/api/login', { username: 'rk_user', password: PASS });
    ok(oldLogin.status === 401, 'the old password no longer works');
  }

  // Part 2: حد الدخول بيشتغل قبل ما الباسورد يتراجع، والصاحب من مكان تاني مابيتقفلش.
  {
    await call('POST', '/api/signup', { username: 'lim_user', email: String('lim_user') + '@test.local', name: 'عضو', password: PASS });
    const H = (ip) => ({ 'X-Real-IP': ip });
    const tryLogin = async (pw, ip) => { const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...H(ip) }, body: JSON.stringify({ username: 'lim_user', password: pw }) }); return r.status; };
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push(await tryLogin('wrongpass999', '203.0.113.7'));
    ok(codes.slice(0, 5).every((c) => c === 401) && codes[5] === 429, 'five wrong tries then 429 from the same address: ' + codes.join(','));
    ok(await tryLogin(PASS, '203.0.113.7') === 429, 'even the right password is held back from the blocked address (guessing really stops)');
    ok(await tryLogin(PASS, '198.51.100.9') === 200, 'the owner from another address still gets in');
  }

  // Part 3: توكن إشعار جهاز مملوك لجلسة شغالة مينفعش حساب تاني ياخده.
  {
    const a = await call('POST', '/api/signup', { username: 'push_a', email: String('push_a') + '@test.local', name: 'عضو أول', password: PASS });
    const b = await call('POST', '/api/signup', { username: 'push_b', email: String('push_b') + '@test.local', name: 'عضو تاني', password: PASS });
    const token = 'tok_' + 'x'.repeat(60);
    const ra = await call('POST', '/api/push/register', { token, platform: 'android' }, a.cookie);
    ok(ra.status === 200, 'first account registers its device token');
    const rb = await call('POST', '/api/push/register', { token, platform: 'android' }, b.cookie);
    ok(rb.status === 409 && rb.data.error === 'token_in_use', 'another account cannot take a token while its session is alive');
    await call('POST', '/api/logout', {}, a.cookie);
    const rb2 = await call('POST', '/api/push/register', { token, platform: 'android' }, b.cookie);
    ok(rb2.status === 200, 'after the first account signs out, the next one on the device can register');
  }

  // Part 4: صفحة المنشور مابتكشفش وجوده لحد مش داخل، وصفحة الرفع القديمة مقفولة.
  {
    const p = await call('POST', '/api/posts', { body: 'منشور اختبار' }, owner.cookie);
    const id = p.data && (p.data.id || (p.data.post && p.data.post.id));
    const real = await call('GET', '/p/' + id);
    const fake = await call('GET', '/p/999999');
    ok(real.status === 401 && fake.status === 401 && real.text === fake.text.replace('/p/999999', '/p/' + id).replace(encodeURIComponent('/p/999999'), encodeURIComponent('/p/' + id)), 'signed-out visitors get the same page for real and missing posts');
    const blob = await call('GET', '/api/stats/blob-page');
    ok(blob.status === 404, 'the leftover upload page is closed by default');
  }

  // Part 5: حدود الرفع المقطّع.
  {
    const u = await call('POST', '/api/signup', { username: 'up_user', email: String('up_user') + '@test.local', name: 'رافع', password: PASS });
    const huge = await call('POST', '/api/uploads/init', { size: 900 * 1024 * 1024, kind: 'video' }, u.cookie);
    ok(huge.status >= 400 && huge.status < 600 && huge.status !== 500, 'an oversized upload is refused at init: ' + huge.status + ' ' + (huge.data && huge.data.error));
    const big = await fetch(BASE + '/api/me', { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: u.cookie }, body: JSON.stringify({ x: 'a'.repeat(2 * 1024 * 1024) }) });
    ok(big.status === 413 || big.status === 400 || big.status === 404, 'a 2MB JSON body is refused by the global limit: ' + big.status);
  }

  // Part 6: «ماتظهرش السجل للأعضاء الجداد» متطبقة على السيرفر، وزرار «ابعت السجل» للأدمن بس.
  {
    const mk = async (n) => { const r = await call('POST', '/api/signup', { username: n, email: String(n) + '@test.local', name: 'عضو ' + n.slice(-1), password: PASS }); await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: n, y: n }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, r.cookie); return r.cookie; };
    const A = await mk('hist_a'), B = await mk('hist_b'), C = await mk('hist_c');
    for (const [x, y] of [[A, 'hist_b'], [B, 'hist_a'], [A, 'hist_c'], [C, 'hist_a']]) await call('POST', '/api/contacts', { username: y }, x);
    const g = await call('POST', '/api/groups', { name: 'جروب السجل', members: ['hist_b'], keys: { hist_a: W(1), hist_b: W(2) } }, A);
    const gid = g.data && g.data.id;
    ok(!!gid, 'group created');
    const hp = await call('PUT', '/api/groups/' + gid, { historyPerm: 'none' }, A);
    ok(hp.status === 200, 'admin turns off history for new members');
    const m1 = await call('POST', '/api/groups/' + gid + '/messages', { text: W('old'), epoch: 1 }, A);
    ok(m1.status === 200, 'an old message is sent before C joins');
    await sleep(15);
    const add = await call('POST', '/api/groups/' + gid + '/members', { username: 'hist_c', keys: { 1: W(3) } }, A);
    ok(add.status === 200, 'C is added');
    await sleep(15);
    await call('POST', '/api/groups/' + gid + '/messages', { text: W('new'), epoch: 1 }, B);
    const seeC = await call('GET', '/api/groups/' + gid + '/messages', undefined, C);
    const texts = (seeC.data.messages || []).filter((m) => m.kind !== 'system').map((m) => m.text);
    ok(!texts.includes(W('old')) && texts.includes(W('new')), 'the new member sees only messages after joining');
    const seeB = await call('GET', '/api/groups/' + gid + '/messages', undefined, B);
    ok((seeB.data.messages || []).some((m) => m.text === W('old')), 'existing members still see the old message');
    const notAdmin = await call('POST', '/api/groups/' + gid + '/members/hist_c/history', { keys: { 1: W(4) } }, B);
    ok(notAdmin.status === 403, 'a normal member cannot hand over the history');
    const give = await call('POST', '/api/groups/' + gid + '/members/hist_c/history', { keys: { 1: W(4) } }, A);
    ok(give.status === 200, 'the admin hands over the history');
    const seeC2 = await call('GET', '/api/groups/' + gid + '/messages', undefined, C);
    ok((seeC2.data.messages || []).some((m) => m.text === W('old')), 'after the admin sends the history, the new member sees the old message');
  }

  // Part 7: فيديو مشفّر في الجروب + علامة «محوّلة» + الملف مايتعادش استعماله.
  {
    const mk = async (n) => { const r = await call('POST', '/api/signup', { username: n, email: String(n) + '@test.local', name: 'عضو ' + n.slice(-1), password: PASS }); await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: n, y: n }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, r.cookie); return r.cookie; };
    const A = await mk('vid_a'), B = await mk('vid_b'), X = await mk('vid_x');
    await call('POST', '/api/contacts', { username: 'vid_b' }, A); await call('POST', '/api/contacts', { username: 'vid_a' }, B);
    const g = await call('POST', '/api/groups', { name: 'جروب الفيديو', members: ['vid_b'], keys: { vid_a: W(1), vid_b: W(2) } }, A);
    const gid = g.data.id;
    const bytes = new Uint8Array(4096).map((_, i) => i % 251);
    const r = await fetch(BASE + '/api/chatvideo', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: A }, body: bytes });
    const up = await r.json();
    ok(r.status === 201 && /^[a-f0-9]{32}\.bin$/.test(up.name), 'encrypted video uploads as an opaque blob');
    const tiny = await fetch(BASE + '/api/chatvideo', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: A }, body: new Uint8Array(10) });
    ok(tiny.status === 400, 'an empty video is refused');
    const anon = await fetch(BASE + '/api/chatvideo', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes });
    ok(anon.status === 401, 'video upload needs a session');
    const m = await call('POST', '/api/groups/' + gid + '/messages', { text: W('v'), epoch: 1, cid: 'v1', kind: 'video', file: up.name, forwarded: 1 }, A);
    ok(m.status === 200 && m.data.message.kind === 'video' && m.data.message.forwarded === true, 'a video message is stored with kind video and the forwarded mark');
    const again = await call('POST', '/api/groups/' + gid + '/messages', { text: W('v2'), epoch: 1, cid: 'v2', kind: 'video', file: up.name }, A);
    ok(again.status === 400, 'the same file cannot be attached to a second message');
    const getB = await fetch(BASE + m.data.message.media, { headers: { Cookie: B } });
    ok(getB.status === 200 && (await getB.arrayBuffer()).byteLength === 4096, 'a member downloads the encrypted bytes');
    const getX = await fetch(BASE + m.data.message.media, { headers: { Cookie: X } });
    ok(getX.status === 404 || getX.status === 403, 'an outsider cannot download the video: ' + getX.status);
  }

  // Part 8: مكالمة الجروب الصوتية — عضو بس، التوصيل بين المشاركين بس، وحد أقصى ٦.
  {
    const mk = async (n) => { const r = await call('POST', '/api/signup', { username: n, email: String(n) + '@test.local', name: 'عضو ' + n.slice(-1), password: PASS }); await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: n, y: n }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, r.cookie); return r.cookie; };
    const names = ['gc_a', 'gc_b', 'gc_c', 'gc_d', 'gc_e', 'gc_f', 'gc_g'];
    const ck = {}; for (const n of names) ck[n] = await mk(n);
    const X = await mk('gc_x');
    for (const n of names.slice(1)) { await call('POST', '/api/contacts', { username: n }, ck.gc_a); await call('POST', '/api/contacts', { username: 'gc_a' }, ck[n]); }
    const keys = {}; for (const n of names) keys[n] = W(n);
    const g = await call('POST', '/api/groups', { name: 'جروب المكالمة', members: names.slice(1), keys }, ck.gc_a);
    ok(g.status === 201 || g.status === 200, 'call group created: ' + g.status + ' ' + JSON.stringify(g.data));
    const gid = g.data.id;
    const iceAnon = await call('GET', '/api/calls/ice');
    ok(iceAnon.status === 401, 'ICE servers need a session');
    const ice = await call('GET', '/api/calls/ice', undefined, ck.gc_a);
    ok(ice.status === 200 && Array.isArray(ice.data.iceServers) && ice.data.turn === false, 'ICE servers returned (STUN only without TURN env)');
    const box = new Map();
    const wsOf = async (n, c) => { const w = await openWs(c); const q = []; w.on('message', (raw) => { try { q.push(JSON.parse(String(raw))); } catch (e) { /* ignore */ } }); box.set(n, q); return w; };
    const wait = async (n, pred, ms = 2500) => { const end = Date.now() + ms; while (Date.now() < end) { const hit = box.get(n).find(pred); if (hit) return hit; await sleep(30); } return null; };
    const W_ = {}; for (const n of names) W_[n] = await wsOf(n, ck[n]);
    const wx = await wsOf('gc_x', X);
    wx.send(JSON.stringify({ type: 'gcall_join', groupId: gid }));
    ok(!!(await wait('gc_x', (m) => m.type === 'gcall_error' && m.code === 'not_member')), 'an outsider cannot join the group call');
    W_.gc_a.send(JSON.stringify({ type: 'gcall_join', groupId: gid }));
    const j1 = await wait('gc_a', (m) => m.type === 'gcall_joined');
    ok(!!j1 && j1.peers.length === 0, 'first member starts the call');
    ok(!!(await wait('gc_b', (m) => m.type === 'gcall_ring' && m.groupId === gid)), 'other members get the ring');
    ok(!(await wait('gc_x', (m) => m.type === 'gcall_ring', 300)), 'the outsider gets no ring');
    W_.gc_b.send(JSON.stringify({ type: 'gcall_join', groupId: gid }));
    const j2 = await wait('gc_b', (m) => m.type === 'gcall_joined');
    ok(!!j2 && j2.peers.length === 1 && j2.peers[0].username === 'gc_a', 'second member sees the first one');
    ok(!!(await wait('gc_a', (m) => m.type === 'gcall_peer' && m.username === 'gc_b')), 'the first member is told about the newcomer');
    W_.gc_b.send(JSON.stringify({ type: 'gcall_signal', groupId: gid, to: 'gc_a', data: { sdp: { type: 'offer', sdp: 'v=0 test' } } }));
    const sig = await wait('gc_a', (m) => m.type === 'gcall_signal' && m.from === 'gc_b');
    ok(!!sig && sig.sdp.sdp === 'v=0 test', 'offer is relayed between participants');
    W_.gc_c.send(JSON.stringify({ type: 'gcall_signal', groupId: gid, to: 'gc_a', data: { sdp: { type: 'offer', sdp: 'sneaky' } } }));
    ok(!(await wait('gc_a', (m) => m.type === 'gcall_signal' && m.from === 'gc_c', 400)), 'a member not in the call cannot send signals');
    for (const n of ['gc_c', 'gc_d', 'gc_e', 'gc_f']) { W_[n].send(JSON.stringify({ type: 'gcall_join', groupId: gid })); await wait(n, (m) => m.type === 'gcall_joined'); }
    W_.gc_g.send(JSON.stringify({ type: 'gcall_join', groupId: gid }));
    ok(!!(await wait('gc_g', (m) => m.type === 'gcall_error' && m.code === 'full')), 'the seventh person is refused (max 6)');
    W_.gc_b.close();
    ok(!!(await wait('gc_a', (m) => m.type === 'gcall_left' && m.username === 'gc_b')), 'a closed socket leaves the call');
    for (const w of Object.values(W_)) { try { w.close(); } catch (e) { /* ignore */ } }
    try { wx.close(); } catch (e) { /* ignore */ }
  }

  stopServer();
  rmSync(DATA_DIR, { recursive: true, force: true });
  console.log(failures ? failures + ' FAILED' : 'all phase-0 security checks passed');
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); stopServer(); process.exit(1); });
