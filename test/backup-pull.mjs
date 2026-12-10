// اختبار سحب النسخة الاحتياطية: توكن غلط = 404، وتوكن صح = نفس البايتات، والأرشيف فيه كل الملفات،
// وإيصال الوصول بيخلي الحالة "وصلت"، وإيصال قديم بيخليها "مش واصلة".
// مفيش أي بيانات إنتاج هنا: الملفات عشوائية ومجلدات مؤقتة.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const express = require('express');
const pull = require('../src/backup-pull.js');

const run = promisify(execFile);
let failed = 0;
const ok = (cond, label) => { console.log((cond ? 'PASS ' : 'FAIL ') + label); if (!cond) failed++; };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

const ADMIN_PATH = 'test-admin-path-' + crypto.randomBytes(18).toString('hex');
process.env.ADMIN_PATH = ADMIN_PATH;
const TOKEN = pull.tokenFor(ADMIN_PATH);

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wasla-pull-'));
const dataDir = path.join(root, 'data');
const uploadDir = path.join(dataDir, 'uploads');
fs.mkdirSync(path.join(uploadDir, 'voice'), { recursive: true });
fs.mkdirSync(path.join(dataDir, 'backups'), { recursive: true });

// ملفات وهمية: واحد كبير شوية في الجذر وواحد جوه مجلد فرعي.
const media = {
  'photo-a.jpg': crypto.randomBytes(200 * 1024),
  'voice/note-1.webm': crypto.randomBytes(60 * 1024),
  'clip.mp4': crypto.randomBytes(300 * 1024),
};
for (const [rel, buf] of Object.entries(media)) fs.writeFileSync(path.join(uploadDir, rel), buf);

// الداتابيز: لقطة وهمية بنكتبها إحنا، عشان الاختبار ميشغلش better-sqlite3.
const dbBytes = Buffer.from('fake-sqlite-snapshot-' + crypto.randomBytes(8).toString('hex'));
const db = { run() {}, get() {}, file: path.join(dataDir, 'wasla.db') };
fs.writeFileSync(db.file, Buffer.from('live-db'));
const fakeSnapshot = (d, dir) => {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'wasla-20260101-0000.db');
  fs.writeFileSync(f, dbBytes);
  return f;
};

const app = express();
app.use(express.json());
const mounted = pull.mount(app, { db, dataDir, uploadDir, snapshotDb: fakeSnapshot, log: () => {} });
ok(mounted === true, 'the module mounts when ADMIN_PATH is long enough');

const server = http.createServer(app);
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;

const get = (p, tok) => fetch(base + p, { headers: tok ? { 'x-backup-token': tok } : {} });

