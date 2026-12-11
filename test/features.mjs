import { completeTestGreetings } from './greeting-fixture.mjs';
// Checks for the newer features: replies, edit, delete, photos, reactions, disappearing messages,
// private accounts with follow requests, and password change with the private key re-wrapped.
// Runs a real server on a temp data folder with a short sweep interval. Run: npm test
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import WebSocket from 'ws';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Keep the temporary server on a high, fetch-safe port. Some low ports in
// the old range are rejected by Node's fetch as unsafe ports.
const PORT = 48000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-feat-'));
const PASS = 'test1234pass';
let failures = 0;
let server = null;
let serverOut = '';

function ok(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', SWEEP_MS: '200', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const onData = d => { out += d; serverOut += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', onData);
    server.stderr.on('data', d => { out += d; serverOut += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code + '\n' + out)); });
    setTimeout(() => reject(new Error('server did not start\n' + out)), 10000);
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    server.once('exit', () => resolve());
    server.kill('SIGTERM');
    setTimeout(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } }, 3000);
    server = null;
  });
}

async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null;
  try { data = await r.json(); } catch (e) { /* no body */ }
  const sc = r.headers.get('set-cookie') || '';
  const m = sc.match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null };
}
// Raw bytes upload (photos and voice are opaque encrypted blobs to the server).
async function callRaw(path, bytes, cookie) {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: cookie }, body: bytes });
  let data = null;
  try { data = await r.json(); } catch (e) { /* no body */ }
  return { status: r.status, data };
}

function openWs(cookie) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: cookie } });
    const events = [];
    const waiters = [];
    ws.on('message', raw => {
      const ev = JSON.parse(raw.toString());
      events.push(ev);
      for (const w of waiters.slice()) if (w.test(ev)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(ev); }
    });
    ws.on('open', () => resolve({
      ws, events,
      send: obj => ws.send(JSON.stringify(obj)),
      next: (test, ms = 4000) => new Promise((res, rej) => {
        const found = events.find(test);
        if (found) return res(found);
        const t = setTimeout(() => rej(new Error('timeout waiting for event')), ms);
        waiters.push({ test, resolve: v => { clearTimeout(t); res(v); } });
      }),
      close: () => ws.close(),
    }));
    ws.on('error', reject);
  });
}

// Builds a wrapped private key the same way the browser does: a fresh ECDH P-256 key, wrapped under the password.
async function makeWrapped(password) {
  const { WaslaWrap } = globalThis.__wrap;
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await WaslaWrap.wrapKey(password, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pkcs8));
  return { pkcs8, wrapped: { v: 1, it: WaslaWrap.iterations, salt: WaslaWrap.b64(salt), iv: WaslaWrap.b64(iv), ct: WaslaWrap.b64(ct) } };
}

// Key blobs: new ones store their iteration count, and blobs made before the count was stored still open.
async function checkKeyBlobs() {
  const { WaslaWrap } = globalThis.__wrap;
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const oldKey = await WaslaWrap.wrapKey('oldpass123', salt, 310000);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, oldKey, pkcs8));
  const legacy = { v: 1, salt: WaslaWrap.b64(salt), iv: WaslaWrap.b64(iv), ct: WaslaWrap.b64(ct) };
  const legacyOpen = await WaslaWrap.unwrapBytes('oldpass123', legacy);
  ok(Buffer.from(legacyOpen).equals(Buffer.from(pkcs8)), 'a key blob made before the iteration count was stored still opens');
  const moved = await WaslaWrap.rewrap('oldpass123', 'newpass456', legacy);
  ok(moved.it === WaslaWrap.iterations && WaslaWrap.iterations >= 600000, 're-wrapping on a password change stores the stronger count');
  const movedOpen = await WaslaWrap.unwrapBytes('newpass456', moved);
  ok(Buffer.from(movedOpen).equals(Buffer.from(pkcs8)), 'the upgraded blob opens with the new password');
  let badCount = false;
  try { await WaslaWrap.unwrapBytes('oldpass123', { ...legacy, it: 1000 }); } catch (e) { badCount = true; }
  ok(badCount, 'a key blob with a weaker count is refused');
}

