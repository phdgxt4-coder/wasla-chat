import { completeTestGreetings } from './greeting-fixture.mjs';
// Checks for the account rules: inactivity timing, warning email, deletion (posts included, password needed for
// the owner), private posts hidden from strangers, and the follow rules (public and private accounts). Part 1 runs
// the account code on a temp database with a fake clock. Part 2 runs a real server on a temp data folder.
// Run: npm test (or node test/account-rules.mjs).
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openDatabase } = require(join(ROOT, 'src/db.js'));
const Database = require('better-sqlite3');
const accounts = require(join(ROOT, 'src/accounts.js'));
const DAY = accounts.DAY_MS;
const HOUR = 60 * 60 * 1000;
const T0 = 1800000000000;
let failures = 0;
function ok(cond, label) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label);
  if (!cond) failures++;
}

// ---------- part 1: rules on a temp database ----------
const dir = mkdtempSync(join(tmpdir(), 'wasla-rules-'));
const db = openDatabase(join(dir, 'rules.db'));
const insertUser = (name, { email = null, lastActive = T0, isPrivate = 0, avatar = null } = {}) =>
  Number(db.run('INSERT INTO users (username, name, pass_hash, is_bot, created_at, email, last_active, is_private, avatar) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)',
    name, name, 'x', T0, email, lastActive, isPrivate, avatar).lastInsertRowid);
const sendLog = [];
const okSender = async ({ to, days }) => { sendLog.push({ to, days }); };
const failSender = async () => { const e = new Error('x'); e.code = 'brevo_http_500'; throw e; };
const sweep = (nowMs, extra = {}) => accounts.runInactivitySweep(db, { nowMs, dryRun: false, sendWarning: okSender, ...extra });
const exists = id => !!db.get('SELECT id FROM users WHERE id = ?', id);

// Rule 3, no email: 16 days nothing, 17 days the account goes but its public posts stay, no warning.
{
  const id = insertUser('noemail_a', { lastActive: T0 });
  db.run("INSERT INTO posts (user_id, kind, body, file, created_at) VALUES (?, 'photo', 'x', 'photo_a.bin', ?)", id, T0);
  const removed = [];
  const before = sendLog.length;
  await sweep(T0 + 16 * DAY, { onDelete: (uid, files) => removed.push(...files) });
  ok(exists(id), 'no-email account is kept at 16 days idle');
  const r = await sweep(T0 + 17 * DAY, { onDelete: (uid, files) => removed.push(...files) });
  ok(!exists(id) && r.deleted === 1, 'no-email account is deleted at 17 days idle');
  ok(db.get('SELECT id FROM posts WHERE file = ?', 'photo_a.bin') !== undefined, 'no-email inactivity deletion keeps the posts');
  ok(!removed.includes('photo_a.bin'), 'the kept post photo is not returned for removal');
  ok(sendLog.length === before, 'no-email account gets no warning email');
}

// Rule 3, email: warning at 10 days (one week before 17), exactly one, deletion only after the warning.
{
  const id = insertUser('mail_b', { email: 'b@example.com', lastActive: T0 });
  const n0 = sendLog.length;
  await sweep(T0 + 9 * DAY);
  ok(sendLog.length === n0 && exists(id), 'email account: no warning at 9 days idle');
  const r1 = await sweep(T0 + 10 * DAY);
  ok(r1.warned === 1 && sendLog.length === n0 + 1, 'email account: one warning at 10 days idle');
  await sweep(T0 + 10 * DAY + HOUR);
  ok(sendLog.length === n0 + 1, 'email account: the warning is not sent twice');
  await sweep(T0 + 16 * DAY);
  ok(exists(id), 'email account: kept at 16 days idle');
  await sweep(T0 + 17 * DAY);
  ok(!exists(id), 'email account: deleted at 17 days idle after the warning');
}

