'use strict';
// سحب النسخة الاحتياطية من السيرفر — للوكيل اللي بيعمل النسخة الخارجية بس (مش للزوّار).
//
// ليه مش زي src/backup.js: الفوليوم ٥٠٠ ميجا والـuploads لوحدهم ٢١٣ ميجا، فمفيش مساحة
// إن السيرفر يعمل أرشيف محلي كامل (backup.js بيسجّل uploadsSkipped: 'low_disk').
// هنا كل حاجة بتتسحب على stream: مفيش ملف مؤقت غير لقطة الداتابيز الصغيرة (حوالي ١.٥ ميجا).
//
// التوكن: مش توكن اللوحة نفسه، ده HMAC منه، عشان لو اتسرّب توكن السحب تفضل اللوحة سليمة.
// بيتقرا من هيدر X-Backup-Token، مش من المسار، عشان ميجيش في لوجات الطلبات.
//
// المسارات (كلها بترجع 404 من غير التوكن الصح، زي باقي المسارات المخفية):
//   GET  /backup-pull/manifest   الأعداد والأحجام وبصمة قائمة الملفات — من غير أي بيانات
//   GET  /backup-pull/db         لقطة متسقة من الداتابيز (VACUUM INTO) على stream
//   GET  /backup-pull/uploads    أرشيف tar لملفات الرفع على stream (من غير ضغط: الميديا مضغوطة أصلًا)
//   POST /backup-pull/receipt    الوكيل بيقول: النسخة وصلت هناك واتأكدت — بيتحفظ في backup-receipts.json

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const RECEIPTS_FILE = 'backup-receipts.json';
const KEEP_RECEIPTS = 60;
const STALE_HOURS = 36;              // أكتر من كده من غير وصول = النسخة الخارجية واقفة
const PULL_GAP_MS = 30 * 1000;       // سحب الـuploads مرة كل ٣٠ ثانية على الأكثر
const TAR_TIMEOUT_MS = 30 * 60 * 1000;
const MANIFEST_NAMES = 500;

// توكن السحب = HMAC من ADMIN_PATH. نفس الحساب عند الوكيل اللي بيسحب.
function tokenFor(adminPath) {
  return crypto.createHmac('sha256', String(adminPath)).update('wasla-backup-pull-v1').digest('hex');
}

function sameToken(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

function stamp(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    s.on('data', c => h.update(c));
    s.on('end', () => resolve(h.digest('hex')));
    s.on('error', reject);
  });
}

// كل ملفات مجلد الرفع (ومجلداته) كقائمة نسبية: الاسم والحجم وآخر تعديل. قراءة بس.
function listFiles(dir, base = '', out = []) {
  let names = [];
  try { names = fs.readdirSync(path.join(dir, base)); } catch (e) { return out; }
  for (const n of names) {
    const rel = base ? base + '/' + n : n;
    let st = null;
    try { st = fs.lstatSync(path.join(dir, rel)); } catch (e) { continue; }
    if (st.isDirectory()) { listFiles(dir, rel, out); continue; }
    if (!st.isFile()) continue;
    out.push({ name: rel, size: st.size, mtime: Math.round(st.mtimeMs) });
  }
  return out;
}

// بصمة قائمة الملفات: بتتغير لو اتضاف ملف أو اتشال أو اتغير حجمه.
function listSha(files) {
  const h = crypto.createHash('sha256');
  for (const f of files.slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    h.update(f.name + ':' + f.size + '\n');
  }
  return h.digest('hex');
}

function receiptsPath(dataDir) { return path.join(dataDir, RECEIPTS_FILE); }

function readReceipts(dataDir) {
  try {
    const j = JSON.parse(fs.readFileSync(receiptsPath(dataDir), 'utf8'));
    return Array.isArray(j) ? j : [];
  } catch (e) { return []; }
}

function writeReceipts(dataDir, list) {
  const f = receiptsPath(dataDir);
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list.slice(-KEEP_RECEIPTS), null, 1));
  fs.renameSync(tmp, f);
}

