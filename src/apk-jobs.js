'use strict';

// خط إنتاج الـAPK: العضو بيبعت APK للبوت، وWasla بتفك تشفيره وبتديه لخدمة ليو على لينك https مؤقت،
// بتتابع الحالة كل شوية، ولما النسخة المعدّلة تخلص بترجّع الملفين في الشات كرسايل ملفات فيها زرار تنزيل.
//
// كله مقفول لحد ما ZYNEX_APK_URL يتظبط ويتجرب build حقيقي: من غيره العضو بياخد رسالة صريحة إن الخط مش متوصل.
// الملف نفسه بيتشال من عندنا بعد ما الشغل يخلص أو بعد نص ساعة، واللينك المؤقت بيقفل معاه.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_APK = 60 * 1024 * 1024;          // سقف خدمة ليو
const PART_BYTES = 8 * 1024 * 1024 - 64;   // نفس مقاس أجزاء الملفات في الويب
const LINK_TTL_MS = 30 * 60 * 1000;        // عمر اللينك المؤقت اللي الخدمة بتجيب منه
const JOB_TTL_MS = 60 * 60 * 1000;         // بعد كده بنمسح الملفات من عندنا
const POLL_MS = 5000;                      // كل ٥ ثواني: البناء بياخد دقايق، والخدمة خفيفة
const MAX_POLLS = 240;                     // ٢٠ دقيقة كحد أقصى

let env = null;

function init(e) {
  env = e;
  env.db.run(`CREATE TABLE IF NOT EXISTS apk_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    file TEXT NOT NULL,
    state TEXT NOT NULL,
    remote_job TEXT,
    result TEXT,
    polls INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`);
  env.db.run('CREATE INDEX IF NOT EXISTS apk_jobs_token ON apk_jobs(token_hash)');
  env.db.run('CREATE INDEX IF NOT EXISTS apk_jobs_state ON apk_jobs(state, updated_at)');
}

function enabled() { return !!env && !!String(process.env.ZYNEX_APK_URL || '').trim(); }
function baseUrl() {
  return String(process.env.PUBLIC_BASE_URL || 'https://wasla-chat-production.up.railway.app').replace(/\/+$/, '');
}
function dir() {
  const d = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'apk');
  fs.mkdirSync(d, { recursive: true });
  return d;
}
function hashToken(t) { return crypto.createHash('sha256').update(String(t)).digest('hex'); }

// أجزاء ملف البوت: نفس شكل رسايل الملفات (مفتاح AES-GCM وكل جزء iv+ct+tag).
async function uploadParts(bytes, name) {
  const key = crypto.randomBytes(32);
  const parts = [];
  const upload = String(process.env.APK_PART_UPLOAD_URL || '').trim();
  for (let i = 0; i * PART_BYTES < bytes.length; i++) {
    const slice = bytes.subarray(i * PART_BYTES, Math.min(bytes.length, (i + 1) * PART_BYTES));
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([c.update(slice), c.final()]);
    const blob = Buffer.concat([iv, ct, c.getAuthTag()]);
    let url;
    if (upload) {
      // منفذ للاختبار/الطوارئ: مخزن بياخد بايتات ويرجّع {url}.
      const r = await fetch(upload, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: blob });
      const j = await r.json();
      url = j && j.url;
    } else {
      const up = await env.uploadRaw(blob, { filename: 'apk.enc', mimetype: 'application/octet-stream' });
      url = up && up.url;
    }
    if (!url) throw new Error('part_upload_failed');
    parts.push(url);
  }
  return { k: key.toString('base64'), m: 'application/vnd.android.package-archive', n: name, s: bytes.length, parts };
}