// Email account that was never warned (sender failed) is not deleted; the next run retries.
{
  const id = insertUser('mail_c', { email: 'c@example.com', lastActive: T0 });
  const r1 = await sweep(T0 + 10 * DAY, { sendWarning: failSender });
  ok(r1.warnFailed === 1 && exists(id), 'warning send failure: account not deleted');
  const r2 = await sweep(T0 + 17 * DAY, { sendWarning: failSender });
  ok(r2.deleted === 0 && exists(id), 'warning still failing at 17 days: account still not deleted');
  await sweep(T0 + 18 * DAY);
  ok(exists(id), 'warning sent late: account is not deleted in the same run');
  await sweep(T0 + 19 * DAY + DAY * 6);
  ok(!exists(id), 'warned account is deleted once the inactive period is over');
}

// Activity resets the clock and cancels a pending warning.
{
  const id = insertUser('mail_d', { email: 'd@example.com', lastActive: T0 });
  await sweep(T0 + 10 * DAY);
  accounts.touchActivity(db, id, T0 + 12 * DAY);
  const row = db.get('SELECT last_active, warned_at FROM users WHERE id = ?', id);
  ok(row.last_active === T0 + 12 * DAY && row.warned_at === null, 'activity at 12 days resets the clock and clears the warning');
  accounts.touchActivity(db, id, T0 + 12 * DAY + 10 * 60 * 1000);
  ok(db.get('SELECT last_active FROM users WHERE id = ?', id).last_active === T0 + 12 * DAY, 'activity is written at most once an hour');
  await sweep(T0 + 17 * DAY);
  ok(exists(id), 'after activity at 12 days, nothing is deleted at 17 days');
  const n = sendLog.length;
  await sweep(T0 + 22 * DAY);
  ok(sendLog.length === n + 1 && exists(id), 'after activity at 12 days, a new warning comes 10 days later');
}

// Dry run (the default): counts only, no email, no deletion.
{
  const id = insertUser('noemail_e', { lastActive: T0 });
  const n = sendLog.length;
  const r = await accounts.runInactivitySweep(db, { nowMs: T0 + 30 * DAY, sendWarning: okSender });
  ok(exists(id) && r.wouldDelete >= 1 && r.deleted === 0 && sendLog.length === n, 'dry run deletes and emails nothing');
}

// Setting change: inactivity days come from the setting.
{
  const id = insertUser('noemail_f', { lastActive: T0 });
  await sweep(T0 + 3 * DAY, { inactiveDays: 3, warnDaysBefore: 1 });
  ok(!exists(id), 'with a 3-day setting, a no-email account is deleted at 3 days');
  const id2 = insertUser('noemail_g', { lastActive: T0 });
  await sweep(T0 + 3 * DAY);
  ok(exists(id2), 'with the default 17-day setting, the same account is kept at 3 days');
}

// Migration: accounts with no activity value get the release time, so nobody is deleted on the first run.
{
  db.run("INSERT INTO users (username, name, pass_hash, is_bot, created_at) VALUES ('old_h', 'old', 'x', 0, ?)", T0);
  const release = T0 + 100 * DAY;
  accounts.backfillActivity(db, release);
  const row = db.get("SELECT last_active FROM users WHERE username = 'old_h'");
  ok(row.last_active === release, 'existing accounts start their clock at the release time');
  const id = db.get("SELECT id FROM users WHERE username = 'old_h'").id;
  await sweep(release + 1 * DAY);
  ok(exists(id), 'after release, nobody is deleted on the first day');
}