try {
  // من غير توكن أو بتوكن غلط: نفس 404 بتاع الموقع، مفيش أي بيانات.
  ok((await get('/backup-pull/manifest')).status === 404, 'manifest without a token is a 404');
  ok((await get('/backup-pull/manifest', 'nope')).status === 404, 'manifest with a wrong token is a 404');
  ok((await get('/backup-pull/db')).status === 404, 'db without a token is a 404');
  ok((await get('/backup-pull/uploads')).status === 404, 'uploads without a token is a 404');

  // التوكن المشتق مش توكن اللوحة نفسه.
  ok(TOKEN !== ADMIN_PATH && TOKEN.length === 64, 'the pull token is an HMAC of ADMIN_PATH, not ADMIN_PATH itself');

  const m = await (await get('/backup-pull/manifest', TOKEN)).json();
  const expectedBytes = Object.values(media).reduce((n, b) => n + b.length, 0);
  ok(m.uploads.files === 3, 'manifest counts the 3 upload files');
  ok(m.uploads.bytes === expectedBytes, 'manifest reports the right total bytes (' + expectedBytes + ')');
  ok(m.uploads.names.includes('voice/note-1.webm'), 'manifest lists nested files by relative name');
  ok(m.offsite.ok === false && /has ever landed/.test(m.offsite.message), 'before any receipt the status says no offsite backup has ever landed');

  // الداتابيز: نفس البايتات، والبصمة في الهيدر مطابقة.
  const dbRes = await get('/backup-pull/db', TOKEN);
  const dbBody = Buffer.from(await dbRes.arrayBuffer());
  ok(dbRes.status === 200, 'db pull returns 200');
  ok(dbBody.equals(dbBytes), 'db pull returns the snapshot byte for byte');
  ok(dbRes.headers.get('x-backup-sha256') === sha(dbBytes), 'db sha256 header matches the bytes');
  ok(dbRes.headers.get('x-backup-name') === 'wasla-20260101-0000.db', 'db header carries the snapshot name');

  // الـuploads: أرشيف tar حقيقي فيه كل الملفات بنفس المحتوى.
  const upRes = await get('/backup-pull/uploads', TOKEN);
  const upBody = Buffer.from(await upRes.arrayBuffer());
  ok(upRes.status === 200, 'uploads pull returns 200');
  ok(upRes.headers.get('x-backup-files') === '3', 'uploads header reports 3 files');
  ok(upRes.headers.get('x-backup-bytes') === String(expectedBytes), 'uploads header reports the same total bytes as the manifest');
  ok(upRes.headers.get('x-backup-list-sha256') === m.uploads.listSha256, 'the file list fingerprint matches the manifest');

  const tarFile = path.join(root, 'uploads.tar');
  fs.writeFileSync(tarFile, upBody);
  const outDir = path.join(root, 'extracted');
  fs.mkdirSync(outDir, { recursive: true });
  await run('tar', ['-xf', tarFile, '-C', outDir]);
  let same = 0;
  for (const [rel, buf] of Object.entries(media)) {
    const back = fs.readFileSync(path.join(outDir, rel));
    if (back.equals(buf)) same++;
  }
  ok(same === 3, 'every file in the tar is byte-for-byte identical after extraction');

  // سحب تاني على طول بيترفض، عشان مفيش سحبين في نفس الوقت ولا ضغط على السيرفر.
  const again = await get('/backup-pull/uploads', TOKEN);
  ok(again.status === 429, 'a second pull right away is refused with 429');

  // إيصال وصول: الحالة بتبقى "وصلت" بالبصمة الصح.
  const rec = await fetch(base + '/backup-pull/receipt', {
    method: 'POST',
    headers: { 'x-backup-token': TOKEN, 'content-type': 'application/json' },
    body: JSON.stringify({ target: 'google-drive', folderName: 'Wasla backups/2026-01-01', dbSha256: sha(dbBytes), uploadsSha256: sha(upBody), uploadsFiles: 3, uploadsBytes: expectedBytes, verified: true }),
  });
  const recJson = await rec.json();
  ok(rec.status === 200 && recJson.ok === true, 'a verified receipt is accepted');
  ok(recJson.status.ok === true, 'after the receipt the status is ok');
  ok(/landed/.test(recJson.status.message) && !/did NOT/.test(recJson.status.message), 'the status message says the backup landed');
  ok(recJson.status.folderName === 'Wasla backups/2026-01-01', 'the status remembers the Drive folder');

  // إيصال من غير بصمة = مرفوض (مش بنسجّل وصول من غير دليل).
  const bad = await fetch(base + '/backup-pull/receipt', {
    method: 'POST',
    headers: { 'x-backup-token': TOKEN, 'content-type': 'application/json' },
    body: JSON.stringify({ target: 'google-drive' }),
  });
  ok(bad.status === 400, 'a receipt without a db sha256 is rejected');

  // إيصال قديم (٤٨ ساعة) = الحالة "مش واصلة" بكلام واضح.
  const old = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  fs.writeFileSync(path.join(dataDir, 'backup-receipts.json'), JSON.stringify([{ at: old, target: 'google-drive', dbSha256: sha(dbBytes) }]));
  const st = pull.status(dataDir);
  ok(st.ok === false && /did NOT land/.test(st.message), 'a receipt older than 36h makes the health message say it did not land');

  // اللقطات المحلية القديمة بتتقلم (الفوليوم ضيق).
  const dbDir = path.join(dataDir, 'backups');
  const oldT = new Date(Date.now() - 72 * 3600 * 1000);
  for (let i = 0; i < 5; i++) {
    const f = path.join(dbDir, 'wasla-old-' + i + '.db');
    fs.writeFileSync(f, 'x');
    fs.utimesSync(f, oldT, oldT);
  }
  await get('/backup-pull/db', TOKEN);
  await new Promise(r => setTimeout(r, 300));
  const left = fs.readdirSync(dbDir).filter(f => /\.db$/.test(f));
  ok(left.length <= 2, 'old local snapshots are pruned, only the newest 2 stay');
} finally {
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(failed ? failed + ' failed' : 'all passed');
if (failed) process.exit(1);