// حالة النسخة الخارجية — هي اللي /healthz بيقولها للناس بكلام واضح.
function status(dataDir, now = Date.now()) {
  const list = readReceipts(dataDir);
  const last = list.length ? list[list.length - 1] : null;
  const at = last && last.at ? Date.parse(last.at) : NaN;
  const ok = Number.isFinite(at) && (now - at) < STALE_HOURS * 3600000;
  const ageHours = Number.isFinite(at) ? Math.round(((now - at) / 3600000) * 10) / 10 : null;
  let message;
  if (!last) message = 'no offsite backup has ever landed';
  else if (ok) message = 'last offsite backup landed ' + new Date(at).toISOString();
  else message = 'offsite backup did NOT land since ' + new Date(at).toISOString() + ' (' + ageHours + 'h ago)';
  return {
    ok,
    target: (last && last.target) || 'google-drive',
    lastLandedAt: Number.isFinite(at) ? new Date(at).toISOString() : null,
    ageHours,
    staleAfterHours: STALE_HOURS,
    folderName: (last && last.folderName) || null,
    dbSha256: (last && last.dbSha256) || null,
    uploadsSha256: (last && last.uploadsSha256) || null,
    uploadsFiles: last && Number.isFinite(last.uploadsFiles) ? last.uploadsFiles : null,
    uploadsBytes: last && Number.isFinite(last.uploadsBytes) ? last.uploadsBytes : null,
    message,
  };
}

// بيمسح لقطات الداتابيز المحلية القديمة (بنخلي آخر ٢ بس: الفوليوم ضيق).
function pruneSnapshots(dir, keep = 2) {
  try {
    const files = fs.readdirSync(dir).filter(f => /^wasla-.*\.db$/.test(f))
      .map(f => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const x of files.slice(keep)) fs.unlinkSync(path.join(dir, x.f));
  } catch (e) { /* التنظيف مش شرط */ }
}