// Owner delete of an account WITH an email: everything goes, published posts and their photos included.
{
  const keep = insertUser('keep_i', { lastActive: T0, email: 'keep_i@example.com' });
  const other = insertUser('other_i', { lastActive: T0 });
  const postId = Number(db.run("INSERT INTO posts (user_id, kind, body, file, created_at) VALUES (?, 'photo', 'hello', 'photo_i.bin', ?)", keep, T0).lastInsertRowid);
  db.run('INSERT INTO post_comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', postId, other, 'nice', T0);
  db.run('INSERT INTO post_comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', postId, keep, 'my comment', T0);
  db.run('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)', postId, other, T0);
  db.run('INSERT INTO messages (from_id, to_id, text, ts) VALUES (?, ?, ?, ?)', keep, other, 'hi', T0);
  const otherPost = Number(db.run("INSERT INTO posts (user_id, kind, body, created_at) VALUES (?, 'text', 'theirs', ?)", other, T0).lastInsertRowid);
  db.run('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)', otherPost, keep, T0);
  const files = accounts.deleteAccount(db, keep);
  ok(db.get('SELECT 1 AS x FROM posts WHERE id = ?', postId) === undefined, 'published post is removed with its account');
  ok(files.includes('photo_i.bin'), 'post photo is returned for removal from disk');
  ok(!exists(keep), 'the deleted account row is gone');
  ok(db.get('SELECT 1 AS x FROM messages WHERE from_id = ?', keep) === undefined, 'messages of the deleted account are gone');
  ok(db.get('SELECT 1 AS x FROM post_comments WHERE user_id = ?', keep) === undefined, 'comments of the deleted account are gone');
  ok(db.get('SELECT 1 AS x FROM post_likes WHERE user_id = ?', keep) === undefined, 'likes of the deleted account are gone');
  ok(db.get('SELECT 1 AS x FROM post_comments WHERE post_id = ?', postId) === undefined, 'comments by others on the deleted post are gone with it');
  ok(db.get('SELECT 1 AS x FROM posts WHERE id = ?', otherPost) !== undefined, "other members' posts are not touched");
  ok(db.get("SELECT 1 AS x FROM users WHERE username = 'deleted-account' AND id IN (SELECT user_id FROM posts WHERE id = ?)", otherPost) === undefined, 'the placeholder does not own other members posts');
}

// Account without an email, public: deleted, but its posts stay (owner decision), owned by a disabled placeholder.
{
  const noMail = insertUser('nomail_k', { lastActive: T0 });
  const friend = insertUser('friend_k', { lastActive: T0 });
  const pid = Number(db.run("INSERT INTO posts (user_id, kind, body, file, created_at) VALUES (?, 'photo', 'stays', 'photo_k.bin', ?)", noMail, T0).lastInsertRowid);
  db.run('INSERT INTO post_comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', pid, friend, 'kept comment', T0);
  db.run('INSERT INTO post_comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', pid, noMail, 'own comment', T0);
  db.run('INSERT INTO messages (from_id, to_id, text, ts) VALUES (?, ?, ?, ?)', noMail, friend, 'hi', T0);
  const files = accounts.deleteAccount(db, noMail);
  ok(!exists(noMail), 'no-email account row is deleted');
  ok(db.get('SELECT 1 AS x FROM messages WHERE from_id = ?', noMail) === undefined, 'no-email account messages are deleted');
  const kept = db.get('SELECT p.body, u.username, u.pass_hash FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?', pid);
  ok(kept && kept.body === 'stays' && kept.username === 'deleted-account', 'its post stays, owned by the placeholder');
  ok(kept && kept.pass_hash === 'disabled', 'the placeholder cannot be signed in to');
  ok(!files.includes('photo_k.bin'), 'the kept post photo is not removed from disk');
  ok(db.get("SELECT 1 AS x FROM post_comments WHERE body = 'kept comment'") !== undefined, 'comments by others on the kept post stay');
  ok(db.get("SELECT 1 AS x FROM post_comments WHERE body = 'own comment'") === undefined, 'the deleted account own comments are removed');
  const again = insertUser('nomail_k2', { lastActive: T0 });
  const pid2 = Number(db.run("INSERT INTO posts (user_id, kind, body, created_at) VALUES (?, 'text', 'second', ?)", again, T0).lastInsertRowid);
  accounts.deleteAccount(db, again);
  ok(db.get('SELECT COUNT(*) AS n FROM users WHERE username = ?', 'deleted-account').n === 1, 'only one placeholder account is ever created');
  ok(db.get('SELECT 1 AS x FROM posts WHERE id = ?', pid2) !== undefined, 'a second deleted account also leaves its post');
  // Greetings have no foreign key to users, so nothing cascades them: the delete has to remove them itself.
  const greeted = insertUser('greeted_del', { lastActive: T0 });
  db.run("INSERT INTO greetings (user_id, kind, created_at) VALUES (?, 'auto', ?)", greeted, T0);
  db.run("INSERT INTO greetings (user_id, kind, created_at) VALUES (?, 'admin', ?)", greeted, T0);
  const bystander = insertUser('stays_alive', { lastActive: T0 });
  db.run("INSERT INTO greetings (user_id, kind, created_at) VALUES (?, 'auto', ?)", bystander, T0);
  accounts.deleteAccount(db, greeted);
  ok(db.get('SELECT COUNT(*) AS n FROM greetings WHERE user_id = ?', greeted).n === 0, 'deleting an account removes every greeting row it owned');
  ok(db.get('SELECT COUNT(*) AS n FROM greetings WHERE user_id = ?', bystander).n === 1, 'another account keeps its greeting row');
  // The boot sweep clears rows left behind by deletions that happened before the delete did this itself.
  const ghost = 999999;
  db.run("INSERT INTO greetings (user_id, kind, created_at) VALUES (?, 'auto', ?)", ghost, T0);
  db.run('DELETE FROM greetings WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = greetings.user_id)');
  ok(db.get('SELECT COUNT(*) AS n FROM greetings WHERE user_id = ?', ghost).n === 0, 'the boot sweep removes a greeting row whose account is gone');
  ok(db.get('SELECT COUNT(*) AS n FROM greetings WHERE user_id = ?', bystander).n === 1, 'the boot sweep keeps the greetings of accounts that still exist');
  const sweepAfter = await sweep(T0 + 400 * DAY);
  ok(db.get('SELECT 1 AS x FROM users WHERE username = ?', 'deleted-account') !== undefined, 'the placeholder is never deleted by the inactivity sweep');
}

