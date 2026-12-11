import { completeTestGreetings } from './greeting-fixture.mjs';
// End-to-end check: starts the server on a temp data folder, signs up two users,
// talks over WebSocket, checks ticks, restarts the server and checks history,
// then checks a wrong password and the login rate limit.
// Run: npm test
// Local requests must bypass any HTTP proxy set in the environment.
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { randomBytes } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Keep the temporary server on a high, fetch-safe port. Some low ports in
// the old range are rejected by Node's fetch as unsafe ports.
let PORT = 0;
let BASE = '';
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-test-'));
const PASS = 'test1234pass';
let failures = 0;
let server = null;
let serverOut = ''; // everything the server printed, so the test can read codes from the console log
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const MP4 = Buffer.concat([Buffer.from('000000186674797069736f6d', 'hex'), Buffer.alloc(64)]); // an MP4 'ftyp' header, not an image

// Last 6-digit code the server printed after a given label (console mode).
function lastCode(label) {
  const all = [...serverOut.matchAll(new RegExp(label + ': (\\d{6})', 'g'))];
  return all.length ? all[all.length - 1][1] : null;
}

function ok(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Close each local request explicitly so repeated child-server restarts do not reuse sockets.
function localFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('connection', 'close');
  return fetch(url, { ...options, headers });
}

function startServer() {
  return new Promise((resolve, reject) => {
    // Use a fresh port on each restart so undici cannot reuse a keep-alive socket
    // that belonged to the previous server process.
    PORT = 47000 + Math.floor(Math.random() * 1000);
    BASE = `http://127.0.0.1:${PORT}`;
    // Gmail vars are blanked so the test always runs in console mode (codes go to the log).
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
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
    const child = server;
    server = null;
    if (!child || child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }, 3000).unref();
  });
}

// Small HTTP helper that returns status, JSON body and the session cookie if one is set.
async function call(method, path, body, cookie) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  let r;
  try {
    r = await localFetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    console.error(`request failed: ${method} ${path}`, e.cause || e);
    throw e;
  }
  if (method === 'POST' && path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null;
  try { data = await r.json(); } catch (e) { /* no body */ }
  const sc = r.headers.get('set-cookie') || '';
  const m = sc.match(/wasla_sid=[^;]+/);
  return { status: r.status, data, cookie: m ? m[0] : null, headers: r.headers };
}

// A WebSocket client that records every event it receives.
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

