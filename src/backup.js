// النسخ الاحتياطي: لقطة متسقة من الداتابيز + أرشيف للـuploads، ورفعها على Firebase Storage.
// بيتشغل تلقائي كل 24 ساعة، وكمان من لوحة الأدمن بالزرار.
// مفيش اعتماد على أي حاجة خارجية لو المفاتيح مش موجودة: اللقطة بتتعمل محليًا وبس.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { pipeline } = require('stream');
const http = require('http');
const https = require('https');

// Keep file-upload buffering bounded independently of archive size.
const UPLOAD_STREAM_HIGH_WATER_MARK = 64 * 1024;
const UPLOAD_RESPONSE_LIMIT = 64 * 1024;
const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP || 1));
const DAY_MS = 24 * 60 * 60 * 1000;

function stamp(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

// خدمة الحساب: JSON في متغير بيئة (سطر واحد) أو ملف على القرص.
function serviceAccount() {
  const raw = String(process.env.FIREBASE_SA_JSON || '').trim();
  if (!raw) return null;
  try {
    const j = JSON.parse(raw);
    return j && j.client_email && j.private_key ? j : null;
  } catch (e) { return null; }
}

function b64url(buf) { return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

// JWT موقّع RS256 لـ Google OAuth.
function signedJwt(sa, scope, aud = 'https://oauth2.googleapis.com/token') {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: sa.client_email, scope, aud, iat: now, exp: now + 3600 }));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(head + '.' + body);
  return head + '.' + body + '.' + b64url(signer.sign(sa.private_key));
}

async function googleToken(sa, scope) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + signedJwt(sa, scope),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('token_' + (j.error || r.status));
  return j.access_token;
}

function bucketCandidates(sa) {
  const explicit = String(process.env.FIREBASE_BUCKET || '').trim();
  if (explicit) return [explicit];
  const pid = sa.project_id;
  return [`${pid}.firebasestorage.app`, `${pid}.appspot.com`];
}

function uploadDiskStream(url, token, file) {
  const size = fs.statSync(file).size;
  const parsed = new URL(url);
  const transport = parsed.protocol === 'https:' ? https : http;
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return Promise.reject(new Error('unsupported_upload_protocol'));
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err) => { if (!settled) { settled = true; reject(err); } };
    const req = transport.request(parsed, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/gzip',
        'content-length': String(size),
      },
    }, (res) => {
      const chunks = [];
      let responseBytes = 0;
      let tooLarge = false;
      res.on('data', (chunk) => {
        responseBytes += chunk.length;
        if (responseBytes <= UPLOAD_RESPONSE_LIMIT) chunks.push(chunk);
        else tooLarge = true;
      });
      res.on('error', fail);
      res.on('end', () => {
        if (tooLarge) { fail(new Error('upload_response_too_large')); return; }
        const body = Buffer.concat(chunks, responseBytes);
        const result = {
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          json: async () => JSON.parse(body.toString('utf8')),
        };
        if (!settled) { settled = true; resolve(result); }
      });
    });
    req.on('error', fail);
    const source = fs.createReadStream(file, { highWaterMark: UPLOAD_STREAM_HIGH_WATER_MARK });
    pipeline(source, req, (err) => { if (err) fail(err); });
  });
}

async function uploadFile(sa, file, name) {
  const token = await googleToken(sa, 'https://www.googleapis.com/auth/devstorage.read_write');
  const size = fs.statSync(file).size;
  let lastErr = null;
  for (const bucket of bucketCandidates(sa)) {
    const url = 'https://storage.googleapis.com/upload/storage/v1/b/' + encodeURIComponent(bucket) +
      '/o?uploadType=media&name=' + encodeURIComponent(name);
    const r = await uploadDiskStream(url, token, file);
    if (r.ok) {
      const j = await r.json().catch(() => ({}));
      return { bucket, name: j.name || name, size };
    }
    lastErr = 'upload_' + r.status + '_' + bucket;
    if (r.status !== 404) break; // bucket غلط بس هو اللي بيستاهل نجرب بعده
  }
  throw new Error(lastErr || 'upload_failed');
}

// لقطة متسقة من SQLite من غير ما نوقف السيرفر.
function snapshotDb(db, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'wasla-' + stamp() + '.db');
  // VACUUM INTO مابيقبلش باراميتر، فالاسم بيتحط كنص مع اقتباس مفرد مضاعف.
  // لو المحرك رفضها، بنعمل checkpoint وبعدها نسخة ملف عادية (أبطأ بس بتشتغل).
  const lit = file.replace(/'/g, "''");
  try {
    db.run("VACUUM INTO '" + lit + "'");
  } catch (e) {
    try { db.run('PRAGMA wal_checkpoint(TRUNCATE)'); } catch (e2) { /* ignore */ }
    fs.copyFileSync(db.file || path.join(process.env.DATA_DIR || 'data', 'wasla.db'), file);
  }
  return file;
}