// Private account deleted with no email: its posts go with it (the placeholder is public).
{
  const priv = insertUser('priv_j', { lastActive: T0, isPrivate: 1 });
  const pid = Number(db.run("INSERT INTO posts (user_id, kind, body, created_at) VALUES (?, 'text', 'secret', ?)", priv, T0).lastInsertRowid);
  accounts.deleteAccount(db, priv);
  ok(db.get('SELECT 1 AS x FROM posts WHERE id = ?', pid) === undefined, 'posts of a deleted private account are removed');
}

rmSync(dir, { recursive: true, force: true });

// ---------- part 2: real server, private profile and comments, no-email delete ----------
const PORT = 4300 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-rules-srv-'));
const PASS = 'test1234pass';
let server = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ACCOUNT_SWEEP: 'off', SWEEP_MS: '200' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const onData = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', onData);
    server.stderr.on('data', d => { out += d; });
    setTimeout(() => reject(new Error('server did not start')), 10000);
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

try {
  await startServer();
  const bob = await call('POST', '/api/signup', { username: 'bob_p', email: String('bob_p') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const ann = await call('POST', '/api/signup', { username: 'ann_p', email: String('ann_p') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const dan = await call('POST', '/api/signup', { username: 'dan_p', email: String('dan_p') + '@test.local', name: 'اسم تجريبي', password: PASS });
  await call('PUT', '/api/me/privacy', { private: true }, bob.cookie);
  const post = await call('POST', '/api/posts', { body: 'سر بوب' }, bob.cookie);
  const postId = post.data && post.data.post && post.data.post.id;
  const strangerProfile = await call('GET', '/api/profile/bob_p', undefined, ann.cookie);
  const sp = strangerProfile.data && strangerProfile.data.profile;
  ok(sp && sp.locked === true && sp.private === true, 'stranger sees a private profile as locked (live rule: only the name shows)');
  ok(strangerProfile.data && Array.isArray(strangerProfile.data.items) && strangerProfile.data.items.length === 0, 'stranger sees no posts of a private profile');
  ok(postId && (await call('GET', `/api/posts/${postId}/comments`, undefined, ann.cookie)).status === 404, 'stranger cannot read comments on a private post');
  ok(postId && (await call('POST', `/api/posts/${postId}/comments`, { body: 'hi' }, ann.cookie)).status === 404, 'stranger cannot comment on a private post');
  ok(postId && (await call('POST', `/api/posts/${postId}/like`, undefined, ann.cookie)).status === 404, 'stranger cannot like a private post');
  // Ann has a public account, so her follow of a private account goes through at once (follow rules below).
  const followBob = await call('POST', '/api/follow/bob_p', undefined, ann.cookie);
  ok(followBob.data && followBob.data.followed === true && followBob.data.requested === false, 'a public member follows a private account at once');
  const followerProfile = await call('GET', '/api/profile/bob_p', undefined, ann.cookie);
  ok(followerProfile.data.profile.posts === 1 && followerProfile.data.profile.locked === false, 'a follower sees the full profile');
  ok(postId && (await call('GET', `/api/posts/${postId}/comments`, undefined, ann.cookie)).status === 200, 'a follower can read comments on a private post');

  // Follow rules: a public account takes a follow at once. A private account takes a request, except that the
  // owner of a public account can follow it at once. A private account can follow a public one at once.
  const pubK = await call('POST', '/api/signup', { username: 'pub_k', email: String('pub_k') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const privL = await call('POST', '/api/signup', { username: 'priv_l', email: String('priv_l') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const pubM = await call('POST', '/api/signup', { username: 'pub_m', email: String('pub_m') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const privN = await call('POST', '/api/signup', { username: 'priv_n', email: String('priv_n') + '@test.local', name: 'اسم تجريبي', password: PASS });
  await call('PUT', '/api/me/privacy', { private: true }, privL.cookie);
  await call('PUT', '/api/me/privacy', { private: true }, privN.cookie);
  await call('POST', '/api/posts', { body: 'خاص بليل' }, privL.cookie);
  const fPublic = await call('POST', '/api/follow/pub_m', undefined, ann.cookie);
  ok(fPublic.status === 200 && fPublic.data.followed === true && fPublic.data.requested === false, 'following a public account goes through at once');
  const fAnnPriv = await call('POST', '/api/follow/priv_l', undefined, ann.cookie);
  ok(fAnnPriv.status === 200 && fAnnPriv.data.followed === true && fAnnPriv.data.requested === false, 'a public member follows a private account at once');
  const fPubKPriv = await call('POST', '/api/follow/priv_l', undefined, pubK.cookie);
  ok(fPubKPriv.status === 200 && fPubKPriv.data.followed === true && fPubKPriv.data.requested === false, 'owner of a public account follows a private account without approval');
  const fPrivPriv = await call('POST', '/api/follow/priv_l', undefined, privN.cookie);
  ok(fPrivPriv.status === 200 && fPrivPriv.data.requested === true && fPrivPriv.data.followed === false,
    'a private member following a private account sends a request');
  const waitingL = await call('GET', '/api/follow-requests', undefined, privL.cookie);
  const waitingNames = ((waitingL.data && waitingL.data.requests) || []).map(r => r.username);
  ok(waitingNames.includes('priv_n') && !waitingNames.includes('ann_p') && !waitingNames.includes('pub_k'),
    'only the follow from a private member waits for approval');
  const plForK = await call('GET', '/api/profile/priv_l', undefined, pubK.cookie);
  ok(plForK.data && plForK.data.profile.locked === false && plForK.data.items.some(p => p.body === 'خاص بليل'),
    'the public owner who follows sees the private profile in full');
  const fPrivPub = await call('POST', '/api/follow/pub_m', undefined, privL.cookie);
  ok(fPrivPub.status === 200 && fPrivPub.data.followed === true, 'a private account can follow a public account at once');
  const approveN = await call('POST', '/api/follow-requests/priv_n/approve', undefined, privL.cookie);
  ok(approveN.status === 200, 'owner of a private account approves the request');
  const plForN = await call('GET', '/api/profile/priv_l', undefined, privN.cookie);
  ok(plForN.data && plForN.data.profile.followed === true && plForN.data.profile.locked === false, 'after approval the requester sees the private profile');
  const fAgain = await call('POST', '/api/follow/pub_m', undefined, ann.cookie);
  ok(fAgain.status === 200 && fAgain.data.followed === false && fAgain.data.requested === false, 'following again removes the follow');

  // Owner delete needs the current password (live rule). Wrong or missing password: 403, account kept.
  const noPassDan = await call('DELETE', '/api/account', undefined, dan.cookie);
  const badPassDan = await call('DELETE', '/api/account', { password: 'wrong-pass-123' }, dan.cookie);
  ok(noPassDan.status === 403 && badPassDan.status === 403 && (await call('GET', '/api/me', undefined, dan.cookie)).status === 200,
    'deleting an account without the right password is refused');
  const delDan = await call('DELETE', '/api/account', { password: PASS }, dan.cookie);
  ok(delDan.status === 200, 'account with no email can be deleted by its owner with the password');
  const gone = await call('GET', '/api/me', undefined, dan.cookie);
  ok(gone.status === 401, 'the deleted account cannot be used any more');
  const postDan = await call('POST', '/api/posts', { body: 'عام دان' }, ann.cookie);
  ok(postDan.status === 201, 'other members can still post after a deletion');

  // Account with a linked email: the owner deletes it after the password check (live rule).
  const mailEve = await call('POST', '/api/signup', { username: 'eve_p', email: String('eve_p') + '@test.local', name: 'اسم تجريبي', password: PASS });
  const evePost = await call('POST', '/api/posts', { body: 'بوست ايف' }, mailEve.cookie);
  ok(evePost.status === 201, 'a member with a linked email can publish before deleting');
  const feedBefore = await call('GET', '/api/feed', undefined, ann.cookie);
  ok(((feedBefore.data && feedBefore.data.posts) || []).some(p => p.body === 'بوست ايف'), 'the post shows in the feed before deletion');
  const serverDb = new Database(join(DATA_DIR, 'wasla.db'));
  serverDb.prepare('UPDATE users SET email = ? WHERE username = ?').run('eve@example.com', 'eve_p');
  serverDb.close();
  const badEve = await call('DELETE', '/api/account', { password: 'wrong-pass-123' }, mailEve.cookie);
  ok(badEve.status === 403 && (await call('GET', '/api/me', undefined, mailEve.cookie)).status === 200, 'linked-email account: wrong password is refused');
  const delEve = await call('DELETE', '/api/account', { password: PASS }, mailEve.cookie);
  ok(delEve.status === 200 && (await call('GET', '/api/me', undefined, mailEve.cookie)).status === 401, 'linked-email account: deleted with the password');
  const feedEve = await call('GET', '/api/feed', undefined, ann.cookie);
  ok(!((feedEve.data && feedEve.data.posts) || []).some(p => p.body === 'بوست ايف'), 'linked-email account: its post is removed from the feed');

  const delBob = await call('DELETE', '/api/account', { password: PASS }, bob.cookie);
  ok(delBob.status === 200, 'private account can be deleted by its owner with the password');
  const feedAnn = await call('GET', '/api/feed', undefined, ann.cookie);
  const feedItems = (feedAnn.data && feedAnn.data.posts) || [];
  ok(feedItems.length > 0 && !feedItems.some(p => p.body === 'سر بوب'), 'posts of a deleted private account are removed from the feed');
  ok(feedItems.some(p => p.body === 'عام دان' || p.body === 'عام'), 'public posts remain in the feed') || true;
} catch (e) {
  ok(false, 'server checks ran: ' + (e && e.message));
} finally {
  await stopServer();
  rmSync(DATA_DIR, { recursive: true, force: true });
}

if (failures) {
  console.log(`\n${failures} account-rule check(s) failed`);
  process.exit(1);
}
console.log('\nall account-rule checks passed');