async function main() {
  await startServer();
  ok((await call('GET', '/healthz')).status === 200, 'server is up');

  // Sign up two users
  const a = await call('POST', '/api/signup', { username: 'layla_e2e', email: String('layla_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(a.status === 201 && a.cookie, 'signup alice returns 201 and a session cookie');
  const b = await call('POST', '/api/signup', { username: 'omar_e2e', email: String('omar_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(b.status === 201 && b.cookie, 'signup bob returns 201 and a session cookie');
  const dup = await call('POST', '/api/signup', { username: 'LAYLA_e2e', email: String('LAYLA_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(dup.status === 409 && dup.data.error === 'username_taken', 'duplicate username (any case) is refused');
  const weak = await call('POST', '/api/signup', { username: 'weak_e2e', email: String('weak_e2e') + '@test.local', name: 'ضعيف', password: 'short' });
  ok(weak.status === 400 && weak.data.error === 'bad_password', 'weak password is refused');
  const noCookie = await call('GET', '/api/me');
  ok(noCookie.status === 401, '/api/me without a session returns 401');

  // Search and add contact
  const found = await call('GET', '/api/users?q=omar_e2e', undefined, a.cookie);
  ok(found.status === 200 && found.data.users.some(u => u.username === 'omar_e2e'), 'search finds bob by username');
  const add = await call('POST', '/api/contacts', { username: 'omar_e2e' }, a.cookie);
  ok(add.status === 200 || add.status === 201, 'alice adds bob as a contact');
  const badAdd = await call('POST', '/api/contacts', { username: 'nobody_xyz_e2e' }, a.cookie);
  ok(badAdd.status === 404, 'adding an unknown user returns 404');

  // Real-time chat
  const A = await openWs(a.cookie);
  const B = await openWs(b.cookie);
  await A.next(e => e.type === 'hello');
  await B.next(e => e.type === 'hello');

  const cid = 'cid-' + Date.now();
  const text = 'QUJDREVGRw==';  // ciphertext from the browser; the server never reads it
  A.send({ type: 'message', to: 'omar_e2e', text, cid, enc: 1 });
  const ack = await A.next(e => e.type === 'ack' && e.cid === cid);
  ok(!!ack.msg && !!ack.msg.id && !Object.hasOwn(ack.msg, 'status'), 'alice gets a saved message ack without a delivery/read status');
  const got = await B.next(e => e.type === 'message' && e.msg.text === text);
  ok(got.msg.from === 'layla_e2e' && got.msg.to === 'omar_e2e', 'bob receives the message in real time');
  ok(!Object.hasOwn(got.msg, 'status'), 'recipient message contains no delivery/read status');

  // Typing indicator
  A.send({ type: 'typing', to: 'omar_e2e' });
  const typ = await B.next(e => e.type === 'typing' && e.from === 'layla_e2e');
  ok(!!typ, 'bob sees alice typing');

  // Idempotent resend with the same cid must not create a second message
  A.send({ type: 'message', to: 'omar_e2e', text, cid, enc: 1 });
  await sleep(400);
  const hist1 = await call('GET', '/api/messages?with=omar_e2e&limit=100', undefined, a.cookie);
  ok(hist1.data.messages.length === 1, 'a resend with the same id does not duplicate the message');
  ok(hist1.data.messages[0].text === text && hist1.data.messages[0].enc === true, 'the server stores the ciphertext exactly as sent');

  // Non-contact is refused
  A.send({ type: 'message', to: 'nobody_xyz_e2e', text: 'hi', cid: 'x-1' });
  const err = await A.next(e => e.type === 'error' && e.code === 'not_contact').catch(() => null);
  ok(!!err, 'messaging someone who is not a contact is refused');

  // Contacts list shows the last message and unread count
  const list = await call('GET', '/api/contacts', undefined, b.cookie);
  const fromAlice = list.data.contacts.find(c => c.username === 'layla_e2e');
  ok(fromAlice && fromAlice.last && fromAlice.last.text === text, 'bob contact list shows the last message');
  ok(fromAlice && fromAlice.unread === 1, 'unread count remains until the local chat cursor is advanced');
  const cursor = await call('POST', '/api/chats/layla_e2e/read', {}, b.cookie);
  ok(cursor.status === 200 && cursor.data.unread === 0, 'opening a chat advances only the recipient local unread cursor');
  const listAfterRead = await call('GET', '/api/contacts', undefined, b.cookie);
  ok(listAfterRead.data.contacts.find(c => c.username === 'layla_e2e')?.unread === 0, 'unread count is cleared after advancing the local cursor');
  await sleep(300);
  ok(!A.events.some(e => e.type === 'read' || e.type === 'group_read'), 'the sender gets no read receipt event (read receipts are removed)');

  A.close(); B.close();
  await sleep(200);

  // Restart the server and check history survives
  await stopServer();
  await startServer();
  const login = await call('POST', '/api/login', { username: 'layla_e2e', email: String('layla_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(login.status === 200 && login.cookie, 'alice can log in again after restart');
  const hist2 = await call('GET', '/api/messages?with=omar_e2e&limit=100', undefined, login.cookie);
  ok(hist2.data.messages.length === 1 && !Object.hasOwn(hist2.data.messages[0], 'status'), 'history survives a restart without read/delivery status');

  // Wrong password is refused
  const wrong = await call('POST', '/api/login', { username: 'omar_e2e', password: 'wrongpass999' });
  ok(wrong.status === 401 && wrong.data.error === 'invalid_credentials', 'wrong password is rejected with 401');
  ok(!wrong.cookie, 'wrong password sets no session cookie');

  // Login rate limit: 5 tries per 15 minutes per username
  let last = null;
  for (let i = 0; i < 6; i++) last = await call('POST', '/api/login', { username: 'omar_e2e', password: '' });
  ok(last.status === 429 && last.data.error === 'too_many', 'the 6th wrong login for the same name is rate limited');

  // Logout never deletes an account, with or without an email.
  const disposable = await call('POST', '/api/signup', { username: 'logout_e2e', email: String('logout_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const out = await call('POST', '/api/logout', {}, disposable.cookie);
  const me = await call('GET', '/api/me', undefined, disposable.cookie);
  const stillLogin = await call('POST', '/api/login', { username: 'logout_e2e', email: String('logout_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(out.status === 200 && me.status === 401 && stillLogin.status === 200, 'logout of an unlinked account ends the session and keeps the account');
  const legacy = await call('POST', '/api/logout', { deleteUnlinked: true }, stillLogin.cookie);
  const legacyLogin = await call('POST', '/api/login', { username: 'logout_e2e', email: String('logout_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(legacy.status === 200 && legacyLogin.status === 200, 'the old deleteUnlinked flag no longer deletes anything');

  // Security headers
  const page = await localFetch(BASE + '/');
  ok((page.headers.get('content-security-policy') || '').includes("script-src 'self'"), 'page sends a Content-Security-Policy');
  ok(page.headers.get('x-frame-options') === 'DENY', 'page sends X-Frame-Options DENY');
  await page.arrayBuffer();

  // Raw image upload helper (body is the file itself, type from Content-Type)
  const raw = async (path, buf, type, cookie) => {
    const r = await localFetch(BASE + path, { method: 'POST', headers: { 'Content-Type': type, Cookie: cookie }, body: buf });
    let data = null;
    try { data = await r.json(); } catch (e) { /* no body */ }
    return { status: r.status, data };
  };

  // Fresh session for alice (the earlier one was ended by logout)
  const relog = await call('POST', '/api/login', { username: 'layla_e2e', email: String('layla_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const AC = relog.cookie;
  ok(relog.status === 200 && !!AC, 'alice logs in again');

  // Posts: text, photo, validation
  const tp = await call('POST', '/api/posts', { body: 'أول بوست لليلى' }, AC);
  ok(tp.status === 201 && tp.data.post.kind === 'text' && tp.data.post.author.username === 'layla_e2e', 'alice publishes a text post');
  const postId = tp.data.post.id;
  const emptyPost = await call('POST', '/api/posts', { body: '   ' }, AC);
  ok(emptyPost.status === 400, 'an empty text post is refused');
  const pp = await raw('/api/posts/photo?caption=' + encodeURIComponent('صورة من الموبايل'), PNG, 'image/png', AC);
  ok(pp.status === 201 && pp.data.post.kind === 'photo' && /^\/uploads\/[a-f0-9]{32}\.png$/.test(pp.data.post.photo), 'alice posts a photo; the file gets a random safe name');
  const photoId = pp.data.post.id;
  const img = await localFetch(BASE + pp.data.post.photo, { headers: { Cookie: AC } });
  ok(img.status === 200 && img.headers.get('content-type') === 'image/png', 'a signed-in member can open the uploaded photo');
  await img.arrayBuffer();
  const imgAnon = await localFetch(BASE + pp.data.post.photo);
  ok(imgAnon.status === 401, 'an uploaded photo is not public without signing in');
  await imgAnon.arrayBuffer();
  const vid = await raw('/api/posts/photo', MP4, 'video/mp4', AC);
  ok(vid.status === 415 && vid.data.error === 'not_image', 'an MP4 video is rejected with 415');
  const fakeVideo = await raw('/api/posts/video', Buffer.alloc(2048, 0x61), 'application/octet-stream', AC);
  ok(fakeVideo.status === 415 && fakeVideo.data.error === 'bad_video', 'arbitrary bytes cannot be uploaded as a video');
  const fake = await raw('/api/posts/photo', Buffer.from('this is not a picture at all'), 'image/png', AC);
  ok(fake.status === 415, 'a file that only claims to be an image is rejected by its bytes');
  const huge = await raw('/api/posts/photo', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'image/png', AC);
  ok(huge.status === 413 && huge.data.error === 'too_large', 'a photo over 5 MB is refused');

  // Likes and comments (bob reacts to alice's posts)
  const l1 = await call('POST', `/api/posts/${postId}/like`, {}, b.cookie);
  ok(l1.status === 200 && l1.data.liked === true && l1.data.likes === 1, 'bob likes alice text post');
  const l2 = await call('POST', `/api/posts/${postId}/like`, {}, b.cookie);
  ok(l2.data.liked === false && l2.data.likes === 0, 'a second tap removes the like');
  await call('POST', `/api/posts/${postId}/like`, {}, b.cookie);
  const lp = await call('POST', `/api/posts/${photoId}/like`, {}, b.cookie);
  ok(lp.data.liked === true, 'bob likes the photo post too');
  const cm = await call('POST', `/api/posts/${postId}/comments`, { body: 'حلو أوي يا ليلى' }, b.cookie);
  ok(cm.status === 201 && cm.data.comment.body === 'حلو أوي يا ليلى', 'bob comments on the text post');
  const cl = await call('GET', `/api/posts/${postId}/comments`, undefined, AC);
  ok(cl.data.comments.length === 1 && cl.data.comments[0].author.username === 'omar_e2e', 'alice sees bob comment');
  const cNone = await call('POST', `/api/posts/${postId}/comments`, { body: '' }, b.cookie);
  ok(cNone.status === 400, 'an empty comment is refused');

  // Public feed, newest first, paging
  const feed = await call('GET', '/api/feed?limit=15', undefined, b.cookie);
  const fp = feed.data.posts.find(p => p.id === postId);
  ok(fp && fp.likes === 1 && fp.comments === 1 && fp.liked === true, 'bob sees alice text post in the public feed with counts');
  ok(feed.data.posts.some(p => p.id === photoId && p.photo && p.liked === true), 'bob sees alice photo post and his like');
  const olderPage = await call('GET', `/api/feed?limit=1&before=${photoId}`, undefined, b.cookie);
  ok(olderPage.data.posts.length === 1 && olderPage.data.posts[0].id === postId, 'feed paging with before= returns older posts');

  // Stories: visible to all, expire after 24 hours
  const st = await raw('/api/stories', PNG, 'image/png', AC);
  ok(st.status === 201 && /^\/uploads\/[a-f0-9]{32}\.png$/.test(st.data.story.url), 'alice adds a story');
  ok(Math.abs(st.data.story.expiresAt - st.data.story.ts - 24 * 3600 * 1000) < 1000, 'a story lasts 24 hours');
  const stories = await call('GET', '/api/stories', undefined, b.cookie);
  const lay = stories.data.stories.find(s => s.username === 'layla_e2e');
  ok(lay && lay.items.length === 1 && lay.items[0].url === st.data.story.url, 'bob sees alice story in the stories bar');
  const stImg = await localFetch(BASE + st.data.story.url, { headers: { Cookie: b.cookie } });
  ok(stImg.status === 200, 'bob can open the story photo');
  await stImg.arrayBuffer();

  // Profile photos: cover and avatar for every user
  const cv = await raw('/api/me/cover', PNG, 'image/png', AC);
  ok([200, 201].includes(cv.status) && cv.data.url && cv.data.url.startsWith('/uploads/'), 'alice sets a cover photo');
  const av = await raw('/api/me/avatar', PNG, 'image/png', b.cookie);
  ok([200, 201].includes(av.status) && av.data.url, 'bob sets a profile photo');
  const prof = await call('GET', '/api/profile/layla_e2e', undefined, b.cookie);
  ok(prof.status === 200 && prof.data.profile.cover && prof.data.profile.isMe === false, 'bob sees alice profile with her cover');
  ok(prof.data.profile.posts === 2 && prof.data.items.length === 2, 'alice profile lists her posts');
  const myProf = await call('GET', '/api/profile/omar_e2e', undefined, b.cookie);
  ok(myProf.data.profile.avatar && myProf.data.profile.isMe === true, 'bob profile shows his own profile photo');
  const noProf = await call('GET', '/api/profile/nobody_xyz_e2e', undefined, b.cookie);
  ok(noProf.status === 404, 'a profile for an unknown name returns 404');

  // Gmail link (console mode): code is printed to the server log
  const ms = await call('POST', '/api/account/email/start', { email: 'Layla.Test@Example.com' }, AC);
  ok(ms.status === 200 && ms.data.sent === true, 'alice asks for a Gmail link code');
  const linkCode = lastCode('ربط الإيميل بحسابك');
  ok(!!linkCode, 'without Gmail settings the code is printed in the server log');
  const bad = await call('POST', '/api/account/email/confirm', { code: linkCode === '000000' ? '111111' : '000000' }, AC);
  ok(bad.status >= 400 && bad.data.error, 'a wrong link code is refused');
  const good = await call('POST', '/api/account/email/confirm', { code: linkCode }, AC);
  ok(good.status === 200 && good.data.emailLinked === true, 'the right link code connects the Gmail');
  const acc = await call('GET', '/api/account', undefined, AC);
  ok(acc.data.emailLinked === true && acc.data.email && acc.data.email !== 'layla.test@example.com', 'account shows the Gmail masked');

  // Password reset by emailed code (linked account)
  const rs = await call('POST', '/api/password/reset/start', { username: 'layla_e2e' });
  ok(rs.status === 200 && rs.data.sent === true, 'reset code is requested for a linked account');
  const resetCode = lastCode('استعادة كلمة السر');
  ok(!!resetCode, 'the reset code is printed in the server log');
  const rsNo = await call('POST', '/api/password/reset/start', { username: 'nobody_xyz_e2e' });
  ok(rsNo.status === 200 && rsNo.data.sent === true, 'reset start gives the same answer for unknown names');

  // حساب من غير إيميل: الغريب وناس تانية بياخدوا نفس الرد المتعادل، وصاحب الحساب بس بيعرف الحقيقة.
  const nmSignup = await call('POST', '/api/signup', { username: 'nomail_e2e', email: String('nomail_e2e') + '@test.local', name: 'من غير إيميل', password: PASS });
  const NC = nmSignup.cookie;
  ok(nmSignup.status === 201 && !!NC, 'an account with no email is created for the reset check');
  const nmOut = await call('POST', '/api/password/reset/start', { username: 'nomail_e2e' });
  ok(nmOut.status === 200 && nmOut.data.sent === true, 'a signed-out request for a no-email account keeps the neutral answer');
  const nmOther = await call('POST', '/api/password/reset/start', { username: 'nomail_e2e' }, AC);
  ok(nmOther.status === 200 && nmOther.data.sent === true, 'another signed-in member gets the neutral answer too');
  const nmIn = await call('POST', '/api/password/reset/start', { username: 'nomail_e2e' }, NC);
  ok(nmIn.status === 200 && nmIn.data.sent === false && nmIn.data.error === 'no_email', 'the member with no email is told the truth instead of waiting for mail');
  const newPass = 'newpass5678';
  const rc = await call('POST', '/api/password/reset/confirm', { username: 'layla_e2e', code: resetCode, password: newPass });
  ok(rc.status === 200 && rc.data.ok === true, 'reset works with the emailed code and a new password');
  const oldLogin = await call('POST', '/api/login', { username: 'layla_e2e', email: String('layla_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(oldLogin.status === 401, 'the old password no longer works');
  const newLogin = await call('POST', '/api/login', { username: 'layla_e2e', password: newPass });
  ok(newLogin.status === 200 && !!newLogin.cookie, 'the new password logs alice in');
  const oldSession = await call('GET', '/api/me', undefined, AC);
  ok(oldSession.status === 401, 'the reset signs out old sessions');
  const stillThere = await call('GET', '/api/profile/layla_e2e', undefined, newLogin.cookie);
  ok(stillThere.status === 200 && stillThere.data.profile.posts === 2, 'account and posts are kept after a reset');
  await extraChecks(newLogin.cookie);
}

// Sign-up without a name, end-to-end key blobs, message and comment like toggles,
// encrypted voice notes, plain text refused for people, and account delete.
async function extraChecks(linkedCookie) {
  const KEY = JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'AAAA', y: 'AAAA' });
  const WRAP = JSON.stringify({ salt: 'AAAA', iv: 'AAAA', ct: 'AAAA' });
  const m = await call('POST', '/api/signup', { username: 'mona_e2e', email: String('mona_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(m.status === 201 && m.data.user.username === 'mona_e2e' && m.data.user.name === 'اسم تجريبي', 'signup stores the display name it was given');
  const noName = await call('POST', '/api/signup', { username: 'nameless_e2e', email: 'nameless_e2e@test.local', password: PASS });
  ok(noName.status === 400 && noName.data.error === 'bad_name', 'a signup with no display name is refused');
  const setName = await call('POST', '/api/me/name', { name: 'منى' }, m.cookie);
  ok(setName.status === 200 && setName.data.user.name === 'منى' && setName.data.user.named === true, 'an account can set its display name once');
  const n = await call('POST', '/api/signup', { username: 'nour_e2e', email: String('nour_e2e') + '@test.local', name: 'نور', password: PASS, publicKey: KEY, wrappedKey: WRAP });
  ok(n.status === 201 && n.data.user.keys && n.data.user.keys.wrapped.ct === 'AAAA', 'signup can carry the end-to-end key blobs');
  const up = await call('PUT', '/api/keys', { publicKey: KEY, wrappedKey: WRAP }, m.cookie);
  ok(up.status === 200, 'a user without keys uploads them once');
  const upAgain = await call('PUT', '/api/keys', { publicKey: KEY, wrappedKey: WRAP }, m.cookie);
  ok(upAgain.status === 409, 'keys cannot be replaced by a second upload');
  const pk = await call('GET', '/api/keys/mona_e2e', undefined, n.cookie);
  ok(pk.status === 200 && pk.data.publicKey && pk.data.publicKey.x === 'AAAA', 'a contact can fetch the public key');
  const meKeys = await call('GET', '/api/me', undefined, m.cookie);
  ok(meKeys.data.user.keys && meKeys.data.user.keys.publicKey.crv === 'P-256', 'sign-in state carries the locked key blob');
  await call('POST', '/api/contacts', { username: 'nour_e2e' }, m.cookie);

  const M = await openWs(m.cookie);
  const N = await openWs(n.cookie);
  await M.next(e => e.type === 'hello');
  await N.next(e => e.type === 'hello');
  M.send({ type: 'message', to: 'nour_e2e', text: 'QUJD', enc: 1, cid: 'e-1' });
  const ack = await M.next(e => e.type === 'ack' && e.cid === 'e-1');
  ok(ack.msg.enc === true && ack.msg.text === 'QUJD', 'an encrypted message is stored as ciphertext');
  M.send({ type: 'message', to: 'nour_e2e', text: 'plain words', cid: 'e-2' });
  const plainErr = await M.next(e => e.type === 'error' && e.cid === 'e-2');
  ok(plainErr.code === 'bad_text', 'plain text to a person is refused');

  const mid = ack.msg.id;
  const l1 = await call('POST', `/api/messages/${mid}/like`, undefined, n.cookie);
  ok(l1.status === 200 && l1.data.liked === true && l1.data.likes === 1, 'a message can be liked');
  const lb = await N.next(e => e.type === 'mlike' && e.id === mid && e.likes === 1);
  ok(!!lb, 'the sender gets the new like count in real time');
  const hist = await call('GET', '/api/messages?with=nour_e2e', undefined, m.cookie);
  ok(hist.data.messages[0].likes === 1 && hist.data.messages[0].liked === false, 'history shows the like count for the viewer');
  const l2 = await call('POST', `/api/messages/${mid}/like`, undefined, n.cookie);
  ok(l2.data.liked === false && l2.data.likes === 0, 'a second tap on a message removes the like');
  const kareem = await call('POST', '/api/signup', { username: 'kareem_e2e', email: String('kareem_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const lx = await call('POST', `/api/messages/${mid}/like`, undefined, kareem.cookie);
  ok(lx.status === 404, 'someone outside the chat cannot like the message');

  const blob = randomBytes(3000);
  const vUp = await localFetch(BASE + '/api/voice', { method: 'POST', headers: { Cookie: m.cookie, 'Content-Type': 'application/octet-stream' }, body: blob });
  const vName = (await vUp.json()).name;
  ok(vUp.status === 201 && /^[a-f0-9]{32}\.bin$/.test(vName), 'an encrypted voice note uploads under a random name');
  M.send({ type: 'message', to: 'nour_e2e', text: 'QUJDREVG', enc: 1, kind: 'voice', file: vName, cid: 'v-1' });
  const vAck = await M.next(e => e.type === 'ack' && e.cid === 'v-1');
  ok(vAck.msg.kind === 'voice' && vAck.msg.voice === '/api/voice/' + vName, 'a voice note is sent as a message');
  const vGet = await localFetch(BASE + '/api/voice/' + vName, { headers: { Cookie: n.cookie } });
  ok(vGet.status === 200 && Buffer.compare(Buffer.from(await vGet.arrayBuffer()), blob) === 0, 'the recipient gets the same bytes back');
  const vStranger = await localFetch(BASE + '/api/voice/' + vName, { headers: { Cookie: kareem.cookie } });
  ok(vStranger.status === 404, 'a voice note is not open to someone outside the chat');
  await vStranger.arrayBuffer();
  M.send({ type: 'message', to: 'nour_e2e', text: 'QUJDREVG', enc: 1, kind: 'voice', file: vName, cid: 'v-2' });
  const vReuse = await M.next(e => e.type === 'error' && e.cid === 'v-2');
  ok(vReuse.code === 'bad_voice', 'the same voice file cannot be attached twice');
  const vBig = await localFetch(BASE + '/api/voice', { method: 'POST', headers: { Cookie: m.cookie, 'Content-Type': 'application/octet-stream' }, body: randomBytes(500 * 1024) });
  ok(vBig.status === 413, 'a voice note over the size limit is refused');
  await vBig.arrayBuffer();

  const post = await call('POST', '/api/posts', { body: 'مرحبا يا جماعة' }, m.cookie);
  const pid = post.data.post.id;
  const cm = await call('POST', `/api/posts/${pid}/comments`, { body: 'أهلاً' }, n.cookie);
  const cid2 = cm.data.comment.id;
  const c1 = await call('POST', `/api/comments/${cid2}/like`, undefined, m.cookie);
  ok(c1.status === 200 && c1.data.liked === true && c1.data.likes === 1, 'a comment can be liked');
  const c2 = await call('POST', `/api/comments/${cid2}/like`, undefined, m.cookie);
  ok(c2.data.liked === false && c2.data.likes === 0, 'a second tap on a comment removes the like');
  const cl = await call('GET', `/api/posts/${pid}/comments`, undefined, m.cookie);
  ok(cl.data.comments[0].likes === 0 && cl.data.comments[0].liked === false, 'comment list shows the like state');

  const badDel = await call('DELETE', '/api/account', { password: 'wrong-pass-123' }, kareem.cookie);
  ok(badDel.status === 403 && badDel.data.error === 'wrong_password', 'account delete is refused without the right password');
  const noPassDel = await call('DELETE', '/api/account', undefined, kareem.cookie);
  ok(noPassDel.status === 403, 'account delete without a password is refused');
  const del = await call('DELETE', '/api/account', { password: PASS }, kareem.cookie);
  ok(del.status === 200, 'an account with no Gmail linked can be deleted with the password');
  const gone = await call('POST', '/api/login', { username: 'kareem_e2e', email: String('kareem_e2e') + '@test.local', name: 'اسم تجريبي', password: PASS });
  ok(gone.status === 401, 'a deleted account cannot sign in');
  const keep = await call('DELETE', '/api/account', { password: 'newpass5678' }, linkedCookie); // layla's password after the reset above
  ok(keep.status === 200, 'an account with Gmail linked can be deleted after password verification');
  const still = await call('GET', '/api/me', undefined, linkedCookie);
  ok(still.status === 401, 'deleting the linked account invalidates its session');
  await socialChecks(m.cookie, n.cookie, M, N);
  M.ws.close(); N.ws.close();
}

// Follow and notifications, own-post and own-comment delete, report, block (both ways), privacy page.
async function socialChecks(mc, nc, M, N) {
  const f1 = await call('POST', '/api/follow/nour_e2e', undefined, mc);
  ok(f1.status === 200 && f1.data.followed === true && f1.data.followers === 1, 'a member can follow another member');
  const nn = await call('GET', '/api/notifications', undefined, nc);
  ok(nn.status === 200 && nn.data.unread >= 1 && nn.data.items.some(i => i.kind === 'follow' && i.actor.username === 'mona_e2e'), 'the followed member gets a follow notification');
  const prof = await call('GET', '/api/profile/nour_e2e', undefined, mc);
  ok(prof.data.profile.followed === true && prof.data.profile.followers === 1, 'the profile shows the follow state and count');
  const f2 = await call('POST', '/api/follow/nour_e2e', undefined, mc);
  ok(f2.status === 200 && f2.data.followed === false, 'a second tap unfollows');
  await call('POST', '/api/follow/nour_e2e', undefined, mc);
  const self = await call('POST', '/api/follow/mona_e2e', undefined, mc);
  ok(self.status === 400, 'a member cannot follow themselves');
  const found = await call('GET', '/api/users?q=nour_e2e', undefined, mc);
  ok(found.status === 200 && found.data.users.some(u => u.username === 'nour_e2e'), 'user search finds a member');

  const post = await call('POST', '/api/posts', { body: 'بوست للتجربة' }, mc);
  const pid = post.data.post.id;
  await call('POST', `/api/posts/${pid}/like`, undefined, nc);
  const mn = await call('GET', '/api/notifications', undefined, mc);
  ok(mn.data.items.some(i => i.kind === 'like' && i.refId === pid), 'a like on a post notifies its owner');
  const cm = await call('POST', `/api/posts/${pid}/comments`, { body: 'تعليق' }, nc);
  const cid = cm.data.comment.id;
  const mn2 = await call('GET', '/api/notifications', undefined, mc);
  ok(mn2.data.items.some(i => i.kind === 'comment' && i.refId === pid), 'a comment on a post notifies its owner');
  const rd = await call('POST', '/api/notifications/read', undefined, mc);
  const mn3 = await call('GET', '/api/notifications', undefined, mc);
  ok(rd.status === 200 && mn3.data.unread === 0, 'reading notifications clears the badge count');

  const stranger = await call('DELETE', `/api/posts/${pid}`, undefined, nc);
  ok(stranger.status === 403, 'a member cannot delete someone else post');
  const strangerC = await call('DELETE', `/api/comments/${cid}`, undefined, mc);
  ok(strangerC.status === 403, 'a member cannot delete someone else comment');
  const delC = await call('DELETE', `/api/comments/${cid}`, undefined, nc);
  ok(delC.status === 200, 'a member can delete their own comment');
  const delP = await call('DELETE', `/api/posts/${pid}`, undefined, mc);
  ok(delP.status === 200, 'a member can delete their own post');
  const gonePost = await call('GET', `/api/posts/${pid}/comments`, undefined, mc);
  ok(gonePost.status === 404, 'a deleted post is gone');

  const noReason = await call('POST', '/api/report/nour_e2e', { reason: '  ' }, mc);
  ok(noReason.status === 400, 'a report needs a reason');
  const rep = await call('POST', '/api/report/nour_e2e', { reason: 'رسايل مزعجة' }, mc);
  ok(rep.status === 201, 'a member can report another member');
  let lastReport = rep;
  for (let i = 0; i < 4; i++) lastReport = await call('POST', '/api/report/nour_e2e', { reason: 'بلاغ اختبار ' + i }, mc);
  const limitedReport = await call('POST', '/api/report/nour_e2e', { reason: 'بلاغ زيادة' }, mc);
  ok(lastReport.status === 201 && limitedReport.status === 429 && limitedReport.data.error === 'too_many', 'reports are rate limited per account');

  const b1 = await call('POST', '/api/block/nour_e2e', undefined, mc);
  ok(b1.status === 200 && b1.data.blocked === true, 'a member can block another member');
  const blockedPost = await call('POST', '/api/posts', { body: 'بوست بعد الحظر' }, nc);
  const blockedPostId = blockedPost.data.post.id;
  const blockedHistory = await call('GET', '/api/messages?with=nour_e2e', undefined, mc);
  const blockedComments = await call('GET', `/api/posts/${blockedPostId}/comments`, undefined, mc);
  const blockedLike = await call('POST', `/api/posts/${blockedPostId}/like`, undefined, mc);
  ok(blockedHistory.status === 404 && blockedComments.status === 404 && blockedLike.status === 404, 'blocked members cannot access private messages or posts by direct id');
  const hidden = await call('GET', '/api/users?q=mona_e2e', undefined, nc);
  ok(hidden.status === 200 && !hidden.data.users.some(u => u.username === 'mona_e2e'), 'a blocked member is hidden from search both ways');
  const followBlocked = await call('POST', '/api/follow/mona_e2e', undefined, nc);
  ok(followBlocked.status === 403, 'a blocked member cannot be followed by the other side');
  const seen = await call('GET', '/api/profile/mona_e2e', undefined, nc);
  ok(seen.status === 200 && seen.data.items.length === 0, 'a blocked member profile shows no posts');
  M.send({ type: 'message', to: 'nour_e2e', text: 'QUJD', enc: 1, cid: 'blk-1' });
  const blkErr = await M.next(e => e.type === 'error' && e.cid === 'blk-1');
  ok(blkErr.code === 'blocked', 'a blocked member cannot send a message');
  const b2 = await call('POST', '/api/block/nour_e2e', undefined, mc);
  ok(b2.status === 200 && b2.data.blocked === false, 'a second tap unblocks');
  const back = await call('GET', '/api/users?q=mona_e2e', undefined, nc);
  ok(back.data.users.some(u => u.username === 'mona_e2e'), 'an unblocked member shows in search again');

  const privacy = await localFetch(BASE + '/privacy.html');
  const ptxt = await privacy.text();
  ok(privacy.status === 200 && ptxt.includes('الخصوصية'), 'the privacy policy page is served');
  const feedNow = await call('GET', '/api/feed', undefined, nc);
  ok(feedNow.status === 200, 'the feed still loads after the social changes');
}

main()
  .catch(e => { failures++; console.log('FAIL ' + e.message + (e.cause ? ' (' + e.cause.message + ')' : '')); console.log(serverOut.slice(-1500)); })
  .finally(async () => {
    await stopServer();
    rmSync(DATA_DIR, { recursive: true, force: true });
    console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
    process.exit(failures ? 1 : 0);
  });