function mount(app, opts) {
  const o = opts || {};
  const db = o.db;
  const dataDir = o.dataDir;
  const uploadDir = o.uploadDir;
  const log = o.log || (() => {});
  const adminPath = String(process.env.ADMIN_PATH || '').trim();
  // نفس شرط لوحة الإدارة: من غير توكن طويل مفيش أي مسار.
  if (adminPath.length < 24 || !db || !dataDir || !uploadDir) return false;
  const want = tokenFor(adminPath);
  const snapshotDb = o.snapshotDb || require('./backup').snapshotDb;

  let pulling = false;
  let lastPullAt = 0;

  const auth = (req, res, next) => {
    if (!sameToken(req.headers['x-backup-token'], want)) { res.status(404).json({ error: 'not_found' }); return; }
    next();
  };

  app.get('/backup-pull/manifest', auth, (req, res) => {
    const files = listFiles(uploadDir);
    const bytes = files.reduce((n, f) => n + f.size, 0);
    const newest = files.reduce((m, f) => Math.max(m, f.mtime || 0), 0);
    let dbInfo = null;
    try { const st = fs.statSync(path.join(dataDir, 'wasla.db')); dbInfo = { bytes: st.size, modified: st.mtime.toISOString() }; } catch (e) { dbInfo = null; }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      at: new Date().toISOString(),
      build: String(process.env.RAILWAY_GIT_COMMIT_SHA || '').slice(0, 12) || null,
      uploads: {
        files: files.length,
        bytes,
        listSha256: listSha(files),
        newestMtime: newest ? new Date(newest).toISOString() : null,
        names: files.slice(0, MANIFEST_NAMES).map(f => f.name),
        namesTruncated: files.length > MANIFEST_NAMES,
      },
      db: dbInfo,
      offsite: status(dataDir),
    });
  });

  app.get('/backup-pull/db', auth, async (req, res) => {
    let file = null;
    try {
      const dir = path.join(dataDir, 'backups');
      file = snapshotDb(db, dir);
      const bytes = fs.statSync(file).size;
      const sha = await sha256File(file);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', String(bytes));
      res.setHeader('X-Backup-Name', path.basename(file));
      res.setHeader('X-Backup-Bytes', String(bytes));
      res.setHeader('X-Backup-Sha256', sha);
      res.setHeader('X-Backup-At', new Date().toISOString());
      res.setHeader('Content-Disposition', 'attachment; filename="' + path.basename(file) + '"');
      const s = fs.createReadStream(file);
      s.on('error', (e) => { log('backup pull db: ' + e.message); try { res.destroy(); } catch (_) {} });
      s.on('end', () => pruneSnapshots(dir));
      s.pipe(res);
    } catch (e) {
      log('backup pull db: ' + e.message);
      if (!res.headersSent) res.status(500).json({ error: 'snapshot_failed' });
    }
  });

  app.get('/backup-pull/uploads', auth, (req, res) => {
    const now = Date.now();
    if (pulling) { res.status(429).json({ error: 'busy', retryAfterSec: 60 }); return; }
    if (now - lastPullAt < PULL_GAP_MS) {
      res.status(429).json({ error: 'too_soon', retryAfterSec: Math.ceil((PULL_GAP_MS - (now - lastPullAt)) / 1000) });
      return;
    }
    const files = listFiles(uploadDir);
    const bytes = files.reduce((n, f) => n + f.size, 0);
    const name = 'wasla-' + stamp() + '-uploads.tar';
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/x-tar');
    res.setHeader('Content-Disposition', 'attachment; filename="' + name + '"');
    res.setHeader('X-Backup-Name', name);
    res.setHeader('X-Backup-Files', String(files.length));
    res.setHeader('X-Backup-Bytes', String(bytes));
    res.setHeader('X-Backup-List-Sha256', listSha(files));
    res.setHeader('X-Backup-At', new Date().toISOString());
    pulling = true;
    lastPullAt = now;
    // tar بيقرا من الفوليوم ويكتب على الشبكة على طول: مفيش ملف مؤقت كبير.
    // من غير -z: الميديا مضغوطة أصلًا، والضغط بياخد CPU السيرفر من غير فايدة.
    const tar = spawn('tar', ['-cf', '-', '-C', uploadDir, '.'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let finished = false;
    const stop = (why) => {
      if (finished) return;
      finished = true;
      pulling = false;
      try { tar.kill('SIGKILL'); } catch (_) {}
      if (why) log('backup pull uploads: ' + why);
    };
    const timer = setTimeout(() => stop('timeout'), TAR_TIMEOUT_MS);
    if (timer.unref) timer.unref();
    tar.stderr.on('data', () => {}); // أخطاء tar بتبان في exit code
    tar.stdout.on('error', () => stop('stdout'));
    tar.stdout.pipe(res);
    tar.on('error', (e) => { stop('spawn ' + e.message); try { res.destroy(); } catch (_) {} });
    tar.on('close', (code) => { clearTimeout(timer); finished = true; pulling = false; if (code !== 0) log('backup pull uploads: tar exit ' + code); });
    req.on('close', () => { clearTimeout(timer); if (!res.writableEnded) stop(null); });
  });

  // الوكيل بيقول هنا إن النسخة وصلت المكان الخارجي واتأكدت (تنزيل ومقارنة).
  // ده اللي بيخلي /healthz يقول الحقيقة: آخر نسخة فعلاً وصلت امتى.
  app.post('/backup-pull/receipt', auth, (req, res) => {
    const b = req.body || {};
    const hex = (v) => (typeof v === 'string' && /^[0-9a-f]{64}$/.test(v) ? v : null);
    if (!hex(b.dbSha256)) { res.status(400).json({ error: 'bad_db_sha256' }); return; }
    const parsed = b.at ? Date.parse(b.at) : NaN;
    const rec = {
      at: Number.isFinite(parsed) ? new Date(parsed).toISOString() : new Date().toISOString(),
      target: String(b.target || 'google-drive').slice(0, 40),
      folderName: b.folderName ? String(b.folderName).slice(0, 120) : null,
      folderId: b.folderId ? String(b.folderId).slice(0, 120) : null,
      dbSha256: hex(b.dbSha256),
      uploadsSha256: hex(b.uploadsSha256),
      uploadsFiles: Number.isFinite(Number(b.uploadsFiles)) ? Number(b.uploadsFiles) : null,
      uploadsBytes: Number.isFinite(Number(b.uploadsBytes)) ? Number(b.uploadsBytes) : null,
      verified: b.verified === true,
    };
    try {
      const list = readReceipts(dataDir);
      list.push(rec);
      writeReceipts(dataDir, list);
    } catch (e) {
      log('backup receipt: ' + e.message);
      res.status(500).json({ error: 'receipt_failed' });
      return;
    }
    res.json({ ok: true, receipt: rec, status: status(dataDir) });
  });

  log('backup pull: mounted (/backup-pull)');
  return true;
}

module.exports = { mount, status, tokenFor, sameToken, listFiles, listSha, readReceipts, STALE_HOURS };