async function callApi(body) {
  const url = String(process.env.ZYNEX_APK_URL || '').trim();
  const target = body.job ? url + '?job=' + encodeURIComponent(body.job) : url;
  const r = await fetch(target, body.job
    ? { method: 'GET' }
    : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let j = null;
  try { j = await r.json(); } catch (e) { j = null; }
  return { ok: r.ok, status: r.status, data: j };
}

async function download(remoteJob, which) {
  const url = String(process.env.ZYNEX_APK_URL || '').trim() + '?job=' + encodeURIComponent(remoteJob) + '&file=' + which;
  const r = await fetch(url);
  if (!r.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  return buf.length && buf.length <= MAX_APK ? buf : null;
}

// استقبال APK من العضو: بنحفظه عندنا، بنديه لينك مؤقت، وبنسجّل رقم الشغل عند الخدمة.
async function submit(userId, bytes, name) {
  if (!enabled()) return { ok: false, code: 'disabled' };
  if (!bytes || !bytes.length) return { ok: false, code: 'empty' };
  if (bytes.length > MAX_APK) return { ok: false, code: 'too_large' };
  const now = Date.now();
  const token = crypto.randomBytes(32).toString('base64url');
  const file = crypto.randomBytes(16).toString('hex') + '.apk';
  fs.writeFileSync(path.join(dir(), file), bytes);
  const info = env.db.run(
    'INSERT INTO apk_jobs (user_id, name, size, token_hash, file, state, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    userId, String(name || 'app.apk').slice(0, 120), bytes.length, hashToken(token), file, 'submitting', now, now, now + JOB_TTL_MS
  );
  const id = Number(info.lastInsertRowid);
  const link = baseUrl() + '/api/apk/' + token;
  let res;
  try {
    res = await callApi({ url: link, name: String(name || 'app.apk'), action: 'open' });
  } catch (err) {
    env.db.run("UPDATE apk_jobs SET state = 'error', updated_at = ? WHERE id = ?", Date.now(), id);
    return { ok: false, code: 'unreachable' };
  }
  const remoteJob = res.data && (res.data.job || res.data.id);
  if (!res.ok || !remoteJob) {
    env.db.run("UPDATE apk_jobs SET state = 'error', result = ?, updated_at = ? WHERE id = ?", JSON.stringify(res.data || {}).slice(0, 500), Date.now(), id);
    // خدمة ليو بترجّع جملة عربية واضحة؛ بنقولها للعضو زي ما هي بدل رسالة عامة.
    const msg = res.data && typeof res.data.error === 'string' ? res.data.error.slice(0, 200) : null;
    return { ok: false, code: 'rejected', message: msg };
  }
  env.db.run("UPDATE apk_jobs SET state = ?, remote_job = ?, updated_at = ? WHERE id = ?", String(res.data.state || 'opened'), String(remoteJob), Date.now(), id);
  return { ok: true, id, state: res.data.state || 'opened' };
}

// اللينك المؤقت اللي الخدمة بتجيب منه الملف: توكن عشوائي، وبيخلص بعد نص ساعة أو بعد ما الشغل يخلص.
function lookup(token) {
  if (!env || !token) return null;
  const row = env.db.get('SELECT id, file, state, expires_at FROM apk_jobs WHERE token_hash = ?', hashToken(String(token).slice(0, 128)));
  if (!row || row.expires_at <= Date.now()) return null;
  if (!['submitting', 'opened', 'building', 'built'].includes(row.state)) return null;
  const p = path.join(dir(), row.file);
  return fs.existsSync(p) ? { path: p, name: row.file } : null;
}

// متابعة الشغل: بنسأل الخدمة، ولما يخلص بنجيب النسختين وبنبعتهم للعضو.
async function tick() {
  if (!env || !enabled()) return;
  const rows = env.db.all("SELECT * FROM apk_jobs WHERE state IN ('submitting','opened','building') AND updated_at < ? LIMIT 5", Date.now() - POLL_MS);
  for (const row of rows) {
    if (row.polls >= MAX_POLLS || row.expires_at <= Date.now()) {
      env.db.run("UPDATE apk_jobs SET state = 'timeout', updated_at = ? WHERE id = ?", Date.now(), row.id);
      env.postBotReply(row.user_id, 'الـAPK خد وقت أطول من المتوقع، فمقدرتش أرجّعه. جرّب تبعته تاني.');
      cleanup(row.id);
      continue;
    }
    let res;
    try { res = await callApi({ job: row.remote_job }); } catch (err) { continue; }
    env.db.run('UPDATE apk_jobs SET polls = polls + 1, updated_at = ? WHERE id = ?', Date.now(), row.id);
    const state = String((res.data && res.data.state) || '');
    if (state === 'error') {
      env.db.run("UPDATE apk_jobs SET state = 'error', updated_at = ? WHERE id = ?", Date.now(), row.id);
      env.postBotReply(row.user_id, 'خط إنتاج ليو رجّع خطأ في الـAPK ده. مفيش حاجة اتغيرت عندك.');
      cleanup(row.id);
      continue;
    }
    if (state !== 'ready' && state !== 'built') {
      if (state) env.db.run('UPDATE apk_jobs SET state = ?, updated_at = ? WHERE id = ?', state === 'building' ? 'building' : 'opened', Date.now(), row.id);
      continue;
    }
    // خلص: بنجيب النسخة الأصلية والمعدّلة وبنبعتهم في الشات كرسايل ملفات.
    try {
      const out = await download(row.remote_job, 'out');
      if (out) {
        const f = await uploadParts(out, String(row.name).replace(/\.apk$/i, '') + '-zynex.apk');
        env.postBotFile(row.user_id, f);
      }
      const inBuf = await download(row.remote_job, 'in');
      if (inBuf) {
        const f = await uploadParts(inBuf, row.name);
        env.postBotFile(row.user_id, f);
      }
      env.db.run("UPDATE apk_jobs SET state = 'done', updated_at = ? WHERE id = ?", Date.now(), row.id);
      env.postBotReply(row.user_id, out ? 'خلصت. النسخة المعدّلة والأصلية فوق، كل واحدة بزرار تنزيل.' : 'خلص البناء بس مقدرتش أجيب الملف. جرّب تاني.');
    } catch (err) {
      env.db.run("UPDATE apk_jobs SET state = 'error', updated_at = ? WHERE id = ?", Date.now(), row.id);
      env.postBotReply(row.user_id, 'خلص البناء بس حصلت مشكلة وأنا برجّع الملف. جرّب تاني بعد شوية.');
    }
    cleanup(row.id);
  }
  // تنضيف الملفات القديمة
  const stale = env.db.all("SELECT id, file FROM apk_jobs WHERE expires_at < ? OR state IN ('done','error','timeout') LIMIT 20", Date.now() - JOB_TTL_MS);
  for (const row of stale) cleanup(row.id);
}

function cleanup(id) {
  if (!env) return;
  const row = env.db.get('SELECT id, file, state FROM apk_jobs WHERE id = ?', id);
  if (!row) return;
  if (row.file) { try { fs.rmSync(path.join(dir(), row.file), { force: true }); } catch (e) { /* already gone */ } }
  if (['done', 'error', 'timeout'].includes(row.state)) env.db.run('DELETE FROM apk_jobs WHERE id = ?', id);
}

function start() {
  if (!env) return null;
  const timer = setInterval(() => { tick().catch(() => {}); }, POLL_MS);
  if (timer.unref) timer.unref();
  return timer;
}

module.exports = { init, submit, lookup, tick, start, enabled, MAX_APK, PART_BYTES, LINK_TTL_MS, POLL_MS };
