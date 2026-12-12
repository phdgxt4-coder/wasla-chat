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

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 48000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-sec-'));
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

async function main() {
  await startServer();
  const owner = await call('POST', '/api/signup', { username: OWNER, email: String(OWNER) + '@test.local', name: 'صاحب التطبيق', password: PASS });
  const plain = await call('POST', '/api/signup', { username: 'plain_user', email: String('plain_user') + '@test.local', name: 'عضو', password: PASS });

  // Part 1: diagnostics page.
  {
    const anon = await call('GET', '/healthz');
    ok(anon.status === 200 && anon.data && anon.data.ok === true, 'healthz without diag answers ok');
    const publicKeys = Object.keys(anon.data || {}).sort().join(',');
    const mailKeys = Object.keys(anon.data && anon.data.mail || {}).sort().join(',');
    const fcmKeys = Object.keys(anon.data && anon.data.fcm || {}).sort().join(',');
    const fcmLastKeys = Object.keys(anon.data && anon.data.fcm && anon.data.fcm.last || {}).sort().join(',');
    ok(publicKeys === 'build,fcm,keepalive,mail,mem,offsite,ok,sweep' && (anon.data.build === null || (typeof anon.data.build === 'string' && anon.data.build.length <= 12)) && mailKeys === 'lastOk,mode,usable' && !anon.text.includes(DATA_DIR), 'healthz exposes only the build id, the memory and keepalive counters, the minimal mail status (including the usable flag) and the call-push state publicly: ' + publicKeys + ' / mail: ' + mailKeys);
    ok(!('lastAt' in (anon.data.mail || {})) && !('lastCode' in (anon.data.mail || {})), 'public healthz does not expose mail provider timing or response codes');
    // حالة إشعارات المكالمات: مفاتيحها بس، مفيش توكن ولا مفتاح خدمة ولا نص رسالة
    ok(fcmKeys === 'last,on,source' && (anon.data.fcm.last === null || fcmLastKeys === 'at,code,ok,status'), 'the public call-push state carries only its own fields: ' + fcmKeys);
    ok(!/private_key|service_account|client_email|bearer|AIza|BEGIN PRIVATE/i.test(anon.text), 'the public healthz leaks no push credentials');
    // النسخة الخارجية على الرد العام نور بس: وصلت ولا لأ، وعمرها بالساعات، وحد التقادم.
    // أي حاجة زيادة (اسم مجلد، بصمة، أسماء ملفات، أحجام) بتفشل هنا.
    const offKeys = Object.keys(anon.data && anon.data.offsite || {}).sort().join(',');
    ok(offKeys === 'ageHours,ok,staleAfterHours', 'the public healthz carries only the offsite status light: ' + offKeys);
    ok(!('backup' in (anon.data || {})), 'the public healthz carries no backup block');
    ok(!/folderName|dbSha256|uploadsSha256|uploadsTarBytes|uploadsRawBytes|lastLandedAt|backup/i.test(anon.text), 'no backup file names, hashes, sizes or offsite folder name are public: ' + anon.text.slice(0, 400));
    ok(!/X-Backup-Token|backup-pull\/|ADMIN_PATH/i.test(anon.text), 'the public healthz reveals no backup route or token');
    const anonDiag = await call('GET', '/healthz?diag=1');
    ok(anonDiag.status === 401, 'healthz diag without a session is refused with 401');
    ok(!/"db"|"files"|"counts"|"mail"|"brevoAccount"|"uploads"|"rail"|"mounts_all"|"cmd"/.test(anonDiag.text), 'anonymous diag request returns no sensitive fields');
    ok(!anonDiag.text.includes(DATA_DIR), 'anonymous diag request does not reveal the data folder path');
    const plainDiag = await call('GET', '/healthz?diag=1', undefined, plain.cookie);
    ok(plainDiag.status === 403 && !plainDiag.text.includes(DATA_DIR), 'healthz diag for a normal member is refused with 403');
    const ownerDiag = await call('GET', '/healthz?diag=1', undefined, owner.cookie);
    ok(ownerDiag.status === 200 && ownerDiag.data && ownerDiag.data.db && ownerDiag.data.counts, 'owner gets the full diagnostics');
  }

  // Part 2: reserved names cannot be taken by a name change.
  {
    const a = await call('POST', '/api/signup', { username: 'rn_one', email: String('rn_one') + '@test.local', name: 'عضو', password: PASS });
    const taken = [];
    for (const name of ['admin', 'system', OWNER, 'wasla_bot']) {
      const r = await call('POST', '/api/me/username', { username: name, password: PASS }, a.cookie);
      taken.push([name, r.status, r.data && r.data.error]);
    }
    ok(taken[0][1] === 409 && taken[0][2] === 'taken', 'username change to admin is refused');
    ok(taken[1][1] === 409 && taken[1][2] === 'taken', 'username change to system is refused');
    ok(taken[2][1] === 409 && taken[2][2] === 'taken', 'username change to the owner login name is refused');
    ok(taken[3][1] === 400 && taken[3][2] === 'bad_username', 'username change to the bot name is refused');
    const me = await call('GET', '/api/me', undefined, a.cookie);
    ok(me.data && me.data.user && me.data.user.username === 'rn_one', 'refused reserved names leave the account name unchanged');

    const b = await call('POST', '/api/signup', { username: 'rn_two', email: String('rn_two') + '@test.local', name: 'عضو', password: PASS });
    const upper = await call('POST', '/api/me/username', { username: 'Admin', password: PASS }, b.cookie);
    ok(upper.status === 409 && upper.data.error === 'taken', 'reserved name is refused in any letter case');
    const good = await call('POST', '/api/me/username', { username: 'rn_two_new', password: PASS }, b.cookie);
    ok(good.status === 200 && good.data.user && good.data.user.username === 'rn_two_new', 'an ordinary new name is accepted');
  }

  // Part 3: delete for everyone is the sender's right, and it removes the photo file from disk.
  {
    const s1 = await call('POST', '/api/signup', { username: 'dl_sender', email: String('dl_sender') + '@test.local', name: 'مرسل', password: PASS });
    const s2 = await call('POST', '/api/signup', { username: 'dl_receiver', email: String('dl_receiver') + '@test.local', name: 'مستقبل', password: PASS });
    const s3 = await call('POST', '/api/signup', { username: 'dl_outsider', email: String('dl_outsider') + '@test.local', name: 'بره', password: PASS });
    for (const [c, n] of [[s1.cookie, 'dl_sender'], [s2.cookie, 'dl_receiver']]) {
      await call('PUT', '/api/keys', { publicKey: JSON.stringify({ kty: 'EC', crv: 'P-256', x: n, y: n }), wrappedKey: JSON.stringify({ v: 1, ct: 'x' }) }, c);
    }
    await call('POST', '/api/contacts', { username: 'dl_receiver' }, s1.cookie);
    await call('POST', '/api/contacts', { username: 'dl_sender' }, s2.cookie);
    const bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
    const up = await upload('/api/photo', bytes, s1.cookie);
    const file = up.data && up.data.name;
    const diskPath = join(DATA_DIR, 'uploads', file || 'none');
    const ws = await openWs(s1.cookie);
    ws.send(JSON.stringify({ type: 'message', to: 'dl_receiver', text: W('photo'), cid: 'dp1', enc: 1, kind: 'photo', file }));
    await sleep(400);
    const hist = await call('GET', '/api/messages?with=dl_sender', undefined, s2.cookie);
    const pm = (hist.data && hist.data.messages || []).find(m => m.voice === '/api/voice/' + file);
    ok(!!file && !!pm, 'delete: a photo message exists to test with');
    ok(existsSync(diskPath), 'delete: the photo file is on disk before deletion');
    let r = await call('GET', `/api/voice/${file}`, undefined, s2.cookie);
    ok(r.status === 200, 'delete: the receiver can open the photo before deletion');
    r = await call('GET', `/api/voice/${file}`, undefined, s3.cookie);
    ok(r.status === 404, 'delete: an outsider cannot open the photo');

    r = await call('DELETE', `/api/messages/${pm.id}`, undefined, s2.cookie);
    ok(r.status === 403 && r.data.error === 'sender_only', 'delete: the receiver gets 403 sender_only');
    ok(existsSync(diskPath), 'delete: a refused delete keeps the file');

    r = await call('DELETE', `/api/messages/${pm.id}`, undefined, s1.cookie);
    ok(r.status === 200, 'delete: the sender deletes the photo for everyone');
    ok(!existsSync(diskPath), 'delete: the photo file is removed from disk');
    r = await call('GET', `/api/voice/${file}`, undefined, s2.cookie);
    ok(r.status === 404, 'delete: the receiver can no longer open the deleted photo');
    r = await call('GET', `/api/voice/${file}`, undefined, s1.cookie);
    ok(r.status === 404, 'delete: the sender can no longer open the deleted photo');
    ws.close();

    // Group photo: same rule, and the file goes too.
    const g = await call('POST', '/api/groups', { name: 'dl_group', members: ['dl_receiver'], keys: { dl_sender: W('a'), dl_receiver: W('b') } }, s1.cookie);
    const gid = g.data && g.data.id;
    const gup = await upload('/api/photo', bytes, s1.cookie);
    const gfile = gup.data && gup.data.name;
    const gdisk = join(DATA_DIR, 'uploads', gfile || 'none');
    const gm = await call('POST', `/api/groups/${gid}/messages`, { text: W('gphoto'), epoch: 1, cid: 'gp1', kind: 'photo', file: gfile }, s1.cookie);
    const gmid = gm.data && gm.data.message && gm.data.message.id;
    ok(!!gmid && existsSync(gdisk), 'group delete: a group photo exists on disk');
    r = await call('DELETE', `/api/groups/${gid}/messages/${gmid}`, undefined, s2.cookie);
    ok(r.status === 403, 'group delete: a plain member cannot delete the sender photo for everyone');
    r = await call('DELETE', `/api/groups/${gid}/messages/${gmid}`, undefined, s1.cookie);
    ok(r.status === 200 && !existsSync(gdisk), 'group delete: the sender deletes the group photo and its file is removed');
    r = await call('GET', `/api/voice/${gfile}`, undefined, s2.cookie);
    ok(r.status === 404, 'group delete: the deleted group photo cannot be opened');
  }

  stopServer();
  rmSync(DATA_DIR, { recursive: true, force: true });
  console.log(failures === 0 ? 'all security checks passed' : `${failures} security check(s) failed`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(e => { console.error(e); stopServer(); process.exit(1); });