async function loadWrap() {
  // Loads the same classic script the browser loads, so the test runs the shipped code.
  const src = readFileSync(join(ROOT, 'public', 'keywrap.js'), 'utf8');
  const sandbox = { WaslaWrap: null };
  new Function('window', src)(sandbox);
  globalThis.__wrap = sandbox;
}

const B64 = 'QUJDREVGRw==';

async function main() {
  await loadWrap();
  await checkKeyBlobs();
  await startServer();
  ok((await call('GET', '/healthz')).status === 200, 'server is up for feature checks');

  const ann = await call('POST', '/api/signup', { username: 'ann_f', email: String('ann_f') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const ben = await call('POST', '/api/signup', { username: 'ben_f', email: String('ben_f') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const cara = await call('POST', '/api/signup', { username: 'cara_f', email: String('cara_f') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(ann.status === 201 && ben.status === 201 && cara.status === 201, 'three members sign up');
  await call('POST', '/api/contacts', { username: 'ben_f' }, ann.cookie);
  await call('POST', '/api/contacts', { username: 'ann_f' }, ben.cookie);

  const A = await openWs(ann.cookie);
  const B = await openWs(ben.cookie);
  await A.next(e => e.type === 'hello');
  await B.next(e => e.type === 'hello');

  // ----- replies -----
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, cid: 'f-1' });
  const m1 = await A.next(e => e.type === 'ack' && e.cid === 'f-1');
  ok(m1.msg.replyTo === null && m1.msg.edited === false && m1.msg.deleted === false, 'a new message has no reply, edit or delete flags');
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, cid: 'f-2', replyTo: m1.msg.id });
  const m2 = await A.next(e => e.type === 'ack' && e.cid === 'f-2');
  ok(m2.msg.replyTo === m1.msg.id, 'a reply points at the message it answers');
  const gotReply = await B.next(e => e.type === 'message' && e.msg.id === m2.msg.id);
  ok(gotReply.msg.replyTo === m1.msg.id, 'the other member gets the reply link');
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, cid: 'f-3', replyTo: 987654 });
  const badReply = await A.next(e => e.type === 'error' && e.cid === 'f-3');
  ok(badReply.code === 'bad_reply', 'a reply to a message that is not in this chat is refused');

  // ----- edit -----
  const editTarget = m2.msg.id;
  const editNoAuth = await call('PATCH', `/api/messages/${editTarget}`, { text: 'RURJVA==' }, ben.cookie);
  ok(editNoAuth.status === 404, 'only the sender can edit a message');
  const edited = await call('PATCH', `/api/messages/${editTarget}`, { text: 'RURJVA==' }, ann.cookie);
  ok(edited.status === 200 && edited.data.msg.edited === true && edited.data.msg.text === 'RURJVA==', 'the sender can edit an encrypted text message');
  const editEv = await B.next(e => e.type === 'edit' && e.msg.id === editTarget);
  ok(editEv.msg.text === 'RURJVA==' && editEv.msg.edited === true, 'the other member gets the edit live');
  const badEdit = await call('PATCH', `/api/messages/${editTarget}`, { text: '' }, ann.cookie);
  ok(badEdit.status === 400, 'an empty edit is refused');

  // ----- delete -----
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, cid: 'f-4' });
  const m4 = await A.next(e => e.type === 'ack' && e.cid === 'f-4');
  const delOutsider = await call('DELETE', '/api/messages/99999999', undefined, ben.cookie);
  ok(delOutsider.status === 404, 'an unknown message cannot be deleted');
  const del = await call('DELETE', `/api/messages/${m4.msg.id}`, undefined, ann.cookie);
  ok(del.status === 200 && del.data.ok === true, 'the sender can delete their message');
  const delEv = await B.next(e => e.type === 'deleted' && e.msg.id === m4.msg.id);
  ok(delEv.msg.deleted === true && delEv.msg.text === '', 'the other member sees a deleted placeholder with no text');
  const hist = await call('GET', '/api/messages?with=ben_f', undefined, ann.cookie);
  const histDel = hist.data.messages.find(m => m.id === m4.msg.id);
  ok(histDel && histDel.deleted === true && histDel.text === '', 'a deleted message stays in history as a placeholder');
  const editGone = await call('PATCH', `/api/messages/${m4.msg.id}`, { text: 'RURJVA==' }, ann.cookie);
  ok(editGone.status === 409, 'a deleted message cannot be edited');

  // ----- reactions -----
  const react = await call('POST', `/api/messages/${m1.msg.id}/react`, { emoji: '👍' }, ben.cookie);
  ok(react.status === 200 && react.data.reactions.length === 1 && react.data.reactions[0].mine === true, 'a member can react to a message in their chat');
  const reactAnn = await A.next(e => e.type === 'reaction' && e.id === m1.msg.id && e.reactions && e.reactions.length === 1);
  ok(reactAnn.reactions[0].emoji === '👍' && reactAnn.reactions[0].mine === false, 'the sender sees the reaction live, not marked as theirs');
  const toggleOff = await call('POST', `/api/messages/${m1.msg.id}/react`, { emoji: '👍' }, ben.cookie);
  ok(toggleOff.status === 200 && toggleOff.data.reactions.length === 0, 'the same reaction again removes it');
  const badEmoji = await call('POST', `/api/messages/${m1.msg.id}/react`, { emoji: '🦄' }, ben.cookie);
  ok(badEmoji.status === 400, 'an emoji outside the set is refused');
  const outsider = await call('POST', `/api/messages/${m1.msg.id}/react`, { emoji: '😂' }, cara.cookie);
  ok(outsider.status === 404, 'a member outside the chat cannot react to its messages');

  // ----- photos -----
  const photoBytes = Buffer.alloc(3000, 7);
  const up = await callRaw('/api/photo', photoBytes, ann.cookie);
  ok(up.status === 201 && /^[a-f0-9]{32}\.bin$/.test(up.data.name), 'an encrypted photo is uploaded and gets a file name');
  const photoName = up.data.name;
  const tooBig = await callRaw('/api/photo', Buffer.alloc(1600 * 1024, 1), ann.cookie);
  ok(tooBig.status === 413 || tooBig.status === 400, 'a photo over the size limit is refused');
  const unauthUp = await callRaw('/api/photo', photoBytes, '');
  ok(unauthUp.status === 401, 'a photo upload needs a signed-in member');
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 0, kind: 'photo', file: photoName, cid: 'ph-0' });
  const plainPhoto = await A.next(e => e.type === 'error' && e.cid === 'ph-0');
  ok(plainPhoto.code === 'bad_text', 'a photo must be sent encrypted');
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, kind: 'photo', file: photoName, cid: 'ph-1', replyTo: m1.msg.id });
  const photoAck = await A.next(e => e.type === 'ack' && e.cid === 'ph-1');
  ok(photoAck.msg.kind === 'photo' && photoAck.msg.voice === '/api/voice/' + photoName, 'the photo message is stored as a photo');
  const deleteQuoted = await call('DELETE', `/api/messages/${m1.msg.id}`, undefined, ann.cookie);
  ok(deleteQuoted.status === 200, 'the original quoted message may be deleted after the photo was saved');
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, kind: 'photo', file: photoName, cid: 'ph-1', replyTo: m1.msg.id });
  const photoRetry = await A.next(e => e.type === 'ack' && e.cid === 'ph-1');
  ok(photoRetry.msg.id === photoAck.msg.id, 'retrying a saved photo after its quoted message is deleted returns the same ack without a second message');
  const fetched = await fetch(BASE + '/api/voice/' + photoName, { headers: { Cookie: ben.cookie } });
  ok(fetched.status === 200 && Buffer.from(await fetched.arrayBuffer()).equals(photoBytes), 'the other member can download the photo bytes once it is sent');
  const stranger = await fetch(BASE + '/api/voice/' + photoName, { headers: { Cookie: cara.cookie } });
  ok(stranger.status === 404, 'a member outside the chat cannot download the photo');
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, kind: 'photo', file: photoName, cid: 'ph-2' });
  const photoReuse = await A.next(e => e.type === 'error' && e.cid === 'ph-2');
  ok(photoReuse.code === 'bad_voice', 'the same photo cannot be sent twice');
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, kind: 'photo', file: '../../etc/passwd', cid: 'ph-3' });
  const photoPath = await A.next(e => e.type === 'error' && e.cid === 'ph-3');
  ok(photoPath.code === 'bad_voice', 'a photo name that is not an upload is refused');

  // ----- disappearing messages -----
  const badTimer = await call('PUT', '/api/chats/ben_f/timer', { seconds: 3600 }, ann.cookie);
  ok(badTimer.status === 400, 'an unlisted timer is refused');
  const setTimer = await call('PUT', '/api/chats/ben_f/timer', { seconds: 86400 }, ann.cookie);
  ok(setTimer.status === 200 && setTimer.data.seconds === 86400, 'a 24 hour timer can be set for a chat');
  const timerEv = await B.next(e => e.type === 'timer' && e.seconds === 86400);
  ok(timerEv.with === 'ann_f', 'the other member is told the timer changed');
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, cid: 'tm-1' });
  const tAck = await A.next(e => e.type === 'ack' && e.cid === 'tm-1');
  ok(typeof tAck.msg.expiresAt === 'number' && tAck.msg.expiresAt > Date.now() + 86000 * 1000, 'a message sent under the timer gets an expiry time');
  const histT = await call('GET', '/api/messages?with=ben_f', undefined, ann.cookie);
  ok(histT.data.timer === 86400, 'history reports the chat timer');
  const db = new Database(join(DATA_DIR, 'wasla.db'));
  db.prepare('UPDATE messages SET expires_at = ? WHERE id = ?').run(Date.now() - 1000, tAck.msg.id);
  const gone = await B.next(e => e.type === 'gone' && (e.ids || []).includes(tAck.msg.id), 5000).catch(() => null);
  ok(!!gone, 'an expired message is removed and the other member is told');
  const after = await call('GET', '/api/messages?with=ben_f', undefined, ann.cookie);
  ok(!after.data.messages.some(m => m.id === tAck.msg.id), 'an expired message is gone from history');
  const offTimer = await call('PUT', '/api/chats/ben_f/timer', { seconds: 0 }, ann.cookie);
  ok(offTimer.status === 200 && offTimer.data.seconds === 0, 'the timer can be turned off');
  A.send({ type: 'message', to: 'ben_f', text: B64, enc: 1, cid: 'tm-2' });
  const tAck2 = await A.next(e => e.type === 'ack' && e.cid === 'tm-2');
  ok(tAck2.msg.expiresAt === null, 'with the timer off a message does not expire');

  // ----- private accounts -----
  const priv = await call('PUT', '/api/me/privacy', { private: true }, cara.cookie);
  ok(priv.status === 200 && priv.data.private === true, 'a member can make the account private');
  const badPriv = await call('PUT', '/api/me/privacy', { private: 'yes' }, cara.cookie);
  ok(badPriv.status === 400, 'a privacy value must be true or false');
  const privatePost = await call('POST', '/api/posts', { body: 'سر خاص' }, cara.cookie);
  const privatePostId = privatePost.data.post.id;
  const feedBefore = await call('GET', '/api/feed', undefined, ann.cookie);
  ok(!feedBefore.data.posts.some(p => p.body === 'سر خاص'), 'a private member post is hidden from non-followers in the feed');
  const directPrivateComments = await call('GET', `/api/posts/${privatePostId}/comments`, undefined, ann.cookie);
  const directPrivateLike = await call('POST', `/api/posts/${privatePostId}/like`, undefined, ann.cookie);
  const directPrivateComment = await call('POST', `/api/posts/${privatePostId}/comments`, { body: 'محاولة مباشرة' }, ann.cookie);
  ok(directPrivateComments.status === 404 && directPrivateLike.status === 404 && directPrivateComment.status === 404, 'private post actions are refused before approval');
  const hiddenHistory = await call('GET', '/api/messages?with=cara_f', undefined, ann.cookie);
  ok(hiddenHistory.status === 404, 'message history for a non-contact is refused');
  // Ann is public by default, and a public account's follow of a private account goes through at once. Make her
  // private so this part tests the request path.
  await call('PUT', '/api/me/privacy', { private: true }, ann.cookie);
  const req1 = await call('POST', '/api/follow/cara_f', undefined, ann.cookie);
  ok(req1.status === 200 && req1.data.requested === true && req1.data.followed === false, 'following a private account sends a request instead');
  const profLocked = await call('GET', '/api/profile/cara_f', undefined, ann.cookie);
  ok(profLocked.data.profile.locked === true && profLocked.data.profile.requested === true && profLocked.data.items.length === 0, 'a locked profile shows no posts and shows the request state');
  const waiting = await call('GET', '/api/follow-requests', undefined, cara.cookie);
  ok(waiting.data.requests.some(r => r.username === 'ann_f'), 'the private member sees the waiting request');
  const notis = await call('GET', '/api/notifications', undefined, cara.cookie);
  ok(JSON.stringify(notis.data).includes('follow_request'), 'the private member is notified of the request');
  const approve = await call('POST', '/api/follow-requests/ann_f/approve', undefined, cara.cookie);
  ok(approve.status === 200, 'the private member can approve a request');
  const feedAfter = await call('GET', '/api/feed', undefined, ann.cookie);
  ok(feedAfter.data.posts.some(p => p.body === 'سر خاص'), 'after approval the post shows in the feed');
  const followingFeed = await call('GET', '/api/feed?scope=following', undefined, ann.cookie);
  ok(followingFeed.status === 200 && followingFeed.data.posts.some(p => p.body === 'سر خاص'), 'the Following feed shows posts of people ann follows');
  const followingNone = await call('GET', '/api/feed?scope=following', undefined, ben.cookie);
  ok(followingNone.status === 200 && !followingNone.data.posts.some(p => p.body === 'سر خاص'), 'the Following feed hides posts of people the viewer does not follow');
  const profOpen = await call('GET', '/api/profile/cara_f', undefined, ann.cookie);
  ok(profOpen.data.profile.followed === true && profOpen.data.profile.locked === false, 'after approval the profile opens');
  await call('POST', '/api/follow/cara_f', undefined, ann.cookie); // unfollow again, so later checks start clean
  await call('POST', '/api/follow/cara_f', undefined, ann.cookie); // a new request
  const deny = await call('POST', '/api/follow-requests/ann_f/deny', undefined, cara.cookie);
  ok(deny.status === 200, 'the private member can deny a request');
  const waitingAfter = await call('GET', '/api/follow-requests', undefined, cara.cookie);
  ok(!waitingAfter.data.requests.some(r => r.username === 'ann_f'), 'a denied request is removed');
  const profDenied = await call('GET', '/api/profile/cara_f', undefined, ann.cookie);
  ok(profDenied.data.profile.requested === false && profDenied.data.profile.followed === false, 'a denied member is not following and has no request');
  const turnOff = await call('PUT', '/api/me/privacy', { private: false }, cara.cookie);
  ok(turnOff.status === 200 && turnOff.data.private === false, 'a member can open the account again');
  const profPublic = await call('GET', '/api/profile/cara_f', undefined, ben.cookie);
  ok(profPublic.data.profile.locked === false && profPublic.data.items.length > 0, 'an open account shows its posts to everyone');

  // ----- password change with the private key re-wrapped -----
  const eve = await call('POST', '/api/signup', { username: 'eve_f', email: String('eve_f') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(eve.status === 201, 'a member signs up for the password change check');
  const { pkcs8, wrapped } = await makeWrapped(PASS);
  const keys = await call('PUT', '/api/keys', { publicKey: '{"kty":"EC","crv":"P-256"}', wrappedKey: JSON.stringify(wrapped) }, eve.cookie);
  ok(keys.status === 200, 'key material is stored for the member');
  const other = await call('POST', '/api/login', { username: 'eve_f', email: String('eve_f') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const otherCookie = other.cookie;
  const pwWrong = await call('POST', '/api/password/change', { oldPassword: 'wrongpass1', newPassword: 'newpass1234', wrappedKey: '{}' }, eve.cookie);
  ok(pwWrong.status === 403 && pwWrong.data.error === 'wrong_password', 'a wrong current password is refused');
  const pwWeak = await call('POST', '/api/password/change', { oldPassword: PASS, newPassword: 'short', wrappedKey: '{}' }, eve.cookie);
  ok(pwWeak.status === 400, 'a weak new password is refused');
  const pwNoKeys = await call('POST', '/api/password/change', { oldPassword: PASS, newPassword: 'newpass1234' }, eve.cookie);
  ok(pwNoKeys.status === 400 && pwNoKeys.data.error === 'bad_keys', 'a change without the re-wrapped key is refused when keys exist');
  const NEW = 'newpass1234';
  const rewrapped = await globalThis.__wrap.WaslaWrap.rewrap(PASS, NEW, wrapped);
  const pwOk = await call('POST', '/api/password/change', { oldPassword: PASS, newPassword: NEW, wrappedKey: JSON.stringify(rewrapped) }, eve.cookie);
  ok(pwOk.status === 200 && pwOk.data.ok === true, 'the password changes when the old one is right');
  const meOther = await call('GET', '/api/me', undefined, otherCookie);
  ok(meOther.status === 401, 'other signed-in devices are signed out after the change');
  const meHere = await call('GET', '/api/me', undefined, eve.cookie);
  ok(meHere.status === 200, 'the device that made the change stays signed in');
  const loginOld = await call('POST', '/api/login', { username: 'eve_f', email: String('eve_f') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(loginOld.status === 401, 'the old password no longer logs in');
  const loginNew = await call('POST', '/api/login', { username: 'eve_f', password: NEW });
  ok(loginNew.status === 200, 'the new password logs in');
  const row = db.prepare('SELECT wrapped_key FROM users WHERE username = ?').get('eve_f');
  const stored = JSON.parse(row.wrapped_key);
  const back = await globalThis.__wrap.WaslaWrap.unwrapBytes(NEW, stored);
  ok(Buffer.from(back).equals(Buffer.from(pkcs8)), 'the same private key opens with the new password');
  let oldFails = false;
  try { await globalThis.__wrap.WaslaWrap.unwrapBytes(PASS, stored); } catch (e) { oldFails = true; }
  ok(oldFails, 'the stored key no longer opens with the old password');

  A.close(); B.close(); db.close();
}

main()
  .catch(e => { failures++; console.log('FAIL ' + e.message + (e.cause ? ' (' + e.cause.message + ')' : '')); console.log(serverOut.slice(-1500)); })
  .finally(async () => {
    await stopServer();
    rmSync(DATA_DIR, { recursive: true, force: true });
    console.log(failures ? `\n${failures} check(s) failed` : '\nall feature checks passed');
    process.exit(failures ? 1 : 0);
  });