function tarUploads(uploadDir, out) {
  return new Promise((resolve) => {
    if (!fs.existsSync(uploadDir)) return resolve(null);
    execFile('tar', ['-czf', out, '-C', path.dirname(uploadDir), path.basename(uploadDir)], { timeout: 5 * 60 * 1000 }, (err) => {
      if (err) return resolve(null);
      resolve(out);
    });
  });
}

function prune(dir, keep = KEEP) {
  try {
    const files = fs.readdirSync(dir).filter(f => /^wasla-.*\.(db|tar\.gz)$/.test(f))
      .map(f => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const x of files.slice(keep)) fs.unlinkSync(path.join(dir, x.f));
  } catch (e) { /* التنظيف مش شرط */ }
}

// الفوليوم صغير (0.5GB على الخطة المجانية): أي نسخة محلية لازم تتأكد إن فيه مساحة الأول،
// وإلا VACUUM بيملا القرص والكتابة كلها في التطبيق بتقف.
function freeBytes(dir) {
  try { const st = fs.statfsSync(dir); return st.bsize * st.bavail; } catch (e) { return null; }
}

async function run({ db, dataDir, uploadDir, log = () => {} }) {
  const dir = path.join(dataDir, 'backups');
  const out = { at: new Date().toISOString(), files: [], uploaded: [], error: null };
  try {
    fs.mkdirSync(dir, { recursive: true });
    let dbSize = 0;
    try { dbSize = fs.statSync(path.join(dataDir, 'wasla.db')).size; } catch (e) { /* first boot */ }
    const free = freeBytes(dir);
    if (free != null && dbSize && free < dbSize * 1.3) {
      out.skipped = 'low_disk';
      out.free = free; out.needed = Math.round(dbSize * 1.3);
      prune(dir, 1);
      return out;
    }
    const dbFile = snapshotDb(db, dir);
    out.files.push({ file: path.basename(dbFile), size: fs.statSync(dbFile).size });
    // أرشيف الـuploads بيتعمل بس لو فيه مساحة تكفيه (الميديا عندنا 220MB والقرص ضيق).
    // من غير مساحة، بنكتفي بلقطة الداتابيز الصغيرة وبنسجل السبب.
    let rawForTar = 0;
    try {
      for (const n of fs.readdirSync(uploadDir)) {
        try { const st = fs.statSync(path.join(uploadDir, n)); if (st.isFile()) rawForTar += st.size; } catch (e) { /* ignore */ }
      }
    } catch (e) { rawForTar = 0; }
    const freeNow = freeBytes(dir);
    if (rawForTar && freeNow != null && freeNow > rawForTar * 1.2 + dbSize) {
      const up = await tarUploads(uploadDir, path.join(dir, 'wasla-' + stamp() + '-uploads.tar.gz'));
      if (up) out.files.push({ file: path.basename(up), size: fs.statSync(up).size });
    } else if (rawForTar) {
      out.uploadsSkipped = 'low_disk';
    }
    // حجم الـuploads الخام (من غير ضغط) عشان مساحة الفوليوم تتحسب صح.
    try {
      let raw = 0;
      for (const n of fs.readdirSync(uploadDir)) {
        try { const st = fs.statSync(path.join(uploadDir, n)); if (st.isFile()) raw += st.size; } catch (e) { /* ملف اتشال في النص */ }
      }
      out.uploadsRawBytes = raw;
    } catch (e) { out.uploadsRawBytes = null; }
    prune(dir);
    // Firebase Storage محتاج bucket على خطة مدفوعة، والمشروع مفيهوش bucket.
    // النسخة الخارجية بقت سحب على stream (src/backup-pull.js) + Google Drive،
    // فمفيش داعي نحاول كل يوم ونسجّل 404. لو اتعمل bucket يومًا ما: BACKUP_FIREBASE=1.
    const sa = String(process.env.BACKUP_FIREBASE || '') === '1' ? serviceAccount() : null;
    if (!sa) { out.skipped = 'no_firebase_key'; return out; }
    for (const f of out.files) {
      const r = await uploadFile(sa, path.join(dir, f.file), 'wasla-backups/' + f.file);
      out.uploaded.push(r);
    }
    return out;
  } catch (e) {
    out.error = String(e.message || e).slice(0, 160);
    return out;
  }
}

let timer = null;
let last = null;
function start(opts) {
  const tick = async () => {
    last = await run(opts);
    opts.log('backup: ' + JSON.stringify({ at: last.at, files: last.files.length, uploaded: last.uploaded.length, skipped: last.skipped || null, error: last.error }));
  };
  setTimeout(tick, 60 * 1000).unref();
  timer = setInterval(tick, DAY_MS);
  if (timer.unref) timer.unref();
}
function status() { return last; }

module.exports = { run, start, status, snapshotDb, signedJwt, serviceAccount, bucketCandidates, uploadDiskStream, UPLOAD_STREAM_HIGH_WATER_MARK, UPLOAD_RESPONSE_LIMIT };
